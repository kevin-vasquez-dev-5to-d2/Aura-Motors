/**
 * AURA MOTORS — MÓDULOS ENTERPRISE ADMIN (/api/admin/*)
 * Proveedores, Compras con alta atómica al inventario, Gastos, Rentabilidad real,
 * Comisiones y Metas, Traslados entre sedes (sin doble disponibilidad), Entregas,
 * Trade-In, Promociones con elegibilidad real y Posventa.
 */
import express from 'express';
import { loadDb, saveDb, appendAudit, generateId } from './store.js';
import { hasPermission } from './auth.js';
import {
  buildEnterpriseProfitabilitySummary,
  registerVehicleIntakeFromPurchase
} from './repositories/operations.js';
import { formatPriceRd } from './services/util.js';

export function createEnterpriseAdminRouter(shared = {}) {
  const { emitNotification, buildPermissionDeniedPayload } = shared;
  const router = express.Router();

  function requireAdminPerm(perm, label) {
    return (req, res, next) => {
      if (!req.user) return res.status(401).json({ error: 'Autenticación requerida.' });
      if (!hasPermission(req.user, perm)) {
        return res.status(403).json(
          buildPermissionDeniedPayload
            ? buildPermissionDeniedPayload(req.user, perm, label || perm)
            : { error: 'Permisos insuficientes.' }
        );
      }
      next();
    };
  }

  // =========================================================================
  // 1. PROVEEDORES
  // =========================================================================
  router.get('/suppliers', requireAdminPerm('suppliers:read', 'Consultar proveedores'), (req, res) => {
    const db = loadDb();
    return res.json({ suppliers: db.suppliers || [] });
  });

  router.post('/suppliers', requireAdminPerm('suppliers:write', 'Registrar proveedor'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const name = String(b.name || '').trim();
    if (name.length < 2) return res.status(400).json({ error: 'El nombre o razón social del proveedor es obligatorio.' });

    const now = new Date().toISOString();
    const supplier = {
      id: generateId('prv'),
      code: `PRV-${String((db.suppliers || []).length + 1).padStart(4, '0')}`,
      name,
      taxId: String(b.taxId || '').trim(),
      type: String(b.type || 'Importador / Concesionario').trim(),
      contactName: String(b.contactName || '').trim(),
      phone: String(b.phone || '').trim(),
      email: String(b.email || '').trim().toLowerCase(),
      country: String(b.country || 'República Dominicana').trim(),
      active: true,
      notes: String(b.notes || '').trim(),
      createdAt: now,
      updatedAt: now
    };
    db.suppliers.unshift(supplier);
    appendAudit(db, req.user, 'CREATE', 'proveedor', supplier.id, `Registró proveedor ${supplier.name}.`);
    await saveDb();
    return res.status(201).json({ supplier });
  });

  router.patch('/suppliers/:id', requireAdminPerm('suppliers:write', 'Actualizar proveedor'), async (req, res) => {
    const db = loadDb();
    const s = (db.suppliers || []).find((x) => x.id === req.params.id);
    if (!s) return res.status(404).json({ error: 'Proveedor no encontrado.' });
    const b = req.body || {};
    Object.assign(s, {
      name: b.name !== undefined ? String(b.name).trim() : s.name,
      taxId: b.taxId !== undefined ? String(b.taxId).trim() : s.taxId,
      type: b.type !== undefined ? String(b.type).trim() : s.type,
      contactName: b.contactName !== undefined ? String(b.contactName).trim() : s.contactName,
      phone: b.phone !== undefined ? String(b.phone).trim() : s.phone,
      email: b.email !== undefined ? String(b.email).trim().toLowerCase() : s.email,
      active: typeof b.active === 'boolean' ? b.active : s.active,
      notes: b.notes !== undefined ? String(b.notes).trim() : s.notes,
      updatedAt: new Date().toISOString()
    });
    appendAudit(db, req.user, 'UPDATE', 'proveedor', s.id, `Actualizó proveedor ${s.name}.`);
    await saveDb();
    return res.json({ supplier: s });
  });

  // =========================================================================
  // 2. COMPRAS DE VEHÍCULOS (ALTA ATÓMICA SIN DUPLICAR VIN/SKU)
  // =========================================================================
  router.get('/purchases', requireAdminPerm('purchases:read', 'Consultar compras de inventario'), (req, res) => {
    const db = loadDb();
    return res.json({ purchases: db.purchases || [], suppliers: db.suppliers || [] });
  });

  router.post('/purchases', requireAdminPerm('purchases:write', 'Registrar compra de unidad'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const supplier = (db.suppliers || []).find((s) => s.id === b.supplierId && s.active !== false);
    if (!supplier) return res.status(400).json({ error: 'Debe seleccionar un proveedor activo válido.' });
    if (!b.brand || !b.model || !b.vin || !b.purchaseCostRd) {
      return res.status(400).json({ error: 'Marca, modelo, VIN y costo de adquisición son obligatorios.' });
    }

    const result = registerVehicleIntakeFromPurchase(db, {
      supplier,
      purchaseInput: b,
      actor: req.user
    });
    if (result.error) {
      return res.status(result.status || 400).json({ error: result.error });
    }

    appendAudit(
      db,
      req.user,
      'PURCHASE_INTAKE',
      'compra',
      result.purchase.id,
      `Compra ${result.purchase.code} ingresó ${result.vehicle.title} (${result.vehicle.vin}) por ${formatPriceRd(result.purchase.purchaseCostRd)}.`
    );
    await saveDb();
    return res.status(201).json(result);
  });

  // =========================================================================
  // 3. GASTOS OPERATIVOS Y DE VEHÍCULOS + RENTABILIDAD REAL
  // =========================================================================
  router.get('/expenses', requireAdminPerm('expenses:read', 'Consultar gastos operativos'), (req, res) => {
    const db = loadDb();
    return res.json({
      expenses: db.expenses || [],
      categories: db.expenseCategories || []
    });
  });

  router.post('/expenses', requireAdminPerm('expenses:write', 'Registrar gasto'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const amountRd = Number(b.amountRd);
    if (!amountRd || amountRd <= 0) {
      return res.status(400).json({ error: 'El monto del gasto en RD$ debe ser mayor a 0.' });
    }
    const category = (db.expenseCategories || []).find((c) => c.id === b.categoryId) || {
      id: 'cat_exp_prep',
      name: String(b.categoryName || 'Gasto Operativo').trim()
    };
    const vehicle = b.vehicleId ? (db.vehicles || []).find((v) => v.id === b.vehicleId) : null;

    const expense = {
      id: generateId('exp'),
      code: `GAS-2026-${String((db.expenses || []).length + 1).padStart(4, '0')}`,
      categoryId: category.id,
      categoryName: category.name,
      vehicleId: vehicle ? vehicle.id : null,
      vehicleTitle: vehicle ? vehicle.title : null,
      sede: String(b.sede || vehicle?.location || 'Santo Domingo').trim(),
      amountRd: Math.round(amountRd),
      vendor: String(b.vendor || '').trim(),
      invoiceRef: String(b.invoiceRef || '').trim(),
      description: String(b.description || 'Gasto registrado').trim(),
      incurredAt: b.incurredAt ? new Date(b.incurredAt).toISOString() : new Date().toISOString(),
      createdByUserId: req.user.id,
      createdByName: req.user.name,
      createdAt: new Date().toISOString()
    };

    db.expenses.unshift(expense);
    appendAudit(db, req.user, 'CREATE', 'gasto', expense.id, `Registró gasto ${expense.code} (${formatPriceRd(expense.amountRd)}).`);
    await saveDb();
    return res.status(201).json({ expense });
  });

  router.get('/profitability', requireAdminPerm('profitability:read', 'Consultar rentabilidad real'), (req, res) => {
    const db = loadDb();
    const result = buildEnterpriseProfitabilitySummary(db, {
      brand: req.query.brand || 'all',
      status: req.query.status || 'all'
    });
    return res.json(result);
  });

  // =========================================================================
  // 4. COMISIONES Y METAS DE EMPLEADOS
  // =========================================================================
  router.get('/commissions', requireAdminPerm('commissions:read', 'Consultar comisiones y metas'), (req, res) => {
    const db = loadDb();
    return res.json({
      commissions: db.commissions || [],
      policies: db.commissionPolicies || [],
      goals: db.employeeGoals || []
    });
  });

  router.post('/commissions', requireAdminPerm('commissions:write', 'Generar o registrar comisión'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const sale = (db.sales || []).find((s) => s.id === b.saleId);
    if (!sale) return res.status(400).json({ error: 'Debe seleccionar una venta válida.' });
    if ((db.commissions || []).some((c) => c.saleId === sale.id && c.status !== 'ANULADA')) {
      return res.status(409).json({ error: 'Esta venta ya posee una comisión activa generada.' });
    }

    const policy = (db.commissionPolicies || []).find((p) => p.id === b.policyId) || (db.commissionPolicies || [])[0] || { id: 'pol_std', name: 'Estándar 2.5%', pct: 2.5, fixedBonusRd: 0 };
    const ratePct = b.ratePct !== undefined ? Math.max(0, Number(b.ratePct)) : Number(policy.pct || 2.5);
    const bonusRd = b.bonusRd !== undefined ? Math.max(0, Number(b.bonusRd)) : Number(policy.fixedBonusRd || 0);
    const commissionAmountRd = Math.round((Number(sale.salePrice) * ratePct) / 100 + bonusRd);

    const commission = {
      id: generateId('com'),
      code: `COM-2026-${String((db.commissions || []).length + 1).padStart(4, '0')}`,
      saleId: sale.id,
      saleCode: sale.code,
      vehicleTitle: sale.vehicleTitle,
      advisorId: sale.advisorId || b.advisorId || null,
      advisorName: sale.advisorName || 'Asesor',
      policyId: policy.id,
      policyName: policy.name,
      salePriceRd: sale.salePrice,
      ratePct,
      bonusRd,
      commissionAmountRd,
      status: 'PENDIENTE',
      createdAt: new Date().toISOString()
    };

    db.commissions.unshift(commission);
    appendAudit(db, req.user, 'CREATE', 'comision', commission.id, `Calculó comisión ${commission.code} por ${formatPriceRd(commissionAmountRd)}.`);
    await saveDb();
    return res.status(201).json({ commission });
  });

  router.patch('/commissions/:id', requireAdminPerm('commissions:write', 'Aprobar o liquidar comisión'), async (req, res) => {
    const db = loadDb();
    const com = (db.commissions || []).find((c) => c.id === req.params.id);
    if (!com) return res.status(404).json({ error: 'Comisión no encontrada.' });
    const status = String(req.body?.status || '').toUpperCase();
    if (!['PENDIENTE', 'APROBADA', 'LIQUIDADA', 'ANULADA'].includes(status)) {
      return res.status(400).json({ error: 'Estado de comisión inválido.' });
    }
    com.status = status;
    com.updatedAt = new Date().toISOString();
    appendAudit(db, req.user, 'STATUS_CHANGE', 'comision', com.id, `Comisión ${com.code} marcada como ${status}.`);
    await saveDb();
    return res.json({ commission: com });
  });

  router.post('/goals', requireAdminPerm('commissions:write', 'Asignar meta comercial a empleado'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const advisor = (db.users || []).find((u) => u.id === b.advisorId);
    if (!advisor) return res.status(400).json({ error: 'Debe seleccionar un asesor válido.' });

    const goal = {
      id: generateId('gol'),
      advisorId: advisor.id,
      advisorName: advisor.name,
      periodLabel: String(b.periodLabel || new Date().toISOString().slice(0, 7)).trim(),
      targetUnits: Math.max(1, parseInt(b.targetUnits, 10) || 4),
      targetRevenueRd: Math.max(500000, Number(b.targetRevenueRd) || 8000000),
      createdAt: new Date().toISOString()
    };
    db.employeeGoals.unshift(goal);
    appendAudit(db, req.user, 'CREATE', 'meta', goal.id, `Asignó meta ${goal.periodLabel} a ${advisor.name}.`);
    await saveDb();
    return res.status(201).json({ goal });
  });

  // =========================================================================
  // 5. TRASLADOS ENTRE SEDES (BLOQUEA DISPONIBILIDAD DUAL DURANTE TRÁNSITO)
  // =========================================================================
  router.get('/transfers', requireAdminPerm('transfers:read', 'Consultar traslados entre sedes'), (req, res) => {
    const db = loadDb();
    return res.json({ transfers: db.transfers || [] });
  });

  router.post('/transfers', requireAdminPerm('transfers:write', 'Crear traslado entre sedes'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const vehicle = (db.vehicles || []).find((v) => v.id === b.vehicleId);
    if (!vehicle) return res.status(404).json({ error: 'Vehículo no encontrado.' });
    if (vehicle.status === 'Vendido') {
      return res.status(409).json({ error: 'No se puede trasladar un vehículo vendido.' });
    }
    const destinationLocation = String(b.destinationLocation || '').trim();
    if (!destinationLocation || destinationLocation.toLowerCase() === String(vehicle.location || '').toLowerCase()) {
      return res.status(400).json({ error: 'La sede de destino debe ser distinta a la sede actual del vehículo.' });
    }

    const now = new Date().toISOString();
    const transfer = {
      id: generateId('trs'),
      code: `TRS-2026-${String((db.transfers || []).length + 1).padStart(4, '0')}`,
      vehicleId: vehicle.id,
      vehicleSku: vehicle.sku,
      vehicleTitle: vehicle.title,
      originLocation: vehicle.location,
      destinationLocation,
      previousVehicleStatus: vehicle.status,
      reason: String(b.reason || 'Rebalanceo de inventario entre sedes').trim(),
      status: 'EN_TRANSITO',
      dispatchedByName: req.user.name,
      dispatchedAt: now,
      receivedAt: null,
      createdAt: now
    };

    // Durante el traslado, el vehículo no queda disponible en ninguna sede simultáneamente
    vehicle.status = 'En Tránsito';
    vehicle.updatedAt = now;
    db.transfers.unshift(transfer);

    appendAudit(db, req.user, 'TRANSFER_DISPATCH', 'traslado', transfer.id, `Despachó ${vehicle.title} de ${transfer.originLocation} a ${destinationLocation}.`);
    await saveDb();
    return res.status(201).json({ transfer, vehicle });
  });

  router.patch('/transfers/:id', requireAdminPerm('transfers:write', 'Recibir o cancelar traslado'), async (req, res) => {
    const db = loadDb();
    const transfer = (db.transfers || []).find((t) => t.id === req.params.id);
    if (!transfer) return res.status(404).json({ error: 'Traslado no encontrado.' });
    const status = String(req.body?.status || '').toUpperCase();
    if (!['RECIBIDO', 'CANCELADO'].includes(status)) {
      return res.status(400).json({ error: 'Acción inválida. Use RECIBIDO o CANCELADO.' });
    }
    if (transfer.status !== 'EN_TRANSITO') {
      return res.status(409).json({ error: 'Solo los traslados EN_TRANSITO pueden recibirse o cancelarse.' });
    }

    const vehicle = (db.vehicles || []).find((v) => v.id === transfer.vehicleId);
    const now = new Date().toISOString();
    transfer.status = status;
    if (status === 'RECIBIDO') {
      transfer.receivedAt = now;
      transfer.receivedByName = req.user.name;
      if (vehicle) {
        vehicle.location = transfer.destinationLocation;
        vehicle.status = transfer.previousVehicleStatus === 'Reservado' ? 'Reservado' : 'Disponible';
        vehicle.updatedAt = now;
      }
    } else if (vehicle) {
      vehicle.status = transfer.previousVehicleStatus || 'Disponible';
      vehicle.updatedAt = now;
    }

    appendAudit(db, req.user, 'TRANSFER_UPDATE', 'traslado', transfer.id, `Traslado ${transfer.code} → ${status}.`);
    await saveDb();
    return res.json({ transfer, vehicle });
  });

  // =========================================================================
  // 6. ENTREGAS, TRADE-IN ADMIN, PROMOCIONES Y POSVENTA
  // =========================================================================
  router.get('/deliveries', requireAdminPerm('deliveries:read', 'Consultar entregas'), (req, res) => {
    const db = loadDb();
    return res.json({ deliveries: db.deliveries || [], sales: db.sales || [] });
  });

  router.post('/deliveries', requireAdminPerm('deliveries:write', 'Programar entrega oficial'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const sale = (db.sales || []).find((s) => s.id === b.saleId);
    if (!sale) return res.status(400).json({ error: 'Toda entrega debe estar vinculada a una venta cerrada válida.' });

    const now = new Date().toISOString();
    const delivery = {
      id: generateId('ent'),
      code: `ENT-2026-${String((db.deliveries || []).length + 1).padStart(4, '0')}`,
      saleId: sale.id,
      saleCode: sale.code,
      clientId: sale.clientId,
      clientName: sale.clientName,
      vehicleId: sale.vehicleId,
      vehicleTitle: sale.vehicleTitle,
      showroom: String(b.showroom || sale.showroom || 'Atelier Piantini').trim(),
      scheduledAt: b.scheduledAt ? new Date(b.scheduledAt).toISOString() : now,
      status: 'PROGRAMADA',
      checklist: {
        keysDelivered: Boolean(b.checklist?.keysDelivered),
        matriculaVerified: Boolean(b.checklist?.matriculaVerified),
        detailingApproved: Boolean(b.checklist?.detailingApproved),
        insuranceActive: Boolean(b.checklist?.insuranceActive)
      },
      notes: String(b.notes || '').trim(),
      createdAt: now,
      completedAt: null
    };
    db.deliveries.unshift(delivery);
    appendAudit(db, req.user, 'CREATE', 'entrega', delivery.id, `Programó entrega ${delivery.code} para ${sale.clientName}.`);
    await saveDb();
    return res.status(201).json({ delivery });
  });

  router.patch('/deliveries/:id', requireAdminPerm('deliveries:write', 'Actualizar o confirmar entrega'), async (req, res) => {
    const db = loadDb();
    const delivery = (db.deliveries || []).find((d) => d.id === req.params.id);
    if (!delivery) return res.status(404).json({ error: 'Entrega no encontrada.' });
    const b = req.body || {};
    if (b.status && ['PROGRAMADA', 'PREPARACION', 'ENTREGADO', 'REPROGRAMADA'].includes(b.status)) {
      delivery.status = b.status;
      if (b.status === 'ENTREGADO') delivery.completedAt = new Date().toISOString();
    }
    if (b.checklist) delivery.checklist = { ...delivery.checklist, ...b.checklist };
    if (b.notes !== undefined) delivery.notes = String(b.notes).trim();
    appendAudit(db, req.user, 'UPDATE', 'entrega', delivery.id, `Entrega ${delivery.code} → ${delivery.status}.`);
    await saveDb();
    return res.json({ delivery });
  });

  router.get('/trade-in', requireAdminPerm('tradein:read', 'Consultar tasaciones Trade-In'), (req, res) => {
    const db = loadDb();
    return res.json({ tradeIns: db.tradeIns || [] });
  });

  router.patch('/trade-in/:id', requireAdminPerm('tradein:write', 'Evaluar y emitir oferta Trade-In'), async (req, res) => {
    const db = loadDb();
    const trd = (db.tradeIns || []).find((t) => t.id === req.params.id);
    if (!trd) return res.status(404).json({ error: 'Solicitud Trade-In no encontrada.' });

    const b = req.body || {};
    const now = new Date().toISOString();
    if (b.offerAmountRd !== undefined) {
      const amt = Number(b.offerAmountRd);
      if (!amt || amt < 50000) return res.status(400).json({ error: 'El monto de oferta debe ser válido (mín. RD$ 50,000).' });
      trd.offers = trd.offers || [];
      const version = trd.offers.length + 1;
      trd.offers.unshift({
        id: generateId('ofr'),
        version,
        amountRd: Math.round(amt),
        notes: String(b.offerNotes || 'Tasación oficial Atelier').trim(),
        issuedByName: req.user.name,
        status: 'VIGENTE',
        createdAt: now
      });
      trd.status = 'OFERTA_EMITIDA';
      trd.history.unshift({ status: 'OFERTA_EMITIDA', note: `Oferta v${version}: ${formatPriceRd(amt)} por ${req.user.name}`, at: now });
    } else if (b.status) {
      trd.status = String(b.status).toUpperCase();
      trd.history.unshift({ status: trd.status, note: String(b.notes || `Estado actualizado por ${req.user.name}`), at: now });
    }
    trd.updatedAt = now;
    appendAudit(db, req.user, 'TRADEIN_EVAL', 'tradein', trd.id, `Actualizó tasación ${trd.code} (${trd.status}).`);
    if (emitNotification) {
      emitNotification(db, {
        type: 'tradein',
        priority: 'normal',
        title: `Tasación actualizada · ${trd.code}`,
        message: `${trd.clientName} · ${trd.status}`,
        module: 'tradein',
        entityId: trd.id
      });
    }
    await saveDb();
    return res.json({ tradeIn: trd });
  });

  router.get('/promotions', requireAdminPerm('promotions:read', 'Consultar promociones'), (req, res) => {
    const db = loadDb();
    return res.json({ promotions: db.promotions || [] });
  });

  router.post('/promotions', requireAdminPerm('promotions:write', 'Crear promoción comercial'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const title = String(b.title || '').trim();
    if (title.length < 3) return res.status(400).json({ error: 'El título de la promoción es obligatorio.' });

    const promo = {
      id: generateId('prm'),
      code: `PRM-${String((db.promotions || []).length + 1).padStart(3, '0')}`,
      title,
      description: String(b.description || '').trim(),
      discountPct: Math.max(0, Math.min(35, Number(b.discountPct) || 0)),
      discountFixedRd: Math.max(0, Number(b.discountFixedRd) || 0),
      brands: Array.isArray(b.brands) ? b.brands : [],
      vehicleIds: Array.isArray(b.vehicleIds) ? b.vehicleIds : [],
      sedes: Array.isArray(b.sedes) ? b.sedes : [],
      startsAt: b.startsAt || new Date().toISOString(),
      endsAt: b.endsAt || null,
      active: b.active !== false,
      createdAt: new Date().toISOString()
    };
    db.promotions.unshift(promo);
    appendAudit(db, req.user, 'CREATE', 'promocion', promo.id, `Creó promoción ${promo.title}.`);
    await saveDb();
    return res.status(201).json({ promotion: promo });
  });

  router.patch('/promotions/:id', requireAdminPerm('promotions:write', 'Actualizar promoción'), async (req, res) => {
    const db = loadDb();
    const promo = (db.promotions || []).find((p) => p.id === req.params.id);
    if (!promo) return res.status(404).json({ error: 'Promoción no encontrada.' });
    Object.assign(promo, req.body || {}, { id: promo.id });
    await saveDb();
    return res.json({ promotion: promo });
  });

  router.get('/aftersales', requireAdminPerm('aftersales:read', 'Consultar solicitudes posventa'), (req, res) => {
    const db = loadDb();
    return res.json({ aftersales: db.aftersales || [] });
  });

  router.patch('/aftersales/:id', requireAdminPerm('aftersales:write', 'Actualizar orden posventa'), async (req, res) => {
    const db = loadDb();
    const srv = (db.aftersales || []).find((a) => a.id === req.params.id);
    if (!srv) return res.status(404).json({ error: 'Solicitud posventa no encontrada.' });
    const b = req.body || {};
    if (b.status) srv.status = String(b.status).toUpperCase();
    if (b.technicianNotes !== undefined) srv.technicianNotes = String(b.technicianNotes).trim();
    srv.updatedAt = new Date().toISOString();
    appendAudit(db, req.user, 'UPDATE', 'posventa', srv.id, `Orden posventa ${srv.code} → ${srv.status}.`);
    await saveDb();
    return res.json({ aftersale: srv });
  });

  return router;
}
