/**
 * AURA MOTORS — INTERACCIONES VANILLA, CONTROL DE VIDEO Y MODALES
 * Maneja la reproducción del video Hero, modales de vehículos con registro real de vistas,
 * simulador de cuotas en RD$ conectado al backend y formulario de contacto real.
 */

document.addEventListener('DOMContentLoaded', () => {
  initHeroVideo();
  initVehicleModal();
  initCatalogFilters();
  initContactForm();
});

/* ==========================================================================
   1. CONTROL DEL VIDEO HERO CINEMATOGRÁFICO DE SUV / 4X4 EN MOVIMIENTO
   ========================================================================== */
function initHeroVideo() {
  if (document.getElementById('home-video-toggle')) return;
  const video = document.getElementById('hero-video');
  const playPauseBtn = document.getElementById('hero-play-pause');
  const muteBtn = document.getElementById('hero-mute');
  const playIcon = document.getElementById('icon-play');
  const pauseIcon = document.getElementById('icon-pause');
  const soundOnIcon = document.getElementById('icon-sound-on');
  const soundOffIcon = document.getElementById('icon-sound-off');

  if (!video) return;

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReducedMotion) {
    video.pause();
    if (playIcon && pauseIcon) {
      playIcon.classList.remove('hidden');
      pauseIcon.classList.add('hidden');
    }
  }

  if (playPauseBtn) {
    playPauseBtn.addEventListener('click', () => {
      if (video.paused) {
        video.play().then(() => {
          if (playIcon) playIcon.classList.add('hidden');
          if (pauseIcon) pauseIcon.classList.remove('hidden');
          playPauseBtn.setAttribute('aria-label', 'Pausar video');
        }).catch(() => {});
      } else {
        video.pause();
        if (playIcon) playIcon.classList.remove('hidden');
        if (pauseIcon) pauseIcon.classList.add('hidden');
        playPauseBtn.setAttribute('aria-label', 'Reproducir video');
      }
    });
  }

  if (muteBtn) {
    muteBtn.addEventListener('click', () => {
      video.muted = !video.muted;
      if (video.muted) {
        if (soundOnIcon) soundOnIcon.classList.add('hidden');
        if (soundOffIcon) soundOffIcon.classList.remove('hidden');
        muteBtn.setAttribute('aria-label', 'Activar sonido');
      } else {
        if (soundOnIcon) soundOnIcon.classList.remove('hidden');
        if (soundOffIcon) soundOffIcon.classList.add('hidden');
        muteBtn.setAttribute('aria-label', 'Silenciar video');
      }
    });
  }
}

/* ==========================================================================
   2. MODAL INTERACTIVO DE FICHA TÉCNICA Y CALCULADORA EN RD$
   ========================================================================== */
