/**
 * AURA MOTORS — EMPLOYEE WORKSPACE SHELL & ORCHESTRATOR
 */
window.AuraEmployee = window.AuraEmployee || {};

(function (ns) {
  const {
    esc,
    api,
    saveSessionToken,
    clearSessionToken,
    formatRelativeTime,
    statusTag,
    renderLoadingSkeleton
  } = ns.utils;

  const MODULE_META = {
    inicio: { title: 'Inicio', perm: 'dashboard:read' },
    notificaciones: { title: 'Notificaciones', perm: 'employee:workspace' },
    clientes: { title: 'Clientes', perm: 'clients:read' },
    consultas: { title: 'Consultas', perm: 'inquiries:read' },
    oportunidades: { title: 'Oportunidades', perm: 'opportunities:read' },
    agenda: { title: 'Agenda', perm: 'appointments:read' },
    asistencia: { title: 'Recepción y Asistencia', perm: 'reception:write' },
    pruebasManejo: { title: 'Pruebas de Manejo', perm: 'testdrives:write' },
    inventario: { title: 'Inventario', perm: 'vehicles:read' },
    showroom: { title: 'Aura Digital Showroom', perm: 'showroom:present' },
    cotizaciones: { title: 'Cotizaciones y Mensajes Mi Aura', perm: 'inquiries:read' },
    autorizaciones: {
    title: 'Autorizaciones Comerciales',
    perm: 'autorizaciones:solicitar'
},
    reservas: { title: 'Reservas', perm: 'reservations:read' },
    ventas: { title: 'Ventas', perm: 'sales:read' },
    financiamiento: { title: 'Financiamiento', perm: 'financing:read' },
    comparaciones: { title: 'Comparaciones y Lista de Espera', perm: 'clients:read' },
    reactivacion: { title: 'Radar de Reactivación', perm: 'clients:read' },
    transferencias: { title: 'Transferencias de Expedientes', perm: 'filetransfers:request' },
    conocimiento: { title: 'Base de Conocimiento', perm: 'knowledge:read' },
    reportes: { title: 'Resumen de rendimiento', perm: 'employee:reports:self' },
    centroReportes: { title: 'Mis reportes comerciales', perm: 'employee:reports:self' },
    perfil: { title: 'Mi perfil', perm: 'employee:profile:self' }
  };

  ns.state = {
    user: null,
    activeModule: 'inicio',
    notifications: { unreadCount: 0, items: [] },
    sse: null,
    pollTimer: null
  };

  function toast(message, type = 'success') {
    const stack = document.getElementById('emp-toasts');
    if (!stack) return;
    const el = document.createElement('div');
    const borderCls = type === 'error' ? 'border-[#DA291C]/60' : 'border-[var(--emp-border)]';
    el.className = `pointer-events-auto emp-card ${borderCls} px-3.5 py-2.5 text-xs shadow-xl flex items-center justify-between gap-3`;
    el.innerHTML = `
      <span class="${type === 'error' ? 'text-[#DA291C] font-medium' : 'text-[var(--emp-text)]'}">${esc(message)}</span>
      <button type="button" class="text-[var(--emp-text-muted)] hover:text-[var(--emp-text)]" aria-label="Cerrar">×</button>
    `;
    el.querySelector('button')?.addEventListener('click', () => el.remove());
    stack.appendChild(el);
    setTimeout(() => el.remove(), 4200);
  }

  function setThemePreference(theme) {
    const target = theme === 'light' ? 'light' : 'dark';
    const currentlyLight = document.documentElement.classList.contains('theme-light');
    if ((target === 'light' && !currentlyLight) || (target === 'dark' && currentlyLight)) {
      const toggleBtn = document.getElementById('theme-toggle');
      if (toggleBtn) {
        toggleBtn.click();
        return;
      }
    }
    if (target === 'light') {
      document.documentElement.classList.add('theme-light');
      document.documentElement.classList.remove('dark');
      document.documentElement.setAttribute('data-theme', 'light');
      localStorage.setItem('aura_theme', 'light');
    } else {
      document.documentElement.classList.remove('theme-light');
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
      localStorage.setItem('aura_theme', 'dark');
    }
  }

  function showPermissionDenied(info = {}) {
    const modal = document.getElementById('emp-permission-modal');
    if (!modal) return;
    document.getElementById('emp-perm-message').textContent = info.message || 'Acceso denegado por RBAC.';
    document.getElementById('emp-perm-action').textContent = info.action || 'Operación restringida';
    document.getElementById('emp-perm-role').textContent = `${info.userRoleName || 'Asesor'} (Nivel ${info.privilegeLevel ?? '—'})`;
    document.getElementById('emp-perm-req').textContent = info.requiredPermission || 'permiso:restringido';
    modal.classList.remove('hidden');
  }

  let modalReturnFocus = null;
  function openModal(eyebrow, title, bodyHtml) {
    const modal = document.getElementById('emp-modal');
    if (!modal) return;
    if (modal.classList.contains('hidden')) modalReturnFocus = document.activeElement;
    document.getElementById('emp-modal-eyebrow').textContent = eyebrow || 'Employee Workspace';
    document.getElementById('emp-modal-title').textContent = title || '';
    document.getElementById('emp-modal-body').innerHTML = bodyHtml || '';
    modal.classList.remove('hidden');
    document.getElementById('emp-modal-close')?.focus();
  }

  function closeModal() {
    const modal = document.getElementById('emp-modal');
    if (!modal || modal.classList.contains('hidden')) return;
    modal.classList.add('hidden');
    const target = modalReturnFocus?.isConnected ? modalReturnFocus : document.querySelector('.emp-nav-btn.is-active');
    target?.focus();
    modalReturnFocus = null;
  }

  function openDrawer({ crumb = [], title = '', headActionsHtml = '', bodyHtml = '' }) {
    const drawer = document.getElementById('emp-drawer');
    if (!drawer) return;
    const crumbEl = document.getElementById('emp-drawer-crumb');
    if (crumbEl) {
      crumbEl.innerHTML = crumb.map((c, idx) =>
        `${idx > 0 ? '<span>/</span>' : ''}<span class="truncate">${esc(c)}</span>`
      ).join('');
    }
    document.getElementById('emp-drawer-title').textContent = title || '';
    document.getElementById('emp-drawer-head-actions').innerHTML = `
      ${headActionsHtml}
      <button id="emp-drawer-close-btn" type="button" class="emp-btn px-2 py-1 text-xs" aria-label="Cerrar panel">Cerrar</button>
    `;
    document.getElementById('emp-drawer-body').innerHTML = bodyHtml || '';
    drawer.classList.remove('hidden');

    document.getElementById('emp-drawer-close-btn')?.addEventListener('click', closeDrawer);
  }

  function closeDrawer() {
    document.getElementById('emp-drawer')?.classList.add('hidden');
  }

  function applyNotificationSnapshot(data) {
    if (!data) return;
    ns.state.notifications = data;
    const unread = Number(data.unreadCount ?? data.count ?? 0);

    const topBadge = document.getElementById('emp-notif-badge');
    if (topBadge) {
      topBadge.textContent = unread > 99 ? '99+' : String(unread);
      topBadge.classList.toggle('hidden', unread <= 0);
      topBadge.closest('button')?.setAttribute('aria-label', unread > 0
        ? `Notificaciones, ${topBadge.textContent} sin leer` : 'Notificaciones');
    }

    const navBadge = document.getElementById('emp-nav-count-notif');
    if (navBadge) {
      navBadge.textContent = String(unread);
      navBadge.classList.toggle('hidden', unread <= 0);
    }

    renderNotificationPopover();
  }

  function renderNotificationPopover() {
    const pop = document.getElementById('emp-notif-popover');
    if (!pop) return;
    const items = (ns.state.notifications?.items || []).slice(0, 6);
    const unread = Number(ns.state.notifications?.unreadCount || 0);

    pop.innerHTML = `
      <div class="flex items-center justify-between border-b border-[var(--emp-border)] pb-2">
        <span class="font-display-emp font-semibold text-xs">Notificaciones (${unread})</span>
        <button id="emp-pop-read-all" type="button" class="text-[11px] text-[var(--emp-blue)] hover:underline" ${unread === 0 ? 'disabled' : ''}>Marcar leídas</button>
      </div>
      <div class="divide-y divide-[var(--emp-border-soft)] max-h-72 overflow-y-auto">
        ${items.length ? items.map((n) => `
          <button type="button" data-pop-notif="${esc(n.id)}" data-pop-mod="${esc(n.module)}" class="w-full text-left py-2 px-1 hover:bg-[var(--emp-surface-2)] rounded flex items-start gap-2 bg-transparent border-0 cursor-pointer text-[var(--emp-text)]">
            <span class="w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${n.read ? 'bg-[var(--emp-border)]' : 'bg-[#DA291C]'}"></span>
            <span class="min-w-0 flex-1">
              <span class="block text-xs font-medium truncate">${esc(n.title)}</span>
              <span class="block text-[11px] text-[var(--emp-text-muted)] truncate">${esc(n.message)}</span>
              <span class="block font-mono-emp text-[10px] text-[var(--emp-text-muted)] mt-0.5">${esc(formatRelativeTime(n.at))}</span>
            </span>
          </button>
        `).join('') : `<p class="text-xs text-[var(--emp-text-muted)] py-5 text-center">Sin alertas recientes.</p>`}
      </div>
      <div class="pt-2 border-t border-[var(--emp-border)]">
        <button id="emp-pop-open-all" type="button" class="emp-btn w-full text-xs">Ver centro de notificaciones</button>
      </div>
    `;

    pop.querySelector('#emp-pop-read-all')?.addEventListener('click', async () => {
      const data = await api('/api/empleado/notifications/read-all', { method: 'POST' });
      applyNotificationSnapshot(data);
    });
    pop.querySelector('#emp-pop-open-all')?.addEventListener('click', () => {
      pop.classList.add('hidden');
      navigate('notificaciones');
    });
    pop.querySelectorAll('[data-pop-notif]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-pop-notif');
        const modMap = { consultas: 'consultas', citas: 'agenda', reservas: 'reservas', ventas: 'ventas', financiamiento: 'financiamiento', autorizaciones: 'autorizaciones', oportunidades: 'oportunidades',
          cotizaciones:'cotizaciones',posventa:'clientes',clientes:'clientes',listaEspera:'comparaciones' };
        const mod = modMap[btn.getAttribute('data-pop-mod')] || 'notificaciones';
        pop.classList.add('hidden');
        await api(`/api/empleado/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' }).catch(() => {});
        if(btn.getAttribute('data-pop-mod')==='experiencia'){
          ns.state.experienceOpen=true;
          navigate('cotizaciones');
        }else navigate(mod);
      });
    });
  }

  async function refreshSidebarCounters() {
    try {
      const dash = await api('/api/empleado/dashboard?days=30', { silent403: true });
      const k = dash.kpis || {};
      const inqCount = Number(k.pendingInquiriesCount || 0);
      const agCount = Number(k.todayAppointmentsCount || 0);

      const inqEl = document.getElementById('emp-nav-count-inquiries');
      if (inqEl) {
        inqEl.textContent = String(inqCount);
        inqEl.classList.toggle('hidden', inqCount <= 0);
      }

      const agEl = document.getElementById('emp-nav-count-agenda');
      if (agEl) {
        agEl.textContent = String(agCount);
        agEl.classList.toggle('hidden', agCount <= 0);
      }
    } catch {
      // Silencio intencional en refresco secundario
    }
  }

  function startRealtimeStreams() {
    stopRealtimeStreams();
    api('/api/empleado/notifications', { silent403: true })
      .then(applyNotificationSnapshot)
      .catch(() => {});

    if (typeof EventSource !== 'undefined') {
      try {
        const es = new EventSource('/api/empleado/notifications/stream');
        es.addEventListener('snapshot', (e) => {
          try {
            applyNotificationSnapshot(JSON.parse(e.data));
          } catch {}
        });
        es.addEventListener('notification', () => {
          api('/api/empleado/notifications', { silent403: true }).then(applyNotificationSnapshot).catch(() => {});
          refreshSidebarCounters();
        });
        ns.state.sse = es;
      } catch {}
    }
    ns.state.pollTimer = setInterval(() => {
      refreshSidebarCounters();
      if (!ns.state.sse || ns.state.sse.readyState !== EventSource.OPEN) {
        api('/api/empleado/notifications', { silent403: true }).then(applyNotificationSnapshot).catch(() => {});
      }
    }, 45000);
  }

  function stopRealtimeStreams() {
    if (ns.state.sse) {
      ns.state.sse.close();
      ns.state.sse = null;
    }
    if (ns.state.pollTimer) {
      clearInterval(ns.state.pollTimer);
      ns.state.pollTimer = null;
    }
  }

  function syncTopbarUser() {
    const u = ns.state.user;
    if (!u) return;
    const initials = String(u.name || 'AS')
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((x) => x[0].toUpperCase())
      .join('');
    document.getElementById('emp-user-avatar').textContent = initials || 'AS';
    document.getElementById('emp-user-name').textContent = u.name || 'Asesor';
    document.getElementById('emp-user-role').textContent = u.title || u.roleName || 'Asesor Concierge';
    document.getElementById('emp-menu-email').textContent = u.email || '';

    const branchMap = {
      'santo-domingo': 'Santo Domingo · Atelier Piantini',
      santiago: 'Santiago · Villa Olga',
      'punta-cana': 'Punta Cana · Showroom Este',
      'la-vega': 'La Vega · Centro Norte'
    };
    const branchLabel = branchMap[String(u.sedeId || 'santo-domingo').toLowerCase()] || 'Santo Domingo · Atelier';
    document.getElementById('emp-sidebar-branch').textContent = branchLabel;
    document.getElementById('emp-menu-branch').textContent = branchLabel;

    const isAdmin = u.role === 'ADMIN';
    document.getElementById('emp-admin-preview-badge')?.classList.toggle('hidden', !isAdmin);
    document.getElementById('emp-menu-admin-link')?.classList.toggle('hidden', !isAdmin);
  }

  async function navigate(modName) {
    const key = MODULE_META[modName] ? modName : 'inicio';
    ns.state.activeModule = key;

    document.querySelectorAll('#emp-nav-list [data-emp-module]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-emp-module') === key);
    });

    const titleEl = document.getElementById('emp-topbar-title');
    if (titleEl) titleEl.textContent = MODULE_META[key].title;

    // Cerrar menú móvil si estaba abierto
    document.getElementById('emp-sidebar')?.classList.remove('is-mobile-open');
    document.getElementById('emp-mobile-backdrop')?.classList.add('hidden');

    try {
      window.location.hash = key;
    } catch {}

    const previous = document.getElementById('emp-viewport');
    if (!previous) return;
    const viewport = previous.cloneNode(false);
    previous.replaceWith(viewport);
    viewport.innerHTML = renderLoadingSkeleton(`Cargando ${MODULE_META[key].title}...`);

    const renderer = ns.modules?.[key];
    if (typeof renderer === 'function') {
      await renderer(viewport);
    }
    if (viewport.isConnected) refreshSidebarCounters();
  }

  function reload() {
    return navigate(ns.state.activeModule || 'inicio');
  }

  function showLoginView(errMsg = '', roleNotice = null) {
    stopRealtimeStreams();
    document.getElementById('emp-app-view')?.classList.add('hidden');
    document.getElementById('emp-login-view')?.classList.remove('hidden');

    const errEl = document.getElementById('emp-login-error');
    if (errEl) {
      if (errMsg) {
        errEl.textContent = errMsg;
        errEl.classList.remove('hidden');
      } else {
        errEl.classList.add('hidden');
      }
    }

    const noticeEl = document.getElementById('emp-role-notice');
    if (noticeEl) {
      if (roleNotice) {
        document.getElementById('emp-role-notice-text').textContent = roleNotice.text;
        const link = document.getElementById('emp-role-notice-link');
        link.href = roleNotice.href;
        link.textContent = roleNotice.linkLabel;
        noticeEl.classList.remove('hidden');
      } else {
        noticeEl.classList.add('hidden');
      }
    }
  }

  function showAppView(user) {
    ns.state.user = user;
    document.getElementById('emp-login-view')?.classList.add('hidden');
    document.getElementById('emp-app-view')?.classList.remove('hidden');
    if (user.themePreference === 'light' || user.themePreference === 'dark') {
      if (!localStorage.getItem('aura_theme')) {
        setThemePreference(user.themePreference);
      }
    }
    syncTopbarUser();
    startRealtimeStreams();

    const hashMod = (window.location.hash || '').replace(/^#/, '');
    const initial = MODULE_META[hashMod] ? hashMod : 'inicio';
    navigate(initial);
  }

  async function logout() {
    stopRealtimeStreams();
    try {
      await api('/api/auth/logout', { method: 'POST', silent403: true });
    } catch {}
    clearSessionToken();
    ns.state.user = null;
    closeDrawer();
    closeModal();
    showLoginView();
  }

  /* =========================================================================
     COMMAND PALETTE (⌘K / /)
     ========================================================================= */
  let cmdkCache = null;

  async function openCommandPalette() {
    const cmdk = document.getElementById('emp-cmdk');
    const input = document.getElementById('emp-cmdk-input');
    if (!cmdk || !input) return;
    cmdk.classList.remove('hidden');
    input.value = '';
    input.focus();
    renderCmdkResults('');

    if (!cmdkCache) {
      try {
        const [veh, cli, inq, res] = await Promise.all([
          api('/api/empleado/vehicles', { silent403: true }).catch(() => ({ vehicles: [] })),
          api('/api/empleado/clients', { silent403: true }).catch(() => ({ clients: [] })),
          api('/api/empleado/inquiries', { silent403: true }).catch(() => ({ inquiries: [] })),
          api('/api/empleado/reservations', { silent403: true }).catch(() => ({ reservations: [] }))
        ]);
        cmdkCache = {
          vehicles: veh.vehicles || [],
          clients: cli.clients || [],
          inquiries: inq.inquiries || [],
          reservations: res.reservations || []
        };
        renderCmdkResults(input.value);
      } catch {}
    }
  }

  function closeCommandPalette() {
    document.getElementById('emp-cmdk')?.classList.add('hidden');
  }

  function renderCmdkResults(query) {
    const box = document.getElementById('emp-cmdk-results');
    if (!box) return;
    const q = String(query || '').trim().toLowerCase();

    const rows = [];
    Object.entries(MODULE_META).forEach(([key, meta]) => {
      if (!q || meta.title.toLowerCase().includes(q) || key.includes(q)) {
        rows.push({ group: 'Navegación', label: meta.title, sub: 'Abrir módulo', type: 'mod', id: key });
      }
    });

    if (cmdkCache) {
      cmdkCache.clients
        .filter((c) => !q || `${c.name} ${c.email} ${c.phone}`.toLowerCase().includes(q))
        .slice(0, 4)
        .forEach((c) => rows.push({ group: 'Clientes', label: c.name, sub: `${c.email} · ${c.segment}`, type: 'client', id: c.id }));

      cmdkCache.vehicles
        .filter((v) => !q || `${v.title} ${v.sku} ${v.brand}`.toLowerCase().includes(q))
        .slice(0, 4)
        .forEach((v) => rows.push({ group: 'Inventario', label: v.title, sub: `${v.sku} · ${v.status}`, type: 'vehicle', id: v.id, data: v }));

      cmdkCache.inquiries
        .filter((i) => !q || `${i.code} ${i.clientName} ${i.vehicleTitle}`.toLowerCase().includes(q))
        .slice(0, 3)
        .forEach((i) => rows.push({ group: 'Consultas', label: `${i.code} · ${i.clientName}`, sub: `${i.vehicleTitle} (${i.status})`, type: 'inquiry', id: i.id }));

      cmdkCache.reservations
        .filter((r) => !q || `${r.code} ${r.clientName} ${r.vehicleTitle}`.toLowerCase().includes(q))
        .slice(0, 3)
        .forEach((r) => rows.push({ group: 'Reservas', label: `${r.code} · ${r.vehicleTitle}`, sub: `${r.clientName} (${r.status})`, type: 'reservation', id: r.id }));
    }

    box.innerHTML = rows.length ? rows.slice(0, 14).map((item, idx) => `
      <button type="button" data-cmdk-idx="${idx}" class="w-full text-left px-3 py-2 rounded-md hover:bg-[var(--emp-surface-2)] flex items-center justify-between gap-3 bg-transparent border-0 cursor-pointer text-[var(--emp-text)]">
        <span class="min-w-0">
          <span class="block text-xs font-medium truncate">${esc(item.label)}</span>
          <span class="block text-[11px] text-[var(--emp-text-muted)] truncate">${esc(item.sub)}</span>
        </span>
        <span class="emp-tag text-[10px] shrink-0">${esc(item.group)}</span>
      </button>
    `).join('') : `<p class="text-xs text-[var(--emp-text-muted)] py-6 text-center">Sin resultados para "${esc(query)}".</p>`;

    box.querySelectorAll('[data-cmdk-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = rows[Number(btn.getAttribute('data-cmdk-idx'))];
        closeCommandPalette();
        if (!item) return;
        if (item.type === 'mod') navigate(item.id);
        else if (item.type === 'client') navigate('clientes').then(() => ns.crmActions?.openClientDrawer?.(item.id));
        else if (item.type === 'vehicle') navigate('inventario').then(() => ns.homeActions?.openVehicleDetailDrawer?.(item.data));
        else if (item.type === 'inquiry') navigate('consultas').then(() => ns.crmActions?.openInquiryDrawer?.(item.id));
        else if (item.type === 'reservation') navigate('reservas').then(() => ns.opsActions?.openReservationDrawer?.(item.id));
      });
    });
  }

  /* =========================================================================
     BOOTSTRAP & EVENT LISTENERS GLOBALES
     ========================================================================= */
  async function bootstrap() {
    try {
      const me = await api('/api/auth/me', { silent403: true });
      const user = me?.user;
      if (!user) {
        showLoginView();
        return;
      }
      if (user.role === 'ASESOR_CONCIERGE' || user.role === 'ADMIN') {
        showAppView(user);
        return;
      }
      if (user.role === 'INSPECTOR_TECNICO') {
        showLoginView('', {
          text: `Sesión activa como ${user.roleName}. El Employee Workspace comercial es exclusivo para Asesores Concierge.`,
          href: 'admin.html',
          linkLabel: 'Ir al Panel Técnico →'
        });
        return;
      }
      showLoginView('', {
        text: `Sesión activa como ${user.roleName}. Esta herramienta interna no está habilitada para clientes públicos.`,
        href: 'index.html',
        linkLabel: 'Volver al sitio público →'
      });
    } catch {
      showLoginView();
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    // Theme toggle del login conectado al theme switcher principal
    document.getElementById('emp-login-theme-toggle')?.addEventListener('click', () => {
      const next = document.documentElement.classList.contains('theme-light') ? 'dark' : 'light';
      setThemePreference(next);
    });

    // Toggle ver/ocultar contraseña reutilizable (ojo abierto / ojo tachado)
    const EYE_OPEN = '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>';
    const EYE_OFF = '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"/></svg>';
    function bindEmpEye(btnId, inpId) {
      const btn = document.getElementById(btnId);
      const inp = document.getElementById(inpId);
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
    bindEmpEye('emp-toggle-pwd', 'emp-login-password');
    bindEmpEye('emp-eye-reset-new', 'emp-reset-new-pwd');
    bindEmpEye('emp-eye-reset-confirm', 'emp-reset-confirm-pwd');

    function evalEmpPwd(value) {
      const checks = AuraForms.passwordChecks(value);
      return { ok: checks.len && checks.bytes };
    }

    const empLoginForm = document.getElementById('emp-login-form');
    const empResetBox = document.getElementById('emp-reset-box');
    const empResetReqForm = document.getElementById('emp-reset-req-form');
    const empResetConfirmForm = document.getElementById('emp-reset-confirm-form');
    const empResetFb = document.getElementById('emp-reset-feedback');

    function setEmpResetFeedback(msg = '', isError = false) {
      if (!empResetFb) return;
      if (!msg) {
        empResetFb.classList.add('hidden');
        return;
      }
      empResetFb.textContent = msg;
      empResetFb.className = `p-2.5 rounded-md border text-xs font-mono-emp ${
        isError
          ? 'bg-[#DA291C]/10 border-[#DA291C]/40 text-[#DA291C]'
          : 'bg-[#28CD41]/10 border-[#28CD41]/40 text-[#28CD41]'
      }`;
      empResetFb.classList.remove('hidden');
    }

    function openEmpResetBox(step = 1, presetToken = '') {
      document.getElementById('emp-login-error')?.classList.add('hidden');
      empLoginForm?.classList.add('hidden');
      empResetBox?.classList.remove('hidden');
      setEmpResetFeedback('');
      if (step === 2) {
        empResetReqForm?.classList.add('hidden');
        empResetConfirmForm?.classList.remove('hidden');
        const tokInp = document.getElementById('emp-reset-token');
        if (tokInp && presetToken) tokInp.value = presetToken;
      } else {
        empResetConfirmForm?.classList.add('hidden');
        empResetReqForm?.classList.remove('hidden');
        const loginEmail = document.getElementById('emp-login-email')?.value.trim();
        const reqEmail = document.getElementById('emp-reset-email');
        if (reqEmail && loginEmail && !reqEmail.value) reqEmail.value = loginEmail;
      }
    }

    function closeEmpResetBox() {
      empResetBox?.classList.add('hidden');
      empLoginForm?.classList.remove('hidden');
      setEmpResetFeedback('');
    }

    document.getElementById('emp-forgot-pwd-btn')?.addEventListener('click', () => openEmpResetBox(1));
    document.getElementById('emp-reset-back-btn')?.addEventListener('click', closeEmpResetBox);
    document.getElementById('emp-reset-go-step2')?.addEventListener('click', () => openEmpResetBox(2));
    document.getElementById('emp-reset-go-step1')?.addEventListener('click', () => openEmpResetBox(1));

    empResetReqForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      setEmpResetFeedback('');
      const email = document.getElementById('emp-reset-email')?.value.trim() || '';
      const btn = document.getElementById('emp-reset-req-submit');
      if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email)) {
        setEmpResetFeedback('Ingrese un correo corporativo válido.', true);
        return;
      }
      if (btn) btn.disabled = true;
      try {
        const res = await api('/api/auth/forgot-password', {
          method: 'POST',
          silent403: true,
          body: JSON.stringify({ email })
        });
        setEmpResetFeedback(res.message || 'Si el correo existe, enviamos el enlace de recuperación.', false);
      } catch (err) {
        setEmpResetFeedback(err.message || 'No se pudo procesar la solicitud.', true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    empResetConfirmForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      setEmpResetFeedback('');
      const token = document.getElementById('emp-reset-token')?.value.trim() || '';
      const newPassword = document.getElementById('emp-reset-new-pwd')?.value || '';
      const confirmPassword = document.getElementById('emp-reset-confirm-pwd')?.value || '';
      const btn = document.getElementById('emp-reset-confirm-submit');

      if (token.length < 16) {
        setEmpResetFeedback('Ingrese un token de recuperación válido.', true);
        return;
      }
      if (!evalEmpPwd(newPassword).ok) {
        setEmpResetFeedback('Usa una contraseña de al menos 8 caracteres y hasta 72 bytes.', true);
        return;
      }
      if (newPassword !== confirmPassword) {
        setEmpResetFeedback('Las contraseñas no coinciden.', true);
        return;
      }
      if (btn) btn.disabled = true;
      try {
        const res = await api('/api/auth/reset-password', {
          method: 'POST',
          silent403: true,
          body: JSON.stringify({ token, newPassword })
        });
        empResetConfirmForm.reset();
        updateEmpRules('');
        closeEmpResetBox();
        const errBox = document.getElementById('emp-login-error');
        if (errBox) {
          errBox.textContent = res.message || 'Contraseña actualizada. Ya puede iniciar sesión.';
          errBox.className = 'p-3 rounded-md bg-[#28CD41]/10 border border-[#28CD41]/40 text-xs font-mono-emp text-[#28CD41]';
          errBox.classList.remove('hidden');
        }
      } catch (err) {
        setEmpResetFeedback(err.message || 'No se pudo restablecer la contraseña.', true);
      } finally {
        if (btn) btn.disabled = false;
      }
    });

    try {
      const urlParams = new URLSearchParams(window.location.search);
      const urlResetTok = (urlParams.get('resetToken') || urlParams.get('token') || '').trim();
      if (urlResetTok) {
        openEmpResetBox(2, urlResetTok);
        urlParams.delete('resetToken');
        urlParams.delete('token');
        const nextUrl = `${window.location.pathname}${urlParams.toString() ? `?${urlParams.toString()}` : ''}${window.location.hash || ''}`;
        window.history.replaceState({}, document.title, nextUrl);
        api(`/api/auth/reset-password/verify?token=${encodeURIComponent(urlResetTok)}`, { silent403: true })
          .then((info) => {
            if (info?.valid) {
              setEmpResetFeedback(`Enlace válido para ${info.maskedEmail || 'su cuenta'}. Defina su nueva contraseña.`, false);
            } else {
              setEmpResetFeedback('El enlace o token ha expirado o ya fue utilizado.', true);
            }
          })
          .catch(() => {
            setEmpResetFeedback('El enlace o token ha expirado o ya fue utilizado.', true);
          });
      }
    } catch {}

    // Submit Login
    document.getElementById('emp-login-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('emp-login-error');
      errBox?.classList.add('hidden');
      const email = document.getElementById('emp-login-email')?.value?.trim() || '';
      const password = document.getElementById('emp-login-password')?.value || '';

      if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email)) {
        if (errBox) {
          errBox.textContent = 'Ingrese un correo corporativo válido.';
          errBox.classList.remove('hidden');
        }
        return;
      }
      if (!password) {
        if (errBox) {
          errBox.textContent = 'Ingrese su contraseña.';
          errBox.classList.remove('hidden');
        }
        return;
      }

      const submitBtn = document.getElementById('emp-login-submit');
      if (submitBtn) submitBtn.disabled = true;

      try {
        const res = await api('/api/auth/login', {
          method: 'POST',
          silent403: true,
          body: JSON.stringify({ email, password })
        });
        const user = res?.user;
        if (!user) throw new Error('Respuesta inválida del servidor.');
        if (res.token) saveSessionToken(res.token);

        if (user.role === 'ADMIN' || user.role === 'INSPECTOR_TECNICO') {
          window.location.href = user.redirectTo || 'admin.html';
          return;
        }
        if (user.role !== 'ASESOR_CONCIERGE') {
          showLoginView('', {
            text: `La cuenta ${user.email} pertenece al perfil ${user.roleName} y no tiene acceso al Employee Workspace.`,
            href: 'index.html',
            linkLabel: 'Ir al catálogo público →'
          });
          return;
        }
        showAppView(user);
      } catch (err) {
        if (errBox) {
          errBox.textContent = err.message || 'Credenciales inválidas.';
          errBox.classList.remove('hidden');
        }
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    document.getElementById('emp-role-switch-logout')?.addEventListener('click', logout);
    document.getElementById('emp-sidebar-logout')?.addEventListener('click', logout);
    document.getElementById('emp-menu-logout')?.addEventListener('click', logout);

    // Navegación del sidebar
    document.querySelectorAll('[data-emp-module]').forEach((btn) => {
      btn.addEventListener('click', () => navigate(btn.getAttribute('data-emp-module')));
    });

    // Sidebar colapsable + móvil
    document.getElementById('emp-sidebar-collapse')?.addEventListener('click', () => {
      document.getElementById('emp-app-view')?.classList.toggle('is-collapsed');
    });
    document.getElementById('emp-mobile-open')?.addEventListener('click', () => {
      document.getElementById('emp-sidebar')?.classList.add('is-mobile-open');
      document.getElementById('emp-mobile-backdrop')?.classList.remove('hidden');
    });
    const closeMobileNav = () => {
      document.getElementById('emp-sidebar')?.classList.remove('is-mobile-open');
      document.getElementById('emp-mobile-backdrop')?.classList.add('hidden');
    };
    document.getElementById('emp-mobile-close')?.addEventListener('click', closeMobileNav);
    document.getElementById('emp-mobile-backdrop')?.addEventListener('click', closeMobileNav);

    // Topbar popovers & modales
    document.getElementById('emp-notif-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      document.getElementById('emp-profile-menu')?.classList.add('hidden');
      document.getElementById('emp-notif-popover')?.classList.toggle('hidden');
    });

    document.getElementById('emp-profile-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      document.getElementById('emp-notif-popover')?.classList.add('hidden');
      document.getElementById('emp-profile-menu')?.classList.toggle('hidden');
    });

    document.getElementById('emp-menu-go-profile')?.addEventListener('click', () => {
      document.getElementById('emp-profile-menu')?.classList.add('hidden');
      navigate('perfil');
    });

    document.addEventListener('click', (e) => {
      const pop = document.getElementById('emp-notif-popover');
      const menu = document.getElementById('emp-profile-menu');
      if (pop && !pop.contains(e.target) && !e.target.closest('#emp-notif-btn')) pop.classList.add('hidden');
      if (menu && !menu.contains(e.target) && !e.target.closest('#emp-profile-btn')) menu.classList.add('hidden');
    });

    // Cerrar drawer/modal con backdrop o botón
    document.getElementById('emp-drawer')?.addEventListener('click', (e) => {
      if (e.target.id === 'emp-drawer') closeDrawer();
    });
    document.getElementById('emp-modal-close')?.addEventListener('click', closeModal);
    document.getElementById('emp-modal')?.addEventListener('keydown', event => {
      if (event.key !== 'Tab') return;
      const controls = [...event.currentTarget.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])')]
        .filter(control => !control.disabled && control.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
    document.getElementById('emp-modal')?.addEventListener('click', (e) => {
      if (e.target.id === 'emp-modal') closeModal();
    });
    document.getElementById('emp-perm-close')?.addEventListener('click', () => {
      document.getElementById('emp-permission-modal')?.classList.add('hidden');
    });

    // Command Palette
    document.getElementById('emp-open-cmdk')?.addEventListener('click', openCommandPalette);
    document.getElementById('emp-topbar-search-btn')?.addEventListener('click', openCommandPalette);
    document.getElementById('emp-cmdk')?.addEventListener('click', (e) => {
      if (e.target.id === 'emp-cmdk') closeCommandPalette();
    });
    document.getElementById('emp-cmdk-input')?.addEventListener('input', (e) => {
      renderCmdkResults(e.target.value);
    });

    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (ns.state.user) openCommandPalette();
      } else if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
        if (ns.state.user) {
          e.preventDefault();
          openCommandPalette();
        }
      } else if (e.key === 'Escape') {
        closeCommandPalette();
        closeModal();
        closeDrawer();
      }
    });

    bootstrap();
  });

  ns.navigate = navigate;
  ns.reload = reload;
  ns.toast = toast;
  ns.setThemePreference = setThemePreference;
  ns.showLoginView = showLoginView;
  ns.showPermissionDenied = showPermissionDenied;
  ns.openModal = openModal;
  ns.closeModal = closeModal;
  ns.openDrawer = openDrawer;
  ns.closeDrawer = closeDrawer;
  ns.applyNotificationSnapshot = applyNotificationSnapshot;
  ns.syncTopbarUser = syncTopbarUser;
  ns.logout = logout;
})(window.AuraEmployee);
