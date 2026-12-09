/**
 * MI AURA — APP CONTROLLER & ROUTER
 */
(function () {
  const { esc, showToast, apiFetch, modules } = window.MiAuraAPI;

  const TAB_TITLES = {
    overview: 'Resumen Ejecutivo',
    garage: 'Mi Garaje Privado',
    favoritos: 'Favoritos & Alertas',
    rewards: 'Aura Rewards',
    studio: 'Configuraciones Aura Studio',
    reservas: 'Mis Reservas',
    citas: 'Mis Citas & Agenda',
    seguimiento: 'Seguimiento 10 Etapas',
    cotizaciones: 'Cotizaciones & Comparaciones',
    financiamiento: 'Financiamiento Referencial',
    tradein: 'Tasación Trade-In',
    mensajes: 'Mensajería Concierge',
    posventa: 'Posventa & Lista de Espera',
    experiencia: 'Aura Experience',
    perfil: 'Mi Perfil & Seguridad'
  };

  let currentTab = 'overview';
  modules.experiencia = root => window.AuraExperience.customer(root);
  modules.rewards = root => window.AuraRewards.portal(root,{api:apiFetch,base:'/api/mi-aura/rewards'});

  function syncThemeButtonLabel() {
    const btn = document.getElementById('miaura-theme-btn');
    const isLight = document.documentElement.classList.contains('theme-light');
    if (btn) btn.textContent = isLight ? 'Tema: Claro' : 'Tema: Oscuro';
  }

  async function togglePortalTheme() {
    const isCurrentlyLight = document.documentElement.classList.contains('theme-light');
    const next = isCurrentlyLight ? 'dark' : 'light';
    if (next === 'light') {
      document.documentElement.classList.add('theme-light');
      document.documentElement.classList.remove('dark');
      document.documentElement.setAttribute('data-theme', 'light');
    } else {
      document.documentElement.classList.remove('theme-light');
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
    }
    try { localStorage.setItem('aura_theme', next); } catch {}
    syncThemeButtonLabel();

    if (window.AuraAuth?.getUser?.()) {
      fetch('/api/auth/preferences', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: window.AuraAuth.getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ themePreference: next })
      }).catch(() => {});
    }
  }

  async function navigate(tab) {
    currentTab = TAB_TITLES[tab] ? tab : 'overview';
    const titleEl = document.getElementById('miaura-page-title');
    if (titleEl) titleEl.textContent = TAB_TITLES[currentTab];

    document.querySelectorAll('#miaura-nav [data-tab]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-tab') === currentTab);
    });

    const nav = document.getElementById('miaura-nav');
    if (nav && window.innerWidth < 1024) nav.classList.add('hidden');

    const previous = document.getElementById('miaura-content');
    if (!previous) return;
    const root = previous.cloneNode(false);
    previous.replaceWith(root);
    root.innerHTML = `<div class="miaura-card rounded-2xl p-6 text-xs font-mono-tech" style="color: var(--ma-ink-muted);">Cargando ${esc(TAB_TITLES[currentTab])}...</div>`;

    try {
      const fn = modules[currentTab] || modules.overview;
      await fn(root);
    } catch (err) {
      root.innerHTML = `
        <div class="miaura-card rounded-2xl p-6 border border-[#DA291C]/40 text-xs font-mono-tech text-[#DA291C]">
          ${esc(err.message || 'No se pudo cargar esta vista.')}
        </div>
      `;
    }
  }

  async function bootPortal() {
    const gate = document.getElementById('miaura-auth-gate');
    const shell = document.getElementById('miaura-shell');

    const user = await window.AuraAuth?.refreshSession?.();
    if (!user) {
      shell?.classList.add('hidden');
      gate?.classList.remove('hidden');
      return;
    }

    gate?.classList.add('hidden');
    shell?.classList.remove('hidden');

    const nameEl = document.getElementById('miaura-user-name');
    const emailEl = document.getElementById('miaura-user-email');
    if (nameEl) nameEl.textContent = user.name;
    if (emailEl) emailEl.textContent = user.email;

    const verifyBanner = document.getElementById('miaura-verify-banner');
    if (verifyBanner) {
      verifyBanner.classList.toggle('hidden', Boolean(user.emailVerified));
    }

    syncThemeButtonLabel();

    const params = new URLSearchParams(window.location.search);
    const reqTab = params.get('tab');
    await navigate(reqTab && TAB_TITLES[reqTab] ? reqTab : currentTab);
  }

  window.MiAuraApp = { navigate, bootPortal };

  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('miaura-gate-login-btn')?.addEventListener('click', () => {
      window.AuraAuth?.openModal?.(
        () => bootPortal(),
        'Inicie sesión o cree su cuenta para acceder a Mi Aura Concierge.'
      );
    });

    document.getElementById('miaura-logout-btn')?.addEventListener('click', async () => {
      await window.AuraAuth?.logout?.();
      window.location.assign('/index.html');
    });

    document.getElementById('miaura-theme-btn')?.addEventListener('click', togglePortalTheme);

    document.getElementById('miaura-mobile-toggle')?.addEventListener('click', () => {
      document.getElementById('miaura-nav')?.classList.toggle('hidden');
    });

    document.querySelectorAll('#miaura-nav [data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => navigate(btn.getAttribute('data-tab')));
    });

    bootPortal();
  });
})();
