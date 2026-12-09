/**
 * AURA MOTORS — PORTAL MI AURA (/api/mi-aura/*)
 * Concierge digital de lujo para CLIENTE_VIP:
 * Garaje, Favoritos sincronizados, Suscripciones, Citas reales, Tracking 10 etapas,
 * Cotizaciones con documento imprimible, Trade-In con fotos privadas, Mensajería, Posventa y Perfil.
 */
import express from 'express';
import fs from 'fs';
import { loadDb, saveDb, appendAudit, generateId, syncClientForUser, expireOverdueReservations } from './store.js';
import { hasPermission, normalizeRoleCode, sanitizeUser, validatePhoneNumber, validateDocumentId } from './auth.js';
import { saveValidatedBase64Image, resolveSafePrivateFilePath } from './services/uploads.js';
import {
  normalizeAppointmentType,
  calculateMonthlyFinancing,
  buildAmortizationSchedule,
  COMMERCIAL_TIMELINE_STAGES,
  formatPriceRd
} from './services/util.js';

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function createMiAuraRouter(shared = {}) {
  const { emitNotification, buildPermissionDeniedPayload, normalizeEmail } = shared;
  const router = express.Router();

  function requireMiAuraAccess(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ error: 'Debe iniciar sesión para acceder a su Concierge Digital Mi Aura.' });
    }
    const role = normalizeRoleCode(req.user.role);
    if (role !== 'CLIENTE_VIP' && role !== 'ADMIN' && !hasPermission(req.user, 'client:self')) {
      return res.status(403).json(
        buildPermissionDeniedPayload
          ? buildPermissionDeniedPayload(req.user, 'client:self', 'Acceder al portal de cliente Mi Aura')
          : { error: 'Acceso denegado a Mi Aura.' }
      );
    }
    next();
  }

  router.use(requireMiAuraAccess);

  function resolveOwnedClient(db, user) {
    const client = syncClientForUser(db, user);
    return client;
  }

  function isClientOwner(record, client, user) {
    if (!record) return false;
    if (record.userId && record.userId === user.id) return true;
    if (record.clientId && client && record.clientId === client.id) return true;
    if (record.clientEmail && user.email && normalizeEmail(record.clientEmail) === normalizeEmail(user.email)) return true;
    return false;
  }

  // =========================================================================
  // 1. OVERVIEW / RESUMEN EJECUTIVO DEL CLIENTE
  // =========================================================================
  router.get('/overview', (req, res) => {
    const db = loadDb();
    expireOverdueReservations(db);
    const client = resolveOwnedClient(db, req.user);
    const email = normalizeEmail(req.user.email);

    const favorites = (db.favorites || []).filter((f) => f.clientId === client.id || f.userId === req.user.id);
    const subscriptions = (db.brandSubscriptions || []).filter((s) => s.clientId === client.id || s.userId === req.user.id);
    const appointments = (db.appointments || []).filter((a) => isClientOwner(a, client, req.user));
    const reservations = (db.reservations || []).filter((r) => isClientOwner(r, client, req.user));
    const sales = (db.sales || []).filter((s) => isClientOwner(s, client, req.user));
    const quotes = (db.quotes || []).filter((q) => isClientOwner(q, client, req.user));
    const tradeIns = (db.tradeIns || []).filter((t) => isClientOwner(t, client, req.user));
    const configs = (db.clientConfigurations || []).filter((c) => isClientOwner(c, client, req.user));
    const alerts = (db.vehicleAlerts || []).filter((al) => al.clientId === client.id);
    const threads = (db.conversations || []).filter((c) => c.clientId === client.id || c.userId === req.user.id);
    const unreadMessages = (db.messages || []).filter((m) =>
      threads.some((t) => t.id === m.conversationId) && m.senderUserId !== req.user.id && !(m.readBy || []).includes(req.user.id)
    ).length;

    const upcomingAppts = appointments
      .filter((a) => a.status !== 'Cancelada' && a.status !== 'Completada')
      .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt))
      .slice(0, 4);

    const activeOps = (db.operations || []).filter((o) => o.clientId === client.id);

    return res.json({
      user: sanitizeUser(req.user),
      client,
      kpis: {
        favoritesCount: favorites.length,
        garageCount: sales.length + reservations.filter((r) => r.status === 'Activa').length,
        upcomingAppointmentsCount: upcomingAppts.length,
        activeReservationsCount: reservations.filter((r) => r.status === 'Activa').length,
        quotesCount: quotes.length,
        savedConfigsCount: configs.length,
        tradeInsCount: tradeIns.length,
        unreadAlertsCount: alerts.filter((a) => !a.read).length,
        unreadMessagesCount: unreadMessages
      },
      upcomingAppointments: upcomingAppts,
      recentAlerts: alerts.slice(0, 5),
      activeOperationsCount: activeOps.length,
      subscriptionsCount: subscriptions.length,
      emailVerified: Boolean(req.user.emailVerified)
    });
  });

  // =========================================================================
  // 2. MI GARAJE (UNIDADES RESERVADAS, ENTREGADAS O ADQUIRIDAS)
  // =========================================================================
  router.get('/garage', (req, res) => {
    const db = loadDb();
    expireOverdueReservations(db);
    const client = resolveOwnedClient(db, req.user);

    const reservations = (db.reservations || []).filter((r) => isClientOwner(r, client, req.user));
    const sales = (db.sales || []).filter((s) => isClientOwner(s, client, req.user));
    const deliveries = (db.deliveries || []).filter((d) => isClientOwner(d, client, req.user));
    const aftersales = (db.aftersales || []).filter((a) => isClientOwner(a, client, req.user));

    const items = [];
    sales.forEach((s) => {
      const veh = (db.vehicles || []).find((v) => v.id === s.vehicleId);
      const del = deliveries.find((d) => d.saleId === s.id);
      items.push({
        relationType: 'ADQUIRIDO',
        relationLabel: 'Unidad Adquirida',
        code: s.code,
        vehicleId: s.vehicleId,
        title: veh?.title || s.vehicleTitle,
        brand: veh?.brand || s.vehicleBrand,
        year: veh?.year || null,
        image: veh?.image || '/src/assets/images/toyota_camry_xse_1794259738036.jpg',
        priceRd: s.salePrice,
        location: veh?.location || s.showroom,
        deliveryStatus: del?.status || 'Completada',
        deliveryDate: del?.completedAt || del?.scheduledAt || s.soldAt,
        date: s.soldAt
      });
    });

    reservations
      .filter((r) => r.status === 'Activa')
      .forEach((r) => {
        const veh = (db.vehicles || []).find((v) => v.id === r.vehicleId);
        items.push({
          relationType: 'RESERVADO',
          relationLabel: 'Reserva Activa',
          code: r.code,
          vehicleId: r.vehicleId,
          title: veh?.title || r.vehicleTitle,
          brand: veh?.brand || '',
          year: veh?.year || null,
          image: veh?.image || '/src/assets/images/kia_k5_sedan_1794259289397.jpg',
          priceRd: r.vehiclePrice || veh?.priceNumeric || 0,
          depositAmount: r.depositAmount,
          expiresAt: r.expiresAt,
          location: veh?.location || r.branch || 'Santo Domingo',
          date: r.createdAt
        });
      });

    return res.json({ garage: items, aftersales, deliveries });
  });

  // =========================================================================
  // 3. FAVORITOS & SINCRONIZACIÓN DE INVITADO (Corrección 3.5)
  // =========================================================================
  router.get('/favoritos', (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const favs = (db.favorites || []).filter((f) => f.clientId === client.id || f.userId === req.user.id);
    const vehicles = favs
      .map((f) => {
        const v = (db.vehicles || []).find((item) => item.id === f.vehicleId);
        if (!v) return null;
        return {
          favoriteId: f.id,
          vehicleId: v.id,
          savedAt: f.createdAt,
          vehicle: {
            id: v.id,
            sku: v.sku,
            title: v.title,
            brand: v.brand,
            model: v.model,
            year: v.year,
            priceNumeric: v.priceNumeric,
            mileageText: v.mileageText,
            power: v.power,
            transmission: v.transmission,
            location: v.location,
            category: v.category,
            status: v.status,
            image: v.image,
            inspectionCertified: Boolean(v.inspectionCertified),
            inspectionScore: v.inspectionScore || null
          }
        };
      })
      .filter(Boolean);

    return res.json({ favorites: vehicles, vehicleIds: vehicles.map((x) => x.vehicle.id) });
  });

  router.post('/favoritos', async (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const vehicleId = String(req.body?.vehicleId || '').trim();
    const vehicle = (db.vehicles || []).find((v) => v.id === vehicleId || v.sku === vehicleId);
    if (!vehicle) return res.status(404).json({ error: 'Vehículo no encontrado.' });

    const existing = (db.favorites || []).find(
      (f) => (f.clientId === client.id || f.userId === req.user.id) && f.vehicleId === vehicle.id
    );
    if (!existing) {
      db.favorites.unshift({
        id: generateId('fav'),
        clientId: client.id,
        userId: req.user.id,
        vehicleId: vehicle.id,
        createdAt: new Date().toISOString()
      });
      await saveDb();
    }
    const ids = db.favorites.filter((f) => f.clientId === client.id || f.userId === req.user.id).map((f) => f.vehicleId);
    return res.status(existing ? 200 : 201).json({ ok: true, vehicleIds: ids });
  });

  router.post('/favoritos/sync-guest', async (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const guestIds = Array.isArray(req.body?.vehicleIds) ? req.body.vehicleIds : [];
    const now = new Date().toISOString();
    let added = 0;

    guestIds.forEach((rawId) => {
      const v = (db.vehicles || []).find((item) => item.id === rawId || item.sku === rawId);
      if (!v) return;
      const already = (db.favorites || []).some(
        (f) => (f.clientId === client.id || f.userId === req.user.id) && f.vehicleId === v.id
      );
      if (!already) {
        db.favorites.unshift({
          id: generateId('fav'),
          clientId: client.id,
          userId: req.user.id,
          vehicleId: v.id,
          createdAt: now
        });
        added += 1;
      }
    });

    if (added > 0) await saveDb();
    const ids = db.favorites.filter((f) => f.clientId === client.id || f.userId === req.user.id).map((f) => f.vehicleId);
    return res.json({ ok: true, mergedCount: added, vehicleIds: ids });
  });

  router.delete('/favoritos/:vehicleId', async (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const before = (db.favorites || []).length;
    db.favorites = (db.favorites || []).filter(
      (f) => !((f.clientId === client.id || f.userId === req.user.id) && f.vehicleId === req.params.vehicleId)
    );
    if (db.favorites.length !== before) await saveDb();
    const ids = db.favorites.filter((f) => f.clientId === client.id || f.userId === req.user.id).map((f) => f.vehicleId);
    return res.json({ ok: true, vehicleIds: ids });
  });

  // =========================================================================
  // 4. SUSCRIPCIONES A MARCAS Y ALERTAS INTELIGENTES
  // =========================================================================
  router.get('/suscripciones-marcas', (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const subs = (db.brandSubscriptions || []).filter((s) => s.clientId === client.id || s.userId === req.user.id);
    const availableBrands = Array.from(new Set((db.vehicles || []).map((v) => v.brand).filter(Boolean))).sort();
    return res.json({ subscriptions: subs, availableBrands });
  });

  router.put('/suscripciones-marcas', async (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const brand = String(req.body?.brand || '').trim();
    if (!brand) return res.status(400).json({ error: 'Debe seleccionar una marca válida.' });

    let sub = (db.brandSubscriptions || []).find(
      (s) => (s.clientId === client.id || s.userId === req.user.id) && s.brand.toLowerCase() === brand.toLowerCase()
    );
    const now = new Date().toISOString();
    if (!sub) {
      sub = {
        id: generateId('sub'),
        clientId: client.id,
        userId: req.user.id,
        brand,
        maxBudgetRd: req.body?.maxBudgetRd ? Number(req.body.maxBudgetRd) : null,
        notifyNewArrivals: req.body?.notifyNewArrivals !== false,
        notifyPriceDrops: req.body?.notifyPriceDrops !== false,
        createdAt: now,
        updatedAt: now
      };
      db.brandSubscriptions.unshift(sub);
    } else {
      sub.maxBudgetRd = req.body?.maxBudgetRd !== undefined ? (Number(req.body.maxBudgetRd) || null) : sub.maxBudgetRd;
      sub.notifyNewArrivals = req.body?.notifyNewArrivals !== undefined ? Boolean(req.body.notifyNewArrivals) : sub.notifyNewArrivals;
      sub.notifyPriceDrops = req.body?.notifyPriceDrops !== undefined ? Boolean(req.body.notifyPriceDrops) : sub.notifyPriceDrops;
      sub.updatedAt = now;
    }
    await saveDb();
    return res.json({ subscription: sub });
  });

  router.delete('/suscripciones-marcas/:id', async (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    db.brandSubscriptions = (db.brandSubscriptions || []).filter(
      (s) => !(s.id === req.params.id && (s.clientId === client.id || s.userId === req.user.id))
    );
    await saveDb();
    return res.json({ ok: true });
  });

  // =========================================================================
  // 5. CITAS Y DISPONIBILIDAD REAL DE AGENDA (Corrección 3.3)
  // =========================================================================
  router.get('/calendario/disponibilidad', (req, res) => {
    const db = loadDb();
    const vehicleId = String(req.query?.vehicleId || '').trim();
    const dateStr = String(req.query?.date || '').trim();
    const baseSlots = ['09:30', '11:00', '13:30', '15:00', '16:30', '18:00'];

    const occupied = (db.appointments || [])
      .filter((a) => a.status !== 'Cancelada' && a.status !== 'Completada')
      .filter((a) => !vehicleId || a.vehicleId === vehicleId)
      .filter((a) => !dateStr || String(a.scheduledAt || '').slice(0, 10) === dateStr)
      .map((a) => ({
        vehicleId: a.vehicleId,
        scheduledAt: a.scheduledAt,
        hourKey: new Date(a.scheduledAt).toTimeString().slice(0, 5)
      }));

    return res.json({
      slots: baseSlots.map((time) => ({
        time,
        available: !occupied.some((o) => o.hourKey === time)
      })),
      occupied
    });
  });

  router.get('/citas', (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const appointments = (db.appointments || [])
      .filter((a) => isClientOwner(a, client, req.user))
      .sort((a, b) => new Date(b.scheduledAt) - new Date(a.scheduledAt));
    return res.json({ appointments });
  });

  router.post('/citas', async (req, res) => {
    if (!hasPermission(req.user, 'reserva:crear')) {
      return res.status(403).json(buildPermissionDeniedPayload(req.user, 'reserva:crear', 'Agendar cita privada'));
    }
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const b = req.body || {};
    const vehicle = (db.vehicles || []).find((v) => v.id === b.vehicleId);
    if (!vehicle) return res.status(400).json({ error: 'Debe seleccionar un vehículo válido.' });
    if (vehicle.status === 'Vendido') {
      return res.status(409).json({ error: 'Esta unidad ya fue vendida y no admite nuevas citas.' });
    }

    const scheduledDate = b.scheduledAt ? new Date(b.scheduledAt) : null;
    if (!scheduledDate || Number.isNaN(scheduledDate.getTime())) {
      return res.status(400).json({ error: 'Debe seleccionar fecha y hora válida.' });
    }
    if (scheduledDate.getTime() < Date.now() - 5 * 60 * 1000) {
      return res.status(400).json({ error: 'No puede agendar citas en fechas pasadas.' });
    }

    const normType = normalizeAppointmentType(b.type || 'Visita Privada', { allowReservation: false });
    if (!normType.enumValue) {
      return res.status(400).json({ error: 'Tipo de cita inválido. Seleccione Prueba de Manejo o Visita Privada.' });
    }

    const reqTime = scheduledDate.getTime();
    const conflict = (db.appointments || []).find((a) => {
      if (a.status === 'Cancelada' || a.status === 'Completada') return false;
      return a.vehicleId === vehicle.id && Math.abs(new Date(a.scheduledAt).getTime() - reqTime) < 60 * 60 * 1000;
    });
    if (conflict) {
      return res.status(409).json({ error: 'Horario ocupado para esa unidad. Seleccione otra hora disponible.' });
    }

    const appointment = {
      id: generateId('cit'),
      code: `CIT-2026-${String(20 + db.appointments.length + 1).padStart(3, '0')}`,
      clientId: client.id,
      userId: req.user.id,
      clientName: client.name,
      clientEmail: client.email,
      clientPhone: client.phone,
      vehicleId: vehicle.id,
      vehicleTitle: vehicle.title,
      advisorId: client.ownerAdvisorId || null,
      advisorName: client.ownerAdvisorName || 'Asesor Concierge por asignar',
      showroom: String(b.showroom || `Atelier ${vehicle.location}`).trim(),
      scheduledAt: scheduledDate.toISOString(),
      type: normType.label,
      typeCode: normType.enumValue,
      driverLicense: String(b.driverLicense || '').trim(),
      status: 'Programada',
      notes: String(b.notes || '').trim(),
      createdAt: new Date().toISOString()
    };

    db.appointments.unshift(appointment);
    appendAudit(db, req.user, 'CREATE', 'cita', appointment.id, `Cliente ${req.user.name} agendó ${appointment.code} (${appointment.type}).`);
    if (emitNotification) {
      emitNotification(db, {
        type: 'appointment',
        priority: 'high',
        title: `Cita solicitada desde Mi Aura · ${appointment.code}`,
        message: `${client.name} · ${vehicle.title} (${appointment.type})`,
        module: 'citas',
        entityId: appointment.id
      });
    }
    await saveDb();
    return res.status(201).json({ appointment });
  });

  router.patch('/citas/:id', async (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const appt = (db.appointments || []).find((a) => a.id === req.params.id);
    if (!appt) return res.status(404).json({ error: 'Cita no encontrada.' });
    if (!isClientOwner(appt, client, req.user)) {
      return res.status(403).json({ error: 'No tiene permiso para modificar citas de otro cliente.' });
    }

    const { status, scheduledAt, notes } = req.body || {};
    if (status === 'Cancelada') {
      appt.status = 'Cancelada';
    }
    if (scheduledAt) {
      const next = new Date(scheduledAt);
      if (Number.isNaN(next.getTime()) || next.getTime() < Date.now() - 5 * 60 * 1000) {
        return res.status(400).json({ error: 'La nueva fecha de reprogramación debe ser futura y válida.' });
      }
      appt.scheduledAt = next.toISOString();
      if (!status) appt.status = 'Reprogramada';
    }
    if (notes !== undefined) appt.notes = String(notes).trim();

    appendAudit(db, req.user, 'UPDATE', 'cita', appt.id, `Cliente ${req.user.name} actualizó su cita ${appt.code} (${appt.status}).`);
    await saveDb();
    return res.json({ appointment: appt });
  });

  // =========================================================================
  // 6. SEGUIMIENTO COMERCIAL (10 ETAPAS TRAZABLES)
  // =========================================================================
  router.get('/seguimiento', (req, res) => {
    const db = loadDb();
    expireOverdueReservations(db);
    const client = resolveOwnedClient(db, req.user);

    const reservations = (db.reservations || []).filter((r) => isClientOwner(r, client, req.user));
    const financing = (db.financing || []).filter((f) => isClientOwner(f, client, req.user));
    const sales = (db.sales || []).filter((s) => isClientOwner(s, client, req.user));
    const quotes = (db.quotes || []).filter((q) => isClientOwner(q, client, req.user));
    const deliveries = (db.deliveries || []).filter((d) => isClientOwner(d, client, req.user));
    const inquiries = (db.inquiries || []).filter((i) => isClientOwner(i, client, req.user));
    const explicitOps = (db.operations || []).filter((o) => o.clientId === client.id);

    // Construir operaciones trazables reales a partir de registros del cliente
    const operations = [...explicitOps];
    sales.forEach((s) => {
      if (operations.some((o) => o.saleId === s.id || o.vehicleId === s.vehicleId)) return;
      const del = deliveries.find((d) => d.saleId === s.id);
      const currentCode = del?.status === 'ENTREGADO'
        ? 'ENTREGADO'
        : del?.status === 'PROGRAMADA'
          ? 'ENTREGA_PROGRAMADA'
          : 'VENTA';
      operations.push({
        id: `op_${s.id}`,
        code: s.code,
        vehicleId: s.vehicleId,
        vehicleTitle: s.vehicleTitle,
        advisorName: s.advisorName || 'Asesor Atelier',
        currentStageCode: currentCode,
        amountRd: s.salePrice,
        updatedAt: del?.completedAt || s.soldAt
      });
    });

    reservations.filter((r) => r.status === 'Activa').forEach((r) => {
      if (operations.some((o) => o.vehicleId === r.vehicleId)) return;
      const hasFin = financing.some((f) => f.vehicleId === r.vehicleId);
      operations.push({
        id: `op_${r.id}`,
        code: r.code,
        vehicleId: r.vehicleId,
        vehicleTitle: r.vehicleTitle,
        advisorName: r.advisorName || 'Asesor Atelier',
        currentStageCode: hasFin ? 'FINANCIAMIENTO' : 'RESERVA',
        amountRd: r.vehiclePrice,
        updatedAt: r.createdAt
      });
    });

    const enriched = operations.map((op) => {
      const currentOrder = COMMERCIAL_TIMELINE_STAGES.find((st) => st.code === op.currentStageCode)?.order || 1;
      return {
        ...op,
        stages: COMMERCIAL_TIMELINE_STAGES.map((st) => ({
          ...st,
          completed: st.order < currentOrder,
          current: st.order === currentOrder
        }))
      };
    });

    return res.json({
      stagesCatalog: COMMERCIAL_TIMELINE_STAGES,
      operations: enriched,
      summary: {
        inquiriesCount: inquiries.length,
        quotesCount: quotes.length,
        reservationsCount: reservations.length,
        financingCount: financing.length,
        salesCount: sales.length
      }
    });
  });

  // =========================================================================
  // 7. COTIZACIONES Y DOCUMENTO IMPRIMIBLE CON OWNERSHIP ESTRICTO
  // =========================================================================
  router.get('/cotizaciones', (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const quotes = (db.quotes || [])
      .filter((q) => isClientOwner(q, client, req.user))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return res.json({ quotes });
  });

  router.get('/cotizaciones/:id/documento', (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const quote = (db.quotes || []).find((q) => q.id === req.params.id);
    if (!quote) return res.status(404).json({ error: 'Cotización no encontrada.' });
    if (!isClientOwner(quote, client, req.user) && normalizeRoleCode(req.user.role) !== 'ADMIN') {
      return res.status(403).json({ error: 'No tiene permiso para acceder al documento de otro cliente.' });
    }

    const itemsRows = (quote.items || [])
      .map(
        (it) =>
          `<tr><td style="padding:10px;border-bottom:1px solid #e5e7eb">${escHtml(it.label)}</td><td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:right">${escHtml(formatPriceRd(it.amountRd))}</td></tr>`
      )
      .join('');

    const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>Cotización ${escHtml(quote.code)} · Aura Motors</title>
<style>body{font-family:Inter,Arial,sans-serif;background:#f8fafc;color:#111827;margin:0;padding:32px}.sheet{max-width:780px;margin:0 auto;background:#fff;padding:36px;border:1px solid #e2e8f0;border-radius:12px}h1{margin:0;font-size:22px;letter-spacing:.08em}table{width:100%;border-collapse:collapse;margin-top:20px}.meta{display:flex;justify-content:space-between;margin:20px 0;font-size:13px;color:#4b5563}.total{font-size:18px;font-weight:700;text-align:right;margin-top:20px}</style></head>
<body><div class="sheet">
  <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #090a0c;padding-bottom:16px">
    <div><h1>AURA MOTORS</h1><small>Atelier Piantini · República Dominicana</small></div>
    <div style="text-align:right"><strong>${escHtml(quote.code)}</strong><br><small>Estado: ${escHtml(quote.status)}</small></div>
  </div>
  <div class="meta">
    <div><strong>Cliente:</strong> ${escHtml(quote.clientName || client.name)}<br><strong>Correo:</strong> ${escHtml(client.email)}</div>
    <div style="text-align:right"><strong>Emitida:</strong> ${escHtml(new Date(quote.createdAt).toLocaleDateString('es-DO'))}<br><strong>Vigencia:</strong> ${escHtml(quote.validUntil ? new Date(quote.validUntil).toLocaleDateString('es-DO') : '15 días')}</div>
  </div>
  <p><strong>Vehículo:</strong> ${escHtml(quote.vehicleTitle || 'Configuración Personalizada')}</p>
  <table><thead><tr style="background:#f1f5f9"><th style="padding:10px;text-align:left">Concepto</th><th style="padding:10px;text-align:right">Monto RD$</th></tr></thead><tbody>
    ${itemsRows || `<tr><td style="padding:10px">Precio acordado de unidad</td><td style="padding:10px;text-align:right">${escHtml(formatPriceRd(quote.totalRd))}</td></tr>`}
  </tbody></table>
  ${quote.discountRd > 0 ? `<p style="text-align:right;color:#15803d">Descuento comercial aplicado: -${escHtml(formatPriceRd(quote.discountRd))}</p>` : ''}
  <p class="total">Total Cotizado: ${escHtml(formatPriceRd(quote.totalRd))}</p>
  <p style="font-size:12px;color:#64748b;margin-top:24px">${escHtml(quote.notes || 'Documento comercial informativo sujeto a disponibilidad de unidad.')}</p>
</div></body></html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(html);
  });

  // =========================================================================
  // 8. FINANCIAMIENTO & AMORTIZACIÓN REAL DEL CLIENTE
  // =========================================================================
  router.get('/financiamiento', (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const records = (db.financing || [])
      .filter((f) => isClientOwner(f, client, req.user))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return res.json({
      financing: records,
      referenceInterestRate: Number(db.settings?.referenceInterestRate) || 8.9,
      defaultDownPaymentPct: Number(db.settings?.defaultDownPaymentPct) || 20
    });
  });

  router.post('/financiamiento', async (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const b = req.body || {};
    const vehicle = b.vehicleId ? (db.vehicles || []).find((v) => v.id === b.vehicleId) : null;
    if (b.save && !vehicle) {
      return res.status(400).json({ error: 'Debe seleccionar un vehículo del inventario para guardar la solicitud.' });
    }

    const price = vehicle ? Number(vehicle.priceNumeric) : Number(b.vehiclePrice) || 0;
    if (price <= 0) return res.status(400).json({ error: 'Monto o vehículo inválido.' });

    const downPayment = b.downPayment !== undefined
      ? Number(b.downPayment)
      : Math.round(price * ((Number(db.settings?.defaultDownPaymentPct) || 20) / 100));
    const months = Math.max(12, Math.min(84, parseInt(b.months, 10) || 48));
    const rate = b.annualRatePct !== undefined ? Math.max(0, Number(b.annualRatePct)) : (Number(db.settings?.referenceInterestRate) || 8.9);

    const calc = calculateMonthlyFinancing({ price, downPayment, months, annualRatePct: rate });
    const schedule = buildAmortizationSchedule({ loanAmount: calc.loanAmount, months, annualRatePct: rate });

    let saved = null;
    if (b.save) {
      saved = {
        id: generateId('fin'),
        code: `FIN-2026-${String(300 + db.financing.length + 1).padStart(4, '0')}`,
        clientId: client.id,
        userId: req.user.id,
        clientName: client.name,
        clientEmail: client.email,
        vehicleId: vehicle.id,
        vehicleTitle: vehicle.title,
        vehiclePrice: price,
        downPayment: calc.downPayment,
        downPaymentPct: calc.downPaymentPct,
        loanAmount: calc.loanAmount,
        months,
        annualRatePct: rate,
        estimatedMonthly: calc.monthly,
        totalInterestEstimated: calc.totalInterest,
        bankPartner: String(b.bankPartner || 'Por asignar').trim(),
        status: 'En Evaluación Bancaria',
        isReferenceOnly: true,
        notes: String(b.notes || 'Solicitud enviada desde portal Mi Aura.').trim(),
        createdAt: new Date().toISOString()
      };
      db.financing.unshift(saved);
      appendAudit(db, req.user, 'FINANCING_SIM', 'financiamiento', saved.id, `Cliente ${client.name} registró solicitud ${saved.code}.`);
      await saveDb();
    }

    return res.status(b.save ? 201 : 200).json({
      isReferenceOnly: true,
      quote: calc,
      schedule: schedule.slice(0, 60),
      financing: saved
    });
  });

  // =========================================================================
  // 9. TRADE-IN (TASACIÓN VEHÍCULO PROPIO CON IMÁGENES PRIVADAS SEGURAS)
  // =========================================================================
  router.get('/trade-in', (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const requests = (db.tradeIns || [])
      .filter((t) => isClientOwner(t, client, req.user))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return res.json({ tradeIns: requests });
  });

  router.post('/trade-in', async (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const b = req.body || {};
    const brand = String(b.brand || '').trim();
    const model = String(b.model || '').trim();
    const year = parseInt(b.year, 10);
    const mileageKm = Math.max(0, parseInt(b.mileageKm, 10) || 0);

    if (!brand || !model || !year || year < 1995 || year > 2027) {
      return res.status(400).json({ error: 'Marca, modelo y año válido (1995-2027) son obligatorios.' });
    }

    const rawImages = Array.isArray(b.images) ? b.images.slice(0, 6) : [];
    const savedImages = [];
    for (const img of rawImages) {
      if (typeof img === 'string' && img.startsWith('data:image/')) {
        try {
          const uploaded = await saveValidatedBase64Image({
            dataUrl: img,
            scope: 'private',
            subFolder: 'tradein',
            prefix: 'trd'
          });
          savedImages.push({
            id: generateId('tdimg'),
            fileName: uploaded.fileName,
            privateRelPath: uploaded.privateRelPath,
            mimeType: uploaded.mimeType,
            sizeBytes: uploaded.sizeBytes
          });
        } catch (err) {
          return res.status(err.statusCode || 400).json({ error: err.message });
        }
      }
    }

    const now = new Date().toISOString();
    const tradeIn = {
      id: generateId('trd'),
      code: `TRD-2026-${String((db.tradeIns || []).length + 1).padStart(4, '0')}`,
      clientId: client.id,
      userId: req.user.id,
      clientName: client.name,
      clientEmail: client.email,
      brand,
      model,
      year,
      mileageKm,
      vin: String(b.vin || '').trim().toUpperCase(),
      conditionGrade: String(b.conditionGrade || 'Muy Bueno').trim(),
      targetVehicleId: b.targetVehicleId || null,
      expectedValueRd: Number(b.expectedValueRd) || null,
      notes: String(b.notes || '').trim(),
      images: savedImages,
      status: 'EN_REVISION',
      offers: [],
      history: [{ status: 'EN_REVISION', note: 'Solicitud enviada por el cliente', at: now }],
      createdAt: now,
      updatedAt: now
    };

    db.tradeIns.unshift(tradeIn);
    appendAudit(db, req.user, 'CREATE', 'tradein', tradeIn.id, `Cliente ${client.name} solicitó tasación ${tradeIn.code} (${brand} ${model} ${year}).`);
    if (emitNotification) {
      emitNotification(db, {
        type: 'tradein',
        priority: 'high',
        title: `Nueva tasación Trade-In · ${tradeIn.code}`,
        message: `${client.name} · ${brand} ${model} ${year}`,
        module: 'tradein',
        entityId: tradeIn.id
      });
    }
    await saveDb();
    return res.status(201).json({ tradeIn });
  });

  router.patch('/trade-in/:id/offer', async (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const tradeIn = (db.tradeIns || []).find((t) => t.id === req.params.id);
    if (!tradeIn) return res.status(404).json({ error: 'Tasación no encontrada.' });
    if (!isClientOwner(tradeIn, client, req.user)) {
      return res.status(403).json({ error: 'No tiene permiso para responder a la oferta de otro cliente.' });
    }

    const rawDecision = String(req.body?.decision || req.body?.action || '').toUpperCase();
    const decision = rawDecision === 'ACEPTADA' ? 'ACEPTAR' : (rawDecision === 'RECHAZADA' ? 'RECHAZAR' : rawDecision);
    if (!['ACEPTAR', 'RECHAZAR'].includes(decision)) {
      return res.status(400).json({ error: 'Debe indicar ACEPTAR o RECHAZAR.' });
    }

    const latestOffer = (tradeIn.offers || [])[0];
    if (!latestOffer) {
      return res.status(409).json({ error: 'Aún no hay una oferta emitida por el concesionario para esta tasación.' });
    }

    const now = new Date().toISOString();
    latestOffer.status = decision === 'ACEPTAR' ? 'ACEPTADA' : 'RECHAZADA';
    latestOffer.respondedAt = now;
    tradeIn.status = decision === 'ACEPTAR' ? 'ACEPTADA' : 'RECHAZADA';
    tradeIn.updatedAt = now;
    tradeIn.history.unshift({
      status: tradeIn.status,
      note: `Cliente ${decision === 'ACEPTAR' ? 'aceptó' : 'rechazó'} oferta v${latestOffer.version} (${formatPriceRd(latestOffer.amountRd)}).`,
      at: now
    });

    appendAudit(db, req.user, 'TRADEIN_DECISION', 'tradein', tradeIn.id, `Cliente ${client.name} respondió ${tradeIn.status} en ${tradeIn.code}.`);
    await saveDb();
    return res.json({ tradeIn });
  });

  // =========================================================================
  // 10. NOTIFICACIONES, MENSAJERÍA CONCIERGE, POSVENTA, DOCUMENTOS Y PERFIL
  // =========================================================================
  router.get('/notificaciones', (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const alerts = (db.vehicleAlerts || [])
      .filter((a) => a.clientId === client.id)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return res.json({ alerts, unreadCount: alerts.filter((a) => !a.read).length });
  });

  router.patch('/notificaciones/:id/read', async (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const alert = (db.vehicleAlerts || []).find((a) => a.id === req.params.id && a.clientId === client.id);
    if (!alert) return res.status(404).json({ error: 'Alerta no encontrada.' });
    alert.read = true;
    await saveDb();
    return res.json({ alert });
  });

  router.get('/conversaciones', (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const threads = (db.conversations || [])
      .filter((c) => c.clientId === client.id || c.userId === req.user.id)
      .map((c) => ({
        ...c,
        messages: (db.messages || []).filter((m) => m.conversationId === c.id).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
      }))
      .sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
    return res.json({ conversations: threads });
  });

  router.post('/conversaciones', async (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const subject = String(req.body?.subject || 'Consulta Concierge Mi Aura').trim();
    const message = String(req.body?.message || req.body?.body || '').trim();
    if (message.length < 2) return res.status(400).json({ error: 'Escriba su mensaje para iniciar la conversación.' });

    const now = new Date().toISOString();
    const conv = {
      id: generateId('cnv'),
      code: `MSG-2026-${String((db.conversations || []).length + 1).padStart(4, '0')}`,
      clientId: client.id,
      userId: req.user.id,
      clientName: client.name,
      advisorId: client.ownerAdvisorId || null,
      advisorName: client.ownerAdvisorName || 'Concierge Aura Motors',
      subject,
      vehicleId: req.body?.vehicleId || null,
      status: 'ABIERTA',
      createdAt: now,
      updatedAt: now
    };
    const msg = {
      id: generateId('msg'),
      conversationId: conv.id,
      senderUserId: req.user.id,
      senderRole: 'CLIENTE_VIP',
      senderName: req.user.name,
      body: message,
      readBy: [req.user.id],
      createdAt: now
    };

    db.conversations.unshift(conv);
    db.messages.push(msg);
    if (emitNotification) {
      emitNotification(db, {
        type: 'message',
        priority: 'high',
        title: `Nuevo mensaje Mi Aura · ${conv.code}`,
        message: `${client.name}: ${message.slice(0, 90)}`,
        module: 'mensajes',
        entityId: conv.id
      });
    }
    await saveDb();
    return res.status(201).json({ conversation: { ...conv, messages: [msg] } });
  });

  router.post('/conversaciones/:id/mensajes', async (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const conv = (db.conversations || []).find((c) => c.id === req.params.id);
    if (!conv) return res.status(404).json({ error: 'Conversación no encontrada.' });
    if (conv.clientId !== client.id && conv.userId !== req.user.id) {
      return res.status(403).json({ error: 'No puede escribir en conversaciones de otro cliente.' });
    }

    const body = String(req.body?.message || req.body?.body || '').trim();
    if (body.length < 1) return res.status(400).json({ error: 'El mensaje no puede estar vacío.' });

    const now = new Date().toISOString();
    const msg = {
      id: generateId('msg'),
      conversationId: conv.id,
      senderUserId: req.user.id,
      senderRole: 'CLIENTE_VIP',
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

  router.get('/posventa', (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const requests = (db.aftersales || [])
      .filter((a) => isClientOwner(a, client, req.user))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return res.json({ aftersales: requests });
  });

  router.post('/posventa', async (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const b = req.body || {};
    const serviceType = String(b.serviceType || 'Mantenimiento Programado').trim();
    const description = String(b.description || '').trim();
    if (description.length < 5) {
      return res.status(400).json({ error: 'Describa brevemente el requerimiento de servicio posventa.' });
    }

    const now = new Date().toISOString();
    const record = {
      id: generateId('srv'),
      code: `SRV-2026-${String((db.aftersales || []).length + 1).padStart(4, '0')}`,
      clientId: client.id,
      userId: req.user.id,
      clientName: client.name,
      vehicleId: b.vehicleId || null,
      vehicleTitle: String(b.vehicleTitle || 'Vehículo del cliente').trim(),
      serviceType,
      preferredDate: b.preferredDate || null,
      showroom: String(b.showroom || 'Santo Domingo · Atelier Piantini').trim(),
      description,
      status: 'SOLICITADO',
      technicianNotes: '',
      createdAt: now,
      updatedAt: now
    };

    db.aftersales.unshift(record);
    appendAudit(db, req.user, 'CREATE', 'posventa', record.id, `Cliente ${client.name} registró solicitud posventa ${record.code}.`);
    await saveDb();
    return res.status(201).json({ aftersale: record });
  });

  router.get('/documentos/:id/descargar', (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    const doc = (db.commercialDocs || []).find((d) => d.id === req.params.id);
    if (!doc) return res.status(404).json({ error: 'Documento no encontrado.' });
    if (!isClientOwner(doc, client, req.user) && normalizeRoleCode(req.user.role) !== 'ADMIN') {
      return res.status(403).json({ error: 'No tiene autorización para descargar este documento privado.' });
    }
    const fullPath = resolveSafePrivateFilePath(doc.privateRelPath);
    if (!fullPath || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'El archivo físico ya no está disponible en el servidor.' });
    }
    return res.download(fullPath, doc.fileName || 'documento-aura.pdf');
  });

  router.get('/perfil', (req, res) => {
    const db = loadDb();
    const client = resolveOwnedClient(db, req.user);
    return res.json({ user: sanitizeUser(req.user), client });
  });

  router.patch('/perfil', async (req, res) => {
    const b = req.body || {};
    const forbidden = ['role', 'roleCode', 'permissions', 'privilegeLevel', 'active', 'isStaff'];
    if (forbidden.some((k) => Object.prototype.hasOwnProperty.call(b, k))) {
      return res.status(403).json({ error: 'No puede modificar rol o privilegios desde el perfil del cliente.' });
    }

    const db = loadDb();
    const user = (db.users || []).find((u) => u.id === req.user.id);
    if (!user) return res.status(404).json({ error: 'Usuario no encontrado.' });

    if (b.name !== undefined) {
      const name = String(b.name).trim();
      if (name.length < 3) return res.status(400).json({ error: 'El nombre debe tener al menos 3 caracteres.' });
      user.name = name;
    }
    if (b.phone !== undefined && String(b.phone).trim()) {
      const pCheck = validatePhoneNumber(b.phone);
      if (!pCheck.valid) return res.status(400).json({ error: pCheck.error });
      user.phone = String(b.phone).trim();
    }
    if (b.documentId !== undefined) {
      const dCheck = validateDocumentId(b.documentId);
      if (!dCheck.valid) return res.status(400).json({ error: dCheck.error });
      user.documentId = String(b.documentId).trim();
    }
    if (b.themePreference !== undefined) {
      user.themePreference = b.themePreference === 'light' ? 'light' : 'dark';
    }

    const client = resolveOwnedClient(db, user);
    if (b.city !== undefined) client.city = String(b.city).trim();
    if (b.preferredContact !== undefined) client.preferredContact = String(b.preferredContact).trim();

    appendAudit(db, user, 'PROFILE_UPDATE', 'cliente', client.id, `Cliente ${user.name} actualizó su perfil Mi Aura.`);
    await saveDb();
    return res.json({ user: sanitizeUser(user), client });
  });

  return router;
}
