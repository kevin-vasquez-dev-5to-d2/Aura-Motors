import {createHash,randomUUID} from 'node:crypto';
import express from 'express';
import {pool,one,tx} from '../db.js';
import {authenticated,perm} from '../middleware/auth.js';
import {asyncRoute as a,amount,fail,id,text} from '../services/util.js';
import {estimate,publicUnit,availableOption} from '../services/studio.js';
import {audit,notify} from '../repositories/operations.js';

const router=express.Router();
const hash=token=>createHash('sha256').update(token).digest('hex');
const customer=[authenticated,perm('studio:configurar')];
const administrator=[authenticated,perm('studio:gestionar')];
const name=(value,max)=>{const result=text(value,max);if(!result)throw fail(400,'Completa el nombre.');return result;};
function photo(value) {
 if(!value)return null;
 if(typeof value!=='string'||!/^\/(?:uploads\/vehicles|src\/assets\/images)\/[a-zA-Z0-9_.-]+\.(webp|jpg|jpeg|png)$/i.test(value))
  throw fail(400,'Indica una imagen del catálogo o de las cargas de vehículos.');
 return value;
}
router.get('/modelos',a(async(req,res)=>{
 const {rows}=await pool.query(`SELECT v.id_vehiculo id,v.titulo,v.anio,v.condicion,v.precio_rd,u.modalidad,
   m.nombre modelo,b.nombre marca,f.nombre||' · '||v.potencia_cv||' CV' motor,
   (SELECT imagen.url FROM vehiculo_imagenes imagen WHERE imagen.vehiculo_id=v.id_vehiculo ORDER BY imagen.es_principal DESC,imagen.orden LIMIT 1) imagen
   FROM studio_unidades u JOIN vehiculos v ON v.id_vehiculo=u.vehiculo_id
   JOIN modelos m ON m.id_modelo=v.modelo_id JOIN marcas b ON b.id_marca=m.marca_id JOIN tipos_combustible f ON f.id_combustible=v.combustible_id
   WHERE ${publicUnit} ORDER BY b.nombre,m.nombre,v.anio DESC,v.titulo`);
 res.json(rows);
}));
router.get('/modelos/:id',a(async(req,res)=>{
 const v=await one(pool,`SELECT v.id_vehiculo id,v.titulo,v.anio,v.condicion,u.modalidad,u.interior,
 (SELECT coalesce(json_agg(i.url ORDER BY i.es_principal DESC,i.orden),'[]') FROM vehiculo_imagenes i WHERE i.vehiculo_id=v.id_vehiculo) fotos
 FROM studio_unidades u JOIN vehiculos v ON v.id_vehiculo=u.vehiculo_id WHERE v.id_vehiculo=$1 AND ${publicUnit}`,[id(req.params.id)]);
 if(!v)throw fail(404,'Unidad no configurable.');
 const [options,rules]=await Promise.all([
  pool.query(`SELECT o.id,o.etapa,o.grupo,o.nombre,o.precio_rd,o.color,o.imagen FROM studio_opciones o
   WHERE o.vehiculo_id=$1 AND ${availableOption} AND ($2='Nuevo' OR o.accesorio) ORDER BY o.etapa,o.grupo,o.nombre`,[v.id,v.condicion]),
  pool.query('SELECT etapa,grupo,minimo,maximo FROM studio_reglas_grupo WHERE vehiculo_id=$1',[v.id])
 ]);
 res.json({...v,opciones:options.rows,reglas:rules.rows});
}));
router.post('/calcular',a(async(req,res)=>res.json(await estimate(pool,req.body.vehiculo,req.body.opciones,{preview:req.body.borrador===true}))));
router.get('/compartidas/:token',a(async(req,res)=>{
 const row=await one(pool,`SELECT estimacion FROM studio_configuraciones WHERE compartir_hash=$1 AND compartir_hasta>now() AND estado<>'Archivada'`,[hash(id(req.params.token).toLowerCase())]);
 if(!row)throw fail(404,'Enlace no disponible.');
 res.json(row.estimacion);
}));

