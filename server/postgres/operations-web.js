import express from 'express';
import { pool } from './db.js';
import { categories } from './routes/rentabilidad.js';
import { perm } from './middleware/auth.js';
import { asyncRoute as route, text } from './services/util.js';

export function operationsWebRoutes() {
  const r=express.Router();
  const rows=async (sql,args)=>(await pool.query(sql,args)).rows;
  const suppliers=()=>rows(`SELECT id,left(id::text,8) code,nombre name,rnc AS "taxId",tipo type,pais country,contacto AS "contactName",
    telefono phone,correo email,activo active,notas notes FROM proveedores ORDER BY nombre`);
  r.get('/suppliers',perm('proveedores:gestionar'),route(async(req,res)=>res.json({suppliers:await suppliers()})));
  r.get('/purchases',perm('compras:gestionar'),route(async(req,res)=>{
    const [purchases,activeSuppliers,unlinkedVehicles]=await Promise.all([
      rows(`SELECT c.id,left(c.id::text,8) code,c.proveedor_id AS "supplierId",p.nombre AS "supplierName",c.documento AS "invoiceRef",
      v.id_vehiculo AS "vehicleId",v.titulo AS "vehicleTitle",v.sku AS "vehicleSku",v.vin_chasis vin,v.anio AS "year",b.nombre brand,m.nombre model,
      c.precio*c.cambio AS "purchaseCostRd",v.precio_rd AS "listPriceRd",s.nombre_comercial location,c.fecha AS "createdAt"
      FROM compras_vehiculos c JOIN vehiculos v ON v.id_vehiculo=c.vehiculo_id JOIN modelos m ON m.id_modelo=v.modelo_id
      JOIN marcas b ON b.id_marca=m.marca_id LEFT JOIN proveedores p ON p.id=c.proveedor_id JOIN sedes_ateliers s ON s.id_sede=c.sede_id ORDER BY c.fecha DESC`),
      suppliers(),
      rows(`SELECT v.id_vehiculo id,v.titulo title,v.sku,v.vin_chasis vin FROM vehiculos v
        WHERE NOT EXISTS(SELECT 1 FROM compras_vehiculos c WHERE c.vehiculo_id=v.id_vehiculo)
        ORDER BY v.titulo,v.sku`)
    ]);
    res.json({purchases,suppliers:activeSuppliers,unlinkedVehicles});
  }));
  r.get('/expenses',perm('gastos:gestionar'),route(async(req,res)=>{
    const expenses=await rows(`SELECT g.id,g.vehiculo_id AS "vehicleId",v.titulo AS "vehicleTitle",g.categoria AS "categoryName",
      g.importe*g.cambio AS "amountRd",s.nombre_comercial sede,g.concepto description,g.fecha AS "incurredAt",left(g.id::text,8) code
      FROM gastos_vehiculos g JOIN vehiculos v ON v.id_vehiculo=g.vehiculo_id JOIN sedes_ateliers s ON s.id_sede=v.sede_id ORDER BY g.fecha DESC`);
    res.json({expenses,categories:Object.entries(categories).flatMap(([kind,list])=>list.map(name=>({id:kind+':'+name,name:kind+' · '+name})))});
  }));
  r.get('/profitability',perm('rentabilidad:leer'),route(async(req,res)=>{
    const items=await rows(`SELECT f.id AS "vehicleId",f.titulo title,f.sku,f.marca brand,f.sede location,(f.venta_id IS NOT NULL) realized,
      s.codigo AS "saleCode",f.adquisicion AS "purchaseCostRd",f.preparacion+f.gastos_venta AS "directExpensesRd",
      coalesce(f.ingreso,v.precio_rd) AS "saleOrListPriceRd",f.comisiones AS "commissionRd",
      f.beneficio_comercial AS "netMarginRd",f.margen AS "marginPct"
      FROM vw_rentabilidad_vehiculos f JOIN vehiculos v ON v.id_vehiculo=f.id LEFT JOIN ventas s ON s.id_venta=f.venta_id
      WHERE ($1='' OR f.marca=$1) ORDER BY f.titulo`,[text(req.query.brand,100)]);
    res.json({items});
  }));
  r.get('/commissions',perm('comisiones:gestionar'),route(async(req,res)=>{
    const [commissions,goals,policies]=await Promise.all([
      rows(`SELECT c.id,c.venta_id AS "saleId",c.asesor_id AS "advisorId",u.nombre_completo AS "advisorName",
        v.codigo AS "saleCode",left(c.id::text,8) code,a.titulo AS "vehicleTitle",v.precio_rd AS "salePriceRd",
        p.nombre AS "policyName",p.tipo AS "policyType",p.tarifa AS "ratePct",c.importe_rd AS "commissionAmountRd",
        CASE c.estado WHEN 'Calculada' THEN 'PENDIENTE' WHEN 'Pagada' THEN 'LIQUIDADA' ELSE upper(c.estado) END status,c.fecha AS "createdAt"
        FROM comisiones_ventas c JOIN ventas v ON v.id_venta=c.venta_id JOIN vehiculos a ON a.id_vehiculo=v.vehiculo_id
        JOIN politicas_comision p ON p.id=c.politica_id JOIN usuarios u ON u.id_usuario=c.asesor_id ORDER BY c.fecha DESC`),
      rows(`SELECT m.id,m.asesor_id AS "advisorId",u.nombre_completo AS "advisorName",to_char(m.desde,'YYYY-MM') AS "periodLabel",
        m.unidades AS "targetUnits",m.ingresos_rd AS "targetRevenueRd",(SELECT count(*)::int FROM ventas v WHERE v.asesor_id=m.asesor_id
          AND (v.vendido_en AT TIME ZONE 'America/Santo_Domingo')::date BETWEEN m.desde AND m.hasta) AS "actualUnits"
        FROM metas_comerciales m JOIN usuarios u ON u.id_usuario=m.asesor_id ORDER BY m.desde DESC`),
      rows(`SELECT id,nombre name,tipo type,tarifa AS pct FROM politicas_comision ORDER BY nombre`)
    ]);
    res.json({commissions,goals,policies});
  }));
  return r;
}
