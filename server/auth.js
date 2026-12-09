import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SECRET_FILE = path.join(__dirname, 'data', '.session-secret');

function getSessionSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32) {
    return process.env.SESSION_SECRET;
  }
  try {
    fs.mkdirSync(path.dirname(SECRET_FILE), { recursive: true });
    if (fs.existsSync(SECRET_FILE)) {
      const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(SECRET_FILE, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SECRET = getSessionSecret();
export const SESSION_COOKIE_NAME = 'aura_sid';
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 horas

/**
 * Definición exacta de ROLES según el esquema normalizado 3FN (tabla `roles`)
 * con nivel_privilegio jerárquico.
 */
export const ROLES_CATALOG = {
  ADMIN: {
    id_rol: 4,
    codigo: 'ADMIN',
    nombre: 'Administrador General',
    nivel_privilegio: 10,
    isStaff: true,
    descripcion: 'Control total de plataforma, usuarios y roles RBAC, eliminaciones, auditoría y configuración global.'
  },
  INSPECTOR_TECNICO: {
    id_rol: 3,
    codigo: 'INSPECTOR_TECNICO',
    nombre: 'Inspector Forense 150 Puntos',
    nivel_privilegio: 6,
    isStaff: true,
    descripcion: 'Especialista técnico autorizado para emitir peritajes de 150 puntos y actualizar estado técnico del inventario.'
  },
  ASESOR_CONCIERGE: {
    id_rol: 2,
    codigo: 'ASESOR_CONCIERGE',
    nombre: 'Asesor Concierge de Atelier',
    nivel_privilegio: 5,
    isStaff: true,
    descripcion: 'Asesor comercial en Employee Workspace: consulta de inventario, clientes CRM, consultas, agenda, reservas, ventas y financiamiento.'
  },
  CLIENTE_VIP: {
    id_rol: 1,
    codigo: 'CLIENTE_VIP',
    nombre: 'Cliente Portal VIP',
    nivel_privilegio: 1,
    isStaff: false,
    descripcion: 'Acceso al portal web privado para consultas, reservas, citas propias y simulaciones referenciales.'
  }
};

/**
 * Catálogo completo de permisos granulares (`permisos`) alineado con el esquema 3FN
 * y los 13 módulos operativos del Panel Administrativo.
 */
export const PERMISSIONS_CATALOG = [
  // Claves nativas del documento 3FN
  { clave: 'contacto:crear', modulo: 'CONTACTO', descripcion: 'Enviar consultas privadas al atelier' },
  { clave: 'reserva:crear', modulo: 'RESERVAS', descripcion: 'Agendar citas privadas, pruebas y separar vehículos' },
  { clave: 'reserva:cancelar', modulo: 'RESERVAS', descripcion: 'Cancelar citas o separaciones' },
  { clave: 'vehiculo:gestionar', modulo: 'INVENTARIO', descripcion: 'Crear, editar y cambiar estado técnico de inventario' },
  { clave: 'peritaje:certificar', modulo: 'PERITAJES', descripcion: 'Emitir certificados de peritaje 150 puntos' },

  // Permisos granulares del Panel de Administración
  { clave: 'dashboard:read', modulo: 'DASHBOARD', descripcion: 'Visualizar indicadores y métricas en tiempo real' },
  { clave: 'inventory:read', modulo: 'INVENTARIO', descripcion: 'Consultar inventario y sedes' },
  { clave: 'inventory:write', modulo: 'INVENTARIO', descripcion: 'Actualizar disponibilidad y estado operativo' },
  { clave: 'vehicles:read', modulo: 'VEHICULOS', descripcion: 'Consultar fichas técnicas de vehículos' },
  { clave: 'vehicles:create', modulo: 'VEHICULOS', descripcion: 'Registrar nuevas unidades en el catálogo' },
  { clave: 'vehicles:update', modulo: 'VEHICULOS', descripcion: 'Editar fichas técnicas y galería fotográfica' },
  { clave: 'vehicles:publish', modulo: 'VEHICULOS', descripcion: 'Publicar u ocultar unidades en el catálogo público' },
  { clave: 'vehicles:delete', modulo: 'VEHICULOS', descripcion: 'Eliminar definitivamente vehículos del inventario' },
  { clave: 'clients:read', modulo: 'CLIENTES', descripcion: 'Ver directorio CRM y perfil 360° de clientes' },
  { clave: 'clients:write', modulo: 'CLIENTES', descripcion: 'Registrar y modificar expedientes de clientes' },
  { clave: 'inquiries:read', modulo: 'CONSULTAS', descripcion: 'Consultar leads y solicitudes CRM' },
  { clave: 'inquiries:write', modulo: 'CONSULTAS', descripcion: 'Gestionar estados, asignaciones y notas de consultas' },
  { clave: 'appointments:read', modulo: 'CITAS', descripcion: 'Consultar agenda de pruebas de manejo e inspecciones' },
  { clave: 'appointments:write', modulo: 'CITAS', descripcion: 'Programar, confirmar, reprogramar y cancelar citas' },
  { clave: 'reservations:read', modulo: 'RESERVAS', descripcion: 'Ver reservas activas e históricas' },
  { clave: 'reservations:write', modulo: 'RESERVAS', descripcion: 'Crear y cancelar reservas con depósito' },
  { clave: 'sales:read', modulo: 'VENTAS', descripcion: 'Ver facturación y cierres de ventas' },
  { clave: 'sales:create', modulo: 'VENTAS', descripcion: 'Registrar cierres comerciales y facturación oficial' },
  { clave: 'financing:read', modulo: 'FINANCIAMIENTO', descripcion: 'Consultar simulaciones y expedientes bancarios' },
  { clave: 'financing:write', modulo: 'FINANCIAMIENTO', descripcion: 'Actualizar evaluación y aprobación bancaria' },
  { clave: 'reports:read', modulo: 'REPORTES', descripcion: 'Consultar centro de reportes ejecutivos' },
  { clave: 'reports:export', modulo: 'REPORTES', descripcion: 'Exportar reportes financieros CSV y PDF oficiales' },
  { clave: 'users:read', modulo: 'USUARIOS', descripcion: 'Consultar cuentas de usuarios, roles y niveles de privilegio' },
  { clave: 'users:write', modulo: 'USUARIOS', descripcion: 'Crear usuarios, cambiar roles RBAC y activar/suspender cuentas' },
  { clave: 'audit:read', modulo: 'AUDITORIA', descripcion: 'Auditar la bitácora inmutable de accesos y acciones' },
  { clave: 'settings:read', modulo: 'CONFIGURACION', descripcion: 'Consultar parámetros generales del concesionario' },
  { clave: 'settings:write', modulo: 'CONFIGURACION', descripcion: 'Modificar configuración global y tasas referenciales' },
  { clave: 'employee:workspace', modulo: 'EMPLEADO', descripcion: 'Acceder al Employee Workspace comercial independiente' },
  { clave: 'employee:reports:self', modulo: 'EMPLEADO', descripcion: 'Consultar métricas y reportes personales de desempeño comercial' },
  { clave: 'employee:profile:self', modulo: 'EMPLEADO', descripcion: 'Actualizar datos personales propios y contraseña' },
  { clave: 'public:read', modulo: 'PORTAL', descripcion: 'Navegar el catálogo público y fichas técnicas' },
  { clave: 'client:self', modulo: 'PORTAL', descripcion: 'Gestionar perfil y solicitudes propias en portal Mi Aura' },

  // Módulos Enterprise Admin & Operaciones
  { clave: 'suppliers:read', modulo: 'PROVEEDORES', descripcion: 'Consultar proveedores y datos fiscales' },
  { clave: 'suppliers:write', modulo: 'PROVEEDORES', descripcion: 'Crear, editar e inactivar proveedores' },
  { clave: 'purchases:read', modulo: 'COMPRAS', descripcion: 'Consultar compras de vehículos' },
  { clave: 'purchases:write', modulo: 'COMPRAS', descripcion: 'Registrar compras e ingreso controlado al inventario' },
  { clave: 'expenses:read', modulo: 'GASTOS', descripcion: 'Consultar gastos por vehículo, operación y sede' },
  { clave: 'expenses:write', modulo: 'GASTOS', descripcion: 'Registrar y auditar gastos operativos' },
  { clave: 'profitability:read', modulo: 'RENTABILIDAD', descripcion: 'Analizar márgenes netos estimados y realizados' },
  { clave: 'commissions:read', modulo: 'COMISIONES', descripcion: 'Consultar comisiones, políticas y metas' },
  { clave: 'commissions:write', modulo: 'COMISIONES', descripcion: 'Configurar metas, aprobar o liquidar comisiones' },
  { clave: 'transfers:read', modulo: 'TRASLADOS', descripcion: 'Consultar traslados entre sedes' },
  { clave: 'transfers:write', modulo: 'TRASLADOS', descripcion: 'Autorizar, despachar y recibir traslados entre sedes' },
  { clave: 'deliveries:read', modulo: 'ENTREGAS', descripcion: 'Consultar programación y checklist de entregas' },
  { clave: 'deliveries:write', modulo: 'ENTREGAS', descripcion: 'Programar y confirmar entregas de vehículos' },
  { clave: 'tradein:read', modulo: 'TRADE_IN', descripcion: 'Consultar tasaciones y ofertas Trade-In' },
  { clave: 'tradein:write', modulo: 'TRADE_IN', descripcion: 'Evaluar, ofertar y aprobar tasaciones Trade-In' },
  { clave: 'promotions:read', modulo: 'PROMOCIONES', descripcion: 'Consultar promociones y vigencia' },
  { clave: 'promotions:write', modulo: 'PROMOCIONES', descripcion: 'Crear y gestionar promociones y elegibilidad' },
  { clave: 'aftersales:read', modulo: 'POSVENTA', descripcion: 'Consultar solicitudes de servicio posventa' },
  { clave: 'aftersales:write', modulo: 'POSVENTA', descripcion: 'Atender y actualizar órdenes posventa' },

  // Aura Studio & CRM Avanzado
  { clave: 'studio:admin', modulo: 'STUDIO', descripcion: 'Administrar modelos configurables, opciones, reglas y recursos' },
  { clave: 'opportunities:read', modulo: 'OPORTUNIDADES', descripcion: 'Consultar pipeline Kanban y tabla de oportunidades' },
  { clave: 'opportunities:write', modulo: 'OPORTUNIDADES', descripcion: 'Crear, mover etapa y cerrar oportunidades comerciales' },
  { clave: 'authorizations:request', modulo: 'AUTORIZACIONES', descripcion: 'Solicitar autorizaciones de descuento o condiciones' },
  { clave: 'authorizations:approve', modulo: 'AUTORIZACIONES', descripcion: 'Aprobar o rechazar autorizaciones comerciales (Admin)' },
  { clave: 'reception:write', modulo: 'RECEPCION', descripcion: 'Registrar asistencia y tiempos de recepción en showroom' },
  { clave: 'testdrives:write', modulo: 'PRUEBAS_MANEJO', descripcion: 'Gestionar inicio/fin, kilometraje y checklist de pruebas' },
  { clave: 'showroom:present', modulo: 'SHOWROOM', descripcion: 'Presentar inventario en modo Aura Digital Showroom' },
  { clave: 'filetransfers:request', modulo: 'TRANSFERENCIAS', descripcion: 'Solicitar transferencia de expediente de cliente' },
  { clave: 'filetransfers:approve', modulo: 'TRANSFERENCIAS', descripcion: 'Aprobar o rechazar transferencia atómica de expediente' },
  { clave: 'knowledge:read', modulo: 'CONOCIMIENTO', descripcion: 'Consultar artículos y políticas comerciales' },
  { clave: 'knowledge:write', modulo: 'CONOCIMIENTO', descripcion: 'Crear, versionar y publicar base de conocimiento' },
  { clave: 'demand:read', modulo: 'DEMANDA', descripcion: 'Analizar demanda no satisfecha y listas de espera' }
];

const ALL_PERMISSIONS = PERMISSIONS_CATALOG.map((p) => p.clave);

/**
 * Matriz exacta Roles <-> Permisos (`rol_permisos`)
 */
export const ROLE_PERMISSIONS = {
  ADMIN: [...ALL_PERMISSIONS],
  INSPECTOR_TECNICO: [
    'dashboard:read',
    'inventory:read',
    'inventory:write',
    'vehicles:read',
    'vehicles:update',
    'vehiculo:gestionar',
    'peritaje:certificar',
    'appointments:read',
    'tradein:read',
    'testdrives:write',
    'knowledge:read',
    'settings:read'
  ],
  ASESOR_CONCIERGE: [
    'employee:workspace',
    'employee:reports:self',
    'employee:profile:self',
    'contacto:crear',
    'reserva:crear',
    'reserva:cancelar',
    'dashboard:read',
    'inventory:read',
    'vehicles:read',
    'clients:read',
    'clients:write',
    'inquiries:read',
    'inquiries:write',
    'appointments:read',
    'appointments:write',
    'reservations:read',
    'reservations:write',
    'sales:read',
    'sales:create',
    'financing:read',
    'financing:write',
    'deliveries:read',
    'deliveries:write',
    'tradein:read',
    'tradein:write',
    'aftersales:read',
    'aftersales:write',
    'promotions:read',
    'commissions:read',
    'opportunities:read',
    'opportunities:write',
    'authorizations:request',
    'reception:write',
    'testdrives:write',
    'showroom:present',
    'filetransfers:request',
    'knowledge:read'
  ],
  CLIENTE_VIP: [
    'public:read',
    'client:self',
    'contacto:crear',
    'reserva:crear',
    'reserva:cancelar'
  ]
};

export function normalizeRoleCode(role) {
  const raw = String(role || '').trim().toUpperCase();
  if (raw === 'ADMIN' || raw === 'ADMINISTRADOR') return 'ADMIN';
  if (raw === 'INSPECTOR_TECNICO' || raw === 'INSPECTOR') return 'INSPECTOR_TECNICO';
  if (raw === 'ASESOR_CONCIERGE' || raw === 'EMPLEADO' || raw === 'ASESOR') return 'ASESOR_CONCIERGE';
  if (raw === 'CLIENTE_VIP' || raw === 'CLIENTE') return 'CLIENTE_VIP';
  return 'CLIENTE_VIP';
}

export function getRoleMeta(role) {
  const code = normalizeRoleCode(role);
  return ROLES_CATALOG[code] || ROLES_CATALOG.CLIENTE_VIP;
}

export function getPrivilegeLevel(role) {
  return getRoleMeta(role).nivel_privilegio;
}

export function isStaffRole(role) {
  return Boolean(getRoleMeta(role).isStaff);
}

export function getPostLoginRedirect(role) {
  const code = normalizeRoleCode(role);
  if (code === 'ADMIN' || code === 'INSPECTOR_TECNICO') return '/admin.html';
  if (code === 'ASESOR_CONCIERGE') return '/empleado.html';
  if (code === 'CLIENTE_VIP') return '/mi-aura.html';
  return null;
}

export function getRolesWithMatrix() {
  return Object.values(ROLES_CATALOG).map((roleMeta) => ({
    ...roleMeta,
    permisos: ROLE_PERMISSIONS[roleMeta.codigo] || []
  }));
}

const COMMON_WEAK_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  'password',
  'password1',
  'password123',
  'qwerty123',
  'admin123',
  'auramotors',
  'auramotors1'
]);

export function validatePasswordPolicy(password, context = {}) {
  const pwd = String(password ?? '');
  if (pwd.length < 8 || pwd.length > 72) {
    return { valid: false, error: 'La contraseña debe tener entre 8 y 72 caracteres.' };
  }
  if (Buffer.byteLength(pwd, 'utf8') > 72) {
    return { valid: false, error: 'La contraseña supera el límite técnico de 72 bytes UTF-8.' };
  }
  if (/\s/.test(pwd)) {
    return { valid: false, error: 'La contraseña no debe contener espacios en blanco.' };
  }
  if (!/[A-Z]/.test(pwd)) {
    return { valid: false, error: 'La contraseña debe incluir al menos una letra mayúscula.' };
  }
  if (!/[a-z]/.test(pwd)) {
    return { valid: false, error: 'La contraseña debe incluir al menos una letra minúscula.' };
  }
  if (!/[0-9]/.test(pwd)) {
    return { valid: false, error: 'La contraseña debe incluir al menos un número.' };
  }
  const lower = pwd.toLowerCase();
  if (COMMON_WEAK_PASSWORDS.has(lower)) {
    return { valid: false, error: 'La contraseña elegida es demasiado común. Use una combinación más segura.' };
  }
  if (context.email) {
    const localPart = String(context.email).split('@')[0]?.toLowerCase() || '';
    if (localPart.length >= 4 && lower === localPart) {
      return { valid: false, error: 'La contraseña no puede ser igual a su correo electrónico.' };
    }
  }
  return { valid: true };
}

export function validatePhoneNumber(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    return { valid: false, error: 'Ingrese un teléfono válido de 10 a 15 dígitos.' };
  }
  return { valid: true, digits };
}

