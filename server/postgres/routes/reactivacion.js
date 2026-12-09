import express from 'express';
import {pool,one,tx} from '../db.js';
import {perm} from '../middleware/auth.js';
import {asyncRoute as a,fail,id,text,date} from '../services/util.js';

const r=express.Router();
const administrative=req=>req.user.permissions.includes('reactivacion:configurar');
const bind=req=>[administrative(req),req.user.id];
const candidates=`WITH assigned AS (
 SELECT p.usuario_id id,p.asesor_id,u.nombre_completo nombre,u.created_at
 FROM perfiles_crm p JOIN usuarios u ON u.id_usuario=p.usuario_id
 WHERE (u.activo OR u.contacto_crm) AND p.asesor_id IS NOT NULL AND ($1 OR p.asesor_id=$2)
), interests AS (
 SELECT f.cliente_id,f.vehiculo_id FROM favoritos_cliente f JOIN assigned c ON c.id=f.cliente_id
 UNION SELECT o.cliente_id,o.vehiculo_id FROM oportunidades_comerciales o JOIN assigned c ON c.id=o.cliente_id WHERE o.vehiculo_id IS NOT NULL AND o.etapa<>8
 UNION SELECT s.usuario_id,s.vehiculo_id FROM solicitudes_contacto s JOIN assigned c ON c.id=s.usuario_id
 WHERE s.vehiculo_id IS NOT NULL AND s.estado NOT IN ('CERRADA','CANCELADA')
), events AS (
 SELECT c.id cliente,'sin-seguimiento' motivo,coalesce(n.fecha,c.created_at) evento,
 'Sin seguimiento reciente del asesor asignado' detalle,'seguimiento:'||coalesce(n.fecha,c.created_at)::text evidencia,true antiguedad
 FROM assigned c LEFT JOIN LATERAL (
  SELECT max(fecha) fecha FROM (
   SELECT greatest(created_at,completado_en) fecha FROM notas_cliente_crm WHERE usuario_id=c.id AND coalesce(responsable_id,autor_id)=c.asesor_id
   UNION ALL SELECT enviado_en FROM mensajes_cliente WHERE cliente_id=c.id AND autor_id=c.asesor_id
  ) activity
 ) n ON true
 WHERE NOT EXISTS(SELECT 1 FROM notas_cliente_crm n WHERE n.usuario_id=c.id AND coalesce(n.responsable_id,n.autor_id)=c.asesor_id
  AND n.vencimiento>now() AND n.completado_en IS NULL)
 UNION ALL SELECT o.cliente_id,'negociacion',o.actualizada_en,'Negociación sin actividad · OP-'||o.codigo,'op:'||o.id||':'||o.actualizada_en,true
 FROM oportunidades_comerciales o JOIN assigned c ON c.id=o.cliente_id AND c.asesor_id=o.asesor_id WHERE o.etapa BETWEEN 5 AND 7
 UNION ALL SELECT o.cliente_id,'pospuesta',o.actualizada_en,'Decisión pospuesta · OP-'||o.codigo,'opp:'||o.id||':'||o.actualizada_en,false
 FROM oportunidades_comerciales o JOIN assigned c ON c.id=o.cliente_id AND c.asesor_id=o.asesor_id WHERE o.etapa=9 AND o.motivo_perdida='Decisión pospuesta'
 UNION ALL SELECT q.cliente_id,'precio',q.rechazada_en,'Cotización rechazada por precio · COT-'||q.numero,'cot:'||q.id,false
 FROM cotizaciones q JOIN assigned c ON c.id=q.cliente_id WHERE q.estado='Rechazada' AND q.motivo_rechazo='Precio'
 UNION ALL SELECT i.cliente_id,'rebaja',h.fecha,v.titulo||' · bajó de RD$ '||h.anterior||' a RD$ '||h.nuevo,'precio:'||h.id,false
 FROM interests i JOIN vehiculos v ON v.id_vehiculo=i.vehiculo_id JOIN LATERAL
  (SELECT id,fecha,anterior,nuevo FROM historial_precios WHERE vehiculo_id=v.id_vehiculo ORDER BY id DESC LIMIT 1) h ON h.nuevo<h.anterior
 WHERE v.publicado AND v.estado_inventario='DISPONIBLE'
 UNION ALL SELECT i.cliente_id,'disponible',e.fecha,v.titulo||' volvió al inventario disponible','stock:'||e.id,false
 FROM interests i JOIN vehiculos v ON v.id_vehiculo=i.vehiculo_id JOIN LATERAL
  (SELECT id,fecha FROM reposiciones_catalogo WHERE vehiculo_id=v.id_vehiculo ORDER BY id DESC LIMIT 1) e ON true
 WHERE v.publicado AND v.estado_inventario='DISPONIBLE'
 UNION ALL SELECT l.cliente_id,'espera',greatest(l.creada_en,v.created_at,coalesce(stock.fecha,v.created_at)),
  'Lista de espera compatible con '||v.titulo||CASE WHEN l.color IS NOT NULL THEN ' · verificar color' ELSE '' END,
  'espera:'||l.id||':'||v.id_vehiculo||':'||coalesce(stock.fecha,v.created_at),false
 FROM lista_espera_vehiculos l JOIN assigned c ON c.id=l.cliente_id JOIN vehiculos v ON v.modelo_id=l.modelo_id
 LEFT JOIN LATERAL (SELECT fecha FROM reposiciones_catalogo WHERE vehiculo_id=v.id_vehiculo ORDER BY id DESC LIMIT 1) stock ON true
 WHERE l.estado NOT IN ('Convertida','Cancelada') AND v.publicado AND v.estado_inventario='DISPONIBLE'
 AND (l.anio_preferido IS NULL OR v.anio=l.anio_preferido) AND (l.presupuesto_rd IS NULL OR v.precio_rd<=l.presupuesto_rd)
 AND (l.condicion IS NULL OR v.condicion::text=l.condicion) AND (l.sede_id IS NULL OR v.sede_id=l.sede_id)
 AND (l.version_preferida IS NULL OR strpos(lower(v.titulo),lower(l.version_preferida))>0)
), pending AS (
 SELECT e.*,c.nombre,r.dias FROM events e JOIN assigned c ON c.id=e.cliente JOIN reglas_reactivacion r ON r.clave=e.motivo AND r.activa
 WHERE CASE WHEN e.antiguedad THEN e.evento<=now()-make_interval(days=>r.dias) ELSE e.evento>=now()-make_interval(days=>r.dias) END
 AND NOT EXISTS (SELECT 1 FROM acciones_reactivacion a WHERE a.cliente_id=e.cliente AND a.motivo=e.motivo AND a.evidencia=e.evidencia)
)`;
r.use(perm('reactivacion:gestionar'));
r.get('/',a(async(req,res)=>{
 const offset=Math.max(0,Math.min(100000,parseInt(req.query.offset)||0)),query=text(req.query.q,100);
 const [current,history,rules]=await Promise.all([
  pool.query(candidates+" SELECT * FROM pending WHERE concat_ws(' ',nombre,detalle) ILIKE '%'||$3||'%' AND ($4='' OR motivo=$4) ORDER BY evento DESC,cliente,evidencia LIMIT 51 OFFSET $5",[...bind(req),query,text(req.query.motivo,30),offset]),
  pool.query(`SELECT a.*,u.nombre_completo cliente FROM acciones_reactivacion a JOIN usuarios u ON u.id_usuario=a.cliente_id
   WHERE ($1 OR a.asesor_id=$2) AND u.nombre_completo ILIKE '%'||$3||'%' ORDER BY a.id DESC LIMIT 50`,[...bind(req),query]),
  pool.query('SELECT clave,dias,activa FROM reglas_reactivacion ORDER BY clave')
 ]);
 res.json({items:current.rows.slice(0,50),next:current.rows.length>50,historial:history.rows,reglas:rules.rows});
}));
r.put('/reglas/:clave',perm('reactivacion:configurar'),a(async(req,res)=>{
 const n=Number(req.body.dias);
 if(!Number.isInteger(n)||n<1||n>365||typeof req.body.activa!=='boolean')throw fail(400,'La regla requiere un periodo de 1 a 365 días.');
 const row=await one(pool,'UPDATE reglas_reactivacion SET dias=$2,activa=$3 WHERE clave=$1 RETURNING clave',[req.params.clave,n,req.body.activa]);
 if(!row)throw fail(404,'Regla inexistente.');
 res.sendStatus(204);
}));
r.post('/',a(async(req,res)=>{
 const b=req.body,action=b.accion,client=id(b.cliente),reason=text(b.motivo,30),evidence=text(b.evidencia,400),result=text(b.resultado);
 if(!result||!['Contactado','Programado','Propuesta preparada','Descartado'].includes(action))throw fail(400,'Indica la acción y su resultado.');
 const due=action==='Programado'?date(b.fecha):null;
 if(due&&Date.parse(due)<=Date.now())throw fail(400,'Selecciona una fecha futura.');
 await tx(async db=>{
  const owner=await one(db,'SELECT asesor_id FROM perfiles_crm WHERE usuario_id=$1 AND asesor_id IS NOT NULL AND ($2 OR asesor_id=$3) FOR UPDATE',[client,...bind(req)]);
  if(!owner)throw fail(404,'Expediente no disponible.');
  const row=await one(db,candidates+' SELECT 1 FROM pending WHERE cliente=$3 AND motivo=$4 AND evidencia=$5',[...bind(req),client,reason,evidence]);
  if(!row)throw fail(409,'La recomendación cambió. Actualiza la lista.');
  await db.query('INSERT INTO acciones_reactivacion(cliente_id,asesor_id,motivo,evidencia,accion,resultado) VALUES($1,$2,$3,$4,$5,$6)',[client,owner.asesor_id,reason,evidence,action,result]);
  if(action!=='Descartado')await db.query('INSERT INTO notas_cliente_crm(usuario_id,autor_id,responsable_id,texto,vencimiento) VALUES($1,$2,$3,$4,$5)',[client,req.user.id,owner.asesor_id,result,due]);
 });
 res.sendStatus(204);
}));
export default r;
