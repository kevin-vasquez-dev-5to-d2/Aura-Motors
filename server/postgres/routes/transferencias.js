import express from 'express';
import {pool,one,tx} from '../db.js';
import {perm} from '../middleware/auth.js';
import {asyncRoute as a,fail,id,text} from '../services/util.js';
import {audit} from '../repositories/operations.js';

const r=express.Router(), admin=req=>req.user.permissions.includes('transferencias:resolver');
const operations={
 oportunidad:['oportunidades_comerciales','id','cliente_id','asesor_id','etapa<8','codigo::text'],
 cotizacion:['cotizaciones','id','cliente_id','asesor_id',"estado='Borrador' AND autorizacion_id IS NULL",'numero::text'],
 tasacion:['tasaciones','id','cliente_id','asesor_id',"estado NOT IN ('Completada','Cancelada','Oferta rechazada')","marca||' '||modelo"],
 consulta:['solicitudes_contacto','id_solicitud','usuario_id','asesor_asignado_id',"estado NOT IN ('CERRADA','CANCELADA')",'codigo_seguimiento'],
 tarea:['notas_cliente_crm','id','usuario_id','coalesce(responsable_id,autor_id)','vencimiento IS NOT NULL AND completado_en IS NULL','texto']
};
async function validateCommercialLinks(db, client, origin, selected) {
 const opportunityIds=selected.filter(([type])=>type==='oportunidad').map(([,key])=>key);
 const quoteIds=selected.filter(([type])=>type==='cotizacion').map(([,key])=>key);
 const unresolved=await one(db,`SELECT 1 FROM oportunidades_comerciales WHERE cliente_id=$1 AND asesor_id=$2
   AND etapa<8 AND venta_id IS NULL AND NOT(id=ANY($3::uuid[]))
   UNION ALL SELECT 1 FROM cotizaciones WHERE cliente_id=$1 AND asesor_id=$2 AND venta_id IS NULL
   AND (estado='Borrador' OR (estado IN ('Emitida','Enviada','Aceptada','Convertida') AND vence_en>now()))
   AND NOT(id=ANY($4::uuid[])) LIMIT 1`,[client,origin,opportunityIds,quoteIds]);
 if(unresolved)throw fail(409,'Incluye las oportunidades y borradores abiertos del asesor de origen, o resuelve los que no se puedan transferir.');
 if(!opportunityIds.length&&!quoteIds.length)return;
 const {rows}=await db.query(`SELECT o.id,o.cotizacion_id,o.reserva_id,
   EXISTS(SELECT 1 FROM simulaciones_financiamiento f WHERE f.oportunidad_id=o.id) financiamiento,
   EXISTS(SELECT 1 FROM autorizaciones_comerciales a WHERE a.oportunidad_id=o.id
     AND a.estado IN ('Pendiente','En revisión','Aprobada') AND a.expira_en>now()) autorizacion
   FROM oportunidades_comerciales o WHERE o.cliente_id=$1
   AND (o.id=ANY($2::uuid[]) OR o.cotizacion_id=ANY($3::uuid[])) ORDER BY o.id FOR UPDATE OF o`,[client,opportunityIds,quoteIds]);
 if(rows.some(o=>o.reserva_id||o.financiamiento||o.autorizacion))throw fail(409,'La oportunidad tiene una reserva, financiamiento o autorización que requiere revisión antes de trasladarla.');
 if(rows.some(o=>o.cotizacion_id&&(!opportunityIds.includes(o.id)||!quoteIds.includes(o.cotizacion_id))))
   throw fail(409,'Selecciona juntos el borrador y la oportunidad vinculados.');
 if(quoteIds.length && await one(db,`SELECT 1 FROM autorizaciones_comerciales a WHERE a.cotizacion_id=ANY($1::uuid[])
   AND a.estado IN ('Pendiente','En revisión','Aprobada') AND a.expira_en>now() LIMIT 1`,[quoteIds]))
   throw fail(409,'Un borrador tiene una autorización vigente y requiere revisión antes del traslado.');
}
const required=(value,max)=>{const result=text(value,max);if(!result)throw fail(400,'Completa el motivo y el resumen.');return result;};
const offset=value=>Math.max(0,Math.min(100000,parseInt(value)||0));
const advisorSql=`SELECT u.id_usuario id,u.nombre_completo nombre FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id
 WHERE u.activo AND u.correo_verificado AND r.codigo='ASESOR_CONCIERGE'`;