function initVehicleModal() {
  if (window.AuraVehicleUI?.openVehicleDetail) return;
  const modal = document.getElementById('vehicle-modal');
  if (!modal || modal.dataset.bound === '1') return;
  modal.dataset.bound = '1';

  const closeBtn = document.getElementById('modal-close-btn');

  const openModal = (card) => {
    const vehicleId = card.getAttribute('data-id') || card.getAttribute('data-sku') || '';
    const sku = card.getAttribute('data-sku') || '';
    const title = card.getAttribute('data-title') || 'Vehículo Aura Motors';
    const brand = card.getAttribute('data-brand') || '';
    const year = card.getAttribute('data-year') || '';
    const priceRd = card.getAttribute('data-price-rd') || 'RD$ 0';
    const priceNum = parseInt(card.getAttribute('data-price-numeric') || '4500000', 10);
    const mileage = card.getAttribute('data-mileage') || '0 km';
    const power = card.getAttribute('data-power') || '200 CV';
    const transmission = card.getAttribute('data-transmission') || 'Automática';
    const category = card.getAttribute('data-category') || 'Nuevo';
    const bodyType = card.getAttribute('data-body-type') || 'SUV & 4x4';
    const traction = card.getAttribute('data-traction') || '4x4 / AWD';
    const image = card.getAttribute('data-image') || '';
    const description = card.getAttribute('data-desc') || '';

    const modalTitle = document.getElementById('modal-vehicle-title');
    const modalSubtitle = document.getElementById('modal-vehicle-subtitle');
    const modalBadge = document.getElementById('modal-vehicle-badge');
    const modalImage = document.getElementById('modal-vehicle-image');
    const modalPrice = document.getElementById('modal-vehicle-price');
    const modalMileage = document.getElementById('modal-vehicle-mileage');
    const modalPower = document.getElementById('modal-vehicle-power');
    const modalTransmission = document.getElementById('modal-vehicle-trans');
    const modalDesc = document.getElementById('modal-vehicle-desc');
    const modalBodyType = document.getElementById('modal-vehicle-bodytype');
    const modalTraction = document.getElementById('modal-vehicle-traction');

    if (modalTitle) modalTitle.textContent = title;
    if (modalSubtitle) modalSubtitle.textContent = `${brand} · Año ${year} · Categoría: ${bodyType.toUpperCase()} · Tracción: ${traction}`;
    if (modalImage) modalImage.src = image;
    if (modalPrice) modalPrice.textContent = priceRd;
    if (modalMileage) modalMileage.textContent = mileage;
    if (modalPower) modalPower.textContent = power;
    if (modalTransmission) modalTransmission.textContent = transmission;
    if (modalDesc) modalDesc.textContent = description;
    if (modalBodyType) modalBodyType.textContent = bodyType;
    if (modalTraction) modalTraction.textContent = traction;

    if (modalBadge) {
      if (category === 'Nuevo') {
        modalBadge.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/85 border border-[#DA291C] text-[#DA291C] text-[10px] font-mono-tech uppercase font-semibold';
        modalBadge.textContent = '0 KM · NUEVO DE CONCESIONARIO';
      } else {
        modalBadge.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/85 border border-[#FFC000] text-[#FFC000] text-[10px] font-mono-tech uppercase font-semibold';
        modalBadge.textContent = 'AURA CERTIFIED · PERITAJE 150 PUNTOS';
      }
    }

    const reserveLink = modal.querySelector('a[data-action="reserve"]');
    if (reserveLink && (sku || vehicleId)) {
      const baseHref = reserveLink.getAttribute('href').split('?')[0];
      reserveLink.setAttribute('href', `${baseHref}?vehicle=${encodeURIComponent(sku || vehicleId)}`);
    }

    if (vehicleId) {
      fetch(`/api/public/vehicles/${encodeURIComponent(vehicleId)}/view`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-Requested-With': 'XMLHttpRequest' }
      }).catch(() => {});
    }

    initModalCalculator(priceNum, { id: vehicleId, title });

    modal.classList.remove('hidden');
    document.body.classList.add('overflow-hidden');
  };

  const closeModal = () => {
    modal.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
  };

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-open-modal]');
    if (btn) {
      e.preventDefault();
      const card = btn.closest('[data-title]') || btn;
      openModal(card);
    }
  });

  if (closeBtn) {
    closeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      closeModal();
    });
  }

  modal.addEventListener('click', (e) => {
    if (
      e.target === modal ||
      e.target.closest('#modal-close-btn') ||
      e.target.closest('.modal-close-btn') ||
      e.target.closest('#modal-secondary-close') ||
      e.target.closest('[data-close-modal]')
    ) {
      e.preventDefault();
      closeModal();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
      closeModal();
    }
  });
}

