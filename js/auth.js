/**
 * AURA MOTORS — GESTIÓN DE ACCESO Y AUTENTICACIÓN REAL (RBAC 3FN + SESIONES HTTPONLY)
 */
(function () {
  let cachedUser = null;
  let memToken = '';
  let pendingActionCallback = null;
  let sessionRevision = 0;

  function getAdminPanelUrl() {
    return window.location.pathname.includes('/pages/') ? '../admin.html' : 'admin.html';
  }

  function getEmployeeWorkspaceUrl() {
    return window.location.pathname.includes('/pages/') ? '../empleado.html' : 'empleado.html';
  }

  function getMiAuraPortalUrl() {
    return window.location.pathname.includes('/pages/') ? '../mi-aura.html' : 'mi-aura.html';
  }

  function getResetPageUrl() {
    return window.location.pathname.includes('/pages/') ? 'restablecer.html' : 'pages/restablecer.html';
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const EYE_OPEN_SVG = '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>';
  const EYE_OFF_SVG = '<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"/></svg>';

  function bindPasswordToggle(btn, input) {
    if (!btn || !input) return;
    btn.innerHTML = EYE_OPEN_SVG;
    btn.setAttribute('aria-pressed', 'false');
    btn.setAttribute('title', 'Mostrar contraseña');
    btn.addEventListener('click', () => {
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      btn.innerHTML = showing ? EYE_OPEN_SVG : EYE_OFF_SVG;
      btn.setAttribute('aria-pressed', showing ? 'false' : 'true');
      btn.setAttribute('title', showing ? 'Mostrar contraseña' : 'Ocultar contraseña');
    });
  }

  const dialogState = new WeakMap();
  function showDialog(modal) {
    if (!modal.classList.contains('hidden')) return;
    document.body.classList.add('aura-dialog-open');
    document.dispatchEvent(new Event('aura:dialog-opening'));
    dialogState.set(modal, { trigger: document.activeElement, overflow: document.body.style.overflow });
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    modal.querySelector('button')?.focus({ preventScroll: true });
  }

  function hideDialog(modal) {
    if (modal.classList.contains('hidden')) return;
    modal.classList.add('hidden');
    document.body.classList.remove('aura-dialog-open');
    const state = dialogState.get(modal);
    document.body.style.overflow = state?.overflow || '';
    if (state?.trigger?.isConnected) state.trigger.focus({ preventScroll: true });
    dialogState.delete(modal);
    document.dispatchEvent(new Event('aura:dialog-closed'));
  }

  function bindDialogKeyboard(modal, close) {
    modal.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
      if (event.key !== 'Tab') return;
      const stops = [...modal.querySelectorAll('a[href], button, input, select, textarea')]
        .filter(element => element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length);
      const edge = event.shiftKey ? stops[0] : stops.at(-1);
      if (document.activeElement !== edge) return;
      event.preventDefault();
      (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
    });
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

  function getCurrentUser() {
    return cachedUser;
  }

  function hasPerm(permission) {
    return Boolean(cachedUser && Array.isArray(cachedUser.permissions) && cachedUser.permissions.includes(permission));
  }

  function setCurrentUser(user) {
    sessionRevision++;
    const render = Boolean(cachedUser || user);
    cachedUser = user || null;
    if (render) updateAuthUI();
    try {
      window.dispatchEvent(new CustomEvent('aura:auth-changed', { detail: { user: cachedUser } }));
    } catch {}
  }

  async function syncGuestFavoritesToServer() {
    try {
      const raw = JSON.parse(localStorage.getItem('aura_favorites_v1') || '[]');
      if (!Array.isArray(raw) || !raw.length) return;
      const res = await fetch('/api/mi-aura/favoritos/sync-guest', {
        method: 'POST',
        credentials: 'same-origin',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ vehicleIds: raw })
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.favorites)) {
          localStorage.setItem('aura_favorites_v1', JSON.stringify(data.favorites.map((f) => String(f.vehicleId))));
          window.dispatchEvent(new CustomEvent('aura:favorites-synced', { detail: { favorites: data.favorites } }));
        }
      }
    } catch {}
  }

  async function refreshSession() {
    const revision = sessionRevision;
    try {
      const res = await fetch('/api/auth/me', {
        credentials: 'same-origin',
        headers: getAuthHeaders()
      });
      const data = res.ok ? await res.json() : null;
      if (revision !== sessionRevision) return cachedUser;
      if (!data?.authenticated) {
        clearSessionToken();
        setCurrentUser(null);
        return null;
      }
      setCurrentUser(data.user);
      return cachedUser;
    } catch {
      if (revision === sessionRevision) setCurrentUser(null);
      return cachedUser;
    }
  }

  async function loginRequest(email, password) {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No se pudo iniciar sesión.');
    if (data.token) saveSessionToken(data.token);
    setCurrentUser(data.user);
    await syncGuestFavoritesToServer();
    return data.user;
  }

  let referral;
  try {
    const incoming = new URLSearchParams(location.search).get('referido');
    if (/^[0-9a-f]{24}$/.test(incoming || '')) sessionStorage.setItem('aura_referral',incoming);
    referral = sessionStorage.getItem('aura_referral');
  } catch {}

  async function registerRequest(name, email, phone, password) {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ name, email, phone, password, referral })
    });
    const data = await res.json();
    if (!res.ok || !data.authenticated || !data.user) {
      throw new Error(data.error || data.message || 'No se pudo crear la cuenta.');
    }
    try { sessionStorage.removeItem('aura_referral'); referral=null; } catch {}
    if (data.token) saveSessionToken(data.token);
    setCurrentUser(data.user);
    await syncGuestFavoritesToServer();
    return data.user;
  }

  async function logout() {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: getAuthHeaders()
    }).catch(() => {});
    clearSessionToken();
    setCurrentUser(null);
    showAuthNotification('Sesión cerrada correctamente.', 'info');
  }

  function showAuthNotification(message, type = 'success') {
    const existing = document.getElementById('aura-auth-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.id = 'aura-auth-toast';
    toast.className = `fixed bottom-6 right-6 z-50 px-5 py-3.5 rounded-xl border font-mono-tech text-xs tracking-wider uppercase shadow-2xl transition-all duration-300 ${
      type === 'success'
        ? 'bg-[#111113] border-[#28CD41] text-[#28CD41]'
        : 'bg-[#111113] border-[#DA291C] text-white'
    }`;
    toast.innerHTML = `
      <div class="flex items-center gap-3">
        <span class="w-2 h-2 rounded-full ${type === 'success' ? 'bg-[#28CD41]' : 'bg-[#DA291C]'}"></span>
        <span>${esc(message)}</span>
      </div>
    `;
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      setTimeout(() => toast.remove(), 300);
    }, 3500);
  }

  function ensurePermissionModal() {
    let modal = document.getElementById('aura-permission-modal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'aura-permission-modal';
    modal.className = 'fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md hidden';
    modal.setAttribute('role', 'alertdialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'aura-perm-title');
    modal.innerHTML = `
      <div class="w-full max-w-md bg-[#111113] border border-[#DA291C]/60 rounded-2xl p-6 space-y-4 shadow-2xl">
        <div class="flex items-start gap-3.5">
          <div class="w-11 h-11 rounded-xl bg-[#DA291C]/15 border border-[#DA291C]/50 flex items-center justify-center text-[#DA291C] shrink-0">
            <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>
          </div>
          <div class="space-y-1 min-w-0">
            <span class="font-mono-tech text-[10px] uppercase tracking-widest text-[#DA291C] font-semibold block">CONTROL DE ACCESO RBAC · PERMISO INSUFICIENTE</span>
            <h3 id="aura-perm-title" class="font-display font-bold text-2xl uppercase tracking-wide text-white">No puede realizar esta acción</h3>
            <p id="aura-perm-message" class="text-xs text-[#9E9EA7] leading-relaxed">
              No puede realizar esta acción porque no posee los permisos necesarios.
            </p>
          </div>
        </div>
        <div class="p-3 rounded-xl bg-[#1A1A1E] border border-[#27272D] space-y-1.5 text-[11px] font-mono-tech">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[#63636E] uppercase">Acción bloqueada:</span>
            <span id="aura-perm-action" class="text-white font-semibold text-right truncate"></span>
          </div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-[#63636E] uppercase">Tu rol / nivel:</span>
            <span id="aura-perm-role" class="text-[#FFC000] text-right"></span>
          </div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-[#63636E] uppercase">Permiso requerido:</span>
            <span id="aura-perm-req" class="text-[#DA291C] font-semibold text-right"></span>
          </div>
        </div>
        <div class="flex justify-end pt-2 border-t border-[#27272D]">
          <button id="aura-perm-close" type="button" class="btn-rosso px-5 py-2.5 rounded-xl text-xs font-mono-tech uppercase font-semibold">Entendido</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => modal.classList.add('hidden');
    modal.querySelector('#aura-perm-close')?.addEventListener('click', close);
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.classList.contains('hidden')) close();
    });

    return modal;
  }

  function showPermissionDeniedModal(info = {}) {
    const modal = ensurePermissionModal();
    const u = getCurrentUser();
    const actionEl = modal.querySelector('#aura-perm-action');
    const msgEl = modal.querySelector('#aura-perm-message');
    const roleEl = modal.querySelector('#aura-perm-role');
    const reqEl = modal.querySelector('#aura-perm-req');

    const action = info.action || 'Operación restringida';
    const roleName = info.userRoleName || u?.roleName || 'Visitante';
    const lvl = info.privilegeLevel ?? u?.privilegeLevel ?? 0;

    if (actionEl) actionEl.textContent = action;
    if (msgEl) {
      msgEl.textContent = info.message || info.error || `No puede realizar la acción "${action}" porque no posee los permisos necesarios en su rol actual.`;
    }
    if (roleEl) roleEl.textContent = `${roleName} (Nivel ${lvl})`;
    if (reqEl) reqEl.textContent = info.requiredPermission || 'permiso:restringido';

    modal.classList.remove('hidden');
  }

  function handlePostLoginRedirect(user) {
    if (!user) return false;
    const role = user.roleCode || user.role;
    if (role === 'ASESOR_CONCIERGE') {
      pendingActionCallback = null;
      showAuthNotification(`Acceso de ${user.roleName || 'Asesor Comercial'} verificado. Abriendo Employee Workspace...`);
      setTimeout(() => {
        window.location.assign(getEmployeeWorkspaceUrl());
      }, 220);
      return true;
    }
    if (role === 'ADMIN' || role === 'INSPECTOR_TECNICO') {
      pendingActionCallback = null;
      showAuthNotification(`Acceso de ${user.roleName || 'Administración'} verificado. Redirigiendo al panel...`);
      setTimeout(() => {
        window.location.assign(getAdminPanelUrl());
      }, 220);
      return true;
    }
    return false;
  }

  function ensureAuthModal() {
    let modal = document.getElementById('auth-modal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'auth-modal';
    modal.className = 'fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'auth-modal-title');
    modal.innerHTML = `
      <div class="aura-form-dialog relative w-full max-w-md bg-[#111113] border border-[#27272D] rounded-2xl p-6 sm:p-8 space-y-5 shadow-2xl">
        <button id="auth-modal-close" type="button" aria-label="Cerrar ventana de acceso" class="absolute top-5 right-5 p-2 rounded-lg text-[#9E9EA7] hover:text-white bg-[#1A1A1E] border border-[#27272D] hover:border-white transition-colors">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
        </button>

        <div class="text-center space-y-2 pt-1">
          <div class="w-10 h-10 mx-auto border border-white/20 rounded-lg flex items-center justify-center bg-black/50">
            <span class="font-display font-bold text-white text-lg">A</span>
          </div>
          <h3 id="auth-modal-title" class="font-display font-bold text-2xl text-white uppercase tracking-wide">
            PORTAL CLIENTES AURA
          </h3>
          <p id="auth-modal-subtitle" class="text-xs text-[#9E9EA7] font-light">
            Inicie sesión o cree su cuenta para gestionar citas privadas, cotizaciones y simulaciones.
          </p>
        </div>

        <div id="auth-modal-error" role="alert" class="hidden p-3 rounded-xl bg-[#DA291C]/10 border border-[#DA291C]/40 text-xs font-mono-tech text-[#DA291C]"></div>
        <div id="auth-modal-success" role="status" class="hidden p-3 rounded-xl bg-[#28CD41]/10 border border-[#28CD41]/40 text-xs font-mono-tech text-[#28CD41]"></div>

        <div id="auth-tabs-bar" class="flex items-center gap-2 p-1 bg-[#1A1A1E] rounded-xl border border-[#27272D]">
          <button id="auth-tab-login" type="button" class="flex-1 py-2 text-xs font-mono-tech uppercase font-semibold rounded-lg bg-white text-black transition-all">
            INICIAR SESIÓN
          </button>
          <button id="auth-tab-register" type="button" class="flex-1 py-2 text-xs font-mono-tech uppercase font-semibold rounded-lg text-[#9E9EA7] hover:text-white transition-all">
            CREAR CUENTA
          </button>
        </div>

        <form id="auth-login-form" class="space-y-4 text-xs font-mono-tech">
          <div class="space-y-1.5">
            <label for="login-identifier" class="block text-[#9E9EA7] uppercase">Correo Electrónico</label>
            <input id="login-identifier" required placeholder="usuario@correo.do" class="w-full px-4 py-2.5 bg-[#1A1A1E] border border-[#27272D] rounded-xl text-white placeholder-[#63636E] focus:outline-none focus:border-white" name="email" type="email" autocomplete="username" maxlength="180" data-aura-rule="email" enterkeyhint="next">
          </div>
          <div class="space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <label for="login-password" class="block text-[#9E9EA7] uppercase">Contraseña</label>
              <button type="button" id="auth-open-forgot-btn" class="text-[10px] text-[#FFC000] hover:text-white underline underline-offset-4 transition-colors uppercase">
                ¿Olvidaste tu contraseña?
              </button>
            </div>
            <div class="relative">
              <input type="password" id="login-password" required placeholder="••••••••" class="w-full pl-4 pr-11 py-2.5 bg-[#1A1A1E] border border-[#27272D] rounded-xl text-white placeholder-[#63636E] focus:outline-none focus:border-white" name="password" autocomplete="current-password" data-aura-rule="current-password" enterkeyhint="go">
              <button type="button" id="toggle-public-login-pwd" aria-label="Mostrar u ocultar contraseña" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9E9EA7] hover:text-white p-1 transition-colors"></button>
            </div>
          </div>
          <button type="submit" class="w-full btn-rosso py-3 rounded-xl font-semibold uppercase tracking-wider text-center">
            INICIAR SESIÓN
          </button>
        </form>

        <form id="auth-register-form" class="hidden space-y-3 text-xs font-mono-tech">
          <div class="space-y-1">
            <label for="reg-name" class="block text-[#9E9EA7] uppercase">Nombre Completo *</label>
            <input type="text" id="reg-name" required minlength="3" placeholder="Ej: Roberto Almonte" class="w-full px-4 py-2 bg-[#1A1A1E] border border-[#27272D] rounded-xl text-white placeholder-[#63636E] focus:outline-none focus:border-white" name="name" autocomplete="name" maxlength="150" enterkeyhint="next" data-aura-rule="name">
          </div>
          <div class="space-y-1">
            <label for="reg-phone" class="block text-[#9E9EA7] uppercase">Teléfono / WhatsApp *</label>
            <input type="tel" id="reg-phone" required placeholder="+1 (809) 555-0199" class="w-full px-4 py-2 bg-[#1A1A1E] border border-[#27272D] rounded-xl text-white placeholder-[#63636E] focus:outline-none focus:border-white" name="phone" autocomplete="tel" maxlength="40" data-aura-rule="phone" data-aura-hint="7 a 15 dígitos. Ejemplo dominicano: +1 (809) 555-0199.">
          </div>
          <div class="space-y-1">
            <label for="reg-email" class="block text-[#9E9EA7] uppercase">Correo Electrónico *</label>
            <input id="reg-email" required placeholder="cliente@correo.do" class="w-full px-4 py-2 bg-[#1A1A1E] border border-[#27272D] rounded-xl text-white placeholder-[#63636E] focus:outline-none focus:border-white" name="email" type="email" autocomplete="email" maxlength="180" data-aura-rule="email" enterkeyhint="next">
          </div>
          <div class="space-y-1.5">
            <label for="reg-password" class="block text-[#9E9EA7] uppercase">Contraseña Segura *</label>
            <div class="relative">
              <input type="password" id="reg-password" required minlength="8" autocomplete="new-password" placeholder="••••••••" class="w-full pl-4 pr-11 py-2 bg-[#1A1A1E] border border-[#27272D] rounded-xl text-white placeholder-[#63636E] focus:outline-none focus:border-white" name="password">
              <button type="button" id="toggle-reg-pwd" aria-label="Mostrar u ocultar contraseña" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9E9EA7] hover:text-white p-1 transition-colors"></button>
            </div>
            <div id="reg-pwd-rules" class="grid grid-cols-2 gap-1 text-[10px] text-[#9E9EA7] pt-0.5">
              <span>Mínimo 8 caracteres</span>
              <span>Máximo 72 bytes</span>
            </div>
          </div>
          <div class="space-y-1">
            <label for="reg-password-confirm" class="block text-[#9E9EA7] uppercase">Confirmar Contraseña *</label>
            <div class="relative">
              <input type="password" id="reg-password-confirm" required minlength="8" autocomplete="new-password" placeholder="••••••••" class="w-full pl-4 pr-11 py-2 bg-[#1A1A1E] border border-[#27272D] rounded-xl text-white placeholder-[#63636E] focus:outline-none focus:border-white" name="confirmPassword" data-aura-confirm="reg-password">
              <button type="button" id="toggle-reg-confirm-pwd" aria-label="Mostrar u ocultar confirmación" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9E9EA7] hover:text-white p-1 transition-colors"></button>
            </div>
          </div>
          <button type="submit" class="w-full btn-rosso py-3 rounded-xl font-semibold uppercase tracking-wider text-center mt-2">
            CREAR CUENTA Y ACCEDER
          </button>
        </form>

        <!-- Apartado Restablecer Contraseña -->
        <div id="auth-reset-view" class="hidden space-y-4 text-xs font-mono-tech">
          <div class="flex items-center justify-between border-b border-[#27272D] pb-2.5">
            <span class="text-[#FFC000] uppercase font-semibold">Restablecer Contraseña</span>
            <button type="button" id="auth-back-login-btn" class="text-[#9E9EA7] hover:text-white transition-colors">← Volver al acceso</button>
          </div>

          <form id="auth-reset-request-form" class="space-y-3">
            <p class="text-[11px] text-[#9E9EA7] font-sans leading-relaxed">
              Ingrese el correo electrónico de su cuenta para recibir las instrucciones y el código de recuperación.
            </p>
            <div class="space-y-1">
              <label for="auth-reset-email" class="block text-[#9E9EA7] uppercase">Correo Electrónico *</label>
              <input id="auth-reset-email" required placeholder="usuario@correo.do" class="w-full px-4 py-2.5 bg-[#1A1A1E] border border-[#27272D] rounded-xl text-white placeholder-[#63636E] focus:outline-none focus:border-white" name="email" type="email" autocomplete="email" maxlength="180" data-aura-rule="email" enterkeyhint="next">
            </div>
            <button type="submit" class="w-full btn-rosso py-3 rounded-xl font-semibold uppercase tracking-wider text-center">
              SOLICITAR RESTABLECIMIENTO
            </button>
            <div class="flex items-center justify-between pt-1 text-[10px]">
              <button type="button" id="auth-reset-has-code-btn" class="text-[#FFC000] hover:underline uppercase">Ya tengo un código de recuperación →</button>
              <a href="${getResetPageUrl()}" class="text-[#9E9EA7] hover:text-white uppercase">Abrir página completa</a>
            </div>
          </form>

          <form id="auth-reset-confirm-form" class="hidden space-y-3">
            <div class="space-y-1">
              <label for="auth-reset-token" class="block text-[#9E9EA7] uppercase">Código de Recuperación *</label>
              <input id="auth-reset-token" required placeholder="Pegue el código recibido..." class="w-full px-4 py-2 bg-[#1A1A1E] border border-[#27272D] rounded-xl text-white placeholder-[#63636E] focus:outline-none focus:border-white" name="token" type="text" inputmode="text" autocomplete="off" maxlength="64" data-aura-rule="token" data-aura-hint="Pega el código completo de 64 caracteres del correo.">
            </div>
            <div class="space-y-1">
              <label for="auth-reset-new-pwd" class="block text-[#9E9EA7] uppercase">Nueva Contraseña *</label>
              <div class="relative">
                <input type="password" id="auth-reset-new-pwd" required minlength="8" autocomplete="new-password" placeholder="••••••••" class="w-full pl-4 pr-11 py-2 bg-[#1A1A1E] border border-[#27272D] rounded-xl text-white placeholder-[#63636E] focus:outline-none focus:border-white" name="newPassword">
                <button type="button" id="toggle-pub-reset-pwd" aria-label="Mostrar u ocultar nueva contraseña" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9E9EA7] hover:text-white p-1 transition-colors"></button>
              </div>
              <div id="pub-reset-pwd-rules" class="grid grid-cols-2 gap-1 text-[10px] text-[#9E9EA7] pt-0.5">
                <span>Mínimo 8 caracteres</span>
                <span>Máximo 72 bytes</span>
              </div>
            </div>
            <div class="space-y-1">
              <label for="auth-reset-confirm-pwd" class="block text-[#9E9EA7] uppercase">Confirmar Nueva Contraseña *</label>
              <div class="relative">
                <input type="password" id="auth-reset-confirm-pwd" required minlength="8" autocomplete="new-password" placeholder="••••••••" class="w-full pl-4 pr-11 py-2 bg-[#1A1A1E] border border-[#27272D] rounded-xl text-white placeholder-[#63636E] focus:outline-none focus:border-white" name="confirmPassword" data-aura-confirm="auth-reset-new-pwd">
                <button type="button" id="toggle-pub-reset-confirm" aria-label="Mostrar u ocultar confirmación" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9E9EA7] hover:text-white p-1 transition-colors"></button>
              </div>
            </div>
            <button type="submit" class="w-full btn-rosso py-3 rounded-xl font-semibold uppercase tracking-wider text-center">
              RESTABLECER CONTRASEÑA
            </button>
            <div class="pt-1 text-center">
              <button type="button" id="auth-reset-back-req-btn" class="text-[10px] text-[#9E9EA7] hover:text-white uppercase">← Solicitar un nuevo código</button>
            </div>
          </form>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const errBox = modal.querySelector('#auth-modal-error');
    const okBox = modal.querySelector('#auth-modal-success');
    const showErr = (msg) => {
      okBox?.classList.add('hidden');
      if (!errBox) return;
      errBox.textContent = msg;
      errBox.classList.remove('hidden');
    };
    const showOk = (msg) => {
      errBox?.classList.add('hidden');
      if (!okBox) return;
      okBox.textContent = msg;
      okBox.classList.remove('hidden');
    };
    const clearErr = () => {
      errBox?.classList.add('hidden');
      okBox?.classList.add('hidden');
    };

    modal.querySelector('#auth-modal-close')?.addEventListener('click', () => closeAuthModal());
    bindDialogKeyboard(modal, closeAuthModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeAuthModal();
    });

    const tabsBar = modal.querySelector('#auth-tabs-bar');
    const tabLogin = modal.querySelector('#auth-tab-login');
    const tabReg = modal.querySelector('#auth-tab-register');
    const formLogin = modal.querySelector('#auth-login-form');
    const formReg = modal.querySelector('#auth-register-form');
    const resetView = modal.querySelector('#auth-reset-view');
    const resetReqForm = modal.querySelector('#auth-reset-request-form');
    const resetConfirmForm = modal.querySelector('#auth-reset-confirm-form');

    function showAuthMode(mode, resetStep = 1) {
      clearErr();
      if (mode === 'reset') {
        tabsBar?.classList.add('hidden');
        formLogin?.classList.add('hidden');
        formReg?.classList.add('hidden');
        resetView?.classList.remove('hidden');
        if (resetStep === 2) {
          resetReqForm?.classList.add('hidden');
          resetConfirmForm?.classList.remove('hidden');
        } else {
          resetReqForm?.classList.remove('hidden');
          resetConfirmForm?.classList.add('hidden');
        }
        return;
      }
      tabsBar?.classList.remove('hidden');
      resetView?.classList.add('hidden');
      if (mode === 'register') {
        tabReg.className = 'flex-1 py-2 text-xs font-mono-tech uppercase font-semibold rounded-lg bg-white text-black transition-all';
        tabLogin.className = 'flex-1 py-2 text-xs font-mono-tech uppercase font-semibold rounded-lg text-[#9E9EA7] hover:text-white transition-all';
        formReg.classList.remove('hidden');
        formLogin.classList.add('hidden');
      } else {
        tabLogin.className = 'flex-1 py-2 text-xs font-mono-tech uppercase font-semibold rounded-lg bg-white text-black transition-all';
        tabReg.className = 'flex-1 py-2 text-xs font-mono-tech uppercase font-semibold rounded-lg text-[#9E9EA7] hover:text-white transition-all';
        formLogin.classList.remove('hidden');
        formReg.classList.add('hidden');
      }
    }
    modal._showAuthMode = showAuthMode;

    tabLogin?.addEventListener('click', () => showAuthMode('login'));
    tabReg?.addEventListener('click', () => showAuthMode('register'));
    modal.querySelector('#auth-open-forgot-btn')?.addEventListener('click', () => showAuthMode('reset', 1));
    modal.querySelector('#auth-back-login-btn')?.addEventListener('click', () => showAuthMode('login'));
    modal.querySelector('#auth-reset-has-code-btn')?.addEventListener('click', () => showAuthMode('reset', 2));
    modal.querySelector('#auth-reset-back-req-btn')?.addEventListener('click', () => showAuthMode('reset', 1));

    bindPasswordToggle(modal.querySelector('#toggle-public-login-pwd'), modal.querySelector('#login-password'));
    bindPasswordToggle(modal.querySelector('#toggle-reg-pwd'), modal.querySelector('#reg-password'));
    bindPasswordToggle(modal.querySelector('#toggle-reg-confirm-pwd'), modal.querySelector('#reg-password-confirm'));
    bindPasswordToggle(modal.querySelector('#toggle-pub-reset-pwd'), modal.querySelector('#auth-reset-new-pwd'));
    bindPasswordToggle(modal.querySelector('#toggle-pub-reset-confirm'), modal.querySelector('#auth-reset-confirm-pwd'));

    formLogin?.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErr();
      const email = modal.querySelector('#login-identifier')?.value.trim();
      const password = modal.querySelector('#login-password')?.value || '';
      const finish = AuraForms.begin(e.currentTarget);
      if (!finish) return;
      try {
        const user = await loginRequest(email, password);
        closeAuthModal();
        if (handlePostLoginRedirect(user)) return;
        showAuthNotification(`¡Bienvenido, ${user.name}!`);
        executePendingAction();
      } catch (err) {
        showErr(AuraForms.errorText(err));
      } finally {
        finish();
      }
    });

    formReg?.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErr();
      const name = modal.querySelector('#reg-name')?.value.trim();
      const phone = modal.querySelector('#reg-phone')?.value.trim();
      const email = modal.querySelector('#reg-email')?.value.trim();
      const password = modal.querySelector('#reg-password')?.value || '';

      const finish = AuraForms.begin(e.currentTarget);
      if (!finish) return;
      try {
        const user = await registerRequest(name, email, phone, password);
        closeAuthModal();
        showAuthNotification(`¡Cuenta creada! Bienvenido, ${user.name}.`);
        executePendingAction();
      } catch (err) {
        showErr(AuraForms.errorText(err));
      } finally {
        finish();
      }
    });

    resetReqForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErr();
      const email = modal.querySelector('#auth-reset-email')?.value.trim() || '';
      const finish = AuraForms.begin(e.currentTarget);
      if (!finish) return;
      try {
        const res = await fetch('/api/auth/forgot-password', {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ email })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudo procesar la solicitud.');
        showOk(data.message);
      } catch (err) {
        showErr(AuraForms.errorText(err));
      } finally {
        finish();
      }
    });

    resetConfirmForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErr();
      const token = modal.querySelector('#auth-reset-token')?.value.trim() || '';
      const newPassword = modal.querySelector('#auth-reset-new-pwd')?.value || '';

      const finish = AuraForms.begin(e.currentTarget);
      if (!finish) return;
      try {
        const res = await fetch('/api/auth/reset-password', {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ token, newPassword })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudo restablecer la contraseña.');
        resetConfirmForm.reset();
        showAuthMode('login');
        showOk(data.message || 'Contraseña restablecida correctamente.');
      } catch (err) {
        showErr(AuraForms.errorText(err));
      } finally {
        finish();
      }
    });

    return modal;
  }

  function ensureChangePasswordModal() {
    let modal = document.getElementById('auth-change-pwd-modal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'auth-change-pwd-modal';
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'auth-chpwd-title');
    modal.innerHTML = `
      <div class="aura-form-dialog relative w-full max-w-md bg-[#111113] border border-[#27272D] rounded-2xl p-6 sm:p-8 space-y-5 shadow-2xl">
        <button id="auth-chpwd-close" type="button" aria-label="Cerrar ventana" class="absolute top-5 right-5 p-2 rounded-lg text-[#9E9EA7] hover:text-white bg-[#1A1A1E] border border-[#27272D] hover:border-white transition-colors">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/></svg>
        </button>
        <div class="space-y-1">
          <span class="font-mono-tech text-[10px] tracking-[0.2em] uppercase text-[#DA291C] font-semibold">SEGURIDAD DE CUENTA</span>
          <h3 id="auth-chpwd-title" class="font-display font-bold text-2xl text-white uppercase">CAMBIAR CONTRASEÑA</h3>
          <p class="text-xs text-[#9E9EA7]">Actualice su clave de acceso manteniendo su sesión activa de forma segura.</p>
        </div>
        <div id="auth-chpwd-alert" role="status" class="hidden p-3 rounded-xl border text-xs font-mono-tech"></div>
        <form id="auth-chpwd-form" class="space-y-3 text-xs font-mono-tech">
          <div class="space-y-1">
            <label for="chpwd-current" class="block text-[#9E9EA7] uppercase">Contraseña Actual *</label>
            <div class="relative">
              <input type="password" id="chpwd-current" required autocomplete="current-password" placeholder="••••••••" class="w-full pl-4 pr-11 py-2.5 bg-[#1A1A1E] border border-[#27272D] rounded-xl text-white placeholder-[#63636E] focus:outline-none focus:border-white" name="currentPassword" data-aura-rule="current-password">
              <button type="button" id="toggle-chpwd-current" aria-label="Mostrar contraseña actual" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9E9EA7] hover:text-white p-1 transition-colors"></button>
            </div>
          </div>
          <div class="space-y-1">
            <label for="chpwd-new" class="block text-[#9E9EA7] uppercase">Nueva Contraseña *</label>
            <div class="relative">
              <input type="password" id="chpwd-new" required minlength="8" autocomplete="new-password" placeholder="••••••••" class="w-full pl-4 pr-11 py-2.5 bg-[#1A1A1E] border border-[#27272D] rounded-xl text-white placeholder-[#63636E] focus:outline-none focus:border-white" name="newPassword" data-aura-different="chpwd-current">
              <button type="button" id="toggle-chpwd-new" aria-label="Mostrar nueva contraseña" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9E9EA7] hover:text-white p-1 transition-colors"></button>
            </div>
            <div id="chpwd-rules" class="grid grid-cols-2 gap-1 text-[10px] text-[#9E9EA7] pt-0.5">
              <span>Mínimo 8 caracteres</span>
              <span>Máximo 72 bytes</span>
            </div>
          </div>
          <div class="space-y-1">
            <label for="chpwd-confirm" class="block text-[#9E9EA7] uppercase">Confirmar Nueva Contraseña *</label>
            <div class="relative">
              <input type="password" id="chpwd-confirm" required minlength="8" autocomplete="new-password" placeholder="••••••••" class="w-full pl-4 pr-11 py-2.5 bg-[#1A1A1E] border border-[#27272D] rounded-xl text-white placeholder-[#63636E] focus:outline-none focus:border-white" name="confirmPassword" data-aura-confirm="chpwd-new">
              <button type="button" id="toggle-chpwd-confirm" aria-label="Mostrar confirmación" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9E9EA7] hover:text-white p-1 transition-colors"></button>
            </div>
          </div>
          <button type="submit" class="w-full btn-rosso py-3 rounded-xl font-semibold uppercase tracking-wider text-center mt-1">
            ACTUALIZAR CONTRASEÑA
          </button>
        </form>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => hideDialog(modal);
    bindDialogKeyboard(modal, close);
    modal.querySelector('#auth-chpwd-close')?.addEventListener('click', close);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) close();
    });

    bindPasswordToggle(modal.querySelector('#toggle-chpwd-current'), modal.querySelector('#chpwd-current'));
    bindPasswordToggle(modal.querySelector('#toggle-chpwd-new'), modal.querySelector('#chpwd-new'));
    bindPasswordToggle(modal.querySelector('#toggle-chpwd-confirm'), modal.querySelector('#chpwd-confirm'));

    const newInp = modal.querySelector('#chpwd-new');

    modal.querySelector('#auth-chpwd-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const alertEl = modal.querySelector('#auth-chpwd-alert');
      alertEl?.classList.add('hidden');
      const currentPassword = modal.querySelector('#chpwd-current')?.value || '';
      const newPassword = newInp?.value || '';

      const setMsg = (msg, ok = false) => {
        if (!alertEl) return;
        alertEl.className = ok
          ? 'p-3 rounded-xl bg-[#28CD41]/10 border border-[#28CD41]/40 text-xs font-mono-tech text-[#28CD41]'
          : 'p-3 rounded-xl bg-[#DA291C]/10 border border-[#DA291C]/40 text-xs font-mono-tech text-[#DA291C]';
        alertEl.textContent = msg;
        alertEl.classList.remove('hidden');
      };

      const finish = AuraForms.begin(e.currentTarget);
      if (!finish) return;
      try {
        const res = await fetch('/api/auth/change-password', {
          method: 'POST',
          credentials: 'same-origin',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ currentPassword, newPassword })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'No se pudo actualizar la contraseña.');
        if (data.token) saveSessionToken(data.token);
        e.target.reset();
        setMsg(data.message || 'Contraseña actualizada correctamente.', true);
        showAuthNotification('Contraseña actualizada.');
      } catch (err) {
        setMsg(AuraForms.errorText(err), false);
      } finally {
        finish();
      }
    });

    return modal;
  }

  function openChangePasswordModal() {
    const modal = ensureChangePasswordModal();
    modal.querySelector('#auth-chpwd-alert')?.classList.add('hidden');
    showDialog(modal);
  }

  function executePendingAction() {
    if (typeof pendingActionCallback === 'function') {
      const cb = pendingActionCallback;
      pendingActionCallback = null;
      cb();
    }
  }

  function openAuthModal(onSuccessCallback, contextSubtitle) {
    const modal = ensureAuthModal();
    pendingActionCallback = onSuccessCallback || null;
    modal._showAuthMode('login');
    const sub = modal.querySelector('#auth-modal-subtitle');
    if (sub && contextSubtitle) sub.textContent = contextSubtitle;
    modal.querySelector('#auth-modal-error')?.classList.add('hidden');
    showDialog(modal);
  }

  function closeAuthModal() {
    const modal = document.getElementById('auth-modal');
    if (modal) hideDialog(modal);
  }

  function updateAuthUI() {
    const user = getCurrentUser();
    const containers = document.querySelectorAll('.auth-user-container');
    const adminHref = getAdminPanelUrl();
    const empleadoHref = getEmployeeWorkspaceUrl();
    const miAuraHref = getMiAuraPortalUrl();

    containers.forEach((container) => {
      if (user) {
        const role = user.roleCode || user.role;
        const isAdminOrInspector = role === 'ADMIN' || role === 'INSPECTOR_TECNICO';
        const isEmployee = role === 'ASESOR_CONCIERGE';
        const isClient = role === 'CLIENTE_VIP';
        const roleLabel = user.roleName || user.role;
        const lvl = user.privilegeLevel ?? 1;
        container.innerHTML = `
          <details class="aura-account relative">
            <summary aria-label="Cuenta de ${esc(user.name)}" class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-white/20 bg-[#111113] hover:border-[#DA291C] text-xs font-mono-tech text-white transition-colors whitespace-nowrap shrink-0">
              <span aria-hidden="true" class="aura-account-initial sm:hidden text-sm font-semibold">${esc(String(user.name ?? '').trim().charAt(0).toUpperCase() || 'A')}</span>
              <span class="w-2 h-2 rounded-full bg-[#28CD41]"></span>
              <span class="font-semibold truncate max-w-[110px]">${esc(user.name)}</span>
              <svg class="w-3 h-3 text-[#9E9EA7]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7"/></svg>
            </summary>
            <div class="aura-account-panel absolute right-0 top-full mt-2 w-64 bg-[#111113] border border-[#27272D] rounded-xl shadow-2xl py-2 z-50 text-xs font-mono-tech">
              <div class="px-3 py-2 border-b border-[#27272D] space-y-1">
                <div class="text-[10px] text-[#9E9EA7] truncate">${esc(user.email)}</div>
                <div class="flex items-center justify-between gap-2 text-[9px] uppercase">
                  <span class="text-white font-semibold truncate">${esc(roleLabel)}</span>
                  <span class="px-1.5 py-0.5 rounded bg-[#1A1A1E] border border-[#27272D] text-[#FFC000] shrink-0">Nvl ${esc(lvl)}</span>
                </div>
              </div>
              ${isClient ? `
                <a href="${miAuraHref}" class="block px-3 py-2 text-white hover:bg-[#1A1A1E] hover:text-[#DA291C] transition-colors font-semibold">
                  MI AURA CONCIERGE →
                </a>
              ` : ''}
              ${isEmployee ? `
                <a href="${empleadoHref}" class="block px-3 py-2 text-[#28CD41] hover:bg-[#1A1A1E] transition-colors font-semibold">
                  EMPLOYEE WORKSPACE →
                </a>
              ` : ''}
              ${isAdminOrInspector ? `
                <a href="${adminHref}" class="block px-3 py-2 text-[#FFC000] hover:bg-[#1A1A1E] transition-colors font-semibold">
                  PANEL ADMINISTRATIVO →
                </a>
              ` : ''}
              <button type="button" class="auth-change-pwd-btn w-full text-left px-3 py-2 text-[#D1D1D6] hover:text-white hover:bg-[#1A1A1E] transition-colors">
                Cambiar contraseña
              </button>
              <button type="button" class="auth-logout-btn w-full text-left px-3 py-2 text-[#DA291C] hover:bg-[#1A1A1E] transition-colors flex items-center justify-between">
                <span>Cerrar Sesión</span>
                <span class="text-[9px] text-[#9E9EA7]">✕</span>
              </button>
            </div>
          </details>
        `;
      } else {
        container.innerHTML = `
          <button type="button" aria-label="Ingresar" aria-haspopup="dialog" class="auth-open-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/20 hover:border-[#DA291C] text-xs font-mono-tech text-[#D1D1D6] hover:text-white transition-colors">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>
            <span>INGRESAR</span>
          </button>
        `;
      }
    });

    document.querySelectorAll('.auth-change-pwd-btn').forEach((btn) => {
      btn.onclick = (e) => {
        e.preventDefault();
        btn.closest('details')?.removeAttribute('open');
        openChangePasswordModal();
      };
    });

    document.querySelectorAll('.auth-logout-btn').forEach((btn) => {
      btn.onclick = (e) => {
        e.preventDefault();
        logout();
      };
    });

    syncContactPageAccess(user);
  }

  function syncContactPageAccess(user) {
    const authGate = document.getElementById('contacto-auth-gate');
    const contactContent = document.getElementById('contacto-content');
    if (!authGate && !contactContent) return;

    if (user) {
      if (authGate) authGate.classList.add('hidden');
      if (contactContent) {
        contactContent.classList.remove('hidden');
        contactContent.classList.add('fade-in');
      }

      const clientNameEl = document.getElementById('contacto-client-name');
      const clientEmailEl = document.getElementById('contacto-client-email');
      if (clientNameEl) clientNameEl.textContent = user.name;
      if (clientEmailEl) clientEmailEl.textContent = `(${user.email} · ${user.roleName || user.role})`;

      const form = document.getElementById('dealership-contact-form');
      if (form) {
        const inputName = form.querySelector('input[name="name"]');
        const inputEmail = form.querySelector('input[name="email"]');
        const inputPhone = form.querySelector('input[name="phone"]');
        if (inputName && !inputName.value) inputName.value = user.name;
        if (inputEmail && !inputEmail.value) inputEmail.value = user.email;
        if (inputPhone && !inputPhone.value && user.phone) inputPhone.value = user.phone;
      }
    } else {
      if (authGate) authGate.classList.remove('hidden');
      if (contactContent) contactContent.classList.add('hidden');
    }
  }

  function setupContactGateListeners() {
    const gateForm = document.getElementById('gate-quick-login-form');
    const gateErr = document.getElementById('gate-login-error');
    const gateOpenRegister = document.getElementById('gate-open-register-btn');
    const contactLogoutBtn = document.getElementById('contacto-logout-btn');

    bindPasswordToggle(document.getElementById('toggle-gate-pwd'), document.getElementById('gate-password'));

    if (gateForm) {
      gateForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (gateErr) gateErr.classList.add('hidden');
        const ident = (document.getElementById('gate-identifier')?.value || '').trim();
        const pwd = (document.getElementById('gate-password')?.value || '');
        if (!AuraForms.validEmail(ident)) {
          if (gateErr) {
            gateErr.textContent = 'Ingrese un correo electrónico válido.';
            gateErr.classList.remove('hidden');
          }
          return;
        }
        try {
          const user = await loginRequest(ident, pwd);
          if (handlePostLoginRedirect(user)) return;
          showAuthNotification(`¡Acceso desbloqueado! Bienvenido, ${user.name}.`);
        } catch (err) {
          if (gateErr) {
            gateErr.textContent = err.message;
            gateErr.classList.remove('hidden');
          } else {
            showAuthNotification(err.message, 'error');
          }
        }
      });
    }

    if (gateOpenRegister) {
      gateOpenRegister.addEventListener('click', (e) => {
        e.preventDefault();
        openAuthModal(null, 'Cree su cuenta de cliente para desbloquear Contacto y Atelier.');
        const modal = document.getElementById('auth-modal');
        modal?._showAuthMode?.('register');
      });
    }

    const gateForgotBtn = document.getElementById('gate-forgot-pwd-btn');
    if (gateForgotBtn) {
      gateForgotBtn.addEventListener('click', (e) => {
        e.preventDefault();
        openAuthModal(null, 'Recupere o restablezca el acceso a su cuenta Aura Motors.');
        const modal = document.getElementById('auth-modal');
        modal?._showAuthMode?.('reset', 1);
      });
    }

    if (contactLogoutBtn) {
      contactLogoutBtn.addEventListener('click', (e) => {
        e.preventDefault();
        logout();
      });
    }
  }

  function setupContactNavigationInterceptor() {
    document.addEventListener('click', (e) => {
      const link = e.target.closest('a');
      if (!link) return;

      const href = link.getAttribute('href') || '';
      const text = (link.textContent || '').toUpperCase();

      const isContactLink =
        href.includes('contacto.html') ||
        text === 'CONTACTO' ||
        text.includes('CONTACTO & ATELIER') ||
        text.includes('CONTACTO & CITAS') ||
        text.includes('CONSULTAR VEHÍCULOS') ||
        text.includes('CONSULTAR ESTA UNIDAD') ||
        text.includes('SOLICITAR PRUEBA O RESERVA');

      const isAlreadyOnContactPage = window.location.pathname.includes('contacto.html');

      if (isContactLink && !getCurrentUser() && !isAlreadyOnContactPage) {
        e.preventDefault();
        e.stopPropagation();

        openAuthModal(() => {
          window.location.href = href;
        }, 'ACCESO PRIVADO: Inicie sesión o cree su cuenta para acceder a Contacto y reservas.');
      }
    }, true);
  }

  window.AuraAuth = {
    getUser: getCurrentUser,
    setUser: setCurrentUser,
    hasPerm,
    getAuthHeaders,
    refreshSession,
    login: loginRequest,
    register: registerRequest,
    logout,
    openModal: openAuthModal,
    closeModal: closeAuthModal,
    showPermissionDenied: showPermissionDeniedModal,
    showNotification: showAuthNotification,
    getMiAuraPortalUrl,
    syncGuestFavoritesToServer
  };

  // Auth is loaded after the page markup. A deferred third-party script must not delay the access button.
  function initAuth() {
    setupContactGateListeners();
    updateAuthUI();
    refreshSession();
    setupContactNavigationInterceptor();
    document.addEventListener('click', event => {
      const trigger = event.target.closest('.auth-open-btn');
      if (trigger) {
        event.preventDefault();
        openAuthModal(null, 'Acceda con su cuenta registrada o cree un perfil para gestionar citas y cotizaciones.');
      }
      for (const account of document.querySelectorAll('.aura-account[open]')) {
        if (!account.contains(event.target)) account.open = false;
      }
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      const account = document.querySelector('.aura-account[open]');
      if (!account) return;
      account.open = false;
      account.querySelector('summary')?.focus();
    });

    try {
      const params = new URLSearchParams(window.location.search);
      const resetTok = params.get('resetToken');
      if (resetTok && !window.location.pathname.includes('restablecer.html')) {
        openAuthModal(null, 'Defina su nueva contraseña segura.');
        const modal = document.getElementById('auth-modal');
        modal?._showAuthMode?.('reset', 2);
        const tokInp = modal?.querySelector('#auth-reset-token');
        if (tokInp) tokInp.value = resetTok;
        if (window.history?.replaceState) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      }
    } catch {}
  }

  initAuth();
})();
