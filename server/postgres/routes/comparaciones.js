import express from 'express';
import {pool,one,tx} from '../db.js';
import {authenticated,perm} from '../middleware/auth.js';
import {asyncRoute as a,fail,id,text} from '../services/util.js';
import {notify} from '../repositories/operations.js';

const r=express.Router();
r.use(authenticated,(req,res,next)=>req.user.permissions.some(p=>['comparaciones:propia','comparaciones:gestionar'].includes(p))?next():next(fail(403,'Acceso denegado')));
const scope=`($1='ADMIN' OR ($1='CLIENTE_VIP' AND c.cliente_id=$2 AND publicada_en IS NOT NULL)
 OR ($1='ASESOR_CONCIERGE' AND c.asesor_id=$2 AND EXISTS(SELECT 1 FROM perfiles_crm p WHERE p.usuario_id=c.cliente_id AND p.asesor_id=$2)))`;
const keys=req=>[req.user.roleCode,req.user.id];
r.get('/opciones',perm('comparaciones:gestionar'),a(async(req,res)=>{
 const [clients,stock]=await Promise.all([
  pool.query(`SELECT u.id_usuario id,u.nombre_completo nombre FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id
   LEFT JOIN perfiles_crm p ON p.usuario_id=u.id_usuario WHERE u.activo AND r.codigo='CLIENTE_VIP' AND ($1='ADMIN' OR p.asesor_id=$2) ORDER BY nombre LIMIT 500`,keys(req)),
  pool.query("SELECT id_vehiculo id,titulo nombre FROM vehiculos WHERE publicado AND estado_inventario='DISPONIBLE' ORDER BY titulo LIMIT 500")
 ]);
 res.json({clientes:clients.rows,vehiculos:stock.rows});
}));
r.get('/',a(async(req,res)=>{
 const offset=Math.min(100000,Math.max(0,parseInt(req.query.offset)||0));
 const {rows}=await pool.query(`SELECT c.*,u.nombre_completo cliente,staff.nombre_completo asesor,
 (SELECT json_agg(d ORDER BY d.posicion) FROM comparacion_comercial_detalles d WHERE d.comparacion_id=c.id) detalles
 FROM comparaciones_comerciales c JOIN usuarios u ON u.id_usuario=c.cliente_id JOIN usuarios staff ON staff.id_usuario=c.asesor_id
 WHERE ${scope} AND c.titulo ILIKE '%'||$3||'%' ORDER BY c.creada_en DESC LIMIT 31 OFFSET $4`,[...keys(req),text(req.query.q,120),offset]);
 res.json({items:rows.slice(0,30),next:rows.length>30});
}));
r.get('/:id',perm('comparaciones:propia'),a(async(req,res)=>{
 const row=await one(pool,`SELECT c.id,c.titulo,c.observaciones,c.publicada_en,c.preferencia,c.informacion_solicitada_en,
  staff.nombre_completo asesor,
  (SELECT json_agg(to_jsonb(d)||jsonb_build_object('ficha',
     CASE WHEN v.publicado AND v.estado_inventario IN ('DISPONIBLE','RESERVADO')
          THEN jsonb_build_object('imagen',f.imagen_principal_url,'anio',f.anio,'transmision',f.transmision,
           'combustible',f.combustible,'potencia',f.potencia_cv,'estado',v.estado_inventario)
          ELSE NULL END) ORDER BY d.posicion)
   FROM comparacion_comercial_detalles d JOIN vehiculos v ON v.id_vehiculo=d.vehiculo_id
   LEFT JOIN vw_catalogo_vehiculos_completo f ON f.id_vehiculo=v.id_vehiculo WHERE d.comparacion_id=c.id) detalles
 FROM comparaciones_comerciales c JOIN usuarios staff ON staff.id_usuario=c.asesor_id
 WHERE ${scope} AND c.id=$3`,[...keys(req),id(req.params.id)]);
 if(!row)throw fail(404,'Comparación no disponible.');
 res.json(row);
}));
r.post('/',perm('comparaciones:gestionar'),a(async(req,res)=>{
 const b=req.body,client=id(b.cliente),title=text(b.titulo,120);
 if(!title||!Array.isArray(b.detalles)||b.detalles.length<2||b.detalles.length>3)throw fail(400,'Selecciona dos o tres unidades y un título.');
 const vehicles=b.detalles.map(d=>id(d?.vehiculo));
 if(new Set(vehicles).size!==vehicles.length)throw fail(400,'Cada unidad se selecciona una sola vez.');
 const row=await tx(async db=>{
  const person=await one(db,`SELECT u.id_usuario FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id LEFT JOIN perfiles_crm p ON p.usuario_id=u.id_usuario
   WHERE u.id_usuario=$1 AND u.activo AND r.codigo='CLIENTE_VIP' AND ($2='ADMIN' OR p.asesor_id=$3)`,[client,...keys(req)]);
  if(!person)throw fail(404,'Cliente fuera de tu cartera.');
  const {rows}=await db.query("SELECT id_vehiculo,titulo,precio_rd FROM vehiculos WHERE id_vehiculo=ANY($1::uuid[]) AND publicado AND estado_inventario='DISPONIBLE'",[vehicles]);
  if(rows.length!==vehicles.length)throw fail(409,'Alguna unidad ya no está disponible.');
  const saved=await one(db,'INSERT INTO comparaciones_comerciales(cliente_id,asesor_id,titulo,observaciones,publicada_en) VALUES($1,$2,$3,$4,CASE WHEN $5 THEN now() END) RETURNING id',[client,req.user.id,title,text(b.observaciones),b.publicar===true]);
  for(const [index,d] of b.detalles.entries()){
   const vehicle=rows.find(x=>x.id_vehiculo===d.vehiculo),fields=['recomendacion','ventajas','consideraciones','diferencias_tecnicas','diferencias_economicas','financiamiento'].map(k=>text(d[k],1000));
   if(!fields[0])throw fail(400,'Incluye el motivo de recomendación de cada unidad.');
   await db.query(`INSERT INTO comparacion_comercial_detalles(comparacion_id,vehiculo_id,posicion,titulo,precio_rd,recomendacion,ventajas,consideraciones,diferencias_tecnicas,diferencias_economicas,financiamiento)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,[saved.id,d.vehiculo,index+1,vehicle.titulo,vehicle.precio_rd,...fields]);
  }
  if(b.publicar===true)await db.query("INSERT INTO avisos_cliente(cliente_id,mensaje) VALUES($1,'Tu equipo comercial preparó una comparación personalizada. Está disponible en Mi Aura.')",[client]);
  return saved;
 });
 res.status(201).json(row);
}));
r.patch('/:id/publicar',perm('comparaciones:gestionar'),a(async(req,res)=>{
 await tx(async db=>{
  const row=await one(db,`SELECT c.id,c.cliente_id,c.publicada_en FROM comparaciones_comerciales c WHERE ${scope} AND c.id=$3 FOR UPDATE`,[...keys(req),id(req.params.id)]);
  if(!row)throw fail(404,'Comparación no disponible.');
  if(row.publicada_en)return;
  await db.query('UPDATE comparaciones_comerciales SET publicada_en=now() WHERE id=$1',[row.id]);
  await db.query("INSERT INTO avisos_cliente(cliente_id,mensaje) VALUES($1,'Tu equipo comercial preparó una comparación personalizada. Está disponible en Mi Aura.')",[row.cliente_id]);
 });
 res.sendStatus(204);
}));
r.patch('/:id/respuesta',perm('comparaciones:propia'),a(async(req,res)=>{
 const favorite=req.body.preferencia?id(req.body.preferencia):null,info=req.body.informacion===true;
 if(!favorite&&!info)throw fail(400,'Indica una preferencia o solicita información.');
 await tx(async db=>{
  const row=await one(db,`SELECT c.id,c.titulo,c.informacion_solicitada_en FROM comparaciones_comerciales c WHERE ${scope} AND c.id=$3 FOR UPDATE`,[...keys(req),id(req.params.id)]);
  if(!row)throw fail(404,'Comparación no disponible.');
  if(favorite&&!await one(db,'SELECT 1 FROM comparacion_comercial_detalles WHERE comparacion_id=$1 AND vehiculo_id=$2',[row.id,favorite]))throw fail(400,'La unidad no pertenece a la comparación.');
  await db.query('UPDATE comparaciones_comerciales SET preferencia=coalesce($2,preferencia),informacion_solicitada_en=CASE WHEN $3 THEN coalesce(informacion_solicitada_en,now()) ELSE informacion_solicitada_en END WHERE id=$1',[row.id,favorite,info]);
  if(info&&!row.informacion_solicitada_en)await notify(db,'comparacion','Información sobre comparación','El cliente solicitó información adicional.','comparaciones',row.id);
 });
 res.sendStatus(204);
}));
export default r;
