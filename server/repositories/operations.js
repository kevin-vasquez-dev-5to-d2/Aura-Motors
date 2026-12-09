/**
 * AURA MOTORS — REPOSITORIO OPERATIVO Y FINANCIERO ENTERPRISE
 * Concentra reglas atómicas para citas, reservas, compras de flota, gastos,
 * rentabilidad real, comisiones, traslados entre sedes, entregas, trade-in y posventa.
 */
import { generateId } from '../store.js';
import { normalizeAppointmentType, normalizeVin, formatMileage } from '../services/util.js';

export function buildEnterpriseProfitabilitySummary(db, filters = {}) {
  const purchasesByVehicle = new Map();
  (db.purchases || []).forEach((p) => {
    if (p.vehicleId) {
      purchasesByVehicle.set(p.vehicleId, (purchasesByVehicle.get(p.vehicleId) || 0) + (Number(p.purchaseCostRd) || 0));
    }
  });

  const expensesByVehicle = new Map();
  let generalExpensesRd = 0;
  (db.expenses || []).forEach((e) => {
    const amt = Number(e.amountRd) || 0;
    if (e.vehicleId) {
      expensesByVehicle.set(e.vehicleId, (expensesByVehicle.get(e.vehicleId) || 0) + amt);
    } else {
      generalExpensesRd += amt;
    }
  });

  const commissionsBySale = new Map();
  (db.commissions || []).forEach((c) => {
    if (c.saleId && c.status !== 'ANULADA') {
      commissionsBySale.set(c.saleId, (commissionsBySale.get(c.saleId) || 0) + (Number(c.commissionAmountRd) || 0));
    }
  });

  const items = (db.vehicles || [])
    .filter((v) => {
      if (filters.brand && filters.brand !== 'all' && String(v.brand).toLowerCase() !== filters.brand.toLowerCase()) return false;
      if (filters.status && filters.status !== 'all' && v.status !== filters.status) return false;
      return true;
    })
    .map((v) => {
      const purchaseCostRd = purchasesByVehicle.get(v.id) || Number(v.acquisitionCostRd) || 0;
      const directExpensesRd = expensesByVehicle.get(v.id) || 0;
      const sale = (db.sales || []).find((s) => s.vehicleId === v.id);
      const commissionRd = sale ? (commissionsBySale.get(sale.id) || 0) : 0;
      const saleOrListPriceRd = sale ? Number(sale.salePrice) : Number(v.priceNumeric || 0);
      const totalCostRd = purchaseCostRd + directExpensesRd + commissionRd;
      const hasCostBasis = purchaseCostRd > 0 || directExpensesRd > 0;
      const netMarginRd = hasCostBasis ? (saleOrListPriceRd - totalCostRd) : null;
      const marginPct = hasCostBasis && saleOrListPriceRd > 0
        ? Math.round(((saleOrListPriceRd - totalCostRd) / saleOrListPriceRd) * 1000) / 10
        : null;

      return {
        vehicleId: v.id,
        sku: v.sku,
        title: v.title,
        brand: v.brand,
        location: v.location,
        status: v.status,
        realized: Boolean(sale),
        saleCode: sale?.code || null,
        saleOrListPriceRd,
        purchaseCostRd,
        directExpensesRd,
        commissionRd,
        totalCostRd,
        hasCostBasis,
        netMarginRd,
        marginPct
      };
    });

  const realizedItems = items.filter((i) => i.realized && i.hasCostBasis);
  const estimatedItems = items.filter((i) => !i.realized && i.hasCostBasis);

  return {
    summary: {
      totalRealizedMarginRd: realizedItems.reduce((acc, i) => acc + (i.netMarginRd || 0), 0),
      totalEstimatedMarginRd: estimatedItems.reduce((acc, i) => acc + (i.netMarginRd || 0), 0),
      totalPurchaseInvestmentRd: items.reduce((acc, i) => acc + i.purchaseCostRd, 0),
      totalDirectExpensesRd: items.reduce((acc, i) => acc + i.directExpensesRd, 0),
      totalGeneralExpensesRd: generalExpensesRd,
      totalCommissionsRd: items.reduce((acc, i) => acc + i.commissionRd, 0),
      unitsWithCostBasis: items.filter((i) => i.hasCostBasis).length,
      totalUnits: items.length
    },
    items
  };
}

