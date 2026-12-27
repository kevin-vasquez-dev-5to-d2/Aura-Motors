import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';

if (!/^AuraMotorsQA_[A-Za-z0-9_]+$/.test(process.env.DB_NAME || '') || process.env.DATABASE_URL ||
  !['localhost','127.0.0.1','::1'].includes(process.env.DB_HOST || 'localhost')) {
  throw new Error('DB_NAME debe apuntar a una copia QA de PostgreSQL local.');
}
const { createApp } = await import('../server/app.js');
const { pool } = await import('../server/postgres/db.js');
const { userById } = await import('../server/postgres/middleware/auth.js');
const { expireDueReservations } = await import('../server/postgres/services/reservations.js');
const one=async(sql,args)=>(await pool.query(sql,args)).rows[0];
let listener;
try {
  const identity=await one('SELECT current_database() AS name,inet_server_addr()::text AS address');
  assert.equal(identity.name,process.env.DB_NAME);
  assert.match(identity.address,/^(127\.|::1)/);
  const {rows:accounts}=await pool.query("SELECT DISTINCT ON (r.codigo) r.codigo,u.id_usuario AS id FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id WHERE u.activo AND u.correo_verificado AND NOT u.contacto_crm AND r.codigo IN ('ADMIN','ASESOR_CONCIERGE','CLIENTE_VIP') ORDER BY r.codigo,u.created_at");
  const users=Object.fromEntries(accounts.map(account=>[account.codigo,account.id]));
  assert.ok(users.ADMIN&&users.ASESOR_CONCIERGE&&users.CLIENTE_VIP,'La copia QA requiere los tres roles.');
  const principals=new Map(await Promise.all(Object.entries({asesor:users.ASESOR_CONCIERGE,cliente:users.CLIENTE_VIP,admin:users.ADMIN})
    .map(async ([label,id])=>[label,await userById(pool,id)])));
  const http=express();
  http.use((req,res,next)=>{req.user=principals.get(req.get('x-aura-qa-role'));next();});
  http.use(createApp());
  listener=await new Promise(resolve=>{const s=http.listen(0,'127.0.0.1',()=>resolve(s));});
  const base='http://127.0.0.1:'+listener.address().port+'/api';
  async function request(label,role,method,path,body,status) {
    const r=await fetch(base+path,{method,headers:{'x-aura-qa-role':role,'content-type':'application/json'},body:body?JSON.stringify(body):undefined});
    const raw=await r.text();
    const v=r.headers.get('content-type')?.includes('application/json')?JSON.parse(raw):raw;
    assert.equal(r.status,status,label+' '+(v?.error||''));
    console.log('OK',label,r.status);
    return v;
  }
  const suffix=randomUUID().slice(0,8);
  const priceRd=2500000;
  const {vehicle:initial}=await request('Registrar unidad para la prueba de descuentos','admin','POST','/admin/vehicles',{
    brand:'Aura QA',model:'Comercial',sku:'QA-COM-'+suffix,year:2025,priceNumeric:priceRd,
    category:'Nuevo',bodyType:'sedan',location:'santo-domingo',power:'150 CV',published:true
  },201);
  assert.equal((await one('SELECT count(*)::int AS total FROM vw_promociones_aplicables WHERE vehiculo_id=$1',[initial.id])).total,0);
  const opportunity=await request('Preparar oportunidad de prueba','asesor','POST','/oportunidades',{
    cliente_id:users.CLIENTE_VIP,vehiculo_id:initial.id,origen:'Directa',presupuesto_rd:priceRd,
    valor_rd:priceRd,probabilidad:50,prioridad:'Normal',siguiente_accion:'Cotización QA'
  },201);
  const discount=1000;
  const authorization=await request('Solicitar descuento de prueba','asesor','POST','/autorizaciones',{
    oportunidad_id:opportunity.id,tipo:'Descuento',valor_original:0,valor_solicitado:discount,justificacion:'Descuento aislado QA'
  },201);
  await request('Aprobar descuento de prueba','admin','PATCH','/autorizaciones/'+authorization.id,{estado:'Aprobada',nota:'Aprobación QA'},204);
  const op={id:opportunity.id,cliente_id:users.CLIENTE_VIP,asesor_id:users.ASESOR_CONCIERGE,
    vehiculo_id:initial.id,precio:priceRd,descuento:discount,approval:authorization.id};
  const draft={cliente:op.cliente_id,vehiculo:op.vehiculo_id,moneda:'RD',condiciones:'Prueba aislada'};
  const q='/cotizaciones',f='/empleado/financing/simulate',s='/empleado/sales';
  await request('Emisión directa con autorización','asesor','POST',q+'/emision-directa',{...draft,autorizacion:op.approval},409);
  await request('Cliente sin permiso para crear borrador','cliente','POST',q,draft,403);
  await request('Descuento sin autorización','asesor','POST',q,{...draft,descuento:Number(op.descuento)},403);
  const {id}=await request('Crear borrador vinculado','asesor','POST',q,{...draft,oportunidad:op.id},201);
  assert.equal((await one('SELECT cotizacion_id FROM oportunidades_comerciales WHERE id=$1',[op.id])).cotizacion_id,id);
  const path=q+'/'+id;
  await request('Editar borrador','asesor','PUT',path,{...draft,condiciones:'Prueba QA revisada'},204);
  await request('Segundo borrador para la misma oportunidad','asesor','POST',q,{...draft,oportunidad:op.id},409);
  const other=await request('Borrador independiente','asesor','POST',q,draft,201);
  await request('Autorización incompatible con otro borrador','asesor','POST',q+'/'+other.id+'/autorizacion',{autorizacion:op.approval},404);
  const adminDraft=await request('Borrador administrador','admin','POST',q,draft,201);
  const approval=await request('Solicitud contextual','admin','POST','/autorizaciones',
    {cotizacion_id:adminDraft.id,tipo:'Descuento',valor_original:0,valor_solicitado:1000,justificacion:'Segregación en QA'},201);
  await request('Impedir autoaprobación','admin','PATCH','/autorizaciones/'+approval.id,{estado:'Aprobada',nota:'Caso QA'},403);
  const priceApproval=await request('Solicitar precio especial','asesor','POST','/autorizaciones',{
    cotizacion_id:other.id,tipo:'Precio',valor_original:0,valor_solicitado:Number(op.precio)-10000,justificacion:'Caso de precio especial en QA'
  },201);
  await request('Aprobar precio especial en administración','admin','PATCH','/autorizaciones/'+priceApproval.id,{estado:'Aprobada',nota:'Validación de QA'},204);
  await request('Aplicar precio especial','asesor','POST',q+'/'+other.id+'/autorizacion',{autorizacion:priceApproval.id},204);
  assert.equal((await request('Consultar precio especial','asesor','GET',q+'/'+other.id,null,200)).datos.total,Number(op.precio)-10000);
  await request('Aplicar autorización de descuento','asesor','POST',path+'/autorizacion',{autorizacion:op.approval},204);
  const record=await request('Consultar desglose','asesor','GET',path,null,200);
  assert.equal(record.datos.descuento,Number(op.descuento));
  assert.equal(record.datos.total,Number(op.precio)-Number(op.descuento));
  await request('Emitir cotización','asesor','POST',path+'/acciones',{accion:'emitir'},204);
  const pdf=await request('Generar PDF comercial','asesor','GET',path+'/pdf',null,200);
  assert.ok(pdf.startsWith('%PDF-'));
  const sale={clientId:op.cliente_id,vehicleId:op.vehiculo_id,opportunityId:op.id,salePrice:record.datos.total,paymentMethod:'Financiamiento Bancario'};
  await request('Rechazar cierre sin aceptación','asesor','POST',s,sale,409);
  await request('Aceptar desde Mi Aura','cliente','POST',path+'/acciones',{accion:'aceptar'},204);
  const fin={vehicleId:op.vehiculo_id,clientId:op.cliente_id,opportunityId:op.id,months:48,downPaymentPct:20};
  const price=await request('Calcular sobre precio negociado','asesor','POST',f,fin,200);
  assert.equal(price.quoteRd.vehiclePrice,record.datos.total);
  assert.equal(price.quoteRd.downPayment,record.datos.total*.2);
  assert.equal(price.quoteRd.loanAmount,record.datos.total*.8);
  await request('Precio manipulado','asesor','POST',f,{...fin,save:true,vehiclePrice:1},409);
  await request('Tasa desactualizada','asesor','POST',f,{...fin,save:true,annualRatePct:0},409);
  await request('Plazo inexistente','asesor','POST',f,{...fin,months:1},400);
  await request('Entrada inválida','asesor','POST',f,{...fin,downPaymentPct:99},400);
  const saved=await request('Guardar expediente','asesor','POST',f,{...fin,save:true,vehiclePrice:price.quoteRd.vehiclePrice,annualRatePct:price.quoteRd.annualRatePct},201);
  const stored=await one('SELECT precio_snapshot_rd,entrada_inicial_rd FROM simulaciones_financiamiento WHERE id_simulacion=$1 AND oportunidad_id=$2',[saved.simulation.id,op.id]);
  assert.equal(Number(stored.precio_snapshot_rd),price.quoteRd.vehiclePrice);
  assert.equal(Number(stored.entrada_inicial_rd),price.quoteRd.downPayment);
  await request('Sin aprobación bancaria','asesor','POST',s,sale,409);
  await request('Administración también exige aprobación','admin','POST','/admin/sales',sale,409);
  await request('Rechazar aprobación sin banco','admin','PATCH','/admin/financing/'+saved.simulation.id,{status:'Aprobado por Banco',bankPartner:''},400);
  await request('Aprobación bancaria aislada','asesor','PATCH','/empleado/financing/'+saved.simulation.id,
    {status:'Aprobado por Banco',bankPartner:'Banco de pruebas QA'},200);
  const result=await request('Cierre financiado desde administración','admin','POST','/admin/sales',sale,201);
  const storedSale=await one('SELECT financiamiento_id,asesor_id FROM ventas WHERE id_venta=$1',[result.sale.id]);
  assert.equal(storedSale.financiamiento_id,saved.simulation.id);
  assert.equal(storedSale.asesor_id,op.asesor_id);
  await request('Bloquear edición del crédito ya utilizado','admin','PATCH','/admin/financing/'+saved.simulation.id,{status:'Rechazado'},409);
  await request('Impedir doble venta','asesor','POST',s,sale,409);
  const persisted=await one('SELECT v.estado_inventario,o.etapa,o.venta_id,q.estado FROM oportunidades_comerciales o JOIN vehiculos v ON v.id_vehiculo=o.vehiculo_id JOIN cotizaciones q ON q.id=o.cotizacion_id WHERE o.id=$1',[op.id]);
  assert.equal(persisted.estado_inventario,'VENDIDO');
  assert.equal(persisted.etapa,8);
  assert.equal(persisted.venta_id,result.sale.id);
  assert.equal(persisted.estado,'Convertida');
  const garage=await request('Mi Garaje refleja la compra','cliente','GET','/mi-aura/garage',null,200);
  assert.ok(garage.garage.some(v=>v.vehicleId===op.vehiculo_id));
  await request('Registrar etapa de entrega','admin','POST','/mi-aura/entregas/'+result.sale.id,{etapa:'Documentación',observacion:'Documento preparado en QA'},201);
  const delivery=await request('Cliente ve la etapa de entrega','cliente','GET','/mi-aura/entregas/'+result.sale.id,null,200);
  assert.equal(delivery.etapaActual,'Documentación');
  const unit=await one("SELECT id_vehiculo id,precio_rd,sede_id FROM vehiculos v WHERE publicado AND estado_inventario='DISPONIBLE' AND NOT EXISTS(SELECT 1 FROM oportunidades_comerciales o WHERE o.vehiculo_id=v.id_vehiculo) ORDER BY v.id_vehiculo LIMIT 1");
  assert.ok(unit,'Hace falta otra unidad disponible en la copia QA.');
  const cashOpportunity=await request('Crear oportunidad de contado','asesor','POST','/oportunidades',{
    cliente_id:op.cliente_id,vehiculo_id:unit.id,origen:'Directa',presupuesto_rd:Number(unit.precio_rd),valor_rd:Number(unit.precio_rd),
    probabilidad:50,prioridad:'Normal',siguiente_accion:'Cierre de contado QA'
  },201);
  const cashParams=new URLSearchParams({clientId:op.cliente_id,vehicleId:unit.id});
  const candidates=await request('Consultar expediente de cierre en administración','admin','GET','/admin/sale-opportunities?'+cashParams,null,200);
  const cash={clientId:op.cliente_id,vehicleId:unit.id,opportunityId:cashOpportunity.id,salePrice:candidates.commercialPriceRd,paymentMethod:'Transferencia Corporativa'};
  await request('Rechazar precio alterado de contado','asesor','POST',s,{...cash,salePrice:cash.salePrice+100},409);
  const sold=await request('Cerrar al contado','asesor','POST',s,cash,201);
  assert.equal((await one('SELECT financiamiento_id FROM ventas WHERE id_venta=$1',[sold.sale.id])).financiamiento_id,null);
  const fix='/admin/rentabilidad';
  const firstPolicy=await request('Política de comisión QA','admin','POST',fix+'/politicas',{nombre:'Política fija de pruebas QA '+suffix,tipo:'Fija',tarifa:1000},201);
  const secondPolicy=await request('Segunda política de prueba','admin','POST',fix+'/politicas',{nombre:'Política porcentual de pruebas QA '+suffix,tipo:'Porcentaje venta',tarifa:2},201);
  await request('Registrar comisión','admin','POST',fix+'/comisiones',{vehiculo:unit.id,politica:firstPolicy.id},201);
  await request('Bloquear segunda comisión activa','admin','POST',fix+'/comisiones',{vehiculo:unit.id,politica:secondPolicy.id},409);
  const nextUnit=await one("SELECT id_vehiculo id,sede_id FROM vehiculos WHERE publicado AND estado_inventario='DISPONIBLE' ORDER BY id_vehiculo LIMIT 1");
  const expired=await one("INSERT INTO reservas_citas(codigo_reserva,usuario_id,vehiculo_id,sede_id,asesor_id,tipo_cita,fecha_hora_cita,estado,expira_en) VALUES($5,$1,$2,$3,$4,'RESERVA_COMPRA',now()-interval '4 days','CONFIRMADA',now()-interval '1 hour') RETURNING id_reserva",
    [op.cliente_id,nextUnit.id,nextUnit.sede_id,op.asesor_id,'RES-QA-'+suffix]);
  assert.ok(await expireDueReservations()>=1);
  const expiredState=await one('SELECT r.estado,v.estado_inventario FROM reservas_citas r JOIN vehiculos v ON v.id_vehiculo=r.vehiculo_id WHERE r.id_reserva=$1',[expired.id_reserva]);
  assert.equal(expiredState.estado,'EXPIRADA');
  assert.equal(expiredState.estado_inventario,'DISPONIBLE');
  console.log('OK Expiración liberó la unidad');
  console.log('Resultado financiero',JSON.stringify(price.quoteRd));
} finally {
  if(listener)await new Promise(resolve=>listener.close(resolve));
  await pool.end();
}
