import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.AURA_PLAYWRIGHT_DIR || 'playwright');
const origin = process.env.AURA_QA_URL || 'http://127.0.0.1:4762';
const browser = await chromium.launch({ executablePath: process.env.AURA_QA_CHROME || undefined });
const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
const page = await context.newPage();
const dimensions = [[1920,1080],[1366,768],[768,1024],[390,844],[360,800]];
const errors = [];
let recoveryCalls = 0;
let recoveryMode = 'success';
let registrations = 0;
let sessionRole = null;
const testId = '00000000-0000-4000-8000-000000000001';
const client = {id:testId,name:'Persona de prueba',email:'persona@example.org',role:'cliente',roleCode:'CLIENTE_VIP',emailVerified:true};
page.on('pageerror', error => errors.push(error.message));
await page.route('**/api/auth/recover', async route => {
  recoveryCalls++;
  if (recoveryMode === 'network') return route.abort('internetdisconnected');
  await sleep(230);
  if (recoveryMode === 'server') return route.fulfill({ status: 503, json: { error: 'Servicio temporalmente indisponible.' } });
  return route.fulfill({ json: { message: 'Si la cuenta existe, recibirás un enlace.' } });
});
await page.route('**/api/auth/register', async route => {
  registrations++;
  const { name, email, phone } = route.request().postDataJSON();
  assert.equal(name, 'Persona de prueba');
  assert.equal(email, 'persona@example.org');
  assert.equal(phone, '+44 123 4567');
  await route.fulfill({ status: 201, json: { authenticated:true, user:client } });
});
await page.route('**/api/auth/me', route => {
  if (!sessionRole) return route.fallback();
  return route.fulfill({json:{authenticated:true,user:{id:testId,name:'Persona de prueba',email:'persona@example.org',
    role:sessionRole,roleCode:sessionRole==='cliente'?'CLIENTE_VIP':sessionRole,roleName:sessionRole,
    emailVerified:true,permissions:['vehicles:read','vehicles:write','vehicles:update','cotizaciones:crear','contacto:crear','reserva:crear']}}});
});
await page.addInitScript(() => localStorage.setItem('aura_theme', new URL(location.href).searchParams.get('qaTheme') || 'dark'));

async function fieldError(locator) {
  const described = (await locator.getAttribute('aria-describedby') || '').split(/\s+/);
  for (const id of described) {
    if (!id) continue;
    const note = page.locator('#' + id);
    if ((await note.getAttribute('class') || '').includes('aura-form-error')) return await note.textContent();
  }
  return '';
}

