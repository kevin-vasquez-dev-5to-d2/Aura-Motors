/**
 * AURA MOTORS — CRM & COMMERCIAL MODULES:
 * Clientes, Consultas, Citas, Reservas, Ventas
 */
window.AuraAdmin = window.AuraAdmin || {};

(function (ns) {
  const { esc, formatRd, formatDate, formatDateTime, statusBadge, hasPerm, guardPerm, api, withLock, renderEmptyState, renderErrorState } = ns.utils;
  const crm = window.AuraCustomer360.crmTools(ns, false);

  /* =========================================================================
     MÓDULO 4: CLIENTES (DIRECTORIO + HISTORIAL 360°)
     ========================================================================= */
  async function renderClients(viewport) {
    try {
      const [{ clients }, scoring] = await Promise.all([
        api('/api/admin/clients'),
        crm.loadLeads().catch(() => null)
      ]);
      const leads = new Map((scoring?.items || []).map(lead => [lead.id, lead]));
      const priorityWithoutTasks = [...leads.values()].filter(lead => lead.level === 'alto' && !lead.hasFollowUp).length;
      let q = '';
      let priority = 'all';
      let order = 'current';
      const draw = () => {
        const list = clients.filter((c) => {
          const t = `${c.name} ${c.email} ${c.phone} ${c.city} ${c.documentId}`.toLowerCase();
          const lead = leads.get(c.id);
          const matchesPriority = priority === 'all'
            || (priority === 'sin-seguimiento' ? lead?.level === 'alto' && !lead.hasFollowUp : lead?.level === priority);
          return matchesPriority && (!q || t.includes(q));
        });
        if (order === 'score') list.sort((a,b) => (leads.get(b.id)?.score ?? -1) - (leads.get(a.id)?.score ?? -1));

        viewport.innerHTML = `
          <div class="admin-card p-4 sm:p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="font-display font-bold text-2xl uppercase">Gestión de Clientes (CRM)</h2>
                <p class="text-xs text-[var(--adm-text-muted)]">Directorio verificado con historial completo de consultas, citas, reservas y compras.</p>
              </div>
              <div class="flex flex-wrap gap-2">
                ${scoring && hasPerm('settings:write') ? '<button id="cli-lead-rules" type="button" class="adm-btn">Reglas de puntuación</button>' : ''}
                <button id="cli-new-btn" type="button" class="adm-btn adm-btn-primary ${hasPerm('clients:write') ? '' : 'opacity-75'}">${hasPerm('clients:write') ? '' : '🔒 '}+ Nuevo Cliente</button>
              </div>
            </div>

            <div class="flex flex-wrap gap-2">
              <input id="cli-search" type="search" aria-label="Buscar clientes" value="${esc(q)}" placeholder="Buscar cliente por nombre, correo, cédula o ciudad..." class="adm-input max-w-md">
              ${scoring ? `<select id="cli-lead-priority" aria-label="Filtrar por prioridad comercial" class="adm-select max-w-xs">
                ${crm.levelOptions(priority)}
                <option value="sin-seguimiento" ${priority === 'sin-seguimiento' ? 'selected' : ''}>Alta prioridad sin seguimiento (${priorityWithoutTasks})</option>
              </select>
              <select id="cli-lead-order" aria-label="Orden de clientes" class="adm-select max-w-xs">
                <option value="current">Orden habitual</option>
                <option value="score" ${order === 'score' ? 'selected' : ''}>Mayor puntuación</option>
              </select>` : '<p role="status" class="text-xs text-[var(--adm-text-muted)]">No se pudo consultar la puntuación comercial.</p>'}
            </div>
            ${scoring?.conversion?.length ? `<details class="admin-card-subtle p-3 text-xs space-y-2">
              <summary class="font-semibold cursor-pointer">Conversión por clasificación comercial</summary>
              <dl class="flex flex-wrap gap-4">${scoring.conversion.map(item => `<div>
                <dt class="text-[var(--adm-text-muted)]">${esc(crm.levelName(item.level))}</dt>
                <dd class="font-semibold">${Number(item.won) || 0} de ${Number(item.total) || 0}${Number(item.total) > 0 ? ` · ${Math.round(100 * item.won / item.total)} %` : ''}</dd>
              </div>`).join('')}</dl>
            </details>` : ''}

            ${list.length ? `
              <div class="admin-table-wrap">
                <table class="admin-table">
                  <thead>
                    <tr>
                      <th>Cliente</th>
                      <th>Contacto</th>
                      <th>Ciudad / Segmento</th>
                      <th>Actividad CRM</th>
                      <th>Puntuación comercial</th>
                      <th class="text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${list.map((c) => `
                      <tr>
                        <td>
                          <div class="font-semibold">${esc(c.name)}</div>
                          <div class="text-[10px] font-mono-tech text-[var(--adm-text-dim)]">${esc(c.documentId || 'Sin documento')}</div>
                        </td>
                        <td class="font-mono-tech text-[11px]">
                          <div>${esc(c.email)}</div>
                          <div class="text-[var(--adm-text-muted)]">${esc(c.phone)}</div>
                        </td>
                        <td class="text-xs">
                          <div>${esc(c.city || 'Santo Domingo')}</div>
                          <span class="adm-badge adm-badge-muted mt-0.5">${esc(c.segment || 'Particular')}</span>
                        </td>
                        <td class="font-mono-tech text-[11px] tabular-nums">
                          <span>${c.inquiriesCount || 0} cons.</span> ·
                          <span>${c.appointmentsCount || 0} citas</span> ·
                          <span>${c.salesCount || 0} compras</span>
                        </td>
                        <td>${crm.badge(leads.get(c.id))}</td>
                        <td class="text-right">
                          <div class="inline-flex items-center gap-1.5">
                            <button type="button" data-cli-360="${esc(c.id)}" class="adm-btn py-1 px-2.5 text-[11px]">Ver 360°</button>
                            <button type="button" data-cli-edit="${esc(c.id)}" class="adm-btn py-1 px-2.5 text-[11px] ${hasPerm('clients:write') ? '' : 'opacity-75'}">${hasPerm('clients:write') ? '' : '🔒 '}Editar</button>
                          </div>
                        </td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : renderEmptyState('Sin clientes coincidentes', 'Registre un nuevo perfil o ajuste la búsqueda.')}
          </div>
        `;

        
document.getElementById('cli-search')?.addEventListener('input', (e) => {

    const input = e.currentTarget;
    const value = input.value;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const direction = input.selectionDirection;
    const wasFocused = document.activeElement === input;

    q = value.trim().toLowerCase();

    draw();

    const newInput = document.getElementById('cli-search');

    if (!newInput) return;

    newInput.value = value;

    if (wasFocused) {

        newInput.focus({ preventScroll: true });

        if (start !== null && end !== null) {
            newInput.setSelectionRange(start, end, direction || 'none');
        }

    }

});

        document.getElementById('cli-new-btn')?.addEventListener('click', () => {
          if (!guardPerm('clients:write', 'Registrar nuevo cliente en CRM')) return;
          openClientModal(null, () => renderClients(viewport));
        });
        viewport.querySelector('#cli-lead-priority')?.addEventListener('change', event => {
          priority = event.target.value;
          draw();
          viewport.querySelector('#cli-lead-priority')?.focus({ preventScroll:true });
        });
        viewport.querySelector('#cli-lead-order')?.addEventListener('change', event => {
          order = event.target.value;
          draw();
          viewport.querySelector('#cli-lead-order')?.focus({ preventScroll:true });
        });
        viewport.querySelector('#cli-lead-rules')?.addEventListener('click', () => crm.openRules(scoring, () => renderClients(viewport)));

        viewport.querySelectorAll('[data-cli-edit]').forEach((b) => {
          b.addEventListener('click', () => {
            if (!guardPerm('clients:write', 'Editar expediente de cliente')) return;
            const c = clients.find((x) => x.id === b.getAttribute('data-cli-edit'));
            if (c) openClientModal(c, () => renderClients(viewport));
          });
        });

        viewport.querySelectorAll('[data-cli-360]').forEach((b) => {
          b.addEventListener('click', () => {
            const c = clients.find((x) => x.id === b.getAttribute('data-cli-360'));
            if (c) crm.openDossier(c.id, c.name);
          });
        });
      };

      draw();
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, `window.AuraAdmin.reload()`);
    }
  }

  function openClientModal(client, onSaved) {
    const isEdit = Boolean(client);
    ns.openModal(isEdit ? 'EDITAR CLIENTE' : 'REGISTRAR CLIENTE', isEdit ? client.name : 'Nuevo Perfil de Cliente', `
      <form id="client-crud-form" class="space-y-3 text-xs">
        <div id="cli-form-err" class="hidden p-2.5 rounded-lg bg-[#DA291C]/10 border border-[#DA291C]/40 text-[#DA291C] font-mono-tech"></div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Nombre completo *</label>
            <input name="name" required value="${esc(client?.name || '')}" class="adm-input">
          </div>
          <div>
            <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Correo electrónico *</label>
            <input name="email" type="email" required ${isEdit ? 'readonly' : ''} value="${esc(client?.email || '')}" class="adm-input">
          </div>
          <div>
            <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Teléfono / WhatsApp *</label>
            <input name="phone" required value="${esc(client?.phone || '')}" placeholder="+1 (809) 555-0000" class="adm-input">
          </div>
          <div>
            <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Cédula / RNC</label>
            <input name="documentId" value="${esc(client?.documentId || '')}" placeholder="001-0000000-0" class="adm-input">
          </div>
          <div>
            <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Ciudad</label>
            <select name="city" class="adm-select">
              ${['Santo Domingo', 'Santiago', 'Punta Cana', 'La Vega', 'La Romana'].map((city) => `<option value="${city}" ${client?.city === city ? 'selected' : ''}>${city}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Segmento</label>
            <select name="segment" class="adm-select">
              ${['Particular', 'VIP Coleccionista', 'Corporativo', 'Empresarial', 'Prospecto Web'].map((seg) => `<option value="${seg}" ${client?.segment === seg ? 'selected' : ''}>${seg}</option>`).join('')}
            </select>
          </div>
        </div>
        <div>
          <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Notas CRM</label>
          <textarea name="notes" rows="2" class="adm-textarea">${esc(client?.notes || '')}</textarea>
        </div>
        <div class="flex justify-end gap-2 pt-2 border-t border-[var(--adm-border)]">
          <button type="button" onclick="window.AuraAdmin.closeModal()" class="adm-btn">Cancelar</button>
          <button type="submit" class="adm-btn adm-btn-primary">${isEdit ? 'Guardar Cambios' : 'Crear Cliente'}</button>
        </div>
      </form>
    `);

    document.getElementById('client-crud-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      withLock('cli-save', async () => {
        const fd = new FormData(e.target);
        const payload = Object.fromEntries(fd.entries());
        try {
          if (isEdit) await api(`/api/admin/clients/${client.id}`, { method: 'PUT', body: JSON.stringify(payload) });
          else await api('/api/admin/clients', { method: 'POST', body: JSON.stringify(payload) });
          ns.toast(isEdit ? 'Cliente actualizado.' : 'Cliente registrado.');
          ns.closeModal();
          if (onSaved) onSaved();
        } catch (err) {
          const box = document.getElementById('cli-form-err');
          if (box) { box.textContent = err.message; box.classList.remove('hidden'); }
        }
      });
    });
  }

  /* =========================================================================
     MÓDULO 5: CONSULTAS Y CRM (SEGUIMIENTO, ASIGNACIÓN, NOTAS INTERNAS)
     ========================================================================= */
  async function renderInquiries(viewport) {
    try {
      const { inquiries, staff } = await api('/api/admin/inquiries');
      let stFilter = 'all';

      const draw = () => {
        const list = inquiries.filter((i) => stFilter === 'all' || i.status === stFilter);
        viewport.innerHTML = `
          <div class="admin-card p-4 sm:p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="font-display font-bold text-2xl uppercase">Consultas & Leads CRM</h2>
                <p class="text-xs text-[var(--adm-text-muted)]">Todas las solicitudes enviadas desde el sitio web ingresan aquí en tiempo real.</p>
              </div>
              <select id="inq-filter" aria-label="Filtrar por estado de consulta" class="adm-select w-auto text-xs">
                <option value="all">Todos los estados (${inquiries.length})</option>
                ${['Nueva', 'En Seguimiento', 'Cotización Enviada', 'Cerrada / Convertida', 'Descartada'].map((st) => `
                  <option value="${st}" ${stFilter === st ? 'selected' : ''}>${st}</option>
                `).join('')}
              </select>
            </div>

            ${list.length ? `
              <div class="space-y-3">
                ${list.map((i) => `
                  <div class="admin-card-subtle p-4 space-y-3">
                    <div class="flex flex-wrap items-start justify-between gap-3">
                      <div class="space-y-1">
                        <div class="flex flex-wrap items-center gap-2">
                          <span class="font-mono-tech text-[11px] font-bold text-[var(--adm-accent)]">${esc(i.code)}</span>
                          ${statusBadge(i.status)}
                          <span class="font-mono-tech text-[10px] text-[var(--adm-text-dim)]">${esc(i.channel)} · ${esc(i.location)} · ${formatDateTime(i.createdAt)}</span>
                        </div>
                        <h3 class="font-display font-bold text-lg">${esc(i.clientName)} — <span class="text-[var(--adm-text-muted)]">${esc(i.vehicleTitle)}</span></h3>
                        <p class="text-xs text-[var(--adm-text-muted)]">${esc(i.message)}</p>
                        <p class="font-mono-tech text-[11px] text-[var(--adm-text-dim)]">${esc(i.clientEmail)} · ${esc(i.clientPhone)}</p>
                      </div>

                      <div class="flex flex-wrap items-center gap-2">
                        <select aria-label="Estado de la consulta" data-inq-status="${esc(i.id)}" data-prev="${esc(i.status)}" class="adm-select py-1 px-2 text-xs w-44 ${hasPerm('inquiries:write') ? '' : 'opacity-75'}">
                          ${['Nueva', 'En Seguimiento', 'Cotización Enviada', 'Cerrada / Convertida', 'Descartada'].map((st) => `
                            <option value="${st}" ${i.status === st ? 'selected' : ''}>${st}</option>
                          `).join('')}
                        </select>
                        <select aria-label="Asesor asignado a la consulta" data-inq-assign="${esc(i.id)}" data-prev="${esc(i.assignedTo || '')}" class="adm-select py-1 px-2 text-xs w-44 ${hasPerm('inquiries:write') ? '' : 'opacity-75'}">
                          <option value="">Sin asignar</option>
                          ${(staff || []).map((s) => `<option value="${esc(s.id)}" ${i.assignedTo === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
                        </select>
                      </div>
                    </div>

                    <div class="pt-2 border-t border-[var(--adm-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div class="text-[11px] text-[var(--adm-text-muted)] space-y-1">
                        ${(i.notes || []).slice(0, 2).map((n) => `<div><strong class="text-[var(--adm-text)]">${esc(n.author)}:</strong> ${esc(n.text)} <span class="font-mono-tech text-[9px] text-[var(--adm-text-dim)]">(${formatDateTime(n.at)})</span></div>`).join('')}
                      </div>
                      <div class="flex items-center gap-2">
                        <input type="text" data-inq-note-input="${esc(i.id)}" placeholder="Añadir nota interna..." class="adm-input py-1 px-2.5 text-xs w-52">
                        <button type="button" data-inq-note-btn="${esc(i.id)}" class="adm-btn py-1 px-2.5 text-xs ${hasPerm('inquiries:write') ? '' : 'opacity-75'}">${hasPerm('inquiries:write') ? '' : '🔒 '}Guardar nota</button>
                      </div>
                    </div>
                  </div>
                `).join('')}
              </div>
            ` : renderEmptyState('Sin consultas en este filtro', 'Las nuevas consultas del sitio web aparecerán automáticamente.')}
          </div>
        `;

        document.getElementById('inq-filter')?.addEventListener('change', (e) => { stFilter = e.target.value; draw(); });

        viewport.querySelectorAll('[data-inq-status]').forEach((sel) => {
          sel.addEventListener('change', async () => {
            const prev = sel.getAttribute('data-prev');
            if (!guardPerm('inquiries:write', 'Actualizar estado de consulta CRM')) {
              sel.value = prev;
              return;
            }
            const id = sel.getAttribute('data-inq-status');
            try {
              const { inquiry } = await api(`/api/admin/inquiries/${id}`, { method: 'PATCH', body: JSON.stringify({ status: sel.value }) });
              const target = inquiries.find((x) => x.id === id);
              if (target) Object.assign(target, inquiry);
              ns.toast(`Consulta ${inquiry.code} actualizada.`);
              draw();
            } catch (err) {
              sel.value = prev;
              if (err.status !== 403) ns.toast(err.message, 'error');
            }
          });
        });

        viewport.querySelectorAll('[data-inq-assign]').forEach((sel) => {
          sel.addEventListener('change', async () => {
            const prev = sel.getAttribute('data-prev') || '';
            if (!guardPerm('inquiries:write', 'Asignar asesor a consulta CRM')) {
              sel.value = prev;
              return;
            }
            const id = sel.getAttribute('data-inq-assign');
            try {
              const { inquiry } = await api(`/api/admin/inquiries/${id}`, { method: 'PATCH', body: JSON.stringify({ assignedTo: sel.value }) });
              const target = inquiries.find((x) => x.id === id);
              if (target) Object.assign(target, inquiry);
              ns.toast(`Asesor asignado: ${inquiry.assignedName}.`);
              draw();
            } catch (err) {
              sel.value = prev;
              if (err.status !== 403) ns.toast(err.message, 'error');
            }
          });
        });

        viewport.querySelectorAll('[data-inq-note-btn]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            if (!guardPerm('inquiries:write', 'Registrar nota interna en consulta CRM')) return;
            const id = btn.getAttribute('data-inq-note-btn');
            const input = viewport.querySelector(`[data-inq-note-input="${id}"]`);
            const text = input?.value.trim();
            if (!text) return;
            try {
              const { inquiry } = await api(`/api/admin/inquiries/${id}`, { method: 'PATCH', body: JSON.stringify({ noteText: text }) });
              const target = inquiries.find((x) => x.id === id);
              if (target) Object.assign(target, inquiry);
              ns.toast('Nota interna registrada.');
              draw();
            } catch (err) {
              if (err.status !== 403) ns.toast(err.message, 'error');
            }
          });
        });
      };
      draw();
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, `window.AuraAdmin.reload()`);
    }
  }

  /* =========================================================================
     MÓDULO 6: CITAS & PRUEBAS DE MANEJO (AGENDA + REPROGRAMACIÓN + CONFLICTOS)
     ========================================================================= */
  async function renderAppointments(viewport) {
    try {
      const [{ appointments, staff }, { clients }, { vehicles }] = await Promise.all([
        api('/api/admin/appointments'),
        hasPerm('clients:read') ? api('/api/admin/clients', { silent403: true }).catch(() => ({ clients: [] })) : Promise.resolve({ clients: [] }),
        hasPerm('vehicles:read') ? api('/api/admin/vehicles', { silent403: true }).catch(() => ({ vehicles: [] })) : Promise.resolve({ vehicles: [] })
      ]);

      const canWriteAppt = hasPerm('appointments:write');
      let typeFilter = 'all';
      const draw = () => {
        const filteredAppointments = typeFilter === 'all'
          ? appointments
          : appointments.filter((a) => {
              const normType = a.type === 'Entrega de Unidad' ? 'Entrega de Vehículo' : a.type;
              return normType === typeFilter;
            });
        viewport.innerHTML = `
          <div class="admin-card p-4 sm:p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="font-display font-bold text-2xl uppercase">Citas & Pruebas de Manejo</h2>
                <p class="text-xs text-[var(--adm-text-muted)]">Calendario operativo con prevención automática de choques de horario por unidad.</p>
              </div>
              <div class="flex items-center gap-2 flex-wrap">
                <select id="appt-type-filter" aria-label="Filtrar por tipo de cita" class="adm-select py-1.5 px-2.5 text-xs w-48">
                  <option value="all">Todos los tipos</option>
                  <option value="Prueba de Manejo" ${typeFilter === 'Prueba de Manejo' ? 'selected' : ''}>Prueba de Manejo</option>
                  <option value="Visita Privada" ${typeFilter === 'Visita Privada' ? 'selected' : ''}>Visita Privada</option>
                  <option value="Entrega de Vehículo" ${typeFilter === 'Entrega de Vehículo' ? 'selected' : ''}>Entrega de Vehículo</option>
                  <option value="Seguimiento" ${typeFilter === 'Seguimiento' ? 'selected' : ''}>Seguimiento</option>
                  <option value="Inspección Técnica Atelier" ${typeFilter === 'Inspección Técnica Atelier' ? 'selected' : ''}>Inspección Técnica Atelier</option>
                </select>
                <button id="appt-new-btn" type="button" class="adm-btn adm-btn-primary ${canWriteAppt ? '' : 'opacity-75'}">${canWriteAppt ? '' : '🔒 '}+ Programar Cita</button>
              </div>
            </div>

            ${filteredAppointments.length ? `
              <div class="admin-table-wrap">
                <table class="admin-table">
                  <thead>
                    <tr>
                      <th>Código / Fecha</th>
                      <th>Cliente</th>
                      <th>Vehículo & Sede</th>
                      <th>Tipo / Licencia</th>
                      <th>Estado</th>
                      <th class="text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${filteredAppointments.map((a) => `
                      <tr>
                        <td class="font-mono-tech text-[11px]">
                          <div class="font-bold">${esc(a.code)}</div>
                          <div class="text-[var(--adm-text-muted)]">${formatDateTime(a.scheduledAt)}</div>
                        </td>
                        <td>
                          <div class="font-semibold text-xs">${esc(a.clientName)}</div>
                          <div class="font-mono-tech text-[10px] text-[var(--adm-text-dim)]">${esc(a.clientPhone)}</div>
                        </td>
                        <td class="text-xs">
                          <div class="font-semibold">${esc(a.vehicleTitle)}</div>
                          <div class="text-[11px] text-[var(--adm-text-muted)]">${esc(a.showroom)} · Asesor: ${esc(a.advisorName)}</div>
                        </td>
                        <td class="text-xs font-mono-tech">
                          <div>${esc(a.type)}</div>
                          <div class="text-[10px] text-[var(--adm-text-dim)]">Lic: ${esc(a.driverLicense || 'Pendiente')}</div>
                        </td>
                        <td>${statusBadge(a.status)}</td>
                        <td class="text-right">
                          <div class="inline-flex items-center gap-1.5">
                            <button type="button" data-appt-status="${esc(a.id)}" data-st="Confirmada" class="adm-btn py-1 px-2 text-[11px] ${canWriteAppt ? '' : 'opacity-75'}">${canWriteAppt ? '' : '🔒 '}Confirmar</button>
                            <button type="button" data-appt-resched="${esc(a.id)}" class="adm-btn py-1 px-2 text-[11px] ${canWriteAppt ? '' : 'opacity-75'}">${canWriteAppt ? '' : '🔒 '}Editar</button>
                            <button type="button" data-appt-status="${esc(a.id)}" data-st="Cancelada" class="adm-btn adm-btn-danger py-1 px-2 text-[11px] ${canWriteAppt ? '' : 'opacity-75'}">${canWriteAppt ? '' : '🔒 '}Cancelar</button>
                          </div>
                        </td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : renderEmptyState('Sin citas registradas', 'Agende una prueba de manejo, visita privada o inspección en el atelier.')}
          </div>
        `;

        document.getElementById('appt-type-filter')?.addEventListener('change', (e) => {
          typeFilter = e.target.value;
          draw();
        });

        document.getElementById('appt-new-btn')?.addEventListener('click', () => {
          if (!guardPerm('appointments:write', 'Programar cita o prueba de manejo')) return;
          const availableVehicles = vehicles.filter((v) => v.status !== 'Vendido');
          const defaultDt = new Date(Date.now() + 86400000).toISOString().slice(0, 16);
          ns.openModal('AGENDA PRIVADA', 'Programar Cita o Prueba de Manejo', `
            <form id="appt-form" class="space-y-3 text-xs">
              <div id="appt-err" class="hidden p-2.5 rounded-lg bg-[#DA291C]/10 border border-[#DA291C]/40 text-[#DA291C] font-mono-tech"></div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Cliente *</label>
                  <select name="clientId" required class="adm-select">
                    ${clients.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.phone)})</option>`).join('')}
                  </select>
                </div>
                <div>
                  <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Vehículo *</label>
                  <select name="vehicleId" required class="adm-select">
                    ${availableVehicles.map((v) => `<option value="${esc(v.id)}">${esc(v.title)} · ${esc(v.location)}</option>`).join('')}
                  </select>
                </div>
                <div>
                  <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Fecha y hora *</label>
                  <input name="scheduledAt" type="datetime-local" required value="${defaultDt}" class="adm-input font-mono-tech">
                </div>
                <div>
                  <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Tipo de cita</label>
                  <select name="type" class="adm-select">
                    <option value="Prueba de Manejo">Prueba de Manejo</option>
                    <option value="Visita Privada">Visita Privada</option>
                    <option value="Entrega de Vehículo">Entrega de Vehículo</option>
                    <option value="Seguimiento">Seguimiento</option>
                    <option value="Inspección Técnica Atelier">Inspección Técnica Atelier</option>
                  </select>
                </div>
                <div>
                  <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Asesor</label>
                  <select name="advisorId" class="adm-select">
                    ${(staff || []).map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}
                  </select>
                </div>
                <div>
                  <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Licencia de Conducir</label>
                  <input name="driverLicense" placeholder="DO-001-XXXX" class="adm-input font-mono-tech">
                </div>
              </div>
              <div>
                <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Notas</label>
                <textarea name="notes" rows="2" class="adm-textarea"></textarea>
              </div>
              <div class="flex justify-end gap-2 pt-2 border-t border-[var(--adm-border)]">
                <button type="button" onclick="window.AuraAdmin.closeModal()" class="adm-btn">Cancelar</button>
                <button type="submit" class="adm-btn adm-btn-primary">Confirmar Agenda</button>
              </div>
            </form>
          `);

          document.getElementById('appt-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            withLock('appt-save', async () => {
              const payload = Object.fromEntries(new FormData(e.target).entries());
              try {
                await api('/api/admin/appointments', { method: 'POST', body: JSON.stringify(payload) });
                ns.toast('Cita programada correctamente.');
                ns.closeModal();
                renderAppointments(viewport);
              } catch (err) {
                const box = document.getElementById('appt-err');
                if (box) { box.textContent = err.message; box.classList.remove('hidden'); }
              }
            });
          });
        });

        viewport.querySelectorAll('[data-appt-status]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const st = btn.getAttribute('data-st');
            if (!guardPerm('appointments:write', `${st === 'Cancelada' ? 'Cancelar' : 'Confirmar'} cita`)) return;
            const id = btn.getAttribute('data-appt-status');
            try {
              await api(`/api/admin/appointments/${id}`, { method: 'PATCH', body: JSON.stringify({ status: st }) });
              ns.toast(`Cita marcada como ${st}.`);
              renderAppointments(viewport);
            } catch (err) {
              if (err.status !== 403) ns.toast(err.message, 'error');
            }
          });
        });

        viewport.querySelectorAll('[data-appt-resched]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (!guardPerm('appointments:write', 'Editar o reprogramar cita')) return;
            const a = appointments.find((x) => x.id === btn.getAttribute('data-appt-resched'));
            if (!a) return;
            const currentLocalDt = new Date(new Date(a.scheduledAt).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
            const curType = a.type === 'Entrega de Unidad' ? 'Entrega de Vehículo' : (a.type || 'Visita Privada');
            ns.openModal('EDITAR / REPROGRAMAR CITA', a.code, `
              <form id="resched-form" class="space-y-3 text-xs">
                <p class="text-[var(--adm-text-muted)]">Cliente: <strong>${esc(a.clientName)}</strong> · ${esc(a.vehicleTitle)}</p>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Tipo de cita</label>
                    <select name="type" class="adm-select">
                      <option value="Prueba de Manejo" ${curType === 'Prueba de Manejo' ? 'selected' : ''}>Prueba de Manejo</option>
                      <option value="Visita Privada" ${curType === 'Visita Privada' ? 'selected' : ''}>Visita Privada</option>
                      <option value="Entrega de Vehículo" ${curType === 'Entrega de Vehículo' ? 'selected' : ''}>Entrega de Vehículo</option>
                      <option value="Seguimiento" ${curType === 'Seguimiento' ? 'selected' : ''}>Seguimiento</option>
                      <option value="Inspección Técnica Atelier" ${curType === 'Inspección Técnica Atelier' ? 'selected' : ''}>Inspección Técnica Atelier</option>
                    </select>
                  </div>
                  <div>
                    <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Estado</label>
                    <select name="status" class="adm-select">
                      ${['Programada', 'Confirmada', 'Reprogramada', 'Completada', 'Cancelada'].map((st) => `<option value="${st}" ${a.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                    </select>
                  </div>
                </div>
                <div>
                  <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Fecha y hora</label>
                  <input type="datetime-local" name="scheduledAt" required value="${currentLocalDt}" class="adm-input font-mono-tech">
                </div>
                <div>
                  <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Notas</label>
                  <textarea name="notes" rows="2" class="adm-textarea">${esc(a.notes || '')}</textarea>
                </div>
                <div class="flex justify-end gap-2 pt-2 border-t border-[var(--adm-border)]">
                  <button type="button" onclick="window.AuraAdmin.closeModal()" class="adm-btn">Cancelar</button>
                  <button type="submit" class="adm-btn adm-btn-primary">Guardar Cambios</button>
                </div>
              </form>
            `);
            document.getElementById('resched-form')?.addEventListener('submit', async (e) => {
              e.preventDefault();
              try {
                const fd = new FormData(e.target);
                const body = {
                  type: fd.get('type'),
                  status: fd.get('status'),
                  notes: fd.get('notes')
                };
                const nextDt = fd.get('scheduledAt');
                if (nextDt && nextDt !== currentLocalDt) {
                  body.scheduledAt = new Date(nextDt).toISOString();
                }
                await api(`/api/admin/appointments/${a.id}`, { method: 'PATCH', body: JSON.stringify(body) });
                ns.toast('Cita actualizada correctamente.');
                ns.closeModal();
                renderAppointments(viewport);
              } catch (err) {
                if (err.status !== 403) ns.toast(err.message, 'error');
              }
            });
          });
        });
      };
      draw();
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, `window.AuraAdmin.reload()`);
    }
  }

  /* =========================================================================
     MÓDULO 7: RESERVAS (BLOQUEO ESTRICTO CONTRA UNIDADES VENDIDAS/RESERVADAS)
     ========================================================================= */
  async function renderReservations(viewport) {
    try {
      const [{ reservations }, { clients }, { vehicles }] = await Promise.all([
        api('/api/admin/reservations'),
        hasPerm('clients:read') ? api('/api/admin/clients', { silent403: true }).catch(() => ({ clients: [] })) : Promise.resolve({ clients: [] }),
        hasPerm('vehicles:read') ? api('/api/admin/vehicles', { silent403: true }).catch(() => ({ vehicles: [] })) : Promise.resolve({ vehicles: [] })
      ]);
      const canWriteRes = hasPerm('reservations:write');

      viewport.innerHTML = `
        <div class="admin-card p-4 sm:p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display font-bold text-2xl uppercase">Reservas de Unidades</h2>
              <p class="text-xs text-[var(--adm-text-muted)]">Las reservas bloquean automáticamente el vehículo. Ninguna unidad vendida puede reservarse.</p>
            </div>
            <div class="flex flex-wrap gap-2">
              <button id="res-workload" type="button" class="adm-btn">Asesores y carga</button>
              <button id="res-new-btn" type="button" class="adm-btn adm-btn-primary ${canWriteRes ? '' : 'opacity-75'}">${canWriteRes ? '' : '🔒 '}+ Nueva Reserva</button>
            </div>
          </div>

          ${reservations.length ? `
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Vehículo</th>
                    <th>Cliente</th>
                    <th>Asesor</th>
                    <th>Depósito RD$</th>
                    <th>Vencimiento</th>
                    <th>Estado</th>
                    <th class="text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  ${reservations.map((r) => `
                    <tr>
                      <td class="font-mono-tech font-bold">${esc(r.code)}</td>
                      <td>
                        <div class="font-semibold text-xs">${esc(r.vehicleTitle)}</div>
                        <div class="font-mono-tech text-[10px] text-[var(--adm-text-muted)]">Valor: ${formatRd(r.vehiclePrice)}</div>
                      </td>
                      <td class="text-xs">${esc(r.clientName)}</td>
                      <td class="text-xs">${esc(r.advisorId?r.advisorName:'Pendiente de asignación')}</td>
                      <td class="font-mono-tech font-semibold text-[var(--adm-green)] tabular-nums">${formatRd(r.depositAmount)}</td>
                      <td class="font-mono-tech text-xs">${formatDate(r.expiresAt)}</td>
                      <td>${statusBadge(r.status)}</td>
                      <td class="text-right">
                        <button type="button" data-res-assign="${esc(r.id)}" class="adm-btn py-1 px-2.5 text-[11px]">Asignación e historial</button>
                        ${r.status === 'Activa' ? `
                          <button type="button" data-res-cancel="${esc(r.id)}" class="adm-btn adm-btn-danger py-1 px-2.5 text-[11px] ${canWriteRes ? '' : 'opacity-75'}">${canWriteRes ? '' : '🔒 '}Liberar / Cancelar</button>
                        ` : `<span class="text-[11px] font-mono-tech text-[var(--adm-text-dim)]">—</span>`}
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : renderEmptyState('Sin reservas registradas', 'Cree una reserva para apartar una unidad disponible con depósito.')}
        </div>
      `;

      const workload = advisor => `${advisor.reservations} reservas · ${advisor.appointments} citas · ${advisor.opportunities} oportunidades`;
      const openWorkload = async () => {
        const {advisors} = await api('/api/admin/reservation-advisors');
        ns.openModal('RESERVAS', 'Asesores y carga de trabajo', `
          <ul class="space-y-3 text-sm">${advisors.map(a=>`<li class="flex flex-wrap justify-between gap-2">
            <div><strong>${esc(a.name)}</strong><p class="text-xs">${esc(a.site||'Sin atelier')} · ${a.eligible?'Disponible':'No elegible'} · ${esc(workload(a))}</p></div>
            ${hasPerm('settings:write')?`<button type="button" data-res-contact="${esc(a.id)}" class="adm-btn">Contacto comercial</button>`:''}
          </li>`).join('')||'<li>Sin asesores registrados.</li>'}</ul>`);
        document.querySelectorAll('[data-res-contact]').forEach(button=>button.addEventListener('click',()=>{
          const advisor=advisors.find(a=>a.id===button.dataset.resContact);
          ns.openModal('RESERVAS', advisor.name, `<form id="res-contact-form" class="space-y-3 text-xs">
            <label class="block">Correo comercial<input name="email" type="email" maxlength="180" class="adm-input" value="${esc(advisor.email||'')}"></label>
            <label class="block">Teléfono comercial<input name="phone" type="tel" maxlength="40" class="adm-input" value="${esc(advisor.phone||'')}"></label>
            <label class="block">URL de fotografía autorizada<input name="photo" maxlength="500" class="adm-input" value="${esc(advisor.photo||'')}"></label>
            <label class="flex gap-2"><input name="acceptsReservations" type="checkbox" ${advisor.acceptsReservations?'checked':''}>Recibe reservas</label>
            <button class="adm-btn adm-btn-primary" type="submit">Guardar contacto</button>
          </form>`);
          document.getElementById('res-contact-form').addEventListener('submit',event=>{
            event.preventDefault();
            withLock('res-contact',async()=>{
              try {
                const data=Object.fromEntries(new FormData(event.target));
                await api('/api/admin/reservation-advisors/'+encodeURIComponent(advisor.id),{method:'PUT',
                  body:JSON.stringify({...data,acceptsReservations:event.target.elements.acceptsReservations.checked})});
                ns.toast('Contacto comercial actualizado.');
                await openWorkload();
              } catch(error) { ns.toast(error.message,'error'); }
            });
          });
        }));
      };
      viewport.querySelector('#res-workload')?.addEventListener('click',()=>openWorkload().catch(error=>ns.toast(error.message,'error')));
      viewport.querySelectorAll('[data-res-assign]').forEach(button=>button.addEventListener('click',async()=>{
        const item=reservations.find(r=>r.id===button.dataset.resAssign);
        const endpoint='/api/admin/reservations/'+encodeURIComponent(item.id)+'/assignment';
        try {
          const {advisors,history}=await api(endpoint);
          const eligible=advisors.filter(a=>a.id!==item.advisorId);
          ns.openModal('RESERVAS', 'Asignación · '+item.code, `
            <div class="space-y-4 text-xs">
              <p>${esc(item.showroom)} · ${esc(item.advisorId?item.advisorName:'Pendiente de asignación')}</p>
              ${canWriteRes&&['Activa','Solicitada'].includes(item.status)&&new Date(item.expiresAt)>new Date()?`
                ${eligible.length?`<form id="res-assignment-form" class="space-y-3">
                  <label class="block">Asesor del atelier<select name="advisorId" class="adm-select" required>
                    <option value="">Elige un asesor disponible</option>
                    ${eligible.map(a=>`<option value="${esc(a.id)}">${esc(a.name+' · '+workload(a))}</option>`).join('')}
                  </select></label>
                  <label class="block">Motivo<textarea name="reason" class="adm-textarea" required minlength="5" maxlength="400"></textarea></label>
                  <button type="submit" class="adm-btn adm-btn-primary">${item.advisorId?'Reasignar reserva':'Asignar reserva'}</button>
                </form>`:'<p>No hay otros asesores elegibles en este atelier.</p>'}`:''}
              <h3 class="font-semibold">Historial de asignaciones</h3>
              ${history.length?`<ul class="space-y-2">${history.map(h=>`<li><strong>${esc(h.tipo)}</strong> · ${formatDate(h.createdAt)}
                <p>${esc(h.previous?h.previous+' → ':'')}${esc(h.advisor||'Pendiente')} · ${esc(h.motivo)} · ${esc(h.actor)}</p></li>`).join('')}</ul>`:'<p>Aún no hay asignaciones auditadas para esta reserva.</p>'}
            </div>`);
          document.getElementById('res-assignment-form')?.addEventListener('submit',event=>{
            event.preventDefault();
            withLock('res-assignment',async()=>{
              try {
                await api(endpoint,{method:'PATCH',body:JSON.stringify(Object.fromEntries(new FormData(event.target)))});
                ns.toast('Asignación actualizada.');
                ns.closeModal();
                await renderReservations(viewport);
              } catch(error) { ns.toast(error.message,'error'); }
            });
          });
        } catch(error) { ns.toast(error.message,'error'); }
      }));

      document.getElementById('res-new-btn')?.addEventListener('click', () => {
        if (!guardPerm('reservations:write', 'Crear nueva reserva con depósito')) return;
        const selectable = vehicles.filter((v) => v.status === 'Disponible');
        ns.openModal('APARTADO DE UNIDAD', 'Registrar Nueva Reserva', `
          <form id="res-form" class="space-y-3 text-xs">
            <div id="res-err" class="hidden p-2.5 rounded-lg bg-[#DA291C]/10 border border-[#DA291C]/40 text-[#DA291C] font-mono-tech"></div>
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Vehículo Disponible *</label>
              <select name="vehicleId" required class="adm-select">
                ${selectable.length
                  ? selectable.map((v) => `<option value="${esc(v.id)}">${esc(v.title)} (${formatRd(v.priceNumeric)})</option>`).join('')
                  : '<option value="">No hay unidades disponibles</option>'}
              </select>
            </div>
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Cliente *</label>
              <select name="clientId" required class="adm-select">
                ${clients.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.email)})</option>`).join('')}
              </select>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Depósito RD$ *</label>
                <input name="depositAmount" type="number" min="10000" value="100000" required class="adm-input font-mono-tech">
              </div>
              <div>
                <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Vencimiento</label>
                <input name="expiresAt" type="date" value="${new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)}" class="adm-input font-mono-tech">
              </div>
            </div>
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Notas de apartado</label>
              <textarea name="notes" rows="2" class="adm-textarea"></textarea>
            </div>
            <div class="flex justify-end gap-2 pt-2 border-t border-[var(--adm-border)]">
              <button type="button" onclick="window.AuraAdmin.closeModal()" class="adm-btn">Cancelar</button>
              <button type="submit" class="adm-btn adm-btn-primary">Confirmar Reserva</button>
            </div>
          </form>
        `);

        document.getElementById('res-form')?.addEventListener('submit', (e) => {
          e.preventDefault();
          withLock('res-save', async () => {
            const payload = Object.fromEntries(new FormData(e.target).entries());
            try {
              await api('/api/admin/reservations', { method: 'POST', body: JSON.stringify(payload) });
              ns.toast('Reserva creada y vehículo bloqueado automáticamente.');
              ns.closeModal();
              renderReservations(viewport);
            } catch (err) {
              const box = document.getElementById('res-err');
              if (box) { box.textContent = err.message; box.classList.remove('hidden'); }
            }
          });
        });
      });

      viewport.querySelectorAll('[data-res-cancel]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!guardPerm('reservations:write', 'Cancelar o liberar reserva activa')) return;
          const ok = await ns.confirm('Cancelar reserva', '¿Desea cancelar esta reserva? El vehículo volverá automáticamente a estado Disponible.');
          if (!ok) return;
          try {
            await api(`/api/admin/reservations/${btn.getAttribute('data-res-cancel')}`, {
              method: 'PATCH',
              body: JSON.stringify({ status: 'Cancelada' })
            });
            ns.toast('Reserva cancelada y unidad liberada.');
            renderReservations(viewport);
          } catch (err) {
            if (err.status !== 403) ns.toast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, `window.AuraAdmin.reload()`);
    }
  }

  /* =========================================================================
     MÓDULO 8: VENTAS (CIERRE COMERCIAL + TRANSICIÓN AUTOMÁTICA A VENDIDO)
     ========================================================================= */
  async function renderSales(viewport) {
    try {
      const [{ sales }, { clients }, { vehicles }] = await Promise.all([
        api('/api/admin/sales'),
        hasPerm('clients:read') ? api('/api/admin/clients', { silent403: true }).catch(() => ({ clients: [] })) : Promise.resolve({ clients: [] }),
        hasPerm('vehicles:read') ? api('/api/admin/vehicles', { silent403: true }).catch(() => ({ vehicles: [] })) : Promise.resolve({ vehicles: [] })
      ]);

      const totalRevenue = sales.reduce((acc, s) => acc + (Number(s.salePrice) || 0), 0);
      const canCreateSale = hasPerm('sales:create');

      viewport.innerHTML = `
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="admin-card p-4">
            <span class="font-mono-tech text-[10px] uppercase text-[var(--adm-text-dim)]">Facturación Total</span>
            <strong class="font-display font-bold text-2xl text-[var(--adm-green)] tabular-nums block mt-1">${formatRd(totalRevenue)}</strong>
          </div>
          <div class="admin-card p-4">
            <span class="font-mono-tech text-[10px] uppercase text-[var(--adm-text-dim)]">Operaciones Cerradas</span>
            <strong class="font-display font-bold text-2xl tabular-nums block mt-1">${sales.length} vehículos</strong>
          </div>
          <div class="admin-card p-4">
            <span class="font-mono-tech text-[10px] uppercase text-[var(--adm-text-dim)]">Ticket Promedio</span>
            <strong class="font-display font-bold text-2xl tabular-nums block mt-1">${formatRd(sales.length ? totalRevenue / sales.length : 0)}</strong>
          </div>
        </div>

        <div class="admin-card p-4 sm:p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display font-bold text-2xl uppercase">Registro de Ventas</h2>
              <p class="text-xs text-[var(--adm-text-muted)]">Al cerrar una venta, la unidad pasa automáticamente a Vendido, se oculta del catálogo público y cierra reservas previas.</p>
            </div>
            <button id="sale-new-btn" type="button" class="adm-btn adm-btn-primary ${canCreateSale ? '' : 'opacity-75'}">${canCreateSale ? '' : '🔒 '}+ Registrar Venta</button>
          </div>

          ${sales.length ? `
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th>Factura</th>
                    <th>Vehículo</th>
                    <th>Cliente</th>
                    <th>Método de Pago</th>
                    <th>Sede / Asesor</th>
                    <th>Monto Cerrado</th>
                    <th>Fecha</th>
                    ${hasPerm('atencion:gestionar')?'<th>Documentos</th>':''}
                  </tr>
                </thead>
                <tbody>
                  ${sales.map((s) => `
                    <tr>
                      <td class="font-mono-tech font-bold">${esc(s.code)}</td>
                      <td class="font-semibold text-xs">${esc(s.vehicleTitle)}</td>
                      <td class="text-xs">${esc(s.clientName)}</td>
                      <td class="text-xs">${esc(s.paymentMethod)}</td>
                      <td class="text-xs text-[var(--adm-text-muted)]">${esc(s.showroom)} · ${esc(s.advisorName)}</td>
                      <td class="font-mono-tech font-bold text-[var(--adm-green)] tabular-nums">${formatRd(s.salePrice)}</td>
                      <td class="font-mono-tech text-xs">${formatDate(s.soldAt)}</td>
                      ${hasPerm('atencion:gestionar')?`<td><button type="button" class="adm-btn" data-sales-document="${esc(s.id)}">Documentos</button></td>`:''}
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : renderEmptyState('Sin ventas registradas', 'Registre el primer cierre comercial del concesionario.')}
        </div>
      `;

      viewport.querySelectorAll('[data-sales-document]').forEach(button=>button.onclick=async()=>{
        const sale=sales.find(item=>item.id===button.dataset.salesDocument);
        const path='/api/atencion/clientes/'+encodeURIComponent(sale.clientId);
        async function open(){
          const {documentos}=await api(path);
          const items=documentos.filter(item=>item.venta_id===sale.id);
          ns.openModal('Venta '+sale.code,'Documentos de la venta',`<section class="space-y-4">
            <ul class="space-y-2">${items.map(item=>`<li><a class="adm-btn" href="${path}/documentos/${encodeURIComponent(item.id)}">${esc(item.titulo)} · PDF</a></li>`).join('')||'<li class="text-xs">La venta aún no tiene archivos.</li>'}</ul>
            <form id="sale-doc-upload" class="space-y-3 text-sm">
              <label>Título<input class="adm-input block w-full" name="titulo" required maxlength="120"></label>
              <label>Categoría<select class="adm-select block w-full" name="categoria"><option>Contrato</option><option>Comprobante</option><option>Entrega</option><option>General</option></select></label>
              <label>Archivo PDF<input class="adm-input block w-full" type="file" name="archivo" accept="application/pdf,.pdf" required></label>
              <p role="alert" class="hidden text-[#DA291C]"></p><button type="submit" class="adm-btn adm-btn-primary">Compartir en Mi Aura</button>
            </form></section>`);
          const form=document.getElementById('sale-doc-upload');
          form.onsubmit=async event=>{
            event.preventDefault();
            const data=new FormData(form),button=form.querySelector('button'),error=form.querySelector('[role="alert"]');
            button.disabled=true;error.classList.add('hidden');
            try{
              const file=data.get('archivo');
              if(!file?.size||file.size>4000000)throw new Error('Selecciona un PDF de hasta 4 MB.');
              const pdf=await new Promise((resolve,reject)=>{
                const reader=new FileReader();
                reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(new Error('No se pudo leer el PDF.'));
                reader.readAsDataURL(file);
              });
              await api(path+'/documentos',{method:'POST',body:JSON.stringify({titulo:data.get('titulo'),categoria:data.get('categoria'),pdf,
                tipoVinculo:'venta',referencia:sale.id})});
              ns.toast('Documento compartido en Mi Aura.');await open();
            }catch(err){error.textContent=err.message;error.classList.remove('hidden');}
            finally{button.disabled=false;}
          };
        }
        try{await open();}catch(err){ns.toast(err.message,'error');}
      });

      document.getElementById('sale-new-btn')?.addEventListener('click', () => {
        if (!guardPerm('sales:create', 'Registrar cierre de venta oficial')) return;
        const sellable = vehicles.filter((v) => ['Disponible', 'Reservado'].includes(v.status));
        ns.openModal('CIERRE COMERCIAL', 'Registrar Nueva Venta', `
          <form id="sale-form" class="space-y-3 text-xs">
            <div id="sale-err" class="hidden p-2.5 rounded-lg bg-[#DA291C]/10 border border-[#DA291C]/40 text-[#DA291C] font-mono-tech"></div>
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Vehículo *</label>
              <select id="sale-veh-sel" name="vehicleId" required class="adm-select">
                ${sellable.map((v) => `<option value="${esc(v.id)}" data-price="${v.priceNumeric}">${esc(v.title)} (${v.status} · ${formatRd(v.priceNumeric)})</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Cliente Comprador *</label>
              <select name="clientId" required class="adm-select">
                ${clients.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.email)})</option>`).join('')}
              </select>
            </div>
            <label class="block">Oportunidad comercial
              <select name="opportunityId" required class="adm-select block w-full mt-1"><option value="">Seleccionar oportunidad…</option></select>
            </label>
            <p id="sale-context" role="status" class="text-xs text-[var(--adm-text-muted)]"></p>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label for="sale-price-input" class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Precio Final Cerrado (RD$) *</label>
                <input id="sale-price-input" name="salePrice" type="number" min="100000" step="0.01" required readonly class="adm-input font-mono-tech">
              </div>
              <div>
                <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Forma de Pago</label>
                <select name="paymentMethod" class="adm-select">
                  <option>Transferencia Corporativa</option>
                  <option>Contado / Cheque Certificado</option>
                  <option value="Financiamiento Bancario">Financiamiento Bancario</option>
                  <option>Trade-in + Financiamiento</option>
                </select>
              </div>
            </div>
            <div class="flex justify-end gap-2 pt-2 border-t border-[var(--adm-border)]">
              <button type="button" onclick="window.AuraAdmin.closeModal()" class="adm-btn">Cancelar</button>
              <button type="submit" class="adm-btn adm-btn-primary">Cerrar Venta Oficial</button>
            </div>
          </form>
        `);

        const form = document.getElementById('sale-form');
        const { vehicleId, clientId, opportunityId, paymentMethod } = form.elements;
        const priceIn = document.getElementById('sale-price-input');
        const context = document.getElementById('sale-context');
        const submit = form.querySelector('button[type="submit"]');
        let catalog = [], commercial = 0, requestNumber = 0;
        function updatePrice() {
          const row = catalog.find(item => item.id === opportunityId.value);
          const financed = ['Financiamiento Bancario','Trade-in + Financiamiento'].includes(paymentMethod.value);
          priceIn.value = row && Number(row.quoteId ? row.quoteTotal : commercial) > 0
            ? Number(row.quoteId ? row.quoteTotal : commercial).toFixed(2) : '';
          const validQuote = row && (!row.quoteId || (['Aceptada','Convertida'].includes(row.quoteStatus) && (row.quoteStatus==='Convertida' || new Date(row.quoteExpiresAt)>new Date())));
          const validFinancing = !financed || (row?.financingStatus==='Aprobado por Banco' && Number(row.financingPrice)===Number(priceIn.value));
          submit.disabled = !(validQuote && validFinancing && Number(priceIn.value)>0);
          context.textContent = row ? [
            row.quoteId ? 'Cotización COT-'+row.quoteNumber+' · '+row.quoteStatus : 'Precio comercial vigente',
            row.reservationId ? 'Reserva '+row.reservationCode+' · '+row.reservationStatus : '',
            financed ? 'Financiamiento '+(row.financingStatus || 'pendiente') : ''
          ].filter(Boolean).join(' · ') : 'Selecciona una oportunidad abierta.';
        }
        async function loadOpportunities() {
          const request = ++requestNumber;
          catalog = [];
          updatePrice();
          opportunityId.replaceChildren(new Option('Seleccionar oportunidad…',''));
          if (!vehicleId.value || !clientId.value) return;
          context.textContent = 'Consultando oportunidades…';
          try {
            const params = new URLSearchParams({ vehicleId: vehicleId.value, clientId: clientId.value });
            const result = await api('/api/admin/sale-opportunities?' + params);
            if (request !== requestNumber) return;
            catalog = result.opportunities;
            commercial = result.commercialPriceRd;
            for (const row of catalog) opportunityId.add(new Option('OP-'+row.codigo+' · '+row.advisorName,row.id));
            if (catalog.length === 1) opportunityId.value = catalog[0].id;
            updatePrice();
            if (!catalog.length) context.textContent = 'El cliente y el vehículo no tienen una oportunidad abierta.';
          } catch (error) { if (request===requestNumber) context.textContent = error.message; }
        }
        vehicleId.addEventListener('change', loadOpportunities);
        clientId.addEventListener('change', loadOpportunities);
        opportunityId.addEventListener('change', updatePrice);
        paymentMethod.addEventListener('change', updatePrice);
        void loadOpportunities();

        document.getElementById('sale-form')?.addEventListener('submit', (e) => {
          e.preventDefault();
          withLock('sale-save', async () => {
            const payload = Object.fromEntries(new FormData(e.target).entries());
            try {
              await api('/api/admin/sales', { method: 'POST', body: JSON.stringify(payload) });
              ns.toast('Venta registrada. Unidad marcada como Vendido.');
              ns.closeModal();
              renderSales(viewport);
            } catch (err) {
              const box = document.getElementById('sale-err');
              if (box) { box.textContent = err.message; box.classList.remove('hidden'); }
            }
          });
        });
      });
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, `window.AuraAdmin.reload()`);
    }
  }

  ns.modules = ns.modules || {};
  ns.modules.clientes = renderClients;
  ns.modules.consultas = renderInquiries;
  ns.modules.citas = renderAppointments;
  ns.modules.reservas = renderReservations;
  ns.modules.ventas = renderSales;
})(window.AuraAdmin);
