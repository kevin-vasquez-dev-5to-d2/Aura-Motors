import express from 'express';
import {pool,one,tx} from '../db.js';
import {authenticated,perm} from '../middleware/auth.js';
import {asyncRoute,fail,id,text,amount,validEmail} from '../services/util.js';
import {audit} from '../repositories/operations.js';
import { enroll, earnActivity } from '../services/rewards.js';

const r=express.Router();
r.use(authenticated,(req,res,next)=>req.user.roleCode==='ADMIN'?next():next(fail(403,'Área financiera restringida')),perm('rentabilidad:leer'));
const rows=async(sql,args=[])=>(await pool.query(sql,args)).rows;
const optional=(s,limit=500)=>text(s,limit)||null;
function required(value,limit) {
  const s=text(value,limit);
  if(!s) throw fail(400,'Completa los campos obligatorios');
  return s;
}
function day(value) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value) throw fail(400,'Fecha inválida');
  return value;
}
function currency(b) {
  if(!['RD','USD'].includes(b.moneda)||!/^\d{1,8}(\.\d{1,4})?$/.test(String(b.cambio))||Number(b.cambio)<=0||(b.moneda==='RD' && Number(b.cambio)!==1)) throw fail(400,'Moneda o tasa histórica inválida');
  return [b.moneda,b.cambio];
}
export const categories={'Adquisición':['Transporte','Importación','Documentación','Otros'],'Preparación':['Reparaciones','Mantenimiento','Inspecciones','Limpieza','Preparación','Transporte','Accesorios','Administración','Publicidad','Otros'],'Venta':['Transporte','Documentación','Administración','Otros']};
function write(path,permission,operation) {
  r.post(path,perm(permission),asyncRoute(async(req,res)=>{
    const item=await tx(async db=>{
      const record=await operation(db,req.body,req.user.id);
      await audit(db,req.user.id,path.slice(1),record.id,'Registro financiero','INSERT');
      return record;
    });
    res.status(201).json(item);
  }));
}
r.get('/opciones',asyncRoute(async(req,res)=>{
  const [vehiculos,proveedores,monedas,tasaciones,politicas]=await Promise.all([
    rows('SELECT id_vehiculo id,titulo,sku FROM vehiculos ORDER BY titulo'),
    rows('SELECT * FROM proveedores ORDER BY nombre'),
    rows('SELECT codigo,tasa_respecto_rd FROM monedas WHERE activa ORDER BY codigo'),
    rows("SELECT t.id,t.marca,t.modelo,t.vin,t.oferta_rd FROM tasaciones t WHERE t.estado='Completada' AND NOT EXISTS(SELECT 1 FROM compras_vehiculos c WHERE c.tasacion_id=t.id)"),
    rows('SELECT * FROM politicas_comision ORDER BY nombre')
  ]);
  res.json({vehiculos,proveedores,monedas,tasaciones,politicas,categorias:categories});
}));
r.get('/',asyncRoute(async(req,res)=>{
  const q=req.query;
  const filters=[],args=[];
  function filter(sql,value){args.push(value);filters.push(sql.replace('?', '$'+args.length));}
  if(q.vehiculo)filter('id=?',id(q.vehiculo));
  if(q.marca)filter('marca=?',text(q.marca,100));
  if(q.sede)filter('sede=?',text(q.sede,160));
  if(q.desde)filter('coalesce(fecha_venta,fecha_compra)>=?',day(q.desde));
  if(q.hasta)filter('coalesce(fecha_venta,fecha_compra)<=?',day(q.hasta));
  if(q.desde&&q.hasta&&q.desde>q.hasta)throw fail(400,'Intervalo inválido');
  const source=' FROM vw_rentabilidad_vehiculos '+(filters.length?'WHERE '+filters.join(' AND '):'');
  const page=Math.max(1,Number.parseInt(q.pagina,10)||1);
  const [items,totals,ranking,losses,groups]=await Promise.all([
    rows('SELECT *'+source+' ORDER BY titulo,id LIMIT 50 OFFSET $'+(args.length+1),[...args,Math.min(page-1,1000000)*50]),
    rows('SELECT count(*) cantidad,sum(ingreso) ingresos,sum(adquisicion) adquisicion,sum(preparacion+gastos_venta) gastos,sum(beneficio_bruto) bruto,sum(beneficio_comercial) beneficio,round(avg(margen),2) margen_promedio,count(*) FILTER(WHERE ingreso IS NOT NULL AND compra_id IS NULL) costo_pendiente'+source,args),
    rows('SELECT titulo,beneficio_comercial FROM (SELECT *'+source+') f WHERE beneficio_comercial IS NOT NULL ORDER BY beneficio_comercial DESC LIMIT 5',args),
    rows('SELECT titulo,beneficio_comercial FROM (SELECT *'+source+') f WHERE beneficio_comercial<0 ORDER BY beneficio_comercial LIMIT 10',args),
    rows(`SELECT dimension, etiqueta,sum(beneficio_comercial) beneficio FROM (SELECT *`+source+`) f CROSS JOIN LATERAL (VALUES ('Marca',marca),('Sede',sede),('Mes de venta',to_char(fecha_venta,'YYYY-MM'))) d(dimension,etiqueta) WHERE beneficio_comercial IS NOT NULL GROUP BY dimension,etiqueta ORDER BY dimension,etiqueta`,args)
  ]);
  res.json({items,totals:totals[0],ranking,losses,groups});
}));
r.get('/vehiculos/:id',asyncRoute(async(req,res)=>{
  const key=id(req.params.id);
  const [compra,gastos,comisiones]=await Promise.all([
    rows('SELECT c.*,p.nombre proveedor FROM compras_vehiculos c LEFT JOIN proveedores p ON p.id=c.proveedor_id WHERE vehiculo_id=$1',[key]),
    rows('SELECT g.id,g.clase,g.categoria,g.concepto,g.importe,g.moneda,g.cambio,g.fecha,g.documento,g.notas,g.comprobante_pdf IS NOT NULL comprobante,u.nombre_completo responsable FROM gastos_vehiculos g JOIN usuarios u ON u.id_usuario=g.responsable WHERE vehiculo_id=$1 ORDER BY fecha DESC',[key]),
    rows('SELECT c.*,p.nombre politica FROM comisiones_ventas c JOIN politicas_comision p ON p.id=c.politica_id JOIN ventas v ON v.id_venta=c.venta_id WHERE v.vehiculo_id=$1 ORDER BY fecha DESC',[key])
  ]);res.json({compra:compra[0],gastos,comisiones});
}));
write('/proveedores','proveedores:gestionar',async(db,b,actor)=>{
  if(b.correo&&!validEmail(b.correo))throw fail(400,'Correo de proveedor inválido');
  return one(db,`INSERT INTO proveedores(nombre,razon_social,rnc,contacto,telefono,correo,direccion,pais,tipo,notas,creado_por)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,[required(b.nombre,150),optional(b.razon_social,180),optional(b.rnc,25),optional(b.contacto,120),optional(b.telefono,40),optional(b.correo,180),optional(b.direccion),optional(b.pais,80),optional(b.tipo,80),optional(b.notas),actor]);
});
r.patch('/proveedores/:id',perm('proveedores:gestionar'),asyncRoute(async(req,res)=>{
  if(typeof req.body.activo!=='boolean')throw fail(400,'Estado inválido');
  const item=await one(pool,'UPDATE proveedores SET activo=$2 WHERE id=$1 RETURNING id',[id(req.params.id),req.body.activo]);
  if(!item)throw fail(404,'Proveedor no encontrado');
  res.json(item);
}));
export async function registerVehiclePurchase(db,b,actor){
  const vehicle=await one(db,'SELECT id_vehiculo,sede_id,vin_chasis FROM vehiculos WHERE id_vehiculo=$1 FOR UPDATE',[id(b.vehiculo)]);
  if(!vehicle)throw fail(404,'Vehículo no encontrado');
  if(await one(db,'SELECT 1 FROM compras_vehiculos WHERE vehiculo_id=$1',[vehicle.id_vehiculo]))throw fail(409,'La unidad ya tiene una adquisición registrada.');
  let price=amount(b.precio,0.01);
  const [money,rate]=currency(b);
  if(Boolean(b.proveedor)===Boolean(b.tasacion))throw fail(400,'Seleccione un proveedor o una tasación completada');
  let tradein;
  if(b.tasacion){
    const t=tradein=await one(db,"SELECT id,cliente_id,venta_id,vin,oferta_rd FROM tasaciones WHERE id=$1 AND estado='Completada' FOR UPDATE",[id(b.tasacion)]);
    if(!t||money!=='RD'||Number(t.oferta_rd)!==price||!t.vin||t.vin.toUpperCase()!==vehicle.vin_chasis?.toUpperCase())throw fail(409,'Verifique la tasación completada, su oferta en RD$ y el VIN de la unidad');
  }else if(!await one(db,'SELECT 1 FROM proveedores WHERE id=$1 AND activo FOR SHARE',[id(b.proveedor)]))throw fail(409,'Proveedor inactivo o inexistente');
  const purchase=await one(db,`INSERT INTO compras_vehiculos(vehiculo_id,proveedor_id,tasacion_id,sede_id,fecha,moneda,cambio,precio,documento,registrado_por)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,[vehicle.id_vehiculo,b.proveedor||null,b.tasacion||null,vehicle.sede_id,day(b.fecha),money,rate,price,optional(b.documento,120),actor]);
  if(tradein?.venta_id&&!await one(db,'SELECT 1 FROM rewards_sale_reversals WHERE sale_id=$1',[tradein.venta_id])){
    await enroll(db,tradein.cliente_id);
    await earnActivity(db,tradein.cliente_id,'tradein',tradein.id,'Trade-In completado',tradein.venta_id);
  }
  return purchase;
}
write('/compras','compras:gestionar',registerVehiclePurchase);
write('/gastos','gastos:gestionar',async(db,b,actor)=>{
  if(!Object.hasOwn(categories,b.clase)||!categories[b.clase].includes(b.categoria))throw fail(400,'Categoría no válida para este gasto');
  const [money,rate]=currency(b);
  const proof=b.pdf?Buffer.from(String(b.pdf),'base64'):null;
  if(proof&&(proof.length>2097152||proof.subarray(0,5).toString()!=='%PDF-'))throw fail(400,'El comprobante debe ser un PDF de hasta 2 MB');
  return one(db,`INSERT INTO gastos_vehiculos(id,vehiculo_id,clase,categoria,concepto,fecha,importe,moneda,cambio,documento,comprobante_pdf,notas,responsable)
  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,[id(b.id),id(b.vehiculo),b.clase,b.categoria,required(b.concepto,180),day(b.fecha),amount(b.importe,.01),money,rate,optional(b.documento,120),proof,optional(b.notas),actor]);
});
r.get('/gastos/:id/comprobante',asyncRoute(async(req,res)=>{
 const file=await one(pool,'SELECT comprobante_pdf FROM gastos_vehiculos WHERE id=$1',[id(req.params.id)]);
 if(!file?.comprobante_pdf)throw fail(404,'Comprobante no registrado');
 res.set('Content-Security-Policy',"sandbox; default-src 'none'").attachment('comprobante.pdf').send(file.comprobante_pdf);
}));
write('/politicas','comisiones:gestionar',async(db,b)=>{
 if(!['Fija','Porcentaje venta','Porcentaje beneficio'].includes(b.tipo))throw fail(400,'Tipo de política inválido');
 const tarifa=amount(b.tarifa,.01);
 if(b.tipo!=='Fija'&&tarifa>100)throw fail(400,'Porcentaje superior a 100');
 return one(db,'INSERT INTO politicas_comision(nombre,tipo,tarifa) VALUES($1,$2,$3) RETURNING id',[required(b.nombre,120),b.tipo,tarifa]);
});
write('/comisiones','comisiones:gestionar',async(db,b)=>{
 const sale=await one(db,'SELECT id_venta FROM ventas WHERE vehiculo_id=$1 FOR UPDATE',[id(b.vehiculo)]);
 if(!sale)throw fail(409,'La unidad todavía no tiene venta');
 if(await one(db,"SELECT 1 FROM comisiones_ventas WHERE venta_id=$1 AND estado<>'Anulada'",[sale.id_venta]))throw fail(409,'La venta ya tiene una comisión activa.');
 const record=await one(db,`WITH base AS (
 SELECT p.*, v.id_venta,v.asesor_id,CASE p.tipo WHEN 'Fija' THEN 1 WHEN 'Porcentaje venta' THEN v.precio_rd ELSE greatest(f.beneficio_bruto,0) END AS base
 FROM politicas_comision p CROSS JOIN ventas v JOIN vw_rentabilidad_vehiculos f ON f.venta_id=v.id_venta
 WHERE p.id=$1 AND v.id_venta=$2 AND (p.tipo<>'Porcentaje beneficio' OR f.beneficio_bruto IS NOT NULL))
 INSERT INTO comisiones_ventas(venta_id,asesor_id,politica_id,base_rd,importe_rd)
 SELECT id_venta,asesor_id,id,base,CASE WHEN tipo='Fija' THEN tarifa ELSE round(tarifa*base/100,2) END FROM base RETURNING id`,[id(b.politica),sale.id_venta]);
 if(!record)throw fail(409,'Falta política o costo de adquisición');return record;
});
r.patch('/comisiones/:id',perm('comisiones:gestionar'),asyncRoute(async(req,res)=>{
 const previous={Aprobada:['Calculada'],Pagada:['Aprobada'],Anulada:['Calculada','Aprobada']}[req.body.estado];
 if(!Array.isArray(previous))throw fail(400,'Estado no autorizado');
 const record=await one(pool,'UPDATE comisiones_ventas SET estado=$2 WHERE id=$1 AND estado=ANY($3::text[]) RETURNING id',[id(req.params.id),req.body.estado,previous]);
 if(!record)throw fail(409,'La comisión cambió de estado');res.json(record);
}));
import operaciones from './operaciones-inventario.js';
r.use('/operaciones',operaciones);
export default r;