async function owned(db,req){
 const row=await one(db,'SELECT * FROM studio_configuraciones WHERE id=$1 AND cliente_id=$2 FOR UPDATE',[id(req.params.id),req.user.id]);
 if(!row)throw fail(404,'Configuración no disponible.');
 return row;
}
router.get('/configuraciones',...customer,a(async(req,res)=>{
 const {rows}=await pool.query(`SELECT id,nombre,estado,estimacion,CASE WHEN compartir_hasta>now() THEN compartir_hasta END compartir_hasta,actualizado_en FROM studio_configuraciones
 WHERE cliente_id=$1 AND estado<>'Archivada' ORDER BY actualizado_en DESC LIMIT 100`,[req.user.id]);
 res.json(rows);
}));
async function store(db,req,current=null){
 const vehicle=req.body.vehiculo,options=req.body.opciones,summary=await estimate(db,vehicle,options);
 const label=name(req.body.nombre,100);
 const result=current?await one(db,`UPDATE studio_configuraciones SET vehiculo_id=$2,nombre=$3,estimacion=$4,actualizado_en=now(),compartir_hash=NULL,compartir_hasta=NULL WHERE id=$1 RETURNING id`,
 [current.id,vehicle,label,summary]):await one(db,`INSERT INTO studio_configuraciones(cliente_id,vehiculo_id,nombre,estimacion) VALUES($1,$2,$3,$4) RETURNING id`,
 [req.user.id,vehicle,label,summary]);
 if(current)await db.query('DELETE FROM studio_selecciones WHERE configuracion_id=$1',[result.id]);
 await db.query('INSERT INTO studio_selecciones(configuracion_id,opcion_id) SELECT $1,unnest($2::uuid[])',[result.id,options]);
 return result;
}
router.post('/configuraciones',...customer,a(async(req,res)=>res.status(201).json(await tx(db=>store(db,req)))));
router.patch('/configuraciones/:id',...customer,a(async(req,res)=>{
 const row=await tx(async db=>{const current=await owned(db,req);if(current.estado!=='Borrador')throw fail(409,'Duplica la configuración para editarla.');return store(db,req,current);});
 res.json(row);
}));
router.post('/configuraciones/:id/acciones',...customer,a(async(req,res)=>{
 const action=req.body.accion;
 const result=await tx(async db=>{
  const row=await owned(db,req);
  if(row.estado==='Archivada')throw fail(409,'La configuración está archivada.');
  if(action==='archivar'){
   if(row.estado!=='Borrador')throw fail(409,'Solo se archivan borradores.');
   await db.query("UPDATE studio_configuraciones SET estado='Archivada',compartir_hash=NULL,compartir_hasta=NULL WHERE id=$1",[row.id]);return {};
  }
  if(action==='compartir'){
   const token=randomUUID();
   const link=await one(db,"UPDATE studio_configuraciones SET compartir_hash=$2,compartir_hasta=now()+interval '30 days' WHERE id=$1 RETURNING compartir_hasta",[row.id,hash(token)]);
   return {compartir:token,...link};
  }
  if(action==='revocar'){
   await db.query('UPDATE studio_configuraciones SET compartir_hash=NULL,compartir_hasta=NULL WHERE id=$1',[row.id]);return {};
  }
  if(action==='duplicar'){
   const copy=await one(db,`INSERT INTO studio_configuraciones(cliente_id,vehiculo_id,nombre,estimacion)
     VALUES($1,$2,$3,$4) RETURNING id`,[req.user.id,row.vehiculo_id,('Copia de '+row.nombre).slice(0,100),row.estimacion]);
   await db.query('INSERT INTO studio_selecciones SELECT $1,opcion_id FROM studio_selecciones WHERE configuracion_id=$2',[copy.id,row.id]);
   return copy;
  }
  if(action!=='solicitar')throw fail(400,'Acción desconocida.');
  if(row.solicitud_id)return {id:row.id,solicitud:row.solicitud_id};
  const {rows}=await db.query('SELECT opcion_id FROM studio_selecciones WHERE configuracion_id=$1',[row.id]);
  const summary=await estimate(db,row.vehiculo_id,rows.map(r=>r.opcion_id));
  const amountLabel=summary.requiereCotizacion?'Subtotal conocido RD$ ':'Estimación RD$ ';
  const note=text('Aura Studio · '+summary.titulo+' · '+summary.modalidad+' · '+summary.opciones.map(o=>o.nombre).join(', ')+' · '+amountLabel+summary.total+' · '+row.id);
  const inquiry=await one(db,`CALL sp_crear_solicitud_contacto($1::text,$2::varchar,NULL,NULL,$3::uuid,$4::varchar,'INFORMACION'::enum_tipo_solicitud,$5::text)`,
    [req.accessToken,summary.sede,row.vehiculo_id,'Aura Studio',note]);
  await db.query("UPDATE studio_configuraciones SET estado='Solicitada',solicitud_id=$2,estimacion=$3,actualizado_en=now(),compartir_hash=NULL,compartir_hasta=NULL WHERE id=$1",[row.id,inquiry.p_solicitud_id,summary]);
  await notify(db,'inquiry','Configuración de Aura Studio',inquiry.p_codigo_seguimiento,'consultas',inquiry.p_solicitud_id);
  await db.query('INSERT INTO correo_consultas_pendiente(solicitud_id) VALUES ($1)',[inquiry.p_solicitud_id]);
  return {id:row.id,solicitud:inquiry.p_solicitud_id};
 });
 res.json(result);
}));
router.get('/solicitudes',authenticated,perm('studio:atender'),a(async(req,res)=>{
 const {rows}=await pool.query(`SELECT c.id,c.cliente_id,c.vehiculo_id,c.nombre,c.estimacion,c.actualizado_en,u.nombre_completo cliente,s.codigo_seguimiento
 FROM studio_configuraciones c JOIN usuarios u ON u.id_usuario=c.cliente_id JOIN solicitudes_contacto s ON s.id_solicitud=c.solicitud_id
 WHERE c.estado='Solicitada' AND ($1 OR s.asesor_asignado_id=$2 OR EXISTS(
  SELECT 1 FROM perfiles_crm p WHERE p.usuario_id=c.cliente_id AND p.asesor_id=$2))
 ORDER BY c.actualizado_en DESC LIMIT 100`,[req.user.roleCode==='ADMIN',req.user.id]);
 res.json(rows);
}));
router.get('/admin',...administrator,a(async(req,res)=>{
 const {rows}=await pool.query(`SELECT v.id_vehiculo id,v.titulo,v.condicion,coalesce(u.activa,false) activa,u.modalidad,u.interior
 FROM vehiculos v LEFT JOIN studio_unidades u ON u.vehiculo_id=v.id_vehiculo WHERE v.publicado OR u.vehiculo_id IS NOT NULL ORDER BY v.titulo`);
 res.json(rows);
}));
router.put('/admin/unidades/:id',...administrator,a(async(req,res)=>{
 const key=id(req.params.id),{activa,modalidad}=req.body;
 if(typeof activa!=='boolean'||!['Instalación en inventario','Sujeta a pedido','Ilustrativa'].includes(modalidad))throw fail(400,'Configuración de unidad inválida.');
 await pool.query(`INSERT INTO studio_unidades(vehiculo_id,activa,modalidad,interior) VALUES($1,$2,$3,$4) ON CONFLICT(vehiculo_id)
 DO UPDATE SET activa=excluded.activa,modalidad=excluded.modalidad,interior=excluded.interior`,[key,activa,modalidad,photo(req.body.interior)]);
 res.sendStatus(204);
}));
router.get('/admin/unidades/:id/opciones',...administrator,a(async(req,res)=>{
 const key=id(req.params.id);
 const [options,relations,rules,dependencies]=await Promise.all([
  pool.query(`SELECT o.*,count(s.configuracion_id)::int AS selecciones FROM studio_opciones o LEFT JOIN studio_selecciones s ON s.opcion_id=o.id
  WHERE o.vehiculo_id=$1 GROUP BY o.id ORDER BY o.etapa,o.grupo,o.nombre`,[key]),
  pool.query('SELECT p.* FROM studio_incompatibilidades p JOIN studio_opciones o ON o.id=p.primera WHERE o.vehiculo_id=$1',[key]),
  pool.query('SELECT etapa,grupo,minimo,maximo FROM studio_reglas_grupo WHERE vehiculo_id=$1',[key]),
  pool.query('SELECT opcion_id primera,requiere_id segunda FROM studio_dependencias WHERE vehiculo_id=$1',[key])]);
 res.json({opciones:options.rows,incompatibilidades:relations.rows,reglas:rules.rows,dependencias:dependencies.rows});
}));
router.put('/admin/unidades/:id/reglas-grupo',...administrator,a(async(req,res)=>{
 const key=id(req.params.id),{etapa,grupo,minimo,maximo}=req.body;
 if(!['Exterior','Interior','Tecnología'].includes(etapa)||typeof grupo!=='string'||!grupo.trim()||
   !Number.isInteger(minimo)||!Number.isInteger(maximo)||minimo<0||maximo<1||minimo>maximo||maximo>20)
   throw fail(400,'Indica un grupo y límites entre 0 y 20.');
 const row=await one(pool,`INSERT INTO studio_reglas_grupo(vehiculo_id,etapa,grupo,minimo,maximo)
  SELECT o.vehiculo_id,o.etapa,lower(o.grupo),$4,$5 FROM studio_opciones o
  WHERE o.vehiculo_id=$1 AND o.etapa=$2 AND lower(o.grupo)=lower($3) LIMIT 1
  ON CONFLICT(vehiculo_id,etapa,grupo) DO UPDATE SET minimo=excluded.minimo,maximo=excluded.maximo RETURNING grupo`,
  [key,etapa,grupo.trim(),minimo,maximo]);
 if(!row)throw fail(404,'El grupo no pertenece a esta unidad.');
 res.sendStatus(204);
}));
router.put('/admin/dependencias',...administrator,a(async(req,res)=>{
 const from=id(req.body.primera),to=id(req.body.segunda);
 if(from===to||typeof req.body.activa!=='boolean')throw fail(400,'Selecciona dos opciones diferentes.');
 if(!req.body.activa)await pool.query('DELETE FROM studio_dependencias WHERE opcion_id=$1 AND requiere_id=$2',[from,to]);
 else {
  const row=await one(pool,`INSERT INTO studio_dependencias(vehiculo_id,opcion_id,requiere_id)
   SELECT a.vehiculo_id,a.id,b.id FROM studio_opciones a JOIN studio_opciones b ON b.vehiculo_id=a.vehiculo_id AND b.id=$2
   WHERE a.id=$1 ON CONFLICT(opcion_id,requiere_id) DO UPDATE SET requiere_id=excluded.requiere_id RETURNING opcion_id`,[from,to]);
  if(!row)throw fail(400,'Las opciones deben pertenecer a la misma unidad.');
 }
 res.sendStatus(204);
}));
router.post('/admin/unidades/:id/opciones',...administrator,a(async(req,res)=>{
 const vehicle=id(req.params.id),b=req.body;
 if(!['Exterior','Interior','Tecnología'].includes(b.etapa)||typeof b.accesorio!=='boolean'||(b.color&&!/^#[\da-f]{6}$/i.test(b.color)))throw fail(400,'Datos de opción inválidos.');
 const result=await tx(async db=>{
  const unit=await one(db,`SELECT v.condicion FROM vehiculos v JOIN studio_unidades u ON u.vehiculo_id=v.id_vehiculo WHERE v.id_vehiculo=$1`,[vehicle]);
  if(!unit)throw fail(404,'Primero registra la unidad en Aura Studio.');
  if(unit.condicion!=='Nuevo'&&!b.accesorio)throw fail(409,'Los usados solo admiten accesorios autorizados.');
  const row=await one(db,`INSERT INTO studio_opciones(vehiculo_id,etapa,grupo,nombre,precio_rd,color,imagen,accesorio)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,[vehicle,b.etapa,name(b.grupo,80),name(b.nombre,100),b.precio===null?null:amount(b.precio),b.color||null,photo(b.imagen),b.accesorio]);
  await audit(db,req.user.id,'studio_opciones',row.id,'Opción creada','INSERT');
  return row;
 });
 res.status(201).json(result);
}));
router.patch('/admin/opciones/:id',...administrator,a(async(req,res)=>{
 const b=req.body;
 if(typeof b.activa!=='boolean')throw fail(400,'Estado inválido.');
 const key=id(req.params.id);
 const dates=['disponible_desde','disponible_hasta'].map(field=>{
  if(b[field]===undefined||b[field]===null||b[field]==='')return null;
  if(typeof b[field]!=='string'||!/(?:Z|[+-]\d{2}:\d{2})$/.test(b[field])||!Number.isFinite(Date.parse(b[field])))
   throw fail(400,'Indica la fecha y zona horaria de vigencia.');
  return new Date(b[field]).toISOString();
 });
 const row=await one(pool,`UPDATE studio_opciones SET activa=$2,precio_rd=CASE WHEN $10 THEN $3 ELSE precio_rd END,
  imagen=CASE WHEN $4 THEN $5 ELSE imagen END,
  disponible_desde=CASE WHEN $6 THEN $7 ELSE disponible_desde END,
  disponible_hasta=CASE WHEN $8 THEN $9 ELSE disponible_hasta END WHERE id=$1 RETURNING id`,
  [key,b.activa,b.precio==null?null:amount(b.precio),b.imagen!==undefined,photo(b.imagen),
   b.disponible_desde!==undefined,dates[0],b.disponible_hasta!==undefined,dates[1],b.precio!==undefined]);
 if(!row)throw fail(404,'Opción no disponible.');
 res.sendStatus(204);
}));
router.put('/admin/incompatibilidades',...administrator,a(async(req,res)=>{
 const ids=[id(req.body.primera),id(req.body.segunda)].sort();
 if(ids[0]===ids[1]||typeof req.body.activa!=='boolean')throw fail(400,'Selecciona dos opciones diferentes.');
 if(req.body.activa){
  const row=await one(pool,`INSERT INTO studio_incompatibilidades
    SELECT a.id,b.id FROM studio_opciones a JOIN studio_opciones b ON b.vehiculo_id=a.vehiculo_id AND b.id=$2
    WHERE a.id=$1 ON CONFLICT(primera,segunda) DO UPDATE SET segunda=excluded.segunda RETURNING primera`,ids);
  if(!row)throw fail(400,'Las opciones deben pertenecer a la misma unidad.');
 }else await pool.query('DELETE FROM studio_incompatibilidades WHERE primera=$1 AND segunda=$2',ids);
 res.sendStatus(204);
}));
export default router;
