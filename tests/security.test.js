import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers/test-server.js';

const TINY_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('Seguridad, Aislamiento y Hardening HTTP', () => {
  let ctx;
  let roles;

  before(async () => {
    ctx = await startTestServer();
    roles = await ctx.seedRoles();
  });

  after(async () => {
    await ctx.cleanup();
  });

  it('bloquea con 404 la lectura pública de código fuente, SQL, package.json, .env y private_uploads', async () => {
    const anon = ctx.newClient();
    const blockedPaths = [
      '/server/routes.js',
      '/server.js',
      '/database/01-esquema.sql',
      '/package.json',
      '/.env',
      '/.env.example',
      '/private_uploads/secret.txt',
      '/tests/helpers/test-server.js',
      '/design/design.md',
      '/docs/MATRIZ_CAMBIOS.md'
    ];

    for (const p of blockedPaths) {
      const res = await anon.get(p);
      assert.equal(res.status, 404, `Ruta sensible expuesta: ${p}`);
    }
  });

  it('incluye cabeceras de seguridad HTTP esenciales', async () => {
    const anon = ctx.newClient();
    const res = await anon.get('/api/public/vehicles');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
  });

  it('rechaza SVG/XSS camuflado en carga de imágenes y acepta PNG binario válido', async () => {
    const fakeSvgB64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64');
    const svgAttack = await roles.admin.post('/api/admin/upload-image', {
      filename: 'xss.png',
      dataUrl: `data:image/png;base64,${fakeSvgB64}`
    });
    assert.equal(svgAttack.status, 400);

    const validUpload = await roles.admin.post('/api/admin/upload-image', {
      filename: 'tiny-valid.png',
      dataUrl: TINY_PNG_DATA_URL
    });
    assert.equal(validUpload.status, 201);
    assert.ok(validUpload.json.url.startsWith('/uploads/vehicles/'));
  });

  it('neutraliza fórmulas peligrosas (=, +, -, @) en exportación CSV ejecutiva', async () => {
    const cliRes = await roles.admin.post('/api/admin/clients', {
      name: '=HYPERLINK("http://evil.invalid","Click")',
      email: 'csv.formula@auramotors.do',
      phone: '+1 (809) 555-3141'
    });
    assert.equal(cliRes.status, 201);

    const pubVehs = await roles.admin.get('/api/public/vehicles');
    const veh = pubVehs.json.vehicles.find((v) => v.status === 'Disponible') || pubVehs.json.vehicles[0];
    const saleRes = await roles.admin.post('/api/admin/sales', {
      clientId: cliRes.json.client.id,
      vehicleId: veh.id,
      salePrice: 4500000
    });
    assert.equal(saleRes.status, 201);

    const csvRes = await roles.admin.get('/api/admin/reports/export.csv');
    assert.equal(csvRes.status, 200);
    assert.ok((csvRes.headers.get('content-type') || '').includes('text/csv'));
    assert.ok(!csvRes.text.includes(',=HYPERLINK('), 'El CSV no debe contener fórmulas sin prefijo de neutralización');
    assert.ok(csvRes.text.includes('\'=HYPERLINK(') || csvRes.text.includes('"\'=HYPERLINK('));
  });

  it('garantiza aislamiento estricto entre clientes VIP en Mi Aura y protege eliminación del último ADMIN', async () => {
    // Cliente A guarda configuración y entra en lista de espera
    const cfgA = await roles.client.post('/api/mi-aura/configuraciones', {
      modelId: 'st_mod_prado',
      selectedOptionIds: ['opt_paint_pearl', 'opt_rim_std', 'opt_int_black']
    });
    assert.equal(cfgA.status, 201);

    // Registrar Cliente B
    const clientB = ctx.newClient();
    const regB = await clientB.post('/api/auth/register', {
      name: 'Segundo Cliente VIP',
      email: 'cliente.b@auramotors.do',
      phone: '+1 (809) 555-6543',
      password: 'AuraTest!2026ClienteB'
    });
    assert.equal(regB.status, 201);

    const listB = await clientB.get('/api/mi-aura/configuraciones');
    assert.equal(listB.status, 200);
    assert.equal(listB.json.configurations.some((c) => c.id === cfgA.json.configuration.id), false);

    const delCross = await clientB.delete(`/api/mi-aura/configuraciones/${cfgA.json.configuration.id}`);
    assert.equal(delCross.status, 404);

    // Protección último administrador / auto-eliminación
    const selfDelete = await roles.admin.delete(`/api/admin/users/${roles.adminUser.id}`);
    assert.ok([400, 403, 409].includes(selfDelete.status));
  });
});
