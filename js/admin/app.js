/**
 * AURA MOTORS — ADMIN BOOTSTRAP, AUTH GATE, RBAC ENFORCEMENT & SHELL CONTROLLER
 */
window.AuraAdmin = window.AuraAdmin || {};

(function (ns) {
  const {
    esc,
    api,
    hasPerm,
    guardPerm,
    formatDateTime,
    renderLoadingSkeleton,
    saveSessionToken,
    getSessionToken,
    clearSessionToken
  } = ns.utils;

  const MODULE_META = {
    dashboard: { title: 'Dashboard', rail: 'overview', readPerm: 'dashboard:read' },
    inventario: { title: 'Inventario', rail: 'inventory', readPerm: 'inventory:read' },
    vehiculos: { title: 'Vehículos', rail: 'inventory', readPerm: 'vehicles:read' },
    clientes: { title: 'Clientes', rail: 'crm', readPerm: 'clients:read' },
    rewards: { title: 'Aura Rewards', rail: 'crm', readPerm: 'settings:write' },
    consultas: { title: 'Consultas', rail: 'crm', readPerm: 'inquiries:read' },
    citas: { title: 'Citas', rail: 'crm', readPerm: 'appointments:read' },
    reservas: { title: 'Reservas', rail: 'commercial', readPerm: 'reservations:read' },
    ventas: { title: 'Ventas', rail: 'commercial', readPerm: 'sales:read' },
    financiamiento: { title: 'Financiamiento', rail: 'commercial', readPerm: 'financing:read' },
    proveedores: { title: 'Proveedores', rail: 'inventory', readPerm: 'suppliers:read' },
    compras: { title: 'Compras de Flota', rail: 'inventory', readPerm: 'purchases:read' },
    gastos: { title: 'Gastos & Rentabilidad', rail: 'commercial', readPerm: 'profitability:read' },
    traslados: { title: 'Traslados Entre Sedes', rail: 'inventory', readPerm: 'traslados:gestionar' },
    entregas: { title: 'Entregas', rail: 'commercial', readPerm: 'entregas:gestionar' },
    comisiones: { title: 'Comisiones & Metas', rail: 'commercial', readPerm: 'commissions:read' },
    tradein: { title: 'Trade-In', rail: 'crm', readPerm: 'tradein:read' },
    promociones: { title: 'Promociones', rail: 'commercial', readPerm: 'promociones:gestionar' },
    posventa: { title: 'Posventa', rail: 'crm', readPerm: 'atencion:gestionar' },
    studioAdmin: { title: 'Aura Studio Admin', rail: 'inventory', readPerm: 'studio:admin' },
    supervisionCrm: { title: 'Supervisión CRM', rail: 'governance', readPerm: 'oportunidades:gestionar' },
    reportes: { title: 'Reportes', rail: 'governance', readPerm: 'reports:read' },
    usuarios: { title: 'Usuarios y roles', rail: 'governance', readPerm: 'users:read' },
    auditoria: { title: 'Auditoría', rail: 'governance', readPerm: 'audit:read' },
    ateliers: { title: 'Ateliers', rail: 'governance', readPerm: 'settings:read' },
    configuracion: { title: 'Configuración', rail: 'governance', readPerm: 'settings:read' }
  };

  ns.state = {
    user: null,
    activeModule: 'dashboard',
    searchCache: null
  };

  /* =========================================================================
     TOASTS, MODALES, CONFIRMACIÓN Y ERROR DE PERMISOS RBAC
     ========================================================================= */
  ns.toast = function (message, type = 'success') {
    const stack = document.getElementById('admin-toasts');
    if (!stack) return;
    const item = document.createElement('div');
    item.className = `pointer-events-auto admin-card px-4 py-3 text-xs font-mono-tech flex items-center justify-between gap-3 border ${
      type === 'error' ? 'border-[#DA291C]/60 text-[#DA291C]' : 'border-[#28CD41]/50 text-[var(--adm-text)]'
    }`;
    item.innerHTML = `
      <span class="flex items-center gap-2">
        <span class="w-2 h-2 rounded-full ${type === 'error' ? 'bg-[#DA291C]' : 'bg-[#28CD41]'}"></span>
        <span>${esc(message)}</span>
      </span>
      <button type="button" class="text-[var(--adm-text-dim)] hover:text-[var(--adm-text)]">×</button>
    `;
    item.querySelector('button')?.addEventListener('click', () => item.remove());
    stack.appendChild(item);
    setTimeout(() => item.remove(), 4200);
  };

  ns.openModal = function (eyebrow, title, bodyHtml) {
    const modal = document.getElementById('admin-modal');
    if (!modal) return;
    document.getElementById('admin-modal-eyebrow').textContent = eyebrow || '';
    document.getElementById('admin-modal-title').textContent = title || '';
    document.getElementById('admin-modal-body').innerHTML = bodyHtml || '';
    modal.classList.remove('hidden');
  };

  ns.closeModal = function () {
    document.getElementById('admin-modal')?.classList.add('hidden');
  };

  ns.showPermissionDenied = function (info = {}) {
    const modal = document.getElementById('admin-permission-modal');
    if (!modal) return;
    const u = ns.state.user;
    const action = info.action || 'Operación restringida';
    const roleName = info.userRoleName || u?.roleName || 'Sin acceso administrativo';
    const lvl = info.privilegeLevel ?? u?.privilegeLevel ?? 0;
    const reqPerm = info.requiredPermission || 'permiso:restringido';

    const msgEl = document.getElementById('perm-modal-message');
    const actionEl = document.getElementById('perm-modal-action');
    const roleEl = document.getElementById('perm-modal-role');
    const reqEl = document.getElementById('perm-modal-req');

    if (msgEl) {
      msgEl.textContent = info.message || `No puede realizar la acción "${action}" porque no posee los permisos necesarios.`;
    }
    if (actionEl) actionEl.textContent = action;
    if (roleEl) roleEl.textContent = `${roleName} (Nivel ${lvl})`;
    if (reqEl) reqEl.textContent = reqPerm;

    modal.classList.remove('hidden');
  };

  ns.closePermissionDenied = function () {
    document.getElementById('admin-permission-modal')?.classList.add('hidden');
  };

  ns.confirm = function (title, message) {
    return new Promise((resolve) => {
      const modal = document.getElementById('admin-confirm-modal');
      if (!modal) return resolve(false);
      document.getElementById('confirm-modal-title').textContent = title;
      document.getElementById('confirm-modal-message').textContent = message;
      modal.classList.remove('hidden');

      const acceptBtn = document.getElementById('confirm-modal-accept');
      const cancelBtn = document.getElementById('confirm-modal-cancel');

      const cleanup = (val) => {
        modal.classList.add('hidden');
        acceptBtn?.removeEventListener('click', onAccept);
        cancelBtn?.removeEventListener('click', onCancel);
        resolve(val);
      };
      const onAccept = () => cleanup(true);
      const onCancel = () => cleanup(false);

      acceptBtn?.addEventListener('click', onAccept);
      cancelBtn?.addEventListener('click', onCancel);
    });
  };

  /* =========================================================================
     NAVEGACIÓN DE LOS 13 MÓDULOS CON VALIDACIÓN RBAC
     ========================================================================= */
  ns.navigate = async function (moduleName) {
    const target = MODULE_META[moduleName] ? moduleName : 'dashboard';
    const meta = MODULE_META[target];

    if (meta.readPerm && !guardPerm(meta.readPerm, `Acceder al módulo "${meta.title}"`)) {
      return;
    }

    ns.state.activeModule = target;

    const titleEl = document.getElementById('topbar-section-title');
    if (titleEl) titleEl.textContent = meta.title;

    document.querySelectorAll('#admin-nav-list [data-module]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-module') === target);
    });
    document.querySelectorAll('.admin-rail [data-rail-group]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-rail-group') === meta.rail);
    });

    document.getElementById('admin-sidebar')?.classList.remove('is-mobile-open');
    document.getElementById('admin-mobile-backdrop')?.classList.add('hidden');

    const previous = document.getElementById('admin-viewport');
    if (!previous) return;
    // Una respuesta del módulo anterior solo puede escribir en su propia vista.
    const viewport = previous.cloneNode(false);
    previous.replaceWith(viewport);
    viewport.innerHTML = renderLoadingSkeleton(`Cargando ${meta.title}...`);

    const handler = ns.modules?.[target];
    if (typeof handler === 'function') {
      await handler(viewport);
    }
    if (viewport.isConnected) refreshNotifications();
  };

  ns.reload = function () {
    ns.navigate(ns.state.activeModule);
  };

  /* =========================================================================
     NOTIFICACIONES 100% REALES 24/7 (SSE STREAM + READ/ARCHIVE + FALLBACK POLL)
     ========================================================================= */
  const notifState = {
    items: [],
    unreadCount: 0,
    totalCount: 0,
    filter: 'all',
    streamStatus: 'connecting',
    eventSource: null,
    backupTimer: null,
    visibilityBound: false
  };

  function formatRelativeTime(iso) {
    const ms = Date.now() - new Date(iso).getTime();
    if (Number.isNaN(ms) || ms < 0) return 'ahora';
    const sec = Math.floor(ms / 1000);
    if (sec < 60) return 'hace unos seg';
    const min = Math.floor(sec / 60);
    if (min < 60) return `hace ${min} min`;
    const hrs = Math.floor(min / 60);
    if (hrs < 24) return `hace ${hrs} h`;
    const days = Math.floor(hrs / 24);
    return `hace ${days} d`;
  }

  function notifTypeMeta(type) {
    const map = {
      inquiry: { label: 'CONSULTA', cls: 'text-[#DA291C] bg-[#DA291C]/12 border-[#DA291C]/35' },
      appointment: { label: 'CITA', cls: 'text-[#FFC000] bg-[#FFC000]/12 border-[#FFC000]/35' },
      reservation: { label: 'RESERVA', cls: 'text-[#FFC000] bg-[#FFC000]/12 border-[#FFC000]/35' },
      sale: { label: 'VENTA', cls: 'text-[#28CD41] bg-[#28CD41]/12 border-[#28CD41]/35' },
      financing: { label: 'FINANCIAMIENTO', cls: 'text-[#60A5FA] bg-[#60A5FA]/12 border-[#60A5FA]/35' },
      vehicle: { label: 'INVENTARIO', cls: 'text-[var(--adm-text-muted)] bg-[var(--adm-surface-2)] border-[var(--adm-border)]' },
      client: { label: 'CLIENTE', cls: 'text-[#28CD41] bg-[#28CD41]/12 border-[#28CD41]/35' },
      security: { label: 'SEGURIDAD', cls: 'text-[#DA291C] bg-[#DA291C]/12 border-[#DA291C]/35' },
      system: { label: 'SISTEMA', cls: 'text-[var(--adm-text-muted)] bg-[var(--adm-surface-2)] border-[var(--adm-border)]' }
    };
    return map[type] || map.system;
  }

  function applyNotificationSnapshot(data) {
    if (!data) return;
    notifState.items = Array.isArray(data.items) ? data.items : [];
    notifState.unreadCount = Number(data.unreadCount ?? data.count ?? 0);
    notifState.totalCount = Number(data.totalCount ?? notifState.items.length);
    renderNotificationsUI();
  }

  function renderNotificationsUI() {
    const countEl = document.getElementById('admin-notif-count');
    const badgeInq = document.getElementById('nav-badge-consultas');
    const popover = document.getElementById('admin-notifications-popover');

    if (countEl) {
      if (notifState.unreadCount > 0) {
        countEl.textContent = notifState.unreadCount > 99 ? '99+' : String(notifState.unreadCount);
        countEl.classList.remove('hidden');
      } else {
        countEl.classList.add('hidden');
      }
      countEl.closest('button')?.setAttribute('aria-label', notifState.unreadCount > 0
        ? `Notificaciones, ${countEl.textContent} sin leer` : 'Notificaciones');
    }

    const unreadInqCount = notifState.items.filter((i) => i.type === 'inquiry' && !i.read).length;
    if (badgeInq) {
      if (unreadInqCount > 0 && hasPerm('inquiries:read')) {
        badgeInq.textContent = String(unreadInqCount);
        badgeInq.classList.remove('hidden');
      } else {
        badgeInq.classList.add('hidden');
      }
    }

    if (!popover) return;
    const filtered = notifState.filter === 'unread'
      ? notifState.items.filter((i) => !i.read)
      : notifState.items;

    const liveDot = notifState.streamStatus === 'live'
      ? '<span class="inline-flex items-center gap-1.5 font-mono-tech text-[10px] text-[#28CD41]"><span class="w-1.5 h-1.5 rounded-full bg-[#28CD41] animate-pulse"></span>En vivo 24/7</span>'
      : '<span class="inline-flex items-center gap-1.5 font-mono-tech text-[10px] text-[#FFC000]"><span class="w-1.5 h-1.5 rounded-full bg-[#FFC000]"></span>Reconectando...</span>';

    popover.innerHTML = `
      <div class="space-y-2 pb-2.5 border-b border-[var(--adm-border)]">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class="font-display font-bold text-sm uppercase tracking-wide">Notificaciones</span>
            <span class="px-1.5 py-0.5 rounded bg-[var(--adm-surface-2)] border border-[var(--adm-border)] font-mono-tech text-[10px] tabular-nums">${notifState.unreadCount} sin leer</span>
          </div>
          ${liveDot}
        </div>
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1 bg-[var(--adm-surface-2)] p-0.5 rounded-lg border border-[var(--adm-border)]">
            <button type="button" data-notif-filter="all" class="px-2 py-0.5 rounded text-[10px] font-mono-tech uppercase transition-colors ${notifState.filter === 'all' ? 'bg-[var(--adm-accent)] text-white' : 'text-[var(--adm-text-muted)]'}">Todas (${notifState.items.length})</button>
            <button type="button" data-notif-filter="unread" class="px-2 py-0.5 rounded text-[10px] font-mono-tech uppercase transition-colors ${notifState.filter === 'unread' ? 'bg-[var(--adm-accent)] text-white' : 'text-[var(--adm-text-muted)]'}">Sin leer (${notifState.unreadCount})</button>
          </div>
          <button id="notif-read-all-btn" type="button" ${notifState.unreadCount === 0 ? 'disabled' : ''} class="font-mono-tech text-[10px] uppercase text-[var(--adm-text-muted)] hover:text-[var(--adm-accent)] disabled:opacity-40 disabled:pointer-events-none transition-colors">
            Marcar leídas
          </button>
        </div>
      </div>

      <div class="max-h-[380px] overflow-y-auto pr-0.5 space-y-1.5">
        ${filtered.length ? filtered.map((item) => {
          const meta = notifTypeMeta(item.type);
          return `
            <div class="group relative rounded-lg border transition-colors ${item.read ? 'border-transparent hover:bg-[var(--adm-surface-2)] opacity-75' : 'border-[var(--adm-border)] bg-[var(--adm-surface-2)]/70 hover:border-[var(--adm-accent)]/60'}">
              <button type="button" data-notif-open="${esc(item.id)}" data-notif-mod="${esc(item.module)}" class="w-full text-left p-2.5 pr-8 space-y-1">
                <div class="flex items-center justify-between gap-2">
                  <span class="px-1.5 py-0.5 rounded border font-mono-tech text-[8px] uppercase font-semibold ${meta.cls}">${meta.label}</span>
                  <span class="font-mono-tech text-[9px] text-[var(--adm-text-dim)]">${esc(formatRelativeTime(item.at))}</span>
                </div>
                <div class="flex items-center gap-1.5">
                  ${item.read ? '' : '<span class="w-1.5 h-1.5 rounded-full bg-[#DA291C] shrink-0"></span>'}
                  <span class="${item.read ? 'font-medium' : 'font-semibold'} text-xs leading-snug">${esc(item.title)}</span>
                </div>
                <div class="text-[11px] text-[var(--adm-text-muted)] line-clamp-2 leading-snug">${esc(item.message)}</div>
                <div class="font-mono-tech text-[9px] text-[var(--adm-text-dim)]">${formatDateTime(item.at)}</div>
              </button>
              <button type="button" data-notif-dismiss="${esc(item.id)}" title="Descartar notificación" aria-label="Descartar notificación" class="absolute top-2 right-2 p-1 rounded text-[var(--adm-text-dim)] hover:text-[#DA291C] opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
              </button>
            </div>
          `;
        }).join('') : `
          <div class="py-6 text-center space-y-1">
            <p class="text-xs font-medium">${notifState.filter === 'unread' ? 'Todo al día' : 'Sin notificaciones activas'}</p>
            <p class="font-mono-tech text-[10px] text-[var(--adm-text-dim)]">El monitor 24/7 avisará aquí al instante.</p>
          </div>
        `}
      </div>
    `;

    popover.querySelectorAll('[data-notif-filter]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        notifState.filter = btn.getAttribute('data-notif-filter') || 'all';
        renderNotificationsUI();
      });
    });

    popover.querySelector('#notif-read-all-btn')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      try {
        const res = await api('/api/admin/notifications/read-all', { method: 'POST', silent403: true });
        applyNotificationSnapshot(res);
      } catch {}
    });

    popover.querySelectorAll('[data-notif-open]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-notif-open');
        const mod = btn.getAttribute('data-notif-mod');
        popover.classList.add('hidden');
        try {
          const item = notifState.items.find((x) => x.id === id);
          if (item && !item.read) {
            const res = await api(`/api/admin/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH', silent403: true });
            applyNotificationSnapshot(res);
          }
        } catch {}
        if(mod==='experiencia')ns.navigate('posventa').then(()=>{
          const panel=document.querySelector('[data-exp-staff]');
          if(panel)panel.open=true;
        });
        else if (mod) ns.navigate(mod);
      });
    });

    popover.querySelectorAll('[data-notif-dismiss]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-notif-dismiss');
        try {
          const res = await api(`/api/admin/notifications/${encodeURIComponent(id)}`, { method: 'DELETE', silent403: true });
          applyNotificationSnapshot(res);
        } catch {}
      });
    });
  }

  async function refreshNotifications() {
    if (!ns.state.user) return;
    try {
      const data = await api('/api/admin/notifications', { silent403: true });
      applyNotificationSnapshot(data);
    } catch {}
  }

  function stopNotificationStream() {
    if (notifState.eventSource) {
      notifState.eventSource.close();
      notifState.eventSource = null;
    }
    if (notifState.backupTimer) {
      clearInterval(notifState.backupTimer);
      notifState.backupTimer = null;
    }
    notifState.streamStatus = 'connecting';
  }

  function startNotificationStream() {
    stopNotificationStream();
    if (!ns.state.user) return;

    const token = typeof getSessionToken === 'function' ? getSessionToken() : '';
    const streamUrl = token
      ? `/api/admin/notifications/stream?token=${encodeURIComponent(token)}`
      : '/api/admin/notifications/stream';

    if (typeof EventSource === 'function') {
      const es = new EventSource(streamUrl, { withCredentials: true });
      notifState.eventSource = es;

      es.onopen = () => {
        notifState.streamStatus = 'live';
        renderNotificationsUI();
      };

      es.addEventListener('snapshot', (ev) => {
        notifState.streamStatus = 'live';
        try {
          applyNotificationSnapshot(JSON.parse(ev.data));
        } catch {}
      });

      es.addEventListener('sync', (ev) => {
        notifState.streamStatus = 'live';
        try {
          applyNotificationSnapshot(JSON.parse(ev.data));
        } catch {}
      });

      es.addEventListener('ping', () => {
        if (notifState.streamStatus !== 'live') {
          notifState.streamStatus = 'live';
          renderNotificationsUI();
        }
      });

      es.addEventListener('notification', (ev) => {
        notifState.streamStatus = 'live';
        try {
          const payload = JSON.parse(ev.data);
          if (payload.snapshot) applyNotificationSnapshot(payload.snapshot);
          if (payload.notification) {
            ns.toast(`${payload.notification.title}: ${payload.notification.message}`);
            const btn = document.getElementById('admin-notifications-btn');
            btn?.classList.add('border-[#DA291C]');
            setTimeout(() => btn?.classList.remove('border-[#DA291C]'), 2000);
            const modalOpen = !document.getElementById('admin-modal')?.classList.contains('hidden');
            if (!modalOpen && (ns.state.activeModule === 'dashboard' || ns.state.activeModule === payload.notification.module)) {
              ns.reload();
            }
          }
        } catch {}
      });

      es.onerror = () => {
        notifState.streamStatus = 'reconnecting';
        renderNotificationsUI();
      };
    }

    notifState.backupTimer = setInterval(() => {
      if (ns.state.user) refreshNotifications();
    }, 30000);

    if (!notifState.visibilityBound) {
      notifState.visibilityBound = true;
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && ns.state.user) {
          refreshNotifications();
        }
      });
    }
  }

  function setupGlobalSearch() {
    const input = document.getElementById('admin-global-search');
    const resultsBox = document.getElementById('admin-search-results');
    if (!input || !resultsBox) return;

    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.focus();
      }
    });

    let timer = null;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      const q = input.value.trim().toLowerCase();
      if (!q) {
        resultsBox.classList.add('hidden');
        return;
      }
      timer = setTimeout(async () => {
        try {
          if (!ns.state.searchCache) {
            const [vRes, cRes, iRes] = await Promise.all([
              hasPerm('vehicles:read') ? api('/api/admin/vehicles', { silent403: true }).catch(() => ({ vehicles: [] })) : Promise.resolve({ vehicles: [] }),
              hasPerm('clients:read') ? api('/api/admin/clients', { silent403: true }).catch(() => ({ clients: [] })) : Promise.resolve({ clients: [] }),
              hasPerm('inquiries:read') ? api('/api/admin/inquiries', { silent403: true }).catch(() => ({ inquiries: [] })) : Promise.resolve({ inquiries: [] })
            ]);
            ns.state.searchCache = {
              vehicles: vRes.vehicles || [],
              clients: cRes.clients || [],
              inquiries: iRes.inquiries || []
            };
          }
          const cache = ns.state.searchCache;
          const matches = [];
          cache.vehicles.filter((v) => `${v.title} ${v.vin} ${v.sku}`.toLowerCase().includes(q)).slice(0, 4).forEach((v) => {
            matches.push({ mod: 'vehiculos', title: v.title, sub: `Vehículo · ${v.sku} · ${v.vin}` });
          });
          cache.clients.filter((c) => `${c.name} ${c.email} ${c.phone}`.toLowerCase().includes(q)).slice(0, 3).forEach((c) => {
            matches.push({ mod: 'clientes', title: c.name, sub: `Cliente · ${c.email}` });
          });
          cache.inquiries.filter((i) => `${i.code} ${i.clientName} ${i.vehicleTitle}`.toLowerCase().includes(q)).slice(0, 3).forEach((i) => {
            matches.push({ mod: 'consultas', title: `${i.code} · ${i.clientName}`, sub: `Consulta · ${i.status}` });
          });

          resultsBox.innerHTML = matches.length
            ? matches.map((m) => `
              <button type="button" data-search-mod="${esc(m.mod)}" class="w-full text-left px-3 py-2 rounded-lg hover:bg-[var(--adm-surface-2)] transition-colors">
                <div class="font-semibold text-xs">${esc(m.title)}</div>
                <div class="font-mono-tech text-[10px] text-[var(--adm-text-muted)]">${esc(m.sub)}</div>
              </button>
            `).join('')
            : `<p class="p-3 text-xs text-[var(--adm-text-muted)] text-center">Sin coincidencias para "${esc(q)}".</p>`;
          resultsBox.classList.remove('hidden');

          resultsBox.querySelectorAll('[data-search-mod]').forEach((b) => {
            b.addEventListener('click', () => {
              resultsBox.classList.add('hidden');
              input.value = '';
              ns.navigate(b.getAttribute('data-search-mod'));
            });
          });
        } catch {
          resultsBox.classList.add('hidden');
        }
      }, 180);
    });

    document.addEventListener('click', (e) => {
      if (!resultsBox.contains(e.target) && e.target !== input) {
        resultsBox.classList.add('hidden');
      }
    });
  }

  /* =========================================================================
     AUTENTICACIÓN & ARRANQUE DEL SHELL (SIN USUARIOS DE PRUEBA)
     ========================================================================= */
  async function checkInitialAdminSetup() {
    const box = document.getElementById('admin-bootstrap-box');
    if (!box) return;
    try {
      const status = await api('/api/auth/setup-status', { silent403: true });
      box.classList.toggle('hidden', !status?.needsInitialAdmin);
    } catch {
      box.classList.add('hidden');
    }
  }

  function showLoginView(message = '') {
    document.getElementById('admin-app-view')?.classList.add('hidden');
    document.getElementById('admin-login-view')?.classList.remove('hidden');
    const errEl = document.getElementById('admin-login-error');
    if (errEl) {
      if (message) {
        errEl.textContent = message;
        errEl.classList.remove('hidden');
      } else {
        errEl.classList.add('hidden');
      }
    }
    checkInitialAdminSetup();
  }

  function updateSidebarLockBadges() {
    document.querySelectorAll('#admin-nav-list [data-module]').forEach((btn) => {
      const mod = btn.getAttribute('data-module');
      const meta = MODULE_META[mod];
      const existingLock = btn.querySelector('[data-lock-ind]');
      if (existingLock) existingLock.remove();

      const allowed = !meta?.readPerm || hasPerm(meta.readPerm);
      btn.classList.toggle('opacity-65', !allowed);
      if (!allowed) {
        const lock = document.createElement('span');
        lock.setAttribute('data-lock-ind', '1');
        lock.className = 'ml-auto font-mono-tech text-[9px] text-[#DA291C]';
        lock.textContent = '🔒';
        lock.title = 'Requiere permiso adicional';
        btn.appendChild(lock);
      }
    });
  }

  function showAppView(user) {
    ns.state.user = user;
    ns.state.searchCache = null;
    document.getElementById('admin-login-view')?.classList.add('hidden');
    document.getElementById('admin-app-view')?.classList.remove('hidden');

    document.getElementById('admin-user-avatar').textContent = (user.name || 'A').charAt(0).toUpperCase();
    document.getElementById('admin-user-name').textContent = user.name;
    const roleLabel = user.roleName || user.role;
    const lvl = user.privilegeLevel ?? 1;
    document.getElementById('admin-user-role').textContent = `${roleLabel} · Nvl ${lvl}`;
    document.getElementById('admin-profile-email').textContent = user.email;
    document.getElementById('admin-profile-title').textContent = `${user.title || roleLabel} (${user.role})`;

    updateSidebarLockBadges();
    const targetReport = new URLSearchParams(location.search).get('report');
    ns.navigate(targetReport && hasPerm('reports:read') ? 'reportes' : 'dashboard');
    startNotificationStream();
  }

  ns.showLoginView = (message = '') => {
    stopNotificationStream();
    showLoginView(message);
  };
  ns.bootstrap = bootstrap;

  async function bootstrap() {
    try {
      const res = await api('/api/auth/me', { silent403: true });
      if (res.authenticated && res.user && res.user.role === 'ASESOR_CONCIERGE') {
        window.location.replace('/empleado.html');
        return;
      }
      if (res.authenticated && res.user && (res.user.role === 'ADMIN' || res.user.role === 'INSPECTOR_TECNICO')) {
        showAppView(res.user);
      } else if (res.authenticated && res.user) {
        clearSessionToken();
        showLoginView('Su cuenta actual no posee permisos administrativos (Rol: Cliente Portal VIP).');
      } else {
        clearSessionToken();
        showLoginView();
      }
    } catch {
      showLoginView();
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const EYE_OPEN = '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>';
    const EYE_OFF = '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"/></svg>';

    function bindAdmEye(btnId, inputId) {
      const btn = document.getElementById(btnId);
      const inp = document.getElementById(inputId);
      if (!btn || !inp) return;
      btn.innerHTML = EYE_OPEN;
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('title', 'Mostrar contraseña');
      btn.addEventListener('click', () => {
        const showing = inp.type === 'text';
        inp.type = showing ? 'password' : 'text';
        btn.innerHTML = showing ? EYE_OPEN : EYE_OFF;
        btn.setAttribute('aria-pressed', showing ? 'false' : 'true');
        btn.setAttribute('title', showing ? 'Mostrar contraseña' : 'Ocultar contraseña');
      });
    }

    function evalAdmPwd(value) {
      const checks = AuraForms.passwordChecks(value);
      return { ok: checks.len && checks.bytes };
    }

    bindAdmEye('toggle-login-pwd', 'admin-login-password');
    bindAdmEye('toggle-bootstrap-pwd', 'bootstrap-password');
    bindAdmEye('toggle-adm-reset-pwd', 'adm-reset-new-pwd');
    bindAdmEye('toggle-adm-reset-confirm', 'adm-reset-confirm-pwd');

    const loginFormEl = document.getElementById('admin-login-form');
    const resetBoxEl = document.getElementById('admin-reset-box');
    const resetReqForm = document.getElementById('adm-reset-req-form');
    const resetConfirmForm = document.getElementById('adm-reset-confirm-form');
    const resetFbEl = document.getElementById('adm-reset-feedback');

    function setAdmResetFeedback(msg = '', isError = false) {
      if (!resetFbEl) return;
      if (!msg) {
        resetFbEl.classList.add('hidden');
        return;
      }
      resetFbEl.textContent = msg;
      resetFbEl.className = `p-3 rounded-lg border text-xs font-mono-tech ${
        isError
          ? 'bg-[#DA291C]/10 border-[#DA291C]/40 text-[#DA291C]'
          : 'bg-[#28CD41]/10 border-[#28CD41]/40 text-[#28CD41]'
      }`;
      resetFbEl.classList.remove('hidden');
    }

    function openAdmResetBox(step = 1, presetToken = '') {
      document.getElementById('admin-login-error')?.classList.add('hidden');
      loginFormEl?.classList.add('hidden');
      resetBoxEl?.classList.remove('hidden');
      setAdmResetFeedback('');
      if (step === 2) {
        resetReqForm?.classList.add('hidden');
        resetConfirmForm?.classList.remove('hidden');
        const tokInp = document.getElementById('adm-reset-token');
        if (tokInp && presetToken) tokInp.value = presetToken;
      } else {
        resetConfirmForm?.classList.add('hidden');
        resetReqForm?.classList.remove('hidden');
        const loginEmail = document.getElementById('admin-login-email')?.value.trim();
        const reqEmail = document.getElementById('adm-reset-email');
        if (reqEmail && loginEmail && !reqEmail.value) reqEmail.value = loginEmail;
      }
    }

    function closeAdmResetBox() {
      resetBoxEl?.classList.add('hidden');
      loginFormEl?.classList.remove('hidden');
      setAdmResetFeedback('');
    }

    document.getElementById('admin-forgot-pwd-btn')?.addEventListener('click', () => openAdmResetBox(1));
    document.getElementById('adm-reset-back-btn')?.addEventListener('click', closeAdmResetBox);
    document.getElementById('adm-reset-go-step2')?.addEventListener('click', () => openAdmResetBox(2));
    document.getElementById('adm-reset-go-step1')?.addEventListener('click', () => openAdmResetBox(1));

    resetReqForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      setAdmResetFeedback('');
      const email = document.getElementById('adm-reset-email')?.value.trim() || '';
      const btn = document.getElementById('adm-reset-req-submit');
      if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email)) {
        setAdmResetFeedback('Ingrese un correo corporativo válido.', true);
        return;
      }
      if (btn) btn.disabled = true;
      try {
        const res = await api('/api/auth/forgot-password', {
          method: 'POST',
          silent403: true,
          body: JSON.stringify({ email })
        });
        setAdmResetFeedback(res.message || 'Si el correo existe, enviamos las instrucciones de recuperación.', false);
      } catch (err) {
        setAdmResetFeedback(err.message || 'No se pudo procesar la solicitud.', true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    resetConfirmForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      setAdmResetFeedback('');
      const token = document.getElementById('adm-reset-token')?.value.trim() || '';
      const newPassword = document.getElementById('adm-reset-new-pwd')?.value || '';
      const confirmPassword = document.getElementById('adm-reset-confirm-pwd')?.value || '';
      const btn = document.getElementById('adm-reset-confirm-submit');

      if (token.length < 16) {
        setAdmResetFeedback('Ingrese un token de recuperación válido.', true);
        return;
      }
      if (!evalAdmPwd(newPassword).ok) {
        setAdmResetFeedback('Usa una contraseña de al menos 8 caracteres y hasta 72 bytes.', true);
        return;
      }
      if (newPassword !== confirmPassword) {
        setAdmResetFeedback('Las contraseñas no coinciden.', true);
        return;
      }

      if (btn) btn.disabled = true;
      try {
        const res = await api('/api/auth/reset-password', {
          method: 'POST',
          silent403: true,
          body: JSON.stringify({ token, newPassword })
        });
        resetConfirmForm.reset();
        updateAdmRules(document.getElementById('adm-reset-new-pwd'), '#adm-reset-pwd-rules');
        closeAdmResetBox();
        const errEl = document.getElementById('admin-login-error');
        if (errEl) {
          errEl.textContent = res.message || 'Contraseña restablecida. Inicie sesión con su nueva clave.';
          errEl.className = 'p-3 rounded-lg bg-[#28CD41]/10 border border-[#28CD41]/40 text-xs font-mono-tech text-[#28CD41]';
          errEl.classList.remove('hidden');
        }
      } catch (err) {
        setAdmResetFeedback(err.message || 'No se pudo restablecer la contraseña.', true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    // Auto-detectar ?resetToken= o ?token= en la URL de admin.html y limpiar barra de direcciones
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const urlResetTok = (urlParams.get('resetToken') || urlParams.get('token') || '').trim();
      if (urlResetTok) {
        openAdmResetBox(2, urlResetTok);
        urlParams.delete('resetToken');
        urlParams.delete('token');
        const nextUrl = `${window.location.pathname}${urlParams.toString() ? `?${urlParams.toString()}` : ''}${window.location.hash || ''}`;
        window.history.replaceState({}, document.title, nextUrl);
        api(`/api/auth/reset-password/verify?token=${encodeURIComponent(urlResetTok)}`, { silent403: true })
          .then((info) => {
            if (info?.valid) {
              setAdmResetFeedback(`Enlace válido para ${info.maskedEmail || 'su cuenta'}. Defina su nueva contraseña.`, false);
            } else {
              setAdmResetFeedback('El enlace o token ha expirado o ya fue utilizado.', true);
            }
          })
          .catch(() => {
            setAdmResetFeedback('El enlace o token ha expirado o ya fue utilizado.', true);
          });
      }
    } catch {}

    document.getElementById('admin-login-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('admin-login-submit');
      const errEl = document.getElementById('admin-login-error');
      const email = document.getElementById('admin-login-email')?.value.trim();
      const password = document.getElementById('admin-login-password')?.value || '';

      errEl?.classList.add('hidden');
      if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email)) {
        if (errEl) { errEl.textContent = 'Ingrese un correo electrónico corporativo válido.'; errEl.classList.remove('hidden'); }
        return;
      }
      if (!password) {
        if (errEl) { errEl.textContent = 'Ingrese su contraseña.'; errEl.classList.remove('hidden'); }
        return;
      }

      if (btn) btn.disabled = true;
      try {
        const res = await api('/api/auth/login', {
          method: 'POST',
          silent403: true,
          body: JSON.stringify({ email, password })
        });
        if (res.user?.role === 'ASESOR_CONCIERGE') {
          window.location.assign('/empleado.html');
          return;
        }
        if (res.user.role !== 'ADMIN' && res.user.role !== 'INSPECTOR_TECNICO') {
          clearSessionToken();
          ns.showPermissionDenied({
            action: 'Ingresar al Panel Administrativo',
            requiredPermission: 'admin:access',
            userRole: res.user.role,
            userRoleName: res.user.roleName,
            privilegeLevel: res.user.privilegeLevel,
            message: 'No puede acceder al Panel de Administración porque su cuenta no posee permisos administrativos.'
          });
          showLoginView('Acceso restringido: esta cuenta no posee permisos administrativos.');
          return;
        }
        if (res.token) saveSessionToken(res.token);
        showAppView(res.user);
      } catch (err) {
        if (errEl) {
          errEl.textContent = err.message;
          errEl.classList.remove('hidden');
        }
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById('admin-bootstrap-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('admin-bootstrap-submit');
      const errEl = document.getElementById('admin-bootstrap-error');
      const name = document.getElementById('bootstrap-name')?.value.trim();
      const email = document.getElementById('bootstrap-email')?.value.trim();
      const password = document.getElementById('bootstrap-password')?.value || '';

      errEl?.classList.add('hidden');
      if (name.length < 3 || !/[a-zA-ZÀ-ÿ]{2,}/.test(name)) {
        if (errEl) { errEl.textContent = 'Ingrese el nombre completo (mínimo 3 caracteres alfabéticos).'; errEl.classList.remove('hidden'); }
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email)) {
        if (errEl) { errEl.textContent = 'Ingrese un correo electrónico corporativo válido.'; errEl.classList.remove('hidden'); }
        return;
      }
      if (!evalAdmPwd(password).ok) {
        if (errEl) { errEl.textContent = 'Usa una contraseña de al menos 8 caracteres y hasta 72 bytes.'; errEl.classList.remove('hidden'); }
        return;
      }

      if (btn) btn.disabled = true;
      try {
        const res = await api('/api/auth/bootstrap-admin', {
          method: 'POST',
          silent403: true,
          body: JSON.stringify({ name, email, password })
        });
        if (res.token) saveSessionToken(res.token);
        document.getElementById('admin-bootstrap-box')?.classList.add('hidden');
        showAppView(res.user);
        ns.toast('Administrador General inicial activado correctamente.');
      } catch (err) {
        if (errEl) {
          errEl.textContent = err.message;
          errEl.classList.remove('hidden');
        }
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    document.getElementById('login-theme-toggle')?.addEventListener('click', () => {
      document.getElementById('theme-toggle')?.click();
    });

    document.querySelectorAll('#admin-nav-list [data-module]').forEach((btn) => {
      btn.addEventListener('click', () => ns.navigate(btn.getAttribute('data-module')));
    });

    const railDefaults = {
      overview: 'dashboard',
      inventory: 'inventario',
      crm: 'clientes',
      commercial: 'reservas',
      governance: 'reportes'
    };
    document.querySelectorAll('.admin-rail [data-rail-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const grp = btn.getAttribute('data-rail-group');
        ns.navigate(railDefaults[grp] || 'dashboard');
      });
    });

    document.getElementById('sidebar-collapse-btn')?.addEventListener('click', () => {
      document.getElementById('admin-app-view')?.classList.toggle('is-collapsed');
    });

    const openMobile = () => {
      document.getElementById('admin-sidebar')?.classList.add('is-mobile-open');
      document.getElementById('admin-mobile-backdrop')?.classList.remove('hidden');
    };
    const closeMobile = () => {
      document.getElementById('admin-sidebar')?.classList.remove('is-mobile-open');
      document.getElementById('admin-mobile-backdrop')?.classList.add('hidden');
    };
    document.getElementById('admin-mobile-open')?.addEventListener('click', openMobile);
    document.getElementById('admin-mobile-close')?.addEventListener('click', closeMobile);
    document.getElementById('admin-mobile-backdrop')?.addEventListener('click', closeMobile);

    const notifBtn = document.getElementById('admin-notifications-btn');
    const notifPop = document.getElementById('admin-notifications-popover');
    const profBtn = document.getElementById('admin-profile-btn');
    const profMenu = document.getElementById('admin-profile-menu');

    notifBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      profMenu?.classList.add('hidden');
      notifPop?.classList.toggle('hidden');
    });
    profBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      notifPop?.classList.add('hidden');
      profMenu?.classList.toggle('hidden');
    });
    notifPop?.addEventListener('click', (e) => {
      e.stopPropagation();
    });
    document.addEventListener('click', () => {
      notifPop?.classList.add('hidden');
      profMenu?.classList.add('hidden');
    });

    document.getElementById('admin-go-settings')?.addEventListener('click', () => {
      profMenu?.classList.add('hidden');
      ns.navigate('configuracion');
    });

    document.getElementById('admin-logout-btn')?.addEventListener('click', async () => {
      stopNotificationStream();
      await api('/api/auth/logout', { method: 'POST', silent403: true }).catch(() => {});
      clearSessionToken();
      ns.state.user = null;
      showLoginView();
    });

    document.getElementById('admin-modal-close')?.addEventListener('click', ns.closeModal);
    document.getElementById('admin-modal')?.addEventListener('click', (e) => {
      if (e.target?.id === 'admin-modal') ns.closeModal();
    });

    document.getElementById('perm-modal-close')?.addEventListener('click', ns.closePermissionDenied);
    document.getElementById('admin-permission-modal')?.addEventListener('click', (e) => {
      if (e.target?.id === 'admin-permission-modal') ns.closePermissionDenied();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        ns.closeModal();
        ns.closePermissionDenied();
      }
    });

    setupGlobalSearch();
    bootstrap();
  });
})(window.AuraAdmin);
