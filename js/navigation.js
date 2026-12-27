/**
 * AURA MOTORS — NAVEGACIÓN Y MENÚ MÓVIL
 * Controla el navbar dinámico con efecto blur al scroll y el drawer móvil accesible.
 */

function initNavbarScroll() {
  const header = document.getElementById('main-header');
  if (!header) return;

  const heroClass = document.getElementById('hero-video') ? 'header-video-top' :
    document.querySelector('.nosotros-hero') ? 'header-editorial-top' : null;
  const button = document.getElementById('mobile-menu-button');
  const updateHeader = () => {
    const glass = !heroClass || window.scrollY > 40 || button?.getAttribute('aria-expanded') === 'true';
    if (heroClass) header.classList.toggle(heroClass, !glass);
    header.classList.toggle('liquid-glass-header', glass);
    header.classList.toggle('glass-nav', glass);
  };

  if (heroClass) window.addEventListener('scroll', updateHeader, { passive: true });
  updateHeader();
  return updateHeader;
}

function initMobileMenu(updateHeader) {
  const menuButton = document.getElementById('mobile-menu-button');
  const mobileMenu = document.getElementById('mobile-menu');
  const closeButton = document.getElementById('mobile-menu-close');

  if (!menuButton || !mobileMenu) return;

  const openMenu = () => {
    mobileMenu.classList.remove('hidden');
    document.body.classList.add('overflow-hidden');
    menuButton.setAttribute('aria-expanded', 'true');
    mobileMenu.setAttribute('aria-hidden', 'false');
    updateHeader?.();
    closeButton?.focus({ preventScroll: true });
  };

  const closeMenu = () => {
    if (menuButton.getAttribute('aria-expanded') !== 'true') return;
    const returnFocus = mobileMenu.contains(document.activeElement);
    mobileMenu.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
    menuButton.setAttribute('aria-expanded', 'false');
    mobileMenu.setAttribute('aria-hidden', 'true');
    updateHeader?.();
    if (returnFocus) menuButton.focus({ preventScroll: true });
  };

  menuButton.addEventListener('click', () => {
    const isExpanded = menuButton.getAttribute('aria-expanded') === 'true';
    if (isExpanded) {
      closeMenu();
    } else {
      openMenu();
    }
  });

  if (closeButton) {
    closeButton.addEventListener('click', closeMenu);
  }

  window.matchMedia('(min-width: 1280px)').addEventListener('change', ({ matches }) => {
    if (matches) closeMenu();
  });
  document.addEventListener('aura:dialog-opening', closeMenu);

  // Close when clicking any nav link in mobile menu
  const menuLinks = mobileMenu.querySelectorAll('a');
  menuLinks.forEach((link) => {
    link.addEventListener('click', closeMenu);
  });

  // Close with Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !mobileMenu.classList.contains('hidden')) {
      closeMenu();
    }
  });
}

initMobileMenu(initNavbarScroll());
