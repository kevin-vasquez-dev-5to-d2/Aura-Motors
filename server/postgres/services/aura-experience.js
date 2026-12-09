import {one} from '../db.js';
import {audit} from '../repositories/operations.js';
import {fail,id,text} from './util.js';

const notice=(db,customer,message,key)=>db.query(`INSERT INTO avisos_cliente(cliente_id,mensaje,origen_comercial)
  SELECT id_usuario,$2,$3 FROM usuarios WHERE id_usuario=$1 AND activo AND correo_verificado ON CONFLICT DO NOTHING`,[customer,message,key]);
export const categories=['Atención','Respuesta','Información','Entrega','Posventa','Otro'];
const stages=['Recibida','En revisión','En gestión','Resuelta','Cerrada'];
const priorities=['Normal','Alta','Urgente'];

export async function inviteExperience(db){
  const row=await one(db,`WITH operations AS (
    SELECT r.id_reserva key,1 kind,r.updated_at at FROM reservas_citas r WHERE r.estado='COMPLETADA'
      AND r.tipo_cita IN ('VISITA_PRIVADA','INSPECCION_TECNICA','SEGUIMIENTO')
      AND NOT EXISTS(SELECT 1 FROM aura_encuestas e WHERE e.cita_id=r.id_reserva)
    UNION ALL SELECT p.id,2,p.regreso FROM pruebas_manejo p WHERE p.regreso IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM aura_encuestas e WHERE e.prueba_id=p.id)
    UNION ALL SELECT v.id_venta,3,max(s.fecha) FROM ventas v JOIN seguimiento_entregas s ON s.venta_id=v.id_venta
      WHERE s.etapa='Entregado' AND NOT EXISTS(SELECT 1 FROM aura_encuestas e WHERE e.entrega_venta_id=v.id_venta)
        AND NOT EXISTS(SELECT 1 FROM rewards_sale_reversals x WHERE x.sale_id=v.id_venta) GROUP BY v.id_venta
    UNION ALL SELECT s.id,4,s.completado_en FROM servicios_posventa s WHERE s.estado='Completado' AND s.completado_en IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM aura_encuestas e WHERE e.servicio_id=s.id)
  ), created AS (
    INSERT INTO aura_encuestas(cita_id,prueba_id,entrega_venta_id,servicio_id)
    SELECT CASE WHEN o.kind=1 THEN o.key END,CASE WHEN o.kind=2 THEN o.key END,
      CASE WHEN o.kind=3 THEN o.key END,CASE WHEN o.kind=4 THEN o.key END
    FROM operations o WHERE o.at BETWEEN now()-interval '90 days' AND now()
    ORDER BY o.at,o.kind,o.key LIMIT 100 ON CONFLICT DO NOTHING RETURNING *
  ), recipients AS (
    SELECT e.id,r.usuario_id,'cita' kind FROM created e JOIN reservas_citas r ON r.id_reserva=e.cita_id
    UNION ALL SELECT e.id,p.cliente_id,'prueba de manejo' FROM created e JOIN pruebas_manejo p ON p.id=e.prueba_id
    UNION ALL SELECT e.id,v.usuario_id,'entrega' FROM created e JOIN ventas v ON v.id_venta=e.entrega_venta_id
    UNION ALL SELECT e.id,v.usuario_id,'servicio de posventa' FROM created e JOIN servicios_posventa s ON s.id=e.servicio_id
      JOIN ventas v ON v.id_venta=s.venta_id
  ), sent AS (
    INSERT INTO avisos_cliente(cliente_id,mensaje,origen_comercial)
    SELECT r.usuario_id,'Cuéntanos cómo fue tu '||r.kind||'. Tienes una encuesta disponible en Mi Aura.',
      'experience:survey:'||r.id FROM recipients r JOIN usuarios u ON u.id_usuario=r.usuario_id AND u.activo AND u.correo_verificado
    ON CONFLICT DO NOTHING RETURNING 1
  ) SELECT (SELECT count(*) FROM created)::int affected,(SELECT count(*) FROM sent)::int notices`);
  return {...row,tasks:0};
}

