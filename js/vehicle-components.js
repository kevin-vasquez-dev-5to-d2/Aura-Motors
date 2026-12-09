/**
 * AURA MOTORS — COMPONENTES EDITORIALES DE VEHÍCULOS (CARDS & DETAIL EXPERIENCE)
 * Sistema unificado y reutilizable para Home, Catálogo, Nuevos, Usados y Detalle.
 */
(function () {
  const FAVORITES_KEY = 'aura_favorites_v1';
  const COMPARE_KEY = 'aura_compare_v1';

  const STATE = {
    vehicles: [],
    currentDetail: null,
    currentImageIndex: 0,
    lightboxOpen: false,
    lightboxImages: [],
    lightboxIndex: 0
  };

  /* ========================================================================
     UTILIDADES DE FORMATO Y NORMALIZACIÓN REAL
     ======================================================================== */
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatCurrency(num, currency = 'RD$') {
    const val = Math.round(Number(num) || 0);
    return `${currency} ${val.toLocaleString('en-US')}`;
  }

  function isSubPage() {
    return window.location.pathname.includes('/pages/');
  }

  function resolvePageHref(pageFile) {
    return isSubPage() ? pageFile : `pages/${pageFile}`;
  }

  function getReferenceRate() {
    return Number(window.AURA_REFERENCE_RATE) || 8.9;
  }

  function calcMonthlyQuote(priceNumeric, downPct = 0.2, months = 60, annualRate = getReferenceRate()) {
    const price = Number(priceNumeric) || 0;
    if (price <= 0) return 0;
    const downPayment = Math.round(price * downPct);
    const loan = Math.max(0, price - downPayment);
    const monthlyRate = (annualRate / 100) / 12;
    if (loan <= 0 || monthlyRate <= 0) return Math.round(loan / months);
    return Math.round(
      (loan * monthlyRate * Math.pow(1 + monthlyRate, months)) /
      (Math.pow(1 + monthlyRate, months) - 1)
    );
  }

  function deriveNameParts(raw) {
    const brand = String(raw.brand || '').trim();
    const model = String(raw.model || '').trim();
    const title = String(raw.title || `${brand} ${model}`.trim() || 'Vehículo Aura Motors').trim();
    const explicitVersion = String(raw.version || raw.trim || '').trim();

    if (explicitVersion) {
      return {
        brand: brand || title.split(' ')[0] || 'Aura Motors',
        modelName: model ? `${brand ? '' : ''}${model}` : title,
        fullModel: model && !title.toLowerCase().includes(model.toLowerCase()) ? model : title,
        version: explicitVersion,
        title
      };
    }

    // Separar limpiamente Marca / Modelo / Versión cuando viene en título compuesto real
    let working = title;
    if (brand && working.toLowerCase().startsWith(brand.toLowerCase())) {
      working = working.slice(brand.length).trim();
    }

    let modelLine = working;
    let versionLine = '';

    if (model && working.toLowerCase().includes(model.toLowerCase())) {
      const idx = working.toLowerCase().indexOf(model.toLowerCase());
      const before = working.slice(0, idx).trim();
      const matched = working.slice(idx, idx + model.length).trim();
      const after = working.slice(idx + model.length).trim();
      modelLine = [before, matched].filter(Boolean).join(' ').trim();
      versionLine = after;
    } else {
      const tokens = working.split(/\s+/);
      if (tokens.length > 2) {
        modelLine = tokens.slice(0, 2).join(' ');
        versionLine = tokens.slice(2).join(' ');
      }
    }

    return {
      brand: brand || title.split(' ')[0] || '',
      modelName: modelLine || title,
      version: versionLine,
      title
    };
  }

  function formatBodyLabel(bodyType) {
    const raw = String(bodyType || '').toLowerCase();
    if (raw.includes('pickup') || raw.includes('camioneta')) return 'Pickup / Camioneta';
    if (raw.includes('suv') || raw.includes('jeepeta')) return 'SUV / Jeepeta';
    if (raw.includes('coupe') || raw.includes('deportivo')) return 'Coupé / Deportivo';
    if (raw.includes('compacto') || raw.includes('hatch')) return 'Compacto';
    if (raw.includes('sedan')) return 'Sedán';
    return bodyType ? String(bodyType) : 'Automóvil';
  }

  function normalizeVehicle(raw = {}) {
    const gallery = Array.isArray(raw.gallery) && raw.gallery.length
      ? raw.gallery.filter(Boolean)
      : (raw.image ? [raw.image] : []);

    const priceNumeric = Number(raw.priceNumeric) ||
      parseInt(String(raw.price || '0').replace(/[^\d]/g, ''), 10) || 0;
    const originalPriceNumeric = Number(raw.originalPriceNumeric) || priceNumeric;
    const hasPromotion = originalPriceNumeric > priceNumeric && priceNumeric > 0;
    const promotionName = String(raw.promotionName || '');
    const promotionConditions = String(raw.promotionConditions || '');
    const promotionEndsAt = raw.promotionEndsAt || null;
    const promotionSavings = hasPromotion ? originalPriceNumeric - priceNumeric : 0;
    const promotionPercent = hasPromotion ? (promotionSavings / originalPriceNumeric) * 100 : 0;

    const mileageNumeric = raw.mileageNumeric !== undefined
      ? Number(raw.mileageNumeric) || 0
      : parseInt(String(raw.mileageText || raw.mileage || '0').replace(/[^\d]/g, ''), 10) || 0;

    const category = raw.category === 'Nuevo' ? 'Nuevo' : 'Usado';
    const mileageText = raw.mileageText || raw.mileage || (category === 'Nuevo' ? '0 km' : `${mileageNumeric.toLocaleString('en-US')} km`);
    const parts = deriveNameParts(raw);

    return {
      id: String(raw.id || raw.sku || parts.title),
      sku: String(raw.sku || raw.id || ''),
      vin: String(raw.vin || ''),
      title: parts.title,
      brand: parts.brand,
      model: String(raw.model || parts.modelName),
      modelDisplay: parts.modelName,
      version: parts.version,
      year: Number(raw.year) || '',
      currency: String(raw.currency || 'RD$'),
      priceNumeric,
      priceFormatted: hasPromotion
        ? formatCurrency(priceNumeric, String(raw.currency || 'RD$'))
        : raw.priceFormatted || formatCurrency(priceNumeric, String(raw.currency || 'RD$')),
      originalPriceNumeric,
      originalPriceFormatted: formatCurrency(originalPriceNumeric, String(raw.currency || 'RD$')),
      hasPromotion,
      promotionName,
      promotionConditions,
      promotionEndsAt,
      promotionSavings,
      promotionPercent,
      mileageNumeric,
      mileageText,
      power: String(raw.power || '').trim(),
      engine: String(raw.engine || '').trim(),
      displacement: String(raw.displacement || '').trim(),
      torque: String(raw.torque || '').trim(),
      transmission: String(raw.transmission || '').trim(),
      gears: String(raw.gears || '').trim(),
      category,
      bodyType: String(raw.bodyType || 'suv').trim().toLowerCase(),
      bodyLabel: formatBodyLabel(raw.bodyType),
      location: String(raw.location || 'Santo Domingo').trim(),
      sedeCode: String(raw.sedeCode || '').trim(),
      traction: String(raw.traction || '').trim(),
      fuel: String(raw.fuel || '').trim(),
      capacity: String(raw.capacity || '').trim(),
      color: String(raw.color || '').trim(),
      status: String(raw.status || 'Disponible').trim(),
      isRecent: raw.isRecent === true,
      featured: Boolean(raw.featured),
      inspectionCertified: Boolean(raw.inspectionCertified),
      inspectionScore: raw.inspectionScore ? Number(raw.inspectionScore) : null,
      views: Number(raw.views) || 0,
      image: gallery[0] || '',
      gallery,
      description: String(raw.description || '').trim(),
      equipment: Array.isArray(raw.equipment) ? raw.equipment : null,
      safety: Array.isArray(raw.safety) ? raw.safety : null,
      audios: Array.isArray(raw.audios) ? raw.audios.filter((a) => a && a.url) : [],
      videos: Array.isArray(raw.videos) ? raw.videos.filter((vid) => vid && vid.url) : []
    };
  }

  function readVehicleFromCardEl(el) {
    if (!el) return null;
    const id = el.getAttribute('data-id') || el.getAttribute('data-sku') || '';
    if (id) {
      const found = STATE.vehicles.find((v) => v.id === id || v.sku === id);
      if (found) return found;
    }

    let gallery = [];
    const galleryAttr = el.getAttribute('data-gallery');
    if (galleryAttr) {
      try {
        const parsed = JSON.parse(galleryAttr);
        if (Array.isArray(parsed)) gallery = parsed.filter(Boolean);
      } catch {}
    }
    const primaryImg = el.getAttribute('data-image') || el.querySelector('img')?.getAttribute('src') || '';
    if (!gallery.length && primaryImg) gallery = [primaryImg];

    return normalizeVehicle({
      id: id || el.getAttribute('data-title'),
      sku: el.getAttribute('data-sku') || '',
      vin: el.getAttribute('data-vin') || '',
      title: el.getAttribute('data-title') || el.querySelector('h3')?.textContent?.trim() || '',
      brand: el.getAttribute('data-brand') || '',
      model: el.getAttribute('data-model') || '',
      version: el.getAttribute('data-version') || '',
      year: el.getAttribute('data-year') || '',
      currency: el.getAttribute('data-currency') || 'RD$',
      priceNumeric: el.getAttribute('data-price-numeric') || 0,
      originalPriceNumeric: el.getAttribute('data-original-price-numeric') || 0,
      promotionName: el.getAttribute('data-promotion-name') || '',
      promotionConditions: el.getAttribute('data-promotion-conditions') || '',
      promotionEndsAt: el.getAttribute('data-promotion-ends-at') || null,
      mileageText: el.getAttribute('data-mileage') || '',
      power: el.getAttribute('data-power') || '',
      transmission: el.getAttribute('data-transmission') || '',
      category: el.getAttribute('data-category') || el.getAttribute('data-vehicle-category') || 'Usado',
      bodyType: el.getAttribute('data-body-type') || 'suv',
      location: el.getAttribute('data-location') || 'Santo Domingo',
      traction: el.getAttribute('data-traction') || '',
      fuel: el.getAttribute('data-fuel') || '',
      capacity: el.getAttribute('data-capacity') || '',
      status: el.getAttribute('data-status') || 'Disponible',
      isRecent: el.getAttribute('data-recent') === '1',
      inspectionCertified: el.getAttribute('data-certified') === '1',
      inspectionScore: el.getAttribute('data-inspection-score') || null,
      image: primaryImg,
      gallery,
      description: el.getAttribute('data-desc') || ''
    });
  }

  /* ========================================================================
     PERSISTENCIA LOCAL DE FAVORITOS Y COMPARACIÓN
     ======================================================================== */
  function loadIdSet(key) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }

  function saveIdList(key, list) {
    try {
      localStorage.setItem(key, JSON.stringify(list));
    } catch {}
  }

  function isFavorite(id) {
    return loadIdSet(FAVORITES_KEY).includes(String(id));
  }

  function toggleFavorite(id) {
    const keyId = String(id);
    const list = loadIdSet(FAVORITES_KEY);
    const exists = list.includes(keyId);
    const next = exists ? list.filter((x) => x !== keyId) : [...list, keyId];
    saveIdList(FAVORITES_KEY, next);
    syncActionBadges();

    if (window.AuraAuth?.getUser?.()) {
      const headers = window.AuraAuth.getAuthHeaders({ 'Content-Type': 'application/json' });
      if (exists) {
        fetch(`/api/mi-aura/favoritos/${encodeURIComponent(keyId)}`, {
          method: 'DELETE',
          credentials: 'same-origin',
          headers
        }).catch(() => {});
      } else {
        fetch('/api/mi-aura/favoritos', {
          method: 'POST',
          credentials: 'same-origin',
          headers,
          body: JSON.stringify({ vehicleId: keyId })
        }).catch(() => {});
      }
    }
    return !exists;
  }

  async function refreshFavoritesFromServer() {
    if (!window.AuraAuth?.getUser?.()) return;
    try {
      const res = await fetch('/api/mi-aura/favoritos', {
        credentials: 'same-origin',
        headers: window.AuraAuth.getAuthHeaders()
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.favorites)) {
        const local = loadIdSet(FAVORITES_KEY);
        const serverIds = data.favorites.map((f) => String(f.vehicleId));
        const merged = Array.from(new Set([...serverIds, ...local]));
        saveIdList(FAVORITES_KEY, merged);
        syncActionBadges();
      }
    } catch {}
  }

  function isCompared(id) {
    return loadIdSet(COMPARE_KEY).includes(String(id));
  }

  function toggleCompare(id) {
    const keyId = String(id);
    const list = loadIdSet(COMPARE_KEY);
    const exists = list.includes(keyId);
    let next;
    if (exists) {
      next = list.filter((x) => x !== keyId);
    } else {
      next = list.length >= 3 ? [...list.slice(1), keyId] : [...list, keyId];
    }
    saveIdList(COMPARE_KEY, next);
    syncActionBadges();
    renderCompareTray();
    return !exists;
  }

  function syncActionBadges() {
    const favs = loadIdSet(FAVORITES_KEY);
    const comps = loadIdSet(COMPARE_KEY);

    document.querySelectorAll('[data-card-fav]').forEach((btn) => {
      const id = btn.getAttribute('data-card-fav');
      const active = favs.includes(String(id));
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.setAttribute('title', active ? 'Quitar de favoritos' : 'Guardar en favoritos');
    });

    document.querySelectorAll('[data-card-compare]').forEach((btn) => {
      const id = btn.getAttribute('data-card-compare');
      const active = comps.includes(String(id));
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.setAttribute('title', active ? 'Quitar del comparador' : 'Agregar al comparador');
    });

    if (STATE.currentDetail) {
      const detailFav = document.getElementById('detail-fav-btn');
      const detailComp = document.getElementById('detail-compare-btn');
      const favActive = favs.includes(String(STATE.currentDetail.id));
      const compActive = comps.includes(String(STATE.currentDetail.id));
      if (detailFav) {
        detailFav.classList.toggle('is-active', favActive);
        detailFav.setAttribute('aria-pressed', favActive ? 'true' : 'false');
      }
      if (detailComp) {
        detailComp.classList.toggle('is-active', compActive);
        detailComp.setAttribute('aria-pressed', compActive ? 'true' : 'false');
      }
    }
  }

  function renderCompareTray() {
    const ids = loadIdSet(COMPARE_KEY);
    let tray = document.getElementById('aura-compare-tray');

    if (!ids.length) {
      tray?.classList.remove('is-visible');
      return;
    }

    if (!tray) {
      tray = document.createElement('aside');
      tray.id = 'aura-compare-tray';
      tray.className = 'aura-compare-tray';
      tray.setAttribute('aria-label', 'Comparador rápido');
      document.body.appendChild(tray);
    }

    const resolved = ids.map((id) => STATE.vehicles.find((v) => v.id === id || v.sku === id) || { id, title: id });
    const compareHref = `${resolvePageHref('comparador.html')}?ids=${encodeURIComponent(ids.join(','))}`;

    tray.innerHTML = `
      <div class="aura-compare-tray-items">
        <span style="font-size:0.75rem;font-weight:600;color:var(--am-card-ink-secondary);margin-right:0.25rem;">
          Comparador (${ids.length}/3):
        </span>
        ${resolved.map((v) => `
          <span class="aura-compare-chip">
            <span>${esc(v.brand ? `${v.brand} ${v.model || v.title}` : v.title)}</span>
            <button type="button" data-remove-compare="${esc(v.id)}" aria-label="Quitar ${esc(v.title)}">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </span>
        `).join('')}
      </div>
      <div style="display:flex;align-items:center;gap:0.5rem;">
        <button type="button" id="aura-compare-clear" class="aura-vcard-cta-secondary" style="padding:0.45rem 0.75rem;font-size:0.75rem;">Limpiar</button>
        <a href="${esc(compareHref)}" class="aura-vcard-cta-primary" style="width:auto;padding:0.45rem 0.9rem;font-size:0.75rem;text-decoration:none;">
          Comparar ahora
        </a>
      </div>
    `;

    tray.classList.add('is-visible');

    tray.querySelectorAll('[data-remove-compare]').forEach((btn) => {
      btn.onclick = () => toggleCompare(btn.getAttribute('data-remove-compare'));
    });

    const clearBtn = tray.querySelector('#aura-compare-clear');
    if (clearBtn) {
      clearBtn.onclick = () => {
        saveIdList(COMPARE_KEY, []);
        syncActionBadges();
        renderCompareTray();
      };
    }
  }

  /* ========================================================================
     ICONOS ARQUITECTÓNICOS MINIMALISTAS (SVG)
     ======================================================================== */
  const ICONS = {
    mileage: '<svg class="aura-vcard-spec-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M12 14l4-4"/><path d="M3.34 19a10 10 0 1117.32 0"/></svg>',
    transmission: '<svg class="aura-vcard-spec-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><circle cx="6" cy="6" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="12" cy="18" r="2"/><path d="M6 8v8M12 8v8M18 8v4H6"/></svg>',
    fuel: '<svg class="aura-vcard-spec-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M3 22V5a2 2 0 012-2h6a2 2 0 012 2v17"/><path d="M13 10h2a2 2 0 012 2v6a2 2 0 004 0V9l-3-3"/><path d="M6 8h4"/></svg>',
    power: '<svg class="aura-vcard-spec-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg>',
    pin: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-6-5.33-6-10a6 6 0 1112 0c0 4.67-6 10-6 10z"/><circle cx="12" cy="11" r="2"/></svg>',
    heart: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z"/></svg>',
    compare: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/></svg>',
    chevLeft: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>',
    chevRight: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18l6-6-6-6"/></svg>',
    expand: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
    check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#DA291C" stroke-width="2.2"><path d="M20 6L9 17l-5-5"/></svg>'
  };

  /* ========================================================================
     RENDERIZADO REUTILIZABLE DE TARJETA DE VEHÍCULO
     Variantes: 'catalog' | 'featured' | 'horizontal' | 'related'
     ======================================================================== */
  function buildVehicleCardHtml(rawVehicle, options = {}) {
    const v = normalizeVehicle(rawVehicle);
    const variant = options.variant || 'catalog';
    const isNew = v.category === 'Nuevo';
    const isReserved = v.status === 'Reservado';
    const galleryJson = esc(JSON.stringify(v.gallery));
    const contactHref = `${resolvePageHref('contacto.html')}?vehicle=${encodeURIComponent(v.sku || v.id)}${isNew?'&tipo=cotizacion':''}`;
    const monthly = calcMonthlyQuote(v.priceNumeric, 0.2, 60);
    const favActive = isFavorite(v.id);
    const compActive = isCompared(v.id);

    const statusLabel = isReserved
      ? 'Reservado'
      : isNew
        ? 'Nuevo · 0 km'
        : 'Usado Certificado';

    const dotClass = isReserved
      ? 'is-reserved'
      : isNew
        ? 'is-new'
        : 'is-certified';

    const variantClass = variant !== 'catalog' ? `aura-vcard--${variant}` : '';
    const extraReveal = options.reveal ? 'reveal-on-scroll is-revealed' : '';

    const hasMultiplePhotos = v.gallery.length > 1;
    const multiGalleryControls = hasMultiplePhotos ? `
      <button type="button" class="aura-vcard-nav prev" data-card-prev aria-label="Foto anterior">${ICONS.chevLeft}</button>
      <button type="button" class="aura-vcard-nav next" data-card-next aria-label="Foto siguiente">${ICONS.chevRight}</button>
      <div class="aura-vcard-dots">
        <div class="aura-vcard-dotbar">
          ${v.gallery.slice(0, 6).map((_, i) => `
            <button type="button" class="aura-vcard-dot ${i === 0 ? 'is-active' : ''}" data-card-dot="${i}" aria-label="Imagen ${i + 1}"></button>
          `).join('')}
        </div>
        <span class="aura-vcard-photo-count" data-card-counter>1 / ${v.gallery.length}</span>
      </div>
    ` : '';

    const specsItems = [
      { icon: ICONS.mileage, label: 'Kilometraje', val: v.mileageText || 'No especificado' },
      { icon: ICONS.transmission, label: 'Transmisión', val: v.transmission || 'No especificado' },
      { icon: ICONS.fuel, label: 'Combustible', val: v.fuel || 'No especificado' },
      { icon: ICONS.power, label: 'Potencia', val: v.power || v.traction || 'No especificado' }
    ];

    const displayedSpecs = variant === 'related' ? specsItems.slice(0, 2) : specsItems;

    return `
      <article
        class="vehicle-card aura-vcard ${variantClass} ${extraReveal}"
        data-id="${esc(v.id)}"
        data-sku="${esc(v.sku)}"
        data-vin="${esc(v.vin)}"
        data-title="${esc(v.title)}"
        data-brand="${esc(v.brand)}"
        data-model="${esc(v.model)}"
        data-version="${esc(v.version)}"
        data-year="${esc(v.year)}"
        data-currency="${esc(v.currency)}"
        data-price-rd="${esc(v.priceFormatted)}"
        data-price-numeric="${esc(v.priceNumeric)}"
        data-original-price-numeric="${esc(v.originalPriceNumeric)}"
        data-promotion-name="${esc(v.promotionName)}"
        data-promotion-conditions="${esc(v.promotionConditions)}"
        data-promotion-ends-at="${esc(v.promotionEndsAt || '')}"
        data-mileage="${esc(v.mileageText)}"
        data-power="${esc(v.power)}"
        data-transmission="${esc(v.transmission)}"
        data-category="${esc(v.category)}"
        data-vehicle-category="${esc(v.category)}"
        data-body-type="${esc(v.bodyType)}"
        data-location="${esc(v.location)}"
        data-traction="${esc(v.traction)}"
        data-fuel="${esc(v.fuel)}"
        data-capacity="${esc(v.capacity)}"
        data-status="${esc(v.status)}"
        data-recent="${v.isRecent ? '1' : '0'}"
        data-certified="${v.inspectionCertified ? '1' : '0'}"
        data-inspection-score="${esc(v.inspectionScore || '')}"
        data-image="${esc(v.image)}"
        data-gallery="${galleryJson}"
        data-desc="${esc(v.description)}"
        data-gallery-idx="0"
      >
        <div class="aura-vcard-media ${v.image ? 'is-loading' : ''}" data-open-modal>
          ${v.image ? `
            <img
              src="${esc(v.image)}"
              alt="${esc(`${v.brand} ${v.modelDisplay} ${v.year}`)}"
              loading="lazy"
              class="vehicle-card-image aura-vcard-img"
              onload="this.closest('.aura-vcard-media')?.classList.remove('is-loading')"
              onerror="this.style.display='none';this.closest('.aura-vcard-media')?.classList.remove('is-loading');this.nextElementSibling?.classList.remove('hidden')"
            >
          ` : ''}
          <div class="aura-vcard-fallback ${v.image ? 'hidden' : ''}">
            <span class="aura-vcard-fallback-brand">${esc(v.brand || 'Aura Motors')}</span>
            <span style="font-size:0.75rem;">${esc(v.modelDisplay)}</span>
          </div>
          <div class="aura-vcard-scrim"></div>

          <div class="aura-vcard-top">
            <div class="aura-vcard-labels">
              <span class="aura-vcard-condition">
                <span class="aura-vcard-condition-dot ${dotClass}"></span>
                <span>${esc(statusLabel)}</span>
              </span>
              ${v.isRecent ? '<span class="aura-vcard-condition">Reciente</span>' : ''}
            </div>

            ${variant !== 'related' ? `
              <div class="aura-vcard-media-actions">
                <button type="button" class="aura-vcard-iconbtn ${favActive ? 'is-active' : ''}" data-card-fav="${esc(v.id)}" aria-pressed="${favActive ? 'true' : 'false'}" title="${favActive ? 'Quitar de favoritos' : 'Guardar en favoritos'}">
                  ${ICONS.heart}
                </button>
                <button type="button" class="aura-vcard-iconbtn ${compActive ? 'is-active' : ''}" data-card-compare="${esc(v.id)}" aria-pressed="${compActive ? 'true' : 'false'}" title="${compActive ? 'Quitar del comparador' : 'Comparar vehículo'}">
                  ${ICONS.compare}
                </button>
              </div>
            ` : ''}
          </div>

          ${multiGalleryControls}
        </div>

        <div class="aura-vcard-body">
          <div class="aura-vcard-header">
            <div class="aura-vcard-eyebrow">
              <span class="aura-vcard-brand">${esc(v.brand)}${v.year ? ` · ${esc(v.year)}` : ''}</span>
              <span class="aura-vcard-availability ${isReserved ? 'is-reserved' : ''}">
                ${esc(v.status)}${v.bodyLabel ? ` · ${esc(v.bodyLabel)}` : ''}
              </span>
            </div>

            <h3 class="aura-vcard-title" style="cursor:pointer;" data-open-modal>
              ${esc(v.modelDisplay)}
            </h3>

            ${v.version ? `<p class="aura-vcard-version">${esc(v.version)}</p>` : `<p class="aura-vcard-version">${esc(v.bodyLabel)}</p>`}
          </div>

          
<div class="aura-vcard-pricing">

    ${v.hasPromotion ? `
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">

            <span style="text-decoration:line-through;opacity:.65;font-size:.9rem;">
                ${esc(v.originalPriceFormatted)}
            </span>

            <span style="background:rgba(34,197,94,.12);color:var(--aura-promotion-ink, #22C55E);border:1px solid rgba(34,197,94,.3);border-radius:6px;padding:3px 8px;font-size:.75rem;font-weight:600;">
                -${Number(v.promotionPercent.toFixed(2))}%
            </span>

        </div>
    ` : ''}

    <span class="aura-vcard-price">
        ${esc(v.priceFormatted)}
    </span>

    ${v.hasPromotion ? `
        <span style="color:var(--aura-promotion-ink, #22C55E);font-size:.8rem;font-weight:600;">
            Ahorras ${esc(formatCurrency(v.promotionSavings, v.currency))}
        </span>

        <span style="font-size:.75rem;opacity:.75;">
            ${esc(v.promotionName)}
        </span>
    ` : ''}

    ${monthly > 0 ? `
        <span class="aura-vcard-monthly">
            Cuota ref. desde ${esc(formatCurrency(monthly, v.currency))}/mes
        </span>
    ` : ''}

</div>

          <div class="aura-vcard-specs">
            ${displayedSpecs.map((spec) => `
              <div class="aura-vcard-spec">
                ${spec.icon}
                <div class="aura-vcard-spec-text">
                  <span class="aura-vcard-spec-label">${esc(spec.label)}</span>
                  <span class="aura-vcard-spec-val">${esc(spec.val)}</span>
                </div>
              </div>
            `).join('')}
          </div>

          <div class="aura-vcard-meta-row">
            <span class="aura-vcard-sede">
              ${ICONS.pin}
              <span>Sede ${esc(v.location)}</span>
            </span>
            ${v.sku ? `<span>Ref. ${esc(v.sku)}</span>` : ''}
          </div>

          <div class="aura-vcard-actions">
            <button type="button" data-open-modal class="aura-vcard-cta-primary">
              <span>Ver detalles</span>
            </button>
            ${variant !== 'related' ? `
              <a href="${esc(contactHref)}" class="aura-vcard-cta-secondary">
                ${isNew ? 'Cotizar' : 'Consultar'}
              </a>
            ` : ''}
          </div>
        </div>
      </article>
    `;
  }

  /* ========================================================================
     EXTRACTOR HONESTO DE DESTACADOS Y EQUIPAMIENTO DESDE DATOS REALES
     (Nunca inventa equipamiento que no figure en los datos reales del vehículo)
     ======================================================================== */
  function extractStructuredDetails(v) {
    const text = v.description || '';
    const clauses = text
      .split(/[.,;]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 6);

    const comfortKeywords = /(piel|cuero|asiento|climatizador|techo|sunroof|panorámico|aire|bocinas|audio|bose|burmester|estribos|coolbox|neverita|fila|pasajero|ventilado|eléctric|llave|maletero|cabina)/i;
    const techKeywords = /(pantalla|carplay|android|digital|cámara|led|bi-led|sensor|navegación|turbo|híbrido|eq boost|drs|pdk|shiftronic|cvt|tiptronic|touch|bluetooth|keyless)/i;
    const safetyKeywords = /(freno|cerámico|pccb|jaula|sensing|safety|bloqueo|diferencial|airbag|tracción|4x4|4wd|awd|4matic|suspensión|reductora|estabilidad|antivuelco)/i;

    const comfort = [];
    const tech = [];
    const safety = [];

    if (Array.isArray(v.equipment) && v.equipment.length) {
      v.equipment.forEach((item) => comfort.push(String(item)));
    }
    if (Array.isArray(v.safety) && v.safety.length) {
      v.safety.forEach((item) => safety.push(String(item)));
    }

    clauses.forEach((c) => {
      if (safetyKeywords.test(c)) safety.push(c);
      else if (techKeywords.test(c)) tech.push(c);
      else if (comfortKeywords.test(c)) comfort.push(c);
    });

    const highlights = [];
    if (v.category === 'Nuevo') highlights.push('Unidad 0 km con garantía oficial de concesionario.');
    else if (v.inspectionCertified && v.inspectionScore) highlights.push(`Peritaje certificado Aura de ${v.inspectionScore}/150 puntos.`);
    if (v.power) highlights.push(`Motorización: ${v.power}`);
    if (v.traction) highlights.push(`Tracción: ${v.traction}`);
    if (v.capacity) highlights.push(`Configuración: ${v.capacity}`);
    if (v.location) highlights.push(`Disponible en sede ${v.location}`);

    return {
      highlights: highlights.slice(0, 5),
      comfort: [...new Set(comfort)].slice(0, 6),
      tech: [...new Set(tech)].slice(0, 6),
      safety: [...new Set(safety)].slice(0, 6)
    };
  }

  function findRelatedVehicles(current) {
    const pool = STATE.vehicles.filter((item) => item.id !== current.id && item.sku !== current.sku);
    if (!pool.length) return [];

    return pool
      .map((cand) => {
        let score = 0;
        if (cand.bodyType === current.bodyType) score += 4;
        if (cand.brand === current.brand) score += 3;
        if (cand.category === current.category) score += 2;
        if (current.priceNumeric > 0 && cand.priceNumeric > 0) {
          const diffRatio = Math.abs(cand.priceNumeric - current.priceNumeric) / current.priceNumeric;
          if (diffRatio <= 0.35) score += 3;
          else if (diffRatio <= 0.7) score += 1;
        }
        return { cand, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((entry) => entry.cand);
  }

  /* ========================================================================
     VISTA DE DETALLES Y ESPECIFICACIONES DE VEHÍCULO (LUXURY PRODUCT VIEW)
     ======================================================================== */
  function ensureDetailOverlay() {
    let overlay = document.getElementById('aura-detail-overlay');
    if (overlay) return overlay;

    overlay = document.createElement('div');
    overlay.id = 'aura-detail-overlay';
    overlay.className = 'aura-detail-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'aura-detail-title');

    overlay.innerHTML = `
      <div class="aura-detail-shell">
        <div class="aura-detail-topbar">
          <div class="aura-detail-topbar-row">
            <div class="aura-detail-crumb" id="aura-detail-crumb"></div>
            <div class="aura-detail-top-actions">
              <button type="button" id="detail-fav-btn" class="aura-detail-toolbtn" title="Guardar en favoritos">
                ${ICONS.heart}
                <span class="hidden sm:inline">Guardar</span>
              </button>
              <button type="button" id="detail-compare-btn" class="aura-detail-toolbtn" title="Agregar al comparador">
                ${ICONS.compare}
                <span class="hidden sm:inline">Comparar</span>
              </button>
              <button type="button" id="detail-share-btn" class="aura-detail-toolbtn" title="Copiar enlace del vehículo">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8M16 6l-4-4-4 4M12 2v13"/></svg>
                <span class="hidden sm:inline" id="detail-share-label">Compartir</span>
              </button>
              <button type="button" id="aura-detail-close" class="aura-detail-close" aria-label="Cerrar detalle del vehículo" title="Cerrar (Esc)">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 6L6 18M6 6l12 12"/></svg>
              </button>
            </div>
          </div>
          <nav class="aura-detail-tabs" aria-label="Secciones del vehículo">
            <button type="button" class="aura-detail-tab is-active" data-detail-nav="detail-sec-resumen">Resumen</button>
            <button type="button" class="aura-detail-tab" data-detail-nav="detail-sec-especificaciones">Especificaciones</button>
            <button type="button" class="aura-detail-tab" data-detail-nav="detail-sec-equipamiento">Equipamiento</button>
            <button type="button" class="aura-detail-tab" data-detail-nav="detail-sec-galeria">Galería</button>
            <button type="button" class="aura-detail-tab" data-detail-nav="detail-sec-financiamiento">Financiamiento</button>
            <button type="button" class="aura-detail-tab" data-detail-nav="detail-sec-relacionados">Relacionados</button>
          </nav>
        </div>

        <div class="aura-detail-scroll" id="aura-detail-scroll"></div>
      </div>
    `;

    document.body.appendChild(overlay);

    // Lightbox fullscreen
    let lightbox = document.getElementById('aura-lightbox');
    if (!lightbox) {
      lightbox = document.createElement('div');
      lightbox.id = 'aura-lightbox';
      lightbox.className = 'aura-lightbox hidden';
      lightbox.setAttribute('role', 'dialog');
      lightbox.setAttribute('aria-modal', 'true');
      lightbox.innerHTML = `
        <div class="aura-lightbox-bar">
          <span id="aura-lightbox-caption"></span>
          <button type="button" id="aura-lightbox-close" class="aura-lightbox-close" aria-label="Cerrar vista ampliada">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <button type="button" id="aura-lightbox-prev" class="aura-lightbox-nav prev" aria-label="Imagen anterior">${ICONS.chevLeft}</button>
        <img id="aura-lightbox-img" class="aura-lightbox-img" src="" alt="Vista ampliada">
        <button type="button" id="aura-lightbox-next" class="aura-lightbox-nav next" aria-label="Imagen siguiente">${ICONS.chevRight}</button>
      `;
      document.body.appendChild(lightbox);

      lightbox.querySelector('#aura-lightbox-close')?.addEventListener('click', closeLightbox);
      lightbox.querySelector('#aura-lightbox-prev')?.addEventListener('click', () => stepLightbox(-1));
      lightbox.querySelector('#aura-lightbox-next')?.addEventListener('click', () => stepLightbox(1));
      lightbox.addEventListener('click', (e) => {
        if (e.target === lightbox) closeLightbox();
      });
    }

    overlay.querySelector('#aura-detail-close')?.addEventListener('click', closeVehicleDetail);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeVehicleDetail();
    });

    overlay.querySelectorAll('[data-detail-nav]').forEach((tab) => {
      tab.addEventListener('click', () => {
        const targetId = tab.getAttribute('data-detail-nav');
        overlay.querySelectorAll('.aura-detail-tab').forEach((t) => t.classList.remove('is-active'));
        tab.classList.add('is-active');
        const targetEl = document.getElementById(targetId);
        if (targetEl) targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    document.addEventListener('keydown', (e) => {
      if (STATE.lightboxOpen) {
        if (e.key === 'Escape') closeLightbox();
        else if (e.key === 'ArrowLeft') stepLightbox(-1);
        else if (e.key === 'ArrowRight') stepLightbox(1);
        return;
      }
      if (e.key === 'Escape' && overlay.classList.contains('is-open')) {
        closeVehicleDetail();
      }
    });

    return overlay;
  }

  function openLightbox(images, startIndex = 0, caption = '') {
    const lightbox = document.getElementById('aura-lightbox');
    if (!lightbox || !images.length) return;
    STATE.lightboxImages = images;
    STATE.lightboxIndex = startIndex;
    STATE.lightboxOpen = true;
    renderLightboxFrame(caption);
    lightbox.classList.remove('hidden');
  }

  function renderLightboxFrame(caption = '') {
    const lightbox = document.getElementById('aura-lightbox');
    if (!lightbox) return;
    const img = lightbox.querySelector('#aura-lightbox-img');
    const cap = lightbox.querySelector('#aura-lightbox-caption');
    const prevBtn = lightbox.querySelector('#aura-lightbox-prev');
    const nextBtn = lightbox.querySelector('#aura-lightbox-next');
    const total = STATE.lightboxImages.length;

    if (img) img.src = STATE.lightboxImages[STATE.lightboxIndex] || '';
    if (cap) cap.textContent = `${caption || STATE.currentDetail?.title || ''} · ${STATE.lightboxIndex + 1} / ${total}`;
    if (prevBtn) prevBtn.style.display = total > 1 ? 'inline-flex' : 'none';
    if (nextBtn) nextBtn.style.display = total > 1 ? 'inline-flex' : 'none';
  }

  function stepLightbox(delta) {
    const total = STATE.lightboxImages.length;
    if (total <= 1) return;
    STATE.lightboxIndex = (STATE.lightboxIndex + delta + total) % total;
    renderLightboxFrame();
  }

  function closeLightbox() {
    const lightbox = document.getElementById('aura-lightbox');
    if (lightbox) lightbox.classList.add('hidden');
    STATE.lightboxOpen = false;
  }

  function openVehicleDetail(rawVehicle) {
    const v = normalizeVehicle(rawVehicle);
    const overlay = ensureDetailOverlay();
    const scrollContainer = overlay.querySelector('#aura-detail-scroll');
    const crumb = overlay.querySelector('#aura-detail-crumb');

    STATE.currentDetail = v;
    STATE.currentImageIndex = 0;

    // Registrar vista real en backend
    if (v.id) {
      fetch(`/api/public/vehicles/${encodeURIComponent(v.id)}/view`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-Requested-With': 'XMLHttpRequest' }
      }).catch(() => {});
    }

    // Sincronizar URL con parámetro compartible sin recargar página
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('vehiculo', v.sku || v.id);
      window.history.replaceState({ vehicle: v.sku || v.id }, '', url.toString());
    } catch {}

    if (crumb) {
      crumb.innerHTML = `
        <span>Catálogo</span>
        <span>/</span>
        <span>${esc(v.brand)}</span>
        <span>/</span>
        <strong>${esc(v.modelDisplay)}</strong>
      `;
    }

    const details = extractStructuredDetails(v);
    const related = findRelatedVehicles(v);
    const annualRate = getReferenceRate();
    const isNew = v.category === 'Nuevo';
    const isReserved = v.status === 'Reservado';
    const contactBase = resolvePageHref('contacto.html');
    const reserveUrl = `${contactBase}?vehicle=${encodeURIComponent(v.sku || v.id)}&intent=reserva`;
    const infoUrl = `${contactBase}?vehicle=${encodeURIComponent(v.sku || v.id)}`;
    const testDriveUrl = `${contactBase}?vehicle=${encodeURIComponent(v.sku || v.id)}&intent=prueba`;
    const compareUrl = `${resolvePageHref('comparador.html')}?ids=${encodeURIComponent(v.id)}`;

    // Grupos de especificaciones técnicas reales (sin inventar datos)
    const specGroups = [
      {
        title: 'Motor y rendimiento',
        open: true,
        rows: [
          { key: 'Potencia', val: v.power },
          { key: 'Combustible', val: v.fuel },
          { key: 'Motor', val: v.engine },
          { key: 'Cilindrada', val: v.displacement },
          { key: 'Torque', val: v.torque }
        ].filter((r) => Boolean(r.val))
      },
      {
        title: 'Transmisión y conducción',
        open: true,
        rows: [
          { key: 'Transmisión', val: v.transmission },
          { key: 'Tracción', val: v.traction },
          { key: 'Velocidades', val: v.gears },
          { key: 'Carrocería', val: v.bodyLabel }
        ].filter((r) => Boolean(r.val))
      },
      {
        title: 'Información general',
        open: true,
        rows: [
          { key: 'Marca', val: v.brand },
          { key: 'Modelo', val: v.model },
          { key: 'Versión', val: v.version || null },
          { key: 'Año', val: v.year ? String(v.year) : null },
          { key: 'Condición', val: isNew ? 'Nuevo (0 km)' : 'Usado Certificado' },
          { key: 'Kilometraje', val: v.mileageText },
          { key: 'Capacidad', val: v.capacity },
          { key: 'Color exterior', val: v.color || null },
          { key: 'Sede disponible', val: v.location },
          { key: 'Disponibilidad', val: v.status },
          { key: 'Código SKU', val: v.sku },
          { key: 'Certificación', val: v.inspectionScore ? `Peritaje Aura ${v.inspectionScore}/150 puntos` : null }
        ].filter((r) => Boolean(r.val))
      }
    ];

    const multiGallery = v.gallery.length > 1;

    scrollContainer.innerHTML = `
      <!-- BLOQUE PRINCIPAL: GALERÍA + IDENTIDAD COMERCIAL Y FINANCIAMIENTO -->
      <section class="aura-detail-hero">
        <div class="aura-detail-gallery">
          <div class="aura-detail-stage">
            <img id="detail-stage-img" src="${esc(v.image)}" alt="${esc(v.title)}" onerror="this.style.opacity='0.25'">
            ${multiGallery ? `
              <button type="button" id="detail-stage-prev" class="aura-detail-stage-btn prev" aria-label="Foto anterior">${ICONS.chevLeft}</button>
              <button type="button" id="detail-stage-next" class="aura-detail-stage-btn next" aria-label="Foto siguiente">${ICONS.chevRight}</button>
            ` : ''}
            <div class="aura-detail-stage-overlay">
              <span class="aura-detail-counter" id="detail-stage-counter">1 / ${Math.max(1, v.gallery.length)}</span>
              <button type="button" id="detail-zoom-btn" class="aura-detail-zoom-btn">
                ${ICONS.expand}
                <span>Ampliar vista</span>
              </button>
            </div>
          </div>

          <div class="aura-detail-quickstrip">
            <span class="aura-detail-quickitem">${ICONS.transmission}<span>${esc(v.transmission || 'Transmisión no especificada')}</span></span>
            <span class="aura-detail-quickitem">${ICONS.mileage}<span>${esc(v.mileageText)}</span></span>
            ${v.fuel ? `<span class="aura-detail-quickitem">${ICONS.fuel}<span>${esc(v.fuel)}</span></span>` : ''}
            ${v.sedeCode ? `<a class="aura-detail-quickitem" href="/pages/contacto.html?atelier=${encodeURIComponent(v.sedeCode)}#atelier-heading">${ICONS.pin}<span>Ver atelier · ${esc(v.location)}</span></a>` : `<span class="aura-detail-quickitem">${ICONS.pin}<span>${esc(v.location)}</span></span>`}
          </div>

          ${multiGallery ? `
            <div class="aura-detail-thumbs" id="detail-thumbs">
              ${v.gallery.map((src, idx) => `
                <button type="button" class="aura-detail-thumb ${idx === 0 ? 'is-active' : ''}" data-thumb-idx="${idx}" aria-label="Ver fotografía ${idx + 1}">
                  <img src="${esc(src)}" alt="${esc(v.title)} vista ${idx + 1}">
                </button>
              `).join('')}
            </div>
          ` : ''}
        </div>

        <div class="aura-detail-summary">
          <div class="aura-detail-identity">
            <div class="aura-detail-meta-pills">
              <span class="aura-detail-status ${isReserved ? 'is-reserved' : ''}">
                <span class="aura-vcard-condition-dot ${isReserved ? 'is-reserved' : (isNew ? 'is-new' : 'is-certified')}"></span>
                <span>${esc(v.status)} · ${isNew ? 'Nuevo 0 km' : 'Usado Certificado'}</span>
              </span>
              ${v.sku ? `<span class="aura-detail-sku">SKU ${esc(v.sku)}</span>` : ''}
            </div>

            <span class="aura-detail-brand">${esc(v.brand)}${v.year ? ` · ${esc(v.year)}` : ''}</span>
            <h2 id="aura-detail-title" class="aura-detail-title">${esc(v.modelDisplay)}</h2>
            ${v.version ? `<p class="aura-detail-subtitle">${esc(v.version)}${v.bodyLabel ? ` · ${esc(v.bodyLabel)}` : ''}</p>` : `<p class="aura-detail-subtitle">${esc(v.bodyLabel)}</p>`}
          </div>

          
<div class="aura-detail-price-block">

    ${v.hasPromotion ? `
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">

            <span style="text-decoration:line-through;opacity:.6;font-size:1rem;">
                ${esc(v.originalPriceFormatted)}
            </span>

            <span style="color:var(--aura-promotion-ink, #22C55E);background:rgba(34,197,94,.1);border:1px solid rgba(34,197,94,.3);border-radius:6px;padding:5px 10px;font-size:.75rem;font-weight:600;">
                ${Number(v.promotionPercent.toFixed(2))}% DE DESCUENTO
            </span>

        </div>
    ` : ''}

    <strong class="aura-detail-price">
        ${esc(v.priceFormatted)}
    </strong>

    ${v.hasPromotion ? `
        <div style="color:var(--aura-promotion-ink, #22C55E);font-weight:600;font-size:.9rem;">
            Ahorras ${esc(formatCurrency(v.promotionSavings, v.currency))}
        </div>

        <div style="border:1px solid rgba(34,197,94,.25);background:rgba(34,197,94,.05);border-radius:10px;padding:14px;margin:10px 0;">
            <div style="font-weight:600;color:var(--aura-promotion-ink, #22C55E);">${esc(v.promotionName)}</div>
            ${v.promotionEndsAt ? `
                <div style="font-size:.8rem;opacity:.8;margin-top:6px;">
                    Oferta válida hasta el ${esc(new Date(v.promotionEndsAt).toLocaleDateString('es-DO', {
                        timeZone: 'America/Santo_Domingo',
                        day: 'numeric', month: 'long', year: 'numeric'
                    }))}
                </div>
            ` : ''}
            ${v.promotionConditions ? `
                <div style="font-size:.8rem;opacity:.8;margin-top:8px;">${esc(v.promotionConditions)}</div>
            ` : ''}
        </div>
    ` : ''}

    <span class="aura-detail-price-note">
        ${v.hasPromotion ? 'Precio promocional' : 'Precio al contado'}
        · Sede ${esc(v.location)}
    </span>

</div>


          <!-- MÓDULO VISUAL DE FINANCIAMIENTO -->
          <div id="detail-sec-financiamiento" class="aura-detail-finance">
            <div class="aura-detail-finance-head">
              <div>
                <div class="aura-detail-finance-title">Estimación de financiamiento</div>
                <div class="aura-detail-finance-rate">Tasa referencial ${esc(annualRate)}% anual · Sujeto a evaluación</div>
              </div>
              <div class="aura-detail-finance-monthly">
                <span class="aura-detail-finance-monthly-label">Cuota mensual estimada</span>
                <strong id="detail-calc-monthly" class="aura-detail-finance-monthly-val">${esc(formatCurrency(calcMonthlyQuote(v.priceNumeric, 0.2, 48), v.currency))}</strong>
              </div>
            </div>

            <div class="aura-detail-finance-grid">
              <div class="aura-detail-curve-wrap">
                <svg class="aura-detail-curve-svg" viewBox="0 0 220 60" preserveAspectRatio="none" aria-hidden="true">
                  <defs>
                    <linearGradient id="auraFinanceGrad" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stop-color="#DA291C" stop-opacity="0.32" />
                      <stop offset="100%" stop-color="#DA291C" stop-opacity="0.06" />
                    </linearGradient>
                  </defs>
                  <path d="M0 54 L220 8 L220 56 L0 56 Z" fill="url(#auraFinanceGrad)" />
                  <path d="M0 54 L220 8" stroke="#DA291C" stroke-width="2" fill="none" />
                  <line id="detail-curve-marker" x1="73" y1="0" x2="73" y2="58" stroke="currentColor" stroke-opacity="0.45" stroke-dasharray="2 2" />
                  <circle id="detail-curve-dot" cx="73" cy="39" r="4.5" fill="#DA291C" stroke="#FFFFFF" stroke-width="1.5" />
                </svg>
                <input id="detail-downpayment-range" class="aura-detail-range" type="range" min="0" max="${Math.round(v.priceNumeric * 0.6)}" step="25000" value="${Math.round(v.priceNumeric * 0.2)}">
                <div style="display:flex;justify-content:space-between;font-size:0.75rem;color:var(--am-det-ink-sec);">
                  <span>Inicial (<span id="detail-down-pct">20</span>%):</span>
                  <strong id="detail-down-val">${esc(formatCurrency(Math.round(v.priceNumeric * 0.2), v.currency))}</strong>
                </div>
              </div>

              <div class="aura-detail-terms" id="detail-term-grid">
                ${[24, 36, 48, 60].map((m) => `
                  <button type="button" class="aura-detail-term-btn ${m === 48 ? 'is-active' : ''}" data-detail-months="${m}">
                    <span>${m} meses</span>
                    <strong data-term-quote="${m}">${esc(formatCurrency(calcMonthlyQuote(v.priceNumeric, 0.2, m), v.currency))}/mes</strong>
                  </button>
                `).join('')}
              </div>
            </div>
          </div>

         
<!-- ACCIONES COMERCIALES -->
<div class="aura-detail-ctas">

    ${v.status === 'Disponible' ? `

        <button
            type="button"
            id="detail-cta-purchase-reservation"
            class="aura-detail-cta-main"
            style="width:100%;cursor:pointer;"
        >
            <span>Reservar vehículo</span>
        </button>

        <form
            id="detail-reservation-form"
            hidden
            style="padding:20px;border:1px solid var(--am-det-ink-muted);border-radius:12px;"
        >

            <h3 style="font-weight:700;margin-bottom:12px;">
                Solicitar reserva de compra
            </h3>

            <p style="margin-bottom:12px;">
                Vehículo: ${esc(v.title)}
            </p>

            <p style="margin-bottom:12px;">
                Sede: ${esc(v.location || '')}
            </p>

            <label for="detail-reservation-date">
                Fecha y hora propuesta
            </label>

            <input
                id="detail-reservation-date" data-aura-rule="future" data-aura-hint="Selecciona una fecha y hora futuras. La disponibilidad se confirma al solicitar."
                type="datetime-local"
                required
                style="width:100%;padding:12px;margin:10px 0;background:transparent;border:1px solid #444;border-radius:8px;color:inherit;"
            >

            <p style="font-size:12px;opacity:.75;margin-bottom:12px;">
                Esta solicitud no realiza ningún cobro
                y está sujeta a disponibilidad.
            </p>

            <button
                type="submit"
                id="detail-reservation-submit"
                class="aura-detail-cta-main"
                style="width:100%;cursor:pointer;"
            >
                Solicitar reserva
            </button>

            <button
                type="button"
                id="detail-reservation-cancel"
                class="aura-detail-cta-alt"
                style="width:100%;margin-top:10px;"
            >
                Cancelar
            </button>

            <p
                id="detail-reservation-message"
                role="status"
                aria-live="polite"
                style="margin-top:12px;font-size:14px;"
            ></p>
            <div id="detail-reservation-advisor" class="mt-2"></div>

        </form>

    ` : ''}

    ${isReserved ? `

        <a
            href="${esc(reserveUrl)}"
            class="aura-detail-cta-main"
        >
            <span>Consultar estado de reserva</span>
        </a>

    ` : ''}

    <a
        href="${esc(infoUrl)}"
        id="detail-cta-reserve"
        class="aura-detail-cta-alt"
    >
        <span>Solicitar información</span>
    </a>

    <div class="aura-detail-cta-row">

        <a
            href="${esc(testDriveUrl)}"
            id="detail-cta-testdrive"
            class="aura-detail-cta-alt"
        >
            <span>Agendar prueba de manejo</span>
        </a>

        <a
            href="${esc(compareUrl)}"
            class="aura-detail-cta-alt"
        >
            <span>Abrir en comparador</span>
        </a>

    </div>

</div>

        </div>
      </section>

      <!-- SECCIONES EDITORIALES ORGANIZADAS -->
      <div class="aura-detail-sections">
        
        <!-- 1. RESUMEN GENERAL -->
        <section id="detail-sec-resumen">
          <div class="aura-detail-sec-head">
            <h3 class="aura-detail-sec-title">Resumen de la unidad</h3>
            <span style="font-size:0.78rem;color:var(--am-det-ink-muted);">${esc(v.brand)} · ${esc(v.year)}</span>
          </div>
          <div class="aura-detail-overview-grid">
            <p class="aura-detail-prose">${esc(v.description || `${v.title} disponible en Aura Motors sede ${v.location}.`)}</p>
            <div class="aura-detail-highlights">
              <span style="font-size:0.78rem;font-weight:600;text-transform:uppercase;letter-spacing:0.06em;color:var(--am-det-ink);">Puntos clave verificados</span>
              <ul>
                ${details.highlights.map((h) => `<li>${ICONS.check}<span>${esc(h)}</span></li>`).join('')}
              </ul>
            </div>
          </div>
        </section>

        <!-- 2. ESPECIFICACIONES TÉCNICAS CATEGORIZADAS -->
        <section id="detail-sec-especificaciones">
          <div class="aura-detail-sec-head">
            <h3 class="aura-detail-sec-title">Especificaciones técnicas</h3>
            <span style="font-size:0.78rem;color:var(--am-det-ink-muted);">Datos registrados de ficha oficial</span>
          </div>
          <div class="aura-spec-groups">
            ${specGroups.map((group) => `
              <div class="aura-spec-group">
                <button type="button" class="aura-spec-trigger" aria-expanded="true">
                  <span>${esc(group.title)}</span>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 15l-6-6-6 6"/></svg>
                </button>
                <div class="aura-spec-table">
                  ${group.rows.map((row) => `
                    <div class="aura-spec-row">
                      <span class="aura-spec-key">${esc(row.key)}</span>
                      <span class="aura-spec-val">${esc(row.val)}</span>
                    </div>
                  `).join('')}
                </div>
              </div>
            `).join('')}
          </div>
        </section>

        <!-- 3. EQUIPAMIENTO, TECNOLOGÍA Y SEGURIDAD -->
        <section id="detail-sec-equipamiento">
          <div class="aura-detail-sec-head">
            <h3 class="aura-detail-sec-title">Equipamiento y seguridad</h3>
            <span style="font-size:0.78rem;color:var(--am-det-ink-muted);">Dotación declarada de la unidad</span>
          </div>
          <div class="aura-equip-grid">
            <div class="aura-equip-card">
              <h4>Confort e interior</h4>
              <ul class="aura-equip-list">
                ${details.comfort.length
                  ? details.comfort.map((item) => `<li>${ICONS.check}<span>${esc(item)}</span></li>`).join('')
                  : '<li style="color:var(--am-det-ink-muted);">Consulte detalles de interior en sede.</li>'}
              </ul>
            </div>
            <div class="aura-equip-card">
              <h4>Tecnología y mecánica</h4>
              <ul class="aura-equip-list">
                ${details.tech.length
                  ? details.tech.map((item) => `<li>${ICONS.check}<span>${esc(item)}</span></li>`).join('')
                  : '<li style="color:var(--am-det-ink-muted);">Consulte equipamiento tecnológico en sede.</li>'}
              </ul>
            </div>
            <div class="aura-equip-card">
              <h4>Seguridad y conducción</h4>
              <ul class="aura-equip-list">
                ${details.safety.length
                  ? details.safety.map((item) => `<li>${ICONS.check}<span>${esc(item)}</span></li>`).join('')
                  : (v.traction ? `<li>${ICONS.check}<span>${esc(v.traction)}</span></li>` : '<li style="color:var(--am-det-ink-muted);">Verificación de seguridad en inspección.</li>')}
              </ul>
            </div>
          </div>
        </section>

        <!-- 4. GALERÍA -->
        <section id="detail-sec-galeria">
          <div class="aura-detail-sec-head">
            <h3 class="aura-detail-sec-title">Galería fotográfica</h3>
            <span style="font-size:0.78rem;color:var(--am-det-ink-muted);">${v.gallery.length} ${v.gallery.length === 1 ? 'imagen disponible' : 'imágenes disponibles'}</span>
          </div>
          <div class="aura-detail-fullgallery">
            ${v.gallery.map((src, idx) => `
              <button type="button" class="aura-detail-fullgallery-item" data-open-lightbox="${idx}" aria-label="Ampliar fotografía ${idx + 1}">
                <img src="${esc(src)}" alt="${esc(v.title)} fotografía ${idx + 1}">
              </button>
            `).join('')}
          </div>
        </section>

        <!-- 4B. MULTIMEDIA ADICIONAL (SOLO SI EXISTE EN EL VEHÍCULO) -->
        ${(v.videos?.length || v.audios?.length) ? `
          <section id="detail-sec-multimedia">
            <div class="aura-detail-sec-head">
              <h3 class="aura-detail-sec-title">Audio de motor y video</h3>
              <span style="font-size:0.78rem;color:var(--am-det-ink-muted);">Material audiovisual oficial de la unidad</span>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              ${(v.videos || []).map((vid) => `
                <div class="p-3 rounded-xl border" style="background:var(--am-det-surface);border-color:var(--am-det-border);">
                  <div style="font-size:0.75rem;font-weight:600;margin-bottom:0.5rem;">${esc(vid.title || 'Recorrido de la unidad')}</div>
                  <video controls preload="metadata" class="w-full rounded-lg bg-black max-h-60" src="${esc(vid.url)}"></video>
                </div>
              `).join('')}
              ${(v.audios || []).map((aud) => `
                <div class="p-4 rounded-xl border flex flex-col justify-center gap-2" style="background:var(--am-det-surface);border-color:var(--am-det-border);">
                  <div style="font-size:0.75rem;font-weight:600;">${esc(aud.title || 'Acústica de escape / cabina')}</div>
                  <audio controls preload="metadata" class="w-full" src="${esc(aud.url)}"></audio>
                </div>
              `).join('')}
            </div>
          </section>
        ` : ''}

        <!-- 5. VEHÍCULOS RELACIONADOS -->
        ${related.length ? `
          <section id="detail-sec-relacionados">
            <div class="aura-detail-sec-head">
              <h3 class="aura-detail-sec-title">Vehículos relacionados</h3>
              <span style="font-size:0.78rem;color:var(--am-det-ink-muted);">Opciones similares en inventario</span>
            </div>
            <div class="aura-detail-related-grid">
              ${related.map((rel) => buildVehicleCardHtml(rel, { variant: 'related' })).join('')}
            </div>
          </section>
        ` : ''}

      </div>
    `;

    bindDetailInteractions(overlay, v);
    syncActionBadges();

    overlay.classList.add('is-open');
    document.body.classList.add('overflow-hidden');
    scrollContainer.scrollTop = 0;
  }

  function bindDetailInteractions(overlay, v) {
    const stageImg = overlay.querySelector('#detail-stage-img');
    const stageCounter = overlay.querySelector('#detail-stage-counter');
    const thumbs = overlay.querySelectorAll('#detail-thumbs [data-thumb-idx]');

    const setStagePhoto = (idx) => {
      if (!v.gallery.length) return;
      STATE.currentImageIndex = (idx + v.gallery.length) % v.gallery.length;
      if (stageImg) stageImg.src = v.gallery[STATE.currentImageIndex];
      if (stageCounter) stageCounter.textContent = `${STATE.currentImageIndex + 1} / ${v.gallery.length}`;
      thumbs.forEach((t, i) => t.classList.toggle('is-active', i === STATE.currentImageIndex));
    };

    overlay.querySelector('#detail-stage-prev')?.addEventListener('click', () => setStagePhoto(STATE.currentImageIndex - 1));
    overlay.querySelector('#detail-stage-next')?.addEventListener('click', () => setStagePhoto(STATE.currentImageIndex + 1));
    thumbs.forEach((t) => {
      t.addEventListener('click', () => setStagePhoto(parseInt(t.getAttribute('data-thumb-idx'), 10) || 0));
    });

    overlay.querySelector('#detail-zoom-btn')?.addEventListener('click', () => {
      openLightbox(v.gallery, STATE.currentImageIndex, v.title);
    });

    overlay.querySelectorAll('[data-open-lightbox]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-open-lightbox'), 10) || 0;
        openLightbox(v.gallery, idx, v.title);
      });
    });

    // Favorito / Comparar / Compartir en cabecera del detalle
    const favBtn = overlay.querySelector('#detail-fav-btn');
    const compBtn = overlay.querySelector('#detail-compare-btn');
    const shareBtn = overlay.querySelector('#detail-share-btn');
    const shareLbl = overlay.querySelector('#detail-share-label');

    if (favBtn) favBtn.onclick = () => toggleFavorite(v.id);
    if (compBtn) compBtn.onclick = () => toggleCompare(v.id);
    if (shareBtn) {
      shareBtn.onclick = () => {
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(window.location.href).catch(() => {});
        }
        if (shareLbl) {
          const prev = shareLbl.textContent;
          shareLbl.textContent = 'Enlace copiado';
          setTimeout(() => { shareLbl.textContent = prev; }, 2000);
        }
      };
    }

    // Acordeones de especificaciones
    overlay.querySelectorAll('.aura-spec-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const group = trigger.closest('.aura-spec-group');
        if (!group) return;
        const collapsed = group.classList.toggle('is-collapsed');
        trigger.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      });
    });

    // Simulador financiero visual
    const range = overlay.querySelector('#detail-downpayment-range');
    const monthlyEl = overlay.querySelector('#detail-calc-monthly');
    const downPctEl = overlay.querySelector('#detail-down-pct');
    const downValEl = overlay.querySelector('#detail-down-val');
    const curveMarker = overlay.querySelector('#detail-curve-marker');
    const curveDot = overlay.querySelector('#detail-curve-dot');
    const termButtons = overlay.querySelectorAll('[data-detail-months]');
    let selectedMonths = 48;

    const updateCalculator = () => {
      if (!range) return;
      const down = parseInt(range.value, 10) || 0;
      const maxDown = parseInt(range.max, 10) || 1;
      const ratio = v.priceNumeric > 0 ? down / v.priceNumeric : 0;
      const pct = Math.round(ratio * 100);
      const sliderPos = Math.max(0, Math.min(1, down / maxDown));

      const x = Math.round(12 + sliderPos * 196);
      const y = Math.round(52 - sliderPos * 42);
      if (curveMarker) {
        curveMarker.setAttribute('x1', String(x));
        curveMarker.setAttribute('x2', String(x));
      }
      if (curveDot) {
        curveDot.setAttribute('cx', String(x));
        curveDot.setAttribute('cy', String(y));
      }

      if (downPctEl) downPctEl.textContent = String(pct);
      if (downValEl) downValEl.textContent = formatCurrency(down, v.currency);

      [24, 36, 48, 60].forEach((m) => {
        const q = calcMonthlyQuote(v.priceNumeric, ratio, m);
        const slot = overlay.querySelector(`[data-term-quote="${m}"]`);
        if (slot) slot.textContent = `${formatCurrency(q, v.currency)}/mes`;
      });

      if (monthlyEl) {
        monthlyEl.textContent = formatCurrency(calcMonthlyQuote(v.priceNumeric, ratio, selectedMonths), v.currency);
      }
    };

    if (range) range.addEventListener('input', updateCalculator);

    termButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedMonths = parseInt(btn.getAttribute('data-detail-months'), 10) || 48;
        termButtons.forEach((b) => b.classList.toggle('is-active', b === btn));
        updateCalculator();
      });
    });

