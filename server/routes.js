import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import {
  verifyPassword,
  hashPassword,
  signSessionToken,
  verifySessionToken,
  extractSessionToken,
  setSessionCookie,
  clearSessionCookie,
  sanitizeUser,
  hasPermission,
  normalizeRoleCode,
  getRoleMeta,
  getPrivilegeLevel,
  isStaffRole,
  getPostLoginRedirect,
  getRolesWithMatrix,
  validatePasswordPolicy,
  validatePhoneNumber,
  hashResetToken,
  maskEmail,
  ROLES_CATALOG,
  PERMISSIONS_CATALOG,
  ROLE_PERMISSIONS
} from './auth.js';
import {
  loadDb,
  saveDb,
  appendAudit,
  generateId,
  pushNotification,
  syncClientForUser,
  expireOverdueReservations
} from './store.js';
import { isPostgresConfigured, checkDatabaseHealth, syncRbacRolesAndPermissionsToPostgres, pgRecordAuthAudit } from './db.js';
import { isSmtpConfigured, sendPasswordResetEmail, sendVerificationEmail } from './mailer.js';
import { createEmpleadoRouter } from './empleado.js';
import { createMiAuraRouter } from './mi-aura.js';
import { createEnterpriseAdminRouter } from './enterprise.js';
import { createStudioCrmRouter } from './studio-crm.js';
import { saveValidatedBase64Image, removePublicVehicleFileIfOrphan } from './services/uploads.js';
import { sanitizeCsvCell, calculateMonthlyFinancing } from './services/util.js';
import { listPublicVehicles, recordVehiclePriceChange, incrementVehicleViews } from './repositories/catalog.js';
import { validateAppointmentUpdateOrCreate } from './repositories/operations.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads', 'vehicles');

// In-memory brute-force protection per email/IP
const loginFailures = new Map();
const resetRequests = new Map();

function buildPublicBaseUrl(req) {
  const envUrl = String(process.env.APP_URL || '').trim();
  if (envUrl && /^https?:\/\//i.test(envUrl) && !envUrl.includes('MY_APP_URL')) {
    return envUrl.replace(/\/+$/, '');
  }
  const proto = String(req.headers?.['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = String(req.headers?.['x-forwarded-host'] || req.get('host') || 'localhost:3000').split(',')[0].trim();
  return `${proto}://${host}`;
}

function verifySameOriginMutation(req, res, next) {
  const method = String(req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return next();
  const authHeader = String(req.headers?.authorization || '');
  if (authHeader.toLowerCase().startsWith('bearer ')) return next();

  const xrw = String(req.headers?.['x-requested-with'] || '');
  if (xrw.toLowerCase() === 'xmlhttprequest') return next();

  const origin = String(req.headers?.origin || '');
  const host = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return next();
    } catch {}
  }
  if (!origin && !req.headers?.cookie) return next();
  if (!origin && req.headers?.referer && host) {
    try {
      if (new URL(req.headers.referer).host === host) return next();
    } catch {}
  }
  return res.status(403).json({
    error: 'Solicitud bloqueada por verificación de origen.',
    code: 'FORBIDDEN_ORIGIN'
  });
}

function attachUser(req, res, next) {
  const db = loadDb();
  const token = extractSessionToken(req);
  if (token) {
    const parsed = verifySessionToken(token);
    if (parsed) {
      const user = db.users.find((u) => u.id === parsed.uid && u.active !== false);
      if (user) {
        const pwdChangedMs = user.passwordUpdatedAt ? new Date(user.passwordUpdatedAt).getTime() : 0;
        if (!pwdChangedMs || (parsed.iat && parsed.iat >= pwdChangedMs)) {
          req.user = user;
        }
      }
    }
  }
  next();
}

function buildPermissionDeniedPayload(user, permission, actionLabel) {
  const meta = user ? getRoleMeta(user.role) : ROLES_CATALOG.CLIENTE_VIP;
  return {
    error: `No puede realizar la acción "${actionLabel || permission}" porque no posee los permisos necesarios.`,
    code: 'FORBIDDEN_PERMISSION',
    action: actionLabel || permission,
    requiredPermission: permission,
    userRole: meta.codigo,
    userRoleName: meta.nombre,
    privilegeLevel: meta.nivel_privilegio
  };
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Sesión requerida o expirada. Inicie sesión nuevamente.' });
  }
  next();
}

function requireAdminConsoleAccess(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Autenticación administrativa requerida.' });
  }
  const roleCode = normalizeRoleCode(req.user.role);
  if (roleCode !== 'ADMIN' && roleCode !== 'INSPECTOR_TECNICO') {
    return res.status(403).json(
      buildPermissionDeniedPayload(
        req.user,
        'admin:access',
        roleCode === 'ASESOR_CONCIERGE'
          ? 'Acceder al Panel Administrativo (Use Employee Workspace)'
          : 'Acceder al Panel de Administración'
      )
    );
  }
  next();
}

function requirePerm(permission, actionLabel = '') {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Autenticación requerida.' });
    }
    if (!hasPermission(req.user, permission)) {
      return res.status(403).json(buildPermissionDeniedPayload(req.user, permission, actionLabel || permission));
    }
    next();
  };
}

