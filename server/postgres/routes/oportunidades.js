import express from 'express';
import {pool,one,tx} from '../db.js';
import {authenticated,perm} from '../middleware/auth.js';
import {asyncRoute as a,fail,id,text,amount} from '../services/util.js';
import {commercialPrices} from '../services/precio-comercial.js';
import {opportunityStages as stages} from '../services/opportunity-stages.js';
import {reservationScope} from '../services/reservation-advisor.js';

const r=express.Router();
const losses=['Precio','Financiamiento','Disponibilidad','Otro concesionario','Cambio de preferencias','Falta de respuesta','Decisión pospuesta','Otro'];
const admin=req=>req.user.roleCode==='ADMIN';
r.use(authenticated,perm('oportunidades:gestionar'));
const visible=`($1 OR (o.asesor_id=$2 AND (EXISTS(SELECT 1 FROM perfiles_crm p WHERE p.usuario_id=o.cliente_id AND p.asesor_id=$2)
  OR ${reservationScope('o.cliente_id','$2','o.vehiculo_id','o.reserva_id')})))`;


r.get('/financiamiento', a(async (req, res) => {

    const clienteId = req.query.cliente_id
        ? id(req.query.cliente_id)
        : null;

    const vehiculoId = id(req.query.vehiculo_id);

    const months = Number(req.query.meses || 60);

    if (
        !Number.isInteger(months) ||
        months < 1 ||
        months > 120
    ) {
        throw fail(400, 'Plazo inválido.');
    }

    const prices = await commercialPrices(
        pool,
        [vehiculoId]
    );

    const unit = prices.get(vehiculoId);

    if (!unit) {
        throw fail(404, 'Vehículo no encontrado.');
    }

    const commercialPrice = Number(
        unit.precio_comercial_rd
    );

    const originalPrice = Number(unit.precio_rd);

    const resultado = await pool.query(`

        SELECT
            o.id,
            o.codigo,
            o.cliente_id,
            o.vehiculo_id,
            o.etapa,
            o.valor_rd,
            o.cotizacion_id,
            o.reserva_id,

            v.titulo AS vehiculo,

            c.id AS cotizacion_encontrada,
            c.numero AS numero_cotizacion,
            c.estado AS estado_cotizacion,
            c.vence_en AS vencimiento_cotizacion,
            c.vence_en > now() AS cotizacion_vigente,
            c.venta_id AS venta_cotizacion,
            c.reserva_id AS reserva_cotizacion,

            c.datos->>'total' AS total_cotizacion,
            c.datos->>'cambio' AS cambio_cotizacion,
            c.datos->>'credito' AS credito_cotizacion,
            c.datos->>'separacion' AS separacion_cotizacion,

            c.datos->'promocion' AS promocion

        FROM public.oportunidades_comerciales o

        INNER JOIN public.vehiculos v
            ON v.id_vehiculo = o.vehiculo_id

        LEFT JOIN public.cotizaciones c
            ON c.id = o.cotizacion_id
            AND c.cliente_id = o.cliente_id
            AND c.vehiculo_id = o.vehiculo_id
            AND c.asesor_id = o.asesor_id

        WHERE ${visible}

            AND o.cliente_id = $3::uuid
            AND o.vehiculo_id = $4
            AND o.etapa BETWEEN 1 AND 7
            AND o.motivo_perdida IS NULL
            AND o.venta_id IS NULL

        ORDER BY o.actualizada_en DESC

    `, [
        admin(req),
        req.user.id,
        clienteId,
        vehiculoId
    ]);

    const financialPlan = await one(pool, `

        SELECT
            COALESCE(
                p.tasa_anual_especifica,
                c.tasa_anual_defecto
            ) AS tasa

        FROM parametros_financiamiento c

        JOIN planes_financiamiento_plazos p
            ON p.config_id = c.id_config

        WHERE c.id_config = (
            SELECT id_config
            FROM parametros_financiamiento
            WHERE activo
              AND moneda_codigo = 'RD'
            ORDER BY id_config
            LIMIT 1
        )

        AND p.activo
        AND p.plazo_meses = $1

        ORDER BY p.id_plazo
        LIMIT 1

    `, [months]);

    const items = resultado.rows.map(o => {

        let precio = commercialPrice;

        let origen = 'Precio comercial vigente';

        let error = null;

        if (o.cotizacion_id) {

            if (
                !o.cotizacion_encontrada ||
                o.venta_cotizacion ||
                !['Aceptada', 'Convertida'].includes(
                    o.estado_cotizacion
                ) ||
                !o.cotizacion_vigente
            ) {

                error = 'La cotización vinculada no está aceptada o vigente.';

            } else if (
                (o.reserva_cotizacion &&
                 o.reserva_cotizacion !== o.reserva_id) ||
                (o.estado_cotizacion === 'Convertida' &&
                 !o.reserva_cotizacion)
            ) {

                error = 'La reserva no coincide con la cotización.';

            } else if (
                Number(o.credito_cotizacion || 0) > 0 ||
                Number(o.separacion_cotizacion || 0) > 0
            ) {

                error = 'La cotización requiere una evaluación financiera específica.';

            } else {

                const total = Number(
                    o.total_cotizacion
                );

                const cambio = Number(
                    o.cambio_cotizacion
                );

                if (
                    Number.isFinite(total) &&
                    total > 0 &&
                    Number.isFinite(cambio) &&
                    cambio > 0
                ) {

                    precio = Math.round(
                        total * cambio * 100
                    ) / 100;

                    origen =
                        `Cotización COT-${o.numero_cotizacion}`;

                } else {

                    error = 'Precio acordado inválido.';

                }
            }
        }

        if (
            !['DISPONIBLE', 'RESERVADO'].includes(
                unit.estado_inventario
            )
        ) {
            error = 'Vehículo no disponible.';
        }

        if (
            unit.estado_inventario === 'RESERVADO' &&
            !o.reserva_id
        ) {
            error = 'La oportunidad requiere una reserva vinculada.';
        }

        return {
            ...o,

            etapaNombre: stages[o.etapa - 1],

            financingPriceRd: error
                ? null
                : precio,

            priceSource: origen,

            financingEligible: !error,

            financingError: error
        };

    });

    res.json({

        items,

        vehiclePriceRd: commercialPrice,

        originalPriceRd: originalPrice,

        hasPromotion:
            commercialPrice > 0 &&
            commercialPrice < originalPrice,

        promotionName:
            commercialPrice < originalPrice
                ? unit.promocion_nombre
                : null,

        vehicleStatus: unit.estado_inventario,

        annualRatePct: financialPlan
            ? Number(financialPlan.tasa)
            : null

    });

}));


