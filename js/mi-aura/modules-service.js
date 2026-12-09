/**
 * MI AURA — MÓDULOS DE SERVICIO: TRADE-IN (MULTI-FOTO), MENSAJERÍA CONCIERGE,
 * POSVENTA + LISTA DE ESPERA Y PERFIL / SEGURIDAD
 */
(function () {
  const { esc, formatRd, formatDate, formatDateTime, showToast, apiFetch, modules } = window.MiAuraAPI;

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
      reader.readAsDataURL(file);
    });
  }


  modules.tradein = async function renderTradeIn(root) {
    const base='/api/tasaciones';
    const {items,next}=await apiFetch(base);
    const field=(label,name,attrs='required maxlength="80"')=>`<label class="block">${label}<input name="${name}" ${attrs} class="miaura-input block w-full mt-1"></label>`;
    const note=(label,name,max)=>`<label class="block">${label}<textarea name="${name}" required maxlength="${max}" rows="2" class="miaura-input block w-full mt-1"></textarea></label>`;
    root.innerHTML=`
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section class="miaura-card p-6 space-y-4">
          <h2 class="font-display font-bold text-xl">Solicitar tasación Trade-In</h2>
          <form id="ma-trade-form" class="space-y-3 text-sm">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              ${field('Marca','marca')}${field('Modelo','modelo','required maxlength="100"')}
              ${field('Año','anio',`required type="number" min="1886" max="${new Date().getFullYear()+1}"`)}
              ${field('Kilometraje','kilometraje','required type="number" min="0" max="9999999"')}
              ${field('Combustible','combustible')}${field('Transmisión','transmision')}
              ${field('Color','color')}${field('VIN (opcional)','vin','maxlength="17" pattern="[A-HJ-NPR-Za-hj-npr-z0-9]{17}"')}
            </div>
            ${note('Condición general','condicion',1000)}${note('Accidentes o reparaciones anteriores','accidentes',1000)}
            ${note('Estado mecánico','mecanica',1000)}${note('Estado de la carrocería','carroceria',1000)}
            ${[['Exterior','exterior',true],['Interior','interior',true],['Daños','danos',false]].map(([label,key,required])=>
              field('Foto '+label.toLowerCase()+(required?'':' (opcional)'),key,`type="file" accept="image/jpeg,image/png,image/webp" data-aura-max-bytes="2097152" aria-describedby="ma-trade-photos-help"${required?' required':''}`)).join('')}
            <p id="ma-trade-photos-help" class="text-xs">JPG, PNG o WebP hasta 2 MiB por foto. Se requieren exterior e interior.</p>
            <p role="alert" class="hidden text-[#DA291C]"></p>
            <button type="submit" class="btn-rosso px-4 py-2">Enviar tasación</button>
          </form>
        </section>
        <section class="miaura-card p-6 space-y-4">
          <h2 class="font-display font-bold text-xl">Mis tasaciones</h2>
          <div class="space-y-3" data-trade-list>${items.map(x=>`<button type="button" class="miaura-subcard p-3 text-left w-full" data-trade-id="${esc(x.id)}">
            <strong>${esc(x.marca)} ${esc(x.modelo)}</strong> · ${esc(x.estado)}
          </button>`).join('')||'<p class="text-sm">Todavía no has solicitado una tasación.</p>'}</div>
          ${next?'<button type="button" class="miaura-input" data-trade-more>Cargar más</button>':''}
          <div data-trade-details aria-live="polite"></div>
        </section>
      </div>`;
    const form=root.querySelector('#ma-trade-form');
    form.onsubmit=async event=>{
      event.preventDefault();
      const data=new FormData(form),body=Object.fromEntries(data),button=form.querySelector('button'),error=form.querySelector('[role="alert"]');
      button.disabled=true;error.classList.add('hidden');
      try{
        body.fotos=[];
        for(const [name,category] of [['exterior','Exterior'],['interior','Interior'],['danos','Daños']]){
          const file=data.get(name);
          delete body[name];
          if(!file?.size)continue;
          if(file.size>2097152)throw new Error('Cada fotografía debe pesar hasta 2 MB.');
          body.fotos.push({category,data:await fileToDataUrl(file)});
        }
        await apiFetch(base,{method:'POST',body:JSON.stringify(body)});
        showToast('Tasación solicitada.');await renderTradeIn(root);
      }catch(err){error.textContent=err.message;error.classList.remove('hidden');}
      finally{button.disabled=false;}
    };
    const details=root.querySelector('[data-trade-details]');
    let sequence=0;
    async function open(id){
      const ticket=++sequence;
      details.textContent='Consultando tasación…';
      try{
        const {item,history,fotos}=await apiFetch(base+'/'+encodeURIComponent(id));
        if(ticket!==sequence)return;
        details.innerHTML=`<div class="miaura-subcard p-4 space-y-3">
          <h3 class="font-semibold">${esc(item.marca)} ${esc(item.modelo)}</h3>
          <p>${esc(item.estado)}${item.oferta_rd?' · '+formatRd(item.oferta_rd):''}</p>
          <ul class="text-sm space-y-1">${history.map(x=>`<li>${esc(formatDate(x.creado_en))} · ${esc(x.detalle)}</li>`).join('')}</ul>
          <div class="flex flex-wrap gap-2">${fotos.map(x=>`<a class="miaura-input" target="_blank" rel="noopener" href="${base}/${encodeURIComponent(id)}/fotos/${encodeURIComponent(x.id)}">${esc(x.categoria)}</a>`).join('')}</div>
          <div class="flex flex-wrap gap-2">${(item.estado==='Oferta enviada'?['aceptar','rechazar']:[]).map(action=>`<button type="button" class="miaura-input" data-trade-decision="${action}">${action==='aceptar'?'Aceptar oferta':'Rechazar oferta'}</button>`).join('')}</div>
        </div>`;
        details.querySelectorAll('[data-trade-decision]').forEach(b=>b.onclick=async()=>{
          if(!confirm(b.textContent+' de tasación'))return;
          const buttons=[...details.querySelectorAll('[data-trade-decision]')];
          buttons.forEach(button=>button.disabled=true);
          try{
            await apiFetch(base+'/'+encodeURIComponent(id),{method:'PATCH',body:JSON.stringify({accion:b.dataset.tradeDecision,version:item.actualizado_en})});
            showToast('Respuesta guardada.');await renderTradeIn(root);
          }catch(err){showToast(err.message,false);await open(id);}
        });
      }catch(err){if(ticket===sequence)details.textContent=err.message;}
    }
    const list=root.querySelector('[data-trade-list]');
    list.onclick=event=>{const button=event.target.closest('[data-trade-id]');if(button)void open(button.dataset.tradeId);};
    let page=1;
    const more=root.querySelector('[data-trade-more]');
    if(more)more.onclick=async()=>{
      more.disabled=true;
      try{
        const {items,next}=await apiFetch(base+'?page='+(page+1));page++;
        for(const item of items){
          const button=document.createElement('button');
          button.type='button';button.className='miaura-subcard p-3 text-left w-full';
          button.dataset.tradeId=item.id;button.textContent=[item.marca,item.modelo,'·',item.estado].join(' ');
          list.append(button);
        }
        more.hidden=!next;
      }catch(err){showToast(err.message,false);}
      finally{more.disabled=false;}
    };
  };

  modules.mensajes = async function renderMensajes(root) {
    const params = new URLSearchParams(location.search);
    const reservationId = params.get('tab')==='mensajes' ? params.get('reserva') : null;
    const [{conversations:threads,experienceUpdates=[]},{concierge}] = await Promise.all([
      apiFetch('/api/mi-aura/conversaciones'),
      reservationId ? apiFetch('/api/mi-aura/reservas/'+encodeURIComponent(reservationId)).then(r=>({concierge:r.reservation})) :
        apiFetch('/api/mi-aura/asesor')
    ]);

    root.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section class="lg:col-span-5 miaura-card rounded-2xl p-6 space-y-4">
          <h2 class="font-display font-bold text-xl uppercase">Nuevo Mensaje al Concierge</h2>
          ${concierge ? window.AuraReservationAdvisor.render(concierge,{messageLink:false}) : '<p class="text-xs">Tu atelier aún no te ha asignado un asesor.</p>'}
          <form id="ma-msg-new-form" class="space-y-3 text-xs font-mono-tech" ${concierge?.canMessage?'':'hidden'}>
            <div>
              <label class="block mb-1" style="color: var(--ma-ink-muted);">Asunto</label>
              <input id="ma-msg-subject" type="text" value="${esc(reservationId&&concierge?.codigo_reserva?'Reserva '+concierge.codigo_reserva:'')}" required placeholder="Ej: Consulta sobre disponibilidad o entrega" class="miaura-input">
            </div>
            <div>
              <label class="block mb-1" style="color: var(--ma-ink-muted);">Mensaje *</label>
              <textarea id="ma-msg-body" rows="4" required placeholder="Escriba su consulta para nuestro equipo comercial..." class="miaura-input"></textarea>
            </div>
            <button type="submit" class="w-full btn-rosso py-3 rounded-xl font-semibold uppercase">Enviar Mensaje</button>
          </form>
        </section>

        <section class="lg:col-span-7 miaura-card rounded-2xl p-6 space-y-4">
          <h2 class="font-display font-bold text-xl uppercase">Conversaciones (${threads.length})</h2>
          ${experienceUpdates.length?`<details class="miaura-subcard rounded-xl p-4 text-sm">
            <summary class="cursor-pointer font-semibold">Actualizaciones de Aura Experience</summary>
            <ul class="space-y-2 mt-3">${experienceUpdates.map(item=>`<li>
              <a class="underline" href="/mi-aura.html?tab=experiencia&amp;claim=${encodeURIComponent(item.id)}">${esc(item.status)}</a>
              <span class="text-xs"> · ${esc(formatDateTime(item.createdAt))}</span>
              <p class="break-words whitespace-pre-wrap">${esc(item.resolution||item.response)}</p>
            </li>`).join('')}</ul></details>`:''}
          ${threads.length ? `
            <div class="space-y-4">
              ${threads.map((t) => `
                <div class="miaura-subcard rounded-xl p-4 space-y-3">
                  <div class="flex items-center justify-between gap-2 text-xs">
                    <div>
                      <span class="font-mono-tech text-[10px]" style="color: var(--ma-ink-muted);">${esc(t.code)} · ${esc(t.advisorName)}</span>
                      <div class="font-semibold text-sm">${esc(t.subject)}</div>
                    </div>
                    <span class="text-[11px] font-mono-tech" style="color: var(--ma-ink-muted);">${esc(t.status)}</span>
                  </div>
                  <div class="space-y-2 max-h-52 overflow-y-auto pr-1">
                    ${(t.messages || []).map((m) => `
                      <div class="p-2.5 rounded-lg text-xs" style="background: var(--ma-surface); border: 1px solid var(--ma-border);">
                        <div class="flex justify-between text-[10px] font-mono-tech" style="color: var(--ma-ink-muted);">
                          <strong>${esc(m.senderName)}</strong>
                          <span>${formatDateTime(m.createdAt)}</span>
                        </div>
                        <p class="mt-1">${esc(m.body)}</p>
                      </div>
                    `).join('')}
                  </div>
                  <form class="ma-reply-form flex gap-2" data-conv-id="${esc(t.id)}">
                    <input type="text" required placeholder="Responder en este hilo..." class="miaura-input flex-1">
                    <button type="submit" class="px-4 py-2 rounded-xl bg-[#DA291C] text-white text-xs font-mono-tech uppercase font-semibold">Enviar</button>
                  </form>
                </div>
              `).join('')}
            </div>
          ` : '<p class="text-xs" style="color: var(--ma-ink-muted);">Inicia una conversación directa con tu Asesor Concierge.</p>'}
        </section>
      </div>
    `;

    document.getElementById('ma-msg-new-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form=e.currentTarget;
      const submit=form.querySelector('button[type="submit"]');
      submit.disabled=true;
      try {
        await apiFetch('/api/mi-aura/conversaciones', {
          method: 'POST',
          body: JSON.stringify({
            subject: form.querySelector('#ma-msg-subject').value,
            message: form.querySelector('#ma-msg-body').value,
            reservationId: reservationId || concierge?.id_reserva
          })
        });
        showToast('Mensaje enviado a tu asesor.');
        await renderMensajes(root);
      } catch(error) {
        showToast(error.message,false);
      } finally {
        submit.disabled=false;
      }
    });

    root.querySelectorAll('.ma-reply-form').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const cid = form.getAttribute('data-conv-id');
        const inp = form.querySelector('input');
        await apiFetch(`/api/mi-aura/conversaciones/${encodeURIComponent(cid)}/mensajes`, {
          method: 'POST',
          body: JSON.stringify({ message: inp?.value || '' })
        });
        showToast('Respuesta enviada.');
        renderMensajes(root);
      });
    });
  };


modules.posventa = async function renderPosventaWaitlist(root) {

    const [posData, waitData] = await Promise.all([
        apiFetch('/api/mi-aura/posventa'),
        apiFetch('/api/mi-aura/lista-espera')
    ]);

    const aftersales = posData.aftersales || [];
    const ownedVehicles = posData.ownedVehicles || [];
    const waitlist = waitData.waitlist || [];

    const safe = value => esc(String(value ?? ''));

    const money = value => new Intl.NumberFormat('es-DO', {
        style: 'currency',
        currency: 'DOP',
        maximumFractionDigits: 0
    }).format(Number(value));

    const dateFormatter = new Intl.DateTimeFormat('es-DO', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'America/Santo_Domingo'
    });

    function displayDate(value) {

        if (!value) return 'Sin programar';

        const parsed = new Date(value);

        return Number.isFinite(parsed.getTime())
            ? dateFormatter.format(parsed)
            : 'Sin programar';

    }

    function statusBadge(status) {

        const colors = {
            'Solicitado': '#EAB308',
            'Pendiente': '#EAB308',
            'Programado': '#60A5FA',
            'En servicio': '#60A5FA',
            'En búsqueda': '#60A5FA',
            'Vehículo localizado': '#22C55E',
            'Cliente contactado': '#60A5FA',
            'Completado': '#22C55E',
            'Convertida': '#22C55E',
            'Cancelado': '#DA291C',
            'Cancelada': '#DA291C'
        };

        const color = colors[status] || '#9CA3AF';

        return `
            <span
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-mono-tech"
                style="color:${color === '#DA291C' ? 'var(--ma-danger-ink)' : color === '#22C55E' ? 'var(--ma-success-ink)' : color}; border-color:${color}40; background:${color}12;">

                <span class="w-1.5 h-1.5 rounded-full"
                    style="background:${color};"></span>

                ${safe(status || 'Sin estado')}

            </span>
        `;

    }

    function canCancelWait(status) {

        return [
            'Pendiente',
            'En búsqueda',
            'Vehículo localizado',
            'Cliente contactado'
        ].includes(status);

    }

    const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Santo_Domingo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(new Date());


    // ==========================================
    // INTERFAZ PRINCIPAL
    // ==========================================

    root.innerHTML = `

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">

            <!-- SERVICIO POSVENTA -->

            <section class="miaura-card rounded-2xl p-6 space-y-5">

                <div>
                    <h2 class="font-display font-bold text-xl uppercase">
                        Servicio Posventa y Garantía
                    </h2>

                    <p class="text-xs mt-1"
                        style="color:var(--ma-ink-muted);">

                        Gestiona el mantenimiento y cuidado
                        de tus vehículos adquiridos.

                    </p>
                </div>

                ${ownedVehicles.length ? `

                    <form id="ma-pos-form"
                        class="space-y-3 text-xs font-mono-tech">

                        <div>
                            <label for="ma-pos-veh" class="block mb-1"
                                style="color:var(--ma-ink-muted);">
                                Vehículo adquirido *
                            </label>

                            <select id="ma-pos-veh"
                                required class="miaura-input">

                                <option value="">
                                    Selecciona un vehículo de Mi Garaje
                                </option>

                                ${ownedVehicles.map(v => `

                                    <option value="${safe(v.saleId)}">

                                        ${safe(v.title)}
                                        · ${safe(v.saleCode)}

                                    </option>

                                `).join('')}

                            </select>

                            <p class="text-[10px] mt-1"
                                style="color:var(--ma-ink-muted);">

                                Solo puedes solicitar servicios
                                para vehículos adquiridos con tu cuenta.

                            </p>
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">

                            <div>

                                <label for="ma-pos-type" class="block mb-1"
                                    style="color:var(--ma-ink-muted);">
                                    Tipo de servicio
                                </label>

                                <select id="ma-pos-type"
                                    class="miaura-input">

                                    <option>Mantenimiento Programado</option>

                                    <option>Revisión de Garantía</option>

                                    <option>Detailing y Cerámico</option>

                                    <option>Diagnóstico Técnico</option>

                                </select>

                            </div>

                            <div>

                                <label for="ma-pos-date" class="block mb-1"
                                    style="color:var(--ma-ink-muted);">
                                    Fecha deseada
                                </label>

                                <input id="ma-pos-date"
                                    type="date"
                                    min="${safe(today)}"
                                    class="miaura-input">

                            </div>

                        </div>

                        <div>

                            <label for="ma-pos-desc" class="block mb-1"
                                style="color:var(--ma-ink-muted);">
                                Descripción *
                            </label>

                            <textarea id="ma-pos-desc"
                                rows="3"
                                maxlength="1800"
                                required
                                placeholder="Describe el servicio que necesitas..."
                                class="miaura-input"></textarea>

                        </div>

                        <button type="submit"
                            class="w-full btn-rosso py-2.5 rounded-xl font-semibold uppercase">

                            Solicitar Posventa

                        </button>

                    </form>

                ` : `

                    <div class="miaura-subcard rounded-xl p-4 text-xs"
                        style="color:var(--ma-ink-muted);">

                        Todavía no tienes vehículos adquiridos.
                        Los servicios posventa estarán disponibles
                        cuando registres una compra.

                    </div>

                `}


                <!-- HISTORIAL POSVENTA -->

                <div class="space-y-3 pt-4 border-t"
                    style="border-color:var(--ma-border);">

                    <div class="flex justify-between items-center">

                        <h3 class="font-semibold text-sm">
                            Mis solicitudes de servicio
                        </h3>

                        <span class="text-xs font-mono-tech"
                            style="color:var(--ma-ink-muted);">

                            ${aftersales.length} registros

                        </span>

                    </div>

                    ${aftersales.length ? aftersales.map(a => `

                        <article class="miaura-subcard rounded-xl p-4 space-y-3">

                            <div class="flex flex-wrap justify-between items-start gap-2">

                                <div>

                                    <div class="text-[10px] font-mono-tech"
                                        style="color:var(--ma-ink-muted);">

                                        POS-${safe(
                                            String(a.id)
                                                .slice(0, 8)
                                                .toUpperCase()
                                        )}

                                    </div>

                                    <h4 class="font-semibold text-sm mt-1">
                                        ${safe(a.vehicleTitle)}
                                    </h4>

                                    <div class="text-xs mt-1"
                                        style="color:var(--ma-ink-sec);">

                                        ${safe(a.serviceType)}

                                    </div>

                                </div>

                                ${statusBadge(a.status)}

                            </div>

                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t"
                                style="border-color:var(--ma-border);">

                                <div>

                                    <div class="text-[10px] uppercase font-mono-tech"
                                        style="color:var(--ma-ink-muted);">

                                        Fecha de solicitud

                                    </div>

                                    <div class="text-xs mt-1">
                                        ${safe(displayDate(a.createdAt))}
                                    </div>

                                </div>

                                <div>

                                    <div class="text-[10px] uppercase font-mono-tech"
                                        style="color:var(--ma-ink-muted);">

                                        Cita del servicio

                                    </div>

                                    <div class="text-xs mt-1">
                                        ${safe(displayDate(a.scheduledAt))}
                                    </div>

                                </div>

                            </div>

                            <div>

                                <div class="text-[10px] uppercase font-mono-tech"
                                    style="color:var(--ma-ink-muted);">

                                    Solicitud realizada

                                </div>

                                <p class="text-xs mt-1 whitespace-pre-wrap break-words">${safe(a.description)}</p>

                            </div>

                            <div class="rounded-lg border p-3"
                                style="border-color:var(--ma-border);">

                                <strong class="text-xs">
                                    Respuesta de Aura Motors
                                </strong>

                              <p class="text-xs mt-1.5 whitespace-pre-wrap break-words" style="color:var(--ma-ink-sec);">${safe(a.response || 'Tu solicitud está pendiente de respuesta.')}</p>

                            </div>

                        </article>

                    `).join('') : `

                        <p class="text-xs"
                            style="color:var(--ma-ink-muted);">

                            Sin solicitudes de posventa.

                        </p>

                    `}

                </div>

            </section>


            <!-- LISTA DE ESPERA -->

            <section class="miaura-card rounded-2xl p-6 space-y-5">

                <div>

                    <h2 class="font-display font-bold text-xl uppercase">
                        Lista de Espera de Modelos
                    </h2>

                    <p class="text-xs mt-1"
                        style="color:var(--ma-ink-muted);">

                        Registra el vehículo que deseas adquirir
                        y consulta el avance de tu solicitud.

                    </p>

                </div>

                <form id="ma-wait-form"
                    class="space-y-3 text-xs font-mono-tech">

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">

                        <div>

                            <label class="block mb-1"
                                style="color:var(--ma-ink-muted);">

                                Marca deseada *

                            </label>

                            <input id="ma-w-brand"
                                type="text"
                                maxlength="80"
                                required
                                placeholder="Ej: Porsche"
                                class="miaura-input">

                        </div>

                        <div>

                            <label class="block mb-1"
                                style="color:var(--ma-ink-muted);">

                                Modelo *

                            </label>

                            <input id="ma-w-model"
                                type="text"
                                maxlength="80"
                                required
                                placeholder="Ej: 911 GT3 RS"
                                class="miaura-input">

                        </div>

                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">

                        <div>

                            <label class="block mb-1"
                                style="color:var(--ma-ink-muted);">

                                Año preferido

                            </label>

                            <input id="ma-w-year"
                                type="number"
                                min="1900"
                                max="2100"
                                step="1"
                                placeholder="Opcional"
                                class="miaura-input">

                        </div>

                        <div>

                            <label class="block mb-1"
                                style="color:var(--ma-ink-muted);">

                                Presupuesto máx. RD$

                            </label>

                            <input id="ma-w-budget"
                                type="number"
                                min="0.01"
                                step="0.01"
                                placeholder="Opcional"
                                class="miaura-input">

                        </div>

                    </div>

                    <button type="submit"
                        class="w-full py-2.5 rounded-xl border font-semibold uppercase hover:border-[#DA291C]"
                        style="border-color:var(--ma-border);">

                        Unirme a Lista de Espera

                    </button>

                </form>


                <!-- HISTORIAL DE LISTA DE ESPERA -->

                <div class="space-y-3 pt-4 border-t"
                    style="border-color:var(--ma-border);">

                    <div class="flex justify-between items-center">

                        <h3 class="font-semibold text-sm">
                            Mis vehículos solicitados
                        </h3>

                        <span class="text-xs font-mono-tech"
                            style="color:var(--ma-ink-muted);">

                            ${waitlist.length} registros

                        </span>

                    </div>

                    ${waitlist.length ? waitlist.map(w => `

                        <article class="miaura-subcard rounded-xl p-4 space-y-3">

                            <div class="flex flex-wrap justify-between items-start gap-2">

                                <div>

                                    <h4 class="font-semibold text-base">
                                        ${safe(w.brand)} ${safe(w.model)}
                                    </h4>

                                    <p class="text-xs mt-1"
                                        style="color:var(--ma-ink-muted);">

                                        Año preferido:
                                        ${safe(w.minYear ?? 'Indiferente')}

                                    </p>

                                </div>

                                ${statusBadge(w.status)}

                            </div>

                            <div class="pt-2 border-t"
                                style="border-color:var(--ma-border);">

                                <div class="text-[10px] uppercase font-mono-tech"
                                    style="color:var(--ma-ink-muted);">

                                    Presupuesto máximo

                                </div>

                                <div class="font-mono-tech font-semibold text-sm mt-1 text-[#DA291C]">

                                    ${w.maxBudgetRd != null
                                        ? safe(money(w.maxBudgetRd))
                                        : 'Sin presupuesto definido'}

                                </div>

                            </div>

                            <div class="text-xs"
                                style="color:var(--ma-ink-muted);">

                                Solicitud registrada:
                                ${safe(displayDate(w.createdAt))}

                            </div>

                            ${canCancelWait(w.status) ? `

                                <div class="flex justify-end pt-2">

                                    <button type="button"
                                        data-cancel-wait="${safe(w.id)}"
                                        class="px-3 py-1.5 rounded-lg border border-[#DA291C]/40 text-[#DA291C] text-[11px] font-mono-tech">

                                        Cancelar solicitud

                                    </button>

                                </div>

                            ` : ''}

                        </article>

                    `).join('') : `

                        <p class="text-xs"
                            style="color:var(--ma-ink-muted);">

                            Sin registros en lista de espera.

                        </p>

                    `}

                </div>

            </section>

        </div>

    `;


    // ==========================================
    // REGISTRO DE POSVENTA
    // ==========================================

    let busy = false;

    const posForm = root.querySelector('#ma-pos-form');

    posForm?.addEventListener('submit', async e => {

        e.preventDefault();

        if (busy || !posForm.reportValidity()) return;

        const submit = posForm.querySelector('[type="submit"]');

        const payload = {

            saleId: posForm.querySelector('#ma-pos-veh').value,

            serviceType: posForm.querySelector('#ma-pos-type').value,

            preferredDate:
                posForm.querySelector('#ma-pos-date').value || null,

            description:
                posForm.querySelector('#ma-pos-desc').value.trim()

        };

        if (!payload.saleId || !payload.description) {

            showToast('Completa los campos obligatorios.', false);

            return;

        }

        try {

            busy = true;
            submit.disabled = true;

            await apiFetch('/api/mi-aura/posventa', {

                method: 'POST',

                body: JSON.stringify(payload)

            });

            showToast('Solicitud de servicio posventa enviada.');

            if (posForm.isConnected) {
                await renderPosventaWaitlist(root);
            }

        } catch (err) {

            showToast(err.message || 'No se pudo registrar la solicitud.', false);

        } finally {

            busy = false;
            submit.disabled = false;

        }

    });


    // ==========================================
    // REGISTRO EN LISTA DE ESPERA
    // ==========================================

    const waitForm = root.querySelector('#ma-wait-form');

    waitForm?.addEventListener('submit', async e => {

        e.preventDefault();

        if (busy || !waitForm.reportValidity()) return;

        const submit = waitForm.querySelector('[type="submit"]');

        const year = waitForm.querySelector('#ma-w-year').value;

        const budget = waitForm.querySelector('#ma-w-budget').value;

        const payload = {

            brand: waitForm.querySelector('#ma-w-brand').value.trim(),

            model: waitForm.querySelector('#ma-w-model').value.trim(),

            minYear: year ? Number(year) : null,

            maxBudgetRd: budget ? Number(budget) : null

        };

        if (!payload.brand || !payload.model) {

            showToast('Completa la marca y el modelo.', false);

            return;

        }

        try {

            busy = true;
            submit.disabled = true;

            await apiFetch('/api/mi-aura/lista-espera', {

                method: 'POST',

                body: JSON.stringify(payload)

            });

            showToast('Agregado a lista de espera prioritaria.');

            if (waitForm.isConnected) {
                await renderPosventaWaitlist(root);
            }

        } catch (err) {

            showToast(err.message || 'No se pudo registrar la solicitud.', false);

        } finally {

            busy = false;
            submit.disabled = false;

        }

    });


    // ==========================================
    // CANCELACIÓN DE LISTA DE ESPERA
    // ==========================================

    root.querySelectorAll('[data-cancel-wait]').forEach(btn => {

        btn.onclick = async () => {

            if (busy) return;

            if (!window.confirm(
                '¿Deseas cancelar esta solicitud de lista de espera?'
            )) return;

            try {

                busy = true;
                btn.disabled = true;

                await apiFetch(
                    '/api/mi-aura/lista-espera/'
                    + encodeURIComponent(btn.dataset.cancelWait),

                    { method: 'DELETE' }
                );

                showToast('Solicitud cancelada correctamente.');

                if (btn.isConnected) {
                    await renderPosventaWaitlist(root);
                }

            } catch (err) {

                showToast(err.message || 'No se pudo cancelar la solicitud.', false);

            } finally {

                busy = false;
                btn.disabled = false;

            }

        };

    });

};


  modules.perfil = async function renderPerfil(root) {
    const data = await apiFetch('/api/mi-aura/perfil');
    const u = data.user || {};
    const c = data.client || {};

    root.innerHTML = `
      <section class="miaura-card rounded-2xl p-6 max-w-2xl space-y-5">
        <div>
          <h2 class="font-display font-bold text-2xl uppercase">Mi Perfil & Preferencias</h2>
          <p class="text-xs" style="color: var(--ma-ink-sec);">Actualiza tus datos de contacto y ciudad de atención.</p>
        </div>
        <form id="ma-prof-form" class="space-y-4 text-xs font-mono-tech">
          <div>
            <label for="ma-prof-name" class="block mb-1" style="color: var(--ma-ink-muted);">Nombre Completo *</label>
            <input id="ma-prof-name" name="name" type="text" autocomplete="name" minlength="3" maxlength="150" required value="${esc(u.name || '')}" class="miaura-input">
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label for="ma-prof-phone" class="block mb-1" style="color: var(--ma-ink-muted);">Teléfono / WhatsApp *</label>
              <input id="ma-prof-phone" name="phone" type="tel" autocomplete="tel" maxlength="40" required data-aura-rule="phone" data-aura-hint="Introduce un teléfono de 7 a 15 dígitos." value="${esc(u.phone || '')}" class="miaura-input">
            </div>
            <div>
              <label for="ma-prof-doc" class="block mb-1" style="color: var(--ma-ink-muted);">Cédula / RNC (opcional)</label>
              <input id="ma-prof-doc" type="text" readonly data-aura-hint="Para actualizar este dato, contacta a tu asesor." value="${esc(u.documentId || c.documentId || '')}" class="miaura-input">
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label for="ma-prof-city" class="block mb-1" style="color: var(--ma-ink-muted);">Ciudad</label>
              <input id="ma-prof-city" name="city" type="text" autocomplete="address-level2" maxlength="120" value="${esc(c.city || 'Santo Domingo')}" class="miaura-input">
            </div>
            <div>
              <label for="ma-prof-contact" class="block mb-1" style="color: var(--ma-ink-muted);">Canal preferido</label>
              <select id="ma-prof-contact" name="preferredContact" class="miaura-input">
                ${c.preferredContact && !['WhatsApp','Correo','Llamada'].includes(c.preferredContact)
                  ? `<option value="" selected>${esc(c.preferredContact)}</option>` : ''}
                <option value="WhatsApp" ${c.preferredContact === 'WhatsApp' ? 'selected' : ''}>WhatsApp</option>
                <option value="Correo" ${c.preferredContact === 'Correo' ? 'selected' : ''}>Correo Electrónico</option>
                <option value="Llamada" ${c.preferredContact === 'Llamada' ? 'selected' : ''}>Llamada Telefónica</option>
              </select>
            </div>
          </div>
          <p id="ma-prof-error" class="aura-form-error" role="alert" hidden></p>
          <button type="submit" class="btn-rosso px-6 py-3 rounded-xl font-semibold uppercase">Guardar Cambios</button>
        </form>
      </section>
    `;

    document.getElementById('ma-prof-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const payload = Object.fromEntries(new FormData(form));
      if (!payload.preferredContact) delete payload.preferredContact;
      const finish = AuraForms.begin(form);
      if (!finish) return;
      const error = form.querySelector('#ma-prof-error');
      error.hidden = true;
      try {
        const updated = await apiFetch('/api/mi-aura/perfil', {
          method: 'PATCH',
          body: JSON.stringify(payload)
        });
        if (updated.user && window.AuraAuth?.setUser) window.AuraAuth.setUser(updated.user);
        showToast('Perfil actualizado correctamente.');
      } catch (err) {
        error.textContent = AuraForms.errorText(err);
        error.hidden = false;
      } finally {
        finish();
      }
    });
  };
})();
