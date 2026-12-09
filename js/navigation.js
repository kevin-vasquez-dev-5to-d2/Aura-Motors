/**
 * AURA MOTORS — NAVEGACIÓN Y MENÚ MÓVIL
 * Controla el navbar dinámico con efecto blur al scroll y el drawer móvil accesible.
 */

document.addEventListener('DOMContentLoaded', () => {
  initNavbarScroll();
  initMobileMenu();
});

function initNavbarScroll() {
  const header = document.getElementById('main-header');
  if (!header) return;

  const hasHeroVideo = !!document.getElementById('hero-video');
  const hasEditorialHero = !!document.querySelector('.nosotros-hero');

  const handleScroll = () => {
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const threshold = 40;

    if (hasHeroVideo) {
      if (scrollY > threshold) {
        header.classList.remove('header-video-top');
        header.classList.add('liquid-glass-header', 'glass-nav');
      } else {
        header.classList.add('header-video-top');
        header.classList.remove('liquid-glass-header', 'glass-nav');
      }
    } else if (hasEditorialHero) {
      if (scrollY > threshold) {
        header.classList.remove('header-editorial-top');
        header.classList.add('liquid-glass-header', 'glass-nav');
      } else {
        header.classList.add('header-editorial-top');
        header.classList.remove('liquid-glass-header', 'glass-nav');
      }
    } else {
      header.classList.remove('header-video-top', 'header-editorial-top');
      header.classList.add('liquid-glass-header', 'glass-nav');
    }
  };

  window.addEventListener('scroll', handleScroll, { passive: true });
  handleScroll(); // Check initial scroll position
}

function initMobileMenu() {
  const menuButton = document.getElementById('mobile-menu-button');
  const mobileMenu = document.getElementById('mobile-menu');
  const closeButton = document.getElementById('mobile-menu-close');

  if (!menuButton || !mobileMenu) return;

  const openMenu = () => {
    mobileMenu.classList.remove('hidden');
    document.body.classList.add('overflow-hidden');
    menuButton.setAttribute('aria-expanded', 'true');
    mobileMenu.setAttribute('aria-hidden', 'false');
    const header = document.getElementById('main-header');
    if (header) {
      header.classList.remove('header-video-top', 'header-editorial-top');
      header.classList.add('liquid-glass-header', 'glass-nav');
    }
  };

  const closeMenu = () => {
    mobileMenu.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
    menuButton.setAttribute('aria-expanded', 'false');
    mobileMenu.setAttribute('aria-hidden', 'true');
    const header = document.getElementById('main-header');
    const hasHeroVideo = !!document.getElementById('hero-video');
    const hasEditorialHero = !!document.querySelector('.nosotros-hero');
    const scrollY = window.scrollY || window.pageYOffset || 0;
    if (header && hasHeroVideo && scrollY <= 40) {
      header.classList.add('header-video-top');
      header.classList.remove('liquid-glass-header', 'glass-nav');
    } else if (header && hasEditorialHero && scrollY <= 40) {
      header.classList.add('header-editorial-top');
      header.classList.remove('liquid-glass-header', 'glass-nav');
    }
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

  if (document.getElementById('hero-video')) {
    window.matchMedia('(min-width: 1280px)').addEventListener('change', ({ matches }) => {
      if (matches && menuButton.getAttribute('aria-expanded') === 'true') closeMenu();
    });
  }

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
