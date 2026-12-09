import { updateFinancingCase } from '../services/financing-case.js';
import {appointmentType,appointmentStatus} from '../services/appointments.js';
import { commercialPrices } from '../services/precio-comercial.js';
import { personalPerformanceInputs } from '../services/report-center.js';
import { accrueSale, confirmRedemption, enroll, lockMember } from '../services/rewards.js';
import {reservationScope} from '../services/reservation-advisor.js';
import express from 'express';
import {pool,one,tx} from '../db.js';
import {authenticated,perm,userById} from '../middleware/auth.js';
import {asyncRoute as a,fail,text,id,email,validEmail,password,amount,date,code} from '../services/util.js';
import * as repo from '../repositories/operations.js';
import {vehicles,vehicle} from '../repositories/catalog.js';
import {changePassword} from './auth.js';
const normalizeEmail=email;
const sanitizeUser=u=>({...u,role:u.roleCode});
const formatPriceRd=n=>'RD$ '+Number(n||0).toLocaleString('es-DO');
const hasPermission=(u,p)=>u.permissions.includes(p);
const buildPermissionDeniedPayload=(u,p)=>({error:'Permiso insuficiente',requiredPermission:p});
const VALID_INQUIRY_STATUSES = [
  'Nueva',
  'En Seguimiento',
  'Cotización Enviada',
  'Cerrada / Convertida',
  'Descartada'
];

const VALID_APPT_STATUSES = [
  'Programada',
  'Confirmada',
  'Reprogramada',
  'Completada',
  'Cancelada'
];

const VALID_FINANCING_STATUSES = [
  'Simulación Pública',
  'En Evaluación Bancaria',
  'Pre-calificado',
  'Aprobado por Banco',
  'Rechazado'
];

const SEDE_LABELS = {
  'santo-domingo': 'Santo Domingo · Atelier Piantini',
  santiago: 'Santiago · Villa Olga',
  'punta-cana': 'Punta Cana · Showroom Este',
  'la-vega': 'La Vega · Centro Norte'
};

function formatBranchLabel(sedeId) {
  return SEDE_LABELS[String(sedeId || '').toLowerCase()] || 'Sin sede asignada';
}

function isSameDay(isoA, dateObj = new Date()) {
  if (!isoA) return false;
  const a = new Date(isoA);
  if (Number.isNaN(a.getTime())) return false;
  return (
    a.getFullYear() === dateObj.getFullYear() &&
    a.getMonth() === dateObj.getMonth() &&
    a.getDate() === dateObj.getDate()
  );
}

function isAdminUser(user) {
  return user?.roleCode === 'ADMIN';
}

function clientMatchesUserRecords(db, client, userId, normalizeEmail) {
  const clientEmail = normalizeEmail(client.email);
  if (client.ownerAdvisorId === userId || client.createdByEmployeeId === userId) return true;
  if (db.inquiries.some((i) => i.assignedTo === userId && (i.clientId === client.id || normalizeEmail(i.clientEmail) === clientEmail))) {
    return true;
  }
  if (db.appointments.some((a) => a.advisorId === userId && a.clientId === client.id)) {
    return true;
  }
  if (db.reservations.some((r) => r.advisorId === userId && r.clientId === client.id)) {
    return true;
  }
  if (db.sales.some((s) => s.advisorId === userId && s.clientId === client.id)) {
    return true;
  }
  return false;
}

function isClientAccessibleToAdvisor(db, client, user, normalizeEmail) {
  if (!client || !user) return false;
  if (isAdminUser(user)) return true;
  if (clientMatchesUserRecords(db, client, user.id, normalizeEmail)) return true;
  // Clientes sin asesor propietario asignado son visibles como prospectos compartidos del showroom
  if (!client.ownerAdvisorId) return false;
  return false;
}

function sanitizeClientForEmployee(db, client, user, normalizeEmail) {
  const isOwnerOrShared = isAdminUser(user) || clientMatchesUserRecords(db, client, user.id, normalizeEmail);
  const clientEmail = normalizeEmail(client.email);

  const visibleInquiries = db.inquiries.filter(
    (i) => (i.clientId === client.id || normalizeEmail(i.clientEmail) === clientEmail) &&
      (isAdminUser(user) || !i.assignedTo || i.assignedTo === user.id)
  );
  const visibleAppts = db.appointments.filter(
    (a) => a.clientId === client.id && (isAdminUser(user) || !a.advisorId || a.advisorId === user.id)
  );
  const visibleRes = db.reservations.filter(
    (r) => r.clientId === client.id && (isAdminUser(user) || !r.advisorId || r.advisorId === user.id)
  );
  const mySales = db.sales.filter(
    (s) => s.clientId === client.id && (isAdminUser(user) || s.advisorId === user.id)
  );

  const timestamps = [
    client.updatedAt,
    client.createdAt,
    ...visibleInquiries.map((x) => x.updatedAt || x.createdAt),
    ...visibleAppts.map((x) => x.scheduledAt || x.createdAt),
    ...visibleRes.map((x) => x.createdAt),
    ...mySales.map((x) => x.soldAt)
  ]
    .filter(Boolean)
    .map((t) => new Date(t).getTime())
    .filter((ms) => !Number.isNaN(ms));

  const lastInteractionAt = timestamps.length ? new Date(Math.max(...timestamps)).toISOString() : client.createdAt;
  const followUps = Array.isArray(client.followUps) ? client.followUps : [];

  return {
    id: client.id,
    name: client.name,
    email: client.email,
    phone: client.phone,
    documentId: isOwnerOrShared ? (client.documentId || '') : (client.documentId ? '***-*******-*' : ''),
    city: client.city || 'Santo Domingo',
    segment: client.segment || 'Particular',
    preferredContact: client.preferredContact || 'WhatsApp / Llamada',
    notes: client.notes || '',
    commercialNotes: Array.isArray(client.commercialNotes) ? client.commercialNotes : [],
    followUps,
    openFollowUpsCount: followUps.filter((f) => !f.done).length,
    ownerAdvisorId: client.ownerAdvisorId || null,
    ownerAdvisorName: client.ownerAdvisorName || 'Cartera General Atelier',
    isMine: client.ownerAdvisorId === user.id || isOwnerOrShared,
    inquiriesCount: visibleInquiries.length,
    appointmentsCount: visibleAppts.length,
    reservationsCount: visibleRes.length,
    salesCount: mySales.length,
    lastInteractionAt,
    createdAt: client.createdAt
  };
}

function filterEmployeeNotifications(db, user) {
  const adminOnlyModules = new Set(['usuarios', 'auditoria', 'configuracion']);
  const adminOnlyTypes = new Set(['security']);
  return (db.notifications || []).filter((n) => {
    if ((n.archivedBy || []).includes(user.id)) return false;
    if (adminOnlyModules.has(n.module) || adminOnlyTypes.has(n.type)) return false;
    if (n.targetUserId && n.targetUserId !== user.id && !isAdminUser(user)) return false;
    return true;
  });
}

function formatEmployeeNotifications(db, user, limit = 60) {
  const all = filterEmployeeNotifications(db, user);
  const unreadCount = all.filter((n) => !(n.readBy || []).includes(user.id)).length;
  return {
    unreadCount,
    totalCount: all.length,
    count: unreadCount,
    serverTime: new Date().toISOString(),
    items: all.slice(0, limit).map((n) => ({
      id: n.id,
      type: n.type,
      priority: n.priority || 'normal',
      title: n.title,
      message: n.message,
      module: n.module,
      entityId: n.entityId || null,
      read: (n.readBy || []).includes(user.id),
      at: n.createdAt
    }))
  };
}

function calcLoanQuote({ vehiclePrice, downPayment, months, annualRatePct }) {
  const price = Math.max(0, Number(vehiclePrice) || 0);
  const down = Math.max(0, Math.min(price, Number(downPayment) || 0));
  const term = Math.max(12, Math.min(84, parseInt(months, 10) || 48));
  const rate = Math.max(0, Math.min(40, Number(annualRatePct) || 8.9));
  const loanAmount = Math.max(0, price - down);
  const monthlyRate = (rate / 100) / 12;

  let estimatedMonthly = 0;
  if (loanAmount > 0) {
    if (monthlyRate > 0) {
      estimatedMonthly = Math.round(
        (loanAmount * monthlyRate * Math.pow(1 + monthlyRate, term)) /
          (Math.pow(1 + monthlyRate, term) - 1)
      );
    } else {
      estimatedMonthly = Math.round(loanAmount / term);
    }
  }

  const totalFinancedPayments = estimatedMonthly * term;
  const totalInterest = Math.max(0, totalFinancedPayments - loanAmount);
  const totalOperationCost = down + totalFinancedPayments;

  return {
    vehiclePrice: Math.round(price),
    downPayment: Math.round(down),
    downPaymentPct: price > 0 ? Math.round((down / price) * 1000) / 10 : 0,
    loanAmount: Math.round(loanAmount),
    months: term,
    annualRatePct: Math.round(rate * 100) / 100,
    estimatedMonthly,
    totalInterest: Math.round(totalInterest),
    totalOperationCost: Math.round(totalOperationCost)
  };
}

