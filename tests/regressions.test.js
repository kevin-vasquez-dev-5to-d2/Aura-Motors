import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers/test-server.js';
import { loadDb, saveDb } from '../server/store.js';

// 1x1 valid PNG data URL
const TINY_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('Regresiones Obligatorias 3.1 – 3.7', () => {
  let ctx;
  let roles;

  before(async () => {
    ctx = await startTestServer();
    roles = await ctx.seedRoles();
  });

  after(async () => {
    await ctx.cleanup();
  });

  it('3.1 bloquea mutaciones con cookie desde Origin externo malicioso (CSRF)', async () => {
    const evil = await roles.admin.post(
      '/api/admin/suppliers',
      { name: 'Ataque CSRF' },
      { headers: { Origin: 'https://evil-domain.invalid' } }
    );
    assert.equal(evil.status, 403);
    assert.equal(evil.json.code, 'FORBIDDEN_ORIGIN');
  });

  it('3.2 no sobreescribe contraseña ni crea duplicado cuando cuenta pendiente vuelve a registrarse y permite reclamar contacto CRM', async () => {
    const anon = ctx.newClient();
    const dupPending = await anon.post('/api/auth/register', {
      name: 'Intento Duplicado',
      email: 'cliente.test@auramotors.do',
      password: 'OtraClave!2026Segura'
    });
    assert.equal(dupPending.status, 200);
    assert.equal(dupPending.json.pendingVerification, true);
    assert.equal(dupPending.json.authenticated, false);

    // Contraseña original del cliente sigue intacta
    const loginOriginal = await anon.post('/api/auth/login', {
      email: 'cliente.test@auramotors.do',
      password: 'AuraTest!2026Cliente'
    });
    assert.equal(loginOriginal.status, 200);

    // Contacto CRM inactivo previo reclama su cuenta sin duplicar registro
    const crmRes = await roles.advisor.post('/api/empleado/clients', {
      name: 'Cliente CRM Previo',
      email: 'crm.previo@auramotors.do',
      phone: '+1 (809) 555-8821'
    });
    assert.equal(crmRes.status, 201);

    const db = loadDb();
    db.users.push({
      id: 'usr_crm_seed',
      name: 'Cliente CRM Previo',
      email: 'crm.previo@auramotors.do',
      phone: '+1 (809) 555-8821',
      role: 'CLIENTE_VIP',
      passwordHash: '',
      isCrmContact: true,
      active: false,
      emailVerified: false
    });
    await saveDb();

    const claimer = ctx.newClient();
    const claimed = await claimer.post('/api/auth/register', {
      name: 'Cliente CRM Previo',
      email: 'crm.previo@auramotors.do',
      phone: '+1 (809) 555-8821',
      password: 'Claim!2026Password'
    });
    assert.equal(claimed.status, 200);
    assert.equal(claimed.json.claimedCrm, true);
  });

  it('3.3 persiste los 5 tipos de cita válidos sin revertir a Prueba de Manejo y rechaza RESERVA_COMPRA', async () => {
    const pubVehs = (await roles.advisor.get('/api/empleado/vehicles')).json.vehicles;
    const cliList = (await roles.advisor.get('/api/empleado/clients')).json.clients;
    assert.ok(pubVehs.length > 0 && cliList.length > 0);

    const futureIso = new Date(Date.now() + 3 * 86400000).toISOString();
    const created = await roles.advisor.post('/api/empleado/appointments', {
      clientId: cliList[0].id,
      vehicleId: pubVehs[0].id,
      scheduledAt: futureIso,
      type: 'Visita Privada',
      notes: 'Cliente prefiere salón VIP'
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.appointment.type, 'Visita Privada');
    assert.equal(created.json.appointment.typeCode, 'VISITA_PRIVADA');

    const edited = await roles.admin.patch(`/api/admin/appointments/${created.json.appointment.id}`, {
      type: 'Inspección Técnica Atelier',
      notes: 'Revisión técnica solicitada'
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.json.appointment.type, 'Inspección Técnica Atelier');
    assert.equal(edited.json.appointment.typeCode, 'INSPECCION_TECNICA');

    // No permitir convertir cita ordinaria en RESERVA_COMPRA
    const bad = await roles.admin.patch(`/api/admin/appointments/${created.json.appointment.id}`, {
      type: 'RESERVA_COMPRA'
    });
    assert.equal(bad.status, 400);
  });

  it('3.4 exige vehículo real al guardar financiamiento y calcula correctamente cuota con tasa 0%', async () => {
    const pubVehs = (await roles.advisor.get('/api/empleado/vehicles')).json.vehicles;
    const badSim = await roles.advisor.post('/api/empleado/financing/simulate', {
      vehicleId: '',
      downPayment: 200000,
      months: 48,
      annualRatePct: 8.9
    });
    assert.equal(badSim.status, 400);

    const zeroRate = await roles.advisor.post('/api/empleado/financing/simulate', {
      vehicleId: pubVehs[0].id,
      downPayment: 245000,
      months: 12,
      annualRatePct: 0,
      save: true
    });
    assert.equal(zeroRate.status, 201);
    assert.equal(zeroRate.json.simulation.annualRatePct, 0);
    const expectedMonthly = Math.round((pubVehs[0].priceNumeric - 245000) / 12);
    assert.equal(zeroRate.json.quoteRd.estimatedMonthly, expectedMonthly);
    assert.equal(zeroRate.json.simulation.estimatedMonthly, expectedMonthly);
  });

  it('3.5 sincroniza favoritos en /api/mi-aura/favoritos idempotente y persistente', async () => {
    const pubVehs = (await roles.client.get('/api/public/vehicles')).json.vehicles;
    const vid = pubVehs[0].id;

    const add = await roles.client.post('/api/mi-aura/favoritos', { vehicleId: vid });
    assert.ok([200, 201].includes(add.status));

    const list1 = await roles.client.get('/api/mi-aura/favoritos');
    assert.equal(list1.status, 200);
    assert.ok(list1.json.favorites.some((f) => f.vehicleId === vid));

    const del = await roles.client.delete(`/api/mi-aura/favoritos/${vid}`);
    assert.equal(del.status, 200);
    const list2 = await roles.client.get('/api/mi-aura/favoritos');
    assert.equal(list2.json.favorites.some((f) => f.vehicleId === vid), false);
  });

  it('3.6 sube fotografía PNG válida y devuelve HTTP 413 JSON controlado al exceder 15 MiB', async () => {
    const okUp = await roles.admin.post('/api/admin/upload-image', {
      dataUrl: TINY_PNG_DATA_URL,
      filename: 'test_ok.png'
    });
    assert.equal(okUp.status, 201);
    assert.ok(okUp.json.url.startsWith('/uploads/vehicles/'));

    // Payload > 15 MiB debe responder 413 en JSON en español
    const huge = 'A'.repeat(16 * 1024 * 1024);
    const tooLarge = await roles.admin.post('/api/admin/upload-image', {
      dataUrl: `data:image/png;base64,${huge}`,
      filename: 'huge.png'
    });
    assert.equal(tooLarge.status, 413);
    assert.ok(tooLarge.json.error.includes('15 MB'));
  });

  it('3.7 protege al administrador actual y último administrador activo contra eliminación/desactivación', async () => {
    const selfDel = await roles.admin.delete(`/api/admin/users/${roles.adminUser.id}`);
    assert.equal(selfDel.status, 409);

    const selfDeactivate = await roles.admin.patch(`/api/admin/users/${roles.adminUser.id}`, { active: false });
    assert.equal(selfDeactivate.status, 409);
  });
});
