import express from 'express';
import {pool,one,tx} from '../db.js';
import {perm} from '../middleware/auth.js';
import {asyncRoute as a,fail,id,text} from '../services/util.js';
import {audit} from '../repositories/operations.js';

export const recepcion=express.Router(), pruebas=express.Router();
const admin=req=>req.user.roleCode==='ADMIN';
const scope=`($1 OR c.asesor_id=$2 OR (c.asesor_id IS NULL AND c.sede_id=$3))`;
const params=req=>[admin(req),req.user.id,req.user.branchId];
const joins=`FROM reservas_citas c JOIN usuarios u ON u.id_usuario=c.usuario_id
 JOIN vehiculos v ON v.id_vehiculo=c.vehiculo_id JOIN sedes_ateliers s ON s.id_sede=c.sede_id
 LEFT JOIN usuarios z ON z.id_usuario=c.asesor_id`;
const dayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santo_Domingo',year:'numeric',month:'2-digit',day:'2-digit'});
const day=value=>{
 const date=value||dayFormat.format(new Date());
 if(!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)throw fail(400,'Fecha inválida.');
 return date;
};
const offset=value=>Math.max(0,Math.min(100000,parseInt(value)||0));
const required=(value,max)=>{const result=text(value,max);if(!result)throw fail(400,'Completa los campos requeridos.');return result;};
const number=(value,max)=>{
 const n=Number(value);
 if(value===''||value==null||typeof value==='boolean'||!Number.isInteger(n)||n<0||n>max)throw fail(400,'Valor numérico inválido.');
 return n;
};
recepcion.use(perm('recepcion:gestionar'));
recepcion.get('/',a(async(req,res)=>{
 const from=day(req.query.desde),to=day(req.query.hasta||from);
 if(to<from||Date.parse(to)-Date.parse(from)>31*86400000)throw fail(400,'Selecciona un periodo de hasta 31 días.');
 const sede=req.query.sede?number(req.query.sede,2147483647):null;
 const stale="c.fecha_hora_cita<now()-interval '15 minutes' AND c.estado IN ('SOLICITADA','CONFIRMADA')";
 const select=`SELECT c.id_reserva id,c.codigo_reserva codigo,u.nombre_completo cliente,v.titulo vehiculo,s.nombre_comercial sede,
 z.nombre_completo asesor,r.nombre_completo responsable,c.fecha_hora_cita fecha,c.tipo_cita tipo,c.estado estado_cita,
 coalesce(t.estado,CASE WHEN ${stale} THEN 'Retrasado' ELSE 'Esperado' END) estado,
 t.llegada,t.inicio,t.fin,t.resultado,t.observaciones,
 CASE WHEN t.llegada IS NOT NULL THEN floor(extract(epoch FROM (coalesce(t.inicio,now())-t.llegada))/60)::int END espera
 ${joins} LEFT JOIN asistencia_comercial t ON t.cita_id=c.id_reserva LEFT JOIN usuarios r ON r.id_usuario=t.responsable_id
 WHERE ${scope} AND c.tipo_cita<>'RESERVA_COMPRA' AND (c.estado NOT IN ('CANCELADA','EXPIRADA') OR t.cita_id IS NOT NULL)
 AND c.fecha_hora_cita>=($4::date::timestamp AT TIME ZONE 'America/Santo_Domingo')
 AND c.fecha_hora_cita<(($5::date+1)::timestamp AT TIME ZONE 'America/Santo_Domingo')
 AND ($6::int IS NULL OR c.sede_id=$6) AND concat_ws(' ',u.nombre_completo,c.codigo_reserva,v.titulo) ILIKE '%'||$7||'%'`;
 const bind=[...params(req),from,to,sede,text(req.query.q,100)];
 const [items,stats,sedes]=await Promise.all([
  pool.query(select+' ORDER BY fecha,id LIMIT 51 OFFSET $8',[...bind,offset(req.query.offset)]),
  pool.query(`SELECT estado,count(*)::int total,round(avg(espera),1) espera_media FROM (${select}) x GROUP BY estado ORDER BY estado`,bind),
  pool.query('SELECT id_sede id,nombre_comercial nombre FROM sedes_ateliers WHERE activa ORDER BY nombre')
 ]);
 res.json({items:items.rows.slice(0,50),next:items.rows.length>50,estadisticas:stats.rows,sedes:sedes.rows});
}));
recepcion.patch('/:id',a(async(req,res)=>{
 const action=req.body.estado;
 if(!['Presente','En atención','Atendido','No asistió'].includes(action))throw fail(400,'Estado inválido.');
 await tx(async db=>{
  const cita=await one(db,`SELECT c.id_reserva,c.sede_id,c.estado,c.fecha_hora_cita FROM reservas_citas c WHERE ${scope}
   AND c.id_reserva=$4 AND c.tipo_cita<>'RESERVA_COMPRA' FOR UPDATE`,[...params(req),id(req.params.id)]);
  if(!cita)throw fail(404,'Cita no disponible.');
  if(['CANCELADA','EXPIRADA'].includes(cita.estado))throw fail(409,'La cita no está activa.');
  const previous=await one(db,'SELECT estado FROM asistencia_comercial WHERE cita_id=$1',[cita.id_reserva]);
  const allowed={Esperado:['Presente','No asistió'],Presente:['En atención'],'En atención':['Atendido']};
  if(!allowed[previous?.estado||'Esperado']?.includes(action))throw fail(409,'La asistencia cambió. Actualiza la vista.');
  if(action==='No asistió'&&Date.now()<Date.parse(cita.fecha_hora_cita)+15*60000)throw fail(409,'Registra la ausencia al menos 15 minutos después de la cita.');
  if(action==='Presente'&&dayFormat.format(cita.fecha_hora_cita)!==dayFormat.format(new Date()))throw fail(409,'La llegada se registra el día de la cita.');
  const result=action==='Atendido'?required(req.body.resultado,240):null;
  await db.query(`INSERT INTO asistencia_comercial(cita_id,responsable_id,sede_id,estado,llegada,resultado,observaciones)
   VALUES($1,$2,$3,$4,CASE WHEN $4='Presente' THEN now() END,$5,$6)
   ON CONFLICT(cita_id) DO UPDATE SET estado=excluded.estado,responsable_id=excluded.responsable_id,
   inicio=CASE WHEN $4='En atención' THEN now() ELSE asistencia_comercial.inicio END,
   fin=CASE WHEN $4='Atendido' THEN now() ELSE asistencia_comercial.fin END,resultado=excluded.resultado,
   observaciones=concat_ws(E'\\n',nullif(asistencia_comercial.observaciones,''),nullif(excluded.observaciones,'')),actualizada_en=now()`,
   [cita.id_reserva,req.user.id,cita.sede_id,action,result,text(req.body.observaciones,500)]);
  await audit(db,req.user.id,'asistencia_comercial',cita.id_reserva,action,'UPDATE');
 });
 res.sendStatus(204);
}));

