(function (ns) {
  const {api,esc,formatDateTime,hasPerm}=ns.utils;
  const endpoint='/api/admin/automations';
  const labels={
    quote_due:'Aviso antes del vencimiento',followup:'Tiempo sin actividad',inventory:'Antigüedad en inventario',
    reservation_due:'Aviso antes del vencimiento',aftersales:'Aviso antes de la cita'
  };
  const statuses={
    ok:'Completada',success:'Completada',completed:'Completada',error:'Error',failed:'Error',
    partial:'Con incidencias',skipped:'Omitida',running:'En ejecución',pending:'Pendiente',retry:'Reintento'
  };
  const status=value=>statuses[String(value??'').toLowerCase()]||value||'Sin ejecuciones';
  const time=value=>value?formatDateTime(value):'—';
  const result=run=>[run.affected,run.notices,run.tasks].some(value=>value!=null)
    ?[run.affected!=null?run.affected+' registros':null,run.notices!=null?run.notices+' avisos':null,
      run.tasks!=null?run.tasks+' tareas':null].filter(Boolean).join(' · '):'';
  const windowLabel=rule=>rule.usesInterval?'Intervalo de ejecución':rule.windowLabel||labels[rule.key]||'Plazo';
  const input=(rule,name,label)=>rule[name]!=null||rule.limits?.[name] ?
    `<label class="flex min-w-0 flex-col gap-1 text-xs">${esc(label)} (horas)
      <input name="${name}" type="number" class="adm-input" min="${esc(rule.limits?.[name]?.min??1)}"
        max="${esc(rule.limits?.[name]?.max??87600)}" step="1" value="${esc(rule[name]??'')}" required>
    </label>`:'';

  ns.mountAuraAutomations=function mountAuraAutomations(viewport){
    if(!hasPerm('settings:read')||viewport.querySelector('[data-aura-automations]'))return;
    const canWrite=hasPerm('settings:write');
    const panel=document.createElement('details');
    panel.className='admin-card p-4 sm:p-5';
    panel.dataset.auraAutomations='';
    panel.innerHTML=`<summary class="cursor-pointer">
      <h2 class="inline font-display font-bold text-lg uppercase">Aura Automations</h2>
    </summary>
    <p role="status" class="mt-3 text-xs text-[var(--adm-text-muted)]" data-auto-feedback></p>
    <div class="space-y-4" data-auto-content></div>`;
    viewport.append(panel);
    const content=panel.querySelector('[data-auto-content]');
    const feedback=panel.querySelector('[data-auto-feedback]');
    let loaded=false,busy=false,historyFilter='',historyPage=0;

    function announce(message,error=false){
      feedback.textContent=message;
      feedback.classList.toggle('text-[#DA291C]',error);
      feedback.classList.toggle('text-[var(--adm-text-muted)]',!error);
    }

    function renderRule(rule,open){
      return `<details class="admin-card-subtle p-3" data-auto-rule="${esc(rule.key)}"${open?' open':''}>
        <summary class="cursor-pointer text-sm">
          <strong>${esc(rule.title)}</strong>
          <span class="text-xs text-[var(--adm-text-muted)]"> · ${rule.enabled?'Activa':'Desactivada'}</span>
        </summary>
        <div class="mt-3 space-y-3">
          <dl class="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
            <div><dt class="text-[var(--adm-text-muted)]">Última ejecución</dt><dd>${esc(time(rule.lastRun))}</dd></div>
            <div><dt class="text-[var(--adm-text-muted)]">Próxima ejecución</dt><dd>${esc(rule.enabled?time(rule.nextRun):'Desactivada')}</dd></div>
            <div><dt class="text-[var(--adm-text-muted)]">Resultado</dt><dd>${esc(status(rule.lastStatus))}</dd></div>
          </dl>
          ${rule.lastError?`<p class="text-xs text-[#DA291C]">Último error · ${esc(rule.lastError)}</p>`:''}
          ${canWrite?`<form class="space-y-3" data-auto-form>
            <label class="inline-flex items-center gap-2 text-xs font-semibold">
              <input name="enabled" type="checkbox"${rule.enabled?' checked':''}> Activar ${esc(rule.title)}
            </label>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              ${input(rule,'windowHours',windowLabel(rule))}
              ${input(rule,'escalationHours',rule.escalationLabel||'Escalar tras')}
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button type="submit" class="adm-btn adm-btn-primary">Guardar regla</button>
              ${rule.canRun&&rule.enabled?`<button type="button" class="adm-btn" data-auto-run>Ejecutar ahora</button>`:''}
            </div>
          </form>`:`<dl class="space-y-1 text-xs">
            ${rule.windowHours!=null?`<div><dt class="inline">${esc(windowLabel(rule))}</dt> <dd class="inline">${esc(rule.windowHours)} h</dd></div>`:''}
            ${rule.escalationHours!=null?`<div><dt class="inline">${esc(rule.escalationLabel||'Escalar tras')}</dt> <dd class="inline">${esc(rule.escalationHours)} h</dd></div>`:''}
          </dl>`}
        </div>
      </details>`;
    }
    function renderHistory(runs){
      const start=historyPage*10;
      const current=runs.slice(start,start+10);
      content.querySelector('[data-auto-history]').innerHTML=current.length?current.map(run=>`<li class="admin-card-subtle p-3 text-xs">
        <div class="flex flex-wrap justify-between gap-x-4 gap-y-1">
          <strong>${esc(run.title||run.rule)}</strong><span>${esc(status(run.status))}</span>
        </div>
        <p class="text-[var(--adm-text-muted)]">Inicio ${esc(time(run.startedAt))}${run.finishedAt?' · Fin '+esc(time(run.finishedAt)):''}</p>
        ${result(run)?`<p class="mt-1">${esc(result(run))}</p>`:''}
        ${run.error?`<p class="mt-1 text-[#DA291C]">${esc(run.error)}</p>`:''}
      </li>`).join(''):'<li class="text-xs text-[var(--adm-text-muted)]">Todavía no hay ejecuciones para esta selección.</li>';
      const pages=content.querySelector('[data-auto-pages]');
      pages.hidden=runs.length<=10;
      pages.querySelector('[data-auto-previous]').disabled=historyPage===0;
      pages.querySelector('[data-auto-next]').disabled=start+10>=runs.length;
      pages.querySelector('output').textContent=runs.length
        ?(start+1)+'–'+(start+current.length)+' de '+runs.length:'';
    }
    function render({rules,history},selected){
      content.innerHTML=`<div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-xs text-[var(--adm-text-muted)]">${rules.filter(rule=>rule.enabled).length} de ${rules.length} reglas activas</p>
        <button type="button" class="adm-btn" data-auto-refresh>Actualizar estado</button>
      </div>
      <section class="grid grid-cols-1 items-start gap-2 lg:grid-cols-2" aria-label="Reglas comerciales">
        ${rules.map(rule=>renderRule(rule,rule.key===selected)).join('')||'<p class="text-xs">No hay reglas configuradas.</p>'}
      </section>
      <section class="space-y-2" aria-label="Historial de automatizaciones">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="font-display font-bold text-sm uppercase">Historial reciente</h3>
          <label class="flex flex-wrap items-center gap-2 text-xs">Regla
            <select class="adm-select" data-auto-filter>
              <option value="">Todas</option>
              ${rules.map(rule=>`<option value="${esc(rule.key)}"${historyFilter===rule.key?' selected':''}>${esc(rule.title)}</option>`).join('')}
            </select>
          </label>
        </div>
        <ul class="space-y-2" data-auto-history></ul>
        <div data-auto-pages hidden>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" class="adm-btn" data-auto-previous>Anterior</button>
            <output class="text-xs" aria-live="polite"></output>
            <button type="button" class="adm-btn" data-auto-next>Siguiente</button>
          </div>
        </div>
      </section>`;
      const filter=content.querySelector('[data-auto-filter]');
      const update=()=>renderHistory(history.filter(run=>!historyFilter||run.rule===historyFilter));
      historyPage=0;
      filter.addEventListener('change',()=>{historyFilter=filter.value;historyPage=0;update();});
      content.querySelector('[data-auto-previous]').addEventListener('click',()=>{historyPage--;update();});
      content.querySelector('[data-auto-next]').addEventListener('click',()=>{historyPage++;update();});
      content.querySelector('[data-auto-refresh]').addEventListener('click',event=>void load(event.currentTarget));
      content.querySelectorAll('[data-auto-form]').forEach(form=>{
        const key=form.closest('[data-auto-rule]').dataset.autoRule;
        form.addEventListener('submit',event=>{
          event.preventDefault();
          const data={enabled:form.elements.enabled.checked};
          for(const name of ['windowHours','escalationHours']){
            const field=form.elements.namedItem(name);
            if(field)data[name]=field.valueAsNumber;
          }
          void change(event.submitter,key,{method:'PATCH',body:JSON.stringify(data)},'Regla guardada.');
        });
        form.querySelector('[data-auto-run]')?.addEventListener('click',event=>
          void change(event.currentTarget,key,{method:'POST',body:'{}'},'Ejecución registrada.','/run'));
      });
      update();
    }
    async function load(button,selected,message){
      if(busy)return false;
      busy=true;
      if(button)button.disabled=true;
      content.setAttribute('aria-busy','true');
      announce('Consultando automatizaciones…');
      try{
        const data=await api(endpoint);
        if(!panel.isConnected)return false;
        render(data,selected);
        announce(message||'');
        loaded=true;
        return true;
      }catch(error){
        announce(error.message,true);
        if(!loaded){
          content.innerHTML='<button type="button" class="adm-btn" data-auto-retry>Reintentar</button>';
          content.firstElementChild.addEventListener('click',event=>void load(event.currentTarget));
        }
        return false;
      }finally{
        content.removeAttribute('aria-busy');
        if(button)button.disabled=false;
        busy=false;
      }
    }
    async function change(button,key,options,message,suffix=''){
      if(!canWrite||busy)return;
      busy=true;
      if(button)button.disabled=true;
      announce(suffix?'Ejecutando regla…':'Guardando regla…');
      let failure;
      try{
        const outcome=await api(endpoint+'/'+encodeURIComponent(key)+suffix,options);
        if(outcome?.status==='Error')failure='La ejecución quedó registrada con error · '+outcome.error;
      }catch(error){
        announce(error.message,true);
        return;
      }finally{
        if(button)button.disabled=false;
        busy=false;
      }
      if(await load(null,key,message)){
        if(failure)announce(failure,true);
        const rule=[...content.querySelectorAll('[data-auto-rule]')].find(item=>item.dataset.autoRule===key);
        rule?.querySelector(suffix?'[data-auto-run]':'button[type="submit"]')?.focus();
      }
    }
    panel.addEventListener('toggle',()=>{if(panel.open&&!loaded)void load();});
  };
})(window.AuraAdmin);
