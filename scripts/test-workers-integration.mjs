import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtemp, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromeLaunchOptions } from './browser-chrome.js';

const database = process.env.DB_NAME || '';
assert.match(database, /^AuraMotorsQA_Workers_[a-z0-9]+$/i, 'Se exige una copia QA exclusiva.');
assert.equal(process.env.DATABASE_URL || '', '', 'Este ensayo no admite DATABASE_URL.');
assert.ok(['localhost', '127.0.0.1', '::1'].includes(process.env.DB_HOST || 'localhost'));
const require = createRequire(import.meta.url);
const { SMTPServer } = require(process.env.AURA_QA_SMTP_MODULE || 'smtp-server');
const browserModule = process.env.AURA_QA_PLAYWRIGHT_MODULE;
const { chromium } = await import(browserModule ? pathToFileURL(browserModule).href : 'playwright');
const { getDbPool, closeDbPool } = await import('../server/db.js');
const db = getDbPool();
const { rows: [identity] } = await db.query('SELECT current_database() AS name, inet_server_addr()::text AS address');
assert.equal(identity.name, database);
assert.match(identity.address, /^(127\.|::1)/);

async function freePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}

const originPort = await freePort();
const workerPort = await freePort();
const directOrigin = `http://127.0.0.1:${originPort}`;
const website = `http://127.0.0.1:${workerPort}`;
const token = randomBytes(32).toString('hex');
const fixture = randomUUID().slice(0, 8);
const qaData = await mkdtemp(path.join(os.tmpdir(), 'aura-workers-qa-'));
const file = path.resolve(`wrangler.local.qa-${fixture}.json`);
const mailbox = [];
const processes = [];
let browser;
let originProcess;
let smtp;

function start(args, env) {
  const proc = spawn(process.execPath, args, { env, windowsHide: true, stdio: ['ignore','pipe','pipe'] });
  proc.outputForQa = '';
  for (const stream of [proc.stdout,proc.stderr]) stream.on('data', chunk => {
    proc.outputForQa = (proc.outputForQa + chunk.toString().replaceAll(token, '[REDACTADO]')).slice(-3500);
  });
  processes.push(proc);
  return proc;
}

async function stop(proc) {
  if (!proc?.pid || proc.exitCode !== null || proc.signalCode !== null) return;
  const closed = once(proc, 'exit');
  if (process.platform === 'win32') {
    spawnSync('taskkill.exe', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  } else proc.kill('SIGTERM');
  await Promise.race([closed, new Promise(resolve => setTimeout(resolve, 3000))]);
}

async function waitUntil(url, proc) {
  for (let attempt = 0; attempt < 80; attempt++) {
    if (proc.exitCode !== null) throw new Error('Un servidor QA terminó antes de arrancar. ' + proc.outputForQa);
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1000) });
      if (res.ok) {
        await res.body?.cancel();
        return;
      }
      await res.body?.cancel();
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('El servidor QA no respondió. ' + proc.outputForQa);
}

async function call(route, status, { payload, cookie, origin = website, method = payload ? 'POST' : 'GET' } = {}) {
  const headers = { Origin: origin };
  if (cookie) headers.Cookie = cookie;
  if (payload) headers['Content-Type'] = 'application/json';
  const response = await fetch(website + route, {
    method, headers, body: payload && JSON.stringify(payload), signal: AbortSignal.timeout(20000), redirect: 'manual'
  });
  assert.equal(response.status, status, method + ' ' + route);
  assert.equal(response.headers.has('x-aura-origin-token'), false);
  assert.equal(response.headers.has('x-aura-origin-verified'), false);
  return response;
}

const address = role => `worker-${role}-${fixture}@example.invalid`;
const password = () => 'Aa1!' + randomBytes(13).toString('hex');
const userPassword = password();

function mailToken(fileName) {
  const raw = mailbox.at(-1)?.replace(/=\r?\n/g, '') || '';
  const found = raw.match(new RegExp(fileName + '#([a-f0-9]{64})','i'));
  assert.ok(found, 'El correo de prueba debe contener el token del flujo real.');
  return found[1];
}