r.use(perm('transferencias:solicitar'));
r.get('/opciones',a(async(req,res)=>{
 const [clients,advisors]=await Promise.all([
  pool.query(`SELECT p.usuario_id id,u.nombre_completo nombre,p.asesor_id FROM perfiles_crm p JOIN usuarios u ON u.id_usuario=p.usuario_id
   WHERE ($1 OR p.asesor_id=$2) AND p.asesor_id IS NOT NULL AND u.nombre_completo ILIKE '%'||$3||'%' ORDER BY nombre LIMIT 100`,
   [admin(req),req.user.id,text(req.query.q,100)]),
  pool.query(advisorSql+' ORDER BY nombre')
 ]);
 res.json({clientes:clients.rows,asesores:advisors.rows});
}));
r.get('/operaciones/:cliente',a(async(req,res)=>{
 const customer=await one(pool,'SELECT asesor_id FROM perfiles_crm WHERE usuario_id=$1 AND asesor_id IS NOT NULL AND ($2 OR asesor_id=$3)',
  [id(req.params.cliente),admin(req),req.user.id]);
 if(!customer)throw fail(404,'Expediente no disponible.');
 const rows=await Promise.all(Object.entries(operations).map(async ([type,[table,pk,client,owner,condition,label]])=>{
  const {rows}=await pool.query(`SELECT ${pk} id,${label} nombre FROM ${table} WHERE ${client}=$1 AND ${owner}=$2 AND ${condition} ORDER BY ${pk} LIMIT 100`,[req.params.cliente,customer.asesor_id]);
  return rows.map(row=>({...row,tipo:type}));
 }));
 res.json(rows.flat());
}));
r.get('/',a(async(req,res)=>{
 const state=text(req.query.estado,30);
 if(state&&!['Pendiente','Aprobada','Rechazada'].includes(state))throw fail(400,'Estado inválido.');
 const {rows}=await pool.query(`SELECT t.*,u.nombre_completo cliente,o.nombre_completo origen,d.nombre_completo destino,review.nombre_completo autorizador,
 (SELECT count(*)::int FROM transferencia_operaciones x WHERE x.transferencia_id=t.id) operaciones,
 (SELECT coalesce(json_agg(json_build_object('tipo',x.tipo,'referencia',x.referencia) ORDER BY x.tipo,x.referencia),'[]') FROM (
  SELECT CASE WHEN l.oportunidad_id IS NOT NULL THEN 'Oportunidad' WHEN l.cotizacion_id IS NOT NULL THEN 'Cotización'
   WHEN l.tasacion_id IS NOT NULL THEN 'Tasación' WHEN l.consulta_id IS NOT NULL THEN 'Consulta' ELSE 'Seguimiento' END tipo,
   coalesce('OP-'||o.codigo,'COT-'||q.numero,ta.marca||' '||ta.modelo,c.codigo_seguimiento,n.texto) referencia
  FROM transferencia_operaciones l LEFT JOIN oportunidades_comerciales o ON o.id=l.oportunidad_id
  LEFT JOIN cotizaciones q ON q.id=l.cotizacion_id LEFT JOIN tasaciones ta ON ta.id=l.tasacion_id
  LEFT JOIN solicitudes_contacto c ON c.id_solicitud=l.consulta_id LEFT JOIN notas_cliente_crm n ON n.id=l.tarea_id
  WHERE l.transferencia_id=t.id
 ) x) detalle_operaciones
 FROM transferencias_expedientes t JOIN usuarios u ON u.id_usuario=t.cliente_id JOIN usuarios o ON o.id_usuario=t.origen_id
 JOIN usuarios d ON d.id_usuario=t.destino_id LEFT JOIN usuarios review ON review.id_usuario=t.resuelta_por
 WHERE ($1 OR t.solicitante_id=$2 OR t.origen_id=$2 OR (t.destino_id=$2 AND t.estado='Aprobada'))
 AND ($3='' OR t.estado=$3) AND concat_ws(' ',u.nombre_completo,o.nombre_completo,d.nombre_completo) ILIKE '%'||$4||'%'
 ORDER BY t.solicitada_en DESC,t.id LIMIT 51 OFFSET $5`,[admin(req),req.user.id,state,text(req.query.q,100),offset(req.query.offset)]);
 res.json({items:rows.slice(0,50),next:rows.length>50});
}));
r.post('/',a(async(req,res)=>{
 const b=req.body,client=id(b.cliente_id),destination=id(b.destino_id);
 if(!Array.isArray(b.operaciones)||b.operaciones.length>200)throw fail(400,'Selecciona hasta 200 operaciones.');
 const selected=b.operaciones.map(row=>{
  if(!Object.hasOwn(operations,row?.tipo))throw fail(400,'Tipo de operación inválido.');
  return [row.tipo,id(row.id)];
 });
 if(new Set(selected.map(row=>row.join('/'))).size!==selected.length)throw fail(400,'Hay operaciones repetidas.');
 const result=await tx(async db=>{
  const owner=await one(db,'SELECT asesor_id FROM perfiles_crm WHERE usuario_id=$1 AND asesor_id IS NOT NULL AND ($2 OR asesor_id=$3) FOR UPDATE',[client,admin(req),req.user.id]);
  if(!owner)throw fail(404,'Expediente no disponible.');
  if(owner.asesor_id===destination||!await one(db,advisorSql+' AND u.id_usuario=$1',[destination]))throw fail(400,'Selecciona otro asesor activo.');
  await validateCommercialLinks(db,client,owner.asesor_id,selected);
  const record=await one(db,`INSERT INTO transferencias_expedientes(cliente_id,origen_id,destino_id,solicitante_id,motivo,resumen,tareas)
   VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id`,
   [client,owner.asesor_id,destination,req.user.id,required(b.motivo,500),required(b.resumen,2000),text(b.tareas)]);
  if(!record)throw fail(409,'Ya existe una transferencia pendiente.');
  for(const [type,key] of selected){
   const [table,pk,customer,advisor,condition]=operations[type];
   if(!await one(db,`SELECT 1 FROM ${table} WHERE ${pk}=$1 AND ${customer}=$2 AND ${advisor}=$3 AND ${condition}`,[key,client,owner.asesor_id]))
    throw fail(409,'Una operación no pertenece al expediente o ya no puede transferirse.');
   await db.query(`INSERT INTO transferencia_operaciones(transferencia_id,${type}_id) VALUES($1,$2)`,[record.id,key]);
  }
  await audit(db,req.user.id,'transferencias_expedientes',record.id,'Transferencia solicitada','INSERT');
  return record;
 });
 res.status(201).json(result);
}));
r.patch('/:id',perm('transferencias:resolver'),a(async(req,res)=>{
 const key=id(req.params.id),state=req.body.estado,reason=required(req.body.decision,500);
 if(!['Aprobada','Rechazada'].includes(state))throw fail(400,'Decisión inválida.');
 await tx(async db=>{
  const transfer=await one(db,'SELECT * FROM transferencias_expedientes WHERE id=$1 FOR UPDATE',[key]);
  if(!transfer)throw fail(404,'Transferencia no disponible.');
  if(transfer.estado!=='Pendiente')throw fail(409,'Ya se resolvió la transferencia.');
  if(transfer.solicitante_id===req.user.id&&transfer.origen_id===req.user.id)throw fail(403,'La transferencia propia requiere revisión independiente.');
  if(state==='Aprobada'){
   const owner=await one(db,'SELECT asesor_id FROM perfiles_crm WHERE usuario_id=$1 FOR UPDATE',[transfer.cliente_id]);
   if(owner?.asesor_id!==transfer.origen_id||!await one(db,advisorSql+' AND u.id_usuario=$1 FOR SHARE OF u',[transfer.destino_id]))
    throw fail(409,'Cambió la asignación o el destino ya no está activo.');
   const {rows}=await db.query('SELECT * FROM transferencia_operaciones WHERE transferencia_id=$1 ORDER BY oportunidad_id,cotizacion_id,tasacion_id,consulta_id,tarea_id',[key]);
   const selected=rows.map(row=>{
    const type=Object.keys(operations).find(kind=>row[kind+'_id']);
    return [type,row[type+'_id']];
   });
   await validateCommercialLinks(db,transfer.cliente_id,transfer.origen_id,selected);
   for(const [type,operationId] of selected){
    const [table,pk,customer,advisor,condition]=operations[type];
    const target=type==='tarea'?'responsable_id':advisor;
    const updated=await one(db,`UPDATE ${table} SET ${target}=$4 WHERE ${pk}=$1 AND ${customer}=$2 AND ${advisor}=$3 AND ${condition} RETURNING ${pk}`,
     [operationId,transfer.cliente_id,transfer.origen_id,transfer.destino_id]);
    if(!updated)throw fail(409,'Una operación seleccionada cambió. Rechaza la solicitud y vuelve a prepararla.');
   }
   await db.query('UPDATE perfiles_crm SET asesor_id=$2 WHERE usuario_id=$1',[transfer.cliente_id,transfer.destino_id]);
  }
  await db.query('UPDATE transferencias_expedientes SET estado=$2,resuelta_en=now(),resuelta_por=$3,decision=$4 WHERE id=$1',[key,state,req.user.id,reason]);
  await db.query(`INSERT INTO notificaciones(tipo,titulo,mensaje,modulo,entidad_id) VALUES('transferencia','Transferencia de expediente',$2,'transferencias',$1)`,
   [key,'Transferencia '+state.toLowerCase()+'. Consulta el expediente en Transferencias.']);
  await audit(db,req.user.id,'transferencias_expedientes',key,'Transferencia '+state,'UPDATE');
 });
 res.sendStatus(204);
}));
export default r;
