import express from 'express';
import { randomUUID } from 'node:crypto';
import { one, pool } from './db.js';
import { authenticated, perm } from './middleware/auth.js';
import { asyncRoute as route, fail, id, text, dealerDate } from './services/util.js';
import profitability, { categories } from './routes/rentabilidad.js';
import attention from './routes/atencion.js';
import { rowsForTasaciones } from './trade-in-web.js';

const responseNames = new Map(Object.entries({
  'proveedores:gestionar':['suppliers:read','suppliers:write'],
  'compras:gestionar':['purchases:read','purchases:write'],
  'gastos:gestionar':['expenses:read','expenses:write'],
  'rentabilidad:leer':['profitability:read'],
  'comisiones:gestionar':['commissions:read','commissions:write'],
  'tasaciones:administrar':['tradein:read'],
  'studio:gestionar':['studio:admin'],
  'showroom:presentar':['showroom:read']
}));
export function uiUser(user) {
  return {...user,role:user.roleCode,
    permissions:[...new Set(user.permissions.flatMap(key=>[key,...(responseNames.get(key)||[])]))]};
}

function handoff(router, path) {
  return (req,res,next)=>{
    const url=req.url;
    req.url=typeof path==='function'?path(req):path;
    router(req,res,error=>{req.url=url;next(error);});
  };
}
function adapt(map) {
  return route(async(req,res,next)=>{req.body=await map(req.body,req);next();});
}

export function staffAdminRoutes() {
  const r=express.Router();
  r.post('/suppliers',perm('proveedores:gestionar'),adapt(b=>({
    nombre:b.name,rnc:b.taxId,tipo:b.type,pais:b.country,contacto:b.contactName,telefono:b.phone,correo:b.email,notas:b.notes
  })),handoff(profitability,'/proveedores'));
  r.patch('/suppliers/:id',perm('proveedores:gestionar'),adapt(b=>({activo:b.active})),handoff(profitability,req=>'/proveedores/'+id(req.params.id)));
  r.post('/purchases',perm('compras:gestionar'),adapt(async b=>{
    const unit=b.vehicleId ? {id:id(b.vehicleId)} : await one(pool,
      'SELECT id_vehiculo id FROM vehiculos WHERE upper(vin_chasis)=$1',[text(b.vin,30).toUpperCase()]);
    if(!unit)throw fail(404,'Unidad no encontrada. Usa Registrar Compra para dar de alta una unidad nueva.');
    return {vehiculo:unit.id,proveedor:b.supplierId,precio:b.purchaseCostRd,documento:b.invoiceRef,
      moneda:'RD',cambio:1,fecha:dealerDate()};
  }),handoff(profitability,'/compras'));
  r.post('/expenses',perm('gastos:gestionar'),adapt(async b=>{
    if(!b.vehicleId)throw fail(400,'Vincula el gasto a una unidad de inventario.');
    const [clase,categoria]=text(b.categoryId,80).split(':');
    if(!categories[clase]?.includes(categoria))throw fail(400,'Categoría de gasto inválida.');
    return {id:randomUUID(),vehiculo:b.vehicleId,clase,categoria,concepto:b.description,
      importe:b.amountRd,moneda:'RD',cambio:1,fecha:dealerDate()};
  }),handoff(profitability,'/gastos'));
  r.post('/commissions',perm('comisiones:gestionar'),adapt(async b=>{
    if(Number(b.bonusRd||0)!==0)throw fail(400,'El bono se registra en Metas.');
    const sale=await one(pool,'SELECT vehiculo_id FROM ventas WHERE id_venta=$1',[id(b.saleId)]);
    if(!sale)throw fail(404,'Venta no disponible.');
    if(b.policyId)return {vehiculo:sale.vehiculo_id,politica:id(b.policyId)};
    const rate=Number(b.ratePct);
    if(!Number.isFinite(rate)||rate<=0||rate>100)throw fail(400,'Selecciona una política de comisión.');
    const policy=await one(pool,"SELECT id FROM politicas_comision WHERE tipo='Porcentaje venta' AND tarifa=$1 ORDER BY id LIMIT 1",[rate]);
    if(!policy)throw fail(409,'Configura una política autorizada para esta tasa.');
    return {vehiculo:sale.vehiculo_id,politica:policy.id};
  }),handoff(profitability,'/comisiones'));
  r.patch('/commissions/:id',perm('comisiones:gestionar'),adapt(b=>({
    estado:({APROBADA:'Aprobada',LIQUIDADA:'Pagada',ANULADA:'Anulada'})[b.status]
  })),handoff(profitability,req=>'/comisiones/'+id(req.params.id)));
  r.post('/goals',perm('metas:gestionar'),adapt(b=>{
    const period=text(b.periodLabel,20);
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)||Number(period.slice(0,4))<2000||Number(period.slice(0,4))>2100)throw fail(400,'Período inválido.');
    const [year,month]=period.split('-').map(Number);
    const days=new Date(Date.UTC(year,month,0)).getUTCDate();
    return {asesor:b.advisorId,desde:period+'-01',hasta:period+'-'+days,
      unidades:Number(b.targetUnits),ingresos_rd:b.targetRevenueRd};
  }),handoff(attention,'/metas'));
  r.get('/trade-in',perm('tasaciones:administrar'),route(async(req,res)=>res.json({tradeIns:await rowsForTasaciones(null)})));
  return r;
}
export function employeeQuoteRoutes() {
  const r=express.Router();
  r.use(authenticated,perm('cotizaciones:leer'));
  r.get('/',route(async(req,res)=>{
    const {rows}=await pool.query(`SELECT c.id,'COT-'||c.numero AS code,CASE WHEN c.estado IN ('Emitida','Enviada') AND c.vence_en<=now() THEN 'Vencida' ELSE c.estado END status,
      c.vence_en AS "validUntil",c.datos->>'moneda' moneda,o.id AS "opportunityId",o.codigo AS "opportunityCode",
      u.nombre_completo AS "clientName",c.datos->'vehiculo'->>'titulo' AS "vehicleTitle",
      c.datos->>'precio' AS "basePriceRd",c.datos->>'descuento' AS "discountRd",c.datos->>'total' AS "totalRd"
      FROM cotizaciones c JOIN usuarios u ON u.id_usuario=c.cliente_id LEFT JOIN LATERAL (SELECT id,codigo FROM oportunidades_comerciales WHERE cotizacion_id=c.id ORDER BY actualizada_en DESC LIMIT 1) o ON true WHERE ($2='ADMIN' OR (c.asesor_id=$1
      AND EXISTS(SELECT 1 FROM perfiles_crm p WHERE p.usuario_id=c.cliente_id AND p.asesor_id=$1))) ORDER BY c.creada_en DESC LIMIT 100`,[req.user.id,req.user.roleCode]);
    res.json({quotes:rows});
  }));
  return r;
}
