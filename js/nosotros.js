/**
 * AURA MOTORS — NOSOTROS.JS
 * Interacciones editoriales, revelaciones compositor-only, selector de divisiones
 * (New Fleet / Certified 150 Pts), recorrido interactivo de compra y sincronización
 * en vivo con datos públicos verificados (/api/public/vehicles y /api/public/ateliers).
 */
(function () {
  const reducedMotionQuery =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  const prefersReducedMotion = () => Boolean(reducedMotionQuery && reducedMotionQuery.matches);

  function initReadingProgress() {
    const bar = document.getElementById('nosotros-scroll-progress');
    if (!bar) return;

    let ticking = false;
    const update = () => {
      ticking = false;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = maxScroll > 0 ? Math.min(Math.max(window.scrollY / maxScroll, 0), 1) : 0;
      bar.style.transform = `scaleX(${ratio.toFixed(4)})`;
    };

    window.addEventListener(
      'scroll',
      () => {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(update);
        }
      },
      { passive: true }
    );
    window.addEventListener('resize', update, { passive: true });
    update();
  }

  function initMotionReveals() {
    if (prefersReducedMotion()) return;
    document.documentElement.classList.add('am-js-motion');

    if (!('IntersectionObserver' in window) || typeof Element.prototype.animate !== 'function') {
      return;
    }

    const revealTargets = Array.from(
      document.querySelectorAll('[data-am-reveal], [data-am-plate-reveal]')
    );
    if (!revealTargets.length) return;

    const animated = new WeakSet();
    let userScrolled = false;
    window.addEventListener(
      'scroll',
      () => {
        if (window.scrollY > 12) userScrolled = true;
      },
      { passive: true, once: true }
    );

    const observer = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting || animated.has(entry.target)) return;
          animated.add(entry.target);
          obs.unobserve(entry.target);
          if (!userScrolled || prefersReducedMotion()) return;

          if (entry.target.hasAttribute('data-am-plate-reveal')) {
            const img = entry.target.querySelector('img');
            if (img) {
              img.animate(
                [
                  { clipPath: 'inset(0 0 8% 0)', transform: 'scale(1.04)' },
                  { clipPath: 'inset(0 0 0 0)', transform: 'scale(1)' }
                ],
                { duration: 680, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
              );
            }
          } else {
            entry.target.animate(
              [
                { opacity: 0.35, transform: 'translateY(16px)' },
                { opacity: 1, transform: 'translateY(0)' }
              ],
              { duration: 480, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
            );
          }
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
    );

    revealTargets.forEach((el) => observer.observe(el));
  }

  function initBoundedDepth() {
    if (prefersReducedMotion()) return;

    const heroStage = document.getElementById('am-hero-parallax');
    const heroSection = document.querySelector('.nosotros-hero');
    const horizonMedia = document.getElementById('am-horizon-parallax');
    const horizonSection = document.querySelector('.am-horizon-close');
    if (!heroStage && !horizonMedia) return;

    let ticking = false;
    const updateDepth = () => {
      ticking = false;
      if (prefersReducedMotion()) {
        if (heroStage) heroStage.style.transform = '';
        if (horizonMedia) horizonMedia.style.transform = '';
        return;
      }

      const vh = window.innerHeight || 900;

      if (heroStage && heroSection) {
        const rect = heroSection.getBoundingClientRect();
        if (rect.bottom > 0 && rect.top < vh) {
          const progress = Math.min(Math.max(-rect.top / Math.max(rect.height, 1), 0), 1);
          const shift = progress * 38;
          heroStage.style.transform = `translate3d(0, ${shift.toFixed(1)}px, 0)`;
        }
      }

      if (horizonMedia && horizonSection) {
        const rect = horizonSection.getBoundingClientRect();
        if (rect.bottom > 0 && rect.top < vh) {
          const total = vh + rect.height;
          const progress = Math.min(Math.max((vh - rect.top) / Math.max(total, 1), 0), 1);
          const shift = (progress - 0.5) * 44;
          horizonMedia.style.transform = `translate3d(0, ${shift.toFixed(1)}px, 0)`;
        }
      }
    };

    window.addEventListener(
      'scroll',
      () => {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(updateDepth);
        }
      },
      { passive: true }
    );
    updateDepth();
  }

  function initDivisionTabs() {
    const tabs = Array.from(document.querySelectorAll('[data-division-tab]'));
    const panels = Array.from(document.querySelectorAll('[data-division-panel]'));
    const visuals = Array.from(document.querySelectorAll('[data-division-visual]'));
    if (!tabs.length || !panels.length) return;

    const activate = (targetTab, shouldFocus) => {
      const key = targetTab.getAttribute('data-division-tab');
      tabs.forEach((tab) => {
        const isActive = tab === targetTab;
        tab.classList.toggle('is-active', isActive);
        tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
        tab.tabIndex = isActive ? 0 : -1;
      });

      panels.forEach((panel) => {
        const match = panel.getAttribute('data-division-panel') === key;
        panel.hidden = !match;
      });

      visuals.forEach((layer) => {
        const match = layer.getAttribute('data-division-visual') === key;
        layer.classList.toggle('is-active', match);
      });

      if (shouldFocus) targetTab.focus();
    };

    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => activate(tab, false));
      tab.addEventListener('keydown', (event) => {
        const map = {
          ArrowRight: (index + 1) % tabs.length,
          ArrowLeft: (index - 1 + tabs.length) % tabs.length,
          Home: 0,
          End: tabs.length - 1
        };
        const nextIdx = map[event.key];
        if (typeof nextIdx !== 'number') return;
        event.preventDefault();
        activate(tabs[nextIdx], true);
      });
    });
  }

  function initBuyingJourney() {
    const items = Array.from(document.querySelectorAll('[data-journey-item]'));
    const visuals = Array.from(document.querySelectorAll('[data-journey-visual]'));
    const progressFill = document.getElementById('am-journey-progress');
    const counterEl = document.getElementById('am-journey-counter');
    const ctaEl = document.getElementById('am-journey-cta');
    if (!items.length || !visuals.length) return;

    const activateStep = (index) => {
      const safeIndex = Math.min(Math.max(index, 0), items.length - 1);

      items.forEach((item, i) => {
        const active = i === safeIndex;
        item.classList.toggle('is-active', active);
        const btn = item.querySelector('.am-journey-trigger');
        if (btn) btn.setAttribute('aria-expanded', active ? 'true' : 'false');
      });

      visuals.forEach((layer, i) => {
        layer.classList.toggle('is-active', i === safeIndex);
      });

      if (progressFill) {
        const ratio = (safeIndex + 1) / items.length;
        progressFill.style.transform = `scaleX(${ratio.toFixed(4)})`;
      }

      const activeItem = items[safeIndex];
      if (activeItem) {
        if (counterEl) {
          counterEl.textContent = activeItem.getAttribute('data-step-label') || '';
        }
        if (ctaEl) {
          const labelSpan = ctaEl.querySelector('span');
          const nextLabel = activeItem.getAttribute('data-cta-label');
          const nextHref = activeItem.getAttribute('data-cta-href');
          if (labelSpan && nextLabel) labelSpan.textContent = nextLabel;
          if (nextHref) ctaEl.setAttribute('href', nextHref);
        }
      }
    };

    items.forEach((item, index) => {
      const trigger = item.querySelector('.am-journey-trigger');
      if (!trigger) return;

      trigger.addEventListener('click', () => activateStep(index));
      trigger.addEventListener('keydown', (event) => {
        const map = {
          ArrowDown: (index + 1) % items.length,
          ArrowUp: (index - 1 + items.length) % items.length,
          Home: 0,
          End: items.length - 1
        };
        const nextIdx = map[event.key];
        if (typeof nextIdx !== 'number') return;
        event.preventDefault();
        activateStep(nextIdx);
        const nextTrigger = items[nextIdx]?.querySelector('.am-journey-trigger');
        if (nextTrigger) nextTrigger.focus();
      });
    });

    activateStep(0);
  }

  function renderAteliers(ateliers) {
    const container = document.getElementById('am-atelier-list');
    if (!container || !Array.isArray(ateliers) || !ateliers.length) return;

    const activeAteliers = ateliers.filter((a) => a && a.active !== false);
    if (!activeAteliers.length) return;

    const fragment = document.createDocumentFragment();

    activeAteliers.forEach((atelier) => {
      const row = document.createElement('article');
      row.className = 'am-atelier-row';

      const header = document.createElement('div');
      header.className = 'am-atelier-header';

      const name = document.createElement('h3');
      name.className = 'am-atelier-name';
      name.textContent = atelier.name || 'Atelier Aura Motors';
      header.appendChild(name);

      if (atelier.principal || atelier.province) {
        const badge = document.createElement('span');
        badge.className = 'am-atelier-city';
        badge.textContent = atelier.principal ? 'Sede Principal' : (atelier.province || 'Sede Activa');
        header.appendChild(badge);
      }

      row.appendChild(header);

      if (atelier.address) {
        const addr = document.createElement('p');
        addr.className = 'am-atelier-address';
        addr.textContent = atelier.address;
        row.appendChild(addr);
      }

      const metaParts = [atelier.hours, atelier.phone].filter(Boolean);
      if (metaParts.length) {
        const meta = document.createElement('p');
        meta.className = 'am-atelier-meta';
        meta.textContent = metaParts.join(' · ');
        row.appendChild(meta);
      }

      const links = document.createElement('div');
      links.className = 'am-atelier-links';

      const bookLink = document.createElement('a');
      bookLink.href = 'contacto.html#cita';
      bookLink.textContent = 'Agendar visita →';
      links.appendChild(bookLink);

      if (typeof atelier.directionsUrl === 'string' && /^https?:\/\//i.test(atelier.directionsUrl)) {
        const dirLink = document.createElement('a');
        dirLink.href = atelier.directionsUrl;
        dirLink.target = '_blank';
        dirLink.rel = 'noopener noreferrer';
        dirLink.textContent = 'Cómo llegar →';
        links.appendChild(dirLink);
      }

      row.appendChild(links);
      fragment.appendChild(row);
    });

    container.textContent = '';
    container.appendChild(fragment);
  }

  async function initLiveData() {
    const heroPulse = document.getElementById('am-hero-pulse');
    const heroVehiclesEl = document.getElementById('hero-metric-vehicles');
    const heroBrandsEl = document.getElementById('hero-metric-brands');
    const heroAteliersEl = document.getElementById('hero-metric-ateliers');

    const ledger = document.getElementById('am-fleet-ledger');
    const ledgerVehiclesEl = document.getElementById('ledger-vehicles');
    const ledgerNewEl = document.getElementById('ledger-new');
    const ledgerUsedEl = document.getElementById('ledger-used');
    const ledgerBrandsEl = document.getElementById('ledger-brands');

    const [vehiclesRes, ateliersRes] = await Promise.allSettled([
      fetch('/api/public/vehicles', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/public/ateliers', { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : null))
    ]);

    const vehiclesPayload = vehiclesRes.status === 'fulfilled' ? vehiclesRes.value : null;
    const ateliersPayload = ateliersRes.status === 'fulfilled' ? ateliersRes.value : null;

    const vehicles = Array.isArray(vehiclesPayload?.vehicles) ? vehiclesPayload.vehicles : [];
    const ateliers = Array.isArray(ateliersPayload?.ateliers)
      ? ateliersPayload.ateliers.filter((a) => a && a.active !== false)
      : [];

    if (ateliers.length) {
      renderAteliers(ateliers);
    }

    if (vehicles.length) {
      const brands = new Set(vehicles.map((v) => String(v.brand || '').trim()).filter(Boolean));
      const newCount = vehicles.filter((v) => String(v.category || '').toLowerCase() === 'nuevo').length;
      const usedCount = vehicles.filter((v) => String(v.category || '').toLowerCase() === 'usado').length;
      const locations = new Set(vehicles.map((v) => String(v.location || '').trim()).filter(Boolean));
      const atelierCount = ateliers.length || Math.max(locations.size, 1);

      if (heroVehiclesEl) heroVehiclesEl.textContent = String(vehicles.length);
      if (heroBrandsEl) heroBrandsEl.textContent = String(brands.size);
      if (heroAteliersEl) heroAteliersEl.textContent = String(atelierCount);
      if (heroPulse) heroPulse.hidden = false;

      if (ledgerVehiclesEl) ledgerVehiclesEl.textContent = String(vehicles.length);
      if (ledgerNewEl) ledgerNewEl.textContent = String(newCount);
      if (ledgerUsedEl) ledgerUsedEl.textContent = String(usedCount);
      if (ledgerBrandsEl) ledgerBrandsEl.textContent = String(brands.size);
      if (ledger) ledger.hidden = false;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    initReadingProgress();
    initMotionReveals();
    initBoundedDepth();
    initDivisionTabs();
    initBuyingJourney();
    initLiveData();
  });
})();
