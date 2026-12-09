import express from 'express';
import {pool,one,tx} from '../db.js';
import {authenticated,perm} from '../middleware/auth.js';
import {asyncRoute as a,id,fail,text,amount} from '../services/util.js';

const router=express.Router(),types=['Descuento','Precio','Accesorio','Bonificación','Reserva','Vigencia'];
router.use(authenticated,perm('autorizaciones:solicitar'));
const isAdmin=req=>req.user.permissions.includes('autorizaciones:resolver');
router.get('/opciones',a(async(req,res)=>{
 const params=[isAdmin(req),req.user.id];
 const [quotes,ops]=await Promise.all([
  pool.query("SELECT id,'COT-'||numero AS nombre FROM cotizaciones WHERE ($1 OR asesor_id=$2) AND estado='Borrador' ORDER BY creada_en DESC LIMIT 100",params),
  pool.query("SELECT id,'OP-'||codigo AS nombre FROM oportunidades_comerciales WHERE ($1 OR asesor_id=$2) AND etapa<8 ORDER BY creada_en DESC LIMIT 100",params)
 ]);
 res.json({cotizaciones:quotes.rows,oportunidades:ops.rows,tipos:types});
}));
router.get('/',a(async(req,res)=>{
 const {rows}=await pool.query(`SELECT a.*,u.nombre_completo solicitante,coalesce(a.cotizacion_id,o.cotizacion_id) borrador_id,
  COALESCE('COT-'||c.numero,'OP-'||o.codigo) operacion,
  CASE WHEN a.expira_en<=now() AND a.estado IN('Pendiente','En revisión','Aprobada') AND used.id IS NULL THEN 'Vencida' ELSE a.estado END estado_actual,
  used.id IS NOT NULL aplicada,
  CASE WHEN a.tipo='Precio' THEN a.valor_original-a.valor_solicitado
       WHEN a.tipo IN ('Descuento','Bonificación','Accesorio') THEN a.valor_solicitado-a.valor_original END impacto_estimado_rd,
  (SELECT coalesce(json_agg(json_build_object('estado',h.estado,'nota',h.nota,'fecha',h.fecha) ORDER BY h.id DESC),'[]')
   FROM historial_autorizaciones h WHERE h.autorizacion_id=a.id) historial
 FROM autorizaciones_comerciales a JOIN usuarios u ON u.id_usuario=a.solicitante_id
 LEFT JOIN cotizaciones c ON c.id=a.cotizacion_id LEFT JOIN oportunidades_comerciales o ON o.id=a.oportunidad_id
 LEFT JOIN cotizaciones used ON used.autorizacion_id=a.id
 WHERE ($1 OR a.solicitante_id=$2) AND concat_ws(' ',u.nombre_completo,a.tipo,a.numero::text,c.numero::text,o.codigo::text,a.justificacion) ILIKE '%'||$3||'%'
 AND ($4='' OR $4=(CASE WHEN a.expira_en<=now() AND a.estado IN('Pendiente','En revisión','Aprobada') AND used.id IS NULL THEN 'Vencida' ELSE a.estado END))
 ORDER BY a.creada_en DESC LIMIT 100`,[isAdmin(req),req.user.id,text(req.query.q,100),text(req.query.estado,30)]);
 res.json(rows);
}));
router.post('/',a(async(req,res)=>{
 const b=req.body,quote=b.cotizacion_id?id(b.cotizacion_id):null,opp=b.oportunidad_id?id(b.oportunidad_id):null,reason=text(b.justificacion);
 if(Boolean(quote)===Boolean(opp)||!types.includes(b.tipo)||!reason)throw fail(400,'Selecciona una operación, un tipo y una justificación.');
 const detail=text(b.detalle_condicion,120);
 if(b.tipo==='Accesorio'&&!detail)throw fail(400,'Identifica el accesorio incluido.');
 const row=await tx(async db=>{
  const index=quote?await one(db,"SELECT datos FROM cotizaciones WHERE id=$1 AND asesor_id=$2 AND estado='Borrador' FOR UPDATE",[quote,req.user.id]):
   await one(db,'SELECT id FROM oportunidades_comerciales WHERE id=$1 AND asesor_id=$2 AND etapa<8',[opp,req.user.id]);
  if(!index)throw fail(404,'Operación no disponible.');
  if(quote&&index.datos.moneda!=='RD')throw fail(409,'La condición comercial requiere una cotización en RD$.');
  const old=quote&&['Descuento','Precio','Vigencia','Bonificación','Reserva'].includes(b.tipo)?index.datos[{Descuento:'descuento',Precio:'precio',Vigencia:'dias',Bonificación:'descuento',Reserva:'separacion'}[b.tipo]]:amount(b.valor_original);
  const value=amount(b.valor_solicitado,b.tipo==='Precio'?0.01:0);
  if(b.tipo==='Vigencia'&&(!Number.isInteger(value)||value<1||value>365||(quote&&value<=Number(old))))throw fail(400,'Indica una extensión válida de hasta 365 días.');
  const request=await one(db,`INSERT INTO autorizaciones_comerciales(solicitante_id,cotizacion_id,oportunidad_id,tipo,valor_original,valor_solicitado,justificacion,expira_en,detalle_condicion)
   VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '7 days',$8) RETURNING id`,[req.user.id,quote,opp,b.tipo,old,value,reason,detail||null]);
  await db.query("INSERT INTO historial_autorizaciones(autorizacion_id,responsable_id,estado,nota) VALUES($1,$2,'Pendiente',$3)",[request.id,req.user.id,reason]);
  await db.query("INSERT INTO notificaciones(tipo,titulo,mensaje,modulo,entidad_id) VALUES('autorizacion','Solicitud de autorización comercial',$2,'autorizaciones',$1)",[request.id,'Solicitud pendiente de revisión · '+b.tipo]);
  return request;
 });
 res.status(201).json(row);
}));
router.patch('/:id',a(async(req,res)=>{
 const state=req.body.estado,note=text(req.body.nota);
 if(!note||!['En revisión','Aprobada','Rechazada','Cancelada'].includes(state))throw fail(400,'Indica la decisión y el motivo.');
 await tx(async db=>{
  const row=await one(db,'SELECT * FROM autorizaciones_comerciales WHERE id=$1 AND ($2 OR solicitante_id=$3) FOR UPDATE',[id(req.params.id),isAdmin(req),req.user.id]);
  if(!row)throw fail(404,'Solicitud no disponible.');
  if(state!=='Cancelada'&&(!isAdmin(req)||row.solicitante_id===req.user.id))throw fail(403,'La solicitud requiere revisión de otro administrador autorizado.');
  if(!['Pendiente','En revisión'].includes(row.estado)||row.expira_en<=new Date())throw fail(409,'La solicitud ya se resolvió o venció.');
  await db.query('UPDATE autorizaciones_comerciales SET estado=$2 WHERE id=$1',[row.id,state]);
  await db.query('INSERT INTO historial_autorizaciones(autorizacion_id,responsable_id,estado,nota) VALUES($1,$2,$3,$4)',[row.id,req.user.id,state,note]);
  if(state!=='Cancelada'){
   const message='Autorización AC-'+row.numero+' · '+state;
   await db.query("INSERT INTO avisos_cliente(cliente_id,mensaje,origen_comercial) VALUES($1,$2,NULL)",[row.solicitante_id,message]);
   await db.query("INSERT INTO notificaciones(tipo,titulo,mensaje,modulo,entidad_id) VALUES('autorizacion','Autorización comercial',$2,'autorizaciones',$1)",[row.id,message]);
  }
 });
 res.sendStatus(204);
}));
export default router;
