/**
 * AURA MOTORS — EMPLOYEE WORKSPACE API CLIENT & UTILITIES
 */
window.AuraEmployee = window.AuraEmployee || {};

(function (ns) {
  const inflightLocks = new Set();
  let memToken = '';

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRd(num) {
    const n = Number(num) || 0;
    return `RD$ ${Math.round(n).toLocaleString('en-US')}`;
  }

  function formatUsd(num) {
    const n = Number(num) || 0;
    return `US$ ${Math.round(n).toLocaleString('en-US')}`;
  }

  function formatCompactRd(num) {
    const n = Number(num) || 0;
    if (n >= 1000000) return `RD$ ${(n / 1000000).toFixed(2)}M`;
    if (n >= 1000) return `RD$ ${(n / 1000).toFixed(0)}K`;
    return `RD$ ${Math.round(n)}`;
  }

  function formatDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('es-DO', { year: 'numeric', month: 'short', day: '2-digit' });
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('es-DO', {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatRelativeTime(iso) {
    const ms = Date.now() - new Date(iso).getTime();
    if (Number.isNaN(ms)) return '—';
    if (ms < 0) {
      const aheadMin = Math.round(Math.abs(ms) / 60000);
      if (aheadMin < 60) return `en ${aheadMin} min`;
      const aheadHr = Math.round(aheadMin / 60);
      if (aheadHr < 24) return `en ${aheadHr} h`;
      return `en ${Math.round(aheadHr / 24)} d`;
    }
    const sec = Math.floor(ms / 1000);
    if (sec < 60) return 'ahora';
    const min = Math.floor(sec / 60);
    if (min < 60) return `hace ${min} min`;
    const hrs = Math.floor(min / 60);
    if (hrs < 24) return `hace ${hrs} h`;
    return `hace ${Math.floor(hrs / 24)} d`;
  }

  function statusTag(status) {
    const s = String(status || '').trim();
    const map = {
      Disponible: { cls: 'emp-tag--green', dot: '#22C55E' },
      Completada: { cls: 'emp-tag--green', dot: '#22C55E' },
      Confirmada: { cls: 'emp-tag--green', dot: '#22C55E' },
      'Aprobado por Banco': { cls: 'emp-tag--green', dot: '#22C55E' },
      'Cerrada / Convertida': { cls: 'emp-tag--green', dot: '#22C55E' },
      'Convertida en Venta': { cls: 'emp-tag--green', dot: '#22C55E' },
      Reservado: { cls: 'emp-tag--amber', dot: '#EAB308' },
      Activa: { cls: 'emp-tag--amber', dot: '#EAB308' },
      'En Seguimiento': { cls: 'emp-tag--blue', dot: '#2563EB' },
      'Cotización Enviada': { cls: 'emp-tag--blue', dot: '#2563EB' },
      Programada: { cls: 'emp-tag--blue', dot: '#2563EB' },
      Reprogramada: { cls: 'emp-tag--amber', dot: '#EAB308' },
      'Pre-calificado': { cls: 'emp-tag--blue', dot: '#2563EB' },
      'En Evaluación Bancaria': { cls: 'emp-tag--amber', dot: '#EAB308' },
      Vendido: { cls: 'emp-tag--red', dot: '#DA291C' },
      Nueva: { cls: 'emp-tag--red', dot: '#DA291C' },
      Rechazado: { cls: 'emp-tag--red', dot: '#DA291C' },
      Cancelada: { cls: '', dot: '#7C8290' },
      Descartada: { cls: '', dot: '#7C8290' },
      Oculto: { cls: '', dot: '#7C8290' },
      'En Preparación': { cls: '', dot: '#7C8290' },
      'Simulación Pública': { cls: '', dot: '#7C8290' }
    };
    const meta = map[s] || { cls: '', dot: '#7C8290' };
    return `<span class="emp-tag ${meta.cls}"><span class="emp-tag-dot" style="background:${meta.dot}"></span><span>${esc(s)}</span></span>`;
  }

  function hasPerm(perm) {
    const user = ns.state?.user;
    return Boolean(user && Array.isArray(user.permissions) && user.permissions.includes(perm));
  }

  function saveSessionToken(token) {
    if (token) memToken = String(token);
  }

  function getSessionToken() {
    return memToken;
  }

  function clearSessionToken() {
    memToken = '';
    try { sessionStorage.removeItem('aura_session_token'); } catch {}
    try { localStorage.removeItem('aura_session_token'); } catch {}
  }

  function getAuthHeaders(extra = {}) {
    const base = { 'X-Requested-With': 'XMLHttpRequest', ...extra };
    return memToken ? { Authorization: `Bearer ${memToken}`, ...base } : base;
  }

  async function api(path, options = {}) {
    const { silent403 = false, ...fetchOpts } = options;
    const headers = getAuthHeaders({ 'Content-Type': 'application/json', ...(fetchOpts.headers || {}) });
    const res = await fetch(path, {
      credentials: 'same-origin',
      ...fetchOpts,
      headers
    });
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json() : await res.text();

    if (!res.ok) {
      if (res.status === 401 && path.startsWith('/api/empleado')) {
        clearSessionToken();
        if (ns.state) ns.state.user = null;
        if (typeof ns.showLoginView === 'function') {
          ns.showLoginView('Su sesión expiró. Inicie sesión nuevamente.');
        }
      }
      if (res.status === 403 && !silent403 && typeof ns.showPermissionDenied === 'function') {
        const payload = typeof data === 'object' && data !== null ? data : {};
        ns.showPermissionDenied({
          action: payload.action || 'Operación restringida',
          requiredPermission: payload.requiredPermission || 'permiso:restringido',
          userRoleName: payload.userRoleName || ns.state?.user?.roleName,
          privilegeLevel: payload.privilegeLevel ?? ns.state?.user?.privilegeLevel,
          message: payload.error || 'No posee los permisos necesarios para realizar esta acción.'
        });
      }
      const err = new Error((data && data.error) || `Error ${res.status} en la solicitud.`);
      err.status = res.status;
      err.code = data?.code || null;
      err.data = data;
      throw err;
    }
    return data;
  }

  async function withLock(key, fn) {
    if (inflightLocks.has(key)) return null;
    inflightLocks.add(key);
    try {
      return await fn();
    } finally {
      inflightLocks.delete(key);
    }
  }

  function renderLoadingSkeleton(label = 'Cargando vista...') {
    return `
      <div class="space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          ${[1, 2, 3, 4].map(() => `<div class="emp-card p-4 h-24 opacity-60"></div>`).join('')}
        </div>
        <div class="emp-card p-10 text-center text-xs text-[var(--emp-text-muted)]">${esc(label)}</div>
      </div>
    `;
  }

  function renderEmptyState(title, subtitle, actionHtml = '') {
    return `
      <div class="emp-card p-10 text-center space-y-2.5">
        <h3 class="font-display-emp font-semibold text-base">${esc(title)}</h3>
        <p class="text-xs text-[var(--emp-text-muted)] max-w-md mx-auto">${esc(subtitle)}</p>
        ${actionHtml ? `<div class="pt-2">${actionHtml}</div>` : ''}
      </div>
    `;
  }

  function renderErrorState(message, retryAction = '') {
    return `
      <div class="emp-card p-8 border-[#DA291C]/40 text-center space-y-2.5">
        <span class="font-mono-emp text-[10px] uppercase tracking-wider text-[#DA291C]">Error de sincronización</span>
        <h3 class="font-display-emp font-semibold text-base">No se pudo cargar la vista</h3>
        <p class="text-xs text-[var(--emp-text-muted)]">${esc(message)}</p>
        ${retryAction ? `<button type="button" onclick="${retryAction}" class="emp-btn emp-btn-primary">Reintentar</button>` : ''}
      </div>
    `;
  }

  ns.utils = {
    esc,
    formatRd,
    formatUsd,
    formatCompactRd,
    formatDate,
    formatDateTime,
    formatRelativeTime,
    statusTag,
    hasPerm,
    saveSessionToken,
    getSessionToken,
    clearSessionToken,
    api,
    withLock,
    renderLoadingSkeleton,
    renderEmptyState,
    renderErrorState
  };
})(window.AuraEmployee);