async function scoped(db,u){
 const uid=u.id,allowed=p=>hasPermission(u,p);
 const [v,c,i,b,s,f,settings,owners,notes,rates]=await Promise.all([
 allowed('vehicles:read')?vehicles(db):[],allowed('clients:read')?repo.clients(db):[],allowed('inquiries:read')?repo.inquiries(db):[],(allowed('appointments:read')||allowed('reservations:read'))?repo.bookings(db):{appointments:[],reservations:[]},allowed('sales:read')?repo.sales(db):[],allowed('financing:read')?repo.financing(db):[],repo.settings(db),db.query('SELECT p.usuario_id,p.asesor_id,p.contacto_preferido,u.nombre_completo FROM perfiles_crm p LEFT JOIN usuarios u ON u.id_usuario=p.asesor_id'),db.query('SELECT n.*,u.nombre_completo AS autor FROM notas_cliente_crm n JOIN usuarios u ON u.id_usuario=n.autor_id WHERE coalesce(n.responsable_id,n.autor_id)=$1',[uid]),db.query("SELECT tasa_respecto_rd FROM monedas WHERE codigo='USD' AND activa")]);
 const ownersMap=new Map(owners.rows.map(x=>[x.usuario_id,x]));
 const inquiries=i.filter(x=>x.assignedTo===uid||(!x.assignedTo&&(!ownersMap.get(x.clientId)?.asesor_id||ownersMap.get(x.clientId)?.asesor_id===uid))),appointments=allowed('appointments:read')?b.appointments.filter(x=>x.advisorId===uid||(!x.advisorId&&(!ownersMap.get(x.clientId)?.asesor_id||ownersMap.get(x.clientId)?.asesor_id===uid))):[],reservations=allowed('reservations:read')?b.reservations.filter(x=>x.advisorId===uid):[],sales=s.filter(x=>x.advisorId===uid),financing=f.filter(x=>x.advisorId===uid);
 const ids=new Set([...inquiries,...appointments,...reservations,...sales,...financing].map(x=>x.clientId));
 const delegated=new Set(reservations.filter(r=>['Activa','Solicitada'].includes(r.status)&&new Date(r.expiresAt)>new Date()).map(r=>r.clientId));
 const clients=c.filter(x=>ownersMap.get(x.id)?.asesor_id===uid||(!ownersMap.get(x.id)?.asesor_id&&ids.has(x.id))||delegated.has(x.id)).map(x=>{const o=ownersMap.get(x.id),n=notes.rows.filter(t=>t.usuario_id===x.id);return {...x,notes:o?.asesor_id&&o.asesor_id!==uid?'':x.notes,ownerAdvisorId:o?.asesor_id||null,ownerAdvisorName:o?.nombre_completo||null,preferredContact:o?.contacto_preferido,commercialNotes:n.filter(t=>!t.vencimiento).map(t=>({id:t.id,text:t.texto,authorId:t.autor_id,author:t.autor,at:t.created_at})),followUps:n.filter(t=>t.vencimiento).map(t=>({id:t.id,text:t.texto,authorId:t.autor_id,author:t.autor,at:t.created_at,dueAt:t.vencimiento,done:!!t.completado_en,completedAt:t.completado_en}))};});
 return {vehicles:v,clients,inquiries,appointments,reservations,sales,financing,settings:{...settings,usdExchangeRate:Number(rates.rows[0]?.tasa_respecto_rd||0)}};
}
async function ownClient(db,u,key){id(key);await db.query('SELECT 1 FROM usuarios WHERE id_usuario=$1 FOR UPDATE',[key]);const c=await one(db,`SELECT u.id_usuario FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id LEFT JOIN perfiles_crm p ON p.usuario_id=u.id_usuario WHERE u.id_usuario=$1 AND r.codigo='CLIENTE_VIP' AND (p.asesor_id=$2 OR (p.asesor_id IS NULL AND (EXISTS(SELECT 1 FROM solicitudes_contacto s WHERE s.usuario_id=u.id_usuario AND (s.asesor_asignado_id=$2 OR s.asesor_asignado_id IS NULL)) OR EXISTS(SELECT 1 FROM reservas_citas x WHERE x.usuario_id=u.id_usuario AND x.asesor_id=$2) OR EXISTS(SELECT 1 FROM ventas x WHERE x.usuario_id=u.id_usuario AND x.asesor_id=$2))))`,[key,u.id]);if(!c)throw fail(403,'Cliente no asignado');}
async function claimClient(db,u,key,vehicle=null,followUp=false){
  if(vehicle||followUp){
    await db.query('SELECT 1 FROM usuarios WHERE id_usuario=$1 FOR UPDATE',[key]);
    const delegated=await one(db,`SELECT ${reservationScope('$1','$2',vehicle?'$3':null)} AS ok`,vehicle?[key,u.id,vehicle]:[key,u.id]);
    if(delegated.ok)return;
  }
  await ownClient(db,u,key);
  const row = await one(db,`INSERT INTO perfiles_crm(usuario_id,asesor_id) VALUES($1,$2)
    ON CONFLICT(usuario_id) DO UPDATE SET asesor_id=excluded.asesor_id
    WHERE perfiles_crm.asesor_id IS NULL OR perfiles_crm.asesor_id=excluded.asesor_id
    RETURNING usuario_id`,[key,u.id]);
  if(!row)throw fail(409,'El cliente ya está asignado a otro asesor');
}
const find=(list,key)=>{const x=list.find(x=>x.id===key);if(!x)throw fail(404,'Registro no encontrado');return x;};
async function lockedVehicle(db,key){const v=await one(db,'SELECT * FROM vehiculos WHERE id_vehiculo=$1 FOR UPDATE',[id(key)]);if(!v)throw fail(404,'Vehículo no encontrado');return v;}
export async function listSaleOpportunities(req, res) {

    const clientId = id(req.query.clientId);
    const vehicleId = id(req.query.vehicleId);

    const { rows } = await pool.query(`
        SELECT
            o.id,
            o.codigo,
            o.etapa,
            u.nombre_completo AS "advisorName",

            c.id AS "quoteId",
            c.numero AS "quoteNumber",
            c.estado::text AS "quoteStatus",
            round((c.datos->>'total')::numeric*(c.datos->>'cambio')::numeric,2) AS "quoteTotal",
            c.vence_en AS "quoteExpiresAt",

            r.id_reserva AS "reservationId",
            r.codigo_reserva AS "reservationCode",
            r.estado::text AS "reservationStatus",
            r.expira_en AS "reservationExpiresAt",

            f.id_simulacion AS "financingId",
            f.estado_gestion AS "financingStatus",
            f.precio_snapshot_rd AS "financingPrice"

        FROM public.oportunidades_comerciales o
        JOIN usuarios u ON u.id_usuario=o.asesor_id AND u.activo

        LEFT JOIN public.cotizaciones c
            ON c.id = o.cotizacion_id
            AND c.cliente_id = o.cliente_id
            AND c.vehiculo_id = o.vehiculo_id
            AND c.asesor_id = o.asesor_id

        LEFT JOIN public.reservas_citas r
            ON r.id_reserva = o.reserva_id
            AND r.usuario_id = o.cliente_id
            AND r.vehiculo_id = o.vehiculo_id
            AND r.asesor_id = o.asesor_id

        LEFT JOIN LATERAL (
            SELECT
                sf.id_simulacion,
                sf.estado_gestion,
                sf.precio_snapshot_rd

            FROM public.simulaciones_financiamiento sf

            WHERE sf.oportunidad_id = o.id

            ORDER BY
                sf.created_at DESC,
                sf.id_simulacion DESC

            LIMIT 1

        ) f ON TRUE

        WHERE o.cliente_id = $1
          AND o.vehiculo_id = $2
          AND ($4::boolean OR o.asesor_id = $3)
          AND o.etapa BETWEEN 1 AND 7
          AND o.venta_id IS NULL

          AND (EXISTS (
              SELECT 1
              FROM public.perfiles_crm p
              WHERE p.usuario_id = o.cliente_id
                AND p.asesor_id = o.asesor_id
          ) OR ${reservationScope('o.cliente_id','o.asesor_id','o.vehiculo_id','o.reserva_id')})

        ORDER BY o.actualizada_en DESC

    `, [clientId, vehicleId, req.user.id, req.user.roleCode==='ADMIN']);

    const commercial = (await commercialPrices(pool,[vehicleId])).get(vehicleId);
    res.json({ opportunities: rows, commercialPriceRd: Number(commercial?.precio_comercial_rd || 0) });

}

