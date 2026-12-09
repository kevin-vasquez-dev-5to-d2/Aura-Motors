(() => {
  const ns=window.AuraAdmin;
  const {api,esc,hasPerm,formatRd}=ns.utils;
  const count=value=>new Intl.NumberFormat('es-DO').format(value);
  const ratio=(n,d)=>d?count(Math.round(1000*n/d)/10)+' %':'Sin datos';
  const report=key=>'/admin.html?report='+key;
  function table(title,columns,data,empty='Sin registros para este filtro.'){
    if(!data.length)return `<p class="text-xs">${esc(empty)}</p>`;
    return `<div class="admin-table-wrap" role="region" tabindex="0" aria-label="${esc(title)}"><table class="admin-table">
      <thead><tr>${columns.map(([label])=>`<th scope="col">${esc(label)}</th>`).join('')}</tr></thead>
      <tbody>${data.map(row=>`<tr>${columns.map(([,render],index)=>`<${index?'td':'th scope="row"'}>${esc(render(row))}</${index?'td':'th'}>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`;
  }
  ns.mountAuraIntelligence=viewport=>{
    if(!hasPerm('reports:read')||!hasPerm('clients:read'))return;
    const details=document.createElement('details');
    details.className='admin-card p-4 sm:p-5 space-y-4';
    details.innerHTML=`
      <summary class="cursor-pointer font-display font-semibold">Aura Intelligence</summary>
      <form class="flex flex-wrap items-end gap-3 text-xs">
        <label>Período <select name="days" class="adm-select">
          <option value="30">30 días</option><option value="90" selected>90 días</option><option value="365">365 días</option>
        </select></label>
        <label>Atelier <select name="site" class="adm-select"><option value="">Todos los ateliers</option></select></label>
        <button class="adm-btn" type="submit">Aplicar filtros</button>
      </form>
      <p role="status" class="text-xs"></p><div data-aura-metrics class="space-y-4"></div>`;
    viewport.append(details);
    const form=details.querySelector('form'),button=form.querySelector('button'),picker=form.elements.site,
      output=details.querySelector('[data-aura-metrics]'),status=details.querySelector('[role="status"]');
    let loaded=false;
    async function load(){
      if(button.disabled)return;
      button.disabled=true;
      status.textContent='Cargando indicadores…';
      try {
        const params=new URLSearchParams(new FormData(form));
        const d=await api('/api/admin/inteligencia-comercial/company?'+params);
        if(picker.options.length===1)for(const s of d.options)picker.add(new Option(s.name,s.id));
        const m=d.conversion,rows=[
          ['Oportunidades',count(m.total)],['Ganadas',count(m.won)],['Perdidas',count(m.lost)],
          ['Conversión',ratio(m.won,m.total)],['Tiempo de cierre',m.closeDays==null?'Sin datos':count(m.closeDays)+' días'],
          ['Cotizaciones a venta',ratio(m.quoteSales,m.quotes)],
          ['Citas a compra',ratio(m.appointmentSales,m.appointments)],['Pruebas a compra',ratio(m.driveSales,m.drives)]
        ];
        const conversionTable=(heading,list)=>table(heading,[['Grupo',r=>r.label||'Sin atelier'],['Ganadas',r=>count(r.won)],
          ['Total',r=>count(r.total)],['Conversión',r=>ratio(r.won,r.total)]],list);
        output.innerHTML=`
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
            ${rows.map(([label,value])=>`<div class="rounded-lg p-3 border border-[var(--adm-border)]">
              <span class="text-xs">${esc(label)}</span><strong class="block text-lg tabular-nums">${esc(value)}</strong></div>`).join('')}
          </div>
          <p class="text-xs text-[var(--adm-text-muted)]">Oportunidades ganadas sobre todas las abiertas en el período. Cotizaciones vinculadas a una venta sobre emitidas. Citas y pruebas completadas con compra del mismo cliente y unidad en los 60 días siguientes.</p>
          <details><summary class="cursor-pointer font-semibold">Conversión por asesor y atelier</summary>
            ${conversionTable('Conversión por asesor',d.advisors)}
            ${conversionTable('Conversión por atelier',d.sites)}
            ${table('Motivos de pérdida',[['Motivo',r=>r.reason],['Oportunidades',r=>count(r.total)]],m.lossReasons)}
            <a class="adm-btn" href="${report('inteligencia_conversion')}">Ver reporte de conversión</a>
          </details>
          <details><summary class="cursor-pointer font-semibold">Demanda y disponibilidad</summary>
            <p class="text-xs my-2">Lista de espera · ${d.cases.active} abiertas · ${d.cases.matched} con coincidencias ·
              ${d.cases.unfulfilled} sin unidades · ${d.cases.colorReview} por confirmar color</p>
            ${table('Señales de demanda',[['Tipo',r=>r.kind],['Interés',r=>r.item],['Registros',r=>count(r.total)]],d.demand)}
            ${table('Demanda por modelo',[['Modelo',r=>r.model],['Señales',r=>count(r.total)],['Disponibles',r=>count(r.stock)]],d.modelSignals)}
            <a class="adm-btn" href="${report('inteligencia_demanda')}">Ver demanda</a>
            <a class="adm-btn" href="${report('inteligencia_espera')}">Ver lista de espera</a>
          </details>
          <details><summary class="cursor-pointer font-semibold">Inventario y rotación</summary>
            ${table('Stock por atelier',[['Atelier',r=>r.label],['Disponibles',r=>count(r.available)],['Baja rotación',r=>count(r.slow)]],d.stockBySite)}
            ${table('Unidades disponibles',[['Unidad',r=>r.title],['Días',r=>count(r.age)],['Señales',r=>count(r.demand)],
              ...(d.inventory.some(i=>Object.hasOwn(i,'acquisition'))?[
                ['Adquisición',r=>r.acquisition==null?'Sin registro':formatRd(r.acquisition)],
                ['Gastos',r=>r.expenses==null?'Sin registro':formatRd(r.expenses)]]:[])],d.inventory)}
            <a class="adm-btn" href="${report('inventario')}">Ver reporte de inventario</a>
          </details>
          <details><summary class="cursor-pointer font-semibold">Clientes y recompra</summary>
            ${table('Clientes por segmento',[['Segmento',r=>r.label],['Clientes',r=>count(r.total)],['Compradores',r=>count(r.buyers)],
              ['Recurrentes',r=>count(r.recurrent)],['Reactivación',r=>count(r.reactivation)],['Alto valor',r=>count(r.highValue)]],d.customers)}
            ${table('Seguimientos prioritarios',[['Cliente',r=>r.name],['Puntaje',r=>count(r.score)]],d.priorities)}
            <a class="adm-btn" href="${report('inteligencia_clientes')}">Ver recencia, frecuencia y valor</a>
          </details>
          <div><h3 class="font-semibold">Recomendaciones</h3><ul class="space-y-2 mt-2">
            ${d.recommendations.map(item=>`<li class="p-3 rounded-lg border border-[var(--adm-border)] text-sm">
              <strong>${esc(item.title)}</strong> · ${esc(item.priority)}
              <p>${esc(item.reason)}</p><p class="text-xs">${esc(new Date(item.at).toLocaleString('es-DO'))}</p>
              <a class="underline" href="${esc(item.href)}">${esc(item.action)}</a>
            </li>`).join('')||'<li class="text-xs">Los registros actuales no activan recomendaciones.</li>'}
          </ul></div>`;
        loaded=true;
        status.textContent='Indicadores actualizados.';
      }catch(error){status.textContent=error.message;}
      finally{button.disabled=false;}
    }
    details.addEventListener('toggle',()=>{if(details.open&&!loaded)void load();});
    form.addEventListener('submit',event=>{event.preventDefault();void load();});
  };
})();
