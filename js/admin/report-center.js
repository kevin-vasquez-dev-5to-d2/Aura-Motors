/** Centro de Reportes de Aura Motors. */
(function (ns) {
  const {esc,api,hasPerm,getAuthHeaders,getSessionToken,renderErrorState}=ns.utils;
  const personal=ns===window.AuraEmployee;
  const rootPath=personal?'/api/empleado/reports/center':'/api/admin/reports/center';
  const permission=personal?'employee:reports:self':'reports:export';
  const headers=()=>getAuthHeaders?.()??(getSessionToken?.()?{Authorization:'Bearer '+getSessionToken()}:{});
  const names={
    sede:'Atelier',empleado_id:'Empleado',cliente_id:'Cliente',marca_id:'Marca',modelo_id:'Modelo',condicion:'Condición',
    pago:'Forma de pago',banco:'Banco',tipo:'Tipo',modulo:'Entidad',estado:'Estado o categoría',min:'Importe mínimo',max:'Importe máximo',
    fecha:'Período',record:'Registro',atelier:'Atelier',empleado:'Empleado',cliente:'Cliente',marca:'Marca',modelo:'Modelo',proveedor:'Proveedor',
    vehiculo:'Vehículo',situacion:'Situación',motivo:'Motivo de pérdida',seguimiento:'Seguimiento',oportunidad:'Oportunidad',compra:'Historial de compra',
    nivel:'Nivel Rewards',campana:'Campaña',campana_id:'Campaña',recompensa:'Recompensa',
  };
  const periods={today:'Hoy',yesterday:'Ayer',week:'Últimos 7 días',month:'Mes actual',lastMonth:'Mes anterior',quarter:'Trimestre actual',year:'Año actual',custom:'Personalizado'};
  const grains={day:'Día',week:'Semana',month:'Mes',year:'Año'};
  const money=new Intl.NumberFormat('es-DO',{style:'currency',currency:'DOP',minimumFractionDigits:2});
  const number=new Intl.NumberFormat('es-DO');
  const display=(value,type)=>value==null?'—':type==='money'?money.format(Number(value)):type==='number'?number.format(value):type==='date'?String(value).slice(0,10):String(value);
  const option=(key,label)=>`<option value="${esc(key)}">${esc(label)}</option>`;
  const allOptions=values=>Object.entries(values).map(([key,label])=>option(key,label)).join('');
  const fmtDays=period=>period.from+' a '+period.to;
  const fmtGenerated=value=>new Intl.DateTimeFormat('es-DO',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Santo_Domingo'}).format(new Date(value));
  const name=key=>names[key]??key;
  const filterText=filters=>Object.entries(filters).map(([key,value])=>name(key)+': '+value).join(' · ')||'Sin filtros adicionales';

  function reportTable(result,withDocuments=false){
    const {columns,recordIsSale}=result.report;
    if(!result.rows.length)return '<p class="report-empty">No hay registros para los filtros aplicados.</p>';
    const saleDossier=recordIsSale&&hasPerm('sales:read');
    const {from,to}=result.period;
    const dossierUrl=row=>saleDossier
      ? '/api/admin/documentos-comerciales/expediente/'+encodeURIComponent(row.id)
      : rootPath+'/export/pdf?'+new URLSearchParams({report:result.report.key,record:row.id,period:'custom',from,to});
    return `<table class="admin-table emp-table report-table"><thead><tr>${columns.map(col=>`<th scope="col">${esc(col.label)}</th>`).join('')}${withDocuments?'<th scope="col">Documentos</th>':''}</tr></thead>
      <tbody>${result.rows.map(row=>`<tr>${columns.map(col=>`<td data-report-col="${esc(col.key)}" class="${col.type==='money'?'report-number':col.type==='date'?'report-date':''}">${esc(display(row[col.key],col.type))}</td>`).join('')}${withDocuments?`<td><a class="adm-btn" href="${esc(dossierUrl(row))}">Expediente</a></td>`:''}</tr>`).join('')}</tbody></table>`;
  }

  function chart(result){
    if(!result.groups.length)return '';
    const fields=result.report.columns.filter(column=>column.type==='money'&&result.groups.some(group=>group[column.key]!=null));
    const metric=fields.find(column=>column.key==='comercial')??fields[0];
    const value=group=>metric?group[metric.key]:group.registros;
    const max=Math.max(1,...result.groups.map(group=>Math.abs(Number(value(group)))));
    return `<details class="report-chart" open>
      <summary>${esc(metric?.label??'Registros')} por ${esc(name(result.group).toLowerCase())}</summary>
      <ul>${result.groups.map(group=>`<li><span>${esc(group.etiqueta)}</span>
        <meter min="0" max="${max}" value="${Math.abs(Number(value(group)))}" aria-hidden="true" class="${Number(value(group))<0?'report-loss':''}"></meter>
        <strong>${esc(display(value(group),metric?'money':'number'))}</strong></li>`).join('')}</ul>
    </details>`;
  }

  ns.modules[personal?'centroReportes':'reportes']=async function renderReportCenter(viewport){
    viewport.innerHTML='<p class="report-empty" role="status">Cargando Centro de Reportes…</p>';
    const loading=viewport.firstElementChild;
    let reports;
    try {
      ({reports}=await api(rootPath+'/catalog'));
    } catch(error) {
      if(loading.isConnected)viewport.innerHTML=renderErrorState(error.message,personal?'window.AuraEmployee.reload()':'window.AuraAdmin.reload()');
      return;
    }
    if(!loading.isConnected)return;
    if(!reports.length){
      loading.textContent='Tu cuenta no tiene reportes habilitados.';
      return;
    }
    const allowed=hasPerm(permission);
    const categories=[...new Set(reports.map(report=>report.category))];
    const reportOptions=category=>reports.filter(report=>report.category===category).map(report=>option(report.key,report.title)).join('');
    const fullCatalog=personal?'':categories.map(category=>`<optgroup label="${esc(category)}">${reportOptions(category)}</optgroup>`).join('');
    viewport.innerHTML=`<section class="report-center report-center--reports" aria-labelledby="report-heading">
      <header class="report-header">
        <div><p class="report-kicker">AURA MOTORS / ${personal?'EMPLEADO':'ADMINISTRACIÓN'}</p>
          <h2 id="report-heading">${personal?'Mis reportes comerciales':'Centro de Reportes'}</h2></div>
        ${allowed?'<div class="report-export" aria-label="Exportar reporte"><button class="adm-btn emp-btn" data-report-export="csv" disabled>CSV</button><button class="adm-btn emp-btn" data-report-export="xlsx" disabled>Excel XLSX</button><button class="adm-btn adm-btn-primary emp-btn emp-btn-primary" data-report-export="pdf" disabled>PDF</button><button class="adm-btn emp-btn" data-report-export="print" disabled>Imprimir</button></div>':''}
      </header>
      <nav class="report-categories" aria-label="Categorías de reportes">${categories.map(category=>`<button class="report-category" type="button" data-report-category="${esc(category)}" aria-pressed="false">${esc(category)}</button>`).join('')}</nav>
      <form class="report-form" autocomplete="off">
        <div class="report-filters">
          <label>Reporte<select class="adm-select emp-select" name="report">${fullCatalog}</select></label>
          <label data-date-period>Período<select class="adm-select emp-select" name="period">${allOptions(periods)}</select></label>
          <label data-custom-date hidden>Fecha inicial<input name="from" aria-label="Fecha inicial" class="adm-input emp-input" type="date"></label>
          <label data-custom-date hidden>Fecha final<input name="to" aria-label="Fecha final" class="adm-input emp-input" type="date" data-aura-compare-min="from" data-aura-hint="Igual o posterior a la fecha inicial."></label>
          <label>Agrupar por<select class="adm-select emp-select" name="group"></select></label>
          <label data-grain>Intervalo<select class="adm-select emp-select" name="grain">${allOptions(grains)}</select></label>
          <label>Orden<select class="adm-select emp-select" name="sort"></select></label>
        </div>
        <details class="report-advanced"><summary>Filtros avanzados</summary><div class="report-filters" data-extra-filters></div></details>
        <div class="report-actions"><button class="adm-btn adm-btn-primary emp-btn emp-btn-primary" type="submit">Aplicar filtros</button><button class="adm-btn emp-btn" type="button" data-report-reset>Restablecer</button><button class="adm-btn emp-btn" type="button" data-report-refresh>Actualizar</button></div>
      </form>
      <p class="report-status" role="status" aria-live="polite"></p>
      <div class="report-results" aria-busy="false"></div>
    </section>`;
    const root=viewport.querySelector('.report-center');
    const form=root.querySelector('form');
    const field=key=>form.elements.namedItem(key);
    const advanced=root.querySelector('[data-extra-filters]');
    const results=root.querySelector('.report-results');
    const status=root.querySelector('.report-status');
    const downloads=[...root.querySelectorAll('[data-report-export]')];
    const locationQuery=new URLSearchParams(location.search);
    let requested=personal?null:reports.find(report=>report.key===locationQuery.get('report'));
    let active=null, loadingReport=false, downloading=false, revision=0, snapshot=false;
    const optionsCache=new Map();
    function busyState(){
      results.setAttribute('aria-busy',String(loadingReport));
      root.querySelector('[type="submit"]').disabled=loadingReport;
      downloads.forEach(button=>{button.disabled=!active||downloading||loadingReport;});
    }

    function toggleDates(){
      root.querySelector('[data-date-period]').hidden=snapshot;
      field('period').disabled=snapshot;
      const custom=!snapshot&&field('period').value==='custom';
      root.querySelectorAll('[data-custom-date]').forEach(label=>{label.hidden=!custom;label.firstElementChild.disabled=!custom;label.firstElementChild.required=custom;});
      const showGrain=field('group').value==='fecha';
      root.querySelector('[data-grain]').hidden=!showGrain;
      field('grain').disabled=!showGrain;
    }

    async function setReport(){
      const report=reports.find(row=>row.key===field('report').value);
      root.querySelectorAll('[data-report-category]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.reportCategory===report.category)));
      snapshot=Boolean(report.snapshot);
      const ticket=++revision;
      active=null;
      advanced.innerHTML='';
      results.innerHTML='';
      loadingReport=true;
      busyState();
      field('group').innerHTML=report.dimensions.map(key=>option(key,name(key))).join('');
      field('sort').innerHTML=allOptions({recent:'Más recientes',oldest:'Más antiguos',...(report.columns.some(c=>c.key==='monto')?{highest:'Importe mayor',lowest:'Importe menor'}:{})});
      toggleDates();
      status.textContent='Cargando filtros…';
      try {
        const options=optionsCache.get(report.key)??await api(rootPath+'/options?'+new URLSearchParams({report:report.key}));
        optionsCache.set(report.key,options);
        if(ticket!==revision||!root.isConnected)return;
        advanced.innerHTML=report.filters.map(key=>`<label>${esc(name(key))}<select name="${esc(key)}" class="adm-select emp-select">${option('','Todos')}${options[key].map(row=>option(row.value,row.label)).join('')}</select></label>`).join('')
         +(report.columns.some(c=>c.key==='monto')?['min','max'].map(key=>`<label>${esc(name(key))}<input type="number" min="0" step="0.01" name="${key}" ${key==='max'?'data-aura-compare-min="min"':''} class="adm-input emp-input"></label>`).join(''):'');
        loadingReport=false;
        const filters=new URLSearchParams(new FormData(form));
        if(requested?.key===report.key){
          const day=locationQuery.get('day'), record=locationQuery.get('record');
          requested=null;
          if(day&&record){
            field('period').value='custom';field('from').value=day;field('to').value=day;toggleDates();
            filters.set('period','custom');filters.set('from',day);filters.set('to',day);filters.set('record',record);
          }
        }
        await loadReport(filters);
      } catch(error) {
        if(ticket!==revision||!root.isConnected)return;
        status.textContent=error.message;
        loadingReport=false;
        busyState();
      }
    }

    function selectCategory(next){
      if(personal)field('report').innerHTML=reportOptions(next);
      field('report').value=requested?.category===next?requested.key:reports.find(report=>report.category===next).key;
      return setReport();
    }

    function show(result){
      const s=result.summary, p=result.previous;
      const delta=s.registros-p.registros;
      const maxPage=Math.max(1,Math.ceil(s.registros/result.pageSize));
      const totals=result.report.columns.filter(column=>Object.hasOwn(s,column.key));
    const period=result.report.snapshot?'Corte al '+result.period.to:fmtDays(result.period);
      results.innerHTML=`<header class="report-result-header"><div><h3>${esc(result.report.title)}</h3><p>${esc(period)}</p></div>
        <p>${esc(filterText(result.filters))}</p></header>
        <dl class="report-kpis">
          <div><dt>Registros</dt><dd>${number.format(s.registros)}</dd></div>
          ${totals.map(c=>`<div><dt>${esc(c.label)}</dt><dd>${esc(display(s[c.key],c.type))}${s[c.key+'_registrados']!==s.registros?`<small>${s[c.key+'_registrados']} con datos</small>`:''}</dd></div>`).join('')}
          ${(s.ganadas??s.ganada??s.convertida)!==undefined?`<div><dt>Conversión</dt><dd>${s.registros?number.format(Math.round(1000*(s.ganadas??s.ganada??s.convertida)/s.registros)/10)+' %':'—'}</dd></div>`:''}
          ${s.respuestas_nps!==undefined?`<div><dt>NPS</dt><dd>${s.nps==null?'—':number.format(s.nps)}<small>${number.format(s.respuestas_nps)} respuestas</small></dd></div>`:''}
          ${result.report.snapshot?'':`<div><dt>Período anterior</dt><dd>${number.format(p.registros)} registros<small>${esc(result.period.previousFrom+' a '+result.period.previousTo)}</small><small>Variación ${delta>0?'+':''}${number.format(delta)}${p.monto!=null?' · '+esc(money.format(p.monto))+' antes':''}</small></dd></div>`}
        </dl>
        ${result.report.help?`<p class="report-note">${esc(result.report.help)}</p>`:''}
        ${chart(result)}
        <div class="admin-table-wrap emp-table-wrap" tabindex="0" role="region" aria-label="Resultados del reporte">${reportTable(result,!personal&&(allowed||(result.report.recordIsSale&&hasPerm('sales:read'))))}</div>
        <div class="report-pagination"><span>Página ${result.page} de ${maxPage}</span><div>
          <button class="adm-btn emp-btn" type="button" data-page="${result.page-1}" ${result.page<=1?'disabled':''}>Anterior</button>
          <button class="adm-btn emp-btn" type="button" data-page="${result.page+1}" ${result.page>=maxPage?'disabled':''}>Siguiente</button></div></div>`;
      results.querySelectorAll('[data-page]').forEach(button=>button.addEventListener('click',()=>{
        const params=new URLSearchParams(active);params.delete('fingerprint');params.set('page',button.dataset.page);loadReport(params);
      }));
    }

    async function loadReport(params){
      if(loadingReport)return;
      const ticket=++revision;
      status.textContent='Cargando resultados…';
      loadingReport=true;
      busyState();
      try {
        const result=await api(rootPath+'?'+params);
        if(ticket!==revision||!root.isConnected)return;
        active=new URLSearchParams(params);
        active.set('period','custom');
        active.set('from',result.period.from);
        active.set('to',result.period.to);
        active.set('fingerprint',result.fingerprint);
        show(result);
        status.textContent=number.format(result.summary.registros)+' registros encontrados.';
      } catch(error) {
        if(ticket!==revision||!root.isConnected)return;
        status.textContent=error.message;
      } finally {
        if(ticket===revision&&root.isConnected){loadingReport=false;busyState();}
      }
    }

    async function download(format){
      if(!active||downloading||loadingReport)return;
      const documentQuery=new URLSearchParams(active);
      downloading=true;
      busyState();
      status.textContent=format==='print'?'Preparando impresión…':'Preparando '+format.toUpperCase()+'…';
      try {
        if(format==='print'){
          const result=await api(rootPath+'/print?'+documentQuery);
          const printArea=document.getElementById('admin-print-area');
          const totals=result.report.columns.filter(column=>Object.hasOwn(result.summary,column.key));
          printArea.innerHTML=`<h1>Aura Motors · ${esc(result.report.title)}</h1>
            <p>${esc(fmtDays(result.period))} · ${number.format(result.summary.registros)} registros</p>
            <p>${esc(result.generatedBy)} · ${esc(fmtGenerated(result.generatedAt))}</p>
            <p>${esc(filterText(result.filters))}</p>
            ${totals.length?`<p>${totals.map(column=>esc(column.label+' '+display(result.summary[column.key],column.type))).join(' · ')}</p>`:''}
            ${reportTable(result)}`;
          try{window.print();}finally{printArea.innerHTML='';}
        } else {
          const response=await fetch(rootPath+'/export/'+format+'?'+documentQuery,{credentials:'same-origin',headers:headers()});
          if(!response.ok)throw new Error((await response.json().catch(()=>({}))).error||'No se pudo exportar.');
          const url=URL.createObjectURL(await response.blob());
          const link=document.createElement('a');
          link.href=url;
          link.download='aura-'+documentQuery.get('report')+'-'+documentQuery.get('to')+'.'+format;
          link.click();
          setTimeout(()=>URL.revokeObjectURL(url),1000);
        }
        status.textContent='Documento preparado.';
      } catch(error) {
        status.textContent=error.message;
      } finally {downloading=false;busyState();}
    }

    root.querySelectorAll('[data-report-category]').forEach(button=>button.addEventListener('click',()=>selectCategory(button.dataset.reportCategory)));
    field('report').addEventListener('change',setReport);
    field('period').addEventListener('change',toggleDates);
    field('group').addEventListener('change',toggleDates);
    form.addEventListener('submit',event=>{event.preventDefault();loadReport(new URLSearchParams(new FormData(form)));});
    root.querySelector('[data-report-reset]').addEventListener('click',()=>{
      field('period').value='year';
      field('from').value='';
      field('to').value='';
      field('grain').value='month';
      setReport();
    });
    root.querySelector('[data-report-refresh]').addEventListener('click',()=>{if(active){const p=new URLSearchParams(active);p.delete('fingerprint');loadReport(p);}else setReport();});
    downloads.forEach(button=>button.addEventListener('click',()=>download(button.dataset.reportExport)));
    field('period').value='year';
    field('grain').value='month';
    await selectCategory(requested?.category??categories[0]);
  };
})(window.AuraAdmin || window.AuraEmployee);
