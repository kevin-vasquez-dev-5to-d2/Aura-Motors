import assert from 'node:assert/strict';
import express from 'express';

process.env.PGOPTIONS = ((process.env.PGOPTIONS || '') + ' -c default_transaction_read_only=on').trim();
const { createApp } = await import('../server/app.js');
const { pool } = await import('../server/postgres/db.js');
const { userById } = await import('../server/postgres/middleware/auth.js');
const { closeDbPool } = await import('../server/db.js');
const { inspectExistingSchema } = await import('../server/postgres/schema.js');

const cases = {
  ADMIN: ['/admin/dashboard','/admin/vehicles','/admin/clients','/admin/inquiries','/admin/appointments',
    '/admin/reservations','/admin/reservation-advisors','/admin/sales','/admin/financing','/admin/reports?days=30','/admin/reports?days=365',
    '/admin/reports/export.csv?days=30','/admin/reports/center/catalog','/admin/reports/center?report=ventas','/admin/ateliers','/admin/suppliers','/admin/purchases','/admin/expenses','/admin/profitability',
    '/admin/commissions','/configurador/admin','/admin/mensajes','/admin/db-status','/admin/rentabilidad','/admin/audit','/admin/rewards','/admin/reports/center?report=rewards_miembros','/admin/inteligencia-comercial/leads','/admin/inteligencia-comercial/company','/admin/automations','/admin/experiencia','/admin/reports/center?report=inteligencia_demanda'],
  ASESOR_CONCIERGE: ['/empleado/dashboard','/empleado/clients','/empleado/inquiries','/empleado/appointments',
    '/empleado/reservations','/empleado/sales','/empleado/financing','/empleado/reports','/empleado/reports/center?report=ventas','/empleado/mensajes','/cotizaciones/opciones','/comparaciones-comerciales','/lista-espera','/lista-espera/opciones','/empleado/inteligencia-comercial/leads','/empleado/experiencia','/empleado/reports/center?report=inteligencia_citas'],
  CLIENTE_VIP: ['/mi-aura/overview','/mi-aura/garage','/mi-aura/favoritos','/mi-aura/perfil','/mi-aura/notificaciones',
    '/mi-aura/suscripciones-marcas','/mi-aura/citas','/mi-aura/reservas','/mi-aura/asesor','/mi-aura/cotizaciones','/mi-aura/financiamiento',
    '/mi-aura/configuraciones','/mi-aura/conversaciones','/mi-aura/comparaciones','/mi-aura/lista-espera','/mi-aura/posventa','/mi-aura/trade-in','/mi-aura/documentos-comerciales','/mi-aura/rewards','/mi-aura/experiencia','/public/ateliers','/public/reservations','/cotizaciones','/tasaciones']
};
const server = express();
const principals = new Map();
let listener;
try {
  const info=await inspectExistingSchema({current:true});
  assert.equal((await pool.query('SHOW transaction_read_only')).rows[0].transaction_read_only,'on');
  for(const role of Object.keys(cases)){
    const {rows:[account]}=await pool.query(`SELECT u.id_usuario id FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id
      WHERE r.codigo=$1 AND u.activo AND u.correo_verificado AND NOT u.contacto_crm ORDER BY u.created_at LIMIT 1`,[role]);
    assert.ok(account,'Falta cuenta activa y verificada para '+role);
    principals.set(role,await userById(pool,account.id));
  }
  // La cuenta se obtiene de PostgreSQL. La inyección solo existe en este servidor local de prueba.
  server.use((req,res,next)=>{
    if(!['GET','HEAD'].includes(req.method))return res.sendStatus(405);
    req.user=principals.get(req.get('X-Aura-Test-Role'));
    next();
  });
  server.use(createApp());
  listener=await new Promise(resolve=>{const http=server.listen(0,'127.0.0.1',()=>resolve(http));});
  const origin='http://127.0.0.1:'+listener.address().port;
  const base=origin+'/api';
  for(const [alias,target,asset] of [
    ['/admin/','/admin.html','js/admin/app.js'],
    ['/empleado/','/empleado.html','js/empleado/app.js'],
    ['/mi-aura/','/mi-aura.html','/js/theme.js'],
    ['/configurador/','/pages/studio.html','/js/studio.js'],
    ['/restablecer-contrasena/','/pages/restablecer.html','/js/restablecer.js']
  ]){
    const page=await fetch(origin+alias+'?source=qa%20smoke');
    assert.equal(page.url,origin+target+'?source=qa%20smoke');
    assert.equal(page.status,200);
    assert.match(await page.text(),/Aura Motors/);
    const script=await fetch(new URL(asset,page.url));
    assert.equal(script.status,200,alias+' '+asset);
    await script.arrayBuffer();
  }
  const errors=[];
  for(const [role,paths] of Object.entries(cases)){
    for(const path of paths){
      const response=await fetch(base+path,{headers:{'X-Aura-Test-Role':role}});
      const ok=response.status===200;
      if(!ok)errors.push(role+' '+path+' '+response.status);
      if(ok&&path.includes('export.csv')){
        assert.match(response.headers.get('content-type'),/text\/csv/);
        assert.match(await response.text(),/Código/);
      }else await response.arrayBuffer();
      console.log(response.status,role,path);
    }
  }
  const forbidden=await fetch(base+'/admin/reports',{headers:{'X-Aura-Test-Role':'CLIENTE_VIP'}});
  assert.equal(forbidden.status,403);
  const anonymousResponse=await fetch(base+'/auth/me',{
    headers:{cookie:'aura_sid='+'0'.repeat(64)}
  });
  assert.equal((await anonymousResponse.json()).authenticated,false);
  const catalog=await (await fetch(base+'/public/vehicles')).json();
  assert.ok(catalog.vehicles.length<=info.vehiculos);
  assert.ok(Array.isArray((await (await fetch(base+'/configurador/modelos')).json()).models));
  assert.deepEqual(errors,[]);
} finally {
  if(listener)await new Promise(resolve=>listener.close(resolve));
  await closeDbPool();
}
