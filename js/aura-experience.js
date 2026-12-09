(() => {
  const categories=['Atención','Respuesta','Información','Entrega','Posventa','Otro'];
  const stages=['Recibida','En revisión','En gestión','Resuelta','Cerrada'];
  const labels={rating:'Valoración general',attention:'Calidad de la atención',responseTime:'Tiempo de respuesta',
    clarity:'Claridad de la información',advisor:'Experiencia con el asesor',service:'Satisfacción con el servicio'};
  const option=(esc,value,label=value,selected=false)=>`<option value="${esc(value)}"${selected?' selected':''}>${esc(label)}</option>`;
  function history(claim,esc,format){
    return `<ol class="space-y-2 text-sm">${claim.history.map(item=>`<li>
      <strong>${esc(item.status)}</strong> <span class="text-xs opacity-75">${esc(format(item.createdAt))}</span>
      ${item.response?`<p class="whitespace-pre-wrap break-words">${esc(item.response)}</p>`:''}
      ${item.resolution?`<p class="whitespace-pre-wrap break-words"><strong>Resolución</strong> · ${esc(item.resolution)}</p>`:''}
    </li>`).join('')}</ol>`;
  }
  function submitForms(root,selector,submit,refresh,notify){
    root.querySelectorAll(selector).forEach(form=>form.addEventListener('submit',async(event)=>{
      event.preventDefault();
      const button=form.querySelector('button[type="submit"]');
      const error=form.querySelector('[role="alert"]');
      button.disabled=true;
      error.textContent='';
      try {
        await submit(form,Object.fromEntries(new FormData(form)));
        notify();
        await refresh();
      } catch(err) {
        error.textContent=err.message;
      } finally {
        button.disabled=false;
      }
    }));
  }
  async function customer(root){
    const {apiFetch,esc,formatDateTime,showToast}=window.MiAuraAPI;
    const base='/api/mi-aura/experiencia';
    const {surveys,claims,operations}=await apiFetch(base);
    const fields=Object.entries(labels);
    const select=(id,title)=>`<label class="block">${esc(title)}<select name="${esc(id)}" required class="miaura-input">
      ${option(esc,'','Selecciona una valoración')}${[1,2,3,4,5].map(n=>option(esc,n,n+' de 5')).join('')}
    </select></label>`;
    const count=surveys.filter(s=>!s.answeredAt).length;
    root.innerHTML=`
      <section class="miaura-card rounded-2xl p-5 sm:p-6 space-y-4">
        <h2 class="font-display text-xl font-bold">Encuestas de satisfacción (${count} pendientes)</h2>
        ${surveys.map(item=>`<details class="miaura-subcard rounded-xl p-4 space-y-3">
          <summary class="cursor-pointer font-semibold">${esc(item.type)} · ${esc(item.reference)} · ${item.answeredAt?'Respondida':'Pendiente'}</summary>
          ${item.answeredAt?`<dl class="grid sm:grid-cols-2 gap-2 text-sm">${fields.map(([k,l])=>`<div><dt>${esc(l)}</dt><dd>${item[k]} de 5</dd></div>`).join('')}
            ${item.nps===null?'':`<div><dt>Recomendación</dt><dd>${item.nps} de 10</dd></div>`}</dl>
            ${item.comment?`<p class="whitespace-pre-wrap break-words text-sm">${esc(item.comment)}</p>`:''}`:
          `<form data-exp-survey="${esc(item.id)}" class="space-y-3 text-sm">
            <fieldset>
              <legend class="font-semibold mb-1">Valoración general</legend>
              <div class="flex flex-wrap gap-3">
                ${[1,2,3,4,5].map(n=>`<label class="inline-flex items-center gap-1 min-h-11">
                  <input type="radio" name="rating" value="${n}" required>
                  <span aria-hidden="true">${n} ★</span><span class="sr-only">${n} ${n===1?'estrella':'estrellas'}</span>
                </label>`).join('')}
              </div>
            </fieldset>
            <div class="grid sm:grid-cols-2 gap-3">${fields.filter(([k])=>k!=='rating').map(([k,l])=>select(k,l)).join('')}</div>
            <label class="block">¿Qué tan probable es que recomiendes Aura Motors a otra persona?
              <select name="nps" class="miaura-input">${option(esc,'','Sin responder')}
              ${Array.from({length:11},(_,n)=>option(esc,n,n+' de 10')).join('')}</select>
            </label>
            <label class="block">Comentario opcional<textarea name="comment" rows="3" maxlength="1500" class="miaura-input"></textarea></label>
            <p role="alert" class="text-[#DA291C]"></p>
            <button type="submit" class="btn-rosso px-4 py-2 rounded-lg">Enviar evaluación</button>
          </form>`}
        </details>`).join('')||'<p class="text-sm">Las encuestas aparecen después de completar una cita, prueba de manejo, entrega o servicio.</p>'}
      </section>
      <section class="miaura-card rounded-2xl p-5 sm:p-6 space-y-4">
        <h2 class="font-display text-xl font-bold">Quejas y sugerencias</h2>
        <form id="exp-new-claim" class="space-y-3 text-sm">
          <div class="grid sm:grid-cols-2 gap-3">
            <label class="block">Tipo<select name="type" class="miaura-input" required>${option(esc,'Queja')}${option(esc,'Sugerencia')}</select></label>
            <label class="block">Categoría<select name="category" class="miaura-input" required>${categories.map(c=>option(esc,c)).join('')}</select></label>
          </div>
          <label class="block">Operación relacionada, si aplica<select name="operation" class="miaura-input">
            ${option(esc,'','Sin operación')}${operations.map(o=>option(esc,o.kind+':'+o.id,o.title)).join('')}
          </select></label>
          <label class="block">Descripción<textarea name="description" class="miaura-input" rows="4" minlength="10" maxlength="2000" required></textarea></label>
          <p role="alert" class="text-[#DA291C]"></p>
          <button type="submit" class="btn-rosso px-4 py-2 rounded-lg">Registrar solicitud</button>
        </form>
        <p class="text-xs"><a class="underline" href="/mi-aura.html?tab=mensajes">Ir a mensajería Concierge</a></p>
        ${claims.map(claim=>`<details id="mi-aura-claim-${esc(claim.id)}" class="miaura-subcard rounded-xl p-4 space-y-3">
          <summary class="cursor-pointer font-semibold">${esc(claim.type)} · ${esc(claim.category)} · ${esc(claim.status)}</summary>
          <p class="whitespace-pre-wrap break-words text-sm">${esc(claim.description)}</p>
          ${history(claim,esc,formatDateTime)}
        </details>`).join('')||'<p class="text-sm">Todavía no tienes solicitudes de experiencia.</p>'}
      </section>`;
    const claimId=new URLSearchParams(location.search).get('claim');
    const chosen=claimId&&document.getElementById('mi-aura-claim-'+claimId);
    if(chosen){chosen.open=true;chosen.scrollIntoView({block:'nearest'});}
    submitForms(root,'[data-exp-survey]',(form,data)=>{
      for(const [key] of fields)data[key]=Number(data[key]);
      data.nps=data.nps===''?null:Number(data.nps);
      return apiFetch(base+'/encuestas/'+encodeURIComponent(form.dataset.expSurvey)+'/responder',{method:'POST',body:JSON.stringify(data)});
    },()=>customer(root),()=>showToast('Evaluación registrada.'));
    submitForms(root,'#exp-new-claim',(_form,data)=>{
      [data.operationKind,data.operationId]=data.operation.split(':');
      delete data.operation;
      return apiFetch(base+'/reclamaciones',{method:'POST',body:JSON.stringify(data)});
    },()=>customer(root),()=>showToast('Solicitud registrada.'));
  }

  function staff(root,ns,admin){
    if(!root||!ns.utils.hasPerm('atencion:gestionar'))return;
    const {api,esc,formatDateTime}=ns.utils;
    const input=admin?'adm-input':'emp-input',select=admin?'adm-select':'emp-select',btn=admin?'adm-btn':'emp-btn';
    const main=admin?'admin-card':'emp-card',base='/api/'+(admin?'admin':'empleado')+'/experiencia';
    root.innerHTML=`<details class="${main} p-4 sm:p-5 space-y-4" data-exp-staff>
      <summary class="cursor-pointer font-semibold">Aura Experience</summary>
      ${admin?`<form data-exp-filters class="flex flex-wrap items-end gap-2 text-xs">
        <label>Desde<input class="${input}" type="date" name="from"></label>
        <label>Hasta<input class="${input}" type="date" name="to"></label>
        <label>Atelier<select class="${select}" name="site"><option value="">Todos los ateliers</option></select></label>
        <button class="${btn}" type="submit">Filtrar indicadores</button>
      </form>`:''}
      <p role="status" class="text-xs"></p><div data-exp-content class="space-y-4"></div>
    </details>`;
    const panel=root.querySelector('[data-exp-staff]'),content=panel.querySelector('[data-exp-content]');
    const feedback=panel.querySelector('[role="status"]');
    async function refresh(){
      feedback.textContent='Cargando experiencia…';
      try {
        const filters=panel.querySelector('[data-exp-filters]');
        const query=filters?new URLSearchParams([...new FormData(filters)].filter(([,v])=>v)):'';
        const {claims,advisors=[],sites=[],summary}=await api(base+(String(query)?'?'+query:''));
        const area=filters?.elements.site;
        if(area?.options.length===1)for(const site of sites)area.add(new Option(site.name,site.id));
        content.innerHTML=`${summary?`<div class="grid grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          ${[['Satisfacción',summary.average==null?'Sin datos':summary.average+' de 5'],['NPS',summary.nps??'Sin datos'],
            ['Evaluaciones',summary.responses],['Respuestas NPS',summary.npsResponses],['Reclamaciones abiertas',summary.open],
            ['Resueltas',summary.resolved],['Resolución promedio',summary.averageHours==null?'Sin datos':summary.averageHours+' h']]
            .map(([k,v])=>`<div><span>${k}</span><strong class="block text-base tabular-nums">${esc(v)}</strong></div>`).join('')}
          </div>
          <details class="text-sm space-y-3"><summary class="cursor-pointer">Desglose de satisfacción y reclamaciones</summary>
            ${[['Por asesor',summary.byAdvisor],['Por atelier',summary.bySite],['Por mes',summary.byMonth],['Motivos frecuentes',summary.categories]]
              .map(([title,rows])=>`<div><h3 class="font-semibold">${title}</h3><ul>${rows.map(row=>`<li>${esc(row.label)} · ${esc(row.responses??row.total)}
                ${row.average==null?'':` · ${esc(row.average)} de 5`}${row.nps==null?'':` · NPS ${esc(row.nps)}`}</li>`).join('')||'<li>Sin registros</li>'}</ul></div>`).join('')}
            <p class="text-xs">Los promedios por grupo requieren cinco respuestas.</p>
          </details>`:''}
          <h3 class="font-semibold">Reclamaciones y sugerencias</h3>
          ${claims.map(claim=>`<details id="claim-${esc(claim.id)}" class="space-y-3 border-t border-current/15 pt-2">
            <summary class="cursor-pointer text-sm font-semibold">${esc(claim.clientName)} · ${esc(claim.category)} · ${esc(claim.status)}</summary>
            <p class="text-xs">${esc(claim.type)} · ${esc(claim.priority)} · ${esc(claim.owner||'Sin asignar')} · ${esc(formatDateTime(claim.createdAt))}</p>
            <p class="text-sm whitespace-pre-wrap break-words">${esc(claim.description)}</p>
            ${history(claim,esc,formatDateTime)}
            ${claim.status==='Cerrada'?'':`<form data-exp-manage="${esc(claim.id)}" class="space-y-3 text-xs">
              <div class="grid md:grid-cols-3 gap-2">
                <label class="block">Estado<select class="${select}" name="status">${stages.filter((s,i)=>i===stages.indexOf(claim.status)
                  ||(i>stages.indexOf(claim.status)&&(i!==4||claim.status==='Resuelta')&&(i!==2||claim.status!=='Recibida')))
                  .map(s=>option(esc,s,s,s===claim.status)).join('')}</select></label>
                ${admin?`<label class="block">Responsable<select name="advisorId" class="${select}">
                  ${option(esc,'','Sin asignar',!claim.advisorId)}
                  ${claim.advisorId&&!advisors.some(a=>a.id===claim.advisorId)?option(esc,claim.advisorId,claim.owner,true):''}
                  ${advisors.map(a=>option(esc,a.id,a.name,a.id===claim.advisorId)).join('')}</select></label>
                <label class="block">Prioridad<select name="priority" class="${select}">
                  ${['Normal','Alta','Urgente'].map(p=>option(esc,p,p,p===claim.priority)).join('')}</select></label>`:''}
              </div>
              <label class="block">Respuesta al cliente<textarea class="${input}" name="response" rows="2" maxlength="2000"></textarea></label>
              <label class="block">Resolución<textarea class="${input}" name="resolution" rows="2" maxlength="2000"></textarea></label>
              <p role="alert" class="text-[#DA291C]"></p>
              <button type="submit" class="${btn} ${btn}-primary">Guardar actualización</button>
            </form>`}
          </details>`).join('')||'<p class="text-sm">No hay reclamaciones en este ámbito.</p>'}`;
        submitForms(content,'[data-exp-manage]',(form,data)=>api(base+'/reclamaciones/'+encodeURIComponent(form.dataset.expManage),
          {method:'PATCH',body:JSON.stringify(data)}),refresh,()=>ns.toast('Reclamación actualizada.'));
        const claimId=new URLSearchParams(location.search).get('claim');
        const detail=claimId&&document.getElementById('claim-'+claimId);
        if(detail)detail.open=true;
        feedback.textContent='';
      } catch(error) {
        feedback.textContent=error.message;
      }
    }
    panel.addEventListener('toggle',()=>{if(panel.open&&!content.childElementCount)void refresh();});
    panel.querySelector('[data-exp-filters]')?.addEventListener('submit',event=>{event.preventDefault();void refresh();});
    if(new URLSearchParams(location.search).has('claim'))panel.open=true;
  }
  window.AuraExperience={customer,staff};
})();
