import {assignReservation,customerReservations} from '../services/reservation-advisor.js';
import {availableSlots,publicAppointmentTypes,validateAppointment} from '../services/agenda.js';
import express from 'express';
import {pool,one,tx} from '../db.js';
import {authenticated,perm} from '../middleware/auth.js';
import {asyncRoute as a,fail,text,amount,id,date} from '../services/util.js';
import {vehicles} from '../repositories/catalog.js';
import {settings,notify} from '../repositories/operations.js';
import {ateliers} from '../services/ateliers.js';
export function publicRoutes(){const r=express.Router();
r.get('/ateliers',a(async(req,res)=>res.json({ateliers:await ateliers()})));

r.get('/vehicles', a(async (req, res) => {

    const catalog = await vehicles(pool, {
        publicOnly: true,
        category: text(req.query.category, 20).toLowerCase(),
        site: text(req.query.atelier, 30),
        availableOnly: req.query.availability === 'available'
    });

    const vehicleIds = catalog.map(v => v.id);

    const { rows: promotions } = await pool.query(`
        SELECT DISTINCT ON (a.vehiculo_id)
            a.vehiculo_id,
            a.promocion_id,
            a.nombre,
            a.descripcion,
            a.condiciones,
            a.fin,
            a.descuento_rd,
            a.precio_oferta
        FROM vw_promociones_aplicables a
        JOIN promociones p
            ON p.id = a.promocion_id
        WHERE a.vehiculo_id = ANY($1::uuid[])
        ORDER BY
            a.vehiculo_id,
            p.prioridad DESC,
            a.precio_oferta ASC,
            a.promocion_id
    `, [vehicleIds]);

    const promotionMap = new Map(
        promotions.map(p => [p.vehiculo_id, p])
    );

    const enrichedVehicles = catalog.map(v => {

        const promotion = promotionMap.get(v.id);
        const originalPrice = Number(v.priceNumeric);
        const offerPrice = Number(promotion?.precio_oferta);

        const hasPromotion = Boolean(
            promotion &&
            v.status === 'Disponible' &&
            Number.isFinite(offerPrice) &&
            offerPrice > 0 &&
            offerPrice < originalPrice
        );

        return {
            ...v,

            originalPriceNumeric: originalPrice,

            priceNumeric: hasPromotion
                ? offerPrice
                : originalPrice,

            hasPromotion,

            promotionId: hasPromotion
                ? promotion.promocion_id
                : null,

            promotionName: hasPromotion
                ? promotion.nombre
                : null,

            promotionDescription: hasPromotion
                ? promotion.descripcion
                : null,

            promotionConditions: hasPromotion
                ? promotion.condiciones
                : null,

            promotionEndsAt: hasPromotion
                ? promotion.fin
                : null,

            promotionSavings: hasPromotion
                ? originalPrice - offerPrice
                : 0,

            promotionPercent: hasPromotion
                ? Number(
                    ((originalPrice - offerPrice) / originalPrice * 100)
                    .toFixed(2)
                )
                : 0
        };

    });

    res.set('Cache-Control', 'no-store');

    res.json({
        vehicles: enrichedVehicles,
        settings: await settings()
    });

}));

r.post('/vehicles/:id/view',a(async(req,res)=>{const v=await one(pool,`UPDATE vehiculos SET vistas_totales=vistas_totales+1 WHERE (id_vehiculo::text=$1 OR sku=$1) AND publicado AND estado_inventario IN ('DISPONIBLE','RESERVADO') RETURNING vistas_totales AS views`,[req.params.id]);if(!v)throw fail(404,'Vehículo no encontrado');res.json(v);}));
r.get('/disponibilidad',a(async(req,res)=>{
 const vehicle=id(req.query.vehiculo),day=text(req.query.fecha,10),type=req.query.tipo||null;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0,10)!==day)throw fail(400,'Fecha inválida');
 if(type&&!req.user)throw fail(401,'Inicia sesión para consultar asesores');
 if(type&&!publicAppointmentTypes.includes(type))throw fail(400,'Tipo de cita no disponible');
 const {rows}=await availableSlots(pool,{vehicle,day,type,advisor:req.query.asesor?id(req.query.asesor):null});
 res.json(type?rows:rows.map(row=>row.cita));
}));
r.get('/settings',a(async(req,res)=>res.json({settings:await settings()})));
r.get('/inquiries',authenticated,a(async(req,res)=>{
  const {rows}=await pool.query('SELECT codigo_seguimiento,estado FROM solicitudes_contacto WHERE usuario_id=$1 ORDER BY created_at DESC',[req.user.id]);
  res.json({inquiries:rows});
}));
r.post('/inquiries',authenticated,perm('contacto:crear'),a(async(req,res)=>{
  const ref=text(req.body.vehicle,150);
  const type=req.body.type==='COTIZACION'?'COTIZACION':'INFORMACION';
  const v=ref?await one(pool,'SELECT id_vehiculo FROM vehiculos WHERE (sku=$1 OR id_vehiculo::text=$1) AND publicado',[ref]):null;
  if(type==='COTIZACION'&&!v)throw fail(400,'Selecciona un vehículo publicado para solicitar cotización.');
  const x=await tx(async db=>{
    if(type==='COTIZACION'){
      await db.query('SELECT 1 FROM usuarios WHERE id_usuario=$1 FOR UPDATE',[req.user.id]);
      const existing=await one(db,`SELECT id_solicitud p_solicitud_id,codigo_seguimiento p_codigo_seguimiento FROM solicitudes_contacto
        WHERE usuario_id=$1 AND vehiculo_id=$2 AND tipo_solicitud='COTIZACION' AND estado NOT IN ('CERRADA','CANCELADA')
        ORDER BY created_at DESC LIMIT 1`,[req.user.id,v.id_vehiculo]);
      if(existing)return existing;
    }
    const o=await one(db,`CALL sp_crear_solicitud_contacto($1::text,$2::varchar,NULL,NULL,$3::uuid,$4::varchar,$5::enum_tipo_solicitud,$6::text)`,
      [req.accessToken,text(req.body.location,30).toLowerCase().replace(/ /g,'-'),v?.id_vehiculo||null,ref||null,type,text(req.body.comments||req.body.message)]);
    await notify(db,'inquiry',type==='COTIZACION'?'Solicitud de cotización':'Nueva consulta',o.p_codigo_seguimiento,'consultas',o.p_solicitud_id);
    await db.query('INSERT INTO correo_consultas_pendiente(solicitud_id) VALUES ($1)',[o.p_solicitud_id]);
    return o;
  });
  res.status(201).json({inquiry:{id:x.p_solicitud_id,code:x.p_codigo_seguimiento}});
}));
r.post('/financing-simulations',a(async(req,res)=>{const key=text(req.body.vehicleId,40);const v=await one(pool,`SELECT id_vehiculo FROM vehiculos WHERE (id_vehiculo::text=$1 OR sku=$1) AND publicado AND estado_inventario IN ('DISPONIBLE','RESERVADO')`,[key]);if(!v)throw fail(404,'Vehículo no disponible');const m=Number(req.body.months);if(!Number.isInteger(m)||m<1||m>120)throw fail(400,'Plazo inválido');const f=await one(pool,'SELECT * FROM fn_calcular_cuota_financiamiento($1::uuid,$2::numeric,$3::smallint,$4::uuid,true)',[v.id_vehiculo,amount(req.body.downPayment),m,req.user?.id||null]);res.status(201).json({simulation:f});}));
r.post('/reservations',authenticated,perm('reserva:crear'),a(async(req,res)=>{
 const b=req.body,type=b.type||'RESERVA_COMPRA',vehicle=id(b.vehicleId),when=date(b.scheduledAt);
 const purchase=type==='RESERVA_COMPRA';
 if(!purchase&&!publicAppointmentTypes.includes(type))throw fail(400,'Tipo de cita no disponible.');
 if(purchase&&req.user.roleCode!=='CLIENTE_VIP')throw fail(403,'La reserva pública corresponde a una cuenta de cliente.');
 if(purchase&&b.advisorId!=null)throw fail(400,'El atelier asigna automáticamente al asesor de la reserva.');
 const advisor=b.advisorId?id(b.advisorId):null;
 const reservation=await tx(async db=>{
   let location=text(b.location,30);
   if(purchase){
     await db.query('SELECT 1 FROM usuarios WHERE id_usuario=$1 FOR UPDATE',[req.user.id]);
     const unit=await one(db,`SELECT s.codigo_sede,v.estado_inventario FROM vehiculos v
       JOIN sedes_ateliers s ON s.id_sede=v.sede_id AND s.activa WHERE v.id_vehiculo=$1 AND v.publicado FOR UPDATE OF v`,[vehicle]);
     if(!unit)throw fail(404,'Vehículo en un atelier activo no disponible.');
     if(unit.estado_inventario!=='DISPONIBLE')throw fail(409,'La unidad ya no está disponible para reservar.');
     location=unit.codigo_sede;
   }else{
     await db.query('SELECT id_vehiculo FROM vehiculos WHERE id_vehiculo=$1 FOR UPDATE',[vehicle]);
     await validateAppointment(db,{vehicle,location,when,type,advisor});
   }
   const created=await one(db,`CALL sp_reservar_vehiculo_cita($1::text,$2::uuid,$3::varchar,$4::enum_tipo_cita,$5::timestamptz,NULL,NULL,$6::numeric,$7::boolean,$8::int,$9::text)`,
     [req.accessToken,vehicle,location,type,when,amount(b.depositAmount??0),b.requiresDelivery===true,b.provinceId||null,text(b.address)||null]);
   if(purchase){
     await assignReservation(db,created.p_reserva_id,req.user.id);
     const [r]=await customerReservations(db,req.user.id,created.p_reserva_id);
     return {id:r.id_reserva,code:r.codigo_reserva,vehicleTitle:r.titulo,atelier:r.sede,status:r.estado,
       advisor:r.advisor,assignmentStatus:r.assignmentStatus,canMessage:r.canMessage};
   }
   if(advisor)await db.query('UPDATE reservas_citas SET asesor_id=$2 WHERE id_reserva=$1',[created.p_reserva_id,advisor]);
   await notify(db,'appointment','Nueva cita',created.p_codigo_reserva,'citas',created.p_reserva_id);
   return {id:created.p_reserva_id,code:created.p_codigo_reserva};
 });
 res.status(201).json({reservation});
}));
r.get('/reservations',authenticated,a(async(req,res)=>res.json({reservations:await customerReservations(pool,req.user.id,null,true)})));
r.post('/reservations/:id/cancel',authenticated,perm('reserva:cancelar'),a(async(req,res)=>{
 const key=id(req.params.id);
 await tx(async db=>{
   const r=await one(db,'SELECT vehiculo_id FROM reservas_citas WHERE id_reserva=$1 AND usuario_id=$2',[key,req.user.id]);
   if(!r)throw fail(404,'Reserva no encontrada.');
   await db.query('SELECT 1 FROM vehiculos WHERE id_vehiculo=$1 FOR UPDATE',[r.vehiculo_id]);
   const current=await one(db,`SELECT 1 FROM reservas_citas WHERE id_reserva=$1 AND estado IN ('SOLICITADA','CONFIRMADA')
     AND (tipo_cita<>'RESERVA_COMPRA' OR expira_en>now())`,[key]);
   if(!current)throw fail(409,'La reserva ya no se puede cancelar.');
   await db.query('CALL sp_cancelar_reserva($1::text,$2::uuid,$3::text)',[req.accessToken,key,text(req.body.reason)||'Cancelada por el usuario']);
 });
 res.json({ok:true});
}));
return r;}
