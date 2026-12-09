import express from 'express';
import {pool,one,tx} from '../db.js';
import {authenticated,perm} from '../middleware/auth.js';
import {asyncRoute as a,fail,id,text,amount} from '../services/util.js';

const router=express.Router();
const client=(req,res,next)=>req.user.roleCode==='CLIENTE_VIP'?next():next(fail(403,'Acceso exclusivo de clientes'));
const favorites=`SELECT v.id_vehiculo id,v.titulo,CASE WHEN v.publicado THEN v.precio_rd END precio_rd,
 CASE WHEN v.publicado THEN v.estado_inventario::text ELSE 'NO DISPONIBLE' END estado,
 (SELECT json_build_object('anterior',h.anterior,'nuevo',h.nuevo,'fecha',h.fecha)
 FROM historial_precios h WHERE v.publicado AND h.vehiculo_id=v.id_vehiculo ORDER BY h.id DESC LIMIT 1) ultimo_cambio
 FROM favoritos_cliente f JOIN vehiculos v ON v.id_vehiculo=f.vehiculo_id WHERE f.cliente_id=$1 ORDER BY f.creado_en DESC`;
router.use(authenticated);
router.get('/inicio',client,a(async(req,res)=>{
 const key=[req.user.id];
 const rows=async sql=>(await pool.query(sql,key)).rows;
 const [favoritos,avisos,financiamiento,compras,preferencias,marcas,actividad,carrocerias]=await Promise.all([
  rows(favorites),rows('SELECT id,mensaje,fecha,leido FROM avisos_cliente WHERE cliente_id=$1 ORDER BY id DESC LIMIT 100'),
  rows(`SELECT v.titulo,s.created_at,s.cuota_mensual_calc_rd,s.estado_gestion,s.precio_snapshot_rd,s.entrada_inicial_rd,s.tasa_anual_aplicada,p.plazo_meses FROM simulaciones_financiamiento s JOIN vehiculos v ON v.id_vehiculo=s.vehiculo_id JOIN planes_financiamiento_plazos p ON p.id_plazo=s.plazo_id WHERE s.usuario_id=$1 ORDER BY s.created_at DESC LIMIT 100`),
  rows(`SELECT s.id_venta,s.codigo,s.precio_rd,s.vendido_en,v.id_vehiculo vehiculo_id,v.titulo,v.anio,c.imagen_principal_url imagen,u.nombre_completo asesor FROM ventas s JOIN vehiculos v ON v.id_vehiculo=s.vehiculo_id JOIN usuarios u ON u.id_usuario=s.asesor_id LEFT JOIN vw_catalogo_vehiculos_completo c ON c.id_vehiculo=v.id_vehiculo WHERE s.usuario_id=$1 ORDER BY vendido_en DESC`),
  rows('SELECT recibir_alertas_stock,correo_alertas,alertas_promociones,presupuesto_alertas_rd,carroceria_alertas_id FROM preferencias_usuario WHERE usuario_id=$1'),
  rows('SELECT m.id_marca id,m.nombre,(f.cliente_id IS NOT NULL) seguida FROM marcas m LEFT JOIN marcas_seguidas f ON f.marca_id=m.id_marca AND f.cliente_id=$1 ORDER BY m.nombre'),
  rows(`SELECT * FROM (
    SELECT created_at fecha,'Solicitud comercial · '||codigo_seguimiento etapa,estado::text detalle FROM solicitudes_contacto WHERE usuario_id=$1
    UNION ALL SELECT emitida_en,'Cotización · COT-'||numero,estado FROM cotizaciones WHERE cliente_id=$1 AND emitida_en IS NOT NULL
    UNION ALL SELECT created_at,'Reserva · '||codigo_reserva,estado::text FROM reservas_citas WHERE usuario_id=$1 AND tipo_cita='RESERVA_COMPRA'
    UNION ALL SELECT created_at,'Financiamiento',estado_gestion FROM simulaciones_financiamiento WHERE usuario_id=$1
    UNION ALL SELECT creado_en,'Tasación · '||marca||' '||modelo,estado FROM tasaciones WHERE cliente_id=$1
    UNION ALL SELECT fecha,modulo||' · '||referencia,estado FROM actividad_comercial_cliente WHERE cliente_id=$1
  ) eventos ORDER BY fecha DESC LIMIT 100`),
  pool.query('SELECT id_tipo id,nombre_mostrar nombre FROM tipos_carroceria WHERE activo ORDER BY nombre').then(result=>result.rows)]);

 const p=preferencias[0];
 res.json({favoritos,avisos,financiamiento,compras,marcas,actividad,carrocerias,presupuesto:p?.presupuesto_alertas_rd??null,carroceria:p?.carroceria_alertas_id??null,alertas:p?.recibir_alertas_stock??true,correo:p?.correo_alertas??false,promociones:p?.alertas_promociones??false});
}));
router.get('/favoritos',client,a(async(req,res)=>res.json((await pool.query(favorites,[req.user.id])).rows)));
router.put('/favoritos/:id',client,a(async(req,res)=>{
 const key=id(req.params.id);
 if(!await one(pool,'SELECT 1 FROM vehiculos WHERE id_vehiculo=$1 AND publicado',[key])) throw fail(404,'Unidad no disponible');
 await pool.query('INSERT INTO favoritos_cliente(cliente_id,vehiculo_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[req.user.id,key]);res.sendStatus(204);
}));
router.delete('/favoritos/:id',client,a(async(req,res)=>{await pool.query('DELETE FROM favoritos_cliente WHERE cliente_id=$1 AND vehiculo_id=$2',[req.user.id,id(req.params.id)]);res.sendStatus(204);}));
router.patch('/avisos/:id',client,a(async(req,res)=>{
 if(!/^\d{1,18}$/.test(req.params.id))throw fail(400,'Aviso inválido');
 const row=await one(pool,'UPDATE avisos_cliente SET leido=true WHERE id=$1 AND cliente_id=$2 RETURNING id',[req.params.id,req.user.id]);
 if(!row)throw fail(404,'Aviso no disponible');
 res.sendStatus(204);
}));
router.put('/preferencias',client,a(async(req,res)=>{
 const {alertas,correo,promociones,marcas,presupuesto,carroceria}=req.body;
 const maximum=presupuesto==null?null:amount(presupuesto,1);
 if(carroceria!=null&&(!Number.isInteger(carroceria)||carroceria<1||carroceria>2147483647))throw fail(400,'Carrocería inválida');
 if(typeof alertas!=='boolean'||[correo,promociones].some(v=>v!==undefined&&typeof v!=='boolean')||
   (marcas!==undefined&&(!Array.isArray(marcas)||marcas.length>100||marcas.some(i=>!Number.isInteger(i)||i<1||i>2147483647))))throw fail(400,'Preferencias inválidas');
 await tx(async db=>{
  await db.query(`INSERT INTO preferencias_usuario(usuario_id,recibir_alertas_stock,correo_alertas,alertas_promociones)
    VALUES($1,$2,coalesce($3,false),coalesce($4,false)) ON CONFLICT(usuario_id) DO UPDATE SET
    recibir_alertas_stock=$2,correo_alertas=coalesce($3,preferencias_usuario.correo_alertas),
    alertas_promociones=coalesce($4,preferencias_usuario.alertas_promociones),updated_at=now()`,[req.user.id,alertas,correo??null,promociones??null]);
  if(presupuesto!==undefined||carroceria!==undefined) {
   if(carroceria!=null&&!await one(db,'SELECT 1 FROM tipos_carroceria WHERE id_tipo=$1',[carroceria]))throw fail(400,'Carrocería inválida');
   await db.query(`UPDATE preferencias_usuario SET
      presupuesto_alertas_rd=CASE WHEN $4 THEN $2 ELSE presupuesto_alertas_rd END,
      carroceria_alertas_id=CASE WHEN $5 THEN $3 ELSE carroceria_alertas_id END WHERE usuario_id=$1`,
      [req.user.id,maximum,carroceria??null,presupuesto!==undefined,carroceria!==undefined]);
  }
  if(marcas!==undefined) {
   const keys=[...new Set(marcas)];
   const {n}=await one(db,'SELECT count(*)::int n FROM marcas WHERE id_marca=ANY($1::int[])',[keys]);
   if(n!==keys.length)throw fail(400,'Una marca ya no está disponible');
   await db.query('DELETE FROM marcas_seguidas WHERE cliente_id=$1 AND NOT(marca_id=ANY($2::int[]))',[req.user.id,keys]);
   await db.query('INSERT INTO marcas_seguidas(cliente_id,marca_id) SELECT $1,unnest($2::int[]) ON CONFLICT DO NOTHING',[req.user.id,keys]);
  }
  if(correo===false)await db.query('DELETE FROM correo_alertas_pendiente q USING avisos_cliente a WHERE q.aviso_id=a.id AND a.cliente_id=$1',[req.user.id]);
 });
 res.sendStatus(204);
}));
export default router;

