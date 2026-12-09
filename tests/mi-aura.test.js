import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers/test-server.js';

describe('Portal Cliente Mi Aura — Garaje, Trade-In, Alertas, Citas y Mensajes', () => {
  let ctx;
  let roles;

  before(async () => {
    ctx = await startTestServer();
    roles = await ctx.seedRoles();
  });

  after(async () => {
    await ctx.cleanup();
  });

  it('entrega overview contextual sin exponer métricas administrativas ni costos internos', async () => {
    const ov = await roles.client.get('/api/mi-aura/overview');
    assert.equal(ov.status, 200);
    assert.ok(ov.json.user);
    assert.equal(ov.json.summary?.totalRealizedMarginRd, undefined);
  });

  it('gestiona suscripciones gratuitas de alertas por marca y cancela suscripción', async () => {
    const sub = await roles.client.put('/api/mi-aura/suscripciones-marcas', {
      brand: 'Porsche',
      notifyNewInventory: true,
      notifyPriceDrop: true
    });
    assert.ok([200, 201].includes(sub.status));

    const list = await roles.client.get('/api/mi-aura/suscripciones-marcas');
    assert.equal(list.status, 200);
    assert.ok(list.json.subscriptions.some((s) => s.brand === 'Porsche'));
    const createdId = list.json.subscriptions.find((s) => s.brand === 'Porsche').id;

    const del = await roles.client.delete(`/api/mi-aura/suscripciones-marcas/${createdId}`);
    assert.equal(del.status, 200);
  });

  it('ejecuta flujo completo de Trade-In: cliente solicita, admin emite oferta versionada y cliente responde', async () => {
    const reqTrade = await roles.client.post('/api/mi-aura/trade-in', {
      brand: 'Toyota',
      model: 'RAV4 Limited',
      year: 2021,
      mileageKm: 42000,
      condition: 'Excelente',
      notes: 'Único dueño, mantenimientos al día'
    });
    assert.equal(reqTrade.status, 201);
    const tid = reqTrade.json.tradeIn.id;

    const adminOffer = await roles.admin.patch(`/api/admin/trade-in/${tid}`, {
      offerAmountRd: 1650000,
      offerNotes: 'Oferta v1 sujeta a inspección física'
    });
    assert.equal(adminOffer.status, 200);
    assert.equal(adminOffer.json.tradeIn.offers[0].amountRd, 1650000);

    const clientAccept = await roles.client.patch(`/api/mi-aura/trade-in/${tid}/offer`, {
      decision: 'ACEPTAR'
    });
    assert.equal(clientAccept.status, 200);
    assert.equal(clientAccept.json.tradeIn.status, 'ACEPTADA');
  });

  it('permite crear conversación Mi Aura y recibir respuesta del asesor asignado', async () => {
    const convRes = await roles.client.post('/api/mi-aura/conversaciones', {
      subject: 'Consulta sobre garantía y entrega',
      body: '¿Cuándo podría coordinar la entrega en Piantini?'
    });
    assert.equal(convRes.status, 201);
    const convId = convRes.json.conversation.id;

    const empReply = await roles.advisor.post(`/api/empleado/mensajes/${convId}`, {
      body: 'Con gusto coordinamos para el viernes a las 10:00 AM.'
    });
    assert.equal(empReply.status, 201);

    const thread = await roles.client.get('/api/mi-aura/conversaciones');
    assert.equal(thread.status, 200);
    const found = thread.json.conversations.find((c) => c.id === convId);
    assert.ok(found && found.messages.length >= 2);
  });
});