export function validateAppointmentUpdateOrCreate(db, payload, { isCreate = false, currentAppt = null } = {}) {
  const b = payload || {};
  const rawType = b.type !== undefined ? b.type : b.typeCode;

  let resolvedType = currentAppt ? { enumValue: currentAppt.typeCode, label: currentAppt.type } : { enumValue: 'VISITA_PRIVADA', label: 'Visita Privada' };
  if (rawType !== undefined && String(rawType).trim() !== '') {
    const norm = normalizeAppointmentType(rawType, { allowReservation: false });
    if (!norm.enumValue) {
      return {
        error: 'Tipo de cita inválido. Seleccione Prueba de Manejo, Visita Privada, Entrega de Vehículo, Seguimiento o Inspección Técnica Atelier (no utilice Reserva de compra).',
        status: 400
      };
    }
    resolvedType = norm;
  }

  let scheduledIso = currentAppt ? currentAppt.scheduledAt : null;
  if (b.scheduledAt !== undefined && b.scheduledAt !== null && String(b.scheduledAt).trim() !== '') {
    const parsedDate = new Date(b.scheduledAt);
    if (Number.isNaN(parsedDate.getTime())) {
      return { error: 'La fecha y hora seleccionada no es válida.', status: 400 };
    }
    const nextIso = parsedDate.toISOString();
    const isDateActuallyChanged = !currentAppt || new Date(currentAppt.scheduledAt).getTime() !== parsedDate.getTime();
    if (isCreate || isDateActuallyChanged) {
      if (parsedDate.getTime() < Date.now() - 5 * 60 * 1000) {
        return { error: 'No puede programar ni reprogramar una cita en una fecha u hora pasada.', status: 400 };
      }
      const vehicleId = b.vehicleId || currentAppt?.vehicleId;
      const conflict = (db.appointments || []).find((a) => {
        if (currentAppt && a.id === currentAppt.id) return false;
        if (a.status === 'Cancelada' || a.status === 'Completada') return false;
        return a.vehicleId === vehicleId && Math.abs(new Date(a.scheduledAt).getTime() - parsedDate.getTime()) < 60 * 60 * 1000;
      });
      if (conflict) {
        return {
          error: `Conflicto de horario: la unidad ya posee la cita ${conflict.code} en esa franja horaria.`,
          status: 409
        };
      }
    }
    scheduledIso = nextIso;
  } else if (isCreate) {
    return { error: 'La fecha y hora de la cita es obligatoria.', status: 400 };
  }

  return {
    type: resolvedType.label,
    typeCode: resolvedType.enumValue,
    scheduledAt: scheduledIso
  };
}