const surveySql=`SELECT e.id,e.tipo type,e.referencia reference,e.creada_en "createdAt",r.respondida_en "answeredAt",
  r.valoracion rating,r.atencion attention,r.respuesta "responseTime",r.claridad clarity,r.asesor advisor,
  r.servicio service,r.nps,r.comentario comment FROM aura_encuestas_operaciones e
  LEFT JOIN aura_encuesta_respuestas r ON r.encuesta_id=e.id`;
const claimSql=`SELECT c.id,c.categoria category,c.tipo type,c.descripcion description,c.prioridad priority,c.estado status,
  c.creada_en "createdAt",c.resuelta_en "resolvedAt",u.nombre_completo owner,c.responsable_id "advisorId",
  u2.nombre_completo "clientName",coalesce(h.history,'[]') history,
  coalesce(c.encuesta_id,c.cita_id,c.cotizacion_id,c.venta_id,c.servicio_id) "operationId",
  CASE WHEN c.encuesta_id IS NOT NULL THEN 'encuesta'
       WHEN c.cita_id IS NOT NULL THEN CASE WHEN ro.tipo_cita='RESERVA_COMPRA' THEN 'reserva' ELSE 'cita' END
       WHEN c.cotizacion_id IS NOT NULL THEN 'cotizacion' WHEN c.venta_id IS NOT NULL THEN 'venta'
       WHEN c.servicio_id IS NOT NULL THEN 'servicio' END "operationKind"
  FROM aura_reclamaciones c LEFT JOIN usuarios u ON u.id_usuario=c.responsable_id
  JOIN usuarios u2 ON u2.id_usuario=c.cliente_id LEFT JOIN reservas_citas ro ON ro.id_reserva=c.cita_id
  LEFT JOIN LATERAL (SELECT jsonb_agg(to_jsonb(rows) ORDER BY rows."createdAt",rows.id) history FROM (
    SELECT x.id,x.estado status,x.respuesta response,x.resolucion resolution,x.creada_en "createdAt",
      assigned.nombre_completo "assignedTo" FROM aura_reclamacion_historial x
    LEFT JOIN usuarios assigned ON assigned.id_usuario=x.responsable_id
    WHERE x.reclamacion_id=c.id ORDER BY x.id DESC LIMIT 100
  ) rows) h ON true`;
const operationsSql=`SELECT * FROM (
  SELECT 'encuesta' kind,e.id,e.tipo||' · '||e.referencia title,e.creada_en at FROM aura_encuestas_operaciones e WHERE e.cliente_id=$1
  UNION ALL SELECT CASE WHEN tipo_cita='RESERVA_COMPRA' THEN 'reserva' ELSE 'cita' END,id_reserva,codigo_reserva,created_at FROM reservas_citas WHERE usuario_id=$1
  UNION ALL SELECT 'cotizacion',id,'Cotización COT-'||numero,emitida_en FROM cotizaciones WHERE cliente_id=$1 AND emitida_en IS NOT NULL
  UNION ALL SELECT 'venta',id_venta,'Compra '||codigo,vendido_en FROM ventas WHERE usuario_id=$1
  UNION ALL SELECT 'servicio',s.id,s.tipo||' · '||v.codigo,s.creado_en FROM servicios_posventa s JOIN ventas v ON v.id_venta=s.venta_id WHERE v.usuario_id=$1
  ) op ORDER BY at DESC,id LIMIT 60`;

export async function clientExperience(db,customer){
  const [surveys,claims,operations]=await Promise.all([
    db.query(surveySql+' WHERE e.cliente_id=$1 ORDER BY (r.respondida_en IS NOT NULL),e.creada_en DESC,e.id LIMIT 100',[customer]),
    db.query(claimSql+' WHERE c.cliente_id=$1 ORDER BY c.creada_en DESC,c.id LIMIT 100',[customer]),
    db.query(operationsSql,[customer])
  ]);
  return {surveys:surveys.rows,claims:claims.rows.map(({advisorId,clientName,...claim})=>claim),operations:operations.rows};
}