// ==========================================
// RESERVA DE COMPRA DESDE EL CATÁLOGO
// ==========================================

const purchaseButton = overlay.querySelector(
    '#detail-cta-purchase-reservation'
);

const purchaseForm = overlay.querySelector(
    '#detail-reservation-form'
);

const purchaseDate = overlay.querySelector(
    '#detail-reservation-date'
);

const purchaseMessage = overlay.querySelector(
    '#detail-reservation-message'
);

const purchaseSubmit = overlay.querySelector(
    '#detail-reservation-submit'
);

const purchaseCancel = overlay.querySelector(
    '#detail-reservation-cancel'
);

let purchaseSaved = false;
let purchasePending = false;

function showPurchaseMessage(message, error = false) {

    if (!purchaseMessage) return;

    purchaseMessage.textContent = message;

    purchaseMessage.style.color = error
        ? '#DA291C'
        : '#22C55E';
}

// Abrir formulario.

purchaseButton?.addEventListener('click', () => {

    if (!purchaseForm || purchaseSaved) return;

    purchaseForm.hidden = false;

    if (!window.AuraAuth?.getUser?.()) {

        showPurchaseMessage(
            'Debes iniciar sesión como cliente antes de solicitar una reserva.',
            true
        );

        purchaseSubmit.disabled = true;

        return;
    }

    purchaseSubmit.disabled = false;

    if (purchaseDate && !purchaseDate.value) {

        const tomorrow = new Date(
            Date.now() + 24 * 60 * 60 * 1000
        );

        const localDate = new Date(
            tomorrow.getTime()
            - tomorrow.getTimezoneOffset() * 60000
        );

        purchaseDate.value =
            localDate.toISOString().slice(0, 16);
    }

    showPurchaseMessage('');

});

