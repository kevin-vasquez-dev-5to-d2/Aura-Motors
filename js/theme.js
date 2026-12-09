/**
 * AURA MOTORS — GESTIÓN DE TEMA CLARO / OSCURO (THEME SWITCHER)
 * Proporciona persistencia en localStorage, sincronización instantánea y prevención de FOUT.
 */

(function () {
  // Inicialización inmediata para evitar parpadeo (FOUT)
  const savedTheme = localStorage.getItem('aura_theme');
  const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  
  if (savedTheme === 'light') {
    document.documentElement.classList.add('theme-light');
    document.documentElement.classList.remove('dark');
    document.documentElement.setAttribute('data-theme', 'light');
  } else {
    document.documentElement.classList.remove('theme-light');
    document.documentElement.classList.add('dark');
    document.documentElement.setAttribute('data-theme', 'dark');
  }
})();

document.addEventListener('DOMContentLoaded', () => {
  initThemeSwitcher();
});

function initThemeSwitcher() {
  const currentTheme = () => document.documentElement.classList.contains('theme-light') ? 'light' : 'dark';

  function applyTheme(theme) {
    if (theme === 'light') {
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

    updateThemeUI(theme);
  }

  function updateThemeUI(theme) {
    const isLight = theme === 'light';

    // 1. Botón Navbar Desktop
    const headerToggle = document.getElementById('theme-toggle');
    if (headerToggle) {
      const sunIcon = headerToggle.querySelector('.sun-icon');
      const moonIcon = headerToggle.querySelector('.moon-icon');
      if (sunIcon && moonIcon) {
        if (isLight) {
          sunIcon.classList.add('hidden');
          moonIcon.classList.remove('hidden');
        } else {
          sunIcon.classList.remove('hidden');
          moonIcon.classList.add('hidden');
        }
      }
      headerToggle.setAttribute('aria-label', isLight ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro');
      headerToggle.setAttribute('title', isLight ? 'Activar modo oscuro' : 'Activar modo claro');
    }

    // 2. Botón Menú Móvil
    const mobileToggle = document.getElementById('mobile-theme-toggle');
    const mobileLabel = document.getElementById('mobile-theme-label');
    if (mobileToggle) {
      const sunIcon = mobileToggle.querySelector('.sun-icon');
      const moonIcon = mobileToggle.querySelector('.moon-icon');
      if (sunIcon && moonIcon) {
        if (isLight) {
          sunIcon.classList.add('hidden');
          moonIcon.classList.remove('hidden');
        } else {
          sunIcon.classList.remove('hidden');
          moonIcon.classList.add('hidden');
        }
      }
      if (mobileLabel) {
        mobileLabel.textContent = isLight ? 'MODO OSCURO' : 'MODO CLARO';
      }
      mobileToggle.setAttribute('aria-label', isLight ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro');
    }
  }

  function toggleCurrentTheme() {
    const nextTheme = currentTheme() === 'light' ? 'dark' : 'light';
    applyTheme(nextTheme);
  }

  // Bind click handlers en barra de navegación principal y móvil
  const headerToggle = document.getElementById('theme-toggle');
  if (headerToggle) {
    headerToggle.addEventListener('click', toggleCurrentTheme);
  }

  const mobileToggle = document.getElementById('mobile-theme-toggle');
  if (mobileToggle) {
    mobileToggle.addEventListener('click', toggleCurrentTheme);
  }

  // Sincronizar UI con el estado actual
  updateThemeUI(currentTheme());
}
