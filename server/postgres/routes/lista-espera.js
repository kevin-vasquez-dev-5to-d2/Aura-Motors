import express from 'express';
import {pool,one,tx} from '../db.js';
import {authenticated,perm} from '../middleware/auth.js';
import {asyncRoute as a,fail,id,amount,text} from '../services/util.js';
import {audit} from '../repositories/operations.js';
import {waitlistStockCondition as condition} from '../services/waitlist-stock.js';
const r=express.Router();
const client=req=>req.user.roleCode==='CLIENTE_VIP';
const admin=req=>req.user.roleCode==='ADMIN';
const scope="($1='ADMIN' OR ($1='CLIENTE_VIP' AND l.cliente_id=$2) OR ($1='ASESOR_CONCIERGE' AND l.asesor_id=$2 AND EXISTS(SELECT 1 FROM perfiles_crm p WHERE p.usuario_id=l.cliente_id AND p.asesor_id=$2)))";
const params=req=>[req.user.roleCode,req.user.id];
const stages=['Pendiente','En búsqueda','Vehículo localizado','Cliente contactado','Convertida','Cancelada'];
r.use(authenticated,(req,res,next)=>req.user.permissions.some(p=>['espera:propia','espera:gestionar'].includes(p))?next():next(fail(403,'Acceso denegado')));
r.get('/opciones',a(async(req,res)=>{
 const [m,s,u]=await Promise.all([
  pool.query('SELECT m.id_modelo id,b.nombre||\' · \'||m.nombre nombre FROM modelos m JOIN marcas b ON b.id_marca=m.marca_id ORDER BY nombre'),
  pool.query('SELECT id_sede id,nombre_comercial nombre FROM sedes_ateliers WHERE activa ORDER BY nombre'),
  admin(req)?pool.query("SELECT u.id_usuario id,u.nombre_completo nombre FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id WHERE u.activo AND r.codigo='ASESOR_CONCIERGE' ORDER BY nombre"):Promise.resolve({rows:[]})
 ]);
 res.json({modelos:m.rows,sedes:s.rows,asesores:u.rows,estados:stages});
}));
r.get('/',a(async(req,res)=>{
 const query=text(req.query.q,100),offset=Math.min(100000,Math.max(0,parseInt(req.query.offset)||0)),state=text(req.query.estado,30);
 if(state&&!stages.includes(state))throw fail(400,'Estado inválido.');
 const {rows}=await pool.query(`SELECT l.*,b.nombre||' · '||m.nombre modelo,u.nombre_completo cliente,
    (SELECT count(*)::int FROM vehiculos v WHERE ${condition}) AS coincidencias
  FROM lista_espera_vehiculos l JOIN modelos m ON m.id_modelo=l.modelo_id JOIN marcas b ON b.id_marca=m.marca_id
  JOIN usuarios u ON u.id_usuario=l.cliente_id WHERE ${scope}
  AND ($3='' OR concat_ws(' ',m.nombre,b.nombre,u.nombre_completo) ILIKE '%'||$3||'%') AND ($4='' OR l.estado=$4)
  ORDER BY l.actualizada_en DESC,l.id LIMIT 51 OFFSET $5`,[...params(req),query,state,offset]);
 res.json({items:rows.slice(0,50),next:rows.length>50});
}));
function integer(value,from,to){
 const n=Number(value);if(!Number.isInteger(n)||n<from||n>to)throw fail(400,'Selección inválida.');return n;
}
r.post('/',perm('espera:propia'),a(async(req,res)=>{
 const b=req.body;if(b.condicion&&!['Nuevo','Usado'].includes(b.condicion))throw fail(400,'Condición inválida.');
 const row=await one(pool,`INSERT INTO lista_espera_vehiculos(cliente_id,asesor_id,modelo_id,version_preferida,anio_preferido,color,presupuesto_rd,condicion,sede_id,observaciones)
   VALUES($1,(SELECT asesor_id FROM perfiles_crm WHERE usuario_id=$1),$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
 [req.user.id,integer(b.modelo_id,1,2147483647),text(b.version_preferida,80)||null,b.anio_preferido?integer(b.anio_preferido,1900,2100):null,
 text(b.color,80)||null,b.presupuesto_rd?amount(b.presupuesto_rd,1):null,b.condicion||null,b.sede_id?integer(b.sede_id,1,2147483647):null,text(b.observaciones)]);
 res.status(201).json(row);
}));
r.post('/registrar',perm('espera:gestionar'),a(async(req,res)=>{
 const b=req.body,customer=id(b.cliente_id),model=integer(b.modelo_id,1,2147483647);
 const row=await tx(async db=>{
   const profile=await one(db,`SELECT p.asesor_id FROM perfiles_crm p JOIN usuarios u ON u.id_usuario=p.usuario_id
     JOIN roles rol ON rol.id_rol=u.rol_id WHERE p.usuario_id=$1 AND rol.codigo='CLIENTE_VIP' AND u.activo
       AND ($2::boolean OR p.asesor_id=$3) FOR SHARE OF p`,[customer,admin(req),req.user.id]);
   if(!profile?.asesor_id)throw fail(404,'Cliente fuera de la cartera comercial.');
   if(!await one(db,'SELECT 1 FROM modelos WHERE id_modelo=$1',[model]))throw fail(404,'Modelo no disponible.');
   const item=await one(db,`INSERT INTO lista_espera_vehiculos(cliente_id,asesor_id,modelo_id,anio_preferido,presupuesto_rd,observaciones)
     VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,[customer,profile.asesor_id,model,
     b.anio_preferido?integer(b.anio_preferido,1900,2100):null,b.presupuesto_rd?amount(b.presupuesto_rd,1):null,text(b.observaciones)]);
   await audit(db,req.user.id,'lista_espera_vehiculos',item.id,'Solicitud registrada','INSERT');
   return item;
 });
 res.status(201).json(row);
}));
r.get('/demanda',perm('espera:gestionar'),a(async(req,res)=>{
 if(!admin(req))throw fail(403,'Área administrativa.');
 const {rows}=await pool.query(`SELECT b.nombre||' · '||m.nombre modelo,d.condicion,d.solicitudes,d.presupuesto_medio
  FROM vw_demanda_lista_espera d JOIN modelos m ON m.id_modelo=d.modelo_id JOIN marcas b ON b.id_marca=m.marca_id ORDER BY d.solicitudes DESC LIMIT 100`);
 res.json(rows);
}));
r.get('/demanda/detalle',perm('espera:gestionar'),a(async(req,res)=>{
 if(!admin(req))throw fail(403,'Área administrativa.');
 const {rows}=await pool.query(`WITH events AS (
  SELECT 'Lista de espera' fuente,l.modelo_id modelo,l.version_preferida version,l.color,l.presupuesto_rd presupuesto,l.sede_id sede,NULL::text configuracion
  FROM lista_espera_vehiculos l WHERE l.estado NOT IN ('Convertida','Cancelada')
  AND (l.color IS NOT NULL OR NOT EXISTS(SELECT 1 FROM vehiculos v WHERE ${condition}))
  UNION ALL
  SELECT 'Configuración '||lower(c.estado),v.modelo_id,v.titulo,
   (SELECT nullif(string_agg(x->>'nombre',', '),'') FROM jsonb_array_elements(coalesce(c.estimacion->'opciones','[]')) x WHERE nullif(x->>'color','') IS NOT NULL),
   (c.estimacion->>'total')::numeric,v.sede_id,
   concat_ws(' · ',v.titulo,(SELECT string_agg(x->>'nombre',', ' ORDER BY x->>'nombre')
    FROM jsonb_array_elements(coalesce(c.estimacion->'opciones','[]')) x))
  FROM studio_configuraciones c JOIN vehiculos v ON v.id_vehiculo=c.vehiculo_id WHERE c.estado IN ('Borrador','Solicitada')
  UNION ALL
  SELECT 'Oportunidad perdida por disponibilidad',v.modelo_id,v.titulo,NULL,o.presupuesto_rd,v.sede_id,NULL
  FROM oportunidades_comerciales o JOIN vehiculos v ON v.id_vehiculo=o.vehiculo_id WHERE o.etapa=9 AND o.motivo_perdida='Disponibilidad'
  UNION ALL
  SELECT 'Consulta sin inventario',v.modelo_id,coalesce(v.titulo,s.vehiculo_interes_ref),NULL,NULL,s.sede_preferida_id,NULL
  FROM solicitudes_contacto s LEFT JOIN vehiculos v ON v.id_vehiculo=s.vehiculo_id
  WHERE s.estado NOT IN ('CERRADA','CANCELADA') AND (v.id_vehiculo IS NULL OR NOT v.publicado OR v.estado_inventario<>'DISPONIBLE')
 ), dimensions AS (
  SELECT d.tipo,d.item FROM events e LEFT JOIN modelos m ON m.id_modelo=e.modelo LEFT JOIN marcas b ON b.id_marca=m.marca_id
  LEFT JOIN sedes_ateliers s ON s.id_sede=e.sede
  CROSS JOIN LATERAL (VALUES ('Fuentes',e.fuente),('Marcas',b.nombre),('Modelos',concat_ws(' · ',b.nombre,m.nombre)),
   ('Versiones e intereses declarados',e.version),('Colores',e.color),('Sedes',s.nombre_comercial),('Configuraciones',e.configuracion),
   ('Presupuestos',CASE WHEN e.presupuesto<=1000000 THEN 'Hasta RD$ 1 millón' WHEN e.presupuesto<=3000000 THEN 'Hasta RD$ 3 millones'
    WHEN e.presupuesto<=5000000 THEN 'Hasta RD$ 5 millones' WHEN e.presupuesto>5000000 THEN 'Más de RD$ 5 millones' END)) d(tipo,item)
  WHERE nullif(d.item,'') IS NOT NULL
  UNION ALL SELECT 'Suscripciones por marca',b.nombre FROM marcas_seguidas f JOIN marcas b ON b.id_marca=f.marca_id
 ), ranked AS (
  SELECT tipo,item,count(*)::int total,row_number() OVER(PARTITION BY tipo ORDER BY count(*) DESC,item) orden
  FROM dimensions GROUP BY tipo,item
 ) SELECT tipo,item,total FROM ranked WHERE orden<=10 ORDER BY tipo,orden`);
 res.json(rows);
}));
async function row(db,req,lock=false){
 const found=await one(db,`SELECT l.* FROM lista_espera_vehiculos l WHERE ${scope} AND l.id=$3 ${lock?'FOR UPDATE':''}`,[...params(req),id(req.params.id)]);
 if(!found)throw fail(404,'Solicitud no disponible.');return found;
}
r.get('/:id/coincidencias',perm('espera:gestionar'),a(async(req,res)=>{
 const found=await row(pool,req);
 const {rows}=await pool.query(`SELECT v.id_vehiculo id,v.titulo,v.anio,v.precio_rd FROM lista_espera_vehiculos l JOIN vehiculos v ON ${condition} WHERE l.id=$1
  ORDER BY v.precio_rd LIMIT 50`,[found.id]);
 res.json(rows);
}));
r.patch('/:id',a(async(req,res)=>{
 const b=req.body;
 await tx(async db=>{
  const current=await row(db,req,true);
  if(['Convertida','Cancelada'].includes(current.estado))throw fail(409,'La solicitud ya está cerrada.');
  if(client(req)&&b.estado!=='Cancelada')throw fail(403,'Acción no disponible para el cliente.');
  const state=b.estado||current.estado;
  const allowed={'Pendiente':['En búsqueda','Cancelada'],'En búsqueda':['Vehículo localizado','Cancelada'],'Vehículo localizado':['En búsqueda','Cliente contactado','Cancelada'],'Cliente contactado':['Convertida','En búsqueda','Cancelada']};
  if(state!==current.estado&&!allowed[current.estado]?.includes(state))throw fail(409,'La transición seleccionada no está disponible.');
  let advisor=current.asesor_id,vehicle=current.vehiculo_localizado,opp=null;
  if(b.asesor_id!==undefined){
   if(!admin(req))throw fail(403,'La asignación requiere administración.');
   advisor=id(b.asesor_id);
   if(!await one(db,"SELECT 1 FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id WHERE u.id_usuario=$1 AND u.activo AND r.codigo='ASESOR_CONCIERGE'",[advisor]))throw fail(400,'Selecciona un asesor activo.');
   const assigned=await one(db,`INSERT INTO perfiles_crm(usuario_id,asesor_id) VALUES($1,$2) ON CONFLICT(usuario_id)
      DO UPDATE SET asesor_id=excluded.asesor_id WHERE perfiles_crm.asesor_id IS NULL OR perfiles_crm.asesor_id=excluded.asesor_id RETURNING usuario_id`,[current.cliente_id,advisor]);
   if(!assigned)throw fail(409,'El cliente ya está asignado. Usa el asesor de su cartera.');
  }
  if(state==='Vehículo localizado'){
   vehicle=id(b.vehiculo_id||vehicle);
   if(!await one(db,`SELECT 1 FROM lista_espera_vehiculos l JOIN vehiculos v ON ${condition} WHERE l.id=$1 AND v.id_vehiculo=$2`,[current.id,vehicle]))throw fail(409,'La unidad ya no coincide con la solicitud.');
   if(current.color&&!b.color_confirmado)throw fail(400,'Confirma el color registrado con el cliente.');
  }
  if(state==='Convertida'){
   opp=id(b.oportunidad_id);
   if(!await one(db,'SELECT 1 FROM oportunidades_comerciales WHERE id=$1 AND cliente_id=$2 AND asesor_id=$3 AND vehiculo_id=$4',[opp,current.cliente_id,advisor,vehicle]))throw fail(404,'Oportunidad fuera de la solicitud.');
  }
  if(state==='En búsqueda')vehicle=null;
  await db.query('UPDATE lista_espera_vehiculos SET estado=$2,asesor_id=$3,vehiculo_localizado=$4,oportunidad_id=$5,actualizada_en=now() WHERE id=$1',[current.id,state,advisor,vehicle,opp]);
  await audit(db,req.user.id,'lista_espera_vehiculos',current.id,'Lista de espera · '+state);
 });
 res.sendStatus(204);
}));
export default r;
