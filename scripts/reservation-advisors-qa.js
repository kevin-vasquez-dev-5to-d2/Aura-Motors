import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromeLaunchOptions } from './browser-chrome.js';

if(!/^AuraMotorsQA_Reservas_[A-Za-z0-9_]+$/.test(process.env.DB_NAME||'')||process.env.DATABASE_URL)
  throw new Error('Usa una copia local aislada con prefijo AuraMotorsQA_Reservas_.');
const {pool,one}=await import('../server/postgres/db.js');
const {createApp}=await import('../server/app.js');
const suffix=randomUUID().slice(0,8);
const accounts={};
const digest=value=>createHash('sha256').update(value).digest('hex');
const future=days=>new Date(Date.now()+days*86400000).toISOString();
let server,browser,origin,supplier;

async function session(role,id){
  const token=randomBytes(32).toString('hex');
  await pool.query('INSERT INTO sesiones_usuario(usuario_id,access_token_hash,refresh_token_hash,expira_en) VALUES($1,$2,$3,$4)',
    [id,digest(token),digest(randomBytes(32)),future(1)]);
  accounts[role]={id,token};
}
async function account(key,role,site=null,active=true){
  const {id}=await one(pool,('INSERT INTO usuarios(rol_id,nombre_completo,correo_electronico,telefono_whatsapp,password_hash,correo_verificado,activo,sede_asignada_id) SELECT id_rol,$2,$3,$6,crypt(gen_random_uuid()::text,gen_salt(\'bf\')),true,$4,$5 FROM roles WHERE codigo=$1 RETURNING id_usuario id'),
    [role,'Reservas QA '+key,key+'-'+suffix+'@example.invalid',active,site,'809'+String(randomBytes(4).readUInt32BE()).slice(0,7).padEnd(7,'0')]);
  if(active)await session(key,id);
  return id;
}
async function request(role,url,{method='GET',body,status=200}={}){
  const response=await fetch(origin+'/api'+url,{method,headers:{'Content-Type':'application/json',
    ...(role?{Cookie:'aura_sid='+accounts[role].token}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  const raw=await response.text();
  assert.equal(response.status,status,method+' '+url+' · '+raw.slice(0,450));
  return raw ? JSON.parse(raw) : null;
}
const get=(role,url,status=200)=>request(role,url,{status});
const write=(role,url,body,status=201,method='POST')=>request(role,url,{method,body,status});
async function vehicle(label,location='santo-domingo'){
  return (await write('admin','/admin/vehicles',{brand:'Toyota',model:'Corolla',title:'Reservas QA '+label+' '+suffix,year:2025,
    vin:('AQR'+randomUUID().replaceAll('-','').toUpperCase()).slice(0,17),priceNumeric:2500000,
    category:'Nuevo',bodyType:'sedan',location,power:'150 CV',published:true,purchase:{supplierId:supplier,costRd:1150000}})).vehicle;
}
const payload=(vehicle,extra={})=>({vehicleId:vehicle.id,type:'RESERVA_COMPRA',scheduledAt:future(4),...extra});
const reserve=async(role,unit,extra,status=201)=>(await write(role,'/public/reservations',payload(unit,extra),status))?.reservation;
const assignment=id=>'/admin/reservations/'+id+'/assignment';
const notifications=(role)=>get(role,role==='admin'?'/admin/notifications':'/empleado/notifications');
const assigned=async id=>(await one(pool,'SELECT asesor_id FROM reservas_citas WHERE id_reserva=$1',[id])).asesor_id;

try {
  const db=await one(pool,'SELECT current_database() name,inet_server_addr()::text addr');
  assert.equal(db.name,process.env.DB_NAME);
  assert.match(db.addr,/^(127\.|::1)/);
  await session('admin',(await one(pool,"SELECT u.id_usuario id FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id WHERE r.codigo='ADMIN' AND u.activo AND u.correo_verificado LIMIT 1")).id);
  const sd=(await one(pool,"SELECT id_sede id FROM sedes_ateliers WHERE codigo_sede='santo-domingo'")).id;
  await pool.query(("INSERT INTO asesores_contacto_comercial(asesor_id,recibe_reservas) SELECT u.id_usuario,false FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id WHERE r.codigo='ASESOR_CONCIERGE' ON CONFLICT(asesor_id) DO UPDATE SET recibe_reservas=false"));
  const staff={};
  for(const key of ['asesorA','asesorB','inactivo'])staff[key]=await account(key,'ASESOR_CONCIERGE',sd,key!=='inactivo');
  for(const key of ['nuevo','cartera','balanceA','balanceB','pendiente','simA','simB','web'])await account(key,'CLIENTE_VIP');
  await pool.query('INSERT INTO perfiles_crm(usuario_id,asesor_id) VALUES($1,$2)',[accounts.cartera.id,staff.asesorA]);

  server=createApp().listen(0,'127.0.0.1');
  await once(server,'listening');
  origin='http://127.0.0.1:'+server.address().port;
  process.env.APP_URL=origin;
  supplier=(await write('admin','/admin/suppliers',{name:'Proveedor Reservas QA '+suffix})).id;
  const units={};
  for(const k of ['nuevo','cartera','balanceA','balanceB','pendiente','sim','web']){
    units[k]=await vehicle(k,k==='pendiente'?'santiago':'santo-domingo');
  }
  for(const key of ['asesorA','asesorB']){
    await write('admin','/admin/reservation-advisors/'+staff[key],{email:key.toLowerCase()+'@comercial.example.invalid',
      phone:'809 555 0100',photo:'',acceptsReservations:true},204,'PUT');
  }
  await get(null,'/mi-aura/reservas',401);
  await get('asesorA','/admin/reservation-advisors',403);
  await get('nuevo','/admin/reservation-advisors',403);
  await reserve('nuevo',units.nuevo,{advisorId:staff.asesorA},400);
  const prior=await write('asesorA','/oportunidades',{cliente_id:accounts.cartera.id,vehiculo_id:units.cartera.id,
    origen:'Directa',presupuesto_rd:0,valor_rd:2500000,probabilidad:30,prioridad:'Normal',siguiente_accion:'Seguimiento QA'});
  const kept=await reserve('cartera',units.cartera);
  assert.equal(await assigned(kept.id),staff.asesorA);
  const caseCount=await one(pool,`SELECT count(*)::int total,count(*) FILTER(WHERE id=$3 AND reserva_id=$4)::int linked
    FROM oportunidades_comerciales WHERE cliente_id=$1 AND vehiculo_id=$2`,[accounts.cartera.id,units.cartera.id,prior.id,kept.id]);
  assert.deepEqual(caseCount,{total:1,linked:1});
  const fresh=await reserve('nuevo',units.nuevo,{location:'santiago'});
  assert.equal(await assigned(fresh.id),staff.asesorB);
  assert.equal(fresh.atelier,kept.atelier);
  assert.equal(fresh.advisor.email,'asesorb@comercial.example.invalid');
  assert.ok(fresh.code && fresh.vehicleTitle && fresh.canMessage && fresh.status==='CONFIRMADA');
  await get('cartera','/mi-aura/reservas/'+fresh.id,404);

  const balanced=await Promise.all(['balanceA','balanceB'].map(k=>reserve(k,units[k])));
  assert.deepEqual(new Set(await Promise.all(balanced.map(r=>assigned(r.id)))),new Set([staff.asesorA,staff.asesorB]));
  const pending=await reserve('pendiente',units.pendiente);
  assert.equal(pending.assignmentStatus,'Pendiente');
  assert.equal(pending.advisor,null);
  assert.equal(await assigned(pending.id),null);
  assert.ok((await notifications('admin')).items.some(n=>n.entityId===pending.id&&n.title.includes('pendiente')));
  const simultaneous=await Promise.all(['simA','simB'].map(k=>fetch(origin+'/api/public/reservations',{method:'POST',headers:{
    'Content-Type':'application/json',Cookie:'aura_sid='+accounts[k].token},body:JSON.stringify(payload(units.sim))})));
  assert.deepEqual(simultaneous.map(s=>s.status).sort(),[201,409]);
  assert.equal((await one(pool,"SELECT count(*)::int count FROM reservas_citas WHERE vehiculo_id=$1 AND estado='CONFIRMADA'",[units.sim.id])).count,1);
  const excluded=(await get('admin','/admin/reservation-advisors')).advisors.find(a=>a.id===staff.inactivo);
  assert.equal(excluded.eligible,false);

  assert.ok((await notifications('asesorB')).items.some(n=>n.entityId===fresh.id));
  assert.ok(!(await notifications('asesorA')).items.some(n=>n.entityId===fresh.id));
  assert.ok((await get('asesorB','/empleado/reservations')).reservations.some(r=>r.id===fresh.id));
  assert.ok((await get('admin','/admin/reservations')).reservations.some(r=>r.id===fresh.id&&r.advisorId===staff.asesorB));
  const opp=(await one(pool,'SELECT id,asesor_id FROM oportunidades_comerciales WHERE reserva_id=$1',[fresh.id]));
  assert.equal(opp.asesor_id,staff.asesorB);
  await get('asesorA','/oportunidades/'+opp.id,404);
  assert.ok(await get('asesorB','/oportunidades/'+opp.id));
  assert.ok(await get('asesorB','/empleado/clients/'+accounts.nuevo.id));
  const salePath='/empleado/sale-opportunities?clientId='+accounts.nuevo.id+'&vehicleId='+units.nuevo.id;
  assert.ok(JSON.stringify(await get('asesorB',salePath)).includes(opp.id));
  const finance={clientId:accounts.nuevo.id,vehicleId:units.nuevo.id,opportunityId:opp.id,months:48,downPayment:500000};
  assert.equal((await write('asesorB','/empleado/financing/simulate',finance,200)).quoteRd.vehiclePrice,2500000);
  await write('asesorA','/empleado/financing/simulate',finance,403);
  const follow=(await get('nuevo','/mi-aura/seguimiento')).operations.find(o=>o.reservationId===fresh.id);
  assert.equal(follow.reservation.advisor.email,fresh.advisor.email);
  await write('cartera','/mi-aura/conversaciones',{subject:'Control QA',message:'Mensaje de prueba aislado',reservationId:fresh.id},404);
  const thread=(await write('nuevo','/mi-aura/conversaciones',{subject:'Reserva QA',message:'Mensaje de prueba aislado',reservationId:fresh.id})).conversation;
  assert.equal((await one(pool,'SELECT asesor_id FROM conversaciones_cliente WHERE id=$1',[thread.id])).asesor_id,staff.asesorB);

  await write('asesorB',assignment(fresh.id),{advisorId:staff.asesorA,reason:'Cambio de carga QA'},403,'PATCH');
  await write('admin',assignment(fresh.id),{advisorId:staff.inactivo,reason:'Cambio de carga QA'},409,'PATCH');
  await write('admin',assignment(fresh.id),{advisorId:staff.asesorA,reason:'Cambio de carga QA'},200,'PATCH');
  const history=(await get('admin',assignment(fresh.id))).history;
  assert.deepEqual(history.map(h=>h.tipo),['Reasignada','Automática']);
  assert.equal(history[0].motivo,'Cambio de carga QA');
  assert.equal((await one(pool,'SELECT id,asesor_id FROM oportunidades_comerciales WHERE reserva_id=$1',[fresh.id])).id,opp.id);
  assert.ok((await notifications('asesorA')).items.some(n=>n.entityId===fresh.id&&n.title.includes('reasignada')));
  assert.ok((await notifications('asesorB')).items.some(n=>n.entityId===fresh.id&&n.title.includes('otro asesor')));
  assert.equal((await get('nuevo','/mi-aura/asesor')).concierge.advisor.email,'asesora@comercial.example.invalid');
  const report=(await get('admin','/admin/reports/center?report=citas&period=custom&from='+future(-2).slice(0,10)+'&to='+future(6).slice(0,10))).rows;
  assert.ok(report.some(r=>r.codigo===fresh.code&&r.empleado.endsWith('asesorA')));
  const quote=(await write('asesorA','/cotizaciones',{cliente:accounts.nuevo.id,vehiculo:units.nuevo.id,moneda:'RD',oportunidad:opp.id}));
  assert.equal((await one(pool,'SELECT cotizacion_id FROM oportunidades_comerciales WHERE id=$1',[opp.id])).cotizacion_id,quote.id);

  await write('cartera','/public/reservations/'+fresh.id+'/cancel',{},404);
  await write('nuevo','/public/reservations/'+fresh.id+'/cancel',{},200);
  assert.equal((await one(pool,'SELECT estado_inventario status FROM vehiculos WHERE id_vehiculo=$1',[units.nuevo.id])).status,'DISPONIBLE');
  assert.equal((await get('nuevo','/mi-aura/reservas/'+fresh.id)).reservation.canMessage,false);
  console.log('API y PostgreSQL: continuidad, balance, exclusiones, concurrencia, permisos, mensajería, historial y cancelación.');

  const require=createRequire(path.resolve(process.env.AURA_REPORT_BROWSER_MODULE||'package.json'));
  const {chromium}=require('playwright-core');
  browser=await chromium.launch(chromeLaunchOptions());
  const cdp=await browser.newBrowserCDPSession();
  const version=await cdp.send('Browser.getVersion');
  assert.match(version.product,/Chrome\//);
  const errors=[];
  const tailwind=process.env.AURA_REPORT_TAILWIND?await readFile(process.env.AURA_REPORT_TAILWIND):null;
  async function pageFor(role,width){
    const context=await browser.newContext({viewport:{width,height:920},reducedMotion:'reduce'});
    await context.addCookies([{name:'aura_sid',value:accounts[role].token,url:origin,httpOnly:true}]);
    if(tailwind)await context.route('https://cdn.tailwindcss.com/**',route=>route.fulfill({body:tailwind,contentType:'application/javascript'}));
    const page=await context.newPage();
    const session=await context.newCDPSession(page);
    await Promise.all([session.send('Runtime.enable'),session.send('Network.enable')]);
    session.on('Runtime.exceptionThrown',e=>errors.push(e.exceptionDetails.exception?.description||e.exceptionDetails.text));
    session.on('Network.responseReceived',e=>{
      if(e.response.url.startsWith(origin+'/api/')&&e.response.status>=500)errors.push(e.response.status+' '+e.response.url);
    });
    return page;
  }
  const customer=await pageFor('web',1440);
  await customer.goto(origin+'/pages/nuevos.html?vehiculo='+units.web.id,{waitUntil:'domcontentloaded'});
  await customer.locator('#detail-cta-purchase-reservation').click();
  await customer.locator('#detail-reservation-date').fill(future(4).slice(0,16));
  const confirmation=customer.waitForResponse(r=>r.url()===origin+'/api/public/reservations'&&r.request().method()==='POST');
  await customer.locator('#detail-reservation-submit').click();
  const receipt=await confirmation;
  const data=await receipt.json();
  assert.equal(receipt.status(),201,JSON.stringify(data));
  const reservation=data.reservation;
  assert.ok((await customer.locator('#detail-reservation-message').innerText()).includes(reservation.code));
  const card=customer.locator('#detail-reservation-advisor');
  await card.getByText(reservation.advisor.name).waitFor();
  if(process.env.AURA_RESERVAS_QA_OUTPUT)await customer.screenshot({path:path.join(process.env.AURA_RESERVAS_QA_OUTPUT,'reserva-confirmacion-chrome.png')});
  await card.getByRole('link',{name:'Enviar mensaje al asesor'}).click();
  await customer.locator('#ma-msg-subject').waitFor();
  assert.match(await customer.locator('#ma-msg-subject').inputValue(),new RegExp(reservation.code));
  await customer.locator('#ma-msg-body').fill('Seguimiento de reserva en la copia de pruebas');
  await customer.getByRole('button',{name:'Enviar Mensaje',exact:true}).click();
  await customer.getByText('Seguimiento de reserva en la copia de pruebas',{exact:true}).waitFor();
  const mobile=await pageFor('web',390);
  await mobile.goto(origin+'/mi-aura.html?tab=reservas&reserva='+reservation.id);
  await mobile.getByText(reservation.advisor.email,{exact:true}).waitFor();
  await mobile.reload();
  await mobile.getByText(reservation.advisor.email,{exact:true}).waitFor();
  assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth),390);
  const adminPage=await pageFor('admin',1440);
  await adminPage.goto(origin+'/admin.html');
  await adminPage.locator('[data-module="reservas"]').click();
  await adminPage.locator('[data-res-assign="'+reservation.id+'"]').click();
  await adminPage.getByText('Historial de asignaciones',{exact:true}).waitFor();
  const employee=await pageFor(reservation.advisor.name.endsWith('asesorA')?'asesorA':'asesorB',1440);
  await employee.goto(origin+'/empleado.html');
  await employee.locator('[data-emp-module="reservas"]').click();
  const staffRow=employee.locator('tr[data-res-open="'+reservation.id+'"]');
  await staffRow.getByRole('button',{name:'Gestionar'}).click();
  await employee.getByRole('button',{name:'Expediente del cliente'}).click();
  await employee.locator('[data-cli-tab="reservas"]').click();
  await employee.locator('#emp-drawer-body').getByText(reservation.code,{exact:false}).first().waitFor();
  if(process.env.AURA_RESERVAS_QA_OUTPUT)await mobile.screenshot({path:path.join(process.env.AURA_RESERVAS_QA_OUTPUT,'reserva-mi-aura-chrome.png')});
  mobile.once('dialog',dialog=>dialog.accept());
  await mobile.getByRole('button',{name:'Cancelar reserva',exact:true}).click();
  await mobile.locator('summary').getByText(/Cancelada/).waitFor();
  assert.deepEqual(errors,[]);
  console.log(version.product+' con DevTools: confirmación, mensajería, Mi Aura móvil tras recarga, administración, panel de empleado y cancelación.');
}finally{
  if(browser)await browser.close();
  if(server)await new Promise(resolve=>server.close(resolve));
  await pool.end();
}
