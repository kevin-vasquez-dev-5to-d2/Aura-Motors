/**
 * MI AURA — MÓDULOS COMERCIALES: CITAS REALES, SEGUIMIENTO 10 ETAPAS,
 * COTIZACIONES/COMPARACIONES Y FINANCIAMIENTO CON AMORTIZACIÓN
 */
(function () {
  const { esc, formatRd, formatDate, formatDateTime, showToast, apiFetch, modules } = window.MiAuraAPI;

  modules.reservas = async function renderReservations(root,expanded=null) {
    const {reservations} = await apiFetch('/api/mi-aura/reservas');
    const {render,status} = window.AuraReservationAdvisor;
    root.innerHTML = `<section class="miaura-card rounded-2xl p-6 space-y-3">
      ${reservations.map(r=>`<details id="reserva-${esc(r.id_reserva)}" class="miaura-subcard rounded-xl p-4">
        <summary class="cursor-pointer"><strong>${esc(r.titulo)}</strong>
          <span class="text-xs"> · ${esc(r.codigo_reserva)} · ${esc(status(r.estado))} · ${esc(r.advisor?.name||'Pendiente de asignación')}</span>
        </summary>
        <div class="mt-3 space-y-3">
          <p class="text-xs">${esc(r.sede)}${r.expira_en?' · Vence '+esc(formatDateTime(r.expira_en)):''}</p>
          ${render(r)}
          ${['SOLICITADA','CONFIRMADA','COMPLETADA'].includes(r.estado)?`<a class="text-xs underline" href="/mi-aura.html?tab=seguimiento#operacion-${esc(r.id_reserva)}">Ver seguimiento y documentos</a>`:''}
          ${r.canCancel?`<button type="button" data-cancel-reservation="${esc(r.id_reserva)}" class="block text-xs underline text-[#DA291C]">Cancelar reserva</button>`:''}
        </div>
      </details>`).join('') || '<p class="text-sm">Todavía no tienes reservas.</p>'}
    </section>`;
    const params = new URLSearchParams(location.search);
    const selected = expanded || (params.get('tab')==='reservas' && params.get('reserva'));
    if (selected) {
      const detail = document.getElementById('reserva-' + selected);
      if (detail) detail.open = true;
    }
    root.querySelectorAll('[data-cancel-reservation]').forEach(button=>button.addEventListener('click',async()=>{
      if(!window.confirm('¿Quieres cancelar esta reserva y liberar el vehículo?'))return;
      const key=button.dataset.cancelReservation;
      button.disabled=true;
      try {
        await apiFetch('/api/public/reservations/'+encodeURIComponent(key)+'/cancel',{method:'POST',body:'{}'});
        showToast('Reserva cancelada.');
        await renderReservations(root,key);
      } catch(error) {
        showToast(error.message,false);
      } finally {
        button.disabled=false;
      }
    }));
  };

  modules.citas = async function renderCitas(root) {
    const query = new URLSearchParams(location.search);
    const atelier = query.get('atelier');
    const vehicle = query.get('vehicle');
    const prefVisit = query.get('intent') === 'visita';
    const inventory = new URLSearchParams({availability:'available'});
    if (atelier) inventory.set('atelier', atelier);
    const [citasData, pubData] = await Promise.all([
      apiFetch('/api/mi-aura/citas'),
      apiFetch('/api/public/vehicles?'+inventory)
    ]);
    const appts = citasData.appointments || [];
    const vehicles = pubData.vehicles || [];
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

    root.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section class="lg:col-span-5 miaura-card rounded-2xl p-6 space-y-4">
          <h2 class="font-display font-bold text-xl uppercase">Agendar Cita Privada</h2>
          <form id="ma-appt-form" class="space-y-3 text-xs font-mono-tech">
            <div>
              <label for="ma-appt-veh" class="block mb-1" style="color: var(--ma-ink-muted);">Vehículo de interés *</label>
              <select id="ma-appt-veh" class="miaura-input" required>
                ${vehicles.map((v) => `<option value="${esc(v.id)}" ${v.id===vehicle||v.sku===vehicle?'selected':''}>${esc(v.title)} · ${esc(v.location)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label for="ma-appt-type" class="block mb-1" style="color: var(--ma-ink-muted);">Tipo de cita *</label>
              <select id="ma-appt-type" class="miaura-input" required>
                <option value="TEST_DRIVE_PRIVADO">Prueba de Manejo</option>
                <option value="VISITA_PRIVADA" ${prefVisit?'selected':''}>Visita Privada</option>
                <option value="SEGUIMIENTO">Seguimiento</option>
                <option value="INSPECCION_TECNICA">Inspección Técnica Atelier</option>
                <option value="ENTREGA_LLAVES">Entrega de Vehículo</option>
              </select>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label for="ma-appt-date" class="block mb-1" style="color: var(--ma-ink-muted);">Fecha *</label>
                <input id="ma-appt-date" type="date" min="${tomorrow}" value="${tomorrow}" class="miaura-input" required>
              </div>
              <div>
                <label for="ma-appt-slot" class="block mb-1" style="color: var(--ma-ink-muted);">Horario disponible *</label>
                <select id="ma-appt-slot" class="miaura-input" required aria-describedby="ma-appt-availability"></select>
              </div>
            </div>
            <div>
              <label for="ma-appt-notes" class="block mb-1" style="color: var(--ma-ink-muted);">Comentarios / Licencia (opcional)</label>
              <textarea id="ma-appt-notes" rows="2" maxlength="2000" class="miaura-input" placeholder="Preferencias para su visita o prueba de manejo..."></textarea>
            </div>
            <p id="ma-appt-availability" class="aura-form-hint" role="status"></p>
            <button type="button" id="ma-appt-retry" class="underline" hidden>Volver a consultar horarios</button>
            <p id="ma-appt-error" class="aura-form-error" role="alert" hidden></p>
            <button type="submit" class="w-full btn-rosso py-3 rounded-xl font-semibold uppercase" aria-describedby="ma-appt-availability" disabled>Confirmar Cita</button>
          </form>
        </section>

        <section class="lg:col-span-7 miaura-card rounded-2xl p-6 space-y-4">
          <h2 class="font-display font-bold text-xl uppercase">Historial de Citas (${appts.length})</h2>
          ${appts.length ? `
            <div class="space-y-3">
              ${appts.map((a) => `
                <div class="miaura-subcard rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div class="text-[11px] font-mono-tech" style="color: var(--ma-ink-muted);">${esc(a.code)} · ${esc(a.type)}</div>
                    <div class="font-semibold text-sm mt-0.5">${esc(a.vehicleTitle)}</div>
                    <div class="text-xs mt-0.5" style="color: var(--ma-ink-sec);">${esc(formatDateTime(a.scheduledAt))} · ${a.sedeCode?`<a class="underline" href="/pages/contacto.html?atelier=${encodeURIComponent(a.sedeCode)}#atelier-heading">${esc(a.showroom)}</a>`:esc(a.showroom)}</div>
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    <span class="text-xs font-mono-tech font-semibold ${a.status === 'Cancelada' ? 'text-[#DA291C]' : 'text-[#28CD41]'}">${esc(a.status)}</span>
                    ${a.status !== 'Cancelada' && a.status !== 'Completada' ? `
                      <button type="button" data-cancel-appt="${esc(a.id)}" class="px-3 py-1.5 rounded-lg border border-[#DA291C]/40 text-[#DA291C] text-[11px] font-mono-tech">Cancelar</button>
                    ` : ''}
                  </div>
                </div>
              `).join('')}
            </div>
          ` : '<p class="text-xs" style="color: var(--ma-ink-muted);">Aún no tienes citas registradas.</p>'}
        </section>
      </div>
    `;

    const form = root.querySelector('#ma-appt-form');
    const vehicleSelect = form.querySelector('#ma-appt-veh');
    const dateField = form.querySelector('#ma-appt-date');
    const typeSelect = form.querySelector('#ma-appt-type');
    const slot = form.querySelector('#ma-appt-slot');
    const help = form.querySelector('#ma-appt-availability');
    const retry = form.querySelector('#ma-appt-retry');
    const error = form.querySelector('#ma-appt-error');
    const confirm = form.querySelector('button[type=submit]');
    let availabilityRequest = 0;
    const refreshSlots = async () => {
      const request = ++availabilityRequest;
      confirm.disabled = true;
      slot.disabled = true;
      retry.hidden = true;
      slot.innerHTML = '<option value="">Selecciona un horario</option>';
      slot.dispatchEvent(new Event('change', { bubbles: true }));
      if (!vehicleSelect.value || !dateField.value || !dateField.validity.valid) {
        help.textContent = vehicles.length
          ? 'Selecciona un vehículo y una fecha válida para ver los horarios.'
          : 'No hay unidades disponibles para agendar en este atelier.';
        return;
      }
      help.textContent = 'Consultando los horarios disponibles…';
      try {
        const query = new URLSearchParams({vehicleId:vehicleSelect.value,date:dateField.value,type:typeSelect.value});
        const { slots = [] } = await apiFetch('/api/mi-aura/calendario/disponibilidad?' + query);
        if (request !== availabilityRequest) return;
        slot.insertAdjacentHTML('beforeend', slots.map(s =>
          `<option value="${esc(s.scheduledAt)}" ${s.available ? '' : 'disabled'}>${esc(s.time)} ${s.available ? '— Disponible' : '— Ocupado'}</option>`).join(''));
        slot.disabled = !slots.some(s => s.available);
        help.textContent = slot.disabled ? 'No hay horarios disponibles. Elige otra fecha.' : 'Selecciona un horario disponible para confirmar.';
      } catch {
        if (request !== availabilityRequest) return;
        help.textContent = 'No se pudo consultar la disponibilidad.';
        retry.hidden = false;
      }
    };
    for (const field of [vehicleSelect,dateField,typeSelect]) field.addEventListener('change', refreshSlots);
    retry.addEventListener('click', refreshSlots);
    slot.addEventListener('change', () => {
      if (!slot.disabled) {
        confirm.disabled = !slot.value;
        help.textContent = slot.value ? '' : 'Selecciona un horario disponible para confirmar.';
      }
    });
    void refreshSlots();

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (slot.disabled || !slot.value) return;
      const finish = AuraForms.begin(form);
      if (!finish) return;
      error.hidden = true;
      try {
        await apiFetch('/api/mi-aura/citas', {
          method: 'POST',
          body: JSON.stringify({ vehicleId:vehicleSelect.value,type:typeSelect.value,scheduledAt:slot.value,notes:form.querySelector('#ma-appt-notes').value })
        });
        showToast('Cita confirmada en la agenda del Atelier.');
        await renderCitas(root);
      } catch (err) {
        error.textContent = AuraForms.errorText(err);
        error.hidden = false;
      } finally {
        finish();
        confirm.disabled = slot.disabled || !slot.value;
      }
    });

    root.querySelectorAll('[data-cancel-appt]').forEach((btn) => {
      btn.onclick = async () => {
        await apiFetch(`/api/mi-aura/citas/${encodeURIComponent(btn.getAttribute('data-cancel-appt'))}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'Cancelada' })
        });
        showToast('Cita cancelada.');
        renderCitas(root);
      };
    });
  };

  modules.seguimiento = async function renderSeguimiento(root) {
    const [data,{documentos},{documents}]=await Promise.all([
      apiFetch('/api/mi-aura/seguimiento'),apiFetch('/api/mi-aura/documentos'),apiFetch('/api/mi-aura/documentos-comerciales')
    ]);
    const ops = data.operations || [];
    const summary = data.summary || {};

    root.innerHTML = `
      <section class="miaura-card rounded-2xl p-6 space-y-4">
        <h2 class="font-display font-bold text-xl">Mis documentos</h2>
${documents.length?`<details><summary>Documentos de mis operaciones (${documents.length})</summary>
<ul class="space-y-2 mt-3">${documents.map(document=>`<li class="miaura-subcard flex flex-wrap items-center justify-between gap-2 p-3">
  <div><strong>${esc(document.title)}</strong><div class="text-xs">${esc(document.vehiculo)} · ${esc(formatDate(document.fecha))}</div></div>
  <a class="miaura-input" href="/api/mi-aura/documentos-comerciales/${encodeURIComponent(document.kind)}/${encodeURIComponent(document.id)}" aria-label="Descargar ${esc(document.title)} de ${esc(document.vehiculo)}">Descargar PDF</a>
</li>`).join('')}</ul></details>`:''}
        ${documentos.length?`<ul class="space-y-2">${documentos.map(d=>`<li class="miaura-subcard flex flex-wrap items-center justify-between gap-2 p-3">
          <div><strong>${esc(d.titulo)}</strong><div class="text-xs">${esc(d.categoria)} · ${esc(formatDate(d.fecha))}${d.venta?' · '+esc(d.venta):''}</div></div>
          <a class="miaura-input" aria-label="Descargar PDF de ${esc(d.titulo)}" href="/api/mi-aura/documentos/${encodeURIComponent(d.id)}/descargar">Descargar PDF</a>
        </li>`).join('')}</ul>`:'<p class="text-xs">Los documentos compartidos por el concesionario aparecerán aquí.</p>'}
      </section>
      <section class="miaura-card rounded-2xl p-6 space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-display font-bold text-2xl uppercase">Seguimiento de Operaciones (10 Etapas)</h2>
            <p class="text-xs" style="color: var(--ma-ink-sec);">Trazabilidad transparente desde el primer contacto hasta la entrega y soporte posventa.</p>
          </div>
          <div class="text-xs font-mono-tech" style="color: var(--ma-ink-muted);">
            Consultas: ${summary.inquiriesCount || 0} · Reservas: ${summary.reservationsCount || 0} · Compras: ${summary.salesCount || 0}
          </div>
        </div>

        ${ops.length ? ops.map((op) => `
          <div class="miaura-subcard rounded-2xl p-5 space-y-4" ${op.reservationId?`id="operacion-${esc(op.reservationId)}"`:''}>
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span class="text-[11px] font-mono-tech" style="color: var(--ma-ink-muted);">${esc(op.code)} · Asesor: ${esc(op.advisorName)}</span>
                
<h3 class="font-display font-bold text-xl">${esc(op.vehicleTitle)}</h3>

${op.currentStageCode === 'ENTREGADO' &&
  op.stages?.some(s => s.code === 'ENTREGADO' && s.completed) ? `

    <div class="inline-flex flex-wrap items-center gap-2 mt-2 px-3 py-1.5 rounded-lg border border-green-500/30 bg-green-500/10 text-green-500">

        <svg width="16" height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true">

            <circle cx="12" cy="12" r="10"></circle>
            <path d="m8 12 3 3 5-6"></path>

        </svg>

        <span class="text-xs font-semibold">
            Proceso de adquisición completado
        </span>

    </div>

` : ''}

              </div>
              <div class="text-right">
                <strong class="font-mono-tech text-sm text-[#DA291C] miaura-num">${formatRd(op.amountRd)}</strong>
                <span class="block text-[11px]" style="color: var(--ma-ink-muted);">Actualizado: ${formatDate(op.updatedAt)}</span>
              </div>
            </div>
            ${op.reservation ? window.AuraReservationAdvisor.render(op.reservation) : ''}
            <div role="region" aria-label="Etapas de la entrega" tabindex="0" class="flex items-start gap-2 overflow-x-auto pb-2">
              ${(op.stages || []).map((st) => `
                <div class="miaura-timeline-step ${st.completed ? 'is-done' : ''} ${st.current ? 'is-current' : ''}">
                  <span class="miaura-timeline-dot">${st.completed ? '✓' : st.order}</span>
                  <span class="text-[10px] leading-tight" style="color: ${st.current ? 'var(--ma-ink)' : 'var(--ma-ink-muted)'};">${esc(st.label)}</span>
                </div>
              `).join('')}
            </div>
          </div>
        `).join('') : `
          <div class="miaura-subcard rounded-xl p-6 text-xs" style="color: var(--ma-ink-muted);">
            Aún no tienes reservas ni procesos de adquisición activos en curso.
          </div>
        `}
      </section>
    `;
    const target = location.hash.slice(1);
    if(target.startsWith('operacion-'))document.getElementById(target)?.scrollIntoView({block:'start'});
  };

  modules.cotizaciones = async function renderCotizaciones(root) {
    const [qData, cData] = await Promise.all([
      apiFetch('/api/mi-aura/cotizaciones'),
      apiFetch('/api/mi-aura/comparaciones')
    ]);
    const quotes = qData.quotes || [];
    const comparisons = cData.comparisons || [];

    root.innerHTML = `
      <div class="space-y-6">
        <section class="miaura-card rounded-2xl p-6 space-y-4">
          <h2 class="font-display font-bold text-2xl uppercase">Cotizaciones Recibidas (${quotes.length})</h2>
          ${quotes.length ? `
            <div class="space-y-3">
              ${quotes.map((q) => `
                <div class="miaura-subcard rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div class="text-[11px] font-mono-tech" style="color: var(--ma-ink-muted);">${esc(q.code)} · ${esc(q.status)} · ${formatDate(q.createdAt)}</div>
                    <div class="font-semibold text-base mt-0.5">${esc(q.vehicleTitle || 'Propuesta Comercial')}</div>
                    ${q.rewards?.discountRd ? `<p class="text-xs font-semibold mt-2">Aura Rewards · ${esc(q.rewards.name)} · −${formatRd(q.rewards.discountRd)}</p>` : ''}
                    
${q.promotion ? `

    <div class="flex flex-wrap items-center gap-3 mt-3">

        <span class="text-xs font-mono-tech line-through"
              style="color:var(--ma-ink-muted);">
            ${formatRd(q.promotion.precioOriginalRd)}
        </span>

        <span style="
            color:var(--ma-success-ink);
            background:rgba(34,197,94,.10);
            border:1px solid rgba(34,197,94,.25);
            border-radius:6px;
            padding:4px 8px;
            font-size:11px;
            font-weight:600;
        ">
            -${esc(q.promotion.porcentaje)}%
        </span>

    </div>

    <div class="text-lg font-semibold font-mono-tech miaura-num mt-2"
         style="color:var(--ma-ink);">
        ${formatRd(q.totalRd)}
    </div>

    <div class="text-xs font-semibold text-green-500 mt-1">
        Ahorras ${formatRd(q.promotion.descuentoRd)}
    </div>

    <div class="text-xs mt-2"
         style="color:var(--ma-ink);">
        ${esc(q.promotion.nombre)}
    </div>

    <div class="text-[11px] mt-1"
         style="color:var(--ma-ink-muted);">
        Precio promocional del vehículo:
        ${formatRd(q.promotion.precioOfertaRd)}
    </div>

    ${q.expiresAt ? `
        <div class="text-[11px] mt-1"
             style="color:var(--ma-ink-muted);">
            Cotización válida hasta:
            ${formatDate(q.expiresAt)}
        </div>
    ` : ''}

    ${q.promotion.condiciones ? `
        <details class="text-xs mt-3"
                 style="color:var(--ma-ink-muted);">

            <summary class="cursor-pointer">
                Condiciones de la promoción
            </summary>

            <p class="mt-2 leading-relaxed">
                ${esc(q.promotion.condiciones)}
            </p>

        </details>
    ` : ''}

` : `

    <div class="text-xs font-mono-tech text-[#DA291C] miaura-num mt-0.5">
        ${formatRd(q.totalRd)}
    </div>

`}

                  </div>
                 

<div class="flex flex-col gap-2">

    <button
        type="button"
        data-open-quote-doc="${esc(q.id)}"
        class="px-4 py-2 rounded-xl border text-xs font-mono-tech uppercase hover:border-[#DA291C]"
        style="border-color: var(--ma-border);">

        Ver hoja imprimible (PDF)

    </button>

    ${['Emitida', 'Enviada'].includes(q.status)
        && Date.parse(q.expiresAt) > Date.now() ? `

        <button
            type="button"
            data-accept-quote="${esc(q.id)}"
            class="px-4 py-2 rounded-xl bg-[#DA291C] text-white text-xs font-mono-tech uppercase hover:opacity-90">

            Aceptar cotización

        </button>

        <button
            type="button"
            data-reject-quote="${esc(q.id)}"
            class="px-4 py-2 rounded-xl border text-xs font-mono-tech uppercase hover:border-[#DA291C]"
            style="border-color: var(--ma-border);">

            Rechazar cotización

        </button>

    ` : ''}

    ${q.status === 'Aceptada' ? `

        <span class="text-xs text-green-500 font-mono-tech text-center">
            Cotización aceptada
        </span>

    ` : ''}

    ${q.status === 'Rechazada' ? `

        <span class="text-xs text-[#DA291C] font-mono-tech text-center">
            Cotización rechazada
        </span>

    ` : ''}

    ${q.status === 'Convertida' ? `

        <span class="text-xs text-green-500 font-mono-tech text-center">
            Cotización convertida
        </span>

    ` : ''}

    ${['Emitida', 'Enviada'].includes(q.status)
        && Date.parse(q.expiresAt) <= Date.now() ? `

        <span class="text-xs text-[#DA291C] font-mono-tech text-center">
            Cotización vencida
        </span>

    ` : ''}

</div>

                </div>
              `).join('')}
            </div>
          ` : '<p class="text-xs" style="color: var(--ma-ink-muted);">No has recibido cotizaciones formales aún.</p>'}
        </section>

        <section class="miaura-card rounded-2xl p-6 space-y-4">
          <h2 class="font-display font-bold text-2xl uppercase">Comparaciones Enviadas por tu Asesor (${comparisons.length})</h2>
          ${comparisons.length ? `
            <div class="space-y-3">
              ${comparisons.map((cmp) => `
                <div class="miaura-subcard rounded-xl p-4 space-y-2">
                  <div class="flex items-center justify-between text-xs font-mono-tech">
                    <strong>${esc(cmp.title || cmp.code)}</strong>
                    <span style="color: var(--ma-ink-muted);">${formatDate(cmp.createdAt)}</span>
                  </div>
                  <p class="text-xs" style="color: var(--ma-ink-sec);">${esc(cmp.recommendationNotes || '')}</p>
                </div>
              `).join('')}
            </div>
          ` : '<p class="text-xs" style="color: var(--ma-ink-muted);">Sin comparativas personalizadas compartidas.</p>'}
        </section>
      </div>
    `;

   
// ================================================
// DESCARGAR DOCUMENTO PDF DE LA COTIZACIÓN
// ================================================

root.querySelectorAll('[data-open-quote-doc]').forEach(btn => {

    btn.onclick = async () => {

        const id = btn.getAttribute('data-open-quote-doc');

        const originalText = btn.textContent;

        try {

            btn.disabled = true;
            btn.textContent = 'Generando PDF...';

            const res = await fetch(
                `/api/mi-aura/cotizaciones/${encodeURIComponent(id)}/documento`,
                {
                    credentials: 'same-origin',

                    headers: window.AuraAuth?.getAuthHeaders
                        ? window.AuraAuth.getAuthHeaders()
                        : {}
                }
            );

            if (!res.ok) {

                const error = await res.json().catch(() => ({}));

                throw new Error(
                    error.error
                    || error.message
                    || `Error HTTP ${res.status} al generar el PDF.`
                );

            }

            const contentType =
                res.headers.get('content-type') || '';

            if (!contentType.includes('application/pdf')) {

                throw new Error(
                    'El servidor no devolvió un documento PDF válido.'
                );

            }

            const blob = await res.blob();

            if (!blob.size) {

                throw new Error('El documento recibido está vacío.');

            }

            const blobUrl = URL.createObjectURL(blob);

            const quote = quotes.find(
                q => String(q.id) === id
            );

            const link = document.createElement('a');

            link.href = blobUrl;

            link.download =
                `Aura-Motors-${quote?.code || id}.pdf`;

            document.body.appendChild(link);

            link.click();

            link.remove();

            setTimeout(
                () => URL.revokeObjectURL(blobUrl),
                60000
            );

            showToast('Documento PDF descargado correctamente.');

        } catch (error) {

            console.error('Error de cotización PDF:', error);

            showToast(error.message, false);

        } finally {

            btn.disabled = false;
            btn.textContent = originalText;

        }

    };

});


// ================================================
// ACEPTAR O RECHAZAR UNA COTIZACIÓN
// ================================================

let quoteActionPending = false;

async function processQuoteAction(id, action) {

    if (quoteActionPending) return;

    if (!['aceptar', 'rechazar'].includes(action)) return;

    const quote = quotes.find(
        q => String(q.id) === id
    );

    if (!quote) {

        showToast('No se encontró la cotización.', false);
        return;

    }

    const message = action === 'aceptar'
        ? `¿Deseas aceptar la cotización ${quote.code}? Esta acción no realiza ningún cobro automático.`
        : `¿Confirmas que deseas rechazar la cotización ${quote.code}?`;

    if (!window.confirm(message)) return;

    const buttons = root.querySelectorAll(
        '[data-accept-quote], [data-reject-quote]'
    );

    quoteActionPending = true;

    buttons.forEach(button => {
        button.disabled = true;
    });

    try {

        const headers = window.AuraAuth.getAuthHeaders({

            'Content-Type': 'application/json',

            'X-Requested-With': 'XMLHttpRequest'

        });

        const res = await fetch(

            `/api/cotizaciones/${encodeURIComponent(id)}/acciones`,

            {

                method: 'POST',

                credentials: 'same-origin',

                headers,

                body: JSON.stringify({
                    accion: action
                })

            }

        );

        if (!res.ok) {

            const error = await res.json().catch(() => ({}));

            throw new Error(
                error.error
                || error.message
                || `No se pudo procesar la cotización (${res.status}).`
            );

        }

    } catch (error) {

        console.error('Error de acción comercial:', error);

        showToast(error.message, false);

        return;

    } finally {

        quoteActionPending = false;

        buttons.forEach(button => {
            button.disabled = false;
        });

    }

    showToast(

        action === 'aceptar'

            ? 'Cotización aceptada correctamente.'

            : 'Cotización rechazada correctamente.'

    );

    // Actualizar los datos desde PostgreSQL.

    try {

        await modules.cotizaciones(root);

    } catch (error) {

        showToast(
            'La decisión fue registrada. Actualiza la página para consultar el nuevo estado.',
            false
        );

        buttons.forEach(button => {
            button.disabled = true;
        });

    }

}


// Eventos de aceptación.

root.querySelectorAll('[data-accept-quote]').forEach(btn => {

    btn.onclick = () => processQuoteAction(

        btn.getAttribute('data-accept-quote'),

        'aceptar'

    );

});


// Eventos de rechazo.

root.querySelectorAll('[data-reject-quote]').forEach(btn => {

    btn.onclick = () => processQuoteAction(

        btn.getAttribute('data-reject-quote'),

        'rechazar'

    );

});
  };

  modules.financiamiento = async function renderFinanciamiento(root) {
    const [finData, pubData] = await Promise.all([
      apiFetch('/api/mi-aura/financiamiento'),
      apiFetch('/api/public/vehicles')
    ]);
    const list = finData.financing || [];
    const vehicles = pubData.vehicles || [];
    const plans = finData.financingPlans || [];
    const selectedPlan = plans.find(plan => plan.preferred) || plans[0];
    const defaultRate = selectedPlan?.annualRate ?? finData.referenceInterestRate ?? '';

    root.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section class="lg:col-span-5 miaura-card rounded-2xl p-6 space-y-4">
          <h2 class="font-display font-bold text-xl uppercase">Simulador y Solicitud</h2>
          <form id="ma-fin-form" class="space-y-3 text-xs font-mono-tech">
            <div>
              <label for="ma-fin-veh" class="block mb-1" style="color: var(--ma-ink-muted);">Vehículo de inventario *</label>
              <select id="ma-fin-veh" class="miaura-input" required>
                ${vehicles.map((v) => `<option value="${esc(v.id)}" data-price="${v.priceNumeric}">${esc(v.title)} (${formatRd(v.priceNumeric)})</option>`).join('')}
              </select>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label for="ma-fin-down" class="block mb-1" style="color: var(--ma-ink-muted);">Inicial (RD$)</label>
                <input id="ma-fin-down" type="number" min="0" step="0.01" inputmode="decimal" aria-describedby="ma-fin-limits" class="miaura-input" required>
                <span id="ma-fin-limits" class="aura-form-hint"></span>
              </div>
              <div>
                <label for="ma-fin-months" class="block mb-1" style="color: var(--ma-ink-muted);">Plazo (meses)</label>
                <select id="ma-fin-months" class="miaura-input" required>
                  ${plans.map(plan => `<option value="${plan.months}" ${plan === selectedPlan ? 'selected' : ''}>${plan.months} meses</option>`).join('')}
                </select>
              </div>
            </div>
            <div>
              <label for="ma-fin-rate" class="block mb-1" style="color: var(--ma-ink-muted);">Tasa anual referencial (%)</label>
              <input id="ma-fin-rate" type="number" value="${defaultRate}" class="miaura-input" readonly data-aura-hint="El servidor aplica la tasa vigente para el plazo seleccionado.">
            </div>
            ${!vehicles.length || !plans.length ? '<p class="aura-form-hint" id="ma-fin-unavailable">Se requiere un vehículo y un plan de financiamiento disponible.</p>' : ''}
            <div class="flex gap-2">
              <button type="button" id="ma-fin-calc-btn" ${!vehicles.length || !plans.length ? 'disabled aria-describedby="ma-fin-unavailable"' : ''} class="flex-1 py-2.5 rounded-xl border uppercase font-semibold" style="border-color: var(--ma-border);">Calcular Tabla</button>
              <button type="submit" ${!vehicles.length || !plans.length ? 'disabled aria-describedby="ma-fin-unavailable"' : ''} class="flex-1 btn-rosso py-2.5 rounded-xl uppercase font-semibold">Guardar Solicitud</button>
            </div>
          </form>
          <p id="ma-fin-error" class="aura-form-error" role="alert" hidden></p>
          <div id="ma-fin-preview" class="hidden miaura-subcard rounded-xl p-4 space-y-2 text-xs"></div>
        </section>

        <section class="lg:col-span-7 miaura-card rounded-2xl p-6 space-y-4">
          <h2 class="font-display font-bold text-xl uppercase">Mis Solicitudes (${list.length})</h2>
          ${list.length ? `
            <div class="space-y-3">
              ${list.map((f) => `
                <div class="miaura-subcard rounded-xl p-4 flex items-center justify-between gap-3">
                  <div>
                    <div class="text-[11px] font-mono-tech" style="color: var(--ma-ink-muted);">${esc(f.code)} · ${esc(f.status)}</div>
                    <div class="font-semibold text-sm mt-0.5">${esc(f.vehicleTitle)}</div>
                    <div class="text-xs mt-0.5" style="color: var(--ma-ink-sec);">Inicial ${formatRd(f.downPayment)} · ${f.months} cuotas · Tasa ${f.annualRatePct}%</div>
                  </div>
                  <div class="text-right shrink-0">
                    <strong class="font-mono-tech text-sm text-[#DA291C] miaura-num">${formatRd(f.estimatedMonthly)}/mes</strong>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : '<p class="text-xs" style="color: var(--ma-ink-muted);">No tienes simulaciones guardadas todavía.</p>'}
        </section>
      </div>
    `;

    const vehSel = document.getElementById('ma-fin-veh');
    const downInp = document.getElementById('ma-fin-down');
    const monthSel = root.querySelector('#ma-fin-months');
    const rate = root.querySelector('#ma-fin-rate');
    monthSel.addEventListener('change', () => {
      rate.value = plans.find(plan => plan.months === Number(monthSel.value))?.annualRate ?? '';
    });
    const syncDefaultDown = () => {
      const opt = vehSel?.selectedOptions?.[0];
      const price = Number(opt?.getAttribute('data-price')) || 0;
      if (!downInp || !price) return;
      const amounts = pct => Math.round(price * pct) / 100;
      downInp.min = amounts(finData.minDownPaymentPct ?? 0);
      if (Number.isFinite(finData.maxDownPaymentPct)) downInp.max = amounts(finData.maxDownPaymentPct);
      if (Number.isFinite(finData.defaultDownPaymentPct)) downInp.value = amounts(finData.defaultDownPaymentPct);
      root.querySelector('#ma-fin-limits').textContent = downInp.max
        ? `Ingresa entre ${formatRd(Number(downInp.min))} y ${formatRd(Number(downInp.max))}.`
        : 'Introduce la inicial en pesos dominicanos.';
      downInp.dispatchEvent(new Event('input', { bubbles: true }));
    };
    vehSel?.addEventListener('change', syncDefaultDown);
    syncDefaultDown();

    const runCalc = async (save) => {
      const vehicleId = vehSel?.value;
      const downPayment = Number(downInp?.value) || 0;
      const months = Number(monthSel.value);
      const res = await apiFetch('/api/mi-aura/financiamiento', {
        method: 'POST',
        body: JSON.stringify({ vehicleId, downPayment, months, save })
      });
      const prev = document.getElementById('ma-fin-preview');
      if (prev && res.quote) {
        rate.value = res.quote.annualRatePct;
        prev.innerHTML = `
          <div class="flex items-center justify-between font-semibold">
            <span>Cuota Estimada (${months}m)</span>
            <strong class="text-base text-[#DA291C] miaura-num">${formatRd(res.quote.monthly)}/mes</strong>
          </div>
          <div class="text-[11px]" style="color: var(--ma-ink-muted);">
            Financiamiento: ${formatRd(res.quote.loanAmount)} · Interés total est.: ${formatRd(res.quote.totalInterest)} · Tasa referencial sujeta a entidad bancaria.
          </div>
          ${(res.schedule || []).slice(0, 6).length ? `
            <div class="pt-2 border-t text-[11px] font-mono-tech space-y-1" style="border-color: var(--ma-border);">
              <div style="color: var(--ma-ink-muted);">Primeras cuotas (amortización):</div>
              ${res.schedule.slice(0, 6).map((row) => `
                <div class="flex justify-between miaura-num">
                  <span>Cuota ${row.installment}</span>
                  <span>Cap. ${formatRd(row.principal)} · Int. ${formatRd(row.interest)} · Saldo ${formatRd(row.balance)}</span>
                </div>
              `).join('')}
            </div>
          ` : ''}
        `;
        prev.classList.remove('hidden');
      }
      if (save) {
        showToast('Solicitud de financiamiento registrada.');
        renderFinanciamiento(root);
      }
    };

    const financeForm = root.querySelector('#ma-fin-form');
    const calculate = root.querySelector('#ma-fin-calc-btn');
    const error = root.querySelector('#ma-fin-error');
    async function submitFinance(save) {
      if (!financeForm.reportValidity()) return;
      const finish = AuraForms.begin(financeForm);
      if (!finish) return;
      calculate.disabled = true;
      error.hidden = true;
      try {
        await runCalc(save);
      } catch (err) {
        error.textContent = AuraForms.errorText(err);
        error.hidden = false;
      } finally {
        calculate.disabled = false;
        finish();
      }
    }
    calculate.addEventListener('click', () => void submitFinance(false));
    financeForm.addEventListener('submit', (e) => {
      e.preventDefault();
      void submitFinance(true);
    });
  };
})();
