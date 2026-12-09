/**
 * AURA MOTORS — ADMIN API CLIENT & SHARED UTILITIES (RBAC 3FN + SESSION SECURITY)
 */
window.AuraAdmin = window.AuraAdmin || {};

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

  function formatCompactRd(num) {
    const n = Number(num) || 0;
    if (n >= 1000000) return `RD$ ${(n / 1000000).toFixed(1)}M`;
    if (n >= 1000) return `RD$ ${(n / 1000).toFixed(0)}K`;
    return `RD$ ${n}`;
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

  function statusBadge(status) {
    const s = String(status || '').trim();
    const map = {
      Disponible: 'adm-badge-green',
      Completada: 'adm-badge-green',
      Confirmada: 'adm-badge-green',
      'Aprobado por Banco': 'adm-badge-green',
      'Cerrada / Convertida': 'adm-badge-green',
      'Convertida en Venta': 'adm-badge-green',
      Reservado: 'adm-badge-gold',
      Activa: 'adm-badge-gold',
      'En Seguimiento': 'adm-badge-gold',
      Programada: 'adm-badge-gold',
      Reprogramada: 'adm-badge-gold',
      'Pre-calificado': 'adm-badge-gold',
      'En Evaluación Bancaria': 'adm-badge-gold',
      Vendido: 'adm-badge-red',
      Nueva: 'adm-badge-red',
      Rechazado: 'adm-badge-red',
      Cancelada: 'adm-badge-muted',
      Oculto: 'adm-badge-muted',
      Descartada: 'adm-badge-muted',
      'En Preparación': 'adm-badge-muted',
      'Simulación Pública': 'adm-badge-muted'
    };
    const cls = map[s] || 'adm-badge-muted';
    return `<span class="adm-badge ${cls}">${esc(s)}</span>`;
  }

  function hasPerm(perm) {
    const user = ns.state?.user;
    if (!user || !Array.isArray(user.permissions)) return false;
    return user.permissions.includes(perm);
  }

  function guardPerm(perm, actionLabel = 'Realizar esta operación', requiredRolesHint = '') {
    if (hasPerm(perm)) return true;
    const u = ns.state?.user;
    const hintSuffix = requiredRolesHint ? ` Requiere perfil autorizado (${requiredRolesHint}).` : '';
    if (typeof ns.showPermissionDenied === 'function') {
      ns.showPermissionDenied({
        action: actionLabel,
        requiredPermission: perm,
        userRole: u?.role || 'SIN_SESION',
        userRoleName: u?.roleName || 'Usuario',
        privilegeLevel: u?.privilegeLevel ?? 0,
        message: `No puede realizar la acción "${actionLabel}" porque no posee los permisos necesarios.${hintSuffix}`
      });
    }
    return false;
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
    const config = {
      credentials: 'same-origin',
      ...fetchOpts,
      headers
    };
    const res = await fetch(path, config);
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json() : await res.text();
    if (!res.ok) {
      if (res.status === 401 && path.startsWith('/api/admin')) {
        clearSessionToken();
        if (ns.state) ns.state.user = null;
        if (typeof ns.showLoginView === 'function') {
          ns.showLoginView('Su sesión expiró o no pudo validarse. Inicie sesión nuevamente.');
        }
      }
      if (res.status === 403 && !silent403 && typeof ns.showPermissionDenied === 'function') {
        const payload = typeof data === 'object' && data !== null ? data : {};
        ns.showPermissionDenied({
          action: payload.action || 'Operación restringida',
          requiredPermission: payload.requiredPermission || 'permiso:restringido',
          userRole: payload.userRole || ns.state?.user?.role,
          userRoleName: payload.userRoleName || ns.state?.user?.roleName,
          privilegeLevel: payload.privilegeLevel ?? ns.state?.user?.privilegeLevel,
          message: payload.error || 'No puede realizar esta acción porque no posee los permisos necesarios.'
        });
      }
      const msg = (data && data.error) || `Error ${res.status} procesando solicitud.`;
      const err = new Error(msg);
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

  function renderLoadingSkeleton(label = 'Cargando módulo...') {
    return `
      <div class="space-y-4">
        <div class="flex items-center justify-between">
          <div class="h-6 w-48 rounded bg-[var(--adm-surface-2)] animate-pulse"></div>
          <div class="h-8 w-32 rounded bg-[var(--adm-surface-2)] animate-pulse"></div>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
          ${[1, 2, 3, 4].map(() => `<div class="admin-card p-5 h-28 animate-pulse bg-[var(--adm-surface)]"></div>`).join('')}
        </div>
        <div class="admin-card p-6 h-64 flex items-center justify-center text-xs font-mono-tech text-[var(--adm-text-muted)]">
          ${esc(label)}
        </div>
      </div>
    `;
  }

  function renderEmptyState(title, subtitle, actionHtml = '') {
    return `
      <div class="admin-card p-10 text-center space-y-3">
        <div class="w-11 h-11 mx-auto rounded-xl bg-[var(--adm-surface-2)] border border-[var(--adm-border)] flex items-center justify-center text-[var(--adm-text-muted)]">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"/></svg>
        </div>
        <h3 class="font-display font-bold text-xl uppercase">${esc(title)}</h3>
        <p class="text-xs text-[var(--adm-text-muted)] max-w-md mx-auto">${esc(subtitle)}</p>
        ${actionHtml ? `<div class="pt-2">${actionHtml}</div>` : ''}
      </div>
    `;
  }

  function renderErrorState(message, retryFnName = '') {
    return `
      <div class="admin-card p-8 border-[#DA291C]/40 text-center space-y-3">
        <span class="font-mono-tech text-[10px] uppercase tracking-widest text-[#DA291C]">Error de sincronización</span>
        <h3 class="font-display font-bold text-xl uppercase">No se pudo cargar la información</h3>
        <p class="text-xs text-[var(--adm-text-muted)]">${esc(message)}</p>
        ${retryFnName ? `<button type="button" onclick="${retryFnName}" class="adm-btn adm-btn-primary">Reintentar</button>` : ''}
      </div>
    `;
  }

  ns.utils = {
    esc,
    formatRd,
    formatCompactRd,
    formatDate,
    formatDateTime,
    statusBadge,
    hasPerm,
    guardPerm,
    saveSessionToken,
    getSessionToken,
    clearSessionToken,
    getAuthHeaders,
    api,
    withLock,
    renderLoadingSkeleton,
    renderEmptyState,
    renderErrorState
  };
})(window.AuraAdmin);
