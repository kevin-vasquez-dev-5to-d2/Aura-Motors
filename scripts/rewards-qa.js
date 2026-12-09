import assert from 'node:assert/strict';
import { chromeLaunchOptions } from './browser-chrome.js';
import { once } from 'node:events';
import { createHash,randomBytes,randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

if(!/^AuraMotorsQA_Rewards_[A-Za-z0-9_]+$/.test(process.env.DB_NAME||'')||process.env.DATABASE_URL)
  throw new Error('Usa una copia local aislada con prefijo AuraMotorsQA_Rewards_.');
const {pool,one,tx}=await import('../server/postgres/db.js');
const {createApp}=await import('../server/app.js');
const {accrueSale,credit,processRewards,registerReferral}=await import('../server/postgres/services/rewards.js');
const readers={};
const digest=value=>createHash('sha256').update(value).digest('hex');
let server,browser,origin;
const suffix=randomUUID().slice(0,8);
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santo_Domingo'}).format(new Date());
const vin=()=>('AQR'+randomUUID().replaceAll('-','').toUpperCase()).slice(0,17);
const nowPlus=days=>new Date(Date.now()+days*86400000).toISOString();
const root='/admin/rewards',portal='/mi-aura/rewards';
const rows=async(sql,args)=> (await pool.query(sql,args)).rows;
const report='/admin/reports/center';
const apiBase=()=>origin+'/api';
async function listen(){
  server=createApp().listen(0,'127.0.0.1');
  await once(server,'listening');
  origin='http://127.0.0.1:'+server.address().port;
  process.env.APP_URL=origin;
}
async function session(key,user){
  const token=randomBytes(32).toString('hex');
  await pool.query(`INSERT INTO sesiones_usuario(usuario_id,access_token_hash,refresh_token_hash,expira_en)
    VALUES($1,$2,$3,now()+interval '2 hours')`,[user,digest(token),digest(randomBytes(32))]);
  readers[key]={user,token};
}
async function request(role,url,{method='GET',body,status=200}={}){
  const response=await fetch(apiBase()+url,{method,headers:{'Content-Type':'application/json',
    ...(role?{Cookie:'aura_sid='+readers[role].token}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  if(response.status!==status)throw new Error(method+' '+url+' devolvió '+response.status+' · '+await response.text());
  return response;
}
const get=async(role,url)=>(await request(role,url)).json();
const write=(role,url,body,status=201,method='POST')=>request(role,url,{method,body,status});
const json=async(...args)=>(await write(...args)).json();
const balance=async(role)=>Number((await get(role,portal)).member.available);
async function createCustomer(label,advisor=null){
  const row=await one(pool,`INSERT INTO usuarios(rol_id,nombre_completo,correo_electronico,telefono_whatsapp,password_hash,correo_verificado)
    SELECT id_rol,$1,$2,$3,crypt(gen_random_uuid()::text,gen_salt('bf')),true FROM roles WHERE codigo='CLIENTE_VIP' RETURNING id_usuario`,
    ['Rewards QA '+label,label+'-'+suffix+'@example.invalid','809'+String(randomBytes(4).readUInt32BE()).slice(0,7).padEnd(7,'0')]);
  await session(label,row.id_usuario);
  if(advisor)await pool.query('INSERT INTO perfiles_crm(usuario_id,asesor_id) VALUES($1,$2)',[row.id_usuario,advisor]);
  return row.id_usuario;
}
async function inventory(supplier,label,acquisition=1150000){
  return (await json('admin','/admin/vehicles',{brand:'Toyota',model:'Corolla',title:'Rewards QA '+label+' '+suffix,year:2025,
    vin:vin(),priceNumeric:2500000,category:'Nuevo',bodyType:'sedan',location:'santo-domingo',power:'150 CV',
    published:true,purchase:{supplierId:supplier,costRd:acquisition}})).vehicle.id;
}
async function opportunity(customer,vehicle){
  return json('staff','/oportunidades',{cliente_id:customer,vehiculo_id:vehicle,origen:'Directa',presupuesto_rd:2500000,
    valor_rd:2500000,probabilidad:50,prioridad:'Normal',siguiente_accion:'Cierre aislado Rewards QA'});
}
function sell(customer,vehicle,opp,price=2500000){
  return json('staff','/empleado/sales',{clientId:customer,vehicleId:vehicle,opportunityId:opp,
    salePrice:price,paymentMethod:'Transferencia Corporativa'});
}
const offer=(name,extra={})=>({name:name+' '+suffix,description:'Beneficio registrado en la copia aislada de QA.',
  category:'Atención',points:100,min_level:1,starts_at:nowPlus(-1),ends_at:nowPlus(25),active:true,per_customer:2,...extra});
const ask=(role,reward,vehicle=null,key=randomUUID(),status=201)=>json(role,portal+'/redemptions',
  {reward_id:reward,vehicle_id:vehicle,request_key:key},status);
const action=(role,quote,accion,status=204)=>write(role,'/cotizaciones/'+quote+'/acciones',{accion},status);

try {
  const db=await one(pool,'SELECT current_database() name,inet_server_addr()::text address');
  assert.equal(db.name,process.env.DB_NAME);
  assert.match(db.address,/^(127\.|::1)/);
  for(const [key,role] of [['admin','ADMIN'],['staff','ASESOR_CONCIERGE']]){
    const user=await one(pool,`SELECT u.id_usuario id FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id
      WHERE r.codigo=$1 AND u.activo AND u.correo_verificado LIMIT 1`,[role]);
    await session(key,user.id);
  }
  const buyer=await createCustomer('buyer',readers.staff.user);
  const outsider=await createCustomer('outsider');
  const referrer=await createCustomer('referrer');
  await listen();
  await request(null,portal,{status:401});
  await request('buyer',root,{status:403});
  await request('staff','/empleado/rewards/'+outsider,{status:404});
  await request('staff',root,{status:403});
  for(const role of ['buyer','referrer','outsider'])await write(role,portal+'/enroll',{},200);
  assert.equal((await get('buyer',portal)).member.level_id,1);
  const referral=(await get('referrer',portal)).member.referral_code;
  await tx(db=>registerReferral(db,buyer,referral));
  await tx(db=>registerReferral(db,referrer,referral));
  assert.equal((await get('referrer',portal)).referrals.total,1);
  const supplier=(await json('admin','/admin/suppliers',{name:'Proveedor Rewards QA '+suffix})).id;
  const first=await inventory(supplier,'Primera unidad');
  const start=await opportunity(buyer,first);
  assert.equal(await balance('buyer'),0);
  const completed=(await sell(buyer,first,start.id)).sale;
  assert.equal(await balance('buyer'),2500);
  assert.equal((await get('buyer',portal)).member.level_id,3);
  assert.equal(await balance('referrer'),500);
  assert.equal((await get('referrer',portal)).referrals.converted,1);
  await tx(db=>accrueSale(db,completed.id));
  assert.equal(await balance('buyer'),2500);
  assert.equal(await balance('referrer'),500);
  console.log('Inscripción, venta, ascenso, referido, idempotencia y permisos verificados.');

  const service=(await json('admin','/atencion/clientes/'+buyer+'/servicios',{venta:completed.id,tipo:'Mantenimiento',solicitud:'Mantenimiento QA'})).id;
  await write('admin','/atencion/clientes/'+buyer+'/servicios/'+service,{estado:'Completado',respuesta:'Prestación verificada en QA'},200,'PATCH');
  assert.equal(await balance('buyer'),2600);
  const testOffer=await json('admin',root+'/rewards',offer('Atención para QA',{requires_approval:true}));
  const requested=await ask('buyer',testOffer.id,null,randomUUID());
  assert.equal(requested.state,'Solicitado');
  await write('admin',root+'/redemptions/'+requested.id,{action:'approve',reason:'Autorización en copia QA'},204);
  await write('admin',root+'/redemptions/'+requested.id,{action:'complete',reason:'Prestación confirmada en copia QA'},204);
  assert.equal(await balance('buyer'),2500);
  const expensive=await json('admin',root+'/rewards',offer('Oferta sin saldo',{points:999999}));
  await ask('buyer',expensive.id,null,randomUUID(),409);
  const expired=await json('admin',root+'/rewards',offer('Oferta vencida',{starts_at:nowPlus(-2),ends_at:nowPlus(-1)}));
  await ask('buyer',expired.id,null,randomUUID(),409);
  const concurrent=await Promise.all(['A','B'].map(name=>json('admin',root+'/rewards',offer('Oferta concurrente '+name,{points:1600}))));
  const reservationResults=await Promise.all(concurrent.map(reward=>fetch(apiBase()+portal+'/redemptions',{method:'POST',
    headers:{'Content-Type':'application/json',Cookie:'aura_sid='+readers.buyer.token},
    body:JSON.stringify({reward_id:reward.id,request_key:randomUUID()})})));
  assert.deepEqual(reservationResults.map(r=>r.status).sort(),[201,409]);
  const reserved=await reservationResults.find(r=>r.status===201).json();
  assert.equal(await balance('buyer'),900);
  await write('buyer',portal+'/redemptions/'+reserved.id+'/release',{},204);
  assert.equal(await balance('buyer'),2500);
  const retryKey=randomUUID(),retry=await ask('buyer',testOffer.id,null,retryKey);
  assert.equal((await ask('buyer',testOffer.id,null,retryKey)).id,retry.id);
  await ask('buyer',testOffer.id,null,randomUUID(),409);
  await pool.query("UPDATE rewards_redemptions SET expires_at=now()-interval '1 minute' WHERE id=$1",[retry.id]);
  await processRewards();
  assert.equal(await balance('buyer'),2500);
  console.log('Mantenimiento, canjes, autorización, saldo insuficiente y concurrencia verificados.');

  const second=await inventory(supplier,'Unidad de descuento');
  const secondOpp=await opportunity(buyer,second);
  const vehicleOffer=await json('admin',root+'/rewards',offer('Descuento de unidad',{category:'Vehículo',discount_pct:2,
    vehicle_id:second,points:400,stacks_with_promotion:true}));
  const benefit=(await ask('buyer',vehicleOffer.id,second)).id;
  const quoteBody={cliente:buyer,vehiculo:second,moneda:'RD',rewardChoice:benefit,oportunidad:secondOpp.id};
  const promoPath='/admin/operaciones-inventario/promociones';
  const promotion=await json('admin',promoPath,{nombre:'Promoción QA '+suffix,descripcion:'QA',condiciones:'No acumulable',
    tipo:'Monto RD',valor:10000,inicio:today,fin:today,prioridad:90,vehiculo:second});
  await write('staff','/cotizaciones',quoteBody,409);
  await write('admin',promoPath+'/'+promotion.id,{activa:false},200,'PATCH');
  const quote=await json('staff','/cotizaciones',quoteBody);
  const pricing=(await get('staff','/cotizaciones/'+quote.id)).datos;
  assert.equal(pricing.rewards.discountRd,50000);
  assert.equal(pricing.total,2450000);
  await write('staff','/cotizaciones',{...quoteBody,oportunidad:null},409);
  await action('staff',quote.id,'emitir');
  await action('buyer',quote.id,'aceptar');
  const sale=(await sell(buyer,second,secondOpp.id,pricing.total)).sale;
  assert.equal((await one(pool,'SELECT state FROM rewards_redemptions WHERE id=$1',[benefit])).state,'Canjeado');
  assert.equal(await balance('buyer'),4550);
  const pdf=await request('buyer','/cotizaciones/'+quote.id+'/pdf');
  assert.match(pdf.headers.get('content-type'),/application\/pdf/);
  assert.match(Buffer.from(await pdf.arrayBuffer()).subarray(0,8).toString(),/^%PDF-/);
  await write('admin',root+'/sales/'+sale.id+'/reverse',{reason:'Anulación documentada en ambiente QA'},204);
  await write('admin',root+'/sales/'+sale.id+'/reverse',{reason:'Reintento idempotente QA'},204);
  assert.equal(await balance('buyer'),2500);
  assert.equal((await one(pool,'SELECT state FROM rewards_redemptions WHERE id=$1',[benefit])).state,'Revertido');
  const third=await inventory(supplier,'Unidad para cancelación');
  const thirdOffer=await json('admin',root+'/rewards',offer('Beneficio liberable',{category:'Vehículo',discount_pct:2,vehicle_id:third,points:200}));
  const thirdClaim=await ask('buyer',thirdOffer.id,third);
  const draft=await json('staff','/cotizaciones',{cliente:buyer,vehiculo:third,moneda:'RD',rewardChoice:thirdClaim.id});
  await action('staff',draft.id,'cancelar');
  assert.equal(await balance('buyer'),2500);
  const narrow=await inventory(supplier,'Unidad de margen bajo',2499000);
  const narrowOffer=await json('admin',root+'/rewards',offer('Oferta condicionada por margen',{category:'Vehículo',discount_pct:2,vehicle_id:narrow,points:100}));
  const narrowClaim=await ask('buyer',narrowOffer.id,narrow);
  await write('staff','/cotizaciones',{cliente:buyer,vehiculo:narrow,moneda:'RD',rewardChoice:narrowClaim.id},409);
  await write('buyer',portal+'/redemptions/'+narrowClaim.id+'/release',{},204);
  console.log('Cotización centralizada, promoción incompatible, margen, cancelación, cierre y reversión comprobados.');

  await pool.query(`INSERT INTO preferencias_usuario(usuario_id,alertas_promociones) VALUES($1,true)
    ON CONFLICT(usuario_id) DO UPDATE SET alertas_promociones=true`,[buyer]);
  const previousDate=await one(pool,'SELECT vendido_en FROM ventas WHERE id_venta=$1',[completed.id]);
  await pool.query("UPDATE ventas SET vendido_en=now()-interval '550 days' WHERE id_venta=$1",[completed.id]);
  const linkedPromo=await json('admin',promoPath,{nombre:'Acumulable Rewards '+suffix,descripcion:'QA',
    condiciones:'Compatible con Aura Rewards',tipo:'Monto RD',valor:10000,inicio:today,fin:today,prioridad:99,vehiculo:third});
  const campaign=await json('admin',root+'/campaigns',{name:'Campaña QA '+suffix,description:'Campaña segmentada QA',
    min_level:3,segment:'Reactivación',promotion_id:linkedPromo.id,bonus:150,starts_at:nowPlus(-1),ends_at:nowPlus(7),active:true});
  await processRewards();
  await processRewards();
  const campaignNotice='rewards:campaign:'+campaign.id;
  assert.equal((await one(pool,'SELECT count(*)::int n FROM avisos_cliente WHERE cliente_id=$1 AND origen_comercial=$2',[buyer,campaignNotice])).n,1);
  assert.equal((await one(pool,'SELECT count(*)::int n FROM avisos_cliente WHERE cliente_id=$1 AND origen_comercial=$2',[outsider,campaignNotice])).n,0);
  const stackOffer=await json('admin',root+'/rewards',offer('Oferta acumulable',{category:'Vehículo',discount_pct:2,vehicle_id:third,
    points:200,stacks_with_promotion:true}));
  const stackClaim=await ask('buyer',stackOffer.id,third);
  const thirdOpp=await opportunity(buyer,third);
  const stackBody={cliente:buyer,vehiculo:third,oportunidad:thirdOpp.id,moneda:'RD',rewardChoice:stackClaim.id};
  const stacked=await json('staff','/cotizaciones',stackBody);
  const stackData=(await get('staff','/cotizaciones/'+stacked.id)).datos;
  assert.equal(stackData.promocion.descuentoRd,10000);
  assert.equal(stackData.rewards.discountRd,49800);
  assert.equal(stackData.total,2440200);
  await action('staff',stacked.id,'emitir');
  await action('buyer',stacked.id,'aceptar');
  const stackedSale=(await sell(buyer,third,thirdOpp.id,stackData.total)).sale;
  const earned=await one(pool,"SELECT available,campaign_id FROM rewards_ledger WHERE event_key='campaign:'||$1::uuid",[stackedSale.id]);
  assert.deepEqual(earned,{available:150,campaign_id:campaign.id});
  assert.equal(await balance('buyer'),4890);
  await write('admin',root+'/sales/'+stackedSale.id+'/reverse',{reason:'Reversión de campaña en ambiente QA'},204);
  assert.equal(await balance('buyer'),2500);
  await pool.query('UPDATE ventas SET vendido_en=$2 WHERE id_venta=$1',[completed.id,previousDate.vendido_en]);
  console.log('Campaña por nivel, aviso deduplicado y promoción compatible comprobados.');

  await pool.query("UPDATE rewards_members SET joined_at=now()-interval '1 year 1 day' WHERE customer_id=$1",[buyer]);
  await pool.query("UPDATE usuarios SET created_at=now()-interval '1 year 1 day' WHERE id_usuario=$1",[buyer]);
  await processRewards();
  await processRewards();
  assert.equal(await balance('buyer'),2700);
  await tx(db=>credit(db,buyer,{key:'expiry-qa:'+suffix,points:5,validDays:1,description:'Lote de prueba de vencimiento'}));
  await pool.query("UPDATE rewards_ledger SET expires_at=now()-interval '1 second' WHERE event_key=$1",['expiry-qa:'+suffix]);
  await processRewards();
  assert.equal(await balance('buyer'),2700);
  const historical=await one(pool,`SELECT v.id_venta id,v.usuario_id customer FROM ventas v JOIN usuarios u ON u.id_usuario=v.usuario_id
    WHERE u.activo AND u.correo_verificado AND NOT u.contacto_crm
      AND v.usuario_id NOT IN ($1,$2,$3)
      AND NOT EXISTS(SELECT 1 FROM rewards_ledger l WHERE l.event_key='sale:'||v.id_venta)
    ORDER BY vendido_en LIMIT 1`,[buyer,outsider,referrer]);
  if(historical){
    const opts={sales:[historical.id],reason:'Venta histórica revisada en QA'};
    const importRoute=root+'/members/'+historical.customer+'/backfill';
    assert.equal((await json('admin',importRoute,opts,200)).credited,1);
    assert.equal((await json('admin',importRoute,opts,200)).credited,0);
  }
  console.log('Aniversario, vencimiento de lote e incorporación idempotente comprobados.');

  const catalog=(await get('admin',report+'/catalog')).reports.filter(r=>r.category==='Aura Rewards');
  for(const item of catalog){
    await get('admin',report+'?report='+item.key);
    await get('admin',report+'/options?report='+item.key);
  }
  for(const [format,prefix] of [['csv',null],['xlsx','PK'],['pdf','%PDF-']]){
    const file=await request('admin',report+'/export/'+format+'?report=rewards_miembros');
    const bytes=Buffer.from(await file.arrayBuffer());
    if(prefix)assert.ok(bytes.toString('utf8',0,8).startsWith(prefix));
    else assert.match(bytes.toString('utf8'),/Rewards QA/);
  }
  const staffReport='/empleado/reports/center?report=';
  await request('staff',staffReport+'rewards_descuentos',{status:403});
  const from=new Date(Date.now()-400*86400000).toISOString().slice(0,10);
  const staffRows=(await get('staff',staffReport+'rewards_cartera&period=custom&from='+from+'&to='+today)).rows;
  assert.ok(staffRows.some(r=>r.id===buyer));
  assert.ok(!staffRows.some(r=>r.id===outsider));
  assert.ok(staffRows.every(r=>!Object.hasOwn(r,'monto')));
  await new Promise(resolve=>server.close(resolve));server=null;
  await listen();
  assert.equal(await balance('buyer'),2700);
  console.log(catalog.length+' reportes, PDF/XLSX/CSV, aislamiento de cartera y persistencia después de reiniciar.');

  if(process.env.AURA_REPORT_BROWSER_MODULE){
    const require=createRequire(path.resolve(process.env.AURA_REPORT_BROWSER_MODULE));
    const {chromium}=require('playwright-core');
    const tailwind=process.env.AURA_REPORT_TAILWIND?await readFile(process.env.AURA_REPORT_TAILWIND):null;
    browser=await chromium.launch(chromeLaunchOptions());
    const errors=[];
    const open=async(role,width,theme)=>{
      const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
      await context.addCookies([{name:'aura_sid',value:readers[role].token,url:origin,httpOnly:true}]);
      await context.addInitScript(value=>localStorage.setItem('aura_theme',value),theme);
      if(tailwind)await context.route('https://cdn.tailwindcss.com/**',route=>route.fulfill({body:tailwind,contentType:'application/javascript'}));
      const page=await context.newPage();
      page.on('pageerror',error=>errors.push(error.message));
      page.on('response',response=>{if(response.url().startsWith(apiBase())&&response.status()>=500)errors.push(response.status()+' '+response.url());});
      return page;
    };
    const clientPage=await open('buyer',390,'dark');
    await clientPage.goto(origin+'/mi-aura.html?tab=rewards');
    await clientPage.getByRole('heading',{name:'Aura Platinum',exact:true}).waitFor();
    await clientPage.getByRole('heading',{name:'Historial de puntos'}).waitFor();
    assert.equal(await clientPage.evaluate(()=>document.documentElement.scrollWidth),390);
    assert.ok(await clientPage.locator('[data-ar-stack]').evaluateAll(tables=>tables.every(el=>el.scrollWidth<=el.clientWidth)));
    const adminPage=await open('admin',1440,'light');
    await adminPage.goto(origin+'/admin.html');
    await adminPage.locator('[data-module="rewards"]').click();
    await adminPage.getByRole('heading',{name:'Indicadores del programa'}).waitFor();
    await adminPage.getByRole('button',{name:'Recompensas',exact:true}).click();
    await adminPage.getByRole('button',{name:'Nueva recompensa'}).click();
    await adminPage.getByRole('heading',{name:'Crear recompensa'}).waitFor();
    const staffPage=await open('staff',1440,'dark');
    await staffPage.goto(origin+'/empleado.html');
    await staffPage.locator('[data-emp-module="clientes"]').click();
    await staffPage.locator('[data-cli-open="'+buyer+'"]').first().click();
    await staffPage.locator('[data-cli-tab="rewards"]').click();
    await staffPage.getByRole('heading',{name:'Aura Platinum',exact:true}).waitFor();
    if(process.env.AURA_REWARDS_QA_OUTPUT){
      const photos=process.env.AURA_REWARDS_QA_OUTPUT;
      await clientPage.screenshot({path:path.join(photos,'rewards-cliente-movil.png'),fullPage:true});
      await adminPage.screenshot({path:path.join(photos,'rewards-admin.png'),fullPage:true});
      await staffPage.screenshot({path:path.join(photos,'rewards-empleado.png'),fullPage:true});
    }
    assert.deepEqual(errors,[]);
    console.log('Chrome: Mi Aura móvil, administración clara y expediente de empleado verificados.');
  }
}finally{
  if(browser)await browser.close();
  if(server)await new Promise(resolve=>server.close(resolve));
  await pool.end();
}
