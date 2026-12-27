/**
 * AURA MOTORS — PORTADA CINEMATOGRÁFICA & SCROLLYTELLING
 * Orquesta video hero responsivo, GSAP ScrollTrigger (no bloqueante),
 * buscador conectado al catálogo real, showcase interactivo, scrollytelling
 * y simulador referencial hidratado desde PostgreSQL (/api/public/vehicles).
 */
(function () {
  const STATE = {
    vehicles: [],
    settings: { referenceInterestRate: 8.9, defaultDownPaymentPct: 20 },
    activeScrollyIndex: 0,
    hydrated: false
  };

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRd(num) {
    return `RD$ ${Math.round(Number(num) || 0).toLocaleString('en-US')}`;
  }

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /* ========================================================================
     1. VIDEO HERO RESPONSIVO Y EFICIENTE (SIN MARCA DE AGUA)
     ======================================================================== */
  function initHeroVideoController() {
    const video = document.getElementById('hero-video');
    const heroSection = document.getElementById('hero-section') || video?.closest('section');
    const playPauseBtn = document.getElementById('hero-play-pause');

    if (!video) return;

    const connection = navigator.connection;
    const useMobileStream = matchMedia('(max-width: 767px)').matches || connection?.saveData ||
      ['2g', 'slow-2g'].includes(connection?.effectiveType);
    const preferredSrc = useMobileStream ? video.dataset.srcMobile : video.dataset.srcDesktop;
    let userWantsPlayback;
    let visible = true;
    let dialogOpen = document.body.classList.contains('aura-dialog-open');

    const iconPlay = document.getElementById('icon-play');
    const iconPause = document.getElementById('icon-pause');
    const syncVideoIcons = () => {
      if (iconPlay) iconPlay.classList.toggle('hidden', !video.paused);
      if (iconPause) iconPause.classList.toggle('hidden', video.paused);
      playPauseBtn?.setAttribute('aria-label', video.paused ? 'Reproducir video' : 'Pausar video');
    };
    const syncPlayback = () => {
      const play = userWantsPlayback ?? (!prefersReducedMotion() && !connection?.saveData);
      if (!play || !visible || dialogOpen || document.hidden) {
        if (!video.paused) video.pause();
        return;
      }
      if (!video.hasAttribute('src')) video.src = preferredSrc;
      if (video.paused) video.play().catch(() => {});
    };
    video.addEventListener('play', syncVideoIcons);
    video.addEventListener('pause', syncVideoIcons);
    syncVideoIcons();
    playPauseBtn?.addEventListener('click', () => {
      userWantsPlayback = video.paused;
      syncPlayback();
    });
    document.getElementById('hero-mute')?.addEventListener('click', event => {
      video.muted = !video.muted;
      document.getElementById('icon-sound-on')?.classList.toggle('hidden', video.muted);
      document.getElementById('icon-sound-off')?.classList.toggle('hidden', !video.muted);
      event.currentTarget.setAttribute('aria-label', video.muted ? 'Activar sonido' : 'Silenciar video');
    });
    document.addEventListener('aura:dialog-opening', () => { dialogOpen = true; syncPlayback(); });
    document.addEventListener('aura:dialog-closed', () => { dialogOpen = false; syncPlayback(); });
    document.addEventListener('visibilitychange', syncPlayback);

    if ('IntersectionObserver' in window && heroSection) {
      const visObserver = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        syncPlayback();
      }, { threshold: 0.05 });
      visObserver.observe(heroSection);
    } else syncPlayback();
  }

  /* ========================================================================
     2. COREOGRAFÍA SCROLLTRIGGER (GSAP 3 + FALLBACK LIMPIO)
     ======================================================================== */
  function initHomepageChoreography() {
    const closingBg = document.querySelector('.home-closing-bg');
    const closingSection = document.querySelector('.home-closing');
    if (!closingBg || !closingSection || prefersReducedMotion() ||
        !matchMedia('(hover: hover) and (pointer: fine)').matches || !('IntersectionObserver' in window)) return;

    const observer = new IntersectionObserver(async ([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      try {
        for (const file of ['gsap.min.js', 'ScrollTrigger.min.js']) {
          await new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/' + file;
            script.onload = resolve;
            script.onerror = reject;
            document.head.appendChild(script);
          });
        }
        window.gsap.registerPlugin(window.ScrollTrigger);
        window.gsap.fromTo(closingBg, { yPercent: -5 }, {
          yPercent: 5,
          ease: 'none',
          scrollTrigger: { trigger: closingSection, start: 'top bottom', end: 'bottom top', scrub: true }
        });
      } catch {}
    }, { rootMargin: '400px' });
    observer.observe(closingSection);
  }

  /* ========================================================================
     3. STICKY SCROLLYTELLING INTERACTIVO (5 CAPÍTULOS)
     ======================================================================== */
  const SCROLLY_CHAPTERS = [
    {
      index: 0,
      matchKeywords: ['911', 'porsche'],
      fallbackLabel: 'Porsche 911 GT3 RS Weissach',
      specLine: 'Aerodinámica activa · Chasis calibrado'
    },
    {
      index: 1,
      matchKeywords: ['gle', 'mercedes', '4runner'],
      fallbackLabel: 'Mercedes-Benz GLE 450 AMG Line',
      specLine: '381 CV EQ Boost · Tracción 4MATIC'
    },
    {
      index: 2,
      matchKeywords: ['camry', 'k5', 'civic'],
      fallbackLabel: 'Kia K5 SX 2.0 GT-Line',
      specLine: 'Cabina orientada al conductor · Asistencias activas'
    },
    {
      index: 3,
      matchKeywords: ['prado', 'fortuner', 'cr-v'],
      fallbackLabel: 'Toyota Land Cruiser Prado TXL',
      specLine: '3 filas en cuero · Suspensión adaptativa'
    },
    {
      index: 4,
      matchKeywords: ['hilux', 'prado', '4runner'],
      fallbackLabel: 'Toyota Hilux SR5 4x4 2.8 D-4D',
      specLine: 'Control integral 4x4 en cualquier ruta de RD'
    }
  ];

  function findVehicleForChapter(chapterIdx) {
    const cfg = SCROLLY_CHAPTERS[chapterIdx] || SCROLLY_CHAPTERS[0];
    if (!STATE.vehicles.length) return null;
    for (const kw of cfg.matchKeywords) {
      const found = STATE.vehicles.find((v) =>
        `${v.brand} ${v.model} ${v.title}`.toLowerCase().includes(kw)
      );
      if (found) return found;
    }
    return STATE.vehicles[chapterIdx % STATE.vehicles.length] || STATE.vehicles[0];
  }

  function activateScrollyStep(index) {
    const steps = document.querySelectorAll('.home-scrolly-step');
    const frames = document.querySelectorAll('.home-scrolly-frame');
    if (!steps.length || !frames.length) return;

    const clamped = Math.max(0, Math.min(steps.length - 1, Number(index) || 0));
    STATE.activeScrollyIndex = clamped;

    steps.forEach((step, idx) => {
      const active = idx === clamped;
      step.classList.toggle('is-active', active);
      step.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    frames.forEach((frame, idx) => {
      frame.classList.toggle('is-active', idx === clamped);
    });

    const matched = findVehicleForChapter(clamped);
    const captionTitle = document.getElementById('scrolly-caption-title');
    const captionSpec = document.getElementById('scrolly-caption-spec');
    const captionBtn = document.getElementById('scrolly-caption-btn');

    const cfg = SCROLLY_CHAPTERS[clamped] || SCROLLY_CHAPTERS[0];
    if (matched) {
      if (captionTitle) captionTitle.textContent = matched.title;
      if (captionSpec) {
        const parts = [matched.year, matched.power || matched.traction, matched.priceFormatted].filter(Boolean);
        captionSpec.textContent = parts.join(' · ');
      }
      if (captionBtn) {
        captionBtn.classList.remove('hidden');
        captionBtn.onclick = () => {
          if (window.AuraVehicleUI?.openVehicleDetail) {
            window.AuraVehicleUI.openVehicleDetail(matched);
          } else {
            window.location.href = `pages/vehiculos.html?vehiculo=${encodeURIComponent(matched.sku || matched.id)}`;
          }
        };
      }
    } else {
      if (captionTitle) captionTitle.textContent = cfg.fallbackLabel;
      if (captionSpec) captionSpec.textContent = cfg.specLine;
    }
  }

  function initScrollytelling() {
    const steps = document.querySelectorAll('.home-scrolly-step');
    if (!steps.length) return;

    steps.forEach((step, idx) => {
      step.addEventListener('click', () => activateScrollyStep(idx));
      step.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          activateScrollyStep(idx);
        }
      });
    });

    if ('IntersectionObserver' in window) {
      const obs = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const idx = parseInt(entry.target.getAttribute('data-scrolly-step') || '0', 10);
            activateScrollyStep(idx);
          }
        });
      }, { rootMargin: '-38% 0px -38% 0px', threshold: 0.1 });

      steps.forEach((step) => obs.observe(step));
    }

    activateScrollyStep(0);
  }

  /* ========================================================================
     4. BUSCADOR INTELIGENTE CONECTADO AL INVENTARIO REAL
     ======================================================================== */
  function matchBodyCategory(vehicle, typeKey) {
    if (!typeKey || typeKey === 'all') return true;
    const bt = String(vehicle.bodyType || '').toLowerCase();
    const title = String(vehicle.title || '').toLowerCase();
    if (typeKey === 'suv') return bt.includes('suv') || bt.includes('jeepeta');
    if (typeKey === 'pickup') return bt.includes('pickup') || bt.includes('camioneta');
    if (typeKey === 'sedan') return bt.includes('sedan');
    if (typeKey === 'compacto') return bt.includes('compacto') || bt.includes('hatch') || title.includes('vitz');
    if (typeKey === 'deportivo') return bt.includes('deportivo') || bt.includes('coupe');
    return bt.includes(typeKey);
  }

  function parsePriceRange(rangeKey) {
    if (!rangeKey || rangeKey === 'all') return { min: 0, max: 999999999 };
    const [minStr, maxStr] = rangeKey.split('-');
    return {
      min: parseInt(minStr || '0', 10) || 0,
      max: parseInt(maxStr || '999999999', 10) || 999999999
    };
  }

  function initSmartFinder(vehicles) {
    const form = document.getElementById('home-finder-form');
    const brandSel = document.getElementById('finder-brand');
    const modelSel = document.getElementById('finder-model');
    const typeSel = document.getElementById('finder-type');
    const condSel = document.getElementById('finder-condition');
    const priceSel = document.getElementById('finder-price');
    const countEl = document.getElementById('finder-live-count');
    const resetBtn = document.getElementById('finder-reset-btn');

    if (!form || !brandSel || !modelSel) return;

    const brands = Array.from(new Set(vehicles.map((v) => v.brand).filter(Boolean))).sort();
    brandSel.innerHTML = `<option value="all">Todas las marcas</option>` +
      brands.map((b) => `<option value="${esc(b)}">${esc(b)}</option>`).join('');

    const populateModels = () => {
      const selectedBrand = brandSel.value;
      const prevModel = modelSel.value;
      const pool = selectedBrand === 'all'
        ? vehicles
        : vehicles.filter((v) => v.brand.toLowerCase() === selectedBrand.toLowerCase());
      const models = Array.from(new Set(pool.map((v) => v.model).filter(Boolean))).sort();
      modelSel.innerHTML = `<option value="all">Todos los modelos</option>` +
        models.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('');
      if (models.includes(prevModel)) {
        modelSel.value = prevModel;
      }
    };

    const getMatchingVehicles = () => {
      const bVal = brandSel.value.toLowerCase();
      const mVal = modelSel.value.toLowerCase();
      const tVal = typeSel ? typeSel.value : 'all';
      const cVal = condSel ? condSel.value.toLowerCase() : 'all';
      const pRange = parsePriceRange(priceSel ? priceSel.value : 'all');

      return vehicles.filter((v) => {
        const matchBrand = bVal === 'all' || v.brand.toLowerCase() === bVal;
        const matchModel = mVal === 'all' || v.model.toLowerCase() === mVal || v.title.toLowerCase().includes(mVal);
        const matchType = matchBodyCategory(v, tVal);
        const matchCond = cVal === 'all' || v.category.toLowerCase() === cVal;
        const price = Number(v.priceNumeric) || 0;
        const matchPrice = price >= pRange.min && price <= pRange.max;
        return matchBrand && matchModel && matchType && matchCond && matchPrice;
      });
    };

    const updateLiveCount = () => {
      const matches = getMatchingVehicles();
      if (countEl) {
        countEl.textContent = matches.length === 1
          ? '1 vehículo coincide con tu selección'
          : `${matches.length} vehículos coinciden con tu selección`;
      }
      const hasCustom = brandSel.value !== 'all' || modelSel.value !== 'all' ||
        (typeSel && typeSel.value !== 'all') || (condSel && condSel.value !== 'all') ||
        (priceSel && priceSel.value !== 'all');
      if (resetBtn) resetBtn.classList.toggle('hidden', !hasCustom);
    };

    populateModels();
    updateLiveCount();

    if (form.dataset.bound === '1') return;
    form.dataset.bound = '1';

    brandSel.addEventListener('change', () => {
      populateModels();
      updateLiveCount();
    });

    [modelSel, typeSel, condSel, priceSel].forEach((sel) => {
      if (sel) sel.addEventListener('change', updateLiveCount);
    });

    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        brandSel.value = 'all';
        populateModels();
        modelSel.value = 'all';
        if (typeSel) typeSel.value = 'all';
        if (condSel) condSel.value = 'all';
        if (priceSel) priceSel.value = 'all';
        updateLiveCount();
      });
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const params = new URLSearchParams();
      if (brandSel.value !== 'all') params.set('brand', brandSel.value);
      if (modelSel.value !== 'all') params.set('model', modelSel.value);
      if (typeSel && typeSel.value !== 'all') params.set('type', typeSel.value);
      if (condSel && condSel.value !== 'all') params.set('condition', condSel.value);
      if (priceSel && priceSel.value !== 'all') {
        const pRange = parsePriceRange(priceSel.value);
        if (pRange.min > 0) params.set('priceMin', String(pRange.min));
        if (pRange.max < 999999999) params.set('priceMax', String(pRange.max));
      }
      const qs = params.toString();
      window.location.href = qs ? `pages/vehiculos.html?${qs}` : 'pages/vehiculos.html';
    });
  }

  /* ========================================================================
     5. VEHÍCULOS DESTACADOS (SPOTLIGHT + CARRIL HORIZONTAL)
     ======================================================================== */
  function selectShowcaseVehicles(vehicles) {
    const featured = vehicles.filter((v) => v.featured);
    const others = vehicles.filter((v) => !v.featured);
    const ordered = [...featured, ...others];

    const flagship = ordered.find((v) => v.sku === 'AM-2025-04') || ordered[0] || null;
    const rail = ordered.filter((v) => v !== flagship).slice(0, 7);
    return { flagship, rail };
  }

  function renderFeaturedShowcase(vehicles) {
    const flagshipHost = document.getElementById('home-featured-flagship');
    const railHost = document.getElementById('home-featured-rail');
    const prevBtn = document.getElementById('rail-prev-btn');
    const nextBtn = document.getElementById('rail-next-btn');
    const counterEl = document.getElementById('rail-counter');

    if (!vehicles.length || !window.AuraVehicleUI?.buildVehicleCardHtml) return;

    const { flagship, rail } = selectShowcaseVehicles(vehicles);

    if (flagshipHost && flagship) {
      flagshipHost.innerHTML = window.AuraVehicleUI.buildVehicleCardHtml(flagship, {
        variant: 'horizontal',
        reveal: false
      });
    }

    if (railHost && rail.length) {
      railHost.innerHTML = rail.map((v) => `
        <div class="home-rail-item">
          ${window.AuraVehicleUI.buildVehicleCardHtml(v, { variant: 'featured', reveal: false })}
        </div>
      `).join('');

      const updateRailState = () => {
        if (!prevBtn || !nextBtn) return;
        const maxScroll = railHost.scrollWidth - railHost.clientWidth;
        prevBtn.disabled = railHost.scrollLeft <= 6;
        nextBtn.disabled = railHost.scrollLeft >= maxScroll - 6;

        if (counterEl) {
          const itemWidth = railHost.querySelector('.home-rail-item')?.offsetWidth || 360;
          const approxIndex = Math.min(rail.length, Math.max(1, Math.round(railHost.scrollLeft / (itemWidth + 20)) + 1));
          counterEl.textContent = `${String(approxIndex).padStart(2, '0')} / ${String(rail.length).padStart(2, '0')}`;
        }
      };

      const stepRail = (dir) => {
        const card = railHost.querySelector('.home-rail-item');
        const stepSize = card ? card.offsetWidth + 22 : Math.round(railHost.clientWidth * 0.7);
        railHost.scrollBy({ left: dir * stepSize, behavior: 'smooth' });
      };

      if (prevBtn && prevBtn.dataset.bound !== '1') {
        prevBtn.dataset.bound = '1';
        prevBtn.addEventListener('click', () => stepRail(-1));
      }
      if (nextBtn && nextBtn.dataset.bound !== '1') {
        nextBtn.dataset.bound = '1';
        nextBtn.addEventListener('click', () => stepRail(1));
      }
      if (railHost.dataset.bound !== '1') {
        railHost.dataset.bound = '1';
        railHost.addEventListener('scroll', updateRailState, { passive: true });
        window.addEventListener('resize', updateRailState, { passive: true });
      }
      updateRailState();
    }
  }

  /* ========================================================================
     6. CATEGORÍAS REALES Y MARCAS DISPONIBLES DESDE POSTGRESQL
     ======================================================================== */
  function hydrateCategoryCounts(vehicles) {
    const keys = ['suv', 'deportivo', 'sedan', 'pickup', 'compacto'];
    keys.forEach((key) => {
      const count = vehicles.filter((v) => matchBodyCategory(v, key)).length;
      document.querySelectorAll(`[data-cat-count="${key}"]`).forEach((el) => {
        el.textContent = count === 1 ? '1 unidad disponible' : `${count} unidades disponibles`;
      });
    });
  }

  function getBrandGlyph(brand) {
    const b = brand.toLowerCase();
    if (b.includes('porsche')) {
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 4h14l-1.5 11.5L12 20l-5.5-4.5L5 4z"/><path d="M12 4v16M5 10h14"/></svg>';
    }
    if (b.includes('mercedes')) {
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="9"/><path d="M12 3v9l7.5 4.5M12 12l-7.5 4.5"/></svg>';
    }
    if (b.includes('toyota')) {
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><ellipse cx="12" cy="12" rx="9" ry="6"/><ellipse cx="12" cy="12" rx="3" ry="6"/><ellipse cx="12" cy="10.2" rx="6.5" ry="2.2"/></svg>';
    }
    if (b.includes('honda')) {
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="4" y="5" width="16" height="14" rx="3"/><path d="M8 8v8M16 8v8M8 12h8"/></svg>';
    }
    if (b.includes('hyundai')) {
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><ellipse cx="12" cy="12" rx="9" ry="5.5"/><path d="M8.5 15l2-6M13.5 15l2-6M9.5 12h5"/></svg>';
    }
    if (b.includes('kia')) {
      return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 15V9l4 6V9M12 9v6M16 15l2.5-6L21 15"/></svg>';
    }
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><polygon points="12 3 20 7.5 20 16.5 12 21 4 16.5 4 7.5"/></svg>';
  }

  function renderBrandsShowcase(vehicles) {
    const grid = document.getElementById('home-brands-grid');
    if (!grid || !vehicles.length) return;

    const counts = new Map();
    vehicles.forEach((v) => {
      const brand = String(v.brand || '').trim();
      if (!brand) return;
      counts.set(brand, (counts.get(brand) || 0) + 1);
    });

    const sortedBrands = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

    grid.innerHTML = sortedBrands.map(([brand, total]) => `
      <a href="pages/vehiculos.html?brand=${encodeURIComponent(brand)}" class="home-brand-card">
        <div class="home-brand-identity">
          <span class="home-brand-mark" aria-hidden="true">${getBrandGlyph(brand)}</span>
          <div>
            <span class="home-brand-name">${esc(brand)}</span>
            <span class="home-brand-count">${total === 1 ? '1 unidad en stock' : `${total} unidades en stock`}</span>
          </div>
        </div>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true" style="opacity:0.55;flex-shrink:0;">
          <path d="M9 18l6-6-6-6"/>
        </svg>
      </a>
    `).join('');
  }

  /* ========================================================================
     7. SIMULADOR REFERENCIAL DE FINANCIAMIENTO EN VIVO
     ======================================================================== */
  function initFinancePreview(vehicles, settings) {
    const selectEl = document.getElementById('home-finance-vehicle');
    const rangeEl = document.getElementById('home-finance-range');
    const downPctEl = document.getElementById('home-finance-down-pct');
    const downValEl = document.getElementById('home-finance-down-val');
    const monthlyEl = document.getElementById('home-finance-monthly');
    const loanEl = document.getElementById('home-finance-loan');
    const rateEl = document.getElementById('home-finance-rate-label');
    const termButtons = document.querySelectorAll('[data-home-term]');
    const detailBtn = document.getElementById('home-finance-open-detail');
    const contactLink = document.getElementById('home-finance-contact');

    if (!selectEl || !rangeEl || !vehicles.length) return;

    const rate = Number(settings?.referenceInterestRate) || Number(window.AURA_REFERENCE_RATE) || 8.9;
    const defaultDownPct = Math.min(50, Math.max(15, Number(settings?.defaultDownPaymentPct) || 20));
    let selectedMonths = 48;

    if (rateEl) rateEl.textContent = `${rate.toFixed(1)}% anual referencial`;

    selectEl.innerHTML = vehicles.map((v) => `
      <option value="${esc(v.id)}">${esc(v.title)} — ${esc(v.priceFormatted)}</option>
    `).join('');

    const preferredDefault = vehicles.find((v) => v.sku === 'AM-2025-04') || vehicles[0];
    if (preferredDefault) selectEl.value = preferredDefault.id;

    rangeEl.value = String(defaultDownPct);

    const recalculate = () => {
      const current = vehicles.find((v) => v.id === selectEl.value) || vehicles[0];
      if (!current) return;

      const price = Number(current.priceNumeric) || 0;
      const pct = Math.min(60, Math.max(15, parseInt(rangeEl.value || String(defaultDownPct), 10)));
      const downAmount = Math.round(price * (pct / 100));
      const loanAmount = Math.max(0, price - downAmount);
      const monthlyRate = (rate / 100) / 12;

      const monthly = loanAmount > 0 && monthlyRate > 0
        ? Math.round((loanAmount * monthlyRate * Math.pow(1 + monthlyRate, selectedMonths)) / (Math.pow(1 + monthlyRate, selectedMonths) - 1))
        : Math.round(loanAmount / selectedMonths);

      if (downPctEl) downPctEl.textContent = `${pct}%`;
      if (downValEl) downValEl.textContent = formatRd(downAmount);
      if (loanEl) loanEl.textContent = formatRd(loanAmount);
      if (monthlyEl) monthlyEl.textContent = `${formatRd(monthly)} / mes`;

      if (contactLink) {
        contactLink.href = `pages/contacto.html?vehicle=${encodeURIComponent(current.sku || current.id)}&intent=reserva`;
      }

      if (detailBtn) {
        detailBtn.onclick = () => {
          if (window.AuraVehicleUI?.openVehicleDetail) {
            window.AuraVehicleUI.openVehicleDetail(current);
          } else {
            window.location.href = `pages/vehiculos.html?vehiculo=${encodeURIComponent(current.sku || current.id)}`;
          }
        };
      }
    };

    if (selectEl.dataset.bound !== '1') {
      selectEl.dataset.bound = '1';
      selectEl.addEventListener('change', recalculate);
      rangeEl.addEventListener('input', recalculate);
      termButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedMonths = parseInt(btn.getAttribute('data-home-term') || '48', 10);
          termButtons.forEach((b) => b.classList.toggle('is-active', b === btn));
          recalculate();
        });
      });
    }

    recalculate();
  }

  /* ========================================================================
     8. HIDRATACIÓN COORDINADA CON /API/PUBLIC/VEHICLES
     ======================================================================== */
  function applyLivePayload(payload) {
    if (!payload || !Array.isArray(payload.vehicles) || !payload.vehicles.length) return;
    const rawList = payload.vehicles;
    const normalized = window.AuraVehicleUI?.normalizeVehicle
      ? rawList.map(window.AuraVehicleUI.normalizeVehicle)
      : rawList;

    STATE.vehicles = normalized;
    if (payload.settings) {
      STATE.settings = payload.settings;
    }
    STATE.hydrated = true;

    initSmartFinder(normalized);
    renderFeaturedShowcase(normalized);
    hydrateCategoryCounts(normalized);
    renderBrandsShowcase(normalized);
    initFinancePreview(normalized, STATE.settings);
    activateScrollyStep(STATE.activeScrollyIndex);
  }

  window.addEventListener('aura:public-vehicles-loaded', (e) => {
    if (e.detail) applyLivePayload(e.detail);
  });

  document.addEventListener('DOMContentLoaded', () => {
    initHeroVideoController();
    initScrollytelling();
    initHomepageChoreography();
    if (window.AURA_PUBLIC_DATA) applyLivePayload(window.AURA_PUBLIC_DATA);
  });
})();