export function validateDocumentId(doc) {
  const raw = String(doc || '').trim();
  if (!raw) return { valid: true };
  const digits = raw.replace(/\D/g, '');
  if (digits.length !== 9 && digits.length !== 11) {
    return { valid: false, error: 'La cédula (11 dígitos) o RNC (9 dígitos) no tiene un formato válido.' };
  }
  return { valid: true, digits };
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function hashResetToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

export function maskEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  const [local, domain] = clean.split('@');
  if (!local || !domain) return '***';
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}${'*'.repeat(Math.max(2, local.length - prefix.length))}@${domain}`;
}

export function signSessionToken(payload) {
  const roleCode = normalizeRoleCode(payload.role);
  const now = Date.now();
  const data = {
    uid: payload.uid,
    role: roleCode,
    lvl: getPrivilegeLevel(roleCode),
    iat: now,
    exp: now + SESSION_TTL_MS,
    jti: crypto.randomBytes(8).toString('hex')
  };
  const encoded = Buffer.from(JSON.stringify(data)).toString('base64url');
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifySessionToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [encoded, signature] = token.split('.');
  if (!encoded || !signature) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || !parsed.uid || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(req) {
  const header = req.headers?.cookie || '';
  const cookies = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      cookies[k] = decodeURIComponent(v);
    }
  });
  return cookies;
}

export function extractSessionToken(req) {
  const authHeader = String(req?.headers?.authorization || '');
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookies(req);
  if (cookies[SESSION_COOKIE_NAME]) return cookies[SESSION_COOKIE_NAME];
  if (req?.query?.token && typeof req.query.token === 'string') {
    return req.query.token.trim();
  }
  return null;
}

function isHttpsRequest(req) {
  if (!req) return process.env.NODE_ENV === 'production';
  const proto = String(req.headers?.['x-forwarded-proto'] || '').toLowerCase();
  const origin = String(req.headers?.origin || '').toLowerCase();
  const referer = String(req.headers?.referer || '').toLowerCase();
  return Boolean(req.secure || proto.includes('https') || origin.startsWith('https://') || referer.startsWith('https://'));
}

export function setSessionCookie(res, token, req) {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    https ? 'SameSite=None' : 'SameSite=Lax',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`
  ];
  if (https) {
    parts.push('Secure');
    parts.push('Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res, req) {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    https ? 'SameSite=None' : 'SameSite=Lax',
    'Max-Age=0'
  ];
  if (https) {
    parts.push('Secure');
    parts.push('Partitioned');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function sanitizeUser(user) {
  if (!user) return null;
  const roleCode = normalizeRoleCode(user.role);
  const meta = getRoleMeta(roleCode);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone || '',
    documentId: user.documentId || '',
    sedeId: user.sedeId || 'santo-domingo',
    role: roleCode,
    roleCode,
    roleName: meta.nombre,
    privilegeLevel: meta.nivel_privilegio,
    isStaff: meta.isStaff,
    redirectTo: getPostLoginRedirect(roleCode),
    title: user.title || meta.nombre,
    themePreference: user.themePreference || 'dark',
    active: user.active !== false,
    emailVerified: Boolean(user.emailVerified),
    permissions: ROLE_PERMISSIONS[roleCode] || ROLE_PERMISSIONS.CLIENTE_VIP,
    lastLoginAt: user.lastLoginAt || null,
    createdAt: user.createdAt
  };
}

export function hasPermission(user, permission) {
  if (!user || user.active === false) return false;
  const roleCode = normalizeRoleCode(user.role);
  const perms = ROLE_PERMISSIONS[roleCode] || [];
  return perms.includes(permission);
}
