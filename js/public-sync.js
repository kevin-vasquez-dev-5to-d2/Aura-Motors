/**
 * AURA MOTORS — SINCRONIZACIÓN PÚBLICA EN TIEMPO REAL CON EL PANEL ADMIN
 * Hidrata inventario vivo desde /api/public/vehicles mediante el sistema editorial
 * unificado AuraVehicleUI, soporta vista cuadrícula/lista, ordenamiento y contacto.
 */
(function () {
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRd(num) {
    return `RD$ ${(Number(num) || 0).toLocaleString('en-US')}`;
  }

  function detectPageScope() {
    const p = window.location.pathname.toLowerCase();
    if (p.includes('nuevos.html')) return 'nuevo';
    if (p.includes('usados.html')) return 'usado';
    if (p.includes('vehiculos.html')) return 'vehiculos';
    if (p.includes('contacto.html')) return 'contacto';
    if (p.includes('nosotros.html')) return 'nosotros';
    return 'home';
  }

  function findVehicleGrid(scope) {
    if (scope === 'home') return document.getElementById('vehicles-grid');
    if (scope === 'vehiculos' || scope === 'nuevo' || scope === 'usado') {
      const explicit = document.getElementById('vehicles-grid');
      if (explicit) return explicit;
      const firstCard = document.querySelector('.vehicle-card');
      return firstCard ? firstCard.parentElement : null;
    }
    return null;
  }

  function sortVehiclesList(list, sortKey) {
    const arr = [...list];
    if (sortKey === 'price-asc') {
      return arr.sort((a, b) => (Number(a.priceNumeric) || 0) - (Number(b.priceNumeric) || 0));
    }
    if (sortKey === 'price-desc') {
      return arr.sort((a, b) => (Number(b.priceNumeric) || 0) - (Number(a.priceNumeric) || 0));
    }
    if (sortKey === 'year-desc') {
      return arr.sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0));
    }
    if (sortKey === 'mileage-asc') {
      return arr.sort((a, b) => (Number(a.mileageNumeric) || 0) - (Number(b.mileageNumeric) || 0));
    }
    return arr;
  }

  function renderGridWithUI(grid, vehicles, scope, viewMode = 'grid') {
    if (!grid || !vehicles.length) return;
    const variant = viewMode === 'list' ? 'horizontal' : 'catalog';

    if (viewMode === 'list') {
      grid.className = 'grid grid-cols-1 gap-6';
    } else if (scope === 'home') {
      grid.className = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7';
    } else {
      grid.className = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7';
    }

    if (window.AuraVehicleUI?.buildVehicleCardHtml) {
      grid.innerHTML = vehicles.map((v) =>
        window.AuraVehicleUI.buildVehicleCardHtml(v, {
          variant: v.featured && scope === 'home' && viewMode !== 'list' ? 'featured' : variant,
          reveal: scope === 'home'
        })
      ).join('');
    }

    if (typeof window.initCatalogFilters === 'function') {
      window.initCatalogFilters();
    }
  }

  function bindCatalogControls(grid, rawVehicles, scope) {
    let currentView = 'grid';
    let currentSort = 'relevant';

    const sortSelect = document.getElementById('catalog-sort-select');
    const viewButtons = document.querySelectorAll('[data-catalog-view]');

    const rerender = () => {
      const sorted = sortVehiclesList(rawVehicles, currentSort);
      renderGridWithUI(grid, sorted, scope, currentView);
    };

    if (sortSelect && sortSelect.dataset.bound !== '1') {
      sortSelect.dataset.bound = '1';
      sortSelect.addEventListener('change', () => {
        currentSort = sortSelect.value || 'relevant';
        rerender();
      });
    }

    if (viewButtons.length) {
      viewButtons.forEach((btn) => {
        if (btn.dataset.bound === '1') return;
        btn.dataset.bound = '1';
        btn.addEventListener('click', () => {
          currentView = btn.getAttribute('data-catalog-view') || 'grid';
          viewButtons.forEach((b) => {
            const active = b === btn;
            b.classList.toggle('bg-white', active);
            b.classList.toggle('text-black', active);
            b.classList.toggle('font-semibold', active);
            b.classList.toggle('text-[#9E9EA7]', !active);
          });
          rerender();
        });
      });
    }
  }

  function hydrateContactVehicleSelect(vehicles) {
    const sel = document.querySelector('#dealership-contact-form select[name="vehicle"]');
    if (!sel || !Array.isArray(vehicles) || !vehicles.length) return;
    const params = new URLSearchParams(window.location.search);
    const requested = params.get('vehicle') || '';
    const intent = params.get('intent') || '';

    sel.innerHTML = vehicles.map((v) => `
      <option value="${esc(v.sku)}" ${requested === v.sku || requested === v.id ? 'selected' : ''}>
        ${esc(v.title)} (${esc(v.category)} · ${formatRd(v.priceNumeric)})
      </option>
    `).join('') + `<option value="otro">Encargo Especial / Otro Modelo</option>`;

    const accessory = new Map([
      ['accesorio-red', 'la red horizontal de carga'],
      ['accesorio-tapa', 'la tapa rígida plegable para la caja'],
      ['accesorio-seguro', 'el seguro para la rueda de repuesto']
    ]).get(intent);
    if (accessory && sel.value === 'aM-2025-14' && sel.selectedOptions[0]?.hasAttribute('selected')) {
      const comments = document.querySelector('#dealership-contact-form textarea[name="comments"]');
      if (comments && !comments.value) {
        comments.value = `Quisiera confirmar la compatibilidad con esta unidad, la disponibilidad y el precio de ${accessory} para la Ford F-150 Raptor R.`;
      }
      return;
    }
    if (intent) {
      const comments = document.querySelector('#dealership-contact-form textarea[name="comments"]');
      if (comments && !comments.value) {
        comments.value = intent === 'prueba'
          ? 'Deseo coordinar una prueba de manejo privada para esta unidad.'
          : intent === 'reserva'
            ? 'Solicito información comercial y opciones de reserva / financiamiento para esta unidad.'
            : '';
      }
    }
  }

  async function syncPublicCatalog() {
    const scope = detectPageScope();
    const filters = new URLSearchParams();
    if (scope === 'nuevo' || scope === 'usado') filters.set('category', scope);
    const atelier = new URLSearchParams(location.search).get('atelier');
    if (atelier && findVehicleGrid(scope)) {
      filters.set('atelier', atelier);
      filters.set('availability', 'available');
    }

    try {
      const res = await fetch(`/api/public/vehicles?${filters}`, { credentials: 'same-origin' });
      if (!res.ok) return;
      const data = await res.json();
      const vehicles = data.vehicles || [];
      const settings = data.settings;

      if (settings) {
        window.AURA_PUBLIC_SETTINGS = settings;
        if (settings.referenceInterestRate) {
          window.AURA_REFERENCE_RATE = Number(settings.referenceInterestRate);
        }
      }

      if (window.AuraVehicleUI?.setVehicles) {
        window.AuraVehicleUI.setVehicles(vehicles);
      }

      window.AURA_PUBLIC_DATA = { vehicles, settings: settings || {}, scope };
      window.dispatchEvent(new CustomEvent('aura:public-vehicles-loaded', {
        detail: { vehicles, settings: settings || {}, scope }
      }));

      if (scope === 'contacto') {
        hydrateContactVehicleSelect(vehicles);
      }

      const grid = findVehicleGrid(scope);
      if (grid && (vehicles.length || filters.has('atelier'))) {
        renderGridWithUI(grid, vehicles, scope, 'grid');
        bindCatalogControls(grid, vehicles, scope);
      }
    } catch {
      // Mantiene tarjetas actualizadas de respaldo si el servidor estuviera reiniciando
    }
  }

  document.addEventListener('DOMContentLoaded', syncPublicCatalog);
})();
