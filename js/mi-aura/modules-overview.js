/**
 * MI AURA — MÓDULOS: RESUMEN, MI GARAJE, FAVORITOS/ALERTAS Y STUDIO
 */
(function () {
  const { esc, formatRd, formatDate, formatDateTime, showToast, apiFetch, modules } = window.MiAuraAPI;

  modules.overview = async function renderOverview(root) {
    const [data,{concierge}] = await Promise.all([apiFetch('/api/mi-aura/overview'),apiFetch('/api/mi-aura/asesor')]);
    const k = data.kpis || {};
    const appts = data.upcomingAppointments || [];
    const alerts = data.recentAlerts || [];

    root.innerHTML = `
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div class="miaura-card rounded-2xl p-5">
          <span class="text-[11px] font-mono-tech uppercase" style="color: var(--ma-ink-muted);">Mi Garaje</span>
          <strong class="block font-display font-bold text-3xl mt-1 miaura-num">${k.garageCount || 0}</strong>
          <span class="text-xs" style="color: var(--ma-ink-sec);">Unidades y reservas activas</span>
        </div>
        <div class="miaura-card rounded-2xl p-5">
          <span class="text-[11px] font-mono-tech uppercase" style="color: var(--ma-ink-muted);">Favoritos</span>
          <strong class="block font-display font-bold text-3xl mt-1 miaura-num">${k.favoritesCount || 0}</strong>
          <span class="text-xs" style="color: var(--ma-ink-sec);">Guardados en catálogo</span>
        </div>
        <div class="miaura-card rounded-2xl p-5">
          <span class="text-[11px] font-mono-tech uppercase" style="color: var(--ma-ink-muted);">Citas Activas</span>
          <strong class="block font-display font-bold text-3xl mt-1 miaura-num">${k.upcomingAppointmentsCount || 0}</strong>
          <span class="text-xs" style="color: var(--ma-ink-sec);">Agenda Atelier</span>
        </div>
        <div class="miaura-card rounded-2xl p-5">
          <span class="text-[11px] font-mono-tech uppercase" style="color: var(--ma-ink-muted);">Alertas / Mensajes</span>
          <strong class="block font-display font-bold text-3xl mt-1 miaura-num text-[#FFC000]">${(k.unreadAlertsCount || 0) + (k.unreadMessagesCount || 0)}</strong>
          <span class="text-xs" style="color: var(--ma-ink-sec);">${k.quotesCount || 0} cotizaciones · ${k.savedConfigsCount || 0} Studio</span>
        </div>
      </div>

      <section class="miaura-card rounded-2xl p-6 space-y-3">
        <h2 class="font-display font-bold text-xl uppercase">Asesor Concierge</h2>
        ${concierge ? window.AuraReservationAdvisor.render(concierge) : '<p class="text-xs">Tu asesor aparecerá aquí cuando el atelier te asigne uno.</p>'}
      </section>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section class="miaura-card rounded-2xl p-6 space-y-4">
          <div class="flex items-center justify-between">
            <h2 class="font-display font-bold text-xl uppercase">Próximas Citas</h2>
            <button type="button" data-go-tab="citas" class="text-xs font-mono-tech text-[#DA291C] hover:underline">Ver agenda →</button>
          </div>
          ${appts.length ? `
            <div class="space-y-3">
              ${appts.map((a) => `
                <div class="miaura-subcard rounded-xl p-4 flex items-center justify-between gap-3">
                  <div class="min-w-0">
                    <div class="font-semibold text-sm truncate">${esc(a.vehicleTitle)}</div>
                    <div class="text-xs mt-0.5" style="color: var(--ma-ink-muted);">${esc(a.type)} · ${esc(a.showroom)}</div>
                  </div>
                  <div class="text-right shrink-0">
                    <div class="text-xs font-mono-tech">${esc(formatDateTime(a.scheduledAt))}</div>
                    <div class="text-[11px] text-[#28CD41] mt-0.5">${esc(a.status)}</div>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : `
            <div class="miaura-subcard rounded-xl p-5 text-xs" style="color: var(--ma-ink-muted);">
              No tienes citas próximas agendadas. Programa una prueba de manejo o visita privada desde "Mis Citas & Agenda".
            </div>
          `}
        </section>

        <section class="miaura-card rounded-2xl p-6 space-y-4">
          <div class="flex items-center justify-between">
            <h2 class="font-display font-bold text-xl uppercase">Alertas de Precio e Inventario</h2>
            <button type="button" data-go-tab="favoritos" class="text-xs font-mono-tech text-[#DA291C] hover:underline">Gestionar →</button>
          </div>
          ${alerts.length ? `
            <div class="space-y-3">
              ${alerts.map((al) => `
                <div class="miaura-subcard rounded-xl p-4 flex items-start justify-between gap-3">
                  <div>
                    <div class="font-semibold text-xs">${esc(al.title || al.type)}</div>
                    <p class="text-xs mt-1" style="color: var(--ma-ink-sec);">${esc(al.message)}</p>
                    ${al.href?`<a class="text-xs underline" href="${esc(al.href)}">Ir a la sección</a>`:''}
                  </div>
                  <span class="text-[10px] font-mono-tech shrink-0" style="color: var(--ma-ink-muted);">${esc(formatDate(al.createdAt))}</span>
                </div>
              `).join('')}
            </div>
          ` : `
            <div class="miaura-subcard rounded-xl p-5 text-xs" style="color: var(--ma-ink-muted);">
              Sin alertas nuevas. Guarda favoritos o suscríbete a tus marcas predilectas para recibir notificaciones automáticas al bajar de precio.
            </div>
          `}
        </section>
      </div>
    `;

    root.querySelectorAll('[data-go-tab]').forEach((btn) => {
      btn.onclick = () => window.MiAuraApp?.navigate(btn.getAttribute('data-go-tab'));
    });
  };

  modules.garage = async function renderGarage(root) {
    const data = await apiFetch('/api/mi-aura/garage');
    const items = data.garage || [];

    root.innerHTML = `
      <section class="miaura-card rounded-2xl p-6 space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-display font-bold text-2xl uppercase">Mi Garaje Privado</h2>
            <p class="text-xs" style="color: var(--ma-ink-sec);">Unidades adquiridas y reservas activas registradas bajo tu titularidad.</p>
          </div>
          <a href="/pages/vehiculos.html" class="btn-rosso px-4 py-2 rounded-xl text-xs font-mono-tech uppercase font-semibold">Explorar Inventario</a>
        </div>

        ${items.length ? `
          <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
            ${items.map((item) => `
              <article class="miaura-subcard rounded-2xl overflow-hidden flex flex-col">
                <div class="aspect-[16/9] bg-black/50 relative">
                  <img src="${esc(item.image)}" alt="${esc(item.title)}" class="w-full h-full object-cover">
                </div>
                <div class="p-5 space-y-3 flex-1 flex flex-col justify-between">
                  <div>
                    <div class="flex items-center justify-between gap-2 text-[11px] font-mono-tech" style="color: var(--ma-ink-muted);">
                      <span>${esc(item.relationLabel)} · ${esc(item.code)}</span>
                      ${item.sedeCode?`<a class="underline" href="/pages/contacto.html?atelier=${encodeURIComponent(item.sedeCode)}#atelier-heading">${esc(item.location)}</a>`:`<span>${esc(item.location)}</span>`}
                    </div>
                    <h3 class="font-display font-bold text-xl mt-1">${esc(item.title)}</h3>
                    <div class="text-sm font-mono-tech font-semibold text-[#DA291C] mt-1 miaura-num">${formatRd(item.priceRd)}</div>
                  </div>
                  <div class="pt-3 border-t text-xs flex flex-wrap items-center justify-between gap-2" style="border-color: var(--ma-border); color: var(--ma-ink-sec);">
                    
<span>
    ${item.relationType === 'RESERVADO'
        ? `Expira: ${formatDate(item.expiresAt || item.date)}`
        : `Entrega: <strong style="color:${
            item.deliveryStatus === 'Entregado'
                ? '#22C55E'
                : '#EAB308'
        };">${esc(
            item.deliveryStatus || 'Pendiente de gestión'
        )}</strong>`
    }
</span>

                    ${item.depositAmount ? `<span class="font-mono-tech miaura-num">Abono: ${formatRd(item.depositAmount)}</span>` : ''}
                  </div>
                </div>
              </article>
            `).join('')}
          </div>
        ` : `
          <div class="miaura-subcard rounded-xl p-8 text-center space-y-3">
            <p class="text-sm font-semibold">Tu garaje aún está vacío</p>
            <p class="text-xs max-w-md mx-auto" style="color: var(--ma-ink-muted);">Cuando reserves o adquieras una unidad en Aura Motors, aparecerá aquí con su expediente, estado de entrega y acceso directo a posventa.</p>
          </div>
        `}
      </section>
    `;
  };

  modules.favoritos = async function renderFavoritos(root) {
    const [favData, subData, notifData] = await Promise.all([
      apiFetch('/api/mi-aura/favoritos'),
      apiFetch('/api/mi-aura/suscripciones-marcas'),
      apiFetch('/api/mi-aura/notificaciones')
    ]);

    const favs = favData.favorites || [];
    const subs = subData.subscriptions || [];
    const brands = subData.availableBrands || [];
    const alerts = notifData.alerts || [];

    root.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section class="lg:col-span-7 miaura-card rounded-2xl p-6 space-y-4">
          <div class="flex items-center justify-between">
            <h2 class="font-display font-bold text-2xl uppercase">Vehículos Favoritos (${favs.length})</h2>
            <a href="/pages/vehiculos.html" class="text-xs font-mono-tech text-[#DA291C] hover:underline">Ver catálogo →</a>
          </div>
          ${favs.length ? `
            <div class="space-y-3">
              ${favs.map(({ vehicle: v }) => `
                <div class="miaura-subcard rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div class="flex items-center gap-3.5 min-w-0">
                    <img src="${esc(v.image)}" alt="${esc(v.title)}" class="w-20 h-14 object-cover rounded-lg border shrink-0" style="border-color: var(--ma-border);">
                    <div class="min-w-0">
                      <div class="font-semibold text-sm truncate">${esc(v.title)}</div>
                      <div class="text-xs font-mono-tech text-[#DA291C] miaura-num mt-0.5">${formatRd(v.priceNumeric)}</div>
                      <div class="text-[11px]" style="color: var(--ma-ink-muted);">${esc(v.location)} · ${esc(v.status)}</div>
                    </div>
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    <a href="/pages/vehiculos.html?vehiculo=${encodeURIComponent(v.sku || v.id)}" class="px-3 py-1.5 rounded-lg border text-xs font-mono-tech" style="border-color: var(--ma-border);">Ver ficha</a>
                    <button type="button" data-remove-fav="${esc(v.id)}" class="px-3 py-1.5 rounded-lg border border-[#DA291C]/40 text-[#DA291C] text-xs font-mono-tech">Quitar</button>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : `
            <div class="miaura-subcard rounded-xl p-6 text-xs" style="color: var(--ma-ink-muted);">
              No tienes favoritos guardados todavía. Pulsa el ícono de corazón en cualquier vehículo del catálogo para monitorear su disponibilidad y bajadas de precio.
            </div>
          `}
        </section>

        <section class="lg:col-span-5 space-y-6">
          <div class="miaura-card rounded-2xl p-6 space-y-4">
            <h3 class="font-display font-bold text-xl uppercase">Suscripciones de Marca</h3>
            <form id="ma-sub-form" class="space-y-3 text-xs font-mono-tech">
              <div>
                <label class="block mb-1" style="color: var(--ma-ink-muted);">Marca</label>
                <select id="ma-sub-brand" aria-label="Marca para recibir alertas" class="miaura-input" required>
                  ${brands.map((b) => `<option value="${esc(b)}">${esc(b)}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="block mb-1" style="color: var(--ma-ink-muted);">Presupuesto máximo RD$ (opcional)</label>
                <input id="ma-sub-budget" type="number" min="0" step="50000" placeholder="Ej: 6500000" class="miaura-input">
              </div>
              <button type="submit" class="w-full btn-rosso py-2.5 rounded-xl font-semibold uppercase">Activar Alerta de Marca</button>
            </form>

            ${subs.length ? `
              <div class="space-y-2 pt-2 border-t" style="border-color: var(--ma-border);">
                ${subs.map((s) => `
                  <div class="miaura-subcard rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <strong>${esc(s.brand)}</strong>
                      <span class="block text-[11px]" style="color: var(--ma-ink-muted);">${s.maxBudgetRd ? `Hasta ${formatRd(s.maxBudgetRd)}` : 'Cualquier presupuesto'}</span>
                    </div>
                    <button type="button" data-del-sub="${esc(s.id)}" class="text-[#DA291C] text-[11px] font-mono-tech">Eliminar</button>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>

          <div class="miaura-card rounded-2xl p-6 space-y-3">
            <h3 class="font-display font-bold text-xl uppercase">Bandeja de Alertas (${alerts.length})</h3>
            ${alerts.length ? alerts.map((al) => `
              <div class="miaura-subcard rounded-xl p-3.5 space-y-1.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                  <strong>${esc(al.title || 'Alerta')}</strong>
                  ${!al.read ? `<button type="button" data-read-alert="${esc(al.id)}" class="text-[10px] font-mono-tech text-[#FFC000] underline">Marcar leída</button>` : `<span class="text-[10px]" style="color:var(--ma-ink-muted);">Leída</span>`}
                </div>
                <p style="color: var(--ma-ink-sec);">${esc(al.message)}</p>
                ${al.href?`<a class="underline" href="${esc(al.href)}">Ir a la sección</a>`:''}
              </div>
            `).join('') : '<p class="text-xs" style="color: var(--ma-ink-muted);">No hay notificaciones registradas.</p>'}
          </div>
        </section>
      </div>
    `;

    root.querySelectorAll('[data-remove-fav]').forEach((btn) => {
      btn.onclick = async () => {
        await apiFetch(`/api/mi-aura/favoritos/${encodeURIComponent(btn.getAttribute('data-remove-fav'))}`, { method: 'DELETE' });
        showToast('Vehículo retirado de tus favoritos.');
        renderFavoritos(root);
      };
    });

    root.querySelector('#ma-sub-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const brand = document.getElementById('ma-sub-brand')?.value;
      const budget = document.getElementById('ma-sub-budget')?.value;
      await apiFetch('/api/mi-aura/suscripciones-marcas', {
        method: 'PUT',
        body: JSON.stringify({ brand, maxBudgetRd: budget ? Number(budget) : null })
      });
      showToast(`Suscripción activada para ${brand}.`);
      renderFavoritos(root);
    });

    root.querySelectorAll('[data-del-sub]').forEach((btn) => {
      btn.onclick = async () => {
        await apiFetch(`/api/mi-aura/suscripciones-marcas/${encodeURIComponent(btn.getAttribute('data-del-sub'))}`, { method: 'DELETE' });
        showToast('Suscripción eliminada.');
        renderFavoritos(root);
      };
    });

    root.querySelectorAll('[data-read-alert]').forEach((btn) => {
      btn.onclick = async () => {
        await apiFetch(`/api/mi-aura/notificaciones/${encodeURIComponent(btn.getAttribute('data-read-alert'))}/read`, { method: 'PATCH' });
        renderFavoritos(root);
      };
    });
  };

  modules.studio = async function renderStudioConfigs(root) {
    const data = await apiFetch('/api/mi-aura/configuraciones');
    const configs = data.configurations || [];

    root.innerHTML = `
      <section class="miaura-card rounded-2xl p-6 space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-display font-bold text-2xl uppercase">Mis Configuraciones Aura Studio</h2>
            <p class="text-xs" style="color: var(--ma-ink-sec);">Especificaciones personalizadas guardadas y enlaces compartibles.</p>
          </div>
          <a href="/pages/studio.html" class="btn-rosso px-4 py-2 rounded-xl text-xs font-mono-tech uppercase font-semibold">Nueva Configuración</a>
        </div>

        ${configs.length ? `
          <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
            ${configs.map((c) => `
              <article class="miaura-subcard rounded-2xl p-5 space-y-3">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <div class="text-[11px] font-mono-tech" style="color: var(--ma-ink-muted);">${esc(c.code)} · ${esc(c.status)}</div>
                    <h3 class="font-display font-bold text-xl mt-0.5">${esc(c.modelName)}</h3>
                  </div>
                  <strong class="font-display text-lg text-[#DA291C] miaura-num">${formatRd(c.totalPriceRd)}</strong>
                </div>
                <div class="text-xs space-y-1" style="color: var(--ma-ink-sec);">
                  ${c.requiresQuote ? '<div>Subtotal conocido, con opciones por cotizar.</div>' : ''}
                  ${(c.selectedOptions || []).map((o) => `<div>• ${esc(o.name)} (${o.priceRd === null ? 'Por cotizar' : o.priceRd === 0 ? 'Incluido' : `+ ${formatRd(o.priceRd)}`})</div>`).join('')}
                </div>
                <div class="pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tech" style="border-color: var(--ma-border);">
                  <a href="/pages/studio.html?configuration=${encodeURIComponent(c.id)}" class="text-[#FFC000] hover:underline">Abrir en Studio →</a>
                  <button type="button" data-del-cfg="${esc(c.id)}" class="text-[#DA291C]">Eliminar</button>
                </div>
              </article>
            `).join('')}
          </div>
        ` : `
          <div class="miaura-subcard rounded-xl p-6 text-xs" style="color: var(--ma-ink-muted);">
            Aún no has guardado configuraciones personalizadas en Aura Studio.
          </div>
        `}
      </section>
    `;

    root.querySelectorAll('[data-del-cfg]').forEach((btn) => {
      btn.onclick = async () => {
        await apiFetch(`/api/mi-aura/configuraciones/${encodeURIComponent(btn.getAttribute('data-del-cfg'))}`, { method: 'DELETE' });
        showToast('Configuración eliminada.');
        renderStudioConfigs(root);
      };
    });
  };
})();
