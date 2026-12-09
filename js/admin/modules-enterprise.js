/**
 * AURA MOTORS — MÓDULOS ENTERPRISE ADMIN, CONFIGURADOR STUDIO & SUPERVISIÓN CRM
 * Proveedores, Compras, Gastos & Rentabilidad, Comisiones & Metas, Traslados,
 * Entregas, Trade-In, Promociones, Posventa, Aura Studio Admin y Supervisión CRM.
 */
window.AuraAdmin = window.AuraAdmin || {};

(function (ns) {
  const {
    esc,
    api,
    hasPerm,
    guardPerm,
    formatRd,
    formatDateTime,
    statusBadge,
    renderEmptyState,
    renderErrorState,
    withLock
  } = ns.utils;
  const customerCrm = window.AuraCustomer360.crmTools(ns, false);

  const SEDES = ['Santo Domingo', 'Santiago de los Caballeros', 'Punta Cana'];

  /* =========================================================================
     1. PROVEEDORES
     ========================================================================= */
  async function renderProveedores(viewport) {
    try {
      const { suppliers } = await api('/api/admin/suppliers');
      const canWrite = hasPerm('suppliers:write');
      let q = '';

      const draw = () => {
        const list = (suppliers || []).filter((s) => {
          if (!q) return true;
          return `${s.code} ${s.name} ${s.taxId} ${s.contactName} ${s.type}`.toLowerCase().includes(q);
        });
        viewport.innerHTML = `
          <div class="admin-card p-4 sm:p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 class="font-display font-bold text-2xl uppercase">Proveedores & Importadores</h2>
                <p class="text-xs text-[var(--adm-text-muted)]">Directorio fiscal y comercial vinculado a compras de flota e ingresos de inventario.</p>
              </div>
              <div class="flex items-center gap-2">
                <input id="prv-search" type="search" value="${esc(q)}" placeholder="Buscar razón social o RNC..." class="adm-input w-56 text-xs">
                <button id="prv-new-btn" type="button" class="adm-btn adm-btn-primary ${canWrite ? '' : 'opacity-75'}">${canWrite ? '' : '🔒 '}+ Nuevo Proveedor</button>
              </div>
            </div>
            ${list.length ? `
              <div class="admin-table-wrap">
                <table class="admin-table">
                  <thead>
                    <tr>
                      <th>Código / Razón Social</th>
                      <th>RNC / Tipo</th>
                      <th>Contacto</th>
                      <th>País</th>
                      <th>Estado</th>
                      <th class="text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${list.map((s) => `
                      <tr>
                        <td>
                          <div class="font-semibold text-xs">${esc(s.name)}</div>
                          <div class="font-mono-tech text-[10px] text-[var(--adm-text-dim)]">${esc(s.code)}</div>
                        </td>
                        <td class="text-xs">
                          <div class="font-mono-tech">${esc(s.taxId || 'N/A')}</div>
                          <div class="text-[11px] text-[var(--adm-text-muted)]">${esc(s.type)}</div>
                        </td>
                        <td class="text-xs">
                          <div>${esc(s.contactName || '—')}</div>
                          <div class="font-mono-tech text-[10px] text-[var(--adm-text-dim)]">${esc(s.phone || '')} · ${esc(s.email || '')}</div>
                        </td>
                        <td class="text-xs">${esc(s.country || 'República Dominicana')}</td>
                        <td><span class="adm-badge ${s.active !== false ? 'adm-badge-green' : 'adm-badge-muted'}">${s.active !== false ? 'Activo' : 'Inactivo'}</span></td>
                        <td class="text-right">
                          <button type="button" data-prv-toggle="${esc(s.id)}" data-active="${s.active !== false ? '1' : '0'}" class="adm-btn py-1 px-2 text-[11px] ${canWrite ? '' : 'opacity-75'}">${s.active !== false ? 'Inactivar' : 'Activar'}</button>
                        </td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : renderEmptyState('Sin proveedores registrados', 'Registre un concesionario, importador o casa matriz para vincular compras.')}
          </div>
        `;

        
document.getElementById('prv-search')?.addEventListener('input', (e) => {

    const input = e.currentTarget;
    const value = input.value;
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const direction = input.selectionDirection;
    const wasFocused = document.activeElement === input;

    q = value.trim().toLowerCase();

    draw();

    const newInput = document.getElementById('prv-search');

    if (!newInput) return;

    newInput.value = value;

    if (wasFocused) {

        newInput.focus({ preventScroll: true });

        if (start !== null && end !== null) {
            newInput.setSelectionRange(start, end, direction || 'none');
        }

    }

});


        document.getElementById('prv-new-btn')?.addEventListener('click', () => {
          if (!guardPerm('suppliers:write', 'Registrar proveedor')) return;
          ns.openModal('DIRECTORIO DE PROVEEDORES', 'Registrar Proveedor Comercial', `
            <form id="prv-form" class="space-y-3 text-xs">
              <div id="prv-err" class="hidden p-2.5 rounded-lg bg-[#DA291C]/10 border border-[#DA291C]/40 text-[#DA291C] font-mono-tech"></div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Razón Social *</label><input name="name" required class="adm-input" placeholder="Caribbean Luxury Imports SRL"></div>
                <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">RNC / ID Fiscal</label><input name="taxId" class="adm-input font-mono-tech" placeholder="1-31-45892-1"></div>
                <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Tipo</label><input name="type" value="Importador / Concesionario" class="adm-input"></div>
                <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">País</label><input name="country" value="República Dominicana" class="adm-input"></div>
                <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Contacto Principal</label><input name="contactName" class="adm-input"></div>
                <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Teléfono</label><input name="phone" class="adm-input font-mono-tech"></div>
              </div>
              <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Correo Corporativo</label><input name="email" type="email" class="adm-input"></div>
              <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Notas</label><textarea name="notes" rows="2" class="adm-textarea"></textarea></div>
              <div class="flex justify-end gap-2 pt-2 border-t border-[var(--adm-border)]">
                <button type="button" onclick="window.AuraAdmin.closeModal()" class="adm-btn">Cancelar</button>
                <button type="submit" class="adm-btn adm-btn-primary">Guardar Proveedor</button>
              </div>
            </form>
          `);
          document.getElementById('prv-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            withLock('prv-save', async () => {
              const payload = Object.fromEntries(new FormData(e.target).entries());
              try {
                await api('/api/admin/suppliers', { method: 'POST', body: JSON.stringify(payload) });
                ns.toast('Proveedor registrado correctamente.');
                ns.closeModal();
                renderProveedores(viewport);
              } catch (err) {
                const box = document.getElementById('prv-err');
                if (box) { box.textContent = err.message; box.classList.remove('hidden'); }
              }
            });
          });
        });

        viewport.querySelectorAll('[data-prv-toggle]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            if (!guardPerm('suppliers:write', 'Activar o inactivar proveedor')) return;
            const id = btn.getAttribute('data-prv-toggle');
            const active = btn.getAttribute('data-active') !== '1';
            try {
              await api(`/api/admin/suppliers/${id}`, { method: 'PATCH', body: JSON.stringify({ active }) });
              ns.toast(active ? 'Proveedor reactivado.' : 'Proveedor inactivado.');
              renderProveedores(viewport);
            } catch (err) {
              if (err.status !== 403) ns.toast(err.message, 'error');
            }
          });
        });
      };
      draw();
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, 'window.AuraAdmin.reload()');
    }
  }

  /* =========================================================================
     2. COMPRAS DE FLOTA (ALTA ATÓMICA EN INVENTARIO)
     ========================================================================= */
  async function renderCompras(viewport) {
    try {
      const purchaseData = await api('/api/admin/purchases');
      const { purchases, suppliers, unlinkedVehicles } = purchaseData;
      const canWrite = hasPerm('purchases:write');
      const activeSuppliers = (suppliers || []).filter((s) => s.active !== false);

      viewport.innerHTML = `
        <div class="admin-card p-4 sm:p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display font-bold text-2xl uppercase">Compras & Adquisición de Flota</h2>
              <p class="text-xs text-[var(--adm-text-muted)]">Registra una compra con una unidad nueva o vincúlala a una unidad del inventario que aún no tenga adquisición.</p>
            </div>
            <div class="flex flex-wrap gap-2">
              <button id="cmp-existing-btn" type="button" class="adm-btn">Vincular unidad existente</button>
              <button id="cmp-new-btn" type="button" class="adm-btn adm-btn-primary ${canWrite ? '' : 'opacity-75'}">${canWrite ? '' : '🔒 '}+ Registrar Compra</button>
            </div>
          </div>

          ${(purchases || []).length ? `
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead>
                  <tr>
                    <th>Código / Fecha</th>
                    <th>Unidad & VIN</th>
                    <th>Proveedor</th>
                    <th>Costo Adquisición</th>
                    <th>Precio Lista</th>
                    <th>Factura</th>
                  </tr>
                </thead>
                <tbody>
                  ${purchases.map((p) => `
                    <tr>
                      <td class="font-mono-tech text-[11px]">
                        <div class="font-bold">${esc(p.code)}</div>
                        <div class="text-[var(--adm-text-dim)]">${formatDateTime(p.purchasedAt || p.createdAt)}</div>
                      </td>
                      <td class="text-xs">
                        <div class="font-semibold">${esc(p.vehicleTitle)}</div>
                        <div class="font-mono-tech text-[10px] text-[var(--adm-text-muted)]">${esc(p.vehicleSku)} · ${esc(p.vin)}</div>
                      </td>
                      <td class="text-xs">${esc(p.supplierName || 'Tasación')}</td>
                      <td class="font-mono-tech font-semibold text-[#FFC000] tabular-nums">${formatRd(p.purchaseCostRd)}</td>
                      <td class="font-mono-tech text-[var(--adm-green)] tabular-nums">${formatRd(p.listPriceRd)}</td>
                      <td class="font-mono-tech text-xs text-[var(--adm-text-muted)]">${esc(p.invoiceRef || '—')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : renderEmptyState('Sin compras registradas', 'Registre una adquisición para ingresar unidades al inventario con trazabilidad de costos.')}
        </div>
      `;

      document.getElementById('cmp-new-btn')?.addEventListener('click', () => {
        if (!guardPerm('purchases:write', 'Registrar compra de vehículo') ||
            !guardPerm('vehicles:create', 'Registrar nuevo vehículo')) return;
        ns.openVehicleFormModal(null, () => renderCompras(viewport), { requirePurchase: true, purchaseData });
      });

      document.getElementById('cmp-existing-btn')?.addEventListener('click', () => {
        if (!guardPerm('purchases:write', 'Registrar compra de vehículo')) return;
        if (!activeSuppliers.length) {
          ns.toast('Registre primero un proveedor activo en el módulo Proveedores.', 'error');
          return;
        }
        if (!unlinkedVehicles.length) {
          ns.toast('Todas las unidades del inventario ya tienen una adquisición registrada.');
          return;
        }
        ns.openModal('COMPRAS DE FLOTA', 'Vincular compra a una unidad existente', `
          <form id="cmp-form" class="space-y-3 text-xs">
            <div id="cmp-err" class="hidden p-2.5 rounded-lg bg-[#DA291C]/10 border border-[#DA291C]/40 text-[#DA291C] font-mono-tech"></div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Proveedor Activo *</label>
                <select name="supplierId" required class="adm-select"><option value="">Selecciona un proveedor</option>${activeSuppliers.map((s) => `<option value="${esc(s.id)}">${esc(s.name)} (${esc(s.code)})</option>`).join('')}</select>
              </div>
              <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Ref. Factura / DUA</label><input name="invoiceRef" placeholder="FAC-IMP-2026-01" class="adm-input font-mono-tech"></div>
              <label>Unidad de inventario *
                <select name="vehicleId" required class="adm-select">
                  <option value="">Selecciona una unidad</option>
                  ${unlinkedVehicles.map(v => `<option value="${esc(v.id)}">${esc(v.title)} · ${esc(v.vin || v.sku)}</option>`).join('')}
                </select>
              </label>
              <label>Costo de adquisición RD$ *<input name="purchaseCostRd" type="number" min="0.01" step="0.01" required class="adm-input font-mono-tech"></label>
            </div>
            <div class="flex justify-end gap-2 pt-2 border-t border-[var(--adm-border)]">
              <button type="button" onclick="window.AuraAdmin.closeModal()" class="adm-btn">Cancelar</button>
              <button type="submit" class="adm-btn adm-btn-primary">Vincular compra</button>
            </div>
          </form>
        `);
        document.getElementById('cmp-form')?.addEventListener('submit', (e) => {
          e.preventDefault();
          withLock('cmp-save', async () => {
            const payload = Object.fromEntries(new FormData(e.target));
            try {
              await api('/api/admin/purchases', { method: 'POST', body: JSON.stringify(payload) });
              ns.toast('Compra vinculada a la unidad.');
              ns.closeModal();
              renderCompras(viewport);
            } catch (err) {
              const box = document.getElementById('cmp-err');
              if (box) { box.textContent = err.message; box.classList.remove('hidden'); }
            }
          });
        });
      });
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, 'window.AuraAdmin.reload()');
    }
  }

  /* =========================================================================
     3. GASTOS & RENTABILIDAD REAL POR UNIDAD
     ========================================================================= */
  async function renderGastosRentabilidad(viewport) {
    try {
      const [{ expenses, categories }, profRes, { vehicles }] = await Promise.all([
        api('/api/admin/expenses'),
        api('/api/admin/profitability'),
        hasPerm('vehicles:read') ? api('/api/admin/vehicles', { silent403: true }).catch(() => ({ vehicles: [] })) : Promise.resolve({ vehicles: [] })
      ]);
      const canWriteExp = hasPerm('expenses:write');
      let tab = 'profitability';
      let brandFilter = 'all';

      const draw = async () => {
        const currentProf = brandFilter === 'all'
          ? profRes
          : await api(`/api/admin/profitability?brand=${encodeURIComponent(brandFilter)}`);
        const s = currentProf.summary || {};
        const brands = [...new Set((vehicles || []).map((v) => v.brand))].filter(Boolean);

        viewport.innerHTML = `
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div class="admin-card p-3.5"><span class="font-mono-tech text-[10px] uppercase text-[var(--adm-text-dim)]">Margen Realizado (Ventas)</span><div class="font-display font-bold text-2xl text-[var(--adm-green)] tabular-nums">${formatRd(s.totalRealizedMarginRd || 0)}</div></div>
            <div class="admin-card p-3.5"><span class="font-mono-tech text-[10px] uppercase text-[var(--adm-text-dim)]">Margen Estimado Flota</span><div class="font-display font-bold text-2xl tabular-nums">${formatRd(s.totalEstimatedMarginRd || 0)}</div></div>
            <div class="admin-card p-3.5"><span class="font-mono-tech text-[10px] uppercase text-[var(--adm-text-dim)]">Inversión Adquisiciones</span><div class="font-display font-bold text-2xl text-[#FFC000] tabular-nums">${formatRd(s.totalPurchaseInvestmentRd || 0)}</div></div>
            <div class="admin-card p-3.5"><span class="font-mono-tech text-[10px] uppercase text-[var(--adm-text-dim)]">Gastos Directos / Sede</span><div class="font-display font-bold text-2xl tabular-nums">${formatRd((s.totalDirectExpensesRd || 0) + (s.totalGeneralExpensesRd || 0))}</div></div>
            <div class="admin-card p-3.5"><span class="font-mono-tech text-[10px] uppercase text-[var(--adm-text-dim)]">Comisiones Devengadas</span><div class="font-display font-bold text-2xl tabular-nums">${formatRd(s.totalCommissionsRd || 0)}</div></div>
          </div>

          <div class="admin-card p-4 sm:p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-2">
                <button type="button" data-gp-tab="profitability" class="adm-btn ${tab === 'profitability' ? 'adm-btn-primary' : ''}">Rentabilidad por Unidad</button>
                <button type="button" data-gp-tab="expenses" class="adm-btn ${tab === 'expenses' ? 'adm-btn-primary' : ''}">Libro de Gastos (${(expenses || []).length})</button>
              </div>
              <div class="flex items-center gap-2">
                ${tab === 'profitability' ? `
                  <select id="prof-brand" aria-label="Filtrar rentabilidad por marca" class="adm-select py-1.5 px-2.5 text-xs w-44">
                    <option value="all">Todas las marcas</option>
                    ${brands.map((b) => `<option value="${esc(b)}" ${brandFilter === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}
                  </select>
                ` : ''}
                <button id="exp-new-btn" type="button" class="adm-btn adm-btn-primary ${canWriteExp ? '' : 'opacity-75'}">${canWriteExp ? '' : '🔒 '}+ Registrar Gasto</button>
              </div>
            </div>

            ${tab === 'profitability' ? `
              <div class="admin-table-wrap">
                <table class="admin-table">
                  <thead>
                    <tr>
                      <th>Unidad</th>
                      <th>Tipo</th>
                      <th>Precio Venta / Lista</th>
                      <th>Adquisición</th>
                      <th>Gastos Directos</th>
                      <th>Comisión</th>
                      <th>Margen Neto RD$</th>
                      <th>%</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${(currentProf.items || []).map((i) => `
                      <tr>
                        <td class="text-xs"><div class="font-semibold">${esc(i.title)}</div><div class="font-mono-tech text-[10px] text-[var(--adm-text-dim)]">${esc(i.sku)} · ${esc(i.location)}</div></td>
                        <td><span class="adm-badge ${i.realized ? 'adm-badge-green' : 'adm-badge-muted'}">${i.realized ? `Realizado (${esc(i.saleCode)})` : 'Estimado'}</span></td>
                        <td class="font-mono-tech tabular-nums">${formatRd(i.saleOrListPriceRd)}</td>
                        <td class="font-mono-tech tabular-nums">${i.purchaseCostRd ? formatRd(i.purchaseCostRd) : '—'}</td>
                        <td class="font-mono-tech tabular-nums">${i.directExpensesRd ? formatRd(i.directExpensesRd) : '—'}</td>
                        <td class="font-mono-tech tabular-nums">${i.commissionRd ? formatRd(i.commissionRd) : '—'}</td>
                        <td class="font-mono-tech font-bold tabular-nums ${i.netMarginRd === null ? 'text-[var(--adm-text-dim)]' : i.netMarginRd >= 0 ? 'text-[var(--adm-green)]' : 'text-[#DA291C]'}">
                          ${i.netMarginRd === null ? 'Sin costo base' : formatRd(i.netMarginRd)}
                        </td>
                        <td class="font-mono-tech text-xs">${i.marginPct === null ? '—' : `${i.marginPct}%`}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            ` : `
              ${(expenses || []).length ? `
                <div class="admin-table-wrap">
                  <table class="admin-table">
                    <thead><tr><th>Código / Fecha</th><th>Categoría</th><th>Unidad / Sede</th><th>Descripción</th><th>Monto RD$</th></tr></thead>
                    <tbody>
                      ${expenses.map((ex) => `
                        <tr>
                          <td class="font-mono-tech text-[11px]"><div class="font-bold">${esc(ex.code)}</div><div class="text-[var(--adm-text-dim)]">${formatDateTime(ex.incurredAt)}</div></td>
                          <td class="text-xs font-semibold">${esc(ex.categoryName)}</td>
                          <td class="text-xs">${esc(ex.vehicleTitle || 'Gasto General de Sede')} · ${esc(ex.sede)}</td>
                          <td class="text-xs text-[var(--adm-text-muted)]">${esc(ex.description)}</td>
                          <td class="font-mono-tech font-semibold text-[#DA291C] tabular-nums">${formatRd(ex.amountRd)}</td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              ` : renderEmptyState('Sin gastos registrados', 'Registre gastos de preparación, logística, aduana o mantenimiento.')}
            `}
          </div>
        `;

        viewport.querySelectorAll('[data-gp-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.getAttribute('data-gp-tab'); draw(); }));
        document.getElementById('prof-brand')?.addEventListener('change', (e) => { brandFilter = e.target.value; draw(); });
        document.getElementById('exp-new-btn')?.addEventListener('click', () => {
          if (!guardPerm('expenses:write', 'Registrar gasto operativo o de vehículo')) return;
          ns.openModal('CONTROL DE COSTOS', 'Registrar Gasto Operativo / Preparación', `
            <form id="exp-form" class="space-y-3 text-xs">
              <div id="exp-err" class="hidden p-2.5 rounded-lg bg-[#DA291C]/10 border border-[#DA291C]/40 text-[#DA291C] font-mono-tech"></div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Categoría</label>
                  <select name="categoryId" class="adm-select">
                    ${(categories || [{ id: 'cat_exp_prep', name: 'Preparación / Detailing' }, { id: 'cat_exp_trans', name: 'Transporte & Logística' }]).map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
                  </select>
                </div>
                <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Vehículo (Opcional)</label>
                  <select name="vehicleId" class="adm-select">
                    <option value="">Gasto General de Sede</option>
                    ${(vehicles || []).map((v) => `<option value="${esc(v.id)}">${esc(v.title)} (${esc(v.sku)})</option>`).join('')}
                  </select>
                </div>
                <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Monto RD$ *</label><input name="amountRd" type="number" min="1" required class="adm-input font-mono-tech"></div>
                <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Sede</label>
                  <select name="sede" class="adm-select">${SEDES.map((sd) => `<option value="${esc(sd)}">${esc(sd)}</option>`).join('')}</select>
                </div>
              </div>
              <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Descripción *</label><input name="description" required class="adm-input" placeholder="Cerámico profesional, aduana o mantenimiento mayor"></div>
              <div class="flex justify-end gap-2 pt-2 border-t border-[var(--adm-border)]">
                <button type="button" onclick="window.AuraAdmin.closeModal()" class="adm-btn">Cancelar</button>
                <button type="submit" class="adm-btn adm-btn-primary">Guardar Gasto</button>
              </div>
            </form>
          `);
          document.getElementById('exp-form')?.addEventListener('submit', (e) => {
            e.preventDefault();
            withLock('exp-save', async () => {
              const payload = Object.fromEntries(new FormData(e.target).entries());
              try {
                await api('/api/admin/expenses', { method: 'POST', body: JSON.stringify(payload) });
                ns.toast('Gasto contabilizado en rentabilidad.');
                ns.closeModal();
                renderGastosRentabilidad(viewport);
              } catch (err) {
                const box = document.getElementById('exp-err');
                if (box) { box.textContent = err.message; box.classList.remove('hidden'); }
              }
            });
          });
        });
      };
      draw();
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, 'window.AuraAdmin.reload()');
    }
  }

  /* =========================================================================
     4. COMISIONES & METAS DE ASESORES
     ========================================================================= */
  async function renderComisiones(viewport) {
    try {
      const [{ commissions, policies, goals }, { sales }, { users }] = await Promise.all([
        api('/api/admin/commissions'),
        hasPerm('sales:read') ? api('/api/admin/sales', { silent403: true }).catch(() => ({ sales: [] })) : Promise.resolve({ sales: [] }),
        hasPerm('users:read') ? api('/api/admin/users', { silent403: true }).catch(() => ({ users: [] })) : Promise.resolve({ users: [] })
      ]);
      const canWrite = hasPerm('commissions:write');
      const policyValue = (type, value) => type === 'Fija' ? formatRd(value) : Number(value).toLocaleString('es-DO') + '%';
      const advisors = (users || []).filter((u) => u.active !== false && ['ASESOR_CONCIERGE', 'ADMIN'].includes(u.role));

      viewport.innerHTML = `
        <div class="admin-card p-4 sm:p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display font-bold text-2xl uppercase">Comisiones & Metas Comerciales</h2>
              <p class="text-xs text-[var(--adm-text-muted)]">Cálculo sobre ventas elegibles sin doble comisión, con flujo de aprobación y liquidación.</p>
            </div>
            <div class="flex items-center gap-2">
              <button id="goal-new-btn" type="button" class="adm-btn ${canWrite ? '' : 'opacity-75'}">+ Asignar Meta</button>
              <button id="com-policy-btn" type="button" class="adm-btn" ${canWrite?'':'disabled'}>Nueva política</button>
              <button id="com-new-btn" type="button" class="adm-btn adm-btn-primary" ${canWrite&&policies.length&&sales.length?'':'disabled'}>Calcular comisión</button>
            </div>
          </div>

          <div class="border-t border-[var(--adm-border)] pt-3">
            <h3 class="font-semibold text-sm">Políticas registradas</h3>
            ${policies.length?`<ul class="text-xs space-y-1 mt-2">${policies.map(p=>`<li>${esc(p.name)} · ${esc(p.type)} · ${esc(policyValue(p.type,p.pct))}</li>`).join('')}</ul>`
              :'<p class="text-xs mt-2">Registra una política autorizada para calcular comisiones.</p>'}
          </div>
          ${(commissions || []).length ? `
            <div class="admin-table-wrap">
              <table class="admin-table">
                <thead><tr><th>Código / Venta</th><th>Asesor / Política</th><th>Base Venta</th><th>Comisión RD$</th><th>Estado</th><th class="text-right">Acciones</th></tr></thead>
                <tbody>
                  ${commissions.map((c) => `
                    <tr>
                      <td class="font-mono-tech text-[11px]"><div class="font-bold">${esc(c.code)}</div><div class="text-[var(--adm-text-dim)]">${esc(c.saleCode)} · ${esc(c.vehicleTitle)}</div></td>
                      <td class="text-xs"><div class="font-semibold">${esc(c.advisorName)}</div><div class="text-[11px] text-[var(--adm-text-muted)]">${esc(c.policyName)} (${esc(policyValue(c.policyType,c.ratePct))})</div></td>
                      <td class="font-mono-tech tabular-nums">${formatRd(c.salePriceRd)}</td>
                      <td class="font-mono-tech font-bold text-[var(--adm-green)] tabular-nums">${formatRd(c.commissionAmountRd)}</td>
                      <td>${statusBadge(c.status)}</td>
                      <td class="text-right">
                        <div class="inline-flex gap-1.5">
                          ${c.status === 'PENDIENTE' ? `<button type="button" data-com-st="${esc(c.id)}" data-val="APROBADA" class="adm-btn py-1 px-2 text-[11px]">Aprobar</button>` : ''}
                          ${c.status === 'APROBADA' ? `<button type="button" data-com-st="${esc(c.id)}" data-val="LIQUIDADA" class="adm-btn adm-btn-primary py-1 px-2 text-[11px]">Liquidar</button>` : ''}
                          ${c.status !== 'ANULADA' && c.status !== 'LIQUIDADA' ? `<button type="button" data-com-st="${esc(c.id)}" data-val="ANULADA" class="adm-btn adm-btn-danger py-1 px-2 text-[11px]">Anular</button>` : ''}
                        </div>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : renderEmptyState('Sin comisiones generadas', 'Calcule una comisión vinculada a una venta cerrada.')}
        </div>

        <div class="admin-card p-4 sm:p-5 space-y-3">
          <h3 class="font-display font-bold text-xl uppercase">Metas por Asesor (${(goals || []).length})</h3>
          ${(goals || []).length ? `
            <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
              ${goals.map((g) => `
                <div class="admin-card-subtle p-3.5 space-y-1">
                  <div class="flex justify-between items-center"><strong class="text-xs">${esc(g.advisorName)}</strong><span class="adm-badge adm-badge-muted">${esc(g.periodLabel)}</span></div>
                  <div class="font-mono-tech text-xs text-[var(--adm-text-muted)]">Meta: ${g.targetUnits} unidades · ${formatRd(g.targetRevenueRd)}</div>
                </div>
              `).join('')}
            </div>
          ` : '<p class="text-xs text-[var(--adm-text-muted)]">Sin metas asignadas para el período actual.</p>'}
        </div>
      `;

      viewport.querySelectorAll('[data-com-st]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!guardPerm('commissions:write', 'Actualizar estado de comisión')) return;
          try {
            await api(`/api/admin/commissions/${btn.getAttribute('data-com-st')}`, {
              method: 'PATCH',
              body: JSON.stringify({ status: btn.getAttribute('data-val') })
            });
            ns.toast('Comisión actualizada.');
            renderComisiones(viewport);
          } catch (err) { if (err.status !== 403) ns.toast(err.message, 'error'); }
        });
      });

      document.getElementById('com-policy-btn')?.addEventListener('click',()=>{
        if(!guardPerm('commissions:write','Registrar política de comisión'))return;
        ns.openModal('Comisiones','Registrar política',`<form id="com-policy-form" class="space-y-3 text-sm">
          <label class="block">Nombre<input name="nombre" class="adm-input block w-full" required maxlength="120"></label>
          <label class="block">Tipo<select name="tipo" class="adm-select block w-full" required>
            <option value="">Seleccionar…</option><option value="Fija">Monto fijo en RD$</option>
            <option value="Porcentaje venta">Porcentaje de la venta</option><option value="Porcentaje beneficio">Porcentaje del beneficio bruto</option>
          </select></label>
          <label class="block"><span data-rate-label>Tarifa</span><input name="tarifa" type="number" min="0.01" step="0.01" class="adm-input block w-full" required></label>
          <p role="alert" class="hidden text-[#DA291C]"></p>
          <button type="submit" class="adm-btn adm-btn-primary">Registrar política</button>
        </form>`);
        const form=document.getElementById('com-policy-form');
        form.elements.tipo.onchange=()=>{
          const fixed=form.elements.tipo.value==='Fija';
          form.querySelector('[data-rate-label]').textContent=fixed?'Monto en RD$':'Porcentaje (%)';
          form.elements.tarifa.max=fixed?'':'100';
        };
        form.onsubmit=async event=>{
          event.preventDefault();
          const button=form.querySelector('button[type="submit"]'),error=form.querySelector('[role="alert"]');
          button.disabled=true;error.classList.add('hidden');
          try{
            await api('/api/admin/rentabilidad/politicas',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(form)))});
            ns.closeModal();ns.toast('Política registrada.');await renderComisiones(viewport);
          }catch(err){error.textContent=err.message;error.classList.remove('hidden');}
          finally{button.disabled=false;}
        };
      });

      document.getElementById('com-new-btn')?.addEventListener('click', () => {
        if (!guardPerm('commissions:write', 'Generar comisión de venta')) return;
        ns.openModal('LIQUIDACIÓN DE COMISIONES', 'Calcular Comisión de Venta', `
          <form id="com-form" class="space-y-3 text-xs">
            <div id="com-err" class="hidden p-2.5 rounded-lg bg-[#DA291C]/10 border border-[#DA291C]/40 text-[#DA291C] font-mono-tech"></div>
            <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Venta Elegible *</label>
              <select name="saleId" required class="adm-select">${(sales || []).map((s) => `<option value="${esc(s.id)}">${esc(s.code)} · ${esc(s.vehicleTitle)} (${formatRd(s.salePrice)})</option>`).join('')}</select>
            </div>
            <label class="block">Política autorizada
              <select name="policyId" required class="adm-select block w-full mt-1">
                <option value="">Seleccionar política…</option>
                ${policies.map(p=>`<option value="${esc(p.id)}">${esc(p.name)} · ${esc(p.type)} · ${esc(policyValue(p.type,p.pct))}</option>`).join('')}
              </select>
            </label>
            <div class="flex justify-end gap-2 pt-2 border-t border-[var(--adm-border)]">
              <button type="button" onclick="window.AuraAdmin.closeModal()" class="adm-btn">Cancelar</button>
              <button type="submit" class="adm-btn adm-btn-primary">Generar Comisión</button>
            </div>
          </form>
        `);
        document.getElementById('com-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const button=e.currentTarget.querySelector('button[type="submit"]');
          button.disabled=true;
          try {
            await api('/api/admin/commissions', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
            ns.toast('Comisión calculada.');
            ns.closeModal();
            renderComisiones(viewport);
          } catch (err) {
            const box = document.getElementById('com-err');
            if (box) { box.textContent = err.message; box.classList.remove('hidden'); }
          } finally {button.disabled=false;}
        });
      });

      document.getElementById('goal-new-btn')?.addEventListener('click', () => {
        if (!guardPerm('commissions:write', 'Asignar meta comercial')) return;
        ns.openModal('METAS POR ASESOR', 'Asignar Meta Mensual', `
          <form id="goal-form" class="space-y-3 text-xs">
            <div id="goal-err" class="hidden p-2.5 rounded-lg bg-[#DA291C]/10 border border-[#DA291C]/40 text-[#DA291C] font-mono-tech"></div>
            <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Asesor *</label>
              <select name="advisorId" required class="adm-select">${advisors.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('')}</select>
            </div>
            <div class="grid grid-cols-3 gap-3">
              <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Período</label><input name="periodLabel" value="${new Date().toISOString().slice(0, 7)}" class="adm-input font-mono-tech"></div>
              <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Unidades</label><input name="targetUnits" type="number" min="1" value="4" class="adm-input font-mono-tech"></div>
              <div><label class="block font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] mb-1">Ingresos RD$</label><input name="targetRevenueRd" type="number" min="500000" value="15000000" class="adm-input font-mono-tech"></div>
            </div>
            <div class="flex justify-end gap-2 pt-2 border-t border-[var(--adm-border)]">
              <button type="button" onclick="window.AuraAdmin.closeModal()" class="adm-btn">Cancelar</button>
              <button type="submit" class="adm-btn adm-btn-primary">Guardar Meta</button>
            </div>
          </form>
        `);
        document.getElementById('goal-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await api('/api/admin/goals', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target).entries())) });
            ns.toast('Meta comercial asignada.');
            ns.closeModal();
            renderComisiones(viewport);
          } catch (err) {
            const box = document.getElementById('goal-err');
            if (box) { box.textContent = err.message; box.classList.remove('hidden'); }
          }
        });
      });
    } catch (err) {
      viewport.innerHTML = renderErrorState(err.message, 'window.AuraAdmin.reload()');
    }
  }

  /* =========================================================================
     5. TRASLADOS ENTRE SEDES (BLOQUEA DOBLE DISPONIBILIDAD)
     ========================================================================= */
  
