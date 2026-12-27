import assert from 'node:assert/strict';
import { chromeLaunchOptions } from './browser-chrome.js';
import { randomBytes, createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';

if (!/^AuraMotorsQA_[A-Za-z0-9_]+$/.test(process.env.DB_NAME ?? '') || process.env.DATABASE_URL) {
  throw new Error('Define DB_NAME con el nombre de una copia QA local existente.');
}
const {pool}=await import('../server/postgres/db.js');
const {createApp}=await import('../server/app.js');
const db=await pool.connect();
const originalQuery=pool.query;
const adminPath='/api/admin/reports/center';
const employeePath='/api/empleado/reports/center';
const output=process.env.AURA_REPORT_QA_OUTPUT;
let listener, browser;

try {
  const {rows:[identity]}=await db.query('SELECT current_database() name,inet_server_addr()::text address');
  assert.equal(identity.name,process.env.DB_NAME);
  assert.match(identity.address,/^(127\.|::1)/);
  const {rows:accounts}=await db.query(`SELECT u.id_usuario id,u.nombre_completo name,r.codigo role,
    (SELECT count(*) FROM ventas s WHERE s.asesor_id=u.id_usuario) ventas,
    (SELECT count(*) FROM perfiles_crm p WHERE p.asesor_id=u.id_usuario) cartera
    FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id
    WHERE u.activo AND u.correo_verificado AND r.codigo IN ('ADMIN','ASESOR_CONCIERGE','CLIENTE_VIP')
    ORDER BY ventas DESC,cartera DESC,u.created_at`);
  const admin=accounts.find(account=>account.role==='ADMIN');
  const clients=accounts.filter(account=>account.role==='CLIENTE_VIP');
  const [client]=clients;
  const [first,second]=accounts.filter(account=>account.role==='ASESOR_CONCIERGE');
  assert.ok(admin&&client&&first&&second,'Se requieren dos cuentas de asesor existentes, administración y un cliente.');

  // The HTTP middleware reads real session records within this rollback-only transaction.
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
  const token=new Map();
  const digest=value=>createHash('sha256').update(value).digest('hex');
  for(const {id} of [admin,first,second,...clients]){
    const access=randomBytes(32).toString('hex');
    token.set(id,access);
    await db.query(`INSERT INTO sesiones_usuario(usuario_id,access_token_hash,refresh_token_hash,expira_en)
      VALUES($1,$2,$3,now()+interval '15 minutes')`,[id,digest(access),digest(randomBytes(32))]);
  }
  let pending=Promise.resolve();
  pool.query=(...args)=>{
    const result=pending.then(()=>db.query(...args));
    pending=result.catch(()=>{});
    return result;
  };
  listener=await new Promise(resolve=>{const server=createApp().listen(0,'127.0.0.1',()=>resolve(server));});
  const origin='http://127.0.0.1:'+listener.address().port;
  async function request(route, as, expected=200) {
    const response=await fetch(origin+route,{headers:as?{cookie:'aura_sid='+token.get(as.id)}:{}});
    assert.equal(response.status,expected,route);
    return response;
  }
  const get=async(...args)=>(await request(...args)).json();
  const permitted=['ventas','clientes','oportunidades','seguimientos','cotizaciones','financiamientos','citas','pruebas','entregas','comisiones','rendimiento','metas','comercial','inteligencia_conversion','inteligencia_citas',
    'rewards_cartera','rewards_beneficios_propios','rewards_reactivar','rewards_referidos'];
  const confidential=new Set(['base','adquisicion','directos','comision','bruto','comercial','margen','costo','proveedor','empleado_id','empleado','detalle']);
  const administrative=['rentabilidad','gastos','ingresos','compras','costos_inventario','actividad','inventario','proveedores'];
  const period=await db.query("SELECT to_char(now() AT TIME ZONE 'America/Santo_Domingo','YYYY')||'-01-01' inicio,(now() AT TIME ZONE 'America/Santo_Domingo')::date::text fin");
  const {inicio,fin}=period.rows[0];
  const endpoint=(root,report,suffix='',more={})=>root+suffix+'?'+new URLSearchParams({report,...more});

  assert.match(await (await request('/pages/contacto.html')).text(),/data-atelier-map/);
  await request(adminPath+'/catalog',null,401);
  await request(employeePath+'/catalog',client,403);
  const {rows:[sale]}=await db.query(`SELECT id_venta id FROM ventas
    WHERE ($1::uuid IS NULL OR id_venta=$1) ORDER BY vendido_en DESC LIMIT 1`,[process.env.AURA_REPORT_EXPEDIENTE_ID||null]);
  assert.ok(sale,'La venta del expediente debe existir en la copia QA.');
  const dossier='/api/admin/documentos-comerciales/expediente/'+sale.id;
  async function checkPdf(route,account,filename,disposition='attachment'){
    const response=await request(route,account);
    assert.match(response.headers.get('content-type'),/^application\/pdf\b/);
    assert.equal(response.headers.get('cache-control'),'private, no-store');
    assert.equal(response.headers.get('content-disposition'),disposition+'; filename="'+filename+'.pdf"');
    const bytes=Buffer.from(await response.arrayBuffer());
    assert.match(bytes.subarray(0,8).toString(),/^%PDF-/);
    assert.match(bytes.subarray(-32).toString(),/%%EOF\s*$/);
    if(output)await writeFile(path.join(output,'qa-documento-'+filename+'.pdf'),bytes);
  }
  await checkPdf(dossier,admin,'aura-expediente');
  await request(dossier,null,401);
  await request(dossier,client,403);
  await request(dossier.replace(sale.id,'invalid-id'),admin,400);
  await request(dossier.replace(sale.id,'00000000-0000-4000-8000-000000000000'),admin,404);
  const documentRoot='/api/mi-aura/documentos-comerciales';
  const kinds=new Set();
  let clientDocument;
  for(const owner of clients){
    const {documents}=await get(documentRoot,owner);
    for(const document of documents){
      if(kinds.has(document.kind))continue;
      const href=`${documentRoot}/${document.kind}/${document.id}`;
      await checkPdf(href,owner,'aura-'+document.kind);
      await request(href,first,403);
      const stranger=clients.find(candidate=>candidate.id!==owner.id);
      if(stranger)await request(href,stranger,404);
      if(!clientDocument&&document.kind==='financiamiento')clientDocument={owner,href};
      kinds.add(document.kind);
    }
  }
  await request(documentRoot+'/expediente/'+sale.id,client,404);
  console.log('Expediente y documentos PostgreSQL comprobados:',[...kinds].sort().join(', '));
  const {rows:[quote]}=await db.query(`SELECT id,numero,cliente_id FROM cotizaciones
    WHERE emitida_en IS NOT NULL AND cliente_id=ANY($1::uuid[]) ORDER BY emitida_en DESC LIMIT 1`,[clients.map(account=>account.id)]);
  if(quote){
    const href='/api/cotizaciones/'+quote.id+'/pdf';
    await checkPdf(href,clients.find(account=>account.id===quote.cliente_id),'Aura-Motors-COT-'+quote.numero,'inline');
    const stranger=clients.find(account=>account.id!==quote.cliente_id);
    if(stranger)await request(href,stranger,404);
    console.log('Cotización formal comprobada en la cuenta titular.');
  }
  for(const adviser of [first,second]){
    await request(dossier,adviser,403);
    for(const suffix of ['/catalog','/options','','/print','/export/csv','/export/xlsx','/export/pdf']) {
      await request(endpoint(adminPath,'ventas',suffix),adviser,403);
    }
    for(const suffix of ['/reports','/reports/export.csv']) await request('/api/admin'+suffix,adviser,403);
    for(const report of administrative){
      for(const suffix of ['/options','','/print','/export/csv','/export/xlsx','/export/pdf']) {
        await request(endpoint(employeePath,report,suffix),adviser,403);
      }
    }
    const other=adviser===first?second:first;
    for(const [field,value] of Object.entries({empleado_id:other.id,advisorId:other.id,record:other.id,group:'empleado',base:'1'})){
      for(const suffix of ['','/print','/export/pdf']) await request(endpoint(employeePath,'ventas',suffix,{[field]:value}),adviser,403);
    }
    await request(endpoint(employeePath,'ventas','/options',{empleado_id:other.id}),adviser,403);
    await request('/api/empleado/reports?empleado_id='+other.id,adviser,403);
    await request(endpoint(employeePath,'ventas','/export/html'),adviser,404);
    await request(endpoint(employeePath,'ventas')+'&page=1&page=2',adviser,400);
  }
  console.log('403/401 verificados en ambos roles, filtros ajenos, reportes administrativos y formatos no habilitados.');

  for(const [account,root] of [[admin,adminPath],[first,employeePath],[second,employeePath]]){
    const personal=root===employeePath;
    const {reports}=await get(root+'/catalog',account);
    if(personal) assert.deepEqual(reports.map(report=>report.key),permitted);
    else assert.ok(administrative.every(key=>reports.some(report=>report.key===key)));
    for(const report of reports) {
      const endpointFor=(suffix='',more={})=>endpoint(root,report.key,suffix,more);
      const options=await get(endpointFor('/options'),account);
      assert.deepEqual(Object.keys(options).sort(),[...report.filters].sort());
      if(personal){
        for(const column of report.columns)assert.ok(!confidential.has(column.key),report.key+' '+column.key);
        assert.ok(!Object.hasOwn(options,'empleado_id'));
      }
      const visualSample=(account===admin&&report.key==='rentabilidad')||(account===first&&report.key==='ventas');
      const group=visualSample?{group:'marca'}:{};
      const preview=await get(endpointFor('',group),account);
      const staticQuery={...group,period:'custom',from:preview.period.from,to:preview.period.to,fingerprint:preview.fingerprint};
      const print=await get(endpointFor('/print',staticQuery),account);
      assert.equal(print.generatedBy,account.name);
      assert.deepEqual(print.summary,preview.summary);
      assert.deepEqual(print.groups,preview.groups);
      assert.deepEqual(print.rows.slice(0,preview.pageSize),preview.rows);
      assert.equal(print.rows.length,preview.summary.registros);
      const csv=await (await request(endpointFor('/export/csv',staticQuery),account)).text();
      assert.equal(csv.split(/\r?\n/,1)[0],report.columns.map(column=>'"'+column.label+'"').join(','));
      const csvCells=[...csv.matchAll(/"((?:""|[^"])*)"(?=,|\r\n|$)/g)].map(match=>match[1].replaceAll('""','"'));
      assert.deepEqual(csvCells.slice(report.columns.length),print.rows.flatMap(row=>report.columns.map(column=>{
        const value=row[column.key];
        if(value==null)return '';
        if(column.type==='date')return String(value).slice(0,10);
        return column.type==='money'||column.type==='number'?String(value):String(value).replace(/^[\s\uFEFF]*[=+\-@\t\r\n]/,"'$&");
      })));
      const workbook=new ExcelJS.Workbook();
      await workbook.xlsx.load(await (await request(endpointFor('/export/xlsx',staticQuery),account)).arrayBuffer());
      assert.ok(workbook.worksheets.every(sheet=>['Resumen','Resultados','Agrupación'].includes(sheet.name)));
      assert.equal(workbook.getWorksheet('Resumen').getCell('B3').value,account.name);
      const resultSheet=workbook.getWorksheet('Resultados');
      assert.deepEqual(resultSheet.getRow(1).values.slice(1),report.columns.map(column=>column.label));
      print.rows.forEach((row,index)=>report.columns.forEach((column,ci)=>{
        const actual=resultSheet.getRow(index+2).getCell(ci+1).value;
        const value=row[column.key];
        const expected=value==null?null:column.type==='date'?new Date(value).toISOString():column.type?Number(value):String(value);
        assert.deepEqual(actual instanceof Date?actual.toISOString():actual,expected,report.key+' '+column.key);
      }));
      const pdf=await request(endpointFor('/export/pdf',staticQuery),account);
      const bytes=Buffer.from(await pdf.arrayBuffer());
      assert.match(bytes.subarray(0,8).toString(),/^%PDF-/);
      if(output&&visualSample) {
        await writeFile(path.join(output,account===admin?'reportes-qa-admin.pdf':'reportes-qa-asesor.pdf'),bytes);
      }
    }
    console.log(personal?(account===first?'Asesor 1':'Asesor 2'):'Administración',reports.length,'reportes en API y PDF, XLSX, CSV e impresión.');
  }

  const totals=async(account,report,sql,args=[])=>{
    const data=await get(endpoint(account===admin?adminPath:employeePath,report),account);
    const {rows:[expected]}=await db.query(sql,[inicio,fin,...args]);
    assert.equal(data.summary.registros,expected.registros,report);
    assert.equal(data.summary.monto,expected.monto,report);
    return data;
  };
  const filterDay=column=>`(${column} AT TIME ZONE 'America/Santo_Domingo')::date BETWEEN $1::date AND $2::date`;
  const sum=(sql,amount)=>`SELECT count(*)::int registros,sum(${amount})::text monto ${sql}`;
  const where=filterDay('vendido_en');
  const sales=await totals(admin,'ventas',sum('FROM ventas WHERE '+where,'precio_rd'));
  const pay=await totals(admin,'comisiones',sum('FROM comisiones_ventas WHERE '+filterDay('fecha'),'importe_rd'));
  assert.ok(sales.summary.registros>0);
  assert.ok(pay.summary.registros>0,'Usa una copia QA con al menos una comisión registrada.');
  const allBranches=await get(endpoint(adminPath,'inventario','/options'),admin);
  assert.equal(allBranches.sede.length,(await db.query('SELECT count(DISTINCT sede_id)::int count FROM vehiculos')).rows[0].count);
  const ownSales=[];
  const ownClients=[];
  for(const adviser of [first,second]){
    const mine=await totals(adviser,'ventas',sum('FROM ventas WHERE '+where+' AND asesor_id=$3','precio_rd'),[adviser.id]);
    ownSales.push(mine.rows.map(row=>row.id));
    const mineClients=await get(endpoint(employeePath,'clientes'),adviser);
    ownClients.push(mineClients.rows.map(row=>row.id));
    const expectedClients=(await db.query('SELECT usuario_id FROM perfiles_crm p JOIN usuarios u ON u.id_usuario=p.usuario_id JOIN roles r ON r.id_rol=u.rol_id WHERE p.asesor_id=$3 AND r.codigo=\'CLIENTE_VIP\' AND '+filterDay('u.created_at'),[inicio,fin,adviser.id])).rows;
    assert.deepEqual(ownClients.at(-1).sort(),expectedClients.map(row=>row.usuario_id).sort());
    await totals(adviser,'comisiones',sum('FROM comisiones_ventas WHERE '+filterDay('fecha')+' AND asesor_id=$3','importe_rd'),[adviser.id]);
    await totals(adviser,'financiamientos',sum('FROM simulaciones_financiamiento WHERE '+filterDay('created_at')+' AND asesor_id=$3','precio_snapshot_rd-entrada_inicial_rd'),[adviser.id]);
    const selected=await get(endpoint(adminPath,'ventas','',{empleado_id:adviser.id}),admin);
    assert.equal(selected.summary.monto,mine.summary.monto);
    assert.equal(selected.summary.registros,mine.summary.registros);
  }
  assert.ok(ownSales.flat().length>0&&ownClients.every(rows=>rows.length>0));
  assert.ok(ownSales[0].every(id=>!ownSales[1].includes(id)));
  assert.ok(ownClients[0].every(id=>!ownClients[1].includes(id)));
  for(const [i,adviser] of [first,second].entries()){
    const clientId=ownClients[1-i][0];
    for(const suffix of ['','/print','/export/pdf','/export/xlsx','/export/csv']){
      await request(endpoint(employeePath,'clientes',suffix,{cliente_id:clientId}),adviser,403);
    }
    const personalSummary=await get('/api/empleado/reports?days=365',adviser);
    assert.ok(personalSummary.recentPersonalSales.every(sale=>Object.keys(sale).every(key=>
      ['code','soldAt','clientName','vehicleTitle','paymentMethod','salePrice'].includes(key))));
  }
  const existingSale=(await db.query(`SELECT s.asesor_id,a.codigo_sede,b.slug,m.id_modelo, s.metodo_pago::text pago
    FROM ventas s JOIN sedes_ateliers a ON a.id_sede=s.sede_id JOIN vehiculos v ON v.id_vehiculo=s.vehiculo_id
    JOIN modelos m ON m.id_modelo=v.modelo_id JOIN marcas b ON b.id_marca=m.marca_id WHERE s.asesor_id=$1 LIMIT 1`,[first.id])).rows[0];
  const combo={empleado_id:first.id,sede:existingSale.codigo_sede,marca_id:existingSale.slug,modelo_id:existingSale.id_modelo,pago:existingSale.pago};
  const combined=await get(endpoint(adminPath,'ventas','',combo),admin);
  const sqlCombined=(await db.query(sum('FROM ventas s JOIN vehiculos v ON v.id_vehiculo=s.vehiculo_id JOIN sedes_ateliers a ON a.id_sede=s.sede_id WHERE '+where+' AND s.asesor_id=$3 AND a.codigo_sede=$4 AND v.modelo_id=$5 AND s.metodo_pago::text=$6','s.precio_rd'),[inicio,fin,first.id,combo.sede,combo.modelo_id,combo.pago])).rows[0];
  assert.equal(combined.summary.monto,sqlCombined.monto);
  assert.equal(combined.summary.registros,sqlCombined.registros);
  await request(endpoint(adminPath,'ventas','/export/xlsx',{...combo,fingerprint:'obsoleta'}),admin,409);
  const inventory=await get(endpoint(employeePath,'comercial'),first);
  assert.equal(inventory.summary.registros,(await db.query("SELECT count(*)::int count FROM vehiculos v JOIN sedes_ateliers a ON a.id_sede=v.sede_id WHERE v.publicado AND v.estado_inventario='DISPONIBLE' AND a.activa")).rows[0].count);
  assert.ok(!Object.hasOwn(inventory.summary,'monto')&&inventory.groups.every(group=>!Object.hasOwn(group,'monto')));
  console.log('Ventas, clientes, financiamientos, comisiones e inventario contrastados con SQL, incluido filtro combinado y aislamiento cruzado.');

  if(process.env.AURA_REPORT_BROWSER_MODULE){
    const require=createRequire(path.resolve(process.env.AURA_REPORT_BROWSER_MODULE));
    const {chromium}=require('playwright-core');
    const axe=require('axe-core');
    const cachedTailwind=process.env.AURA_REPORT_TAILWIND ? await readFile(process.env.AURA_REPORT_TAILWIND,'utf8') : null;
    browser=await chromium.launch(chromeLaunchOptions());
    for(const [account,screen,width,theme] of [[admin,'admin',1440,'dark'],[first,'empleado',390,'light']]){
      const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce',acceptDownloads:true});
      const failures=[];
      page.on('pageerror',error=>failures.push(error.message));
      page.on('console',message=>{
        const {url}=message.location();
        if(message.type()==='error'&&url.startsWith(origin)) failures.push(new URL(url).pathname+' '+message.text());
      });
      page.on('response',response=>{if(response.url().startsWith(origin+'/api/')&&response.status()>=400)failures.push(response.status()+' '+new URL(response.url()).pathname);});
      page.on('requestfailed',request=>{if(request.url().startsWith(origin+'/api/')&&request.failure()?.errorText!=='net::ERR_ABORTED')failures.push(new URL(request.url()).pathname);});
      await page.addInitScript(value=>localStorage.setItem('aura_theme',value),theme);
      if(cachedTailwind) await page.route('https://cdn.tailwindcss.com/**',route=>route.fulfill({body:cachedTailwind,contentType:'application/javascript'}));
      await page.context().addCookies([{name:'aura_sid',value:token.get(account.id),url:origin,httpOnly:true}]);
      await page.goto(origin+'/'+screen+'.html'+(account===admin?'?report=ventas':''),{waitUntil:'domcontentloaded'});
      if(account!==admin){
        const nav=page.locator('[data-emp-module="centroReportes"]');
        if(width<768)await page.getByRole('button',{name:'Abrir menú',exact:true}).click();
        await nav.click();
      }
      const center=page.locator('.report-center').filter({has:page.locator('.report-form')});
      await center.locator('.report-result-header').waitFor({timeout:25000});
      const reportSelect=center.locator('select[name="report"]');
      if(account===admin){
        const {reports}=await get(adminPath+'/catalog',admin);
        const options=await reportSelect.locator('option').evaluateAll(nodes=>nodes.map(node=>node.value));
        assert.deepEqual(options.sort(),reports.map(report=>report.key).sort());
        await reportSelect.selectOption('rentabilidad');
        await center.getByRole('heading',{name:'Rentabilidad comercial de ventas'}).waitFor();
        assert.equal(await center.getByRole('button',{name:'Finanzas',exact:true}).getAttribute('aria-pressed'),'true');
        const salePdf=await download(center.locator('a[href="'+dossier+'"]'),'.pdf');
        assert.match(salePdf.subarray(0,8).toString(),/^%PDF-/);
        await reportSelect.selectOption('inventario');
        await center.getByRole('heading',{name:'Estado y antigüedad del inventario'}).waitFor();
        const inventoryLink=center.getByRole('link',{name:'Expediente',exact:true}).first();
        const exportUrl=new URL(await inventoryLink.getAttribute('href'),origin);
        assert.equal(exportUrl.pathname,adminPath+'/export/pdf');
        assert.equal(exportUrl.searchParams.get('report'),'inventario');
        const record=exportUrl.searchParams.get('record');
        const viewUrl=new URL(exportUrl);
        viewUrl.pathname=adminPath;
        const detail=await get(viewUrl.pathname+viewUrl.search,admin);
        assert.deepEqual(detail.rows.map(row=>row.id),[record]);
        await request(exportUrl.pathname+exportUrl.search,first,403);
        const inventoryPdf=await download(inventoryLink,'.pdf');
        assert.match(inventoryPdf.subarray(0,8).toString(),/^%PDF-/);
        await center.getByRole('button',{name:'Ventas',exact:true}).click();
        await center.getByRole('heading',{name:'Ventas registradas'}).waitFor();
        assert.equal(await reportSelect.locator('option').count(),reports.length);
      }else{
        assert.equal(await reportSelect.locator('option[value="rentabilidad"]').count(),0);
      }
      async function download(button,extension){
        const pending=page.waitForEvent('download');
        await button.click();
        const file=await pending;
        assert.equal(await file.failure(),null);
        assert.ok(file.suggestedFilename().endsWith(extension));
        return readFile(await file.path());
      }
      if(account===admin){
        const file=await download(center.locator('a[href="'+dossier+'"]'),'.pdf');
        assert.match(file.subarray(0,8).toString(),/^%PDF-/);
        assert.match(page.url(),/admin\.html/);
      }else {
        assert.equal(await center.getByRole('link',{name:'Expediente'}).count(),0);
        assert.equal((await page.request.get(origin+dossier)).status(),403);
      }
      const periodSelect=center.locator('select[name="period"]');
      await periodSelect.selectOption('custom');
      await center.getByLabel('Fecha inicial').fill('2000-01-01');
      await center.getByLabel('Fecha final').fill('2000-01-02');
      await center.getByRole('button',{name:'Aplicar filtros'}).click();
      await center.getByText('No hay registros para los filtros aplicados.').waitFor();
      await center.getByRole('button',{name:'Restablecer'}).click();
      await center.locator('.report-table').waitFor();
      assert.equal(await periodSelect.inputValue(),'year');
      let unblock;
      const waiting=new Promise(resolve=>{unblock=resolve;});
      const centerPath=account===admin?adminPath:employeePath;
      await page.route(url=>url.pathname===centerPath,async route=>{await waiting;await route.continue();},{times:1});
      try {
        await center.getByRole('button',{name:'Actualizar'}).click();
        assert.equal(await center.locator('.report-results').getAttribute('aria-busy'),'true');
        assert.ok(await center.getByRole('button',{name:'PDF',exact:true}).isDisabled());
      }finally{unblock();}
      await center.getByRole('button',{name:'PDF',exact:true}).waitFor();
      const pdf=await download(center.getByRole('button',{name:'PDF',exact:true}),'.pdf');
      assert.match(pdf.subarray(0,8).toString(),/^%PDF-/);
      const csv=await download(center.getByRole('button',{name:'CSV',exact:true}),'.csv');
      assert.match(csv.toString('utf8'),/Venta registrada/);
      await center.getByRole('button',{name:account===admin?'Finanzas':'Inventario comercial',exact:true}).click();
      await center.getByRole('heading',{name:account===admin?'Rentabilidad comercial de ventas':'Disponibilidad y promociones vigentes'}).waitFor();
      await center.getByText('Filtros avanzados').click();
      assert.equal(await center.locator('[name=empleado_id]').count(),account===admin?1:0);
      if(account!==admin) assert.equal(await center.getByRole('button',{name:'Finanzas',exact:true}).count(),0);
      await center.getByRole('button',{name:'Aplicar filtros'}).click();
      const excel=await download(center.getByRole('button',{name:'Excel XLSX'}),'.xlsx');
      const book=new ExcelJS.Workbook();
      await book.xlsx.load(excel);
      assert.ok(book.getWorksheet('Resultados'));
      await page.evaluate(()=>{window.print=()=>{document.body.dataset.reportPrint=document.querySelector('#admin-print-area h1')?.textContent;};});
      await center.getByRole('button',{name:'Imprimir'}).click();
      await page.waitForFunction(()=>document.body.dataset.reportPrint?.startsWith('Aura Motors'));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));
      await page.addScriptTag({content:axe.source});
      const issues=await page.evaluate(async()=> (await window.axe.run('.report-center',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(x=>x.id));
      assert.deepEqual(issues,[]);
      if(output)await center.screenshot({path:path.join(output,'reportes-qa-'+screen+'.png')});
      const secondReport=account===admin?'gastos':'seguimientos';
      if(account!==admin)await center.getByRole('button',{name:'Mis oportunidades',exact:true}).click();
      await center.locator('select[name="report"]').selectOption(secondReport);
      await center.getByText(/registros encontrados/).waitFor();
      await center.getByRole('button',{name:'Restablecer'}).click();
      await center.getByText(/registros encontrados/).waitFor();
      assert.equal(await center.locator('select[name="report"]').inputValue(),secondReport);
      if(account===admin){
        await center.getByRole('button',{name:'Auditoría',exact:true}).click();
        await center.getByRole('heading',{name:'Historial de operaciones administrativas'}).waitFor();
        if(await center.getByRole('button',{name:'Siguiente',exact:true}).isEnabled()){
          await center.getByRole('button',{name:'Siguiente',exact:true}).click();
          await center.getByText(/Página 2 de/).waitFor();
        }
      }
      assert.deepEqual(failures,[]);
      console.log('Chrome',screen,width,'px: filtros, restablecer, actualizar, carga, vacío, PDF, XLSX, CSV e impresión.');
      await page.close();
    }
    if(clientDocument){
      const page=await browser.newPage({acceptDownloads:true});
      if(cachedTailwind)await page.route('https://cdn.tailwindcss.com/**',route=>route.fulfill({body:cachedTailwind,contentType:'application/javascript'}));
      await page.context().addCookies([{name:'aura_sid',value:token.get(clientDocument.owner.id),url:origin,httpOnly:true}]);
      await page.goto(origin+'/mi-aura.html?tab=seguimiento',{waitUntil:'domcontentloaded'});
      await page.getByText(/Documentos de mis operaciones/).click();
      const pending=page.waitForEvent('download');
      await page.locator('a[href="'+clientDocument.href+'"]').click();
      const file=await pending;
      assert.equal(await file.failure(),null);
      assert.match((await readFile(await file.path())).subarray(0,8).toString(),/^%PDF-/);
      console.log('Chrome Mi Aura: descarga de un documento comercial desde Seguimiento.');
      await page.close();
    }
  } else console.log('Playwright omitido. Define AURA_REPORT_BROWSER_MODULE para habilitarlo.');
} finally {
  await browser?.close();
  if(listener){listener.closeAllConnections();await new Promise(resolve=>listener.close(resolve));}
  pool.query=originalQuery;
  await db.query('ROLLBACK');
  db.release();
  await pool.end();
}
