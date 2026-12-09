import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers/test-server.js';

describe('Aura Studio Configurator & CRM Avanzado', () => {
  let ctx;
  let roles;

  before(async () => {
    ctx = await startTestServer();
    roles = await ctx.seedRoles();
  });

  after(async () => {
    await ctx.cleanup();
  });

  it('valida cálculo de precios en servidor, reglas de compatibilidad INCOMPATIBLE/REQUIERE y ciclo compartir/revocar', async () => {
    const modRes = await roles.client.get('/api/configurador/modelos');
    assert.equal(modRes.status, 200);
    assert.ok(modRes.json.models.length >= 2);

    const optRes = await roles.client.get('/api/configurador/opciones?modelId=st_mod_prado');
    assert.equal(optRes.status, 200);
    assert.equal(optRes.json.model.id, 'st_mod_prado');

    // Regla INCOMPATIBLE: Paquete Expedición 4x4 + Aros Forjados 20" en Prado
    const incompatible = await roles.client.post('/api/configurador/calcular', {
      modelId: 'st_mod_prado',
      selectedOptionIds: ['opt_paint_pearl', 'opt_rim_forged20', 'opt_int_black', 'opt_eq_4x4kit']
    });
    assert.equal(incompatible.status, 409);
    assert.ok(Array.isArray(incompatible.json.violations) && incompatible.json.violations.length >= 1);

    // Regla REQUIERE: Aros Magnesio 20/21" sin Paquete Chrono en 911 GT3 RS
    const missingReq = await roles.client.post('/api/configurador/calcular', {
      modelId: 'st_mod_gt3rs',
      selectedOptionIds: ['opt_paint_pearl', 'opt_rim_track21', 'opt_int_alcantara']
    });
    assert.equal(missingReq.status, 409);

    // Configuración válida en servidor
    const validCalc = await roles.client.post('/api/configurador/calcular', {
      modelId: 'st_mod_prado',
      selectedOptionIds: ['opt_paint_obsidian', 'opt_rim_std', 'opt_int_cognac', 'opt_eq_4x4kit']
    });
    assert.equal(validCalc.status, 200);
    assert.equal(validCalc.json.valid, true);
    assert.equal(validCalc.json.optionsTotalRd, 95000 + 185000 + 220000);
    assert.equal(validCalc.json.totalPriceRd, validCalc.json.basePriceRd + validCalc.json.optionsTotalRd);

    // Guardar configuración en Mi Aura y compartir enlace público sin PII
    const saveRes = await roles.client.post('/api/mi-aura/configuraciones', {
      modelId: 'st_mod_prado',
      selectedOptionIds: ['opt_paint_obsidian', 'opt_rim_std', 'opt_int_cognac', 'opt_eq_4x4kit'],
      convertToInquiry: false
    });
    assert.equal(saveRes.status, 201);
    const cfg = saveRes.json.configuration;
    assert.ok(cfg.shareToken);

    const anon = ctx.newClient();
    const sharedRes = await anon.get(`/api/configurador/compartido/${cfg.shareToken}`);
    assert.equal(sharedRes.status, 200);
    assert.equal(sharedRes.json.sharedConfiguration.totalPriceRd, validCalc.json.totalPriceRd);
    assert.equal(sharedRes.json.sharedConfiguration.clientName, undefined);
    assert.equal(sharedRes.json.sharedConfiguration.clientId, undefined);

    // Al eliminar/revocar configuración, el enlace compartido deja de responder
    const delRes = await roles.client.delete(`/api/mi-aura/configuraciones/${cfg.id}`);
    assert.equal(delRes.status, 200);

    const revokedRes = await anon.get(`/api/configurador/compartido/${cfg.shareToken}`);
    assert.equal(revokedRes.status, 404);
  });

  it('aplica segregación de funciones en autorizaciones, motivo de pérdida en pipeline, control de test drives y showroom sanitizado', async () => {
    // Crear cliente del asesor
    const cliRes = await roles.advisor.post('/api/empleado/clients', {
      name: 'Prospecto Pipeline VIP',
      email: 'pipeline.vip@auramotors.do',
      phone: '+1 (809) 555-9012'
    });
    assert.equal(cliRes.status, 201);
    const client = cliRes.json.client;

    const pubVehs = await roles.advisor.get('/api/public/vehicles');
    const targetVeh = pubVehs.json.vehicles.find((v) => v.status === 'Disponible') || pubVehs.json.vehicles[0];
    assert.ok(targetVeh);

    // 1. Pipeline de Oportunidades y motivo de pérdida obligatorio
    const oppRes = await roles.advisor.post('/api/empleado/oportunidades', {
      clientId: client.id,
      vehicleId: targetVeh.id,
      title: 'Negociación Directa Showroom',
      estimatedValueRd: targetVeh.priceNumeric
    });
    assert.equal(oppRes.status, 201);
    const opp = oppRes.json.opportunity;

    const moveNeg = await roles.advisor.patch(`/api/empleado/oportunidades/${opp.id}`, {
      stageCode: 'NEGOCIACION'
    });
    assert.equal(moveNeg.status, 200);
    assert.equal(moveNeg.json.opportunity.stageCode, 'NEGOCIACION');

    const loseWithoutReason = await roles.advisor.patch(`/api/empleado/oportunidades/${opp.id}`, {
      stageCode: 'PERDIDA'
    });
    assert.equal(loseWithoutReason.status, 400);

    // 2. Autorizaciones comerciales: solicitante no puede autoaprobarse
    const reqAuth = await roles.advisor.post('/api/empleado/autorizaciones', {
      clientId: client.id,
      vehicleId: targetVeh.id,
      originalPriceRd: targetVeh.priceNumeric,
      requestedPriceRd: Math.round(targetVeh.priceNumeric * 0.94),
      justification: 'Cliente cierra al contado con entrega inmediata esta semana.'
    });
    assert.equal(reqAuth.status, 201);
    const authReq = reqAuth.json.authorization;

    const advTryApprove = await roles.advisor.patch(`/api/admin/autorizaciones/${authReq.id}`, {
      status: 'APROBADA'
    });
    assert.equal(advTryApprove.status, 403);

    // Admin tampoco puede autoaprobar una solicitud creada por el mismo Admin
    const adminSelfAuth = await roles.admin.post('/api/empleado/autorizaciones', {
      clientId: client.id,
      vehicleId: targetVeh.id,
      originalPriceRd: targetVeh.priceNumeric,
      requestedPriceRd: Math.round(targetVeh.priceNumeric * 0.95),
      justification: 'Solicitud de prueba segregación de funciones admin.'
    });
    assert.equal(adminSelfAuth.status, 201);
    const adminSelfApprove = await roles.admin.patch(`/api/admin/autorizaciones/${adminSelfAuth.json.authorization.id}`, {
      status: 'APROBADA'
    });
    assert.equal(adminSelfApprove.status, 403);

    // Admin aprueba la solicitud del asesor
    const adminApprove = await roles.admin.patch(`/api/admin/autorizaciones/${authReq.id}`, {
      status: 'APROBADA',
      reviewNotes: 'Autorizado por Dirección.'
    });
    assert.equal(adminApprove.status, 200);
    assert.equal(adminApprove.json.authorization.status, 'APROBADA');

    // 3. Control de Pruebas de Manejo
    const tdStart = await roles.advisor.post('/api/empleado/pruebas-manejo/start', {
      clientId: client.id,
      vehicleId: targetVeh.id,
      driverLicense: 'LIC-RD-4029988',
      kmInitial: 1500
    });
    assert.equal(tdStart.status, 201);
    const td = tdStart.json.testDrive;

    const tdDup = await roles.advisor.post('/api/empleado/pruebas-manejo/start', {
      clientId: client.id,
      vehicleId: targetVeh.id,
      driverLicense: 'LIC-RD-4029988',
      kmInitial: 1500
    });
    assert.equal(tdDup.status, 409);

    const tdBadKm = await roles.advisor.patch(`/api/empleado/pruebas-manejo/${td.id}/finish`, {
      kmFinal: 1400
    });
    assert.equal(tdBadKm.status, 400);

    const tdOk = await roles.advisor.patch(`/api/empleado/pruebas-manejo/${td.id}/finish`, {
      kmFinal: 1518,
      notes: 'Recorrido sin novedades.'
    });
    assert.equal(tdOk.status, 200);
    assert.equal(tdOk.json.testDrive.status, 'COMPLETADA');

    // 4. Digital Showroom oculta costos de adquisición y márgenes internos
    const showroom = await roles.advisor.get('/api/empleado/showroom');
    assert.equal(showroom.status, 200);
    assert.equal(showroom.json.showroomMode, true);
    assert.ok(showroom.json.vehicles.length > 0);
    for (const v of showroom.json.vehicles) {
      assert.equal(v.acquisitionCostRd, undefined);
      assert.equal(v.purchaseCostRd, undefined);
      assert.equal(v.netMarginRd, undefined);
      assert.equal(v.commissionRd, undefined);
    }

    // 5. Transferencia de expediente atómica entre asesores
    const advisor2Create = await roles.admin.post('/api/admin/users', {
      name: 'Segundo Asesor Test',
      email: 'asesor2.test@auramotors.do',
      role: 'ASESOR_CONCIERGE',
      password: 'AuraTest!2026Asesor2'
    });
    assert.equal(advisor2Create.status, 201);
    const advisor2 = advisor2Create.json.user;

    const trReq = await roles.advisor.post('/api/empleado/transferencias', {
      clientId: client.id,
      toAdvisorId: advisor2.id,
      reason: 'Cliente solicita atención en sucursal Santiago'
    });
    assert.equal(trReq.status, 201);
    const tr = trReq.json.fileTransfer;

    const trApprove = await roles.admin.patch(`/api/admin/transferencias/${tr.id}`, {
      status: 'APROBADA'
    });
    assert.equal(trApprove.status, 200);
    assert.equal(trApprove.json.fileTransfer.status, 'APROBADA');

    const oppSupervision = await roles.admin.get('/api/admin/oportunidades');
    const updatedOpp = oppSupervision.json.opportunities.find((o) => o.id === opp.id);
    assert.equal(updatedOpp.advisorId, advisor2.id);

    // 6. Demanda no satisfecha deduplica múltiples solicitudes por marca/modelo
    const wait1 = await roles.client.post('/api/mi-aura/lista-espera', {
      brand: 'Ferrari',
      model: 'Roma Spider Test',
      maxBudgetRd: 22000000
    });
    assert.equal(wait1.status, 201);

    const demandRes = await roles.admin.get('/api/admin/demanda');
    assert.equal(demandRes.status, 200);
    const ferrariGroup = demandRes.json.demand.find((d) => d.brand === 'Ferrari' && d.model === 'Roma Spider Test');
    assert.ok(ferrariGroup);
    assert.equal(ferrariGroup.uniqueClientsCount, 1);
  });
});