function initModalCalculator(priceNum, vehicleMeta = {}) {
  const downPaymentInput = document.getElementById('calc-downpayment-range');
  const downPaymentLabel = document.getElementById('calc-downpayment-label');
  const monthsButtons = document.querySelectorAll('[data-calc-months]');
  const monthlyResult = document.getElementById('calc-monthly-result');

  if (!downPaymentInput || !monthlyResult) return;

  let selectedMonths = 48;
  const initialDown = Math.round(priceNum * 0.20);
  const annualRate = Number(window.AURA_REFERENCE_RATE) || 8.9;

  downPaymentInput.min = 0;
  downPaymentInput.max = Math.round(priceNum * 0.60);
  downPaymentInput.step = 25000;
  downPaymentInput.value = initialDown;

  const recalculate = () => {
    const downVal = parseInt(downPaymentInput.value, 10);
    const loanAmount = Math.max(0, priceNum - downVal);
    const monthlyInterestRate = (annualRate / 100) / 12;

    const monthly = loanAmount > 0
      ? Math.round(
          (loanAmount * monthlyInterestRate * Math.pow(1 + monthlyInterestRate, selectedMonths)) /
          (Math.pow(1 + monthlyInterestRate, selectedMonths) - 1)
        )
      : 0;

    if (downPaymentLabel) {
      const pct = Math.round((downVal / priceNum) * 100);
      downPaymentLabel.textContent = `RD$ ${downVal.toLocaleString('es-DO')} (${pct}%)`;
    }

    monthlyResult.textContent = `RD$ ${monthly.toLocaleString('es-DO')}`;
  };

  downPaymentInput.oninput = recalculate;

  monthsButtons.forEach((btn) => {
    btn.onclick = () => {
      monthsButtons.forEach((b) => {
        b.classList.remove('bg-white', 'text-black', 'font-semibold');
        b.classList.add('bg-[#1A1A1E]', 'text-[#9E9EA7]');
      });
      btn.classList.add('bg-white', 'text-black', 'font-semibold');
      btn.classList.remove('bg-[#1A1A1E]', 'text-[#9E9EA7]');
      selectedMonths = parseInt(btn.getAttribute('data-calc-months'), 10);
      recalculate();
    };
  });

  // Registrar simulación real si el usuario hace clic en solicitar prueba/reserva
  const reserveAnchor = document.querySelector('#vehicle-modal a[data-action="reserve"]');
  if (reserveAnchor) {
    reserveAnchor.onclick = () => {
      const downPayment = parseInt(downPaymentInput.value, 10) || 0;
      fetch('/api/public/financing-simulations', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({
          vehicleId: vehicleMeta.id || '',
          vehicleTitle: vehicleMeta.title || '',
          vehiclePrice: priceNum,
          downPayment,
          months: selectedMonths
        }),
        keepalive: true
      }).catch(() => {});
    };
  }

  recalculate();
}

/* ==========================================================================
   3. FILTROS RÁPIDOS MULTI-CATEGORÍA Y BUSCADOR AUTOMOTRIZ (ESTILO DOMINICANO)
   ========================================================================== */
