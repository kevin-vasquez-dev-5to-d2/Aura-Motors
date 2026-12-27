import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getDbPool, closeDbPool } from '../../server/db.js';
import { inspectExistingSchema } from '../../server/postgres/schema.js';

const httpProbe = process.argv.includes('--http');
const pool = getDbPool();
if (httpProbe) {
  const configure = pool.options.onConnect;
  pool.options.onConnect = async client => {
    await configure?.(client);
    await client.query('SET default_transaction_read_only TO on');
    const { rows: [row] } = await client.query('SHOW default_transaction_read_only');
    assert.equal(row.default_transaction_read_only, 'on');
  };
}

try {
  const info = await inspectExistingSchema({ current: true });
  const client = await getDbPool().connect();
  try {
    await client.query('BEGIN READ ONLY');
    const { rows: [probe] } = await client.query(`SELECT current_user AS role,
      current_setting('search_path') AS search_path,
      has_schema_privilege('public','CREATE') AS schema_create,
      has_table_privilege('public.usuarios','TRUNCATE') AS can_truncate_users,
      has_table_privilege('public.aura_migraciones','INSERT') AS can_change_migrations,
      has_table_privilege('public.sesiones_usuario','INSERT') AS can_create_sessions,
      length(encode(digest('aura-probe','sha256'),'hex')) = 64 AS crypto,
      unaccent('verificación') = 'verificacion' AS accents,
      crypt('qa-only', gen_salt('bf', 4)) ~ '^[$]2[aby][$]' AS bcrypt,
      (SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()) AS postgres_hop_tls,
      (SELECT count(*)::int FROM pg_constraint
        WHERE connamespace='public'::regnamespace AND contype='f' AND NOT convalidated) AS invalid_foreign_keys`);
    assert.equal(probe.role,process.env.AURA_SUPABASE_DB_ROLE || 'aura_app');
    assert.equal(probe.schema_create,false);
    assert.equal(probe.can_truncate_users,false);
    assert.equal(probe.can_change_migrations,false);
    assert.equal(probe.can_create_sessions,true);
    assert.equal(probe.crypto && probe.accents && probe.bcrypt,true);
    assert.equal(probe.invalid_foreign_keys,0);
    // pg entrega el socket TLS negociado en su conexión Node; no se imprimen datos del certificado ni credenciales.
    assert.equal(client.connection.stream.authorized,true);
    console.log(JSON.stringify({ ...info, ...probe, client_tls_authorized:true },null,2));
  } finally {
    await client.query('ROLLBACK').finally(() => client.release());
  }
  if (process.argv.includes('--transaction')) await checkWriteRollback(pool);
  if (httpProbe) await checkExpress();
} catch (error) {
  console.error('Comprobación de Supabase:', error.code || error.name);
  process.exitCode = 1;
} finally {
  await closeDbPool();
}

async function checkWriteRollback(pool) {
  const db = await pool.connect();
  const probeId = randomUUID();
  try {
    await db.query('BEGIN READ WRITE');
    await db.query("SET LOCAL statement_timeout = '5s'");
    const insert = await db.query(`
      INSERT INTO public.sesiones_usuario
        (id_sesion, usuario_id, access_token_hash, refresh_token_hash, expira_en, revocada)
      SELECT $1, id_usuario, $2, $3, now() - interval '1 minute', true
      FROM public.usuarios ORDER BY id_usuario LIMIT 1`,
      [probeId, randomBytes(32).toString('hex'), randomBytes(32).toString('hex')]);
    assert.equal(insert.rowCount, 1);
    assert.equal((await db.query('SELECT revocada FROM public.sesiones_usuario WHERE id_sesion=$1', [probeId])).rows[0]?.revocada, true);
  } finally {
    await db.query('ROLLBACK').finally(() => db.release());
  }
  assert.equal((await pool.query('SELECT 1 FROM public.sesiones_usuario WHERE id_sesion=$1', [probeId])).rowCount, 0);
  console.log('Supabase: escritura con el rol de aplicación y reversión comprobadas. La sesión de prueba nunca fue válida.');
}

async function checkExpress() {
  const official = 'https://aura-motors.kevinazaeldelacruzvasquez34.workers.dev';
  const token = randomBytes(32).toString('hex');
  Object.assign(process.env, {
    APP_URL: official,
    HOST: '127.0.0.1',
    AURA_TUNNEL: 'false',
    AURA_WORKER_ORIGIN_TOKEN: token,
    AURA_DATA_DIR: await mkdtemp(path.join(os.tmpdir(), 'aura-supabase-read-only-'))
  });
  const { createApp } = await import('../../server/app.js');
  const app = createApp();
  const routes = new Map([['/api/_aura/origin-health', 200], ['/api/auth/me', 200],
    ['/api/public/vehicles', 200], ['/api/admin/dashboard', 401]]);
  const server = createServer((request, response) => {
    if (request.method !== 'GET' || !routes.has(request.url)) {
      response.writeHead(404).end();
      return;
    }
    app(request, response);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    for (const [route, status] of routes) {
      const response = await fetch('http://127.0.0.1:' + server.address().port + route, {
        signal: AbortSignal.timeout(10000),
        headers: { 'X-Aura-Origin-Token': token, 'X-Aura-Public-Origin': official }
      });
      assert.equal(response.status, status, route);
      const json = await response.json();
      if (route.endsWith('/vehicles')) assert.ok(json.vehicles.length > 0);
      console.log('HTTP Express con Supabase en solo lectura:', response.status, route);
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}