export async function registerCommercialSale(req, res) {

    const b = req.body;

    const clientId = id(b.clientId);
    const vehicleId = id(b.vehicleId);

    if (!b.opportunityId) {
        throw fail(400, 'Selecciona la oportunidad comercial.');
    }

    const opportunityId = id(b.opportunityId);

    const paymentMethod = text(b.paymentMethod);

    const paymentMethods = [
        'Financiamiento Bancario',
        'Transferencia Corporativa',
        'Contado / Cheque Certificado',
        'Trade-in + Financiamiento'
    ];

    if (!paymentMethods.includes(paymentMethod)) {
        throw fail(400, 'Modalidad de cierre inválida.');
    }

    const financed = [
        'Financiamiento Bancario',
        'Trade-in + Financiamiento'
    ].includes(paymentMethod);

    const requestedPrice = Number(b.salePrice);

    if (
        !Number.isFinite(requestedPrice)
        || requestedPrice < 100000
    ) {
        throw fail(400, 'El precio debe ser de al menos RD$100,000.');
    }

    const salePrice = amount(requestedPrice, 100000);
    const notes = text(b.notes, 1000) || '';

    const key = await tx(async db => {

        // 1. Comprobar la asignación del cliente.

        if(req.user.roleCode!=='ADMIN')await claimClient(db, req.user, clientId, vehicleId);

        // 2. Bloquear y validar la oportunidad comercial.

        const opportunity = await one(db, `
            SELECT *
            FROM public.oportunidades_comerciales o
            WHERE o.id=$1 AND o.cliente_id=$2 AND o.vehiculo_id=$3
              AND ($5::boolean OR o.asesor_id=$4)
              AND (EXISTS(SELECT 1 FROM perfiles_crm p JOIN usuarios u ON u.id_usuario=p.asesor_id AND u.activo
                WHERE p.usuario_id=o.cliente_id AND p.asesor_id=o.asesor_id)
                OR ${reservationScope('o.cliente_id','o.asesor_id','o.vehiculo_id','o.reserva_id')})
            FOR UPDATE OF o

        `, [
            opportunityId,
            clientId,
            vehicleId,
            req.user.id,
            req.user.roleCode==='ADMIN'
        ]);

        if (!opportunity) {
            throw fail(404, 'Oportunidad comercial no autorizada.');
        }

        if (
            Number(opportunity.etapa) < 1
            || Number(opportunity.etapa) >= 8
            || opportunity.venta_id
        ) {
            throw fail(409, 'La oportunidad ya está cerrada o no es válida.');
        }

        const advisorId=opportunity.asesor_id;

        // 3. Validar la cotización vinculada, si existe.

        let quote = null;

        if (opportunity.cotizacion_id) {

            quote = await one(db, `
                SELECT *,
                    vence_en > now() AS vigente

                FROM public.cotizaciones

                WHERE id = $1
                  AND cliente_id = $2
                  AND vehiculo_id = $3
                  AND asesor_id = $4

                FOR UPDATE

            `, [
                opportunity.cotizacion_id,
                clientId,
                vehicleId,
                advisorId
            ]);

            if (!quote || quote.venta_id) {
                throw fail(409, 'La cotización vinculada no es válida.');
            }

            if (
                !['Aceptada', 'Convertida'].includes(quote.estado)
            ) {
                throw fail(
                    409,
                    'El cliente debe aceptar la cotización antes del cierre.'
                );
            }

            if (quote.estado === 'Aceptada' && !quote.vigente) {
                throw fail(409, 'La cotización está vencida.');
            }

            if (
                quote.reserva_id
                && quote.reserva_id !== opportunity.reserva_id
            ) {
                throw fail(409, 'La reserva de la cotización no coincide con el expediente.');
            }

            if (
                quote.estado === 'Convertida'
                && !quote.reserva_id
            ) {
                throw fail(409, 'La cotización convertida no tiene una reserva válida.');
            }
        }

        // 4. Validar y bloquear el vehículo.

        const v = await lockedVehicle(db, vehicleId);

        if (
            !['DISPONIBLE', 'RESERVADO'].includes(
                v.estado_inventario
            )
        ) {
            throw fail(409, 'Unidad no vendible.');
        }

        // 5. Comprobar las reservas activas.

        const { rows: activeReservations } = await db.query(`
            SELECT *,
                expira_en > now() AS vigente

            FROM public.reservas_citas

            WHERE vehiculo_id = $1
              AND tipo_cita = 'RESERVA_COMPRA'
              AND estado = 'CONFIRMADA'

            FOR UPDATE

        `, [vehicleId]);

        const foreignReservation = activeReservations.find(r =>
            r.usuario_id !== clientId
            || r.asesor_id !== advisorId
        );

        if (foreignReservation) {
            throw fail(409, 'Unidad reservada por otro cliente o asesor.');
        }

        if (activeReservations.length > 1) {
            throw fail(409, 'Existen varias reservas confirmadas para la unidad.');
        }

        let reservation = null;

        if (opportunity.reserva_id) {

            reservation = activeReservations.find(r =>
                r.id_reserva === opportunity.reserva_id
            );

            if (!reservation || !reservation.vigente) {
                throw fail(409, 'La reserva vinculada no está activa o ha vencido.');
            }

        } else if (
            v.estado_inventario === 'RESERVADO'
            || activeReservations.length > 0
        ) {

            throw fail(
                409,
                'Vincula la reserva activa con la oportunidad antes de cerrar.'
            );

        }

        // 6. Validar el precio comercial de cierre.

let agreedPriceRd;

if (quote) {

    const totalQuote = Number(quote.datos?.total);
    const exchangeRate = Number(quote.datos?.cambio);

    if (
        !Number.isFinite(totalQuote) ||
        totalQuote <= 0 ||
        !Number.isFinite(exchangeRate) ||
        exchangeRate <= 0
    ) {
        throw fail(
            409,
            'La cotización no contiene un precio comercial válido.'
        );
    }

    if (
        quote.datos?.promocion &&
        !quote.vigente
    ) {
        throw fail(
            409,
            'La cotización promocional está vencida.'
        );
    }

    agreedPriceRd = Math.round(
        totalQuote * exchangeRate * 100
    ) / 100;

} else {

    const prices = await commercialPrices(
        db,
        [vehicleId]
    );

    const commercial = prices.get(vehicleId);

    if (!commercial) {
        throw fail(
            404,
            'Precio comercial no encontrado.'
        );
    }

    agreedPriceRd = Number(
        commercial.precio_comercial_rd
    );
}

if (
    !Number.isFinite(agreedPriceRd) ||
    agreedPriceRd <= 0
) {
    throw fail(
        409,
        'El precio comercial no es válido.'
    );
}

if (
    Math.round(Number(salePrice) * 100) !==
    Math.round(agreedPriceRd * 100)
) {
    throw fail(
        409,
        `El precio de cierre debe coincidir con el precio comercial acordado de RD$ ${agreedPriceRd.toLocaleString('en-US')}.`
    );
}

// 6.1. Validar la última evaluación financiera.

let approvedFinancing = null;
if (financed) {

            const financing = await one(db, `
                SELECT *
                FROM public.simulaciones_financiamiento

                WHERE oportunidad_id = $1

                ORDER BY
                    created_at DESC,
                    id_simulacion DESC

                LIMIT 1

                FOR UPDATE

            `, [opportunity.id]);

            if (!financing) {
                throw fail(409, 'La oportunidad no tiene financiamiento.');
            }

           if (
    financing.vehiculo_id !== vehicleId
    || financing.asesor_id !== advisorId
    || financing.usuario_id !== clientId
) {
    throw fail(
        409,
        'El financiamiento no corresponde al cliente, vehículo o asesor del expediente.'
    );
}

            if (
                financing.estado_gestion !== 'Aprobado por Banco' || !text(financing.banco)
            ) {
                throw fail(409, 'El financiamiento debe estar aprobado por el banco.');
            }

            if (
                Number(financing.precio_snapshot_rd)
                !== Number(salePrice)
            ) {
                throw fail(409, 'El precio de cierre no coincide con el financiamiento aprobado.');
            }
            approvedFinancing=financing.id_simulacion;
        }

        // 7. Registrar la venta.
        await enroll(db,clientId);
        await lockMember(db,clientId);
        const rewardsContext=await one(db,'SELECT level_id,segment FROM rewards_profiles WHERE customer_id=$1',[clientId]);
        const sale = await one(db, `
            INSERT INTO public.ventas (
                codigo,
                usuario_id,
                vehiculo_id,
                asesor_id,
                sede_id,
                precio_rd,
                metodo_pago,
                vendido_en,
                financiamiento_id
            )

            VALUES (
                $1, $2, $3, $4, $5,
                $6, $7, now(), $8
            )

            RETURNING id_venta, codigo

        `, [
            code('VTA'),
            clientId,
            vehicleId,
            advisorId,
            v.sede_id,
            salePrice,
            paymentMethod,
            approvedFinancing
        ]);

        // 8. Actualizar el inventario.

        await db.query(`
            UPDATE public.vehiculos

            SET estado_inventario = 'VENDIDO',
                publicado = false

            WHERE id_vehiculo = $1

        `, [vehicleId]);

        // 9. Completar la reserva vinculada.

        if (reservation) {

            await db.query(`
                UPDATE public.reservas_citas

                SET estado = 'COMPLETADA'

                WHERE id_reserva = $1

            `, [reservation.id_reserva]);

        }

        // 10. Convertir y vincular la cotización.

        if (quote) {

            await db.query(`
                UPDATE public.cotizaciones

                SET estado = 'Convertida',
                    venta_id = $2,
                    reserva_id = COALESCE(
                        reserva_id,
                        $3::uuid
                    )

                WHERE id = $1

            `, [
                quote.id,
                sale.id_venta,
                reservation?.id_reserva || null
            ]);

            await repo.audit(
                db,
                req.user.id,
                'cotizaciones',
                quote.id,
                'Cotización vinculada a venta'
            );

        }

        if(quote?.datos.rewards?.redemptionId){
            const member=await lockMember(db,clientId);
            if(!member||member.suspended||!quote.vigente)throw fail(409,'La recompensa de esta cotización ya no está vigente.');
            await confirmRedemption(db,clientId,quote.datos.rewards.redemptionId,sale.id_venta,quote.id);
        }
        await accrueSale(db,sale.id_venta,{campaignContext:rewardsContext});

        // 11. Cerrar la oportunidad como Ganada.

        await db.query(`
            UPDATE public.oportunidades_comerciales

            SET etapa = 8,
                probabilidad = 100,
                valor_rd = $2,
                venta_id = $3,
                motivo_perdida = NULL,
                siguiente_accion = 'Gestionar documentación legal',

                observaciones = CASE
                    WHEN $4::text = ''
                        THEN observaciones
                    ELSE concat_ws(
                        E'\\n\\n',
                        NULLIF(observaciones, ''),
                        $4::text
                    )
                END,

                actualizada_en = now()

            WHERE id = $1

        `, [
            opportunity.id,
            salePrice,
            sale.id_venta,
            notes ? `Cierre ${sale.codigo}: ${notes}` : ''
        ]);

        // 12. Registrar historial de la oportunidad.

        await db.query(`
            INSERT INTO public.historial_oportunidades (
                oportunidad_id,
                usuario_id,
                etapa_anterior,
                etapa_nueva,
                motivo
            )

            VALUES ($1, $2, $3, 8, NULL)

        `, [
            opportunity.id,
            req.user.id,
            opportunity.etapa
        ]);

        // 13. Auditoría y notificaciones.

        await repo.audit(
            db,
            req.user.id,
            'ventas',
            sale.id_venta,
            'Venta registrada',
            'INSERT'
        );

        await repo.audit(
            db,
            req.user.id,
            'oportunidades_comerciales',
            opportunity.id,
            'Oportunidad ganada por cierre comercial'
        );

        await repo.notify(
            db,
            'sale',
            'Venta registrada',
            v.titulo,
            'ventas',
            sale.id_venta
        );

        return sale.id_venta;

    });

    const sale = find(await repo.sales(), key);

    res.status(201).json({
        sale,
        vehicle: await vehicle(pool, sale.vehicleId)
    });

}

