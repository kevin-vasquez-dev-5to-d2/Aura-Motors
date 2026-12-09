import express from 'express';
import {pool,one,tx} from '../db.js';
import {perm} from '../middleware/auth.js';
import {asyncRoute as a,fail,id,text,amount} from '../services/util.js';

const r=express.Router();
export const promocionesPublicas=express.Router();
const rows=async(sql,args=[])=>(await pool.query(sql,args)).rows;
function day(v){if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw fail(400,'Fecha inválida');return v;}
function num(v){if(!/^\d{1,8}$/.test(String(v)))throw fail(400,'Número inválido');return Number(v);}
function required(v,n){const value=text(v,n);if(!value)throw fail(400,'Complete el dato requerido');return value;}
promocionesPublicas.get('/',a(async(req,res)=>{
 const page=Math.max(1,Number.parseInt(req.query.pagina)||1);
 const items=await rows(`SELECT p.*,v.titulo,v.sku,v.precio_rd,v.imagen_principal_url foto FROM vw_promociones_aplicables p JOIN vw_catalogo_vehiculos_completo v ON v.id_vehiculo=p.vehiculo_id ORDER BY v.titulo,p.vehiculo_id LIMIT 51 OFFSET $1`,[(Math.min(page,100000)-1)*50]);
 res.json({items:items.slice(0,50),mas:items.length>50});
}));
r.get('/opciones',a(async(req,res)=>{
 const [sedes,marcas,modelos,categorias,asesores,unidades]=await Promise.all([
 rows('SELECT id_sede id,nombre_comercial nombre FROM sedes_ateliers WHERE activa ORDER BY nombre'),rows('SELECT id_marca id,nombre FROM marcas ORDER BY nombre'),
 rows('SELECT id_modelo id,nombre FROM modelos ORDER BY nombre'),rows('SELECT id_tipo id,nombre_mostrar nombre FROM tipos_carroceria ORDER BY nombre'),
 rows("SELECT u.id_usuario id,u.nombre_completo nombre FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id WHERE u.activo AND r.codigo IN ('ADMIN','ASESOR_CONCIERGE') ORDER BY nombre"),
 rows('SELECT id_vehiculo id,sku,titulo nombre,sede_id FROM vehiculos ORDER BY titulo')]);
 res.json({sedes,marcas,modelos,categorias,asesores,unidades});
}));
r.get('/traslados',perm('traslados:gestionar'),a(async(req,res)=>res.json(await rows(`SELECT t.*,v.titulo,o.nombre_comercial origen_nombre,d.nombre_comercial destino_nombre,u.nombre_completo encargado,
 (SELECT json_agg(json_build_object('estado',e.estado,'fecha',e.fecha,'actor',a.nombre_completo) ORDER BY e.id) FROM eventos_traslado e JOIN usuarios a ON a.id_usuario=e.actor WHERE e.traslado_id=t.id) historial
 FROM traslados_vehiculos t JOIN vehiculos v ON v.id_vehiculo=t.vehiculo_id JOIN sedes_ateliers o ON o.id_sede=t.origen JOIN sedes_ateliers d ON d.id_sede=t.destino JOIN usuarios u ON u.id_usuario=t.responsable ORDER BY t.creado DESC LIMIT 50 OFFSET $1`,[num(req.query.offset||0)]))));