const checks={salida:['Licencia verificada','Requisitos comerciales confirmados','Cinturones y condiciones de seguridad revisados'],
 regreso:['Vehículo inspeccionado','Llaves recibidas','Incidencias registradas o descartadas']};
const testScope="($1 OR p.asesor_id=$2)";
function confirmChecks(body,phase){
 if(!Array.isArray(body.checklist)||!checks[phase].every(check=>body.checklist.includes(check)))throw fail(400,'Completa el checklist requerido.');
 return checks[phase];
}
function photo(body){
 if(!body.foto)return null;
 if(body.foto_autorizada!==true||typeof body.foto!=='string'||body.foto.length>2796260||!/^[A-Za-z0-9+/]+={0,2}$/.test(body.foto))throw fail(400,'La foto requiere autorización y un máximo de 2 MB.');
 const data=Buffer.from(body.foto,'base64');
 const mime=data.subarray(0,3).toString('hex')==='ffd8ff'?'image/jpeg':
 data.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'image/png':
 data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP'?'image/webp':null;
 if(!mime||data.length>2097152)throw fail(400,'Usa JPEG, PNG o WebP.');
 return [data,mime];
}
async function savePhoto(db,file,key,phase,actor){
 if(file)await db.query('INSERT INTO fotos_prueba_manejo(prueba_id,fase,contenido,mime,autor_id) VALUES($1,$2,$3,$4,$5)',[key,phase,...file,actor]);
}
pruebas.use(perm('pruebas-manejo:gestionar'));
pruebas.get('/',a(async(req,res)=>{
 const filters=[admin(req),req.user.id,text(req.query.q,100)];
 const [tests,agenda]=await Promise.all([
  pool.query(`SELECT p.*,u.nombre_completo cliente,v.titulo vehiculo,z.nombre_completo asesor,c.codigo_reserva codigo,
   ARRAY(SELECT id FROM fotos_prueba_manejo f WHERE f.prueba_id=p.id ORDER BY f.fecha) fotos
   FROM pruebas_manejo p JOIN usuarios u ON u.id_usuario=p.cliente_id JOIN vehiculos v ON v.id_vehiculo=p.vehiculo_id
   JOIN usuarios z ON z.id_usuario=p.asesor_id JOIN reservas_citas c ON c.id_reserva=p.cita_id
   WHERE ${testScope} AND concat_ws(' ',u.nombre_completo,v.titulo,c.codigo_reserva) ILIKE '%'||$3||'%'
   ORDER BY p.regreso IS NULL DESC,p.salida DESC LIMIT 51 OFFSET $4`,[...filters,offset(req.query.offset)]),
  pool.query(`SELECT c.id_reserva id,c.codigo_reserva codigo,c.fecha_hora_cita fecha,u.nombre_completo cliente,v.titulo vehiculo
  ${joins} WHERE ($1 OR c.asesor_id=$2) AND c.asesor_id IS NOT NULL AND c.tipo_cita='TEST_DRIVE_PRIVADO' AND c.estado='CONFIRMADA'
  AND c.fecha_hora_cita >= date_trunc('day',now(),'America/Santo_Domingo') AND c.fecha_hora_cita < date_trunc('day',now(),'America/Santo_Domingo')+interval '1 day'
  AND NOT EXISTS (SELECT 1 FROM pruebas_manejo p WHERE p.cita_id=c.id_reserva) ORDER BY c.fecha_hora_cita LIMIT 100`,filters.slice(0,2))
 ]);
 res.json({items:tests.rows.slice(0,50),next:tests.rows.length>50,citas:agenda.rows,checks});
}));
pruebas.post('/',a(async(req,res)=>{
 const b=req.body,file=photo(b);
 const checklist=confirmChecks(b,'salida');
 const result=await tx(async db=>{
  const cita=await one(db,`SELECT c.* FROM reservas_citas c WHERE ($1 OR c.asesor_id=$2) AND c.id_reserva=$3
   AND c.asesor_id IS NOT NULL AND c.tipo_cita='TEST_DRIVE_PRIVADO' AND c.estado='CONFIRMADA' FOR UPDATE`,[admin(req),req.user.id,id(b.cita_id)]);
  if(!cita)throw fail(404,'Prueba de manejo confirmada no disponible.');
  if(dayFormat.format(cita.fecha_hora_cita)!==dayFormat.format(new Date()))throw fail(409,'La salida se registra el día de la cita.');
  const v=await one(db,'SELECT estado_inventario FROM vehiculos WHERE id_vehiculo=$1 FOR UPDATE',[cita.vehiculo_id]);
  if(v.estado_inventario!=='DISPONIBLE')throw fail(409,'La unidad no está disponible para pruebas.');
  const saved=await one(db,`INSERT INTO pruebas_manejo(cita_id,cliente_id,vehiculo_id,asesor_id,km_inicial,combustible_inicial,exterior,interior,observaciones_salida,checklist_salida)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING RETURNING id`,
   [cita.id_reserva,cita.usuario_id,cita.vehiculo_id,cita.asesor_id,number(b.km,2147483647),number(b.combustible,100),required(b.exterior,240),
    required(b.interior,240),text(b.observaciones),checklist]);
  if(!saved)throw fail(409,'La cita ya tiene prueba o el vehículo sigue en uso.');
  await savePhoto(db,file,saved.id,'salida',req.user.id);
  await audit(db,req.user.id,'pruebas_manejo',saved.id,'Salida registrada','INSERT');
  return saved;
 });
 res.status(201).json(result);
}));
pruebas.patch('/:id',a(async(req,res)=>{
 const b=req.body,file=photo(b),checklist=confirmChecks(b,'regreso');
 if(!['Bajo','Medio','Alto'].includes(b.interes))throw fail(400,'Selecciona el interés comercial.');
 await tx(async db=>{
  const row=await one(db,`SELECT p.id,p.km_inicial,p.regreso FROM pruebas_manejo p WHERE ${testScope} AND p.id=$3 FOR UPDATE`,[admin(req),req.user.id,id(req.params.id)]);
  if(!row)throw fail(404,'Prueba no disponible.');
  if(row.regreso)throw fail(409,'Esta prueba ya finalizó.');
  const km=number(b.km,2147483647);
  if(km<row.km_inicial)throw fail(400,'El kilometraje final no puede ser menor al inicial.');
  await db.query(`UPDATE pruebas_manejo SET regreso=now(),km_final=$2,combustible_final=$3,estado_regreso=$4,incidencias=$5,
   observaciones_regreso=$6,opinion=$7,interes=$8,siguiente_accion=$9,checklist_regreso=$10,cierre_por=$11 WHERE id=$1`,
   [row.id,km,number(b.combustible,100),required(b.estado,240),text(b.incidencias),text(b.observaciones),
   text(b.opinion),b.interes,required(b.siguiente_accion,240),checklist,req.user.id]);
  await savePhoto(db,file,row.id,'regreso',req.user.id);
  await audit(db,req.user.id,'pruebas_manejo',row.id,'Regreso registrado','UPDATE');
 });
 res.sendStatus(204);
}));
pruebas.get('/foto/:id',a(async(req,res)=>{
 const row=await one(pool,`SELECT f.contenido,f.mime FROM fotos_prueba_manejo f JOIN pruebas_manejo p ON p.id=f.prueba_id
  WHERE ${testScope} AND f.id=$3`,[admin(req),req.user.id,id(req.params.id)]);
 if(!row)throw fail(404,'Foto no disponible.');
 res.type(row.mime).send(row.contenido);
}));