export function employeeRoutes(){const router=express.Router();router.use(authenticated,(req,res,next)=>['ADMIN','ASESOR_CONCIERGE'].includes(req.user.roleCode)?next():next(fail(403,'Acceso denegado')),perm('employee:workspace'));
const requireEmpPerm=p=>perm(p);const get=(p,k,fn)=>router.get(p,perm(k),a(fn));const post=(p,k,fn)=>router.post(p,perm(k),a(fn));const patch=(p,k,fn)=>router.patch(p,perm(k),a(fn));
  router.get('/dashboard', requireEmpPerm('dashboard:read', 'Ver resumen operativo de empleado'), a(async (req, res) => {
    const db = await scoped(pool,req.user);
    const user = req.user;
    const days = [30, 90, 180].includes(parseInt(req.query.days, 10)) ? parseInt(req.query.days, 10) : 30;
    const now = new Date();
    const nowMs = now.getTime();
    const periodStartMs = nowMs - days * 86400000;
    const prevStartMs = nowMs - days * 2 * 86400000;

    const mySalesAll = db.sales.filter((s) => s.advisorId === user.id);
    const mySalesCurrent = mySalesAll.filter((s) => new Date(s.soldAt).getTime() >= periodStartMs);
    const mySalesPrev = mySalesAll.filter((s) => {
      const t = new Date(s.soldAt).getTime();
      return t >= prevStartMs && t < periodStartMs;
    });

    const mySalesRd = mySalesCurrent.reduce((sum, s) => sum + (Number(s.salePrice) || 0), 0);
    const prevSalesRd = mySalesPrev.reduce((sum, s) => sum + (Number(s.salePrice) || 0), 0);

    const visibleInquiries = db.inquiries.filter((i) => i.assignedTo === user.id || !i.assignedTo);
    const pendingInquiries = visibleInquiries.filter((i) => i.status === 'Nueva' || i.status === 'En Seguimiento');
    const myAssignedPending = pendingInquiries.filter((i) => i.assignedTo === user.id);

    const visibleAppointments = db.appointments.filter((a) => a.advisorId === user.id || !a.advisorId);
    const todayAgenda = visibleAppointments
      .filter((a) => isSameDay(a.scheduledAt, now) && a.status !== 'Cancelada')
      .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));

    const upcomingAgenda = visibleAppointments
      .filter((a) => new Date(a.scheduledAt).getTime() >= nowMs - 3600000 && a.status !== 'Cancelada' && a.status !== 'Completada')
      .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt))
      .slice(0, 6);

    const myActiveReservations = db.reservations.filter((r) => r.advisorId === user.id && r.status === 'Activa');

    // Serie de desempeño comercial (últimos 6 meses reales)
    const monthsMap = new Map();
    for (let i = 5; i >= 0; i--) {
      const mDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${mDate.getFullYear()}-${String(mDate.getMonth() + 1).padStart(2, '0')}`;
      const label = mDate.toLocaleDateString('es-DO', { month: 'short' }).replace('.', '').toUpperCase();
      monthsMap.set(key, { key, label, salesAmount: 0, salesCount: 0, inquiriesCount: 0, appointmentsCount: 0 });
    }

    mySalesAll.forEach((s) => {
      const d = new Date(s.soldAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (monthsMap.has(key)) {
        const entry = monthsMap.get(key);
        entry.salesAmount += Number(s.salePrice) || 0;
        entry.salesCount += 1;
      }
    });

    db.inquiries
      .filter((i) => i.assignedTo === user.id)
      .forEach((inq) => {
        const d = new Date(inq.createdAt);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        if (monthsMap.has(key)) {
          monthsMap.get(key).inquiriesCount += 1;
        }
      });

    db.appointments
      .filter((a) => a.advisorId === user.id)
      .forEach((appt) => {
        const d = new Date(appt.scheduledAt || appt.createdAt);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        if (monthsMap.has(key)) {
          monthsMap.get(key).appointmentsCount += 1;
        }
      });

    const salesDeltaPct = prevSalesRd > 0
      ? Math.round(((mySalesRd - prevSalesRd) / prevSalesRd) * 100)
      : (mySalesRd > 0 ? 100 : 0);

    return res.json({
      advisor: {
        ...sanitizeUser(user),
        branchName: formatBranchLabel(user.sedeId)
      },
      periodDays: days,
      dateLabel: now.toLocaleDateString('es-DO', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      }),
      kpis: {
        mySalesCount: mySalesCurrent.length,
        mySalesRd,
        prevSalesCount: mySalesPrev.length,
        prevSalesRd,
        salesDeltaPct,
        pendingInquiriesCount: pendingInquiries.length,
        myAssignedPendingCount: myAssignedPending.length,
        unassignedQueueCount: pendingInquiries.filter((i) => !i.assignedTo).length,
        todayAppointmentsCount: todayAgenda.length,
        upcomingAppointmentsCount: upcomingAgenda.length,
        activeReservationsCount: myActiveReservations.length,
        availableVehiclesCount: db.vehicles.filter((v) => v.status === 'Disponible').length
      },
      chart: {
        timeline: Array.from(monthsMap.values())
      },
      todayAgenda: todayAgenda.length ? todayAgenda : upcomingAgenda,
      hasTodayAppointments: todayAgenda.length > 0,
      assignedInquiries: pendingInquiries
        .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))
        .slice(0, 6),
      activeReservations: myActiveReservations.slice(0, 5),
      referenceRate: db.settings?.referenceInterestRate || 0
    });
  }));
  router.get('/vehicles', requireEmpPerm('vehicles:read', 'Consultar inventario comercial'), a(async (req, res) => {
    const db = await scoped(pool,req.user);
    const vehicles = (db.vehicles || []).map((v) => {
      const activeRes = db.reservations.find((r) => r.vehicleId === v.id && r.status === 'Activa');
      return {
        id: v.id,
        sku: v.sku,
        vin: v.vin,
        title: v.title,
        brand: v.brand,
        model: v.model,
        year: v.year,
        priceNumeric: v.priceNumeric,
        mileageNumeric: v.mileageNumeric,
        mileageText: v.mileageText,
        power: v.power,
        transmission: v.transmission,
        category: v.category,
        bodyType: v.bodyType,
        location: v.location,
        traction: v.traction,
        fuel: v.fuel,
        capacity: v.capacity,
        status: v.status,
        published: Boolean(v.published),
        featured: Boolean(v.featured),
        inspectionCertified: Boolean(v.inspectionCertified),
        inspectionScore: v.inspectionScore || null,
        views: Number(v.views) || 0,
        image: v.image,
        gallery: Array.isArray(v.gallery) ? v.gallery : [v.image].filter(Boolean),
        description: v.description || '',
        updatedAt: v.updatedAt,
        activeReservation: activeRes
          ? {
              code: activeRes.code,
              expiresAt: activeRes.expiresAt,
              isMine: activeRes.advisorId === req.user.id,
              advisorName: activeRes.advisorName || 'Asesor Atelier'
            }
          : null
      };
    });

    return res.json({
      vehicles,
      readOnly: !hasPermission(req.user, 'vehicles:update'),
      referenceRate: db.settings?.referenceInterestRate || 0
    });
  }));
  router.get('/vehicles/:id', requireEmpPerm('vehicles:read', 'Consultar detalle de vehículo'), a(async (req, res) => {
    const db = await scoped(pool,req.user);
    const v = db.vehicles.find((item) => item.id === req.params.id || item.sku === req.params.id);
    if (!v) return res.status(404).json({ error: 'Vehículo no encontrado.' });
    const activeRes = db.reservations.find((r) => r.vehicleId === v.id && r.status === 'Activa');
    return res.json({
      vehicle: {
        ...v,
        activeReservation: activeRes
          ? {
              code: activeRes.code,
              expiresAt: activeRes.expiresAt,
              isMine: activeRes.advisorId === req.user.id,
              advisorName: activeRes.advisorName || 'Asesor Atelier'
            }
          : null
      },
      referenceRate: db.settings?.referenceInterestRate || 0
    });
  }));
  router.get('/clients', requireEmpPerm('clients:read', 'Consultar cartera CRM de clientes'), a(async (req, res) => {
    const db = await scoped(pool,req.user);
    const clients = db.clients
      .filter((c) => isClientAccessibleToAdvisor(db, c, req.user, normalizeEmail))
      .map((c) => sanitizeClientForEmployee(db, c, req.user, normalizeEmail))
      .sort((a, b) => new Date(b.lastInteractionAt || b.createdAt) - new Date(a.lastInteractionAt || a.createdAt));

    return res.json({ clients });
  }));
  router.get('/clients/:id', requireEmpPerm('clients:read', 'Ver expediente detallado de cliente'), a(async (req, res) => {
    const db = await scoped(pool,req.user);
    const client = db.clients.find((c) => c.id === req.params.id);
    if (!client) return res.status(404).json({ error: 'Cliente no encontrado.' });
    if (!isClientAccessibleToAdvisor(db, client, req.user, normalizeEmail)) {
      return res.status(403).json(
        buildPermissionDeniedPayload(req.user, 'clients:read', 'Consultar expediente privado asignado a otro asesor')
      );
    }

    const emailKey = normalizeEmail(client.email);
    const inquiries = db.inquiries
      .filter((i) => (i.clientId === client.id || normalizeEmail(i.clientEmail) === emailKey) && (isAdminUser(req.user) || !i.assignedTo || i.assignedTo === req.user.id))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const appointments = db.appointments
      .filter((a) => a.clientId === client.id && (isAdminUser(req.user) || !a.advisorId || a.advisorId === req.user.id))
      .sort((a, b) => new Date(b.scheduledAt) - new Date(a.scheduledAt));

    const reservations = db.reservations
      .filter((r) => r.clientId === client.id && (isAdminUser(req.user) || !r.advisorId || r.advisorId === req.user.id))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const sales = db.sales
      .filter((s) => s.clientId === client.id && (isAdminUser(req.user) || s.advisorId === req.user.id))
      .sort((a, b) => new Date(b.soldAt) - new Date(a.soldAt));

    const financing = db.financing
      .filter((f) => (f.clientId === client.id || normalizeEmail(f.clientEmail) === emailKey) && (isAdminUser(req.user) || !f.advisorId || f.advisorId === req.user.id))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const commercialNotes = Array.isArray(client.commercialNotes) ? client.commercialNotes : [];
    const followUps = Array.isArray(client.followUps) ? client.followUps : [];

    // Línea de tiempo unificada (Activity Timeline estilo Attio)
    const timeline = [];
    inquiries.forEach((inq) => {
      timeline.push({
        id: `tl_inq_${inq.id}`,
        kind: 'inquiry',
        title: `Consulta ${inq.code} · ${inq.status}`,
        detail: `${inq.vehicleTitle} — ${inq.message}`,
        actor: inq.assignedName && inq.assignedName !== 'Sin asignar' ? inq.assignedName : client.name,
        at: inq.createdAt,
        meta: { code: inq.code, channel: inq.channel, entityId: inq.id }
      });
    });
    appointments.forEach((appt) => {
      timeline.push({
        id: `tl_cit_${appt.id}`,
        kind: 'appointment',
        title: `${appt.type} (${appt.status}) · ${appt.code}`,
        detail: `${appt.vehicleTitle} · ${appt.showroom}${appt.notes ? ` — ${appt.notes}` : ''}`,
        actor: appt.advisorName || req.user.name,
        at: appt.scheduledAt || appt.createdAt,
        meta: { code: appt.code, status: appt.status, entityId: appt.id }
      });
    });
    reservations.forEach((resItem) => {
      timeline.push({
        id: `tl_res_${resItem.id}`,
        kind: 'reservation',
        title: `Reserva ${resItem.code} · ${resItem.status}`,
        detail: `${resItem.vehicleTitle} · Depósito ${formatPriceRd(resItem.depositAmount)}`,
        actor: resItem.advisorName || req.user.name,
        at: resItem.createdAt,
        meta: { code: resItem.code, status: resItem.status, entityId: resItem.id }
      });
    });
    sales.forEach((sale) => {
      timeline.push({
        id: `tl_vta_${sale.id}`,
        kind: 'sale',
        title: `Compra cerrada ${sale.code}`,
        detail: `${sale.vehicleTitle} · ${formatPriceRd(sale.salePrice)} (${sale.paymentMethod})`,
        actor: sale.advisorName || req.user.name,
        at: sale.soldAt,
        meta: { code: sale.code, entityId: sale.id }
      });
    });
    financing.forEach((fin) => {
      timeline.push({
        id: `tl_fin_${fin.id}`,
        kind: 'financing',
        title: `Simulación / Financiamiento ${fin.code} · ${fin.status}`,
        detail: `${fin.vehicleTitle} · Cuota est. ${formatPriceRd(fin.estimatedMonthly)}/mes a ${fin.months} meses`,
        actor: fin.bankPartner || 'Simulador Aura',
        at: fin.createdAt,
        meta: { code: fin.code, entityId: fin.id }
      });
    });
    commercialNotes.forEach((note) => {
      timeline.push({
        id: note.id,
        kind: 'note',
        title: 'Nota comercial registrada',
        detail: note.text,
        actor: note.author || req.user.name,
        at: note.at
      });
    });
    followUps.forEach((fu) => {
      timeline.push({
        id: fu.id,
        kind: 'followup',
        title: fu.done ? 'Seguimiento completado' : 'Seguimiento programado',
        detail: fu.text,
        actor: fu.author || req.user.name,
        at: fu.dueAt || fu.at,
        meta: { done: Boolean(fu.done), dueAt: fu.dueAt }
      });
    });

    timeline.sort((a, b) => new Date(b.at) - new Date(a.at));

    return res.json({
      client: sanitizeClientForEmployee(db, client, req.user, normalizeEmail),
      inquiries,
      appointments,
      reservations,
      sales,
      financing,
      timeline
    });
  }));
  router.get('/inquiries', requireEmpPerm('inquiries:read', 'Consultar leads y consultas comerciales'), a(async (req, res) => {
    const db = await scoped(pool,req.user);
    const inquiries = db.inquiries
      .filter((i) => isAdminUser(req.user) || !i.assignedTo || i.assignedTo === req.user.id)
      .map((i) => ({
        ...i,
        isMine: i.assignedTo === req.user.id,
        isUnassigned: !i.assignedTo
      }))
      .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));

    return res.json({
      inquiries,
      statuses: VALID_INQUIRY_STATUSES
    });
  }));
  router.get('/inquiries/:id', requireEmpPerm('inquiries:read', 'Consultar detalle de consulta'), a(async (req, res) => {
    const db = await scoped(pool,req.user);
    const inq = db.inquiries.find((i) => i.id === req.params.id);
    if (!inq) return res.status(404).json({ error: 'Consulta no encontrada.' });
    if (!isAdminUser(req.user) && inq.assignedTo && inq.assignedTo !== req.user.id) {
      return res.status(403).json(
        buildPermissionDeniedPayload(req.user, 'inquiries:read', 'Consultar solicitud asignada a otro asesor')
      );
    }
    const vehicle = inq.vehicleId ? db.vehicles.find((v) => v.id === inq.vehicleId) : null;
    const client = inq.clientId ? db.clients.find((c) => c.id === inq.clientId) : null;
    return res.json({
      inquiry: {
        ...inq,
        isMine: inq.assignedTo === req.user.id,
        isUnassigned: !inq.assignedTo
      },
      vehicle: vehicle ? { id: vehicle.id, sku: vehicle.sku, title: vehicle.title, priceNumeric: vehicle.priceNumeric, status: vehicle.status, image: vehicle.image, location: vehicle.location } : null,
      client: client ? sanitizeClientForEmployee(db, client, req.user, normalizeEmail) : null
    });
  }));
  router.get('/appointments', requireEmpPerm('appointments:read', 'Consultar agenda comercial'), a(async (req, res) => {
    const db = await scoped(pool,req.user);
    const appointments = db.appointments
      .filter((a) => isAdminUser(req.user) || !a.advisorId || a.advisorId === req.user.id)
      .map((a) => ({
        ...a,
        isMine: a.advisorId === req.user.id,
        isUnassigned: !a.advisorId
      }))
      .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));

    const occupiedVehicleSlots = db.appointments
      .filter((a) => a.status !== 'Cancelada' && a.status !== 'Completada')
      .map((a) => ({
        id: a.id,
        code: a.code,
        vehicleId: a.vehicleId,
        scheduledAt: a.scheduledAt,
        isMine: a.advisorId === req.user.id
      }));

    return res.json({ appointments, occupiedVehicleSlots, statuses: VALID_APPT_STATUSES });
  }));
  router.get('/reservations', requireEmpPerm('reservations:read', 'Consultar reservas comerciales'), a(async (req, res) => {
    const db = await scoped(pool,req.user);
    const myReservations = db.reservations
      .filter((r) => isAdminUser(req.user) || r.advisorId === req.user.id)
      .map((r) => {
        const vehicle = db.vehicles.find((v) => v.id === r.vehicleId);
        return {
          ...r,
          branch: vehicle?.location || 'Santo Domingo',
          canManage: isAdminUser(req.user) || r.advisorId === req.user.id,
          isMine: r.advisorId === req.user.id
        };
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    // Unidades bloqueadas por otros asesores (solo referencia de bloqueo sin exponer datos privados del cliente)
    const unitLocks = db.reservations
      .filter((r) => r.status === 'Activa' && r.advisorId !== req.user.id)
      .map((r) => ({
        id: r.id,
        code: r.code,
        vehicleId: r.vehicleId,
        vehicleTitle: r.vehicleTitle,
        advisorName: r.advisorName || 'Otro Asesor',
        expiresAt: r.expiresAt,
        status: r.status
      }));

    return res.json({ reservations: myReservations, unitLocks });
  }));
  router.get('/sales', requireEmpPerm('sales:read', 'Consultar ventas personales'), a(async (req, res) => {
    const db = await scoped(pool,req.user);
    const daysParam = req.query.days;
    const cutoff = daysParam && daysParam !== 'all'
      ? new Date(Date.now() - (parseInt(daysParam, 10) || 90) * 86400000)
      : null;

    // Strictly scoped to logged-in employee's own sales (never exposes other advisors' sales)
    const ownSales = db.sales
      .filter((s) => s.advisorId === req.user.id)
      .filter((s) => !cutoff || new Date(s.soldAt) >= cutoff)
      .sort((a, b) => new Date(b.soldAt) - new Date(a.soldAt));

    const totalRd = ownSales.reduce((acc, s) => acc + (Number(s.salePrice) || 0), 0);

    return res.json({
      sales: ownSales,
      summary: {
        count: ownSales.length,
        totalRd,
        avgTicketRd: ownSales.length ? Math.round(totalRd / ownSales.length) : 0
      }
    });
  }));
  router.get('/financing', requireEmpPerm('financing:read', 'Consultar financiamiento y simulaciones'), a(async (req, res) => {
    const db = await scoped(pool,req.user);
    const list = db.financing
      .filter((f) => isAdminUser(req.user) || !f.advisorId || f.advisorId === req.user.id)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return res.json({
      financing: list,
      statuses: VALID_FINANCING_STATUSES,
      referenceInterestRate: Number(db.settings?.referenceInterestRate) || 0,
      defaultDownPaymentPct: Number(db.settings?.defaultDownPaymentPct) || 0,
      usdExchangeRate: Number(db.settings?.usdExchangeRate) || 0
    });
  }));
  router.get('/reports', requireEmpPerm('employee:reports:self', 'Consultar reportes personales'), a(async (req, res) => {
    for (const [key,value] of Object.entries(req.query)) {
      if (!['from','to','days'].includes(key)) throw fail(403,'El filtro está fuera de tu alcance comercial.');
      if (typeof value !== 'string') throw fail(400,'Parámetro de reporte inválido.');
    }
    res.set('Cache-Control','private, no-store');
    const user = req.user;
    const db = await personalPerformanceInputs(user);
    const now = new Date();

    let endMs = now.getTime();
    let startMs;
    const rawFrom = req.query.from ? new Date(req.query.from) : null;
    const rawTo = req.query.to ? new Date(req.query.to) : null;

    if (rawFrom && !Number.isNaN(rawFrom.getTime()) && rawTo && !Number.isNaN(rawTo.getTime())) {
      startMs = rawFrom.getTime();
      endMs = rawTo.getTime() + 86399999;
    } else {
      const days = Math.max(7, Math.min(730, parseInt(req.query.days, 10) || 90));
      startMs = endMs - days * 86400000;
    }

    const duration = Math.max(86400000, endMs - startMs);
    const prevStartMs = startMs - duration;
    const prevEndMs = startMs - 1;

    const inRange = (iso, sMs, eMs) => {
      const t = new Date(iso).getTime();
      return !Number.isNaN(t) && t >= sMs && t <= eMs;
    };

    const mySales = db.sales.filter((s) => inRange(s.soldAt, startMs, endMs));
    const prevSales = db.sales.filter((s) => inRange(s.soldAt, prevStartMs, prevEndMs));

    const myInquiries = db.inquiries.filter((i) => inRange(i.createdAt, startMs, endMs));
    const prevInquiries = db.inquiries.filter((i) => inRange(i.createdAt, prevStartMs, prevEndMs));

    const myAppointments = db.appointments.filter((a) => inRange(a.scheduledAt || a.createdAt, startMs, endMs));
    const completedAppointments = myAppointments.filter((a) => a.estado === 'COMPLETADA');

    const myReservations = db.reservations.filter((r) => inRange(r.createdAt, startMs, endMs));
    const activeReservations = db.reservations.filter((r) => r.estado === 'CONFIRMADA');

    const attendedClientIds = new Set([
      ...mySales.map((x) => x.clientId),
      ...myInquiries.map((x) => x.clientId),
      ...myAppointments.map((x) => x.clientId),
      ...myReservations.map((x) => x.clientId),
      ...db.clients.filter((c) => inRange(c.createdAt, startMs, endMs)).map((c) => c.id)
    ].filter(Boolean));

    const totalSalesRd = mySales.reduce((acc, s) => acc + (Number(s.salePrice) || 0), 0);
    const prevTotalSalesRd = prevSales.reduce((acc, s) => acc + (Number(s.salePrice) || 0), 0);
    const convertedInquiries = myInquiries.filter((i) => i.status === 'Cerrada / Convertida').length;

    const conversionRatePct = myInquiries.length > 0
      ? Math.round((Math.min(myInquiries.length, mySales.length + convertedInquiries) / myInquiries.length) * 100)
      : 0;

    const salesAmountDeltaPct = prevTotalSalesRd > 0
      ? Math.round(((totalSalesRd - prevTotalSalesRd) / prevTotalSalesRd) * 100)
      : (totalSalesRd > 0 ? 100 : 0);

    // Serie mensual personal (últimos 6 meses)
    const monthsMap = new Map();
    for (let i = 5; i >= 0; i--) {
      const mDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${mDate.getFullYear()}-${String(mDate.getMonth() + 1).padStart(2, '0')}`;
      const label = mDate.toLocaleDateString('es-DO', { month: 'short' }).replace('.', '').toUpperCase();
      monthsMap.set(key, { key, label, salesAmount: 0, salesCount: 0, inquiriesCount: 0, appointmentsCount: 0 });
    }

    db.sales.forEach((s) => {
      const d = new Date(s.soldAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (monthsMap.has(key)) {
        const entry = monthsMap.get(key);
        entry.salesAmount += Number(s.salePrice) || 0;
        entry.salesCount += 1;
      }
    });
    db.inquiries.forEach((i) => {
      const d = new Date(i.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (monthsMap.has(key)) monthsMap.get(key).inquiriesCount += 1;
    });
    db.appointments.forEach((a) => {
      const d = new Date(a.scheduledAt || a.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (monthsMap.has(key)) monthsMap.get(key).appointmentsCount += 1;
    });

    // Marcas gestionadas por el empleado
    const brandMap = new Map();
    mySales.forEach((s) => {
      const brand = s.vehicleBrand || 'Aura Motors';
      const cur = brandMap.get(brand) || { brand, salesCount: 0, salesRd: 0 };
      cur.salesCount += 1;
      cur.salesRd += Number(s.salePrice) || 0;
      brandMap.set(brand, cur);
    });

    return res.json({
      scope: 'PERSONAL_ADVISOR_ONLY',
      advisorName: user.name,
      branchName: formatBranchLabel(user.sedeId),
      period: {
        from: new Date(startMs).toISOString(),
        to: new Date(endMs).toISOString()
      },
      summary: {
        mySalesCount: mySales.length,
        mySalesTotalRd: totalSalesRd,
        avgTicketRd: mySales.length ? Math.round(totalSalesRd / mySales.length) : 0,
        attendedClientsCount: attendedClientIds.size,
        handledInquiriesCount: myInquiries.length,
        convertedInquiriesCount: convertedInquiries,
        completedAppointmentsCount: completedAppointments.length,
        totalAppointmentsCount: myAppointments.length,
        managedReservationsCount: myReservations.length,
        activeReservationsCount: activeReservations.length,
        conversionRatePct
      },
      comparison: {
        prevSalesCount: prevSales.length,
        prevSalesTotalRd: prevTotalSalesRd,
        prevInquiriesCount: prevInquiries.length,
        salesAmountDeltaPct,
        salesCountDelta: mySales.length - prevSales.length,
        inquiriesDelta: myInquiries.length - prevInquiries.length
      },
      monthlySeries: Array.from(monthsMap.values()),
      byBrand: Array.from(brandMap.values()).sort((a, b) => b.salesRd - a.salesRd),
      recentPersonalSales: mySales.slice(0, 10).map(({code,soldAt,clientName,vehicleTitle,paymentMethod,salePrice})=>
        ({code,soldAt,clientName,vehicleTitle,paymentMethod,salePrice}))
    });
  }));


