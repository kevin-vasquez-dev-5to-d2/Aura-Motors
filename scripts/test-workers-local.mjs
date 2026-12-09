import assert from 'node:assert/strict';

const origin = 'http://127.0.0.1:8787';
let verified = 0;
async function check(pathname, status, verify = async () => {}, options = {}) {
  const response = await fetch(origin + pathname, { redirect: 'manual', ...options });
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
    assert.match(await response.text(), /Aura Motors/i);
  });
}

await check('/__worker/health', 200, async response => {
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.has('x-powered-by'), false);
  assert.deepEqual(await response.json(), { ok: true, express: true, profile: 'workers-pilot' });
});

for (const alias of ['/admin', '/pages/admin.html', '/mi-aura/', '/Configurador/', '/restablecer-contrasena']) {
  await check(alias + '?origen=demo', 302, response => {
    const target = new URL(response.headers.get('location'));
    assert.equal(target.origin, origin);
    assert.equal(target.search, '?origen=demo');
    assert.match(target.pathname, /\.html$/);
  });
}

await check('/assets/vendor/leaflet/leaflet.css', 200, response =>
  assert.match(response.headers.get('content-type'), /^text\/css/));
await check('/assets/vendor/leaflet/images/marker-icon.png', 200);
await check('/uploads/vehicles/90624c39-f5d3-499f-8382-c81942d42529.jpg', 200, response =>
  assert.match(response.headers.get('content-type'), /^image\/jpeg/));
await check('/descargar-base-datos', 200, async response => {
  assert.match(response.headers.get('content-disposition'), /^attachment/);
  assert.match(await response.text(), /^# Arquitectura/);
});

for (const route of ['/api', '/api/auth/me', '/api/public/vehicles', '/api/admin/reports']) {
  await check(route, 503, async response => {
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(typeof (await response.json()).error, 'string');
  });
}
await check('/api/auth/login', 503, async () => {}, { method: 'POST' });

for (const route of ['/.env', '/.env.supabase.local', '/server.js', '/package.json', '/wrangler.jsonc',
  '/database/01-esquema.sql', '/private_uploads/documento.pdf', '/.git/config', '/workers/local.env',
  '/docs/aura_motors_base_de_datos_3fn.md', '/public/assets/aistudio/', '/ruta-inexistente']) {
  await check(route, 404);
}
console.log(`Wrangler: ${verified} comprobaciones HTTP aprobadas.`);
