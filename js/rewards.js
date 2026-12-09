(function () {
  const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
  const fmt=value=>new Intl.NumberFormat('es-DO').format(Number(value??0));
  const money=value=>'RD$ '+new Intl.NumberFormat('es-DO',{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(value??0));
  const when=value=>value?new Intl.DateTimeFormat('es-DO',{dateStyle:'medium',timeZone:'America/Santo_Domingo'}).format(new Date(value)):'—';
  const code=value=>encodeURIComponent(value);
  const post=(api,path,body)=>api(path,{method:'POST',body:JSON.stringify(body)});
  const button=(label,attr='',primary=false)=>`<button type="button" class="ar-action${primary?' ar-primary':''}" ${attr}>${esc(label)}</button>`;
  const table=(head,body,empty,stack=false)=>body.length?`<div class="ar-table" ${stack?'data-ar-stack':''} tabindex="0" role="region" aria-label="${esc(head.join(', '))}"><table role="table">
    <thead><tr>${head.map(value=>`<th scope="col">${esc(value)}</th>`).join('')}</tr></thead>
    <tbody>${body.map(row=>`<tr role="row">${row.map((value,index)=>`<td role="cell"${stack?` data-label="${esc(head[index])}"`:''}>${value}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`: `<p class="ar-muted">${esc(empty)}</p>`;
  const movements={Earn:'Acumulación',Adjust:'Ajuste',Hold:'Reserva de puntos',Release:'Liberación',Redeem:'Canje',Expire:'Vencimiento',Reverse:'Reversión'};
  function eligibilityNote(offer) {
    const reason = {
      membership: 'La membresía debe estar activa.',
      level: 'Necesitas alcanzar el nivel ' + offer.min_level_name + '.',
      points: 'Te faltan ' + fmt(offer.missing_points) + ' puntos para este canje.',
      stock: 'Se agotaron los canjes disponibles.',
      open: 'Ya tienes una solicitud en curso para esta recompensa.',
      limit: 'Alcanzaste el límite de canjes para esta recompensa.',
      vehicle: 'No hay vehículos elegibles disponibles.'
    };
    return reason[offer.ineligible_reason] || 'Esta recompensa todavía no está disponible para tu membresía.';
  }
  const list=items=>`<ul>${(items||[]).map(value=>`<li>${esc(value)}</li>`).join('')}</ul>`;
  function recap(member,staff) {
    const m=member;
    const needed=Math.max(0,Number(m.next_threshold)-Number(m.qualifying));
    const span=Math.max(1,Number(m.next_threshold)-Number(m.threshold));
    const value=Math.min(span,Math.max(0,Number(m.qualifying)-Number(m.threshold)));
    return `<div class="ar-recap">
      <article class="ar-card" data-level="${esc(m.level_id)}">
        <span class="ar-card-brand">AURA MOTORS</span>
        <div><h2 class="ar-card-name">${esc(m.level_name)}</h2><p>${esc(m.name)}</p></div>
        <div><strong class="ar-number">${fmt(m.available)} puntos disponibles</strong>
        <p class="ar-member-id">Membresía ${esc(m.number)}<br>Desde ${when(m.joined_at)}</p></div>
      </article>
      <div class="ar-summary">
        ${m.suspended?'<strong>Membresía suspendida</strong>':''}
        <h3>${staff?'Beneficios del nivel':'Beneficios de tu nivel'}</h3>${list(m.benefits)}
        ${Number(m.discount_pct)>0?`<p>Hasta ${fmt(m.discount_pct)}% en unidades elegibles.</p>`:''}
        <p><strong class="ar-number">${fmt(m.qualifying)}</strong> puntos de clasificación</p>
        ${m.next_name?`<progress class="ar-progress" value="${value}" max="${span}" aria-label="Progreso hacia ${esc(m.next_name)}"></progress>
          <p>Faltan ${fmt(needed)} puntos para <strong>${esc(m.next_name)}</strong>.</p>
          <details><summary>Beneficios del próximo nivel</summary>${list(m.next_benefits)}</details>`:'<p>Has alcanzado el nivel más alto.</p>'}
        ${staff?`<p>${fmt(m.purchases)} ${m.purchases===1?'compra':'compras'} · Última compra ${when(m.last_sale)} · ${esc(m.segment)}</p>
          ${m.segment==='Reactivación'?'<p>Revisa las campañas de renovación aplicables a este cliente.</p>':''}`:''}
      </div></div>`;
  }
  function redemptionRows(data,staff,withActions) {
    return table(['Recompensa','Estado','Puntos','Vigencia',...(!staff&&withActions?['Acción']:[])],data.map(r=>[
      esc(r.name),esc(r.state),fmt(r.points),when(r.expires_at),
      ...(!staff&&withActions?[[ 'Solicitado','Reservado' ].includes(r.state)&&!r.quote_id
        ?button('Cancelar solicitud',`data-ar-release="${esc(r.id)}"`):'—']:[])
    ]),'Todavía no hay solicitudes de recompensa.',true);
  }
  function detail(root,data,{api,base,staff=false,readonly=false}){
    const m=data.member;
    const reload=()=>portal(root,{api,base,staff,readonly});
    const locked=staff||readonly?'':`<button type="button" class="ar-action ar-primary" data-ar-enroll>Inscribirme</button>`;
    if(!m){
      root.innerHTML=`<section class="ar"><div class="ar-summary"><h2>Aura Rewards</h2><p>${staff||readonly
        ? 'Este cliente todavía no está inscrito en el programa.'
        : 'Únete para acumular puntos en operaciones elegibles y acceder a los beneficios de tu membresía.'}</p>
        <div class="ar-actions">${locked}</div><p class="ar-status" data-ar-status role="status"></p></div></section>`;
      root.querySelector('[data-ar-enroll]')?.addEventListener('click',event=>run(event.currentTarget,root,async()=>{
        await post(api,base+'/enroll',{});await reload();
      }));
      return;
    }
    const history=table(['Fecha','Movimiento','Concepto','Puntos','Saldo al registrar'],data.history.map(row=>[
      when(row.created_at),esc(movements[row.kind]||row.kind),esc(row.description),
      `<span class="ar-number">${Number(row.delta)>0?'+':''}${fmt(row.delta)}</span>`,fmt(row.balance)
    ]),'Tus movimientos aparecerán después de la primera operación elegible.',true);
    const offers=data.catalog.map(offer=>`<article class="ar-row">
      <div><h3>${esc(offer.name)}</h3><p>${esc(offer.description)}</p>
        <small class="ar-muted">${esc(offer.category)} · ${esc(offer.min_level_name)} · Hasta ${when(offer.ends_at)}</small>
        ${offer.conditions?`<small>${esc(offer.conditions)}</small>`:''}</div>
      <div class="ar-summary"><strong class="ar-number">${fmt(offer.points)} puntos</strong>
        ${readonly?'':offer.eligible?button('Solicitar',`data-ar-offer="${esc(offer.id)}"`):`<small class="ar-muted">${esc(eligibilityNote(offer))}</small>`}</div>
      <div class="ar-offer-form" data-ar-offer-form="${esc(offer.id)}"></div>
    </article>`).join('');
    const referralUrl=m.referral_code?location.origin+'/?referido='+code(m.referral_code):'';
    root.innerHTML=`<section class="ar">
      ${recap(m,staff)}
      <p class="ar-status" data-ar-status role="status"></p>
      <section class="ar-block"><h2>Recompensas disponibles</h2>
        <div class="ar-list">${offers||'<p class="ar-muted">Las recompensas publicadas y vigentes aparecerán aquí.</p>'}</div></section>
      <section class="ar-block"><h2>Solicitudes y canjes</h2>${redemptionRows(data.redemptions,staff,!readonly)}</section>
      ${data.campaigns.length?`<section class="ar-block"><h2>Campañas disponibles</h2><div class="ar-list">${data.campaigns.map(c=>`
        <article class="ar-row"><div><h3>${esc(c.name)}</h3><p>${esc(c.description)}</p>
          <small>${c.bonus?fmt(c.bonus)+' puntos en compras elegibles · ':''}${c.promotion?esc(c.promotion)+' · ':''}Hasta ${when(c.ends_at)}</small></div></article>`).join('')}</div></section>`:''}
      ${staff?'':`<section class="ar-block"><h2>Historial de puntos</h2>${history}</section>
        <section class="ar-block"><h2>Evolución de membresía</h2>${table(['Fecha','Nivel','Puntos de clasificación'],data.levels.map(l=>[
          when(l.created_at),esc(l.name),fmt(l.points)]),'Tu evolución aparecerá a medida que cambies de nivel.',true)}</section>`}
      ${referralUrl&&!readonly?`<section class="ar-block"><h2>Mis referidos</h2>
        <p>${fmt(data.referrals.total)} registros · ${fmt(data.referrals.converted)} compras elegibles</p>
        <label>Tu enlace de referido<input data-ar-referral readonly value="${esc(referralUrl)}"></label>
        <div class="ar-actions">${button('Copiar enlace','data-ar-copy')}</div></section>`:''}
    </section>`;
    root.querySelector('[data-ar-copy]')?.addEventListener('click',async()=>{
      try { await navigator.clipboard.writeText(referralUrl);message(root,'Enlace copiado.'); }
      catch { root.querySelector('[data-ar-referral]').select();message(root,'El enlace está seleccionado para copiar.'); }
    });
    root.querySelectorAll('[data-ar-release]').forEach(el=>el.addEventListener('click',()=>run(el,root,async()=>{
      await post(api,base+'/redemptions/'+code(el.dataset.arRelease)+'/release',{});await reload();
      message(root,'Solicitud cancelada.');
    })));
    root.querySelectorAll('[data-ar-offer]').forEach(el=>el.addEventListener('click',()=>run(el,root,async()=>{
      const offer=data.catalog.find(item=>item.id===el.dataset.arOffer);
      const mount=el.closest('article').querySelector('[data-ar-offer-form]');
      if(mount.firstChild){mount.replaceChildren();return;}
      const options=offer.requires_vehicle?(await api(base+'/vehicles/'+code(offer.id))).items:[];
      if(offer.requires_vehicle&&!options.length){message(root,'En este momento no hay unidades elegibles disponibles.');return;}
      const key=crypto.randomUUID();
      mount.innerHTML=`<form class="ar-offer-form">
        ${offer.requires_vehicle?`<label>Vehículo elegible<select required name="vehicle_id"><option value="">Selecciona una unidad</option>
          ${options.map(item=>`<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('')}</select></label>`:''}
        <p>Se reservarán ${fmt(offer.points)} puntos. ${offer.requires_approval?'La solicitud requiere aprobación.':''}</p>
        <div class="ar-actions"><button type="submit" class="ar-action ar-primary">Confirmar solicitud</button></div></form>`;
      mount.querySelector('form').addEventListener('submit',event=>{
        event.preventDefault();
        const form=event.currentTarget;
        void run(form.querySelector('button'),root,async()=>{
          await post(api,base+'/redemptions',{reward_id:offer.id,request_key:key,vehicle_id:new FormData(form).get('vehicle_id')||null});
          await reload();
          message(root,'Recompensa solicitada.');
        });
      });
      mount.querySelector('select,button').focus();
    })));
  }
  function message(root,text){
    const el=root.querySelector('[data-ar-status]');
    if(el)el.textContent=text;
  }
  async function run(control,root,fn){
    if(control.disabled)return;
    control.disabled=true;
    message(root,'');
    try { await fn(); }
    catch(error){message(root,error.message||'No se pudo completar la operación.');}
    finally {control.disabled=false;}
  }
  async function portal(root,opts){
    root.innerHTML='<section class="ar"><p role="status">Cargando Aura Rewards…</p></section>';
    try { detail(root,await opts.api(opts.base),opts); }
    catch(error){
      root.innerHTML=`<section class="ar"><p role="alert">${esc(error.message)}</p><div>${button('Reintentar','data-ar-retry')}</div></section>`;
      root.querySelector('[data-ar-retry]').addEventListener('click',()=>portal(root,opts));
    }
  }
  window.AuraRewards={esc,fmt,money,when,table,post,button,run,message,portal,detail,redemptionRows};
})();
