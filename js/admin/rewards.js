(function (ns,ui) {
  const {api}=ns.utils;
  const {esc,fmt,money,when,table,button,post,run,message,detail}=ui;
  const base='/api/admin/rewards';
  const sections=[['overview','Resumen'],['members','Miembros'],['rules','Reglas y niveles'],['catalog','Recompensas'],['campaigns','Campañas'],['requests','Canjes']];
  const activity={sale:'Compras completadas',tradein:'Trade-In completado',referral:'Referido convertido',service:'Mantenimiento completado',anniversary:'Aniversario'};
  const field=(label,name,value='',attrs='')=>`<label>${esc(label)}<input name="${esc(name)}" value="${esc(value)}" ${attrs}></label>`;
  const num=(label,name,value,attrs='')=>field(label,name,value,'type="number" '+attrs);
  const check=(label,name,on)=>`<label><span><input type="checkbox" name="${name}"${on?' checked':''}> ${esc(label)}</span></label>`;
  const area=(label,name,value='',required=false)=>`<label>${esc(label)}<textarea name="${name}" rows="3"${required?' required':''}>${esc(value)}</textarea></label>`;
  const choices=(label,name,value,items,empty='')=>`<label>${esc(label)}<select name="${name}"${empty?'':' required'}>
    ${empty?`<option value="">${esc(empty)}</option>`:''}${items.map(item=>{
      const x=typeof item==='object'?item:{id:item,name:item};
      return `<option value="${esc(x.id)}"${String(x.id)===String(value)?' selected':''}>${esc(x.name)}</option>`;
    }).join('')}</select></label>`;
  const submit=label=>`<div><button type="submit" class="ar-action ar-primary">${esc(label)}</button></div>`;
  const body=form=>{
    const data=Object.fromEntries(new FormData(form));
    for(const input of form.querySelectorAll('[type="checkbox"]'))if(input.name!=='sales')data[input.name]=input.checked;
    for(const input of form.querySelectorAll('[type="datetime-local"]'))data[input.name]=input.value?new Date(input.value).toISOString():'';
    return data;
  };
  const dateField=(label,name,value)=>{
    const d=value?new Date(value):null;
    const local=d? new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16):'';
    return field(label,name,local,'type="datetime-local" required');
  };
  const put=(path,data,method='PUT')=>api(base+path,{method,body:JSON.stringify(data)});
  const pagination=offset=>`<div class="ar-actions">${offset?button('Anterior','data-ar-page="-100"'):''}${button('Siguiente','data-ar-page="100"')}</div>`;
  const active=x=>!x.active?'Desactivada':Date.parse(x.starts_at)>Date.now()?'Programada':Date.parse(x.ends_at)<=Date.now()?'Vencida':'Publicada';

  async function render(root) {
    let tab='overview',query='',level='',offset=0,options;
    const load=async()=>{
      root.innerHTML='<section class="ar"><p role="status">Cargando Aura Rewards…</p></section>';
      try {
        const params=new URLSearchParams({q:query,level,offset});
        const data=await api(base+'?'+params);
        draw(data);
      } catch(error){
        root.innerHTML=`<section class="ar"><p role="alert">${esc(error.message)}</p><div>${button('Reintentar','data-ar-retry')}</div></section>`;
        root.querySelector('[data-ar-retry]').addEventListener('click',load);
      }
    };
    const onSubmit=(mount,selector,operation,done=load)=>mount.querySelectorAll(selector).forEach(form=>form.addEventListener('submit',event=>{
      event.preventDefault();const control=event.submitter||form.querySelector('[type="submit"]');
      void run(control,mount,async()=>{await operation(form,body(form));await done();});
    }));
    function overview(data){
      const m=data.metrics;
      const values=[['Inscritos',fmt(m.enrolled)],['Recurrentes',fmt(m.recurring)],['VIP',fmt(m.vip)],
        ['Tasa de recompra',fmt(m.repurchase_rate)+'%'],['Puntos emitidos',fmt(m.issued)],['Puntos canjeados',fmt(m.redeemed)],
        ['Puntos vencidos',fmt(m.expired)],['Beneficios utilizados',fmt(m.benefits_used)],['Ingresos de clientes recurrentes',money(m.recurring_revenue)],
        ['Descuentos de fidelización',money(m.discounts)],['Costo de recompensas',money(m.fulfillment_cost)],['Costo total del programa',money(Number(m.fulfillment_cost)+Number(m.discounts))]];
      return `<section class="ar-block"><h2>Indicadores del programa</h2>
        <dl class="ar-metrics">${values.map(([key,value])=>`<div><dt>${esc(key)}</dt><dd class="ar-number">${esc(value)}</dd></div>`).join('')}</dl>
        <h3>Miembros por nivel</h3>
        ${data.levels.map(l=>`<div class="ar-level-count"><span>${esc(l.name)}</span>
          <progress class="ar-progress" aria-label="${esc(l.name)}" max="${Math.max(1,m.enrolled)}" value="${l.members}"></progress><strong>${fmt(l.members)}</strong></div>`).join('')}
        <div><a class="ar-action" href="/admin.html?report=rewards_miembros">Abrir centro de reportes</a></div></section>`;
    }
    function members(data){
      const rows=data.members.map(m=>[esc(m.name),esc(m.level_name||'Sin inscripción'),esc(m.segment),fmt(m.available),
        fmt(m.purchases),money(m.amount_rd),when(m.last_sale),button('Ver ficha',`data-ar-member="${esc(m.customer_id)}"`)]);
      return `<section class="ar-block"><form id="ar-member-search" class="ar-form"><div class="ar-grid">
        ${field('Buscar por nombre','q',query)}${choices('Nivel','level',level,data.levels,'Todos los niveles')}</div>${submit('Buscar')}</form>
        ${table(['Cliente','Nivel','Segmento','Puntos','Compras','Importe acumulado','Última compra','Ficha'],rows,'No hay clientes para estos filtros.')}
        ${data.members.length===100||offset?pagination(offset):''}<div data-ar-member-detail></div></section>`;
    }
    function rules(data){
      const p=data.policy;
      return `<section class="ar-block"><h2>Acumulación de puntos</h2>
        ${data.rules.map(r=>`<details><summary>${esc(activity[r.activity]||r.activity)} · ${fmt(r.points)} puntos</summary>
          <form class="ar-form" data-ar-rule="${esc(r.activity)}"><div class="ar-grid">
          ${num('Puntos','points',r.points,'min="0" required')}
          ${r.activity==='sale'?num('Por cada RD$ de compra','unit_rd',r.unit_rd,'min="1" step=".01" required'):''}
          ${num('Días de vigencia, vacío si no vence','valid_days',r.valid_days,'min="1" max="3650"')}
          ${check('Activar la regla','enabled',r.enabled)}</div>${submit('Guardar regla')}</form></details>`).join('')}
        <h2>Niveles</h2><form class="ar-form" id="ar-levels">
          ${data.levels.map(l=>`<details open><summary>${esc(l.name)}</summary><div class="ar-grid">
            ${field('Nombre','name'+l.id,l.name,'required maxlength="80"')}
            ${num('Puntos de clasificación requeridos','threshold'+l.id,l.threshold,'min="0" required')}
            ${num('Descuento máximo (%)','discount'+l.id,l.discount_pct,'min="0" max="100" step=".01" required')}
            ${area('Beneficios, uno por línea','benefits'+l.id,l.benefits.join('\n'))}</div></details>`).join('')}
          ${check('Actualizar al nivel inferior cuando caiga la puntuación','downgrade',p.downgrade)}
          ${submit('Guardar niveles')}</form>
        <h2>Política comercial</h2><form class="ar-form" id="ar-policy"><div class="ar-grid">
          ${num('Margen mínimo (%)','margin_pct',p.margin_pct,'min="0" max="99" step=".01" required')}
          ${num('Días de inactividad','inactive_days',p.inactive_days,'min="30" max="3650" required')}
          ${num('Compras acumuladas para alto valor (RD$)','high_value_rd',p.high_value_rd,'min="1" step=".01" required')}
          ${num('Compras acumuladas para VIP (RD$)','vip_value_rd',p.vip_value_rd,'min="1" step=".01" required')}</div>
          ${submit('Guardar política')}</form></section>`;
    }
    function records(data,kind){
      const key=kind==='catalog'?'rewards':'campaigns';
      const isCatalog=key==='rewards';
      return `<section class="ar-block"><div class="ar-head"><h2>${isCatalog?'Catálogo de recompensas':'Campañas activas y programadas'}</h2>
        ${button(isCatalog?'Nueva recompensa':'Nueva campaña','data-ar-record=""',true)}</div>
        ${table(['Nombre','Estado','Inicio','Vencimiento','Editar'],data[key].map(r=>[
          esc(r.name),esc(active(r)),when(r.starts_at),when(r.ends_at),button('Editar',`data-ar-record="${esc(r.id)}"`)
        ]),'Aún no hay registros publicados ni en preparación.')}<div data-ar-record-form></div></section>`;
    }
    function requests(data){
      return `<section class="ar-block"><h2>Solicitudes y canjes</h2>
        ${table(['Cliente','Recompensa','Estado','Puntos','Vencimiento','Gestión'],data.redemptions.map(r=>[
          esc(r.customer),esc(r.reward),esc(r.state),fmt(r.points),when(r.expires_at),
          ['Solicitado','Reservado'].includes(r.state)?button('Gestionar',`data-ar-request="${esc(r.id)}"`):'—'
        ]),'Todavía no hay solicitudes.')}<div data-ar-request-form></div></section>`;
    }
    function draw(data){
      const content=tab==='overview'?overview(data):tab==='members'?members(data):tab==='rules'?rules(data):
        tab==='requests'?requests(data):records(data,tab);
      root.innerHTML=`<div class="ar"><nav aria-label="Administración de Aura Rewards" class="ar-actions ar-nav">
        ${sections.map(([key,label])=>button(label,`data-ar-tab="${key}" aria-pressed="${key===tab}"`)).join('')}</nav>
        <p class="ar-status" data-ar-status role="status"></p>${content}</div>`;
      for(const el of root.querySelectorAll('[data-ar-tab]'))el.addEventListener('click',()=>{tab=el.dataset.arTab;draw(data);});
      onSubmit(root,'#ar-member-search',async(form,b)=>{query=b.q;level=b.level;offset=0;});
      for(const el of root.querySelectorAll('[data-ar-page]'))el.addEventListener('click',()=>{
        offset=Math.max(0,offset+Number(el.dataset.arPage));void load();
      });
      for(const el of root.querySelectorAll('[data-ar-member]'))el.addEventListener('click',()=>run(el,root,()=>showMember(el.dataset.arMember)));
      onSubmit(root,'[data-ar-rule]',(form,b)=>put('/rules/'+encodeURIComponent(form.dataset.arRule),b,'PATCH'));
      onSubmit(root,'#ar-levels',(form,b)=>put('/levels',{downgrade:b.downgrade,levels:data.levels.map(l=>({
        name:b['name'+l.id],threshold:b['threshold'+l.id],discount_pct:b['discount'+l.id],
        benefits:b['benefits'+l.id].split('\n').map(x=>x.trim()).filter(Boolean)
      }))}));
      onSubmit(root,'#ar-policy',(form,b)=>put('/policy',b));
      for(const el of root.querySelectorAll('[data-ar-record]'))el.addEventListener('click',()=>run(el,root,()=>showRecord(data,el.dataset.arRecord)));
      for(const el of root.querySelectorAll('[data-ar-request]'))el.addEventListener('click',()=>showRequest(data.redemptions.find(r=>r.id===el.dataset.arRequest)));
    }
    async function showMember(id){
      const key=encodeURIComponent(id),mount=root.querySelector('[data-ar-member-detail]');
      const data=await api(base+'/members/'+key);
      const m=data.member;
      const available=data.sales.filter(s=>!s.reversed&&s.credited==null);
      mount.innerHTML=`<section class="ar-block"><h2>Expediente de fidelización</h2><p data-ar-status role="status"></p>
        <div data-ar-member-summary></div>
        <h3>Compras registradas</h3>
        ${table(['Venta','Atelier','Fecha','Importe','Estado'],data.sales.map(s=>[
          esc(s.codigo),esc(s.site),when(s.vendido_en),money(s.precio_rd),s.reversed?'Revertida en Rewards':s.credited!=null?fmt(s.credited)+' puntos':'Sin acreditar'
        ]),'No hay ventas registradas.')}
        ${m?`<details><summary>Ajustar puntos</summary><form id="ar-adjust" class="ar-form">
          ${num('Puntos a sumar o restar','points','','required')}${field('Motivo','reason','','required minlength="5" maxlength="240"')}
          ${submit('Registrar ajuste')}</form></details>
          <details><summary>${m.suspended?'Reactivar':'Suspender'} membresía</summary><form id="ar-suspend" class="ar-form">
          ${field('Motivo','reason','','required minlength="5" maxlength="240"')}${submit(m.suspended?'Reactivar membresía':'Suspender membresía')}</form></details>`:
          `<form id="ar-enroll-admin" class="ar-form">${submit('Inscribir cliente')}</form>`}
        ${available.length?`<details><summary>Incorporar compras históricas</summary><form id="ar-backfill" class="ar-form">
          <p>Selecciona las ventas revisadas que deseas acreditar.</p>
          ${available.map(s=>`<label><span><input type="checkbox" name="sales" value="${esc(s.id)}">
            ${esc(s.codigo)} · ${when(s.vendido_en)} · ${money(s.precio_rd)}</span></label>`).join('')}
          ${field('Motivo de incorporación','reason','','required minlength="5" maxlength="240"')}
          ${submit('Acreditar ventas seleccionadas')}</form></details>`:''}
        ${data.sales.some(s=>!s.reversed)?`<details><summary>Revertir puntos de una venta anulada</summary><form id="ar-reverse" class="ar-form">
          <p>Registra la reversión en el programa después de confirmar la anulación comercial.</p>
          ${choices('Venta','sale','',data.sales.filter(s=>!s.reversed).map(s=>({id:s.id,name:s.codigo})),'Selecciona una venta')}
          ${field('Referencia o motivo de anulación','reason','','required minlength="5" maxlength="240"')}
          ${submit('Registrar reversión')}</form></details>`:''}</section>`;
      detail(mount.querySelector('[data-ar-member-summary]'),data,{api,base:base+'/members/'+key,readonly:true});
      const again=()=>showMember(id);
      const adjustKey=crypto.randomUUID();
      onSubmit(mount,'#ar-adjust',(f,b)=>post(api,base+'/members/'+key+'/adjust',{...b,request_key:adjustKey}),again);
      onSubmit(mount,'#ar-suspend',(f,b)=>post(api,base+'/members/'+key+'/suspend',{...b,suspended:!m.suspended}),again);
      onSubmit(mount,'#ar-enroll-admin',()=>post(api,base+'/members/'+key+'/enroll',{}),again);
      onSubmit(mount,'#ar-backfill',(f,b)=>post(api,base+'/members/'+key+'/backfill',{reason:b.reason,sales:new FormData(f).getAll('sales')}),again);
      onSubmit(mount,'#ar-reverse',(f,b)=>post(api,base+'/sales/'+encodeURIComponent(b.sale)+'/reverse',{reason:b.reason}),again);
    }
    async function showRecord(data,key){
      const mount=root.querySelector('[data-ar-record-form]');
      options ||= await api(base+'/options');
      const isCatalog=tab==='catalog',kind=isCatalog?'rewards':'campaigns';
      const item=data[kind].find(r=>r.id===key)||{};
      const limits=(label,n,fieldKey)=>choices(label,fieldKey,item[fieldKey],options[n],'Sin restricción');
      mount.innerHTML=`<section class="ar-block"><h3>${key?'Editar':'Crear'} ${isCatalog?'recompensa':'campaña'}</h3>
        <p data-ar-status role="status"></p><form class="ar-form"><div class="ar-grid">
          ${field('Nombre','name',item.name,'required maxlength="140"')}${area('Descripción','description',item.description,true)}
          ${dateField('Inicio','starts_at',item.starts_at)}${dateField('Vencimiento','ends_at',item.ends_at)}
          ${choices('Nivel mínimo','min_level',item.min_level,data.levels,isCatalog?'':'Todos los niveles')}
          ${isCatalog?`
            ${choices('Categoría','category',item.category,data.categories)}
            ${num('Puntos requeridos','points',item.points??0,'min="0" required')}
            ${num('Descuento de vehículo (%)','discount_pct',item.discount_pct??0,'min="0" max="100" step=".01"')}
            ${num('Costo de prestación (RD$)','cost_rd',item.cost_rd??0,'min="0" step=".01"')}
            ${num('Disponibilidad total, vacío para ilimitada','stock',item.stock,'min="1"')}
            ${num('Límite por cliente','per_customer',item.per_customer??1,'min="1" required')}
            ${num('Días del período por cliente, vacío para todo el programa','period_days',item.period_days,'min="1" max="3650"')}
            ${limits('Marca','brands','brand_id')}${limits('Modelo','models','model_id')}
            ${limits('Vehículo','vehicles','vehicle_id')}${limits('Atelier','sites','site_id')}
            ${area('Condiciones de elegibilidad y uso','conditions',item.conditions)}
            ${check('Requiere autorización','requires_approval',item.requires_approval??true)}
            ${check('Compatible con promociones que permitan acumular','stacks_with_promotion',item.stacks_with_promotion)}
          `:`
            ${choices('Segmento','segment',item.segment,data.segments,'Todos los segmentos')}
            ${choices('Promoción asociada','promotion_id',item.promotion_id,options.promotions,'Sin promoción asociada')}
            ${choices('Recompensa del segmento','reward_id',item.reward_id,data.rewards,'Sin recompensa asociada')}
            ${num('Bonificación de puntos','bonus',item.bonus??0,'min="0" required')}
          `}
          ${check('Publicada','active',item.active)}</div>${submit('Guardar')}</form></section>`;
      onSubmit(mount,'form',(form,b)=>put('/'+kind+(key?'/'+encodeURIComponent(key):''),b,key?'PUT':'POST'));
      mount.querySelector('input').focus();
    }
    function showRequest(r){
      const mount=root.querySelector('[data-ar-request-form]');
      const options=[{id:'release',name:'Rechazar o liberar puntos'}];
      if(r.state==='Solicitado')options.unshift({id:'approve',name:'Autorizar solicitud'});
      if(r.state==='Reservado'&&r.category!=='Vehículo')options.unshift({id:'complete',name:'Confirmar prestación realizada'});
      mount.innerHTML=`<section class="ar-block"><h3>${esc(r.reward)} · ${esc(r.customer)}</h3><p data-ar-status role="status"></p>
        <form class="ar-form">${choices('Acción','action','',options,'Selecciona una acción')}
          ${field('Motivo o referencia de prestación','reason','','required minlength="5" maxlength="240"')}${submit('Guardar gestión')}</form></section>`;
      onSubmit(mount,'form',(form,b)=>post(api,base+'/redemptions/'+encodeURIComponent(r.id),b));
    }
    await load();
  }
  ns.modules.rewards=render;
})(window.AuraAdmin,window.AuraRewards);