async function renderTraslados(viewport, offset = 0) {

    const base = '/api/admin/operaciones-inventario';
    const endpoint = base + '/traslados';

    try {

        const [transfers, options, vehicleData] = await Promise.all([
            api(`${endpoint}?offset=${offset}`),
            api(base + '/opciones'),
            api('/api/admin/vehicles')
        ]);

        if (!Array.isArray(transfers)) {
            throw new Error('Respuesta de traslados inválida.');
        }

        const canWrite = hasPerm('traslados:gestionar');

        const sedes = options.sedes || [];
        const asesores = options.asesores || [];
        const vehicles = vehicleData.vehicles || [];

        const available = (options.unidades || []).filter(u =>
            vehicles.some(v =>
                String(v.id) === String(u.id)
                && v.status === 'Disponible'
            )
        );

        const actions = {
            'Pendiente': ['Autorizado', 'Cancelado'],
            'Autorizado': ['En tránsito', 'Cancelado'],
            'En tránsito': ['Recibido']
        };

        const actionLabels = {
            'Autorizado': 'Autorizar',
            'En tránsito': 'Despachar',
            'Recibido': 'Recibir en sede',
            'Cancelado': 'Cancelar'
        };

        viewport.innerHTML = `
            <section class="admin-card p-4 sm:p-5 space-y-4">

                <div class="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 class="font-display font-bold text-2xl uppercase">
                            Traslados entre sedes
                        </h2>
                        <p class="text-xs text-[var(--adm-text-muted)]">
                            Gestión de solicitudes, autorización, tránsito y recepción.
                        </p>
                    </div>

                    ${canWrite ? `
                        <button id="trs-new-btn" class="adm-btn adm-btn-primary">
                            + Nuevo traslado
                        </button>
                    ` : ''}
                </div>

                ${transfers.length ? `
                    <div class="admin-table-wrap">
                        <table class="admin-table">
                            <thead>
                                <tr>
                                    <th>Vehículo</th>
                                    <th>Origen / Destino</th>
                                    <th>Responsable</th>
                                    <th>Fecha programada</th>
                                    <th>Motivo</th>
                                    <th>Estado</th>
                                    <th>Acciones</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${transfers.map(t => `
                                    <tr>
                                        <td class="text-xs font-semibold">
                                            ${esc(t.titulo)}
                                        </td>
                                        <td class="text-xs">
                                            ${esc(t.origen_nombre)}
                                            → ${esc(t.destino_nombre)}
                                        </td>
                                        <td class="text-xs">
                                            ${esc(t.encargado)}
                                        </td>
                                        <td class="text-xs font-mono-tech">
                                            ${esc(String(t.programado || '').slice(0, 10))}
                                        </td>
                                        <td class="text-xs">
                                            ${esc(t.motivo)}
                                        </td>
                                        <td>${statusBadge(t.estado)}</td>
                                        <td>
                                            <div class="flex flex-wrap gap-1">
                                                ${canWrite ? (actions[t.estado] || []).map(st => `
                                                    <button
                                                        type="button"
                                                        data-trs-id="${esc(t.id)}"
                                                        data-trs-state="${esc(st)}"
                                                        class="adm-btn ${st === 'Cancelado' ? 'adm-btn-danger' : 'adm-btn-primary'}">
                                                        ${esc(actionLabels[st])}
                                                    </button>
                                                `).join('') : ''}
                                            </div>

                                            <details class="text-xs mt-2">
                                                <summary class="cursor-pointer">Historial</summary>
                                                ${(t.historial || []).map(h => `
                                                    <div class="py-1">
                                                        ${esc(h.estado)} · ${esc(h.actor)}
                                                        <div class="text-[var(--adm-text-muted)]">
                                                            ${formatDateTime(h.fecha)}
                                                        </div>
                                                    </div>
                                                `).join('') || 'Sin eventos'}
                                            </details>
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                ` : renderEmptyState(
                    'Sin traslados registrados',
                    'Las solicitudes de traslado aparecerán aquí.'
                )}

                <div class="flex justify-between gap-2">
                    <button id="trs-prev" class="adm-btn" ${offset === 0 ? 'disabled' : ''}>
                        Anterior
                    </button>
                    <span class="text-xs">Página ${Math.floor(offset / 50) + 1}</span>
                    <button id="trs-next" class="adm-btn" ${transfers.length < 50 ? 'disabled' : ''}>
                        Siguiente
                    </button>
                </div>

            </section>
        `;

        viewport.querySelector('#trs-prev')?.addEventListener('click', () =>
            renderTraslados(viewport, Math.max(0, offset - 50))
        );

        viewport.querySelector('#trs-next')?.addEventListener('click', () =>
            renderTraslados(viewport, offset + 50)
        );

        let busy = false;

        viewport.querySelectorAll('[data-trs-id]').forEach(btn => {

            btn.onclick = async () => {

                if (busy) return;
                if (!guardPerm('traslados:gestionar', 'Actualizar traslado')) return;

                const id = btn.dataset.trsId;
                const estado = btn.dataset.trsState;

                if (!window.confirm(`¿Confirmas cambiar el traslado a ${estado}?`)) return;

                try {
                    busy = true;
                    btn.disabled = true;

                    await api(`${endpoint}/${encodeURIComponent(id)}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ estado })
                    });

                    ns.toast('Traslado actualizado correctamente.');
                    await renderTraslados(viewport, offset);

                } catch (err) {
                    ns.toast(err.message, 'error');
                } finally {
                    busy = false;
                    btn.disabled = false;
                }
            };
        });

        viewport.querySelector('#trs-new-btn')?.addEventListener('click', () => {

            if (!guardPerm('traslados:gestionar', 'Crear traslado')) return;

            if (!available.length) {
                ns.toast('No hay vehículos disponibles para trasladar.', 'error');
                return;
            }

            ns.openModal('LOGÍSTICA INTER-SEDE', 'Nueva solicitud de traslado', `
                <form id="trs-form" class="space-y-3 text-xs">

                    <div id="trs-err" class="hidden text-[#DA291C]" role="alert"></div>

                    <label class="block">Vehículo *</label>
                    <select name="vehiculo" required class="adm-select">
                        <option value="">Seleccionar unidad</option>
                        ${available.map(v => `
                            <option value="${esc(v.id)}">
                                ${esc(v.nombre)} · ${esc(v.sku)}
                            </option>
                        `).join('')}
                    </select>

                    <label class="block">Sede de origen</label>
                    <div id="trs-origin" class="adm-input">
                        Selecciona un vehículo
                    </div>

                    <label class="block">Sede de destino *</label>
                    <select name="destino" required class="adm-select">
                        <option value="">Seleccionar sede</option>
                    </select>

                    <label class="block">Responsable *</label>
                    <select name="responsable" required class="adm-select">
                        <option value="">Seleccionar responsable</option>
                        ${asesores.map(a => `
                            <option value="${esc(a.id)}">${esc(a.nombre)}</option>
                        `).join('')}
                    </select>

                    <label class="block">Fecha programada *</label>
                    <input name="programado" type="date" required class="adm-input">

                    <label class="block">Motivo *</label>
                    <textarea name="motivo" required maxlength="500"
                        rows="3" class="adm-textarea"></textarea>

                    <div class="flex justify-end gap-2">
                        <button type="button"
                            onclick="window.AuraAdmin.closeModal()"
                            class="adm-btn">Cancelar</button>
                        <button type="submit" class="adm-btn adm-btn-primary">
                            Registrar solicitud
                        </button>
                    </div>
                </form>
            `);

            const form = document.getElementById('trs-form');
            const vehicleSelect = form.elements.namedItem('vehiculo');
            const destination = form.elements.namedItem('destino');

            vehicleSelect.onchange = () => {

                const v = available.find(x =>
                    String(x.id) === vehicleSelect.value
                );

                const origin = sedes.find(x =>
                    String(x.id) === String(v?.sede_id)
                );

                form.querySelector('#trs-origin').textContent =
                    origin?.nombre || 'Sin sede identificada';

                destination.replaceChildren(
                    new Option('Seleccionar sede', '')
                );

                if (v) {
                    sedes.filter(s =>
                        String(s.id) !== String(v.sede_id)
                    ).forEach(s =>
                        destination.add(new Option(s.nombre, s.id))
                    );
                }
            };

            form.onsubmit = async e => {

                e.preventDefault();
                if (busy || !form.reportValidity()) return;

                const payload = Object.fromEntries(new FormData(form));

                const v = available.find(x =>
                    String(x.id) === payload.vehiculo
                );

                const error = form.querySelector('#trs-err');
                const submit = form.querySelector('[type="submit"]');

                error.classList.add('hidden');

                if (!v || String(v.sede_id) === payload.destino) {
                    error.textContent = 'Selecciona una unidad y un destino válido.';
                    error.classList.remove('hidden');
                    return;
                }

                payload.origen = v.sede_id;

                try {
                    busy = true;
                    submit.disabled = true;

                    await api(endpoint, {
                        method: 'POST',
                        body: JSON.stringify(payload)
                    });

                    ns.toast('Solicitud de traslado registrada.');
                    ns.closeModal();
                    await renderTraslados(viewport);

                } catch (err) {
                    error.textContent = err.message;
                    error.classList.remove('hidden');
                } finally {
                    busy = false;
                    submit.disabled = false;
                }
            };

        });

    } catch (err) {
        viewport.innerHTML = renderErrorState(
            err.message,
            'window.AuraAdmin.reload()'
        );
    }
}


  /* =========================================================================
     6. ENTREGAS DE VEHÍCULOS
     ========================================================================= */

