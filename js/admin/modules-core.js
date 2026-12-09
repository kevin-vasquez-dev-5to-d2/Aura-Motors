/**
 * AURA MOTORS — CORE MODULES: DASHBOARD, INVENTARIO, VEHÍCULOS (CRUD + UPLOAD)
 */
window.AuraAdmin = window.AuraAdmin || {};

(function (ns) {
  const { esc, formatRd, formatCompactRd, formatDate, formatDateTime, statusBadge, hasPerm, guardPerm, api, withLock, renderEmptyState, renderErrorState } = ns.utils;

  const VEHICLE_IMAGE_PRESETS = [
    { label: 'Toyota Prado TXL', url: '/src/assets/images/toyota_prado_txl_1794259287371.jpg' },
    { label: 'Toyota Hilux SR5', url: '/src/assets/images/toyota_hilux_truck_1794259286378.jpg' },
    { label: 'Toyota Fortuner', url: '/src/assets/images/toyota_fortuner_suv_1794259290778.jpg' },
    { label: 'Toyota 4Runner', url: '/src/assets/images/toyota_4runner_suv_1794259290664.jpg' },
    { label: 'Hyundai Sonata LF', url: '/src/assets/images/hyundai_sonata_lf_1794259285846.jpg' },
    { label: 'Toyota Vitz', url: '/src/assets/images/toyota_vitz_hatch_1794259286877.jpg' },
    { label: 'Kia K5 GT-Line', url: '/src/assets/images/kia_k5_sedan_1794259289397.jpg' },
    { label: 'Honda CR-V AWD', url: '/src/assets/images/honda_crv_suv_1794259290558.jpg' },
    { label: 'Honda Civic Touring', url: '/src/assets/images/honda_civic_sedan_1794259289266.jpg' },
    { label: 'Toyota Camry XSE', url: '/src/assets/images/toyota_camry_xse_1794259738036.jpg' },
    { label: 'Mercedes GLE 450', url: '/src/assets/images/mercedes_gle_suv_1794259292066.jpg' },
    { label: 'Porsche 911 GT3 RS', url: '/src/assets/images/porsche_911_gt3rs_1794259292474.jpg' },
    { label: 'Daihatsu Hijet', url: '/src/assets/images/daihatsu_hijet_truck_1794259288390.jpg' }
  ];

  /* =========================================================================
     MÓDULO 1: DASHBOARD PRINCIPAL (COMPOSICIÓN EXACTA AIDRIVE)
     ========================================================================= */
  let dashboardDays = 90;
  let donutMode = 'status';
  let barMode = 'brand';

  async function renderDashboard(viewport) {
    try {
      const data = await api(`/api/admin/dashboard?days=${dashboardDays}`);
      const k = data.kpis;
      const showcase = data.showcaseVehicles || [];

      const showcaseHtml = showcase.length
        ? showcase.map((v) => `
          <article class="showcase-vehicle-card" data-vid="${esc(v.id)}">
            <div class="relative aspect-[16/9] bg-black/50 overflow-hidden">
              <img src="${esc(v.image)}" alt="${esc(v.title)}" class="w-full h-full object-cover">
              <div class="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                ${statusBadge(v.status)}
              </div>
              <div class="absolute top-2.5 right-2.5 flex items-center gap-1">
                <button type="button" data-quick-edit="${esc(v.id)}" title="${hasPerm('vehicles:update') ? 'Editar ficha' : 'Requiere permiso: Editar vehículo'}" class="w-6 h-6 rounded-md bg-black/75 text-white hover:bg-[#DA291C] flex items-center justify-center transition-colors ${hasPerm('vehicles:update') ? '' : 'opacity-65'}">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/></svg>
                </button>
                <button type="button" data-quick-toggle-pub="${esc(v.id)}" data-pub="${v.published ? '1' : '0'}" title="${hasPerm('vehicles:publish') ? (v.published ? 'Ocultar del catálogo público' : 'Publicar en catálogo') : 'Requiere permiso: Publicar/Ocultar'}" class="w-6 h-6 rounded-md bg-black/75 text-white hover:bg-[#FFC000] hover:text-black flex items-center justify-center transition-colors ${hasPerm('vehicles:publish') ? '' : 'opacity-65'}">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="${v.published ? 'M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z' : 'M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M3 3l18 18'}"/></svg>
                </button>
              </div>
            </div>
            <div class="p-3.5 flex-1 flex flex-col justify-between space-y-2.5">
              <div>
                <div class="flex items-center justify-between text-[10px] font-mono-tech text-[var(--adm-text-dim)]">
                  <span>${esc(v.brand)} · ${v.year}</span>
                  <span>${esc(v.sku)}</span>
                </div>
                <h3 class="font-display font-bold text-base uppercase tracking-wide truncate mt-0.5">${esc(v.title)}</h3>
                <p class="text-[11px] text-[var(--adm-text-muted)] truncate">${esc(v.mileageText)} · ${esc(v.location)}</p>
              </div>
              <div class="pt-2 border-t border-[var(--adm-border)] flex items-center justify-between gap-2">
                <span class="font-display font-bold text-lg text-[var(--adm-text)] tabular-nums">${formatRd(v.priceNumeric)}</span>
                <button type="button" data-quick-detail="${esc(v.id)}" class="text-[11px] font-mono-tech text-[var(--adm-accent)] hover:underline uppercase font-semibold">Detalle →</button>
              </div>
            </div>
          </article>
        `).join('')
        : renderEmptyState('Sin vehículos registrados', 'Registre su primera unidad en el módulo Vehículos.');

      viewport.innerHTML = `
        <!-- FILA SUPERIOR DE VEHÍCULOS (ESTILO AIDRIVE) -->
        <section class="admin-card p-4 sm:p-5 space-y-3.5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-3">
              <h2 class="font-display font-bold text-lg sm:text-xl uppercase tracking-wide">Flota en Exhibición</h2>
              <span class="font-mono-tech text-[11px] text-[var(--adm-text-muted)] tabular-nums">${k.totalVehicles} unidades registradas</span>
            </div>
            <div class="flex items-center gap-2">
              <div class="flex items-center bg-[var(--adm-surface-2)] border border-[var(--adm-border)] rounded-lg p-0.5 text-[11px] font-mono-tech">
                ${[30, 90, 180].map((d) => `
                  <button type="button" data-dash-days="${d}" class="px-2.5 py-1 rounded-md transition-colors ${dashboardDays === d ? 'bg-[#DA291C] text-white font-semibold badge-preserved' : 'text-[var(--adm-text-muted)] hover:text-[var(--adm-text)]'}">${d}D</button>
                `).join('')}
              </div>
              <button id="dash-add-vehicle-btn" type="button" class="adm-btn adm-btn-primary text-xs ${hasPerm('vehicles:create') ? '' : 'opacity-75'}">${hasPerm('vehicles:create') ? '' : '🔒 '}+ Nuevo Vehículo</button>
            </div>
          </div>
          <div class="showcase-scroll">${showcaseHtml}</div>
        </section>

        <!-- CUADRÍCULA CENTRAL DE ESTADÍSTICAS (3 COLUMNAS EXACTAS COMO AIDRIVE) -->
        <section class="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <!-- Columna Izquierda: Mini Resumen + Dona -->
          <div class="xl:col-span-4 2xl:col-span-3 min-w-0 space-y-4">
            <div class="admin-card p-4 space-y-3">
              <div class="flex items-center justify-between gap-2">
                <h3 class="font-display font-bold text-base uppercase tracking-wide">Resumen Operativo</h3>
                <span class="font-mono-tech text-[10px] text-[var(--adm-green)] uppercase shrink-0">Tiempo Real</span>
              </div>
              <div class="grid grid-cols-2 gap-2.5 text-xs">
                <div class="admin-card-subtle p-2.5">
                  <span class="text-[10px] font-mono-tech text-[var(--adm-text-dim)] uppercase block">Disponibles</span>
                  <strong class="font-display font-bold text-xl text-[var(--adm-green)] tabular-nums">${k.availableVehicles}</strong>
                </div>
                <div class="admin-card-subtle p-2.5">
                  <span class="text-[10px] font-mono-tech text-[var(--adm-text-dim)] uppercase block">Reservados</span>
                  <strong class="font-display font-bold text-xl text-[var(--adm-gold)] tabular-nums">${k.reservedVehicles}</strong>
                </div>
                <div class="admin-card-subtle p-2.5">
                  <span class="text-[10px] font-mono-tech text-[var(--adm-text-dim)] uppercase block">Vendidos</span>
                  <strong class="font-display font-bold text-xl text-[var(--adm-accent)] tabular-nums">${k.soldVehicles}</strong>
                </div>
                <div class="admin-card-subtle p-2.5">
                  <span class="text-[10px] font-mono-tech text-[var(--adm-text-dim)] uppercase block">Stock Activo</span>
                  <strong class="font-display font-bold text-base tabular-nums">${formatCompactRd(k.inventoryValueRd)}</strong>
                </div>
              </div>
            </div>

            <div class="admin-card p-4 space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h3 class="font-display font-bold text-base uppercase tracking-wide">Distribución</h3>
                <div class="flex items-center bg-[var(--adm-surface-2)] border border-[var(--adm-border)] rounded-lg p-0.5 text-[10px] font-mono-tech">
                  <button type="button" data-donut-mode="status" class="px-2 py-0.5 rounded transition-colors ${donutMode === 'status' ? 'bg-[var(--adm-surface-3)] text-[var(--adm-text)] font-semibold' : 'text-[var(--adm-text-muted)]'}">Estado</button>
                  <button type="button" data-donut-mode="condition" class="px-2 py-0.5 rounded transition-colors ${donutMode === 'condition' ? 'bg-[var(--adm-surface-3)] text-[var(--adm-text)] font-semibold' : 'text-[var(--adm-text-muted)]'}">Gama</button>
                </div>
              </div>
              <div id="dash-donut-mount" class="min-w-0"></div>
            </div>
          </div>

          <!-- Columna Central: Gráfico Principal de Líneas Suaves -->
          <div class="xl:col-span-4 2xl:col-span-5 min-w-0 admin-card p-4 sm:p-5 flex flex-col justify-between space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div>
                <h3 class="font-display font-bold text-lg uppercase tracking-wide">Evolución de Ventas y Consultas</h3>
                <p class="text-[11px] font-mono-tech text-[var(--adm-text-muted)]">Ingresos cerrados en RD$ vs demanda recibida (últimos 6 meses)</p>
              </div>
              <button id="dash-quick-sale-btn" type="button" title="Registrar venta" class="adm-btn px-2.5 py-1.5 text-xs ${hasPerm('sales:create') ? '' : 'opacity-75'}">${hasPerm('sales:create') ? '' : '🔒 '}+ Venta</button>
            </div>
            <div id="dash-timeline-mount" class="flex-1"></div>
            <div class="flex items-center gap-5 text-[11px] font-mono-tech pt-1 border-t border-[var(--adm-border)]">
              <span class="flex items-center gap-1.5"><span class="w-2.5 h-0.5 bg-[#DA291C] inline-block"></span> Ventas (${formatCompactRd(k.periodSalesRd)})</span>
              <span class="flex items-center gap-1.5"><span class="w-2.5 h-0.5 bg-[#FFC000] inline-block"></span> Consultas CRM (${k.pendingInquiries} activas)</span>
            </div>
          </div>

          <!-- Columna Derecha: Barras + Tendencia Iluminada -->
          <div class="xl:col-span-4 admin-card p-4 sm:p-5 flex flex-col justify-between space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div>
                <h3 class="font-display font-bold text-lg uppercase tracking-wide">${barMode === 'views' ? 'Vehículos Más Vistos' : 'Unidades por Marca'}</h3>
                <p class="text-[11px] font-mono-tech text-[var(--adm-text-muted)]">${barMode === 'views' ? 'Interacciones reales del catálogo público' : 'Distribución actual del inventario'}</p>
              </div>
              <div class="flex items-center bg-[var(--adm-surface-2)] border border-[var(--adm-border)] rounded-lg p-0.5 text-[10px] font-mono-tech">
                <button type="button" data-bar-mode="brand" class="px-2 py-1 rounded ${barMode === 'brand' ? 'bg-[var(--adm-surface-3)] text-[var(--adm-text)] font-semibold' : 'text-[var(--adm-text-muted)]'}">Marcas</button>
                <button type="button" data-bar-mode="views" class="px-2 py-1 rounded ${barMode === 'views' ? 'bg-[var(--adm-surface-3)] text-[var(--adm-text)] font-semibold' : 'text-[var(--adm-text-muted)]'}">Vistos</button>
              </div>
            </div>
            <div id="dash-bar-mount" class="flex-1"></div>
          </div>
        </section>

        <!-- FILA DE LOS 8 INDICADORES CLAVE EXIGIDOS -->
        <section class="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
          ${[
            ['Total Vehículos', k.totalVehicles, 'Inventario global'],
            ['Disponibles', k.availableVehicles, 'Listos para entrega'],
            ['Reservados', k.reservedVehicles, 'Con depósito activo'],
            ['Vendidos', k.soldVehicles, 'Histórico cerrado'],
            ['Clientes', k.registeredClients, 'Base CRM verificada'],
            ['Consultas Pend.', k.pendingInquiries, 'Requieren seguimiento'],
            ['Citas Activas', k.scheduledAppointments, 'Pruebas & atelier'],
            [`Ventas (${dashboardDays}d)`, k.periodSalesCount, formatCompactRd(k.periodSalesRd)]
          ].map(([label, val, sub]) => `
            <div class="admin-card p-3.5 space-y-1">
              <span class="font-mono-tech text-[10px] uppercase text-[var(--adm-text-dim)] block truncate">${esc(label)}</span>
              <strong class="font-display font-bold text-2xl tabular-nums block">${esc(val)}</strong>
              <span class="font-mono-tech text-[10px] text-[var(--adm-text-muted)] block truncate">${esc(sub)}</span>
            </div>
          `).join('')}
        </section>

        <!-- INFORMACIÓN OPERATIVA COMPLEMENTARIA REAL -->
        <section class="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <!-- Próximas Citas & Consultas Pendientes -->
          <div class="admin-card p-4 sm:p-5 space-y-3">
            <div class="flex items-center justify-between">
              <h3 class="font-display font-bold text-lg uppercase">Próximas Citas</h3>
              <button type="button" data-jump-module="citas" class="text-[11px] font-mono-tech text-[var(--adm-accent)] hover:underline">Ver agenda →</button>
            </div>
            <div class="space-y-2">
              ${(data.feeds.upcomingAppointments || []).length
                ? data.feeds.upcomingAppointments.map((a) => `
                  <div class="admin-card-subtle p-3 flex items-center justify-between gap-2 text-xs">
                    <div class="min-w-0">
                      <p class="font-semibold truncate">${esc(a.clientName)} · ${esc(a.vehicleTitle)}</p>
                      <p class="font-mono-tech text-[10px] text-[var(--adm-text-muted)]">${formatDateTime(a.scheduledAt)} · ${esc(a.showroom)}</p>
                    </div>
                    ${statusBadge(a.status)}
                  </div>
                `).join('')
                : `<p class="text-xs text-[var(--adm-text-muted)] py-4">No hay citas próximas programadas.</p>`}
            </div>
          </div>

          <!-- Consultas Pendientes -->
          <div class="admin-card p-4 sm:p-5 space-y-3">
            <div class="flex items-center justify-between">
              <h3 class="font-display font-bold text-lg uppercase">Consultas Pendientes</h3>
              <button type="button" data-jump-module="consultas" class="text-[11px] font-mono-tech text-[var(--adm-accent)] hover:underline">Gestionar →</button>
            </div>
            <div class="space-y-2">
              ${(data.feeds.pendingInquiriesList || []).length
                ? data.feeds.pendingInquiriesList.map((i) => `
                  <div class="admin-card-subtle p-3 flex items-center justify-between gap-2 text-xs">
                    <div class="min-w-0">
                      <p class="font-semibold truncate">${esc(i.clientName)} · <span class="text-[var(--adm-text-muted)]">${esc(i.vehicleTitle)}</span></p>
                      <p class="font-mono-tech text-[10px] text-[var(--adm-text-muted)]">${esc(i.code)} · ${esc(i.assignedName)}</p>
                    </div>
                    ${statusBadge(i.status)}
                  </div>
                `).join('')
                : `<p class="text-xs text-[var(--adm-text-muted)] py-4">Todas las consultas han sido atendidas.</p>`}
            </div>
          </div>

          <!-- Alertas & Actividad Reciente -->
          <div class="admin-card p-4 sm:p-5 space-y-3">
            <div class="flex items-center justify-between">
              <h3 class="font-display font-bold text-lg uppercase">Alertas y Auditoría</h3>
              <button type="button" data-jump-module="auditoria" class="text-[11px] font-mono-tech text-[var(--adm-accent)] hover:underline">Bitácora →</button>
            </div>
            <div class="space-y-2">
              ${data.feeds.operational?.length?`<details class="admin-card-subtle p-3" open>
 <summary class="font-semibold text-xs cursor-pointer">Pendientes operativos (${data.feeds.operational.length})</summary>
 <ul class="space-y-2 mt-2">${data.feeds.operational.map(alert=>`<li class="flex items-start justify-between gap-2 text-xs">
 <span><strong>${esc(alert.title)}</strong><br><span class="text-[var(--adm-text-muted)]">${esc(alert.detail)}</span></span>
 <a class="underline text-[var(--adm-accent)]" href="/admin.html?${esc(new URLSearchParams({report:alert.report,record:alert.record,day:alert.day}).toString())}">Ver registro</a></li>`).join('')}</ul>
 </details>`:''}
${(data.feeds.alerts || []).slice(0, 3).map((al) => `
                <div class="admin-card-subtle p-2.5 flex items-start justify-between gap-2 text-xs border-l-2 ${al.level === 'warning' ? 'border-l-[#DA291C]' : al.level === 'info' ? 'border-l-[#FFC000]' : 'border-l-[var(--adm-border)]'}">
                  <div class="min-w-0">
                    <p class="font-semibold text-[11.5px]">${esc(al.title)}</p>
                    <p class="text-[10.5px] text-[var(--adm-text-muted)] truncate">${esc(al.detail)}</p>
                  </div>
                  <button type="button" data-jump-module="${esc(al.module)}" class="text-[10px] font-mono-tech text-[var(--adm-accent)] hover:underline flex-shrink-0">Abrir</button>
                </div>
              `).join('')}
              ${(data.feeds.recentActivity || []).slice(0, 2).map((log) => `
                <div class="px-2.5 py-1.5 text-[11px] font-mono-tech text-[var(--adm-text-muted)] flex items-center justify-between gap-2">
                  <span class="truncate">${esc(log.actorName)}: ${esc(log.detail)}</span>
                  <span class="text-[9px] flex-shrink-0">${formatDateTime(log.createdAt)}</span>
                </div>
              `).join('')}
            </div>
          </div>
        </section>
      `;

      // Renderizar gráficos con los datos reales
      const drawCharts = () => {
        const donutEl = document.getElementById('dash-donut-mount');
        const timelineEl = document.getElementById('dash-timeline-mount');
        const barEl = document.getElementById('dash-bar-mount');
        if (donutEl) {
          const segs = donutMode === 'condition' ? data.charts.conditionDistribution : data.charts.statusDistribution;
          donutEl.innerHTML = ns.charts.renderDonutChart(segs, k.totalVehicles, 'Flota');
        }
        if (timelineEl) ns.charts.renderTimelineChart(timelineEl, data.charts.timeline);
        if (barEl) {
          const items = barMode === 'views' ? data.charts.topViewed : data.charts.byBrand;
          ns.charts.renderBarTrendChart(barEl, items, barMode);
        }
      };
      drawCharts();
      ns.mountAuraAutomations?.(viewport);
      ns.mountAuraIntelligence?.(viewport);

      // Eventos del dashboard
      viewport.querySelectorAll('[data-dash-days]').forEach((btn) => {
        btn.addEventListener('click', () => {
          dashboardDays = parseInt(btn.getAttribute('data-dash-days'), 10);
          renderDashboard(viewport);
        });
      });

      viewport.querySelectorAll('[data-donut-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          donutMode = btn.getAttribute('data-donut-mode');
          renderDashboard(viewport);
        });
      });

      viewport.querySelectorAll('[data-bar-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          barMode = btn.getAttribute('data-bar-mode');
          renderDashboard(viewport);
        });
      });

      viewport.querySelectorAll('[data-jump-module]').forEach((btn) => {
        btn.addEventListener('click', () => ns.navigate(btn.getAttribute('data-jump-module')));
      });

      document.getElementById('dash-add-vehicle-btn')?.addEventListener('click', () => {
        if (!guardPerm('vehicles:create', 'Registrar nuevo vehículo')) return;
        openVehicleFormModal(null, () => renderDashboard(viewport));
      });
      document.getElementById('dash-quick-sale-btn')?.addEventListener('click', () => {
        if (!guardPerm('sales:create', 'Registrar cierre de venta oficial')) return;
        ns.navigate('ventas');
      });

      viewport.querySelectorAll('[data-quick-edit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!guardPerm('vehicles:update', 'Editar ficha técnica de vehículo')) return;
          const id = btn.getAttribute('data-quick-edit');
          const v = showcase.find((x) => x.id === id);
          if (v) openVehicleFormModal(v, () => renderDashboard(viewport));
        });
      });

      viewport.querySelectorAll('[data-quick-detail]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-quick-detail');
          const v = showcase.find((x) => x.id === id);
          if (v) openVehicleDetailModal(v);
        });
      });

      viewport.querySelectorAll('[data-quick-toggle-pub]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!guardPerm('vehicles:publish', 'Publicar u ocultar vehículo del catálogo público')) return;
          withLock(`pub-${btn.getAttribute('data-quick-toggle-pub')}`, async () => {
            const id = btn.getAttribute('data-quick-toggle-pub');
            const curPub = btn.getAttribute('data-pub') === '1';
            await api(`/api/admin/vehicles/${id}/status`, {
              method: 'PATCH',
              body: JSON.stringify({ published: !curPub })
            });
            ns.toast(!curPub ? 'Unidad publicada en catálogo.' : 'Unidad ocultada del catálogo.');
            renderDashboard(viewport);
          }).catch((err) => { if (err.status !== 403) ns.toast(err.message, 'error'); });
        });
      });
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, `window.AuraAdmin.reload()`);
    }
  }

  /* =========================================================================
     MÓDULO 2: INVENTARIO (CONTROL DE DISPONIBILIDAD, SEDES Y STOCK)
     ========================================================================= */
  async function renderInventory(viewport) {
    try {
      const { vehicles } = await api('/api/admin/vehicles');
      let locFilter = 'all';
      let statusFilter = 'all';

      const draw = () => {
        const filtered = vehicles.filter((v) => {
          const mLoc = locFilter === 'all' || v.location.toLowerCase() === locFilter;
          const mSt = statusFilter === 'all' || v.status === statusFilter;
          return mLoc && mSt;
        });

        const totalStockValue = vehicles.filter((v) => v.status !== 'Vendido').reduce((a, v) => a + (Number(v.priceNumeric) || 0), 0);
        const byLoc = ['Santo Domingo', 'Santiago', 'La Vega'].map((loc) => ({
          loc,
          count: vehicles.filter((v) => v.location === loc && v.status !== 'Vendido').length
        }));

        viewport.innerHTML = `
          <div class="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div class="admin-card p-4">
              <span class="font-mono-tech text-[10px] text-[var(--adm-text-dim)] uppercase">Valor Total en Stock</span>
              <strong class="font-display font-bold text-2xl tabular-nums block mt-1">${formatRd(totalStockValue)}</strong>
            </div>
            ${byLoc.map((b) => `
              <div class="admin-card p-4">
                <span class="font-mono-tech text-[10px] text-[var(--adm-text-dim)] uppercase">Sede ${esc(b.loc)}</span>
                <strong class="font-display font-bold text-2xl tabular-nums block mt-1">${b.count} unidades</strong>
              </div>
            `).join('')}
          </div>

          <div class="admin-card p-4 sm:p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="font-display font-bold text-xl uppercase">Control Operativo de Inventario</h2>
                <p class="text-xs text-[var(--adm-text-muted)]">Cambie la disponibilidad o visibilidad pública en un clic (sincronización inmediata con el sitio web).</p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <select id="inv-loc-filter" aria-label="Filtrar por sede" class="adm-select w-auto text-xs">
                  <option value="all">Todas las sedes</option>
                  <option value="santo domingo" ${locFilter === 'santo domingo' ? 'selected' : ''}>Santo Domingo</option>
                  <option value="santiago" ${locFilter === 'santiago' ? 'selected' : ''}>Santiago</option>
                  <option value="la vega" ${locFilter === 'la vega' ? 'selected' : ''}>La Vega</option>
                </select>
                <select id="inv-status-filter" aria-label="Filtrar por estado del vehículo" class="adm-select w-auto text-xs">
                  <option value="all">Todos los estados</option>
                  ${['Disponible', 'Reservado', 'En Preparación', 'Vendido', 'Oculto'].map((st) => `
                    <option value="${st}" ${statusFilter === st ? 'selected' : ''}>${st}</option>
                  `).join('')}
                </select>
              </div>
            </div>

            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th>SKU / VIN</th>
                    <th>Unidad</th>
                    <th>Sede</th>
                    <th>Peritaje 150 Pts</th>
                    <th>Precio RD$</th>
                    <th>Estado</th>
                    <th>Catálogo Público</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  ${filtered.map((v) => `
                    <tr>
                      <td class="font-mono-tech text-[11px]">
                        <div class="font-semibold">${esc(v.sku)}</div>
                        <div class="text-[10px] text-[var(--adm-text-dim)]">${esc(v.vin)}</div>
                      </td>
                      <td>
                        <div class="flex items-center gap-2.5">
                          <img src="${esc(v.image)}" alt="" class="w-12 h-8 rounded object-cover border border-[var(--adm-border)] flex-shrink-0">
                          <div>
                            <div class="font-semibold text-xs">${esc(v.title)}</div>
                            <div class="text-[10px] font-mono-tech text-[var(--adm-text-muted)]">${v.year} · ${esc(v.mileageText)}</div>
                          </div>
                        </div>
                      </td>
                      <td class="text-xs">${esc(v.location)}</td>
                      <td class="font-mono-tech text-[11px]">
                        ${v.inspectionCertified
                          ? `<span class="adm-badge adm-badge-green">✓ ${esc(v.inspectionScore || 148)}/150</span>`
                          : `<span class="adm-badge adm-badge-muted">Pendiente</span>`}
                      </td>
                      <td class="font-mono-tech font-semibold tabular-nums">${formatRd(v.priceNumeric)}</td>
                      <td>
                        <select aria-label="Estado del vehículo" data-inv-status="${esc(v.id)}" data-prev="${esc(v.status)}" class="adm-select py-1 px-2 text-xs w-36 ${hasPerm('vehicles:publish') ? '' : 'opacity-75'}">
                          ${['Disponible', 'Reservado', 'En Preparación', 'Vendido', 'Oculto'].map((st) => `
                            <option value="${st}" ${v.status === st ? 'selected' : ''}>${st}</option>
                          `).join('')}
                        </select>
                      </td>
                      <td>
                        <button type="button" data-inv-pub="${esc(v.id)}" data-cur="${v.published ? '1' : '0'}" class="adm-btn py-1 px-2.5 text-[11px] ${v.published ? 'text-[var(--adm-green)]' : 'text-[var(--adm-text-muted)]'} ${hasPerm('vehicles:publish') ? '' : 'opacity-75'}">
                          ${hasPerm('vehicles:publish') ? '' : '🔒 '}${v.published ? '● Visible en web' : '○ Oculto'}
                        </button>
                      </td>
                      <td>
                        <div class="inline-flex items-center gap-1.5">
                          <button type="button" data-inv-inspect="${esc(v.id)}" class="adm-btn py-1 px-2.5 text-[11px] ${hasPerm('peritaje:certificar') ? 'text-[#FFC000] border-[#FFC000]/40' : 'opacity-75'}">${hasPerm('peritaje:certificar') ? '' : '🔒 '}Peritaje 150</button>
                          <button type="button" data-inv-edit="${esc(v.id)}" class="adm-btn py-1 px-2.5 text-[11px] ${hasPerm('vehicles:update') ? '' : 'opacity-75'}">${hasPerm('vehicles:update') ? '' : '🔒 '}Editar</button>
                        </div>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;

        document.getElementById('inv-loc-filter')?.addEventListener('change', (e) => { locFilter = e.target.value; draw(); });
        document.getElementById('inv-status-filter')?.addEventListener('change', (e) => { statusFilter = e.target.value; draw(); });

        viewport.querySelectorAll('[data-inv-status]').forEach((sel) => {
          sel.addEventListener('change', async () => {
            const prev = sel.getAttribute('data-prev');
            if (!guardPerm('vehicles:publish', 'Cambiar estado comercial del vehículo')) {
              sel.value = prev;
              return;
            }
            const id = sel.getAttribute('data-inv-status');
            try {
              const { vehicle } = await api(`/api/admin/vehicles/${id}/status`, {
                method: 'PATCH',
                body: JSON.stringify({ status: sel.value })
              });
              const target = vehicles.find((x) => x.id === id);
              if (target) Object.assign(target, vehicle);
              ns.toast(`Estado actualizado a ${vehicle.status}.`);
              draw();
            } catch (err) {
              sel.value = prev;
              if (err.status !== 403) ns.toast(err.message, 'error');
            }
          });
        });

        viewport.querySelectorAll('[data-inv-pub]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            if (!guardPerm('vehicles:publish', 'Publicar u ocultar unidad del catálogo público')) return;
            const id = btn.getAttribute('data-inv-pub');
            const cur = btn.getAttribute('data-cur') === '1';
            try {
              const { vehicle } = await api(`/api/admin/vehicles/${id}/status`, {
                method: 'PATCH',
                body: JSON.stringify({ published: !cur })
              });
              const target = vehicles.find((x) => x.id === id);
              if (target) Object.assign(target, vehicle);
              ns.toast(vehicle.published ? 'Unidad publicada en el sitio público.' : 'Unidad ocultada del sitio público.');
              draw();
            } catch (err) {
              if (err.status !== 403) ns.toast(err.message, 'error');
            }
          });
        });

        viewport.querySelectorAll('[data-inv-inspect]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (!guardPerm('peritaje:certificar', 'Emitir certificado de peritaje 150 puntos', 'Inspector Forense o Administrador')) return;
            const v = vehicles.find((x) => x.id === btn.getAttribute('data-inv-inspect'));
            if (v) openInspectionModal(v, () => renderInventory(viewport));
          });
        });

        viewport.querySelectorAll('[data-inv-edit]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (!guardPerm('vehicles:update', 'Editar ficha técnica del vehículo')) return;
            const v = vehicles.find((x) => x.id === btn.getAttribute('data-inv-edit'));
            if (v) openVehicleFormModal(v, () => renderInventory(viewport));
          });
        });
      };

      draw();
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, `window.AuraAdmin.reload()`);
    }
  }

  /* =========================================================================
     MÓDULO 3: GESTIÓN DE VEHÍCULOS (CRUD COMPLETO, FOTOS, VIN ÚNICO)
     ========================================================================= */
  async function renderVehicles(viewport) {
    try {
      const { vehicles } = await api('/api/admin/vehicles');
      let q = '';
      let catFilter = 'all';
      let sortBy = 'recent';

      const draw = () => {
        let list = vehicles.filter((v) => {
          const text = `${v.title} ${v.brand} ${v.model} ${v.vin} ${v.sku}`.toLowerCase();
          const mQ = !q || text.includes(q);
          const mCat = catFilter === 'all' || v.category === catFilter;
          return mQ && mCat;
        });

        if (sortBy === 'price_desc') list = [...list].sort((a, b) => b.priceNumeric - a.priceNumeric);
        else if (sortBy === 'price_asc') list = [...list].sort((a, b) => a.priceNumeric - b.priceNumeric);
        else if (sortBy === 'views_desc') list = [...list].sort((a, b) => (b.views || 0) - (a.views || 0));

        viewport.innerHTML = `
          <div class="admin-card p-4 sm:p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="font-display font-bold text-2xl uppercase">Catálogo Maestro de Vehículos</h2>
                <p class="text-xs text-[var(--adm-text-muted)]">CRUD completo sincronizado con el sitio web público. Validación estricta de VIN único.</p>
              </div>
              <button id="veh-new-btn" type="button" class="adm-btn adm-btn-primary ${hasPerm('vehicles:create') ? '' : 'opacity-75'}">${hasPerm('vehicles:create') ? '' : '🔒 '}+ Registrar Vehículo</button>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <input id="veh-search" type="search" value="${esc(q)}" placeholder="Buscar por marca, modelo, VIN o SKU..." class="adm-input sm:col-span-6">
              <select id="veh-cat-filter" aria-label="Filtrar por categoría" class="adm-select sm:col-span-3">
                <option value="all">Todas las categorías</option>
                <option value="Nuevo" ${catFilter === 'Nuevo' ? 'selected' : ''}>Nuevos (0 KM)</option>
                <option value="Usado" ${catFilter === 'Usado' ? 'selected' : ''}>Usados Certified</option>
              </select>
              <select id="veh-sort" aria-label="Orden del catálogo" class="adm-select sm:col-span-3">
                <option value="recent" ${sortBy === 'recent' ? 'selected' : ''}>Orden: Más recientes</option>
                <option value="price_desc" ${sortBy === 'price_desc' ? 'selected' : ''}>Mayor precio RD$</option>
                <option value="price_asc" ${sortBy === 'price_asc' ? 'selected' : ''}>Menor precio RD$</option>
                <option value="views_desc" ${sortBy === 'views_desc' ? 'selected' : ''}>Más vistos</option>
              </select>
            </div>

            ${list.length ? `
              <div class="admin-table-wrap">
                <table class="admin-table">
                  <thead>
                    <tr>
                      <th>Vehículo</th>
                      <th>VIN / SKU</th>
                      <th>Condición / Peritaje</th>
                      <th>Precio RD$</th>
                      <th>Vistas</th>
                      <th>Estado</th>
                      <th class="text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${list.map((v) => `
                      <tr>
                        <td>
                          <div class="flex items-center gap-3">
                            <img src="${esc(v.image)}" alt="" class="w-14 h-9 rounded-md object-cover border border-[var(--adm-border)] flex-shrink-0">
                            <div>
                              <div class="font-semibold">${esc(v.title)}</div>
                              <div class="text-[11px] text-[var(--adm-text-muted)]">${esc(v.brand)} · ${v.year} · ${esc(v.location)}</div>
                            </div>
                          </div>
                        </td>
                        <td class="font-mono-tech text-[11px]">
                          <div>${esc(v.vin)}</div>
                          <div class="text-[10px] text-[var(--adm-text-dim)]">${esc(v.sku)}</div>
                        </td>
                        <td class="text-xs font-mono-tech">
                          <div>${esc(v.category)} · ${esc(v.mileageText)}</div>
                          <div class="text-[10px] ${v.inspectionCertified ? 'text-[var(--adm-green)]' : 'text-[var(--adm-text-dim)]'}">
                            ${v.inspectionCertified ? `✓ Peritaje ${esc(v.inspectionScore || 148)}/150` : 'Sin certificación 150'}
                          </div>
                        </td>
                        <td class="font-mono-tech font-semibold tabular-nums">${formatRd(v.priceNumeric)}</td>
                        <td class="font-mono-tech tabular-nums">${v.views || 0}</td>
                        <td>
                          <div class="flex flex-col gap-1 items-start">
                            ${statusBadge(v.status)}
                            <span class="text-[10px] font-mono-tech ${v.published ? 'text-[var(--adm-green)]' : 'text-[var(--adm-text-dim)]'}">${v.published ? 'Publicado' : 'Oculto'}</span>
                          </div>
                        </td>
                        <td class="text-right">
                          <div class="inline-flex items-center gap-1.5 flex-wrap justify-end">
                            <button type="button" data-veh-view="${esc(v.id)}" class="adm-btn py-1 px-2.5 text-[11px]">Ver</button>
                            <button type="button" data-veh-media="${esc(v.id)}" class="adm-btn py-1 px-2 text-[11px] ${hasPerm('vehicles:update') ? '' : 'opacity-75'}">${hasPerm('vehicles:update') ? '' : '🔒 '}Multimedia</button>
                            <button type="button" data-veh-inspect="${esc(v.id)}" class="adm-btn py-1 px-2 text-[11px] ${hasPerm('peritaje:certificar') ? 'text-[#FFC000]' : 'opacity-75'}">${hasPerm('peritaje:certificar') ? '' : '🔒 '}150 Pts</button>
                            <button type="button" data-veh-edit="${esc(v.id)}" class="adm-btn py-1 px-2.5 text-[11px] ${hasPerm('vehicles:update') ? '' : 'opacity-75'}">${hasPerm('vehicles:update') ? '' : '🔒 '}Editar</button>
                            <button type="button" data-veh-del="${esc(v.id)}" class="adm-btn adm-btn-danger py-1 px-2.5 text-[11px] ${hasPerm('vehicles:delete') ? '' : 'opacity-75'}">${hasPerm('vehicles:delete') ? '' : '🔒 '}Eliminar</button>
                          </div>
                        </td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : renderEmptyState('Sin coincidencias', 'Ajuste los criterios de búsqueda o registre una unidad nueva.')}
          </div>
        `;

        document.getElementById('veh-new-btn')?.addEventListener('click', () => {
          if (!guardPerm('vehicles:create', 'Registrar nuevo vehículo')) return;
          openVehicleFormModal(null, () => renderVehicles(viewport));
        });
        
document.getElementById('veh-search')?.addEventListener('input', (e) => {

    const input = e.currentTarget;
    const value = input.value;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const direction = input.selectionDirection;
    const wasFocused = document.activeElement === input;

    q = value.trim().toLowerCase();

    draw();

    const newInput = document.getElementById('veh-search');

    if (!newInput) return;

    newInput.value = value;

    if (wasFocused) {

        newInput.focus({ preventScroll: true });

        if (start !== null && end !== null) {
            newInput.setSelectionRange(start, end, direction || 'none');
        }

    }

});

        document.getElementById('veh-cat-filter')?.addEventListener('change', (e) => { catFilter = e.target.value; draw(); });
        document.getElementById('veh-sort')?.addEventListener('change', (e) => { sortBy = e.target.value; draw(); });

        viewport.querySelectorAll('[data-veh-view]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const v = vehicles.find((x) => x.id === btn.getAttribute('data-veh-view'));
            if (v) openVehicleDetailModal(v);
          });
        });

        viewport.querySelectorAll('[data-veh-media]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (!guardPerm('vehicles:update', 'Gestionar multimedia (fotos, audio de motor y video)')) return;
            const v = vehicles.find((x) => x.id === btn.getAttribute('data-veh-media'));
            if (v) openVehicleMediaModal(v, () => renderVehicles(viewport));
          });
        });

        viewport.querySelectorAll('[data-veh-inspect]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (!guardPerm('peritaje:certificar', 'Emitir certificado de peritaje 150 puntos', 'Inspector Forense o Administrador')) return;
            const v = vehicles.find((x) => x.id === btn.getAttribute('data-veh-inspect'));
            if (v) openInspectionModal(v, () => renderVehicles(viewport));
          });
        });

        viewport.querySelectorAll('[data-veh-edit]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (!guardPerm('vehicles:update', 'Editar ficha técnica del vehículo')) return;
            const v = vehicles.find((x) => x.id === btn.getAttribute('data-veh-edit'));
            if (v) openVehicleFormModal(v, () => renderVehicles(viewport));
          });
        });

        viewport.querySelectorAll('[data-veh-del]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            if (!guardPerm('vehicles:delete', 'Eliminar vehículo permanentemente', 'Solo Administrador General')) return;
            const v = vehicles.find((x) => x.id === btn.getAttribute('data-veh-del'));
            if (!v) return;
            const ok = await ns.confirm(
              'Eliminar vehículo permanentemente',
              `¿Seguro que desea eliminar "${v.title}" (VIN: ${v.vin})? Esta acción se registrará en la bitácora de auditoría.`
            );
            if (!ok) return;
            try {
              await api(`/api/admin/vehicles/${v.id}`, { method: 'DELETE' });
              ns.toast('Vehículo eliminado del inventario.');
              renderVehicles(viewport);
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

  function openVehicleDetailModal(v) {
    ns.openModal('FICHA TÉCNICA COMPLETA', v.title, `
      <div class="grid grid-cols-1 sm:grid-cols-12 gap-4">
        <div class="sm:col-span-5 space-y-2">
          <img src="${esc(v.image)}" alt="${esc(v.title)}" class="w-full aspect-[16/10] object-cover rounded-xl border border-[var(--adm-border)]">
          <div class="flex items-center justify-between text-xs font-mono-tech">
            ${statusBadge(v.status)}
            <span class="${v.published ? 'text-[var(--adm-green)]' : 'text-[var(--adm-text-muted)]'}">${v.published ? 'Publicado en web' : 'Oculto'}</span>
          </div>
        </div>
        <div class="sm:col-span-7 space-y-3 text-xs">
          <div class="grid grid-cols-2 gap-2">
            <div class="admin-card-subtle p-2.5"><span class="text-[10px] font-mono-tech text-[var(--adm-text-dim)] block">MARCA / MODELO</span><strong>${esc(v.brand)} ${esc(v.model)}</strong></div>
            <div class="admin-card-subtle p-2.5"><span class="text-[10px] font-mono-tech text-[var(--adm-text-dim)] block">AÑO / SEDE</span><strong>${v.year} · ${esc(v.location)}</strong></div>
            <div class="admin-card-subtle p-2.5"><span class="text-[10px] font-mono-tech text-[var(--adm-text-dim)] block">PRECIO RD$</span><strong class="text-[var(--adm-green)] font-mono-tech">${formatRd(v.priceNumeric)}</strong></div>
            <div class="admin-card-subtle p-2.5"><span class="text-[10px] font-mono-tech text-[var(--adm-text-dim)] block">ODÓMETRO</span><strong>${esc(v.mileageText)}</strong></div>
            <div class="admin-card-subtle p-2.5"><span class="text-[10px] font-mono-tech text-[var(--adm-text-dim)] block">VIN</span><strong class="font-mono-tech text-[11px]">${esc(v.vin)}</strong></div>
            <div class="admin-card-subtle p-2.5"><span class="text-[10px] font-mono-tech text-[var(--adm-text-dim)] block">SKU / VISTAS</span><strong class="font-mono-tech">${esc(v.sku)} · ${v.views || 0} vistas</strong></div>
          </div>
          <div class="admin-card-subtle p-3">
            <span class="text-[10px] font-mono-tech text-[var(--adm-text-dim)] block mb-1">ESPECIFICACIONES & DESCRIPCIÓN</span>
            <p class="leading-relaxed text-[var(--adm-text-muted)]">${esc(v.description)}</p>
          </div>
        </div>
      </div>
    `);
  }

  async function openVehicleFormModal(vehicle, onSaved, { requirePurchase = false, purchaseData } = {}) {
    const isEdit = Boolean(vehicle);
    const canPurchase = hasPerm('purchases:write') && hasPerm('profitability:read');
    let acquisition, ateliers;
    try {
      [acquisition, { ateliers }] = await Promise.all([
        canPurchase ? purchaseData || api('/api/admin/purchases') : null,
        api('/api/public/ateliers')
      ]);
    } catch (err) {
      ns.toast(err.message || 'No se pudieron cargar los datos del formulario.', 'error');
      return;
    }
    const currentPurchase = isEdit && acquisition?.purchases?.find(p => p.vehicleId === vehicle.id);
    const suppliers = (acquisition?.suppliers || []).filter(s => s.active);
    if (requirePurchase && (!canPurchase || !suppliers.length)) {
      ns.toast('Registra un proveedor activo en Proveedores antes de iniciar la compra.', 'error');
      return;
    }
    let gallery = isEdit && Array.isArray(vehicle.gallery) && vehicle.gallery.length
      ? [...vehicle.gallery]
      : requirePurchase ? [] : [vehicle?.image || VEHICLE_IMAGE_PRESETS[0].url];

    ns.openModal(
      isEdit ? 'ACTUALIZAR FICHA DE UNIDAD' : 'ALTA DE VEHÍCULO EN INVENTARIO',
      isEdit ? vehicle.title : requirePurchase ? 'Registrar Compra e Ingreso a Inventario' : 'Registrar Nuevo Vehículo',
      `
        <form id="vehicle-crud-form" class="space-y-4 text-xs">
          <div id="veh-form-err" role="alert" class="hidden p-3 rounded-lg bg-[#DA291C]/10 border border-[#DA291C]/40 text-[#DA291C] font-mono-tech"></div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Marca *</label>
              <input name="brand" required value="${esc(vehicle?.brand || '')}" placeholder="Toyota" class="adm-input">
            </div>
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Modelo *</label>
              <input name="model" required value="${esc(vehicle?.model || '')}" placeholder="Fortuner" class="adm-input">
            </div>
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Año *</label>
              <input name="year" type="number" min="1990" max="2030" required value="${esc(vehicle?.year || 2025)}" class="adm-input">
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Título Comercial *</label>
              <input name="title" required value="${esc(vehicle?.title || '')}" placeholder="Toyota Fortuner Legender 4x4" class="adm-input">
            </div>
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">VIN o número de chasis *</label>
              <input name="vin" required minlength="11" maxlength="30" autocapitalize="characters" data-aura-rule="vin" data-aura-hint="Mínimo 11 caracteres alfanuméricos. Un VIN estándar tiene 17." value="${esc(vehicle?.vin || '')}" placeholder="MR0HA3FS500419283" class="adm-input font-mono-tech uppercase">
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">SKU</label>
              <input name="sku" value="${esc(vehicle?.sku || '')}" placeholder="AM-2025-14" class="adm-input font-mono-tech uppercase">
            </div>
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Precio RD$ *</label>
              <input name="priceNumeric" type="number" min="100000" step="0.01" data-aura-hint="Precio mínimo: RD$100,000. Hasta dos decimales." required value="${esc(vehicle?.priceNumeric || 2500000)}" class="adm-input font-mono-tech">
            </div>
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Condición *</label>
              <select id="veh-form-cat" name="category" class="adm-select">
                <option value="Nuevo" ${vehicle?.category === 'Nuevo' ? 'selected' : ''}>Nuevo (0 KM)</option>
                <option value="Usado" ${vehicle?.category === 'Usado' ? 'selected' : ''}>Usado Certificado</option>
              </select>
            </div>
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Kilometraje (km)</label>
              <input id="veh-form-km" name="mileageNumeric" type="number" min="0" value="${esc(vehicle?.mileageNumeric ?? 0)}" class="adm-input font-mono-tech">
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Carrocería</label>
              <select name="bodyType" class="adm-select">
                ${[
                  ['suv jeepeta', 'Jeepeta / SUV'],
                  ['pickup camioneta', 'Camioneta / Pickup'],
                  ['sedan', 'Sedán'],
                  ['compacto', 'Compacto'],
                  ['coupe deportivo', 'Coupé / Deportivo']
                ].map(([val, lbl]) => `<option value="${val}" ${(vehicle?.bodyType || '').includes(val.split(' ')[0]) ? 'selected' : ''}>${lbl}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Sede</label>
              <select name="location" required class="adm-select">
                ${ateliers.map(site => `<option value="${esc(site.code)}" ${vehicle?.sedeCode === site.code ? 'selected' : ''}>${esc(site.name)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Estado</label>
              <select name="status" class="adm-select">
                ${['Disponible', 'Reservado', 'En Preparación', 'Vendido', 'Oculto'].map((st) => `<option value="${st}" ${vehicle?.status === st ? 'selected' : ''}>${st}</option>`).join('')}
              </select>
            </div>
            <div class="flex items-end pb-2">
              <label class="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" name="published" ${!requirePurchase && vehicle?.published !== false ? 'checked' : ''} class="accent-[#DA291C]">
                <span class="font-mono-tech text-[11px] uppercase">Visible en Catálogo</span>
              </label>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Motorización / Potencia</label>
              <input name="power" value="${esc(vehicle?.power || '204 CV / 500 Nm')}" class="adm-input">
            </div>
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Transmisión</label>
              <input name="transmission" value="${esc(vehicle?.transmission || 'Automática 6 Vel.')}" class="adm-input">
            </div>
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Tracción</label>
              <input name="traction" value="${esc(vehicle?.traction || '4x4 / AWD')}" class="adm-input">
            </div>
          </div>

          ${canPurchase ? `
            <section class="admin-card-subtle p-3 space-y-2.5">
              <h3 class="font-mono-tech text-[11px] font-semibold uppercase">Proveedor y adquisición</h3>
              ${currentPurchase ? `<p>${esc(currentPurchase.supplierName || 'Adquisición por tasación')} · ${formatRd(currentPurchase.purchaseCostRd)}
                ${currentPurchase.invoiceRef ? ' · ' + esc(currentPurchase.invoiceRef) : ''}</p>` :
                suppliers.length ? `
                  <label for="veh-supplier" class="block text-[var(--adm-text-muted)]">Proveedor${requirePurchase ? ' *' : ''}</label>
                  <select id="veh-supplier" name="supplierId" ${requirePurchase ? 'required' : ''} class="adm-select">
                    <option value="">${requirePurchase ? 'Selecciona un proveedor' : 'Sin compra registrada'}</option>
                    ${suppliers.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}
                  </select>
                  <fieldset id="veh-purchase-details" class="hidden grid grid-cols-1 sm:grid-cols-2 gap-3" disabled>
                    <label>Costo de adquisición RD$ *<input name="purchaseCostRd" type="number" min="0.01" step="0.01" required class="adm-input"></label>
                    <label>Referencia de factura / DUA<input name="invoiceRef" maxlength="120" class="adm-input"></label>
                  </fieldset>
                ` : '<p class="text-[var(--adm-text-muted)]">Registra un proveedor activo en el módulo Proveedores para vincular esta unidad.</p>'}
            </section>
          ` : ''}

          <!-- Gestor de Fotografías (Subida real múltiple hasta 10 MiB c/u o selección de flota) -->
          <div class="admin-card-subtle p-3 space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span class="font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] block">Fotografías del Vehículo (Principal y Galería)</span>
                <span id="veh-upload-status" class="font-mono-tech text-[10px] text-[var(--adm-text-dim)]">JPG, PNG o WebP · Máximo 10 MiB por foto (subida secuencial segura)</span>
              </div>
              <div class="flex items-center gap-2">
                <label class="adm-btn py-1 px-2.5 text-[11px] cursor-pointer">
                  <span>+ Subir foto(s)</span>
                  <input id="veh-upload-file" type="file" multiple accept="image/jpeg,image/png,image/webp" class="hidden">
                </label>
                <select id="veh-preset-img" class="adm-select py-1 px-2 text-[11px] w-44">
                  <option value="">+ Foto de archivo oficial</option>
                  ${VEHICLE_IMAGE_PRESETS.map((p) => `<option value="${esc(p.url)}">${esc(p.label)}</option>`).join('')}
                </select>
              </div>
            </div>
            <div id="veh-gallery-preview" class="flex flex-wrap gap-2"></div>
          </div>

          <div>
            <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Descripción Comercial *</label>
            <textarea name="description" rows="2" required class="adm-textarea">${esc(vehicle?.description || '')}</textarea>
          </div>

          <div class="flex items-center justify-end gap-2 pt-2 border-t border-[var(--adm-border)]">
            <button type="button" onclick="window.AuraAdmin.closeModal()" class="adm-btn">Cancelar</button>
            <button id="veh-submit-btn" type="submit" class="adm-btn adm-btn-primary">${isEdit ? 'Guardar Cambios' : requirePurchase ? 'Registrar Compra' : 'Registrar Unidad'}</button>
          </div>
        </form>
      `
    );

    const supplierSelect = document.getElementById('veh-supplier');
    const purchaseFields = document.getElementById('veh-purchase-details');
    supplierSelect?.addEventListener('change', () => {
      purchaseFields.disabled = !supplierSelect.value;
      purchaseFields.classList.toggle('hidden', purchaseFields.disabled);
    });

    const catSel = document.getElementById('veh-form-cat');
    const kmInput = document.getElementById('veh-form-km');
    const syncKmRule = () => {
      if (catSel?.value === 'Nuevo') {
        kmInput.value = '0';
        kmInput.readOnly = true;
      } else {
        kmInput.readOnly = false;
      }
    };
    catSel?.addEventListener('change', syncKmRule);
    syncKmRule();

    const renderGallery = () => {
      const mount = document.getElementById('veh-gallery-preview');
      if (!mount) return;
      mount.innerHTML = gallery.map((url, idx) => `
        <div class="relative group w-24 h-16 rounded-lg overflow-hidden border ${idx === 0 ? 'border-[#DA291C]' : 'border-[var(--adm-border)]'}">
          <img src="${esc(url)}" alt="" class="w-full h-full object-cover">
          ${idx === 0 ? `<span class="absolute bottom-0 inset-x-0 bg-[#DA291C]/90 text-white text-[9px] text-center font-mono-tech">Principal</span>` : ''}
          ${gallery.length > 1 ? `
            <button type="button" data-rm-img="${idx}" class="absolute top-0.5 right-0.5 w-4 h-4 rounded bg-black/80 text-white text-[10px] leading-none">×</button>
          ` : ''}
        </div>
      `).join('');
      mount.querySelectorAll('[data-rm-img]').forEach((b) => {
        b.addEventListener('click', () => {
          gallery.splice(parseInt(b.getAttribute('data-rm-img'), 10), 1);
          renderGallery();
        });
      });
    };
    renderGallery();

    document.getElementById('veh-preset-img')?.addEventListener('change', (e) => {
      if (e.target.value && !gallery.includes(e.target.value)) {
        gallery.unshift(e.target.value);
        renderGallery();
      }
      e.target.value = '';
    });

    const readFileAsDataUrl = (file) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error(`No se pudo leer el archivo ${file.name}.`));
      reader.readAsDataURL(file);
    });

    document.getElementById('veh-upload-file')?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;
      const statusEl = document.getElementById('veh-upload-status');
      const MAX_BYTES = 10 * 1024 * 1024;
      const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);
      let uploaded = 0;

      for (let idx = 0; idx < files.length; idx += 1) {
        const file = files[idx];
        if (!ALLOWED.has(file.type)) {
          ns.toast(`${file.name}: formato inválido. Solo JPG, PNG o WebP.`, 'error');
          continue;
        }
        if (file.size > MAX_BYTES) {
          ns.toast(`${file.name} excede el límite de 10 MiB (${(file.size / 1048576).toFixed(1)} MiB).`, 'error');
          continue;
        }
        if (statusEl) statusEl.textContent = `Subiendo fotografía ${idx + 1} de ${files.length}...`;
        try {
          const dataUrl = await readFileAsDataUrl(file);
          const { url } = await api('/api/admin/upload-image', {
            method: 'POST',
            body: JSON.stringify({ dataUrl, filename: file.name })
          });
          if (url && !gallery.includes(url)) gallery.unshift(url);
          uploaded += 1;
          renderGallery();
        } catch (err) {
          const msg = err.status === 413
            ? `${file.name}: supera el límite permitido por el servidor (máx. 10 MiB).`
            : (err.message || `Error subiendo ${file.name}.`);
          ns.toast(msg, 'error');
        }
      }
      e.target.value = '';
      if (statusEl) {
        statusEl.textContent = uploaded > 0
          ? `✓ ${uploaded} fotografía(s) agregada(s). JPG, PNG o WebP · Máx. 10 MiB c/u`
          : 'JPG, PNG o WebP · Máximo 10 MiB por foto (subida secuencial segura)';
      }
      if (uploaded > 0) ns.toast(`${uploaded} fotografía(s) subida(s) correctamente.`);
    });

    document.getElementById('vehicle-crud-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      withLock('veh-save', async () => {
        const fd = new FormData(e.target);
        const payload = {
          brand: fd.get('brand'),
          model: fd.get('model'),
          year: Number(fd.get('year')),
          title: fd.get('title'),
          vin: fd.get('vin'),
          sku: fd.get('sku'),
          priceNumeric: Number(fd.get('priceNumeric')),
          category: fd.get('category'),
          mileageNumeric: Number(fd.get('mileageNumeric')),
          bodyType: fd.get('bodyType'),
          location: fd.get('location'),
          status: fd.get('status'),
          published: fd.get('published') === 'on',
          power: fd.get('power'),
          transmission: fd.get('transmission'),
          traction: fd.get('traction'),
          description: fd.get('description'),
          image: gallery[0],
          gallery
        };
        if (fd.get('supplierId')) {
          payload.purchase = { supplierId: fd.get('supplierId'), costRd: fd.get('purchaseCostRd'), invoiceRef: fd.get('invoiceRef') };
        }
        const errBox = document.getElementById('veh-form-err');
        const finish = AuraForms.begin(e.target);
        if (!finish) return;
        errBox?.classList.add('hidden');
        try {
          if (isEdit) {
            await api(`/api/admin/vehicles/${vehicle.id}`, { method: 'PUT', body: JSON.stringify(payload) });
            ns.toast('Vehículo actualizado y sincronizado con el catálogo.');
          } else {
            await api('/api/admin/vehicles', { method: 'POST', body: JSON.stringify(payload) });
            ns.toast(payload.purchase ? 'Vehículo y adquisición registrados.' : 'Nuevo vehículo registrado en el inventario.');
          }
          ns.closeModal();
          if (onSaved) onSaved();
        } catch (err) {
          if (errBox) {
            errBox.textContent = AuraForms.errorText(err);
            errBox.classList.remove('hidden');
          }
        } finally {
          finish();
        }
      });
    });
  }

  function openInspectionModal(v, onSaved) {
    ns.openModal('PERITAJE FORENSE 150 PUNTOS', v.title, `
      <form id="inspection-form" class="space-y-4 text-xs">
        <div id="insp-err" class="hidden p-2.5 rounded-lg bg-[#DA291C]/10 border border-[#DA291C]/40 text-[#DA291C] font-mono-tech"></div>
        <div class="admin-card-subtle p-3 flex items-center justify-between gap-2">
          <div>
            <span class="font-mono-tech text-[10px] text-[var(--adm-text-dim)] block uppercase">VIN / SKU</span>
            <strong class="font-mono-tech">${esc(v.vin)} · ${esc(v.sku)}</strong>
          </div>
          ${v.inspectionCertified
            ? `<span class="adm-badge adm-badge-green">Último: ${esc(v.inspectionScore)}/150</span>`
            : `<span class="adm-badge adm-badge-muted">Sin peritaje previo</span>`}
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Puntuación Inspección (100 - 150) *</label>
            <input name="score" type="number" min="100" max="150" required value="${esc(v.inspectionScore || 148)}" class="adm-input font-mono-tech">
          </div>
          <div class="flex items-end pb-2">
            <label class="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" name="certified" checked class="accent-[#28CD41]">
              <span class="font-mono-tech text-[11px] uppercase">Aprobar Certificación Aura Certified</span>
            </label>
          </div>
        </div>
        <div>
          <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Dictamen Técnico (Chasis, Tren Motriz, Electrónica) *</label>
          <textarea name="notes" rows="3" required class="adm-textarea">Inspección integral de 150 puntos verificada: chasis, motor, transmisión, frenos y electrónica conformes.</textarea>
        </div>
        <div class="flex justify-end gap-2 pt-2 border-t border-[var(--adm-border)]">
          <button type="button" onclick="window.AuraAdmin.closeModal()" class="adm-btn">Cancelar</button>
          <button type="submit" class="adm-btn adm-btn-primary">Emitir Certificado 150 Pts</button>
        </div>
      </form>
    `);

    document.getElementById('inspection-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      withLock(`insp-${v.id}`, async () => {
        const fd = new FormData(e.target);
        try {
          await api(`/api/admin/vehicles/${v.id}/inspect`, {
            method: 'POST',
            body: JSON.stringify({
              score: Number(fd.get('score')),
              certified: fd.get('certified') === 'on',
              notes: fd.get('notes')
            })
          });
          ns.toast(`Peritaje 150 puntos emitido para ${v.sku}.`);
          ns.closeModal();
          if (onSaved) onSaved();
        } catch (err) {
          const box = document.getElementById('insp-err');
          if (box) { box.textContent = err.message; box.classList.remove('hidden'); }
        }
      });
    });
  }

  function openVehicleMediaModal(v, onSaved) {
    const audios = Array.isArray(v.audios) ? v.audios : [];
    const videos = Array.isArray(v.videos) ? v.videos : [];
    const photos = Array.isArray(v.gallery) && v.gallery.length ? v.gallery : [v.image];

    ns.openModal('MULTIMEDIA & SONIDO AUTÉNTICO', v.title, `
      <div class="space-y-4 text-xs">
        <div class="admin-card-subtle p-3 space-y-2">
          <div class="font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)]">Galería Actual (${photos.length} fotos)</div>
          <div class="flex flex-wrap gap-2">
            ${photos.map((img, i) => `
              <div class="w-20 h-14 rounded-lg overflow-hidden border ${i === 0 ? 'border-[#DA291C]' : 'border-[var(--adm-border)]'} relative">
                <img src="${esc(img)}" alt="" class="w-full h-full object-cover">
              </div>
            `).join('')}
          </div>
        </div>

        <form id="veh-media-form" class="space-y-3 admin-card-subtle p-3.5">
          <div class="font-mono-tech text-[10px] uppercase text-[var(--adm-accent)]">Asociar Nuevo Recurso Multimedia</div>
          <div id="veh-media-err" class="hidden p-2 rounded bg-[#DA291C]/10 border border-[#DA291C]/40 text-[#DA291C] font-mono-tech"></div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Tipo de recurso *</label>
              <select name="kind" id="veh-media-kind" class="adm-select">
                <option value="audio">Audio de Motor Auténtico</option>
                <option value="video">Video Exterior / Interior</option>
                <option value="image">Fotografía Adicional (URL / Archivo)</option>
              </select>
            </div>
            <div>
              <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Título descriptivo</label>
              <input name="title" placeholder="Arranque en frío V8 / Recorrido Cabin" class="adm-input">
            </div>
          </div>
          <div>
            <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Ruta o URL autorizada *</label>
            <input name="url" placeholder="/uploads/audio.mp3 o /assets/videos/..." class="adm-input font-mono-tech">
          </div>
          <div id="veh-media-file-wrap" class="hidden">
            <label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">O subir imagen local (máx. 10 MiB)</label>
            <input id="veh-media-file" type="file" accept="image/jpeg,image/png,image/webp" class="adm-input">
          </div>
          <div class="flex justify-end">
            <button type="submit" class="adm-btn adm-btn-primary">Guardar Recurso</button>
          </div>
        </form>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="admin-card-subtle p-3 space-y-2">
            <div class="font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)]">Audios de Motor (${audios.length})</div>
            ${audios.length ? audios.map((a) => `
              <div class="p-2 rounded border border-[var(--adm-border)] space-y-1">
                <div class="font-semibold">${esc(a.title)}</div>
                <audio controls preload="none" src="${esc(a.url)}" class="w-full h-8"></audio>
              </div>
            `).join('') : '<p class="text-[11px] text-[var(--adm-text-dim)]">Sin audios de motor registrados.</p>'}
          </div>
          <div class="admin-card-subtle p-3 space-y-2">
            <div class="font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)]">Videos Asociados (${videos.length})</div>
            ${videos.length ? videos.map((vid) => `
              <div class="p-2 rounded border border-[var(--adm-border)] space-y-1">
                <div class="font-semibold">${esc(vid.title)}</div>
                <div class="font-mono-tech text-[10px] text-[var(--adm-text-dim)] truncate">${esc(vid.url)}</div>
              </div>
            `).join('') : '<p class="text-[11px] text-[var(--adm-text-dim)]">Sin videos registrados.</p>'}
          </div>
        </div>
      </div>
    `);

    const kindSel = document.getElementById('veh-media-kind');
    const fileWrap = document.getElementById('veh-media-file-wrap');
    kindSel?.addEventListener('change', () => {
      fileWrap?.classList.toggle('hidden', kindSel.value !== 'image');
    });

    document.getElementById('veh-media-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const kind = fd.get('kind');
      const title = fd.get('title');
      let url = String(fd.get('url') || '').trim();
      let dataUrl = null;
      const fileInp = document.getElementById('veh-media-file');
      if (kind === 'image' && fileInp?.files?.[0]) {
        const f = fileInp.files[0];
        if (f.size > 10 * 1024 * 1024) {
          ns.toast('La imagen supera 10 MiB.', 'error');
          return;
        }
        dataUrl = await new Promise((res, rej) => {
          const r = new FileReader();
          r.onload = () => res(r.result);
          r.onerror = rej;
          r.readAsDataURL(f);
        });
      }
      try {
        await api(`/api/admin/vehicles/${v.id}/media`, {
          method: 'POST',
          body: JSON.stringify({ kind, title, url, dataUrl })
        });
        ns.toast('Recurso multimedia vinculado.');
        ns.closeModal();
        if (onSaved) onSaved();
      } catch (err) {
        const box = document.getElementById('veh-media-err');
        if (box) { box.textContent = err.message; box.classList.remove('hidden'); }
      }
    });
  }

  ns.modules = ns.modules || {};
  ns.modules.dashboard = renderDashboard;
  ns.modules.inventario = renderInventory;
  ns.modules.vehiculos = renderVehicles;
  ns.openVehicleFormModal = openVehicleFormModal;
})(window.AuraAdmin);