export function registerVehicleIntakeFromPurchase(db, { supplier, purchaseInput, actor }) {
  const vin = normalizeVin(purchaseInput.vin);
  if (!vin || vin.length < 11) {
    return { error: 'El VIN debe tener al menos 11 caracteres alfanuméricos válidos.', status: 400 };
  }
  const existingVin = (db.vehicles || []).find((v) => normalizeVin(v.vin) === vin);
  if (existingVin) {
    return { error: `Ya existe una unidad ingresada con el VIN ${vin} (${existingVin.sku}).`, status: 409 };
  }

  const purchaseCostRd = Math.max(50000, Number(purchaseInput.purchaseCostRd) || 0);
  const salePriceRd = Math.max(purchaseCostRd, Number(purchaseInput.listPriceRd) || Math.round(purchaseCostRd * 1.18));
  const year = parseInt(purchaseInput.year, 10) || new Date().getFullYear();
  const category = purchaseInput.category === 'Nuevo' ? 'Nuevo' : 'Usado';
  const mileageNumeric = category === 'Nuevo' ? 0 : Math.max(0, parseInt(purchaseInput.mileageNumeric, 10) || 0);

  let sku = String(purchaseInput.sku || '').trim().toUpperCase();
  if (sku && db.vehicles.some((v) => String(v.sku || '').toUpperCase() === sku)) {
    return { error: `El SKU ${sku} ya está en uso en el inventario.`, status: 409 };
  }
  if (!sku) {
    let seq = (db.vehicles || []).length + 1;
    do {
      sku = `AM-${year}-${String(seq).padStart(2, '0')}`;
      seq += 1;
    } while (db.vehicles.some((v) => String(v.sku || '').toUpperCase() === sku));
  }

  const brand = String(purchaseInput.brand || '').trim();
  const model = String(purchaseInput.model || '').trim();
  const title = String(purchaseInput.title || `${brand} ${model} ${year}`).trim();
  const now = new Date().toISOString();

  const vehicle = {
    id: generateId('veh'),
    sku,
    vin,
    title,
    brand,
    model,
    year,
    priceNumeric: Math.round(salePriceRd),
    acquisitionCostRd: Math.round(purchaseCostRd),
    mileageNumeric,
    mileageText: formatMileage(mileageNumeric),
    power: String(purchaseInput.power || '200 CV').trim(),
    transmission: String(purchaseInput.transmission || 'Automática').trim(),
    category,
    bodyType: String(purchaseInput.bodyType || 'suv jeepeta').trim().toLowerCase(),
    location: String(purchaseInput.location || 'Santo Domingo').trim(),
    traction: String(purchaseInput.traction || '4x4 / AWD').trim(),
    fuel: String(purchaseInput.fuel || 'Gasolina').trim(),
    capacity: String(purchaseInput.capacity || '5 Pasajeros').trim(),
    status: purchaseInput.initialStatus === 'Disponible' ? 'Disponible' : 'En Preparación',
    published: Boolean(purchaseInput.publishImmediately),
    featured: false,
    inspectionCertified: category === 'Nuevo',
    inspectionScore: category === 'Nuevo' ? 150 : null,
    views: 0,
    image: purchaseInput.image || '/src/assets/images/toyota_prado_txl_1794259287371.jpg',
    gallery: [purchaseInput.image || '/src/assets/images/toyota_prado_txl_1794259287371.jpg'],
    audios: [],
    videos: [],
    description: String(purchaseInput.description || `${title} adquirido mediante compra formal a proveedor ${supplier.name}.`).trim(),
    createdAt: now,
    updatedAt: now
  };

  const purchase = {
    id: generateId('cmp'),
    code: `CMP-2026-${String((db.purchases || []).length + 1).padStart(4, '0')}`,
    supplierId: supplier.id,
    supplierName: supplier.name,
    vehicleId: vehicle.id,
    vehicleSku: vehicle.sku,
    vehicleTitle: vehicle.title,
    vin: vehicle.vin,
    purchaseCostRd: Math.round(purchaseCostRd),
    listPriceRd: Math.round(salePriceRd),
    invoiceRef: String(purchaseInput.invoiceRef || '').trim(),
    paymentTerms: String(purchaseInput.paymentTerms || 'Transferencia Bancaria').trim(),
    purchasedAt: purchaseInput.purchasedAt ? new Date(purchaseInput.purchasedAt).toISOString() : now,
    registeredByUserId: actor?.id || null,
    registeredByName: actor?.name || 'Admin',
    notes: String(purchaseInput.notes || '').trim(),
    createdAt: now
  };

  db.vehicles.unshift(vehicle);
  db.purchases.unshift(purchase);

  return { vehicle, purchase };
}