async function renderEntregas(viewport) {

    const endpoint = '/api/mi-aura/entregas';

    const stages = [
        'Documentación',
        'Preparación',
        'Entrega programada',
        'Entregado'
    ];

    const labels = {
        'Cierre de venta': 'Cierre de venta',
        'Documentación': 'Documentación legal',
        'Preparación': 'Preparación en taller',
        'Entrega programada': 'Entrega programada',
        'Entregado': 'Vehículo entregado'
    };

    function deliveryDate(value) {

        if (!value) return 'Sin programar';

        return new Intl.DateTimeFormat('es-DO', {
            dateStyle: 'medium',
            timeStyle: 'short',
            timeZone: 'America/Santo_Domingo'
        }).format(new Date(value));

    }

    try {

        // Consultar el seguimiento compartido con Mi Aura.

        const data = await api(endpoint);

        const deliveries = Array.isArray(data) ? data : [];

        // Recuperar los datos comerciales de las ventas.

        const salesData = hasPerm('sales:read')
            ? await api('/api/admin/sales', {
                silent403: true
            }).catch(() => ({ sales: [] }))
            : { sales: [] };

        const sales = salesData.sales || [];

        const pending = deliveries.filter(d =>
            d.etapaActual !== 'Entregado'
        );

        const scheduled = deliveries.filter(d =>
            d.etapaActual === 'Entrega programada'
        );

        const completed = deliveries.filter(d =>
            d.etapaActual === 'Entregado'
        );


        // ==========================================
        // INTERFAZ PRINCIPAL
        // ==========================================

        viewport.innerHTML = `

            <div id="adm-integrated-deliveries"
                class="space-y-4">

                <section class="grid grid-cols-1 sm:grid-cols-3 gap-3">

                    <div class="admin-card p-4 space-y-1">

                        <div class="text-xs text-[var(--adm-text-muted)]">
                            Entregas pendientes
                        </div>

                        <div class="font-display font-bold text-3xl">
                            ${pending.length}
                        </div>

                    </div>

                    <div class="admin-card p-4 space-y-1">

                        <div class="text-xs text-[var(--adm-text-muted)]">
                            Entregas programadas
                        </div>

                        <div class="font-display font-bold text-3xl">
                            ${scheduled.length}
                        </div>

                    </div>

                    <div class="admin-card p-4 space-y-1">

                        <div class="text-xs text-[var(--adm-text-muted)]">
                            Vehículos entregados
                        </div>

                        <div class="font-display font-bold text-3xl text-[var(--adm-green)]">
                            ${completed.length}
                        </div>

                    </div>

                </section>


                <section class="admin-card p-4 sm:p-5 space-y-4">

                    <div class="flex flex-wrap items-center justify-between gap-3">

                        <div>

                            <h2 class="font-display font-bold text-2xl uppercase">
                                Gestión de documentación y entregas
                            </h2>

                            <p class="text-xs text-[var(--adm-text-muted)]">

                                Seguimiento integral de ventas,
                                documentación, preparación y entrega.

                                Sincronizado con el empleado y Mi Aura.

                            </p>

                        </div>

                        <button
                            id="adm-delivery-refresh"
                            type="button"
                            class="adm-btn">

                            Actualizar

                        </button>

                    </div>


                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">

                        <input
                            id="adm-delivery-search"
                            type="search"
                            class="adm-input"
                            placeholder="Buscar cliente, vehículo o código...">

                        <select
                            id="adm-delivery-filter" aria-label="Filtrar por estado de entrega"
                            class="adm-select">

                            <option value="">
                                Todas las etapas
                            </option>

                            <option value="Cierre de venta">
                                Cierre de venta
                            </option>

                            ${stages.map(stage => `

                                <option value="${esc(stage)}">
                                    ${esc(labels[stage])}
                                </option>

                            `).join('')}

                        </select>

                    </div>


                    <div id="adm-delivery-table"></div>

                </section>

            </div>

        `;


        const moduleRoot = viewport.querySelector(
            '#adm-integrated-deliveries'
        );

        const table = moduleRoot.querySelector(
            '#adm-delivery-table'
        );

        const search = moduleRoot.querySelector(
            '#adm-delivery-search'
        );

        const filter = moduleRoot.querySelector(
            '#adm-delivery-filter'
        );


        // ==========================================
        // TABLA DE OPERACIONES
        // ==========================================

        function renderTable() {

            const q = search.value.trim().toLowerCase();

            const selectedStage = filter.value;

            const filtered = deliveries.filter(d => {

                const sale = sales.find(s =>
                    String(s.id) === String(d.id_venta)
                );

                const searchable = [
                    d.codigo,
                    d.titulo,
                    d.asesor,
                    sale?.clientName
                ].join(' ').toLowerCase();

                return (!q || searchable.includes(q))
                    && (
                        !selectedStage
                        || d.etapaActual === selectedStage
                    );

            });


            if (!filtered.length) {

                table.innerHTML = renderEmptyState(
                    'Sin operaciones',
                    'No hay ventas que coincidan con los filtros.'
                );

                return;

            }


            table.innerHTML = `

                <div class="admin-table-wrap">

                    <table class="admin-table">

                        <thead>
                            <tr>
                                <th>Venta / Cliente</th>
                                <th>Vehículo</th>
                                <th>Asesor</th>
                                <th>Etapa actual</th>
                                <th>Fecha de entrega</th>
                                <th class="text-right">
                                    Acciones
                                </th>
                            </tr>
                        </thead>

                        <tbody>

                            ${filtered.map(d => {

                                const sale = sales.find(s =>
                                    String(s.id) === String(d.id_venta)
                                );

                                const history = d.historial || [];

                                const appointment = [...history]
                                    .reverse()
                                    .find(h =>
                                        h.etapa === 'Entrega programada'
                                    );

                                const delivered =
                                    d.etapaActual === 'Entregado';

                                return `

                                    <tr>

                                        <td class="text-xs">

                                            <div class="font-mono-tech font-bold">
                                                ${esc(d.codigo)}
                                            </div>

                                            <div class="text-[var(--adm-text-muted)]">
                                                ${esc(sale?.clientName || '—')}
                                            </div>

                                        </td>

                                        <td class="font-medium text-xs">
                                            ${esc(d.titulo)}
                                        </td>

                                        <td class="text-xs">
                                            ${esc(d.asesor)}
                                        </td>

                                        <td>

                                            <span class="${
                                                delivered
                                                    ? 'text-[var(--adm-green)]'
                                                    : 'text-[var(--adm-text-sec)]'
                                            } font-medium text-xs">

                                                ${esc(
                                                    labels[d.etapaActual]
                                                    || d.etapaActual
                                                )}

                                            </span>

                                        </td>

                                        <td class="text-xs">

                                            ${deliveryDate(
                                                appointment?.cita
                                            )}

                                        </td>

                                        <td class="text-right">

                                            <button
                                                type="button"
                                                data-manage-delivery="${esc(d.id_venta)}"
                                                class="adm-btn py-1 px-2.5 text-[11px]">

                                                ${
                                                    delivered
                                                        ? 'Ver historial'
                                                        : 'Gestionar'
                                                }

                                            </button>

                                        </td>

                                    </tr>

                                `;

                            }).join('')}

                        </tbody>

                    </table>

                </div>

            `;


            table.querySelectorAll(
                '[data-manage-delivery]'
            ).forEach(button => {

                button.addEventListener('click', () => {

                    openDeliveryModal(
                        button.getAttribute(
                            'data-manage-delivery'
                        )
                    );

                });

            });

        }


        // ==========================================
        // EXPEDIENTE DE ENTREGA
        // ==========================================

        async function openDeliveryModal(saleId) {

            try {

                const url =
                    endpoint + '/' + encodeURIComponent(saleId);

                const delivery = await api(url);

                if (!moduleRoot.isConnected) return;

                const history = delivery.historial || [];

                const next = delivery.siguienteEtapa;

                const registered = new Set(
                    history.map(h => h.etapa)
                );

                const finalConfirmation =
                    next === 'Entregado';


                ns.openModal(
                    'ATELIER CONCIERGE DELIVERY',
                    delivery.titulo,
                    `

                    <div class="space-y-4 text-xs">

                        <div class="admin-card p-3 space-y-2">

                            <div class="font-mono-tech font-bold">

                                ${esc(delivery.codigo)}

                            </div>

                            <div>

                                Asesor:
                                ${esc(delivery.asesor)}

                            </div>

                            <div class="font-semibold">

                                Estado actual:
                                ${esc(
                                    labels[delivery.etapaActual]
                                    || delivery.etapaActual
                                )}

                            </div>

                        </div>


                        <div class="space-y-2">

                            <h3 class="font-display font-semibold text-base">
                                Progreso de la operación
                            </h3>

                            <div class="flex justify-between p-2.5 rounded-lg border border-[var(--adm-border)]">

                                <span>6. Cierre de venta</span>

                                <span class="text-[var(--adm-green)]">
                                    Registrado
                                </span>

                            </div>

                            ${stages.map((stage, i) => `

                                <div class="flex justify-between gap-2 p-2.5 rounded-lg border border-[var(--adm-border)]">

                                    <span>

                                        ${i + 7}.
                                        ${esc(labels[stage])}

                                    </span>

                                    <span class="${
                                        registered.has(stage)
                                            ? 'text-[var(--adm-green)]'
                                            : next === stage
                                                ? 'text-[#DA291C]'
                                                : 'text-[var(--adm-text-muted)]'
                                    }">

                                        ${
                                            registered.has(stage)
                                                ? 'Registrada'
                                                : next === stage
                                                    ? 'Siguiente'
                                                    : 'Pendiente'
                                        }

                                    </span>

                                </div>

                            `).join('')}

                        </div>


                        ${delivery.puedeGestionar && next ? `

                            <form id="adm-delivery-form"
                                class="space-y-3 border-t border-[var(--adm-border)] pt-3">

                                <h3 class="font-semibold text-sm">

                                    ${finalConfirmation
                                        ? 'Confirmación definitiva de entrega'
                                        : 'Actualizar seguimiento'}

                                </h3>

                                <div>

                                    <label class="block mb-1">
                                        Próxima etapa
                                    </label>

                                    <div class="adm-input">
                                        ${esc(labels[next])}
                                    </div>

                                </div>


                                ${next === 'Entrega programada' ? `

                                    <div>

                                        <label class="block mb-1">
                                            Fecha y hora de entrega *
                                            (hora dominicana)
                                        </label>

                                        <input
                                            type="datetime-local"
                                            name="cita"
                                            required
                                            class="adm-input">

                                    </div>

                                ` : ''}


                                ${finalConfirmation ? `

                                    <div class="space-y-2 p-3 rounded-lg border border-[var(--adm-border)]">

                                        <strong>
                                            Verificaciones de entrega
                                        </strong>

                                        <label class="flex items-center gap-2">
                                            <input type="checkbox"
                                                name="keysDelivered"
                                                required
                                                class="accent-[#DA291C]">
                                            Llaves entregadas
                                        </label>

                                        <label class="flex items-center gap-2">
                                            <input type="checkbox"
                                                name="matriculaVerified"
                                                required
                                                class="accent-[#DA291C]">
                                            Documentación y matrícula verificadas
                                        </label>

                                        <label class="flex items-center gap-2">
                                            <input type="checkbox"
                                                name="detailingApproved"
                                                required
                                                class="accent-[#DA291C]">
                                            Preparación del vehículo aprobada
                                        </label>

                                        <label class="flex items-center gap-2">
                                            <input type="checkbox"
                                                name="insuranceActive"
                                                required
                                                class="accent-[#DA291C]">
                                            Seguro verificado
                                        </label>

                                        <label class="flex items-center gap-2">
                                            <input type="checkbox"
                                                name="clientReceived"
                                                required
                                                class="accent-[#DA291C]">
                                            Recepción confirmada por el cliente
                                        </label>

                                    </div>

                                ` : ''}


                                <div>

                                    <label class="block mb-1">
                                        Observaciones *
                                    </label>

                                    <textarea
                                        name="observacion"
                                        rows="3"
                                        maxlength="1200"
                                        required
                                        class="adm-textarea"
                                        placeholder="Describe las gestiones realizadas..."></textarea>

                                    <p class="text-[11px] text-[var(--adm-text-muted)] mt-1">

                                        Estas observaciones pueden ser
                                        consultadas por el cliente.

                                    </p>

                                </div>

                                <div id="adm-delivery-error"
                                    class="hidden text-[#DA291C]"
                                    role="alert">
                                </div>

                                <button
                                    type="submit"
                                    class="adm-btn adm-btn-primary w-full">

                                    ${finalConfirmation
                                        ? 'Confirmar vehículo entregado'
                                        : 'Guardar actualización'}

                                </button>

                            </form>

                        ` : `

                            <div class="p-3 rounded-lg border border-[var(--adm-border)]">

                                ${delivery.etapaActual === 'Entregado'

                                    ? 'El vehículo fue entregado. El seguimiento está cerrado.'

                                    : 'No tienes autorización para avanzar esta operación.'}

                            </div>

                        `}


                        <div class="space-y-2 pt-3 border-t border-[var(--adm-border)]">

                            <h3 class="font-semibold text-sm">
                                Historial de seguimiento
                            </h3>

                            ${history.length ? history.map(h => `

                                <div class="p-3 rounded-lg border border-[var(--adm-border)] space-y-1.5">

                                    <div class="flex justify-between gap-2 flex-wrap">

                                        <strong>

                                            ${esc(
                                                labels[h.etapa]
                                                || h.etapa
                                            )}

                                        </strong>

                                        <span class="text-[var(--adm-text-muted)]">

                                            ${deliveryDate(h.fecha)}

                                        </span>

                                    </div>

                                    <p class="break-words">

                                        ${esc(h.nota || '')}

                                    </p>

                                    ${h.cita ? `

                                        <div class="text-[var(--adm-green)]">

                                            Cita:
                                            ${deliveryDate(h.cita)}

                                        </div>

                                    ` : ''}

                                </div>

                            `).join('') : `

                                <p class="text-[var(--adm-text-muted)]">

                                    Todavía no hay actualizaciones.

                                </p>

                            `}

                        </div>


                        <div class="flex justify-end pt-2">

                            <button
                                type="button"
                                onclick="window.AuraAdmin.closeModal()"
                                class="adm-btn">

                                Cerrar

                            </button>

                        </div>

                    </div>

                `);


                const form = document.getElementById(
                    'adm-delivery-form'
                );

                if (!form) return;

                let saving = false;


                // ==========================================
                // GUARDAR ACTUALIZACIÓN
                // ==========================================

                form.addEventListener('submit', async e => {

                    e.preventDefault();

                    if (saving) return;

                    if (!form.reportValidity()) return;

                    const fd = new FormData(form);

                    const errorBox = form.querySelector(
                        '#adm-delivery-error'
                    );

                    const submit = form.querySelector(
                        'button[type="submit"]'
                    );

                    const originalText = submit.textContent;

                    errorBox.classList.add('hidden');

                    let observation = String(
                        fd.get('observacion') || ''
                    ).trim();

                    if (!observation) {

                        errorBox.textContent =
                            'Debes escribir una observación.';

                        errorBox.classList.remove('hidden');

                        return;

                    }

                    const payload = {
                        etapa: next,
                        observacion: observation
                    };


                    // Validar fecha programada.

                    if (next === 'Entrega programada') {

                        const appointment = new Date(
                            String(fd.get('cita') || '') + ':00-04:00'
                        );

                        if (
                            !Number.isFinite(appointment.getTime())
                            || appointment.getTime() <= Date.now()
                        ) {

                            errorBox.textContent =
                                'Selecciona una fecha futura válida.';

                            errorBox.classList.remove('hidden');

                            return;

                        }

                        payload.cita = appointment.toISOString();

                    }


                    // Confirmación exclusiva de la entrega.

                    if (finalConfirmation) {

                        const checklist = [
                            'keysDelivered',
                            'matriculaVerified',
                            'detailingApproved',
                            'insuranceActive',
                            'clientReceived'
                        ];

                        if (
                            !checklist.every(
                                name => fd.get(name) === 'on'
                            )
                        ) {

                            errorBox.textContent =
                                'Completa todas las verificaciones.';

                            errorBox.classList.remove('hidden');

                            return;

                        }

                        payload.observacion +=
                            '\nVerificaciones confirmadas: llaves, documentación, matrícula, preparación, seguro y recepción del cliente.';

                        if (!window.confirm(
                            '¿Confirmas la entrega definitiva del vehículo? '
                            + 'El seguimiento quedará cerrado.'
                        )) return;

                    }


                    try {

                        saving = true;

                        submit.disabled = true;

                        submit.textContent =
                            'Guardando actualización...';

                        await api(url, {

                            method: 'POST',

                            body: JSON.stringify(payload)

                        });

                        ns.toast(

                            finalConfirmation

                                ? 'Vehículo entregado correctamente.'

                                : 'Seguimiento actualizado correctamente.'

                        );

                        if (form.isConnected) {

                            ns.closeModal();

                        }

                        if (moduleRoot.isConnected) {

                            await renderEntregas(viewport);

                        }

                    } catch (err) {

                        errorBox.textContent = err.message;

                        errorBox.classList.remove('hidden');

                    } finally {

                        saving = false;

                        submit.disabled = false;

                        submit.textContent = originalText;

                    }

                });

            } catch (err) {

                ns.toast(err.message, 'error');

            }

        }


        // ==========================================
        // EVENTOS DEL MÓDULO
        // ==========================================

        search.addEventListener('input', renderTable);

        filter.addEventListener('change', renderTable);

        moduleRoot.querySelector(
            '#adm-delivery-refresh'
        ).addEventListener('click', () => {

            renderEntregas(viewport);

        });

        renderTable();

    } catch (err) {

        viewport.innerHTML = renderErrorState(
            err.message,
            'window.AuraAdmin.reload()'
        );

    }

}

  /* =========================================================================
     7. TRADE-IN ADMIN (TASACIONES Y OFERTAS VERSIONADAS)
     ========================================================================= */

  async function renderTradeIn(viewport) {
    const base='/api/tasaciones';
    try {
      const [{items}, advisors]=await Promise.all([api(base),api(base+'/asesores')]);
      viewport.innerHTML=`<section class="admin-card p-5 space-y-4">
        <div class="flex flex-wrap justify-between gap-3"><h2 class="font-display font-bold text-xl">Tasaciones Trade-In</h2>
          <a class="adm-btn" href="${base}/reporte">Exportar CSV</a>
        </div>
        ${items.length?`<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Vehículo</th><th>Cliente</th><th>Estado</th><th>Acción</th></tr></thead>
          <tbody>${items.map(x=>`<tr><td>${esc(x.marca)} ${esc(x.modelo)}</td><td>${esc(x.cliente)}</td><td>${esc(x.estado)}</td>
          <td><button type="button" class="adm-btn" data-admin-trade="${esc(x.id)}">Abrir</button></td></tr>`).join('')}</tbody></table></div>`:
          renderEmptyState('Sin tasaciones','Las solicitudes de Mi Aura aparecerán aquí.')}
      </section>`;
      const options=(items,selected)=>items.map(x=>`<option value="${esc(x.id)}" ${x.id===selected?'selected':''}>${esc(x.nombre||x.codigo)}</option>`).join('');
      async function open(id){
        try{
          const path=base+'/'+encodeURIComponent(id);
          const {item,history,fotos,ventas}=await api(path);
          const pending=['Pendiente','En revisión','Inspección programada','En tasación'].includes(item.estado);
          const actions=[
            ...pending?[['asignar','Asignar asesor'],['nota','Agregar nota interna'],['cancelar','Cancelar solicitud']]:[],
            ...pending&&item.estado!=='Pendiente'?[['inspeccionar','Programar inspección'],['valorar','Valorar']]:[],
            ...item.estado==='En tasación'?[['ofertar','Enviar oferta']]:[],
            ...item.estado==='Oferta enviada'?[['cancelar','Cancelar solicitud']]:[],
            ...item.estado==='Oferta aceptada'&&ventas.length?[['adquirir','Registrar adquisición']]:[]
          ];
          ns.openModal('Trade-In',item.marca+' '+item.modelo,`<section class="space-y-3 text-sm">
            <p><strong>${esc(item.estado)}</strong> · ${esc(item.cliente)} · ${esc(item.asesor||'Sin asesor asignado')}</p>
            <dl class="space-y-1">${[['Condición',item.condicion],['Accidentes',item.accidentes],['Mecánica',item.mecanica],['Carrocería',item.carroceria]].map(([key,value])=>`<div><dt class="font-semibold">${key}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
            <div class="flex flex-wrap gap-2">${fotos.map(f=>`<a class="adm-btn" href="${path}/fotos/${encodeURIComponent(f.id)}" target="_blank" rel="noopener">${esc(f.categoria)}</a>`).join('')}</div>
            <ol class="space-y-1">${history.map(h=>`<li>${esc(formatDateTime(h.creado_en))} · ${esc(h.detalle)}</li>`).join('')}</ol>
            ${actions.length?`<form id="trade-admin-action" class="grid gap-2">
              <label>Acción<select name="accion" class="adm-select block w-full">${actions.map(([k,t])=>`<option value="${k}">${t}</option>`).join('')}</select></label>
              <div data-trade-fields></div><p role="alert" class="hidden text-[#DA291C]"></p>
              <button type="submit" class="adm-btn adm-btn-primary justify-self-start">Guardar</button>
            </form>`:''}
          </section>`);
          const form=document.getElementById('trade-admin-action');
          if(!form)return;
          const fields={
            asignar:`<label>Asesor<select name="asesor_id" class="adm-select block w-full" required><option value="">Seleccionar…</option>${options(advisors,item.asesor_id)}</select></label>`,
            nota:'<label>Nota <input class="adm-input block w-full" name="nota" maxlength="2000" required></label>',
            inspeccionar:'<label>Fecha de inspección<input class="adm-input block w-full" type="datetime-local" name="fecha" required></label>',
            valorar:'<label>Valoración RD$<input class="adm-input block w-full" type="number" name="importe" min="0.01" step="0.01" required></label>',
            ofertar:'<label>Oferta RD$<input class="adm-input block w-full" type="number" name="importe" min="0.01" step="0.01" required></label>',
            adquirir:`<label>Venta asociada<select name="venta_id" class="adm-select block w-full" required>${options(ventas)}</select></label>`
          };
          const action=form.elements.accion;
          const update=()=>form.querySelector('[data-trade-fields]').innerHTML=fields[action.value]||'';
          action.onchange=update;update();
          form.onsubmit=async event=>{
            event.preventDefault();
            const button=form.querySelector('button'), error=form.querySelector('[role="alert"]');
            const data=Object.fromEntries(new FormData(form));
            if(['cancelar','adquirir'].includes(data.accion)&&!confirm('¿Confirmar el cambio de estado?'))return;
            button.disabled=true;error.classList.add('hidden');
            try{
              if(data.fecha)data.fecha=new Date(data.fecha).toISOString();
              await api(path,{method:'PATCH',body:JSON.stringify({...data,version:item.actualizado_en})});
              ns.closeModal();ns.toast('Tasación actualizada.');await renderTradeIn(viewport);
            }catch(err){error.textContent=err.message;error.classList.remove('hidden');}
            finally{button.disabled=false;}
          };
        }catch(error){ns.toast(error.message,'error');}
      }
      viewport.querySelectorAll('[data-admin-trade]').forEach(b=>b.onclick=()=>open(b.dataset.adminTrade));
    }catch(error){viewport.innerHTML=renderErrorState(error.message,'AuraAdmin.reload()');}
  }

async function renderPromociones(viewport, offset = 0) {

    const base = '/api/admin/operaciones-inventario';
    const endpoint = base + '/promociones';

    try {

        const [promotions, options] = await Promise.all([
            api(`${endpoint}?offset=${offset}`),
            api(base + '/opciones')
        ]);

        if (!Array.isArray(promotions)) {
            throw new Error('Respuesta de promociones inválida.');
        }

        const canWrite = hasPerm('promociones:gestionar');

        const filters = [
            { key: 'vehiculo', column: 'vehiculo_id', label: 'Vehículo', items: options.unidades || [] },
            { key: 'marca', column: 'marca_id', label: 'Marca', items: options.marcas || [] },
            { key: 'modelo', column: 'modelo_id', label: 'Modelo', items: options.modelos || [] },
            { key: 'categoria', column: 'categoria_id', label: 'Categoría', items: options.categorias || [] },
            { key: 'sede', column: 'sede_id', label: 'Sede', items: options.sedes || [] }
        ];

        function eligibility(p) {
            return filters.filter(f => p[f.column]).map(f => {
                const item = f.items.find(x =>
                    String(x.id) === String(p[f.column])
                );
                return `${f.label}: ${item?.nombre || p[f.column]}`;
            }).join(' · ') || 'Todo el catálogo';
        }

        viewport.innerHTML = `
            <section class="admin-card p-4 sm:p-5 space-y-4">

                <div class="flex flex-wrap justify-between items-center gap-3">
                    <div>
                        <h2 class="font-display font-bold text-2xl uppercase">
                            Promociones comerciales
                        </h2>
                        <p class="text-xs text-[var(--adm-text-muted)]">
                            Campañas, descuentos, vigencia y condiciones de elegibilidad.
                        </p>
                    </div>

                    ${canWrite ? `
                        <button id="prm-new-btn" class="adm-btn adm-btn-primary">
                            + Nueva promoción
                        </button>
                    ` : ''}
                </div>

                ${promotions.length ? `
                    <div class="admin-table-wrap">
                        <table class="admin-table">
                            <thead>
                                <tr>
                                    <th>Promoción</th>
                                    <th>Descuento</th>
                                    <th>Elegibilidad</th>
                                    <th>Vigencia</th>
                                    <th>Prioridad</th>
                                    <th>Estado</th>
                                    <th>Acciones</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${promotions.map(p => `
                                    <tr>
                                        <td class="text-xs">
                                            <strong>${esc(p.nombre)}</strong>
                                            <div>${esc(p.descripcion)}</div>
                                            <details class="mt-1">
                                                <summary>Condiciones</summary>
                                                ${esc(p.condiciones)}
                                            </details>
                                        </td>
                                        <td class="font-mono-tech">
                                            ${p.tipo === 'Porcentaje'
                                                ? esc(p.valor) + '%'
                                                : formatRd(p.valor)}
                                        </td>
                                        <td class="text-xs">${esc(eligibility(p))}</td>
                                        <td class="text-xs">
                                            ${esc(String(p.inicio).slice(0,10))}
                                            →
                                            ${esc(String(p.fin).slice(0,10))}
                                        </td>
                                        <td>${esc(p.prioridad)}</td>
                                        <td>
                                            <span class="adm-badge ${p.activa ? 'adm-badge-green' : 'adm-badge-muted'}">
                                                ${p.activa ? 'Habilitada' : 'Pausada'}
                                            </span>
                                        </td>
                                        <td>
                                            ${canWrite ? `
                                                <button
                                                    type="button"
                                                    data-prm-id="${esc(p.id)}"
                                                    data-active="${p.activa ? '1' : '0'}"
                                                    class="adm-btn">
                                                    ${p.activa ? 'Pausar' : 'Activar'}
                                                </button>
                                            ` : ''}
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                ` : renderEmptyState(
                    'Sin promociones',
                    'Crea una campaña comercial para el inventario.'
                )}

                <div class="flex justify-between">
                    <button id="prm-prev" class="adm-btn" ${offset === 0 ? 'disabled' : ''}>
                        Anterior
                    </button>
                    <span class="text-xs">Página ${Math.floor(offset / 50) + 1}</span>
                    <button id="prm-next" class="adm-btn" ${promotions.length < 50 ? 'disabled' : ''}>
                        Siguiente
                    </button>
                </div>
            </section>
        `;

        viewport.querySelector('#prm-prev').onclick = () =>
            renderPromociones(viewport, Math.max(0, offset - 50));

        viewport.querySelector('#prm-next').onclick = () =>
            renderPromociones(viewport, offset + 50);

        let busy = false;

        viewport.querySelectorAll('[data-prm-id]').forEach(btn => {

            btn.onclick = async () => {

                if (busy) return;
                if (!guardPerm('promociones:gestionar', 'Actualizar promoción')) return;

                const activa = btn.dataset.active !== '1';

                if (!window.confirm(`¿Deseas ${activa ? 'activar' : 'pausar'} esta promoción?`)) return;

                try {
                    busy = true;
                    btn.disabled = true;

                    await api(`${endpoint}/${encodeURIComponent(btn.dataset.prmId)}`, {
                        method: 'PATCH',
                        body: JSON.stringify({ activa })
                    });

                    ns.toast('Promoción actualizada.');
                    await renderPromociones(viewport, offset);

                } catch (err) {
                    ns.toast(err.message, 'error');
                } finally {
                    busy = false;
                    btn.disabled = false;
                }
            };
        });

        viewport.querySelector('#prm-new-btn')?.addEventListener('click', () => {

            if (!guardPerm('promociones:gestionar', 'Crear promoción')) return;

            ns.openModal('CAMPAÑA COMERCIAL', 'Nueva promoción', `
                <form id="prm-form" class="space-y-3 text-xs">

                    <div id="prm-err" class="hidden text-[#DA291C]" role="alert"></div>

                    <label class="block">Nombre *</label>
                    <input name="nombre" required maxlength="120" class="adm-input">

                    <label class="block">Descripción *</label>
                    <textarea name="descripcion" required maxlength="500"
                        rows="2" class="adm-textarea"></textarea>

                    <label class="block">Condiciones comerciales *</label>
                    <textarea name="condiciones" required maxlength="500"
                        rows="2" class="adm-textarea"></textarea>

                    <div class="grid grid-cols-2 gap-3">
                        <div>
                            <label class="block">Tipo de descuento *</label>
                            <select name="tipo" class="adm-select">
                                <option value="Porcentaje">Porcentaje</option>
                                <option value="Monto RD">Monto RD$</option>
                            </select>
                        </div>
                        <div>
                            <label class="block">Valor *</label>
                            <input name="valor" type="number" min="0.01"
                                step="0.01" max="99.99" required class="adm-input">
                        </div>
                    </div>

                    <div class="grid grid-cols-2 gap-3">
                        <div>
                            <label class="block">Inicio *</label>
                            <input name="inicio" type="date" required class="adm-input">
                        </div>
                        <div>
                            <label class="block">Fin *</label>
                            <input name="fin" type="date" required class="adm-input">
                        </div>
                    </div>

                    <label class="block">Prioridad (0-100) *</label>
                    <input name="prioridad" type="number" min="0" max="100"
                        step="1" value="10" required class="adm-input">

                    <div class="border-t border-[var(--adm-border)] pt-3 space-y-2">
                        <h4 class="font-semibold">Elegibilidad de la promoción</h4>
                        <p class="text-[var(--adm-text-muted)]">
                            Si no seleccionas filtros, la promoción podrá aplicarse a todo el catálogo.
                        </p>

                        ${filters.map(f => `
                            <label class="block">${esc(f.label)}</label>
                            <select name="${f.key}" class="adm-select">
                                <option value="">Sin restricción</option>
                                ${f.items.map(x => `
                                    <option value="${esc(x.id)}">
                                        ${esc(x.nombre)}
                                    </option>
                                `).join('')}
                            </select>
                        `).join('')}
                    </div>

                    <label class="block">Ruta de imagen local (opcional)</label>
                    <input name="imagen" maxlength="400" class="adm-input"
                        placeholder="/assets/images/promocion.png">

                    <div class="flex justify-end gap-2">
                        <button type="button"
                            onclick="window.AuraAdmin.closeModal()"
                            class="adm-btn">Cancelar</button>
                        <button type="submit" class="adm-btn adm-btn-primary">
                            Crear promoción
                        </button>
                    </div>
                </form>
            `);

            const form = document.getElementById('prm-form');

            const type = form.elements.namedItem('tipo');
            const value = form.elements.namedItem('valor');

            type.onchange = () => {
                if (type.value === 'Porcentaje') {
                    value.max = '99.99';
                } else {
                    value.removeAttribute('max');
                }
            };

            form.onsubmit = async e => {

                e.preventDefault();
                if (busy || !form.reportValidity()) return;

                const payload = Object.fromEntries(new FormData(form));

                payload.valor = Number(payload.valor);
                payload.prioridad = Number(payload.prioridad);

                const error = form.querySelector('#prm-err');
                const submit = form.querySelector('[type="submit"]');

                error.classList.add('hidden');

                if (payload.fin < payload.inicio) {
                    error.textContent = 'La fecha de fin no puede ser anterior al inicio.';
                    error.classList.remove('hidden');
                    return;
                }

                const global = filters.every(f => !payload[f.key]);

                if (!window.confirm(global
                    ? 'Esta promoción no tendrá restricciones de catálogo. ¿Confirmas su creación?'
                    : '¿Confirmas la creación de esta promoción?')) return;

                try {
                    busy = true;
                    submit.disabled = true;

                    await api(endpoint, {
                        method: 'POST',
                        body: JSON.stringify(payload)
                    });

                    ns.toast('Promoción creada correctamente.');
                    ns.closeModal();
                    await renderPromociones(viewport);

                } catch (err) {
                    error.textContent = err.message;
                    error.classList.remove('hidden');
                } finally {
                    busy = false;
                    submit.disabled = false;
                }
            };
        });

    } catch (err) {
        viewport.innerHTML = renderErrorState(
            err.message,
            'window.AuraAdmin.reload()'
        );
    }
}


  /* =========================================================================
     9. SERVICIO POSVENTA
     ========================================================================= */
  

async function renderPosventa(viewport, offset = 0) {

    try {

        const aftersales = await api(
            `/api/atencion/posventa?offset=${offset}`
        );

        if (!Array.isArray(aftersales)) {
            throw new Error('Respuesta de posventa inválida.');
        }

        const canWrite = hasPerm('atencion:gestionar');

        const states = [
            'Programado',
            'En servicio',
            'Completado',
            'Cancelado'
        ];

        const closed = state =>
            ['Completado', 'Cancelado'].includes(state);

        viewport.innerHTML = `
            <div data-admin-experience></div>
            <section class="admin-card p-4 sm:p-5 space-y-4">

                <div>
                    <h2 class="font-display font-bold text-2xl uppercase">
                        Servicio Posventa & Mantenimiento
                    </h2>
                    <p class="text-xs text-[var(--adm-text-muted)]">
                        Gestión de solicitudes de mantenimiento, garantía,
                        inspecciones y reparaciones de Mi Aura.
                    </p>
                </div>

                ${aftersales.length ? `
                    <div class="admin-table-wrap">
                        <table class="admin-table">

                            <thead>
                                <tr>
                                    <th>Venta / Cliente</th>
                                    <th>Vehículo</th>
                                    <th>Servicio</th>
                                    <th>Solicitud</th>
                                    <th>Cita</th>
                                    <th>Estado</th>
                                    <th>Acciones</th>
                                </tr>
                            </thead>

                            <tbody>
                                ${aftersales.map(a => `
                                    <tr>
                                        <td class="text-xs">
                                            <strong class="font-mono-tech">
                                                ${esc(a.codigo_venta)}
                                            </strong>
                                            <div>${esc(a.cliente)}</div>
                                        </td>
                                        <td class="text-xs font-semibold">
                                            ${esc(a.vehiculo)}
                                        </td>
                                        <td>${esc(a.tipo)}</td>
                                        <td class="text-xs max-w-xs break-words">
                                            ${esc(a.solicitud)}
                                        </td>
                                        <td class="text-xs">
                                            ${a.cita ? formatDateTime(a.cita) : 'Sin programar'}
                                        </td>
                                        <td>${statusBadge(a.estado)}</td>
                                        <td>
                                            <button
                                                type="button"
                                                data-pos-id="${esc(a.id)}"
                                                class="adm-btn">
                                                ${closed(a.estado) || !canWrite
                                                    ? 'Ver detalle'
                                                    : 'Gestionar'}
                                            </button>
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>

                        </table>
                    </div>
                ` : renderEmptyState(
                    'Sin solicitudes posventa',
                    'Los servicios solicitados desde Mi Aura aparecerán aquí.'
                )}

                <div class="flex justify-between">
                    <button id="pos-prev" class="adm-btn" ${offset === 0 ? 'disabled' : ''}>
                        Anterior
                    </button>
                    <span class="text-xs">Página ${Math.floor(offset / 100) + 1}</span>
                    <button id="pos-next" class="adm-btn" ${aftersales.length < 100 ? 'disabled' : ''}>
                        Siguiente
                    </button>
                </div>

            </section>
        `;

        window.AuraExperience.staff(viewport.querySelector('[data-admin-experience]'),ns,true);
        viewport.querySelector('#pos-prev').onclick = () =>
            renderPosventa(viewport, Math.max(0, offset - 100));

        viewport.querySelector('#pos-next').onclick = () =>
            renderPosventa(viewport, offset + 100);

        viewport.querySelectorAll('[data-pos-id]').forEach(btn => {

            btn.onclick = () => {

                const service = aftersales.find(a =>
                    String(a.id) === btn.dataset.posId
                );

                if (!service) return;

                const editable = canWrite && !closed(service.estado);

                ns.openModal('SERVICIO POSVENTA', service.vehiculo, `

                    <div class="space-y-3 text-xs">

                        <div class="admin-card-subtle p-3 space-y-1">
                            <strong>${esc(service.cliente)}</strong>
                            <div>${esc(service.codigo_venta)}</div>
                            <div>Servicio: ${esc(service.tipo)}</div>
                            <div>Estado: ${esc(service.estado)}</div>
                        </div>

                        <div class="space-y-1">
                            <strong>Solicitud del cliente</strong>
                            <p class="break-words">${esc(service.solicitud)}</p>
                        </div>

                        <div class="space-y-1">
                            <strong>Respuesta anterior</strong>
                            <p>${esc(service.respuesta || 'Sin respuesta registrada.')}</p>
                        </div>

                        ${service.cita ? `
                            <div>
                                Cita: ${formatDateTime(service.cita)}
                            </div>
                        ` : ''}

                        ${editable ? `

                            <form id="pos-form" class="space-y-3">

                                <div id="pos-err" class="hidden text-[#DA291C]" role="alert"></div>

                                <label class="block">Nuevo estado *</label>
                                <select name="estado" required class="adm-select">
                                    <option value="">Seleccionar estado</option>
                                    ${states.map(st => `
                                        <option value="${st}">${st}</option>
                                    `).join('')}
                                </select>

                                <div id="pos-date-box" class="hidden">
                                    <label class="block mb-1">
                                        Fecha y hora de cita (hora dominicana)
                                    </label>
                                    <input name="cita" type="datetime-local"
                                        disabled class="adm-input">
                                </div>

                                <label class="block">Respuesta del servicio *</label>
                                <textarea name="respuesta" required rows="4"
                                    class="adm-textarea"
                                    placeholder="Información del servicio para el cliente"></textarea>

                                <div class="flex justify-end gap-2">
                                    <button type="button"
                                        onclick="window.AuraAdmin.closeModal()"
                                        class="adm-btn">Cancelar</button>

                                    <button type="submit" class="adm-btn adm-btn-primary">
                                        Guardar actualización
                                    </button>
                                </div>

                            </form>

                        ` : `
                            <p class="text-[var(--adm-text-muted)]">
                                ${closed(service.estado)
                                    ? 'Este servicio se encuentra cerrado.'
                                    : 'Consulta de solo lectura.'}
                            </p>
                        `}

                    </div>
                `);

                const form = document.getElementById('pos-form');

                if (!form) return;

                const state = form.elements.namedItem('estado');
                const date = form.elements.namedItem('cita');

                state.onchange = () => {

                    const scheduled = state.value === 'Programado';

                    form.querySelector('#pos-date-box')
                        .classList.toggle('hidden', !scheduled);

                    date.disabled = !scheduled;
                    date.required = scheduled;
                };

                let busy = false;

                form.onsubmit = async e => {

                    e.preventDefault();

                    if (busy || !form.reportValidity()) return;

                    if (!guardPerm('atencion:gestionar', 'Actualizar servicio posventa')) return;

                    const fd = new FormData(form);

                    const payload = {
                        estado: fd.get('estado'),
                        respuesta: String(fd.get('respuesta') || '').trim(),
                        cita: null
                    };

                    const error = form.querySelector('#pos-err');
                    const submit = form.querySelector('[type="submit"]');

                    error.classList.add('hidden');

                    if (!payload.respuesta) {
                        error.textContent = 'Escribe una respuesta para el cliente.';
                        error.classList.remove('hidden');
                        return;
                    }

                    if (payload.estado === 'Programado') {

                        const appointment = new Date(
                            String(fd.get('cita') || '') + ':00-04:00'
                        );

                        if (
                            !Number.isFinite(appointment.getTime())
                            || appointment.getTime() <= Date.now()
                        ) {
                            error.textContent = 'Selecciona una fecha futura válida.';
                            error.classList.remove('hidden');
                            return;
                        }

                        payload.cita = appointment.toISOString();
                    }

                    if (!window.confirm(`¿Confirmas actualizar el servicio a ${payload.estado}?`)) return;

                    try {

                        busy = true;
                        submit.disabled = true;

                        await api(
                            `/api/atencion/clientes/${encodeURIComponent(service.cliente_id)}/servicios/${encodeURIComponent(service.id)}`,
                            {
                                method: 'PATCH',
                                body: JSON.stringify(payload)
                            }
                        );

                        ns.toast('Servicio posventa actualizado.');
                        ns.closeModal();
                        await renderPosventa(viewport, offset);

                    } catch (err) {
                        error.textContent = err.message;
                        error.classList.remove('hidden');
                    } finally {
                        busy = false;
                        submit.disabled = false;
                    }
                };
            };
        });

    } catch (err) {
        viewport.innerHTML = renderErrorState(
            err.message,
            'window.AuraAdmin.reload()'
        );
    }
}


  /* =========================================================================
     10. AURA STUDIO ADMIN (MODELOS, OPCIONES Y REGLAS DE COMPATIBILIDAD)
     ========================================================================= */

  async function renderStudioAdmin(viewport) {
    try {
      const base='/api/configurador/admin';
      const units=await api(base);
      const escapeOption=(value,label) => `<option value="${esc(value)}">${esc(label)}</option>`;
      const priceField=(price='')=>`<label>Precio RD$ (vacío para cotizar)<input name="precio" type="number" min="0" step="0.01" value="${esc(price??'')}" class="adm-input block w-full mt-1"></label>`;
      const modalities=['Instalación en inventario','Sujeta a pedido','Ilustrativa'];
      viewport.innerHTML=`
        <section class="admin-card p-4 sm:p-5 space-y-4">
          <div>
            <h2 class="font-display font-bold text-2xl">Aura Studio</h2>
            <p class="text-xs text-[var(--adm-text-muted)]">Configura unidades del inventario y sus opciones autorizadas.</p>
          </div>
          <div class="flex flex-wrap items-end gap-2">
            <label class="flex-1">Unidad del inventario
              <select id="st-unit" class="adm-select block w-full mt-1">
                <option value="">Seleccionar unidad…</option>
                ${units.map(u=>escapeOption(u.id,u.titulo+' · '+(u.activa?'Activa en Studio':'Inactiva en Studio'))).join('')}
              </select>
            </label>
            <button type="button" id="st-unit-edit" class="adm-btn adm-btn-primary" disabled>Configurar unidad</button>
          </div>
          <div id="st-unit-detail" class="space-y-4" aria-live="polite"></div>
        </section>`;
      const select=viewport.querySelector('#st-unit'),detail=viewport.querySelector('#st-unit-detail');
      const edit=viewport.querySelector('#st-unit-edit');
      let request=0;
      async function draw() {
        const ticket=++request;
        const unit=units.find(u=>u.id===select.value);
        edit.disabled=!unit;
        detail.textContent='';
        if(!unit)return;
        try{
          const data=await api(base+'/unidades/'+encodeURIComponent(unit.id)+'/opciones');
          if(ticket!==request)return;
          const options=data.opciones;
          const rules=[
            ...data.dependencias.map(r=>({...r,tipo:'Requiere'})),
            ...data.incompatibilidades.map(r=>({...r,tipo:'Incompatible con'}))
          ];
          const name=id=>options.find(o=>o.id===id)?.nombre||'Opción inactiva';
          detail.innerHTML=`
            <div class="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--adm-border)] pt-4">
              <h3 class="font-semibold">Opciones y compatibilidad</h3>
              <div class="flex gap-2">
                <button type="button" id="st-options-add" class="adm-btn"${unit.modalidad?'':' disabled'}>Agregar opción</button>
                <button type="button" id="st-rule-add" class="adm-btn"${options.length>=2?'':' disabled'}>Agregar regla</button>
              </div>
            </div>
            ${options.length ? `<div class="admin-table-wrap"><table class="admin-table">
              <thead><tr><th>Opción</th><th>Etapa</th><th>Grupo</th><th>Precio RD$</th><th>Estado</th></tr></thead>
              <tbody>${options.map(o=>`<tr><td>${esc(o.nombre)}</td><td>${esc(o.etapa)}</td><td>${esc(o.grupo)}</td><td class="tabular-nums">${o.precio_rd===null?'Por cotizar':formatRd(o.precio_rd)}</td><td>${o.activa?'Activa':'Inactiva'} <button type="button" class="adm-btn" data-st-option="${esc(o.id)}">Editar precio</button></td></tr>`).join('')}</tbody>
            </table></div>` : '<p class="text-xs">Todavía no hay opciones autorizadas para esta unidad.</p>'}
            ${rules.length ? `<ul class="text-xs space-y-2">${rules.map(r=>`<li>${esc(name(r.primera))} · ${r.tipo} · ${esc(name(r.segunda))}</li>`).join('')}</ul>` : ''}`;
          detail.querySelector('#st-options-add').addEventListener('click',()=>openForm('Agregar opción',`
            <label>Etapa<select name="etapa" class="adm-select block w-full mt-1">${['Exterior','Interior','Tecnología'].map(x=>escapeOption(x,x)).join('')}</select></label>
            <label>Grupo<input name="grupo" maxlength="80" required class="adm-input block w-full mt-1"></label>
            <label>Nombre de la opción<input name="nombre" maxlength="100" required class="adm-input block w-full mt-1"></label>
            ${priceField()}
            <label>Imagen autorizada (ruta local)<input name="imagen" class="adm-input block w-full mt-1"></label>
            <label class="flex gap-2"><input type="checkbox" name="accesorio"${unit.condicion==='Usado'?' checked required':''}> Es un accesorio autorizado</label>
          `,async values=>api(base+'/unidades/'+encodeURIComponent(unit.id)+'/opciones',{method:'POST',body:JSON.stringify({...values,precio:values.precio||null,accesorio:values.accesorio==='on'})})));
          detail.querySelectorAll('[data-st-option]').forEach(button=>button.addEventListener('click',()=>{
            const option=options.find(row=>row.id===button.dataset.stOption);
            openForm('Editar precio de '+option.nombre,priceField(option.precio_rd),({precio})=>
              api(base+'/opciones/'+encodeURIComponent(option.id),{method:'PATCH',body:JSON.stringify({activa:option.activa,precio:precio||null})}));
          }));
          detail.querySelector('#st-rule-add').addEventListener('click',()=>openForm('Agregar regla',`
            <label>Tipo<select name="tipo" class="adm-select block w-full mt-1"><option value="dependencias">Requiere</option><option value="incompatibilidades">Incompatible con</option></select></label>
            ${[['primera','Opción inicial'],['segunda','Opción relacionada']].map(([field,title])=>`<label>${title}<select name="${field}" class="adm-select block w-full mt-1" required>
              <option value="">Seleccionar opción…</option>${options.map(o=>escapeOption(o.id,o.nombre)).join('')}
            </select></label>`).join('')}
          `,async ({tipo,primera,segunda})=>{
            if(primera===segunda)throw new Error('Selecciona dos opciones distintas.');
            return api(base+'/'+tipo,{method:'PUT',body:JSON.stringify({primera,segunda,activa:true})});
          }));
        }catch(error){if(ticket===request)detail.textContent=error.message;}
      }
      function openForm(title,fields,save) {
        ns.openModal('Aura Studio',title,`<form id="st-managed-form" class="grid gap-3 text-xs">
          ${fields}<p role="alert" id="st-managed-error" class="text-[#DA291C]" hidden></p>
          <button type="submit" class="adm-btn adm-btn-primary justify-self-end">Guardar</button>
        </form>`);
        document.getElementById('st-managed-form').addEventListener('submit',async event=>{
          event.preventDefault();
          const form=event.currentTarget, btn=form.querySelector('button'), error=form.querySelector('[role="alert"]');
          btn.disabled=true;error.hidden=true;
          try{
            await save(Object.fromEntries(new FormData(form)));
            ns.closeModal();
            ns.toast('Configuración actualizada.');
            await draw();
          } catch (e){error.textContent=e.message;error.hidden=false;}
          finally{btn.disabled=false;}
        });
      }
      edit.addEventListener('click',()=>{
        const unit=units.find(u=>u.id===select.value);
        if(!unit)return;
        openForm('Configurar unidad',`
          <label>Modalidad<select name="modalidad" class="adm-select block w-full mt-1" required>
            ${modalities.map(value=>`<option${value===unit.modalidad?' selected':''}>${esc(value)}</option>`).join('')}
          </select></label>
          <label>Foto interior autorizada (ruta local)<input name="interior" class="adm-input block w-full mt-1" value="${esc(unit.interior||'')}"></label>
          <label class="flex gap-2"><input type="checkbox" name="activa"${unit.activa?' checked':''}> Habilitar en Aura Studio</label>
        `,async values=>{
          const data={modalidad:values.modalidad,interior:values.interior,activa:values.activa==='on'};
          await api(base+'/unidades/'+encodeURIComponent(unit.id),{method:'PUT',body:JSON.stringify(data)});
          Object.assign(unit,data);
          select.selectedOptions[0].textContent=unit.titulo+' · '+(unit.activa?'Activa en Studio':'Inactiva en Studio');
        });
      });
      select.addEventListener('change',draw);
    } catch (err) {
      viewport.innerHTML=renderErrorState(err.message,'AuraAdmin.reload()');
    }
  }

  /* =========================================================================
     11. SUPERVISIÓN CRM AVANZADA (AUTORIZACIONES, PIPELINE, DEMANDA, CONOCIMIENTO)
     ========================================================================= */


async function renderSupervisionCrm(viewport) {

    const routes = {
        autorizaciones: '/api/autorizaciones',
        transferencias: '/api/admin/transferencias',
        oportunidades: '/api/oportunidades',
        demanda: '/api/lista-espera/demanda',
        conocimiento: '/api/admin/conocimiento',
        asistencia: '/api/admin/asistencia',
        pruebas: '/api/admin/pruebas-manejo'
    };

    const tabs = [
        ['autorizaciones', 'Autorizaciones'],
        ['transferencias', 'Transferencias'],
        ['oportunidades', 'Pipeline comercial'],
        ['demanda', 'Demanda'],
        ['conocimiento', 'Conocimiento'],
        ['operativa', 'Asistencia & Pruebas']
    ];

    const stages = [
        'Identificada',
        'Cliente calificado',
        'Necesidades identificadas',
        'Vehículo seleccionado',
        'Negociación',
        'Propuesta comercial',
        'Decisión pendiente',
        'Ganada',
        'Perdida'
    ];

    let activeTab = 'autorizaciones';
    let offset = 0;
    let testOffset = 0;
    let requestVersion = 0;
    let saving = false;

    const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Santo_Domingo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(new Date());

    let fromDate = today;
    let toDate = today;

    const safe = value => esc(String(value ?? '—'));

    const date = value =>
        value ? formatDateTime(value) : '—';

    const money = value =>
        value == null ? '—' : formatRd(Number(value));

    function requirePermissions(...permissions) {

        if (!permissions.every(p => hasPerm(p))) {
            throw new Error(
                'Permisos insuficientes: ' + permissions.join(', ')
            );
        }
    }

    function array(value) {

        if (!Array.isArray(value)) {
            throw new Error('Respuesta inesperada del servidor.');
        }

        return value;
    }

    function table(headers, rows) {

        if (!rows.length) {
            return renderEmptyState(
                'Sin registros',
                'No existen operaciones para esta consulta.'
            );
        }

        return `
            <div class="admin-table-wrap">
                <table class="admin-table">
                    <thead>
                        <tr>
                            ${headers.map(h =>
                                `<th>${safe(h)}</th>`
                            ).join('')}
                        </tr>
                    </thead>
                    <tbody>
                        ${rows.map(row => `
                            <tr>
                                ${row.map(cell => `
                                    <td class="text-xs">${cell}</td>
                                `).join('')}
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    function button(label, key, action, danger = false) {

        return `
            <button type="button"
                data-crm-id="${safe(key)}"
                data-crm-action="${safe(action)}"
                class="adm-btn ${danger
                    ? 'adm-btn-danger'
                    : 'adm-btn-primary'}">
                ${safe(label)}
            </button>
        `;
    }

    function pagination(next, current = offset, kind = 'main') {

        return `
            <div class="flex items-center justify-between gap-2 mt-3">

                <button type="button"
                    data-crm-page="${kind}"
                    data-direction="-1"
                    class="adm-btn"
                    ${current === 0 ? 'disabled' : ''}>
                    Anterior
                </button>

                <span class="text-xs">
                    Página ${Math.floor(current / 50) + 1}
                </span>

                <button type="button"
                    data-crm-page="${kind}"
                    data-direction="1"
                    class="adm-btn"
                    ${next ? '' : 'disabled'}>
                    Siguiente
                </button>

            </div>
        `;
    }

    // ESTRUCTURA PRINCIPAL

    viewport.innerHTML = `
        <section id="crm-integrated-root"
            class="admin-card p-4 sm:p-5 space-y-4">

            <div class="flex flex-wrap items-center justify-between gap-3">

                <div>
                    <h2 class="font-display font-bold text-2xl uppercase">
                        Supervisión CRM
                    </h2>

                    <p class="text-xs text-[var(--adm-text-muted)]">
                        Gobernanza comercial, autorizaciones,
                        expedientes, demanda y supervisión operativa.
                    </p>
                </div>

                <button id="crm-refresh"
                    type="button" class="adm-btn">
                    Actualizar
                </button>

            </div>

            <div id="crm-tabs" class="flex flex-wrap gap-2"></div>

            <div id="crm-content" class="space-y-4"></div>

        </section>
    `;

    const root = viewport.querySelector('#crm-integrated-root');
    const content = root.querySelector('#crm-content');
    const tabContainer = root.querySelector('#crm-tabs');

    function drawTabs() {

        tabContainer.innerHTML = tabs.map(([key, label]) => `
            <button type="button"
                data-crm-tab="${key}"
                class="adm-btn ${activeTab === key ? 'adm-btn-primary' : ''}">
                ${safe(label)}
            </button>
        `).join('');

        tabContainer.querySelectorAll('[data-crm-tab]').forEach(btn => {

            btn.onclick = () => {

                if (saving) return;

                activeTab = btn.dataset.crmTab;
                offset = 0;
                testOffset = 0;

                load();

            };
        });
    }

    function showError(message) {

        content.innerHTML = `
            <div class="p-4 rounded-lg border border-[#DA291C]/40 space-y-2">

                <strong class="text-[#DA291C]">
                    No se pudo cargar el apartado
                </strong>

                <p class="text-xs">${safe(message)}</p>

                <button type="button"
                    data-crm-retry class="adm-btn">
                    Reintentar
                </button>

            </div>
        `;

        content.querySelector('[data-crm-retry]').onclick = load;
    }

    // 1. AUTORIZACIONES COMERCIALES

    async function getAuthorizations() {

        requirePermissions(
            'autorizaciones:solicitar',
            'autorizaciones:resolver'
        );

        const items = array(await api(routes.autorizaciones));

        const currentUser = window.AuraAuth?.getUser?.();

        return table(
            ['Código', 'Solicitante', 'Operación',
             'Condición comercial', 'Estado', 'Decisión'],

            items.map(a => {

                const state = a.estado_actual || a.estado;

                const editable =
                    ['Pendiente', 'En revisión'].includes(state)
                    && !a.aplicada
                    && currentUser?.id !== a.solicitante_id;

                const original = a.tipo === 'Vigencia'
                    ? `${safe(a.valor_original)} días`
                    : money(a.valor_original);

                const requested = a.tipo === 'Vigencia'
                    ? `${safe(a.valor_solicitado)} días`
                    : money(a.valor_solicitado);

                return [

                    `AC-${safe(a.numero)}`,

                    safe(a.solicitante),

                    safe(a.operacion),

                    `<strong>${safe(a.tipo)}</strong>
                     <div>${original} → ${requested}</div>
                     <div class="text-[var(--adm-text-muted)]">
                        ${safe(a.justificacion)}
                     </div>`,

                    `${statusBadge(state)}
                     ${a.aplicada ? '<div>Aplicada</div>' : ''}`,

                    `<div class="flex flex-wrap gap-1">
                        ${editable
                            ? button('Aprobar', a.id, 'auth-approve')
                            + button('Rechazar', a.id, 'auth-reject', true)
                            : 'Sin decisiones disponibles'}
                     </div>
                     <details class="mt-2">
                        <summary>Historial</summary>
                        ${(a.historial || []).map(h => `
                            <div class="py-1">
                                ${safe(h.estado)} · ${date(h.fecha)}
                                <div>${safe(h.nota)}</div>
                            </div>
                        `).join('') || 'Sin historial'}
                     </details>`

                ];
            })
        ) + `
            <p class="text-xs text-[var(--adm-text-muted)]">
                Se muestran hasta 100 autorizaciones recientes.
            </p>
        `;
    }

    // 2. TRANSFERENCIAS DE EXPEDIENTES

    async function getTransfers() {

        requirePermissions(
            'transferencias:solicitar',
            'transferencias:resolver'
        );

        const data = await api(
            `${routes.transferencias}?offset=${offset}`
        );

        const items = array(data.items);

        return table(
            ['Cliente', 'Asesor origen / destino',
             'Motivo', 'Operaciones', 'Estado', 'Decisión'],

            items.map(t => [

                safe(t.cliente),

                `${safe(t.origen)} → <strong>${safe(t.destino)}</strong>`,

                `${safe(t.motivo)}
                 <div class="text-[var(--adm-text-muted)]">
                    ${safe(t.resumen)}
                 </div>`,

                `<details>
                    <summary>${safe(t.operaciones)} operaciones</summary>
                    ${(t.detalle_operaciones || []).map(o => `
                        <div class="py-1">
                            ${safe(o.tipo)} · ${safe(o.referencia)}
                        </div>
                    `).join('')}
                 </details>`,

                statusBadge(t.estado),

                t.estado === 'Pendiente'
                    ? `<div class="flex flex-wrap gap-1">
                        ${button('Aprobar', t.id, 'transfer-approve')}
                        ${button('Rechazar', t.id, 'transfer-reject', true)}
                       </div>`
                    : `${safe(t.autorizador)}
                       <div>${safe(t.decision)}</div>`

            ])
        ) + pagination(data.next);
    }

    // 3. PIPELINE DE OPORTUNIDADES

    async function getOpportunities() {

        requirePermissions('oportunidades:gestionar');

        const [data, scoring] = await Promise.all([
            api(`${routes.oportunidades}?offset=${offset}`),
            customerCrm.loadLeads().catch(() => null)
        ]);

        const items = array(data.items);
        const leads = new Map((scoring?.items || []).map(lead => [lead.id,lead]));
        const stats = data.indicadores;

        if (!stats) {
            throw new Error('No se recibieron los indicadores del pipeline.');
        }

        const indicators = [
            ['Oportunidades abiertas', stats.abiertas],
            ['Valor activo', money(stats.valor)],
            ['Valor ponderado', money(stats.ponderado)],
            ['Ganadas', stats.ganadas],
            ['Perdidas', stats.perdidas],
            ['Negociaciones', stats.negociaciones]
        ];

        return `

            <div class="grid grid-cols-2 lg:grid-cols-3 gap-3">

                ${indicators.map(([label, value]) => `
                    <div class="admin-card-subtle p-4 space-y-1">
                        <div class="text-xs text-[var(--adm-text-muted)]">
                            ${safe(label)}
                        </div>
                        <div class="font-display font-bold text-xl">
                            ${safe(value)}
                        </div>
                    </div>
                `).join('')}

            </div>

            ${table(
                ['Expediente', 'Cliente / Vehículo', 'Asesor',
                 'Etapa', 'Valor', 'Probabilidad', 'Acciones'],

                items.map(o => [

                    `OP-${safe(o.codigo)}`,

                    `<strong>${safe(o.cliente)}</strong>
                     <div>${safe(o.vehiculo)}</div>
                     ${leads.has(o.cliente_id) ? customerCrm.badge(leads.get(o.cliente_id)) : ''}`,

                    safe(o.asesor),

                    safe(stages[Number(o.etapa) - 1]),

                    money(o.valor_rd),

                    `${safe(o.probabilidad)}%`,

                    button('Ver expediente', o.id, 'op-detail')

                ])
            )}

            ${pagination(data.next)}

        `;
    }

    // 4. DEMANDA INSATISFECHA

    async function getDemand() {

        requirePermissions('espera:gestionar');

        const [summary, details] = await Promise.all([
            api(routes.demanda),
            api(routes.demanda + '/detalle')
        ]);

        const demand = array(summary);
        const dimensions = array(details);

        return `

            <h3 class="font-display font-semibold text-lg">
                Demanda por modelo
            </h3>

            ${table(
                ['Marca / Modelo', 'Condición', 'Solicitudes',
                 'Presupuesto medio'],

                demand.map(d => [
                    safe(d.modelo),
                    safe(d.condicion),
                    safe(d.solicitudes),
                    money(d.presupuesto_medio)
                ])
            )}

            <h3 class="font-display font-semibold text-lg mt-4">
                Análisis de demanda insatisfecha
            </h3>

            ${table(
                ['Dimensión', 'Descripción', 'Registros'],

                dimensions.map(d => [
                    safe(d.tipo),
                    safe(d.item),
                    safe(d.total)
                ])
            )}

        `;
    }

    // 5. BASE DE CONOCIMIENTO

    let categories = [];

    async function getKnowledge() {

        requirePermissions('conocimiento:leer');

        const data = await api(
            `${routes.conocimiento}?offset=${offset}`
        );

        const items = array(data.items);

        categories = array(data.categorias);

        return `

            <div class="flex justify-end">

                ${hasPerm('conocimiento:publicar')
                    ? button('+ Nuevo artículo', '', 'knowledge-new')
                    : ''}

            </div>

            ${table(
                ['Título', 'Categoría', 'Versión', 'Estado', 'Acciones'],

                items.map(k => [

                    safe(k.titulo),

                    safe(k.categoria),

                    `v${safe(k.version)}`,

                    statusBadge(k.estado),

                    `<div class="flex flex-wrap gap-1">

                        ${button('Ver artículo', k.id, 'knowledge-view')}

                        ${hasPerm('conocimiento:publicar')
                            ? k.estado === 'Publicado'
                                ? button(
                                    'Desactivar',
                                    k.id,
                                    'knowledge-disable',
                                    true
                                )
                                : button(
                                    'Publicar',
                                    k.id,
                                    'knowledge-publish'
                                )
                            : ''}

                     </div>`

                ])
            )}

            ${pagination(data.next)}

        `;
    }

    // 6. ASISTENCIA Y PRUEBAS DE MANEJO

    async function getOperations() {

        requirePermissions(
            'recepcion:gestionar',
            'pruebas-manejo:gestionar'
        );

        const [attendance, tests] = await Promise.all([

            api(
                `${routes.asistencia}?offset=${offset}`
                + `&desde=${encodeURIComponent(fromDate)}`
                + `&hasta=${encodeURIComponent(toDate)}`
            ),

            api(`${routes.pruebas}?offset=${testOffset}`)

        ]);

        const records = array(attendance.items);
        const testRows = array(tests.items);

        return `

            <h3 class="font-display font-semibold text-lg">
                Recepción y asistencia
            </h3>

            <form id="crm-attendance-filter"
                class="flex flex-wrap items-end gap-3">

                <div>
                    <label class="block text-xs">Desde</label>
                    <input name="desde" type="date"
                        required value="${safe(fromDate)}"
                        class="adm-input">
                </div>

                <div>
                    <label class="block text-xs">Hasta</label>
                    <input name="hasta" type="date"
                        required value="${safe(toDate)}"
                        class="adm-input">
                </div>

                <button type="submit" class="adm-btn">
                    Consultar
                </button>

            </form>

            ${table(
                ['Cliente', 'Vehículo', 'Sede', 'Fecha',
                 'Estado', 'Espera'],

                records.map(r => [
                    safe(r.cliente),
                    safe(r.vehiculo),
                    safe(r.sede),
                    date(r.fecha),
                    statusBadge(r.estado),
                    r.espera == null
                        ? '—'
                        : `${safe(r.espera)} min`
                ])
            )}

            ${pagination(attendance.next)}

            <h3 class="font-display font-semibold text-lg mt-5">
                Supervisión de pruebas de manejo
            </h3>

            ${table(
                ['Cliente', 'Vehículo', 'Asesor',
                 'Salida', 'Regreso', 'Kilometraje', 'Estado'],

                testRows.map(t => [
                    safe(t.cliente),
                    safe(t.vehiculo),
                    safe(t.asesor),
                    date(t.salida),
                    date(t.regreso),
                    `${safe(t.km_inicial)} → ${safe(t.km_final)}`,
                    statusBadge(
                        t.regreso ? 'Finalizada' : 'En curso'
                    )
                ])
            )}

            ${pagination(tests.next, testOffset, 'tests')}

        `;
    }

    // FORMULARIO PARA DECISIONES ADMINISTRATIVAS

    function openDecision(key, action) {

        const authorization = action.startsWith('auth-');

        const approve = action.endsWith('approve');

        const state = approve ? 'Aprobada' : 'Rechazada';

        const permission = authorization
            ? 'autorizaciones:resolver'
            : 'transferencias:resolver';

        if (!guardPerm(permission, 'Resolver solicitud')) return;

        const endpoint = authorization
            ? routes.autorizaciones
            : routes.transferencias;

        ns.openModal(
            authorization
                ? 'AUTORIZACIÓN COMERCIAL'
                : 'TRANSFERENCIA DE EXPEDIENTE',

            approve
                ? 'Confirmar aprobación'
                : 'Confirmar rechazo',

            `
                <form id="crm-decision-form" class="space-y-3 text-xs">

                    <p>
                        La solicitud se marcará como ${safe(state)}.
                    </p>

                    <div id="crm-decision-error"
                        class="hidden text-[#DA291C]"></div>

                    <label class="block">Motivo de la decisión *</label>

                    <textarea name="note" required maxlength="500"
                        rows="4" class="adm-textarea"></textarea>

                    <div class="flex justify-end gap-2">

                        <button type="button"
                            onclick="window.AuraAdmin.closeModal()"
                            class="adm-btn">
                            Cancelar
                        </button>

                        <button type="submit"
                            class="adm-btn ${approve
                                ? 'adm-btn-primary'
                                : 'adm-btn-danger'}">
                            Confirmar decisión
                        </button>

                    </div>

                </form>
            `
        );

        const form = document.getElementById('crm-decision-form');

        form.onsubmit = async e => {

            e.preventDefault();

            if (saving || !form.reportValidity()) return;

            const note = String(
                new FormData(form).get('note') || ''
            ).trim();

            if (!note) return;

            const payload = authorization
                ? { estado: state, nota: note }
                : { estado: state, decision: note };

            const error = form.querySelector('#crm-decision-error');
            const submit = form.querySelector('[type="submit"]');

            error.classList.add('hidden');

            try {

                saving = true;
                submit.disabled = true;

                await api(
                    `${endpoint}/${encodeURIComponent(key)}`,
                    {
                        method: 'PATCH',
                        body: JSON.stringify(payload)
                    }
                );

                ns.toast('Solicitud resuelta correctamente.');

                if (form.isConnected) ns.closeModal();

                await load();

            } catch (err) {

                error.textContent = err.message;
                error.classList.remove('hidden');

            } finally {

                saving = false;
                submit.disabled = false;

            }
        };
    }

    // DETALLE DE OPORTUNIDAD

    async function openOpportunity(key) {

        const o = await api(
            `${routes.oportunidades}/${encodeURIComponent(key)}`
        );

        if (!root.isConnected) return;

        ns.openModal(
            'EXPEDIENTE COMERCIAL',
            `OP-${o.codigo}`,
            `
                <div class="space-y-3 text-xs">

                    <div class="admin-card-subtle p-3 space-y-2">
                        <div>Etapa: ${safe(stages[Number(o.etapa) - 1])}</div>
                        <div>Probabilidad: ${safe(o.probabilidad)}%</div>
                        <div>Prioridad: ${safe(o.prioridad)}</div>
                        <div>Valor: ${money(o.valor_rd)}</div>
                        <div>Presupuesto: ${money(o.presupuesto_rd)}</div>
                    </div>

                    <div data-opp-lead></div>
                    ${hasPerm('clients:read') && o.cliente_id ? '<button class="adm-btn" type="button" data-opp-customer-dossier>Ver expediente del cliente</button>' : ''}

                    <strong>Próxima acción</strong>

                    <p>${safe(o.siguiente_accion)}</p>

                    <strong>Observaciones</strong>

                    <p>${safe(o.observaciones)}</p>

                    <strong>Historial comercial</strong>

                    ${(o.historial || []).map(h => `
                        <div class="admin-card-subtle p-3">
                            <strong>
                                ${safe(stages[Number(h.etapa_nueva) - 1])}
                            </strong>
                            <div>${safe(h.autor)} · ${date(h.fecha)}</div>
                            ${h.motivo ? `<div>${safe(h.motivo)}</div>` : ''}
                        </div>
                    `).join('') || '<p>Sin historial adicional.</p>'}

                </div>
            `
        );
        void customerCrm.loadLead(document.querySelector('#admin-modal-body [data-opp-lead]'),o.cliente_id);
        document.querySelector('#admin-modal-body [data-opp-customer-dossier]')?.addEventListener('click',() => {
            customerCrm.openDossier(o.cliente_id,o.cliente);
        });
    }

    // CREAR ARTÍCULO

    function openKnowledgeForm() {

        if (!guardPerm(
            'conocimiento:publicar',
            'Crear artículo'
        )) return;

        if (!categories.length) {

            ns.toast('No hay categorías disponibles.', 'error');

            return;
        }

        ns.openModal('BASE DE CONOCIMIENTO', 'Nuevo artículo', `

            <form id="crm-knowledge-form" class="space-y-3 text-xs">

                <div id="crm-knowledge-error"
                    class="hidden text-[#DA291C]"></div>

                <label class="block">Categoría *</label>

                <select name="categoria_id" required class="adm-select">
                    ${categories.map(c => `
                        <option value="${safe(c.id)}">
                            ${safe(c.nombre)}
                        </option>
                    `).join('')}
                </select>

                <label class="block">Título *</label>

                <input name="titulo" required maxlength="150"
                    class="adm-input">

                <label class="block">Contenido *</label>

                <textarea name="cuerpo" required maxlength="20000"
                    rows="7" class="adm-textarea"></textarea>

                <label class="block">Etiquetas (separadas por comas)</label>

                <input name="tags" class="adm-input">

                <label class="block">Fuente o referencia</label>

                <input name="fuente" maxlength="500"
                    class="adm-input">

                <p class="text-[var(--adm-text-muted)]">
                    El artículo se guardará primero como borrador.
                </p>

                <div class="flex justify-end gap-2">

                    <button type="button"
                        onclick="window.AuraAdmin.closeModal()"
                        class="adm-btn">
                        Cancelar
                    </button>

                    <button type="submit"
                        class="adm-btn adm-btn-primary">
                        Guardar borrador
                    </button>

                </div>

            </form>
        `);

        const form = document.getElementById('crm-knowledge-form');

        form.onsubmit = async e => {

            e.preventDefault();

            if (saving || !form.reportValidity()) return;

            const fd = new FormData(form);

            const payload = {
                categoria_id: Number(fd.get('categoria_id')),
                titulo: String(fd.get('titulo') || '').trim(),
                cuerpo: String(fd.get('cuerpo') || '').trim(),
                fuente: String(fd.get('fuente') || '').trim(),
                etiquetas: String(fd.get('tags') || '')
                    .split(',')
                    .map(t => t.trim())
                    .filter(Boolean)
            };

            const error = form.querySelector('#crm-knowledge-error');
            const submit = form.querySelector('[type="submit"]');

            error.classList.add('hidden');

            if (
                !payload.titulo
                || !payload.cuerpo
                || payload.etiquetas.length > 12
                || payload.etiquetas.some(t => t.length > 35)
            ) {

                error.textContent =
                    'Completa los campos y verifica las etiquetas.';

                error.classList.remove('hidden');

                return;
            }

            try {

                saving = true;
                submit.disabled = true;

                await api(routes.conocimiento, {
                    method: 'POST',
                    body: JSON.stringify(payload)
                });

                ns.toast('Artículo guardado como borrador.');

                if (form.isConnected) ns.closeModal();

                offset = 0;

                await load();

            } catch (err) {

                error.textContent = err.message;
                error.classList.remove('hidden');

            } finally {

                saving = false;
                submit.disabled = false;

            }
        };
    }

    // CONSULTAR ARTÍCULO E HISTORIAL DE VERSIONES

    async function openKnowledge(key) {

        const article = await api(
            `${routes.conocimiento}/${encodeURIComponent(key)}`
        );

        if (!root.isConnected) return;

        ns.openModal(
            'BASE DE CONOCIMIENTO',
            article.titulo,
            `
                <div class="space-y-3 text-xs">

                    <div>
                        Versión ${safe(article.version)}
                        · ${safe(article.estado)}
                    </div>

                    <div class="whitespace-pre-wrap break-words">
                        ${safe(article.cuerpo)}
                    </div>

                    <p>Fuente: ${safe(article.fuente)}</p>

                    <strong>Historial de versiones</strong>

                    ${(article.versiones || []).map(v => `
                        <div class="admin-card-subtle p-3">
                            v${safe(v.version)}
                            · ${safe(v.autor)}
                            · ${date(v.fecha)}
                        </div>
                    `).join('')}

                </div>
            `
        );
    }

    // CAMBIAR ESTADO EDITORIAL

    async function changeKnowledgeState(key, publish) {

        if (saving) return;

        if (!guardPerm(
            'conocimiento:publicar',
            'Actualizar estado editorial'
        )) return;

        const estado = publish ? 'Publicado' : 'Desactivado';

        if (!window.confirm(
            `¿Confirmas cambiar el artículo a ${estado}?`
        )) return;

        try {

            saving = true;

            await api(
                `${routes.conocimiento}/${encodeURIComponent(key)}`,
                {
                    method: 'PATCH',
                    body: JSON.stringify({ estado })
                }
            );

            ns.toast('Estado editorial actualizado.');

            await load();

        } finally {

            saving = false;

        }
    }

    // EVENTOS DE LOS APARTADOS

    function bindActions() {

        content.querySelectorAll('[data-crm-action]').forEach(btn => {

            btn.onclick = async () => {

                if (saving) return;

                const key = btn.dataset.crmId;
                const action = btn.dataset.crmAction;

                try {

                    if (
                        action.startsWith('auth-')
                        || action.startsWith('transfer-')
                    ) {

                        openDecision(key, action);

                    } else if (action === 'op-detail') {

                        await openOpportunity(key);

                    } else if (action === 'knowledge-new') {

                        openKnowledgeForm();

                    } else if (action === 'knowledge-view') {

                        await openKnowledge(key);

                    } else if (action === 'knowledge-publish') {

                        await changeKnowledgeState(key, true);

                    } else if (action === 'knowledge-disable') {

                        await changeKnowledgeState(key, false);

                    }

                } catch (err) {

                    ns.toast(err.message, 'error');

                }
            };
        });

        content.querySelectorAll('[data-crm-page]').forEach(btn => {

            btn.onclick = () => {

                if (saving) return;

                const step = Number(btn.dataset.direction) * 50;

                if (btn.dataset.crmPage === 'tests') {

                    testOffset = Math.max(0, testOffset + step);

                } else {

                    offset = Math.max(0, offset + step);

                }

                load();
            };
        });

        const filter = content.querySelector('#crm-attendance-filter');

        if (filter) {

            filter.onsubmit = e => {

                e.preventDefault();

                if (saving) return;

                const fd = new FormData(filter);

                fromDate = String(fd.get('desde'));
                toDate = String(fd.get('hasta'));

                if (
                    toDate < fromDate
                    || Date.parse(toDate) - Date.parse(fromDate)
                        > 31 * 86400000
                ) {

                    ns.toast(
                        'Selecciona un periodo válido de hasta 31 días.',
                        'error'
                    );

                    return;
                }

                offset = 0;

                load();
            };
        }
    }

    // CARGAR ÚNICAMENTE EL APARTADO SELECCIONADO

    async function load() {

        if (!root.isConnected) return;

        const version = ++requestVersion;

        drawTabs();

        content.innerHTML = `
            <p class="text-xs text-[var(--adm-text-muted)]">
                Consultando registros de PostgreSQL...
            </p>
        `;

        const loaders = {
            autorizaciones: getAuthorizations,
            transferencias: getTransfers,
            oportunidades: getOpportunities,
            demanda: getDemand,
            conocimiento: getKnowledge,
            operativa: getOperations
        };

        try {

            const html = await loaders[activeTab]();

            if (
                version !== requestVersion
                || !root.isConnected
            ) return;

            content.innerHTML = html;

            bindActions();

        } catch (err) {

            if (
                version === requestVersion
                && root.isConnected
            ) {

                showError(err.message);

            }
        }
    }

    root.querySelector('#crm-refresh').onclick = () => {

        if (!saving) load();

    };

    ns.crmOpenRecord = async (kind, key) => {
        if (!root.isConnected) return;
        const selected = {
            opportunity:'oportunidades', opportunity_change:'oportunidades',
            test_drive:'operativa', waitlist:'demanda'
        }[kind];
        if (selected && activeTab !== selected) {
            activeTab = selected;
            offset = 0;
            testOffset = 0;
            await load();
        }
        if (selected === 'oportunidades') await openOpportunity(key);
    };

    await load();

}

  ns.modules = ns.modules || {};
  ns.modules.proveedores = renderProveedores;
  ns.modules.compras = renderCompras;
  ns.modules.gastos = renderGastosRentabilidad;
  ns.modules.comisiones = renderComisiones;
  ns.modules.traslados = renderTraslados;
  ns.modules.entregas = renderEntregas;
  ns.modules.tradein = renderTradeIn;
  ns.modules.promociones = renderPromociones;
  ns.modules.posventa = renderPosventa;
  ns.modules.studioAdmin = renderStudioAdmin;
  ns.modules.supervisionCrm = renderSupervisionCrm;
})(window.AuraAdmin);