try {
  smtp = new SMTPServer({
    disabledCommands: ['AUTH','STARTTLS'],
    onRcptTo(recipient, _session, done) {
      done(recipient.address.endsWith('@example.invalid') ? null : new Error('Solo se aceptan destinatarios de QA.'));
    },
    onData(stream, _session, done) {
      const chunks=[];
      stream.on('data', chunk => chunks.push(chunk));
      stream.on('end', () => { mailbox.push(Buffer.concat(chunks).toString('utf8')); done(); });
    }
  });
  smtp.listen(0, '127.0.0.1');
  await once(smtp.server, 'listening');
  const originEnv = { ...process.env, NODE_ENV:'test', PORT:String(originPort), HOST:'127.0.0.1',
    APP_URL:website, AURA_DB_EXPECTED_NAME:database, AURA_WORKER_ORIGIN:'true', AURA_TUNNEL:'false',
    AURA_BACKGROUND_JOBS:'false', AURA_WORKER_ORIGIN_TOKEN:token, AURA_DATA_DIR:qaData,
    SMTP_HOST:'127.0.0.1', SMTP_PORT:String(smtp.server.address().port),
    SMTP_USER:'', SMTP_PASSWORD:'', SMTP_SECURE:'false', MAIL_FROM:'qa@example.invalid' };
  originProcess = start(['server.js'], originEnv);
  const config = {
    name:'aura-motors', main:'workers/index.mjs', compatibility_date:'2026-10-01',
    compatibility_flags:['nodejs_compat'], workers_dev:false, preview_urls:false, send_metrics:false,
    assets:{ directory:'.worker-assets', binding:'ASSETS', html_handling:'none', not_found_handling:'none',
      run_worker_first:['/','/api','/api/*','/uploads/vehicles','/uploads/vehicles/*','/__worker/health'] },
    vars:{ AURA_WORKER_ORIGIN_URL:directOrigin, AURA_WORKER_ORIGIN_TOKEN:token, AURA_WORKER_TEST_LOOPBACK:'true' }
  };
  await writeFile(file,JSON.stringify(config),{flag:'wx',mode:0o600});
  const worker = start(['--env-file=workers/local.env','node_modules/wrangler/bin/wrangler.js','dev','--config',file,
    '--local','--ip','127.0.0.1','--port',String(workerPort)], {...process.env,CI:'true'});
  await waitUntil(website+'/__worker/health',worker);
  const smoke = spawnSync(process.execPath,['scripts/test-workers-local.mjs'],{
    env:{...process.env,AURA_QA_WORKER_URL:website},encoding:'utf8',timeout:45000
  });
  assert.equal(smoke.status,0,smoke.stderr || smoke.error?.message);
  console.log(smoke.stdout.trim());

  const own = await fetch(directOrigin+'/api/auth/me');
  assert.equal(own.status,403);
  await own.body?.cancel();
  const cross = await call('/api/auth/login',403,{payload:{},origin:'https://example.invalid'});
  await cross.body?.cancel();
  console.log('Origen protegido sin token y origen web ajeno rechazado.');

  const clientRegistration = {
    name:'Cliente QA Workers',phone:'8095550100',email:address('cliente'),password:userPassword
  };
  const registered = await call('/api/auth/register',201,{
    payload:{...clientRegistration, roleCode:'ADMIN'}
  });
  const registrationCookie = registered.headers.get('set-cookie');
  for (const flag of [/HttpOnly/i,/Secure/i,/SameSite=Lax/i]) assert.match(registrationCookie,flag);
  const registration = await registered.json();
  assert.equal(registration.authenticated,true);
  assert.equal(registration.user.roleCode,'CLIENTE_VIP');
  assert.equal(Object.hasOwn(registration,'verificationRequired'),false);
  const session = await (await call('/api/auth/me',200,{cookie:registrationCookie.split(';')[0]})).json();
  assert.equal(session.user.id,registration.user.id);
  assert.equal(mailbox.length,0);
  await (await call('/api/auth/register',409,{
    payload:{...clientRegistration, email:clientRegistration.email.toUpperCase(), password:password()}
  })).body?.cancel();
  console.log('Alta inmediata sin correo, cookie, rol cliente y protección de correos existentes.');

  const created = { CLIENTE_VIP: {email:address('cliente'),password:userPassword} };
  for (const role of ['ADMIN','ASESOR_CONCIERGE']) {
    const email=address(role.toLowerCase());
    const pass=password();
    const { rows:[account] }=await db.query(
      "CALL sp_registrar_usuario($1::varchar,$2::varchar,$3::varchar,$4::text,NULL,NULL,NULL,'dark'::enum_tema_visual)",
      ['Cuenta QA Workers '+role,email,'8095550101',pass]
    );
    await db.query('UPDATE usuarios SET rol_id=(SELECT id_rol FROM roles WHERE codigo=$1) WHERE id_usuario=$2',[role,account.p_usuario_id]);
    await db.query('CALL sp_verificar_correo($1::text)',[account.p_token_verificacion]);
    created[role]={email,password:pass};
  }
  const cookies={};
  for (const [role,credentials] of Object.entries(created)) {
    const login=await call('/api/auth/login',200,{payload:credentials});
    const set=login.headers.get('set-cookie');
    for (const flag of [/HttpOnly/i,/Secure/i,/SameSite=Lax/i]) assert.match(set,flag);
    cookies[role]=set.split(';')[0];
    assert.equal((await login.json()).user.roleCode,role);
    assert.equal((await (await call('/api/auth/me',200,{cookie:cookies[role]})).json()).user.roleCode,role);
    console.log('Autenticación real, cookie y sesión:',role);
  }
  await (await call('/api/admin/dashboard',200,{cookie:cookies.ADMIN})).body?.cancel();
  await (await call('/api/empleado/dashboard',200,{cookie:cookies.ASESOR_CONCIERGE})).body?.cancel();
  await (await call('/api/mi-aura/overview',200,{cookie:cookies.CLIENTE_VIP})).body?.cancel();
  await (await call('/api/admin/reports',403,{cookie:cookies.CLIENTE_VIP})).body?.cancel();
  await (await call('/api/admin/expenses',403,{cookie:cookies.ASESOR_CONCIERGE})).body?.cancel();

  for (const [panel, role, event] of [
    ['admin', 'ADMIN', 'sync'], ['empleado', 'ASESOR_CONCIERGE', 'snapshot']
  ]) {
    const sse=await call('/api/'+panel+'/notifications/stream',200,{cookie:cookies[role]});
    assert.match(sse.headers.get('content-type'),/^text\/event-stream/);
    const reader=sse.body.getReader();
    assert.ok(new TextDecoder().decode((await reader.read()).value).includes('event: '+event));
    await reader.cancel();
  }
  const pixel='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/vasAAAAASUVORK5CYII=';
  const image=await (await call('/api/admin/upload-image',201,{cookie:cookies.ADMIN,payload:{dataUrl:'data:image/png;base64,'+pixel}})).json();
  assert.match(image.url,/^\/uploads\/vehicles\//);
  assert.deepEqual(Buffer.from(await (await call(image.url,200)).arrayBuffer()),Buffer.from(pixel,'base64'));
  const selected = await db.query("SELECT id_vehiculo AS id FROM vehiculos WHERE publicado AND estado_inventario='DISPONIBLE' LIMIT 1");
  const audio = Buffer.alloc(44 + 4410);
  audio.write('RIFF'); audio.writeUInt32LE(audio.length - 8, 4); audio.write('WAVEfmt ', 8);
  audio.writeUInt32LE(16, 16); audio.writeUInt16LE(1, 20); audio.writeUInt16LE(1, 22);
  audio.writeUInt32LE(22050, 24); audio.writeUInt32LE(44100, 28); audio.writeUInt16LE(2, 32);
  audio.writeUInt16LE(16, 34); audio.write('data', 36); audio.writeUInt32LE(4410, 40);
  const media = await (await call('/api/multimedia',201,{cookie:cookies.ADMIN,payload:{
    titulo:'Audio técnico QA',tipo:'Ralentí',procedencia:'Prueba aislada',ilustrativo:true,
    vehiculo_id:selected.rows[0].id,archivo:audio.toString('base64')
  }})).json();
  const ranged=await fetch(website+'/api/multimedia/archivo/'+media.id,{headers:{Range:'bytes=0-31',Cookie:cookies.ADMIN}});
  assert.equal(ranged.status,206);
  assert.match(ranged.headers.get('content-range'),/^bytes 0-31\//);
  assert.equal((await ranged.arrayBuffer()).byteLength,32);
  const {rows:[persistedMedia]}=await db.query('SELECT mime,octet_length(contenido) AS bytes FROM recursos_vehiculo WHERE id=$1',[media.id]);
  assert.equal(persistedMedia.mime,'audio/mpeg');
  assert.ok(persistedMedia.bytes>32);
  const report='/api/admin/reports/center/export/';
  const pdf = Buffer.from(await (await call(report+'pdf?report=ventas',200,{cookie:cookies.ADMIN})).arrayBuffer());
  const excel = Buffer.from(await (await call(report+'xlsx?report=ventas',200,{cookie:cookies.ADMIN})).arrayBuffer());
  assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
  assert.equal(excel.subarray(0,2).toString(),'PK');
  console.log('SSE, imagen, FFmpeg, Range HTTP 206, PDF y XLSX a través de Workers.');

  await stop(originProcess);
  const offline=await call('/api/auth/me',503,{cookie:cookies.CLIENTE_VIP});
  assert.match((await offline.json()).error,/no está disponible/);
  originProcess=start(['server.js'],originEnv);
  await waitUntil(website+'/__worker/health',originProcess);
  assert.equal((await (await call('/api/auth/me',200,{cookie:cookies.CLIENTE_VIP})).json()).authenticated,true);
  assert.equal((await (await call(image.url,200)).arrayBuffer()).byteLength,Buffer.from(pixel,'base64').length);
  console.log('Fallo controlado del origen. Sesión y foto reaparecen tras reinicio.');

  const newPassword=password();
  for (let attempt=0;attempt<5;attempt++) {
    await (await call('/api/auth/login',401,{payload:{email:address('cliente'),password:password()}})).body?.cancel();
  }
  const {rows:[lock]}=await db.query(
    'SELECT bloqueado_hasta > now() AS locked FROM usuarios WHERE correo_electronico=$1',[address('cliente')]);
  assert.equal(lock?.locked,true);
  await (await call('/api/auth/login',401,{payload:created.CLIENTE_VIP})).body?.cancel();
  const recovery=await (await call('/api/auth/forgot-password',200,{payload:{email:address('cliente')}})).json();
  assert.ok(!Object.hasOwn(recovery,'token')&&!Object.hasOwn(recovery,'resetUrl'));
  const resetToken=mailToken('restablecer.html');
  await (await call('/api/auth/reset-password',200,{payload:{token:resetToken,newPassword}})).body?.cancel();
  await (await call('/api/auth/login',401,{payload:{email:address('cliente'),password:userPassword}})).body?.cancel();
  const reauthenticated=await call('/api/auth/login',200,{payload:{email:address('cliente'),password:newPassword}});
  const expiringCookie=reauthenticated.headers.get('set-cookie').split(';')[0];
  await reauthenticated.body?.cancel();
  const expired=await db.query(`UPDATE sesiones_usuario SET expira_en=now()-interval '1 hour'
    WHERE access_token_hash=encode(digest($1,'sha256'),'hex')`,[expiringCookie.slice('aura_sid='.length)]);
  assert.equal(expired.rowCount,1);
  assert.equal((await (await call('/api/auth/me',200,{cookie:expiringCookie})).json()).authenticated,false);
  const logout=await call('/api/auth/logout',200,{payload:{},cookie:cookies.ADMIN});
  assert.match(logout.headers.get('set-cookie'),/Expires=/i);
  await logout.body?.cancel();
  assert.equal((await (await call('/api/auth/me',200,{cookie:cookies.ADMIN})).json()).authenticated,false);
  assert.equal(mailbox.length,1);
  console.log('Registro, bloqueo, recuperación, expiración y logout. Solo el correo de recuperación llegó al SMTP local.');

  browser=await chromium.launch(chromeLaunchOptions());
  for (const viewport of [{width:1366,height:900},{width:390,height:844}]) {
    const page=await browser.newPage({viewport});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const externalAssets = new Set(['fonts.googleapis.com','fonts.gstatic.com','cdn.jsdelivr.net','unpkg.com']);
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      const allowed=url.origin===website || (route.request().method()==='GET' && externalAssets.has(url.hostname));
      return allowed ? route.continue() : route.abort();
    });
    await page.goto(website+'/pages/vehiculos.html',{waitUntil:'domcontentloaded',timeout:20000});
    await page.waitForFunction(()=>document.body.innerText.includes('Catálogo'),{timeout:10000});
    assert.match(await page.title(),/Aura Motors/);
    const response=await page.evaluate(async()=>{const r=await fetch('/api/public/vehicles');return [r.status,(await r.json()).vehicles.length];});
    assert.equal(response[0],200);
    assert.ok(response[1]>0);
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('Playwright con Chrome:',viewport.width+'px',response[1]+' vehículos.');
  }
} finally {
  await browser?.close();
  for (const proc of processes.reverse()) await stop(proc);
  if (smtp) await new Promise(resolve => smtp.close(resolve));
  await closeDbPool();
  await unlink(file).catch(error=>{ if (error.code!=='ENOENT') throw error; });
}
