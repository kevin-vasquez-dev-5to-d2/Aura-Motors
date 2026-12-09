/**
 * AURA MOTORS — UTILIDADES DE DOMINIO COMPARTIDAS
 * Garantiza reglas únicas entre Admin, Employee Workspace, Mi Aura y Repositorios.
 */

export const APPOINTMENT_TYPES = [
  { enumValue: 'TEST_DRIVE_PRIVADO', label: 'Prueba de Manejo', aliases: ['prueba de manejo', 'test drive', 'test_drive_privado', 'test drive privado'] },
  { enumValue: 'VISITA_PRIVADA', label: 'Visita Privada', aliases: ['visita privada', 'visita_privada', 'visita al atelier'] },
  { enumValue: 'ENTREGA_LLAVES', label: 'Entrega de Vehículo', aliases: ['entrega de vehículo', 'entrega de vehiculo', 'entrega de llaves', 'entrega de unidad', 'entrega_llaves'] },
  { enumValue: 'SEGUIMIENTO', label: 'Seguimiento', aliases: ['seguimiento', 'follow up', 'follow-up'] },
  { enumValue: 'INSPECCION_TECNICA', label: 'Inspección Técnica Atelier', aliases: ['inspección técnica atelier', 'inspeccion tecnica atelier', 'inspección corporativa', 'inspeccion corporativa', 'inspeccion_tecnica', 'peritaje'] }
];

const RESERVATION_APPT_TYPE = {
  enumValue: 'RESERVA_COMPRA',
  label: 'Reserva de compra',
  aliases: ['reserva_compra', 'reserva de compra']
};

/**
 * Mapa único bidireccional de tipos de cita (Corrección 3.3).
 * No permite convertir una cita ordinaria en RESERVA_COMPRA desde edición/creación estándar.
 */
export function normalizeAppointmentType(raw, { allowReservation = false } = {}) {
  const clean = String(raw || '').trim();
  const lower = clean.toLowerCase();

  for (const item of APPOINTMENT_TYPES) {
    if (item.enumValue.toLowerCase() === lower || item.aliases.includes(lower)) {
      return { enumValue: item.enumValue, label: item.label };
    }
  }
  if (allowReservation && (RESERVATION_APPT_TYPE.enumValue.toLowerCase() === lower || RESERVATION_APPT_TYPE.aliases.includes(lower))) {
    return { enumValue: RESERVATION_APPT_TYPE.enumValue, label: RESERVATION_APPT_TYPE.label };
  }
  return { enumValue: null, label: null };
}

export function appointmentEnumFromLabelOrCode(raw, options = {}) {
  return normalizeAppointmentType(raw, options).enumValue;
}

export function appointmentLabelFromEnumOrLabel(raw) {
  const norm = normalizeAppointmentType(raw, { allowReservation: true });
  return norm.label || String(raw || 'Visita Privada').trim();
}

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function normalizeVin(vin) {
  return String(vin || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatMileage(km) {
  const n = Math.max(0, parseInt(km, 10) || 0);
  return `${n.toLocaleString('en-US')} km`;
}

export function formatPriceRd(num) {
  const n = Math.round(Number(num) || 0);
  return `RD$ ${n.toLocaleString('en-US')}`;
}

export function sanitizeCsvCell(val) {
  let str = String(val ?? '').replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function buildSlug(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

/**
 * Cálculo exacto de cuota mensual fija (incluye soporte explícito para tasa 0%).
 */
export function calculateMonthlyFinancing({ price, downPayment = 0, months = 48, annualRatePct = 8.9 }) {
  const safePrice = Math.max(0, Number(price) || 0);
  const safeDown = Math.min(safePrice, Math.max(0, Number(downPayment) || 0));
  const safeMonths = Math.max(1, Math.min(96, parseInt(months, 10) || 48));
  const safeRate = Math.max(0, Math.min(45, Number(annualRatePct) || 0));
  const loanAmount = Math.max(0, Math.round(safePrice - safeDown));

  if (loanAmount === 0) {
    return { loanAmount: 0, monthly: 0, totalInterest: 0, totalPayment: 0, downPayment: safeDown, downPaymentPct: safePrice > 0 ? Math.round((safeDown / safePrice) * 100) : 0 };
  }

  let monthly = 0;
  if (safeRate === 0) {
    monthly = Math.round(loanAmount / safeMonths);
  } else {
    const r = (safeRate / 100) / 12;
    monthly = Math.round((loanAmount * r * Math.pow(1 + r, safeMonths)) / (Math.pow(1 + r, safeMonths) - 1));
  }
  const totalPayment = monthly * safeMonths;
  const totalInterest = Math.max(0, totalPayment - loanAmount);
  const downPaymentPct = safePrice > 0 ? Math.round((safeDown / safePrice) * 100) : 0;

  return { loanAmount, monthly, totalInterest, totalPayment, downPayment: safeDown, downPaymentPct };
}

export function buildAmortizationSchedule({ loanAmount, months, annualRatePct }) {
  const principalTotal = Math.max(0, Number(loanAmount) || 0);
  const n = Math.max(1, Math.min(96, parseInt(months, 10) || 48));
  const r = Math.max(0, Number(annualRatePct) || 0) / 100 / 12;

  const schedule = [];
  if (principalTotal === 0) return schedule;

  const pmt = r === 0
    ? principalTotal / n
    : (principalTotal * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);

  let balance = principalTotal;
  for (let period = 1; period <= n; period++) {
    const interest = balance * r;
    const principal = period === n ? balance : Math.min(balance, Math.max(0, pmt - interest));
    const payment = principal + interest;
    balance = Math.max(0, balance - principal);
    schedule.push({
      month: period,
      payment: Math.round(payment),
      principal: Math.round(principal),
      interest: Math.round(interest),
      balance: Math.round(balance)
    });
  }
  return schedule;
}

export const COMMERCIAL_TIMELINE_STAGES = [
  { code: 'SOLICITUD', label: 'Solicitud Recibida', order: 1 },
  { code: 'ASESOR_ASIGNADO', label: 'Asesor Concierge Asignado', order: 2 },
  { code: 'COTIZACION', label: 'Cotización Formal', order: 3 },
  { code: 'RESERVA', label: 'Unidad Separada', order: 4 },
  { code: 'FINANCIAMIENTO', label: 'Evaluación Financiera', order: 5 },
  { code: 'VENTA', label: 'Cierre de Venta', order: 6 },
  { code: 'DOCUMENTACION', label: 'Documentación Legal', order: 7 },
  { code: 'PREPARACION', label: 'Preparación en Taller', order: 8 },
  { code: 'ENTREGA_PROGRAMADA', label: 'Entrega Programada', order: 9 },
  { code: 'ENTREGADO', label: 'Vehículo Entregado', order: 10 }
];
