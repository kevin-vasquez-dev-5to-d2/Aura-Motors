import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers/test-server.js';

describe('Admin Enterprise ERP — Compras, Rentabilidad, Comisiones, Traslados y Entregas', () => {
  let ctx;
  let roles;

  before(async () => {
    ctx = await startTestServer();
    roles = await ctx.seedRoles();
  });

  after(async () => {
    await ctx.cleanup();
  });

  it('ejecuta flujo completo: Proveedor -> Compra (VIN único) -> Gasto -> Rentabilidad -> Traslado -> Venta -> Comisión -> Entrega', async () => {
    // 1. Crear proveedor y actualizarlo
    const supRes = await roles.admin.post('/api/admin/suppliers', {
      name: 'Atelier Imports Test S.R.L.',
      taxId: '131998877',
      type: 'Importador Oficial',
      contactName: 'Carlos Méndez',
      phone: '+1 (809) 555-3300',
      email: 'imports@atelier.test',
      country: 'Alemania'
    });
    assert.equal(supRes.status, 201);
    const supplier = supRes.json.supplier;
    assert.ok(supplier.id);

    const supPatch = await roles.admin.patch(`/api/admin/suppliers/${supplier.id}`, {
      notes: 'Proveedor verificado por pruebas'
    });
    assert.equal(supPatch.status, 200);
    assert.equal(supPatch.json.supplier.notes, 'Proveedor verificado por pruebas');

    // 2. Registrar compra con ingreso atómico al inventario
    const vin = 'WP0ZZZ99ZTS998877';
    const purchaseRes = await roles.admin.post('/api/admin/purchases', {
      supplierId: supplier.id,
      brand: 'Porsche',
      model: 'Cayenne Coupe Test',
      year: 2025,
      vin,
      purchaseCostRd: 6200000,
      listPriceRd: 7600000,
      location: 'Santo Domingo',
      initialStatus: 'Disponible',
      publishImmediately: true
    });
    assert.equal(purchaseRes.status, 201);
    const createdVehicle = purchaseRes.json.vehicle;
    assert.equal(createdVehicle.vin, vin);
    assert.equal(createdVehicle.status, 'Disponible');

    // Intento duplicado del mismo VIN debe fallar con 409
    const dupVinRes = await roles.admin.post('/api/admin/purchases', {
      supplierId: supplier.id,
      brand: 'Porsche',
      model: 'Cayenne Coupe Duplicado',
      year: 2025,
      vin,
      purchaseCostRd: 6000000
    });
    assert.equal(dupVinRes.status, 409);

    // 3. Registrar gasto directo sobre el vehículo
    const expRes = await roles.admin.post('/api/admin/expenses', {
      vehicleId: createdVehicle.id,
      categoryId: 'cat_exp_prep',
      amountRd: 150000,
      sede: 'Santo Domingo',
      description: 'Detailing cerámico pre-entrega'
    });
    assert.equal(expRes.status, 201);

    // 4. Validar rentabilidad estimada antes de venta
    const profBefore = await roles.admin.get('/api/admin/profitability');
    assert.equal(profBefore.status, 200);
    const unitBefore = profBefore.json.items.find((i) => i.vehicleId === createdVehicle.id);
    assert.ok(unitBefore);
    assert.equal(unitBefore.purchaseCostRd, 6200000);
    assert.equal(unitBefore.directExpensesRd, 150000);
    assert.equal(unitBefore.totalCostRd, 6350000);
    assert.equal(unitBefore.realized, false);

    // 5. Traslado entre sedes (Santo Domingo -> Santiago) bloquea disponibilidad durante tránsito
    const sameLocTransfer = await roles.admin.post('/api/admin/transfers', {
      vehicleId: createdVehicle.id,
      destinationLocation: 'Santo Domingo'
    });
    assert.equal(sameLocTransfer.status, 400);

    const dispatchRes = await roles.admin.post('/api/admin/transfers', {
      vehicleId: createdVehicle.id,
      destinationLocation: 'Santiago',
      reason: 'Exhibición VIP en Santiago'
    });
    assert.equal(dispatchRes.status, 201);
    assert.equal(dispatchRes.json.vehicle.status, 'En Tránsito');
    const transfer = dispatchRes.json.transfer;

    const receiveRes = await roles.admin.patch(`/api/admin/transfers/${transfer.id}`, {
      status: 'RECIBIDO'
    });
    assert.equal(receiveRes.status, 200);
    assert.equal(receiveRes.json.vehicle.location, 'Santiago');
    assert.equal(receiveRes.json.vehicle.status, 'Disponible');

    // 6. Registrar cliente y cerrar venta
    const cliRes = await roles.admin.post('/api/admin/clients', {
      name: 'Comprador Enterprise Test',
      email: 'comprador.ent@auramotors.do',
      phone: '+1 (809) 555-7123'
    });
    assert.equal(cliRes.status, 201);
    const client = cliRes.json.client;

    const saleRes = await roles.admin.post('/api/admin/sales', {
      clientId: client.id,
      vehicleId: createdVehicle.id,
      salePrice: 7500000,
      paymentMethod: 'Transferencia Bancaria',
      showroom: 'Atelier Santiago'
    });
    assert.equal(saleRes.status, 201);
    assert.equal(saleRes.json.vehicle.status, 'Vendido');
    assert.equal(saleRes.json.vehicle.published, false);
    const sale = saleRes.json.sale;

    // 7. Generar comisión, validar bloqueo de doble comisión y liquidar
    const comRes = await roles.admin.post('/api/admin/commissions', {
      saleId: sale.id,
      policyId: 'pol_std',
      ratePct: 2.0,
      bonusRd: 0
    });
    assert.equal(comRes.status, 201);
    const commission = comRes.json.commission;
    assert.equal(commission.commissionAmountRd, 150000);

    const dupComRes = await roles.admin.post('/api/admin/commissions', {
      saleId: sale.id,
      policyId: 'pol_std'
    });
    assert.equal(dupComRes.status, 409);

    const liqRes = await roles.admin.patch(`/api/admin/commissions/${commission.id}`, {
      status: 'LIQUIDADA'
    });
    assert.equal(liqRes.status, 200);
    assert.equal(liqRes.json.commission.status, 'LIQUIDADA');

    // 8. Verificar rentabilidad realizada neta = 7,500,000 - (6,200,000 + 150,000 + 150,000) = 1,000,000
    const profAfter = await roles.admin.get('/api/admin/profitability');
    assert.equal(profAfter.status, 200);
    const unitAfter = profAfter.json.items.find((i) => i.vehicleId === createdVehicle.id);
    assert.equal(unitAfter.realized, true);
    assert.equal(unitAfter.commissionRd, 150000);
    assert.equal(unitAfter.netMarginRd, 1000000);

    // 9. Asignar meta al asesor
    const goalRes = await roles.admin.post('/api/admin/goals', {
      advisorId: roles.advisorUser.id,
      periodLabel: '2026-11',
      targetUnits: 5,
      targetRevenueRd: 20000000
    });
    assert.equal(goalRes.status, 201);
    assert.equal(goalRes.json.goal.targetUnits, 5);

    // 10. Programar y confirmar entrega vinculada a la venta
    const delRes = await roles.admin.post('/api/admin/deliveries', {
      saleId: sale.id,
      showroom: 'Atelier Santiago',
      checklist: {
        keysDelivered: true,
        matriculaVerified: true,
        detailingApproved: true,
        insuranceActive: true
      }
    });
    assert.equal(delRes.status, 201);
    const delivery = delRes.json.delivery;

    const delDone = await roles.admin.patch(`/api/admin/deliveries/${delivery.id}`, {
      status: 'ENTREGADO',
      notes: 'Entrega ceremonial completada.'
    });
    assert.equal(delDone.status, 200);
    assert.equal(delDone.json.delivery.status, 'ENTREGADO');
    assert.ok(delDone.json.delivery.completedAt);
  });

  it('permite crear promociones comerciales y restringe acceso Enterprise al asesor', async () => {
    const promoRes = await roles.admin.post('/api/admin/promotions', {
      title: 'Bono Cerámico Otoño Test',
      description: 'Descuento promocional aplicable en Showroom',
      discountPct: 5,
      active: true
    });
    assert.equal(promoRes.status, 201);
    assert.equal(promoRes.json.promotion.discountPct, 5);

    const forbiddenSup = await roles.advisor.get('/api/admin/suppliers');
    assert.equal(forbiddenSup.status, 403);
    const forbiddenProf = await roles.advisor.get('/api/admin/profitability');
    assert.equal(forbiddenProf.status, 403);
  });
});