function initCatalogFilters() {
  const vehicleCards = document.querySelectorAll('.vehicle-card');
  if (!vehicleCards.length) return;

  const filterEstado = document.getElementById('filter-estado');
  const filterMarca = document.getElementById('filter-marca');
  const filterModelo = document.getElementById('filter-modelo');
  const filterYearFrom = document.getElementById('filter-year-from');
  const filterYearTo = document.getElementById('filter-year-to');
  const filterMoneda = document.getElementById('filter-moneda');
  const filterPriceFrom = document.getElementById('filter-price-from');
  const filterPriceTo = document.getElementById('filter-price-to');
  const filterLugar = document.getElementById('filter-lugar');
  const submitBtn = document.getElementById('filter-submit-btn');
  const clearBtn = document.getElementById('filter-btn-clear');
  const codeBtn = document.getElementById('filter-btn-code');
  const emptyResetBtn = document.getElementById('empty-state-reset-btn');
  const typeButtons = document.querySelectorAll('[data-type-filter]');

  const categoryButtons = document.querySelectorAll('[data-category-filter], [data-filter-btn]');
  const conditionButtons = document.querySelectorAll('[data-condition-filter]');
  const searchInput = document.getElementById('catalog-search-input');
  const countBadge = document.getElementById('vehicle-results-count');
  const emptyState = document.getElementById('catalog-empty-state');

  const urlParams = new URLSearchParams(window.location.search);
  const normalizeParam = (val) => (val || '').trim();

  let activeType = normalizeParam(urlParams.get('type') || urlParams.get('category')).toLowerCase() || 'all';
  let activeCode = '';
  let searchQuery = normalizeParam(urlParams.get('search') || urlParams.get('q')).toLowerCase();
  let activeCondition = normalizeParam(urlParams.get('condition')) || 'all';
  let queryBrand = normalizeParam(urlParams.get('brand')).toLowerCase();
  let queryModel = normalizeParam(urlParams.get('model')).toLowerCase();
  let queryPriceMin = parseInt(urlParams.get('priceMin') || '0', 10) || 0;
  let queryPriceMax = parseInt(urlParams.get('priceMax') || '999999999', 10) || 999999999;

  if (searchInput && searchQuery) {
    searchInput.value = urlParams.get('search') || urlParams.get('q') || '';
  }
  if (filterEstado && activeCondition !== 'all') {
    filterEstado.value = activeCondition;
  }

  function syncCategoryButtonsUI() {
    categoryButtons.forEach((b) => {
      const catVal = (b.getAttribute('data-category-filter') || b.getAttribute('data-filter-btn') || 'all').toLowerCase();
      const isMatch = catVal === activeType ||
        (activeType === 'jeepeta' && catVal === 'suv') ||
        (activeType === 'camioneta' && catVal === 'pickup') ||
        (activeType === 'coupe' && catVal === 'deportivo');
      b.classList.toggle('bg-white', isMatch);
      b.classList.toggle('text-black', isMatch);
      b.classList.toggle('font-semibold', isMatch);
      b.classList.toggle('border-white', isMatch);
      b.classList.toggle('bg-[#111113]', !isMatch);
      b.classList.toggle('text-[#9E9EA7]', !isMatch);
      b.classList.toggle('border-[#27272D]', !isMatch);
    });
  }

  function syncConditionButtonsUI() {
    conditionButtons.forEach((b) => {
      const condVal = b.getAttribute('data-condition-filter') || 'all';
      const isMatch = condVal.toLowerCase() === activeCondition.toLowerCase();
      b.classList.remove('bg-white', 'text-black', 'font-semibold', 'text-[#DA291C]', 'text-[#FFC000]', 'text-[#9E9EA7]');
      if (isMatch) {
        b.classList.add('bg-white', 'text-black', 'font-semibold');
      } else if (condVal === 'Nuevo') {
        b.classList.add('text-[#DA291C]');
      } else if (condVal === 'Usado') {
        b.classList.add('text-[#FFC000]');
      } else {
        b.classList.add('text-[#9E9EA7]');
      }
    });
  }

  function formatQueryCurrency(val) {
    return `RD$ ${(Number(val) || 0).toLocaleString('en-US')}`;
  }

  function renderQueryFilterBar() {
    const existing = document.getElementById('catalog-query-summary');
    const chips = [];
    if (queryBrand) chips.push(`Marca: ${urlParams.get('brand') || queryBrand}`);
    if (queryModel) chips.push(`Modelo: ${urlParams.get('model') || queryModel}`);
    if (queryPriceMin > 0 && queryPriceMax < 999999999) {
      chips.push(`Presupuesto: ${formatQueryCurrency(queryPriceMin)} – ${formatQueryCurrency(queryPriceMax)}`);
    } else if (queryPriceMin > 0) {
      chips.push(`Desde ${formatQueryCurrency(queryPriceMin)}`);
    } else if (queryPriceMax < 999999999) {
      chips.push(`Hasta ${formatQueryCurrency(queryPriceMax)}`);
    }

    if (!chips.length) {
      existing?.remove();
      return;
    }

    const host = document.getElementById('vehicles-grid')?.parentElement;
    if (!host) return;
    let bar = existing;
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'catalog-query-summary';
      bar.className = 'flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#111113] border border-[#27272D] text-xs font-mono-tech text-[#D1D1D6]';
      const gridEl = document.getElementById('vehicles-grid');
      host.insertBefore(bar, gridEl);
    }

    bar.innerHTML = '';
    const left = document.createElement('div');
    left.className = 'flex flex-wrap items-center gap-2';
    const label = document.createElement('span');
    label.className = 'text-[#9E9EA7] uppercase tracking-wider text-[11px]';
    label.textContent = 'Filtros activos:';
    left.appendChild(label);

    chips.forEach((text) => {
      const tag = document.createElement('span');
      tag.className = 'px-2.5 py-1 rounded-md bg-[#1A1A1E] border border-[#27272D] text-white text-[11px]';
      tag.textContent = text;
      left.appendChild(tag);
    });

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'px-3 py-1 rounded-md border border-[#DA291C]/50 text-[#DA291C] hover:bg-[#DA291C] hover:text-white transition-colors text-[11px] uppercase cursor-pointer';
    resetBtn.textContent = 'Limpiar selección';
    resetBtn.addEventListener('click', resetAllFilters);

    bar.appendChild(left);
    bar.appendChild(resetBtn);
  }

  function clearUrlQueryFilters() {
    try {
      const cleanUrl = new URL(window.location.href);
      ['brand', 'model', 'type', 'category', 'condition', 'priceMin', 'priceMax', 'search', 'q'].forEach((k) => {
        cleanUrl.searchParams.delete(k);
      });
      window.history.replaceState({}, '', cleanUrl.toString());
    } catch {}
  }

  function applyFilters() {
    let visibleCount = 0;

    const selectedEstado = filterEstado ? filterEstado.value.toLowerCase() : activeCondition.toLowerCase();
    const selectedMarca = filterMarca && filterMarca.value !== 'all' ? filterMarca.value.toLowerCase() : (queryBrand || 'all');
    const selectedModelo = filterModelo && filterModelo.value !== 'all' ? filterModelo.value.toLowerCase() : (queryModel || 'all');
    const yearFrom = filterYearFrom && filterYearFrom.value !== 'all' ? parseInt(filterYearFrom.value, 10) : 0;
    const yearTo = filterYearTo && filterYearTo.value !== 'all' ? parseInt(filterYearTo.value, 10) : 9999;
    const priceMin = filterPriceFrom && parseInt(filterPriceFrom.value || '0', 10) > 0
      ? parseInt(filterPriceFrom.value, 10)
      : queryPriceMin;
    const priceMax = filterPriceTo && filterPriceTo.value !== '999999999'
      ? parseInt(filterPriceTo.value, 10)
      : queryPriceMax;
    const selectedLugar = filterLugar ? filterLugar.value.toLowerCase() : 'all';

    vehicleCards.forEach((card) => {
      const cardTitle = (card.getAttribute('data-title') || '').toLowerCase();
      const cardBrand = (card.getAttribute('data-brand') || '').toLowerCase();
      const cardModel = (card.getAttribute('data-model') || cardTitle).toLowerCase();
      const cardYear = parseInt(card.getAttribute('data-year') || '2025', 10);
      const cardPrice = parseInt(card.getAttribute('data-price-numeric') || '0', 10);
      const cardCondition = (card.getAttribute('data-category') || '').toLowerCase();
      const cardBodyType = (card.getAttribute('data-body-type') || '').toLowerCase();
      const cardLocation = (card.getAttribute('data-location') || '').toLowerCase();
      const cardSku = (card.getAttribute('data-sku') || '').toLowerCase();
      const cardDesc = (card.getAttribute('data-desc') || '').toLowerCase();

      const matchEstado = selectedEstado === 'all' ||
        cardCondition.includes(selectedEstado) ||
        (selectedEstado === 'nuevo' && cardCondition === 'nuevo') ||
        (selectedEstado === 'usado' && cardCondition === 'usado');

      const matchMarca = selectedMarca === 'all' || cardBrand.includes(selectedMarca);
      const matchModelo = selectedModelo === 'all' || cardModel.includes(selectedModelo) || cardTitle.includes(selectedModelo);
      const matchYear = cardYear >= yearFrom && cardYear <= yearTo;
      const matchPrice = cardPrice >= priceMin && cardPrice <= priceMax;
      const matchLugar = selectedLugar === 'all' || cardLocation.includes(selectedLugar);

      let matchType = true;
      if (activeType !== 'all') {
        if (activeType === 'jeepeta' || activeType === 'suv') {
          matchType = cardBodyType.includes('suv') || cardBodyType.includes('jeepeta');
        } else if (activeType === 'camioneta' || activeType === 'pickup') {
          matchType = cardBodyType.includes('pickup') || cardBodyType.includes('camioneta');
        } else if (activeType === 'coupe' || activeType === 'deportivo') {
          matchType = cardBodyType.includes('coupe') || cardBodyType.includes('deportivo');
        } else if (activeType === 'compacto' || activeType === 'hibrido') {
          matchType = cardBodyType.includes('compacto') || cardBodyType.includes('hibrido') || cardTitle.includes('vitz');
        } else if (activeType === 'sedan') {
          matchType = cardBodyType.includes('sedan');
        } else {
          matchType = cardBodyType.includes(activeType);
        }
      }

      const matchCode = !activeCode || cardSku.includes(activeCode) || cardTitle.includes(activeCode);
      const matchSearch = !searchQuery || cardTitle.includes(searchQuery) || cardBrand.includes(searchQuery) || cardModel.includes(searchQuery) || cardDesc.includes(searchQuery);

      if (matchEstado && matchMarca && matchModelo && matchYear && matchPrice && matchLugar && matchType && matchCode && matchSearch) {
        card.classList.remove('hidden');
        card.classList.add('reveal-on-scroll', 'is-revealed');
        visibleCount++;
      } else {
        card.classList.add('hidden');
      }
    });

    if (countBadge) {
      countBadge.textContent = `${visibleCount} vehículo${visibleCount === 1 ? '' : 's'} disponible${visibleCount === 1 ? '' : 's'}`;
    }

    if (emptyState) {
      emptyState.classList.toggle('hidden', visibleCount > 0);
    }

    renderQueryFilterBar();
  }

  [filterEstado, filterMarca, filterModelo, filterYearFrom, filterYearTo, filterMoneda, filterPriceFrom, filterPriceTo, filterLugar].forEach((el) => {
    if (el) {
      el.onchange = () => {
        activeCode = '';
        applyFilters();
      };
    }
  });

  if (submitBtn) {
    submitBtn.onclick = (e) => {
      e.preventDefault();
      applyFilters();
      document.getElementById('vehicles-grid')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  }

  function resetAllFilters() {
    if (filterEstado) filterEstado.value = 'all';
    if (filterMarca) filterMarca.value = 'all';
    if (filterModelo) filterModelo.value = 'all';
    if (filterYearFrom) filterYearFrom.value = 'all';
    if (filterYearTo) filterYearTo.value = 'all';
    if (filterMoneda) filterMoneda.value = 'RD';
    if (filterPriceFrom) filterPriceFrom.value = '0';
    if (filterPriceTo) filterPriceTo.value = '999999999';
    if (filterLugar) filterLugar.value = 'all';
    if (searchInput) searchInput.value = '';
    const inlineCodeInput = document.getElementById('inline-code-search-input');
    if (inlineCodeInput) inlineCodeInput.value = '';

    activeType = 'all';
    activeCondition = 'all';
    activeCode = '';
    searchQuery = '';
    queryBrand = '';
    queryModel = '';
    queryPriceMin = 0;
    queryPriceMax = 999999999;

    clearUrlQueryFilters();

    typeButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-type-filter') === 'all');
    });

    syncCategoryButtonsUI();
    syncConditionButtonsUI();
    applyFilters();
  }

  if (clearBtn) clearBtn.onclick = (e) => { e.preventDefault(); resetAllFilters(); };
  if (emptyResetBtn) emptyResetBtn.onclick = (e) => { e.preventDefault(); resetAllFilters(); };

  // Buscador inline por Código SKU sin usar window.prompt
  if (codeBtn) {
    codeBtn.onclick = (e) => {
      e.preventDefault();
      let box = document.getElementById('inline-code-search-box');
      if (!box) {
        box = document.createElement('div');
        box.id = 'inline-code-search-box';
        box.className = 'mt-3 flex items-center gap-2 p-2.5 rounded-xl bg-[#1A1A1E] border border-[#27272D]';
        box.innerHTML = `
          <input id="inline-code-search-input" type="text" placeholder="Ej: AM-2025-04, Hilux, Sonata..." class="flex-1 bg-transparent text-xs font-mono-tech text-white focus:outline-none">
          <button id="inline-code-apply" type="button" class="px-3 py-1 rounded-lg bg-[#DA291C] text-white text-[10px] font-mono-tech uppercase font-semibold">Aplicar</button>
        `;
        codeBtn.parentElement?.parentElement?.appendChild(box);
        const inp = box.querySelector('#inline-code-search-input');
        const go = () => {
          activeCode = (inp?.value || '').trim().toLowerCase();
          applyFilters();
          document.getElementById('vehicles-grid')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        };
        box.querySelector('#inline-code-apply')?.addEventListener('click', go);
        inp?.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            go();
          }
        });
      } else {
        box.classList.toggle('hidden');
      }
      document.getElementById('inline-code-search-input')?.focus();
    };
  }

  typeButtons.forEach((btn) => {
    btn.onclick = (e) => {
      e.preventDefault();
      activeType = btn.getAttribute('data-type-filter') || 'all';
      typeButtons.forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      applyFilters();
      document.getElementById('vehicles-grid')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  });

  categoryButtons.forEach((btn) => {
    btn.onclick = (e) => {
      e.preventDefault();
      activeType = (btn.getAttribute('data-category-filter') || btn.getAttribute('data-filter-btn') || 'all').toLowerCase();
      syncCategoryButtonsUI();
      applyFilters();
    };
  });

  conditionButtons.forEach((btn) => {
    btn.onclick = (e) => {
      e.preventDefault();
      const cond = btn.getAttribute('data-condition-filter') || 'all';
      activeCondition = cond;
      if (filterEstado) filterEstado.value = cond;
      syncConditionButtonsUI();
      applyFilters();
    };
  });

  if (searchInput) {
    searchInput.oninput = (e) => {
      searchQuery = e.target.value.trim().toLowerCase();
      applyFilters();
    };
  }

  syncCategoryButtonsUI();
  syncConditionButtonsUI();
  applyFilters();
}

