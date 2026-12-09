/**
 * AURA MOTORS — ROUTER AURA STUDIO & SUPERVISIÓN CRM AVANZADO
 * Conecta:
 * - /api/configurador/* (público + cálculo/compatibilidad server-side + share token)
 * - /api/mi-aura/configuraciones, /api/mi-aura/lista-espera, /api/mi-aura/comparaciones
 * - /api/admin/configurador/*, /api/admin/oportunidades, /api/admin/autorizaciones,
 *   /api/admin/demanda, /api/admin/conocimiento, /api/admin/transferencias, /api/admin/supervision-operativa
 */
import express from 'express';
import crypto from 'crypto';
import { loadDb, saveDb, appendAudit, generateId, syncClientForUser } from './store.js';
import { hasPermission, normalizeRoleCode } from './auth.js';
import { evaluateStudioConfiguration, OPPORTUNITY_STAGES } from './repositories/studio-crm.js';
import { buildSlug, formatPriceRd } from './services/util.js';

export function createStudioCrmRouter(shared = {}) {
  const { emitNotification, buildPermissionDeniedPayload } = shared;
  const router = express.Router();

  function requirePermMiddleware(perm, label) {
    return (req, res, next) => {
      if (!req.user) return res.status(401).json({ error: 'Autenticación requerida.' });
      if (!hasPermission(req.user, perm)) {
        return res.status(403).json(
          buildPermissionDeniedPayload ? buildPermissionDeniedPayload(req.user, perm, label || perm) : { error: 'Sin permisos.' }
        );
      }
      next();
    };
  }

  // =========================================================================
  // 1. CONFIGURADOR PÚBLICO AURA STUDIO (/api/configurador/*)
  // =========================================================================
  router.get('/configurador/modelos', (req, res) => {
    const db = loadDb();
    const models = (db.studioModels || []).filter((m) => m.active !== false);
    return res.json({ models });
  });

  router.get('/configurador/opciones', (req, res) => {
    const db = loadDb();
    const modelId = String(req.query?.modelId || '').trim();
    const model = modelId
      ? (db.studioModels || []).find((m) => m.id === modelId && m.active !== false)
      : (db.studioModels || [])[0];
    if (!model) return res.status(404).json({ error: 'Modelo configurable no encontrado.' });

    const groups = [...(db.studioOptionGroups || [])]
      .filter((g) => g.active !== false)
      .sort((a, b) => (a.order || 0) - (b.order || 0));

    const optById = new Map((db.studioOptions || []).map((o) => [o.id, o]));
    const assigned = (db.studioModelOptions || []).filter((mo) => mo.modelId === model.id && mo.available !== false);

    const enrichedGroups = groups.map((grp) => ({
      ...grp,
      options: assigned
        .map((mo) => {
          const opt = optById.get(mo.optionId);
          if (!opt || opt.active === false || opt.groupId !== grp.id) return null;
          return {
            ...opt,
            priceRd: Number(mo.priceRd) || 0,
            isDefault: Boolean(mo.isDefault)
          };
        })
        .filter(Boolean)
    }));

    const rules = (db.studioCompatibilityRules || []).filter((r) => r.modelId === model.id);
    return res.json({ model, groups: enrichedGroups, rules, referenceInterestRate: db.settings?.referenceInterestRate || 8.9 });
  });

  router.post('/configurador/calcular', (req, res) => {
    const db = loadDb();
    const evaluation = evaluateStudioConfiguration(db, {
      modelId: req.body?.modelId,
      selectedOptionIds: req.body?.selectedOptionIds || []
    });
    if (!evaluation.valid) {
      return res.status(evaluation.status || 400).json({ error: evaluation.error, violations: evaluation.violations || [] });
    }
    return res.json(evaluation);
  });

  router.get('/configurador/compartido/:token', (req, res) => {
    const db = loadDb();
    const share = (db.configShareTokens || []).find((t) => t.token === req.params.token && t.active !== false);
    if (!share) return res.status(404).json({ error: 'Enlace compartido inválido o revocado.' });
    const cfg = (db.clientConfigurations || []).find((c) => c.id === share.configId);
    if (!cfg) return res.status(404).json({ error: 'Configuración compartida no encontrada.' });

    // Proyección pública sin datos privados del cliente propietario
    return res.json({
      sharedConfiguration: {
        code: cfg.code,
        modelId: cfg.modelId,
        modelName: cfg.modelName,
        selectedOptions: cfg.selectedOptions,
        basePriceRd: cfg.basePriceRd,
        optionsTotalRd: cfg.optionsTotalRd,
        totalPriceRd: cfg.totalPriceRd,
        createdAt: cfg.createdAt
      }
    });
  });

  // =========================================================================
  // 2. MI AURA: CONFIGURACIONES GUARDADAS, LISTA DE ESPERA Y COMPARACIONES
  // =========================================================================
  router.get('/mi-aura/configuraciones', requirePermMiddleware('client:self'), (req, res) => {
    const db = loadDb();
    const client = syncClientForUser(db, req.user);
    const items = (db.clientConfigurations || []).filter((c) => c.clientId === client.id || c.userId === req.user.id);
    return res.json({ configurations: items });
  });

  router.post('/mi-aura/configuraciones', requirePermMiddleware('client:self'), async (req, res) => {
    const db = loadDb();
    const client = syncClientForUser(db, req.user);
    const evaluation = evaluateStudioConfiguration(db, {
      modelId: req.body?.modelId,
      selectedOptionIds: req.body?.selectedOptionIds || []
    });
    if (!evaluation.valid) {
      return res.status(evaluation.status || 400).json({ error: evaluation.error, violations: evaluation.violations || [] });
    }

    const now = new Date().toISOString();
    const shareToken = crypto.randomBytes(12).toString('base64url');
    const cfg = {
      id: generateId('cfg'),
      code: `STU-2026-${String((db.clientConfigurations || []).length + 1).padStart(4, '0')}`,
      clientId: client.id,
      userId: req.user.id,
      clientName: client.name,
      modelId: evaluation.model.id,
      modelName: `${evaluation.model.brand} ${evaluation.model.model} ${evaluation.model.version}`,
      image: evaluation.model.image,
      selectedOptions: evaluation.selectedOptions,
      basePriceRd: evaluation.basePriceRd,
      optionsTotalRd: evaluation.optionsTotalRd,
      totalPriceRd: evaluation.totalPriceRd,
      shareToken,
      status: req.body?.convertToInquiry ? 'SOLICITADA_COTIZACION' : 'BORRADOR',
      createdAt: now,
      updatedAt: now
    };
    db.clientConfigurations.unshift(cfg);
    db.configShareTokens.unshift({ id: generateId('shr'), configId: cfg.id, token: shareToken, active: true, createdAt: now });

    // Si el cliente solicita cotización o reserva desde Studio, crear consulta vinculada real
    if (req.body?.convertToInquiry) {
      const codeNum = 100 + db.inquiries.length + 1;
      const inq = {
        id: generateId('inq'),
        code: `INQ-2026-${String(codeNum).padStart(6, '0')}`,
        clientId: client.id,
        clientName: client.name,
        clientEmail: client.email,
        clientPhone: client.phone,
        vehicleId: evaluation.model.vehicleId || null,
        vehicleTitle: `${cfg.modelName} (Config. ${cfg.code})`,
        location: 'Santo Domingo',
        channel: 'Aura Studio',
        status: 'Nueva',
        assignedTo: null,
        assignedName: 'Sin asignar',
        message: `Configuración personalizada ${cfg.code}: ${cfg.selectedOptions.map((o) => o.name).join(', ')}. Total calculado: ${formatPriceRd(cfg.totalPriceRd)}.`,
        notes: [],
        createdAt: now,
        updatedAt: now
      };
      db.inquiries.unshift(inq);
      if (emitNotification) {
        emitNotification(db, {
          type: 'inquiry',
          priority: 'high',
          title: `Solicitud Aura Studio · ${cfg.code}`,
          message: `${client.name} · ${cfg.modelName} (${formatPriceRd(cfg.totalPriceRd)})`,
          module: 'consultas',
          entityId: inq.id
        });
      }
    }

    appendAudit(db, req.user, 'STUDIO_SAVE', 'configuracion_studio', cfg.id, `Guardó configuración ${cfg.code} (${formatPriceRd(cfg.totalPriceRd)}).`);
    await saveDb();
    return res.status(201).json({ configuration: cfg });
  });

  router.delete('/mi-aura/configuraciones/:id', requirePermMiddleware('client:self'), async (req, res) => {
    const db = loadDb();
    const client = syncClientForUser(db, req.user);
    const idx = (db.clientConfigurations || []).findIndex(
      (c) => c.id === req.params.id && (c.clientId === client.id || c.userId === req.user.id)
    );
    if (idx < 0) return res.status(404).json({ error: 'Configuración no encontrada.' });
    const [removed] = db.clientConfigurations.splice(idx, 1);
    (db.configShareTokens || []).forEach((t) => {
      if (t.configId === removed.id) t.active = false;
    });
    await saveDb();
    return res.json({ ok: true });
  });

  // Lista de espera
  router.get('/mi-aura/lista-espera', requirePermMiddleware('client:self'), (req, res) => {
    const db = loadDb();
    const client = syncClientForUser(db, req.user);
    const items = (db.waitlist || []).filter((w) => w.clientId === client.id || w.userId === req.user.id);
    return res.json({ waitlist: items });
  });

  router.post('/mi-aura/lista-espera', requirePermMiddleware('client:self'), async (req, res) => {
    const db = loadDb();
    const client = syncClientForUser(db, req.user);
    const b = req.body || {};
    const brand = String(b.brand || '').trim();
    const model = String(b.model || '').trim();
    if (!brand || !model) return res.status(400).json({ error: 'Debe especificar marca y modelo deseado.' });

    const duplicate = (db.waitlist || []).find(
      (w) =>
        w.clientId === client.id &&
        w.status === 'ACTIVA' &&
        w.brand.toLowerCase() === brand.toLowerCase() &&
        w.model.toLowerCase() === model.toLowerCase()
    );
    if (duplicate) {
      return res.status(409).json({ error: 'Ya tienes una solicitud activa en lista de espera para ese modelo.' });
    }

    const item = {
      id: generateId('wlt'),
      code: `WLT-2026-${String((db.waitlist || []).length + 1).padStart(4, '0')}`,
      clientId: client.id,
      userId: req.user.id,
      clientName: client.name,
      brand,
      model,
      minYear: parseInt(b.minYear, 10) || 2021,
      maxBudgetRd: b.maxBudgetRd ? Number(b.maxBudgetRd) : null,
      preferredLocation: String(b.preferredLocation || 'Cualquiera').trim(),
      notes: String(b.notes || '').trim(),
      status: 'ACTIVA',
      createdAt: new Date().toISOString()
    };
    db.waitlist.unshift(item);
    appendAudit(db, req.user, 'WAITLIST_JOIN', 'lista_espera', item.id, `Cliente ${client.name} se unió a lista de espera (${brand} ${model}).`);
    await saveDb();
    return res.status(201).json({ entry: item });
  });

  router.delete('/mi-aura/lista-espera/:id', requirePermMiddleware('client:self'), async (req, res) => {
    const db = loadDb();
    const client = syncClientForUser(db, req.user);
    const entry = (db.waitlist || []).find((w) => w.id === req.params.id && (w.clientId === client.id || w.userId === req.user.id));
    if (!entry) return res.status(404).json({ error: 'Registro no encontrado.' });
    entry.status = 'CANCELADA';
    await saveDb();
    return res.json({ ok: true });
  });

  router.get('/mi-aura/comparaciones', requirePermMiddleware('client:self'), (req, res) => {
    const db = loadDb();
    const client = syncClientForUser(db, req.user);
    const list = (db.advisorComparisons || []).filter((c) => c.clientId === client.id && c.sharedWithClient);
    return res.json({ comparisons: list });
  });

  // =========================================================================
  // 3. ADMINISTRACIÓN DE AURA STUDIO Y SUPERVISIÓN CRM AVANZADO (/api/admin/*)
  // =========================================================================
  router.get('/admin/configurador/modelos', requirePermMiddleware('studio:admin'), (req, res) => {
    const db = loadDb();
    return res.json({
      models: db.studioModels || [],
      groups: db.studioOptionGroups || [],
      options: db.studioOptions || [],
      modelOptions: db.studioModelOptions || [],
      rules: db.studioCompatibilityRules || []
    });
  });

  router.post('/admin/configurador/modelos', requirePermMiddleware('studio:admin'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    if (!b.brand || !b.model || !b.basePriceRd) {
      return res.status(400).json({ error: 'Marca, modelo y precio base RD$ son obligatorios.' });
    }
    const model = {
      id: generateId('st_mod'),
      code: String(b.code || `CFG-${b.model.slice(0, 6).toUpperCase()}-${Date.now().toString().slice(-4)}`),
      vehicleId: b.vehicleId || null,
      brand: String(b.brand).trim(),
      model: String(b.model).trim(),
      version: String(b.version || 'Atelier Edition').trim(),
      year: parseInt(b.year, 10) || new Date().getFullYear(),
      condition: b.condition === 'Usado' ? 'Usado' : 'Nuevo',
      currency: 'RD',
      basePriceRd: Math.max(100000, Number(b.basePriceRd)),
      image: b.image || '/src/assets/images/toyota_prado_txl_1794259287371.jpg',
      gallery: [b.image || '/src/assets/images/toyota_prado_txl_1794259287371.jpg'],
      availabilityNote: String(b.availabilityNote || 'Disponible bajo configuración Atelier').trim(),
      active: b.active !== false
    };
    db.studioModels.unshift(model);
    appendAudit(db, req.user, 'CREATE', 'studio_modelo', model.id, `Creó modelo configurable ${model.brand} ${model.model}.`);
    await saveDb();
    return res.status(201).json({ model });
  });

  router.post('/admin/configurador/opciones', requirePermMiddleware('studio:admin'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    if (!b.groupId || !b.name) return res.status(400).json({ error: 'Grupo y nombre de opción son obligatorios.' });

    const option = {
      id: generateId('opt'),
      groupId: b.groupId,
      code: String(b.code || `OPT_${Date.now().toString().slice(-5)}`).toUpperCase(),
      name: String(b.name).trim(),
      description: String(b.description || '').trim(),
      swatchHex: b.swatchHex || null,
      active: true
    };
    db.studioOptions.push(option);
    if (b.modelId) {
      db.studioModelOptions.push({
        modelId: b.modelId,
        optionId: option.id,
        priceRd: Math.max(0, Number(b.priceRd) || 0),
        isDefault: Boolean(b.isDefault),
        available: true
      });
    }
    await saveDb();
    return res.status(201).json({ option });
  });

  router.post('/admin/configurador/reglas', requirePermMiddleware('studio:admin'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    if (!b.modelId || !b.sourceOptionId || !b.targetOptionId || !b.message) {
      return res.status(400).json({ error: 'Modelo, opciones origen/destino y mensaje son obligatorios.' });
    }
    const rule = {
      id: generateId('rule'),
      modelId: b.modelId,
      sourceOptionId: b.sourceOptionId,
      targetOptionId: b.targetOptionId,
      ruleType: b.ruleType === 'REQUIERE' ? 'REQUIERE' : 'INCOMPATIBLE',
      message: String(b.message).trim()
    };
    db.studioCompatibilityRules.push(rule);
    await saveDb();
    return res.status(201).json({ rule });
  });

  // Autorizaciones comerciales (Admin aprueba o rechaza; nunca quien solicita)
  router.get('/admin/autorizaciones', requirePermMiddleware('authorizations:approve'), (req, res) => {
    const db = loadDb();
    return res.json({ authorizations: db.authorizations || [] });
  });

  router.patch('/admin/autorizaciones/:id', requirePermMiddleware('authorizations:approve'), async (req, res) => {
    const db = loadDb();
    const authReq = (db.authorizations || []).find((a) => a.id === req.params.id);
    if (!authReq) return res.status(404).json({ error: 'Solicitud de autorización no encontrada.' });
    if (authReq.requestedByUserId === req.user.id && normalizeRoleCode(req.user.role) !== 'ADMIN') {
      return res.status(403).json({ error: 'Regla de control interno: no puede autoaprobar su propia solicitud.' });
    }
    if (authReq.requestedByUserId === req.user.id) {
      return res.status(403).json({ error: 'Segregación de funciones: el solicitante no puede aprobar su propia solicitud.' });
    }
    if (authReq.status !== 'PENDIENTE') {
      return res.status(409).json({ error: `La solicitud ya fue procesada (${authReq.status}).` });
    }

    const decision = String(req.body?.status || '').toUpperCase();
    if (!['APROBADA', 'RECHAZADA'].includes(decision)) {
      return res.status(400).json({ error: 'Estado inválido. Use APROBADA o RECHAZADA.' });
    }
    const now = new Date().toISOString();
    authReq.status = decision;
    authReq.reviewedByUserId = req.user.id;
    authReq.reviewedByName = req.user.name;
    authReq.reviewNotes = String(req.body?.reviewNotes || '').trim();
    authReq.reviewedAt = now;

    appendAudit(db, req.user, 'AUTH_DECISION', 'autorizacion', authReq.id, `Autorización ${authReq.code} marcada ${decision} por ${req.user.name}.`);
    if (emitNotification) {
      emitNotification(db, {
        type: 'authorization',
        priority: 'high',
        title: `Autorización ${decision} · ${authReq.code}`,
        message: `${authReq.typeLabel} para ${authReq.clientName || authReq.operationCode} (${req.user.name})`,
        module: 'autorizaciones',
        targetUserId: authReq.requestedByUserId,
        entityId: authReq.id
      });
    }
    await saveDb();
    return res.json({ authorization: authReq });
  });

  // Supervisión de Oportunidades y Transferencias de Expedientes
  router.get('/admin/oportunidades', requirePermMiddleware('opportunities:read'), (req, res) => {
    const db = loadDb();
    return res.json({ opportunities: db.opportunities || [], stages: OPPORTUNITY_STAGES });
  });

  router.get('/admin/transferencias', requirePermMiddleware('filetransfers:approve'), (req, res) => {
    const db = loadDb();
    return res.json({ fileTransfers: db.fileTransfers || [] });
  });

  router.patch('/admin/transferencias/:id', requirePermMiddleware('filetransfers:approve'), async (req, res) => {
    const db = loadDb();
    const tr = (db.fileTransfers || []).find((t) => t.id === req.params.id);
    if (!tr) return res.status(404).json({ error: 'Solicitud de transferencia no encontrada.' });
    if (tr.status !== 'PENDIENTE') return res.status(409).json({ error: 'La solicitud ya fue resuelta.' });

    const decision = String(req.body?.status || '').toUpperCase();
    if (!['APROBADA', 'RECHAZADA'].includes(decision)) {
      return res.status(400).json({ error: 'Use APROBADA o RECHAZADA.' });
    }

    const now = new Date().toISOString();
    tr.status = decision;
    tr.resolvedByUserId = req.user.id;
    tr.resolvedByName = req.user.name;
    tr.resolvedAt = now;

    if (decision === 'APROBADA') {
      const client = (db.clients || []).find((c) => c.id === tr.clientId);
      if (client) {
        client.ownerAdvisorId = tr.toAdvisorId;
        client.ownerAdvisorName = tr.toAdvisorName;
        client.updatedAt = now;
      }
      (db.opportunities || []).forEach((opp) => {
        if (opp.clientId === tr.clientId && !['GANADA', 'PERDIDA'].includes(opp.stageCode)) {
          opp.advisorId = tr.toAdvisorId;
          opp.advisorName = tr.toAdvisorName;
        }
      });
    }

    appendAudit(db, req.user, 'FILE_TRANSFER', 'transferencia_expediente', tr.id, `Transferencia ${tr.code} (${tr.clientName}) → ${decision}.`);
    await saveDb();
    return res.json({ fileTransfer: tr });
  });

  // Demanda no satisfecha deduplicada
  router.get('/admin/demanda', requirePermMiddleware('demand:read'), (req, res) => {
    const db = loadDb();
    const waitActive = (db.waitlist || []).filter((w) => w.status === 'ACTIVA');
    const grouped = new Map();
    waitActive.forEach((w) => {
      const key = `${w.brand.toLowerCase()}::${w.model.toLowerCase()}`;
      const existing = grouped.get(key) || {
        brand: w.brand,
        model: w.model,
        waitlistCount: 0,
        uniqueClientIds: new Set(),
        avgMaxBudgetRd: 0,
        totalBudgetSum: 0,
        budgetCount: 0,
        entries: []
      };
      existing.waitlistCount += 1;
      existing.uniqueClientIds.add(w.clientId);
      if (w.maxBudgetRd) {
        existing.totalBudgetSum += Number(w.maxBudgetRd);
        existing.budgetCount += 1;
        existing.avgMaxBudgetRd = Math.round(existing.totalBudgetSum / existing.budgetCount);
      }
      existing.entries.push(w);
      grouped.set(key, existing);
    });

    const summary = Array.from(grouped.values()).map((g) => ({
      brand: g.brand,
      model: g.model,
      waitlistCount: g.waitlistCount,
      uniqueClientsCount: g.uniqueClientIds.size,
      avgMaxBudgetRd: g.avgMaxBudgetRd,
      entries: g.entries
    }));
    return res.json({ demand: summary, rawWaitlist: db.waitlist || [] });
  });

  // Base de Conocimiento (Admin)
  router.get('/admin/conocimiento', requirePermMiddleware('knowledge:read'), (req, res) => {
    const db = loadDb();
    return res.json({
      categories: db.knowledgeCategories || [],
      articles: db.knowledgeArticles || []
    });
  });

  router.post('/admin/conocimiento', requirePermMiddleware('knowledge:write'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const title = String(b.title || '').trim();
    const content = String(b.content || '').trim();
    if (title.length < 4 || content.length < 10) {
      return res.status(400).json({ error: 'Título y contenido editorial son obligatorios.' });
    }
    const now = new Date().toISOString();
    const article = {
      id: generateId('art'),
      categoryId: b.categoryId || 'kcat_pol',
      title,
      slug: buildSlug(title),
      status: ['BORRADOR', 'PUBLICADO', 'ARCHIVADO'].includes(b.status) ? b.status : 'PUBLICADO',
      version: 1,
      content,
      versions: [{ version: 1, editorName: req.user.name, content, createdAt: now }],
      publishedAt: b.status === 'BORRADOR' ? null : now,
      createdAt: now,
      updatedAt: now
    };
    db.knowledgeArticles.unshift(article);
    appendAudit(db, req.user, 'CREATE', 'conocimiento', article.id, `Publicó artículo "${article.title}".`);
    await saveDb();
    return res.status(201).json({ article });
  });

  router.patch('/admin/conocimiento/:id', requirePermMiddleware('knowledge:write'), async (req, res) => {
    const db = loadDb();
    const art = (db.knowledgeArticles || []).find((a) => a.id === req.params.id);
    if (!art) return res.status(404).json({ error: 'Artículo no encontrado.' });
    const b = req.body || {};
    const now = new Date().toISOString();
    if (b.title) art.title = String(b.title).trim();
    if (b.content && b.content !== art.content) {
      art.version = (art.version || 1) + 1;
      art.content = String(b.content).trim();
      art.versions = art.versions || [];
      art.versions.unshift({ version: art.version, editorName: req.user.name, content: art.content, createdAt: now });
    }
    if (b.status && ['BORRADOR', 'PUBLICADO', 'ARCHIVADO'].includes(b.status)) {
      art.status = b.status;
      if (b.status === 'PUBLICADO' && !art.publishedAt) art.publishedAt = now;
    }
    art.updatedAt = now;
    await saveDb();
    return res.json({ article: art });
  });

  router.get('/admin/supervision-operativa', requirePermMiddleware('dashboard:read'), (req, res) => {
    const db = loadDb();
    return res.json({
      attendanceRecords: db.attendanceRecords || [],
      testDrives: db.testDrives || [],
      pendingAuthorizations: (db.authorizations || []).filter((a) => a.status === 'PENDIENTE').length,
      pendingFileTransfers: (db.fileTransfers || []).filter((t) => t.status === 'PENDIENTE').length,
      activeTestDrives: (db.testDrives || []).filter((td) => td.status === 'EN_CURSO').length
    });
  });

  return router;
}
