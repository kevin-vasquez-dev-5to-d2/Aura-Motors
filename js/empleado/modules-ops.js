/**
 * AURA MOTORS — EMPLOYEE WORKSPACE OPERATIONAL MODULES:
 * RESERVAS, VENTAS PROPIAS, FINANCIAMIENTO REFERENCIAL, REPORTES PERSONALES Y MI PERFIL
 */
window.AuraEmployee = window.AuraEmployee || {};

(function (ns) {
  const {
    esc,
    api,
    withLock,
    formatRd,
    formatUsd,
    formatCompactRd,
    formatDate,
    formatDateTime,
    statusTag,
    renderEmptyState,
    renderErrorState
  } = ns.utils;

  /* =========================================================================
     MÓDULO 6: RESERVAS COMERCIALES (OWNERSHIP ESTRICTO)
     ========================================================================= */
  const resState = {
    reservations: [],
    unitLocks: [],
    statusFilter: 'all',
    search: ''
  };

  async function openCreateReservationModal(opts = {}) {
    try {
      const [cliRes, vehRes] = await Promise.all([
        api('/api/empleado/clients'),
        api('/api/empleado/vehicles')
      ]);
      const clients = cliRes.clients || [];
      const availableVehicles = (vehRes.vehicles || []).filter((v) => v.status === 'Disponible');
      const defaultExpiry = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

      ns.openModal('Operación comercial', 'Apartar unidad con reserva', `
        <form id="emp-new-res-form" class="space-y-3.5 text-xs">
          <div id="emp-new-res-err" class="hidden p-2.5 rounded border border-[#DA291C]/40 bg-[#DA291C]/10 text-[#DA291C]"></div>
          <div class="space-y-1">
            <label class="font-medium block">Cliente *</label>
            <select name="clientId" required class="emp-select">
              <option value="">Seleccionar cliente...</option>
              ${clients.map((c) => `<option value="${esc(c.id)}" ${opts.clientId === c.id ? 'selected' : ''}>${esc(c.name)} · ${esc(c.phone)}</option>`).join('')}
            </select>
          </div>
          <div class="space-y-1">
            <label class="font-medium block">Vehículo disponible *</label>
            <select id="emp-res-veh-select" name="vehicleId" required class="emp-select">
              <option value="">Seleccionar unidad disponible...</option>
              ${availableVehicles.map((v) => `<option value="${esc(v.id)}" data-price="${v.priceNumeric}" ${opts.vehicleId === v.id ? 'selected' : ''}>${esc(v.title)} (${formatRd(v.priceNumeric)})</option>`).join('')}
            </select>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="space-y-1">
              <label class="font-medium block">Depósito de reserva (RD$) *</label>
              <input name="depositAmount" type="number" min="10000" step="5000" value="150000" required class="emp-input font-mono-emp">
              <span class="text-[10.5px] text-[var(--emp-text-muted)]">Mínimo operativo RD$ 10,000</span>
            </div>
            <div class="space-y-1">
              <label class="font-medium block">Fecha límite de vigencia *</label>
              <input name="expiresAt" type="date" value="${esc(defaultExpiry)}" required class="emp-input font-mono-emp">
            </div>
          </div>
          <div class="space-y-1">
            <label class="font-medium block">Acuerdos y notas de reserva</label>
            <textarea name="notes" rows="2" placeholder="Condiciones de apartado o documentos pendientes del cliente..." class="emp-textarea"></textarea>
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t border-[var(--emp-border)]">
            <button type="button" onclick="AuraEmployee.closeModal()" class="emp-btn">Cancelar</button>
            <button type="submit" class="emp-btn emp-btn-primary">Confirmar reserva</button>
          </div>
        </form>
      `);

      const form = document.getElementById('emp-new-res-form');
      const errBox = document.getElementById('emp-new-res-err');
      const resVehSel = document.getElementById('emp-res-veh-select');
      form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        errBox?.classList.add('hidden');
        const fd = new FormData(form);
        const payload = Object.fromEntries(fd.entries());
        const deposit = Number(payload.depositAmount);
        const selectedPrice = Number(resVehSel?.selectedOptions?.[0]?.getAttribute('data-price') || 0);
        const expMs = new Date(`${payload.expiresAt}T23:59:59`).getTime();

        if (!payload.clientId || !payload.vehicleId) {
          if (errBox) { errBox.textContent = 'Seleccione un cliente y un vehículo disponible.'; errBox.classList.remove('hidden'); }
          return;
        }
        if (!Number.isFinite(deposit) || deposit < 10000) {
          if (errBox) { errBox.textContent = 'El depósito mínimo de reserva es RD$ 10,000.'; errBox.classList.remove('hidden'); }
          return;
        }
        if (selectedPrice > 0 && deposit > selectedPrice) {
          if (errBox) { errBox.textContent = `El depósito no puede superar el precio del vehículo (${formatRd(selectedPrice)}).`; errBox.classList.remove('hidden'); }
          return;
        }
        if (Number.isNaN(expMs) || expMs < Date.now()) {
          if (errBox) { errBox.textContent = 'La fecha límite de vigencia debe ser futura.'; errBox.classList.remove('hidden'); }
          return;
        }

        try {
          const res = await withLock('create-reservation', () =>
            api('/api/empleado/reservations', {
              method: 'POST',
              body: JSON.stringify(payload)
            })
          );
          if (!res) return;
          ns.closeModal();
          ns.toast(`Reserva ${res.reservation.code} confirmada.`);
          if (ns.state?.activeModule === 'reservas') ns.reload();
        } catch (err) {
          if (errBox) {
            errBox.textContent = err.message;
            errBox.classList.remove('hidden');
          }
        }
      });
    } catch (err) {
      ns.toast(err.message, 'error');
    }
  }

  function openReservationDrawer(resId) {
    const r = resState.reservations.find((x) => x.id === resId);
    if (!r) return;

    const bodyHtml = `
      <div class="p-5 overflow-y-auto flex-1 space-y-5 text-xs">
        <div class="emp-card-subtle p-4 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="font-mono-emp font-semibold">${esc(r.code)}</span>
              ${statusTag(r.status)}
            </div>
            <span class="font-mono-emp text-[var(--emp-text-muted)]">Creada ${formatDate(r.createdAt)}</span>
          </div>
          <div class="text-base font-display-emp font-bold">${esc(r.vehicleTitle)}</div>
          <div class="text-[var(--emp-text-muted)]">Cliente: <strong class="text-[var(--emp-text)]">${esc(r.clientName)}</strong> · Sede ${esc(r.branch)}</div>
          ${r.status==='Activa'?`<div class="flex flex-wrap gap-2">
            <button id="emp-res-client" type="button" class="emp-btn text-xs">Expediente del cliente</button>
            <button id="emp-res-appointment" type="button" class="emp-btn text-xs">Agendar cita</button>
          </div>`:''}
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="emp-card p-3.5">
            <div class="text-[11px] text-[var(--emp-text-muted)]">Precio de la unidad</div>
            <div class="font-mono-emp font-semibold text-sm tabular-nums mt-1">${formatRd(r.vehiclePrice)}</div>
          </div>
          <div class="emp-card p-3.5">
            <div class="text-[11px] text-[var(--emp-text-muted)]">Depósito recibido</div>
            <div class="font-mono-emp font-semibold text-sm tabular-nums mt-1">${formatRd(r.depositAmount)}</div>
          </div>
          <div class="emp-card p-3.5">
            <div class="text-[11px] text-[var(--emp-text-muted)]">Vigencia</div>
            <div class="font-mono-emp font-semibold text-sm mt-1">${formatDate(r.expiresAt)}</div>
          </div>
        </div>

        <form id="emp-res-edit-form" class="emp-card p-4 space-y-3">
          <h4 class="font-display-emp font-semibold text-sm">Seguimiento de la reserva</h4>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="space-y-1">
              <label class="text-[11px] text-[var(--emp-text-muted)] block">Extender fecha límite</label>
              <input name="expiresAt" type="date" value="${r.expiresAt ? esc(new Date(r.expiresAt).toISOString().slice(0, 10)) : ''}" class="emp-input font-mono-emp" ${r.status !== 'Activa' ? 'disabled' : ''}>
            </div>
            <div class="space-y-1 sm:col-span-2">
              <label class="text-[11px] text-[var(--emp-text-muted)] block">Notas operativas</label>
              <textarea name="notes" rows="2" class="emp-textarea">${esc(r.notes || '')}</textarea>
            </div>
          </div>

          <div id="emp-res-cancel-confirm" class="hidden p-3 rounded border border-[#DA291C]/40 bg-[#DA291C]/10 space-y-2">
            <p class="font-medium text-[#DA291C]">¿Confirmas liberar esta reserva? La unidad volverá a estado Disponible en catálogo.</p>
            <div class="flex gap-2">
              <button type="button" id="emp-res-cancel-yes" class="emp-btn emp-btn-primary text-xs">Sí, cancelar reserva</button>
              <button type="button" id="emp-res-cancel-no" class="emp-btn text-xs">Conservar reserva</button>
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--emp-border)]">
            <div class="flex flex-wrap gap-2">
              ${r.status === 'Activa' && r.canManage ? `
                <button type="button" id="emp-res-convert-sale" class="emp-btn emp-btn-dark text-xs">Convertir en venta</button>
                <button type="button" id="emp-res-cancel-trigger" class="emp-btn text-xs text-[#DA291C]">Cancelar reserva</button>
              ` : ''}
            </div>
            <button type="submit" class="emp-btn emp-btn-primary text-xs">Guardar notas</button>
          </div>
        </form>
      </div>
    `;

    ns.openDrawer({
      crumb: ['Reservas', r.code],
      title: `${r.code} · ${r.clientName}`,
      headActionsHtml: statusTag(r.status),
      bodyHtml
    });

    const drawerBody = document.getElementById('emp-drawer-body');
    const confirmBox = drawerBody?.querySelector('#emp-res-cancel-confirm');
    drawerBody?.querySelector('#emp-res-client')?.addEventListener('click',()=>ns.crmActions.openClientDrawer(r.clientId));
    drawerBody?.querySelector('#emp-res-appointment')?.addEventListener('click',()=>{
      ns.closeDrawer();
      ns.navigate('agenda').then(()=>ns.crmActions.openCreateAppointmentModal({clientId:r.clientId,vehicleId:r.vehicleId}));
    });

    drawerBody?.querySelector('#emp-res-cancel-trigger')?.addEventListener('click', () => {
      confirmBox?.classList.remove('hidden');
    });
    drawerBody?.querySelector('#emp-res-cancel-no')?.addEventListener('click', () => {
      confirmBox?.classList.add('hidden');
    });
    drawerBody?.querySelector('#emp-res-cancel-yes')?.addEventListener('click', async () => {
      try {
        await api(`/api/empleado/reservations/${encodeURIComponent(r.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'Cancelada' })
        });
        ns.toast('Reserva cancelada y unidad liberada.');
        ns.closeDrawer();
        ns.reload();
      } catch (err) {
        ns.toast(err.message, 'error');
      }
    });

    drawerBody?.querySelector('#emp-res-convert-sale')?.addEventListener('click', () => {
      ns.closeDrawer();
      ns.navigate('ventas').then(() => openCreateSaleModal({ vehicleId: r.vehicleId, clientId: r.clientId }));
    });

    drawerBody?.querySelector('#emp-res-edit-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api(`/api/empleado/reservations/${encodeURIComponent(r.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            notes: fd.get('notes'),
            expiresAt: fd.get('expiresAt') || undefined
          })
        });
        ns.toast('Reserva actualizada.');
        ns.closeDrawer();
        ns.reload();
      } catch (err) {
        ns.toast(err.message, 'error');
      }
    });
  }

  function renderReservasBody(viewport) {
    const q = resState.search.trim().toLowerCase();
    const list = resState.reservations.filter((r) => {
      const matchQ = !q || `${r.code} ${r.clientName} ${r.vehicleTitle} ${r.branch}`.toLowerCase().includes(q);
      const matchSt = resState.statusFilter === 'all' || r.status === resState.statusFilter;
      return matchQ && matchSt;
    });

    viewport.innerHTML = `
      <section class="emp-card p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-display-emp font-semibold text-base">Mis reservas comerciales</h2>
            <p class="text-xs text-[var(--emp-text-muted)]">Control de unidades apartadas bajo tu responsabilidad. Cada asesor solo gestiona sus propias reservas.</p>
          </div>
          <button id="emp-new-res-btn" type="button" class="emp-btn emp-btn-primary">+ Nueva reserva</button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input id="res-search" type="search" value="${esc(resState.search)}" placeholder="Buscar código, cliente o vehículo..." class="emp-input sm:col-span-2">
          <select id="res-status" aria-label="Filtrar por estado de reserva" class="emp-select">
            <option value="all" ${resState.statusFilter === 'all' ? 'selected' : ''}>Todos los estados</option>
            ${['Activa', 'Convertida en Venta', 'Cancelada'].map((s) => `<option value="${s}" ${resState.statusFilter === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
      </section>

      ${list.length ? `
        <div class="emp-table-wrap">
          <table class="emp-table">
            <thead>
              <tr>
                <th>Código</th>
                <th>Cliente</th>
                <th>Vehículo</th>
                <th>Depósito RD$</th>
                <th>Vencimiento</th>
                <th>Estado</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${list.map((r) => `
                <tr class="is-clickable" data-res-open="${esc(r.id)}">
                  <td class="font-mono-emp text-xs font-semibold">${esc(r.code)}</td>
                  <td class="text-xs font-medium">${esc(r.clientName)}</td>
                  <td class="text-xs max-w-[230px] truncate">${esc(r.vehicleTitle)}</td>
                  <td class="font-mono-emp text-xs tabular-nums">${formatRd(r.depositAmount)}</td>
                  <td class="font-mono-emp text-xs">${formatDate(r.expiresAt)}</td>
                  <td>${statusTag(r.status)}</td>
                  <td class="text-right"><button type="button" data-res-open="${esc(r.id)}" class="emp-btn text-xs py-1 px-2">Gestionar</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : renderEmptyState('Sin reservas propias', 'Aún no registras reservas comerciales con estos criterios.', `<button type="button" id="emp-empty-res-btn" class="emp-btn emp-btn-primary">+ Crear reserva</button>`)}

      ${resState.unitLocks.length ? `
        <section class="emp-card p-4 space-y-2.5">
          <div>
            <h3 class="font-display-emp font-semibold text-sm">Unidades bloqueadas por otros asesores (Solo referencia)</h3>
            <p class="text-xs text-[var(--emp-text-muted)]">Estas unidades no pueden reservarse hasta que el asesor responsable libere o cierre la operación.</p>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            ${resState.unitLocks.map((l) => `
              <div class="emp-card-subtle p-3 space-y-1 text-xs">
                <div class="flex items-center justify-between">
                  <span class="font-mono-emp text-[11px]">${esc(l.code)}</span>
                  ${statusTag(l.status)}
                </div>
                <div class="font-medium truncate">${esc(l.vehicleTitle)}</div>
                <div class="text-[11px] text-[var(--emp-text-muted)]">Asesor: ${esc(l.advisorName)} · Vence ${formatDate(l.expiresAt)}</div>
              </div>
            `).join('')}
          </div>
        </section>
      ` : ''}
    `;

    viewport.querySelector('#emp-new-res-btn')?.addEventListener('click', () => openCreateReservationModal());
    viewport.querySelector('#emp-empty-res-btn')?.addEventListener('click', () => openCreateReservationModal());
    viewport.querySelector('#res-search')?.addEventListener('input', (e) => {
      resState.search = e.target.value;
      renderReservasBody(viewport);
      const inp = viewport.querySelector('#res-search');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });
    viewport.querySelector('#res-status')?.addEventListener('change', (e) => {
      resState.statusFilter = e.target.value;
      renderReservasBody(viewport);
    });
    viewport.querySelectorAll('[data-res-open]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        openReservationDrawer(el.getAttribute('data-res-open'));
      });
    });
  }

  async function renderReservas(viewport) {
    try {
      const data = await api('/api/empleado/reservations');
      resState.reservations = data.reservations || [];
      resState.unitLocks = data.unitLocks || [];
      renderReservasBody(viewport);
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, 'AuraEmployee.reload()');
    }
  }

  /* =========================================================================
     MÓDULO 7: VENTAS PROPIAS & REGISTRO COMERCIAL SIMULADO
     ========================================================================= */
  const salesState = {
    sales: [],
    summary: { count: 0, totalRd: 0, avgTicketRd: 0 },
    days: '90',
    search: ''
  };

 
async function openCreateSaleModal(opts = {}) {

    try {

        const [cliRes, vehRes] = await Promise.all([
            api('/api/empleado/clients'),
            api('/api/empleado/vehicles')
        ]);

        const clients = cliRes.clients || [];

        const eligibleVehicles = (vehRes.vehicles || [])
            .filter(v => {

                if (v.status === 'Disponible') return true;

                if (
                    v.status === 'Reservado'
                    && v.activeReservation?.isMine
                ) return true;

                return false;
            });

        const selectedVeh = eligibleVehicles.find(
            v => v.id === opts.vehicleId
        );

        ns.openModal(
            'Cierre comercial operativo',
            'Registrar venta propia (sin pasarela de pago)',
            `

            <form id="emp-new-sale-form"
                class="space-y-3.5 text-xs">

                <div class="p-2.5 rounded border border-[var(--emp-border)] bg-[var(--emp-surface-2)] text-[11.5px] text-[var(--emp-text-sec)]">

                    El cierre comercial vinculará la venta
                    con su oportunidad, cotización y reserva.

                    La unidad pasará a estado
                    <strong>Vendido</strong>.

                </div>

                <div id="emp-new-sale-err"
                    class="hidden p-2.5 rounded border border-[#DA291C]/40 bg-[#DA291C]/10 text-[#DA291C]">
                </div>

                <!-- CLIENTE -->

                <div class="space-y-1">

                    <label class="font-medium block">
                        Cliente comprador *
                    </label>

                    <select id="emp-sale-client-select"
                        name="clientId"
                        required
                        class="emp-select">

                        <option value="">
                            Seleccionar cliente...
                        </option>

                        ${clients.map(c => `
                            <option value="${esc(c.id)}"
                                ${opts.clientId === c.id ? 'selected' : ''}>

                                ${esc(c.name)}
                                (${esc(c.email)})

                            </option>
                        `).join('')}

                    </select>

                </div>

                <!-- VEHÍCULO -->

                <div class="space-y-1">

                    <label class="font-medium block">
                        Unidad (Disponible o con tu reserva activa) *
                    </label>

                    <select id="emp-sale-veh-select"
                        name="vehicleId"
                        required
                        class="emp-select">

                        <option value="">
                            Seleccionar vehículo...
                        </option>

                        ${eligibleVehicles.map(v => `
                            <option
                                value="${esc(v.id)}"
                                data-price="${esc(String(v.priceNumeric))}"
                                ${opts.vehicleId === v.id ? 'selected' : ''}>

                                ${esc(v.title)}
                                · ${formatRd(v.priceNumeric)}

                            </option>
                        `).join('')}

                    </select>

                </div>

                <!-- VINCULACIÓN COMERCIAL -->

                <div class="emp-card-subtle p-3.5 space-y-3">

                    <div>

                        <h4 class="font-semibold text-sm">
                            Expediente comercial asociado
                        </h4>

                        <p class="text-[11px] text-[var(--emp-text-muted)]">
                            Selecciona la oportunidad correspondiente
                            a esta adquisición.
                        </p>

                    </div>

                    <div class="space-y-1">

                        <label class="font-medium block">
                            Oportunidad comercial *
                        </label>

                        <select
                            id="emp-sale-opportunity-select"
                            name="opportunityId"
                            required
                            disabled
                            class="emp-select">

                            <option value="">
                                Selecciona cliente y vehículo
                            </option>

                        </select>

                    </div>

                    <div
                        id="emp-sale-opportunity-info"
                        class="hidden space-y-2">

                        <div class="p-2.5 rounded border border-[var(--emp-border)]">

                            <div class="text-[var(--emp-text-muted)]">
                                Cotización formal
                            </div>

                            <div id="emp-sale-quote-status"
                                class="font-medium mt-1">
                                —
                            </div>

                        </div>

                        <div class="p-2.5 rounded border border-[var(--emp-border)]">

                            <div class="text-[var(--emp-text-muted)]">
                                Reserva de compra
                            </div>

                            <div id="emp-sale-reservation-status"
                                class="font-medium mt-1">
                                —
                            </div>

                        </div>

                        <div class="p-2.5 rounded border border-[var(--emp-border)]">

                            <div class="text-[var(--emp-text-muted)]">
                                Financiamiento
                            </div>

                            <div id="emp-sale-financing-status"
                                class="font-medium mt-1">
                                —
                            </div>

                        </div>

                    </div>

                    <p id="emp-sale-opportunity-help"
                        role="status"
                        class="text-[11px] text-[var(--emp-text-muted)]">

                        Selecciona un cliente y un vehículo.

                    </p>

                </div>

                <!-- PRECIO Y MODALIDAD -->

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">

                    <div class="space-y-1">

                        <label class="font-medium block">
                            Precio de cierre (RD$) *
                        </label>

                        <input
                            id="emp-sale-price-input"
                            name="salePrice"
                            type="number"
                            min="100000"
                            step="0.01"
                            value="${selectedVeh ? selectedVeh.priceNumeric : ''}"
                            required
                            class="emp-input font-mono-emp">

                    </div>

                    <div class="space-y-1">

                        <label class="font-medium block">
                            Modalidad de cierre *
                        </label>

                        <select
                            id="emp-sale-payment-method"
                            name="paymentMethod"
                            required
                            class="emp-select">

                            <option value="Financiamiento Bancario">
                                Financiamiento Bancario
                            </option>

                            <option value="Transferencia Corporativa">
                                Transferencia Corporativa
                            </option>

                            <option value="Contado / Cheque Certificado">
                                Contado / Cheque Certificado
                            </option>

                            <option value="Trade-in + Financiamiento">
                                Trade-in + Financiamiento
                            </option>

                        </select>

                    </div>

                </div>

                <!-- OBSERVACIONES -->

                <div class="space-y-1">

                    <label class="font-medium block">
                        Notas de cierre comercial
                    </label>

                    <textarea
                        name="notes"
                        rows="3"
                        maxlength="1000"
                        placeholder="Detalles de la operación comercial..."
                        class="emp-textarea">
                    </textarea>

                </div>

                <div class="flex justify-end gap-2 pt-2 border-t border-[var(--emp-border)]">

                    <button type="button"
                        onclick="AuraEmployee.closeModal()"
                        class="emp-btn">

                        Cancelar

                    </button>

                    <button
                        id="emp-sale-submit"
                        type="submit"
                        disabled
                        class="emp-btn emp-btn-primary">

                        Registrar cierre comercial

                    </button>

                </div>

            </form>

        `);

        const form = document.getElementById('emp-new-sale-form');

        if (!form) return;

        const clientSel = form.querySelector('#emp-sale-client-select');
        const vehSel = form.querySelector('#emp-sale-veh-select');
        const oppSel = form.querySelector('#emp-sale-opportunity-select');
        const priceInp = form.querySelector('#emp-sale-price-input');
        const paymentSel = form.querySelector('#emp-sale-payment-method');

        const infoBox = form.querySelector('#emp-sale-opportunity-info');
        const help = form.querySelector('#emp-sale-opportunity-help');
        const errBox = form.querySelector('#emp-new-sale-err');
        const submitBtn = form.querySelector('#emp-sale-submit');

        const quoteStatus = form.querySelector('#emp-sale-quote-status');
        const reservationStatus = form.querySelector('#emp-sale-reservation-status');
        const financingStatus = form.querySelector('#emp-sale-financing-status');

        let opportunities = [];
        let requestVersion = 0;
        let loading = false;
        let submitting = false;

        const stages = [
            '',
            'Identificada',
            'Cliente calificado',
            'Necesidades identificadas',
            'Vehículo seleccionado',
            'Negociación',
            'Propuesta comercial',
            'Decisión pendiente'
        ];

        function showError(message) {

            errBox.textContent = message;
            errBox.classList.remove('hidden');

        }

        function hideError() {

            errBox.textContent = '';
            errBox.classList.add('hidden');

        }

        function setHelp(message, error = false) {

            help.textContent = message;

            help.style.color = error
                ? '#DA291C'
                : 'var(--emp-text-muted)';

        }

        function selectedOpportunity() {

            return opportunities.find(
                o => String(o.id) === oppSel.value
            );

        }

        function validateCommercialConditions(o) {

            if (!o) {
                return 'Selecciona una oportunidad comercial.';
            }

            if (
                o.quoteId
                && !['Aceptada', 'Convertida'].includes(o.quoteStatus)
            ) {
                return 'El cliente debe aceptar la cotización.';
            }

            if (
                o.quoteId
                && o.quoteStatus === 'Aceptada'
                && !(Date.parse(o.quoteExpiresAt) > Date.now())
            ) {
                return 'La cotización ha vencido.';
            }

            const currentVehicle = eligibleVehicles.find(
                v => String(v.id) === vehSel.value
            );

            if (
                currentVehicle?.status === 'Reservado'
                && !o.reservationId
            ) {
                return 'Vincula la reserva con la oportunidad.';
            }

            if (
                o.reservationId
                && (
                    o.reservationStatus !== 'CONFIRMADA'
                    || !(Date.parse(o.reservationExpiresAt) > Date.now())
                )
            ) {
                return 'La reserva no está activa o ha vencido.';
            }

            const price = Number(priceInp.value);

            if (!Number.isFinite(price) || price < 100000) {
                return 'Introduce un precio de cierre válido.';
            }

            const financed = [
                'Financiamiento Bancario',
                'Trade-in + Financiamiento'
            ].includes(paymentSel.value);

            if (financed) {

                if (!o.financingId) {
                    return 'La oportunidad no tiene financiamiento.';
                }

                if (
                    o.financingStatus !== 'Aprobado por Banco'
                ) {
                    return 'El financiamiento debe estar aprobado por el banco.';
                }

                if (Number(o.financingPrice) !== price) {
                    return 'El precio no coincide con el financiamiento aprobado.';
                }

            }

            return null;

        }

        function renderCommercialInfo() {

            const o = selectedOpportunity();

            infoBox.classList.toggle('hidden', !o);

            submitBtn.disabled = true;

            if (loading) return;

            if (!o) {

                setHelp(
                    'Selecciona una oportunidad comercial válida.'
                );

                return;
            }

            quoteStatus.textContent = o.quoteId
                ? `COT-${o.quoteNumber} · ${o.quoteStatus}`
                : 'Sin cotización vinculada';

            reservationStatus.textContent = o.reservationId
                ? `${o.reservationCode} · ${o.reservationStatus}`
                : 'Sin reserva vinculada';

            financingStatus.textContent =
                o.financingStatus || 'Sin evaluación financiera';

            const problem = validateCommercialConditions(o);

            if (problem) {

                setHelp(problem, true);
                return;

            }

            setHelp('Expediente listo para el cierre comercial.');

            submitBtn.disabled = submitting;

        }

        async function loadSaleOpportunities() {

            const version = ++requestVersion;

            loading = false;

            opportunities = [];

            oppSel.disabled = true;
            submitBtn.disabled = true;

            infoBox.classList.add('hidden');

            oppSel.replaceChildren(
                new Option(
                    'Selecciona cliente y vehículo',
                    ''
                )
            );

            hideError();

            if (!clientSel.value || !vehSel.value) {

                setHelp('Selecciona un cliente y un vehículo.');
                return;

            }

            loading = true;

            oppSel.replaceChildren(
                new Option('Cargando oportunidades...', '')
            );

            setHelp('Consultando expedientes comerciales...');

            try {

                const url =
                    '/api/empleado/sale-opportunities'
                    + '?clientId='
                    + encodeURIComponent(clientSel.value)
                    + '&vehicleId='
                    + encodeURIComponent(vehSel.value);

                const data = await api(url);

                if (
                    version !== requestVersion
                    || !form.isConnected
                ) return;

                opportunities = data.opportunities || [];

                oppSel.replaceChildren(
                    new Option('Seleccionar oportunidad...', '')
                );

                for (const o of opportunities) {

                    const stage = stages[Number(o.etapa)]
                        || 'En seguimiento';

                    oppSel.add(new Option(
                        `Expediente ${o.codigo} · ${stage}`,
                        String(o.id)
                    ));

                }

                if (!opportunities.length) {

                    setHelp(
                        'No hay oportunidades abiertas para este cliente y vehículo.',
                        true
                    );

                    return;
                }

                oppSel.disabled = false;

                if (
                    opts.opportunityId
                    && opportunities.some(
                        o => String(o.id) === String(opts.opportunityId)
                    )
                ) {

                    oppSel.value = String(opts.opportunityId);

                } else if (opportunities.length === 1) {

                    oppSel.value = String(opportunities[0].id);

                }

                loading = false;

                renderCommercialInfo();

            } catch (err) {

                if (
                    version !== requestVersion
                    || !form.isConnected
                ) return;

                showError(err.message);

                setHelp(
                    'No fue posible consultar las oportunidades.',
                    true
                );

            } finally {

                if (version === requestVersion) {
                    loading = false;
                }

            }

        }

        // Eventos de los selectores.

        clientSel.addEventListener(
            'change',
            loadSaleOpportunities
        );

        vehSel.addEventListener('change', () => {

            const opt = vehSel.selectedOptions[0];

            priceInp.value =
                opt?.getAttribute('data-price') || '';

            loadSaleOpportunities();

        });

        oppSel.addEventListener(
            'change',
            renderCommercialInfo
        );

        paymentSel.addEventListener(
            'change',
            renderCommercialInfo
        );

        priceInp.addEventListener(
            'input',
            renderCommercialInfo
        );

        // Registrar la venta.

        form.addEventListener('submit', async e => {

            e.preventDefault();

            hideError();

            if (loading || submitting) return;

            const problem = validateCommercialConditions(
                selectedOpportunity()
            );

            if (problem) {

                showError(problem);
                return;

            }

            if (!form.reportValidity()) return;

            const payload = Object.fromEntries(
                new FormData(form).entries()
            );

            payload.salePrice = Number(payload.salePrice);

            if (!window.confirm(
                '¿Confirmas el cierre comercial? '
                + 'La unidad pasará a estado Vendido.'
            )) return;

            try {

                submitting = true;

                submitBtn.disabled = true;

                submitBtn.textContent =
                    'Registrando cierre...';

                const res = await withLock(
                    'create-sale',
                    () => api('/api/empleado/sales', {

                        method: 'POST',

                        body: JSON.stringify(payload)

                    })
                );

                if (!res) return;

                ns.closeModal();

                ns.toast(
                    `Cierre ${res.sale.code} registrado exitosamente.`
                );

                if (ns.state?.activeModule === 'ventas') {

                    ns.reload();

                }

            } catch (err) {

                showError(err.message);

            } finally {

                submitting = false;

                submitBtn.textContent =
                    'Registrar cierre comercial';

                renderCommercialInfo();

            }

        });

        await loadSaleOpportunities();

    } catch (err) {

        ns.toast(err.message, 'error');

    }

}


 
function openSaleDetailDrawer(saleId) {

    const s = salesState.sales.find(
        x => x.id === saleId
    );

    if (!s) return;


    ns.openDrawer({

        crumb: ['Ventas propias', s.code],

        title: s.vehicleTitle,

        headActionsHtml:
            `<span class="emp-tag emp-tag--green">
                Cierre Propio
            </span>`,

        bodyHtml: `

            <div class="p-5 overflow-y-auto flex-1 space-y-4 text-xs">

                <div class="emp-card-subtle p-4 space-y-1.5">

                    <div class="flex items-center justify-between">

                        <span class="font-mono-emp font-semibold">
                            ${esc(s.code)}
                        </span>

                        <span class="font-mono-emp text-[var(--emp-text-muted)]">
                            ${formatDateTime(s.soldAt)}
                        </span>

                    </div>

                    <div class="font-display-emp font-bold text-2xl tabular-nums">
                        ${formatRd(s.salePrice)}
                    </div>

                    <div class="text-[var(--emp-text-muted)]">
                        ${esc(s.paymentMethod)}
                        · ${esc(s.showroom)}
                    </div>

                </div>


                <!-- RESUMEN COMERCIAL -->

                <div class="emp-card p-4 space-y-2">

                    <h4 class="font-display-emp font-semibold text-sm">
                        Resumen comercial de la operación
                    </h4>

                    <dl class="divide-y divide-[var(--emp-border-soft)]">

                        <div class="py-1.5 flex justify-between gap-2">
                            <dt class="text-[var(--emp-text-muted)]">
                                Cliente
                            </dt>
                            <dd class="font-medium">
                                ${esc(s.clientName)}
                            </dd>
                        </div>

                        <div class="py-1.5 flex justify-between gap-2">
                            <dt class="text-[var(--emp-text-muted)]">
                                Asesor responsable
                            </dt>
                            <dd class="font-medium">
                                ${esc(s.advisorName)}
                            </dd>
                        </div>

                        <div class="py-1.5 flex justify-between gap-2">
                            <dt class="text-[var(--emp-text-muted)]">
                                Marca
                            </dt>
                            <dd class="font-medium">
                                ${esc(s.vehicleBrand)}
                            </dd>
                        </div>

                        <div class="py-1.5 flex justify-between gap-2">
                            <dt class="text-[var(--emp-text-muted)]">
                                Naturaleza
                            </dt>
                            <dd class="font-mono-emp">
                                Registro operativo comercial
                            </dd>
                        </div>

                    </dl>

                </div>


                <!-- NOTAS DE CIERRE -->

                <div class="emp-card p-4 space-y-1.5">

                    <h4 class="font-display-emp font-semibold text-sm">
                        Notas de cierre
                    </h4>

                    <p class="text-[var(--emp-text-sec)] leading-relaxed">
                        ${esc(s.notes || 'Sin observaciones adicionales.')}
                    </p>

                </div>


                <!-- GESTIÓN DE ENTREGAS -->

                <section
                    id="emp-sale-delivery-panel"
                    class="emp-card p-4 space-y-4">

                    <p class="text-[var(--emp-text-muted)]">
                        Cargando seguimiento de entrega...
                    </p>

                </section>

            </div>

        `

    });


    const panel = document.getElementById(
        'emp-sale-delivery-panel'
    );

    if (!panel) return;


    const endpoint =
        '/api/mi-aura/entregas/'
        + encodeURIComponent(s.id);


    const stages = [

        'Documentación',

        'Preparación',

        'Entrega programada',

        'Entregado'

    ];


    const labels = {

        'Documentación': 'Documentación legal',

        'Preparación': 'Preparación en taller',

        'Entrega programada': 'Entrega programada',

        'Entregado': 'Vehículo entregado'

    };


    let pending = false;


    function displayError(message) {

        if (!panel.isConnected) return;

        panel.innerHTML = `

            <h4 class="font-semibold text-sm">
                Gestión de documentación y entrega
            </h4>

            <p class="text-[#DA291C]">
                ${esc(message)}
            </p>

            <button
                type="button"
                data-retry-delivery
                class="emp-btn">

                Reintentar

            </button>

        `;

        panel.querySelector(
            '[data-retry-delivery]'
        )?.addEventListener('click', loadDelivery);

    }


    async function loadDelivery() {

        try {

            const data = await api(endpoint);

            if (!panel.isConnected) return;

            renderDelivery(data);

        } catch (err) {

            displayError(err.message);

        }

    }


    function renderDelivery(data) {

        const history = Array.isArray(data.historial)
            ? data.historial
            : [];

        const next = data.siguienteEtapa;

        const completed = new Set(
            history.map(item => item.etapa)
        );


        panel.innerHTML = `

            <div>

                <h4 class="font-display-emp font-semibold text-base">

                    Gestión de documentación y entrega

                </h4>

                <p class="text-[var(--emp-text-muted)] mt-1">

                    Actualiza el seguimiento posterior a la venta.

                </p>

            </div>


            <!-- ESTADO ACTUAL -->

            <div class="emp-card-subtle p-3 space-y-1">

                <span class="text-[var(--emp-text-muted)]">

                    Estado actual

                </span>

                <div class="font-semibold text-sm">

                    ${esc(
                        labels[data.etapaActual]
                        || data.etapaActual
                    )}

                </div>

            </div>


            <!-- PROGRESO -->

            <div class="space-y-2">

                <div class="flex items-center justify-between p-2.5 rounded-lg border border-[var(--emp-border)]">

                    <span class="font-medium">

                        6. Cierre de venta

                    </span>

                    <span class="text-green-500">

                        Registrado

                    </span>

                </div>

                ${stages.map((stage, i) => `

                    <div class="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--emp-border)]">

                        <span class="font-medium">

                            ${i + 7}. ${esc(labels[stage])}

                        </span>

                        <span class="${
                            completed.has(stage)
                                ? 'text-green-500'
                                : next === stage
                                    ? 'text-[#DA291C]'
                                    : 'text-[var(--emp-text-muted)]'
                        }">

                            ${
                                completed.has(stage)
                                    ? 'Registrada'
                                    : next === stage
                                        ? 'Siguiente'
                                        : 'Pendiente'
                            }

                        </span>

                    </div>

                `).join('')}

            </div>


            <!-- FORMULARIO DE ACTUALIZACIÓN -->

            ${data.puedeGestionar && next ? `

                <form
                    id="emp-sale-delivery-form"
                    class="space-y-3 pt-3 border-t border-[var(--emp-border)]">

                    <h4 class="font-semibold text-sm">

                        Actualizar seguimiento

                    </h4>

                    <div class="space-y-1">

                        <label class="font-medium block">

                            Próxima etapa

                        </label>

                        <div class="emp-input">

                            ${esc(labels[next] || next)}

                        </div>

                    </div>


                    ${next === 'Entrega programada' ? `

                        <div class="space-y-1">

                            <label class="font-medium block">

                                Fecha y hora de entrega *

                            </label>

                            <input
                                name="cita"
                                type="datetime-local"
                                required
                                class="emp-input">

                        </div>

                    ` : ''}


                    <div class="space-y-1">

                        <label class="font-medium block">

                            Observaciones *

                        </label>

                        <textarea
                            name="observacion"
                            required
                            maxlength="1500"
                            rows="3"
                            class="emp-textarea"
                            placeholder="Describe las gestiones realizadas..."></textarea>

                        <p class="text-[11px] text-[var(--emp-text-muted)]">
                            Escribe únicamente información apta para compartir con el cliente.
                        </p>

                    </div>

                    <p
                        id="emp-delivery-error"
                        role="alert"
                        class="hidden text-[#DA291C]">
                    </p>

                    <button
                        type="submit"
                        class="emp-btn emp-btn-primary w-full">

                        Guardar actualización

                    </button>

                </form>

            ` : next === 'Entregado' ? `

                <div class="p-3 rounded-lg border border-[var(--emp-border)] text-[var(--emp-text-sec)]">

                    La entrega ha sido programada.

                    La confirmación definitiva corresponde
                    al administrador.

                </div>

            ` : data.etapaActual === 'Entregado' ? `

                <div class="p-3 rounded-lg border border-green-500/30 text-green-500">

                    Vehículo entregado correctamente.
                    El seguimiento está cerrado.

                </div>

            ` : `

                <p class="text-[var(--emp-text-muted)]">

                    No hay actualizaciones disponibles para tu usuario.

                </p>

            `}


            <!-- HISTORIAL -->

            <div class="space-y-3 pt-3 border-t border-[var(--emp-border)]">

                <h4 class="font-semibold text-sm">

                    Historial de seguimiento

                </h4>

                ${history.length ? history.map(item => `

                    <div class="emp-card-subtle p-3 space-y-1.5">

                        <div class="flex items-center justify-between gap-2 flex-wrap">

                            <span class="font-semibold">

                                ${esc(labels[item.etapa] || item.etapa)}

                            </span>

                            <span class="text-[var(--emp-text-muted)]">

                                ${formatDateTime(item.fecha)}

                            </span>

                        </div>

                        <p class="text-[var(--emp-text-sec)] break-words">

                            ${esc(item.nota || '')}

                        </p>

                        ${item.cita ? `

                            <div class="text-green-500">

                                Cita: ${formatDateTime(item.cita)}

                            </div>

                        ` : ''}

                    </div>

                `).join('') : `

                    <p class="text-[var(--emp-text-muted)]">

                        Todavía no hay actualizaciones de entrega.

                    </p>

                `}

                <div class="emp-card-subtle p-3 space-y-1">

                    <strong>

                        Venta registrada

                    </strong>

                    <div class="text-[var(--emp-text-muted)]">

                        ${formatDateTime(s.soldAt)}
                        · ${esc(s.advisorName)}

                    </div>

                </div>

            </div>

        `;


        const form = panel.querySelector(
            '#emp-sale-delivery-form'
        );

        if (!form) return;


        form.addEventListener('submit', async e => {

            e.preventDefault();

            if (pending) return;

            const errBox = form.querySelector(
                '#emp-delivery-error'
            );

            const submit = form.querySelector(
                'button[type="submit"]'
            );

            errBox.classList.add('hidden');

            const fd = new FormData(form);

            const note = String(
                fd.get('observacion') || ''
            ).trim();

            const payload = {

                etapa: next,

                observacion: note

            };


            function showError(message) {

                errBox.textContent = message;

                errBox.classList.remove('hidden');

            }


            if (!note) {

                showError(
                    'Debes escribir una observación.'
                );

                return;

            }


            if (next === 'Entrega programada') {

                const date = new Date(fd.get('cita'));

                if (
                    !Number.isFinite(date.getTime())
                    || date.getTime() <= Date.now()
                ) {

                    showError(
                        'Selecciona una fecha futura.'
                    );

                    return;

                }

                payload.cita = date.toISOString();

            }


            try {

                pending = true;

                submit.disabled = true;

                submit.textContent =
                    'Guardando actualización...';


                await api(endpoint, {

                    method: 'POST',

                    body: JSON.stringify(payload)

                });


                ns.toast(
                    'Seguimiento actualizado correctamente.'
                );


                await loadDelivery();

            } catch (err) {

                showError(err.message);

            } finally {

                pending = false;

                submit.disabled = false;

                submit.textContent =
                    'Guardar actualización';

            }

        });

    }


    loadDelivery();

}


  function renderVentasBody(viewport) {
    const q = salesState.search.trim().toLowerCase();
    const list = salesState.sales.filter((s) => !q || `${s.code} ${s.clientName} ${s.vehicleTitle} ${s.paymentMethod}`.toLowerCase().includes(q));

    viewport.innerHTML = `
      <section class="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div class="emp-card p-4 space-y-1">
          <span class="text-xs text-[var(--emp-text-muted)]">Mis cierres en el período</span>
          <div class="font-display-emp font-bold text-2xl tabular-nums">${salesState.summary.count}</div>
        </div>
        <div class="emp-card p-4 space-y-1">
          <span class="text-xs text-[var(--emp-text-muted)]">Volumen vendido propio</span>
          <div class="font-display-emp font-bold text-2xl tabular-nums">${formatRd(salesState.summary.totalRd)}</div>
        </div>
        <div class="emp-card p-4 space-y-1">
          <span class="text-xs text-[var(--emp-text-muted)]">Ticket promedio personal</span>
          <div class="font-display-emp font-bold text-2xl tabular-nums">${formatRd(salesState.summary.avgTicketRd)}</div>
        </div>
      </section>

      <section class="emp-card p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-display-emp font-semibold text-base">Mis ventas y cierres comerciales</h2>
            <p class="text-xs text-[var(--emp-text-muted)]">Solo se muestran operaciones cerradas por tu usuario. Registro operativo sin pasarela de pago ni costos internos.</p>
          </div>
          <button id="emp-new-sale-btn" type="button" class="emp-btn emp-btn-primary">+ Registrar venta comercial</button>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input id="sales-search" type="search" value="${esc(salesState.search)}" placeholder="Buscar código, cliente o vehículo..." class="emp-input sm:col-span-2">
          <select id="sales-days" aria-label="Período de ventas" class="emp-select">
            <option value="30" ${salesState.days === '30' ? 'selected' : ''}>Últimos 30 días</option>
            <option value="90" ${salesState.days === '90' ? 'selected' : ''}>Últimos 90 días</option>
            <option value="365" ${salesState.days === '365' ? 'selected' : ''}>Últimos 12 meses</option>
            <option value="all" ${salesState.days === 'all' ? 'selected' : ''}>Todo el historial propio</option>
          </select>
        </div>
      </section>

      ${list.length ? `
        <div class="emp-table-wrap">
          <table class="emp-table">
            <thead>
              <tr>
                <th>Código</th>
                <th>Fecha</th>
                <th>Cliente</th>
                <th>Vehículo</th>
                <th>Modalidad</th>
                <th class="text-right">Monto RD$</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${list.map((s) => `
                <tr class="is-clickable" data-sale-open="${esc(s.id)}">
                  <td class="font-mono-emp text-xs font-semibold">${esc(s.code)}</td>
                  <td class="font-mono-emp text-xs">${formatDate(s.soldAt)}</td>
                  <td class="text-xs font-medium">${esc(s.clientName)}</td>
                  <td class="text-xs max-w-[230px] truncate">${esc(s.vehicleTitle)}</td>
                  <td class="text-xs text-[var(--emp-text-muted)]">${esc(s.paymentMethod)}</td>
                  <td class="text-right font-mono-emp text-xs font-semibold tabular-nums">${formatRd(s.salePrice)}</td>
                  <td class="text-right"><button type="button" data-sale-open="${esc(s.id)}" class="emp-btn text-xs py-1 px-2">Detalle</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : renderEmptyState('Sin cierres propios en este período', 'Registre una venta comercial o amplíe el rango de fechas.', `<button type="button" id="emp-empty-sale-btn" class="emp-btn emp-btn-primary">+ Registrar venta</button>`)}
    `;

    viewport.querySelector('#emp-new-sale-btn')?.addEventListener('click', () => openCreateSaleModal());
    viewport.querySelector('#emp-empty-sale-btn')?.addEventListener('click', () => openCreateSaleModal());
    viewport.querySelector('#sales-search')?.addEventListener('input', (e) => {
      salesState.search = e.target.value;
      renderVentasBody(viewport);
      const inp = viewport.querySelector('#sales-search');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });
    viewport.querySelector('#sales-days')?.addEventListener('change', (e) => {
      salesState.days = e.target.value;
      renderVentas(viewport);
    });
    viewport.querySelectorAll('[data-sale-open]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        openSaleDetailDrawer(el.getAttribute('data-sale-open'));
      });
    });
  }

  async function renderVentas(viewport) {
    try {
      const data = await api(`/api/empleado/sales?days=${encodeURIComponent(salesState.days)}`);
      salesState.sales = data.sales || [];
      salesState.summary = data.summary || { count: 0, totalRd: 0, avgTicketRd: 0 };
      renderVentasBody(viewport);
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, 'AuraEmployee.reload()');
    }
  }

  /* =========================================================================
     MÓDULO 8: FINANCIAMIENTO REFERENCIAL (SIMULADOR + EXPEDIENTES)
     ========================================================================= */
  const finState = {
    financing: [],
    statuses: ['Simulación Pública', 'En Evaluación Bancaria', 'Pre-calificado', 'Aprobado por Banco', 'Rechazado'],
    vehicles: [],
    clients: [],
    referenceInterestRate: 8.9,
    defaultDownPaymentPct: 20,
    usdExchangeRate: 60.5,
    sim: {
      vehicleId: '',
      clientId: '',
      currency: 'RD$',
      vehiclePriceRd: 8500000,
      downPaymentPct: 20,
      months: 60,
      annualRatePct: 8.9,
      bankPartner: 'Banco Popular Dominicano',
      notes: ''
    }
  };

  function calcLocalPreview() {
    const priceRd = Math.max(0, Number(finState.sim.vehiclePriceRd) || 0);
    const downRd = Math.round(priceRd * ((Number(finState.sim.downPaymentPct) || 0) / 100));
    const loanRd = Math.max(0, priceRd - downRd);
    const term = Math.max(12, Number(finState.sim.months) || 60);
    const rate = Math.max(0, Number(finState.sim.annualRatePct) || 0);
    const mRate = (rate / 100) / 12;
    let monthlyRd = 0;
    if (loanRd > 0) {
      monthlyRd = mRate > 0
        ? Math.round((loanRd * mRate * Math.pow(1 + mRate, term)) / (Math.pow(1 + mRate, term) - 1))
        : Math.round(loanRd / term);
    }
    const totalPaymentsRd = monthlyRd * term;
    const totalInterestRd = Math.max(0, totalPaymentsRd - loanRd);
    const totalOperationRd = downRd + totalPaymentsRd;
    return { priceRd, downRd, loanRd, monthlyRd, totalInterestRd, totalOperationRd, term, rate };
  }

  function openFinancingDrawer(finId) {
    const item = finState.financing.find((f) => f.id === finId);
    if (!item) return;

    ns.openDrawer({
      crumb: ['Financiamiento', item.code],
      title: `${item.code} · ${item.clientName}`,
      headActionsHtml: statusTag(item.status),
      bodyHtml: `
        <div class="p-5 overflow-y-auto flex-1 space-y-4 text-xs">
          <div class="emp-card-subtle p-4 space-y-1.5">
            <div class="flex items-center justify-between">
              <span class="font-mono-emp font-semibold">${esc(item.code)}</span>
              ${statusTag(item.status)}
            </div>
            <div class="font-display-emp font-bold text-base">${esc(item.vehicleTitle)}</div>
            <div class="text-[var(--emp-text-muted)]">Cuota estimada: <strong class="font-mono-emp text-[var(--emp-text)]">${formatRd(item.estimatedMonthly)}/mes</strong> · ${item.months} meses · ${item.annualRatePct}% ref.</div>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div class="emp-card p-3"><div class="text-[11px] text-[var(--emp-text-muted)]">Precio</div><div class="font-mono-emp font-semibold mt-0.5">${formatRd(item.vehiclePrice)}</div></div>
            <div class="emp-card p-3"><div class="text-[11px] text-[var(--emp-text-muted)]">Inicial (${item.downPaymentPct}%)</div><div class="font-mono-emp font-semibold mt-0.5">${formatRd(item.downPayment)}</div></div>
            <div class="emp-card p-3"><div class="text-[11px] text-[var(--emp-text-muted)]">Monto financiado</div><div class="font-mono-emp font-semibold mt-0.5">${formatRd(item.loanAmount)}</div></div>
          </div>

          <form id="emp-fin-edit-form" class="emp-card p-4 space-y-3">
            <h4 class="font-display-emp font-semibold text-sm">Actualizar estado bancario</h4>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div class="space-y-1">
                <label class="text-[11px] text-[var(--emp-text-muted)] block">Estado del expediente</label>
                <select name="status" class="emp-select">
                  ${finState.statuses.map((st) => `<option value="${esc(st)}" ${item.status === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}
                </select>
              </div>
              <div class="space-y-1">
                <label class="text-[11px] text-[var(--emp-text-muted)] block">Entidad financiera</label>
                <input name="bankPartner" type="text" value="${esc(item.bankPartner || '')}" class="emp-input">
              </div>
              <div class="space-y-1 sm:col-span-2">
                <label class="text-[11px] text-[var(--emp-text-muted)] block">Notas</label>
                <textarea name="notes" rows="2" class="emp-textarea">${esc(item.notes || '')}</textarea>
              </div>
            </div>
            <div class="flex justify-end pt-2 border-t border-[var(--emp-border)]">
              <button type="submit" class="emp-btn emp-btn-primary text-xs">Guardar estado</button>
            </div>
          </form>
        </div>
      `
    });

    const drawerBody = document.getElementById('emp-drawer-body');
    drawerBody?.querySelector('#emp-fin-edit-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api(`/api/empleado/financing/${encodeURIComponent(item.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(Object.fromEntries(fd.entries()))
        });
        ns.toast('Expediente de financiamiento actualizado.');
        ns.closeDrawer();
        ns.reload();
      } catch (err) {
        ns.toast(err.message, 'error');
      }
    });
  }

  function updateFinancingPreviewDOM(viewport) {
    const p = calcLocalPreview();
    const rateUsd = finState.usdExchangeRate || 60.5;
    const isUsd = finState.sim.currency === 'USD';
    const fmtMain = (rd) => (isUsd ? formatUsd(rd / rateUsd) : formatRd(rd));
    const fmtAlt = (rd) => (isUsd ? formatRd(rd) : formatUsd(rd / rateUsd));

    const set = (id, val) => {
      const el = viewport.querySelector(id);
      if (el) el.textContent = val;
    };
    set('#fin-out-monthly', fmtMain(p.monthlyRd));
    set('#fin-out-monthly-alt', `Equivalente aprox. ${fmtAlt(p.monthlyRd)}/mes`);
    set('#fin-out-loan', fmtMain(p.loanRd));
    set('#fin-out-down', fmtMain(p.downRd));
    set('#fin-out-interest', fmtMain(p.totalInterestRd));
    set('#fin-out-total', fmtMain(p.totalOperationRd));
    set('#fin-pct-label', `${Math.round(finState.sim.downPaymentPct)}%`);
  }


