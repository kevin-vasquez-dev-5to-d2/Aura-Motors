DO $$
BEGIN
  IF current_database() <> 'postgres'
      OR NOT EXISTS (SELECT 1 FROM public.aura_migraciones WHERE split_part(version, '-', 1) = '42') THEN
    RAISE EXCEPTION 'Selecciona el PostgreSQL Supabase de Aura Motors.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aura_app') THEN
    RAISE EXCEPTION 'aura_app ya existe. Revisa sus permisos antes de continuar.';
  END IF;
END $$;

CREATE ROLE aura_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS
  NOINHERIT CONNECTION LIMIT 6;
GRANT CONNECT ON DATABASE postgres TO aura_app;
GRANT USAGE ON SCHEMA public, extensions TO aura_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO aura_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO aura_app;
GRANT EXECUTE ON ALL ROUTINES IN SCHEMA public TO aura_app;
REVOKE INSERT, UPDATE, DELETE ON public.aura_migraciones FROM aura_app;
REVOKE UPDATE, DELETE ON public.auditoria_eventos FROM aura_app;
ALTER ROLE aura_app IN DATABASE postgres SET search_path TO public, extensions;