function integer(value,minimum,maximum){
  if(!Number.isInteger(value)||value<minimum||value>maximum)throw fail(400,'Verifica las valoraciones de la encuesta.');
  return value;
}
export async function answerExperience(db,customer,key,input){
  const values=['rating','attention','responseTime','clarity','advisor','service'].map(k=>integer(input[k],1,5));
  const nps=input.nps==null?null:integer(input.nps,0,10);
  if(!await one(db,`SELECT 1 FROM aura_encuestas_operaciones WHERE id=$1 AND cliente_id=$2`,[key,customer]))
    throw fail(404,'Encuesta no disponible.');
  const row=await one(db,`INSERT INTO aura_encuesta_respuestas(encuesta_id,valoracion,atencion,respuesta,claridad,asesor,servicio,nps,comentario)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING encuesta_id`,[key,...values,nps,text(input.comment,1500)]);
  if(!row)throw fail(409,'Esta encuesta ya está respondida.');
  await audit(db,customer,'aura_encuesta_respuestas',key,'Evaluación recibida','INSERT');
}

const reference={
  encuesta:['encuesta_id','SELECT asesor_id FROM aura_encuestas_operaciones WHERE id=$1 AND cliente_id=$2'],
  reserva:['cita_id',"SELECT asesor_id FROM reservas_citas WHERE id_reserva=$1 AND usuario_id=$2 AND tipo_cita='RESERVA_COMPRA'"],
  cita:['cita_id',"SELECT asesor_id FROM reservas_citas WHERE id_reserva=$1 AND usuario_id=$2 AND tipo_cita<>'RESERVA_COMPRA'"],
  cotizacion:['cotizacion_id','SELECT asesor_id FROM cotizaciones WHERE id=$1 AND cliente_id=$2 AND emitida_en IS NOT NULL'],
  venta:['venta_id','SELECT asesor_id FROM ventas WHERE id_venta=$1 AND usuario_id=$2'],
  servicio:['servicio_id','SELECT v.asesor_id FROM servicios_posventa s JOIN ventas v ON v.id_venta=s.venta_id WHERE s.id=$1 AND v.usuario_id=$2']
};
export async function createClaim(db,customer,input){
  const description=text(input.description,2000);
  if(!['Queja','Sugerencia'].includes(input.type)||!categories.includes(input.category)||description.length<10)
    throw fail(400,'Indica el tipo, la categoría y una descripción de al menos 10 caracteres.');
  let operation=null,column=null;
  if(input.operationKind||input.operationId){
    if(!Object.hasOwn(reference,input.operationKind))throw fail(400,'Tipo de operación inválido.');
    const [link,lookup]=reference[input.operationKind];
    column=link;operation=id(input.operationId);
    if(!await one(db,lookup,[operation,customer]))throw fail(404,'Operación no disponible.');
  }
  await db.query('SELECT 1 FROM usuarios WHERE id_usuario=$1 FOR UPDATE',[customer]);
  const duplicate=await one(db,`SELECT id FROM aura_reclamaciones WHERE cliente_id=$1 AND tipo=$2 AND categoria=$3 AND descripcion=$4
    AND estado NOT IN ('Resuelta','Cerrada') AND creada_en>now()-interval '1 day'
    AND ${column?column+'=$5':'num_nonnulls(encuesta_id,cita_id,cotizacion_id,venta_id,servicio_id)=0'}`,
    column?[customer,input.type,input.category,description,operation]:[customer,input.type,input.category,description]);
  if(duplicate)return duplicate;
  const item=await one(db,`INSERT INTO aura_reclamaciones(cliente_id,tipo,categoria,descripcion${column?','+column:''})
    VALUES($1,$2,$3,$4${column?',$5':''}) RETURNING id`,
    column?[customer,input.type,input.category,description,operation]:[customer,input.type,input.category,description]);
  await db.query("INSERT INTO aura_reclamacion_historial(reclamacion_id,actor_id,estado) VALUES($1,$2,'Recibida')",[item.id,customer]);
  await db.query(`INSERT INTO notificaciones(tipo,titulo,mensaje,modulo,entidad_id)
    VALUES('alert','Nueva reclamación de experiencia',$1,'experiencia',$2)`,[input.category,item.id]);
  await audit(db,customer,'aura_reclamaciones',item.id,'Reclamación de experiencia recibida','INSERT');
  return item;
}