async function free(db,v) {
 if(v.estado_inventario!=='DISPONIBLE'||await one(db,`SELECT 1 FROM reservas_citas WHERE vehiculo_id=$1 AND estado IN ('SOLICITADA','CONFIRMADA') AND (expira_en IS NULL OR expira_en>now()) UNION ALL SELECT 1 FROM ventas WHERE vehiculo_id=$1 LIMIT 1`,[v.id_vehiculo]))throw fail(409,'La unidad tiene una venta, cita, reserva o condición incompatible');
}
r.post('/traslados',perm('traslados:gestionar'),a(async(req,res)=>{
 const b=req.body;
 const record=await tx(async db=>{
 const v=await one(db,'SELECT * FROM vehiculos WHERE id_vehiculo=$1 FOR UPDATE',[id(b.vehiculo)]);
 if(!v)throw fail(404,'Unidad no encontrada');
 await free(db,v);
 if(num(b.origen)!==v.sede_id||v.sede_id===num(b.destino)||!await one(db,'SELECT 1 FROM sedes_ateliers WHERE id_sede=$1 AND activa',[b.destino]))throw fail(409,'Revise la sede de origen y el destino activo');
 if(!await one(db,"SELECT 1 FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id WHERE u.id_usuario=$1 AND u.activo AND r.codigo IN ('ADMIN','ASESOR_CONCIERGE')",[id(b.responsable)]))throw fail(400,'Responsable inválido');
 const item=await one(db,'INSERT INTO traslados_vehiculos(vehiculo_id,origen,destino,responsable,programado,motivo,creado_por) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,estado',[v.id_vehiculo,v.sede_id,b.destino,b.responsable,day(b.programado),required(b.motivo,500),req.user.id]);
 await db.query('INSERT INTO eventos_traslado(traslado_id,actor,estado) VALUES($1,$2,$3)',[item.id,req.user.id,item.estado]);return item;
 });res.status(201).json(record);
}));
r.patch('/traslados/:id',perm('traslados:gestionar'),a(async(req,res)=>{
 const estado=req.body.estado,previous={Autorizado:['Pendiente'],'En tránsito':['Autorizado'],Recibido:['En tránsito'],Cancelado:['Pendiente','Autorizado']}[estado];
 if(!Array.isArray(previous))throw fail(400,'Acción inválida');
 const record=await tx(async db=>{
 const key=id(req.params.id);
 const v=await one(db,'SELECT v.* FROM vehiculos v JOIN traslados_vehiculos t ON t.vehiculo_id=v.id_vehiculo WHERE t.id=$1 FOR UPDATE OF v',[key]);
 const t=await one(db,'SELECT * FROM traslados_vehiculos WHERE id=$1 FOR UPDATE',[key]);
 if(!t)throw fail(404,'Traslado inexistente');
 if(!previous.includes(t.estado)||v.sede_id!==t.origen)throw fail(409,'El movimiento cambió. Revise el estado y la sede.');
 if(['Autorizado','En tránsito'].includes(estado))await free(db,v);
 await db.query("UPDATE traslados_vehiculos SET estado=$2,publicado_antes=CASE WHEN $2='En tránsito' THEN $3 ELSE publicado_antes END WHERE id=$1",[key,estado,v.publicado]);
 if(estado==='En tránsito')await db.query("UPDATE vehiculos SET estado_inventario='EN_TRANSITO',publicado=false WHERE id_vehiculo=$1",[v.id_vehiculo]);
 if(estado==='Recibido')await db.query("UPDATE vehiculos SET sede_id=$2,estado_inventario='DISPONIBLE',publicado=$3 WHERE id_vehiculo=$1",[v.id_vehiculo,t.destino,t.publicado_antes]);
 await db.query('INSERT INTO eventos_traslado(traslado_id,actor,estado) VALUES($1,$2,$3)',[key,req.user.id,estado]);return {id:key,estado};
 });res.json(record);
}));
r.get('/promociones',perm('promociones:gestionar'),a(async(req,res)=>res.json(await rows('SELECT * FROM promociones ORDER BY inicio DESC,id LIMIT 50 OFFSET $1',[num(req.query.offset||0)]))));
r.post('/promociones',perm('promociones:gestionar'),a(async(req,res)=>{
 const b=req.body,valor=amount(b.valor,.01),inicio=day(b.inicio),fin=day(b.fin),prioridad=num(b.prioridad);
 if(!['Monto RD','Porcentaje'].includes(b.tipo)||b.tipo==='Porcentaje'&&valor>=100||fin<inicio||prioridad>100)throw fail(400,'Descuento, vigencia o prioridad inválidos');
 const imagen=b.imagen?text(b.imagen,400):null;
 if(imagen&&!/^\/(?:assets\/images|src\/assets\/images|uploads\/vehicles)\/[a-zA-Z0-9_.-]+\.(?:jpg|jpeg|png|webp)$/i.test(imagen))throw fail(400,'Use una imagen local del inventario');
 const item=await one(pool,`INSERT INTO promociones(nombre,descripcion,condiciones,imagen,tipo,valor,inicio,fin,prioridad,vehiculo_id,marca_id,modelo_id,categoria_id,sede_id,autor) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,[required(b.nombre,120),required(b.descripcion,500),required(b.condiciones,500),imagen,b.tipo,valor,inicio,fin,prioridad,b.vehiculo?id(b.vehiculo):null,...['marca','modelo','categoria','sede'].map(k=>b[k]?num(b[k]):null),req.user.id]);
 res.status(201).json(item);
}));
r.patch('/promociones/:id',perm('promociones:gestionar'),a(async(req,res)=>{
 if(typeof req.body.activa!=='boolean')throw fail(400,'Estado inválido');
 const item=await one(pool,'UPDATE promociones SET activa=$2 WHERE id=$1 RETURNING id',[id(req.params.id),req.body.activa]);if(!item)throw fail(404,'Promoción no encontrada');res.json(item);
}));
r.get('/antiguedad',a(async(req,res)=>{
 const limites=(req.query.limites||'30,60,90').split(',').map(num);
 if(limites.length!==3||!limites[0]||limites[1]<=limites[0]||limites[2]<=limites[1])throw fail(400,'Indique tres límites crecientes');
 const items=await rows(`SELECT f.id,f.titulo,f.sede,v.estado_inventario,v.precio_rd,f.costo_total,
 (current_date-coalesce(f.fecha_compra,v.created_at::date)) dias,
 v.precio_rd-f.costo_total-f.gastos_venta beneficio_estimado,
 (SELECT count(*) FROM historial_precios h WHERE h.vehiculo_id=v.id_vehiculo) cambios
 FROM vw_rentabilidad_vehiculos f JOIN vehiculos v ON v.id_vehiculo=f.id WHERE f.venta_id IS NULL AND v.estado_inventario NOT IN ('VENDIDO','INACTIVO') ORDER BY dias DESC,f.id LIMIT 50 OFFSET $1`,[num(req.query.offset||0)]);
 const ranges=['0–'+limites[0],(limites[0]+1)+'–'+limites[1],(limites[1]+1)+'–'+limites[2],'Más de '+limites[2]];
 res.json(items.map(i=>({...i,periodo:ranges[limites.filter(n=>i.dias>n).length]})));
}));
r.post('/atribuciones',a(async(req,res)=>{
 const b=req.body;
 const item=await one(pool,`INSERT INTO atribucion_consulta_cotizacion(cotizacion_id,consulta_id,autor)
 SELECT c.id,s.id_solicitud,$3 FROM cotizaciones c JOIN solicitudes_contacto s ON s.usuario_id=c.cliente_id AND (s.vehiculo_id IS NULL OR s.vehiculo_id=c.vehiculo_id)
 WHERE c.numero=$1 AND s.codigo_seguimiento=$2 AND c.creada_en>=s.created_at RETURNING cotizacion_id`,[num(b.numero),required(b.consulta,30),req.user.id]);
 if(!item)throw fail(409,'La cotización debe corresponder a la consulta, al cliente y al vehículo');res.status(201).json(item);
}));
r.get('/embudo',a(async(req,res)=>{
 const q=req.query;
 const item=await one(pool,`WITH cohort AS (
 SELECT s.id_solicitud,s.estado,s.respondido_en,
 EXISTS(SELECT 1 FROM reservas_citas rc WHERE rc.solicitud_contacto_id=s.id_solicitud AND rc.tipo_cita='TEST_DRIVE_PRIVADO' AND rc.estado IN ('CONFIRMADA','COMPLETADA')) cita,
 EXISTS(SELECT 1 FROM atribucion_consulta_cotizacion a JOIN cotizaciones c ON c.id=a.cotizacion_id WHERE a.consulta_id=s.id_solicitud AND c.emitida_en IS NOT NULL) cotizada,
 EXISTS(SELECT 1 FROM atribucion_consulta_cotizacion a JOIN cotizaciones c ON c.id=a.cotizacion_id JOIN reservas_citas rc ON rc.id_reserva=c.reserva_id WHERE a.consulta_id=s.id_solicitud AND c.emitida_en IS NOT NULL AND rc.estado NOT IN ('CANCELADA','EXPIRADA')) reservada,
 EXISTS(SELECT 1 FROM atribucion_consulta_cotizacion a JOIN cotizaciones c ON c.id=a.cotizacion_id WHERE a.consulta_id=s.id_solicitud AND c.venta_id IS NOT NULL AND c.reserva_id IS NOT NULL) vendida,
 EXISTS(SELECT 1 FROM atribucion_consulta_cotizacion a JOIN cotizaciones c ON c.id=a.cotizacion_id JOIN seguimiento_entregas e ON e.venta_id=c.venta_id WHERE a.consulta_id=s.id_solicitud AND e.etapa='Entregado' AND c.reserva_id IS NOT NULL) entregada
 FROM solicitudes_contacto s LEFT JOIN vehiculos v ON v.id_vehiculo=s.vehiculo_id LEFT JOIN modelos m ON m.id_modelo=v.modelo_id
 WHERE ($1::date IS NULL OR s.created_at >= $1::date AT TIME ZONE 'America/Santo_Domingo') AND ($2::date IS NULL OR s.created_at < ($2::date+1)::timestamp AT TIME ZONE 'America/Santo_Domingo') AND ($3::uuid IS NULL OR s.asesor_asignado_id=$3)
 AND ($4::int IS NULL OR s.sede_preferida_id=$4) AND ($5::int IS NULL OR m.marca_id=$5) AND ($6::text IS NULL OR s.origen_pagina=$6))
 SELECT count(*) consultas,count(*) FILTER(WHERE respondido_en IS NOT NULL OR estado IN ('CONTACTADO','AGENDADO','CERRADA')) contactadas,
 count(*) FILTER(WHERE cita) citas,count(*) FILTER(WHERE cotizada) cotizaciones,count(*) FILTER(WHERE reservada) reservas,
 count(*) FILTER(WHERE vendida) ventas,count(*) FILTER(WHERE entregada) entregas FROM cohort`,[q.desde?day(q.desde):null,q.hasta?day(q.hasta):null,q.asesor?id(q.asesor):null,q.sede?num(q.sede):null,q.marca?num(q.marca):null,text(q.canal,60)||null]);
 if(q.formato==='csv'){res.attachment('embudo.csv').type('text/csv').send(Object.keys(item).join(',')+'\r\n'+Object.values(item).join(',')+'\r\n');return;}
 res.json(item);
}));
export default r;