async function makeBooking(req,kind){const b=req.body;return tx(async db=>{
  await db.query('SELECT 1 FROM usuarios WHERE id_usuario=$1 FOR UPDATE',[id(b.clientId)]);
  const v=await lockedVehicle(db,b.vehicleId);const delegated=kind!=='RESERVA_COMPRA'&&v.estado_inventario==='RESERVADO'&&
  (await one(db,`SELECT ${reservationScope('$1','$2','$3')} AS ok`,[id(b.clientId),req.user.id,v.id_vehiculo])).ok;
  if(v.estado_inventario!=='DISPONIBLE'&&!delegated)throw fail(409,'Unidad no disponible');
  await claimClient(db,req.user,b.clientId,kind==='RESERVA_COMPRA'?null:v.id_vehiculo);const who=req.user.id,when=kind==='RESERVA_COMPRA'?new Date().toISOString():date(b.scheduledAt);if(kind!=='RESERVA_COMPRA'&&new Date(when)<=new Date())throw fail(400,'La cita debe ser futura');if(kind!=='RESERVA_COMPRA'&&await one(db,`SELECT 1 FROM reservas_citas WHERE vehiculo_id=$1 AND tipo_cita<>'RESERVA_COMPRA' AND estado IN ('SOLICITADA','CONFIRMADA') AND abs(extract(epoch FROM fecha_hora_cita-$2::timestamptz))<3600`,[v.id_vehiculo,when]))throw fail(409,'Conflicto de horario');const dep=kind==='RESERVA_COMPRA'?amount(b.depositAmount??0):0;if(dep>Number(v.precio_rd))throw fail(400,'Separación superior al precio');const exp=kind==='RESERVA_COMPRA'?(b.expiresAt?date(b.expiresAt):new Date(Date.now()+72*3600000).toISOString()):null;if(exp&&new Date(exp)<=new Date())throw fail(400,'Vencimiento inválido');const x=await one(db,`INSERT INTO reservas_citas(codigo_reserva,usuario_id,vehiculo_id,sede_id,asesor_id,tipo_cita,fecha_hora_cita,monto_separacion_rd,estado,expira_en,notas_privadas,licencia_conducir) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id_reserva,codigo_reserva`,[code(kind==='RESERVA_COMPRA'?'RES':'CIT'),b.clientId,v.id_vehiculo,v.sede_id,who,kind,when,dep,kind==='RESERVA_COMPRA'?'CONFIRMADA':'SOLICITADA',exp,text(b.notes),text(b.driverLicense)]);await repo.audit(db,req.user.id,'reservas_citas',x.id_reserva,'Reserva o cita creada','INSERT');await repo.notify(db,kind==='RESERVA_COMPRA'?'reservation':'appointment','Nueva reserva o cita',x.codigo_reserva,kind==='RESERVA_COMPRA'?'reservas':'citas',x.id_reserva);return x.id_reserva;});}