function normalizeVin(vin) {
  return String(vin || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function formatMileage(km) {
  const n = Math.max(0, parseInt(km, 10) || 0);
  return `${n.toLocaleString('en-US')} km`;
}

function formatPriceRd(num) {
  const n = Math.max(0, parseInt(num, 10) || 0);
  return `RD$ ${n.toLocaleString('en-US')}`;
}

const sseClients = new Set();
let monitorStarted = false;

function formatNotificationsForUser(db, userId, limit = 50) {
  const all = (db.notifications || []).filter((n) => !(n.archivedBy || []).includes(userId));
  const unreadCount = all.filter((n) => !(n.readBy || []).includes(userId)).length;
  const items = all.slice(0, limit).map((n) => ({
    id: n.id,
    type: n.type,
    priority: n.priority || 'normal',
    title: n.title,
    message: n.message,
    module: n.module,
    entityId: n.entityId || null,
    read: (n.readBy || []).includes(userId),
    at: n.createdAt
  }));
  return {
    unreadCount,
    totalCount: all.length,
    count: unreadCount,
    serverTime: new Date().toISOString(),
    items
  };
}

function broadcastSseEvent(eventName, buildPayload) {
  for (const client of sseClients) {
    try {
      const payload = buildPayload(client);
      if (payload !== null && payload !== undefined) {
        client.res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
      }
    } catch {
      sseClients.delete(client);
    }
  }
}

function isEmployeeRelevantNotification(n, userId) {
  if (!n) return false;
  if ((n.archivedBy || []).includes(userId)) return false;
  if (['usuarios', 'auditoria', 'configuracion'].includes(n.module) || n.type === 'security') return false;
  if (n.targetUserId && n.targetUserId !== userId) return false;
  return true;
}

function formatNotificationsForStreamClient(db, client) {
  if (!client?.isEmployeeStream) {
    return formatNotificationsForUser(db, client.userId);
  }
  const all = (db.notifications || []).filter((n) => isEmployeeRelevantNotification(n, client.userId));
  const unreadCount = all.filter((n) => !(n.readBy || []).includes(client.userId)).length;
  return {
    unreadCount,
    totalCount: all.length,
    count: unreadCount,
    serverTime: new Date().toISOString(),
    items: all.slice(0, 60).map((n) => ({
      id: n.id,
      type: n.type,
      priority: n.priority || 'normal',
      title: n.title,
      message: n.message,
      module: n.module,
      entityId: n.entityId || null,
      read: (n.readBy || []).includes(client.userId),
      at: n.createdAt
    }))
  };
}

function emitNotification(db, payload) {
  const created = pushNotification(db, payload);
  if (!created) return null;
  broadcastSseEvent('notification', (client) => {
    if (client.isEmployeeStream && !isEmployeeRelevantNotification(created, client.userId)) {
      return null;
    }
    return {
      notification: {
        id: created.id,
        type: created.type,
        priority: created.priority,
        title: created.title,
        message: created.message,
        module: created.module,
        entityId: created.entityId,
        read: false,
        at: created.createdAt
      },
      snapshot: formatNotificationsForStreamClient(db, client)
    };
  });
  return created;
}

function emitSync(db, targetUserId = null) {
  broadcastSseEvent('sync', (client) => {
    if (targetUserId && client.userId !== targetUserId) return null;
    return formatNotificationsForStreamClient(db, client);
  });
}

function startNotificationMonitor() {
  if (monitorStarted) return;
  monitorStarted = true;

  const runCheck = async () => {
    try {
      const db = loadDb();
      const now = Date.now();
      let createdAny = false;

      // 1. Citas próximas dentro de las siguientes 2 horas
      (db.appointments || []).forEach((a) => {
        if (a.status !== 'Programada' && a.status !== 'Confirmada') return;
        const diff = new Date(a.scheduledAt).getTime() - now;
        if (diff > 0 && diff <= 2 * 60 * 60 * 1000) {
          const mins = Math.max(1, Math.round(diff / 60000));
          const res = emitNotification(db, {
            sourceKey: `mon_appt_soon_${a.id}`,
            type: 'appointment',
            priority: 'high',
            title: `Cita próxima en ${mins} min · ${a.code}`,
            message: `${a.clientName} · ${a.vehicleTitle} (${a.showroom})`,
            module: 'citas',
            entityId: a.id
          });
          if (res) createdAny = true;
        }
      });

      // 2. Reservas activas por vencer en las próximas 24 horas
      (db.reservations || []).forEach((r) => {
        if (r.status !== 'Activa' || !r.expiresAt) return;
        const diff = new Date(r.expiresAt).getTime() - now;
        if (diff > -86400000 && diff <= 24 * 60 * 60 * 1000) {
          const res = emitNotification(db, {
            sourceKey: `mon_res_exp_${r.id}`,
            type: 'reservation',
            priority: 'high',
            title: diff <= 0 ? `Reserva vencida · ${r.code}` : `Reserva por vencer · ${r.code}`,
            message: `${r.clientName} · ${r.vehicleTitle} (${formatPriceRd(r.depositAmount)})`,
            module: 'reservas',
            entityId: r.id
          });
          if (res) createdAny = true;
        }
      });

      // 3. Consultas nuevas sin seguimiento por más de 2 horas
      (db.inquiries || []).forEach((inq) => {
        if (inq.status !== 'Nueva') return;
        const age = now - new Date(inq.createdAt).getTime();
        if (age >= 2 * 60 * 60 * 1000) {
          const res = emitNotification(db, {
            sourceKey: `mon_inq_sla_${inq.id}`,
            type: 'inquiry',
            priority: 'high',
            title: `Consulta pendiente de atención · ${inq.code}`,
            message: `${inq.clientName} espera respuesta por ${inq.vehicleTitle}`,
            module: 'consultas',
            entityId: inq.id
          });
          if (res) createdAny = true;
        }
      });

      if (createdAny) {
        await saveDb();
      }
    } catch (err) {
      console.error('Error en monitor 24/7 de notificaciones:', err);
    }
  };

  const startupTimer = setTimeout(runCheck, 5000);
  if (typeof startupTimer.unref === 'function') startupTimer.unref();
  const timer = setInterval(runCheck, 45000);
  if (typeof timer.unref === 'function') timer.unref();
}

export function createApiRouter() {
  const router = express.Router();
  router.use(verifySameOriginMutation);
  router.use(attachUser);
  startNotificationMonitor();

  if (isPostgresConfigured()) {
    syncRbacRolesAndPermissionsToPostgres(ROLES_CATALOG, PERMISSIONS_CATALOG, ROLE_PERMISSIONS).catch(() => {});
  }

  // =========================================================================
  // 1. AUTENTICACIÓN REAL (LOGIN, REGISTRO, BOOTSTRAP INICIAL, SESIÓN, LOGOUT)
  // =========================================================================
  router.get('/auth/setup-status', (req, res) => {
    const db = loadDb();
    const hasAdmin = db.users.some((u) => normalizeRoleCode(u.role) === 'ADMIN' && u.active !== false);
    const envManaged = Boolean(process.env.AURA_ADMIN_EMAIL && process.env.AURA_ADMIN_PASS);
    return res.json({
      needsInitialAdmin: !hasAdmin && !envManaged,
      postgresConfigured: isPostgresConfigured()
    });
  });

  router.post('/auth/bootstrap-admin', async (req, res) => {
    const db = loadDb();
    const hasAdmin = db.users.some((u) => normalizeRoleCode(u.role) === 'ADMIN' && u.active !== false);
    if (hasAdmin || (process.env.AURA_ADMIN_EMAIL && process.env.AURA_ADMIN_PASS)) {
      return res.status(403).json({
        error: 'El Administrador General ya ha sido configurado en el sistema.',
        code: 'BOOTSTRAP_LOCKED'
      });
    }

    const name = String(req.body?.name || '').trim();
    const email = normalizeEmail(req.body?.email);
    const phone = String(req.body?.phone || '').trim();
    const password = String(req.body?.password || '');

    if (name.length < 3 || !/[a-zA-ZÀ-ÿ]{2,}/.test(name)) {
      return res.status(400).json({ error: 'Ingrese un nombre completo válido (mínimo 3 caracteres alfabéticos).' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email)) {
      return res.status(400).json({ error: 'Ingrese un correo electrónico corporativo válido.' });
    }
    const pwdCheck = validatePasswordPolicy(password, { email, name });
    if (!pwdCheck.valid) {
      return res.status(400).json({ error: pwdCheck.error });
    }
    if (db.users.some((u) => normalizeEmail(u.email) === email)) {
      return res.status(409).json({ error: 'Ya existe un usuario registrado con ese correo.' });
    }

    const now = new Date().toISOString();
    const adminUser = {
      id: generateId('usr'),
      name,
      email,
      phone,
      documentId: '',
      sedeId: 'santo-domingo',
      role: 'ADMIN',
      title: 'Administrador General',
      passwordHash: hashPassword(password),
      emailVerified: true,
      active: true,
      lastLoginAt: now,
      createdAt: now
    };
    db.users.push(adminUser);
    appendAudit(db, adminUser, 'BOOTSTRAP_ADMIN', 'usuario', adminUser.id, `Inicializó cuenta maestra Administrador General (${email}).`);
    await pgRecordAuthAudit(null, email, 'REGISTRO', true, req.ip, req.headers['user-agent'], 'Bootstrap Administrador General');
    await saveDb();

    const token = signSessionToken({ uid: adminUser.id, role: adminUser.role });
    setSessionCookie(res, token, req);

    return res.status(201).json({
      authenticated: true,
      token,
      user: sanitizeUser(adminUser),
      redirectTo: '/admin.html'
    });
  });

  router.get('/auth/me', (req, res) => {
    if (!req.user) {
      return res.json({ authenticated: false, user: null, redirectTo: null });
    }
    return res.json({
      authenticated: true,
      user: sanitizeUser(req.user),
      redirectTo: getPostLoginRedirect(req.user.role)
    });
  });

  router.post('/auth/login', async (req, res) => {
    const db = loadDb();
    const email = normalizeEmail(req.body?.email || req.body?.identifier);
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({ error: 'Debe ingresar su correo electrónico y contraseña.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Ingrese un correo electrónico válido.' });
    }

    const lockKey = `${req.ip}:${email}`;
    const lockInfo = loginFailures.get(lockKey);
    if (lockInfo && lockInfo.lockedUntil && lockInfo.lockedUntil > Date.now()) {
      const waitSec = Math.ceil((lockInfo.lockedUntil - Date.now()) / 1000);
      return res.status(429).json({
        error: `Demasiados intentos fallidos. Intente de nuevo en ${waitSec} segundos.`
      });
    }

    const user = db.users.find((u) => normalizeEmail(u.email) === email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      const count = (lockInfo?.count || 0) + 1;
      loginFailures.set(lockKey, {
        count,
        lockedUntil: count >= 5 ? Date.now() + 5 * 60 * 1000 : null
      });
      await pgRecordAuthAudit(null, email, 'LOGIN_FALLIDO', false, req.ip, req.headers['user-agent'], 'Credenciales inválidas');
      return res.status(401).json({ error: 'Credenciales inválidas. Verifique correo y contraseña.' });
    }

    if (user.active === false) {
      return res.status(403).json({
        error: 'Su cuenta ha sido suspendida. Contacte al Administrador General.',
        code: 'ACCOUNT_DISABLED'
      });
    }

    loginFailures.delete(lockKey);
    user.role = normalizeRoleCode(user.role);
    user.lastLoginAt = new Date().toISOString();
    appendAudit(db, user, 'LOGIN', 'auth', user.id, `Inicio de sesión exitoso (${user.role}, nivel ${getPrivilegeLevel(user.role)}).`);
    await pgRecordAuthAudit(null, email, 'LOGIN_EXITOSO', true, req.ip, req.headers['user-agent'], `Rol ${user.role}`);
    await saveDb();

    const token = signSessionToken({ uid: user.id, role: user.role });
    setSessionCookie(res, token, req);

    return res.json({
      authenticated: true,
      token,
      user: sanitizeUser(user),
      redirectTo: getPostLoginRedirect(user.role)
    });
  });

  router.post('/auth/register', async (req, res) => {
    const db = loadDb();
    const name = String(req.body?.name || '').trim();
    const email = normalizeEmail(req.body?.email);
    const phone = String(req.body?.phone || '').trim();
    const password = String(req.body?.password || '');

    if (name.length < 3 || !/[a-zA-ZÀ-ÿ]{2,}/.test(name)) {
      return res.status(400).json({ error: 'Ingrese su nombre completo válido (mínimo 3 caracteres).' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email)) {
      return res.status(400).json({ error: 'Ingrese un correo electrónico válido.' });
    }
    if (phone) {
      const phoneCheck = validatePhoneNumber(phone);
      if (!phoneCheck.valid) {
        return res.status(400).json({ error: phoneCheck.error });
      }
    }
    const regPwdCheck = validatePasswordPolicy(password, { email, name });
    if (!regPwdCheck.valid) {
      return res.status(400).json({ error: regPwdCheck.error });
    }

    const now = new Date().toISOString();
    if (!Array.isArray(db.emailVerificationTokens)) db.emailVerificationTokens = [];

    const existingUser = db.users.find((u) => normalizeEmail(u.email) === email);
    if (existingUser) {
      // Caso 1: Reclamo explícito de contacto CRM previo (Corrección 3.2)
      if (existingUser.isCrmContact === true && existingUser.active === false) {
        existingUser.name = name;
        if (phone) existingUser.phone = phone;
        existingUser.passwordHash = hashPassword(password);
        existingUser.passwordUpdatedAt = now;
        existingUser.isCrmContact = false;
        existingUser.active = true;
        existingUser.emailVerified = false;
        existingUser.lastLoginAt = now;

        const client = syncClientForUser(db, existingUser);
        const rawVerToken = crypto.randomBytes(24).toString('base64url');
        db.emailVerificationTokens.unshift({
          id: generateId('ver'),
          userId: existingUser.id,
          tokenHash: hashResetToken(rawVerToken),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          usedAt: null,
          createdAt: now
        });

        const verifyUrl = `${buildPublicBaseUrl(req)}/verificar.html?token=${encodeURIComponent(rawVerToken)}`;
        await sendVerificationEmail({ to: existingUser.email, name: existingUser.name, verifyUrl, token: rawVerToken });
        appendAudit(db, existingUser, 'CLAIM_CRM_ACCOUNT', 'usuario', existingUser.id, `Cliente CRM reclamó su cuenta web (${email}).`);
        await saveDb();

        const token = signSessionToken({ uid: existingUser.id, role: existingUser.role });
        setSessionCookie(res, token, req);
        return res.status(200).json({
          authenticated: true,
          claimedCrm: true,
          verificationPending: true,
          token,
          user: sanitizeUser(existingUser),
          clientId: client?.id || null
        });
      }

      // Caso 2: Cuenta pendiente de verificación — NO sobreescribir contraseña ni emitir sesión
      if (existingUser.active !== false && !existingUser.emailVerified) {
        return res.status(200).json({
          ok: true,
          pendingVerification: true,
          authenticated: false,
          message: 'Si el correo ya tiene un registro pendiente de verificación, revisa tu bandeja o solicita un nuevo enlace en /verificar.html.'
        });
      }

      return res.status(409).json({ error: 'Ya existe una cuenta registrada con ese correo electrónico.' });
    }

    const newUser = {
      id: generateId('usr'),
      name,
      email,
      phone: phone || '+1 (809) 000-0000',
      documentId: '',
      sedeId: 'santo-domingo',
      role: 'CLIENTE_VIP',
      title: 'Cliente Portal VIP',
      passwordHash: hashPassword(password),
      emailVerified: false,
      isCrmContact: false,
      themePreference: 'dark',
      active: true,
      lastLoginAt: now,
      createdAt: now
    };
    db.users.push(newUser);
    const client = syncClientForUser(db, newUser);

    const rawVerToken = crypto.randomBytes(24).toString('base64url');
    db.emailVerificationTokens.unshift({
      id: generateId('ver'),
      userId: newUser.id,
      tokenHash: hashResetToken(rawVerToken),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      usedAt: null,
      createdAt: now
    });

    const verifyUrl = `${buildPublicBaseUrl(req)}/verificar.html?token=${encodeURIComponent(rawVerToken)}`;
    await sendVerificationEmail({ to: newUser.email, name: newUser.name, verifyUrl, token: rawVerToken });

    appendAudit(db, newUser, 'REGISTER', 'usuario', newUser.id, `Nuevo cliente VIP registrado: ${name} (${email}).`);
    emitNotification(db, {
      type: 'client',
      priority: 'normal',
      title: 'Nuevo cliente registrado',
      message: `${name} (${email}) creó una cuenta en el portal web.`,
      module: 'clientes',
      entityId: client.id
    });
    await saveDb();

    const token = signSessionToken({ uid: newUser.id, role: newUser.role });
    setSessionCookie(res, token, req);

    return res.status(201).json({
      authenticated: true,
      verificationPending: true,
      token,
      user: sanitizeUser(newUser)
    });
  });

  router.post('/auth/verify', async (req, res) => {
    const rawToken = String(req.body?.token || req.query?.token || '').trim();
    if (!rawToken || rawToken.length < 16) {
      return res.status(400).json({ error: 'Token de verificación inválido.' });
    }
    const db = loadDb();
    if (!Array.isArray(db.emailVerificationTokens)) db.emailVerificationTokens = [];
    const tokenHash = hashResetToken(rawToken);
    const nowMs = Date.now();
    const record = db.emailVerificationTokens.find(
      (t) => t.tokenHash === tokenHash && !t.usedAt && new Date(t.expiresAt).getTime() > nowMs
    );
    if (!record) {
      return res.status(400).json({ error: 'El enlace de verificación es inválido o ha expirado.' });
    }
    const user = db.users.find((u) => u.id === record.userId && u.active !== false);
    if (!user) return res.status(404).json({ error: 'Cuenta asociada no encontrada.' });

    const nowIso = new Date().toISOString();
    record.usedAt = nowIso;
    user.emailVerified = true;
    user.emailVerifiedAt = nowIso;
    appendAudit(db, user, 'EMAIL_VERIFIED', 'auth', user.id, `Verificó correo electrónico (${user.email}).`);
    await saveDb();

    return res.json({
      ok: true,
      verified: true,
      user: sanitizeUser(user),
      message: 'Correo electrónico verificado exitosamente.'
    });
  });

  router.post('/auth/resend', async (req, res) => {
    const email = normalizeEmail(req.body?.email || req.user?.email);
    if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email)) {
      return res.status(400).json({ error: 'Ingrese un correo electrónico válido.' });
    }
    const db = loadDb();
    if (!Array.isArray(db.emailVerificationTokens)) db.emailVerificationTokens = [];
    const user = db.users.find((u) => normalizeEmail(u.email) === email && u.active !== false && !u.emailVerified);

    if (user) {
      const nowIso = new Date().toISOString();
      db.emailVerificationTokens.forEach((t) => {
        if (t.userId === user.id && !t.usedAt) t.usedAt = nowIso;
      });
      const rawVerToken = crypto.randomBytes(24).toString('base64url');
      db.emailVerificationTokens.unshift({
        id: generateId('ver'),
        userId: user.id,
        tokenHash: hashResetToken(rawVerToken),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        usedAt: null,
        createdAt: nowIso
      });
      const verifyUrl = `${buildPublicBaseUrl(req)}/verificar.html?token=${encodeURIComponent(rawVerToken)}`;
      await sendVerificationEmail({ to: user.email, name: user.name, verifyUrl, token: rawVerToken });
      await saveDb();
    }

    return res.json({
      ok: true,
      smtpConfigured: isSmtpConfigured(),
      message: 'Si la cuenta existe y está pendiente de verificación, se ha enviado un nuevo enlace al correo.'
    });
  });

  router.patch('/auth/preferences', requireAuth, async (req, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.user.id);
    if (!user) return res.status(404).json({ error: 'Usuario no encontrado.' });
    const theme = req.body?.themePreference === 'light' ? 'light' : 'dark';
    user.themePreference = theme;
    await saveDb();
    return res.json({ ok: true, themePreference: theme, user: sanitizeUser(user) });
  });

  router.post('/auth/logout', async (req, res) => {
    if (req.user) {
      const db = loadDb();
      appendAudit(db, req.user, 'LOGOUT', 'auth', req.user.id, 'Cerró su sesión manualmente.');
      await saveDb();
    }
    clearSessionCookie(res, req);
    return res.json({ ok: true });
  });

  // =========================================================================
  // 1B. RESTABLECER Y CAMBIAR CONTRASEÑA (TOKENS SHA-256 + EXPIRACIÓN 30 MIN)
  // =========================================================================
  async function handleForgotPassword(req, res) {
    const email = normalizeEmail(req.body?.email || req.body?.identifier);
    if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email)) {
      return res.status(400).json({ error: 'Ingrese un correo electrónico válido.' });
    }

    const rateKey = `${req.ip}:${email}`;
    const nowMs = Date.now();
    const rateInfo = resetRequests.get(rateKey);
    if (rateInfo && rateInfo.resetAt > nowMs && rateInfo.count >= 5) {
      const waitMin = Math.max(1, Math.ceil((rateInfo.resetAt - nowMs) / 60000));
      return res.status(429).json({
        error: `Demasiadas solicitudes de recuperación. Intente nuevamente en ${waitMin} min.`
      });
    }
    resetRequests.set(rateKey, {
      count: rateInfo && rateInfo.resetAt > nowMs ? rateInfo.count + 1 : 1,
      resetAt: rateInfo && rateInfo.resetAt > nowMs ? rateInfo.resetAt : nowMs + 15 * 60 * 1000
    });

    const db = loadDb();
    if (!Array.isArray(db.passwordResetTokens)) db.passwordResetTokens = [];
    const user = db.users.find((u) => normalizeEmail(u.email) === email && u.active !== false);

    if (user) {
      const nowIso = new Date().toISOString();
      db.passwordResetTokens.forEach((t) => {
        if (t.userId === user.id && !t.usedAt) {
          t.usedAt = nowIso;
        }
      });

      const rawToken = crypto.randomBytes(24).toString('base64url');
      const tokenHash = hashResetToken(rawToken);
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

      db.passwordResetTokens.unshift({
        id: generateId('rst'),
        userId: user.id,
        tokenHash,
        requestedIp: req.ip || null,
        expiresAt,
        usedAt: null,
        createdAt: nowIso
      });

      const resetUrl = `${buildPublicBaseUrl(req)}/pages/restablecer.html?token=${encodeURIComponent(rawToken)}`;
      await sendPasswordResetEmail({
        to: user.email,
        name: user.name,
        resetUrl,
        token: rawToken,
        expiresMinutes: 30
      });

      appendAudit(db, user, 'PASSWORD_RESET_REQUEST', 'auth', user.id, `Solicitó restablecimiento de contraseña para ${user.email}.`);
      await pgRecordAuthAudit(null, email, 'SOLICITUD_RECUPERACION', true, req.ip, req.headers['user-agent'], 'Token de recuperación generado');
      await saveDb();
    }

    return res.json({
      ok: true,
      smtpConfigured: isSmtpConfigured(),
      message: 'Si el correo electrónico está registrado y activo, recibirás las instrucciones y el código para restablecer tu contraseña (vigencia de 30 minutos).'
    });
  }

  router.post('/auth/forgot-password', handleForgotPassword);
  router.post('/auth/recover', handleForgotPassword);

  router.get('/auth/reset-password/verify', (req, res) => {
    const rawToken = String(req.query?.token || '').trim();
    if (!rawToken || rawToken.length < 16) {
      return res.status(400).json({ valid: false, error: 'El código o enlace de recuperación es inválido.' });
    }

    const db = loadDb();
    const tokenHash = hashResetToken(rawToken);
    const nowMs = Date.now();
    const record = (db.passwordResetTokens || []).find(
      (t) => t.tokenHash === tokenHash && !t.usedAt && new Date(t.expiresAt).getTime() > nowMs
    );
    if (!record) {
      return res.status(400).json({ valid: false, error: 'El código o enlace de recuperación es inválido o ha expirado.' });
    }

    const user = db.users.find((u) => u.id === record.userId && u.active !== false);
    if (!user) {
      return res.status(400).json({ valid: false, error: 'La cuenta asociada no se encuentra disponible.' });
    }

    return res.json({
      valid: true,
      maskedEmail: maskEmail(user.email),
      roleName: getRoleMeta(user.role).nombre,
      expiresAt: record.expiresAt
    });
  });

  async function handleResetPassword(req, res) {
    const rawToken = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!rawToken || rawToken.length < 16) {
      return res.status(400).json({ error: 'Ingrese un código o token de recuperación válido.' });
    }

    const db = loadDb();
    const tokenHash = hashResetToken(rawToken);
    const nowMs = Date.now();
    const record = (db.passwordResetTokens || []).find(
      (t) => t.tokenHash === tokenHash && !t.usedAt && new Date(t.expiresAt).getTime() > nowMs
    );

    if (!record) {
      return res.status(400).json({ error: 'El código o enlace de recuperación es inválido o ha expirado.' });
    }

    const user = db.users.find((u) => u.id === record.userId && u.active !== false);
    if (!user) {
      return res.status(404).json({ error: 'La cuenta asociada no existe o está desactivada.' });
    }

    const pwdCheck = validatePasswordPolicy(newPassword, { email: user.email, name: user.name });
    if (!pwdCheck.valid) {
      return res.status(400).json({ error: pwdCheck.error });
    }

    if (verifyPassword(newPassword, user.passwordHash)) {
      return res.status(400).json({ error: 'La nueva contraseña debe ser diferente a tu contraseña anterior.' });
    }

    const nowIso = new Date().toISOString();
    (db.passwordResetTokens || []).forEach((t) => {
      if (t.userId === user.id && !t.usedAt) {
        t.usedAt = nowIso;
      }
    });

    user.passwordHash = hashPassword(newPassword);
    user.passwordUpdatedAt = nowIso;

    const userEmail = normalizeEmail(user.email);
    for (const key of loginFailures.keys()) {
      if (key.endsWith(`:${userEmail}`)) loginFailures.delete(key);
    }

    appendAudit(db, user, 'PASSWORD_RESET', 'auth', user.id, `Restableció su contraseña mediante token de recuperación (${user.email}).`);
    await pgRecordAuthAudit(null, userEmail, 'CAMBIO_PASSWORD', true, req.ip, req.headers['user-agent'], 'Contraseña restablecida y sesiones previas revocadas');
    emitNotification(db, {
      type: 'security',
      priority: 'normal',
      title: 'Contraseña restablecida',
      message: `${user.name} (${user.email}) completó el restablecimiento de su contraseña.`,
      module: 'usuarios',
      entityId: user.id
    });
    await saveDb();

    return res.json({
      ok: true,
      message: 'Contraseña restablecida correctamente. Por seguridad, tus sesiones anteriores fueron cerradas.',
      role: normalizeRoleCode(user.role),
      redirectTo: getPostLoginRedirect(user.role) || '/index.html'
    });
  }

  router.post('/auth/reset-password', handleResetPassword);
  router.post('/auth/reset', handleResetPassword);

  router.post('/auth/change-password', requireAuth, async (req, res) => {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Debe ingresar su contraseña actual y la nueva contraseña.' });
    }

    const db = loadDb();
    const user = db.users.find((u) => u.id === req.user.id && u.active !== false);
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
    appendAudit(db, user, 'CHANGE_PASSWORD', 'auth', user.id, `Actualizó su contraseña desde el portal.`);
    await pgRecordAuthAudit(null, normalizeEmail(user.email), 'CAMBIO_PASSWORD', true, req.ip, req.headers['user-agent'], 'Cambio manual autenticado');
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
  // 2. ENDPOINTS PÚBLICOS (SINCRONIZACIÓN REAL CON CATÁLOGO Y CONTACTO)
  // =========================================================================
  router.get('/public/vehicles', async (req, res) => {
    const db = loadDb();
    if (expireOverdueReservations(db)) {
      await saveDb();
    }
    const list = await listPublicVehicles({
      category: req.query.category || '',
      search: req.query.search || '',
      brand: req.query.brand || ''
    });
    return res.json({
      vehicles: list,
      settings: db.settings
    });
  });

  router.post('/public/vehicles/:id/view', async (req, res) => {
    const views = await incrementVehicleViews(req.params.id);
    if (views === null) return res.status(404).json({ error: 'Vehículo no encontrado.' });
    return res.json({ views });
  });

  router.get('/public/settings', (req, res) => {
    const db = loadDb();
    return res.json({ settings: db.settings });
  });

  router.post('/public/inquiries', requireAuth, async (req, res) => {
    if (!hasPermission(req.user, 'contacto:crear')) {
      return res.status(403).json(
        buildPermissionDeniedPayload(req.user, 'contacto:crear', 'Enviar solicitud de contacto privada')
      );
    }
    const db = loadDb();
    const name = String(req.body?.name || req.user?.name || '').trim();
    const email = normalizeEmail(req.body?.email || req.user?.email || '');
    const phone = String(req.body?.phone || req.user?.phone || '').trim();
    const vehicleRef = String(req.body?.vehicle || '').trim();
    const location = String(req.body?.location || 'Santo Domingo').trim();
    const message = String(req.body?.comments || req.body?.message || '').trim();

    if (!name || !email || !phone) {
      return res.status(400).json({ error: 'Nombre, teléfono y correo electrónico son obligatorios.' });
    }

    let client = db.clients.find((c) => normalizeEmail(c.email) === email);
    if (!client) {
      client = {
        id: generateId('cli'),
        userId: req.user?.id || null,
        name,
        email,
        phone,
        documentId: '',
        city: location,
        segment: 'Prospecto Web',
        notes: 'Creado automáticamente desde formulario de contacto.',
        createdAt: new Date().toISOString()
      };
      db.clients.push(client);
    }

    const matchedVehicle = db.vehicles.find(
      (v) => v.id === vehicleRef || v.sku === vehicleRef || v.title.toLowerCase().includes(vehicleRef.toLowerCase())
    );

    const codeNum = 100 + db.inquiries.length + 1;
    const inquiry = {
      id: generateId('inq'),
      code: `INQ-2026-${String(codeNum).padStart(6, '0')}`,
      clientId: client.id,
      clientName: name,
      clientEmail: email,
      clientPhone: phone,
      vehicleId: matchedVehicle ? matchedVehicle.id : null,
      vehicleTitle: matchedVehicle ? matchedVehicle.title : (vehicleRef || 'Consulta General de Atelier'),
      location: location === 'santiago' ? 'Santiago' : 'Santo Domingo',
      channel: 'Web Pública',
      status: 'Nueva',
      assignedTo: null,
      assignedName: 'Sin asignar',
      message: message || 'Solicitud de información y prueba privada.',
      notes: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    db.inquiries.unshift(inquiry);
    appendAudit(db, req.user || null, 'CREATE', 'consulta', inquiry.id, `Nueva consulta web ${inquiry.code} de ${name}.`);
    emitNotification(db, {
      type: 'inquiry',
      priority: 'high',
      title: `Nueva consulta · ${inquiry.code}`,
      message: `${name} preguntó por ${inquiry.vehicleTitle} (${inquiry.location})`,
      module: 'consultas',
      entityId: inquiry.id,
      createdAt: inquiry.createdAt
    });
    await saveDb();

    return res.status(201).json({ inquiry });
  });

  router.post('/public/financing-simulations', async (req, res) => {
    const db = loadDb();
    const vehicleId = String(req.body?.vehicleId || '').trim();
    const vehicleTitle = String(req.body?.vehicleTitle || '').trim();
    const vehiclePrice = Math.max(0, Number(req.body?.vehiclePrice) || 0);
    const downPayment = Math.max(0, Number(req.body?.downPayment) || 0);
    const months = Math.max(12, Math.min(84, parseInt(req.body?.months, 10) || 48));

    if (!vehiclePrice) {
      return res.status(400).json({ error: 'Monto del vehículo inválido.' });
    }

    const rate = Math.max(0, Number(db.settings.referenceInterestRate ?? 8.9));
    const calc = calculateMonthlyFinancing({
      price: vehiclePrice,
      downPayment,
      months,
      annualRatePct: rate
    });

    const clientName = req.user?.name || String(req.body?.clientName || 'Visitante Web').trim();
    const clientEmail = req.user?.email || normalizeEmail(req.body?.clientEmail || '');
    const client = clientEmail ? db.clients.find((c) => normalizeEmail(c.email) === clientEmail) : null;

    const sim = {
      id: generateId('fin'),
      code: `FIN-2026-${String(300 + db.financing.length + 1).padStart(4, '0')}`,
      clientId: client ? client.id : null,
      clientName,
      clientEmail: clientEmail || 'sin-registro@web.do',
      vehicleId: vehicleId || null,
      vehicleTitle: vehicleTitle || 'Vehículo Aura Motors',
      vehiclePrice,
      downPayment: calc.downPayment,
      downPaymentPct: calc.downPaymentPct,
      loanAmount: calc.loanAmount,
      months,
      annualRatePct: rate,
      estimatedMonthly: calc.monthly,
      bankPartner: 'Por definir',
      status: 'Simulación Pública',
      isReferenceOnly: true,
      notes: 'Simulación referencial registrada desde la ficha del vehículo.',
      createdAt: new Date().toISOString()
    };

    db.financing.unshift(sim);
    emitNotification(db, {
      type: 'financing',
      priority: 'medium',
      title: `Simulación recibida · ${sim.code}`,
      message: `${clientName} · ${formatPriceRd(calc.monthly)}/mes (${months} meses)`,
      module: 'financiamiento',
      entityId: sim.id,
      createdAt: sim.createdAt
    });
    await saveDb();
    return res.status(201).json({ simulation: sim });
  });

  // =========================================================================
  // 2B. PORTAL MI AURA (/api/mi-aura/*) Y EMPLOYEE WORKSPACE (/api/empleado/*)
  // =========================================================================
  router.use(
    '/mi-aura',
    createMiAuraRouter({
      emitNotification,
      buildPermissionDeniedPayload,
      normalizeEmail
    })
  );

  router.use(
    '/empleado',
    createEmpleadoRouter({
      sseClients,
      emitNotification,
      emitSync,
      buildPermissionDeniedPayload,
      normalizeEmail,
      formatPriceRd
    })
  );

  // =========================================================================
  // 3. RUTAS ADMINISTRATIVAS PROTEGIDAS (/api/admin/*) Y AURA STUDIO
  // =========================================================================
  router.use('/admin', requireAdminConsoleAccess);

  router.use(
    '/admin',
    createEnterpriseAdminRouter({
      emitNotification,
      buildPermissionDeniedPayload
    })
  );

  router.use(
    createStudioCrmRouter({
      emitNotification,
      buildPermissionDeniedPayload
    })
  );

  // Dashboard Agregado Real
  router.get('/admin/dashboard', requirePerm('dashboard:read'), (req, res) => {
    const db = loadDb();
    const days = parseInt(req.query.days, 10) || 90;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);

    const totalVehicles = db.vehicles.length;
    const availableVehicles = db.vehicles.filter((v) => v.status === 'Disponible').length;
    const reservedVehicles = db.vehicles.filter((v) => v.status === 'Reservado').length;
    const prepVehicles = db.vehicles.filter((v) => v.status === 'En Preparación').length;
    const soldVehicles = db.vehicles.filter((v) => v.status === 'Vendido').length;

    const periodSales = db.sales.filter((s) => new Date(s.soldAt) >= cutoff);
    const salesTotalRd = periodSales.reduce((acc, s) => acc + (Number(s.salePrice) || 0), 0);
    const pendingInquiries = db.inquiries.filter((i) => i.status === 'Nueva' || i.status === 'En Seguimiento').length;
    const scheduledAppointments = db.appointments.filter((a) => a.status === 'Programada' || a.status === 'Confirmada').length;

    const inventoryValueRd = db.vehicles
      .filter((v) => v.status !== 'Vendido')
      .reduce((acc, v) => acc + (Number(v.priceNumeric) || 0), 0);

    // Status donut distribution
    const statusDistribution = [
      { label: 'Disponibles', count: availableVehicles, color: '#28CD41' },
      { label: 'Reservados', count: reservedVehicles, color: '#FFC000' },
      { label: 'Vendidos', count: soldVehicles, color: '#DA291C' },
      { label: 'En Preparación', count: prepVehicles, color: '#6E6E73' }
    ].filter((s) => s.count > 0);

    const conditionDistribution = [
      { label: 'Nuevos (0 KM)', count: db.vehicles.filter((v) => v.category === 'Nuevo').length, color: '#DA291C' },
      { label: 'Usados Certified', count: db.vehicles.filter((v) => v.category === 'Usado').length, color: '#FFC000' }
    ];

    // Monthly Time Series (last 6 months based on real DB records)
    const monthsMap = new Map();
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const mDate = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${mDate.getFullYear()}-${String(mDate.getMonth() + 1).padStart(2, '0')}`;
      const label = mDate.toLocaleDateString('es-DO', { month: 'short' }).replace('.', '').toUpperCase();
      monthsMap.set(key, { key, label, salesAmount: 0, salesCount: 0, inquiriesCount: 0 });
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

    db.inquiries.forEach((inq) => {
      const d = new Date(inq.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      if (monthsMap.has(key)) {
        monthsMap.get(key).inquiriesCount += 1;
      }
    });

    // Brand breakdown
    const brandMap = new Map();
    db.vehicles.forEach((v) => {
      const current = brandMap.get(v.brand) || { brand: v.brand, count: 0, views: 0, valueRd: 0 };
      current.count += 1;
      current.views += Number(v.views) || 0;
      if (v.status !== 'Vendido') current.valueRd += Number(v.priceNumeric) || 0;
      brandMap.set(v.brand, current);
    });
    const byBrand = Array.from(brandMap.values()).sort((a, b) => b.count - a.count || b.views - a.views);

    // Top viewed vehicles
    const topViewed = [...db.vehicles]
      .sort((a, b) => (b.views || 0) - (a.views || 0))
      .slice(0, 6)
      .map((v) => ({
        id: v.id,
        label: `${v.brand} ${v.model}`,
        views: v.views || 0,
        priceNumeric: v.priceNumeric
      }));

    // Real alerts
    const alerts = [];
    db.inquiries
      .filter((i) => i.status === 'Nueva')
      .forEach((i) => {
        alerts.push({
          level: 'warning',
          title: `Consulta nueva pendiente: ${i.code}`,
          detail: `${i.clientName} solicita atención sobre ${i.vehicleTitle}.`,
          module: 'consultas'
        });
      });

    db.reservations
      .filter((r) => r.status === 'Activa')
      .forEach((r) => {
        alerts.push({
          level: 'info',
          title: `Reserva activa: ${r.vehicleTitle}`,
          detail: `${r.clientName} · Depósito RD$ ${Number(r.depositAmount).toLocaleString('en-US')}.`,
          module: 'reservas'
        });
      });

    db.vehicles
      .filter((v) => !v.published && v.status !== 'Vendido')
      .forEach((v) => {
        alerts.push({
          level: 'neutral',
          title: `Unidad oculta del catálogo público`,
          detail: `${v.title} (${v.sku}) está marcado como oculto.`,
          module: 'vehiculos'
        });
      });

    return res.json({
      kpis: {
        totalVehicles,
        availableVehicles,
        reservedVehicles,
        soldVehicles,
        registeredClients: db.clients.length,
        pendingInquiries,
        scheduledAppointments,
        periodSalesCount: periodSales.length,
        periodSalesRd: salesTotalRd,
        inventoryValueRd
      },
      showcaseVehicles: db.vehicles.slice(0, 12),
      charts: {
        statusDistribution,
        conditionDistribution,
        timeline: Array.from(monthsMap.values()),
        byBrand,
        topViewed
      },
      feeds: {
        latestVehicles: [...db.vehicles].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5),
        upcomingAppointments: db.appointments
          .filter((a) => a.status === 'Programada' || a.status === 'Confirmada')
          .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt))
          .slice(0, 5),
        pendingInquiriesList: db.inquiries
          .filter((i) => i.status === 'Nueva' || i.status === 'En Seguimiento')
          .slice(0, 5),
        recentActivity: db.auditLogs.slice(0, 6),
        alerts: alerts.slice(0, 6)
      }
    });
  });

  // Notificaciones 100% reales 24/7 (REST + SSE Stream en tiempo real)
  router.get('/admin/notifications', requirePerm('dashboard:read'), (req, res) => {
    const db = loadDb();
    return res.json(formatNotificationsForUser(db, req.user.id));
  });

  router.get('/admin/notifications/stream', requirePerm('dashboard:read'), (req, res) => {
    const db = loadDb();
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    const client = { res, userId: req.user.id, role: req.user.role };
    sseClients.add(client);

    res.write('retry: 3000\n');
    res.write(`event: snapshot\ndata: ${JSON.stringify(formatNotificationsForUser(db, req.user.id))}\n\n`);

    const heartbeat = setInterval(() => {
      try {
        res.write(`event: ping\ndata: ${JSON.stringify({ serverTime: new Date().toISOString() })}\n\n`);
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(client);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(client);
    });
  });

  router.patch('/admin/notifications/:id/read', requirePerm('dashboard:read'), async (req, res) => {
    const db = loadDb();
    const target = (db.notifications || []).find((n) => n.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'Notificación no encontrada.' });
    target.readBy = target.readBy || [];
    if (!target.readBy.includes(req.user.id)) {
      target.readBy.push(req.user.id);
      await saveDb();
    }
    emitSync(db, req.user.id);
    return res.json(formatNotificationsForUser(db, req.user.id));
  });

  router.post('/admin/notifications/read-all', requirePerm('dashboard:read'), async (req, res) => {
    const db = loadDb();
    let changed = false;
    (db.notifications || []).forEach((n) => {
      if ((n.archivedBy || []).includes(req.user.id)) return;
      n.readBy = n.readBy || [];
      if (!n.readBy.includes(req.user.id)) {
        n.readBy.push(req.user.id);
        changed = true;
      }
    });
    if (changed) await saveDb();
    emitSync(db, req.user.id);
    return res.json(formatNotificationsForUser(db, req.user.id));
  });

  router.delete('/admin/notifications/:id', requirePerm('dashboard:read'), async (req, res) => {
    const db = loadDb();
    const target = (db.notifications || []).find((n) => n.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'Notificación no encontrada.' });
    target.archivedBy = target.archivedBy || [];
    if (!target.archivedBy.includes(req.user.id)) {
      target.archivedBy.push(req.user.id);
      await saveDb();
    }
    emitSync(db, req.user.id);
    return res.json(formatNotificationsForUser(db, req.user.id));
  });

  router.post('/admin/upload-image', requirePerm('vehicles:update', 'Subir fotografía de vehículo'), async (req, res) => {
    const { dataUrl, filename } = req.body || {};
    try {
      const saved = await saveValidatedBase64Image({
        dataUrl,
        scope: 'public',
        prefix: 'veh'
      });
      const db = loadDb();
      appendAudit(db, req.user, 'UPLOAD', 'imagen', saved.fileName, `Subió fotografía de vehículo (${filename || saved.fileName}, ${(saved.sizeBytes / 1024).toFixed(0)} KB).`);
      await saveDb();
      return res.status(201).json({
        url: saved.publicUrl,
        fileName: saved.fileName,
        mimeType: saved.mimeType,
        sizeBytes: saved.sizeBytes
      });
    } catch (err) {
      return res.status(err.statusCode || 400).json({ error: err.message });
    }
  });

  // Gestión multimedia por vehículo (fotos adicionales, audios de motor y videos)
  router.post('/admin/vehicles/:id/media', requirePerm('vehicles:update', 'Agregar recurso multimedia al vehículo'), async (req, res) => {
    const db = loadDb();
    const vehicle = db.vehicles.find((v) => v.id === req.params.id);
    if (!vehicle) return res.status(404).json({ error: 'Vehículo no encontrado.' });
    const b = req.body || {};
    const kind = String(b.kind || 'image').toLowerCase();

    if (kind === 'audio') {
      const url = String(b.url || '').trim();
      if (!url) return res.status(400).json({ error: 'Debe indicar la URL del audio del vehículo.' });
      const audio = {
        id: generateId('audm'),
        vehicleId: vehicle.id,
        title: String(b.title || 'Sonido de Motor').trim(),
        url,
        createdAt: new Date().toISOString()
      };
      db.vehicleAudios.push(audio);
      vehicle.audios = db.vehicleAudios.filter((a) => a.vehicleId === vehicle.id);
      await saveDb();
      return res.status(201).json({ media: audio, vehicle });
    }

    if (kind === 'video') {
      const url = String(b.url || '').trim();
      if (!url) return res.status(400).json({ error: 'Debe indicar la URL del video del vehículo.' });
      const video = {
        id: generateId('vidm'),
        vehicleId: vehicle.id,
        title: String(b.title || 'Recorrido Exterior / Interior').trim(),
        url,
        createdAt: new Date().toISOString()
      };
      db.vehicleVideos.push(video);
      vehicle.videos = db.vehicleVideos.filter((v) => v.vehicleId === vehicle.id);
      await saveDb();
      return res.status(201).json({ media: video, vehicle });
    }

    // Imagen en galería
    let imageUrl = String(b.url || '').trim();
    if (b.dataUrl) {
      try {
        const saved = await saveValidatedBase64Image({ dataUrl: b.dataUrl, scope: 'public', prefix: 'veh' });
        imageUrl = saved.publicUrl;
      } catch (err) {
        return res.status(err.statusCode || 400).json({ error: err.message });
      }
    }
    if (!imageUrl) return res.status(400).json({ error: 'Debe adjuntar una imagen o URL válida.' });
    vehicle.gallery = Array.isArray(vehicle.gallery) ? vehicle.gallery : [];
    if (!vehicle.gallery.includes(imageUrl)) vehicle.gallery.push(imageUrl);
    if (b.setPrimary || !vehicle.image) vehicle.image = imageUrl;
    vehicle.updatedAt = new Date().toISOString();
    await saveDb();
    return res.status(201).json({ url: imageUrl, vehicle });
  });

  // CRUD Vehículos & Inventario
  router.get('/admin/vehicles', requirePerm('vehicles:read', 'Consultar vehículos e inventario'), (req, res) => {
    const db = loadDb();
    const vehicles = [...(db.vehicles || [])]
      .sort((a, b) => (Date.parse(b.createdAt || 0) || 0) - (Date.parse(a.createdAt || 0) || 0))
      .map((v) => ({ ...v, isRecent: isRecentVehicle(v.createdAt) }));
    return res.json({ vehicles });
  });

  router.post('/admin/vehicles', requirePerm('vehicles:create', 'Registrar nuevo vehículo'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const brand = String(b.brand || '').trim();
    const model = String(b.model || '').trim();
    const title = String(b.title || `${brand} ${model}`).trim();
    const year = parseInt(b.year, 10);
    const vin = normalizeVin(b.vin);
    const priceNumeric = parseInt(b.priceNumeric, 10);
    const category = b.category === 'Nuevo' ? 'Nuevo' : 'Usado';
    const mileageNumeric = category === 'Nuevo' ? 0 : Math.max(0, parseInt(b.mileageNumeric, 10) || 0);

    if (!brand || !model || !title) {
      return res.status(400).json({ error: 'Marca, modelo y título son obligatorios.' });
    }
    if (!year || year < 1990 || year > 2027) {
      return res.status(400).json({ error: 'Año del vehículo fuera de rango válido (1990-2027).' });
    }
    if (!priceNumeric || priceNumeric < 100000) {
      return res.status(400).json({ error: 'El precio en RD$ debe ser mayor a RD$ 100,000.' });
    }
    if (!vin || vin.length < 11) {
      return res.status(400).json({ error: 'Debe especificar un código VIN válido (mínimo 11 caracteres).' });
    }
    if (db.vehicles.some((v) => normalizeVin(v.vin) === vin)) {
      return res.status(409).json({ error: `Ya existe un vehículo registrado con el VIN ${vin}.` });
    }

    let sku = String(b.sku || '').trim().toUpperCase();
    if (sku && db.vehicles.some((v) => String(v.sku || '').toUpperCase() === sku)) {
      return res.status(409).json({ error: `Ya existe un vehículo registrado con el SKU ${sku}.` });
    }
    if (!sku) {
      let seq = db.vehicles.length + 1;
      do {
        sku = `AM-${year}-${String(seq).padStart(2, '0')}`;
        seq += 1;
      } while (db.vehicles.some((v) => String(v.sku || '').toUpperCase() === sku));
    }
    const gallery = Array.isArray(b.gallery) && b.gallery.length
      ? b.gallery.filter(Boolean)
      : [b.image || '/src/assets/images/toyota_prado_txl_1794259287371.jpg'];

    const vehicle = {
      id: generateId('veh'),
      sku,
      vin,
      title,
      brand,
      model,
      year,
      priceNumeric,
      mileageNumeric,
      mileageText: formatMileage(mileageNumeric),
      power: String(b.power || '200 CV').trim(),
      transmission: String(b.transmission || 'Automática').trim(),
      category,
      bodyType: String(b.bodyType || 'suv jeepeta').trim().toLowerCase(),
      location: String(b.location || 'Santo Domingo').trim(),
      traction: String(b.traction || '4x4 / AWD').trim(),
      fuel: String(b.fuel || 'Gasolina').trim(),
      capacity: String(b.capacity || '5 Pasajeros').trim(),
      status: ['Disponible', 'Reservado', 'En Preparación', 'Vendido', 'Oculto'].includes(b.status) ? b.status : 'Disponible',
      published: b.published !== false,
      featured: Boolean(b.featured),
      inspectionCertified: false,
      inspectionScore: null,
      views: 0,
      image: gallery[0],
      gallery,
      description: String(b.description || `${title} disponible en Aura Motors Dominicana.`).trim(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    db.vehicles.unshift(vehicle);
    appendAudit(db, req.user, 'CREATE', 'vehiculo', vehicle.id, `Registró ${vehicle.title} (VIN: ${vehicle.vin}, ${formatPriceRd(vehicle.priceNumeric)}).`);
    emitNotification(db, {
      type: 'vehicle',
      priority: 'normal',
      title: `Vehículo ingresado · ${vehicle.sku}`,
      message: `${vehicle.title} (${formatPriceRd(vehicle.priceNumeric)}) por ${req.user.name}`,
      module: 'vehiculos',
      entityId: vehicle.id
    });
    await saveDb();

    return res.status(201).json({ vehicle: { ...vehicle, isRecent: isRecentVehicle(vehicle.createdAt) } });
  });

  router.put('/admin/vehicles/:id', requirePerm('vehicles:update', 'Editar ficha de vehículo'), async (req, res) => {
    const db = loadDb();
    const vehicle = db.vehicles.find((v) => v.id === req.params.id);
    if (!vehicle) return res.status(404).json({ error: 'Vehículo no encontrado.' });

    const b = req.body || {};
    const vin = b.vin ? normalizeVin(b.vin) : vehicle.vin;
    if (vin !== vehicle.vin && db.vehicles.some((v) => v.id !== vehicle.id && normalizeVin(v.vin) === vin)) {
      return res.status(409).json({ error: `El VIN ${vin} ya pertenece a otro vehículo.` });
    }

    const prevPrice = Number(vehicle.priceNumeric) || 0;
    const category = b.category ? (b.category === 'Nuevo' ? 'Nuevo' : 'Usado') : vehicle.category;
    const mileageNumeric = category === 'Nuevo'
      ? 0
      : (b.mileageNumeric !== undefined ? Math.max(0, parseInt(b.mileageNumeric, 10) || 0) : vehicle.mileageNumeric);
    const priceNumeric = b.priceNumeric !== undefined ? Math.max(100000, parseInt(b.priceNumeric, 10) || vehicle.priceNumeric) : vehicle.priceNumeric;

    const gallery = Array.isArray(b.gallery) && b.gallery.length
      ? b.gallery.filter(Boolean)
      : (b.image ? [b.image, ...(vehicle.gallery || []).filter((g) => g !== b.image)] : vehicle.gallery);

    Object.assign(vehicle, {
      sku: b.sku ? String(b.sku).trim().toUpperCase() : vehicle.sku,
      vin,
      title: b.title ? String(b.title).trim() : vehicle.title,
      brand: b.brand ? String(b.brand).trim() : vehicle.brand,
      model: b.model ? String(b.model).trim() : vehicle.model,
      year: b.year ? parseInt(b.year, 10) : vehicle.year,
      priceNumeric,
      mileageNumeric,
      mileageText: formatMileage(mileageNumeric),
      power: b.power !== undefined ? String(b.power).trim() : vehicle.power,
      transmission: b.transmission !== undefined ? String(b.transmission).trim() : vehicle.transmission,
      category,
      bodyType: b.bodyType ? String(b.bodyType).trim().toLowerCase() : vehicle.bodyType,
      location: b.location ? String(b.location).trim() : vehicle.location,
      traction: b.traction !== undefined ? String(b.traction).trim() : vehicle.traction,
      fuel: b.fuel !== undefined ? String(b.fuel).trim() : vehicle.fuel,
      capacity: b.capacity !== undefined ? String(b.capacity).trim() : vehicle.capacity,
      status: b.status || vehicle.status,
      published: b.published !== undefined ? Boolean(b.published) : vehicle.published,
      featured: b.featured !== undefined ? Boolean(b.featured) : vehicle.featured,
      gallery,
      image: gallery[0] || vehicle.image,
      description: b.description !== undefined ? String(b.description).trim() : vehicle.description,
      updatedAt: new Date().toISOString()
    });

    if (priceNumeric !== prevPrice) {
      await recordVehiclePriceChange(db, vehicle, prevPrice, priceNumeric, req.user, b.priceReason || 'Edición en Panel Administrativo');
    }

    appendAudit(db, req.user, 'UPDATE', 'vehiculo', vehicle.id, `Actualizó ficha de ${vehicle.title} (${formatPriceRd(vehicle.priceNumeric)}).`);
    await saveDb();

    return res.json({ vehicle });
  });

  router.patch('/admin/vehicles/:id/status', requirePerm('vehicles:publish', 'Publicar, ocultar o cambiar estado comercial de vehículo'), async (req, res) => {
    const db = loadDb();
    const vehicle = db.vehicles.find((v) => v.id === req.params.id);
    if (!vehicle) return res.status(404).json({ error: 'Vehículo no encontrado.' });

    const { status, published } = req.body || {};
    if (status && ['Disponible', 'Reservado', 'En Preparación', 'Vendido', 'Oculto'].includes(status)) {
      vehicle.status = status;
    }
    if (typeof published === 'boolean') {
      vehicle.published = published;
    }
    vehicle.updatedAt = new Date().toISOString();

    appendAudit(
      db,
      req.user,
      'STATUS_CHANGE',
      'vehiculo',
      vehicle.id,
      `Cambió estado de ${vehicle.title} a ${vehicle.status} (${vehicle.published ? 'Publicado' : 'Oculto'}).`
    );
    emitNotification(db, {
      type: 'vehicle',
      priority: 'normal',
      title: `Inventario actualizado · ${vehicle.sku}`,
      message: `${vehicle.title} → ${vehicle.status} (${vehicle.published ? 'Publicado' : 'Oculto'})`,
      module: 'vehiculos',
      entityId: vehicle.id
    });
    await saveDb();
    return res.json({ vehicle });
  });

  router.post('/admin/vehicles/:id/inspect', requirePerm('peritaje:certificar', 'Emitir certificado de peritaje 150 puntos'), async (req, res) => {
    const db = loadDb();
    const vehicle = db.vehicles.find((v) => v.id === req.params.id);
    if (!vehicle) return res.status(404).json({ error: 'Vehículo no encontrado.' });

    const score = Math.max(100, Math.min(150, parseInt(req.body?.score, 10) || 148));
    const notes = String(req.body?.notes || 'Inspección integral de 150 puntos verificada: chasis, motor, transmisión y electrónica conformes.').trim();
    const certified = req.body?.certified !== false;

    vehicle.inspectionCertified = certified;
    vehicle.inspectionScore = score;
    vehicle.lastInspectedAt = new Date().toISOString();
    vehicle.lastInspectedBy = req.user.name;
    vehicle.updatedAt = new Date().toISOString();

    if (!Array.isArray(db.inspections)) db.inspections = [];
    const inspection = {
      id: generateId('per'),
      code: `PER-150-${String(db.inspections.length + 1).padStart(4, '0')}`,
      vehicleId: vehicle.id,
      vehicleTitle: vehicle.title,
      inspectorId: req.user.id,
      inspectorName: req.user.name,
      score,
      certified,
      notes,
      createdAt: new Date().toISOString()
    };
    db.inspections.unshift(inspection);

    appendAudit(db, req.user, 'INSPECT_150', 'peritaje', vehicle.id, `Certificó peritaje 150 puntos (${score}/150) para ${vehicle.title}.`);
    emitNotification(db, {
      type: 'vehicle',
      priority: 'normal',
      title: `Peritaje 150 Pts · ${vehicle.sku}`,
      message: `${vehicle.title} certificado (${score}/150 pts) por ${req.user.name}`,
      module: 'inventario',
      entityId: vehicle.id
    });
    await saveDb();
    return res.json({ vehicle, inspection });
  });

  router.delete('/admin/vehicles/:id', requirePerm('vehicles:delete', 'Eliminar vehículo permanentemente del inventario'), async (req, res) => {
    const db = loadDb();
    const idx = db.vehicles.findIndex((v) => v.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Vehículo no encontrado.' });

    const [removed] = db.vehicles.splice(idx, 1);
    const urlsToCheck = Array.from(new Set([removed.image, ...(removed.gallery || [])].filter(Boolean)));
    for (const urlPath of urlsToCheck) {
      const refs = db.vehicles.filter((v) => v.image === urlPath || (v.gallery || []).includes(urlPath)).length;
      await removePublicVehicleFileIfOrphan(urlPath, refs);
    }
    appendAudit(db, req.user, 'DELETE', 'vehiculo', removed.id, `Eliminó vehículo ${removed.title} (VIN: ${removed.vin}).`);
    await saveDb();

    return res.json({ ok: true, id: removed.id });
  });

  // Clientes
  router.get('/admin/clients', requirePerm('clients:read', 'Consultar directorio de clientes'), (req, res) => {
    const db = loadDb();
    const enriched = db.clients.map((c) => ({
      ...c,
      inquiriesCount: db.inquiries.filter((i) => i.clientId === c.id || normalizeEmail(i.clientEmail) === normalizeEmail(c.email)).length,
      appointmentsCount: db.appointments.filter((a) => a.clientId === c.id).length,
      reservationsCount: db.reservations.filter((r) => r.clientId === c.id).length,
      salesCount: db.sales.filter((s) => s.clientId === c.id).length
    }));
    return res.json({ clients: enriched });
  });

  router.post('/admin/clients', requirePerm('clients:write', 'Registrar nuevo cliente'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const email = normalizeEmail(b.email);
    const phone = String(b.phone || '').trim();
    if (!name || !email || !phone) {
      return res.status(400).json({ error: 'Nombre, correo y teléfono son obligatorios.' });
    }
    if (db.clients.some((c) => normalizeEmail(c.email) === email)) {
      return res.status(409).json({ error: 'Ya existe un cliente registrado con ese correo electrónico.' });
    }

    const client = {
      id: generateId('cli'),
      userId: null,
      name,
      email,
      phone,
      documentId: String(b.documentId || '').trim(),
      city: String(b.city || 'Santo Domingo').trim(),
      segment: String(b.segment || 'Particular').trim(),
      notes: String(b.notes || '').trim(),
      createdAt: new Date().toISOString()
    };
    db.clients.unshift(client);
    appendAudit(db, req.user, 'CREATE', 'cliente', client.id, `Registró cliente ${client.name}.`);
    await saveDb();
    return res.status(201).json({ client });
  });

  router.put('/admin/clients/:id', requirePerm('clients:write', 'Editar perfil de cliente'), async (req, res) => {
    const db = loadDb();
    const client = db.clients.find((c) => c.id === req.params.id);
    if (!client) return res.status(404).json({ error: 'Cliente no encontrado.' });
    const b = req.body || {};
    Object.assign(client, {
      name: b.name ? String(b.name).trim() : client.name,
      phone: b.phone ? String(b.phone).trim() : client.phone,
      documentId: b.documentId !== undefined ? String(b.documentId).trim() : client.documentId,
      city: b.city !== undefined ? String(b.city).trim() : client.city,
      segment: b.segment !== undefined ? String(b.segment).trim() : client.segment,
      notes: b.notes !== undefined ? String(b.notes).trim() : client.notes
    });
    appendAudit(db, req.user, 'UPDATE', 'cliente', client.id, `Actualizó perfil de ${client.name}.`);
    await saveDb();
    return res.json({ client });
  });

  // Consultas / CRM
  router.get('/admin/inquiries', requirePerm('inquiries:read', 'Consultar leads y consultas CRM'), (req, res) => {
    const db = loadDb();
    const staff = db.users.filter((u) => isStaffRole(u.role)).map(sanitizeUser);
    return res.json({ inquiries: db.inquiries, staff });
  });

  router.patch('/admin/inquiries/:id', requirePerm('inquiries:write', 'Gestionar o actualizar consulta CRM'), async (req, res) => {
    const db = loadDb();
    const inq = db.inquiries.find((i) => i.id === req.params.id);
    if (!inq) return res.status(404).json({ error: 'Consulta no encontrada.' });

    const { status, assignedTo, noteText } = req.body || {};
    if (status && ['Nueva', 'En Seguimiento', 'Cotización Enviada', 'Cerrada / Convertida', 'Descartada'].includes(status)) {
      inq.status = status;
    }
    if (assignedTo !== undefined) {
      const staff = db.users.find((u) => u.id === assignedTo);
      inq.assignedTo = staff ? staff.id : null;
      inq.assignedName = staff ? staff.name : 'Sin asignar';
    }
    if (noteText && String(noteText).trim()) {
      inq.notes = inq.notes || [];
      inq.notes.unshift({
        author: req.user.name,
        text: String(noteText).trim(),
        at: new Date().toISOString()
      });
    }
    inq.updatedAt = new Date().toISOString();

    appendAudit(db, req.user, 'UPDATE', 'consulta', inq.id, `Actualizó consulta ${inq.code} (Estado: ${inq.status}).`);
    await saveDb();
    return res.json({ inquiry: inq });
  });

  // Citas & Pruebas de Manejo
  router.get('/admin/appointments', requirePerm('appointments:read', 'Consultar agenda de citas e inspecciones'), (req, res) => {
    const db = loadDb();
    const staff = db.users.filter((u) => isStaffRole(u.role)).map(sanitizeUser);
    return res.json({ appointments: db.appointments, staff });
  });

  router.post('/admin/appointments', requirePerm('appointments:write', 'Programar cita o prueba de manejo'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const client = db.clients.find((c) => c.id === b.clientId);
    const vehicle = db.vehicles.find((v) => v.id === b.vehicleId);
    const advisor = db.users.find((u) => u.id === b.advisorId) || req.user;
    if (!client || !vehicle) {
      return res.status(400).json({ error: 'Cliente y vehículo válidos son obligatorios.' });
    }
    if (vehicle.status === 'Vendido') {
      return res.status(409).json({ error: 'No se pueden agendar citas sobre un vehículo ya vendido.' });
    }

    const validation = validateAppointmentUpdateOrCreate(db, b, { isCreate: true });
    if (validation.error) {
      return res.status(validation.status || 400).json({ error: validation.error });
    }

    const appointment = {
      id: generateId('cit'),
      code: `CIT-2026-${String(20 + db.appointments.length + 1).padStart(3, '0')}`,
      clientId: client.id,
      clientName: client.name,
      clientPhone: client.phone,
      vehicleId: vehicle.id,
      vehicleTitle: vehicle.title,
      advisorId: advisor.id,
      advisorName: advisor.name,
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
    appendAudit(db, req.user, 'CREATE', 'cita', appointment.id, `Programó ${appointment.code} para ${client.name} (${appointment.type}).`);
    emitNotification(db, {
      type: 'appointment',
      priority: 'high',
      title: `Nueva cita · ${appointment.code}`,
      message: `${client.name} · ${vehicle.title} (${appointment.showroom})`,
      module: 'citas',
      entityId: appointment.id
    });
    await saveDb();
    return res.status(201).json({ appointment });
  });

  router.patch('/admin/appointments/:id', requirePerm('appointments:write', 'Actualizar o reprogramar cita'), async (req, res) => {
    const db = loadDb();
    const appt = db.appointments.find((a) => a.id === req.params.id);
    if (!appt) return res.status(404).json({ error: 'Cita no encontrada.' });

    const { status, scheduledAt, notes, type, typeCode } = req.body || {};
    const validation = validateAppointmentUpdateOrCreate(
      db,
      { scheduledAt, type: type !== undefined ? type : typeCode },
      { isCreate: false, currentAppt: appt }
    );
    if (validation.error) {
      return res.status(validation.status || 400).json({ error: validation.error });
    }

    if (status && ['Programada', 'Confirmada', 'Reprogramada', 'Completada', 'Cancelada'].includes(status)) {
      appt.status = status;
    }
    const wasDateChanged = scheduledAt && new Date(appt.scheduledAt).getTime() !== new Date(validation.scheduledAt).getTime();
    if (wasDateChanged) {
      appt.scheduledAt = validation.scheduledAt;
      if (!status) appt.status = 'Reprogramada';
    }
    if (type !== undefined || typeCode !== undefined) {
      appt.type = validation.type;
      appt.typeCode = validation.typeCode;
    }
    if (notes !== undefined) appt.notes = String(notes).trim();

    appendAudit(db, req.user, 'UPDATE', 'cita', appt.id, `Actualizó cita ${appt.code} (${appt.status}, ${appt.type}).`);
    emitNotification(db, {
      type: 'appointment',
      priority: appt.status === 'Cancelada' ? 'high' : 'normal',
      title: `Cita ${appt.status} · ${appt.code}`,
      message: `${appt.clientName} · ${appt.vehicleTitle}`,
      module: 'citas',
      entityId: appt.id
    });
    await saveDb();
    return res.json({ appointment: appt });
  });

  // Reservas (Regla estricta: un vehículo vendido o reservado NO se puede volver a reservar)
  router.get('/admin/reservations', requirePerm('reservations:read', 'Consultar reservas de unidades'), (req, res) => {
    const db = loadDb();
    return res.json({ reservations: db.reservations });
  });

  router.post('/admin/reservations', requirePerm('reservations:write', 'Crear nueva reserva de vehículo'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const client = db.clients.find((c) => c.id === b.clientId);
    const vehicle = db.vehicles.find((v) => v.id === b.vehicleId);
    if (!client || !vehicle) {
      return res.status(400).json({ error: 'Debe seleccionar cliente y vehículo válidos.' });
    }
    if (vehicle.status === 'Vendido') {
      return res.status(409).json({ error: 'Operación bloqueada: un vehículo vendido no puede reservarse.' });
    }
    if (vehicle.status === 'Reservado' || db.reservations.some((r) => r.vehicleId === vehicle.id && r.status === 'Activa')) {
      return res.status(409).json({ error: 'Esta unidad ya posee una reserva activa en el sistema.' });
    }

    const depositAmount = Math.max(10000, parseInt(b.depositAmount, 10) || 50000);
    const expDate = b.expiresAt ? new Date(b.expiresAt) : new Date(Date.now() + 7 * 86400000);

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
      status: 'Activa',
      expiresAt: expDate.toISOString(),
      notes: String(b.notes || '').trim(),
      createdAt: new Date().toISOString()
    };

    vehicle.status = 'Reservado';
    vehicle.updatedAt = new Date().toISOString();
    db.reservations.unshift(reservation);

    appendAudit(db, req.user, 'RESERVATION', 'reserva', reservation.id, `Creó reserva ${reservation.code} para ${vehicle.title} (${client.name}).`);
    emitNotification(db, {
      type: 'reservation',
      priority: 'high',
      title: `Nueva reserva · ${reservation.code}`,
      message: `${client.name} · ${vehicle.title} (${formatPriceRd(depositAmount)})`,
      module: 'reservas',
      entityId: reservation.id
    });
    await saveDb();
    return res.status(201).json({ reservation, vehicle });
  });

  router.patch('/admin/reservations/:id', requirePerm('reservations:write', 'Modificar o cancelar reserva'), async (req, res) => {
    const db = loadDb();
    const reservation = db.reservations.find((r) => r.id === req.params.id);
    if (!reservation) return res.status(404).json({ error: 'Reserva no encontrada.' });

    const { status } = req.body || {};
    if (!['Activa', 'Cancelada', 'Convertida en Venta'].includes(status)) {
      return res.status(400).json({ error: 'Estado de reserva inválido.' });
    }

    reservation.status = status;
    const vehicle = db.vehicles.find((v) => v.id === reservation.vehicleId);
    if (vehicle && status === 'Cancelada' && vehicle.status === 'Reservado') {
      vehicle.status = 'Disponible';
      vehicle.updatedAt = new Date().toISOString();
    }

    appendAudit(db, req.user, 'STATUS_CHANGE', 'reserva', reservation.id, `Reserva ${reservation.code} marcada como ${status}.`);
    emitNotification(db, {
      type: 'reservation',
      priority: 'normal',
      title: `Reserva ${status} · ${reservation.code}`,
      message: `${reservation.clientName} · ${reservation.vehicleTitle}`,
      module: 'reservas',
      entityId: reservation.id
    });
    await saveDb();
    return res.json({ reservation });
  });

  // Ventas
  router.get('/admin/sales', requirePerm('sales:read', 'Consultar ventas y facturación'), (req, res) => {
    const db = loadDb();
    return res.json({ sales: db.sales });
  });

  router.post('/admin/sales', requirePerm('sales:create', 'Registrar cierre de venta oficial'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const client = db.clients.find((c) => c.id === b.clientId);
    const vehicle = db.vehicles.find((v) => v.id === b.vehicleId);
    if (!client || !vehicle) {
      return res.status(400).json({ error: 'Debe seleccionar un cliente y vehículo válido.' });
    }
    if (vehicle.status === 'Vendido') {
      return res.status(409).json({ error: 'Esta unidad ya figura como vendida en el historial.' });
    }

    const salePrice = Math.max(100000, parseInt(b.salePrice, 10) || vehicle.priceNumeric);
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
      paymentMethod: String(b.paymentMethod || 'Contado / Transferencia').trim(),
      showroom: String(b.showroom || `Atelier ${vehicle.location}`).trim(),
      soldAt: b.soldAt ? new Date(b.soldAt).toISOString() : new Date().toISOString()
    };

    // Transición automática e inmutable de estado de vehículo y reserva vinculada
    vehicle.status = 'Vendido';
    vehicle.published = false;
    vehicle.updatedAt = new Date().toISOString();

    db.reservations.forEach((r) => {
      if (r.vehicleId === vehicle.id && r.status === 'Activa') {
        r.status = 'Convertida en Venta';
      }
    });

    db.sales.unshift(sale);
    appendAudit(db, req.user, 'SALE', 'venta', sale.id, `Cerró venta ${sale.code}: ${vehicle.title} a ${client.name} por ${formatPriceRd(salePrice)}.`);
    emitNotification(db, {
      type: 'sale',
      priority: 'high',
      title: `Venta cerrada · ${sale.code}`,
      message: `${vehicle.title} vendido a ${client.name} por ${formatPriceRd(salePrice)}`,
      module: 'ventas',
      entityId: sale.id
    });
    await saveDb();

    return res.status(201).json({ sale, vehicle });
  });

  // Financiamiento
  router.get('/admin/financing', requirePerm('financing:read', 'Consultar solicitudes de financiamiento'), (req, res) => {
    const db = loadDb();
    return res.json({ financing: db.financing });
  });

  router.patch('/admin/financing/:id', requirePerm('financing:write', 'Actualizar evaluación bancaria de financiamiento'), async (req, res) => {
    const db = loadDb();
    const item = db.financing.find((f) => f.id === req.params.id);
    if (!item) return res.status(404).json({ error: 'Registro de financiamiento no encontrado.' });

    const { status, bankPartner, notes } = req.body || {};
    if (status && ['Simulación Pública', 'En Evaluación Bancaria', 'Pre-calificado', 'Aprobado por Banco', 'Rechazado'].includes(status)) {
      item.status = status;
    }
    if (bankPartner !== undefined) item.bankPartner = String(bankPartner).trim();
    if (notes !== undefined) item.notes = String(notes).trim();

    appendAudit(db, req.user, 'UPDATE', 'financiamiento', item.id, `Actualizó solicitud ${item.code} (${item.status}).`);
    await saveDb();
    return res.json({ item });
  });

  // Reportes y Exportación CSV real
  router.get('/admin/reports', requirePerm('reports:read', 'Consultar reportes ejecutivos'), (req, res) => {
    const db = loadDb();
    const days = parseInt(req.query.days, 10) || 365;
    const brand = String(req.query.brand || 'all').toLowerCase();
    const cutoff = new Date(Date.now() - days * 86400000);

    const sales = db.sales.filter((s) => {
      const inTime = new Date(s.soldAt) >= cutoff;
      const inBrand = brand === 'all' || (s.vehicleBrand || '').toLowerCase() === brand;
      return inTime && inBrand;
    });

    const vehicles = db.vehicles.filter((v) => brand === 'all' || v.brand.toLowerCase() === brand);
    const totalSalesRd = sales.reduce((acc, s) => acc + (Number(s.salePrice) || 0), 0);
    const totalStockValueRd = vehicles.filter((v) => v.status !== 'Vendido').reduce((acc, v) => acc + (Number(v.priceNumeric) || 0), 0);

    return res.json({
      summary: {
        salesCount: sales.length,
        totalSalesRd,
        avgTicketRd: sales.length ? Math.round(totalSalesRd / sales.length) : 0,
        activeInventoryCount: vehicles.filter((v) => v.status !== 'Vendido').length,
        totalStockValueRd,
        inquiriesCount: db.inquiries.length,
        conversionRatePct: db.inquiries.length ? Math.round((sales.length / Math.max(db.inquiries.length, 1)) * 100) : 0
      },
      sales,
      vehicles
    });
  });

  router.get('/admin/reports/export.csv', requirePerm('reports:export', 'Exportar reporte ejecutivo CSV / Excel'), async (req, res) => {
    const db = loadDb();
    const rows = [
      ['Tipo', 'Codigo', 'Vehiculo / Entidad', 'Cliente', 'Estado', 'Monto RD$', 'Fecha'].join(',')
    ];
    db.sales.forEach((s) => {
      rows.push([
        sanitizeCsvCell('Venta'),
        sanitizeCsvCell(s.code),
        sanitizeCsvCell(s.vehicleTitle),
        sanitizeCsvCell(s.clientName),
        sanitizeCsvCell('Completada'),
        sanitizeCsvCell(s.salePrice),
        sanitizeCsvCell(s.soldAt)
      ].join(','));
    });
    db.vehicles.forEach((v) => {
      rows.push([
        sanitizeCsvCell('Inventario'),
        sanitizeCsvCell(v.sku),
        sanitizeCsvCell(v.title),
        sanitizeCsvCell(v.location),
        sanitizeCsvCell(v.status),
        sanitizeCsvCell(v.priceNumeric),
        sanitizeCsvCell(v.createdAt)
      ].join(','));
    });

    appendAudit(db, req.user, 'EXPORT', 'reporte', 'csv', 'Exportó reporte consolidado en formato Excel/CSV.');
    await saveDb();

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="aura_motors_reporte.csv"');
    return res.send('\uFEFF' + rows.join('\n'));
  });

  // Usuarios & Roles (RBAC 3FN completo)
  router.get('/admin/users', requirePerm('users:read', 'Consultar usuarios, roles y permisos'), (req, res) => {
    const db = loadDb();
    return res.json({
      users: db.users.map(sanitizeUser),
      roles: getRolesWithMatrix(),
      permissionsCatalog: PERMISSIONS_CATALOG
    });
  });

  router.post('/admin/users', requirePerm('users:write', 'Crear usuario y asignar rol'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const email = normalizeEmail(b.email);
    const requestedRole = normalizeRoleCode(b.role || 'ASESOR_CONCIERGE');
    const password = String(b.password || '');

    if (name.length < 3 || !/[a-zA-ZÀ-ÿ]{2,}/.test(name)) {
      return res.status(400).json({ error: 'El nombre completo es obligatorio (mínimo 3 caracteres alfabéticos).' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email)) {
      return res.status(400).json({ error: 'Ingrese un correo electrónico válido.' });
    }
    if (b.phone) {
      const phoneCheck = validatePhoneNumber(b.phone);
      if (!phoneCheck.valid) {
        return res.status(400).json({ error: phoneCheck.error });
      }
    }
    const adminPwdCheck = validatePasswordPolicy(password, { email, name });
    if (!adminPwdCheck.valid) {
      return res.status(400).json({ error: adminPwdCheck.error });
    }
    if (getPrivilegeLevel(req.user.role) < getPrivilegeLevel(requestedRole)) {
      return res.status(403).json(
        buildPermissionDeniedPayload(req.user, 'users:write', `Crear usuario con nivel superior (${requestedRole})`)
      );
    }
    if (db.users.some((u) => normalizeEmail(u.email) === email)) {
      return res.status(409).json({ error: 'Ya existe un usuario con ese correo.' });
    }

    const meta = getRoleMeta(requestedRole);
    const user = {
      id: generateId('usr'),
      name,
      email,
      phone: String(b.phone || '').trim(),
      documentId: String(b.documentId || '').trim(),
      sedeId: String(b.sedeId || 'santo-domingo').trim(),
      role: requestedRole,
      title: String(b.title || meta.nombre).trim(),
      passwordHash: hashPassword(password),
      emailVerified: true,
      active: true,
      lastLoginAt: null,
      createdAt: new Date().toISOString()
    };
    db.users.push(user);
    appendAudit(db, req.user, 'CREATE', 'usuario', user.id, `Creó usuario ${user.name} con rol ${user.role} (Nivel ${meta.nivel_privilegio}).`);
    await saveDb();
    return res.status(201).json({ user: sanitizeUser(user) });
  });

  router.patch('/admin/users/:id', requirePerm('users:write', 'Modificar rol o estado de usuario'), async (req, res) => {
    const db = loadDb();
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'Usuario no encontrado.' });

    const { role, active, title } = req.body || {};
    const nextRole = role ? normalizeRoleCode(role) : normalizeRoleCode(target.role);

    if (target.id === req.user.id && (active === false || (role && nextRole !== 'ADMIN'))) {
      return res.status(409).json({ error: 'No puede desactivar ni degradar su propia sesión administrativa activa.' });
    }
    // Corrección 3.7: proteger siempre al menos 1 Administrador activo
    const targetWasActiveAdmin = normalizeRoleCode(target.role) === 'ADMIN' && target.active !== false;
    const willBeActiveAdmin = nextRole === 'ADMIN' && active !== false;
    if (targetWasActiveAdmin && !willBeActiveAdmin) {
      const otherActiveAdmins = db.users.filter(
        (u) => u.id !== target.id && normalizeRoleCode(u.role) === 'ADMIN' && u.active !== false
      );
      if (otherActiveAdmins.length === 0) {
        return res.status(409).json({
          error: 'Regla de continuidad: debe permanecer al menos 1 Administrador activo en el sistema.'
        });
      }
    }

    if (getPrivilegeLevel(req.user.role) < getPrivilegeLevel(target.role) || getPrivilegeLevel(req.user.role) < getPrivilegeLevel(nextRole)) {
      return res.status(403).json(
        buildPermissionDeniedPayload(req.user, 'users:write', 'Modificar usuario de nivel superior')
      );
    }

    if (role && ROLES_CATALOG[nextRole]) target.role = nextRole;
    if (typeof active === 'boolean') target.active = active;
    if (title !== undefined) target.title = String(title).trim();

    appendAudit(db, req.user, 'UPDATE', 'usuario', target.id, `Actualizó usuario ${target.email} (Rol: ${target.role}, Activo: ${target.active}).`);
    await saveDb();
    return res.json({ user: sanitizeUser(target) });
  });

  router.delete('/admin/users/:id', requirePerm('users:write', 'Eliminar o revocar cuenta de usuario'), async (req, res) => {
    const db = loadDb();
    const idx = db.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: 'Usuario no encontrado.' });
    const target = db.users[idx];

    if (target.id === req.user.id) {
      return res.status(409).json({ error: 'No puede eliminar su propia cuenta administrativa activa.' });
    }
    if (normalizeRoleCode(target.role) === 'ADMIN' && target.active !== false) {
      const otherAdmins = db.users.filter(
        (u) => u.id !== target.id && normalizeRoleCode(u.role) === 'ADMIN' && u.active !== false
      );
      if (otherAdmins.length === 0) {
        return res.status(409).json({ error: 'No puede eliminar al último Administrador activo del sistema.' });
      }
    }
    if (getPrivilegeLevel(req.user.role) < getPrivilegeLevel(target.role)) {
      return res.status(403).json(buildPermissionDeniedPayload(req.user, 'users:write', 'Eliminar usuario de nivel superior'));
    }

    db.users.splice(idx, 1);
    appendAudit(db, req.user, 'DELETE', 'usuario', target.id, `Eliminó usuario ${target.email}.`);
    await saveDb();
    return res.json({ ok: true, id: target.id });
  });

  router.post('/admin/users/:id/reset-password', requirePerm('users:write', 'Generar enlace de restablecimiento de contraseña'), async (req, res) => {
    const db = loadDb();
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'Usuario no encontrado.' });
    if (target.active === false) {
      return res.status(409).json({ error: 'La cuenta está suspendida. Actívela antes de emitir un enlace de recuperación.' });
    }
    if (getPrivilegeLevel(req.user.role) < getPrivilegeLevel(target.role)) {
      return res.status(403).json(
        buildPermissionDeniedPayload(req.user, 'users:write', 'Restablecer contraseña de usuario de nivel superior')
      );
    }

    if (!Array.isArray(db.passwordResetTokens)) db.passwordResetTokens = [];
    const nowIso = new Date().toISOString();
    db.passwordResetTokens.forEach((t) => {
      if (t.userId === target.id && !t.usedAt) {
        t.usedAt = nowIso;
      }
    });

    const rawToken = crypto.randomBytes(24).toString('base64url');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    db.passwordResetTokens.unshift({
      id: generateId('rst'),
      userId: target.id,
      tokenHash: hashResetToken(rawToken),
      requestedIp: req.ip || null,
      issuedByUserId: req.user.id,
      expiresAt,
      usedAt: null,
      createdAt: nowIso
    });

    const resetUrl = `${buildPublicBaseUrl(req)}/pages/restablecer.html?token=${encodeURIComponent(rawToken)}`;
    const mailRes = await sendPasswordResetEmail({
      to: target.email,
      name: target.name,
      resetUrl,
      token: rawToken,
      expiresMinutes: 30
    });

    appendAudit(db, req.user, 'ADMIN_ISSUE_RESET_LINK', 'usuario', target.id, `Generó enlace de restablecimiento de contraseña para ${target.email}.`);
    await saveDb();

    return res.json({
      ok: true,
      token: rawToken,
      resetUrl,
      expiresAt,
      emailSent: Boolean(mailRes.sent),
      smtpConfigured: isSmtpConfigured(),
      targetEmail: target.email,
      targetName: target.name
    });
  });

  // Auditoría
  router.get('/admin/audit', requirePerm('audit:read', 'Consultar bitácora de auditoría'), (req, res) => {
    const db = loadDb();
    return res.json({ logs: db.auditLogs });
  });

  // Configuración del Concesionario & Estado PostgreSQL
  router.get('/admin/db-status', requirePerm('settings:read', 'Consultar estado de conexión a base de datos'), async (req, res) => {
    const health = await checkDatabaseHealth();
    return res.json({ database: health });
  });

  router.get('/admin/settings', requirePerm('settings:read', 'Consultar configuración del concesionario'), (req, res) => {
    const db = loadDb();
    return res.json({ settings: db.settings });
  });

  router.put('/admin/settings', requirePerm('settings:write', 'Guardar configuración global del concesionario'), async (req, res) => {
    const db = loadDb();
    const b = req.body || {};
    Object.assign(db.settings, {
      companyName: b.companyName ? String(b.companyName).trim() : db.settings.companyName,
      brandTagline: b.brandTagline ? String(b.brandTagline).trim() : db.settings.brandTagline,
      primaryPhone: b.primaryPhone ? String(b.primaryPhone).trim() : db.settings.primaryPhone,
      whatsappDirect: b.whatsappDirect ? String(b.whatsappDirect).trim() : db.settings.whatsappDirect,
      contactEmail: b.contactEmail ? String(b.contactEmail).trim() : db.settings.contactEmail,
      piantiniAddress: b.piantiniAddress ? String(b.piantiniAddress).trim() : db.settings.piantiniAddress,
      santiagoAddress: b.santiagoAddress ? String(b.santiagoAddress).trim() : db.settings.santiagoAddress,
      businessHours: b.businessHours ? String(b.businessHours).trim() : db.settings.businessHours,
      referenceInterestRate: b.referenceInterestRate !== undefined ? Math.max(1, Math.min(35, Number(b.referenceInterestRate))) : db.settings.referenceInterestRate,
      defaultDownPaymentPct: b.defaultDownPaymentPct !== undefined ? Math.max(0, Math.min(80, Number(b.defaultDownPaymentPct))) : db.settings.defaultDownPaymentPct,
      announcementText: b.announcementText !== undefined ? String(b.announcementText).trim() : db.settings.announcementText,
      updatedAt: new Date().toISOString()
    });

    appendAudit(db, req.user, 'UPDATE', 'configuracion', 'global', 'Actualizó configuración pública y tasa referencial del concesionario.');
    emitNotification(db, {
      type: 'system',
      priority: 'normal',
      title: 'Configuración actualizada',
      message: `${req.user.name} actualizó los parámetros del concesionario (Tasa ref: ${db.settings.referenceInterestRate}%).`,
      module: 'configuracion',
      entityId: 'global'
    });
    await saveDb();
    return res.json({ settings: db.settings });
  });

  return router;
}
