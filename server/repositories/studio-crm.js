/**
 * AURA MOTORS — REPOSITORIO AURA STUDIO & CRM AVANZADO
 * Valida en servidor precios, compatibilidades, oportunidades Kanban,
 * autorizaciones sin autoaprobación, pruebas de manejo y proyección Showroom segura.
 */
import { generateId } from '../store.js';

export const OPPORTUNITY_STAGES = [
  { code: 'NUEVO_LEAD', label: 'Nuevo Lead', probability: 15, order: 1 },
  { code: 'CONTACTO_REALIZADO', label: 'Contacto Realizado', probability: 30, order: 2 },
  { code: 'CITA_AGENDADA', label: 'Cita / Test Drive', probability: 50, order: 3 },
  { code: 'NEGOCIACION', label: 'Negociación / Cotización', probability: 75, order: 4 },
  { code: 'RESERVADA', label: 'Unidad Reservada', probability: 90, order: 5 },
  { code: 'GANADA', label: 'Cierre Ganado', probability: 100, order: 6 },
  { code: 'PERDIDA', label: 'Perdida / Descartada', probability: 0, order: 7 }
];

export function evaluateStudioConfiguration(db, { modelId, selectedOptionIds = [] }) {
  const model = (db.studioModels || []).find((m) => m.id === modelId && m.active !== false);
  if (!model) {
    return { valid: false, error: 'El modelo configurable seleccionado no existe o no está disponible.', status: 404 };
  }

  const groups = [...(db.studioOptionGroups || [])]
    .filter((g) => g.active !== false)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const optionById = new Map((db.studioOptions || []).map((o) => [o.id, o]));
  const modelOptMap = new Map(
    (db.studioModelOptions || [])
      .filter((mo) => mo.modelId === model.id && mo.available !== false)
      .map((mo) => [mo.optionId, mo])
  );

  // Deduplicar selección y validar que pertenezcan al modelo
  const uniqueIds = Array.from(new Set((Array.isArray(selectedOptionIds) ? selectedOptionIds : []).filter(Boolean)));
  const resolvedItems = [];

  for (const optId of uniqueIds) {
    const mo = modelOptMap.get(optId);
    const opt = optionById.get(optId);
    if (!mo || !opt || opt.active === false) {
      return {
        valid: false,
        error: `La opción seleccionada (${opt?.name || optId}) no pertenece o no está habilitada para ${model.brand} ${model.model}.`,
        status: 400
      };
    }
    resolvedItems.push({
      optionId: opt.id,
      groupId: opt.groupId,
      code: opt.code,
      name: opt.name,
      swatchHex: opt.swatchHex || null,
      priceRd: Math.max(0, Number(mo.priceRd) || 0)
    });
  }

  // Si un grupo obligatorio no recibió selección, aplicar opción por defecto si existe o validar
  for (const grp of groups) {
    const countInGroup = resolvedItems.filter((i) => i.groupId === grp.id).length;
    if (countInGroup === 0 && (grp.minSelect || 0) >= 1) {
      const defaultOpt = (db.studioModelOptions || []).find((mo) => {
        if (mo.modelId !== model.id || !mo.isDefault || mo.available === false) return false;
        const opt = optionById.get(mo.optionId);
        return opt && opt.groupId === grp.id;
      });
      if (defaultOpt) {
        const opt = optionById.get(defaultOpt.optionId);
        resolvedItems.push({
          optionId: opt.id,
          groupId: opt.groupId,
          code: opt.code,
          name: opt.name,
          swatchHex: opt.swatchHex || null,
          priceRd: Math.max(0, Number(defaultOpt.priceRd) || 0)
        });
      }
    }
    const finalCount = resolvedItems.filter((i) => i.groupId === grp.id).length;
    if (grp.maxSelect && finalCount > grp.maxSelect) {
      return {
        valid: false,
        error: `En "${grp.name}" solo puede seleccionar hasta ${grp.maxSelect} opción(es).`,
        status: 400
      };
    }
  }

  // Validar reglas de compatibilidad / dependencia del servidor
  const finalOptionSet = new Set(resolvedItems.map((i) => i.optionId));
  const rules = (db.studioCompatibilityRules || []).filter((r) => r.modelId === model.id);
  const violations = [];

  for (const r of rules) {
    if (!finalOptionSet.has(r.sourceOptionId)) continue;
    if (r.ruleType === 'INCOMPATIBLE' && finalOptionSet.has(r.targetOptionId)) {
      violations.push(r.message);
    }
    if (r.ruleType === 'REQUIERE' && !finalOptionSet.has(r.targetOptionId)) {
      violations.push(r.message);
    }
  }

  if (violations.length > 0) {
    return {
      valid: false,
      error: violations[0],
      violations,
      status: 409
    };
  }

  const optionsTotalRd = resolvedItems.reduce((acc, i) => acc + i.priceRd, 0);
  const basePriceRd = Number(model.basePriceRd) || 0;
  const totalPriceRd = basePriceRd + optionsTotalRd;
  const usdRate = Number(db.settings?.usdExchangeRate) || 60.5;

  return {
    valid: true,
    model,
    selectedOptions: resolvedItems,
    basePriceRd,
    optionsTotalRd,
    totalPriceRd,
    totalPriceUsd: Math.round(totalPriceRd / usdRate)
  };
}