r.get('/opciones',a(async(req,res)=>{
 const [clients,vehicles,advisors,sites]=await Promise.all([
 pool.query(`SELECT u.id_usuario id,u.nombre_completo nombre,p.asesor_id FROM usuarios u JOIN roles z ON z.id_rol=u.rol_id
 LEFT JOIN perfiles_crm p ON p.usuario_id=u.id_usuario WHERE z.codigo='CLIENTE_VIP' AND u.activo AND ($1 OR p.asesor_id=$2) ORDER BY nombre LIMIT 500`,[admin(req),req.user.id]),
 pool.query("SELECT id_vehiculo id,titulo nombre FROM vehiculos WHERE publicado AND estado_inventario='DISPONIBLE' ORDER BY titulo LIMIT 500"),
 admin(req)?pool.query("SELECT u.id_usuario id,u.nombre_completo nombre FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id WHERE r.codigo='ASESOR_CONCIERGE' AND u.activo ORDER BY 2"):Promise.resolve({rows:[]}),
 admin(req)?pool.query("SELECT id_sede id,nombre_comercial nombre FROM sedes_ateliers WHERE activa ORDER BY 2"):Promise.resolve({rows:[]})
 ]);
 res.json({clientes:clients.rows,vehiculos:vehicles.rows,etapas:stages,motivos:losses,asesores:advisors.rows,sedes:sites.rows});
}));
r.get('/',a(async(req,res)=>{
 const offset=Math.max(0,Math.min(100000,parseInt(req.query.offset)||0));
 const stage=req.query.etapa?Number(req.query.etapa):null;
 if(stage!==null&&(!Number.isInteger(stage)||stage<1||stage>9))throw fail(400,'Etapa inválida');
 const query=text(req.query.q,100);
 const advisor=admin(req)&&req.query.asesor?id(req.query.asesor):null;
 const site=admin(req)&&req.query.sede?Number(req.query.sede):null;
 if(site!==null&&(!Number.isInteger(site)||site<1||site>2147483647))throw fail(400,'Sede inválida.');
 const minimum=req.query.valor_min?amount(req.query.valor_min):null;
 const mode=text(req.query.atencion,15);
 if(mode&&!['estancadas','alto-valor'].includes(mode))throw fail(400,'Filtro inválido.');
 const filtered=`FROM oportunidades_comerciales o JOIN usuarios u ON u.id_usuario=o.cliente_id
  JOIN usuarios a ON a.id_usuario=o.asesor_id LEFT JOIN vehiculos v ON v.id_vehiculo=o.vehiculo_id
  WHERE ${visible} AND ($3::int IS NULL OR o.etapa=$3)
  AND concat_ws(' ',u.nombre_completo,v.titulo,o.codigo::text) ILIKE '%'||$4||'%'
  AND ($5::uuid IS NULL OR o.asesor_id=$5) AND ($6::int IS NULL OR coalesce(v.sede_id,a.sede_asignada_id)=$6)
  AND ($8::numeric IS NULL OR o.valor_rd>=$8)
  AND ($7='' OR ($7='estancadas' AND o.etapa<8 AND o.actualizada_en<=now()-interval '14 days')
     OR ($7='alto-valor' AND o.etapa<8 AND o.prioridad='Alta' AND o.valor_rd>0))`;
 const params=[admin(req),req.user.id,stage,query,advisor,site,mode,minimum];
 const [rows,stats,losses]=await Promise.all([
  pool.query(`SELECT o.id,o.codigo,u.nombre_completo cliente,v.titulo vehiculo,o.etapa,o.prioridad,o.valor_rd,
   o.probabilidad,o.cierre_estimado,o.siguiente_accion,a.nombre_completo asesor,o.cliente_id
   ${filtered} ORDER BY o.actualizada_en DESC,o.id LIMIT 51 OFFSET $9`,[...params,offset]),
  one(pool,`SELECT count(*) FILTER(WHERE o.etapa<8) abiertas,
   coalesce(sum(o.valor_rd) FILTER(WHERE o.etapa<8),0) valor,
   coalesce(sum(round(o.valor_rd*o.probabilidad/100,2)) FILTER(WHERE o.etapa<8),0) ponderado,
   count(*) FILTER(WHERE o.etapa<8 AND o.cierre_estimado BETWEEN (now() AT TIME ZONE 'America/Santo_Domingo')::date AND (now() AT TIME ZONE 'America/Santo_Domingo')::date+7) proximas,
   count(*) FILTER(WHERE o.etapa=5) negociaciones,count(*) FILTER(WHERE o.etapa=8) ganadas,count(*) FILTER(WHERE o.etapa=9) perdidas,
   round(avg(extract(epoch FROM (o.actualizada_en-o.creada_en))/86400) FILTER(WHERE o.etapa IN (8,9)),1) duracion_media,
   round(avg(o.probabilidad) FILTER(WHERE o.etapa<8),1) probabilidad_media
   ${filtered}`,params),
  pool.query(`SELECT o.motivo_perdida motivo,count(*)::int total ${filtered} AND o.etapa=9 GROUP BY o.motivo_perdida ORDER BY total DESC,motivo`,params)
 ]);
 res.json({items:rows.rows.slice(0,50),next:rows.rows.length>50,indicadores:stats,perdidas:losses.rows});
}));
async function read(db,req,lock=false){
 const row=await one(db,`SELECT o.* FROM oportunidades_comerciales o WHERE ${visible} AND o.id=$3 ${lock?'FOR UPDATE':''}`,[admin(req),req.user.id,id(req.params.id)]);
 if(!row)throw fail(404,'Oportunidad no disponible');return row;
}