async function cargarOportunidadesFinanciamiento(viewport) {

    const select = viewport.querySelector(
        '#fin-opportunity'
    );

    const help = viewport.querySelector(
        '#fin-opportunity-help'
    );

    if (!select) return;

    const clienteId = finState.sim.clientId;
    const vehiculoId = finState.sim.vehicleId;
    const months = finState.sim.months;

    const seleccionAnterior =
        finState.sim.opportunityId || '';

    const solicitud = Symbol();

    select.finRequest = solicitud;

    select.finPriceReady = false;

    select.onchange = null;

    function vigente() {

        return viewport.querySelector(
            '#fin-opportunity'
        ) === select

        && select.finRequest === solicitud

        && finState.sim.clientId === clienteId

        && finState.sim.vehicleId === vehiculoId

        && finState.sim.months === months;

    }

    function mostrarMensaje(mensaje) {

        select.replaceChildren(
            new Option(mensaje, '')
        );

        select.disabled = true;

    }

    function actualizarPrecio(precio) {

        finState.sim.vehiclePriceRd = Number(precio) || 0;

        const priceInput = viewport.querySelector(
            '#fin-price'
        );

        const downInput = viewport.querySelector(
            '#fin-down-amount'
        );

        if (priceInput) {

            priceInput.value =
                finState.sim.vehiclePriceRd;

            priceInput.readOnly = true;

        }

        if (downInput) {

            downInput.value = Math.round(

                finState.sim.vehiclePriceRd *

                (finState.sim.downPaymentPct / 100)

            );

        }

        updateFinancingPreviewDOM(viewport);

    }

    actualizarPrecio(0);

    if (!vehiculoId) {

        finState.sim.opportunityId = '';

        mostrarMensaje(
            'Selecciona un vehículo'
        );

        if (help) {
            help.textContent =
                'Selecciona una unidad para consultar su precio.';
        }

        return;

    }

    mostrarMensaje('Consultando precio comercial...');

    try {

        const params = new URLSearchParams({

            vehiculo_id: vehiculoId,

            meses: String(months || 60)

        });

        if (clienteId) {

            params.set('cliente_id', clienteId);

        }

        const data = await api(

            `/api/oportunidades/financiamiento?${params}`

        );

        if (!vigente()) return;

        const items = Array.isArray(data.items)
            ? data.items
            : [];

        const price = Number(data.vehiclePriceRd);

        if (!Number.isFinite(price) || price <= 0) {

            throw new Error(
                'No se pudo obtener el precio comercial.'
            );

        }

        if (data.annualRatePct == null) {

            throw new Error(
                'El plazo seleccionado no está habilitado.'
            );

        }

        finState.sim.annualRatePct = Number(
            data.annualRatePct
        );

        const rateInput = viewport.querySelector(
            '#fin-rate'
        );

        if (rateInput) {

            rateInput.value =
                finState.sim.annualRatePct;

            rateInput.readOnly = true;

        }

        // Prospecto general, sin oportunidad.

        if (!clienteId) {

            finState.sim.opportunityId = '';

            mostrarMensaje(
                'Prospecto general'
            );

            if (data.vehicleStatus !== 'DISPONIBLE') {

                if (help) {

                    help.textContent =
                        'Esta unidad requiere un expediente comercial válido.';

                }

                return;

            }

            actualizarPrecio(price);

            select.finPriceReady = true;

            if (help) {

                help.textContent = data.hasPromotion

                    ? `Promoción vigente: ${data.promotionName || ''}`

                    : 'Precio comercial vigente del inventario.';

            }

            return;

        }

        // Cliente asignado.

        if (!items.length) {

            finState.sim.opportunityId = '';

            mostrarMensaje(
                'No hay oportunidades disponibles'
            );

            if (help) {

                help.textContent =
                    'Crea una oportunidad para este cliente y vehículo.';

            }

            return;

        }

        select.replaceChildren(

            new Option(
                'Selecciona una oportunidad',
                ''
            )

        );

        items.forEach(o => {

            const cotizacion = o.numero_cotizacion

                ? ` · COT-${o.numero_cotizacion}`

                : '';

            const option = new Option(

                `${o.codigo} · ${o.etapaNombre}${cotizacion}`,

                o.id

            );

            select.appendChild(option);

        });

        select.disabled = false;

        function aplicarOportunidad() {

            if (!vigente()) return;

            select.finPriceReady = false;

            finState.sim.opportunityId =
                select.value || '';

            const opportunity = items.find(

                o => o.id === select.value

            );

            if (!opportunity) {

                actualizarPrecio(0);

                if (help) {

                    help.textContent =
                        'Selecciona la oportunidad comercial.';

                }

                return;

            }

            if (
                !opportunity.financingEligible ||
                !(Number(opportunity.financingPriceRd) > 0)
            ) {

                actualizarPrecio(0);

                if (help) {

                    help.textContent =
                        opportunity.financingError ||
                        'Oportunidad no disponible para financiamiento.';

                }

                return;

            }

            actualizarPrecio(
                opportunity.financingPriceRd
            );

            select.finPriceReady = true;

            if (help) {

                help.textContent =

                    `${opportunity.priceSource} · ` +

                    formatRd(
                        opportunity.financingPriceRd
                    );

            }

        }

        const anteriorValida = items.some(

            o => o.id === seleccionAnterior

        );

        if (anteriorValida) {

            select.value = seleccionAnterior;

        } else if (items.length === 1) {

            select.value = items[0].id;

        } else {

            select.value = '';

        }

        select.onchange = aplicarOportunidad;

        aplicarOportunidad();

    } catch (err) {

        if (!vigente()) return;

        select.finPriceReady = false;

        finState.sim.opportunityId = '';

        mostrarMensaje(
            'Error al consultar el precio'
        );

        actualizarPrecio(0);

        if (help) {

            help.textContent = err.message;

        }

    }

}






  function renderFinanciamientoBody(viewport) {
    const eligibleVehicles = finState.vehicles.filter((v) => v.status !== 'Vendido');
    const downRdExact = Math.round((finState.sim.vehiclePriceRd || 0) * (finState.sim.downPaymentPct / 100));

    viewport.innerHTML = `
      <section class="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <!-- Simulador interactivo -->
        <form id="emp-fin-sim-form" class="xl:col-span-7 emp-card p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--emp-border)] pb-3">
            <div>
              <h2 class="font-display-emp font-semibold text-base">Simulador comercial de financiamiento</h2>
              <p class="text-xs text-[var(--emp-text-muted)]">Cálculo referencial para cotizaciones rápidas con clientes</p>
            </div>
            <div class="flex items-center p-0.5 rounded-md border border-[var(--emp-border)] bg-[var(--emp-surface-2)] text-xs font-mono-emp">
              <button type="button" data-fin-curr="RD$" class="px-2.5 py-1 rounded ${finState.sim.currency === 'RD$' ? 'bg-[var(--emp-surface)] font-semibold border border-[var(--emp-border)]' : 'text-[var(--emp-text-muted)]'}">RD$</button>
              <button type="button" data-fin-curr="USD" class="px-2.5 py-1 rounded ${finState.sim.currency === 'USD' ? 'bg-[var(--emp-surface)] font-semibold border border-[var(--emp-border)]' : 'text-[var(--emp-text-muted)]'}">USD</button>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div class="space-y-1">
              <label for="fin-vehicle" class="font-medium block">Vehículo de inventario (Obligatorio para guardar) *</label>
              <select id="fin-vehicle" class="emp-select">
                <option value="">Solo previsualización referencial (sin guardar)</option>
                ${eligibleVehicles.map((v) => `<option value="${esc(v.id)}" ${finState.sim.vehicleId === v.id ? 'selected' : ''}>${esc(v.title)} (${formatRd(v.priceNumeric)})</option>`).join('')}
              </select>
            </div>
            <div class="space-y-1">
              <label for="fin-client" class="font-medium block">Cliente (Opcional)</label>
              <select id="fin-client" class="emp-select">
                <option value="">Prospecto general</option>
                ${finState.clients.map((c) => `<option value="${esc(c.id)}" ${finState.sim.clientId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
            </div>

<div class="space-y-1 sm:col-span-2">

    <label for="fin-opportunity" class="font-medium block">
        Oportunidad comercial
    </label>

    <select id="fin-opportunity" class="emp-select" disabled>

        <option value="">
            Selecciona un cliente y un vehículo
        </option>

    </select>

    <p id="fin-opportunity-help"
       class="text-[11px] text-[var(--emp-text-muted)]">

        Vincula el financiamiento con una adquisición.

    </p>

</div>


            <div class="space-y-1">
              <label for="fin-price" class="font-medium block">Valor del vehículo (RD$)</label>
              <input id="fin-price" type="number" min="0" step="0.01" value="${finState.sim.vehiclePriceRd}" class="emp-input font-mono-emp" readonly>
            </div>
            <div class="space-y-1">
              <label for="fin-rate" class="font-medium block">Tasa anual referencial (%)</label>
              <input id="fin-rate" type="number" min="0" max="45" step="0.01" value="${finState.sim.annualRatePct}" class="emp-input font-mono-emp" readonly>
            </div>
          </div>

          <div class="space-y-2 text-xs">
            <div class="flex items-center justify-between">
              <label for="fin-down-amount" class="font-medium">Inicial / Abono (<span id="fin-pct-label" class="font-mono-emp">${Math.round(finState.sim.downPaymentPct)}%</span>)</label>
              <input id="fin-down-amount" type="number" min="0" step="1" value="${downRdExact}" class="emp-input w-44 text-right font-mono-emp py-1">
            </div>
            <input id="fin-down-slider" aria-label="Porcentaje de inicial" type="range" min="0" max="85" step="1" value="${Math.round(finState.sim.downPaymentPct)}" class="w-full accent-[#DA291C]">
          </div>

          <div class="space-y-1.5 text-xs">
            <label class="font-medium block">Plazo en meses</label>
            <div class="flex flex-wrap gap-2">
              ${[24, 36, 48, 60, 72].map((m) => `
                <button type="button" data-fin-months="${m}" class="emp-btn font-mono-emp ${finState.sim.months === m ? 'emp-btn-primary' : ''}">${m} meses</button>
              `).join('')}
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div class="space-y-1">
              <label for="fin-bank" class="font-medium block">Entidad bancaria sugerida</label>
              <input id="fin-bank" type="text" value="${esc(finState.sim.bankPartner)}" class="emp-input">
            </div>
            <div class="space-y-1">
              <label class="font-medium block">Nota para expediente</label>
              <input id="fin-notes" type="text" value="${esc(finState.sim.notes)}" placeholder="Observación referencial..." class="emp-input">
            </div>
          </div>

          ${!finState.sim.vehicleId ? `
            <div class="p-2.5 rounded-md border border-[var(--emp-amber)]/40 bg-[var(--emp-amber)]/10 text-[11px] text-[var(--emp-text-sec)]">
              Modo vista previa: debes seleccionar un vehículo del inventario para guardar la simulación en expediente.
            </div>
          ` : ''}

          <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--emp-border)]">
            <span class="text-[11px] text-[var(--emp-text-muted)]">Tasa cambio ref.: RD$ ${finState.usdExchangeRate} / USD</span>
            <button id="fin-save-btn" type="submit" ${!finState.sim.vehicleId ? 'disabled' : ''} class="emp-btn emp-btn-primary ${!finState.sim.vehicleId ? 'opacity-50 cursor-not-allowed' : ''}">Calcular y guardar en expediente</button>
          </div>
        </form>

        <!-- Resultado referencial -->
        <div class="xl:col-span-5 emp-card p-5 flex flex-col justify-between space-y-4">
          <div class="space-y-4">
            <div class="flex items-center justify-between">
              <span class="font-mono-emp text-[10.5px] uppercase tracking-wider text-[var(--emp-amber)] font-semibold">Cotización referencial</span>
              <span class="emp-tag">Estimado</span>
            </div>
            <div>
              <div class="text-xs text-[var(--emp-text-muted)]">Cuota mensual estimada</div>
              <div id="fin-out-monthly" class="font-display-emp font-bold text-3xl tabular-nums mt-0.5">—</div>
              <div id="fin-out-monthly-alt" class="font-mono-emp text-xs text-[var(--emp-text-muted)] mt-1">—</div>
            </div>

            <dl class="divide-y divide-[var(--emp-border-soft)] text-xs pt-2 border-t border-[var(--emp-border)]">
              <div class="py-2 flex justify-between"><dt class="text-[var(--emp-text-muted)]">Monto a financiar</dt><dd id="fin-out-loan" class="font-mono-emp font-semibold tabular-nums">—</dd></div>
              <div class="py-2 flex justify-between"><dt class="text-[var(--emp-text-muted)]">Inicial / Abono</dt><dd id="fin-out-down" class="font-mono-emp tabular-nums">—</dd></div>
              <div class="py-2 flex justify-between"><dt class="text-[var(--emp-text-muted)]">Intereses totales est.</dt><dd id="fin-out-interest" class="font-mono-emp tabular-nums">—</dd></div>
              <div class="py-2 flex justify-between"><dt class="text-[var(--emp-text-muted)]">Total estimado operación</dt><dd id="fin-out-total" class="font-mono-emp font-semibold tabular-nums">—</dd></div>
            </dl>
          </div>

          <div class="emp-card-subtle p-3 text-[11px] text-[var(--emp-text-muted)] leading-relaxed">
            <strong>Aviso comercial:</strong> Simulación referencial / estimada sujeta a evaluación crediticia, seguro vehicular y condiciones finales de la entidad financiera.
          </div>
        </div>
      </section>

      <!-- Expedientes guardados -->
      <section class="emp-card overflow-hidden">
        <div class="px-4 py-3 border-b border-[var(--emp-border)] flex items-center justify-between">
          <h3 class="font-display-emp font-semibold text-sm">Solicitudes y simulaciones guardadas</h3>
          <span class="font-mono-emp text-xs text-[var(--emp-text-muted)]">${finState.financing.length} expedientes</span>
        </div>
        ${finState.financing.length ? `
          <div class="overflow-x-auto">
            <table class="emp-table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Cliente</th>
                  <th>Vehículo</th>
                  <th>Banco / Entidad</th>
                  <th>Plazo</th>
                  <th>Cuota est.</th>
                  <th>Estado</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                ${finState.financing.map((f) => `
                  <tr class="is-clickable" data-fin-open="${esc(f.id)}">
                    <td class="font-mono-emp text-xs font-semibold">${esc(f.code)}</td>
                    <td class="text-xs font-medium">${esc(f.clientName)}</td>
                    <td class="text-xs max-w-[200px] truncate">${esc(f.vehicleTitle)}</td>
                    <td class="text-xs text-[var(--emp-text-muted)]">${esc(f.bankPartner)}</td>
                    <td class="font-mono-emp text-xs">${f.months}m · ${f.annualRatePct}%</td>
                    <td class="font-mono-emp text-xs font-semibold tabular-nums">${formatRd(f.estimatedMonthly)}</td>
                    <td>${statusTag(f.status)}</td>
                    <td class="text-right"><button type="button" data-fin-open="${esc(f.id)}" class="emp-btn text-xs py-1 px-2">Gestionar</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div class="p-8 text-center text-xs text-[var(--emp-text-muted)]">Aún no hay simulaciones de financiamiento registradas.</div>`}
      </section>
    `;

    
updateFinancingPreviewDOM(viewport);

// Cargar las oportunidades comerciales.
cargarOportunidadesFinanciamiento(viewport);


// Selector de moneda.
viewport.querySelectorAll('[data-fin-curr]').forEach((btn) => {
  btn.addEventListener('click', () => {
    finState.sim.currency = btn.getAttribute('data-fin-curr');
    renderFinanciamientoBody(viewport);
  });
});


    viewport.querySelectorAll('[data-fin-months]').forEach((btn) => {
      btn.addEventListener('click', () => {
        finState.sim.months = Number(btn.getAttribute('data-fin-months')) || 60;
        renderFinanciamientoBody(viewport);
      });
    });

 
viewport.querySelector('#fin-vehicle')
    ?.addEventListener('change', (e) => {

        finState.sim.vehicleId = e.target.value;

        finState.sim.opportunityId = '';

        const v = finState.vehicles.find(
            x => x.id === e.target.value
        );

        if (v) {

            finState.sim.vehiclePriceRd =
                Number(v.priceNumeric)
                || finState.sim.vehiclePriceRd;
        }

        renderFinanciamientoBody(viewport);
    });


viewport.querySelector('#fin-client')
    ?.addEventListener('change', (e) => {

        finState.sim.clientId = e.target.value;

        finState.sim.opportunityId = '';

        cargarOportunidadesFinanciamiento(viewport);

    });

    
    viewport.querySelector('#fin-price')?.addEventListener('input', (e) => {
      finState.sim.vehiclePriceRd = Math.max(0, Number(e.target.value) || 0);
      const downInp = viewport.querySelector('#fin-down-amount');
      if (downInp) downInp.value = Math.round(finState.sim.vehiclePriceRd * (finState.sim.downPaymentPct / 100));
      updateFinancingPreviewDOM(viewport);
    });

    viewport.querySelector('#fin-rate')?.addEventListener('input', (e) => {
      finState.sim.annualRatePct = Math.max(0, Number(e.target.value) || 0);
      updateFinancingPreviewDOM(viewport);
    });

    viewport.querySelector('#fin-down-slider')?.addEventListener('input', (e) => {
      finState.sim.downPaymentPct = Number(e.target.value) || 20;
      const downInp = viewport.querySelector('#fin-down-amount');
      if (downInp) downInp.value = Math.round(finState.sim.vehiclePriceRd * (finState.sim.downPaymentPct / 100));
      updateFinancingPreviewDOM(viewport);
    });

    viewport.querySelector('#fin-down-amount')?.addEventListener('input', (e) => {
      const amt = Math.max(0, Number(e.target.value) || 0);
      if (finState.sim.vehiclePriceRd > 0) {
        finState.sim.downPaymentPct = Math.min(90, Math.max(0, (amt / finState.sim.vehiclePriceRd) * 100));
      }
      const slider = viewport.querySelector('#fin-down-slider');
      if (slider) slider.value = String(Math.round(finState.sim.downPaymentPct));
      updateFinancingPreviewDOM(viewport);
    });

   viewport.querySelector('#emp-fin-sim-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const priceSelector = viewport.querySelector(
        '#fin-opportunity'
    );

    if (!priceSelector?.finPriceReady) {

        ns.toast(
            'Debes consultar y confirmar el precio comercial antes de guardar.',
            'error'
        );

        return;

    }


if (finState.sim.clientId) {

    const selector = viewport.querySelector(
        '#fin-opportunity'
    );

    if (!selector || selector.disabled || !selector.value) {

        ns.toast(
            'Debes seleccionar una oportunidad comercial antes de guardar.',
            'error'
        );

        return;
    }

    finState.sim.opportunityId = selector.value;

}


      finState.sim.bankPartner = viewport.querySelector('#fin-bank')?.value || 'Por definir';
      finState.sim.notes = viewport.querySelector('#fin-notes')?.value || '';
      const v = finState.vehicles.find((x) => x.id === finState.sim.vehicleId);
      const c = finState.clients.find((x) => x.id === finState.sim.clientId);
      try {
        const res = await withLock('fin-save', () =>
          api('/api/empleado/financing/simulate', {
            method: 'POST',
            body: JSON.stringify({
    vehicleId: finState.sim.vehicleId,
    clientId: finState.sim.clientId || null,
    opportunityId: finState.sim.opportunityId || null,
    clientName: c ? c.name : 'Cotización Prospecto',
              vehicleTitle: v ? v.title : 'Unidad Aura Motors',
              vehiclePrice: finState.sim.vehiclePriceRd,
              currency: finState.sim.currency,
              downPaymentPct: finState.sim.downPaymentPct,
              months: finState.sim.months,
              annualRatePct: finState.sim.annualRatePct,
              bankPartner: finState.sim.bankPartner,
              notes: finState.sim.notes,
              save: true
            })
          })
        );
        if (!res) return;
        ns.toast(`Simulación ${res.simulation.code} guardada en expediente.`);
        renderFinanciamiento(viewport);
      } catch (err) {
        ns.toast(err.message, 'error');
      }
    });

    viewport.querySelectorAll('[data-fin-open]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        openFinancingDrawer(el.getAttribute('data-fin-open'));
      });
    });
  }

  async function renderFinanciamiento(viewport) {
    try {
      const [finData, vehData, cliData] = await Promise.all([
        api('/api/empleado/financing'),
        api('/api/empleado/vehicles'),
        api('/api/empleado/clients')
      ]);
      finState.financing = finData.financing || [];
      if (Array.isArray(finData.statuses)) finState.statuses = finData.statuses;
      finState.referenceInterestRate = Number(finData.referenceInterestRate) || 8.9;
      finState.defaultDownPaymentPct = Number(finData.defaultDownPaymentPct) || 20;
      finState.usdExchangeRate = Number(finData.usdExchangeRate) || 60.5;
      finState.vehicles = vehData.vehicles || [];
      finState.clients = cliData.clients || [];
      if (finState.sim.annualRatePct === undefined || finState.sim.annualRatePct === null) {
        finState.sim.annualRatePct = finState.referenceInterestRate;
      }
      if (finState.sim.vehicleId) {
        const v = finState.vehicles.find((x) => x.id === finState.sim.vehicleId);
        if (v) finState.sim.vehiclePriceRd = Number(v.priceNumeric) || finState.sim.vehiclePriceRd;
      }
      renderFinanciamientoBody(viewport);
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, 'AuraEmployee.reload()');
    }
  }

  function openFinancingForVehicle(vehicleId = '', clientId = '') {
    if (vehicleId) finState.sim.vehicleId = vehicleId;
    if (clientId) finState.sim.clientId = clientId;
    ns.navigate('financiamiento');
  }

  /* =========================================================================
     MÓDULO 9: REPORTES PERSONALES DEL ASESOR (ESTRICTAMENTE PROPIOS)
     ========================================================================= */
  const repState = {
    days: 90,
    from: '',
    to: '',
    metric: 'salesAmount'
  };

  async function renderReportes(viewport) {
    try {
      const qs = repState.from && repState.to
        ? `from=${encodeURIComponent(repState.from)}&to=${encodeURIComponent(repState.to)}`
        : `days=${repState.days}`;
      const data = await api(`/api/empleado/reports?${qs}`);
      const s = data.summary || {};
      const cmp = data.comparison || {};
      const deltaSign = cmp.salesAmountDeltaPct > 0 ? '+' : '';

      viewport.innerHTML = `
        <section class="emp-card p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 class="font-display-emp font-semibold text-base">Mis reportes de rendimiento comercial</h2>
            <p class="text-xs text-[var(--emp-text-muted)]">Métricas estrictamente personales de ${esc(data.advisorName)} (${esc(data.branchName)}) · ${formatDate(data.period?.from)} – ${formatDate(data.period?.to)}</p>
          </div>
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <div class="flex items-center p-0.5 rounded-md border border-[var(--emp-border)] bg-[var(--emp-surface-2)] font-mono-emp">
              ${[30, 90, 365].map((d) => `
                <button type="button" data-rep-days="${d}" class="px-2.5 py-1 rounded ${!repState.from && repState.days === d ? 'bg-[var(--emp-surface)] font-semibold border border-[var(--emp-border)]' : 'text-[var(--emp-text-muted)]'}">${d}D</button>
              `).join('')}
            </div>
            <input id="rep-from" aria-label="Fecha inicial del reporte" type="date" value="${esc(repState.from)}" class="emp-input w-auto py-1 font-mono-emp text-xs">
            <input id="rep-to" aria-label="Fecha final del reporte" type="date" value="${esc(repState.to)}" class="emp-input w-auto py-1 font-mono-emp text-xs">
            <button id="rep-apply-dates" type="button" class="emp-btn text-xs">Aplicar</button>
          </div>
        </section>

        <section class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
          <div class="emp-card p-4 space-y-1">
            <span class="text-[11px] text-[var(--emp-text-muted)]">Ventas propias</span>
            <div class="font-display-emp font-bold text-xl tabular-nums">${s.mySalesCount}</div>
            <div class="font-mono-emp text-[11px] text-[var(--emp-text-muted)]">${cmp.salesCountDelta >= 0 ? '+' : ''}${cmp.salesCountDelta} vs prev.</div>
          </div>
          <div class="emp-card p-4 space-y-1">
            <span class="text-[11px] text-[var(--emp-text-muted)]">Monto vendido</span>
            <div class="font-display-emp font-bold text-xl tabular-nums">${formatCompactRd(s.mySalesTotalRd)}</div>
            <div class="font-mono-emp text-[11px] ${cmp.salesAmountDeltaPct >= 0 ? 'text-[var(--emp-green)]' : 'text-[#DA291C]'}">${deltaSign}${cmp.salesAmountDeltaPct}% vs prev.</div>
          </div>
          <div class="emp-card p-4 space-y-1">
            <span class="text-[11px] text-[var(--emp-text-muted)]">Clientes atendidos</span>
            <div class="font-display-emp font-bold text-xl tabular-nums">${s.attendedClientsCount}</div>
            <div class="text-[11px] text-[var(--emp-text-muted)]">En tu cartera</div>
          </div>
          <div class="emp-card p-4 space-y-1">
            <span class="text-[11px] text-[var(--emp-text-muted)]">Consultas atendidas</span>
            <div class="font-display-emp font-bold text-xl tabular-nums">${s.handledInquiriesCount}</div>
            <div class="font-mono-emp text-[11px] text-[var(--emp-text-muted)]">${s.convertedInquiriesCount} convertidas</div>
          </div>
          <div class="emp-card p-4 space-y-1">
            <span class="text-[11px] text-[var(--emp-text-muted)]">Citas completadas</span>
            <div class="font-display-emp font-bold text-xl tabular-nums">${s.completedAppointmentsCount} <span class="text-xs font-normal text-[var(--emp-text-muted)]">/ ${s.totalAppointmentsCount}</span></div>
            <div class="text-[11px] text-[var(--emp-text-muted)]">${s.managedReservationsCount} reservas</div>
          </div>
          <div class="emp-card p-4 space-y-1">
            <span class="text-[11px] text-[var(--emp-text-muted)]">Conversión personal</span>
            <div class="font-display-emp font-bold text-xl tabular-nums">${s.conversionRatePct}%</div>
            <div class="text-[11px] text-[var(--emp-text-muted)]">Sobre leads atendidos</div>
          </div>
        </section>

        <section class="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div class="xl:col-span-7 emp-card p-5 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <h3 class="font-display-emp font-semibold text-sm">Evolución mensual personal (últimos 6 meses)</h3>
              <select id="rep-chart-metric" aria-label="Indicador del gráfico" class="emp-select w-auto py-1 text-xs">
                <option value="salesAmount" ${repState.metric === 'salesAmount' ? 'selected' : ''}>Volumen RD$</option>
                <option value="salesCount" ${repState.metric === 'salesCount' ? 'selected' : ''}>Cantidad cierres</option>
                <option value="inquiries" ${repState.metric === 'inquiries' ? 'selected' : ''}>Actividad CRM</option>
              </select>
            </div>
            <div id="rep-trend-chart"></div>
          </div>

          <div class="xl:col-span-5 emp-card p-5 space-y-3">
            <h3 class="font-display-emp font-semibold text-sm">Cierres propios por marca</h3>
            <div id="rep-brand-bars"></div>
          </div>
        </section>

        <section class="emp-card overflow-hidden">
          <div class="px-4 py-3 border-b border-[var(--emp-border)] flex items-center justify-between">
            <h3 class="font-display-emp font-semibold text-sm">Detalle de cierres propios en el período</h3>
            <span class="text-[11px] text-[var(--emp-text-muted)]">Alcance exclusivo personal · Sin datos financieros corporativos</span>
          </div>
          ${(data.recentPersonalSales || []).length ? `
            <div class="overflow-x-auto">
              <table class="emp-table">
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Fecha</th>
                    <th>Cliente</th>
                    <th>Vehículo</th>
                    <th>Modalidad</th>
                    <th class="text-right">Monto RD$</th>
                  </tr>
                </thead>
                <tbody>
                  ${data.recentPersonalSales.map((x) => `
                    <tr>
                      <td class="font-mono-emp text-xs">${esc(x.code)}</td>
                      <td class="font-mono-emp text-xs">${formatDate(x.soldAt)}</td>
                      <td class="text-xs font-medium">${esc(x.clientName)}</td>
                      <td class="text-xs">${esc(x.vehicleTitle)}</td>
                      <td class="text-xs text-[var(--emp-text-muted)]">${esc(x.paymentMethod)}</td>
                      <td class="text-right font-mono-emp text-xs font-semibold tabular-nums">${formatRd(x.salePrice)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : `<div class="p-8 text-center text-xs text-[var(--emp-text-muted)]">Sin ventas propias registradas en el rango seleccionado.</div>`}
        </section>
      `;

      ns.charts.renderCommercialTrendChart(viewport.querySelector('#rep-trend-chart'), data.monthlySeries || [], repState.metric);
      ns.charts.renderBrandBars(viewport.querySelector('#rep-brand-bars'), data.byBrand || []);

      viewport.querySelectorAll('[data-rep-days]').forEach((btn) => {
        btn.addEventListener('click', () => {
          repState.days = Number(btn.getAttribute('data-rep-days')) || 90;
          repState.from = '';
          repState.to = '';
          renderReportes(viewport);
        });
      });

      viewport.querySelector('#rep-apply-dates')?.addEventListener('click', () => {
        const fromVal = viewport.querySelector('#rep-from')?.value || '';
        const toVal = viewport.querySelector('#rep-to')?.value || '';
        if (fromVal && toVal) {
          repState.from = fromVal;
          repState.to = toVal;
          renderReportes(viewport);
        } else {
          ns.toast('Seleccione ambas fechas (desde y hasta).', 'error');
        }
      });

      viewport.querySelector('#rep-chart-metric')?.addEventListener('change', (e) => {
        repState.metric = e.target.value;
        ns.charts.renderCommercialTrendChart(viewport.querySelector('#rep-trend-chart'), data.monthlySeries || [], repState.metric);
      });
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, 'AuraEmployee.reload()');
    }
  }

  /* =========================================================================
     MÓDULO 11: MI PERFIL, PREFERENCIA DE TEMA & SEGURIDAD
     ========================================================================= */
  async function renderPerfil(viewport) {
    try {
      const data = await api('/api/empleado/profile');
      const p = data.profile || {};
      const initials = String(p.name || 'EM')
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0].toUpperCase())
        .join('');
      const isLight = document.documentElement.classList.contains('theme-light');

      viewport.innerHTML = `
        <section class="emp-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div class="flex items-center gap-4">
            <div class="w-14 h-14 rounded-lg bg-[var(--emp-accent)] text-white font-display-emp font-bold text-xl flex items-center justify-center shrink-0">${esc(initials)}</div>
            <div class="space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="font-display-emp font-bold text-xl tracking-tight">${esc(p.name)}</h2>
                <span class="emp-tag emp-tag--blue">${esc(p.roleName || 'Asesor Concierge')} · Nivel ${esc(p.privilegeLevel)}</span>
              </div>
              <p class="font-mono-emp text-xs text-[var(--emp-text-muted)]">${esc(p.email)} · ${esc(p.branchName)}</p>
            </div>
          </div>
          <button id="emp-prof-logout" type="button" class="emp-btn text-[#DA291C]">Cerrar sesión</button>
        </section>

        <section class="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <!-- Datos personales permitidos -->
          <form id="emp-profile-form" class="lg:col-span-7 emp-card p-5 space-y-4 text-xs">
            <div>
              <h3 class="font-display-emp font-semibold text-base">Información personal del asesor</h3>
              <p class="text-[var(--emp-text-muted)]">El rol, nivel de permisos y sucursal asignada son administrados exclusivamente por Dirección.</p>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div class="space-y-1">
                <label for="emp-profile-name" class="font-medium block">Nombre completo</label>
                <input id="emp-profile-name" name="name" type="text" value="${esc(p.name)}" required class="emp-input">
              </div>
              <div class="space-y-1">
                <label for="emp-profile-phone" class="font-medium block">Teléfono corporativo</label>
                <input id="emp-profile-phone" name="phone" type="text" value="${esc(p.phone || '')}" placeholder="+1 (809) 555-0100" class="emp-input font-mono-emp">
              </div>
              <div class="space-y-1">
                <label for="emp-profile-title" class="font-medium block">Cargo comercial</label>
                <input id="emp-profile-title" name="title" type="text" value="${esc(p.title || 'Asesor Concierge')}" class="emp-input">
              </div>
              <div class="space-y-1">
                <label for="emp-profile-branch" class="font-medium block">Sucursal asignada (solo lectura)</label>
                <input id="emp-profile-branch" type="text" value="${esc(p.branchName)}" disabled class="emp-input opacity-70">
              </div>
            </div>

            <div class="pt-2 border-t border-[var(--emp-border)] flex justify-end">
              <button type="submit" class="emp-btn emp-btn-primary">Guardar cambios de perfil</button>
            </div>
          </form>

          <!-- Preferencia de tema + Contraseña -->
          <div class="lg:col-span-5 space-y-4">
            <div class="emp-card p-5 space-y-3 text-xs">
              <h3 class="font-display-emp font-semibold text-base">Apariencia del Workspace</h3>
              <p class="text-[var(--emp-text-muted)]">Elija entre el modo claro editorial estilo Attio o el modo oscuro Atelier.</p>
              <div class="grid grid-cols-2 gap-2.5">
                <button type="button" data-prof-theme="dark" class="emp-btn py-2.5 ${!isLight ? 'emp-btn-primary' : ''}">Oscuro Atelier</button>
                <button type="button" data-prof-theme="light" class="emp-btn py-2.5 ${isLight ? 'emp-btn-primary' : ''}">Claro Attio</button>
              </div>
            </div>

            <form id="emp-password-form" class="emp-card p-5 space-y-3 text-xs">
              <h3 class="font-display-emp font-semibold text-base">Seguridad y contraseña</h3>
              <div id="emp-pwd-msg" class="hidden p-2.5 rounded border text-xs"></div>
              <div class="space-y-1">
                <label for="emp-pwd-current" class="font-medium block">Contraseña actual</label>
                <div class="relative">
                  <input id="emp-pwd-current" name="currentPassword" type="password" autocomplete="current-password" required class="emp-input pr-10">
                  <button id="emp-eye-current" type="button" aria-label="Mostrar u ocultar contraseña actual" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--emp-text-muted)] hover:text-[var(--emp-text)] p-1"></button>
                </div>
              </div>
              <div class="space-y-1">
                <label for="emp-pwd-new" class="font-medium block">Nueva contraseña (mín. 8 caracteres)</label>
                <div class="relative">
                  <input id="emp-pwd-new" name="newPassword" type="password" autocomplete="new-password" required minlength="8" class="emp-input pr-10" data-aura-different="emp-pwd-current">
                  <button id="emp-eye-new" type="button" aria-label="Mostrar u ocultar nueva contraseña" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--emp-text-muted)] hover:text-[var(--emp-text)] p-1"></button>
                </div>
                <div id="emp-pwd-rules" class="grid grid-cols-2 sm:grid-cols-3 gap-1 text-[10px] font-mono-emp text-[var(--emp-text-muted)] pt-1">
                  <span>Mínimo 8 caracteres</span>
                  <span>Máximo 72 bytes</span>
                </div>
              </div>
              <div class="space-y-1">
                <label for="emp-pwd-confirm" class="font-medium block">Confirmar nueva contraseña</label>
                <div class="relative">
                  <input id="emp-pwd-confirm" name="confirmPassword" type="password" autocomplete="new-password" required minlength="8" class="emp-input pr-10" data-aura-confirm="emp-pwd-new">
                  <button id="emp-eye-confirm" type="button" aria-label="Mostrar u ocultar confirmación de contraseña" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--emp-text-muted)] hover:text-[var(--emp-text)] p-1"></button>
                </div>
              </div>
              <div class="flex justify-end pt-1">
                <button type="submit" class="emp-btn emp-btn-dark">Actualizar contraseña</button>
              </div>
            </form>
          </div>
        </section>
      `;

      const EYE_OPEN = '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>';
      const EYE_OFF = '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"/></svg>';
      const resetEyeList = [];
      function bindProfileEye(btnSel, inpSel) {
        const btn = viewport.querySelector(btnSel);
        const inp = viewport.querySelector(inpSel);
        if (!btn || !inp) return;
        const setClosed = () => {
          inp.type = 'password';
          btn.innerHTML = EYE_OPEN;
          btn.setAttribute('aria-pressed', 'false');
          btn.setAttribute('title', 'Mostrar contraseña');
        };
        setClosed();
        resetEyeList.push(setClosed);
        btn.addEventListener('click', () => {
          const showing = inp.type === 'text';
          inp.type = showing ? 'password' : 'text';
          btn.innerHTML = showing ? EYE_OPEN : EYE_OFF;
          btn.setAttribute('aria-pressed', showing ? 'false' : 'true');
          btn.setAttribute('title', showing ? 'Mostrar contraseña' : 'Ocultar contraseña');
        });
      }
      bindProfileEye('#emp-eye-current', '#emp-pwd-current');
      bindProfileEye('#emp-eye-new', '#emp-pwd-new');
      bindProfileEye('#emp-eye-confirm', '#emp-pwd-confirm');

      function evalEmpPwd(value) {
        const checks = AuraForms.passwordChecks(value);
        return { ok: checks.len && checks.bytes };
      }

      viewport.querySelector('#emp-prof-logout')?.addEventListener('click', () => ns.logout());

      viewport.querySelector('#emp-profile-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const name = String(fd.get('name') || '').trim();
        const phone = String(fd.get('phone') || '').trim();
        const title = String(fd.get('title') || '').trim();

        if (name.length < 3 || !/[a-zA-ZÀ-ÿ]{2,}/.test(name)) {
          ns.toast('El nombre completo debe contener al menos 3 caracteres alfabéticos.', 'error');
          return;
        }
        if (phone) {
          const phoneDigits = phone.replace(/\D/g, '');
          if (phoneDigits.length < 10 || phoneDigits.length > 15) {
            ns.toast('El teléfono corporativo debe tener entre 10 y 15 dígitos.', 'error');
            return;
          }
        }
        if (title.length < 2) {
          ns.toast('Ingrese un cargo comercial válido.', 'error');
          return;
        }

        try {
          const res = await api('/api/empleado/profile', {
            method: 'PATCH',
            body: JSON.stringify({ name, phone, title })
          });
          if (res.profile && ns.state) {
            ns.state.user = { ...ns.state.user, ...res.profile };
            ns.syncTopbarUser?.();
          }
          ns.toast('Perfil personal actualizado.');
          renderPerfil(viewport);
        } catch (err) {
          ns.toast(err.message, 'error');
        }
      });

      viewport.querySelectorAll('[data-prof-theme]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const next = btn.getAttribute('data-prof-theme');
          ns.setThemePreference?.(next);
          await api('/api/empleado/profile', {
            method: 'PATCH',
            body: JSON.stringify({ themePreference: next })
          }).catch(() => {});
          renderPerfil(viewport);
        });
      });

      viewport.querySelector('#emp-password-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const msgBox = viewport.querySelector('#emp-pwd-msg');
        msgBox?.classList.add('hidden');
        const fd = new FormData(e.target);
        const currentPassword = String(fd.get('currentPassword') || '');
        const newPassword = String(fd.get('newPassword') || '');
        const confirmPassword = String(fd.get('confirmPassword') || '');

        const showPwdErr = (msg) => {
          if (msgBox) {
            msgBox.className = 'p-2.5 rounded border border-[#DA291C]/40 bg-[#DA291C]/10 text-[#DA291C] text-xs';
            msgBox.textContent = msg;
            msgBox.classList.remove('hidden');
          }
        };

        if (!currentPassword) {
          showPwdErr('Debe ingresar su contraseña actual.');
          return;
        }
        if (!evalEmpPwd(newPassword).ok) {
          showPwdErr('Usa una contraseña de al menos 8 caracteres y hasta 72 bytes.');
          return;
        }
        if (newPassword === currentPassword) {
          showPwdErr('La nueva contraseña debe ser diferente a la contraseña actual.');
          return;
        }
        if (newPassword !== confirmPassword) {
          showPwdErr('La confirmación de la nueva contraseña no coincide.');
          return;
        }

        try {
          const res = await api('/api/empleado/profile/password', {
            method: 'POST',
            body: JSON.stringify({ currentPassword, newPassword })
          });
          if (res.token) ns.utils.saveSessionToken(res.token);
          e.target.reset();
          resetEyeList.forEach((fn) => fn());
          updatePwdChecklist('');
          if (msgBox) {
            msgBox.className = 'p-2.5 rounded border border-[#22C55E]/40 bg-[#22C55E]/10 text-[#22C55E] text-xs';
            msgBox.textContent = res.message || 'Contraseña actualizada correctamente.';
            msgBox.classList.remove('hidden');
          }
          ns.toast('Contraseña actualizada.');
        } catch (err) {
          showPwdErr(err.message);
        }
      });
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, 'AuraEmployee.reload()');
    }
  }

  ns.modules = ns.modules || {};
  ns.modules.reservas = renderReservas;
  ns.modules.ventas = renderVentas;
  ns.modules.financiamiento = renderFinanciamiento;
  ns.modules.reportes = renderReportes;
  ns.modules.perfil = renderPerfil;

  ns.opsActions = {
    openCreateReservationModal,
    openReservationDrawer,
    openCreateSaleModal,
    openFinancingForVehicle
  };
})(window.AuraEmployee);