const npsSql=`round(100.0*(count(*) FILTER(WHERE x.nps>=9)-count(*) FILTER(WHERE x.nps<=6))/nullif(count(x.nps),0),1)::float`;
export async function experienceMetrics(db,{from=null,to=null,site=null}={}){
  const criteria=`FROM aura_encuesta_respuestas x JOIN aura_encuestas_operaciones o ON o.id=x.encuesta_id
    LEFT JOIN usuarios a ON a.id_usuario=o.asesor_id JOIN sedes_ateliers s ON s.id_sede=o.sede_id
    WHERE ($1::date IS NULL OR (x.respondida_en AT TIME ZONE 'America/Santo_Domingo')::date >=$1)
      AND ($2::date IS NULL OR (x.respondida_en AT TIME ZONE 'America/Santo_Domingo')::date <=$2)
      AND ($3::int IS NULL OR o.sede_id=$3)`;
  const p=[from,to,site];
  const metric=`round(avg(x.valoracion),2)::float average, ${npsSql} nps,count(*)::int responses,count(x.nps)::int "npsResponses"`;
  const groups=(expression)=>db.query(`SELECT ${expression} label,count(*)::int responses,count(x.nps)::int "npsResponses",
      CASE WHEN count(*)>=5 THEN round(avg(x.valoracion),2)::float END average,
      CASE WHEN count(x.nps)>=5 THEN ${npsSql} END nps
    ${criteria} GROUP BY ${expression} ORDER BY label LIMIT 120`,p);
  const claimPeriod=`WHERE ($1::date IS NULL OR (c.creada_en AT TIME ZONE 'America/Santo_Domingo')::date >=$1)
    AND ($2::date IS NULL OR (c.creada_en AT TIME ZONE 'America/Santo_Domingo')::date <=$2)
    AND ($3::int IS NULL OR coalesce(o.sede_id,r.sede_id,v.sede_id,qv.sede_id,sv.sede_id)=$3)`;
  const claimSource=`FROM aura_reclamaciones c
    LEFT JOIN aura_encuestas_operaciones o ON o.id=c.encuesta_id
    LEFT JOIN reservas_citas r ON r.id_reserva=c.cita_id LEFT JOIN ventas v ON v.id_venta=c.venta_id
    LEFT JOIN cotizaciones q ON q.id=c.cotizacion_id LEFT JOIN vehiculos qv ON qv.id_vehiculo=q.vehiculo_id
    LEFT JOIN servicios_posventa sp ON sp.id=c.servicio_id LEFT JOIN ventas sv ON sv.id_venta=sp.venta_id`;
  const [totals,claims,byAdvisor,bySite,byMonth,cat]=await Promise.all([
    one(db,`SELECT ${metric} ${criteria}`,p),
    one(db,`SELECT count(*) FILTER(WHERE c.estado NOT IN ('Resuelta','Cerrada'))::int open,
      count(*) FILTER(WHERE c.resuelta_en IS NOT NULL)::int resolved,
      round(avg(extract(epoch FROM c.resuelta_en-c.creada_en)/3600),2)::float "averageHours"
      ${claimSource} ${claimPeriod}`,p),
    groups("coalesce(a.nombre_completo,'Sin asesor')"),groups('s.nombre_comercial'),
    groups("to_char(x.respondida_en AT TIME ZONE 'America/Santo_Domingo','YYYY-MM')"),
    db.query(`SELECT c.categoria label,count(*)::int total ${claimSource} ${claimPeriod} AND c.tipo='Queja' GROUP BY c.categoria ORDER BY total DESC,label`,p)
  ]);
  return {...totals,...claims,byAdvisor:byAdvisor.rows,bySite:bySite.rows,byMonth:byMonth.rows,categories:cat.rows};
}
export async function staffExperience(db,user,period){
  const admin=user.roleCode==='ADMIN';
  const claims=await db.query(claimSql+' WHERE ($1::boolean OR c.responsable_id=$2) ORDER BY c.creada_en DESC,c.id LIMIT 120',[admin,user.id]);
  if(!admin)return {claims:claims.rows};
  const [advisors,summary,sites]=await Promise.all([
    db.query(`SELECT u.id_usuario id,u.nombre_completo name FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id
      WHERE r.codigo='ASESOR_CONCIERGE' AND u.activo ORDER BY name`),experienceMetrics(db,period),
    db.query('SELECT id_sede id,nombre_comercial name FROM sedes_ateliers WHERE activa ORDER BY name')
  ]);
  return {claims:claims.rows,advisors:advisors.rows,sites:sites.rows,summary};
}

