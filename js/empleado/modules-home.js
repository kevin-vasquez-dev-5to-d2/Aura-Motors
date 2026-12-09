/**
 * AURA MOTORS — EMPLOYEE WORKSPACE MODULES: INICIO, INVENTARIO (SOLO LECTURA), NOTIFICACIONES
 */
window.AuraEmployee = window.AuraEmployee || {};

(function (ns) {
  const {
    esc,
    api,
    formatRd,
    formatCompactRd,
    formatDate,
    formatDateTime,
    formatRelativeTime,
    statusTag,
    renderEmptyState,
    renderErrorState
  } = ns.utils;

  let dashDays = 30;
  let dashMetric = 'inquiries';

  function getGreetingPrefix() {
    const h = new Date().getHours();
    if (h < 12) return 'Buenos días';
    if (h < 19) return 'Buenas tardes';
    return 'Buenas noches';
  }

  /* =========================================================================
     MÓDULO 1: INICIO
     ========================================================================= */
  async function renderInicio(viewport) {
    try {
      const data = await api(`/api/empleado/dashboard?days=${dashDays}`);
      const adv = data.advisor || {};
      const k = data.kpis || {};
      const firstName = String(adv.name || 'Asesor').split(' ')[0];
      const deltaSign = k.salesDeltaPct > 0 ? '+' : '';

      viewport.innerHTML = `
        <!-- Encabezado personalizado -->
        <section class="emp-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2 text-xs text-[var(--emp-text-muted)]">
              <span class="capitalize">${esc(data.dateLabel)}</span>
              <span>·</span>
              <span class="font-medium text-[var(--emp-text-sec)]">${esc(adv.branchName || 'Santo Domingo · Atelier Piantini')}</span>
            </div>
            <h2 class="font-display-emp font-bold text-2xl tracking-tight">
              ${esc(getGreetingPrefix())}, ${esc(firstName)}
            </h2>
            <p class="text-xs text-[var(--emp-text-muted)]">
              Tienes <strong class="text-[var(--emp-text)] tabular-nums">${k.pendingInquiriesCount}</strong> consultas activas,
              <strong class="text-[var(--emp-text)] tabular-nums">${k.todayAppointmentsCount}</strong> citas para hoy y
              <strong class="text-[var(--emp-text)] tabular-nums">${k.activeReservationsCount}</strong> reservas vigentes bajo tu gestión.
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button type="button" data-quick-action="client" class="emp-btn">+ Cliente</button>
            <button type="button" data-quick-action="appointment" class="emp-btn">+ Agendar cita</button>
            <button type="button" data-quick-action="reservation" class="emp-btn">+ Reservar</button>
            <button type="button" data-quick-action="financing" class="emp-btn">Simular cuota</button>
            <button type="button" data-quick-action="inventory" class="emp-btn emp-btn-primary">Ver inventario</button>
          </div>
        </section>

        <!-- 4 KPIs Principales -->
        <section class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          <div class="emp-card p-4 space-y-1.5">
            <div class="flex items-center justify-between text-xs text-[var(--emp-text-muted)]">
              <span>Mis ventas (${data.periodDays}d)</span>
              <span class="font-mono-emp text-[11px] ${k.salesDeltaPct >= 0 ? 'text-[var(--emp-green)]' : 'text-[var(--emp-accent)]'} tabular-nums">${deltaSign}${k.salesDeltaPct}% vs prev.</span>
            </div>
            <div class="font-display-emp font-bold text-2xl tabular-nums">${k.mySalesCount} <span class="text-sm font-medium text-[var(--emp-text-muted)]">cierres</span></div>
            <div class="font-mono-emp text-xs text-[var(--emp-text-sec)] tabular-nums">${formatRd(k.mySalesRd)}</div>
          </div>

          <div class="emp-card p-4 space-y-1.5 cursor-pointer hover:border-[var(--emp-text-muted)] transition-colors" data-nav-jump="consultas">
            <div class="flex items-center justify-between text-xs text-[var(--emp-text-muted)]">
              <span>Consultas pendientes</span>
              <span class="font-mono-emp text-[11px] tabular-nums">${k.unassignedQueueCount} sin asignar</span>
            </div>
            <div class="font-display-emp font-bold text-2xl tabular-nums">${k.pendingInquiriesCount}</div>
            <div class="text-xs text-[var(--emp-text-muted)] tabular-nums">${k.myAssignedPendingCount} asignadas directamente a ti</div>
          </div>

          <div class="emp-card p-4 space-y-1.5 cursor-pointer hover:border-[var(--emp-text-muted)] transition-colors" data-nav-jump="agenda">
            <div class="flex items-center justify-between text-xs text-[var(--emp-text-muted)]">
              <span>Citas de hoy</span>
              <span class="font-mono-emp text-[11px] tabular-nums">${k.upcomingAppointmentsCount} próximas</span>
            </div>
            <div class="font-display-emp font-bold text-2xl tabular-nums">${k.todayAppointmentsCount}</div>
            <div class="text-xs text-[var(--emp-text-muted)]">Pruebas, visitas y entregas</div>
          </div>

          <div class="emp-card p-4 space-y-1.5 cursor-pointer hover:border-[var(--emp-text-muted)] transition-colors" data-nav-jump="reservas">
            <div class="flex items-center justify-between text-xs text-[var(--emp-text-muted)]">
              <span>Reservas activas propias</span>
              <span class="font-mono-emp text-[11px] tabular-nums">${k.availableVehiclesCount} disp. en flota</span>
            </div>
            <div class="font-display-emp font-bold text-2xl tabular-nums">${k.activeReservationsCount}</div>
            <div class="text-xs text-[var(--emp-text-muted)]">Unidades apartadas con depósito</div>
          </div>
        </section>

        <!-- Desempeño Comercial + Agenda del Día -->
        <section class="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div class="xl:col-span-7 emp-card p-4 sm:p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 class="font-display-emp font-semibold text-base">Desempeño comercial personal</h3>
                <p class="text-xs text-[var(--emp-text-muted)]">Comparativa de actividad y cierres propios en los últimos ${data.periodDays} días (${formatCompactRd(k.prevSalesRd)} período anterior)</p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <div class="flex items-center p-0.5 rounded-md border border-[var(--emp-border)] bg-[var(--emp-surface-2)] text-[11px] font-mono-emp">
                  ${[30, 90, 180].map((d) => `
                    <button type="button" data-emp-days="${d}" class="px-2 py-1 rounded ${dashDays === d ? 'bg-[var(--emp-surface)] text-[var(--emp-text)] font-semibold border border-[var(--emp-border)]' : 'text-[var(--emp-text-muted)]'}">${d}D</button>
                  `).join('')}
                </div>
                <select id="emp-dash-metric" aria-label="Indicador del tablero" class="emp-select w-auto py-1 px-2 text-xs">
                  <option value="inquiries" ${dashMetric === 'inquiries' ? 'selected' : ''}>Actividad CRM</option>
                  <option value="salesAmount" ${dashMetric === 'salesAmount' ? 'selected' : ''}>Ventas RD$</option>
                  <option value="appointments" ${dashMetric === 'appointments' ? 'selected' : ''}>Citas</option>
                </select>
              </div>
            </div>
            <div id="emp-dash-chart"></div>
          </div>

          <!-- Agenda del día / Próximas citas -->
          <div class="xl:col-span-5 emp-card p-4 sm:p-5 flex flex-col justify-between space-y-3">
            <div class="flex items-center justify-between">
              <div>
                <h3 class="font-display-emp font-semibold text-base">${data.hasTodayAppointments ? 'Agenda de hoy' : 'Próximas citas programadas'}</h3>
                <p class="text-xs text-[var(--emp-text-muted)]">Sesiones asignadas o disponibles para atención</p>
              </div>
              <button type="button" data-nav-jump="agenda" class="emp-btn text-xs">Ver calendario →</button>
            </div>
            <div class="divide-y divide-[var(--emp-border-soft)] flex-1">
              ${(data.todayAgenda || []).length ? data.todayAgenda.map((a) => `
                <div class="py-2.5 flex items-center justify-between gap-3">
                  <div class="min-w-0">
                    <div class="flex items-center gap-2">
                      <span class="font-mono-emp text-[11px] text-[var(--emp-text-muted)]">${esc(a.code)}</span>
                      <span class="font-medium text-xs truncate">${esc(a.clientName)}</span>
                    </div>
                    <p class="text-xs text-[var(--emp-text-muted)] truncate">${esc(a.type)} · ${esc(a.vehicleTitle)}</p>
                  </div>
                  <div class="text-right shrink-0 space-y-0.5">
                    <div class="font-mono-emp text-[11px] tabular-nums">${formatDateTime(a.scheduledAt)}</div>
                    ${statusTag(a.status)}
                  </div>
                </div>
              `).join('') : `
                <div class="py-8 text-center text-xs text-[var(--emp-text-muted)]">No hay citas pendientes programadas.</div>
              `}
            </div>
          </div>
        </section>

        <!-- Consultas Asignadas + Reservas Vigentes -->
        <section class="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div class="xl:col-span-7 emp-card overflow-hidden">
            <div class="px-4 py-3 border-b border-[var(--emp-border)] flex items-center justify-between">
              <div>
                <h3 class="font-display-emp font-semibold text-sm">Consultas asignadas y bandeja comercial</h3>
              </div>
              <button type="button" data-nav-jump="consultas" class="text-xs text-[var(--emp-blue)] hover:underline">Abrir todas →</button>
            </div>
            <div class="overflow-x-auto">
              <table class="emp-table">
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Cliente</th>
                    <th>Vehículo</th>
                    <th>Estado</th>
                    <th>Asignado</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  ${(data.assignedInquiries || []).length ? data.assignedInquiries.map((inq) => `
                    <tr>
                      <td class="font-mono-emp text-[11.5px]">${esc(inq.code)}</td>
                      <td>
                        <div class="font-medium">${esc(inq.clientName)}</div>
                        <div class="text-[11px] text-[var(--emp-text-muted)]">${esc(inq.channel || 'Web')}</div>
                      </td>
                      <td class="max-w-[200px] truncate">${esc(inq.vehicleTitle)}</td>
                      <td>${statusTag(inq.status)}</td>
                      <td class="text-xs text-[var(--emp-text-muted)]">${inq.assignedTo ? esc(inq.assignedName) : '<span class="text-[var(--emp-amber)]">Sin asignar</span>'}</td>
                      <td class="text-right">
                        ${!inq.assignedTo
                          ? `<button type="button" data-dash-claim-inq="${esc(inq.id)}" class="emp-btn text-xs py-1 px-2">Tomar</button>`
                          : `<button type="button" data-dash-open-inq="${esc(inq.id)}" class="emp-btn text-xs py-1 px-2">Atender</button>`
                        }
                      </td>
                    </tr>
                  `).join('') : `<tr><td colspan="6" class="text-center py-6 text-xs text-[var(--emp-text-muted)]">Sin consultas pendientes en bandeja.</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>

          <div class="xl:col-span-5 emp-card overflow-hidden">
            <div class="px-4 py-3 border-b border-[var(--emp-border)] flex items-center justify-between">
              <h3 class="font-display-emp font-semibold text-sm">Tus reservas activas</h3>
              <button type="button" data-nav-jump="reservas" class="text-xs text-[var(--emp-blue)] hover:underline">Gestionar →</button>
            </div>
            <div class="p-4 space-y-2.5">
              ${(data.activeReservations || []).length ? data.activeReservations.map((r) => `
                <div class="emp-card-subtle p-3 flex items-center justify-between gap-3">
                  <div class="min-w-0">
                    <div class="flex items-center gap-2">
                      <span class="font-mono-emp text-[11px] font-semibold">${esc(r.code)}</span>
                      ${statusTag(r.status)}
                    </div>
                    <div class="font-medium text-xs truncate mt-1">${esc(r.vehicleTitle)}</div>
                    <div class="text-[11px] text-[var(--emp-text-muted)] truncate">${esc(r.clientName)} · Vence ${formatDate(r.expiresAt)}</div>
                  </div>
                  <div class="text-right shrink-0">
                    <div class="font-mono-emp text-xs font-semibold tabular-nums">${formatRd(r.depositAmount)}</div>
                    <div class="text-[10.5px] text-[var(--emp-text-muted)]">Depósito</div>
                  </div>
                </div>
              `).join('') : `
                <p class="py-6 text-center text-xs text-[var(--emp-text-muted)]">No tienes reservas activas en este momento.</p>
              `}
            </div>
          </div>
        </section>
      `;

      ns.charts.renderCommercialTrendChart(viewport.querySelector('#emp-dash-chart'), data.chart?.timeline || [], dashMetric);

      viewport.querySelectorAll('[data-emp-days]').forEach((btn) => {
        btn.addEventListener('click', () => {
          dashDays = Number(btn.getAttribute('data-emp-days')) || 30;
          renderInicio(viewport);
        });
      });

      viewport.querySelector('#emp-dash-metric')?.addEventListener('change', (e) => {
        dashMetric = e.target.value;
        ns.charts.renderCommercialTrendChart(viewport.querySelector('#emp-dash-chart'), data.chart?.timeline || [], dashMetric);
      });

      viewport.querySelectorAll('[data-nav-jump]').forEach((el) => {
        el.addEventListener('click', () => ns.navigate(el.getAttribute('data-nav-jump')));
      });

      viewport.querySelectorAll('[data-quick-action]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const act = btn.getAttribute('data-quick-action');
          if (act === 'inventory') ns.navigate('inventario');
          else if (act === 'financing') ns.navigate('financiamiento');
          else if (act === 'client') {
            ns.navigate('clientes').then(() => ns.crmActions?.openCreateClientModal?.());
          } else if (act === 'appointment') {
            ns.navigate('agenda').then(() => ns.crmActions?.openCreateAppointmentModal?.());
          } else if (act === 'reservation') {
            ns.navigate('reservas').then(() => ns.opsActions?.openCreateReservationModal?.());
          }
        });
      });

      viewport.querySelectorAll('[data-dash-claim-inq]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-dash-claim-inq');
          try {
            await api(`/api/empleado/inquiries/${encodeURIComponent(id)}`, {
              method: 'PATCH',
              body: JSON.stringify({ claim: true })
            });
            ns.toast('Consulta asignada a tu cartera comercial.');
            renderInicio(viewport);
          } catch (err) {
            ns.toast(err.message, 'error');
          }
        });
      });

      viewport.querySelectorAll('[data-dash-open-inq]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-dash-open-inq');
          ns.navigate('consultas').then(() => ns.crmActions?.openInquiryDrawer?.(id));
        });
      });
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, 'AuraEmployee.reload()');
    }
  }

  /* =========================================================================
     MÓDULO 2: INVENTARIO COMERCIAL (SOLO CONSULTA — TABLA Y TARJETAS)
     ========================================================================= */
  const invState = {
    viewMode: 'table',
    search: '',
    status: 'all',
    category: 'all',
    location: 'all',
    sort: 'price-desc',
    page: 1,
    vehicles: [],
    referenceRate: 8.9
  };

  function buildVehicleSpecsCard(v) {
    const isNew = v.category === 'Nuevo';
    const isReserved = v.status === 'Reservado';
    const dotClass = isReserved ? 'is-reserved' : isNew ? 'is-new' : 'is-certified';
    return `
      <article class="aura-vcard" data-emp-veh-card="${esc(v.id)}">
        <div class="aura-vcard-media" data-emp-open-veh="${esc(v.id)}">
          <img src="${esc(v.image)}" alt="${esc(v.title)}" loading="lazy" class="aura-vcard-img">
          <div class="aura-vcard-scrim"></div>
          <div class="aura-vcard-top">
            <span class="aura-vcard-condition">
              <span class="aura-vcard-condition-dot ${dotClass}"></span>
              <span>${esc(v.status)} · ${esc(v.category)}</span>
            </span>
            ${v.inspectionScore ? `<span class="aura-vcard-condition font-mono-emp">${esc(v.inspectionScore)}/150 pts</span>` : ''}
          </div>
        </div>
        <div class="aura-vcard-body">
          <div class="aura-vcard-header">
            <div class="aura-vcard-eyebrow">
              <span class="aura-vcard-brand">${esc(v.brand)} · ${esc(v.year)}</span>
              <span class="aura-vcard-availability">${esc(v.sku)}</span>
            </div>
            <h3 class="aura-vcard-title cursor-pointer" data-emp-open-veh="${esc(v.id)}">${esc(v.model)}</h3>
            <p class="aura-vcard-version truncate">${esc(v.title)}</p>
          </div>
          <div class="aura-vcard-pricing">
            <span class="aura-vcard-price">${formatRd(v.priceNumeric)}</span>
            <span class="aura-vcard-monthly">${esc(v.location)}</span>
          </div>
          <div class="aura-vcard-specs">
            <div class="aura-vcard-spec">
              <div class="aura-vcard-spec-text">
                <span class="aura-vcard-spec-label">Kilometraje</span>
                <span class="aura-vcard-spec-val">${esc(v.mileageText)}</span>
              </div>
            </div>
            <div class="aura-vcard-spec">
              <div class="aura-vcard-spec-text">
                <span class="aura-vcard-spec-label">Transmisión</span>
                <span class="aura-vcard-spec-val truncate">${esc(v.transmission)}</span>
              </div>
            </div>
            <div class="aura-vcard-spec">
              <div class="aura-vcard-spec-text">
                <span class="aura-vcard-spec-label">Combustible</span>
                <span class="aura-vcard-spec-val truncate">${esc(v.fuel)}</span>
              </div>
            </div>
            <div class="aura-vcard-spec">
              <div class="aura-vcard-spec-text">
                <span class="aura-vcard-spec-label">Potencia</span>
                <span class="aura-vcard-spec-val truncate">${esc(v.power)}</span>
              </div>
            </div>
          </div>
          <div class="aura-vcard-actions" style="grid-template-columns:1fr;">
            <button type="button" data-emp-open-veh="${esc(v.id)}" class="aura-vcard-cta-primary">Ver ficha comercial</button>
          </div>
        </div>
      </article>
    `;
  }

  function openVehicleDetailDrawer(vehicle) {
    if (!vehicle) return;
    const gallery = Array.isArray(vehicle.gallery) && vehicle.gallery.length ? vehicle.gallery : [vehicle.image].filter(Boolean);
    const activeRes = vehicle.activeReservation;
    const estMonthly = Math.round(((vehicle.priceNumeric * 0.8) * ((invState.referenceRate / 100) / 12) * Math.pow(1 + (invState.referenceRate / 100) / 12, 60)) / (Math.pow(1 + (invState.referenceRate / 100) / 12, 60) - 1));

    const bodyHtml = `
      <div class="p-5 overflow-y-auto flex-1 space-y-5">
        <!-- Galería -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div class="lg:col-span-7 space-y-2.5">
            <div class="aspect-[16/10] rounded-lg overflow-hidden border border-[var(--emp-border)] bg-black">
              <img id="emp-veh-stage-img" src="${esc(gallery[0] || '')}" alt="${esc(vehicle.title)}" class="w-full h-full object-cover">
            </div>
            ${gallery.length > 1 ? `
              <div class="flex items-center gap-2 overflow-x-auto pb-1">
                ${gallery.map((src, i) => `
                  <button type="button" data-veh-thumb="${esc(src)}" class="w-20 h-14 rounded border ${i === 0 ? 'border-[var(--emp-accent)]' : 'border-[var(--emp-border)]'} overflow-hidden shrink-0">
                    <img src="${esc(src)}" alt="" class="w-full h-full object-cover">
                  </button>
                `).join('')}
              </div>
            ` : ''}
          </div>

          <!-- Resumen Comercial -->
          <div class="lg:col-span-5 space-y-4">
            <div class="flex flex-wrap items-center gap-2">
              ${statusTag(vehicle.status)}
              <span class="emp-tag font-mono-emp">${esc(vehicle.sku)}</span>
              <span class="emp-tag">${esc(vehicle.category)} · ${esc(vehicle.year)}</span>
            </div>

            <div>
              <span class="text-xs font-medium text-[var(--emp-text-muted)] uppercase">${esc(vehicle.brand)}</span>
              <h3 class="font-display-emp font-bold text-2xl tracking-tight">${esc(vehicle.title)}</h3>
              <p class="font-mono-emp text-[11px] text-[var(--emp-text-muted)] mt-1">VIN: ${esc(vehicle.vin)} · Sede ${esc(vehicle.location)}</p>
            </div>

            <div class="emp-card-subtle p-3.5 space-y-1">
              <span class="text-[11px] text-[var(--emp-text-muted)]">Precio al contado</span>
              <div class="font-display-emp font-bold text-2xl tabular-nums">${formatRd(vehicle.priceNumeric)}</div>
              <div class="text-[11.5px] text-[var(--emp-text-muted)]">Cuota ref. est. desde <strong class="text-[var(--emp-text)] tabular-nums">${formatRd(estMonthly)}/mes</strong> (20% inicial, 60m)</div>
            </div>

            ${activeRes ? `
              <div class="emp-card-subtle p-3 border-[var(--emp-amber)]/40 text-xs space-y-1">
                <div class="font-semibold text-[var(--emp-amber)]">Reserva activa · ${esc(activeRes.code)}</div>
                <p class="text-[var(--emp-text-muted)]">Asesor responsable: ${esc(activeRes.advisorName)} · Vence ${formatDate(activeRes.expiresAt)}</p>
              </div>
            ` : ''}

            <div class="flex flex-wrap gap-2 pt-1">
              <button type="button" id="emp-veh-quote-btn" class="emp-btn emp-btn-primary">Cotizar financiamiento</button>
              ${vehicle.status !== 'Vendido' ? `<button type="button" id="emp-veh-appt-btn" class="emp-btn">Agendar cita</button>` : ''}
              ${vehicle.status === 'Disponible' ? `<button type="button" id="emp-veh-res-btn" class="emp-btn">Reservar unidad</button>` : ''}
            </div>

            <p class="text-[11px] text-[var(--emp-text-muted)] border-t border-[var(--emp-border)] pt-2.5">
              Consulta comercial de solo lectura. Las altas, edición de ficha o eliminación de inventario están reservadas a Administración.
            </p>
          </div>
        </div>

        <!-- Ficha Técnica -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="emp-card p-4 space-y-2.5">
            <h4 class="font-display-emp font-semibold text-sm">Especificaciones técnicas</h4>
            <dl class="divide-y divide-[var(--emp-border-soft)] text-xs">
              <div class="py-1.5 flex justify-between gap-2"><dt class="text-[var(--emp-text-muted)]">Motor / Potencia</dt><dd class="font-medium text-right">${esc(vehicle.power || '—')}</dd></div>
              <div class="py-1.5 flex justify-between gap-2"><dt class="text-[var(--emp-text-muted)]">Transmisión</dt><dd class="font-medium text-right">${esc(vehicle.transmission || '—')}</dd></div>
              <div class="py-1.5 flex justify-between gap-2"><dt class="text-[var(--emp-text-muted)]">Tracción</dt><dd class="font-medium text-right">${esc(vehicle.traction || '—')}</dd></div>
              <div class="py-1.5 flex justify-between gap-2"><dt class="text-[var(--emp-text-muted)]">Combustible</dt><dd class="font-medium text-right">${esc(vehicle.fuel || '—')}</dd></div>
              <div class="py-1.5 flex justify-between gap-2"><dt class="text-[var(--emp-text-muted)]">Kilometraje</dt><dd class="font-mono-emp text-right">${esc(vehicle.mileageText)}</dd></div>
              <div class="py-1.5 flex justify-between gap-2"><dt class="text-[var(--emp-text-muted)]">Capacidad</dt><dd class="font-medium text-right">${esc(vehicle.capacity || '—')}</dd></div>
              <div class="py-1.5 flex justify-between gap-2"><dt class="text-[var(--emp-text-muted)]">Peritaje 150 pts</dt><dd class="font-mono-emp text-right">${vehicle.inspectionScore ? `${vehicle.inspectionScore}/150 Certificado` : 'Estándar'}</dd></div>
            </dl>
          </div>

          <div class="emp-card p-4 space-y-2.5">
            <h4 class="font-display-emp font-semibold text-sm">Argumentario comercial y descripción</h4>
            <p class="text-xs text-[var(--emp-text-sec)] leading-relaxed">${esc(vehicle.description || 'Sin descripción adicional.')}</p>
          </div>
        </div>
      </div>
    `;

    ns.openDrawer({
      crumb: ['Inventario', vehicle.brand, vehicle.sku],
      title: vehicle.title,
      bodyHtml
    });

    const drawerBody = document.getElementById('emp-drawer-body');
    drawerBody?.querySelectorAll('[data-veh-thumb]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const stage = drawerBody.querySelector('#emp-veh-stage-img');
        if (stage) stage.src = btn.getAttribute('data-veh-thumb');
      });
    });

    drawerBody?.querySelector('#emp-veh-quote-btn')?.addEventListener('click', () => {
      ns.closeDrawer();
      ns.opsActions?.openFinancingForVehicle?.(vehicle.id);
    });
    drawerBody?.querySelector('#emp-veh-appt-btn')?.addEventListener('click', () => {
      ns.closeDrawer();
      ns.navigate('agenda').then(() => ns.crmActions?.openCreateAppointmentModal?.({ vehicleId: vehicle.id }));
    });
    drawerBody?.querySelector('#emp-veh-res-btn')?.addEventListener('click', () => {
      ns.closeDrawer();
      ns.navigate('reservas').then(() => ns.opsActions?.openCreateReservationModal?.({ vehicleId: vehicle.id }));
    });
  }

  function renderInventarioBody(viewport) {
    const q = invState.search.trim().toLowerCase();
    let list = invState.vehicles.filter((v) => {
      const matchQ = !q || `${v.title} ${v.brand} ${v.model} ${v.sku} ${v.vin} ${v.location}`.toLowerCase().includes(q);
      const matchStatus = invState.status === 'all' || v.status === invState.status;
      const matchCat = invState.category === 'all' || v.category === invState.category;
      const matchLoc = invState.location === 'all' || v.location === invState.location;
      return matchQ && matchStatus && matchCat && matchLoc;
    });

    list.sort((a, b) => {
      if (invState.sort === 'price-asc') return a.priceNumeric - b.priceNumeric;
      if (invState.sort === 'year-desc') return (b.year || 0) - (a.year || 0);
      if (invState.sort === 'km-asc') return (a.mileageNumeric || 0) - (b.mileageNumeric || 0);
      return b.priceNumeric - a.priceNumeric;
    });

    const pageSize = invState.viewMode === 'cards' ? 9 : 12;
    const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
    if (invState.page > totalPages) invState.page = totalPages;
    const paged = list.slice((invState.page - 1) * pageSize, invState.page * pageSize);

    const locations = [...new Set(invState.vehicles.map((v) => v.location).filter(Boolean))];

    viewport.innerHTML = `
      <section class="emp-card p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-display-emp font-semibold text-base">Consulta comercial de inventario</h2>
            <p class="text-xs text-[var(--emp-text-muted)]">Vista de solo lectura sincronizada en tiempo real (${list.length} unidades coinciden)</p>
          </div>

          <div class="flex items-center gap-2">
            <div class="flex items-center p-0.5 rounded-md border border-[var(--emp-border)] bg-[var(--emp-surface-2)] text-xs">
              <button type="button" data-inv-view="table" class="px-2.5 py-1 rounded ${invState.viewMode === 'table' ? 'bg-[var(--emp-surface)] font-semibold border border-[var(--emp-border)]' : 'text-[var(--emp-text-muted)]'}">Tabla</button>
              <button type="button" data-inv-view="cards" class="px-2.5 py-1 rounded ${invState.viewMode === 'cards' ? 'bg-[var(--emp-surface)] font-semibold border border-[var(--emp-border)]' : 'text-[var(--emp-text-muted)]'}">Tarjetas</button>
            </div>
          </div>
        </div>

        <!-- Filtros -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <input id="inv-search" type="search" value="${esc(invState.search)}" placeholder="Buscar marca, modelo, VIN, SKU..." class="emp-input lg:col-span-2">
          <select id="inv-status" aria-label="Filtrar inventario por estado" class="emp-select">
            <option value="all" ${invState.status === 'all' ? 'selected' : ''}>Todos los estados</option>
            ${['Disponible', 'Reservado', 'En Preparación', 'Vendido'].map((s) => `<option value="${s}" ${invState.status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
          <select id="inv-location" aria-label="Filtrar inventario por sede" class="emp-select">
            <option value="all" ${invState.location === 'all' ? 'selected' : ''}>Todas las sedes</option>
            ${locations.map((loc) => `<option value="${esc(loc)}" ${invState.location === loc ? 'selected' : ''}>${esc(loc)}</option>`).join('')}
          </select>
          <select id="inv-sort" aria-label="Orden del inventario" class="emp-select">
            <option value="price-desc" ${invState.sort === 'price-desc' ? 'selected' : ''}>Precio: Mayor a menor</option>
            <option value="price-asc" ${invState.sort === 'price-asc' ? 'selected' : ''}>Precio: Menor a mayor</option>
            <option value="year-desc" ${invState.sort === 'year-desc' ? 'selected' : ''}>Año: Más reciente</option>
            <option value="km-asc" ${invState.sort === 'km-asc' ? 'selected' : ''}>Menor kilometraje</option>
          </select>
        </div>
      </section>

      ${!paged.length ? renderEmptyState('Sin vehículos con esos filtros', 'Ajuste la búsqueda o criterios para consultar otras unidades.') : (
        invState.viewMode === 'cards'
          ? `<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">${paged.map(buildVehicleSpecsCard).join('')}</div>`
          : `
            <div class="emp-table-wrap">
              <table class="emp-table">
                <thead>
                  <tr>
                    <th>Vehículo</th>
                    <th>SKU / VIN</th>
                    <th>Condición</th>
                    <th>Kilometraje</th>
                    <th>Sede</th>
                    <th>Estado</th>
                    <th class="text-right">Precio RD$</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  ${paged.map((v) => `
                    <tr class="is-clickable" data-emp-open-veh="${esc(v.id)}">
                      <td>
                        <div class="flex items-center gap-3">
                          <img src="${esc(v.image)}" alt="" class="w-12 h-8 rounded object-cover border border-[var(--emp-border)] shrink-0">
                          <div class="min-w-0">
                            <div class="font-medium truncate max-w-[230px]">${esc(v.title)}</div>
                            <div class="text-[11px] text-[var(--emp-text-muted)]">${esc(v.brand)} · ${v.year} · ${esc(v.transmission)}</div>
                          </div>
                        </div>
                      </td>
                      <td class="font-mono-emp text-[11px]">
                        <div>${esc(v.sku)}</div>
                        <div class="text-[var(--emp-text-muted)]">${esc(v.vin)}</div>
                      </td>
                      <td class="text-xs">${esc(v.category)}</td>
                      <td class="font-mono-emp text-xs tabular-nums">${esc(v.mileageText)}</td>
                      <td class="text-xs">${esc(v.location)}</td>
                      <td>${statusTag(v.status)}</td>
                      <td class="text-right font-mono-emp font-semibold tabular-nums">${formatRd(v.priceNumeric)}</td>
                      <td class="text-right">
                        <button type="button" data-emp-open-veh="${esc(v.id)}" class="emp-btn text-xs py-1 px-2">Ver ficha</button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
                <tfoot>
                  <tr>
                    <td colspan="8">
                      <div class="flex items-center justify-between">
                        <span>Mostrando ${paged.length} de ${list.length} vehículos</span>
                        <div class="flex items-center gap-1.5">
                          <button type="button" id="inv-prev-pg" ${invState.page <= 1 ? 'disabled' : ''} class="emp-btn py-1 px-2 text-xs">Anterior</button>
                          <span class="font-mono-emp text-xs">Pág. ${invState.page} / ${totalPages}</span>
                          <button type="button" id="inv-next-pg" ${invState.page >= totalPages ? 'disabled' : ''} class="emp-btn py-1 px-2 text-xs">Siguiente</button>
                        </div>
                      </div>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          `
      )}

      ${invState.viewMode === 'cards' && totalPages > 1 ? `
        <div class="flex items-center justify-between emp-card px-4 py-2.5 text-xs">
          <span class="text-[var(--emp-text-muted)]">Página ${invState.page} de ${totalPages}</span>
          <div class="flex items-center gap-1.5">
            <button type="button" id="inv-prev-pg" ${invState.page <= 1 ? 'disabled' : ''} class="emp-btn py-1 px-2 text-xs">Anterior</button>
            <button type="button" id="inv-next-pg" ${invState.page >= totalPages ? 'disabled' : ''} class="emp-btn py-1 px-2 text-xs">Siguiente</button>
          </div>
        </div>
      ` : ''}
    `;

    viewport.querySelectorAll('[data-inv-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        invState.viewMode = btn.getAttribute('data-inv-view');
        invState.page = 1;
        renderInventarioBody(viewport);
      });
    });

    viewport.querySelector('#inv-search')?.addEventListener('input', (e) => {
      invState.search = e.target.value;
      invState.page = 1;
      renderInventarioBody(viewport);
      const inp = viewport.querySelector('#inv-search');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });
    viewport.querySelector('#inv-status')?.addEventListener('change', (e) => {
      invState.status = e.target.value;
      invState.page = 1;
      renderInventarioBody(viewport);
    });
    viewport.querySelector('#inv-location')?.addEventListener('change', (e) => {
      invState.location = e.target.value;
      invState.page = 1;
      renderInventarioBody(viewport);
    });
    viewport.querySelector('#inv-sort')?.addEventListener('change', (e) => {
      invState.sort = e.target.value;
      invState.page = 1;
      renderInventarioBody(viewport);
    });

    viewport.querySelector('#inv-prev-pg')?.addEventListener('click', () => {
      if (invState.page > 1) {
        invState.page -= 1;
        renderInventarioBody(viewport);
      }
    });
    viewport.querySelector('#inv-next-pg')?.addEventListener('click', () => {
      if (invState.page < totalPages) {
        invState.page += 1;
        renderInventarioBody(viewport);
      }
    });

    viewport.querySelectorAll('[data-emp-open-veh]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const vid = el.getAttribute('data-emp-open-veh');
        const found = invState.vehicles.find((x) => x.id === vid);
        openVehicleDetailDrawer(found);
      });
    });
  }

  async function renderInventario(viewport) {
    try {
      const data = await api('/api/empleado/vehicles');
      invState.vehicles = data.vehicles || [];
      invState.referenceRate = Number(data.referenceRate) || 8.9;
      renderInventarioBody(viewport);
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, 'AuraEmployee.reload()');
    }
  }

  /* =========================================================================
     MÓDULO 10: CENTRO DE NOTIFICACIONES
     ========================================================================= */
  let notifCenterFilter = 'all';
  let notifModuleFilter = 'all';

  async function renderNotificaciones(viewport) {
    try {
      const data = await api('/api/empleado/notifications');
      if (typeof ns.applyNotificationSnapshot === 'function') {
        ns.applyNotificationSnapshot(data);
      }
      const items = data.items || [];
      const filtered = items.filter((n) => {
        if (notifCenterFilter === 'unread' && n.read) return false;
        if (notifModuleFilter !== 'all' && n.module !== notifModuleFilter) return false;
        return true;
      });

      const moduleMap = {
        consultas: 'consultas',
        citas: 'agenda',
        reservas: 'reservas',
        ventas: 'ventas',
        financiamiento: 'financiamiento',
        vehiculos: 'inventario',
        inventario: 'inventario',
        clientes: 'clientes'
      };

      viewport.innerHTML = `
        <section class="emp-card p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-display-emp font-semibold text-base">Centro de notificaciones operativas</h2>
            <p class="text-xs text-[var(--emp-text-muted)]">${data.unreadCount} sin leer de ${data.totalCount} eventos comerciales</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <div class="flex items-center p-0.5 rounded-md border border-[var(--emp-border)] bg-[var(--emp-surface-2)] text-xs">
              <button type="button" data-nc-filter="all" class="px-2.5 py-1 rounded ${notifCenterFilter === 'all' ? 'bg-[var(--emp-surface)] font-semibold border border-[var(--emp-border)]' : 'text-[var(--emp-text-muted)]'}">Todas</button>
              <button type="button" data-nc-filter="unread" class="px-2.5 py-1 rounded ${notifCenterFilter === 'unread' ? 'bg-[var(--emp-surface)] font-semibold border border-[var(--emp-border)]' : 'text-[var(--emp-text-muted)]'}">Sin leer (${data.unreadCount})</button>
            </div>
            <select id="nc-mod-filter" aria-label="Filtrar notificaciones por módulo" class="emp-select w-auto py-1.5 text-xs">
              <option value="all" ${notifModuleFilter === 'all' ? 'selected' : ''}>Todos los módulos</option>
              <option value="consultas" ${notifModuleFilter === 'consultas' ? 'selected' : ''}>Consultas</option>
              <option value="citas" ${notifModuleFilter === 'citas' ? 'selected' : ''}>Agenda / Citas</option>
              <option value="reservas" ${notifModuleFilter === 'reservas' ? 'selected' : ''}>Reservas</option>
              <option value="ventas" ${notifModuleFilter === 'ventas' ? 'selected' : ''}>Ventas</option>
              <option value="financiamiento" ${notifModuleFilter === 'financiamiento' ? 'selected' : ''}>Financiamiento</option>
            </select>
            <button id="nc-read-all" type="button" ${data.unreadCount === 0 ? 'disabled' : ''} class="emp-btn text-xs">Marcar todas leídas</button>
          </div>
        </section>

        <section class="emp-card divide-y divide-[var(--emp-border-soft)]">
          ${filtered.length ? filtered.map((n) => `
            <div class="p-4 flex items-start justify-between gap-4 ${n.read ? 'opacity-75' : 'bg-[var(--emp-surface-2)]/50'}">
              <button type="button" data-nc-open="${esc(n.id)}" data-nc-target="${esc(moduleMap[n.module] || 'inicio')}" class="text-left flex-1 min-w-0 space-y-1 bg-transparent border-0 p-0 cursor-pointer text-[var(--emp-text)]">
                <div class="flex flex-wrap items-center gap-2">
                  ${!n.read ? '<span class="w-2 h-2 rounded-full bg-[#DA291C] shrink-0"></span>' : ''}
                  <span class="font-semibold text-xs">${esc(n.title)}</span>
                  <span class="emp-tag text-[10px]">${esc(n.module)}</span>
                  <span class="font-mono-emp text-[11px] text-[var(--emp-text-muted)]">${esc(formatRelativeTime(n.at))}</span>
                </div>
                <p class="text-xs text-[var(--emp-text-sec)]">${esc(n.message)}</p>
                <div class="font-mono-emp text-[10.5px] text-[var(--emp-text-muted)]">${formatDateTime(n.at)}</div>
              </button>
              <div class="flex items-center gap-1.5 shrink-0">
                ${!n.read ? `<button type="button" data-nc-mark="${esc(n.id)}" class="emp-btn text-xs py-1 px-2">Leída</button>` : ''}
                <button type="button" data-nc-del="${esc(n.id)}" class="emp-btn text-xs py-1 px-2 text-[var(--emp-text-muted)] hover:text-[#DA291C]">Archivar</button>
              </div>
            </div>
          `).join('') : `
            <div class="p-10 text-center text-xs text-[var(--emp-text-muted)]">No hay notificaciones en esta vista.</div>
          `}
        </section>
      `;

      viewport.querySelectorAll('[data-nc-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          notifCenterFilter = btn.getAttribute('data-nc-filter');
          renderNotificaciones(viewport);
        });
      });

      viewport.querySelector('#nc-mod-filter')?.addEventListener('change', (e) => {
        notifModuleFilter = e.target.value;
        renderNotificaciones(viewport);
      });

      viewport.querySelector('#nc-read-all')?.addEventListener('click', async () => {
        await api('/api/empleado/notifications/read-all', { method: 'POST' });
        renderNotificaciones(viewport);
      });

      viewport.querySelectorAll('[data-nc-mark]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await api(`/api/empleado/notifications/${encodeURIComponent(btn.getAttribute('data-nc-mark'))}/read`, { method: 'PATCH' });
          renderNotificaciones(viewport);
        });
      });

      viewport.querySelectorAll('[data-nc-del]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await api(`/api/empleado/notifications/${encodeURIComponent(btn.getAttribute('data-nc-del'))}`, { method: 'DELETE' });
          renderNotificaciones(viewport);
        });
      });

      viewport.querySelectorAll('[data-nc-open]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const id = btn.getAttribute('data-nc-open');
          const mod = btn.getAttribute('data-nc-target');
          await api(`/api/empleado/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' }).catch(() => {});
          ns.navigate(mod);
        });
      });
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, 'AuraEmployee.reload()');
    }
  }

  ns.modules = ns.modules || {};
  ns.modules.inicio = renderInicio;
  ns.modules.inventario = renderInventario;
  ns.modules.notificaciones = renderNotificaciones;
  ns.homeActions = { openVehicleDetailDrawer };
})(window.AuraEmployee);
