/**
 * AURA MOTORS — EMPLOYEE WORKSPACE: MÓDULOS CRM AVANZADOS (SECCIÓN 10.3)
 * Oportunidades (Kanban + Tabla + Motivos de pérdida), Autorizaciones,
 * Recepción/Asistencia, Pruebas de Manejo (Checklist + KM), Aura Digital Showroom,
 * Reactivación, Transferencias de Expedientes, Base de Conocimiento,
 * Comparaciones & Lista de Espera, Cotizaciones & Mensajes Mi Aura.
 */
window.AuraEmployee = window.AuraEmployee || {};

(function (ns) {
  const {
    esc,
    api,
    withLock,
    hasPerm,
    formatRd,
    formatCompactRd,
    formatDate,
    formatDateTime,
    formatRelativeTime,
    statusTag,
    renderEmptyState,
    renderErrorState
  } = ns.utils;
  const crm = window.AuraCustomer360.crmTools(ns, true);

  /* =========================================================================
     1. OPORTUNIDADES COMERCIALES (KANBAN + TABLA + DETALLE + PÉRDIDA FORMAL)
     ========================================================================= */
  const oppState = {
    view: 'kanban', search: '', stageFilter: 'all',
    opportunities: [], stages: [], lossReasons: [], leads: new Map(), priorityFilter: 'all', sortByPriority: false
  };

  const oppUrl = '/api/oportunidades';
  const oppDetailUrl = id => `${oppUrl}/${encodeURIComponent(id)}`;
  const oppStageLabel = n => oppState.stages.find(s => s.code === String(n))?.label || String(n || '');

  async function openOpportunityCloseModal(opp, stageCode, viewport) {
    const won = stageCode === '8';
    ns.openModal('Cierre de oportunidad', `${won ? 'Ganada' : 'Perdida'} · ${opp.code}`, `
      <form id="emp-opp-close-form" class="space-y-3.5 text-xs">
        <div id="emp-opp-close-err" class="hidden p-2.5 rounded border border-[#DA291C]/40 text-[#DA291C]"></div>
        ${won ? `<label class="block font-medium">Código de venta existente *</label>
          <input name="venta" required class="emp-input" placeholder="Código exacto de la venta">
          <p class="text-[var(--emp-text-muted)]">La venta debe pertenecer al mismo cliente, unidad y asesor.</p>` : `
          <label class="block font-medium">Motivo de pérdida *</label>
          <select name="motivo" required class="emp-select">
            <option value="">Seleccionar motivo...</option>
            ${oppState.lossReasons.map(r => `<option value="${esc(r)}">${esc(r)}</option>`).join('')}
          </select>`}
        <div class="flex justify-end gap-2">
          <button type="button" onclick="AuraEmployee.closeModal()" class="emp-btn">Cancelar</button>
          <button type="submit" class="emp-btn emp-btn-primary">Confirmar cierre</button>
        </div>
      </form>`);
    document.getElementById('emp-opp-close-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const form = e.target;
      const fd = new FormData(form);
      const btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      try {
        await api(`${oppDetailUrl(opp.id)}/etapa`, {
          method: 'PATCH',
          body: JSON.stringify(won ? { etapa: 8, venta: String(fd.get('venta') || '').trim() } : { etapa: 9, motivo: fd.get('motivo') })
        });
        ns.closeModal();
        ns.toast('Oportunidad cerrada.');
        await renderOportunidades(viewport);
      } catch (err) {
        const box = document.getElementById('emp-opp-close-err');
        if (box) { box.textContent = err.message; box.classList.remove('hidden'); }
      } finally { if (btn) btn.disabled = false; }
    });
  }

  async function moveOpportunityStage(oppId, stageCode, viewport) {
    const opp = oppState.opportunities.find(o => o.id === oppId);
    stageCode = String(stageCode);
    if (!opp || opp.stageCode === stageCode) return;
    if (['8', '9'].includes(opp.stageCode)) {
      ns.toast('La oportunidad ya está cerrada.', 'error');
      return;
    }
    if (['8', '9'].includes(stageCode)) {
      return openOpportunityCloseModal(opp, stageCode, viewport);
    }
    try {
      await api(`${oppDetailUrl(oppId)}/etapa`, {
        method: 'PATCH', body: JSON.stringify({ etapa: Number(stageCode) })
      });
      ns.toast('Etapa actualizada.');
      await renderOportunidades(viewport);
    } catch (err) { ns.toast(err.message, 'error'); }
  }

  function oppTermsFields(data = {}) {
    const date = String(data.cierre_estimado || '').slice(0, 10);
    return `
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div class="space-y-1"><label class="font-medium block">Presupuesto RD$ *</label><input name="presupuesto_rd" type="number" min="0" step="1" required value="${esc(data.presupuesto_rd ?? '')}" class="emp-input"></div>
        <div class="space-y-1"><label class="font-medium block">Valor estimado RD$ *</label><input name="valor_rd" id="emp-opp-val" type="number" min="0" step="1" required value="${esc(data.valor_rd ?? '')}" class="emp-input"></div>
        <div class="space-y-1"><label class="font-medium block">Probabilidad (%) *</label><input name="probabilidad" type="number" min="0" max="100" step="1" required value="${esc(data.probabilidad ?? 10)}" class="emp-input"></div>
        <div class="space-y-1"><label class="font-medium block">Prioridad</label><select name="prioridad" class="emp-select">${['Baja','Normal','Alta'].map(p => `<option ${p === (data.prioridad || 'Normal') ? 'selected' : ''}>${p}</option>`).join('')}</select></div>
        <div class="space-y-1 sm:col-span-2"><label class="font-medium block">Cierre estimado</label><input name="cierre_estimado" type="date" value="${esc(date)}" class="emp-input"></div>
        <div class="space-y-1 sm:col-span-2"><label class="font-medium block">Próxima acción *</label><input name="siguiente_accion" required maxlength="250" value="${esc(data.siguiente_accion || '')}" class="emp-input"></div>
        <div class="space-y-1 sm:col-span-2"><label class="font-medium block">Observaciones</label><textarea name="observaciones" rows="3" class="emp-textarea">${esc(data.observaciones || '')}</textarea></div>
      </div>`;
  }

  function oppTermsPayload(fd) {
    return {
      presupuesto_rd: Number(fd.get('presupuesto_rd')),
      valor_rd: Number(fd.get('valor_rd')),
      probabilidad: Number(fd.get('probabilidad')),
      prioridad: fd.get('prioridad'),
      cierre_estimado: fd.get('cierre_estimado') || null,
      siguiente_accion: fd.get('siguiente_accion'),
      observaciones: fd.get('observaciones') || ''
    };
  }

  async function openOpportunityDrawer(oppId, viewport) {
    const opp = oppState.opportunities.find(o => o.id === oppId);
    if (!opp) return;
    try {
      const d = await api(oppDetailUrl(oppId));
      const closed = Number(d.etapa) >= 8;
      const vinculos = closed
    ? { cotizaciones: [], reservas: [] }
    : await api(`${oppDetailUrl(oppId)}/vinculos`);
      ns.openDrawer({
        crumb: ['Oportunidades', opp.code], title: opp.title,
        headActionsHtml: `<span class="emp-tag">${esc(oppStageLabel(d.etapa))} (${esc(d.probabilidad)}%)</span>`,
        bodyHtml: `
          <div class="p-5 overflow-y-auto flex-1 space-y-5 text-xs">
            <div class="grid grid-cols-2 gap-3">
              <div class="emp-card-subtle p-3">Valor estimado <strong class="block font-mono-emp">${formatRd(Number(d.valor_rd))}</strong></div>
              <div class="emp-card-subtle p-3">Valor ponderado <strong class="block font-mono-emp">${formatRd(Number(d.valor_rd)*Number(d.probabilidad)/100)}</strong></div>
            </div>
            <div class="emp-card p-4 space-y-3">
              <strong>${esc(opp.clientName)} · ${esc(opp.vehicleTitle)}</strong>
              <div data-opp-lead></div>
              <div>Origen: ${esc(d.origen || '—')}</div>
              <div>Cotización: ${d.cotizacion_id ? 'Vinculada' : 'Sin vincular'} · Reserva: ${d.reserva_id ? 'Vinculada' : 'Sin vincular'}</div>
              <button type="button" id="emp-opp-go-client" class="emp-btn text-xs">Ver expediente →</button>
              ${d.motivo_perdida ? `<p>Motivo de pérdida: ${esc(d.motivo_perdida)}</p>` : ''}
              ${closed ? '<p class="text-[var(--emp-text-muted)]">Oportunidad cerrada. Solo consulta.</p>' : `
              <form id="emp-opp-drawer-form" class="space-y-3">
                ${oppTermsFields(d)}


<div class="space-y-3 pt-3 border-t border-[var(--emp-border)]">

    <h4 class="font-semibold">
        Vinculación de operaciones comerciales
    </h4>

    <div class="space-y-1">

        <label class="font-medium block">
            Cotización formal
        </label>

        <select
            name="cotizacion_id"
            class="emp-select"
        >

            <option value="">Sin vincular</option>

            ${d.cotizacion_id &&
              !vinculos.cotizaciones.some(c => c.id === d.cotizacion_id)
                ? `<option value="${esc(d.cotizacion_id)}" selected>
                    Cotización vinculada anteriormente
                   </option>`
                : ''}

            ${vinculos.cotizaciones.map(c => `

                <option
                    value="${esc(c.id)}"
                    ${d.cotizacion_id === c.id ? 'selected' : ''}
                >

                    ${esc(c.codigo)} · ${esc(c.estado)}

                </option>

            `).join('')}

        </select>

    </div>

    <div class="space-y-1">

        <label class="font-medium block">
            Reserva de compra
        </label>

        <select
            name="reserva_id"
            class="emp-select"
        >

            <option value="">Sin vincular</option>

            ${d.reserva_id &&
              !vinculos.reservas.some(r => r.id === d.reserva_id)
                ? `<option value="${esc(d.reserva_id)}" selected>
                    Reserva vinculada anteriormente
                   </option>`
                : ''}

            ${vinculos.reservas.map(r => `

                <option
                    value="${esc(r.id)}"
                    ${d.reserva_id === r.id ? 'selected' : ''}
                >

                    ${esc(r.codigo)} · ${esc(r.estado)}

                </option>

            `).join('')}

        </select>

    </div>

    <p class="text-[11px] text-[var(--emp-text-muted)]">

        Selecciona las operaciones correspondientes
        a esta adquisición.

    </p>

</div>


                <div class="flex justify-end"><button type="submit" class="emp-btn emp-btn-primary">Guardar actualización</button></div>
              </form>
              <div class="space-y-1"><label class="font-medium block">Cambiar etapa del pipeline</label>
                <select id="emp-opp-detail-stage" class="emp-select">${oppState.stages.map(st => `<option value="${esc(st.code)}" ${String(d.etapa) === st.code ? 'selected' : ''}>${esc(st.label)}</option>`).join('')}</select>
                <button type="button" id="emp-opp-detail-move" class="emp-btn">Aplicar etapa</button></div>`}
            </div>
            <div class="emp-card p-4 space-y-2"><h4 class="font-semibold">Historial de etapas</h4>
              ${(d.historial || []).map(h => `<div class="py-2 border-b border-[var(--emp-border-soft)]"><strong>${esc(oppStageLabel(h.etapa_nueva))}</strong> · ${esc(h.autor || '')}<div>${esc(h.motivo || '')}</div><span class="text-[var(--emp-text-muted)]">${formatDateTime(h.fecha)}</span></div>`).join('') || '<p>Sin historial registrado.</p>'}
            </div>
          </div>`
      });
      void crm.loadLead(document.querySelector('#emp-drawer-body [data-opp-lead]'),opp.clientId);
      document.getElementById('emp-opp-go-client')?.addEventListener('click', () => {
        ns.closeDrawer(); ns.navigate('clientes').then(() => ns.crmActions?.openClientDrawer?.(opp.clientId,'expediente'));
      });
      document.getElementById('emp-opp-drawer-form')?.addEventListener('submit', async e => {
        e.preventDefault();
        const form = e.target;
        const fd = new FormData(form);
        const btn = form.querySelector('button[type="submit"]');
        if (btn) btn.disabled = true;
        try {
          // Volver a leer los vínculos para no borrarlos al editar las condiciones.
          
await api(oppDetailUrl(oppId), {

    method: 'PUT',

    body: JSON.stringify({

        ...oppTermsPayload(fd),

        cotizacion_id:
            fd.get('cotizacion_id') || null,

        reserva_id:
            fd.get('reserva_id') || null

    })

});

          ns.toast('Oportunidad actualizada.'); ns.closeDrawer(); await renderOportunidades(viewport);
        } catch (err) { ns.toast(err.message, 'error'); }
        finally { if (btn) btn.disabled = false; }
      });
      document.getElementById('emp-opp-detail-move')?.addEventListener('click', () => {
        const stage = document.getElementById('emp-opp-detail-stage')?.value;
        if (!stage || stage === String(d.etapa)) return;
        ns.closeDrawer(); moveOpportunityStage(oppId, stage, viewport);
      });
    } catch (err) { ns.toast(err.message, 'error'); }
  }

  async function openNewOpportunityModal(viewport) {
    try {
      const [options, inventory] = await Promise.all([
        api(`${oppUrl}/opciones`), api('/api/empleado/vehicles').catch(() => ({ vehicles: [] }))
      ]);
      const clients = options.clientes || [];
      const vehicles = options.vehiculos || [];
      const prices = new Map((inventory.vehicles || []).map(v => [v.id, v.priceNumeric]));
      ns.openModal('Pipeline Comercial', 'Abrir Nueva Oportunidad', `
        <form id="emp-new-opp-form" class="space-y-3.5 text-xs">
          <div id="emp-new-opp-err" class="hidden p-2.5 rounded border border-[#DA291C]/40 text-[#DA291C]"></div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="space-y-1"><label class="font-medium block">Cliente asignado *</label><select name="cliente_id" required class="emp-select"><option value="">Seleccionar cliente...</option>${clients.map(c => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')}</select></div>
            <div class="space-y-1"><label class="font-medium block">Vehículo de interés</label><select name="vehiculo_id" id="emp-opp-veh" class="emp-select"><option value="">Por definir</option>${vehicles.map(v => `<option value="${esc(v.id)}">${esc(v.nombre)}</option>`).join('')}</select></div>
            <div class="space-y-1 sm:col-span-2"><label class="font-medium block">Origen</label><select name="origen" class="emp-select">${['Directa','Consulta','Tasación','Configuración','Cita'].map(o => `<option>${esc(o)}</option>`).join('')}</select></div>
          </div>
          ${oppTermsFields()}
          ${clients.length ? '' : '<p class="text-[var(--emp-text-muted)]">No hay clientes asignados disponibles. Revisa la cartera CRM.</p>'}
          <div class="flex justify-end gap-2 pt-2 border-t border-[var(--emp-border)]"><button type="button" onclick="AuraEmployee.closeModal()" class="emp-btn">Cancelar</button><button type="submit" class="emp-btn emp-btn-primary" ${clients.length ? '' : 'disabled'}>Crear oportunidad</button></div>
        </form>`);
      const form = document.getElementById('emp-new-opp-form');
      form?.querySelector('#emp-opp-veh')?.addEventListener('change', e => {
        const price = prices.get(e.target.value);
        const input = form.querySelector('#emp-opp-val');
        if (input && price != null && Number.isFinite(Number(price))) input.value = Math.round(Number(price));
      });
      form?.addEventListener('submit', async e => {
        e.preventDefault();
        const fd = new FormData(form);
        const btn = form.querySelector('button[type="submit"]');
        if (btn) btn.disabled = true;
        try {
          await api(oppUrl, { method: 'POST', body: JSON.stringify({
            cliente_id: fd.get('cliente_id'), vehiculo_id: fd.get('vehiculo_id') || null,
            origen: fd.get('origen'), ...oppTermsPayload(fd)
          }) });
          ns.closeModal(); ns.toast('Oportunidad creada en el pipeline.'); await renderOportunidades(viewport);
        } catch (err) {
          const box = document.getElementById('emp-new-opp-err');
          if (box) { box.textContent = err.message; box.classList.remove('hidden'); }
        } finally { if (btn) btn.disabled = false; }
      });
    } catch (err) { ns.toast(err.message, 'error'); }
  }

  function renderOportunidadesBody(viewport) {
    const q = oppState.search.trim().toLowerCase();
    const list = oppState.opportunities.filter((o) => {
      const mQ = !q || `${o.code} ${o.title} ${o.clientName} ${o.vehicleTitle}`.toLowerCase().includes(q);
      const mS = oppState.stageFilter === 'all' || o.stageCode === oppState.stageFilter;
      const mP = oppState.priorityFilter === 'all' || oppState.leads.get(o.clientId)?.level === oppState.priorityFilter;
      return mQ && mS && mP;
    });
    if (oppState.sortByPriority) list.sort((a,b) => (oppState.leads.get(b.clientId)?.score ?? -1) - (oppState.leads.get(a.clientId)?.score ?? -1));

    const activeOpps = oppState.opportunities.filter((o) => !['8', '9'].includes(o.stageCode));
    const totalPipelineRd = activeOpps.reduce((s, o) => s + (Number(o.estimatedValueRd) || 0), 0);
    const totalWeightedRd = activeOpps.reduce((s, o) => s + (Number(o.weightedValueRd) || 0), 0);
    const wonCount = oppState.opportunities.filter((o) => o.stageCode === '8').length;

    let bodyHtml = '';
    if (oppState.view === 'kanban') {
      bodyHtml = `
        <div class="emp-kanban-board">
          ${oppState.stages.map((st) => {
            const items = list.filter((o) => o.stageCode === st.code);
            return `
              <div class="emp-kanban-col" data-opp-drop="${esc(st.code)}">
                <div class="emp-kanban-head">
                  <span class="truncate">${esc(st.label)}</span>
                  <span class="font-mono-emp text-[11px] text-[var(--emp-text-muted)]">${items.length}</span>
                </div>
                <div class="space-y-2 min-h-[120px]">
                  ${items.length ? items.map((o) => `
                    <article class="emp-kanban-card space-y-2" draggable="true" data-opp-drag="${esc(o.id)}" data-opp-open="${esc(o.id)}">
                      <div class="flex items-center justify-between gap-1">
                        <span class="font-mono-emp text-[10.5px] text-[var(--emp-text-muted)]">${esc(o.code)}</span>
                        <span class="font-mono-emp text-[10.5px] text-[var(--emp-green)] font-semibold">${formatCompactRd(o.weightedValueRd)}</span>
                      </div>
                      <div class="font-medium text-xs leading-snug line-clamp-2">${esc(o.title)}</div>
                      <div class="text-[11px] text-[var(--emp-text-muted)] truncate">${esc(o.clientName)}</div>
                      ${oppState.leads.has(o.clientId) ? crm.badge(oppState.leads.get(o.clientId)) : ''}
                      <div class="pt-1.5 border-t border-[var(--emp-border-soft)] flex items-center justify-between gap-2">
                        <span class="font-mono-emp text-[11px] tabular-nums">${formatCompactRd(o.estimatedValueRd)}</span>
                        <select data-opp-stage-sel="${esc(o.id)}" class="emp-select py-0.5 px-1.5 text-[10.5px] w-auto" aria-label="Mover etapa">
                          ${oppState.stages.map((s2) => `<option value="${esc(s2.code)}" ${o.stageCode === s2.code ? 'selected' : ''}>${esc(s2.label)}</option>`).join('')}
                        </select>
                      </div>
                    </article>
                  `).join('') : `<div class="text-[11px] text-[var(--emp-text-muted)] py-6 text-center">Sin negociaciones</div>`}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else {
      bodyHtml = list.length ? `
        <div class="emp-table-wrap">
          <table class="emp-table">
            <thead>
              <tr>
                <th>Código</th>
                <th>Negociación</th>
                <th>Cliente</th>
                <th>Vehículo</th>
                <th>Etapa</th>
                <th>Est. RD$</th>
                <th>Ponderado</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              ${list.map((o) => `
                <tr class="is-clickable" data-opp-open="${esc(o.id)}">
                  <td class="font-mono-emp text-xs font-semibold">${esc(o.code)}</td>
                  <td class="text-xs font-medium">${esc(o.title)}</td>
                  <td class="text-xs"><div>${esc(o.clientName)}</div>${oppState.leads.has(o.clientId) ? crm.badge(oppState.leads.get(o.clientId)) : ''}</td>
                  <td class="text-xs text-[var(--emp-text-muted)] max-w-[180px] truncate">${esc(o.vehicleTitle)}</td>
                  <td><span class="emp-tag">${esc(o.stageLabel)} (${o.probabilityPct}%)</span></td>
                  <td class="font-mono-emp text-xs tabular-nums">${formatRd(o.estimatedValueRd)}</td>
                  <td class="font-mono-emp text-xs tabular-nums text-[var(--emp-green)]">${formatRd(o.weightedValueRd)}</td>
                  <td class="text-right"><button type="button" data-opp-open="${esc(o.id)}" class="emp-btn text-xs py-1 px-2">Expediente</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : renderEmptyState('Sin oportunidades bajo el filtro', 'Cree una nueva negociación comercial para darle seguimiento.');
    }

    viewport.innerHTML = `
      <section class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div class="emp-card p-4">
          <span class="text-xs text-[var(--emp-text-muted)]">Oportunidades activas</span>
          <div class="font-display-emp font-bold text-2xl tabular-nums mt-1">${activeOpps.length}</div>
        </div>
        <div class="emp-card p-4">
          <span class="text-xs text-[var(--emp-text-muted)]">Pipeline bruto</span>
          <div class="font-display-emp font-bold text-2xl tabular-nums mt-1">${formatCompactRd(totalPipelineRd)}</div>
        </div>
        <div class="emp-card p-4">
          <span class="text-xs text-[var(--emp-text-muted)]">Valor ponderado real</span>
          <div class="font-display-emp font-bold text-2xl tabular-nums mt-1 text-[var(--emp-green)]">${formatCompactRd(totalWeightedRd)}</div>
        </div>
        <div class="emp-card p-4">
          <span class="text-xs text-[var(--emp-text-muted)]">Cierres ganados</span>
          <div class="font-display-emp font-bold text-2xl tabular-nums mt-1">${wonCount}</div>
        </div>
      </section>

      <section class="emp-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <input id="emp-opp-search" type="search" value="${esc(oppState.search)}" placeholder="Buscar oportunidad, cliente o vehículo..." class="emp-input max-w-xs">
          <select id="emp-opp-stage-filter" aria-label="Filtrar por etapa comercial" class="emp-select w-auto">
            <option value="all">Todas las etapas</option>
            ${oppState.stages.map((s) => `<option value="${esc(s.code)}" ${oppState.stageFilter === s.code ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}
          </select>
          ${oppState.leads.size ? `<select id="emp-opp-priority" aria-label="Filtrar por prioridad comercial" class="emp-select w-auto">
            ${crm.levelOptions(oppState.priorityFilter)}
          </select>
          <label class="text-xs inline-flex gap-2 items-center">
            <input id="emp-opp-priority-order" type="checkbox" ${oppState.sortByPriority ? 'checked' : ''}> Mayor puntuación
          </label>` : ''}
        </div>
        <div class="flex items-center gap-2">
          <div class="flex items-center p-0.5 rounded-md border border-[var(--emp-border)] bg-[var(--emp-surface-2)] text-xs">
            <button type="button" data-opp-view="kanban" class="px-2.5 py-1 rounded ${oppState.view === 'kanban' ? 'bg-[var(--emp-surface)] font-semibold border border-[var(--emp-border)]' : 'text-[var(--emp-text-muted)]'}">Kanban</button>
            <button type="button" data-opp-view="table" class="px-2.5 py-1 rounded ${oppState.view === 'table' ? 'bg-[var(--emp-surface)] font-semibold border border-[var(--emp-border)]' : 'text-[var(--emp-text-muted)]'}">Tabla</button>
          </div>
          <button type="button" id="emp-opp-new-btn" class="emp-btn emp-btn-primary">+ Nueva oportunidad</button>
        </div>
      </section>

      ${bodyHtml}
    `;

    viewport.querySelector('#emp-opp-search')?.addEventListener('input', (e) => {
      oppState.search = e.target.value;
      renderOportunidadesBody(viewport);
    });
    viewport.querySelector('#emp-opp-stage-filter')?.addEventListener('change', (e) => {
      oppState.stageFilter = e.target.value;
      renderOportunidadesBody(viewport);
    });
    viewport.querySelector('#emp-opp-priority')?.addEventListener('change', event => {
      oppState.priorityFilter = event.target.value;
      renderOportunidadesBody(viewport);
      viewport.querySelector('#emp-opp-priority')?.focus({ preventScroll:true });
    });
    viewport.querySelector('#emp-opp-priority-order')?.addEventListener('change', event => {
      oppState.sortByPriority = event.target.checked;
      renderOportunidadesBody(viewport);
      viewport.querySelector('#emp-opp-priority-order')?.focus({ preventScroll:true });
    });
    viewport.querySelectorAll('[data-opp-view]').forEach((b) => {
      b.addEventListener('click', () => {
        oppState.view = b.getAttribute('data-opp-view');
        renderOportunidadesBody(viewport);
      });
    });
    viewport.querySelector('#emp-opp-new-btn')?.addEventListener('click', () => openNewOpportunityModal(viewport));

    viewport.querySelectorAll('[data-opp-stage-sel]').forEach((sel) => {
      sel.addEventListener('click', (e) => e.stopPropagation());
      sel.addEventListener('change', (e) => {
        e.stopPropagation();
        const target = sel.value;
        const current = oppState.opportunities.find(o => o.id === sel.getAttribute('data-opp-stage-sel'));
        if (current) sel.value = current.stageCode;
        moveOpportunityStage(sel.getAttribute('data-opp-stage-sel'), target, viewport);
      });
    });

    viewport.querySelectorAll('[data-opp-open]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('select')) return;
        e.stopPropagation();
        openOpportunityDrawer(el.getAttribute('data-opp-open'), viewport);
      });
    });

    // Drag & Drop accesible
    let draggedId = null;
    viewport.querySelectorAll('[data-opp-drag]').forEach((card) => {
      card.addEventListener('dragstart', () => { draggedId = card.getAttribute('data-opp-drag'); });
    });
    viewport.querySelectorAll('[data-opp-drop]').forEach((col) => {
      col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('is-drag-over'); });
      col.addEventListener('dragleave', () => col.classList.remove('is-drag-over'));
      col.addEventListener('drop', (e) => {
        e.preventDefault();
        col.classList.remove('is-drag-over');
        const stageCode = col.getAttribute('data-opp-drop');
        if (draggedId && stageCode) moveOpportunityStage(draggedId, stageCode, viewport);
      });
    });
  }

  async function renderOportunidades(viewport) {
    try {
      const [options, scoring] = await Promise.all([
        api(`${oppUrl}/opciones`),
        crm.loadLeads().catch(() => null)
      ]);
      if (!viewport.isConnected) return;
      oppState.leads = new Map((scoring?.items || []).map(lead => [lead.id,lead]));
      if (!oppState.leads.size) {
        oppState.priorityFilter = 'all';
        oppState.sortByPriority = false;
      }
      oppState.stages = (options.etapas || []).map((label, index) => ({ code: String(index + 1), label }));
      oppState.lossReasons = options.motivos || [];
      const all = new Map();
      for (let offset = 0; ; offset += 50) {
        const page = await api(`${oppUrl}?offset=${offset}`);
        for (const o of page.items || []) all.set(o.id, o);
        if (!page.next) break;
        if (offset >= 100000) throw new Error('Demasiadas oportunidades para cargar en una sola vista.');
      }
      oppState.opportunities = Array.from(all.values()).map(o => ({
        id: o.id, code: String(o.codigo), clientId: o.cliente_id,
        clientName: o.cliente, vehicleTitle: o.vehiculo || 'Por definir',
        title: o.vehiculo || 'Asesoría comercial', stageCode: String(o.etapa),
        stageLabel: oppStageLabel(o.etapa), probabilityPct: Number(o.probabilidad),
        estimatedValueRd: Number(o.valor_rd), weightedValueRd: Number(o.valor_rd) * Number(o.probabilidad) / 100
      }));
      renderOportunidadesBody(viewport);
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, 'AuraEmployee.reload()');
    }
  }


  /* =========================================================================
     2. AUTORIZACIONES COMERCIALES (DESCUENTOS / CONDICIONES ESPECIALES)
     ========================================================================= */
 
async function renderAutorizaciones(viewport) {
    try {

        const [items, options] = await Promise.all([
            api('/api/autorizaciones'),
            api('/api/autorizaciones/opciones')
        ]);

        const quotes = options.cotizaciones || [];
        const opportunities = options.oportunidades || [];
        const types = options.tipos || [];

        viewport.innerHTML = `
            <section class="emp-card p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 class="font-display-emp font-semibold text-base">
                        Solicitudes de Autorización Comercial
                    </h2>
                    <p class="text-xs text-[var(--emp-text-muted)]">
                        Gestiona descuentos, precios especiales y condiciones comerciales.
                    </p>
                </div>

                <button type="button"
                    id="emp-auth-new-btn"
                    class="emp-btn emp-btn-primary">
                    + Solicitar autorización
                </button>
            </section>

            ${items.length ? `
                <div class="emp-table-wrap">
                    <table class="emp-table">
                        <thead>
                            <tr>
                                <th>Código</th>
                                <th>Operación</th>
                                <th>Tipo</th>
                                <th>Valor original</th>
                                <th>Valor solicitado</th>
                                <th>Estado</th>
                                <th>Vencimiento</th>
                                <th>Acciones</th>
                            </tr>
                        </thead>

                        <tbody>
                            ${items.map(a => `
                                <tr>
                                    <td class="font-mono-emp">
                                        AC-${esc(a.numero)}
                                    </td>

                                    <td>${esc(a.operacion || '—')}</td>

                                    <td>${esc(a.tipo)}</td>

                                    <td>
                                        ${a.tipo === 'Vigencia'
                                            ? esc(a.valor_original) + ' días'
                                            : formatRd(a.valor_original)}
                                    </td>

                                    <td>
                                        ${a.tipo === 'Vigencia'
                                            ? esc(a.valor_solicitado) + ' días'
                                            : formatRd(a.valor_solicitado)}
                                    </td>

                                    <td>
                                        ${statusTag(
                                            a.estado_actual === 'Aprobada'
                                                ? 'Confirmada'
                                                : a.estado_actual === 'Rechazada'
                                                    ? 'Rechazado'
                                                    : 'Activa'
                                        )}

                                        <span class="block text-xs">
                                            ${esc(a.estado_actual)}
                                        </span>

                                        ${a.aplicada
                                            ? '<span class="text-xs">Aplicada</span>'
                                            : ''}
                                    </td>

                                    <td>${formatDate(a.expira_en)}</td>

                                    <td>
                                        <button type="button"
                                            data-auth-detail="${esc(a.id)}"
                                            class="emp-btn">
                                            Ver detalle
                                        </button>
                                    </td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            ` : renderEmptyState(
                'Sin solicitudes enviadas',
                'Solicita una autorización vinculada a una operación comercial.'
            )}
        `;

        // Consultar el detalle de una autorización.

        viewport.querySelectorAll('[data-auth-detail]')
            .forEach(btn => {

                btn.addEventListener('click', () => {

                    const item = items.find(
                        a => String(a.id) ===
                            btn.dataset.authDetail
                    );

                    if (!item) return;

                    ns.openModal(
                        'Autorizaciones Comerciales',
                        `AC-${item.numero}`,
                        `
                        <div class="space-y-4 text-xs">

                            <div class="emp-card p-4 space-y-2">
                                <p>Operación: ${esc(item.operacion || '—')}</p>
                                <p>Tipo: ${esc(item.tipo)}</p>
                                <p>Estado: ${esc(item.estado_actual)}</p>
                                <p>Solicitante: ${esc(item.solicitante)}</p>
                                <p>Justificación: ${esc(item.justificacion)}</p>
                                <p>Vencimiento: ${formatDate(item.expira_en)}</p>
                            </div>

                            <h3 class="font-semibold">
                                Historial de decisiones
                            </h3>

                            ${(item.historial || []).map(h => `
                                <div class="emp-card p-3 space-y-1">
                                    <strong>${esc(h.estado)}</strong>
                                    <p>${esc(h.nota || '')}</p>
                                    <p class="text-[var(--emp-text-muted)]">
                                        ${formatDate(h.fecha)}
                                    </p>
                                </div>
                            `).join('')}

                            <div class="flex justify-end">
                                <button type="button"
                                    onclick="AuraEmployee.closeModal()"
                                    class="emp-btn">
                                    Cerrar
                                </button>
                            </div>

                        </div>
                        `
                    );

                });

            });

        // Crear una nueva solicitud.

        viewport.querySelector('#emp-auth-new-btn')
            ?.addEventListener('click', () => {

                ns.openModal(
                    'Control Comercial',
                    'Solicitar autorización',
                    `
                    <form id="emp-auth-form"
                        class="space-y-4 text-xs">

                        <div id="emp-auth-err"
                            class="hidden p-3 rounded border border-[#DA291C]/40 bg-[#DA291C]/10 text-[#DA291C]">
                        </div>

                        <div class="space-y-1">
                            <label class="font-medium block">
                                Operación comercial *
                            </label>

                            <select name="operation"
                                required class="emp-select">

                                <option value="">
                                    Seleccionar operación...
                                </option>

                                <optgroup label="Cotizaciones en borrador">
                                    ${quotes.map(q => `
                                        <option value="quote:${esc(q.id)}">
                                            ${esc(q.nombre)}
                                        </option>
                                    `).join('')}
                                </optgroup>

                                <optgroup label="Oportunidades comerciales">
                                    ${opportunities.map(o => `
                                        <option value="opportunity:${esc(o.id)}">
                                            ${esc(o.nombre)}
                                        </option>
                                    `).join('')}
                                </optgroup>

                            </select>
                        </div>

                        <div class="space-y-1">
                            <label class="font-medium block">
                                Tipo de autorización *
                            </label>

                            <select name="tipo"
                                required class="emp-select">

                                ${types.map(t => `
                                    <option value="${esc(t)}">
                                        ${esc(t)}
                                    </option>
                                `).join('')}

                            </select>
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">

                            <div class="space-y-1">
                                <label class="font-medium block">
                                    Valor original
                                </label>

                                <input name="valor_original"
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value="0"
                                    required
                                    class="emp-input">
                            </div>

                            <div class="space-y-1">
                                <label class="font-medium block">
                                    Valor solicitado *
                                </label>

                                <input name="valor_solicitado"
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    required
                                    class="emp-input">
                            </div>

                        </div>

                        <p class="text-[var(--emp-text-muted)]">
                            Para Descuento, indica el importe del descuento.
                            Para Precio, indica el nuevo precio final.
                            Para Vigencia, indica la cantidad de días.
                            En los borradores, el servidor determina el valor original
                            cuando corresponde.
                        </p>

                        <div class="space-y-1">
                            <label class="font-medium block">
                                Detalle de la condición
                            </label>

                            <input name="detalle_condicion"
                                maxlength="120"
                                class="emp-input"
                                placeholder="Accesorio o condición especial">
                        </div>

                        <div class="space-y-1">
                            <label class="font-medium block">
                                Justificación comercial *
                            </label>

                            <textarea name="justificacion"
                                required minlength="8"
                                rows="3"
                                class="emp-textarea"
                                placeholder="Explica el motivo de la solicitud...">
                            </textarea>
                        </div>

                        <div class="flex justify-end gap-2 pt-3
                            border-t border-[var(--emp-border)]">

                            <button type="button"
                                onclick="AuraEmployee.closeModal()"
                                class="emp-btn">
                                Cancelar
                            </button>

                            <button type="submit"
                                class="emp-btn emp-btn-primary">
                                Enviar a aprobación
                            </button>

                        </div>

                    </form>
                    `
                );

                const form = document.getElementById(
                    'emp-auth-form'
                );

                form?.addEventListener('submit', async e => {

                    e.preventDefault();

                    const fd = Object.fromEntries(
                        new FormData(form).entries()
                    );

                    const [operationType, operationId] =
                        fd.operation.split(':');

                    const payload = {

                        cotizacion_id:
                            operationType === 'quote'
                                ? operationId
                                : null,

                        oportunidad_id:
                            operationType === 'opportunity'
                                ? operationId
                                : null,

                        tipo: fd.tipo,

                        valor_original:
                            Number(fd.valor_original),

                        valor_solicitado:
                            Number(fd.valor_solicitado),

                        detalle_condicion:
                            fd.detalle_condicion.trim(),

                        justificacion:
                            fd.justificacion.trim()

                    };

                    try {

                        await withLock('emp-auth-req', () =>
                            api('/api/autorizaciones', {
                                method: 'POST',
                                body: JSON.stringify(payload)
                            })
                        );

                        ns.closeModal();

                        ns.toast(
                            'Solicitud enviada al administrador.'
                        );

                        await renderAutorizaciones(viewport);

                    } catch (err) {

                        const box = document.getElementById(
                            'emp-auth-err'
                        );

                        if (box) {
                            box.textContent = err.message;
                            box.classList.remove('hidden');
                        }

                    }

                });

            });

    } catch (err) {

        viewport.innerHTML = renderErrorState(
            err.message,
            'AuraEmployee.reload()'
        );

    }
}

  /* =========================================================================
     3. RECEPCIÓN & ASISTENCIA EN SHOWROOM (INDEPENDIENTE DEL ESTADO DE CITA)
     ========================================================================= */

  function operationalCard(title, body) {
    return `<section class="emp-card p-4 space-y-4"><h2 class="font-display-emp font-semibold text-lg">${esc(title)}</h2>${body}</section>`;
  }

  function operationalRows(headers, rows) {
    if (!rows.length) return renderEmptyState('Sin registros', 'No hay operaciones para esta consulta.');
    return `<div class="emp-table-wrap" tabindex="0" role="region" aria-label="${esc(headers[0])}"><table class="emp-table">
      <thead><tr>${headers.map(label=>`<th scope="col">${esc(label)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>`;
  }

  function actionButton(key, label) {
    return `<button type="button" class="emp-btn" data-op-action="${esc(key)}">${esc(label)}</button>`;
  }

  const operationalField = (label,name,type='text',attributes='') =>
    `<label class="block">${esc(label)}<input name="${name}" type="${type}" class="emp-input block w-full mt-1" ${attributes}></label>`;
  const operationalOption = (value,label) => `<option value="${esc(value)}">${esc(label)}</option>`;
  const operationalSelect = (label,name,options) =>
    `<label class="block">${esc(label)}<select name="${name}" class="emp-select block w-full mt-1" required>${options}</select></label>`;
  const operationalToday = () => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santo_Domingo'}).format(new Date());
  const operationalWrite = (path,method,body) => api(path,{method,body:JSON.stringify(body)});

  function operationalForm(title, fields, submit, reload) {
    ns.openModal('Operaciones comerciales',title,`<form id="emp-operation" class="space-y-3 text-xs">${fields}
      <p role="alert" class="hidden text-[#DA291C]"></p>
      <button type="submit" class="emp-btn emp-btn-primary">Guardar</button></form>`);
    document.getElementById('emp-operation').addEventListener('submit',async event=>{
      event.preventDefault();
      const form=event.currentTarget,error=form.querySelector('[role="alert"]'),button=form.querySelector('button[type="submit"]');
      const data=new FormData(form);
      button.disabled=true;error.classList.add('hidden');
      try{
        await submit(data);
        ns.closeModal();ns.toast('Registro actualizado.');
        await reload();
      }catch(err){error.textContent=err.message;error.classList.remove('hidden');}
      finally{button.disabled=false;}
    });
  }

  async function renderAsistencia(viewport, dates={desde:operationalToday(),hasta:operationalToday()}) {
    try{
      const base='/api/empleado/asistencia';
      const {items,estadisticas}=await api(base+'?'+new URLSearchParams(dates));
      const transitions={Esperado:['Presente','No asistió'],Retrasado:['Presente','No asistió'],Presente:['En atención'],'En atención':['Atendido']};
      viewport.innerHTML=operationalCard('Recepción y asistencia',`
        <form data-attendance-filter class="flex flex-wrap items-end gap-3 text-xs">
          ${operationalField('Desde','desde','date',`required value="${esc(dates.desde)}"`)}
          ${operationalField('Hasta','hasta','date',`required value="${esc(dates.hasta)}"`)}
          <button type="submit" class="emp-btn">Consultar</button>
        </form>
        <p class="text-xs" aria-live="polite">${estadisticas.map(x=>esc(x.estado)+' '+x.total).join(' · ')}</p>
        ${operationalRows(['Cita','Cliente y vehículo','Sede','Estado','Acciones'],items.map(x=>[
          esc(x.codigo)+' · '+esc(formatDateTime(x.fecha)),esc(x.cliente)+' · '+esc(x.vehiculo),esc(x.sede),esc(x.estado),
          (transitions[x.estado]||[]).map(state=>actionButton(x.id+'|'+state,state)).join(' ')
        ]))}`);
      viewport.querySelector('[data-attendance-filter]').onsubmit=event=>{
        event.preventDefault();void renderAsistencia(viewport,Object.fromEntries(new FormData(event.currentTarget)));
      };
      viewport.querySelectorAll('[data-op-action]').forEach(button=>button.onclick=()=>{
        const [id,estado]=button.dataset.opAction.split('|');
        operationalForm(estado,operationalField('Observaciones','observaciones','text','maxlength="500"')+
          (estado==='Atendido'?operationalField('Resultado','resultado','text','maxlength="240" required'):''),
        data=>operationalWrite(base+'/'+id,'PATCH',{...Object.fromEntries(data),estado}),()=>renderAsistencia(viewport,dates));
      });
    }catch(error){viewport.innerHTML=renderErrorState(error.message,'AuraEmployee.reload()');}
  }

  async function renderPruebasManejo(viewport) {
    try{
      const base='/api/empleado/pruebas-manejo';
      const {items,citas,checks}=await api(base);
      viewport.innerHTML=operationalCard('Pruebas de manejo',`
        <div class="flex justify-end"><button type="button" class="emp-btn emp-btn-primary" data-test-start ${citas.length?'':'disabled'}>Registrar salida</button></div>
        ${citas.length?'':'<p class="text-xs">La salida requiere una prueba confirmada para hoy.</p>'}
        ${operationalRows(['Prueba','Cliente y vehículo','Salida','Km inicial / final','Estado','Acciones'],items.map(x=>[
          esc(x.codigo),esc(x.cliente)+' · '+esc(x.vehiculo),esc(formatDateTime(x.salida)),
          esc(x.km_inicial)+' / '+esc(x.km_final??'—'),x.regreso?'Finalizada':'En curso',
          (x.regreso?'':actionButton(x.id,'Registrar regreso'))+
            (x.fotos||[]).map((photo,index)=>` <a class="emp-btn" target="_blank" rel="noopener" href="${base}/foto/${encodeURIComponent(photo)}">Foto ${index+1}</a>`).join('')
        ]))}`);
      const common=(phase,min)=>operationalField('Kilometraje','km','number',`required min="${min}" step="1"`)+
        operationalField('Combustible (%)','combustible','number','required min="0" max="100" step="1"')+
        `<fieldset class="space-y-2"><legend>Checklist</legend>${checks[phase].map(check=>`<label class="flex gap-2"><input type="checkbox" name="checklist" value="${esc(check)}" required>${esc(check)}</label>`).join('')}</fieldset>
        <label class="block">Fotografía opcional<input name="foto" type="file" class="emp-input block w-full mt-1" accept="image/jpeg,image/png,image/webp"></label>
        <label class="flex gap-2"><input name="foto_autorizada" type="checkbox"> La fotografía está autorizada</label>`+
        operationalField('Observaciones','observaciones','text','maxlength="2000"');
      async function payload(data){
        const body=Object.fromEntries(data);
        const file=data.get('foto');
        delete body.foto;
        body.checklist=data.getAll('checklist');
        body.foto_autorizada=data.has('foto_autorizada');
        if(file?.size){
          if(file.size>2097152)throw new Error('La fotografía supera 2 MB.');
          if(!body.foto_autorizada)throw new Error('Confirma la autorización de la fotografía.');
          body.foto=await new Promise((resolve,reject)=>{
            const reader=new FileReader();
            reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(new Error('No se pudo leer la fotografía.'));
            reader.readAsDataURL(file);
          });
        }
        return body;
      }
      viewport.querySelector('[data-test-start]').onclick=()=>operationalForm('Registrar salida',
        operationalSelect('Cita confirmada','cita_id',citas.map(x=>operationalOption(x.id,x.codigo+' · '+x.cliente+' · '+x.vehiculo)).join(''))+
        common('salida',0)+operationalField('Estado exterior','exterior','text','required maxlength="240"')+
        operationalField('Estado interior','interior','text','required maxlength="240"'),
        async data=>operationalWrite(base,'POST',await payload(data)),()=>renderPruebasManejo(viewport));
      viewport.querySelectorAll('[data-op-action]').forEach(button=>button.onclick=()=>{
        const test=items.find(x=>x.id===button.dataset.opAction);
        operationalForm('Registrar regreso',common('regreso',test.km_inicial)+
          operationalField('Estado de regreso','estado','text','required maxlength="240"')+
          operationalField('Incidencias','incidencias')+operationalField('Opinión del cliente','opinion')+
          operationalSelect('Interés','interes',['Bajo','Medio','Alto'].map(x=>operationalOption(x,x)).join(''))+
          operationalField('Siguiente acción','siguiente_accion','text','required maxlength="240"'),
          async data=>operationalWrite(base+'/'+test.id,'PATCH',await payload(data)),()=>renderPruebasManejo(viewport));
      });
    }catch(error){viewport.innerHTML=renderErrorState(error.message,'AuraEmployee.reload()');}
  }

  async function renderShowroom(viewport) {
    try {
      const vehicles = await api('/api/empleado/showroom');
      let selected = vehicles[0] || null;
      let activePhotoIdx = 0;
      let isFullscreen = false;

      const renderView = () => {
        if (!selected) {
          viewport.innerHTML = renderEmptyState('Sin vehículos en exhibición', 'No hay unidades publicadas disponibles para presentar.');
          return;
        }
        const gallery = selected.gallery && selected.gallery.length ? selected.gallery : [selected.image];
        const mainPhoto = gallery[activePhotoIdx] || gallery[0] || selected.image;
        const down = Math.round(selected.priceNumeric * 0.2 * 100) / 100;

        const stageHtml = `
          <div class="${isFullscreen ? 'fixed inset-0 z-[90] bg-[#070709] text-[#F4F5F7] overflow-y-auto p-5 sm:p-8' : 'space-y-4'}">
            <div class="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--emp-border)]">
              <div>
                <span class="font-mono-emp text-[10px] uppercase tracking-[0.2em] text-[var(--emp-accent-ink)] font-semibold">AURA DIGITAL SHOWROOM · MODO PRESENTACIÓN</span>
                <h2 class="font-display-emp font-bold text-xl sm:text-2xl tracking-tight">${esc(selected.title)}</h2>
              </div>
              <div class="flex items-center gap-2">
                <select id="showroom-veh-sel" aria-label="Vehículo en exhibición" class="emp-select w-64 text-xs">
                  ${vehicles.map((v) => `<option value="${esc(v.id)}" ${v.id === selected.id ? 'selected' : ''}>${esc(v.title)} · ${formatRd(v.priceNumeric)}</option>`).join('')}
                </select>
                <button type="button" id="showroom-fs-btn" class="emp-btn emp-btn-primary text-xs">
                  ${isFullscreen ? 'Salir de pantalla completa (ESC)' : 'Pantalla completa'}
                </button>
              </div>
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2">
              <div class="lg:col-span-7 space-y-3">
                <div class="aspect-[16/10] rounded-lg overflow-hidden bg-black border border-[var(--emp-border)]">
                  <img src="${esc(mainPhoto)}" alt="${esc(selected.title)}" class="w-full h-full object-cover">
                </div>
                <div class="flex gap-2 overflow-x-auto pb-1">
                  ${gallery.map((g, idx) => `
                    <button type="button" aria-label="Ver fotografía ${idx + 1}" data-sr-img="${idx}" class="w-20 h-14 rounded overflow-hidden border-2 shrink-0 ${idx === activePhotoIdx ? 'border-[#DA291C]' : 'border-transparent opacity-70 hover:opacity-100'}">
                      <img src="${esc(g)}" alt="" class="w-full h-full object-cover">
                    </button>
                  `).join('')}
                </div>
                ${(selected.audios?.length || selected.videos?.length) ? `
                  <div class="emp-card p-3.5 space-y-2.5">
                    <span class="font-mono-emp text-[10px] uppercase tracking-wider text-[var(--emp-text-muted)]">Multimedia Oficial de Unidad</span>
                    ${(selected.audios || []).map((aud) => `
                      <div class="flex items-center justify-between gap-3 text-xs">
                        <span>${esc(aud.title)}</span>
                        <audio controls src="${esc(aud.url)}" class="h-8"></audio>
                      </div>
                    `).join('')}
                    ${(selected.videos || []).map((vid) => `
                      <div class="space-y-1 text-xs">
                        <span>${esc(vid.title)}</span>
                        <video controls muted playsinline src="${esc(vid.url)}" class="w-full max-h-56 rounded bg-black"></video>
                      </div>
                    `).join('')}
                  </div>
                ` : ''}
              </div>

              <div class="lg:col-span-5 space-y-4">
                <div class="emp-card p-5 space-y-4">
                  <div class="flex items-center justify-between">
                    <span class="emp-tag">${esc(selected.category)} · ${esc(selected.year)}</span>
                    <span class="font-mono-emp text-xs text-[var(--emp-text-muted)]">${esc(selected.location)}</span>
                  </div>
                  <div>
                    <div class="text-xs text-[var(--emp-text-muted)]">Precio de exhibición</div>
                    <div class="font-display-emp font-bold text-3xl tabular-nums mt-0.5">${formatRd(selected.priceNumeric)}</div>
                    <button type="button" data-showroom-quote class="emp-btn mt-2">Consultar cuota a 60 meses</button>
                    <p class="text-xs mt-1" role="status" data-showroom-result>Referencia con 20% de inicial.</p>
                  </div>
                  <dl class="grid grid-cols-2 gap-2.5 text-xs pt-3 border-t border-[var(--emp-border)]">
                    <div class="emp-card-subtle p-2.5"><dt class="text-[10px] text-[var(--emp-text-muted)]">Motor</dt><dd class="font-medium mt-0.5">${esc(selected.power || '—')}</dd></div>
                    <div class="emp-card-subtle p-2.5"><dt class="text-[10px] text-[var(--emp-text-muted)]">Transmisión</dt><dd class="font-medium mt-0.5">${esc(selected.transmission || '—')}</dd></div>
                    <div class="emp-card-subtle p-2.5"><dt class="text-[10px] text-[var(--emp-text-muted)]">Tracción</dt><dd class="font-medium mt-0.5">${esc(selected.traction || '—')}</dd></div>
                    <div class="emp-card-subtle p-2.5"><dt class="text-[10px] text-[var(--emp-text-muted)]">Recorrido</dt><dd class="font-medium mt-0.5">${esc(selected.mileageText || '0 km')}</dd></div>
                  </dl>
                  <p class="text-xs text-[var(--emp-text-sec)] leading-relaxed">${esc(selected.description)}</p>
                  ${selected.inspectionCertified ? `
                    <div class="p-2.5 rounded border border-[#22C55E]/40 bg-[#22C55E]/10 text-xs text-[#22C55E] font-medium">
                      ✓ Certificado Aura 150 Puntos (${esc(selected.inspectionScore)}/150)
                    </div>
                  ` : ''}
                </div>
                ${selected.hasPromotion?`<div class="emp-card p-4 space-y-2">
                  <h3 class="font-semibold text-sm">${esc(selected.promotionName)}</h3>
                  <p class="text-xs">${esc(selected.promotionConditions||'')}</p>
                </div>`:''}
              </div>
            </div>
          </div>
        `;
        viewport.innerHTML = stageHtml;
        const quoteButton=viewport.querySelector('[data-showroom-quote]');
        quoteButton.onclick=async()=>{
          const result=viewport.querySelector('[data-showroom-result]');
          quoteButton.disabled=true;
          try{
            const quote=await operationalWrite('/api/empleado/showroom/'+encodeURIComponent(selected.id)+'/financiamiento','POST',{entrada:down,meses:60});
            result.textContent=formatRd(quote.cuota_mensual_rd)+'/mes · '+quote.tasa_anual_aplicada+'% anual';
          }catch(error){result.textContent=error.message;}
          finally{quoteButton.disabled=false;}
        };

        viewport.querySelector('#showroom-veh-sel')?.addEventListener('change', (e) => {
          selected = vehicles.find((v) => v.id === e.target.value) || selected;
          activePhotoIdx = 0;
          renderView();
        });
        viewport.querySelector('#showroom-fs-btn')?.addEventListener('click', () => {
          isFullscreen = !isFullscreen;
          renderView();
        });
        viewport.querySelectorAll('[data-sr-img]').forEach((b) => {
          b.addEventListener('click', () => {
            activePhotoIdx = Number(b.getAttribute('data-sr-img')) || 0;
            renderView();
          });
        });
      };

      renderView();
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, 'AuraEmployee.reload()');
    }
  }

  /* =========================================================================
     6. RADAR DE REACTIVACIÓN DE CLIENTES INACTIVOS
     ========================================================================= */

  async function renderReactivacion(viewport) {
    try{
      const base='/api/empleado/reactivacion';
      const {items,historial}=await api(base);
      viewport.innerHTML=operationalCard('Radar de reactivación',`
        ${operationalRows(['Cliente','Motivo','Fecha','Acción'],items.map((x,i)=>[
          esc(x.nombre),esc(x.detalle),esc(formatDateTime(x.evento)),actionButton(i,'Registrar seguimiento')
        ]))}
        <h3 class="font-semibold">Historial de seguimiento</h3>
        ${operationalRows(['Cliente','Acción','Resultado'],historial.map(x=>[esc(x.cliente),esc(x.accion),esc(x.resultado)]))}`);
      viewport.querySelectorAll('[data-op-action]').forEach(button=>button.onclick=()=>{
        const item=items[Number(button.dataset.opAction)];
        operationalForm('Seguimiento de '+item.nombre,
          operationalSelect('Acción','accion',['Contactado','Programado','Propuesta preparada','Descartado'].map(x=>operationalOption(x,x)).join(''))+
          operationalField('Fecha (para seguimiento programado)','fecha','datetime-local')+
          operationalField('Resultado','resultado','text','required maxlength="2000"'),
          data=>{
            const values=Object.fromEntries(data);
            if(values.accion==='Programado'&&!values.fecha)throw new Error('Selecciona la fecha del seguimiento.');
            if(values.fecha)values.fecha=new Date(values.fecha).toISOString();
            return operationalWrite(base,'POST',{...values,cliente:item.cliente,motivo:item.motivo,evidencia:item.evidencia});
          },()=>renderReactivacion(viewport));
      });
    }catch(error){viewport.innerHTML=renderErrorState(error.message,'AuraEmployee.reload()');}
  }

  async function renderTransferencias(viewport) {
    try{
      const base='/api/empleado/transferencias';
      const [{items},{clientes,asesores}]=await Promise.all([api(base),api(base+'/opciones')]);
      const own=ns.state.user.id;
      const destinations=asesores.filter(a=>a.id!==own);
      viewport.innerHTML=operationalCard('Transferencias de expedientes',`
        <div class="flex justify-end"><button type="button" class="emp-btn emp-btn-primary" data-transfer-new ${clientes.length&&destinations.length?'':'disabled'}>Solicitar transferencia</button></div>
        ${clientes.length&&destinations.length?'':'<p class="text-xs">Se necesita un expediente asignado y otro asesor activo.</p>'}
        ${operationalRows(['Cliente','Origen','Destino','Estado','Operaciones'],items.map(x=>[
          esc(x.cliente),esc(x.origen),esc(x.destino),esc(x.estado),esc(x.operaciones)
        ]))}`);
      viewport.querySelector('[data-transfer-new]').onclick=()=>{
        let operations=[], loaded=false, request=0;
        operationalForm('Solicitar transferencia',
          operationalSelect('Cliente','cliente_id','<option value="">Seleccionar cliente…</option>'+clientes.map(c=>operationalOption(c.id,c.nombre)).join(''))+
          operationalSelect('Asesor de destino','destino_id',destinations.map(c=>operationalOption(c.id,c.nombre)).join(''))+
          operationalField('Motivo','motivo','text','required maxlength="500"')+
          operationalField('Resumen del expediente','resumen','text','required maxlength="2000"')+operationalField('Tareas pendientes','tareas')+
          '<fieldset class="space-y-2"><legend>Operaciones a transferir</legend><div data-transfer-ops class="space-y-2" aria-live="polite">Selecciona un cliente.</div></fieldset>',
          data=>{
            if(!loaded)throw new Error('Espera a que se carguen las operaciones.');
            return operationalWrite(base,'POST',{...Object.fromEntries(data),operaciones:data.getAll('operaciones').map(index=>operations[Number(index)])});
          },()=>renderTransferencias(viewport));
        const form=document.getElementById('emp-operation'),container=form.querySelector('[data-transfer-ops]');
        form.elements.cliente_id.onchange=async event=>{
          const ticket=++request;
          operations=[];loaded=false;
          const id=event.target.value;
          if(!id){container.textContent='Selecciona un cliente.';return;}
          container.textContent='Consultando operaciones…';
          try{
            const items=await api(base+'/operaciones/'+encodeURIComponent(id));
            if(ticket!==request)return;
            operations=items;loaded=true;
            container.innerHTML=items.map((item,i)=>`<label class="flex gap-2"><input name="operaciones" type="checkbox" value="${i}">${esc(item.tipo)} · ${esc(item.nombre)}</label>`).join('')||'Este expediente no tiene operaciones transferibles.';
          }catch(error){if(ticket===request)container.textContent=error.message;}
        };
      };
    }catch(error){viewport.innerHTML=renderErrorState(error.message,'AuraEmployee.reload()');}
  }


  async function renderConocimiento(viewport, filters={}) {
    try{
      const base='/api/empleado/conocimiento';
      const {items,categorias,next}=await api(base+'?'+new URLSearchParams(filters));
      viewport.innerHTML=operationalCard('Base de conocimiento',`
        <form data-kb-search class="flex flex-wrap gap-2 items-end text-xs">
          ${operationalField('Buscar','q','search',`maxlength="100" value="${esc(filters.q||'')}"`)}
          <label>Categoría<select name="categoria" class="emp-select block"><option value="">Todas</option>${categorias.map(c=>`<option value="${esc(c.id)}" ${String(c.id)===filters.categoria?'selected':''}>${esc(c.nombre)}</option>`).join('')}</select></label>
          <label class="flex gap-2"><input type="checkbox" name="favoritos" value="true" ${filters.favoritos==='true'?'checked':''}> Solo favoritos</label>
          <button type="submit" class="emp-btn">Consultar</button>
        </form>
        ${operationalRows(['Artículo','Categoría','Versión','Acción'],items.map(x=>[
          esc(x.titulo),esc(x.categoria),esc(x.version),actionButton(x.id,'Leer')
        ]))}
        <div class="flex gap-2">${Number(filters.offset)>0?'<button type="button" class="emp-btn" data-kb-page="-50">Anterior</button>':''}
          ${next?'<button type="button" class="emp-btn" data-kb-page="50">Siguiente</button>':''}</div>`);
      viewport.querySelector('[data-kb-search]').onsubmit=event=>{
        event.preventDefault();void renderConocimiento(viewport,Object.fromEntries(new FormData(event.currentTarget)));
      };
      viewport.querySelectorAll('[data-kb-page]').forEach(button=>button.onclick=()=>{
        void renderConocimiento(viewport,{...filters,offset:Number(filters.offset||0)+Number(button.dataset.kbPage)});
      });
      viewport.querySelectorAll('[data-op-action]').forEach(button=>button.onclick=async()=>{
        try{
          const path=base+'/'+encodeURIComponent(button.dataset.opAction);
          const article=await api(path);
          operationalForm(article.titulo,`
            <p class="whitespace-pre-wrap break-words text-sm">${esc(article.cuerpo)}</p>
            ${article.fuente?`<p class="text-xs">Fuente · ${esc(article.fuente)}</p>`:''}
            ${article.documento_nombre?`<a class="emp-btn" href="${path}/documento/${encodeURIComponent(article.version)}">Descargar PDF</a>`:''}
            <label class="flex items-center gap-2"><input type="checkbox" name="favorito" ${article.favorito?'checked':''}> Guardar como favorito</label>`,
            data=>operationalWrite(path+'/favorito','PUT',{favorito:data.has('favorito')}),()=>renderConocimiento(viewport,filters));
        }catch(error){ns.toast(error.message,'error');}
      });
    }catch(error){viewport.innerHTML=renderErrorState(error.message,'AuraEmployee.reload()');}
  }

  async function renderComparaciones(viewport) {
    let tab = 'comparisons';
    const load = async () => {
      try {
        const [compRes, waitRes, cliRes, vehRes, waitOptions] = await Promise.all([
          api('/api/comparaciones-comerciales'),
          api('/api/lista-espera'),
          api('/api/empleado/clients').catch(() => ({ clients: [] })),
          api('/api/empleado/vehicles'),
          api('/api/lista-espera/opciones')
        ]);
        const comparisons = compRes.items.map(c => ({
          code:'CMP-'+c.id.slice(0,8), createdAt:c.creada_en, title:c.titulo, clientName:c.cliente,
          sharedWithClient:Boolean(c.publicada_en), vehicles:(c.detalles||[]).map(d=>({
            title:d.titulo,priceNumeric:d.precio_rd,recommendation:d.recomendacion
          }))
        }));
        const waitlist = waitRes.items.map(w => ({
          code:'ESP-'+w.id.slice(0,8), clientName:w.cliente, model:w.modelo,minYear:w.anio_preferido,
          maxBudgetRd:w.presupuesto_rd,preferredLocation:waitOptions.sedes.find(s=>s.id===w.sede_id)?.nombre || 'Sin sede',status:w.estado
        }));
        const clients = cliRes.clients || [];
        const vehicles = vehRes.vehicles.filter(v => v.status==='Disponible' && v.published);

        viewport.innerHTML = `
          <section class="emp-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center p-0.5 rounded-md border border-[var(--emp-border)] bg-[var(--emp-surface-2)] text-xs">
              <button type="button" data-cl-tab="comparisons" class="px-3 py-1.5 rounded ${tab === 'comparisons' ? 'bg-[var(--emp-surface)] font-semibold border border-[var(--emp-border)]' : 'text-[var(--emp-text-muted)]'}">Comparaciones Personalizadas (${comparisons.length})</button>
              <button type="button" data-cl-tab="waitlist" class="px-3 py-1.5 rounded ${tab === 'waitlist' ? 'bg-[var(--emp-surface)] font-semibold border border-[var(--emp-border)]' : 'text-[var(--emp-text-muted)]'}">Lista de Espera (${waitlist.length})</button>
            </div>
            ${tab === 'comparisons'
              ? `<button type="button" id="emp-comp-new-btn" class="emp-btn emp-btn-primary">+ Crear comparativa (2-3 unidades)</button>`
              : `<button type="button" id="emp-wait-new-btn" class="emp-btn emp-btn-primary">+ Registrar en lista de espera</button>`}
          </section>

          ${tab === 'comparisons' ? (
            comparisons.length ? `
              <div class="space-y-3">
                ${comparisons.map((c) => `
                  <article class="emp-card p-4 space-y-3">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span class="font-mono-emp text-[11px] text-[var(--emp-text-muted)]">${esc(c.code)} · ${formatDate(c.createdAt)}</span>
                        <h3 class="font-display-emp font-semibold text-base">${esc(c.title)}</h3>
                        <p class="text-xs text-[var(--emp-text-muted)]">Para: <strong class="text-[var(--emp-text)]">${esc(c.clientName)}</strong> ${c.sharedWithClient ? '· Compartida con Mi Aura' : ''}</p>
                      </div>
                    </div>
                    <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                      ${(c.vehicles || []).map((v) => `
                        <div class="emp-card-subtle p-3 space-y-1.5 text-xs">
                          <div class="font-semibold">${esc(v.title)}</div>
                          <div class="font-mono-emp text-sm font-bold">${formatRd(v.priceNumeric)}</div>
                          <div class="text-[11px] text-[var(--emp-text-muted)]">${esc(v.recommendation)}</div>
                        </div>
                      `).join('')}
                    </div>
                  </article>
                `).join('')}
              </div>
            ` : renderEmptyState('Sin comparativas creadas', 'Prepare una comparativa alineada de 2 o 3 unidades para enviarla al portal Mi Aura del cliente.')
          ) : (
            waitlist.length ? `
              <div class="emp-table-wrap">
                <table class="emp-table">
                  <thead>
                    <tr>
                      <th>Código</th>
                      <th>Cliente</th>
                      <th>Vehículo buscado</th>
                      <th>Año mín.</th>
                      <th>Presupuesto máx.</th>
                      <th>Sede</th>
                      <th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${waitlist.map((w) => `
                      <tr>
                        <td class="font-mono-emp text-xs font-semibold">${esc(w.code)}</td>
                        <td class="text-xs font-medium">${esc(w.clientName)}</td>
                        <td class="text-xs font-medium">${esc(w.brand)} ${esc(w.model)}</td>
                        <td class="font-mono-emp text-xs">${w.minYear || '—'}</td>
                        <td class="font-mono-emp text-xs tabular-nums">${w.maxBudgetRd ? formatRd(w.maxBudgetRd) : 'Flexible'}</td>
                        <td class="text-xs text-[var(--emp-text-muted)]">${esc(w.preferredLocation)}</td>
                        <td>${statusTag(w.status)}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : renderEmptyState('Lista de espera vacía', 'Registre aquí pedidos especiales de clientes cuando no haya stock exacto.')
          )}
        `;

        viewport.querySelectorAll('[data-cl-tab]').forEach((b) => {
          b.addEventListener('click', () => {
            tab = b.getAttribute('data-cl-tab');
            load();
          });
        });

        viewport.querySelector('#emp-comp-new-btn')?.addEventListener('click', () => {
          ns.openModal('Comparador Comercial', 'Crear Comparativa para Cliente', `
            <form id="emp-comp-form" class="space-y-3.5 text-xs">
              <div id="emp-comp-err" class="hidden p-2.5 rounded border border-[#DA291C]/40 bg-[#DA291C]/10 text-[#DA291C]"></div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div class="space-y-1">
                  <label class="font-medium block">Cliente destino</label>
                  <select name="clientId" class="emp-select" required>
                    <option value="">Seleccionar cliente…</option>
                    ${clients.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
                  </select>
                </div>
                <div class="space-y-1">
                  <label class="font-medium block">Título de comparativa</label>
                  <input name="title" maxlength="120" required placeholder="Ej. Opciones SUV Ejecutivas" class="emp-input">
                </div>
              </div>
              <div class="space-y-1">
                <label class="font-medium block">Seleccione 2 o 3 vehículos *</label>
                <div class="max-h-48 overflow-y-auto emp-card-subtle p-2.5 space-y-1.5">
                  ${vehicles.map((v) => `
                    <label class="flex items-center justify-between gap-2">
                      <span class="flex items-center gap-2"><input type="checkbox" name="vids" value="${esc(v.id)}" class="accent-[#DA291C]"><span>${esc(v.title)}</span></span>
                      <span class="font-mono-emp text-[11px] text-[var(--emp-text-muted)]">${formatRd(v.priceNumeric)}</span>
                    </label>
                    <input name="recomendacion-${esc(v.id)}" class="emp-input w-full" maxlength="1000" aria-label="Motivo para recomendar ${esc(v.title)}" placeholder="Motivo de recomendación">
                  `).join('')}
                </div>
              </div>
              <label class="flex items-center gap-2"><input type="checkbox" name="sharedWithClient" checked class="accent-[#DA291C]"><span>Publicar comparativa en portal Mi Aura del cliente</span></label>
              <div class="flex justify-end gap-2 pt-2 border-t border-[var(--emp-border)]">
                <button type="button" onclick="AuraEmployee.closeModal()" class="emp-btn">Cancelar</button>
                <button type="submit" class="emp-btn emp-btn-primary">Guardar comparativa</button>
              </div>
            </form>
          `);
          document.getElementById('emp-comp-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const form = e.target;
            const vehicleIds = Array.from(form.querySelectorAll('input[name="vids"]:checked')).map((c) => c.value);
            const fd = new FormData(form);
            try {
              if(vehicleIds.length<2||vehicleIds.length>3)throw new Error('Selecciona dos o tres unidades.');
              await withLock('emp-comparison-save', () => api('/api/comparaciones-comerciales', {
                method: 'POST',
                body: JSON.stringify({
                  cliente:fd.get('clientId'),titulo:fd.get('title'),publicar:fd.get('sharedWithClient')==='on',
                  detalles:vehicleIds.map(vehiculo=>({vehiculo,recomendacion:fd.get('recomendacion-'+vehiculo)}))
                })
              }));
              ns.closeModal();
              ns.toast('Comparativa creada.');
              load();
            } catch (err) {
              const box = document.getElementById('emp-comp-err');
              if (box) { box.textContent = err.message; box.classList.remove('hidden'); }
            }
          });
        });

        viewport.querySelector('#emp-wait-new-btn')?.addEventListener('click', () => {
          ns.openModal('Demanda Específica', 'Registrar en Lista de Espera', `
            <form id="emp-wait-form" class="space-y-3 text-xs">
              <div id="emp-wait-err" class="hidden p-2.5 rounded border border-[#DA291C]/40 bg-[#DA291C]/10 text-[#DA291C]"></div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div class="space-y-1 sm:col-span-2">
                  <label class="font-medium block">Cliente *</label>
                  <select name="clientId" required class="emp-select">
                    <option value="">Seleccionar cliente...</option>
                    ${clients.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
                  </select>
                </div>
                <label class="block sm:col-span-2">Modelo registrado
                  <select name="modelo_id" required class="emp-select block w-full mt-1">
                    <option value="">Seleccionar modelo…</option>
                    ${waitOptions.modelos.map(m=>`<option value="${esc(m.id)}">${esc(m.nombre)}</option>`).join('')}
                  </select>
                </label>
                <div class="space-y-1"><label class="font-medium block">Año mínimo</label><input name="minYear" type="number" min="2015" max="2027" value="2023" class="emp-input font-mono-emp"></div>
                <div class="space-y-1"><label class="font-medium block">Presupuesto máx. RD$</label><input name="maxBudgetRd" type="number" min="0" step="1" class="emp-input font-mono-emp"></div>
              </div>
              <div class="space-y-1"><label class="font-medium block">Notas</label><textarea name="notes" rows="2" class="emp-textarea"></textarea></div>
              <div class="flex justify-end gap-2 pt-2 border-t border-[var(--emp-border)]">
                <button type="button" onclick="AuraEmployee.closeModal()" class="emp-btn">Cancelar</button>
                <button type="submit" class="emp-btn emp-btn-primary">Registrar solicitud</button>
              </div>
            </form>
          `);
          document.getElementById('emp-wait-form')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            try {
              const b=Object.fromEntries(new FormData(e.target));
              await withLock('emp-wait-save', () => api('/api/lista-espera/registrar', {
                method:'POST',
                body:JSON.stringify({cliente_id:b.clientId,modelo_id:b.modelo_id,anio_preferido:b.minYear,
                  presupuesto_rd:b.maxBudgetRd,observaciones:b.notes})
              }));
              ns.closeModal();
              ns.toast('Cliente añadido a lista de espera.');
              load();
            } catch (err) {
              const box = document.getElementById('emp-wait-err');
              if (box) { box.textContent = err.message; box.classList.remove('hidden'); }
            }
          });
        });
      } catch (err) {
        viewport.innerHTML = renderErrorState(err.message, 'AuraEmployee.reload()');
      }
    };
    await load();
  }

  /* =========================================================================
     10. COTIZACIONES FORMALES & MENSAJERÍA MI AURA
     ========================================================================= */

  function quoteMoney(value, currency = 'RD') {
    return new Intl.NumberFormat('es-DO', { style: 'currency', currency: currency === 'USD' ? 'USD' : 'DOP' }).format(Number(value) || 0);
  }

  function quoteButton(label, action, primary = false) {
    return `<button type="button" class="emp-btn ${primary ? 'emp-btn-primary' : ''}" data-quote-action="${action}">${label}</button>`;
  }

  async function openQuoteEditor(record, reload, revision = false) {
    const [options, current, approvals] = await Promise.all([
      api('/api/cotizaciones/opciones'),
      record ? api('/api/cotizaciones/' + encodeURIComponent(record.id)) : null,
      record && !revision ? api('/api/autorizaciones') : []
    ]);
    const draft = current?.estado_actual === 'Borrador' && !revision;
    const editable = !current || draft || revision;
    const existing = current?.datos || {};
    const lockedTerms = Boolean(draft && (record.opportunityId || current.autorizacion_id));
    const available = approvals.filter(a => a.estado_actual === 'Aprobada' && !a.aplicada &&
      (a.cotizacion_id === current?.id || (record?.opportunityId && a.oportunidad_id === record.opportunityId)));
    const actions = current && !revision ? [
      draft && quoteButton('Emitir cotización', 'emitir', true),
      current.estado_actual === 'Emitida' && quoteButton('Enviar al cliente', 'enviar', true),
      current.estado_actual === 'Aceptada' && ns.state.user.permissions.includes('reservations:write') && quoteButton('Crear reserva', 'reservar'),
      ['Borrador','Emitida','Enviada','Aceptada'].includes(current.estado_actual) && quoteButton('Cancelar cotización', 'cancelar'),
      ['Emitida','Enviada','Rechazada','Cancelada','Vencida'].includes(current.estado_actual) &&
        !current.venta_id && !current.reserva_id && quoteButton('Crear revisión', 'revision')
    ].filter(Boolean).join('') : '';
    const option = (value, label, selected) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`;
    ns.openModal('Cotizaciones', revision ? 'Crear revisión' : current ? 'COT-' + current.numero : 'Nueva cotización', `
      <p id="emp-qt-err" role="alert" class="hidden text-sm text-[#DA291C]"></p>
      ${current ? `<dl class="grid grid-cols-2 sm:grid-cols-4 gap-3 border-b border-[var(--emp-border)] pb-4 text-xs">
        <div><dt>Estado</dt><dd class="font-semibold">${esc(current.estado_actual)}</dd></div>
        <div><dt>Precio</dt><dd class="font-mono-emp tabular-nums">${quoteMoney(existing.precio, existing.moneda)}</dd></div>
        <div><dt>Descuento</dt><dd class="font-mono-emp tabular-nums">${quoteMoney(existing.descuento, existing.moneda)}</dd></div>
        <div><dt>Total</dt><dd class="font-mono-emp font-semibold tabular-nums">${quoteMoney(existing.total, existing.moneda)}</dd></div>
        ${existing.impuestos ? `<div><dt>Impuestos</dt><dd>${quoteMoney(existing.impuestos, existing.moneda)}</dd></div>` : ''}
        ${existing.promocion ? `<div class="col-span-2"><dt>Promoción aplicada</dt><dd>${esc(existing.promocion.nombre)}</dd></div>` : ''}
        ${existing.rewards ? `<div class="col-span-2"><dt>Aura Rewards</dt><dd>${esc(existing.rewards.name)} · −${quoteMoney(existing.rewards.discountRd, 'RD')}</dd>
          ${existing.rewards.conditions ? `<dd>${esc(existing.rewards.conditions)}</dd>` : ''}</div>` : ''}
        ${existing.condicionAutorizada ? `<div class="col-span-2"><dt>Condición autorizada</dt><dd>${esc(existing.condicionAutorizada.tipo)}</dd></div>` : ''}
      </dl>` : ''}
      ${editable ? `<form id="emp-qt-form" class="space-y-4 text-xs">
        <p class="aura-form-hint" id="emp-qt-help" role="status"></p>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label>Cliente<select name="cliente" class="emp-select block w-full mt-1" required ${lockedTerms || revision ? 'disabled' : ''}>
            <option value="">Seleccionar cliente…</option>
            ${options.clientes.map(c => option(c.id,c.nombre,current?.cliente_id)).join('')}
          </select></label>
          <label>Vehículo<select name="vehiculo" class="emp-select block w-full mt-1" required ${lockedTerms || revision ? 'disabled' : ''}>
            <option value="">Seleccionar unidad…</option>
            ${options.vehiculos.map(v => option(v.id,v.nombre,current?.vehiculo_id)).join('')}
          </select></label>
          ${!draft ? `<label>Oportunidad<select name="oportunidad" class="emp-select block w-full mt-1" ${revision ? 'disabled' : ''}><option value="">Sin oportunidad</option></select></label>`
            : record.opportunityCode ? `<div>Oportunidad <strong class="block mt-1">OP-${esc(record.opportunityCode)}</strong></div>` : ''}
          <label>Moneda<select name="moneda" class="emp-select block w-full mt-1" ${lockedTerms || revision ? 'disabled' : ''}>${options.monedas.map(m => option(m.codigo,m.codigo,existing.moneda || 'RD')).join('')}</select></label>
          <label>Aura Rewards<select name="rewardChoice" class="emp-select block w-full mt-1"></select></label>
        </div>
        <label class="block">Condiciones comerciales<textarea name="condiciones" rows="3" maxlength="2000" class="emp-textarea block w-full mt-1">${esc(existing.condiciones || '')}</textarea></label>
        <div class="flex flex-wrap gap-2">
          <button type="submit" value="draft" class="emp-btn emp-btn-primary">${draft ? 'Guardar cambios' : 'Guardar borrador'}</button>
          ${!current ? '<button type="submit" id="emp-qt-direct" value="direct" class="emp-btn">Emitir directamente</button>' : ''}
        </div>
      </form>` : ''}
      ${draft && !current.autorizacion_id ? `<section class="border-t border-[var(--emp-border)] pt-3 space-y-3">
        <h3 class="font-semibold">Autorización comercial</h3>
        ${available.length ? `<form id="emp-qt-apply" class="flex flex-wrap gap-2">
          <label class="grow">Autorización aprobada<select name="autorizacion" class="emp-select block w-full mt-1" required>
            ${available.map(a => option(a.id,'AC-'+a.numero+' · '+a.tipo+' · '+(a.tipo==='Vigencia'?a.valor_solicitado+' días':quoteMoney(a.valor_solicitado)))).join('')}
          </select></label>
          <button type="submit" class="emp-btn self-end">Aplicar</button>
        </form>` : '<p class="text-xs">Las autorizaciones aprobadas para este borrador o su oportunidad aparecen aquí.</p>'}
        ${existing.moneda === 'RD' && ns.state.user.permissions.includes('autorizaciones:solicitar') ? `<details>
          <summary class="cursor-pointer py-2 text-xs font-semibold">Solicitar autorización</summary>
          <form id="emp-qt-request" class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label>Tipo<select name="tipo" class="emp-select block w-full mt-1">${['Descuento','Precio','Accesorio','Bonificación','Reserva','Vigencia'].map(type => option(type,type)).join('')}</select></label>
            <label>Importe RD$ o días de vigencia<input type="number" name="valor_solicitado" min="0" step="0.01" class="emp-input block w-full mt-1" required></label>
            <label>Descripción del accesorio<input name="detalle_condicion" maxlength="120" class="emp-input block w-full mt-1"></label>
            <label>Justificación<input name="justificacion" maxlength="2000" class="emp-input block w-full mt-1" required></label>
            <button type="submit" class="emp-btn sm:col-span-2 justify-self-start">Enviar a revisión</button>
          </form>
        </details>` : ''}
      </section>` : ''}
      ${current && !revision ? `<div class="flex flex-wrap gap-2 border-t border-[var(--emp-border)] pt-3">
        <a class="emp-btn" target="_blank" rel="noopener" href="/api/cotizaciones/${encodeURIComponent(current.id)}/pdf">Ver PDF</a>
        ${actions}
      </div>` : ''}
    `);

    const modal = document.getElementById('emp-modal-body');
    const form = modal.querySelector('#emp-qt-form');
    const path = current ? '/api/cotizaciones/' + encodeURIComponent(current.id) : '/api/cotizaciones';
    const write = (url, body, method = 'POST') => api(url, { method, body: JSON.stringify(body) });
    let saving = false;
    const run = async (fn, next) => {
      if (saving) return;
      saving = true;
      const buttons = [...modal.querySelectorAll('button:not(:disabled)')];
      buttons.forEach(b => { b.disabled = true; });
      const error = modal.querySelector('#emp-qt-err');
      error.classList.add('hidden');
      modal.setAttribute('aria-busy', 'true');
      try {
        const result = await fn();
        await next(result);
      } catch (err) {
        error.textContent = AuraForms.errorText(err);
        error.classList.remove('hidden');
      } finally {
        modal.removeAttribute('aria-busy');
        buttons.forEach(b => { b.disabled = false; });
        saving = false;
      }
    };
    const reopen = async id => {
      const quotes = await reload();
      await openQuoteEditor(quotes?.find(quote => quote.id === id) || { ...record, id }, reload);
    };

    if (form) {
      const opportunity = form.elements.oportunidad;
      const reward = form.elements.rewardChoice;
      const refreshRewards = selected => {
        const matches = (options.rewards || []).filter(r => r.customer_id === form.elements.cliente.value &&
          r.vehicle_id === form.elements.vehiculo.value && (!r.quote_id || !revision && r.quote_id === current?.id));
        reward.innerHTML = option('', 'Beneficio de nivel si aplica', selected) + option('none', 'Sin beneficio', selected) +
          matches.map(r => option(r.id, r.name, selected)).join('');
        if (selected && selected !== 'none' && !matches.some(r => r.id === selected)) reward.value = 'none';
      };
      const refreshOptions = () => {
        if (!opportunity || revision) return;
        const selected = opportunity.value;
        opportunity.innerHTML = '<option value="">Sin oportunidad</option>' + options.oportunidades
          .filter(o => !o.cotizacion_id && o.cliente_id === form.elements.cliente.value && o.vehiculo_id === form.elements.vehiculo.value)
          .map(o => option(o.id, 'OP-' + o.codigo, selected)).join('');
        modal.querySelector('#emp-qt-direct')?.toggleAttribute('hidden', Boolean(opportunity.value || form.elements.moneda.value !== 'RD'));
      };
      refreshRewards(existing.rewardChoice || '');
      const help = form.querySelector('#emp-qt-help');
      const showMissing = () => {
        const missing = [];
        if (!form.elements.cliente.value && !current?.cliente_id) missing.push('un cliente');
        if (!form.elements.vehiculo.value && !current?.vehiculo_id) missing.push('un vehículo');
        help.textContent = missing.length ? 'Selecciona ' + missing.join(' y ') + ' para continuar.' : '';
        help.hidden = !missing.length;
      };
      form.addEventListener('change', event => {
        if (event.target !== reward) refreshRewards(reward.value);
        refreshOptions();
        showMissing();
      });
      refreshOptions();
      showMissing();
      form.addEventListener('submit', event => {
        event.preventDefault();
        const isDirect = event.submitter?.value === 'direct';
        const b = {
          cliente: form.elements.cliente.value || current?.cliente_id,
          vehiculo: form.elements.vehiculo.value || current?.vehiculo_id,
          moneda: form.elements.moneda.value,
          condiciones: form.elements.condiciones.value,
          rewardChoice: reward.value || null
        };
        if (draft) Object.assign(b, {
          precio: current.autorizacion_id && existing.condicionAutorizada?.tipo === 'Precio' ? existing.precio : null,
          dias: existing.dias, descuento: existing.descuento, entrada: existing.entrada,
          separacion: existing.separacion, meses: existing.meses, forma: existing.forma,
          observaciones: existing.observaciones, tasacion: current.tasacion_id, studio: current.studio_id,
          autorizacion: current.autorizacion_id,
          lineas: existing.conceptos.slice(0, existing.conceptos.length - (existing.studioOpciones || 0) - (existing.conceptosAutorizados || 0))
        });
        if (!draft && (opportunity?.value || revision && record.opportunityId)) b.oportunidad = opportunity?.value || record.opportunityId;
        if (revision) b.revision = current.id;
        if (isDirect && b.oportunidad) return;
        void run(() => write(isDirect ? '/api/cotizaciones/emision-directa' : draft ? path : '/api/cotizaciones', b, draft ? 'PUT' : 'POST'), async result => {
          ns.toast(isDirect ? 'Cotización emitida.' : 'Borrador guardado.');
          await reopen(result?.id || current.id);
        });
      });
    }
    modal.querySelector('#emp-qt-apply')?.addEventListener('submit', event => {
      event.preventDefault();
      void run(() => write(path + '/autorizacion', Object.fromEntries(new FormData(event.currentTarget))), () => reopen(current.id));
    });
    modal.querySelector('#emp-qt-request')?.addEventListener('submit', event => {
      event.preventDefault();
      const body = Object.fromEntries(new FormData(event.currentTarget));
      void run(() => write('/api/autorizaciones', { ...body, cotizacion_id: current.id, valor_original: 0 }), async () => {
        ns.toast('Autorización solicitada.');
        await reopen(current.id);
      });
    });
    modal.querySelectorAll('[data-quote-action]').forEach(button => button.addEventListener('click', () => {
      const action = button.dataset.quoteAction;
      if (action === 'revision') {
        void run(() => openQuoteEditor(record, reload, true), async () => {});
        return;
      }
      if (action === 'cancelar' && !window.confirm('¿Cancelar esta cotización?')) return;
      if (action === 'reservar' && !window.confirm('¿Reservar el vehículo durante 72 horas?')) return;
      void run(() => write(path + '/acciones', { accion: action }), () => reopen(current.id));
    }));
  }

  async function renderCotizaciones(viewport) {
    const claimRequested=ns.state.experienceOpen||new URLSearchParams(location.search).has('claim');
    ns.state.experienceOpen=false;
    let tab = claimRequested?'experience':'quotes';
    const load = async () => {
      try {
        const [qRes, mRes] = await Promise.all([
          api('/api/empleado/cotizaciones'),
          api('/api/empleado/mensajes')
        ]);
        const quotes = qRes.quotes;
        const convs = mRes.conversations;

        viewport.innerHTML = `
          <section class="emp-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center p-0.5 rounded-md border border-[var(--emp-border)] bg-[var(--emp-surface-2)] text-xs">
              <button type="button" data-qm-tab="quotes" class="px-3 py-1.5 rounded ${tab === 'quotes' ? 'bg-[var(--emp-surface)] font-semibold border border-[var(--emp-border)]' : 'text-[var(--emp-text-muted)]'}">Cotizaciones Formales (${quotes.length})</button>
              <button type="button" data-qm-tab="messages" class="px-3 py-1.5 rounded ${tab === 'messages' ? 'bg-[var(--emp-surface)] font-semibold border border-[var(--emp-border)]' : 'text-[var(--emp-text-muted)]'}">Mensajes Mi Aura (${convs.length})</button>
              ${hasPerm('atencion:gestionar')?`<button type="button" data-qm-tab="experience" class="px-3 py-1.5 rounded ${tab==='experience'?'font-semibold border border-[var(--emp-border)]':''}">Aura Experience</button>`:''}
            </div>
            ${tab === 'quotes' ? `<button type="button" id="emp-qt-new-btn" class="emp-btn emp-btn-primary">Nueva cotización</button>` : ''}
          </section>

          ${tab === 'experience' ? '<div data-emp-experience></div>' : tab === 'quotes' ? (
            quotes.length ? `
              <div class="emp-table-wrap" tabindex="0" role="region" aria-label="Tabla de cotizaciones">
                <table class="emp-table">
                  <thead>
                    <tr>
                      <th>Código</th>
                      <th>Cliente</th>
                      <th>Vehículo</th>
                      <th>Lista</th>
                      <th>Descuento</th>
                      <th>Total Final</th>
                      <th>Vigencia</th>
                      <th>Estado</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${quotes.map((q) => `
                      <tr>
                        <td class="font-mono-emp text-xs font-semibold">${esc(q.code)}</td>
                        <td class="text-xs font-medium">${esc(q.clientName)}</td>
                        <td class="text-xs max-w-[180px] truncate">${esc(q.vehicleTitle)}</td>
                        <td class="font-mono-emp text-xs tabular-nums">${quoteMoney(q.basePriceRd,q.moneda)}</td>
                        <td class="font-mono-emp text-xs text-[#DA291C] tabular-nums">-${quoteMoney(q.discountRd,q.moneda)}</td>
                        <td class="font-mono-emp text-xs font-bold tabular-nums">${quoteMoney(q.totalRd,q.moneda)}</td>
                        <td class="font-mono-emp text-xs text-[var(--emp-text-muted)]">${formatDate(q.validUntil)}</td>
                        <td>${statusTag(q.status === 'Aceptada' ? 'Confirmada' : 'En Seguimiento')} <span class="font-mono-emp text-[10px] block">${esc(q.status)}</span></td>
                        <td><button type="button" class="emp-btn" data-open-quote="${esc(q.id)}">Abrir ${esc(q.code)}</button></td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : renderEmptyState('Sin cotizaciones', 'Crea un borrador o emite una cotización desde este espacio.')
          ) : (
            convs.length ? `
              <div class="space-y-3">
                ${convs.map((c) => `
                  <div class="emp-card p-4 space-y-3">
                    <div class="flex items-center justify-between border-b border-[var(--emp-border)] pb-2">
                      <div>
                        <h3 class="font-display-emp font-semibold text-sm">${esc(c.subject || c.clientName)}</h3>
                        <span class="text-xs text-[var(--emp-text-muted)]">Cliente: ${esc(c.clientName)} · ${formatRelativeTime(c.updatedAt)}</span>
                      </div>
                    </div>
                    <div class="space-y-2 max-h-56 overflow-y-auto">
                      ${(c.messages || []).map((m) => `
                        <div class="p-2.5 rounded-md text-xs ${m.senderRole === 'CLIENTE_VIP' ? 'bg-[var(--emp-surface-2)]' : 'bg-[#DA291C]/10 border border-[#DA291C]/25'}">
                          <div class="flex justify-between text-[10.5px] text-[var(--emp-text-muted)] mb-0.5">
                            <strong>${esc(m.senderName)}</strong>
                            <span>${formatDateTime(m.createdAt)}</span>
                          </div>
                          <div>${esc(m.body)}</div>
                        </div>
                      `).join('')}
                    </div>
                    <form data-emp-msg-form="${esc(c.id)}" class="flex gap-2 pt-2 border-t border-[var(--emp-border)]">
                      <input name="message" required placeholder="Responder al cliente en Mi Aura..." class="emp-input flex-1">
                      <button type="submit" class="emp-btn emp-btn-primary">Enviar</button>
                    </form>
                  </div>
                `).join('')}
              </div>
            ` : renderEmptyState('Sin conversaciones activas', 'Cuando un cliente escriba desde el concierge de Mi Aura aparecerá aquí.')
          )}
        `;

        if(tab==='experience'){
          const panel=viewport.querySelector('[data-emp-experience]');
          window.AuraExperience.staff(panel,ns,false);
          const details=panel.querySelector('details');
          if(details)details.open=true;
        }
        viewport.querySelectorAll('[data-qm-tab]').forEach((b) => {
          b.addEventListener('click', () => { tab = b.getAttribute('data-qm-tab'); load(); });
        });

        viewport.querySelectorAll('[data-emp-msg-form]').forEach((form) => {
          form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const cid = form.getAttribute('data-emp-msg-form');
            const message = form.querySelector('input[name="message"]')?.value?.trim();
            if (!message) return;
            try {
              await api(`/api/empleado/mensajes/${encodeURIComponent(cid)}`, {
                method: 'POST',
                body: JSON.stringify({ message })
              });
              ns.toast('Mensaje enviado a Mi Aura.');
              load();
            } catch (err) {
              ns.toast(err.message, 'error');
            }
          });
        });

        const open = quote => openQuoteEditor(quote, load).catch(err => ns.toast(err.message, 'error'));
        viewport.querySelector('#emp-qt-new-btn')?.addEventListener('click', () => open(null));
        viewport.querySelectorAll('[data-open-quote]').forEach(button => button.addEventListener('click',
          () => open(quotes.find(q => q.id === button.dataset.openQuote))));
        return quotes;
      } catch (err) {
        viewport.innerHTML = renderErrorState(err.message, 'AuraEmployee.reload()');
      }
    };
    await load();
  }

  ns.modules = ns.modules || {};
  ns.modules.oportunidades = renderOportunidades;
  ns.modules.autorizaciones = renderAutorizaciones;
  ns.modules.asistencia = renderAsistencia;
  ns.modules.pruebasManejo = renderPruebasManejo;
  ns.modules.showroom = renderShowroom;
  ns.modules.reactivacion = renderReactivacion;
  ns.modules.transferencias = renderTransferencias;
  ns.modules.conocimiento = renderConocimiento;
  ns.modules.comparaciones = renderComparaciones;
  ns.modules.cotizaciones = renderCotizaciones;
})(window.AuraEmployee);
