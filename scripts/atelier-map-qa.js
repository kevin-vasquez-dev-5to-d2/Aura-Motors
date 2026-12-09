import assert from 'node:assert/strict';
import { chromeLaunchOptions } from './browser-chrome.js';
import { createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const database=process.env.DB_NAME;
const moduleFile=process.env.AURA_REPORT_BROWSER_MODULE;
const output=process.env.AURA_REPORT_QA_OUTPUT;
if(!/^AuraMotorsQA_[A-Za-z0-9_]+$/.test(database??'')||process.env.DATABASE_URL||!moduleFile){
  throw new Error('Indica una copia PostgreSQL QA local y AURA_REPORT_BROWSER_MODULE.');
}
const {pool}=await import('../server/postgres/db.js');
const {createApp}=await import('../server/app.js');
const require=createRequire(path.resolve(moduleFile));
const {chromium}=require('playwright-core');
const axe=require('axe-core');
const cachedTailwind=process.env.AURA_REPORT_TAILWIND?await readFile(process.env.AURA_REPORT_TAILWIND,'utf8'):null;
const db=await pool.connect();
const poolQuery=pool.query;
let browser,server;
try {
  const {rows:[identity]}=await db.query('SELECT current_database() db,inet_server_addr()::text host');
  assert.equal(identity.db,database);
  assert.match(identity.host,/^(?:127\.|::1)/);
  process.env.GOOGLE_MAPS_EMBED_KEY='';
  const {rows:[admin]}=await db.query(`SELECT u.id_usuario id FROM usuarios u
    JOIN roles r ON r.id_rol=u.rol_id WHERE r.codigo='ADMIN' AND u.activo AND u.correo_verificado LIMIT 1`);
  assert.ok(admin);
  await db.query('BEGIN');
  const token=randomBytes(32).toString('hex');
  const digest=value=>createHash('sha256').update(value).digest('hex');
  await db.query(`INSERT INTO sesiones_usuario(usuario_id,access_token_hash,refresh_token_hash,expira_en)
    VALUES($1,$2,$3,now()+interval '15 minutes')`,[admin.id,digest(token),digest(randomBytes(32))]);
  let pending=Promise.resolve();
  pool.query=(...args)=>{
    const result=pending.then(()=>db.query(...args));
    pending=result.catch(()=>{});
    return result;
  };
  server=await new Promise(resolve=>{const listener=createApp().listen(0,'127.0.0.1',()=>resolve(listener));});
  const origin='http://127.0.0.1:'+server.address().port;
  process.env.APP_URL=origin;
  const apiPath=origin+'/api/public/ateliers';
  const sites=(await (await fetch(apiPath)).json()).ateliers;
  assert.ok(sites.length>=2&&sites.every(site=>site.embedUrl===null));
  assert.ok(sites.every(site=>site.latitude===null&&site.longitude===null),'Usa una copia sin puntos registrados para esta prueba.');
  browser=await chromium.launch(chromeLaunchOptions());
  const errors=[];
  async function pageFor(width,theme){
    const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(value=>localStorage.setItem('aura_theme',value),theme);
    if(cachedTailwind)await page.route('https://cdn.tailwindcss.com/**',route=>route.fulfill({body:cachedTailwind,contentType:'application/javascript'}));
    return page;
  }
  const contact='/pages/contacto.html?atelier=santiago#atelier-heading';
  for(const [width,theme] of [[1440,'dark'],[390,'light']]){
    const page=await pageFor(width,theme);
    await page.goto(origin+contact,{waitUntil:'domcontentloaded'});
    const map=page.locator('[data-atelier-map]');
    await map.scrollIntoViewIfNeeded();
    assert.match(await map.getAttribute('aria-label'),/Villa Olga/);
    assert.equal(await map.locator('.leaflet-marker-icon').count(),0);
    assert.match(await page.getByRole('link',{name:/Buscar dirección en Google Maps/}).getAttribute('href'),/google\.com\/maps\/search/);
    await page.locator('[data-atelier-choices] button[value="santo-domingo"]').click();
    assert.match(await map.getAttribute('aria-label'),/Piantini/);
    assert.match(await page.getByRole('link',{name:/Agendar visita/}).getAttribute('href'),/atelier=santo-domingo/);
    await page.getByRole('button',{name:'Restablecer vista'}).click();
    await page.locator('[data-atelier-choices] button[value="santiago"]').click();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));
    await page.addScriptTag({content:axe.source});
    const issues=await page.evaluate(async()=> (await window.axe.run('.atelier-position',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations
      .map(issue=>({id:issue.id,nodes:issue.nodes.map(node=>[node.target,node.failureSummary])})));
    assert.deepEqual(issues,[]);
    if(output){
      await map.locator('img.leaflet-tile-loaded').first().waitFor({timeout:12000}).catch(()=>{});
      await page.waitForFunction(()=>document.querySelector('[data-atelier-map]').getAttribute('aria-busy')!=='true',null,{timeout:10000}).catch(()=>{});
      await page.locator('[data-ateliers]').screenshot({path:path.join(output,'atelier-continuidad-after-'+width+'.png')});
      await page.locator('.atelier-details').screenshot({path:path.join(output,'atelier-contacto-after-'+width+'.png')});
    }
    await page.close();
    console.log(width,'px: selección de sede, alcance aproximado, indicaciones, cita y Axe.');
  }
  const outage=await pageFor(390,'light');
  await outage.route('https://tile.openstreetmap.org/**',route=>route.abort());
  await outage.goto(origin+contact,{waitUntil:'domcontentloaded'});
  await outage.getByText(/La cartografía no está disponible/).waitFor();
  assert.ok(await outage.getByRole('link',{name:/Buscar dirección en Google Maps/}).isVisible());
  const retry=outage.waitForRequest(request=>request.url().startsWith('https://tile.openstreetmap.org/'));
  await outage.getByRole('button',{name:'Reintentar carga del mapa'}).click();
  await retry;
  await outage.getByText(/La cartografía no está disponible/).waitFor();
  await outage.close();
  console.log('Fallo de cartografía: aviso accesible e indicaciones alternativas.');

  const page=await pageFor(1440,'dark');
  await page.context().addCookies([{name:'aura_sid',value:token,url:origin,httpOnly:true}]);
  let releaseDashboard;
  const heldDashboard=new Promise(resolve=>{releaseDashboard=resolve;});
  const dashboardResponse=page.waitForResponse(response=>response.url().includes('/api/admin/dashboard?'));
  await page.route('**/api/admin/dashboard?**',async route=>{await heldDashboard;await route.continue();});
  await page.goto(origin+'/admin.html',{waitUntil:'domcontentloaded'});
  await page.locator('button[data-module="ateliers"]').click();
  const form=page.locator('#admin-atelier-form');
  await form.waitFor();
  releaseDashboard();
  await dashboardResponse;
  await form.getByText('Mapa de ubicación',{exact:true}).click();
  const mapHost=form.locator('[data-admin-atelier-map]');
  for(const site of sites.slice(0,2)){
    await form.locator('#admin-atelier-picker').selectOption(site.code);
    await form.getByRole('checkbox',{name:'Seleccionar el punto en el mapa'}).check();
    await mapHost.click({position:{x:100,y:165}});
    const lat=await form.getByLabel('Latitud',{exact:true}).inputValue();
    const lng=await form.getByLabel('Longitud',{exact:true}).inputValue();
    assert.match(lat,/^-?\d+\.\d{6}$/);
    assert.match(lng,/^-?\d+\.\d{6}$/);
    const save=page.waitForResponse(response=>response.request().method()==='PUT'&&response.url().endsWith('/api/admin/ateliers/'+site.code));
    await form.getByRole('button',{name:'Guardar atelier'}).click();
    assert.equal((await save).status(),200);
    await form.getByText('Atelier guardado.',{exact:true}).waitFor();
    const persisted=(await (await fetch(apiPath)).json()).ateliers.find(row=>row.code===site.code);
    assert.equal(Number(persisted.latitude),Number(lat));
    assert.equal(Number(persisted.longitude),Number(lng));
    assert.ok(persisted.directionsUrl.includes(encodeURIComponent(lat+','+lng)));
    console.log('Selección en mapa administrativo y persistencia PostgreSQL en QA:',site.code);
  }
  await page.goto(origin+contact,{waitUntil:'domcontentloaded'});
  const overview=page.getByRole('button',{name:'Ver todos los marcadores'});
  await overview.click();
  const markers=page.locator('[data-atelier-map] .leaflet-marker-icon');
  assert.equal(await markers.count(),2);
  const selectedCode=sites[0].code;
  await page.locator('[data-atelier-map] .leaflet-marker-icon').first().click();
  assert.equal(await page.locator('[data-atelier-choices] button[aria-pressed="true"]').getAttribute('value'),selectedCode);
  assert.match(await page.locator('[data-atelier-map-status]').textContent(),/Ubicación registrada/);
  assert.ok(await page.getByRole('link',{name:/Cómo llegar/}).isVisible());

  // Check the provider wiring without contacting Google or using an account key.
  process.env.GOOGLE_MAPS_EMBED_KEY='qa-local-provider';
  await page.route('https://www.google.com/maps/embed/**',route=>route.fulfill({body:'Mapa de Google en prueba de integración',contentType:'text/plain'}));
  await page.reload({waitUntil:'domcontentloaded'});
  const google=page.locator('[data-atelier-embed]');
  await google.waitFor();
  assert.match(await google.getAttribute('src'),/^https:\/\/www\.google\.com\/maps\/embed\/v1\/place\?/);
  await page.getByRole('button',{name:'Usar mapa alternativo'}).click();
  assert.ok(await google.isHidden());
  await page.getByRole('button',{name:'Usar Google Maps'}).click();
  assert.ok(await google.isVisible());
  assert.deepEqual(errors,[]);
  console.log('Marcadores, indicaciones y selección de proveedor verificados. Google remoto requiere una clave autorizada.');
} finally {
  await browser?.close();
  if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  pool.query=poolQuery;
  await db.query('ROLLBACK');
  db.release();
  await pool.end();
}
