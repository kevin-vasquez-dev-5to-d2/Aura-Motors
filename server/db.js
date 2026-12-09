/**
 * AURA MOTORS — CAPA DE CONEXIÓN A BASE DE DATOS POSTGRESQL 3FN
 * Soporta DATABASE_URL, DB_HOST/DB_NAME/DB_USER/DB_PASSWORD y PGHOST/PGDATABASE/PGUSER/PGPASSWORD.
 */
import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

let pool = null;

function resolvePgParams() {
  const host = String(process.env.DB_HOST || process.env.PGHOST || '').trim();
  const database = String(process.env.DB_NAME || process.env.PGDATABASE || '').trim();
  const user = String(process.env.DB_USER || process.env.PGUSER || 'postgres').trim();
  const passwordRaw = process.env.DB_PASSWORD ?? process.env.PGPASSWORD ?? '';
  const password = passwordRaw !== undefined && passwordRaw !== null ? String(passwordRaw) : '';
  const port = Number(process.env.DB_PORT || process.env.PGPORT) || 5432;
  const dbSsl = String(process.env.DB_SSL || '').trim().toLowerCase();
  const pgSslMode = String(process.env.PGSSLMODE || '').trim().toLowerCase();
  const useSsl = dbSsl === 'true' || pgSslMode === 'require' || pgSslMode === 'verify-full' || pgSslMode === 'no-verify';
  const rejectUnauthorized = pgSslMode === 'verify-full';

  return { host, port, database, user, password, useSsl, rejectUnauthorized };
}

export function isPostgresConfigured() {
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim()) return true;
  const p = resolvePgParams();
  return Boolean(p.host && p.database);
}

export function getDbPool() {
  if (!isPostgresConfigured()) return null;
  if (pool) return pool;

  const p = resolvePgParams();
  const config =
    process.env.DATABASE_URL && process.env.DATABASE_URL.trim()
      ? {
          connectionString: process.env.DATABASE_URL.trim(),
          max: Number(process.env.PGPOOL_MAX) || 10,
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 8000,
          ssl: p.useSsl ? { rejectUnauthorized: p.rejectUnauthorized } : false
        }
      : {
          host: p.host,
          port: p.port,
          database: p.database,
          user: p.user,
          password: p.password, // siempre string, nunca undefined
          max: Number(process.env.PGPOOL_MAX) || 10,
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 8000,
          ssl: p.useSsl ? { rejectUnauthorized: p.rejectUnauthorized } : false
        };

  pool = new Pool(config);
  pool.on('error', (err) => {
    console.error('Error inesperado en el pool PostgreSQL:', err.message);
  });
  return pool;
}

export async function closeDbPool() {
  if (pool) {
    const active = pool;
    pool = null;
    await active.end().catch(() => {});
  }
}

export async function query(sql, params = []) {
  const activePool = getDbPool();
  if (!activePool) {
    throw new Error('PostgreSQL no configurado. Defina DATABASE_URL o DB_HOST/DB_NAME en .env');
  }
  return activePool.query(sql, params);
}

export async function withTransaction(callback) {
  const activePool = getDbPool();
  if (!activePool) {
    throw new Error('PostgreSQL no configurado para transacciones.');
  }
  const client = await activePool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export const REQUIRED_SCHEMA_TABLES = [
  'roles',
  'permisos',
  'rol_permisos',
  'usuarios',
  'sesiones_usuario',
  'vehiculos',
  'vehiculo_imagenes',
  'solicitudes_contacto',
  'reservas_citas',
  'simulaciones_financiamiento',
  'favoritos_cliente',
  'modelos_configurables',
  'configuraciones_clientes',
  'oportunidades_comerciales',
  'solicitudes_autorizacion_comercial'
];

export async function checkDatabaseHealth() {
  if (!isPostgresConfigured()) {
    return {
      configured: false,
      connected: false,
      engine: 'postgresql-unconfigured',
      schemaReady: false,
      missingTables: REQUIRED_SCHEMA_TABLES
    };
  }
  try {
    await query('SELECT 1 AS ok');
    const tablesRes = await query(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public'`
    );
    const existing = new Set((tablesRes.rows || []).map((r) => r.table_name));
    const missingTables = REQUIRED_SCHEMA_TABLES.filter((t) => !existing.has(t));
    return {
      configured: true,
      connected: true,
      engine: 'postgresql',
      schemaReady: missingTables.length === 0,
      detectedTablesCount: existing.size,
      missingTables
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      engine: 'postgresql',
      schemaReady: false,
      error: err.message
    };
  }
}

export async function syncRbacRolesAndPermissionsToPostgres(rolesCatalog, permissionsCatalog, rolePermissions) {
  if (!isPostgresConfigured()) return false;
  try {
    await withTransaction(async (client) => {
      for (const r of Object.values(rolesCatalog)) {
        await client.query(
          `INSERT INTO roles (codigo, nombre, descripcion, nivel_privilegio)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (codigo) DO UPDATE
           SET nombre = EXCLUDED.nombre,
               descripcion = EXCLUDED.descripcion,
               nivel_privilegio = EXCLUDED.nivel_privilegio`,
          [r.codigo, r.nombre, r.descripcion, r.nivel_privilegio]
        );
      }

      for (const p of permissionsCatalog) {
        await client.query(
          `INSERT INTO permisos (clave, modulo, descripcion)
           VALUES ($1, $2, $3)
           ON CONFLICT (clave) DO UPDATE
           SET modulo = EXCLUDED.modulo,
               descripcion = EXCLUDED.descripcion`,
          [p.clave, p.modulo, p.descripcion]
        );
      }

      for (const [roleCode, permKeys] of Object.entries(rolePermissions)) {
        for (const permKey of permKeys) {
          await client.query(
            `INSERT INTO rol_permisos (rol_id, permiso_id)
             SELECT r.id_rol, p.id_permiso
             FROM roles r, permisos p
             WHERE r.codigo = $1 AND p.clave = $2
             ON CONFLICT (rol_id, permiso_id) DO NOTHING`,
            [roleCode, permKey]
          );
        }
      }
    });
    return true;
  } catch (err) {
    console.warn('No se pudo sincronizar matriz RBAC con PostgreSQL:', err.message);
    return false;
  }
}

export async function pgFindUserWithRoleByEmail(email) {
  const { rows } = await query(
    `SELECT u.id_usuario, u.nombre_completo, u.correo_electronico, u.telefono_whatsapp,
            u.cedula_rnc, u.password_hash, u.correo_verificado, u.activo,
            u.intentos_fallidos, u.bloqueado_hasta, u.ultimo_acceso_en, u.created_at,
            r.codigo AS rol_codigo, r.nombre AS rol_nombre, r.nivel_privilegio
     FROM usuarios u
     JOIN roles r ON r.id_rol = u.rol_id
     WHERE LOWER(u.correo_electronico) = LOWER($1)
     LIMIT 1`,
    [String(email || '').trim()]
  );
  return rows[0] || null;
}

export async function pgRecordAuthAudit(usuarioId, identificador, tipoEvento, exitoso, ipOrigen, userAgent, detalle) {
  if (!isPostgresConfigured()) return;
  try {
    await query(
      `INSERT INTO historial_accesos_auth
       (usuario_id, identificador_usado, tipo_evento, exitoso, ip_origen, user_agent, detalle)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [usuarioId || null, identificador, tipoEvento, Boolean(exitoso), ipOrigen || null, userAgent || null, detalle || null]
    );
  } catch {
    // Silencioso si el esquema aún no se ha migrado en instancia externa
  }
}
