import assert from 'node:assert/strict';

const origin = process.env.AURA_QA_WORKER_URL || 'http://127.0.0.1:8787';
const unconfigured = process.argv.includes('--unconfigured');
let verified = 0;
async function check(pathname, status, verify = async () => {}, options = {}) {
  const response = await fetch(origin + pathname, { redirect: 'manual', signal: AbortSignal.timeout(15000), ...options });
  assert.equal(response.status, status, pathname);
  await verify(response);
  if (response.body && !response.bodyUsed) await response.body.cancel();
  verified++;
}

for (const file of ['/', '/index.html', '/pages/vehiculos.html', '/pages/contacto.html',
  '/pages/studio.html', '/admin.html', '/empleado.html', '/mi-aura.html']) {
  await check(file, 200, async response => {
    assert.match(response.headers.get('content-type'), /^text\/html/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    const html = await response.text();
    assert.match(html, /Aura Motors/i);
    assert.match(html, /href="\/css\/utilidades.css"/);
  });
}

await check('/__worker/health', unconfigured ? 503 : 200, async response => {
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.has('x-aura-origin-verified'), false);
  if (!unconfigured) assert.deepEqual(await response.json(), { ok: true, profile: 'workers-origin' });
});

for (const alias of ['/admin', '/pages/admin.html', '/mi-aura/', '/Configurador/', '/restablecer-contrasena']) {
  await check(alias + '?origen=demo', 302, response => {
    const target = new URL(response.headers.get('location'));
    assert.equal(target.origin, origin);
    assert.equal(target.search, '?origen=demo');
    assert.match(target.pathname, /\.html$/);
  });
}

await check('/css/utilidades.css', 200, response =>
  assert.match(response.headers.get('content-type'), /^text\/css/));
await check('/assets/vendor/leaflet/leaflet.css', 200, response =>
  assert.match(response.headers.get('content-type'), /^text\/css/));
await check('/assets/vendor/leaflet/images/marker-icon.png', 200);
await check('/descargar-base-datos', 200, async response => {
  assert.match(response.headers.get('content-disposition'), /^attachment/);
  assert.match(await response.text(), /^# Arquitectura/);
});
await check('/api/auth/me', unconfigured ? 503 : 200, async response => {
  assert.equal(response.headers.get('cache-control'), 'no-store');
  if (!unconfigured) assert.equal((await response.json()).authenticated, false);
});
await check('/api/public/vehicles', unconfigured ? 503 : 200, async response => {
  if (!unconfigured) assert.ok(Array.isArray((await response.json()).vehicles));
});
await check('/api/admin/reports', unconfigured ? 503 : 401);
await check('/api/auth/login', unconfigured ? 503 : 401, async () => {}, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: '{}'
});

for (const route of ['/.env', '/.env.supabase.local', '/server.js', '/package.json', '/wrangler.jsonc',
  '/database/01-esquema.sql', '/private_uploads/documento.pdf', '/.git/config', '/workers/local.env',
  '/docs/aura_motors_base_de_datos_3fn.md', '/public/assets/aistudio/', '/ruta-inexistente',
  '/api/_aura/origin-health']) {
  await check(route, 404);
}
console.log(`Wrangler: ${verified} comprobaciones HTTP aprobadas.`);
