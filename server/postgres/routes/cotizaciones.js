import express from 'express';
import {pool,one,tx} from '../db.js';
import {authenticated,perm} from '../middleware/auth.js';
import {asyncRoute as a,amount,code,fail,id,text} from '../services/util.js';
import {vehicle} from '../repositories/catalog.js';
import {commercialPrices,retailLoyalty} from '../services/precio-comercial.js';
import {bindQuoteReward} from '../services/rewards.js';
import {audit} from '../repositories/operations.js';
import {studioQuotation} from '../services/studio.js';
import {calcular,quoteStatusSql} from '../services/cotizaciones.js';
import {pdfCotizacion} from '../services/cotizacion-pdf.js';
import {sendQuotation} from '../services/mail.js';
import {reservationScope} from '../services/reservation-advisor.js';

const scope = `(($2='ADMIN') OR ($2='ASESOR_CONCIERGE' AND asesor_id=$1 AND (
  EXISTS(SELECT 1 FROM perfiles_crm p WHERE p.usuario_id=c.cliente_id AND p.asesor_id=$1)
  OR ${reservationScope('c.cliente_id','$1','c.vehiculo_id')})) OR ($2='CLIENTE_VIP' AND cliente_id=$1 AND emitida_en IS NOT NULL))`;
const state = quoteStatusSql('c');
export async function lookup(db,u,key,lock=false){
  const c=await one(db,`SELECT c.*, ${state} AS estado_actual FROM cotizaciones c WHERE ${scope} AND id=$3 ${lock?'FOR UPDATE':''}`,[u.id,u.roleCode,id(key)]);
  if(!c)throw fail(404,'Cotización no encontrada');
  return c;
}
const compatibleApproval = `(a.cotizacion_id=$2 OR (
    o.cotizacion_id=$2 AND o.etapa<8 AND o.venta_id IS NULL AND EXISTS (
      SELECT 1 FROM cotizaciones q WHERE q.id=$2 AND q.cliente_id=o.cliente_id
        AND q.vehiculo_id=o.vehiculo_id AND q.asesor_id=o.asesor_id
    )
  ))`;
