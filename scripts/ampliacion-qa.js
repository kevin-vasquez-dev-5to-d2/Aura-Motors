import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import {chromeLaunchOptions} from './browser-chrome.js';

if(!/^AuraMotorsQA_Ampliacion_[A-Za-z0-9_]+$/.test(process.env.DB_NAME||'')||process.env.DATABASE_URL)
  throw Error('Esta prueba requiere una copia local AuraMotorsQA_Ampliacion_.');
const {pool,one}=await import('../server/postgres/db.js');
const {createApp}=await import('../server/app.js');
const {runAutomation,processAutomations}=await import('../server/postgres/services/aura-automations.js');
const {reservationAdvisors}=await import('../server/postgres/services/reservation-advisor.js');
const suffix=randomUUID().slice(0,8),staff={};
const digest=v=>createHash('sha256').update(v).digest('hex');
let server,browser,origin;
const nowPlus=hours=>new Date(Date.now()+hours*3600000).toISOString();

async function session(role,id){
  const token=randomBytes(32).toString('hex');
  await pool.query(`INSERT INTO sesiones_usuario(usuario_id,access_token_hash,refresh_token_hash,expira_en)
    VALUES($1,$2,$3,now()+interval '2 hours')`,[id,digest(token),digest(randomBytes(32))]);
  staff[role]={id,token};
}
async function customer(role,advisor){
  const phone='809'+String(randomBytes(4).readUInt32BE()).slice(0,7).padEnd(7,'0');
  const row=await one(pool,`INSERT INTO usuarios(rol_id,nombre_completo,correo_electronico,telefono_whatsapp,password_hash,correo_verificado)
    SELECT id_rol,$1,$2,$3,crypt(gen_random_uuid()::text,gen_salt('bf')),true FROM roles WHERE codigo='CLIENTE_VIP' RETURNING id_usuario id`,
    ['QA Ampliación '+role+' '+suffix,role+'-'+suffix+'@example.invalid',phone]);
  if(advisor)await pool.query('INSERT INTO perfiles_crm(usuario_id,asesor_id) VALUES($1,$2)',[row.id,advisor]);
  await session(role,row.id);
}
async function request(role,url,method='GET',body,status=200){
  const response=await fetch(origin+'/api'+url,{method,headers:{'Content-Type':'application/json',
    ...(role?{Cookie:'aura_sid='+staff[role].token}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  assert.equal(response.status,status,method+' '+url+' · '+(response.status===status?'':await response.text()));
  return response;
}
const read=async(role,url,status=200)=>(await request(role,url,'GET',undefined,status)).json();
const send=async(role,url,body,status=201,method='POST')=>{
  const response=await request(role,url,method,body,status);
  return status===204?null:response.json();
};
const company='/admin/inteligencia-comercial',employee='/empleado/inteligencia-comercial';
const clientExp='/mi-aura/experiencia',staffExp='/empleado/experiencia',adminExp='/admin/experiencia';
const scores={rating:5,attention:5,responseTime:4,clarity:5,advisor:5,service:5,nps:9,comment:'Prueba aislada '+suffix};

try {
  const db=await one(pool,'SELECT current_database() name,inet_server_addr()::text address');
  assert.equal(db.name,process.env.DB_NAME);assert.match(db.address,/^127\.|^::1/);
  const candidates=(await pool.query(`SELECT u.id_usuario id,r.codigo FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id
    WHERE u.activo AND u.correo_verificado AND r.codigo IN ('ADMIN','ASESOR_CONCIERGE') ORDER BY u.created_at`)).rows;
  await session('admin',candidates.find(x=>x.codigo==='ADMIN').id);
  const advisors=candidates.filter(x=>x.codigo==='ASESOR_CONCIERGE');
  const localSite=(await one(pool,"SELECT id_sede id FROM sedes_ateliers WHERE codigo_sede='santo-domingo'")).id;
  const eligible=(await reservationAdvisors(pool,localSite)).find(user=>user.eligible);
  assert.ok(eligible,'Se requiere un asesor elegible en el atelier de prueba.');
  await session('advisor',eligible.id);
  await session('otherAdvisor',advisors.find(user=>user.id!==eligible.id).id);
  await customer('buyer',staff.advisor.id);
  await customer('outsider',staff.otherAdvisor.id);
  server=createApp().listen(0,'127.0.0.1');
  await once(server,'listening');
  origin='http://127.0.0.1:'+server.address().port;process.env.APP_URL=origin;
  const supplier=(await send('admin','/admin/suppliers',{name:'Proveedor ampliación QA '+suffix})).id;
  const unit=(await send('admin','/admin/vehicles',{brand:'Toyota',model:'Corolla',title:'Aura QA '+suffix,year:2025,
    vin:('AQB'+randomUUID().replaceAll('-','').toUpperCase()).slice(0,17),priceNumeric:2500000,
    category:'Nuevo',bodyType:'sedan',location:'santo-domingo',power:'150 CV',published:true,purchase:{supplierId:supplier,costRd:1150000}})).vehicle;
  const vehicle=unit.id;
  const site=(await one(pool,'SELECT sede_id FROM vehiculos WHERE id_vehiculo=$1',[vehicle])).sede_id;

  await request(null,company+'/leads','GET',undefined,401);
  await request('buyer',company+'/leads','GET',undefined,403);
  await request('advisor',employee+'/leads/'+staff.outsider.id,'GET',undefined,404);
  await request('otherAdvisor',employee+'/clientes/'+staff.buyer.id,'GET',undefined,404);
  assert.equal((await read('admin',company+'/leads/'+staff.buyer.id)).score,0);
  const inquiry={vehicle,location:'santo-domingo',comments:'Solicitud en QA '+suffix};
  await send('buyer','/public/inquiries',inquiry);
  await send('buyer','/public/inquiries',inquiry);
  const [a,b]=await Promise.all([send('buyer','/public/inquiries',{...inquiry,type:'COTIZACION'}),
    send('buyer','/public/inquiries',{...inquiry,type:'COTIZACION'})]);
  assert.equal(a.inquiry.id,b.inquiry.id);
  await pool.query('INSERT INTO favoritos_cliente(cliente_id,vehiculo_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[staff.buyer.id,vehicle]);
  const lead=await read('advisor',employee+'/leads/'+staff.buyer.id);
  assert.equal(lead.score,40);assert.equal(lead.level,'interesado');
  assert.equal(lead.events.filter(e=>e.kind==='informacion'&&e.applied).length,1);
  assert.equal(lead.events.filter(e=>e.kind==='cotizacion').length,1);
  const rules=await read('admin',company+'/leads');
  const policy={rules:rules.rules,thresholds:rules.thresholds,inactiveDays:rules.inactiveDays,
    inactivePenalty:rules.inactivePenalty,cancellationPenalty:rules.cancellationPenalty};
  try{
    await pool.query('UPDATE usuarios SET created_at=now()-interval \'3 days\' WHERE id_usuario=$1',[staff.buyer.id]);
    await pool.query('UPDATE solicitudes_contacto SET created_at=now()-interval \'3 days\' WHERE usuario_id=$1',[staff.buyer.id]);
    await pool.query('UPDATE favoritos_cliente SET creado_en=now()-interval \'3 days\' WHERE cliente_id=$1',[staff.buyer.id]);
    await send('admin',company+'/lead-rules',{...policy,inactiveDays:1},204,'PUT');
    const stale=await read('admin',company+'/leads/'+staff.buyer.id);
    assert.equal(stale.score,25);assert.equal(stale.level,'frio');
    assert.ok(stale.events.some(e=>e.kind==='inactividad'&&e.points===-15));
  }finally{await send('admin',company+'/lead-rules',policy,204,'PUT');}
  await send('advisor','/empleado/clients/'+staff.buyer.id+'/notes',{text:'Seguimiento de prueba '+suffix});
  const oneEvent=await read('advisor',employee+'/clientes/'+staff.buyer.id+'?limit=1');
  assert.equal(oneEvent.events.length,1);assert.ok(oneEvent.nextCursor);
  const next=await read('advisor',employee+'/clientes/'+staff.buyer.id+'?limit=1&cursor='+encodeURIComponent(oneEvent.nextCursor));
  assert.notEqual(oneEvent.events[0].id,next.events[0].id);
  assert.equal(oneEvent.profile.id,staff.buyer.id);
  console.log('Fase 1: puntuación, vigencia, repetición, clasificación, expediente paginado y permisos.');

  const quote=(await send('advisor','/cotizaciones',{cliente:staff.buyer.id,vehiculo:vehicle,moneda:'RD'})).id;
  await pool.query("UPDATE cotizaciones SET estado='Emitida',emitida_en=now(),vence_en=now()+interval '18 hours' WHERE id=$1",[quote]);
  const quoteExpired=(await send('advisor','/cotizaciones',{cliente:staff.buyer.id,vehiculo:vehicle,moneda:'RD'})).id;
  await pool.query("UPDATE cotizaciones SET estado='Emitida',emitida_en=now()-interval '2 days',vence_en=now()-interval '1 hour' WHERE id=$1",[quoteExpired]);
  const rulesBefore=(await read('admin','/admin/automations')).rules.find(r=>r.key==='quote_due');
  const run='/admin/automations/quote_due';
  await send('admin',run,{enabled:false},204,'PATCH');
  await send('admin',run+'/run',{},409);
  await send('admin',run,{enabled:true,windowHours:48},204,'PATCH');
  try{
    await Promise.all([processAutomations(),processAutomations()]);
    await runAutomation('quote_due',staff.admin.id);
    await runAutomation('quote_expired',staff.admin.id);
    const events=await one(pool,`SELECT count(*)::int n FROM aura_automatizacion_efectos WHERE regla='quote_due' AND evento LIKE $1`,[quote+':%']);
    assert.equal(events.n,1);
    assert.equal((await one(pool,"SELECT count(*)::int n FROM notificaciones WHERE entidad_id=$1 AND titulo='Cotización próxima a vencer'",[quote])).n,1);
    assert.equal((await one(pool,"SELECT estado FROM cotizaciones WHERE id=$1",[quoteExpired])).estado,'Vencida');
    assert.ok((await read('advisor','/empleado/notifications')).items.some(n=>n.entityId===quote));
  }finally{await send('admin',run,{enabled:rulesBefore.enabled,windowHours:rulesBefore.windowHours},204,'PATCH');}
  const inventoryBefore=(await read('admin','/admin/automations')).rules.find(r=>r.key==='inventory');
  const savedQuery=pg.Client.prototype.query;
  try{
    pg.Client.prototype.query=function(sql,...args){
      if(typeof sql==='string'&&sql.includes("'inventory' AND d.evento=v.id_vehiculo"))
        throw Object.assign(Error('Fallo controlado de prueba aislada'),{code:'XX999'});
      return savedQuery.call(this,sql,...args);
    };
    for(let attempt=0;attempt<3;attempt++){
      const result=await runAutomation('inventory',staff.admin.id);
      assert.equal(result.error,'XX999');
    }
    assert.equal(await runAutomation('inventory',staff.admin.id),null);
    const after=(await read('admin','/admin/automations')).rules.find(r=>r.key==='inventory');
    assert.equal(after.enabled,false);assert.equal(after.lastError,'XX999');
  }finally{
    pg.Client.prototype.query=savedQuery;
    await send('admin','/admin/automations/inventory',{enabled:inventoryBefore.enabled,windowHours:inventoryBefore.windowHours},204,'PATCH');
  }
  console.log('Fase 2: activación, concurrencia, alertas únicas, expiración y reintentos tras fallo controlado.');

  const appointment=(await one(pool,`INSERT INTO reservas_citas(codigo_reserva,usuario_id,vehiculo_id,sede_id,asesor_id,
    tipo_cita,fecha_hora_cita,estado) VALUES($1,$2,$3,$4,$5,'VISITA_PRIVADA',$6,'COMPLETADA') RETURNING id_reserva id`,
    ['QA-CITA-'+suffix,staff.buyer.id,vehicle,site,staff.advisor.id,nowPlus(-2)])).id;
  await Promise.all([runAutomation('experience',staff.admin.id),runAutomation('experience',staff.admin.id)]);
  const survey=(await one(pool,'SELECT id FROM aura_encuestas WHERE cita_id=$1',[appointment])).id;
  assert.equal((await one(pool,'SELECT count(*)::int n FROM aura_encuestas WHERE cita_id=$1',[appointment])).n,1);
  await send('outsider',clientExp+'/encuestas/'+survey+'/responder',scores,404);
  await send('buyer',clientExp+'/encuestas/'+survey+'/responder',{...scores,nps:11},400);
  await send('buyer',clientExp+'/encuestas/'+survey+'/responder',scores,204);
  await send('buyer',clientExp+'/encuestas/'+survey+'/responder',scores,409);
  const desc='Seguimiento solicitado en la prueba aislada '+suffix;
  const complaint={type:'Queja',category:'Atención',description:desc,operationKind:'cita',operationId:appointment};
  await send('outsider',clientExp+'/reclamaciones',complaint,404);
  const c=await send('buyer',clientExp+'/reclamaciones',complaint);
  assert.equal((await send('buyer',clientExp+'/reclamaciones',complaint)).id,c.id);
  const claimPath='/reclamaciones/'+c.id;
  await send('advisor',staffExp+claimPath,{status:'En revisión'},404,'PATCH');
  await send('admin',adminExp+claimPath,{status:'En revisión',advisorId:staff.advisor.id,priority:'Alta'},204,'PATCH');
  await send('otherAdvisor',staffExp+claimPath,{status:'En gestión'},404,'PATCH');
  await send('advisor',staffExp+claimPath,{status:'En gestión',response:'Tu caso se encuentra en revisión.'},204,'PATCH');
  await send('advisor',staffExp+claimPath,{status:'Resuelta'},409,'PATCH');
  await send('advisor',staffExp+claimPath,{status:'Resuelta',resolution:'Se verificó y resolvió la solicitud.'},204,'PATCH');
  const resolved=(await read('buyer',clientExp)).claims.find(x=>x.id===c.id);
  assert.equal(resolved.status,'Resuelta');
  assert.equal(resolved.history.length,4);
  assert.ok((await read('buyer','/mi-aura/conversaciones')).experienceUpdates.some(e=>e.id===c.id&&e.resolution));
  assert.ok(!(await read('outsider','/mi-aura/conversaciones')).experienceUpdates.some(e=>e.id===c.id));
  const experience=(await read('admin',adminExp)).summary;
  const nps=await one(pool,`SELECT round(100.0*(count(*) FILTER(WHERE nps>=9)-count(*) FILTER(WHERE nps<=6))/nullif(count(nps),0),1)::float nps
    FROM aura_encuesta_respuestas`);
  assert.equal(experience.nps,nps.nps);assert.ok(experience.npsResponses>=1);
  assert.ok((await read('advisor',employee+'/clientes/'+staff.buyer.id)).events.some(e=>e.kind==='satisfaction'));
  console.log('Fase 3: encuesta única, acceso por titular, NPS, asignación, respuesta, resolución y Customer 360.');

  const intelligence=await read('admin',company+'/company?days=90&site='+site);
  assert.ok(intelligence.inventory.some(v=>v.id===vehicle));
  assert.ok(intelligence.conversion.total>=intelligence.conversion.won);
  assert.ok(intelligence.demand.length);
  const key='experiencia_satisfaccion';
  const report='/admin/reports/center';
  const data=await read('admin',report+'?report='+key);
  assert.ok(data.rows.some(r=>r.id===survey&&r.nps===9));
  await request('advisor','/empleado/reports/center?report='+key,'GET',undefined,403);
  assert.ok((await read('advisor','/empleado/reports/center?report=inteligencia_citas')).rows.some(r=>r.id===appointment));
  for(const format of ['csv','xlsx','pdf']){
    const response=await request('admin',report+'/export/'+format+'?report='+key);
    const file=Buffer.from(await response.arrayBuffer());
    assert.ok(file.length>100);
    if(format==='pdf')assert.equal(file.subarray(0,5).toString(),'%PDF-');
    if(format==='xlsx')assert.equal(file.subarray(0,2).toString(),'PK');
    if(format==='csv')assert.match(file.toString(),/Satisfacci/);
  }
  console.log('Fase 4: filtros, datos de PostgreSQL, reportes con permisos y exportaciones PDF/XLSX/CSV.');

  if(process.env.AURA_REPORT_BROWSER_MODULE){
    const require=createRequire(path.resolve(process.env.AURA_REPORT_BROWSER_MODULE));
    const {chromium}=require('playwright-core');
    const tailwind=process.env.AURA_REPORT_TAILWIND?await readFile(process.env.AURA_REPORT_TAILWIND):null;
    browser=await chromium.launch(chromeLaunchOptions());
    const chrome=await (await browser.newBrowserCDPSession()).send('Browser.getVersion');assert.match(chrome.product,/Chrome\//);
    const errors=[];
    async function page(role,width){
      const context=await browser.newContext({viewport:{width,height:920},reducedMotion:'reduce'});
      await context.addCookies([{name:'aura_sid',value:staff[role].token,url:origin,httpOnly:true}]);
      if(tailwind)await context.route('https://cdn.tailwindcss.com/**',route=>route.fulfill({body:tailwind,contentType:'application/javascript'}));
      const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
      page.on('response',r=>{if(r.url().startsWith(origin+'/api/')&&r.status()>=500)errors.push(r.status()+' '+r.url());});
      return page;
    }
    const customerPage=await page('buyer',390);
    await customerPage.goto(origin+'/mi-aura.html?tab=experiencia',{waitUntil:'domcontentloaded'});
    await customerPage.getByRole('heading',{name:'Quejas y sugerencias'}).waitFor();
    const otherAppointment=await one(pool,`INSERT INTO reservas_citas(codigo_reserva,usuario_id,vehiculo_id,sede_id,asesor_id,
      tipo_cita,fecha_hora_cita,estado) VALUES($1,$2,$3,$4,$5,'SEGUIMIENTO',$6,'COMPLETADA') RETURNING id_reserva id`,
      ['QA-CHROME-'+suffix,staff.buyer.id,vehicle,site,staff.advisor.id,nowPlus(-4)]);
    await runAutomation('experience',staff.admin.id);
    const uiSurvey=await one(pool,'SELECT id FROM aura_encuestas WHERE cita_id=$1',[otherAppointment.id]);
    await customerPage.reload({waitUntil:'domcontentloaded'});
    await customerPage.getByText('Cita · QA-CHROME-'+suffix+' · Pendiente',{exact:true}).click();
    const questionnaire=customerPage.locator('form[data-exp-survey="'+uiSurvey.id+'"]');
    await questionnaire.locator('[name="rating"][value="5"]').check();
    for(const metric of ['attention','responseTime','clarity','advisor','service'])await questionnaire.locator('[name='+metric+']').selectOption('5');
    await questionnaire.locator('[name=nps]').selectOption('10');
    await questionnaire.getByRole('button',{name:'Enviar evaluación'}).click();
    await customerPage.getByText('Cita · QA-CHROME-'+suffix+' · Respondida',{exact:true}).waitFor();
    await customerPage.getByText('Queja · Atención · Resuelta',{exact:true}).click();
    await customerPage.getByText('Se verificó y resolvió la solicitud.').waitFor();
    assert.equal(await customerPage.evaluate(()=>document.documentElement.scrollWidth),390);
    await customerPage.locator('#exp-new-claim [name=description]').fill('Sugerencia desde Google Chrome QA '+suffix);
    await customerPage.locator('#exp-new-claim [name=type]').selectOption('Sugerencia');
    await customerPage.getByRole('button',{name:'Registrar solicitud'}).click();
    await customerPage.getByText('Sugerencia · Atención · Recibida',{exact:true}).waitFor();
    const advisorPage=await page('advisor',1440);
    await advisorPage.goto(origin+'/empleado.html#cotizaciones',{waitUntil:'domcontentloaded'});
    await advisorPage.locator('[data-qm-tab="experience"]').click();
    await advisorPage.locator('#claim-'+c.id+' summary').getByText(/Atención.+Resuelta/).waitFor();
    const adminPage=await page('admin',1440);
    await adminPage.goto(origin+'/admin.html',{waitUntil:'domcontentloaded'});
    await adminPage.locator('summary').getByText('Aura Intelligence',{exact:true}).click();
    await adminPage.getByText('Indicadores actualizados.',{exact:true}).waitFor();
    await adminPage.locator('[data-module="posventa"]').click();
    await adminPage.locator('summary').getByText('Aura Experience',{exact:true}).click();
    await adminPage.getByText('Reclamaciones y sugerencias',{exact:true}).waitFor();
    if(process.env.AURA_AMPLIACION_QA_OUTPUT){
      const output=process.env.AURA_AMPLIACION_QA_OUTPUT;
      await customerPage.screenshot({path:path.join(output,'aura-experience-mi-aura-chrome.png')});
      await adminPage.screenshot({path:path.join(output,'aura-experience-admin-chrome.png')});
    }
    assert.deepEqual(errors,[]);
    console.log(chrome.product+': experiencia móvil, encuesta, reclamación, panel asesor, indicadores y administración.');
  }

  const purchase=(await send('buyer','/public/reservations',{vehicleId:vehicle,type:'RESERVA_COMPRA',scheduledAt:nowPlus(24)})).reservation;
  const op=await one(pool,'SELECT id,asesor_id FROM oportunidades_comerciales WHERE reserva_id=$1',[purchase.id]);
  assert.equal(op.asesor_id,staff.advisor.id);
  const financing=await send('advisor','/empleado/financing/simulate',{clientId:staff.buyer.id,vehicleId:vehicle,opportunityId:op.id,
    months:48,downPayment:500000},200);
  assert.equal(financing.quoteRd.vehiclePrice,2500000);
  const {sale}=await send('advisor','/empleado/sales',{clientId:staff.buyer.id,vehicleId:vehicle,opportunityId:op.id,
    salePrice:2500000,paymentMethod:'Transferencia Corporativa'});
  assert.ok(await one(pool,'SELECT 1 FROM rewards_ledger WHERE event_key=$1',['sale:'+sale.id]));
  assert.equal((await one(pool,'SELECT etapa FROM oportunidades_comerciales WHERE id=$1',[op.id])).etapa,8);
  const policyRecord=await send('admin','/admin/rentabilidad/politicas',{nombre:'Comisión autorizada QA '+suffix,tipo:'Fija',tarifa:1000});
  const commission=await send('admin','/admin/rentabilidad/comisiones',{politica:policyRecord.id,vehiculo:vehicle});
  assert.equal((await one(pool,'SELECT importe_rd::int amount FROM comisiones_ventas WHERE id=$1',[commission.id])).amount,1000);
  await send('admin','/admin/rentabilidad/comisiones',{politica:policyRecord.id,vehiculo:vehicle},409);
  for(const etapa of ['Documentación','Preparación','Entrega programada','Entregado'])
    await send('admin','/mi-aura/entregas/'+sale.id,{etapa,observacion:'Entrega verificada en QA '+suffix,cita:nowPlus(48)});
  const service=await send('admin','/atencion/clientes/'+staff.buyer.id+'/servicios',{venta:sale.id,tipo:'Mantenimiento',solicitud:'Servicio QA '+suffix});
  await send('admin','/atencion/clientes/'+staff.buyer.id+'/servicios/'+service.id,{estado:'Completado',respuesta:'Finalizado en la copia de QA.'},200,'PATCH');
  await runAutomation('experience',staff.admin.id);
  assert.ok(await one(pool,'SELECT 1 FROM aura_encuestas WHERE entrega_venta_id=$1',[sale.id]));
  assert.ok(await one(pool,'SELECT 1 FROM aura_encuestas WHERE servicio_id=$1',[service.id]));
  assert.ok((await read('admin',company+'/clientes/'+staff.buyer.id)).events.some(e=>e.kind==='sale'));
  console.log('Fase 5: reserva, financiamiento, venta, Rewards, comisión única, entrega y posventa en el flujo real.');
}finally{
  if(browser)await browser.close();
  if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  const sessions=Object.values(staff).map(account=>digest(account.token));
  if(sessions.length)await pool.query('UPDATE sesiones_usuario SET revocada=true WHERE access_token_hash=ANY($1::text[])',[sessions]);
  await pool.end();
}
