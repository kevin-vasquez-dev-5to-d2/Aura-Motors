/**
 * AURA MOTORS — NOSOTROS.JS
 * Orquesta animaciones editoriales GSAP + ScrollTrigger, barra de lectura,
 * selector interactivo de filosofía, narrativa progresiva, selector de plataforma
 * y sincronización exclusiva con métricas públicas reales (/api/public/vehicles).
 */
(function () {
  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function initReadingProgress() {
    const bar = document.getElementById('nosotros-scroll-progress');
    if (!bar) return;

    let ticking = false;
    const updateBar = () => {
      ticking = false;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = docHeight > 0 ? Math.min(Math.max(window.scrollY / docHeight, 0), 1) : 0;
      bar.style.transform = `scaleX(${ratio.toFixed(4)})`;
    };

    window.addEventListener(
      'scroll',
      () => {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(updateBar);
        }
      },
      { passive: true }
    );
    updateBar();
  }

  function initImageFallbacks() {
    document.querySelectorAll('.editorial-frame img').forEach((img) => {
      const markFallback = () => {
        const frame = img.closest('.editorial-frame');
        if (frame) frame.classList.add('is-image-fallback');
      };
      img.addEventListener('error', markFallback);
      if (img.complete && img.naturalWidth === 0) {
        markFallback();
      }
    });
  }

  function initPhilosophySelector() {
    const items = Array.from(document.querySelectorAll('[data-philosophy-item]'));
    const mediaImg = document.getElementById('philosophy-stage-img');
    const mediaLabel = document.getElementById('philosophy-stage-label');
    const mediaTitle = document.getElementById('philosophy-stage-title');
    const mediaCounter = document.getElementById('philosophy-stage-counter');
    if (!items.length) return;

    const activate = (item) => {
      const idx = items.indexOf(item);
      items.forEach((el) => {
        const active = el === item;
        el.classList.toggle('is-active', active);
        el.setAttribute('aria-expanded', active ? 'true' : 'false');
      });

      const nextImg = item.getAttribute('data-image');
      const nextAlt = item.getAttribute('data-alt') || '';
      const nextLabel = item.getAttribute('data-label') || '';
      const nextTitle = item.getAttribute('data-title') || '';

      if (mediaImg && nextImg && mediaImg.getAttribute('src') !== nextImg) {
        const frame = mediaImg.closest('.editorial-frame');
        if (frame) frame.classList.remove('is-image-fallback');

        if (prefersReducedMotion) {
          mediaImg.setAttribute('src', nextImg);
          if (nextAlt) mediaImg.setAttribute('alt', nextAlt);
        } else {
          mediaImg.style.opacity = '0.3';
          setTimeout(() => {
            mediaImg.setAttribute('src', nextImg);
            if (nextAlt) mediaImg.setAttribute('alt', nextAlt);
            mediaImg.style.opacity = '1';
          }, 130);
        }
      }
      if (mediaLabel) mediaLabel.textContent = nextLabel;
      if (mediaTitle) mediaTitle.textContent = nextTitle;
      if (mediaCounter && idx >= 0) {
        mediaCounter.textContent = `${String(idx + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
      }
    };

    items.forEach((item, index) => {
      item.addEventListener('click', () => activate(item));
      item.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activate(item);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          const next = items[(index + 1) % items.length];
          next.focus();
          activate(next);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          const prev = items[(index - 1 + items.length) % items.length];
          prev.focus();
          activate(prev);
        }
      });
    });
  }

  function initExperienceNarrative() {
    const stages = Array.from(document.querySelectorAll('[data-exp-stage]'));
    const layers = Array.from(document.querySelectorAll('[data-exp-visual]'));
    const counterEl = document.getElementById('exp-stage-counter');
    const captionEl = document.getElementById('exp-stage-caption');
    const eyebrowEl = document.getElementById('exp-stage-eyebrow');
    if (!stages.length || !layers.length) return;

    const activateStage = (stageKey) => {
      stages.forEach((st) => {
        const isTarget = st.getAttribute('data-exp-stage') === stageKey;
        st.classList.toggle('is-active', isTarget);
        st.setAttribute('aria-current', isTarget ? 'step' : 'false');
      });
      layers.forEach((ly) =>
        ly.classList.toggle('is-active', ly.getAttribute('data-exp-visual') === stageKey)
      );

      const activeStage = stages.find((st) => st.getAttribute('data-exp-stage') === stageKey);
      if (activeStage) {
        if (counterEl) counterEl.textContent = activeStage.getAttribute('data-stage-num') || stageKey;
        if (captionEl) captionEl.textContent = activeStage.getAttribute('data-stage-caption') || '';
        if (eyebrowEl) {
          eyebrowEl.textContent = `ETAPA ${activeStage.getAttribute('data-stage-num') || stageKey} DE ${String(stages.length).padStart(2, '0')}`;
        }
      }
    };

    stages.forEach((st) => {
      st.addEventListener('click', () => {
        const key = st.getAttribute('data-exp-stage');
        if (key) activateStage(key);
      });
      st.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const key = st.getAttribute('data-exp-stage');
          if (key) activateStage(key);
        }
      });
    });

    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              const key = entry.target.getAttribute('data-exp-stage');
              if (key) activateStage(key);
            }
          });
        },
        { rootMargin: '-32% 0px -48% 0px', threshold: 0.12 }
      );
      stages.forEach((st) => observer.observe(st));
    }
  }

  function initPlatformCapabilities() {
    const tabs = Array.from(document.querySelectorAll('[data-platform-tab]'));
    const panels = Array.from(document.querySelectorAll('[data-platform-panel]'));
    const stageImg = document.getElementById('platform-stage-img');
    const stageCaption = document.getElementById('platform-stage-caption');
    if (!tabs.length || !panels.length) return;

    const selectTab = (tab) => {
      const key = tab.getAttribute('data-platform-tab');
      tabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
        t.tabIndex = active ? 0 : -1;
      });

      panels.forEach((p) => {
        const match = p.getAttribute('data-platform-panel') === key;
        p.classList.toggle('hidden', !match);
      });

      const nextImg = tab.getAttribute('data-image');
      const nextAlt = tab.getAttribute('data-alt') || '';
      const nextCaption = tab.getAttribute('data-caption') || '';
      if (stageImg && nextImg && stageImg.getAttribute('src') !== nextImg) {
        const frame = stageImg.closest('.editorial-frame');
        if (frame) frame.classList.remove('is-image-fallback');
        stageImg.setAttribute('src', nextImg);
        if (nextAlt) stageImg.setAttribute('alt', nextAlt);
      }
      if (stageCaption && nextCaption) {
        stageCaption.textContent = nextCaption;
      }
    };

    tabs.forEach((tab) => {
      tab.addEventListener('click', () => selectTab(tab));
      tab.addEventListener('keydown', (event) => {
        const index = tabs.indexOf(tab);
        const destinations = {
          ArrowUp: (index + tabs.length - 1) % tabs.length,
          ArrowDown: (index + 1) % tabs.length,
          Home: 0,
          End: tabs.length - 1
        };
        const destination = destinations[event.key];
        if (typeof destination !== 'number') return;
        event.preventDefault();
        selectTab(tabs[destination]);
        tabs[destination].focus();
      });
    });
  }

  function animateCounter(el, target) {
    if (!el) return;
    const end = Number(target) || 0;
    if (prefersReducedMotion || end <= 0) {
      el.textContent = String(end);
      return;
    }

    const duration = 850;
    const startTime = performance.now();

    const step = (now) => {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = String(Math.round(end * eased));
      if (progress < 1) {
        requestAnimationFrame(step);
      } else {
        el.textContent = String(end);
      }
    };

    requestAnimationFrame(step);
  }

  async function initPublicMetrics() {
    const section = document.getElementById('cifras-reales');
    const vehiclesEl = document.getElementById('metric-vehicles');
    const brandsEl = document.getElementById('metric-brands');
    const modelsEl = document.getElementById('metric-models');
    const locationsEl = document.getElementById('metric-locations');
    const breakdownEl = document.getElementById('metric-breakdown');
    if (!section) return;

    try {
      const res = await fetch('/api/public/vehicles', { credentials: 'same-origin' });
      if (!res.ok) {
        section.classList.add('hidden');
        return;
      }

      const payload = await res.json();
      const vehicles = Array.isArray(payload.vehicles) ? payload.vehicles : [];

      if (!vehicles.length) {
        section.classList.add('hidden');
        return;
      }

      const brands = new Set(vehicles.map((v) => String(v.brand || '').trim()).filter(Boolean));
      const models = new Set(
        vehicles
          .map((v) => `${String(v.brand || '').trim()}:${String(v.model || v.title || '').trim()}`)
          .filter((x) => x !== ':')
      );
      const locations = new Set(vehicles.map((v) => String(v.location || '').trim()).filter(Boolean));
      const newCount = vehicles.filter((v) => String(v.category || '').toLowerCase() === 'nuevo').length;
      const usedCount = vehicles.filter((v) => String(v.category || '').toLowerCase() === 'usado').length;

      const metricsData = [
        { el: vehiclesEl, value: vehicles.length },
        { el: brandsEl, value: brands.size },
        { el: modelsEl, value: models.size },
        { el: locationsEl, value: Math.max(locations.size, 1) }
      ];

      if (breakdownEl) {
        const locList = Array.from(locations).join(' · ');
        breakdownEl.textContent = `${newCount} unidades nuevas 0 km · ${usedCount} usados certificados${locList ? ` · Disponibilidad en ${locList}` : ''}`;
      }

      let animated = false;
      const triggerNumbers = () => {
        if (animated) return;
        animated = true;
        metricsData.forEach((m) => animateCounter(m.el, m.value));
      };

      if ('IntersectionObserver' in window) {
        const obs = new IntersectionObserver(
          (entries) => {
            if (entries.some((e) => e.isIntersecting)) {
              triggerNumbers();
              obs.disconnect();
            }
          },
          { threshold: 0.15 }
        );
        obs.observe(section);
      } else {
        triggerNumbers();
      }
    } catch {
      section.classList.add('hidden');
    }
  }

  function initGsapEditorialMotion() {
    if (prefersReducedMotion || typeof window.gsap === 'undefined') return;
    const gsap = window.gsap;
    if (typeof window.ScrollTrigger !== 'undefined') {
      gsap.registerPlugin(window.ScrollTrigger);
    }

    try {
      const heroTargets = document.querySelectorAll('.hero-anim-item');
      if (heroTargets.length) {
        gsap.from(heroTargets, {
          y: 22,
          opacity: 0,
          duration: 0.85,
          stagger: 0.09,
          ease: 'power3.out',
          clearProps: 'transform,opacity'
        });
      }

      const masthead = document.querySelector('.nosotros-hero-masthead');
      if (masthead) {
        gsap.from(masthead, {
          y: 16,
          opacity: 0,
          duration: 1.05,
          ease: 'power3.out',
          clearProps: 'transform,opacity'
        });
      }

      if (typeof window.ScrollTrigger !== 'undefined') {
        const heroMedia = document.querySelector('.nosotros-hero-media');
        if (heroMedia) {
          gsap.to(heroMedia, {
            yPercent: 9,
            ease: 'none',
            scrollTrigger: {
              trigger: '.nosotros-hero',
              start: 'top top',
              end: 'bottom top',
              scrub: true
            }
          });
        }

        document.querySelectorAll('.gsap-reveal').forEach((el) => {
          gsap.from(el, {
            y: 24,
            opacity: 0,
            duration: 0.72,
            ease: 'power3.out',
            immediateRender: false,
            clearProps: 'transform,opacity',
            scrollTrigger: {
              trigger: el,
              start: 'top 87%',
              once: true
            }
          });
        });

        document.querySelectorAll('.gsap-media-reveal img').forEach((img) => {
          gsap.from(img, {
            scale: 1.06,
            duration: 1.0,
            ease: 'power2.out',
            immediateRender: false,
            clearProps: 'transform',
            scrollTrigger: {
              trigger: img,
              start: 'top 88%',
              once: true
            }
          });
        });

        const immersiveImg = document.querySelector('.immersive-statement img');
        if (immersiveImg) {
          gsap.to(immersiveImg, {
            yPercent: 9,
            ease: 'none',
            scrollTrigger: {
              trigger: '.immersive-statement',
              start: 'top bottom',
              end: 'bottom top',
              scrub: true
            }
          });
        }
      }
    } catch {
      // Fallback: elements stay visible naturally
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    initReadingProgress();
    initImageFallbacks();
    initPhilosophySelector();
    initExperienceNarrative();
    initPlatformCapabilities();
    initPublicMetrics();
    initGsapEditorialMotion();
  });
})();