const manage=perm('cotizaciones:gestionar');
async function snapshot(db,u,b,quoteId=null) {
  const customer=id(b.cliente),unit=id(b.vehiculo);
  const reserved=await one(db,`SELECT ${reservationScope('$1','$2','$3')} AS mine`,[customer,u.id,unit]);
  const cliente=await one(db,`SELECT nombre_completo nombre,correo_electronico correo FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id WHERE u.id_usuario=$1 AND r.codigo='CLIENTE_VIP' AND u.activo AND ($2='ADMIN' OR $4::boolean OR EXISTS(SELECT 1 FROM perfiles_crm WHERE usuario_id=u.id_usuario AND asesor_id=$3))`,[customer,u.roleCode,u.id,reserved.mine]);
  if(!cliente)throw fail(403,'Cliente no asignado o inactivo');
  const v=await vehicle(db,unit);
  if(v.status!=='Disponible'&&!(v.status==='Reservado'&&reserved.mine))throw fail(409,'Vehículo no disponible');
  const moneda=await one(db,'SELECT codigo,tasa_respecto_rd FROM monedas WHERE activa AND codigo::text=$1',[b.moneda||'RD']);
  if(!moneda)throw fail(400,'Moneda no disponible');
  
const tc = Number(moneda.tasa_respecto_rd);

if (!Number.isFinite(tc) || tc <= 0) {
    throw fail(409, 'La tasa de cambio no es válida.');
}

const prices = await commercialPrices(db, [v.id]);

const commercial = prices.get(v.id);

if (!commercial) {
    throw fail(404, 'Precio comercial no encontrado.');
}

const precioOriginalRd = Number(commercial.precio_rd);

const precioComercialRd = Number(
    commercial.precio_comercial_rd
);

if (precioOriginalRd !== Number(v.priceNumeric)) {
    throw fail(
        409,
        'El precio del vehículo cambió. Vuelve a preparar la cotización.'
    );
}

const tienePromocion =
    Number.isFinite(precioComercialRd) &&
    precioComercialRd > 0 &&
    precioComercialRd < precioOriginalRd &&
    Boolean(commercial.promocion_id);

const descuento = amount(b.descuento ?? 0);

let approval = null;

  if(b.autorizacion){
   if(!quoteId||moneda.codigo!=='RD')throw fail(409,'La autorización requiere el borrador original en RD$.');
   approval=await one(db,`SELECT a.tipo,a.valor_solicitado,a.detalle_condicion
    FROM autorizaciones_comerciales a LEFT JOIN oportunidades_comerciales o ON o.id=a.oportunidad_id
    WHERE a.id=$1 AND ${compatibleApproval} AND a.solicitante_id=$3
    AND a.estado='Aprobada' AND a.expira_en>now() FOR UPDATE OF a`,
    [id(b.autorizacion),quoteId,u.id]);
   if(!approval)throw fail(403,'La autorización no cubre esta operación.');
  }
  
const autorizacionDePrecio = [
    'Precio',
    'Descuento',
    'Bonificación'
].includes(approval?.tipo);

const aplicarPromocion =
    tienePromocion && !autorizacionDePrecio;

const precioLista = Math.round(
    (
        aplicarPromocion
            ? precioComercialRd
            : precioOriginalRd
    ) / tc * 100
) / 100;

const precio = b.precio == null
    ? precioLista
    : amount(b.precio, 0.01);

if (
    aplicarPromocion &&
    (
        descuento > 0 ||
        precio !== precioLista
    )
) {
    throw fail(
        409,
        'La promoción vigente no es acumulable con otros descuentos o precios especiales.'
    );
}

const promocion = aplicarPromocion
    ? {
        id: commercial.promocion_id,
        nombre: commercial.promocion_nombre,
        condiciones: commercial.promocion_condiciones,
        fin: commercial.promocion_fin,

        precioOriginalRd,

        precioOfertaRd: precioComercialRd,

        descuentoRd: Math.round(
            (precioOriginalRd - precioComercialRd) * 100
        ) / 100,

        porcentaje: Number(
            (
                (precioOriginalRd - precioComercialRd) /
                precioOriginalRd * 100
            ).toFixed(2)
        )
    }
    : null;

const benefit = Number(approval?.valor_solicitado);

  const validPrice=approval?.tipo==='Precio'&&descuento===0&&precio===benefit;
  const validDiscount=['Descuento','Bonificación'].includes(approval?.tipo)&&precio===precioLista&&descuento===benefit;
  if(['Precio','Descuento','Bonificación'].includes(approval?.tipo)&&!validPrice&&!validDiscount)
   throw fail(403,'La autorización no cubre esta condición comercial.');
  if(!validPrice&&!validDiscount&&(precio!==precioLista||descuento>0)&&!u.permissions.includes('cotizaciones:descontar'))
   throw fail(403,'El precio especial requiere autorización administrativa');
  let credito=0;
  if(b.tasacion){
    const t=await one(db,"SELECT oferta_rd FROM tasaciones WHERE id=$1 AND cliente_id=$2 AND estado='Oferta aceptada' AND venta_id IS NULL",[id(b.tasacion),b.cliente]);
    if(!t)throw fail(409,'La tasación debe estar aceptada y pertenecer al cliente');
    credito=Math.round(Number(t.oferta_rd)/tc*100)/100;
  }
  const plan=Number(b.meses||0)?await one(db,`SELECT coalesce(p.tasa_anual_especifica,c.tasa_anual_defecto) tasa FROM planes_financiamiento_plazos p JOIN parametros_financiamiento c ON c.id_config=p.config_id WHERE c.activo AND p.activo AND p.plazo_meses=$1 AND c.moneda_codigo=$2 ORDER BY c.id_config LIMIT 1`,[Number(b.meses),moneda.codigo]):null;
  if(Number(b.meses||0)&&!plan)throw fail(400,'El plazo no está configurado para esta moneda');
  const fiscal=await one(db,"SELECT valor FROM ajustes_portal WHERE clave='cotizacion_impuesto_pct'");
  const tasa=v.impuestosIncluidos?0:Number(fiscal?.valor||0);
  if(!Number.isFinite(tasa)||tasa<0||tasa>100)throw fail(409,'Revise la configuración fiscal');
  const dias=Number(b.dias??15);
  if(approval?.tipo==='Vigencia'&&dias!==benefit)throw fail(403,'La vigencia debe coincidir con la autorización.');
  if(approval?.tipo==='Reserva'&&amount(b.separacion??0)!==benefit)throw fail(403,'La separación debe coincidir con la autorización.');
  if(!Number.isInteger(dias)||dias<1||dias>365)throw fail(400,'Vigencia de 1 a 365 días');
  const sede=await one(db,'SELECT nombre_comercial nombre,direccion,telefono,correo FROM sedes_ateliers WHERE codigo_sede=$1',[v.sedeCode]);
  const studio=b.studio?await studioQuotation(db,u,b.studio,b.cliente,b.vehiculo):null;
  const studioLines=studio?studio.opciones.map(o=>({tipo:'Accesorio',concepto:o.nombre,importe:Math.round(Number(o.precio_rd)/tc*100)/100})):[];
  if(b.lineas!==undefined&&!Array.isArray(b.lineas))throw fail(400,'Conceptos comerciales inválidos');
  if(!u.permissions.includes('cotizaciones:descontar')&&(b.lineas||[]).some(item=>item?.tipo==='Accesorio'&&Number(item.importe)===0))
   throw fail(403,'Los accesorios manuales sin cargo requieren autorización comercial.');
  const approvalLines=approval?.tipo==='Accesorio'?[{tipo:'Accesorio',concepto:approval.detalle_condicion,importe:0}]:[];
  const quoteBody={...b,lineas:[...(b.lineas||[]),...approvalLines,...studioLines]};
  const approvedCondition=approval?{tipo:approval.tipo,valor:benefit,detalle:approval.detalle_condicion}:null;
  const rewards=await retailLoyalty(db,{customer:b.cliente,vehicle:v.id,commercial,promotion:promocion,
    choice:b.rewardChoice||null,quote:quoteId,manual:autorizacionDePrecio||descuento>0||precio!==precioLista,currency:moneda.codigo});
  const datos={studioOpciones:studioLines.length,conceptosAutorizados:approvalLines.length,condicionAutorizada:approvedCondition,cliente,asesor:u.name,sede,vehiculo:{titulo:v.title,marca:v.brand,modelo:v.model,anio:v.year,km:v.mileageText,imagen:v.image,transmision:v.transmission,potencia:v.power},moneda:moneda.codigo,cambio:tc,dias,forma:text(b.forma||'Contado',100),observaciones:text(b.observaciones),condiciones:text(b.condiciones),rewardChoice:b.rewardChoice||null,rewards,...calcular(quoteBody,precio,credito,Number(plan?.tasa||0),tasa,rewards?.discountRd)};
  return {
    ...datos,
    promocion
};
}