r.get('/:id/vinculos', a(async (req, res) => {

    const oportunidad = await read(pool, req);

    if (!oportunidad.vehiculo_id) {
        return res.json({
            cotizaciones: [],
            reservas: []
        });
    }

    const params = [
        oportunidad.cliente_id,
        oportunidad.asesor_id,
        oportunidad.vehiculo_id
    ];

    const [cotizaciones, reservas] =
        await Promise.all([

            pool.query(`

                SELECT
                    c.id,
                    c.numero::text AS codigo,
                    c.estado::text AS estado

                FROM public.cotizaciones c

                WHERE c.cliente_id = $1
                AND c.asesor_id = $2
                AND c.vehiculo_id = $3

                ORDER BY c.emitida_en DESC NULLS LAST

            `, params),

            pool.query(`

                SELECT
                    r.id_reserva AS id,
                    r.codigo_reserva AS codigo,
                    r.estado::text AS estado

                FROM public.reservas_citas r

                WHERE r.usuario_id = $1
                AND r.asesor_id = $2
                AND r.vehiculo_id = $3

                AND r.tipo_cita::text = 'RESERVA_COMPRA'

                ORDER BY r.updated_at DESC

            `, params)

        ]);

    res.json({

        cotizaciones: cotizaciones.rows,

        reservas: reservas.rows

    });

}));