post('/appointments','appointments:write',async(req,res)=>{const key=await makeBooking(req,appointmentType(req.body.type));res.status(201).json({appointment:find((await repo.bookings()).appointments,key)});});
post('/reservations','reservations:write',async(req,res)=>{const key=await makeBooking(req,'RESERVA_COMPRA');const reservation=find((await repo.bookings()).reservations,key);res.status(201).json({reservation,vehicle:await vehicle(pool,reservation.vehicleId)});});

patch('/appointments/:id', 'appointments:write', async (req, res) => {
    const key = id(req.params.id), b = req.body;

    await tx(async db => {
        const old = await one(db,
            "SELECT * FROM reservas_citas WHERE id_reserva=$1 AND tipo_cita<>'RESERVA_COMPRA' AND (asesor_id=$2 OR asesor_id IS NULL) FOR UPDATE",
            [key, req.user.id]
        );

        if (!old) throw fail(404, 'Cita no encontrada');

        await claimClient(db, req.user, old.usuario_id, old.vehiculo_id);

        await db.query(
            'UPDATE reservas_citas SET asesor_id=$2 WHERE id_reserva=$1',
            [key, req.user.id]
        );

        await lockedVehicle(db, old.vehiculo_id);

        const status = b.status === undefined ? null : appointmentStatus(b.status);

        const when = b.scheduledAt ? date(b.scheduledAt) : null;

        if (when && new Date(when) <= new Date())
            throw fail(400, 'La fecha debe ser futura');

        if (when && await one(db, `
            SELECT 1 FROM reservas_citas
            WHERE vehiculo_id=$1
            AND id_reserva<>$2
            AND tipo_cita<>'RESERVA_COMPRA'
            AND estado IN ('SOLICITADA','CONFIRMADA')
            AND abs(extract(epoch FROM fecha_hora_cita-$3::timestamptz))<3600
        `, [old.vehiculo_id, key, when]))
            throw fail(409, 'Conflicto de horario');

        await db.query(`
            UPDATE reservas_citas
            SET
                estado=COALESCE($2::enum_estado_reserva, estado),
                fecha_hora_cita=COALESCE($3::timestamptz, fecha_hora_cita),
                notas_privadas=COALESCE($4, notas_privadas),
                tipo_cita=COALESCE($5::enum_tipo_cita, tipo_cita)
            WHERE id_reserva=$1
        `, [
            key,
            status,
            when,
            b.notes === undefined ? null : text(b.notes),
            b.type === undefined ? null : appointmentType(b.type)
        ]);

        await repo.audit(
            db, req.user.id, 'reservas_citas',
            key, 'Cita actualizada'
        );
    });

    res.json({
        appointment: find((await repo.bookings()).appointments, key)
    });
});

patch('/reservations/:id','reservations:write',async(req,res)=>{const key=id(req.params.id);if(req.body.status&&req.body.status!=='Cancelada'&&req.body.status!=='Activa')throw fail(400,'Para convertir en venta utiliza el módulo Ventas');await tx(async db=>{const old=await one(db,"SELECT vehiculo_id FROM reservas_citas WHERE id_reserva=$1 AND tipo_cita='RESERVA_COMPRA' AND asesor_id=$2",[key,req.user.id]);if(!old)throw fail(404,'Reserva no encontrada');await lockedVehicle(db,old.vehiculo_id);const expiry=req.body.expiresAt?date(req.body.expiresAt):null;if(expiry&&new Date(expiry)<=new Date())throw fail(400,"Vencimiento inválido");const x=await one(db,"UPDATE reservas_citas SET estado=CASE WHEN $2::boolean THEN 'CANCELADA'::enum_estado_reserva ELSE estado END,expira_en=coalesce($3::timestamptz,expira_en),notas_privadas=coalesce($4,notas_privadas) WHERE id_reserva=$1 AND asesor_id=$5 AND estado IN ('SOLICITADA','CONFIRMADA') RETURNING id_reserva",[key,req.body.status==='Cancelada',expiry,req.body.notes===undefined?null:text(req.body.notes),req.user.id]);if(!x)throw fail(409,'Reserva no cancelable');await repo.audit(db,req.user.id,'reservas_citas',key,'Reserva cancelada');});res.json({reservation:find((await repo.bookings()).reservations,key)});});



// =====================================================
// OPORTUNIDADES DISPONIBLES PARA EL CIERRE COMERCIAL
// =====================================================

get('/sale-opportunities','sales:create',listSaleOpportunities);
post('/sales','sales:create',registerCommercialSale);

