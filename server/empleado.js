/**
 * AURA MOTORS — EMPLOYEE WORKSPACE API ROUTER (/api/empleado/*)
 * Espacio de trabajo comercial independiente para ASESOR_CONCIERGE
 * con aislamiento estricto respecto a /api/admin/*, validación RBAC y ownership por asesor.
 */
import express from 'express';
import {
  verifyPassword,
  hashPassword,
  signSessionToken,
  setSessionCookie,
  sanitizeUser,
  hasPermission,
  normalizeRoleCode,
  validatePasswordPolicy,
  validatePhoneNumber,
  validateDocumentId,
  ROLES_CATALOG
} from './auth.js';
import { loadDb, saveDb, appendAudit, generateId } from './store.js';
import { validateAppointmentUpdateOrCreate } from './repositories/operations.js';
import {
  OPPORTUNITY_STAGES,
  buildSanitizedShowroomCatalog,
  createOpportunityRecord
} from './repositories/studio-crm.js';
import { calculateMonthlyFinancing, normalizeAppointmentType } from './services/util.js';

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
  return SEDE_LABELS[String(sedeId || 'santo-domingo').toLowerCase()] || 'Santo Domingo · Atelier Piantini';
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
  return normalizeRoleCode(user?.role) === 'ADMIN';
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
  if (!client.ownerAdvisorId) return true;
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