export default function quotesRoutes(){
 const r=express.Router();r.use(authenticated,perm('cotizaciones:leer'));
 r.get('/',a(async(req,res)=>{
   const limit=Math.min(100,Math.max(1,parseInt(req.query.limit)||30)),offset=Math.max(0,parseInt(req.query.offset)||0);
   const list=await pool.query(`SELECT id,numero,${state} estado,datos->'cliente'->>'nombre' cliente,datos->'vehiculo'->>'titulo' vehiculo,datos->>'total' total,datos->>'moneda' moneda FROM cotizaciones c WHERE ${scope} AND (numero::text ILIKE $3 OR datos->'vehiculo'->>'titulo' ILIKE $3 OR datos->'cliente'->>'nombre' ILIKE $3) ORDER BY creada_en DESC LIMIT $4 OFFSET $5`,[req.user.id,req.user.roleCode,'%'+text(req.query.q,80)+'%',limit,offset]);res.json(list.rows);
 }));
 r.get('/opciones',manage,a(async(req,res)=>{
  const clientes=await pool.query(`SELECT id_usuario id,nombre_completo nombre FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id WHERE r.codigo='CLIENTE_VIP' AND u.activo
    AND ($1='ADMIN' OR EXISTS(SELECT 1 FROM perfiles_crm WHERE usuario_id=u.id_usuario AND asesor_id=$2)
      OR ${reservationScope('u.id_usuario','$2')}) ORDER BY nombre`,[req.user.roleCode,req.user.id]);
  const vehiculos=await pool.query(`SELECT id_vehiculo id,titulo nombre FROM vehiculos v WHERE estado_inventario='DISPONIBLE' OR
    (estado_inventario='RESERVADO' AND EXISTS(SELECT 1 FROM reservas_citas ar WHERE ar.asesor_id=$1 AND ar.vehiculo_id=v.id_vehiculo
      AND ar.tipo_cita='RESERVA_COMPRA' AND ar.estado='CONFIRMADA' AND ar.expira_en>now())) ORDER BY titulo`,[req.user.id]);
  const monedas=await pool.query('SELECT codigo FROM monedas WHERE activa ORDER BY codigo');
  const planes=await pool.query('SELECT DISTINCT c.moneda_codigo moneda,p.plazo_meses meses FROM planes_financiamiento_plazos p JOIN parametros_financiamiento c ON c.id_config=p.config_id WHERE c.activo AND p.activo ORDER BY 1,2');
  const ofertas=await pool.query("SELECT t.id,t.cliente_id,t.oferta_rd FROM tasaciones t WHERE t.estado='Oferta aceptada' AND t.venta_id IS NULL AND ($1='ADMIN' OR EXISTS(SELECT 1 FROM perfiles_crm WHERE usuario_id=t.cliente_id AND asesor_id=$2))",[req.user.roleCode,req.user.id]);
  const oportunidades=await pool.query(`SELECT o.id,o.codigo,o.cliente_id,o.vehiculo_id,o.cotizacion_id FROM oportunidades_comerciales o
    WHERE o.asesor_id=$1 AND o.etapa<8 AND o.venta_id IS NULL AND o.vehiculo_id IS NOT NULL
    AND (EXISTS(SELECT 1 FROM perfiles_crm p WHERE p.usuario_id=o.cliente_id AND p.asesor_id=$1)
      OR ${reservationScope('o.cliente_id','$1','o.vehiculo_id','o.reserva_id')}) ORDER BY o.actualizada_en DESC LIMIT 100`,[req.user.id]);
  const rewards=await pool.query(`SELECT r.id,r.customer_id,r.vehicle_id,r.quote_id,r.snapshot->>'name' name
    FROM rewards_redemptions r WHERE r.state='Reservado' AND r.expires_at>now() AND r.snapshot->>'category'='Vehículo'
    AND ($1='ADMIN' OR EXISTS(SELECT 1 FROM perfiles_crm p WHERE p.usuario_id=r.customer_id AND p.asesor_id=$2))`,[req.user.roleCode,req.user.id]);
  res.json({clientes:clientes.rows,vehiculos:vehiculos.rows,monedas:monedas.rows,planes:planes.rows,ofertas:ofertas.rows,oportunidades:oportunidades.rows,rewards:rewards.rows});
 }));
 r.get('/:id',a(async(req,res)=>res.json(await lookup(pool,req.user,req.params.id))));
 r.get('/:id/pdf',a(async(req,res)=>{
   const c=await lookup(pool,req.user,req.params.id);
   const pdf=await pdfCotizacion(c);
   res.set('Cache-Control','private, no-store')
     .set('Content-Disposition',`inline; filename="Aura-Motors-COT-${c.numero}.pdf"`).type('pdf').send(pdf);
 }));
 
// ==========================================
// EMISIÓN DIRECTA DE COTIZACIONES
// ==========================================

r.post('/emision-directa', manage, a(async (req, res) => {

    const b = req.body;

    const usuario = req.user;

    // Las autorizaciones deben aplicarse
    // al borrador original correspondiente.

    if (b.autorizacion) {

        throw fail(
            409,
            'Las autorizaciones comerciales deben aplicarse desde el borrador original.'
        );

    }

    const resultado = await tx(async db => {

        // Preparar y validar los datos comerciales.

        const datos = await snapshot(db, usuario, {

            cliente: b.cliente,

            vehiculo: b.vehiculo,

            moneda: 'RD',

            descuento: b.descuento ?? 0,

            dias: 15,

            forma: 'Contado',

            condiciones: b.condiciones || '',
            rewardChoice: b.rewardChoice

        });

        // Crear la cotización como borrador.

        const cotizacion = await one(db, `

            INSERT INTO public.cotizaciones (
                cliente_id,
                asesor_id,
                vehiculo_id,
                datos,
                vence_en
            )

            VALUES (
                $1,
                $2,
                $3,
                $4,
                NOW() + $5 * INTERVAL '1 day'
            )

            RETURNING id

        `, [

            b.cliente,

            usuario.id,

            b.vehiculo,

            datos,

            datos.dias

        ]);

        await bindQuoteReward(db,cotizacion.id,b.cliente,datos.rewards);
        // Emitir formalmente la cotización.

        const emitida = await one(db, `

            UPDATE public.cotizaciones

            SET estado = 'Emitida',

                emitida_en = NOW(),

                vence_en = least(NOW()+(datos->>'dias')::int*INTERVAL '1 day',
                    coalesce((datos->'rewards'->>'expiresAt')::timestamptz,'infinity'))

            WHERE id = $1

            AND estado = 'Borrador'

            RETURNING
                id,
                numero,
                estado,
                emitida_en,
                vence_en

        `, [cotizacion.id]);

        if (!emitida) {

            throw fail(
                409,
                'No se pudo emitir la cotización.'
            );

        }

        // Registrar la operación en la auditoría.

        await audit(
            db,
            usuario.id,
            'cotizaciones',
            cotizacion.id,
            'Cotización Emitida'
        );

        return emitida;

    });

    res.status(201).json(resultado);

}));

 
 
 r.post('/',manage,a(async(req,res)=>{
  const c=await tx(async db=>{
   const b=req.body,d=await snapshot(db,req.user,b);
   const previous=b.revision ? await lookup(db,req.user,b.revision) : null;
   if(previous&&(previous.cliente_id!==b.cliente||previous.vehiculo_id!==b.vehiculo||previous.asesor_id!==req.user.id||
      previous.venta_id||previous.reserva_id||!['Emitida','Enviada','Rechazada','Cancelada','Vencida'].includes(previous.estado_actual))) {
     throw fail(409,'La revisión debe conservar el cliente y el vehículo de una cotización sin venta ni reserva.');
   }
   const opportunity=b.oportunidad ? await one(db,"SELECT id,cotizacion_id FROM oportunidades_comerciales WHERE id=$1 AND cliente_id=$2 AND vehiculo_id=$3 AND asesor_id=$4 AND etapa<8 AND venta_id IS NULL FOR UPDATE",[id(b.oportunidad),b.cliente,b.vehiculo,req.user.id]) : null;
   if(b.oportunidad&&!opportunity)throw fail(409,'La oportunidad debe estar abierta y corresponder al cliente, vehículo y asesor.');
   if(opportunity?.cotizacion_id&&opportunity.cotizacion_id!==previous?.id)throw fail(409,'La oportunidad ya tiene una cotización vinculada.');
   if(previous&&opportunity&&opportunity.cotizacion_id!==previous.id)throw fail(409,'La cotización revisada pertenece a otra operación.');
   const quote=await one(db,`INSERT INTO cotizaciones(cliente_id,asesor_id,vehiculo_id,tasacion_id,revision_de,datos,vence_en,studio_id) VALUES($1,$2,$3,$4,$5,$6,now()+$7*interval '1 day',$8) RETURNING id`,[b.cliente,req.user.id,b.vehiculo,b.tasacion||null,b.revision||null,d,d.dias,b.studio||null]);
   await bindQuoteReward(db,quote.id,b.cliente,d.rewards);
   if(opportunity)await db.query("UPDATE oportunidades_comerciales SET cotizacion_id=$2,actualizada_en=now() WHERE id=$1",[opportunity.id,quote.id]);
   await audit(db,req.user.id,'cotizaciones',quote.id,'Borrador creado','INSERT');
   return quote;
  });res.status(201).json(c);
 }));
 r.put('/:id',manage,a(async(req,res)=>{
  await tx(async db=>{const c=await lookup(db,req.user,req.params.id,true);if(c.estado!=='Borrador')throw fail(409,'Cree una revisión de la cotización emitida');
   const b=req.body;
   if(c.autorizacion_id&&c.autorizacion_id!==b.autorizacion)throw fail(409,'La condición aprobada permanece vinculada al borrador.');
   const changed=b.cliente!==c.cliente_id||b.vehiculo!==c.vehiculo_id||(b.moneda||'RD')!==c.datos.moneda;
   if(changed&&await one(db,'SELECT 1 FROM oportunidades_comerciales WHERE cotizacion_id=$1 LIMIT 1',[c.id]))throw fail(409,'La cotización vinculada conserva su cliente, vehículo y moneda.');
   if(changed&&(b.autorizacion||await one(db,'SELECT 1 FROM autorizaciones_comerciales WHERE cotizacion_id=$1 LIMIT 1',[c.id])))throw fail(409,'La autorización pertenece al cliente, vehículo y moneda del borrador original.');
   const d=await snapshot(db,req.user,b,c.id);
   if(!req.user.permissions.includes('cotizaciones:descontar')){
    if(d.dias>c.datos.dias&&d.condicionAutorizada?.tipo!=='Vigencia')throw fail(403,'Extender la vigencia requiere autorización.');
    if(d.separacion!==c.datos.separacion&&d.condicionAutorizada?.tipo!=='Reserva')throw fail(403,'Cambiar la separación acordada requiere autorización.');
   }
   await bindQuoteReward(db,c.id,b.cliente,d.rewards);
   await db.query("UPDATE cotizaciones SET cliente_id=$2,vehiculo_id=$3,tasacion_id=$4,datos=$5,vence_en=now()+$6*interval '1 day',studio_id=$7,autorizacion_id=$8 WHERE id=$1",[c.id,b.cliente,b.vehiculo,b.tasacion||null,d,d.dias,b.studio||null,b.autorizacion||null]);});res.sendStatus(204);
 }));
 r.post('/:id/autorizacion',manage,a(async(req,res)=>{
  await tx(async db=>{
   const user=req.user,c=await lookup(db,user,req.params.id,true),key=id(req.body.autorizacion);
   if(c.estado!=='Borrador'||c.autorizacion_id&&c.autorizacion_id!==key)throw fail(409,'Usa un borrador sin otra autorización aplicada.');
   if(c.autorizacion_id===key)return;
   const approval=await one(db,`SELECT a.* FROM autorizaciones_comerciales a LEFT JOIN oportunidades_comerciales o ON o.id=a.oportunidad_id
    WHERE a.id=$1 AND ${compatibleApproval} AND a.solicitante_id=$3
    AND a.estado='Aprobada' AND a.expira_en>now() FOR UPDATE OF a`,[key,c.id,user.id]);
   if(!approval)throw fail(404,'Autorización aprobada no disponible para este borrador.');
   const d=c.datos,value=Number(approval.valor_solicitado);
   if(approval.tipo==='Accesorio'&&!approval.detalle_condicion)throw fail(409,'Solicita una autorización con el accesorio identificado.');
   const special={Precio:{precio:value,descuento:0},Descuento:{precio:null,descuento:value},
    Bonificación:{precio:null,descuento:value},Reserva:{separacion:value},Vigencia:{dias:value},Accesorio:{}};
   const input={...d,...special[approval.tipo],cliente:c.cliente_id,vehiculo:c.vehiculo_id,tasacion:c.tasacion_id,studio:c.studio_id,autorizacion:key,
    lineas:d.conceptos.slice(0,d.conceptos.length-(d.studioOpciones||0)-(d.conceptosAutorizados||0))};
   const result=await snapshot(db,user,input,c.id);
   await bindQuoteReward(db,c.id,c.cliente_id,result.rewards);
   await db.query("UPDATE cotizaciones SET datos=$2,vence_en=now()+$3*interval '1 day',autorizacion_id=$4 WHERE id=$1",[c.id,result,result.dias,key]);
   await db.query("INSERT INTO historial_autorizaciones(autorizacion_id,responsable_id,estado,nota) VALUES($1,$2,'Aplicada',$3)",[key,user.id,'Aplicada a COT-'+c.numero]);
   await audit(db,user.id,'cotizaciones',c.id,'Autorización aplicada');
  });
  res.sendStatus(204);
 }));
 r.post('/:id/acciones',a(async(req,res)=>{
  await tx(async db=>{
   const u=req.user,op=req.body.accion;
   const opportunity=op==='reservar' ? await one(db,'SELECT id,reserva_id FROM oportunidades_comerciales WHERE cotizacion_id=$1 AND etapa<8 AND venta_id IS NULL FOR UPDATE',[id(req.params.id)]) : null;
   const c=await lookup(db,u,req.params.id,true);
   const decision=['aceptar','rechazar'].includes(op);
   if(decision?u.roleCode!=='CLIENTE_VIP':!u.permissions.includes('cotizaciones:gestionar'))throw fail(403,'Acción no autorizada');
   const permitidas={emitir:['Borrador'],enviar:['Emitida'],aceptar:['Emitida','Enviada'],rechazar:['Emitida','Enviada'],cancelar:['Borrador','Emitida','Enviada','Aceptada'],reservar:['Aceptada'],vincular:['Aceptada','Convertida']};
   if(!Object.hasOwn(permitidas,op)||!permitidas[op].includes(c.estado_actual))throw fail(409,'Acción incompatible con el estado actual');
   if(op==='emitir'&&c.autorizacion_id&&!await one(db,"SELECT 1 FROM autorizaciones_comerciales WHERE id=$1 AND estado='Aprobada' AND expira_en>now()",[c.autorizacion_id]))throw fail(409,'La autorización comercial venció.');
   
if (op === 'emitir' && c.datos.promocion) {

    const prices = await commercialPrices(
        db,
        [c.vehiculo_id]
    );

    const current = prices.get(c.vehiculo_id);

    const agreed = c.datos.promocion;

    if (
        !current ||
        current.promocion_id !== agreed.id ||
        Number(current.precio_comercial_rd) !==
            Number(agreed.precioOfertaRd) ||
        current.estado_inventario !== 'DISPONIBLE' ||
        !current.publicado
    ) {
        throw fail(
            409,
            'La promoción del borrador cambió o dejó de estar vigente. Actualiza la cotización antes de emitirla.'
        );
    }
}

if (op === 'reservar' && c.datos.promocion) {

    const vigente = await one(db, `
        SELECT 1
        FROM cotizaciones
        WHERE id = $1
          AND vence_en > now()
    `, [c.id]);

    if (!vigente) {
        throw fail(
            409,
            'La cotización promocional está vencida.'
        );
    }
}

const estados = {
    emitir: 'Emitida',
    enviar: 'Enviada',
    aceptar: 'Aceptada',
    rechazar: 'Rechazada',
    cancelar: 'Cancelada',
    reservar: 'Convertida',
    vincular: 'Convertida'
};

   let reserva=c.reserva_id,venta=c.venta_id;
   const reason=req.body.motivo;
   if(op==='rechazar'&&reason&&!['Precio','Financiamiento','Disponibilidad','Otro'].includes(reason))throw fail(400,'Motivo inválido.');
   if(op==='enviar')await sendQuotation(c.datos.cliente.correo,c.numero,await pdfCotizacion(c));
   if(op==='reservar'){
    if(opportunity?.reserva_id)throw fail(409,'La oportunidad ya tiene una reserva. Actualiza el expediente antes de crear otra.');
    if(!u.permissions.includes('reservations:write'))throw fail(403,'Falta permiso de reservas');
    const v=await one(db,'SELECT estado_inventario,sede_id FROM vehiculos WHERE id_vehiculo=$1 FOR UPDATE',[c.vehiculo_id]);
    if(v.estado_inventario!=='DISPONIBLE')throw fail(409,'Unidad no disponible');
    if(c.tasacion_id){
      const t=await one(db,'SELECT estado,venta_id FROM tasaciones WHERE id=$1 FOR UPDATE',[c.tasacion_id]);
      if(t.estado!=='Oferta aceptada'||t.venta_id)throw fail(409,'Oferta ya utilizada');
    }
    const item=await one(db,`INSERT INTO reservas_citas(codigo_reserva,usuario_id,vehiculo_id,sede_id,asesor_id,tipo_cita,fecha_hora_cita,monto_separacion_rd,estado,expira_en,notas_privadas) VALUES($1,$2,$3,$4,$5,'RESERVA_COMPRA',now(),0,'CONFIRMADA',now()+interval '72 hours',$6) RETURNING id_reserva`,[code('RES'),c.cliente_id,c.vehiculo_id,v.sede_id,c.asesor_id,
     c.datos.condicionAutorizada?.tipo==='Reserva'?'Separación acordada en COT-'+c.numero+' por RD$ '+c.datos.separacion+'. Pendiente de cobro.':null]);
    reserva=item.id_reserva;
    if(opportunity)await db.query('UPDATE oportunidades_comerciales SET reserva_id=$2,actualizada_en=now() WHERE id=$1',[opportunity.id,reserva]);
    await db.query("UPDATE vehiculos SET estado_inventario='RESERVADO' WHERE id_vehiculo=$1",[c.vehiculo_id]);
   }
   if(op==='vincular'){
    if(c.datos.rewards?.redemptionId)throw fail(409,'Cierra la venta desde la oportunidad para confirmar el canje.');
    if(!u.permissions.includes('sales:read')||venta)throw fail(409,'Venta no disponible para vincular');
    const v=await one(db,"SELECT id_venta FROM ventas WHERE codigo=$1 AND usuario_id=$2 AND vehiculo_id=$3 AND ($4='ADMIN' OR asesor_id=$5)",[text(req.body.venta,80),c.cliente_id,c.vehiculo_id,u.roleCode,u.id]);
    if(!v)throw fail(404,'La venta debe corresponder al cliente y al vehículo');
    venta=v.id_venta;
   }
   if(op==='emitir'&&c.datos.rewards){
    const commercial=(await commercialPrices(db,[c.vehiculo_id])).get(c.vehiculo_id);
    const current=await retailLoyalty(db,{customer:c.cliente_id,vehicle:c.vehiculo_id,commercial,
      promotion:c.datos.promocion,choice:c.datos.rewardChoice,quote:c.id});
    if(current?.discountRd!==c.datos.rewards.discountRd)throw fail(409,'El beneficio cambió. Revisa el borrador antes de emitirlo.');
    await bindQuoteReward(db,c.id,c.cliente_id,current);
   }
   if(op==='cancelar'||op==='rechazar')await bindQuoteReward(db,c.id,c.cliente_id,null);
   await db.query(`UPDATE cotizaciones SET estado=$2,reserva_id=$3,venta_id=$4,emitida_en=CASE WHEN $5='emitir' THEN now() ELSE emitida_en END,
     vence_en=CASE WHEN $5='emitir' THEN least(now()+(datos->>'dias')::int*interval '1 day',
       coalesce((datos->'rewards'->>'expiresAt')::timestamptz,'infinity')) ELSE vence_en END WHERE id=$1`,[c.id,estados[op],reserva,venta,op]);
   if(op==='rechazar')await db.query('UPDATE cotizaciones SET motivo_rechazo=$2,rechazada_en=now() WHERE id=$1',[c.id,reason||null]);
   await audit(db,u.id,'cotizaciones',c.id,'Cotización '+estados[op]);
  });res.sendStatus(204);
 }));
 return r;
}