post('/clients','clients:write',async(req,res)=>{const b=req.body,e=email(b.email),n=text(b.name,150),p=text(b.phone,40);if(!n||!validEmail(e)||!p)throw fail(400,'Nombre, correo y teléfono obligatorios');const key=await tx(async db=>{const x=await one(db,`INSERT INTO usuarios(rol_id,nombre_completo,correo_electronico,telefono_whatsapp,cedula_rnc,password_hash,activo,contacto_crm) SELECT id_rol,$1,$2,$3,$4,crypt(encode(gen_random_bytes(32),'hex'),gen_salt('bf',12)),false,true FROM roles WHERE codigo='CLIENTE_VIP' RETURNING id_usuario`,[n,e,p,text(b.documentId,20)||null]);await db.query('INSERT INTO perfiles_crm(usuario_id,ciudad,segmento,notas,asesor_id,contacto_preferido) VALUES($1,$2,$3,$4,$5,$6)',[x.id_usuario,text(b.city)||'Santo Domingo',text(b.segment)||'Particular',text(b.notes),req.user.id,text(b.preferredContact)||null]);await repo.audit(db,req.user.id,'clientes',x.id_usuario,'Contacto CRM creado','INSERT');return x.id_usuario;});res.status(201).json({client:find((await scoped(pool,req.user)).clients,key)});});
patch('/clients/:id','clients:write',async(req,res)=>{const key=id(req.params.id),b=req.body;await tx(async db=>{await claimClient(db,req.user,key);await db.query('UPDATE usuarios SET nombre_completo=coalesce($2,nombre_completo),telefono_whatsapp=coalesce($3,telefono_whatsapp),cedula_rnc=CASE WHEN $4::boolean THEN $5 ELSE cedula_rnc END WHERE id_usuario=$1',[key,text(b.name,150)||null,text(b.phone,40)||null,b.documentId!==undefined,text(b.documentId,20)||null]);await db.query('UPDATE perfiles_crm SET ciudad=coalesce($2,ciudad),segmento=coalesce($3,segmento),notas=coalesce($4,notas),contacto_preferido=coalesce($5,contacto_preferido) WHERE usuario_id=$1',[key,b.city===undefined?null:text(b.city),b.segment===undefined?null:text(b.segment),b.notes===undefined?null:text(b.notes),b.preferredContact===undefined?null:text(b.preferredContact)]);await repo.audit(db,req.user.id,'clientes',key,'Cliente actualizado');});res.json({client:find((await scoped(pool,req.user)).clients,key)});});
post('/clients/:id/notes','clients:write',async(req,res)=>{const key=id(req.params.id),b=req.body,n=text(b.text);if(n.length<2)throw fail(400,'Escriba la nota');await tx(async db=>{await claimClient(db,req.user,key,null,true);await db.query('INSERT INTO notas_cliente_crm(usuario_id,autor_id,texto,vencimiento) VALUES($1,$2,$3,$4)',[key,req.user.id,n,b.kind==='followup'?(b.dueAt?date(b.dueAt):new Date().toISOString()):null]);});res.status(201).json({client:find((await scoped(pool,req.user)).clients,key)});});
patch('/clients/:id/followups/:fid','clients:write',async(req,res)=>{const key=id(req.params.id);await tx(async db=>{await claimClient(db,req.user,key,null,true);const x=await one(db,'UPDATE notas_cliente_crm SET completado_en=CASE WHEN coalesce($4::boolean,completado_en IS NULL) THEN now() ELSE NULL END WHERE id=$1 AND usuario_id=$2 AND coalesce(responsable_id,autor_id)=$3 AND vencimiento IS NOT NULL RETURNING id',[id(req.params.fid),key,req.user.id,typeof req.body.done==='boolean'?req.body.done:null]);if(!x)throw fail(404,'Seguimiento no encontrado');});res.json({client:find((await scoped(pool,req.user)).clients,key)});});
patch('/inquiries/:id','inquiries:write',async(req,res)=>{const key=id(req.params.id),b=req.body;const states={'Nueva':'PENDIENTE','En Seguimiento':'EN_REVISION','Cotización Enviada':'CONTACTADO','Cerrada / Convertida':'CERRADA','Descartada':'CANCELADA'};if(b.status&&!states[b.status])throw fail(400,'Estado inválido');await tx(async db=>{const old=await one(db,'SELECT usuario_id,asesor_asignado_id FROM solicitudes_contacto WHERE id_solicitud=$1',[key]);if(!old||old.asesor_asignado_id&&old.asesor_asignado_id!==req.user.id)throw fail(403,'Consulta no autorizada');await claimClient(db,req.user,old.usuario_id);const x=await one(db,'UPDATE solicitudes_contacto SET asesor_asignado_id=$2,estado=coalesce($3::enum_estado_solicitud,estado) WHERE id_solicitud=$1 AND (asesor_asignado_id IS NULL OR asesor_asignado_id=$2) RETURNING id_solicitud',[key,req.user.id,states[b.status]||null]);if(!x)throw fail(409,'Consulta asignada a otro asesor');if(text(b.noteText))await db.query('INSERT INTO notas_contacto(solicitud_id,autor_id,texto) VALUES($1,$2,$3)',[key,req.user.id,text(b.noteText)]);if(b.followUpAt)await db.query('INSERT INTO notas_cliente_crm(usuario_id,autor_id,texto,vencimiento) VALUES($1,$2,$3,$4)',[old.usuario_id,req.user.id,text(b.noteText)||'Seguimiento de consulta',date(b.followUpAt)]);await repo.audit(db,req.user.id,'solicitudes_contacto',key,'Consulta actualizada');});res.json({inquiry:{...find((await scoped(pool,req.user)).inquiries,key),isMine:true,isUnassigned:false}});});
post('/financing/simulate','financing:write',async(req,res)=>{const b = req.body;
if (!b.vehicleId) {
    throw fail(400, 'Debes seleccionar un vehículo del inventario.');
}



const key = id(b.vehicleId);

const out = await tx(async db => {

    const clientId = b.clientId
        ? id(b.clientId)
        : null;

    if (clientId) {
        await claimClient(db, req.user, clientId, key);
    }

   const prices = await commercialPrices(db, [key]);

const v = prices.get(key);

if (!v) {
    throw fail(404, 'Vehículo no encontrado');
}

// Determinar el precio comercial vigente.

const commercialPrice = Number(v.precio_comercial_rd);
const inventoryPrice = Number(v.precio_rd);

let financingPrice = commercialPrice;

let priceSource =
    commercialPrice < inventoryPrice
        ? `Promoción: ${v.promocion_nombre || 'Activa'}`
        : 'Precio comercial vigente';

// Identificar la oportunidad comercial.

const selectedOpportunityId = b.opportunityId
    ? id(b.opportunityId)
    : null;

if (b.save && clientId && !selectedOpportunityId) {
    throw fail(
        400,
        'Debes seleccionar una oportunidad comercial.'
    );
}

if (!['DISPONIBLE', 'RESERVADO'].includes(
    v.estado_inventario
)) {
    throw fail(400, 'Vehículo no disponible.');
}

// Validar la oportunidad y su cotización.

if (selectedOpportunityId) {

    if (!clientId) {
        throw fail(400, 'Debes seleccionar un cliente.');
    }

    const opportunity = await one(db, `
        SELECT
            o.id,
            o.cotizacion_id,
            o.reserva_id,

            c.id AS cotizacion_encontrada,
            c.numero AS numero_cotizacion,
            c.estado AS estado_cotizacion,
            c.vence_en > now() AS cotizacion_vigente,
            c.venta_id AS venta_cotizacion,
            c.reserva_id AS reserva_cotizacion,

            c.datos->>'total' AS total_cotizacion,
            c.datos->>'cambio' AS cambio_cotizacion,
            c.datos->>'credito' AS credito_cotizacion,
            c.datos->>'separacion' AS separacion_cotizacion

        FROM public.oportunidades_comerciales o

        LEFT JOIN public.cotizaciones c
            ON c.id = o.cotizacion_id
            AND c.cliente_id = o.cliente_id
            AND c.vehiculo_id = o.vehiculo_id
            AND c.asesor_id = o.asesor_id

        WHERE o.id = $1
            AND o.cliente_id = $2
            AND o.vehiculo_id = $3
            AND o.asesor_id = $4
            AND o.etapa BETWEEN 1 AND 7
            AND o.motivo_perdida IS NULL
            AND o.venta_id IS NULL

    `, [
        selectedOpportunityId,
        clientId,
        key,
        req.user.id
    ]);

    if (!opportunity) {
        throw fail(
            400,
            'La oportunidad comercial no es válida.'
        );
    }

    if (
        v.estado_inventario === 'RESERVADO' &&
        !opportunity.reserva_id
    ) {
        throw fail(
            400,
            'La oportunidad requiere una reserva vinculada.'
        );
    }

    if (opportunity.cotizacion_id) {

        if (
            !opportunity.cotizacion_encontrada ||
            opportunity.venta_cotizacion ||
            !['Aceptada', 'Convertida'].includes(
                opportunity.estado_cotizacion
            ) ||
            !opportunity.cotizacion_vigente
        ) {
            throw fail(
                409,
                'La cotización vinculada no está aceptada o vigente.'
            );
        }

        if (
            (
                opportunity.reserva_cotizacion &&
                opportunity.reserva_cotizacion !==
                opportunity.reserva_id
            ) ||
            (
                opportunity.estado_cotizacion === 'Convertida' &&
                !opportunity.reserva_cotizacion
            )
        ) {
            throw fail(
                409,
                'La reserva no coincide con la cotización.'
            );
        }

        if (
            Number(opportunity.credito_cotizacion || 0) > 0 ||
            Number(opportunity.separacion_cotizacion || 0) > 0
        ) {
            throw fail(
                400,
                'La cotización requiere una evaluación financiera específica.'
            );
        }

        const total = Number(
            opportunity.total_cotizacion
        );

        const exchangeRate = Number(
            opportunity.cambio_cotizacion
        );

        if (
            !Number.isFinite(total) ||
            total <= 0 ||
            !Number.isFinite(exchangeRate) ||
            exchangeRate <= 0
        ) {
            throw fail(
                400,
                'El precio acordado no es válido.'
            );
        }

        financingPrice = Math.round(
            total * exchangeRate * 100
        ) / 100;

        priceSource =
            `Cotización COT-${opportunity.numero_cotizacion}`;
    }

} else if (v.estado_inventario === 'RESERVADO') {

    throw fail(
        400,
        'El vehículo reservado requiere una oportunidad comercial.'
    );

}

// Validar el precio definitivo.

if (
    !Number.isFinite(financingPrice) ||
    financingPrice <= 0
) {
    throw fail(
        400,
        'El precio financiero no es válido.'
    );
}

// Calcular la entrada utilizando el precio definitivo.

const down = b.downPayment !== undefined
    ? amount(b.downPayment)
    : b.downPaymentPct !== undefined
        ? Math.round(
            financingPrice * amount(b.downPaymentPct)
        ) / 100
        : null;

// Validar el plazo.

const term = Number(b.months);

if (
    !Number.isInteger(term) ||
    term < 1 ||
    term > 120
) {
    throw fail(400, 'Plazo inválido');
}

// Ejecutar la nueva función financiera.

const f = await one(db, `
    SELECT *
    FROM public.fn_calcular_financiamiento_por_precio(
        $1::numeric,
        $2::numeric,
        $3::smallint
    )
`, [
    financingPrice,
    down,
    term
]);

if (!f) {
    throw fail(
        500,
        'No se pudo calcular el financiamiento.'
    );
}

    const rate = await one(db, `
        SELECT tasa_respecto_rd
        FROM monedas
        WHERE codigo = 'USD'
        AND activa
    `);

    const usd = Number(
        rate?.tasa_respecto_rd || 0
    );

    if (
    b.save &&
    b.vehiclePrice !== undefined &&
    Math.round(Number(b.vehiclePrice) * 100) !==
    Math.round(Number(f.precio_rd) * 100)
) {

    throw fail(
        409,
        'El precio comercial cambió. Actualiza el simulador antes de guardar.'
    );

}

if (
    b.save &&
    b.annualRatePct !== undefined &&
    Math.round(Number(b.annualRatePct) * 100) !==
    Math.round(Number(f.tasa_anual_aplicada) * 100)
) {

    throw fail(
        409,
        'La tasa financiera cambió. Actualiza el simulador.'
    );

}

const quoteRd = {
    priceSource,
    vehiclePrice: Number(f.precio_rd),
    downPayment: Number(f.entrada_inicial_rd),
    downPaymentPct: Number(f.porcentaje_inicial),
    loanAmount: Number(f.monto_financiar_rd),
    months: Number(f.plazo_meses),
    annualRatePct: Number(f.tasa_anual_aplicada),
    estimatedMonthly: Number(f.cuota_mensual_rd)
};

quoteRd.totalInterest = Math.max(
    0,
    quoteRd.estimatedMonthly * term
    - quoteRd.loanAmount
);

quoteRd.totalOperationCost =
    quoteRd.downPayment
    + quoteRd.estimatedMonthly * term;

let simulation = null;

if (b.save) {

    // Validar la oportunidad comercial.

    const opportunityId = b.opportunityId
        ? id(b.opportunityId)
        : null;

    if (clientId && !opportunityId) {
        throw fail(
            400,
            'Debes seleccionar una oportunidad comercial.'
        );
    }

        if (opportunityId) {

            if (!clientId) {
                throw fail(
                    400,
                    'Debes seleccionar un cliente.'
                );
            }

            const opportunity = await one(db, `
                SELECT id
                FROM public.oportunidades_comerciales
                WHERE id = $1
                AND cliente_id = $2
                AND vehiculo_id = $3
                AND asesor_id = $4
AND etapa BETWEEN 1 AND 7
AND motivo_perdida IS NULL
            `, [
                opportunityId,
                clientId,
                key,
                req.user.id
            ]);

            if (!opportunity) {
                throw fail(
                    400,
                    'La oportunidad no corresponde al cliente, vehículo o asesor.'
                );
            }
        }

        // Obtener el plazo financiero.

        const plan = await one(db, `
            SELECT p.id_plazo
            FROM planes_financiamiento_plazos p

            JOIN parametros_financiamiento c
                ON c.id_config = p.config_id

            WHERE p.plazo_meses = $1
            AND p.activo

            AND c.id_config = (
                SELECT id_config
                FROM parametros_financiamiento
                WHERE activo
                AND moneda_codigo = 'RD'
                ORDER BY id_config
                LIMIT 1
            )
        `, [term]);

        if (!plan) {
            throw fail(
                400,
                'Plazo no disponible'
            );
        }

        // Registrar la simulación financiera.

        const x = await one(db, `

            INSERT INTO public.simulaciones_financiamiento (
                vehiculo_id,
                usuario_id,
                plazo_id,
                precio_snapshot_rd,
                entrada_inicial_rd,
                tasa_anual_aplicada,
                cuota_mensual_calc_rd,
                asesor_id,
                estado_gestion,
                banco,
                notas,
                oportunidad_id
            )

            VALUES (
                $1, $2, $3, $4,
                $5, $6, $7, $8,

                CASE
                    WHEN $2::uuid IS NULL
                        THEN 'Simulación Pública'
                    ELSE 'En Evaluación Bancaria'
                END,

                $9, $10, $11
            )

            RETURNING id_simulacion

        `, [
            key,
            clientId,
            plan.id_plazo,
            quoteRd.vehiclePrice,
            quoteRd.downPayment,
            quoteRd.annualRatePct,
            quoteRd.estimatedMonthly,
            req.user.id,
            text(b.bankPartner),
            text(b.notes),
            opportunityId
        ]);

        simulation = find(
            await repo.financing(db),
            x.id_simulacion
        );
    }

    return {

        quoteRd,

        quoteUsd: usd > 0
            ? Object.fromEntries(
                [
                    'vehiclePrice',
                    'downPayment',
                    'loanAmount',
                    'estimatedMonthly',
                    'totalInterest',
                    'totalOperationCost'
                ].map(k => [
                    k,
                    Math.round(quoteRd[k] / usd)
                ])
            )
            : null,

        usdExchangeRate: usd,

        simulation,

        isReferenceOnly: true
    };

});

res.status(b.save ? 201 : 200).json(out);

});