window.initCatalogFilters = initCatalogFilters;
window.initVehicleModal = initVehicleModal;

/* ==========================================================================
   4. ENVÍO REAL DEL FORMULARIO DE CONTACTO AL BACKEND (/api/public/inquiries)
   ========================================================================== */
function initContactForm() {
  const form = document.getElementById('dealership-contact-form');
  const alertSuccess = document.getElementById('form-success-alert');

  if (!form) return;

  const type = new URLSearchParams(location.search).get('tipo') === 'cotizacion' ? 'COTIZACION' : 'INFORMACION';
  const vehicleEl = form.querySelector('[name="vehicle"]');
  if (type === 'COTIZACION' && vehicleEl) {
    vehicleEl.required = true;
    const help = document.createElement('p');
    help.id = 'contact-vehicle-help';
    help.className = 'aura-form-hint';
    help.textContent = 'Selecciona un vehículo publicado para solicitar la cotización.';
    vehicleEl.after(help);
    vehicleEl.setAttribute('aria-describedby', help.id);
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const nameEl = form.querySelector('[name="name"]');
    const phoneEl = form.querySelector('[name="phone"]');
    const emailEl = form.querySelector('[name="email"]');
    const locationEl = form.querySelector('[name="location"]:checked');
    const commentsEl = form.querySelector('[name="comments"]');

    let isValid = true;
    [nameEl, phoneEl, emailEl].forEach((input) => {
      if (input && !input.value.trim()) {
        input.classList.add('border-[#DA291C]');
        isValid = false;
      } else if (input) {
        input.classList.remove('border-[#DA291C]');
      }
    });
    if (!isValid) return;

    const finish = AuraForms.begin(form);
    if (!finish) return;
    form.querySelector('#form-error-alert')?.remove();

    try {
      const extraHeaders = window.AuraAuth?.getAuthHeaders
        ? window.AuraAuth.getAuthHeaders({ 'Content-Type': 'application/json' })
        : { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' };

      const res = await fetch('/api/public/inquiries', {
        method: 'POST',
        credentials: 'same-origin',
        headers: extraHeaders,
        body: JSON.stringify({
          name: nameEl?.value.trim(),
          phone: phoneEl?.value.trim(),
          email: emailEl?.value.trim(),
          vehicle: vehicleEl?.value || '',
          type,
          location: locationEl?.value || 'Santo Domingo',
          comments: commentsEl?.value.trim() || ''
        })
      });
      const data = await res.json();
      if (res.status === 403) {
        if (window.AuraAuth?.showPermissionDenied) {
          window.AuraAuth.showPermissionDenied(data);
        }
        throw new Error(data.error || 'No posee los permisos necesarios para enviar consultas.');
      }
      if (!res.ok) throw new Error(data.error || 'No se pudo enviar la solicitud.');

      if (alertSuccess) {
        const msgEl = alertSuccess.querySelector('p');
        if (msgEl && data.inquiry?.code) {
          msgEl.textContent = `Registro ${data.inquiry.code} creado en el CRM de Aura Motors. Un asesor se comunicará con usted a la brevedad.`;
        }
        alertSuccess.classList.remove('hidden');
        const status = document.getElementById('contact-form-status');
        if (status) status.textContent = msgEl?.textContent || 'Solicitud enviada.';
        alertSuccess.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      form.reset();
      setTimeout(() => alertSuccess?.classList.add('hidden'), 7000);
    } catch (err) {
      const errDiv = document.getElementById('form-error-alert') || document.createElement('div');
      errDiv.id = 'form-error-alert';
      errDiv.setAttribute('role', 'alert');
      errDiv.className = 'p-3 bg-[#DA291C]/10 border border-[#DA291C] rounded-lg text-xs font-mono-tech text-[#DA291C]';
      errDiv.textContent = AuraForms.errorText(err);
      form.prepend(errDiv);
    } finally {
      finish();
    }
  });
}