export async function updateClaim(db,user,key,input){
  const admin=user.roleCode==='ADMIN';
  const old=await one(db,`SELECT * FROM aura_reclamaciones WHERE id=$1 AND ($2::boolean OR responsable_id=$3) FOR UPDATE`,[key,admin,user.id]);
  if(!old)throw fail(404,'Reclamación no disponible.');
  if(old.estado==='Cerrada')throw fail(409,'La reclamación ya está cerrada.');
  const status=input.status??old.estado,priority=input.priority??old.prioridad;
  const response=text(input.response,2000),resolution=text(input.resolution,2000);
  const advisor=input.advisorId===undefined?old.responsable_id:input.advisorId?id(input.advisorId):null;
  if(!admin&&(advisor!==old.responsable_id||priority!==old.prioridad))throw fail(403,'La asignación y prioridad corresponden a Administración.');
  if(!priorities.includes(priority)||!stages.includes(status))throw fail(400,'Estado o prioridad inválidos.');
  const previous=stages.indexOf(old.estado),next=stages.indexOf(status);
  if(next<previous||(next===4&&previous!==3)||(next===2&&previous===0)||(next===3&&previous!==3&&resolution.length<5))
    throw fail(409,'Transición no válida. Registra una resolución al resolver la reclamación.');
  if(advisor&&advisor!==old.responsable_id&&!await one(db,`SELECT 1 FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id
    JOIN rol_permisos rp ON rp.rol_id=r.id_rol JOIN permisos p ON p.id_permiso=rp.permiso_id
    WHERE u.id_usuario=$1 AND u.activo AND r.codigo='ASESOR_CONCIERGE' AND p.clave='atencion:gestionar'`,[advisor]))
    throw fail(400,'Selecciona un asesor activo y autorizado.');
  if(status===old.estado&&priority===old.prioridad&&advisor===old.responsable_id&&!response&&!resolution)return;
  await db.query(`UPDATE aura_reclamaciones SET estado=$2,prioridad=$3,responsable_id=$4,
    resuelta_en=CASE WHEN $2 IN ('Resuelta','Cerrada') THEN coalesce(resuelta_en,now()) ELSE NULL END WHERE id=$1`,[key,status,priority,advisor]);
  const history=await one(db,`INSERT INTO aura_reclamacion_historial(reclamacion_id,actor_id,responsable_id,estado,respuesta,resolucion)
    VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,[key,user.id,advisor,status,response,resolution]);
  if(status!==old.estado||response||resolution)await notice(db,old.cliente_id,'Tu reclamación de Aura Experience tiene una actualización.','experience:claim:'+history.id);
  if(advisor&&advisor!==old.responsable_id)await db.query(`INSERT INTO notificaciones(tipo,titulo,mensaje,modulo,entidad_id,destinatario_id)
    VALUES('alert','Reclamación de experiencia asignada',$1,'experiencia',$2,$3)`,[old.categoria,key,advisor]);
  await audit(db,user.id,'aura_reclamaciones',key,'Reclamación actualizada · '+status);
}