/**
 * Proyección estrictamente sanitizada para modo Aura Digital Showroom:
 * Nunca incluye costos de adquisición, márgenes, comisiones, notas privadas ni otros clientes.
 */
export function buildSanitizedShowroomCatalog(db) {
  const vehicles = (db.vehicles || [])
    .filter((v) => v.status !== 'Oculto')
    .map((v) => ({
      id: v.id,
      sku: v.sku,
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
      inspectionCertified: Boolean(v.inspectionCertified),
      inspectionScore: v.inspectionScore || null,
      image: v.image,
      gallery: Array.isArray(v.gallery) && v.gallery.length ? v.gallery : [v.image].filter(Boolean),
      audios: (db.vehicleAudios || []).filter((a) => a.vehicleId === v.id),
      videos: (db.vehicleVideos || []).filter((vid) => vid.vehicleId === v.id),
      description: v.description || ''
    }));

  const promotions = (db.promotions || [])
    .filter((p) => p.active !== false && (!p.endsAt || new Date(p.endsAt).getTime() >= Date.now()))
    .map((p) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      discountPct: p.discountPct || 0,
      discountFixedRd: p.discountFixedRd || 0,
      endsAt: p.endsAt || null
    }));

  return {
    showroomMode: true,
    referenceRate: Number(db.settings?.referenceInterestRate) || 8.9,
    usdExchangeRate: Number(db.settings?.usdExchangeRate) || 60.5,
    vehicles,
    promotions
  };
}

export function createOpportunityRecord(db, { client, vehicle, advisor, title, estimatedValueRd, source, notes }) {
  const stageMeta = OPPORTUNITY_STAGES[0];
  const value = Math.max(0, Number(estimatedValueRd) || Number(vehicle?.priceNumeric) || 0);
  const now = new Date().toISOString();
  const opp = {
    id: generateId('opp'),
    code: `OPP-2026-${String((db.opportunities || []).length + 1).padStart(4, '0')}`,
    title: String(title || `${client.name} · ${vehicle?.title || 'Asesoría Aura'}`).trim(),
    clientId: client.id,
    clientName: client.name,
    vehicleId: vehicle?.id || null,
    vehicleTitle: vehicle?.title || 'Por definir',
    advisorId: advisor.id,
    advisorName: advisor.name,
    stageCode: stageMeta.code,
    stageLabel: stageMeta.label,
    probabilityPct: stageMeta.probability,
    estimatedValueRd: value,
    weightedValueRd: Math.round((value * stageMeta.probability) / 100),
    source: String(source || 'Employee Workspace').trim(),
    lossReasonCode: null,
    lossReasonLabel: null,
    notes: String(notes || '').trim(),
    history: [
      {
        stageCode: stageMeta.code,
        stageLabel: stageMeta.label,
        actorName: advisor.name,
        note: 'Oportunidad abierta en pipeline comercial.',
        at: now
      }
    ],
    createdAt: now,
    updatedAt: now
  };
  db.opportunities.unshift(opp);
  return opp;
}
