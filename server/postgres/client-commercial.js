import express from 'express';
import { one, pool } from './db.js';
import { perm } from './middleware/auth.js';
import { amount, asyncRoute as route, fail, id, text } from './services/util.js';
import { financing, settings } from './repositories/operations.js';
import { rowsForTasaciones } from './trade-in-web.js';
import { buildAmortizationSchedule } from '../services/util.js';

const rows = async (sql, args) => (await pool.query(sql, args)).rows;
const aftersalesTypes = {
  'Mantenimiento Programado':'Mantenimiento','Revisión de Garantía':'Garantía',
  'Detailing y Cerámico':'Reparación','Diagnóstico Técnico':'Inspección'
};

export function clientCommercialRoutes() {
  const r=express.Router();
  r.get('/comparaciones',perm('comparaciones:propia'),route(async(req,res)=>{
    const comparisons=await rows(`SELECT id,titulo title,observaciones AS "recommendationNotes",publicada_en AS "createdAt"
      FROM comparaciones_comerciales WHERE cliente_id=$1 AND publicada_en IS NOT NULL ORDER BY publicada_en DESC LIMIT 100`,[req.user.id]);
    res.json({comparisons});
  }));
  r.get('/lista-espera',perm('espera:propia'),route(async(req,res)=>{
    const waitlist=await rows(`SELECT l.id,m.nombre model,b.nombre brand,l.anio_preferido AS "minYear",l.presupuesto_rd AS "maxBudgetRd",
      l.estado status,l.creada_en AS "createdAt" FROM lista_espera_vehiculos l JOIN modelos m ON m.id_modelo=l.modelo_id
      JOIN marcas b ON b.id_marca=m.marca_id WHERE l.cliente_id=$1 ORDER BY l.creada_en DESC LIMIT 100`,[req.user.id]);
    res.json({waitlist});
  }));
  r.post('/lista-espera',perm('espera:propia'),route(async(req,res)=>{
    const b=req.body;
    const model=await one(pool,`SELECT m.id_modelo id FROM modelos m JOIN marcas a ON a.id_marca=m.marca_id
      WHERE lower(a.nombre)=lower($1) AND lower(m.nombre)=lower($2)`,[text(b.brand,80),text(b.model,80)]);
    if(!model)throw fail(400,'Selecciona una marca y modelo registrados.');
    const year=b.minYear==null?null:Number(b.minYear);
    if(year!==null&&(!Number.isInteger(year)||year<1900||year>2100))throw fail(400,'Año inválido.');
    const item=await one(pool,`INSERT INTO lista_espera_vehiculos(cliente_id,asesor_id,modelo_id,anio_preferido,presupuesto_rd)
      VALUES($1,(SELECT asesor_id FROM perfiles_crm WHERE usuario_id=$1),$2,$3,$4) RETURNING id`,
      [req.user.id,model.id,year,b.maxBudgetRd==null?null:amount(b.maxBudgetRd,0.01)]);
    res.status(201).json({waitlist:item});
  }));
  r.delete('/lista-espera/:id',perm('espera:propia'),route(async(req,res)=>{
    const item=await one(pool,`UPDATE lista_espera_vehiculos SET estado='Cancelada',actualizada_en=now()
      WHERE id=$1 AND cliente_id=$2 AND estado NOT IN ('Cancelada','Convertida') RETURNING id`,[id(req.params.id),req.user.id]);
    if(!item)throw fail(404,'Solicitud activa no encontrada.');
    res.json({ok:true});
  }));
  r.get('/financiamiento',route(async(req,res)=>{
    const [items,config]=await Promise.all([financing(pool,req.user.id),settings()]);
    const {referenceInterestRate,financingPlans,defaultDownPaymentPct,minDownPaymentPct,maxDownPaymentPct}=config;
    res.json({financing:items,referenceInterestRate,financingPlans,defaultDownPaymentPct,minDownPaymentPct,maxDownPaymentPct});
  }));
  r.post('/financiamiento',route(async(req,res)=>{
    const {vehicleId,downPayment,months,save}=req.body;
    const term=Number(months);
    if(!Number.isInteger(term)||term<1||term>120)throw fail(400,'Plazo inválido.');
    const key=id(vehicleId);
    if(!await one(pool,"SELECT 1 FROM vehiculos WHERE id_vehiculo=$1 AND publicado AND estado_inventario IN ('DISPONIBLE','RESERVADO')",[key]))
      throw fail(404,'Vehículo no disponible.');
    const quote=await one(pool,'SELECT * FROM fn_calcular_cuota_financiamiento($1::uuid,$2::numeric,$3::smallint,$4::uuid,$5::boolean)',
      [key,amount(downPayment??0),term,req.user.id,save===true]);
    const loanAmount=Number(quote.monto_financiar_rd),annualRatePct=Number(quote.tasa_anual_aplicada),monthly=Number(quote.cuota_mensual_rd);
    const schedule=buildAmortizationSchedule({loanAmount,months:term,annualRatePct});
    res.status(save===true?201:200).json({quote:{monthly,loanAmount,annualRatePct,totalInterest:schedule.reduce((sum,row)=>sum+row.interest,0)},schedule});
  }));
  


// Consultar solicitudes y vehículos adquiridos por el cliente.
r.get('/posventa', perm('atencion:propia'), route(async (req, res) => {

    const [aftersales, ownedVehicles] = await Promise.all([

        rows(`
            SELECT
                a.id,
                a.id::text AS code,
                a.tipo AS "serviceType",
                a.solicitud AS description,
                a.estado AS status,
                a.respuesta AS response,
                a.cita AS "scheduledAt",
                a.creado_en AS "createdAt",
                s.codigo AS "saleCode",
                v.titulo AS "vehicleTitle"

            FROM servicios_posventa a

            JOIN ventas s
                ON s.id_venta = a.venta_id

            JOIN vehiculos v
                ON v.id_vehiculo = s.vehiculo_id

            WHERE s.usuario_id = $1

            ORDER BY a.creado_en DESC

        `, [req.user.id]),

        rows(`
            SELECT
                s.id_venta AS "saleId",
                s.codigo AS "saleCode",
                v.id_vehiculo AS "vehicleId",
                v.titulo AS title,
                v.sku AS sku,
                v.anio AS year

            FROM ventas s

            JOIN vehiculos v
                ON v.id_vehiculo = s.vehiculo_id

            WHERE s.usuario_id = $1

            ORDER BY s.vendido_en DESC

        `, [req.user.id])

    ]);

    res.json({
        aftersales,
        ownedVehicles
    });

}));


// Registrar solicitud de servicio posventa.
r.post('/posventa', perm('atencion:propia'), route(async (req, res) => {

    const b = req.body;

    const serviceType = text(b.serviceType, 70);

    const type = Object.hasOwn(aftersalesTypes, serviceType)
        ? aftersalesTypes[serviceType]
        : null;

    const description = text(b.description, 1800);

    if (!type || !description || !b.saleId) {
        throw fail(400, 'Completa el vehículo, tipo de servicio y descripción.');
    }

    const saleId = id(b.saleId);

    // Validar la titularidad real de la compra.
    const sale = await one(pool, `
        SELECT id_venta

        FROM ventas

        WHERE id_venta = $1
          AND usuario_id = $2

    `, [saleId, req.user.id]);

    if (!sale) {
        throw fail(404, 'La unidad seleccionada no pertenece a tu garaje.');
    }

    const preferred = text(b.preferredDate, 10);

    if (
        preferred &&
        (
            !/^\d{4}-\d{2}-\d{2}$/.test(preferred)
            || !Number.isFinite(Date.parse(preferred))
            || new Date(preferred).toISOString().slice(0, 10) !== preferred
        )
    ) {
        throw fail(400, 'Fecha preferida inválida.');
    }

    const requestDescription = preferred
        ? description + '\nFecha solicitada: ' + preferred
        : description;

    const item = await one(pool, `

        INSERT INTO servicios_posventa (
            venta_id,
            tipo,
            solicitud
        )

        VALUES ($1, $2, $3)

        RETURNING id

    `, [
        sale.id_venta,
        type,
        requestDescription
    ]);

    res.status(201).json({
        aftersale: item
    });

}));



  r.get('/trade-in',perm('tasaciones:propias'),route(async(req,res)=>res.json({tradeIns:await rowsForTasaciones(req.user.id)})));
  r.get('/documentos',perm('atencion:propia'),route(async(req,res)=>{
    const {rows:documentos}=await pool.query(`SELECT d.id,d.titulo,d.categoria,d.fecha,v.codigo AS venta
      FROM documentos_cliente d LEFT JOIN ventas v ON v.id_venta=d.venta_id AND v.usuario_id=d.cliente_id
      WHERE d.cliente_id=$1 ORDER BY d.fecha DESC,d.id LIMIT 100`,[req.user.id]);
    res.json({documentos});
  }));
  r.get('/documentos/:id/descargar',perm('atencion:propia'),route(async(req,res)=>{
    const item=await one(pool,'SELECT contenido FROM documentos_cliente WHERE cliente_id=$1 AND id=$2',[req.user.id,id(req.params.id)]);
    if(!item)throw fail(404,'Documento no disponible.');
    res.set('Content-Security-Policy',"sandbox; default-src 'none'").attachment('documento-aura.pdf').type('pdf').send(item.contenido);
  }));
  return r;
}