export function createEmpleadoRouter(shared = {}) {
  const {
    sseClients,
    emitNotification,
    emitSync,
    buildPermissionDeniedPayload,
    normalizeEmail,
    formatPriceRd
  } = shared;

  const router = express.Router();

  function requireEmployeeWorkspace(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ error: 'Sesión requerida o expirada. Inicie sesión en Employee Workspace.' });
    }
    const role = normalizeRoleCode(req.user.role);
    const allowedRole = role === 'ASESOR_CONCIERGE' || role === 'ADMIN';
    if (!allowedRole || !hasPermission(req.user, 'employee:workspace')) {
      return res.status(403).json(
        buildPermissionDeniedPayload(
          req.user,
          'employee:workspace',
          'Acceder al Employee Workspace comercial'
        )
      );
    }
    next();
  }

  function requireEmpPerm(perm, actionLabel) {
    return (req, res, next) => {
      if (!req.user) {
        return res.status(401).json({ error: 'Autenticación requerida.' });
      }
      if (!hasPermission(req.user, perm)) {
        return res.status(403).json(buildPermissionDeniedPayload(req.user, perm, actionLabel || perm));
      }
      next();
    };
  }

  router.use(requireEmployeeWorkspace);

  // =========================================================================
  // 1. INICIO / DASHBOARD OPERATIVO DEL EMPLEADO
  // =========================================================================
  router.get('/dashboard', requireEmpPerm('dashboard:read', 'Ver resumen operativo de empleado'), (req, res) => {
    const db = loadDb();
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
      referenceRate: db.settings?.referenceInterestRate || 8.9
    });
  });

  // =========================================================================
  // 2. INVENTARIO COMERCIAL (ESTRICTAMENTE SOLO LECTURA PARA EMPLEADOS)
  // =========================================================================
  router.get('/vehicles', requireEmpPerm('vehicles:read', 'Consultar inventario comercial'), (req, res) => {
    const db = loadDb();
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
        createdAt: v.createdAt || null,
        updatedAt: v.updatedAt,
        isRecent: Boolean(v.createdAt && (Date.now() - Date.parse(v.createdAt)) <= 7 * 24 * 60 * 60 * 1000),
        activeReservation: activeRes
          ? {
              code: activeRes.code,
              expiresAt: activeRes.expiresAt,
              isMine: activeRes.advisorId === req.user.id,
              advisorName: activeRes.advisorName || 'Asesor Atelier'
            }
          : null
      };
    }).sort((a, b) => (Date.parse(b.createdAt || 0) || 0) - (Date.parse(a.createdAt || 0) || 0));

    return res.json({
      vehicles,
      readOnly: !hasPermission(req.user, 'vehicles:update'),
      referenceRate: db.settings?.referenceInterestRate || 8.9
    });
  });

  router.get('/vehicles/:id', requireEmpPerm('vehicles:read', 'Consultar detalle de vehículo'), (req, res) => {
    const db = loadDb();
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
      referenceRate: db.settings?.referenceInterestRate || 8.9
    });
  });

  // Bloqueo explícito de mutaciones sobre inventario desde Employee Workspace
  router.all(['/vehicles', '/vehicles/*'], (req, res) => {
    return res.status(403).json(
      buildPermissionDeniedPayload(
        req.user,
        'vehicles:update',
        'Crear, editar, ocultar o eliminar vehículos del inventario'
      )
    );
  });

  // =========================================================================
  // 3. CLIENTES (CRM + EXPEDIENTE ESTILO ATTIO RECORD DETAIL)
  // =========================================================================
  router.get('/clients', requireEmpPerm('clients:read', 'Consultar cartera CRM de clientes'), (req, res) => {
    const db = loadDb();
    const clients = db.clients
      .filter((c) => isClientAccessibleToAdvisor(db, c, req.user, normalizeEmail))
      .map((c) => sanitizeClientForEmployee(db, c, req.user, normalizeEmail))
      .sort((a, b) => new Date(b.lastInteractionAt || b.createdAt) - new Date(a.lastInteractionAt || a.createdAt));

    return res.json({ clients });
  });

  router.get('/clients/:id', requireEmpPerm('clients:read', 'Ver expediente detallado de cliente'), (req, res) => {
    const db = loadDb();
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
  });

  router.post('/clients', requireEmpPerm('clients:write', 'Registrar nuevo cliente comercial'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const email = normalizeEmail(b.email);
    const phone = String(b.phone || '').trim();

    if (name.length < 3 || !/[a-zA-ZÀ-ÿ]{2,}/.test(name)) {
      return res.status(400).json({ error: 'El nombre del cliente debe tener al menos 3 caracteres alfabéticos.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email)) {
      return res.status(400).json({ error: 'Ingrese un correo electrónico válido.' });
    }
    const phoneCheck = validatePhoneNumber(phone);
    if (!phoneCheck.valid) {
      return res.status(400).json({ error: phoneCheck.error });
    }
    const docCheck = validateDocumentId(b.documentId);
    if (!docCheck.valid) {
      return res.status(400).json({ error: docCheck.error });
    }
    if (db.clients.some((c) => normalizeEmail(c.email) === email)) {
      return res.status(409).json({ error: 'Ya existe un cliente registrado con ese correo electrónico.' });
    }

    const now = new Date().toISOString();
    const client = {
      id: generateId('cli'),
      userId: null,
      ownerAdvisorId: req.user.id,
      ownerAdvisorName: req.user.name,
      createdByEmployeeId: req.user.id,
      name,
      email,
      phone,
      documentId: String(b.documentId || '').trim(),
      city: String(b.city || 'Santo Domingo').trim(),
      segment: String(b.segment || 'Particular').trim(),
      preferredContact: String(b.preferredContact || 'WhatsApp / Llamada').trim(),
      notes: String(b.notes || '').trim(),
      commercialNotes: [],
      followUps: [],
      createdAt: now,
      updatedAt: now
    };
    db.clients.unshift(client);
    appendAudit(db, req.user, 'CREATE', 'cliente', client.id, `Asesor ${req.user.name} registró cliente ${client.name}.`);
    await saveDb();

    return res.status(201).json({ client: sanitizeClientForEmployee(db, client, req.user, normalizeEmail) });
  });

  router.patch('/clients/:id', requireEmpPerm('clients:write', 'Actualizar ficha de cliente'), async (req, res) => {
    const db = loadDb();
    const client = db.clients.find((c) => c.id === req.params.id);
    if (!client) return res.status(404).json({ error: 'Cliente no encontrado.' });

    if (client.ownerAdvisorId && client.ownerAdvisorId !== req.user.id && !isAdminUser(req.user)) {
      return res.status(403).json(
        buildPermissionDeniedPayload(req.user, 'clients:write', 'Modificar cliente asignado a otro asesor')
      );
    }

    const b = req.body || {};
    if (b.name !== undefined && (String(b.name).trim().length < 3 || !/[a-zA-ZÀ-ÿ]{2,}/.test(String(b.name)))) {
      return res.status(400).json({ error: 'El nombre del cliente debe tener al menos 3 caracteres alfabéticos.' });
    }
    if (b.phone !== undefined) {
      const phoneCheck = validatePhoneNumber(b.phone);
      if (!phoneCheck.valid) {
        return res.status(400).json({ error: phoneCheck.error });
      }
    }
    if (b.documentId !== undefined) {
      const docCheck = validateDocumentId(b.documentId);
      if (!docCheck.valid) {
        return res.status(400).json({ error: docCheck.error });
      }
    }
    Object.assign(client, {
      name: b.name ? String(b.name).trim() : client.name,
      phone: b.phone ? String(b.phone).trim() : client.phone,
      city: b.city !== undefined ? String(b.city).trim() : client.city,
      segment: b.segment !== undefined ? String(b.segment).trim() : client.segment,
      preferredContact: b.preferredContact !== undefined ? String(b.preferredContact).trim() : (client.preferredContact || 'WhatsApp / Llamada'),
      notes: b.notes !== undefined ? String(b.notes).trim() : client.notes,
      updatedAt: new Date().toISOString()
    });
    if (b.documentId !== undefined && (!client.documentId || client.ownerAdvisorId === req.user.id || isAdminUser(req.user))) {
      client.documentId = String(b.documentId).trim();
    }
    if (!client.ownerAdvisorId) {
      client.ownerAdvisorId = req.user.id;
      client.ownerAdvisorName = req.user.name;
    }

    appendAudit(db, req.user, 'UPDATE', 'cliente', client.id, `Asesor ${req.user.name} actualizó ficha de ${client.name}.`);
    await saveDb();

    return res.json({ client: sanitizeClientForEmployee(db, client, req.user, normalizeEmail) });
  });

  router.post('/clients/:id/notes', requireEmpPerm('clients:write', 'Registrar nota o seguimiento de cliente'), async (req, res) => {
    const db = loadDb();
    const client = db.clients.find((c) => c.id === req.params.id);
    if (!client) return res.status(404).json({ error: 'Cliente no encontrado.' });
    if (!isClientAccessibleToAdvisor(db, client, req.user, normalizeEmail)) {
      return res.status(403).json(
        buildPermissionDeniedPayload(req.user, 'clients:write', 'Agregar notas a cliente privado de otro asesor')
      );
    }

    const kind = req.body?.kind === 'followup' ? 'followup' : 'note';
    const text = String(req.body?.text || '').trim();
    const dueAt = req.body?.dueAt ? new Date(req.body.dueAt).toISOString() : null;

    if (text.length < 2) {
      return res.status(400).json({ error: 'Escriba el contenido de la nota o seguimiento.' });
    }

    const now = new Date().toISOString();
    if (kind === 'followup') {
      if (!Array.isArray(client.followUps)) client.followUps = [];
      client.followUps.unshift({
        id: generateId('fu'),
        text,
        dueAt: dueAt || now,
        done: false,
        authorId: req.user.id,
        author: req.user.name,
        at: now
      });
    } else {
      if (!Array.isArray(client.commercialNotes)) client.commercialNotes = [];
      client.commercialNotes.unshift({
        id: generateId('not'),
        text,
        authorId: req.user.id,
        author: req.user.name,
        at: now
      });
    }

    client.updatedAt = now;
    if (!client.ownerAdvisorId) {
      client.ownerAdvisorId = req.user.id;
      client.ownerAdvisorName = req.user.name;
    }

    appendAudit(db, req.user, 'NOTE', 'cliente', client.id, `${req.user.name} registró ${kind === 'followup' ? 'seguimiento' : 'nota'} para ${client.name}.`);
    await saveDb();

    return res.status(201).json({ client: sanitizeClientForEmployee(db, client, req.user, normalizeEmail) });
  });

  router.patch('/clients/:id/followups/:fid', requireEmpPerm('clients:write', 'Actualizar seguimiento de cliente'), async (req, res) => {
    const db = loadDb();
    const client = db.clients.find((c) => c.id === req.params.id);
    if (!client) return res.status(404).json({ error: 'Cliente no encontrado.' });
    if (!isClientAccessibleToAdvisor(db, client, req.user, normalizeEmail)) {
      return res.status(403).json(buildPermissionDeniedPayload(req.user, 'clients:write', 'Actualizar seguimiento ajeno'));
    }
    const fu = (client.followUps || []).find((f) => f.id === req.params.fid);
    if (!fu) return res.status(404).json({ error: 'Seguimiento no encontrado.' });

    fu.done = req.body?.done !== undefined ? Boolean(req.body.done) : !fu.done;
    fu.completedAt = fu.done ? new Date().toISOString() : null;
    client.updatedAt = new Date().toISOString();
    await saveDb();

    return res.json({ client: sanitizeClientForEmployee(db, client, req.user, normalizeEmail) });
  });

  // =========================================================================
  // 4. CONSULTAS COMERCIALES (INBOX + PIPELINE)
  // =========================================================================
  router.get('/inquiries', requireEmpPerm('inquiries:read', 'Consultar leads y consultas comerciales'), (req, res) => {
    const db = loadDb();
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
  });

  router.get('/inquiries/:id', requireEmpPerm('inquiries:read', 'Consultar detalle de consulta'), (req, res) => {
    const db = loadDb();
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
  });

  router.patch('/inquiries/:id', requireEmpPerm('inquiries:write', 'Gestionar y responder consulta comercial'), async (req, res) => {
    const db = loadDb();
    const inq = db.inquiries.find((i) => i.id === req.params.id);
    if (!inq) return res.status(404).json({ error: 'Consulta no encontrada.' });

    if (inq.assignedTo && inq.assignedTo !== req.user.id && !isAdminUser(req.user)) {
      return res.status(403).json(
        buildPermissionDeniedPayload(req.user, 'inquiries:write', 'Modificar una consulta asignada a otro asesor')
      );
    }

    const { claim, action, status, noteText, followUpAt } = req.body || {};

    if (claim === true || action === 'claim') {
      inq.assignedTo = req.user.id;
      inq.assignedName = req.user.name;
      if (inq.status === 'Nueva' && !status) {
        inq.status = 'En Seguimiento';
      }
    }

    if (status) {
      if (!VALID_INQUIRY_STATUSES.includes(status)) {
        return res.status(400).json({ error: 'Estado de consulta no válido.' });
      }
      inq.status = status;
      if (!inq.assignedTo) {
        inq.assignedTo = req.user.id;
        inq.assignedName = req.user.name;
      }
    }

    if (followUpAt !== undefined) {
      inq.followUpAt = followUpAt ? new Date(followUpAt).toISOString() : null;
    }

    if (noteText && String(noteText).trim()) {
      inq.notes = Array.isArray(inq.notes) ? inq.notes : [];
      inq.notes.unshift({
        author: req.user.name,
        authorId: req.user.id,
        text: String(noteText).trim(),
        at: new Date().toISOString()
      });
      if (!inq.assignedTo) {
        inq.assignedTo = req.user.id;
        inq.assignedName = req.user.name;
      }
    }

    inq.updatedAt = new Date().toISOString();

    appendAudit(db, req.user, 'UPDATE', 'consulta', inq.id, `Asesor ${req.user.name} actualizó consulta ${inq.code} (${inq.status}).`);
    emitNotification(db, {
      type: 'inquiry',
      priority: 'normal',
      title: `Consulta actualizada · ${inq.code}`,
      message: `${inq.clientName} · Estado: ${inq.status} (${req.user.name})`,
      module: 'consultas',
      entityId: inq.id
    });
    await saveDb();

    return res.json({
      inquiry: {
        ...inq,
        isMine: inq.assignedTo === req.user.id,
        isUnassigned: !inq.assignedTo
      }
    });
  });

  // =========================================================================
  // 5. AGENDA COMERCIAL (CITAS, TEST DRIVES, ENTREGAS, SEGUIMIENTOS)
  // =========================================================================
  router.get('/appointments', requireEmpPerm('appointments:read', 'Consultar agenda comercial'), (req, res) => {
    const db = loadDb();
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
  });

  router.post('/appointments', requireEmpPerm('appointments:write', 'Agendar cita o prueba de manejo'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const client = db.clients.find((c) => c.id === b.clientId);
    const vehicle = db.vehicles.find((v) => v.id === b.vehicleId);

    if (!client || !vehicle) {
      return res.status(400).json({ error: 'Cliente y vehículo válidos son obligatorios.' });
    }
    if (!isClientAccessibleToAdvisor(db, client, req.user, normalizeEmail)) {
      return res.status(403).json(buildPermissionDeniedPayload(req.user, 'appointments:write', 'Agendar cita para cliente de otro asesor'));
    }
    if (vehicle.status === 'Vendido') {
      return res.status(409).json({ error: 'No se pueden agendar citas sobre un vehículo ya vendido.' });
    }

    const validation = validateAppointmentUpdateOrCreate(db, b, { isCreate: true });
    if (validation.error) {
      return res.status(validation.status || 400).json({ error: validation.error });
    }

    const reqTime = new Date(validation.scheduledAt).getTime();
    const advisorConflict = db.appointments.find((a) => {
      if (a.status === 'Cancelada' || a.status === 'Completada') return false;
      return a.advisorId === req.user.id && Math.abs(new Date(a.scheduledAt).getTime() - reqTime) < 30 * 60 * 1000;
    });
    if (advisorConflict) {
      return res.status(409).json({
        error: `Conflicto de agenda personal: ya tienes la cita ${advisorConflict.code} en ese horario.`
      });
    }

    const appointment = {
      id: generateId('cit'),
      code: `CIT-2026-${String(20 + db.appointments.length + 1).padStart(3, '0')}`,
      clientId: client.id,
      clientName: client.name,
      clientPhone: client.phone,
      vehicleId: vehicle.id,
      vehicleTitle: vehicle.title,
      advisorId: req.user.id,
      advisorName: req.user.name,
      showroom: String(b.showroom || `Atelier ${vehicle.location}`).trim(),
      scheduledAt: validation.scheduledAt,
      type: validation.type,
      typeCode: validation.typeCode,
      driverLicense: String(b.driverLicense || '').trim(),
      status: 'Programada',
      notes: String(b.notes || '').trim(),
      createdAt: new Date().toISOString()
    };

    db.appointments.unshift(appointment);
    appendAudit(db, req.user, 'CREATE', 'cita', appointment.id, `Asesor ${req.user.name} agendó ${appointment.code} para ${client.name} (${appointment.type}).`);
    emitNotification(db, {
      type: 'appointment',
      priority: 'high',
      title: `Nueva cita · ${appointment.code}`,
      message: `${client.name} · ${vehicle.title} (${appointment.showroom})`,
      module: 'citas',
      entityId: appointment.id
    });
    await saveDb();

    return res.status(201).json({ appointment: { ...appointment, isMine: true, isUnassigned: false } });
  });

  router.patch('/appointments/:id', requireEmpPerm('appointments:write', 'Actualizar o reprogramar cita'), async (req, res) => {
    const db = loadDb();
    const appt = db.appointments.find((a) => a.id === req.params.id);
    if (!appt) return res.status(404).json({ error: 'Cita no encontrada.' });

    if (appt.advisorId && appt.advisorId !== req.user.id && !isAdminUser(req.user)) {
      return res.status(403).json(
        buildPermissionDeniedPayload(req.user, 'appointments:write', 'Modificar cita asignada a otro asesor')
      );
    }

    const { status, scheduledAt, notes, type, typeCode } = req.body || {};
    const validation = validateAppointmentUpdateOrCreate(
      db,
      { scheduledAt, type: type !== undefined ? type : typeCode },
      { isCreate: false, currentAppt: appt }
    );
    if (validation.error) {
      return res.status(validation.status || 400).json({ error: validation.error });
    }

    const wasDateChanged = scheduledAt && new Date(appt.scheduledAt).getTime() !== new Date(validation.scheduledAt).getTime();
    if (wasDateChanged) {
      appt.scheduledAt = validation.scheduledAt;
      if (!status) appt.status = 'Reprogramada';
    }

    if (status) {
      if (!VALID_APPT_STATUSES.includes(status)) {
        return res.status(400).json({ error: 'Estado de cita inválido.' });
      }
      appt.status = status;
    }

    if (type !== undefined || typeCode !== undefined) {
      appt.type = validation.type;
      appt.typeCode = validation.typeCode;
    }
    if (notes !== undefined) appt.notes = String(notes).trim();

    if (!appt.advisorId) {
      appt.advisorId = req.user.id;
      appt.advisorName = req.user.name;
    }

    appendAudit(db, req.user, 'UPDATE', 'cita', appt.id, `Asesor ${req.user.name} actualizó cita ${appt.code} (${appt.status}, ${appt.type}).`);
    emitNotification(db, {
      type: 'appointment',
      priority: appt.status === 'Cancelada' ? 'high' : 'normal',
      title: `Cita ${appt.status} · ${appt.code}`,
      message: `${appt.clientName} · ${appt.vehicleTitle}`,
      module: 'citas',
      entityId: appt.id
    });
    await saveDb();

    return res.json({ appointment: { ...appt, isMine: true, isUnassigned: false } });
  });

  // =========================================================================
  // 6. RESERVAS COMERCIALES (OWNERSHIP ESTRICTO Y ANTI DOBLE RESERVA)
  // =========================================================================
  router.get('/reservations', requireEmpPerm('reservations:read', 'Consultar reservas comerciales'), (req, res) => {
    const db = loadDb();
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
  });

  router.post('/reservations', requireEmpPerm('reservations:write', 'Crear nueva reserva de vehículo'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const client = db.clients.find((c) => c.id === b.clientId);
    const vehicle = db.vehicles.find((v) => v.id === b.vehicleId);

    if (!client || !vehicle) {
      return res.status(400).json({ error: 'Debe seleccionar un cliente y vehículo válidos.' });
    }
    if (!isClientAccessibleToAdvisor(db, client, req.user, normalizeEmail)) {
      return res.status(403).json(buildPermissionDeniedPayload(req.user, 'reservations:write', 'Reservar para cliente asignado a otro asesor'));
    }
    if (vehicle.status === 'Vendido') {
      return res.status(409).json({ error: 'Operación bloqueada: un vehículo vendido no puede reservarse.' });
    }
    if (vehicle.status === 'Reservado' || db.reservations.some((r) => r.vehicleId === vehicle.id && r.status === 'Activa')) {
      return res.status(409).json({ error: 'Esta unidad ya posee una reserva activa en el sistema.' });
    }

    const rawDeposit = b.depositAmount !== undefined ? Number(b.depositAmount) : 50000;
    if (Number.isNaN(rawDeposit) || rawDeposit < 10000) {
      return res.status(400).json({ error: 'El depósito mínimo operativo para reservar es de RD$ 10,000.' });
    }
    if (rawDeposit > vehicle.priceNumeric) {
      return res.status(400).json({ error: 'El depósito no puede superar el precio total del vehículo.' });
    }
    const depositAmount = Math.round(rawDeposit);
    const expDate = b.expiresAt ? new Date(b.expiresAt) : new Date(Date.now() + 7 * 86400000);
    if (Number.isNaN(expDate.getTime()) || expDate.getTime() <= Date.now() - 86400000) {
      return res.status(400).json({ error: 'La fecha límite de reserva debe ser válida y vigente.' });
    }

    const reservation = {
      id: generateId('res'),
      code: `RES-2026-${String(40 + db.reservations.length + 1).padStart(4, '0')}`,
      clientId: client.id,
      clientName: client.name,
      vehicleId: vehicle.id,
      vehicleTitle: vehicle.title,
      vehiclePrice: vehicle.priceNumeric,
      depositAmount,
      advisorId: req.user.id,
      advisorName: req.user.name,
      branch: vehicle.location || 'Santo Domingo',
      status: 'Activa',
      expiresAt: expDate.toISOString(),
      notes: String(b.notes || '').trim(),
      createdAt: new Date().toISOString()
    };

    vehicle.status = 'Reservado';
    vehicle.updatedAt = new Date().toISOString();
    db.reservations.unshift(reservation);

    appendAudit(db, req.user, 'RESERVATION', 'reserva', reservation.id, `Asesor ${req.user.name} creó reserva ${reservation.code} para ${vehicle.title}.`);
    emitNotification(db, {
      type: 'reservation',
      priority: 'high',
      title: `Nueva reserva · ${reservation.code}`,
      message: `${client.name} · ${vehicle.title} (${formatPriceRd(depositAmount)})`,
      module: 'reservas',
      entityId: reservation.id
    });
    await saveDb();

    return res.status(201).json({
      reservation: { ...reservation, canManage: true, isMine: true },
      vehicle
    });
  });

  router.patch('/reservations/:id', requireEmpPerm('reservations:write', 'Gestionar o cancelar reserva propia'), async (req, res) => {
    const db = loadDb();
    const reservation = db.reservations.find((r) => r.id === req.params.id);
    if (!reservation) return res.status(404).json({ error: 'Reserva no encontrada.' });

    // Regla estricta de ownership: un empleado NO puede cancelar ni modificar reservas de otro asesor
    if (reservation.advisorId !== req.user.id && !isAdminUser(req.user)) {
      return res.status(403).json(
        buildPermissionDeniedPayload(
          req.user,
          'reservations:write',
          'Modificar o cancelar una reserva asignada a otro asesor'
        )
      );
    }

    const { status, notes, expiresAt } = req.body || {};
    if (status) {
      if (!['Activa', 'Cancelada', 'Convertida en Venta'].includes(status)) {
        return res.status(400).json({ error: 'Estado de reserva inválido.' });
      }
      reservation.status = status;
      const vehicle = db.vehicles.find((v) => v.id === reservation.vehicleId);
      if (vehicle && status === 'Cancelada' && vehicle.status === 'Reservado') {
        vehicle.status = 'Disponible';
        vehicle.updatedAt = new Date().toISOString();
      }
    }
    if (notes !== undefined) reservation.notes = String(notes).trim();
    if (expiresAt) {
      const exp = new Date(expiresAt);
      if (!Number.isNaN(exp.getTime())) reservation.expiresAt = exp.toISOString();
    }

    appendAudit(db, req.user, 'STATUS_CHANGE', 'reserva', reservation.id, `Asesor ${req.user.name} actualizó reserva ${reservation.code} (${reservation.status}).`);
    emitNotification(db, {
      type: 'reservation',
      priority: reservation.status === 'Cancelada' ? 'high' : 'normal',
      title: `Reserva ${reservation.status} · ${reservation.code}`,
      message: `${reservation.clientName} · ${reservation.vehicleTitle}`,
      module: 'reservas',
      entityId: reservation.id
    });
    await saveDb();

    return res.json({ reservation: { ...reservation, canManage: true, isMine: true } });
  });

  // =========================================================================
  // 7. VENTAS PROPIAS & REGISTRO COMERCIAL (SIN PASARELA DE PAGO NI COSTOS)
  // =========================================================================
  router.get('/sales', requireEmpPerm('sales:read', 'Consultar ventas personales'), (req, res) => {
    const db = loadDb();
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
  });

  router.post('/sales', requireEmpPerm('sales:create', 'Registrar cierre comercial simulado'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const client = db.clients.find((c) => c.id === b.clientId);
    const vehicle = db.vehicles.find((v) => v.id === b.vehicleId);

    if (!client || !vehicle) {
      return res.status(400).json({ error: 'Debe seleccionar un cliente y vehículo válidos.' });
    }
    if (!isClientAccessibleToAdvisor(db, client, req.user, normalizeEmail)) {
      return res.status(403).json(buildPermissionDeniedPayload(req.user, 'sales:create', 'Registrar venta para cliente ajeno'));
    }
    if (vehicle.status === 'Vendido') {
      return res.status(409).json({ error: 'Esta unidad ya figura como vendida en el historial.' });
    }

    const activeReservation = db.reservations.find((r) => r.vehicleId === vehicle.id && r.status === 'Activa');
    if (activeReservation && activeReservation.advisorId !== req.user.id && !isAdminUser(req.user)) {
      return res.status(409).json({
        error: `Unidad reservada por otro asesor (${activeReservation.advisorName || 'Atelier'}). No puedes cerrarla sin liberar esa reserva.`
      });
    }

    const parsedSalePrice = b.salePrice !== undefined ? Number(b.salePrice) : vehicle.priceNumeric;
    if (Number.isNaN(parsedSalePrice) || parsedSalePrice < 100000) {
      return res.status(400).json({ error: 'El monto de cierre comercial debe ser válido (mínimo RD$ 100,000).' });
    }
    const salePrice = Math.round(parsedSalePrice);
    const sale = {
      id: generateId('vta'),
      code: `VTA-2026-${String(88 + db.sales.length + 1).padStart(4, '0')}`,
      clientId: client.id,
      clientName: client.name,
      vehicleId: vehicle.id,
      vehicleTitle: vehicle.title,
      vehicleBrand: vehicle.brand,
      advisorId: req.user.id,
      advisorName: req.user.name,
      salePrice,
      paymentMethod: String(b.paymentMethod || 'Financiamiento Bancario').trim(),
      showroom: String(b.showroom || `Atelier ${vehicle.location}`).trim(),
      notes: String(b.notes || 'Registro comercial operativo sin procesamiento de pasarela financiera.').trim(),
      isOperationalSimulation: true,
      soldAt: b.soldAt ? new Date(b.soldAt).toISOString() : new Date().toISOString()
    };

    vehicle.status = 'Vendido';
    vehicle.published = false;
    vehicle.updatedAt = new Date().toISOString();

    if (activeReservation) {
      activeReservation.status = 'Convertida en Venta';
    }

    db.sales.unshift(sale);
    appendAudit(db, req.user, 'SALE', 'venta', sale.id, `Asesor ${req.user.name} registró cierre comercial ${sale.code} (${vehicle.title}).`);
    emitNotification(db, {
      type: 'sale',
      priority: 'high',
      title: `Cierre comercial · ${sale.code}`,
      message: `${vehicle.title} · ${client.name} (${formatPriceRd(salePrice)})`,
      module: 'ventas',
      entityId: sale.id
    });
    await saveDb();

    return res.status(201).json({ sale, vehicle });
  });

  // =========================================================================
  // 8. FINANCIAMIENTO REFERENCIAL (SIMULADOR + EXPEDIENTES)
  // =========================================================================
  router.get('/financing', requireEmpPerm('financing:read', 'Consultar financiamiento y simulaciones'), (req, res) => {
    const db = loadDb();
    const list = db.financing
      .filter((f) => isAdminUser(req.user) || !f.advisorId || f.advisorId === req.user.id)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return res.json({
      financing: list,
      statuses: VALID_FINANCING_STATUSES,
      referenceInterestRate: Number(db.settings?.referenceInterestRate) || 8.9,
      defaultDownPaymentPct: Number(db.settings?.defaultDownPaymentPct) || 20,
      usdExchangeRate: Number(db.settings?.usdExchangeRate) || 60.5
    });
  });

  router.post('/financing/simulate', requireEmpPerm('financing:write', 'Calcular o guardar simulación de financiamiento'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const usdRate = Number(db.settings?.usdExchangeRate) || 60.5;
    const currency = String(b.currency || 'RD$').toUpperCase() === 'USD' ? 'USD' : 'RD$';
    const vehicle = b.vehicleId ? db.vehicles.find((v) => v.id === b.vehicleId) : null;
    const client = b.clientId ? db.clients.find((c) => c.id === b.clientId) : null;

    if (b.save && !vehicle) {
      return res.status(400).json({ error: 'Debes seleccionar un vehículo del inventario antes de guardar la simulación.' });
    }
    if (client && !isClientAccessibleToAdvisor(db, client, req.user, normalizeEmail)) {
      return res.status(403).json(buildPermissionDeniedPayload(req.user, 'financing:write', 'Asociar simulación a cliente ajeno'));
    }

    let priceRd = vehicle ? Number(vehicle.priceNumeric) : Number(b.vehiclePrice) || 0;
    if (!vehicle && currency === 'USD' && b.vehiclePrice) {
      priceRd = Math.round(Number(b.vehiclePrice) * usdRate);
    }
    if (priceRd <= 0) {
      return res.status(400).json({ error: 'Debe indicar un vehículo o monto válido para simular.' });
    }

    let downPaymentRd = b.downPayment !== undefined ? Number(b.downPayment) : null;
    if (downPaymentRd === null || Number.isNaN(downPaymentRd)) {
      const pct = b.downPaymentPct !== undefined ? Number(b.downPaymentPct) : (Number(db.settings?.defaultDownPaymentPct) || 20);
      downPaymentRd = Math.round(priceRd * (pct / 100));
    } else if (currency === 'USD' && b.downPaymentInputInCurrency) {
      downPaymentRd = Math.round(downPaymentRd * usdRate);
    }

    const annualRatePct = b.annualRatePct !== undefined
      ? Math.max(0, Number(b.annualRatePct))
      : (Number(db.settings?.referenceInterestRate) || 8.9);

    const calc = calculateMonthlyFinancing({
      price: priceRd,
      downPayment: downPaymentRd,
      months: b.months,
      annualRatePct
    });
    const quoteRd = {
      vehiclePrice: Math.round(priceRd),
      downPayment: calc.downPayment,
      downPaymentPct: calc.downPaymentPct,
      loanAmount: calc.loanAmount,
      months: Math.max(12, Math.min(84, parseInt(b.months, 10) || 48)),
      annualRatePct: Math.round(annualRatePct * 100) / 100,
      estimatedMonthly: calc.monthly,
      totalInterest: calc.totalInterest,
      totalOperationCost: calc.downPayment + calc.totalPayment
    };

    const quoteUsd = {
      vehiclePrice: Math.round(quoteRd.vehiclePrice / usdRate),
      downPayment: Math.round(quoteRd.downPayment / usdRate),
      loanAmount: Math.round(quoteRd.loanAmount / usdRate),
      estimatedMonthly: Math.round(quoteRd.estimatedMonthly / usdRate),
      totalInterest: Math.round(quoteRd.totalInterest / usdRate),
      totalOperationCost: Math.round(quoteRd.totalOperationCost / usdRate)
    };

    let savedRecord = null;
    if (b.save) {
      savedRecord = {
        id: generateId('fin'),
        code: `FIN-2026-${String(300 + db.financing.length + 1).padStart(4, '0')}`,
        clientId: client ? client.id : null,
        clientName: client ? client.name : (String(b.clientName || 'Cotización Prospecto').trim()),
        clientEmail: client ? client.email : normalizeEmail(b.clientEmail || 'prospecto@atelier.do'),
        vehicleId: vehicle.id,
        vehicleTitle: vehicle.title,
        advisorId: req.user.id,
        advisorName: req.user.name,
        vehiclePrice: quoteRd.vehiclePrice,
        downPayment: quoteRd.downPayment,
        downPaymentPct: Math.round(quoteRd.downPaymentPct),
        loanAmount: quoteRd.loanAmount,
        months: quoteRd.months,
        annualRatePct: quoteRd.annualRatePct,
        estimatedMonthly: quoteRd.estimatedMonthly,
        totalInterestEstimated: quoteRd.totalInterest,
        totalOperationCostEstimated: quoteRd.totalOperationCost,
        bankPartner: String(b.bankPartner || 'Por definir con entidad bancaria').trim(),
        status: 'En Evaluación Bancaria',
        isReferenceOnly: true,
        notes: String(b.notes || 'Simulación referencial calculada por asesor comercial. Sujeta a aprobación crediticia.').trim(),
        createdAt: new Date().toISOString()
      };
      db.financing.unshift(savedRecord);
      appendAudit(db, req.user, 'FINANCING_SIM', 'financiamiento', savedRecord.id, `Asesor ${req.user.name} guardó simulación referencial ${savedRecord.code}.`);
      await saveDb();
    }

    return res.status(b.save ? 201 : 200).json({
      isReferenceOnly: true,
      disclaimer: 'Valores referenciales y estimados sujetos a evaluación crediticia de la entidad financiera.',
      usdExchangeRate: usdRate,
      quoteRd,
      quoteUsd,
      simulation: savedRecord
    });
  });

  router.patch('/financing/:id', requireEmpPerm('financing:write', 'Actualizar expediente de financiamiento'), async (req, res) => {
    const db = loadDb();
    const item = db.financing.find((f) => f.id === req.params.id);
    if (!item) return res.status(404).json({ error: 'Expediente de financiamiento no encontrado.' });
    if (item.advisorId && item.advisorId !== req.user.id && !isAdminUser(req.user)) {
      return res.status(403).json(
        buildPermissionDeniedPayload(req.user, 'financing:write', 'Modificar simulación asignada a otro asesor')
      );
    }

    const { status, bankPartner, notes } = req.body || {};
    if (status) {
      if (!VALID_FINANCING_STATUSES.includes(status)) {
        return res.status(400).json({ error: 'Estado de financiamiento inválido.' });
      }
      item.status = status;
    }
    if (bankPartner !== undefined) item.bankPartner = String(bankPartner).trim();
    if (notes !== undefined) item.notes = String(notes).trim();
    if (!item.advisorId) {
      item.advisorId = req.user.id;
      item.advisorName = req.user.name;
    }

    appendAudit(db, req.user, 'UPDATE', 'financiamiento', item.id, `Asesor ${req.user.name} actualizó ${item.code} (${item.status}).`);
    await saveDb();

    return res.json({ item });
  });

  // =========================================================================
  // 9. REPORTES PERSONALES DEL EMPLEADO (ESTRICTAMENTE MÉTRICAS PROPIAS)
  // =========================================================================
  router.get('/reports', requireEmpPerm('employee:reports:self', 'Consultar reportes personales'), (req, res) => {
    const db = loadDb();
    const user = req.user;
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

    const mySales = db.sales.filter((s) => s.advisorId === user.id && inRange(s.soldAt, startMs, endMs));
    const prevSales = db.sales.filter((s) => s.advisorId === user.id && inRange(s.soldAt, prevStartMs, prevEndMs));

    const myInquiries = db.inquiries.filter((i) => i.assignedTo === user.id && inRange(i.createdAt, startMs, endMs));
    const prevInquiries = db.inquiries.filter((i) => i.assignedTo === user.id && inRange(i.createdAt, prevStartMs, prevEndMs));

    const myAppointments = db.appointments.filter((a) => a.advisorId === user.id && inRange(a.scheduledAt || a.createdAt, startMs, endMs));
    const completedAppointments = myAppointments.filter((a) => a.status === 'Completada');

    const myReservations = db.reservations.filter((r) => r.advisorId === user.id && inRange(r.createdAt, startMs, endMs));
    const activeReservations = db.reservations.filter((r) => r.advisorId === user.id && r.status === 'Activa');

    const attendedClientIds = new Set([
      ...mySales.map((x) => x.clientId),
      ...myInquiries.map((x) => x.clientId),
      ...myAppointments.map((x) => x.clientId),
      ...myReservations.map((x) => x.clientId),
      ...db.clients.filter((c) => c.ownerAdvisorId === user.id && inRange(c.createdAt, startMs, endMs)).map((c) => c.id)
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

    db.sales.filter((s) => s.advisorId === user.id).forEach((s) => {
      const d = new Date(s.soldAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (monthsMap.has(key)) {
        const entry = monthsMap.get(key);
        entry.salesAmount += Number(s.salePrice) || 0;
        entry.salesCount += 1;
      }
    });
    db.inquiries.filter((i) => i.assignedTo === user.id).forEach((i) => {
      const d = new Date(i.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (monthsMap.has(key)) monthsMap.get(key).inquiriesCount += 1;
    });
    db.appointments.filter((a) => a.advisorId === user.id).forEach((a) => {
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
      recentPersonalSales: mySales.slice(0, 10)
    });
  });

  // =========================================================================
  // 10. CENTRO DE NOTIFICACIONES EN TIEMPO REAL (REST + SSE)
  // =========================================================================
  router.get('/notifications', (req, res) => {
    const db = loadDb();
    return res.json(formatEmployeeNotifications(db, req.user));
  });

  router.get('/notifications/stream', (req, res) => {
    const db = loadDb();
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    const client = { res, userId: req.user.id, role: req.user.role, isEmployeeStream: true };
    if (sseClients) sseClients.add(client);

    res.write('retry: 3000\n');
    res.write(`event: snapshot\ndata: ${JSON.stringify(formatEmployeeNotifications(db, req.user))}\n\n`);

    const heartbeat = setInterval(() => {
      try {
        res.write(`event: ping\ndata: ${JSON.stringify({ serverTime: new Date().toISOString() })}\n\n`);
      } catch {
        clearInterval(heartbeat);
        if (sseClients) sseClients.delete(client);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      if (sseClients) sseClients.delete(client);
    });
  });

  router.patch('/notifications/:id/read', async (req, res) => {
    const db = loadDb();
    const target = (db.notifications || []).find((n) => n.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'Notificación no encontrada.' });
    target.readBy = target.readBy || [];
    if (!target.readBy.includes(req.user.id)) {
      target.readBy.push(req.user.id);
      await saveDb();
    }
    if (emitSync) emitSync(db, req.user.id);
    return res.json(formatEmployeeNotifications(db, req.user));
  });

  router.post('/notifications/read-all', async (req, res) => {
    const db = loadDb();
    let changed = false;
    filterEmployeeNotifications(db, req.user).forEach((n) => {
      n.readBy = n.readBy || [];
      if (!n.readBy.includes(req.user.id)) {
        n.readBy.push(req.user.id);
        changed = true;
      }
    });
    if (changed) await saveDb();
    if (emitSync) emitSync(db, req.user.id);
    return res.json(formatEmployeeNotifications(db, req.user));
  });

  router.delete('/notifications/:id', async (req, res) => {
    const db = loadDb();
    const target = (db.notifications || []).find((n) => n.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'Notificación no encontrada.' });
    target.archivedBy = target.archivedBy || [];
    if (!target.archivedBy.includes(req.user.id)) {
      target.archivedBy.push(req.user.id);
      await saveDb();
    }
    if (emitSync) emitSync(db, req.user.id);
    return res.json(formatEmployeeNotifications(db, req.user));
  });

  // =========================================================================
  // 11. MI PERFIL (SOLO DATOS PROPIOS PERMITIDOS + CAMBIO DE CONTRASEÑA)
  // =========================================================================
  router.get('/profile', requireEmpPerm('employee:profile:self', 'Consultar perfil personal'), (req, res) => {
    return res.json({
      profile: {
        ...sanitizeUser(req.user),
        branchName: formatBranchLabel(req.user.sedeId),
        roleMeta: ROLES_CATALOG[normalizeRoleCode(req.user.role)]
      }
    });
  });

  router.patch('/profile', requireEmpPerm('employee:profile:self', 'Actualizar perfil personal'), async (req, res) => {
    const body = req.body || {};
    const forbiddenFields = ['role', 'roleCode', 'permissions', 'privilegeLevel', 'sedeId', 'active', 'isStaff', 'id'];
    const attemptedEscalation = forbiddenFields.find((f) => Object.prototype.hasOwnProperty.call(body, f));
    if (attemptedEscalation) {
      return res.status(403).json(
        buildPermissionDeniedPayload(
          req.user,
          'users:write',
          `Modificar campo restringido "${attemptedEscalation}" (rol, permisos o sucursal)`
        )
      );
    }

    const db = loadDb();
    const user = db.users.find((u) => u.id === req.user.id);
    if (!user) return res.status(404).json({ error: 'Usuario no encontrado.' });

    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (name.length < 3 || !/[a-zA-ZÀ-ÿ]{2,}/.test(name)) {
        return res.status(400).json({ error: 'El nombre completo debe tener al menos 3 caracteres alfabéticos.' });
      }
      user.name = name;
    }
    if (body.phone !== undefined) {
      const phoneStr = String(body.phone).trim();
      if (phoneStr) {
        const phoneCheck = validatePhoneNumber(phoneStr);
        if (!phoneCheck.valid) {
          return res.status(400).json({ error: phoneCheck.error });
        }
      }
      user.phone = phoneStr;
    }
    if (body.title !== undefined) {
      const title = String(body.title).trim();
      if (title.length < 2) {
        return res.status(400).json({ error: 'El cargo comercial debe tener al menos 2 caracteres.' });
      }
      user.title = title;
    }
    if (body.themePreference !== undefined) {
      user.themePreference = body.themePreference === 'light' ? 'light' : 'dark';
    }

    appendAudit(db, user, 'PROFILE_UPDATE', 'usuario', user.id, `Asesor ${user.name} actualizó sus datos personales.`);
    await saveDb();

    return res.json({
      profile: {
        ...sanitizeUser(user),
        branchName: formatBranchLabel(user.sedeId)
      }
    });
  });

  router.post('/profile/password', requireEmpPerm('employee:profile:self', 'Cambiar contraseña personal'), async (req, res) => {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Debe ingresar su contraseña actual y la nueva contraseña.' });
    }

    const db = loadDb();
    const user = db.users.find((u) => u.id === req.user.id);
    if (!user || !verifyPassword(currentPassword, user.passwordHash)) {
      return res.status(401).json({ error: 'La contraseña actual es incorrecta.' });
    }
    if (currentPassword === newPassword) {
      return res.status(400).json({ error: 'La nueva contraseña debe ser diferente a la actual.' });
    }

    const pwdCheck = validatePasswordPolicy(newPassword, { email: user.email, name: user.name });
    if (!pwdCheck.valid) {
      return res.status(400).json({ error: pwdCheck.error });
    }

    user.passwordHash = hashPassword(newPassword);
    user.passwordUpdatedAt = new Date().toISOString();
    appendAudit(db, user, 'CHANGE_PASSWORD', 'auth', user.id, `Asesor ${user.name} actualizó su contraseña personal.`);
    await saveDb();

    const token = signSessionToken({ uid: user.id, role: user.role });
    setSessionCookie(res, token, req);

    return res.json({
      ok: true,
      token,
      message: 'Contraseña actualizada correctamente.'
    });
  });

  // =========================================================================
  // 12. MÓDULOS CRM AVANZADOS DEL EMPLOYEE WORKSPACE (SECCIÓN 10.3)
  // =========================================================================

  // 12.1 Pipeline de Oportunidades (Kanban + Historial + Motivo de Pérdida)
  router.get('/oportunidades', requireEmpPerm('opportunities:read', 'Consultar pipeline de oportunidades'), (req, res) => {
    const db = loadDb();
    const list = (db.opportunities || [])
      .filter((o) => isAdminUser(req.user) || o.advisorId === req.user.id)
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    return res.json({
      opportunities: list,
      stages: OPPORTUNITY_STAGES,
      lossReasons: db.opportunityLossReasons || []
    });
  });

  router.post('/oportunidades', requireEmpPerm('opportunities:write', 'Crear oportunidad comercial'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const client = db.clients.find((c) => c.id === b.clientId);
    if (!client) return res.status(400).json({ error: 'Debe seleccionar un cliente válido.' });
    if (!isClientAccessibleToAdvisor(db, client, req.user, normalizeEmail)) {
      return res.status(403).json(buildPermissionDeniedPayload(req.user, 'opportunities:write', 'Crear oportunidad para cliente de otro asesor'));
    }
    const vehicle = b.vehicleId ? db.vehicles.find((v) => v.id === b.vehicleId) : null;
    const opp = createOpportunityRecord(db, {
      client,
      vehicle,
      advisor: req.user,
      title: b.title,
      estimatedValueRd: b.estimatedValueRd,
      source: b.source,
      notes: b.notes
    });
    appendAudit(db, req.user, 'CREATE', 'oportunidad', opp.id, `Asesor ${req.user.name} abrió oportunidad ${opp.code}.`);
    await saveDb();
    return res.status(201).json({ opportunity: opp });
  });

  router.patch('/oportunidades/:id', requireEmpPerm('opportunities:write', 'Mover etapa o actualizar oportunidad'), async (req, res) => {
    const db = loadDb();
    const opp = (db.opportunities || []).find((o) => o.id === req.params.id);
    if (!opp) return res.status(404).json({ error: 'Oportunidad no encontrada.' });
    if (opp.advisorId !== req.user.id && !isAdminUser(req.user)) {
      return res.status(403).json(buildPermissionDeniedPayload(req.user, 'opportunities:write', 'Modificar oportunidad ajena'));
    }

    const b = req.body || {};
    const now = new Date().toISOString();
    if (b.stageCode) {
      const stageMeta = OPPORTUNITY_STAGES.find((s) => s.code === b.stageCode);
      if (!stageMeta) return res.status(400).json({ error: 'Etapa de oportunidad inválida.' });
      if (stageMeta.code === 'PERDIDA' && !b.lossReasonCode) {
        return res.status(400).json({ error: 'Debe indicar un motivo formal al marcar una oportunidad como PERDIDA.' });
      }
      opp.stageCode = stageMeta.code;
      opp.stageLabel = stageMeta.label;
      opp.probabilityPct = stageMeta.probability;
      opp.weightedValueRd = Math.round((Number(opp.estimatedValueRd) * stageMeta.probability) / 100);
      if (stageMeta.code === 'PERDIDA') {
        const reason = (db.opportunityLossReasons || []).find((r) => r.code === b.lossReasonCode);
        opp.lossReasonCode = b.lossReasonCode;
        opp.lossReasonLabel = reason ? reason.name : b.lossReasonCode;
      }
      opp.history = opp.history || [];
      opp.history.unshift({
        stageCode: stageMeta.code,
        stageLabel: stageMeta.label,
        actorName: req.user.name,
        note: String(b.note || `Movida a ${stageMeta.label}`).trim(),
        at: now
      });
    }
    if (b.notes !== undefined) opp.notes = String(b.notes).trim();
    opp.updatedAt = now;

    appendAudit(db, req.user, 'UPDATE', 'oportunidad', opp.id, `Oportunidad ${opp.code} → ${opp.stageLabel}.`);
    await saveDb();
    return res.json({ opportunity: opp });
  });

  // 12.2 Solicitud de Autorizaciones Comerciales (Descuentos / Condiciones)
  router.get('/autorizaciones', requireEmpPerm('authorizations:request', 'Consultar solicitudes de autorización'), (req, res) => {
    const db = loadDb();
    const list = (db.authorizations || [])
      .filter((a) => isAdminUser(req.user) || a.requestedByUserId === req.user.id)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return res.json({ authorizations: list });
  });

  router.post('/autorizaciones', requireEmpPerm('authorizations:request', 'Solicitar autorización de descuento'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const originalPriceRd = Math.max(100000, Number(b.originalPriceRd) || 0);
    const requestedPriceRd = Math.max(50000, Number(b.requestedPriceRd) || 0);
    const justification = String(b.justification || '').trim();
    if (!originalPriceRd || !requestedPriceRd || requestedPriceRd >= originalPriceRd) {
      return res.status(400).json({ error: 'El monto solicitado con descuento debe ser menor al precio original.' });
    }
    if (justification.length < 8) {
      return res.status(400).json({ error: 'Debe detallar una justificación comercial (mín. 8 caracteres).' });
    }

    const client = b.clientId ? db.clients.find((c) => c.id === b.clientId) : null;
    const vehicle = b.vehicleId ? db.vehicles.find((v) => v.id === b.vehicleId) : null;
    const discountRd = originalPriceRd - requestedPriceRd;
    const discountPct = Math.round((discountRd / originalPriceRd) * 1000) / 10;

    const authReq = {
      id: generateId('aut'),
      code: `AUT-2026-${String((db.authorizations || []).length + 1).padStart(4, '0')}`,
      typeCode: String(b.typeCode || 'DESCUENTO_EXTRAORDINARIO').trim(),
      typeLabel: String(b.typeLabel || 'Descuento Comercial Extraordinario').trim(),
      clientId: client?.id || null,
      clientName: client?.name || String(b.clientName || 'Prospecto Atelier'),
      vehicleId: vehicle?.id || null,
      vehicleTitle: vehicle?.title || String(b.vehicleTitle || 'Unidad Aura Motors'),
      operationCode: String(b.operationCode || 'COTIZACION').trim(),
      originalPriceRd,
      requestedPriceRd,
      discountRd,
      discountPct,
      justification,
      requestedByUserId: req.user.id,
      requestedByName: req.user.name,
      status: 'PENDIENTE',
      reviewedByUserId: null,
      reviewedByName: null,
      reviewedAt: null,
      createdAt: new Date().toISOString()
    };

    db.authorizations.unshift(authReq);
    appendAudit(db, req.user, 'AUTH_REQUEST', 'autorizacion', authReq.id, `Asesor ${req.user.name} solicitó ${authReq.code} (-${discountPct}%).`);
    emitNotification(db, {
      type: 'authorization',
      priority: 'high',
      title: `Solicitud de autorización · ${authReq.code}`,
      message: `${req.user.name} solicita -${formatPriceRd(discountRd)} (${discountPct}%) para ${authReq.vehicleTitle}`,
      module: 'autorizaciones',
      entityId: authReq.id
    });
    await saveDb();
    return res.status(201).json({ authorization: authReq });
  });

  // 12.3 Recepción / Asistencia en Showroom (Separado del estado de la cita)
  router.get('/asistencia', requireEmpPerm('reception:write', 'Consultar recepción de clientes'), (req, res) => {
    const db = loadDb();
    const todayAppts = (db.appointments || [])
      .filter((a) => isAdminUser(req.user) || !a.advisorId || a.advisorId === req.user.id)
      .filter((a) => a.status !== 'Cancelada')
      .map((a) => {
        const rec = (db.attendanceRecords || []).find((r) => r.appointmentId === a.id);
        return {
          appointmentId: a.id,
          appointmentCode: a.code,
          clientId: a.clientId,
          clientName: a.clientName,
          vehicleTitle: a.vehicleTitle,
          scheduledAt: a.scheduledAt,
          showroom: a.showroom,
          appointmentStatus: a.status,
          attendanceStatus: rec?.status || 'PENDIENTE_LLEGADA',
          arrivedAt: rec?.arrivedAt || null,
          attendedAt: rec?.attendedAt || null,
          waitMinutes: rec?.waitMinutes ?? null,
          notes: rec?.notes || ''
        };
      });
    return res.json({ attendance: todayAppts, records: db.attendanceRecords || [] });
  });

  router.post('/asistencia', requireEmpPerm('reception:write', 'Registrar llegada o asistencia en showroom'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const appt = (db.appointments || []).find((a) => a.id === b.appointmentId);
    if (!appt) return res.status(404).json({ error: 'Cita asociada no encontrada.' });

    const status = String(b.status || 'EN_ESPERA').toUpperCase();
    if (!['PENDIENTE_LLEGADA', 'EN_ESPERA', 'ATENDIDO', 'NO_SHOW'].includes(status)) {
      return res.status(400).json({ error: 'Estado de recepción inválido.' });
    }

    const now = new Date().toISOString();
    let rec = (db.attendanceRecords || []).find((r) => r.appointmentId === appt.id);
    if (!rec) {
      rec = {
        id: generateId('ast'),
        appointmentId: appt.id,
        appointmentCode: appt.code,
        clientId: appt.clientId,
        clientName: appt.clientName,
        advisorId: req.user.id,
        advisorName: req.user.name,
        status,
        arrivedAt: status === 'EN_ESPERA' || status === 'ATENDIDO' ? now : null,
        attendedAt: status === 'ATENDIDO' ? now : null,
        waitMinutes: 0,
        notes: String(b.notes || '').trim(),
        updatedAt: now
      };
      db.attendanceRecords.unshift(rec);
    } else {
      rec.status = status;
      if (status === 'EN_ESPERA' && !rec.arrivedAt) rec.arrivedAt = now;
      if (status === 'ATENDIDO') {
        if (!rec.arrivedAt) rec.arrivedAt = now;
        rec.attendedAt = now;
        rec.waitMinutes = Math.max(0, Math.round((new Date(now).getTime() - new Date(rec.arrivedAt).getTime()) / 60000));
      }
      if (b.notes !== undefined) rec.notes = String(b.notes).trim();
      rec.updatedAt = now;
    }

    appendAudit(db, req.user, 'RECEPTION', 'asistencia', rec.id, `Recepción ${appt.code} (${appt.clientName}) → ${rec.status}.`);
    await saveDb();
    return res.json({ record: rec });
  });

  // 12.4 Pruebas de Manejo Controladas (Checklist + KM + Bloqueo de unidad en curso)
  router.get('/pruebas-manejo', requireEmpPerm('testdrives:write', 'Consultar pruebas de manejo'), (req, res) => {
    const db = loadDb();
    return res.json({
      testDrives: db.testDrives || [],
      checklistCatalog: db.testDriveChecklistCatalog || []
    });
  });

  router.post('/pruebas-manejo/start', requireEmpPerm('testdrives:write', 'Iniciar prueba de manejo controlada'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const client = db.clients.find((c) => c.id === b.clientId);
    const vehicle = db.vehicles.find((v) => v.id === b.vehicleId);
    const license = String(b.driverLicense || '').trim();
    const kmInitial = Number(b.kmInitial);

    if (!client || !vehicle) return res.status(400).json({ error: 'Cliente y vehículo válidos son obligatorios.' });
    if (vehicle.status === 'Vendido' || vehicle.status === 'En Tránsito') {
      return res.status(409).json({ error: 'La unidad no está disponible para prueba de manejo.' });
    }
    if (license.length < 5) {
      return res.status(400).json({ error: 'Debe registrar el número de licencia de conducir vigente del cliente.' });
    }
    if (Number.isNaN(kmInitial) || kmInitial < 0) {
      return res.status(400).json({ error: 'El kilometraje inicial debe ser un número válido.' });
    }
    const activeSameVehicle = (db.testDrives || []).find((td) => td.vehicleId === vehicle.id && td.status === 'EN_CURSO');
    if (activeSameVehicle) {
      return res.status(409).json({ error: `Esta unidad ya tiene una prueba de manejo EN CURSO (${activeSameVehicle.code}).` });
    }

    const now = new Date().toISOString();
    const td = {
      id: generateId('tdr'),
      code: `TD-2026-${String((db.testDrives || []).length + 1).padStart(4, '0')}`,
      clientId: client.id,
      clientName: client.name,
      vehicleId: vehicle.id,
      vehicleTitle: vehicle.title,
      advisorId: req.user.id,
      advisorName: req.user.name,
      driverLicense: license,
      kmInitial: Math.round(kmInitial),
      kmFinal: null,
      routeNotes: String(b.routeNotes || 'Circuito Piantini / Mirador').trim(),
      checklistPre: Array.isArray(b.checklistPre) ? b.checklistPre : [],
      checklistPost: [],
      status: 'EN_CURSO',
      startedAt: now,
      finishedAt: null
    };
    db.testDrives.unshift(td);
    appendAudit(db, req.user, 'TESTDRIVE_START', 'prueba_manejo', td.id, `Inició prueba ${td.code} con ${client.name} (${vehicle.title}).`);
    await saveDb();
    return res.status(201).json({ testDrive: td });
  });

  router.patch('/pruebas-manejo/:id/finish', requireEmpPerm('testdrives:write', 'Finalizar prueba de manejo'), async (req, res) => {
    const db = loadDb();
    const td = (db.testDrives || []).find((t) => t.id === req.params.id);
    if (!td) return res.status(404).json({ error: 'Prueba de manejo no encontrada.' });
    if (td.status !== 'EN_CURSO') return res.status(409).json({ error: 'Solo se pueden finalizar pruebas EN CURSO.' });

    const kmFinal = Number(req.body?.kmFinal);
    if (Number.isNaN(kmFinal) || kmFinal < td.kmInitial) {
      return res.status(400).json({ error: `El kilometraje final (${kmFinal}) debe ser mayor o igual al inicial (${td.kmInitial} km).` });
    }

    td.kmFinal = Math.round(kmFinal);
    td.checklistPost = Array.isArray(req.body?.checklistPost) ? req.body.checklistPost : [];
    td.finishNotes = String(req.body?.notes || '').trim();
    td.status = 'COMPLETADA';
    td.finishedAt = new Date().toISOString();

    appendAudit(db, req.user, 'TESTDRIVE_FINISH', 'prueba_manejo', td.id, `Finalizó prueba ${td.code} (+${td.kmFinal - td.kmInitial} km).`);
    await saveDb();
    return res.json({ testDrive: td });
  });

  // 12.5 Aura Digital Showroom (Proyección estrictamente sanitizada sin costos/márgenes/comisiones)
  router.get('/showroom', requireEmpPerm('showroom:present', 'Abrir modo Aura Digital Showroom'), (req, res) => {
    const db = loadDb();
    return res.json(buildSanitizedShowroomCatalog(db));
  });

  // 12.6 Clientes Inactivos / Reactivación
  router.get('/reactivacion', requireEmpPerm('clients:read', 'Consultar radar de reactivación'), (req, res) => {
    const db = loadDb();
    const minDays = Math.max(7, parseInt(req.query.days, 10) || 14);
    const nowMs = Date.now();
    const dismissedSet = new Set((db.reactivationDismissals || []).filter((d) => d.advisorId === req.user.id).map((d) => d.clientId));

    const candidates = db.clients
      .filter((c) => isClientAccessibleToAdvisor(db, c, req.user, normalizeEmail) && !dismissedSet.has(c.id))
      .map((c) => sanitizeClientForEmployee(db, c, req.user, normalizeEmail))
      .map((c) => {
        const lastMs = new Date(c.lastInteractionAt || c.createdAt).getTime();
        const inactiveDays = Math.max(0, Math.floor((nowMs - lastMs) / 86400000));
        return { ...c, inactiveDays };
      })
      .filter((c) => c.inactiveDays >= minDays || c.openFollowUpsCount === 0)
      .sort((a, b) => b.inactiveDays - a.inactiveDays);

    return res.json({ candidates, minDays });
  });

  router.post('/reactivacion/:clientId/action', requireEmpPerm('clients:write', 'Ejecutar acción de reactivación'), async (req, res) => {
    const db = loadDb();
    const client = db.clients.find((c) => c.id === req.params.clientId);
    if (!client) return res.status(404).json({ error: 'Cliente no encontrado.' });
    const action = String(req.body?.action || 'FOLLOWUP').toUpperCase();
    const now = new Date().toISOString();

    if (action === 'DISMISS') {
      db.reactivationDismissals.push({ id: generateId('rds'), clientId: client.id, advisorId: req.user.id, at: now });
    } else {
      if (!Array.isArray(client.commercialNotes)) client.commercialNotes = [];
      client.commercialNotes.unshift({
        id: generateId('not'),
        text: String(req.body?.note || 'Contacto de reactivación comercial ejecutado desde Employee Workspace.').trim(),
        authorId: req.user.id,
        author: req.user.name,
        at: now
      });
      client.updatedAt = now;
    }
    await saveDb();
    return res.json({ ok: true });
  });

  // 12.7 Transferencia de Expedientes entre Asesores
  router.get('/transferencias', requireEmpPerm('filetransfers:request', 'Consultar transferencias de expedientes'), (req, res) => {
    const db = loadDb();
    const advisors = (db.users || [])
      .filter((u) => u.active !== false && ['ASESOR_CONCIERGE', 'ADMIN'].includes(normalizeRoleCode(u.role)) && u.id !== req.user.id)
      .map((u) => ({ id: u.id, name: u.name, role: u.role, sedeId: u.sedeId }));
    const transfers = (db.fileTransfers || []).filter(
      (t) => isAdminUser(req.user) || t.fromAdvisorId === req.user.id || t.toAdvisorId === req.user.id
    );
    return res.json({ fileTransfers: transfers, advisors });
  });

  router.post('/transferencias', requireEmpPerm('filetransfers:request', 'Solicitar transferencia de expediente'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const client = db.clients.find((c) => c.id === b.clientId);
    const toAdvisor = db.users.find((u) => u.id === b.toAdvisorId && u.active !== false);
    if (!client || !toAdvisor) return res.status(400).json({ error: 'Cliente y asesor destino válidos son obligatorios.' });
    if (toAdvisor.id === req.user.id) return res.status(400).json({ error: 'No puede transferir un expediente a sí mismo.' });

    const transfer = {
      id: generateId('ftr'),
      code: `TRF-EXP-${String((db.fileTransfers || []).length + 1).padStart(4, '0')}`,
      clientId: client.id,
      clientName: client.name,
      fromAdvisorId: client.ownerAdvisorId || req.user.id,
      fromAdvisorName: client.ownerAdvisorName || req.user.name,
      toAdvisorId: toAdvisor.id,
      toAdvisorName: toAdvisor.name,
      reason: String(b.reason || 'Reasignación por disponibilidad o sede').trim(),
      status: 'PENDIENTE',
      createdAt: new Date().toISOString()
    };
    db.fileTransfers.unshift(transfer);
    appendAudit(db, req.user, 'FILE_TRANSFER_REQ', 'transferencia_expediente', transfer.id, `Solicitó transferir ${client.name} a ${toAdvisor.name}.`);
    await saveDb();
    return res.status(201).json({ fileTransfer: transfer });
  });

  // 12.8 Base de Conocimiento (Solo publicados + favoritos del asesor)
  router.get('/conocimiento', requireEmpPerm('knowledge:read', 'Consultar base de conocimiento'), (req, res) => {
    const db = loadDb();
    const favIds = new Set((db.knowledgeFavorites || []).filter((f) => f.userId === req.user.id).map((f) => f.articleId));
    const articles = (db.knowledgeArticles || [])
      .filter((a) => a.status === 'PUBLICADO')
      .map((a) => ({ ...a, isFavorite: favIds.has(a.id) }));
    return res.json({ categories: db.knowledgeCategories || [], articles });
  });

  router.post('/conocimiento/:id/favorite', requireEmpPerm('knowledge:read', 'Marcar artículo favorito'), async (req, res) => {
    const db = loadDb();
    const art = (db.knowledgeArticles || []).find((a) => a.id === req.params.id && a.status === 'PUBLICADO');
    if (!art) return res.status(404).json({ error: 'Artículo no encontrado.' });
    const existingIdx = (db.knowledgeFavorites || []).findIndex((f) => f.userId === req.user.id && f.articleId === art.id);
    let favorite = false;
    if (existingIdx >= 0) {
      db.knowledgeFavorites.splice(existingIdx, 1);
    } else {
      db.knowledgeFavorites.push({ id: generateId('kfav'), userId: req.user.id, articleId: art.id, createdAt: new Date().toISOString() });
      favorite = true;
    }
    await saveDb();
    return res.json({ ok: true, favorite });
  });

  // 12.9 Comparación Comercial del Asesor & Lista de Espera
  router.get('/comparaciones', requireEmpPerm('clients:read', 'Consultar comparaciones comerciales'), (req, res) => {
    const db = loadDb();
    const list = (db.advisorComparisons || []).filter((c) => isAdminUser(req.user) || c.advisorId === req.user.id);
    return res.json({ comparisons: list });
  });

  router.post('/comparaciones', requireEmpPerm('clients:write', 'Crear comparación comercial para cliente'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const vehicleIds = Array.isArray(b.vehicleIds) ? Array.from(new Set(b.vehicleIds)).slice(0, 3) : [];
    if (vehicleIds.length < 2) return res.status(400).json({ error: 'Seleccione entre 2 y 3 vehículos del inventario para comparar.' });

    const vehicles = vehicleIds.map((id) => db.vehicles.find((v) => v.id === id)).filter(Boolean);
    if (vehicles.length < 2) return res.status(400).json({ error: 'Los vehículos seleccionados no son válidos.' });
    const client = b.clientId ? db.clients.find((c) => c.id === b.clientId) : null;

    const comp = {
      id: generateId('cmpv'),
      code: `COMP-2026-${String((db.advisorComparisons || []).length + 1).padStart(4, '0')}`,
      advisorId: req.user.id,
      advisorName: req.user.name,
      clientId: client?.id || null,
      clientName: client?.name || 'Comparación de Showroom',
      title: String(b.title || `Comparativa ${vehicles.map((v) => v.model).join(' vs ')}`).trim(),
      notes: String(b.notes || '').trim(),
      sharedWithClient: Boolean(client && b.sharedWithClient !== false),
      vehicles: vehicles.map((v) => ({
        id: v.id,
        sku: v.sku,
        title: v.title,
        brand: v.brand,
        year: v.year,
        priceNumeric: v.priceNumeric,
        mileageText: v.mileageText,
        power: v.power,
        transmission: v.transmission,
        fuel: v.fuel,
        traction: v.traction,
        location: v.location,
        image: v.image
      })),
      createdAt: new Date().toISOString()
    };
    db.advisorComparisons.unshift(comp);
    await saveDb();
    return res.status(201).json({ comparison: comp });
  });

  router.get('/lista-espera', requireEmpPerm('clients:read', 'Consultar lista de espera'), (req, res) => {
    const db = loadDb();
    return res.json({ waitlist: db.waitlist || [] });
  });

  router.post('/lista-espera', requireEmpPerm('clients:write', 'Registrar cliente en lista de espera'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const client = db.clients.find((c) => c.id === b.clientId);
    if (!client || !b.brand || !b.model) {
      return res.status(400).json({ error: 'Cliente, marca y modelo buscado son obligatorios.' });
    }
    const item = {
      id: generateId('wlt'),
      code: `WLT-2026-${String((db.waitlist || []).length + 1).padStart(4, '0')}`,
      clientId: client.id,
      clientName: client.name,
      brand: String(b.brand).trim(),
      model: String(b.model).trim(),
      minYear: parseInt(b.minYear, 10) || 2021,
      maxBudgetRd: b.maxBudgetRd ? Number(b.maxBudgetRd) : null,
      preferredLocation: String(b.preferredLocation || 'Santo Domingo').trim(),
      notes: String(b.notes || '').trim(),
      advisorId: req.user.id,
      status: 'ACTIVA',
      createdAt: new Date().toISOString()
    };
    db.waitlist.unshift(item);
    await saveDb();
    return res.status(201).json({ entry: item });
  });

  // 12.10 Cotizaciones, Mensajes Mi Aura, Trade-In, Entregas y Posventa (Colaboración Asesor <-> Cliente)
  router.get('/cotizaciones', requireEmpPerm('inquiries:read', 'Consultar cotizaciones'), (req, res) => {
    const db = loadDb();
    const quotes = (db.quotes || []).filter((q) => isAdminUser(req.user) || !q.advisorId || q.advisorId === req.user.id);
    return res.json({ quotes });
  });

  router.post('/cotizaciones', requireEmpPerm('inquiries:write', 'Emitir cotización formal para cliente'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const client = db.clients.find((c) => c.id === b.clientId);
    const vehicle = db.vehicles.find((v) => v.id === b.vehicleId);
    if (!client || !vehicle) return res.status(400).json({ error: 'Cliente y vehículo válidos son obligatorios.' });

    const discountRd = Math.max(0, Number(b.discountRd) || 0);
    // Si pide descuento > 0, validar autorización aprobada si excede 3%
    if (discountRd > vehicle.priceNumeric * 0.03 && !isAdminUser(req.user)) {
      const auth = (db.authorizations || []).find(
        (a) => a.id === b.authorizationId && a.status === 'APROBADA' && a.requestedByUserId === req.user.id && !a.consumedAt
      );
      if (!auth) {
        return res.status(403).json({
          error: 'Descuentos mayores al 3% requieren una autorización aprobada vigente del Administrador.'
        });
      }
      auth.consumedAt = new Date().toISOString();
    }

    const totalRd = Math.max(100000, Number(vehicle.priceNumeric) - discountRd);
    const now = new Date().toISOString();
    const quote = {
      id: generateId('cot'),
      code: `COT-2026-${String((db.quotes || []).length + 1).padStart(4, '0')}`,
      clientId: client.id,
      clientName: client.name,
      clientEmail: client.email,
      vehicleId: vehicle.id,
      vehicleTitle: vehicle.title,
      advisorId: req.user.id,
      advisorName: req.user.name,
      basePriceRd: vehicle.priceNumeric,
      discountRd,
      totalRd,
      items: [{ label: vehicle.title, amountRd: vehicle.priceNumeric }],
      validUntil: new Date(Date.now() + 15 * 86400000).toISOString(),
      status: 'ENVIADA',
      notes: String(b.notes || 'Cotización formal emitida desde Employee Workspace.').trim(),
      createdAt: now
    };
    db.quotes.unshift(quote);
    appendAudit(db, req.user, 'CREATE', 'cotizacion', quote.id, `Emitió cotización ${quote.code} para ${client.name}.`);
    await saveDb();
    return res.status(201).json({ quote });
  });

  router.get('/mensajes', requireEmpPerm('inquiries:read', 'Consultar hilos Mi Aura'), (req, res) => {
    const db = loadDb();
    const threads = (db.conversations || [])
      .filter((c) => isAdminUser(req.user) || !c.advisorId || c.advisorId === req.user.id)
      .map((c) => ({
        ...c,
        messages: (db.messages || []).filter((m) => m.conversationId === c.id).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
      }));
    return res.json({ conversations: threads });
  });

  router.post('/mensajes/:conversationId', requireEmpPerm('inquiries:write', 'Responder mensaje de cliente'), async (req, res) => {
    const db = loadDb();
    const conv = (db.conversations || []).find((c) => c.id === req.params.conversationId);
    if (!conv) return res.status(404).json({ error: 'Conversación no encontrada.' });
    const body = String(req.body?.message || req.body?.body || '').trim();
    if (!body) return res.status(400).json({ error: 'El mensaje no puede estar vacío.' });

    const now = new Date().toISOString();
    if (!conv.advisorId) {
      conv.advisorId = req.user.id;
      conv.advisorName = req.user.name;
    }
    const msg = {
      id: generateId('msg'),
      conversationId: conv.id,
      senderUserId: req.user.id,
      senderRole: normalizeRoleCode(req.user.role),
      senderName: req.user.name,
      body,
      readBy: [req.user.id],
      createdAt: now
    };
    db.messages.push(msg);
    conv.updatedAt = now;
    await saveDb();
    return res.status(201).json({ message: msg });
  });

  router.get('/trade-in', requireEmpPerm('tradein:read', 'Consultar tasaciones Trade-In'), (req, res) => {
    const db = loadDb();
    return res.json({ tradeIns: db.tradeIns || [] });
  });

  router.get('/entregas', requireEmpPerm('deliveries:read', 'Consultar entregas'), (req, res) => {
    const db = loadDb();
    return res.json({ deliveries: db.deliveries || [] });
  });

  router.get('/posventa', requireEmpPerm('aftersales:read', 'Consultar solicitudes posventa'), (req, res) => {
    const db = loadDb();
    return res.json({ aftersales: db.aftersales || [] });
  });

  return router;
}