try {
  for (const [width,height] of dimensions) {
    await page.setViewportSize({ width,height });
    for (const theme of ['light','dark']) {
      await page.goto(origin + '/recuperar.html?qaTheme=' + theme);
      const field = page.locator('#rec-email');
      assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
      assert.equal(await field.getAttribute('inputmode'), 'email');
      assert.equal(await field.getAttribute('autocomplete'), 'email');
      assert.equal(await field.getAttribute('aria-invalid'), null);
      await field.fill('persona@');
      assert.equal(await field.getAttribute('aria-invalid'), null);
      await field.press('Tab');
      assert.equal(await field.getAttribute('aria-invalid'), 'true');
      assert.match(await fieldError(field), /correo/i);
      await field.fill('persona@example.org');
      assert.equal(await field.getAttribute('aria-invalid'), null);
      const fit = await page.locator('#rec-form').evaluate(form => {
        const rect = form.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth && form.scrollWidth <= form.clientWidth;
      });
      assert.equal(fit, true);
      console.log(width+'×'+height,theme,'recuperación y estados contextuales');
    }
  }
  const recovery = page.locator('#rec-email');
  await recovery.fill('');
  const before = recoveryCalls;
  await page.locator('#rec-submit').click();
  assert.equal(recoveryCalls,before);
  assert.equal(await recovery.evaluate(element => element === document.activeElement),true);
  await recovery.fill('persona@example.org');
  await recovery.press('Enter');
  await page.locator('#rec-form[aria-busy=true]').waitFor();
  await page.evaluate(() => document.querySelector('#rec-form').requestSubmit());
  await page.getByText('Si la cuenta existe, recibirás un enlace.', { exact: true }).waitFor();
  assert.equal(recoveryCalls,before+1);
  for (const [mode,message] of [['server','Servicio temporalmente indisponible.'],['network','No se pudo conectar. Revisa tu conexión y vuelve a intentar.']]) {
    recoveryMode = mode;
    await page.locator('#rec-submit').click();
    await page.getByText(message,{exact:true}).waitFor();
    assert.equal(await recovery.inputValue(),'persona@example.org');
  }

  await page.setViewportSize({width:390,height:844});
  await page.goto(origin + '/?qaTheme=light');
  const authTrigger = page.locator('.auth-open-btn').first();
  await authTrigger.focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.id),'auth-modal-close');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(() => document.activeElement.closest('#auth-modal')?.id),'auth-modal');
  await page.keyboard.press('Escape');
  assert.ok(await authTrigger.evaluate(el => document.activeElement===el));
  await authTrigger.click();
  const login = page.locator('#login-identifier');
  assert.equal(await login.getAttribute('autocomplete'),'username');
  assert.equal(await page.locator('#login-password').getAttribute('autocomplete'),'current-password');
  await page.locator('#auth-tab-register').click();
  const name = page.locator('#reg-name');
  const phone = page.locator('#reg-phone');
  const password = page.locator('#reg-password');
  const confirmation = page.locator('#reg-password-confirm');
  const rules = page.locator('#auth-register-form [data-aura-password-rules]');
  await rules.getByText(/Mínimo 8 caracteres/).waitFor();
  assert.match(await rules.textContent(), /72 bytes/);
  assert.doesNotMatch(await rules.textContent(), /mayúscula|minúscula/i);
  assert.equal(await phone.getAttribute('inputmode'),'tel');
  assert.equal(await name.getAttribute('autocomplete'),'name');
  await name.fill('Persona de prueba');
  await phone.fill('+12');
  await phone.press('Tab');
  assert.match(await fieldError(phone), /7 a 15 dígitos/);
  await phone.fill('+44 123 4567');
  assert.equal(await phone.getAttribute('aria-invalid'),null);
  const email = page.locator('#reg-email');
  await page.evaluate(() => navigator.clipboard.writeText('persona@example.org'));
  await email.focus();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
  assert.equal(await email.inputValue(),'persona@example.org');
  await password.fill('abcdefgh');
  assert.equal(await rules.locator('[data-criterion=len]').getAttribute('data-complete'),'true');
  await confirmation.fill('diferente');
  await confirmation.press('Tab');
  assert.match(await fieldError(confirmation),/no coinciden/);
  await page.locator('#auth-register-form button[type=submit]').click();
  assert.equal(registrations,0);
  await confirmation.fill('abcdefgh');
  assert.equal(await confirmation.getAttribute('aria-invalid'),null);
  await page.locator('#auth-register-form button[type=submit]').click();
  await page.locator('#auth-modal').waitFor({state:'hidden'});
  await page.locator('#aura-auth-toast').getByText('¡Cuenta creada! Bienvenido, Persona de prueba.').waitFor();
  await page.locator('.aura-account summary').click();
  await page.locator('.aura-account').getByRole('link',{name:/Mi Aura Concierge/i}).waitFor();
  assert.equal(registrations,1);

  const emailToken = 'a'.repeat(64);
  await page.route('**/api/auth/verify', route => {
    assert.equal(route.request().postDataJSON().token,emailToken);
    return route.fulfill({json:{ok:true}});
  });
  await page.route('**/api/auth/reset-password/verify?*', route => {
    assert.equal(new URL(route.request().url()).searchParams.get('token'),emailToken);
    return route.fulfill({json:{valid:true,maskedEmail:'pe***@example.org',roleName:'Cliente'}});
  });
  await page.goto(origin+'/verificar.html');
  for (const link of ['/verificar.html#','/verificar.html?token=']) {
    await page.goto(origin+link+emailToken);
    await page.locator('#ver-success-panel').waitFor();
    assert.equal(page.url(),origin+'/verificar.html');
  }
  for (const link of ['/restablecer.html#','/pages/restablecer.html?resetToken=']) {
    await page.goto(origin+link+emailToken);
    await page.locator('#rst-verified-account').waitFor();
    assert.equal(page.url(),origin+'/pages/restablecer.html');
  }
  await page.locator('#rst-confirm-form').evaluate(form => {
    const row = document.createElement('div');
    row.innerHTML = '<input required type="email" name="additionalEmail">';
    form.append(row);
  });
  await page.waitForFunction(() => document.querySelector('[name=additionalEmail]')?.inputMode === 'email');


  sessionRole = 'ADMIN';
  await page.route('**/api/admin/**', route => route.fulfill({json:{items:[],counts:{},notifications:[],records:[]}}));
  await page.setViewportSize({width:1366,height:768});
  await page.goto(origin + '/admin.html?qaTheme=dark');
  await page.locator('#admin-app-view').waitFor();
  await page.evaluate(() => window.AuraAdmin.openVehicleFormModal(null));
  const vehicle = page.locator('#vehicle-crud-form');
  const vin = vehicle.locator('[name=vin]');
  const price = vehicle.locator('[name=priceNumeric]');
  assert.equal(await vehicle.locator('[name=year]').getAttribute('min'),'1990');
  assert.equal(await vehicle.locator('[name=year]').getAttribute('max'),'2030');
  await vin.fill('10A');
  await vin.press('Tab');
  assert.match(await fieldError(vin), /11 letras o números/);
  await vin.fill('0000123456789');
  assert.equal(await vin.getAttribute('aria-invalid'),null);
  assert.equal(await vin.inputValue(),'0000123456789');
  assert.equal(await price.getAttribute('inputmode'),'decimal');
  await price.fill('99999');
  await price.press('Tab');
  assert.match(await fieldError(price), /100000/);
  await price.fill('100000.50');
  assert.equal(await price.getAttribute('aria-invalid'),null);

  sessionRole = 'ASESOR_CONCIERGE';
  await page.route('**/api/empleado/**', route => route.fulfill({json:{quotes:[],conversations:[],items:[],notifications:[]}}));
  await page.route('**/api/cotizaciones/opciones', route => route.fulfill({json:{
    clientes:[{id:testId,nombre:'Cliente QA'}],vehiculos:[{id:testId,nombre:'Vehículo QA'}],
    monedas:[{codigo:'RD'}],rewards:[],oportunidades:[]
  }}));
  await page.goto(origin + '/empleado.html?qaTheme=light');
  await page.locator('#emp-app-view').waitFor();
  await page.evaluate(() => window.AuraEmployee.modules.cotizaciones(document.querySelector('#emp-viewport')));
  await page.locator('#emp-qt-new-btn').click();
  const quote = page.locator('#emp-qt-form');
  await quote.getByText('Selecciona un cliente y un vehículo para continuar.').waitFor();
  await quote.locator('button[type=submit]').first().click();
  assert.match(await fieldError(quote.locator('[name=cliente]')), /opción/);
  await quote.locator('[name=cliente]').selectOption(testId);
  await quote.getByText('Selecciona un vehículo para continuar.').waitFor();
  await quote.locator('[name=vehiculo]').selectOption(testId);
  assert.equal(await quote.locator('#emp-qt-help').isVisible(),false);

  sessionRole = 'cliente';
  let simulations = 0;
  await page.route('**/api/mi-aura/financiamiento', route => {
    if (route.request().method() === 'GET') return route.fulfill({json:{financing:[],
      financingPlans:[{months:36,annualRate:9.5,preferred:true},{months:48,annualRate:10}],
      defaultDownPaymentPct:20,minDownPaymentPct:15,maxDownPaymentPct:60}});
    simulations++;
    if (simulations === 1) return route.fulfill({status:400,json:{error:'Revisa la inicial y vuelve a calcular.'}});
    const {months,save} = route.request().postDataJSON();
    assert.equal(months,48);
    assert.equal(save,false);
    return route.fulfill({json:{quote:{monthly:1234,loanAmount:20000,annualRatePct:10,totalInterest:900},schedule:[]}});
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto(origin + '/mi-aura.html?tab=financiamiento&qaTheme=light');
  const finance = page.locator('#ma-fin-form');
  await finance.waitFor();
  assert.match(await page.locator('#ma-fin-limits').textContent(), /Ingresa entre/);
  const initial = finance.locator('#ma-fin-down');
  const validInitial = await initial.inputValue();
  assert.equal(await initial.getAttribute('inputmode'),'decimal');
  await initial.fill('0');
  await finance.locator('#ma-fin-calc-btn').click();
  assert.equal(simulations,0);
  assert.match(await fieldError(initial), /igual o mayor/);
  await initial.fill(validInitial);
  await finance.locator('#ma-fin-months').selectOption('48');
  assert.equal(await finance.locator('#ma-fin-rate').inputValue(),'10');
  await finance.locator('#ma-fin-calc-btn').click();
  await page.getByText('Revisa la inicial y vuelve a calcular.',{exact:true}).waitFor();
  assert.equal(await initial.inputValue(),validInitial);
  await finance.locator('#ma-fin-calc-btn').click();
  await page.locator('#ma-fin-preview').getByText(/Cuota Estimada/).waitFor();
  assert.equal(simulations,2);

  let appointmentPosts = 0;
  let slotsAvailable = false;
  const scheduledAt = new Date(Date.now()+2*86400000).toISOString();
  await page.route('**/api/mi-aura/citas', route => {
    if (route.request().method() === 'GET') return route.fulfill({json:{appointments:[]}});
    appointmentPosts++;
    assert.equal(route.request().postDataJSON().scheduledAt,scheduledAt);
    return route.fulfill({status:201,json:{ok:true}});
  });
  await page.route('**/api/mi-aura/calendario/disponibilidad?*', route => route.fulfill({json:{
    slots:[{scheduledAt,time:'10:00',available:slotsAvailable}]
  }}));
  await page.goto(origin + '/mi-aura.html?tab=citas&qaTheme=dark');
  const appointment = page.locator('#ma-appt-form');
  await appointment.getByText('No hay horarios disponibles. Elige otra fecha.').waitFor();
  assert.ok(await appointment.locator('button[type=submit]').isDisabled());
  assert.equal(appointmentPosts,0);
  slotsAvailable = true;
  await appointment.locator('#ma-appt-type').selectOption('VISITA_PRIVADA');
  await appointment.getByText('Selecciona un horario disponible para confirmar.').waitFor();
  await appointment.locator('#ma-appt-slot').selectOption(scheduledAt);
  await appointment.locator('button[type=submit]').click();
  await page.getByText('Cita confirmada en la agenda del Atelier.',{exact:true}).waitFor();
  assert.equal(appointmentPosts,1);

  await page.route('**/api/mi-aura/rewards', route => route.fulfill({json:{
    member:{name:'Persona de prueba',level_id:1,available:100},
    catalog:[{id:testId,name:'Recompensa QA',points:350,eligible:false,ineligible_reason:'points',missing_points:250}],
    history:[],redemptions:[],campaigns:[],levels:[],referrals:{},policy:{}
  }}));
  await page.goto(origin+'/mi-aura.html?tab=rewards&qaTheme=light');
  await page.getByText(/Te faltan 250 puntos para este canje/).waitFor();

  const user = {id:testId,name:'Persona de prueba',email:'persona@example.org',phone:'+1 809 555 0100',role:'cliente'};
  let profileSaves = 0;
  await page.route('**/api/mi-aura/perfil', route => {
    if (route.request().method() === 'GET') {
      return route.fulfill({json:{user,client:{city:'Santo Domingo',preferredContact:'WhatsApp'}}});
    }
    profileSaves++;
    assert.deepEqual(route.request().postDataJSON(),{
      name:user.name,phone:user.phone,city:'Santiago',preferredContact:'Correo'
    });
    return route.fulfill({status:503,json:{error:'Perfil temporalmente indisponible.'}});
  });
  await page.goto(origin+'/mi-aura.html?tab=perfil');
  const profilePhone = page.locator('#ma-prof-phone');
  await profilePhone.fill('+1');
  await profilePhone.press('Tab');
  assert.match(await fieldError(profilePhone),/7 a 15 dígitos/);
  await page.locator('#ma-prof-form button[type=submit]').click();
  assert.equal(profileSaves,0);
  await profilePhone.fill(user.phone);
  assert.equal(await page.locator('#ma-prof-doc').getAttribute('readonly'),'');
  await page.locator('#ma-prof-city').fill('Santiago');
  await page.locator('#ma-prof-contact').selectOption('Correo');
  await page.locator('#ma-prof-form button[type=submit]').click();
  await page.locator('#ma-prof-error').getByText('Perfil temporalmente indisponible.').waitFor();
  assert.ok(await page.locator('#ma-prof-form button[type=submit]').isEnabled());
  assert.equal(profileSaves,1);

  const headers = { 'content-type':'application/json', origin };
  const inventory = await (await fetch(origin+'/api/public/vehicles')).json();
  const published = inventory.vehicles.find(item => item.status==='Disponible');
  assert.ok(published,'La base de prueba debe tener un vehículo publicado y disponible.');
  let reservationPosts = 0;
  await page.route('**/api/public/reservations', async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    reservationPosts++;
    assert.equal(route.request().postDataJSON().vehicleId,published.id);
    await sleep(150);
    return route.fulfill({status:201,json:{reservation:{id:testId,code:'RES-QA',status:'Confirmada',vehicleTitle:'Vehículo QA',atelier:'Atelier QA'}}});
  });
  await page.goto(origin+'/?qaTheme=dark');
  await page.waitForFunction(() => !!window.AuraAuth?.getUser() && !!window.AuraVehicleUI);
  await page.evaluate(record => window.AuraVehicleUI.openVehicleDetail(record), published);
  await page.locator('#detail-cta-purchase-reservation').click();
  const reserveDate = page.locator('#detail-reservation-date');
  await reserveDate.fill('2000-01-01T10:00');
  await reserveDate.press('Tab');
  assert.match(await fieldError(reserveDate),/futuras/);
  await page.locator('#detail-reservation-submit').click();
  assert.equal(reservationPosts,0);
  await reserveDate.fill(scheduledAt.slice(0,16));
  await page.locator('#detail-reservation-submit').click();
  await page.getByText(/RES-QA/).first().waitFor();
  assert.equal(reservationPosts,1);
  const rejects = [
    ['/api/auth/login',{email:'sin-dominio',password:'prueba'},401],
    ['/api/auth/register',{name:'QA',email:'persona@example.org',phone:'+1',password:'abcdefgh'},400],
    ['/api/auth/register',{name:'QA de prueba',email:'persona@example.org',phone:'+1 809 555 0100',password:'a'.repeat(73)},400],
    ['/api/auth/reset-password',{token:'a'.repeat(64),newPassword:'corta'},400],
    ['/api/public/financing-simulations',{vehicleId:published.id,downPayment:0,months:0},400],
    ['/api/public/financing-simulations',{vehicleId:published.id,downPayment:-1,months:48},400],
    ['/api/public/reservations',{vehicleId:'mal',scheduledAt:'ayer'},401],
    ['/api/admin/vehicles',{year:1000,priceNumeric:-1},401],
    ['/api/cotizaciones',{cliente:'mal'},401]
  ];
  for (const [route,body,status] of rejects) {
    const result = await fetch(origin+route,{method:'POST',headers,body:JSON.stringify(body)});
    assert.equal(result.status,status,route);
    console.log(route,status);
  }
  assert.deepEqual(errors,[]);
  console.log('Acceso, registro, recuperación, vehículo, cotización, financiamiento, citas, recompensas y reservas verificados.');
} finally {
  await browser.close();
}
