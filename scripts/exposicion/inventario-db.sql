WITH namespaces AS (
  SELECT oid, nspname FROM pg_namespace WHERE nspname = 'public'
), relations AS (
  SELECT c.* FROM pg_class c JOIN namespaces n ON n.oid = c.relnamespace
), columns AS (
  SELECT a.*, c.relname, c.relkind, d.adbin, d.adrelid
  FROM relations c JOIN pg_attribute a ON a.attrelid = c.oid
  LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
  WHERE c.relkind IN ('r','p','v','m','f') AND a.attnum > 0 AND NOT a.attisdropped
), structures AS (
  SELECT 'table' AS kind, relname::text AS name, jsonb_build_array(relkind, relrowsecurity, relforcerowsecurity) AS definition
  FROM relations WHERE relkind IN ('r','p','f')
  UNION ALL
  SELECT 'column', relname || '.' || attname,
         jsonb_build_array(format_type(atttypid,atttypmod),attnotnull,attidentity,attgenerated,pg_get_expr(adbin,adrelid))
  FROM columns
  UNION ALL
  SELECT CASE relkind WHEN 'v' THEN 'view' ELSE 'materialized_view' END, relname, to_jsonb(md5(pg_get_viewdef(oid,false)))
  FROM relations WHERE relkind IN ('v','m')
  UNION ALL
  SELECT 'constraint', r.relname || '.' || c.conname,
         jsonb_build_array(c.contype,c.convalidated,md5(pg_get_constraintdef(c.oid,false)))
  FROM pg_constraint c JOIN relations r ON r.oid = c.conrelid WHERE c.contype <> 'n'
  UNION ALL
  SELECT 'index', r.relname, jsonb_build_array(d.indisvalid,md5(pg_get_indexdef(d.indexrelid,0,false)))
  FROM pg_index d JOIN relations r ON r.oid = d.indexrelid
  UNION ALL
  SELECT CASE p.prokind WHEN 'p' THEN 'procedure' ELSE 'function' END,
         p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
         jsonb_build_array(p.prosecdef,md5(pg_get_functiondef(p.oid)))
  FROM pg_proc p JOIN namespaces n ON n.oid = p.pronamespace WHERE p.prokind IN ('f','p')
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e')
  UNION ALL
  SELECT 'trigger', r.relname || '.' || t.tgname, jsonb_build_array(t.tgenabled,md5(pg_get_triggerdef(t.oid,false)))
  FROM pg_trigger t JOIN relations r ON r.oid = t.tgrelid WHERE NOT t.tgisinternal
  UNION ALL
  SELECT 'sequence', r.relname, jsonb_build_array(s.seqstart,s.seqincrement,s.seqmin,s.seqmax,s.seqcache,s.seqcycle)
  FROM pg_sequence s JOIN relations r ON r.oid = s.seqrelid
  UNION ALL
  SELECT 'type', t.typname, jsonb_build_array(t.typtype, (
    SELECT array_agg(enumlabel ORDER BY enumsortorder) FROM pg_enum e WHERE e.enumtypid=t.oid
  ), CASE WHEN t.typtype='d' THEN format_type(t.typbasetype,t.typtypmod) END)
  FROM pg_type t JOIN namespaces n ON n.oid = t.typnamespace
  WHERE t.typtype IN ('e','d','r','m') OR (t.typtype='c' AND t.typrelid IN (SELECT oid FROM relations WHERE relkind='c'))
  UNION ALL
  SELECT 'policy', r.relname || '.' || p.polname,
         jsonb_build_array(p.polcmd,p.polpermissive,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid))
  FROM pg_policy p JOIN relations r ON r.oid = p.polrelid
), public_counts AS (
  SELECT r.relname, tbl.entries, tbl.bytes
  FROM relations r
  CROSS JOIN LATERAL (
    SELECT string_agg(format('coalesce(octet_length(%I),0)::bigint',c.attname), ' + ') AS byte_expression
    FROM columns c WHERE c.attrelid=r.oid AND c.atttypid='bytea'::regtype
  ) b
  CROSS JOIN LATERAL XMLTABLE('/table/row' PASSING query_to_xml(
    format('SELECT count(*) AS entries, %s AS bytes FROM %I.%I',
      CASE WHEN b.byte_expression IS NULL THEN '0' ELSE 'COALESCE(sum(' || b.byte_expression || '),0)' END,
      'public',r.relname),true,false,'')
    COLUMNS entries bigint PATH 'entries', bytes bigint PATH 'bytes') tbl
  WHERE r.relkind IN ('r','p') AND NOT r.relispartition
), sequence_owners AS (
  SELECT sq.relname AS sequence_name, r.relname AS table_name, a.attname AS column_name,
         meta.entries AS last_value, meta.started AS is_called, NULLIF(hi.entries,'')::bigint AS max_value
  FROM relations sq
  JOIN pg_depend d ON d.classid='pg_class'::regclass AND d.refclassid='pg_class'::regclass
    AND d.objid=sq.oid AND d.refobjsubid>0 AND d.deptype IN ('a','i')
  JOIN relations r ON r.oid=d.refobjid
  JOIN columns a ON a.attrelid=r.oid AND a.attnum=d.refobjsubid
  CROSS JOIN LATERAL XMLTABLE('/table/row' PASSING query_to_xml(
    format('SELECT last_value AS entries, is_called AS started FROM %I.%I','public',sq.relname),true,false,'')
    COLUMNS entries bigint PATH 'entries', started boolean PATH 'started') meta
  CROSS JOIN LATERAL XMLTABLE('/table/row' PASSING query_to_xml(
    format('SELECT %s AS entries FROM %I.%I', CASE WHEN a.atttypid IN (20,21,23) THEN format('max(%I)::bigint',a.attname) ELSE 'NULL::bigint' END,'public',r.relname),true,false,'')
    COLUMNS entries text PATH 'entries') hi
  WHERE sq.relkind='S' AND a.atttypid IN (20,21,23)
)
SELECT jsonb_build_object(
  'database',current_database(),
  'version',current_setting('server_version'),
  'bytes',pg_database_size(current_database()),
  'structures',(SELECT jsonb_object_agg(kind || ':' || name,definition) FROM structures),
  'counts',(SELECT jsonb_object_agg(relname, jsonb_build_array(entries,bytes)) FROM public_counts),
  'sequences',(SELECT jsonb_object_agg(sequence_name,jsonb_build_object(
    'table',table_name,'column',column_name,'last',last_value,'called',is_called,'max',max_value)) FROM sequence_owners),
  'migrations',(SELECT jsonb_agg(version ORDER BY version) FROM public.aura_migraciones),
  'extensions',(SELECT jsonb_object_agg(e.extname,jsonb_build_array(e.extversion,n.nspname)) FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace),
  'roles',(SELECT jsonb_object_agg(codigo,jsonb_build_array(total,active,bcrypt)) FROM (
    SELECT r.codigo,count(u.id_usuario) AS total,count(u.id_usuario) FILTER(WHERE u.activo AND u.correo_verificado) AS active,
           count(u.id_usuario) FILTER(WHERE left(u.password_hash,4) IN ('$2a$','$2b$','$2y$')) AS bcrypt
    FROM public.roles r LEFT JOIN public.usuarios u ON u.rol_id=r.id_rol GROUP BY r.codigo
  ) g),
  'privileges',(SELECT jsonb_object_agg(r.rolname,jsonb_build_object(
    'login',r.rolcanlogin,'create_db',r.rolcreatedb,'create_role',r.rolcreaterole,'bypass_rls',r.rolbypassrls,
    'can_select_users',has_table_privilege(r.oid,'public.usuarios','SELECT'),
    'can_insert_sessions',has_table_privilege(r.oid,'public.sesiones_usuario','INSERT')
  )) FROM pg_roles r WHERE r.rolname IN (current_user,'anon','authenticated','aura_app'))
) AS payload;