// Cerrar formulario.

purchaseCancel?.addEventListener('click', () => {

    if (purchasePending) return;

    if (purchaseForm) {
        purchaseForm.hidden = true;
    }

});

// Registrar la reserva en PostgreSQL.

purchaseForm?.addEventListener('submit', async (e) => {

    e.preventDefault();

    if (purchaseSaved || purchasePending) return;

    const user = window.AuraAuth?.getUser?.();

    if (!user) {

        showPurchaseMessage(
            'Inicia sesión para continuar.',
            true
        );

        return;
    }

    const scheduled = new Date(
        purchaseDate?.value || ''
    );

    if (
        !Number.isFinite(scheduled.getTime())
        || scheduled.getTime() <= Date.now()
    ) {

        showPurchaseMessage(
            'Selecciona una fecha y hora futura.',
            true
        );

        return;
    }

    try {

        purchasePending = true;

        purchaseSubmit.disabled = true;
        purchaseCancel.disabled = true;

        purchaseSubmit.textContent =
            'Registrando reserva...';

        showPurchaseMessage('');

        const headers = window.AuraAuth.getAuthHeaders({

            'Content-Type': 'application/json',

            'X-Requested-With': 'XMLHttpRequest'

        });

        const response = await fetch(
            '/api/public/reservations',
            {
                method: 'POST',

                credentials: 'same-origin',

                headers,

                body: JSON.stringify({

                    vehicleId: v.id,

                    type: 'RESERVA_COMPRA',

                    scheduledAt: scheduled.toISOString(),

                    depositAmount: 0,

                    requiresDelivery: false,

                    provinceId: null,

                    address: null

                })
            }
        );

        const data = await response.json()
            .catch(() => ({}));

        if (!response.ok) {

            throw new Error(
                data.error
                || data.message
                || `Error al registrar la reserva (${response.status}).`
            );
        }

        if (!data.reservation?.id) {

            throw new Error(
                'No se recibió una confirmación válida. Comprueba tus reservas antes de reintentar.'
            );
        }

        purchaseSaved = true;

        const record = data.reservation;
        showPurchaseMessage(`Reserva ${window.AuraReservationAdvisor.status(record.status).toLowerCase()} · ${record.code} · ${record.vehicleTitle} · ${record.atelier}`);
        overlay.querySelector('#detail-reservation-advisor').innerHTML = window.AuraReservationAdvisor.render(record);

        purchaseSubmit.textContent =
            'Reserva registrada';

        purchaseButton.disabled = true;

        purchaseButton.textContent =
            'Reserva registrada';
        purchaseCancel.textContent = 'Cerrar formulario';

    } catch (error) {

        showPurchaseMessage(
            error.message,
            true
        );

    } finally {

        purchasePending = false;

        purchaseCancel.disabled = false;

        if (!purchaseSaved) {

            purchaseSubmit.disabled = false;

            purchaseSubmit.textContent =
                'Solicitar reserva';
        }

    }

});

    // Guardar simulación al pulsar CTA principal
    const reserveCta = overlay.querySelector('#detail-cta-reserve');
    if (reserveCta && range) {
      reserveCta.addEventListener('click', () => {
        const downPayment = parseInt(range.value, 10) || 0;
        fetch('/api/public/financing-simulations', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          body: JSON.stringify({
            vehicleId: v.id,
            vehicleTitle: v.title,
            vehiclePrice: v.priceNumeric,
            downPayment,
            months: selectedMonths
          }),
          keepalive: true
        }).catch(() => {});
      });
    }

    updateCalculator();
  }

  function closeVehicleDetail() {
    const overlay = document.getElementById('aura-detail-overlay');
    if (overlay) overlay.classList.remove('is-open');
    document.body.classList.remove('overflow-hidden');
    STATE.currentDetail = null;

    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('vehiculo')) {
        url.searchParams.delete('vehiculo');
        window.history.replaceState({}, '', url.toString());
      }
    } catch {}
  }

  /* ========================================================================
     EVENTOS DELEGADOS GLOBALES (GALERÍA EN TARJETA, FAVORITOS, COMPARADOR, DETALLE)
     ======================================================================== */
  function stepCardGallery(card, nextIndex) {
    if (!card) return;
    let gallery = [];
    try {
      gallery = JSON.parse(card.getAttribute('data-gallery') || '[]');
    } catch {}
    if (!Array.isArray(gallery) || gallery.length <= 1) return;

    const total = gallery.length;
    const idx = ((nextIndex % total) + total) % total;
    card.setAttribute('data-gallery-idx', String(idx));

    const img = card.querySelector('.aura-vcard-img');
    if (img) img.src = gallery[idx];

    const counter = card.querySelector('[data-card-counter]');
    if (counter) counter.textContent = `${idx + 1} / ${total}`;

    card.querySelectorAll('[data-card-dot]').forEach((d, i) => {
      d.classList.toggle('is-active', i === idx);
    });
  }

  function bindGlobalCardEvents() {
    if (document.body.dataset.auraCardEventsBound === '1') return;
    document.body.dataset.auraCardEventsBound = '1';

    document.addEventListener('click', (e) => {
      // 1. Navegación galería inline dentro de tarjeta (NO abre modal)
      const prevBtn = e.target.closest('[data-card-prev]');
      if (prevBtn) {
        e.preventDefault();
        e.stopPropagation();
        const card = prevBtn.closest('.vehicle-card');
        const cur = parseInt(card?.getAttribute('data-gallery-idx') || '0', 10);
        stepCardGallery(card, cur - 1);
        return;
      }

      const nextBtn = e.target.closest('[data-card-next]');
      if (nextBtn) {
        e.preventDefault();
        e.stopPropagation();
        const card = nextBtn.closest('.vehicle-card');
        const cur = parseInt(card?.getAttribute('data-gallery-idx') || '0', 10);
        stepCardGallery(card, cur + 1);
        return;
      }

      const dotBtn = e.target.closest('[data-card-dot]');
      if (dotBtn) {
        e.preventDefault();
        e.stopPropagation();
        const card = dotBtn.closest('.vehicle-card');
        const idx = parseInt(dotBtn.getAttribute('data-card-dot') || '0', 10);
        stepCardGallery(card, idx);
        return;
      }

      // 2. Favorito en tarjeta
      const favBtn = e.target.closest('[data-card-fav]');
      if (favBtn) {
        e.preventDefault();
        e.stopPropagation();
        toggleFavorite(favBtn.getAttribute('data-card-fav'));
        return;
      }

      // 3. Comparar en tarjeta
      const compBtn = e.target.closest('[data-card-compare]');
      if (compBtn) {
        e.preventDefault();
        e.stopPropagation();
        toggleCompare(compBtn.getAttribute('data-card-compare'));
        return;
      }

      // 4. Abrir detalle completo del vehículo
      const openTrigger = e.target.closest('[data-open-modal]');
      if (openTrigger) {
        e.preventDefault();
        const card = openTrigger.closest('.vehicle-card, [data-title]') || openTrigger;
        const vehicleData = readVehicleFromCardEl(card);
        if (vehicleData) openVehicleDetail(vehicleData);
      }
    });
  }

  function checkDeepLinkVehicle() {
    try {
      const params = new URLSearchParams(window.location.search);
      const req = params.get('vehiculo');
      if (!req) return;
      const match = STATE.vehicles.find((v) => v.sku === req || v.id === req);
      if (match) {
        openVehicleDetail(match);
      } else {
        const domMatch = document.querySelector(`.vehicle-card[data-sku="${CSS.escape(req)}"], .vehicle-card[data-id="${CSS.escape(req)}"]`);
        if (domMatch) openVehicleDetail(readVehicleFromCardEl(domMatch));
      }
    } catch {}
  }

  function setVehicles(list) {
    STATE.vehicles = (Array.isArray(list) ? list : []).map(normalizeVehicle);
    window.AURA_PUBLIC_VEHICLES = STATE.vehicles;
    renderCompareTray();
    checkDeepLinkVehicle();
  }

  function upgradeStaticCardsIfNeeded() {
    const cards = Array.from(document.querySelectorAll('.vehicle-card'));
    if (!cards.length) return;
    const collected = cards.map(readVehicleFromCardEl).filter(Boolean);
    if (!STATE.vehicles.length && collected.length) {
      STATE.vehicles = collected;
      window.AURA_PUBLIC_VEHICLES = collected;
    }

    // Si las tarjetas en el DOM aún son estáticas pre-hidratación (no usan aura-vcard), actualizarlas suavemente
    const isAlreadyUpgraded = cards[0].classList.contains('aura-vcard');
    if (!isAlreadyUpgraded) {
      const parent = cards[0].parentElement;
      if (parent) {
        const isSub = window.location.pathname.toLowerCase();
        const variant = (isSub.includes('index') || isSub === '/' || !isSub.includes('/pages/')) ? 'catalog' : 'catalog';
        parent.innerHTML = collected.map((v) => buildVehicleCardHtml(v, { variant })).join('');
      }
    }
  }

  window.AuraVehicleUI = {
    normalizeVehicle,
    buildVehicleCardHtml,
    openVehicleDetail,
    closeVehicleDetail,
    setVehicles,
    renderCompareTray,
    syncActionBadges,
    formatCurrency,
    calcMonthlyQuote
  };

  document.addEventListener('DOMContentLoaded', () => {
    bindGlobalCardEvents();
    ensureDetailOverlay();
    upgradeStaticCardsIfNeeded();
    renderCompareTray();
    checkDeepLinkVehicle();
    refreshFavoritesFromServer();
  });

  window.addEventListener('aura:auth-changed', () => refreshFavoritesFromServer());
  window.addEventListener('aura:favorites-synced', () => syncActionBadges());
})();