patch('/financing/:id','financing:write',async(req,res)=>{
 const key=id(req.params.id);
 await updateFinancingCase(req.user,key,req.body);
 res.json({item:find((await scoped(pool,req.user)).financing,key)});
});
get('/profile','employee:profile:self',async(req,res)=>res.json({profile:{...sanitizeUser(req.user),branchName:formatBranchLabel(req.user.sedeId)}}));
patch('/profile','employee:profile:self',async(req,res)=>{const b=req.body;if(['role','roleCode','permissions','privilegeLevel','sedeId','active','isStaff','id'].some(k=>k in b))throw fail(403,'Campo restringido');if(b.themePreference!==undefined&&!['light','dark'].includes(b.themePreference))throw fail(400,'Tema inválido');await tx(async db=>{await db.query('UPDATE usuarios SET nombre_completo=coalesce($2,nombre_completo),telefono_whatsapp=coalesce($3,telefono_whatsapp),titulo_cargo=coalesce($4,titulo_cargo) WHERE id_usuario=$1',[req.user.id,text(b.name,150)||null,text(b.phone,40)||null,text(b.title,100)||null]);if(b.themePreference)await db.query('CALL sp_actualizar_preferencia_tema($1::uuid,$2::enum_tema_visual,NULL)',[req.user.id,b.themePreference]);});const u=await userById(pool,req.user.id);res.json({profile:{...sanitizeUser(u),branchName:formatBranchLabel(u.sedeId)}});});
post('/profile/password','employee:profile:self',changePassword);
async function notifications(req){const uid=req.user.id;const rows=(await pool.query(`SELECT n.id,n.tipo AS type,n.prioridad AS priority,n.titulo AS title,n.mensaje AS message,n.modulo AS module,n.entidad_id AS "entityId",coalesce(s.leida,false) AS read,n.created_at AS at FROM notificaciones n LEFT JOIN notificaciones_usuario s ON s.notificacion_id=n.id AND s.usuario_id=$1 WHERE NOT coalesce(s.archivada,false) AND (n.destinatario_id=$1 OR (n.destinatario_id IS NULL AND ((n.modulo='consultas' AND EXISTS(SELECT 1 FROM solicitudes_contacto x WHERE x.id_solicitud::text=n.entidad_id AND (x.asesor_asignado_id=$1 OR (x.asesor_asignado_id IS NULL AND NOT EXISTS(SELECT 1 FROM perfiles_crm p WHERE p.usuario_id=x.usuario_id AND p.asesor_id IS NOT NULL AND p.asesor_id<>$1))))) OR (n.modulo IN ('citas','reservas') AND EXISTS(SELECT 1 FROM reservas_citas x WHERE x.id_reserva::text=n.entidad_id AND x.asesor_id=$1)) OR (n.modulo='autorizaciones' AND EXISTS(SELECT 1 FROM autorizaciones_comerciales x WHERE x.id::text=n.entidad_id AND x.solicitante_id=$1)) OR (n.modulo='transferencias' AND EXISTS(SELECT 1 FROM transferencias_expedientes x WHERE x.id::text=n.entidad_id AND (x.origen_id=$1 OR (x.destino_id=$1 AND x.estado='Aprobada')))) OR (n.modulo='ventas' AND EXISTS(SELECT 1 FROM ventas x WHERE x.id_venta::text=n.entidad_id AND x.asesor_id=$1))))) ORDER BY n.created_at DESC LIMIT 100`,[uid])).rows;return {items:rows,count:rows.filter(x=>!x.read).length,unreadCount:rows.filter(x=>!x.read).length,totalCount:rows.length,serverTime:new Date().toISOString()};}
router.get('/notifications',a(async(req,res)=>res.json(await notifications(req))));
router.get('/notifications/stream',a(async(req,res)=>{res.set({'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});res.flushHeaders();let busy=false;const send=async()=>{if(busy)return;busy=true;try{const valid=await one(pool,"SELECT 1 FROM sesiones_usuario s JOIN usuarios u ON u.id_usuario=s.usuario_id JOIN roles r ON r.id_rol=u.rol_id WHERE s.access_token_hash=encode(digest($1,'sha256'),'hex') AND NOT s.revocada AND s.expira_en>now() AND u.activo AND r.codigo IN ('ADMIN','ASESOR_CONCIERGE')",[req.accessToken]);if(!valid){res.end();return;}res.write('event: snapshot\ndata: '+JSON.stringify(await notifications(req))+'\n\n');}catch{res.end();}finally{busy=false;}};const timer=setInterval(send,15000);res.on('close',()=>clearInterval(timer));await send();}));
async function mark(req,res,archive=false,all=false){const visible=(await notifications(req)).items;const ids=all?visible.map(x=>x.id):visible.filter(x=>x.id===req.params.id).map(x=>x.id);if(!all&&!ids.length)throw fail(404,'Notificación no encontrada');for(const k of ids)await pool.query(`INSERT INTO notificaciones_usuario(notificacion_id,usuario_id,${archive?'archivada':'leida'}) VALUES($1,$2,true) ON CONFLICT(notificacion_id,usuario_id) DO UPDATE SET ${archive?'archivada':'leida'}=true`,[k,req.user.id]);res.json(await notifications(req));}
router.patch('/notifications/:id/read',a((q,s)=>mark(q,s)));router.post('/notifications/read-all',a((q,s)=>mark(q,s,false,true)));router.delete('/notifications/:id',a((q,s)=>mark(q,s,true)));
return router;}