r.get('/:id',a(async(req,res)=>{
 const data=await read(pool,req);
 const {rows}=await pool.query('SELECT h.etapa_anterior,h.etapa_nueva,h.motivo,h.fecha,u.nombre_completo autor FROM historial_oportunidades h JOIN usuarios u ON u.id_usuario=h.usuario_id WHERE h.oportunidad_id=$1 ORDER BY h.id DESC LIMIT 100',[data.id]);
 res.json({...data,historial:rows});
}));
function terms(b) {
 const p=Number(b.probabilidad),next=text(b.siguiente_accion,250),date=b.cierre_estimado||null;
 if(!Number.isInteger(p)||p<0||p>100||!['Baja','Normal','Alta'].includes(b.prioridad)||!next)throw fail(400,'Verifica la probabilidad, prioridad y próxima acción.');
 if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date))throw fail(400,'Fecha inválida.');
 return [amount(b.presupuesto_rd),amount(b.valor_rd),p,date,next,b.prioridad,text(b.observaciones)];
}
async function linked(db,row,data){
 const quote=data.cotizacion_id?id(data.cotizacion_id):null,reservation=data.reserva_id?id(data.reserva_id):null;
 if(quote&&!await one(db,'SELECT 1 FROM cotizaciones WHERE id=$1 AND cliente_id=$2 AND asesor_id=$3 AND ($4::uuid IS NULL OR vehiculo_id=$4)',[quote,row.cliente_id,row.asesor_id,row.vehiculo_id]))throw fail(404,'Cotización fuera de esta operación.');
 if(reservation&&!await one(db,"SELECT 1 FROM reservas_citas WHERE id_reserva=$1 AND usuario_id=$2 AND asesor_id=$3 AND tipo_cita='RESERVA_COMPRA' AND ($4::uuid IS NULL OR vehiculo_id=$4)",[reservation,row.cliente_id,row.asesor_id,row.vehiculo_id]))throw fail(404,'Reserva fuera de esta operación.');
 return [quote,reservation];
}
r.post('/',a(async(req,res)=>{
 const b=req.body,key=id(b.cliente_id),vehicle=b.vehiculo_id?id(b.vehiculo_id):null;
 if(!['Directa','Consulta','Tasación','Configuración','Cita'].includes(b.origen))throw fail(400,'Origen inválido');
 const result=await tx(async db=>{
  await db.query('SELECT 1 FROM usuarios WHERE id_usuario=$1 FOR UPDATE',[key]);
  const client=await one(db,`SELECT p.asesor_id FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id LEFT JOIN perfiles_crm p ON p.usuario_id=u.id_usuario
    WHERE u.id_usuario=$1 AND u.activo AND r.codigo='CLIENTE_VIP' AND ($2 OR p.asesor_id=$3)`,[key,admin(req),req.user.id]);
  if(!client)throw fail(404,'Cliente no asignado.');
  const advisor=client.asesor_id||req.user.id;
  if(vehicle&&await one(db,`SELECT 1 FROM oportunidades_comerciales o WHERE o.cliente_id=$1 AND o.vehiculo_id=$2
    AND o.etapa<8 AND ${reservationScope('o.cliente_id','o.asesor_id','o.vehiculo_id','o.reserva_id')}`,[key,vehicle]))
    throw fail(409,'La reserva ya tiene una oportunidad comercial.');
  const studio=b.studio_id?id(b.studio_id):null;
  if(studio&&!await one(db,"SELECT 1 FROM studio_configuraciones WHERE id=$1 AND cliente_id=$2 AND vehiculo_id=$3 AND estado='Solicitada'",[studio,key,vehicle]))throw fail(404,'Configuración fuera de esta operación.');
  const row=await one(db,`INSERT INTO oportunidades_comerciales(cliente_id,asesor_id,vehiculo_id,origen,presupuesto_rd,valor_rd,probabilidad,cierre_estimado,siguiente_accion,prioridad,observaciones,studio_id)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id,codigo`,[key,advisor,vehicle,b.origen,...terms(b),studio]);
  await db.query('INSERT INTO historial_oportunidades(oportunidad_id,usuario_id,etapa_nueva) VALUES($1,$2,1)',[row.id,req.user.id]);
  return row;
 });
 res.status(201).json(result);
}));
r.put('/:id',a(async(req,res)=>{
 await tx(async db=>{
  const row=await read(db,req,true);
  if(row.etapa>=8)throw fail(409,'La oportunidad ya está cerrada.');
  const b=req.body,vehicle=b.vehiculo_id===undefined?row.vehiculo_id:b.vehiculo_id?id(b.vehiculo_id):null;
  if(row.studio_id&&vehicle!==row.vehiculo_id)throw fail(409,'La configuración comercial está vinculada a la unidad.');
  if(vehicle&&vehicle!==row.vehiculo_id&&!await one(db,"SELECT 1 FROM vehiculos WHERE id_vehiculo=$1 AND publicado AND estado_inventario='DISPONIBLE'",[vehicle]))throw fail(409,'La unidad no está disponible.');
  const context={...row,vehiculo_id:vehicle};
  const links=await linked(db,context,{cotizacion_id:b.cotizacion_id===undefined?row.cotizacion_id:b.cotizacion_id,
    reserva_id:b.reserva_id===undefined?row.reserva_id:b.reserva_id});
  if((vehicle!==row.vehiculo_id || row.cotizacion_id && links[0]!==row.cotizacion_id) &&
     await one(db,"SELECT 1 FROM autorizaciones_comerciales WHERE oportunidad_id=$1 AND estado IN ('Pendiente','En revisión','Aprobada') AND expira_en>now() LIMIT 1",[row.id]))
    throw fail(409,'La autorización vigente conserva la unidad y su cotización original.');
  if(links[0]){
    await db.query('SELECT 1 FROM cotizaciones WHERE id=$1 FOR UPDATE',[links[0]]);
    if(await one(db,'SELECT 1 FROM oportunidades_comerciales WHERE cotizacion_id=$1 AND id<>$2',[links[0],row.id]))
      throw fail(409,'La cotización ya está vinculada a otra oportunidad.');
  }
  await db.query(`UPDATE oportunidades_comerciales SET presupuesto_rd=$2,valor_rd=$3,probabilidad=$4,cierre_estimado=$5,
  siguiente_accion=$6,prioridad=$7,observaciones=$8,cotizacion_id=$9,reserva_id=$10,vehiculo_id=$11,actualizada_en=now() WHERE id=$1`,[row.id,...terms(b),...links,vehicle]);
 });
 res.sendStatus(204);
}));
r.patch('/:id/etapa',a(async(req,res)=>{
 const stage=Number(req.body.etapa);
 if(!Number.isInteger(stage)||stage<1||stage>9)throw fail(400,'Etapa inválida.');
 await tx(async db=>{
  const row=await read(db,req,true);
  if(row.etapa===stage)return;
  if(row.etapa>=8)throw fail(409,'La oportunidad ya está cerrada.');
  const reason=stage===9?req.body.motivo:null;
  if(stage===9&&!losses.includes(reason))throw fail(400,'Selecciona el motivo de pérdida.');
  let sale=null;
  if(stage===8){
   const data=await one(db,`SELECT id_venta FROM ventas WHERE codigo=$1 AND usuario_id=$2 AND asesor_id=$3 AND ($4::uuid IS NULL OR vehiculo_id=$4)`,
    [text(req.body.venta,80),row.cliente_id,row.asesor_id,row.vehiculo_id]);
   if(!data)throw fail(409,'La venta debe corresponder al cliente, asesor y unidad de la oportunidad.');
   sale=data.id_venta;
  }
  if(stage===4&&!row.vehiculo_id)throw fail(409,'Registra un vehículo para avanzar a esta etapa.');
  await db.query('UPDATE oportunidades_comerciales SET etapa=$2,motivo_perdida=$3,venta_id=$4,actualizada_en=now() WHERE id=$1',[row.id,stage,reason,sale]);
  await db.query('INSERT INTO historial_oportunidades(oportunidad_id,usuario_id,etapa_anterior,etapa_nueva,motivo) VALUES($1,$2,$3,$4,$5)',[row.id,req.user.id,row.etapa,stage,reason]);
 });
 res.sendStatus(204);
}));
export default r;
