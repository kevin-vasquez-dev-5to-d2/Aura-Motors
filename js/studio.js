/**
 * AURA STUDIO — CONFIGURADOR DE 5 PASOS
 * Validación de compatibilidad y cálculo exacto en servidor (/api/configurador/*).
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
    return `RD$ ${(Number(num) || 0).toLocaleString('en-US',{maximumFractionDigits:2})}`;
  }
  const optionPrice = option => option.priceRd === null ? 'Por cotizar' :
    option.priceRd === 0 ? 'Incluido' : `+ ${formatRd(option.priceRd)}`;

  const state = {
    step: 1,
    models: [],
    selectedModelId: null,
    modelData: null,
    groups: [],
    rules: [],
    referenceRate: 8.9,
    selectedByGroup: new Map(),
    multiByGroup: new Map(),
    evaluation: null,
    activeGalleryIdx: 0,
    lastSavedShareToken: null
  };
  let modelRequest = 0;
  let saving = false;

  function getSelectedOptionIds() {
    const ids = [];
    for (const optId of state.selectedByGroup.values()) {
      if (optId) ids.push(optId);
    }
    for (const setIds of state.multiByGroup.values()) {
      for (const id of setIds) ids.push(id);
    }
    return Array.from(new Set(ids));
  }

  function calcRefMonthly(totalPrice, ratePct = 8.9) {
    const loan = Math.max(0, totalPrice * 0.8);
    const months = 60;
    if (loan <= 0) return 0;
    const r = (Number(ratePct) || 0) / 100 / 12;
    if (r === 0) return Math.round(loan / months);
    return Math.round((loan * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1));
  }

  function showRuleAlert(msg) {
    const el = document.getElementById('studio-rule-alert');
    if (!el) return;
    if (!msg) {
      el.classList.add('hidden');
      el.textContent = '';
      return;
    }
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  async function loadModels() {
    const res = await fetch('/api/configurador/modelos', { credentials: 'same-origin' });
    if (!res.ok) throw new Error('No se pudo cargar el inventario de Aura Studio.');
    const data = await res.json();
    state.models = Array.isArray(data.models) ? data.models : [];
    if (!state.selectedModelId && state.models.length) {
      state.selectedModelId = state.models[0].id;
    }
  }

  async function loadModelOptions(modelId, preselectedIds = null) {
    const request = ++modelRequest;
    const res = await fetch(`/api/configurador/opciones?modelId=${encodeURIComponent(modelId)}`, {
      credentials: 'same-origin'
    });
    if (!res.ok) throw new Error('No se pudieron cargar las opciones del modelo.');
    const data = await res.json();
    if (request !== modelRequest) return;
    state.selectedModelId = data.model.id;
    state.modelData = data.model;
    state.groups = Array.isArray(data.groups) ? data.groups : [];
    state.rules = Array.isArray(data.rules) ? data.rules : [];
    state.referenceRate = Number(data.referenceInterestRate ?? 8.9);
    state.activeGalleryIdx = 0;
    state.evaluation = null;
    state.lastSavedShareToken = null;

    state.selectedByGroup.clear();
    state.multiByGroup.clear();

    const presetSet = preselectedIds ? new Set(preselectedIds) : null;
    state.groups.forEach((g) => {
      if (g.maxSelect > 1) {
        const chosen = new Set();
        (g.options || []).forEach((o) => {
          if (presetSet ? presetSet.has(o.id) : o.isDefault) chosen.add(o.id);
        });
        state.multiByGroup.set(g.id, chosen);
      } else {
        const match = (g.options || []).find((o) => (presetSet ? presetSet.has(o.id) : o.isDefault));
        if (match) state.selectedByGroup.set(g.id, match.id);
      }
    });

    await recalculateOnServer();
    if (request === modelRequest) renderAll();
  }

  async function recalculateOnServer() {
    showRuleAlert('');
    const modelId = state.selectedModelId;
    const selectedOptionIds = getSelectedOptionIds();
    let res, data;
    try {
      res = await fetch('/api/configurador/calcular', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ modelId, selectedOptionIds })
      });
      data = await res.json();
    } catch {
      data = { error: 'No se pudo verificar el precio. Intenta de nuevo.' };
    }
    if (modelId !== state.selectedModelId || selectedOptionIds.join(',') !== getSelectedOptionIds().join(',')) {
      return { ok: true, stale: true };
    }
    if (!res?.ok || data.error) {
      const msg = (data.violations || []).map((v) => v.message).join(' · ') || data.error || 'Selección incompatible.';
      showRuleAlert(msg);
      return { ok: false, error: msg, data };
    }
    state.lastSavedShareToken = null;
    state.evaluation = data;
    if (!data.valid) showRuleAlert(data.violations.map(v => v.message).join(' · '));
    return { ok: true, data };
  }

  function renderStage() {
    const m = state.modelData;
    if (!m) return;
    const gallery = Array.isArray(m.gallery) && m.gallery.length ? m.gallery : [m.image];
    const currentImg = gallery[state.activeGalleryIdx] || m.image;

    const imgEl = document.getElementById('studio-stage-img');
    if (imgEl && currentImg) imgEl.src = currentImg;
    const brandEl = document.getElementById('studio-stage-brand');
    if (brandEl) brandEl.textContent = `${m.brand} · ${m.year} · ${m.condition}`;
    const titleEl = document.getElementById('studio-stage-title');
    if (titleEl) titleEl.textContent = m.title || m.model;
    const noteEl = document.getElementById('studio-stage-note');
    if (noteEl) noteEl.textContent = m.availabilityNote || '';

    const thumbsEl = document.getElementById('studio-stage-thumbs');
    if (thumbsEl) {
      thumbsEl.innerHTML = gallery
        .map(
          (src, idx) => `
          <button type="button" data-studio-thumb="${idx}" class="w-16 h-11 rounded-lg overflow-hidden border ${
            idx === state.activeGalleryIdx ? 'border-[#DA291C]' : 'border-transparent opacity-70 hover:opacity-100'
          } shrink-0">
            <img src="${esc(src)}" alt="Vista ${idx + 1}" class="w-full h-full object-cover">
          </button>
        `
        )
        .join('');
      thumbsEl.querySelectorAll('[data-studio-thumb]').forEach((btn) => {
        btn.onclick = () => {
          state.activeGalleryIdx = parseInt(btn.getAttribute('data-studio-thumb'), 10) || 0;
          renderStage();
        };
      });
    }

    const ev = state.evaluation;
    const base = ev?.basePriceRd ?? m.basePriceRd ?? 0;
    const opts = ev?.optionsTotalRd ?? 0;
    const total = ev?.totalPriceRd ?? base;
    const count = ev?.selectedOptions?.length ?? getSelectedOptionIds().length;

    const setTxt = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };
    setTxt('studio-total-display', formatRd(total));
    setTxt('studio-total-label', ev?.requiresQuote ? 'Subtotal conocido' : 'Total configurado');
    setTxt('studio-kpi-base', formatRd(base));
    setTxt('studio-kpi-options', ev?.requiresQuote ? 'Por cotizar' : `+ ${formatRd(opts)}`);
    setTxt('studio-kpi-monthly', ev?.requiresQuote ? 'Por cotizar' : `${formatRd(calcRefMonthly(total, state.referenceRate))}/mes`);
    setTxt('studio-kpi-count', String(count));
  }

  function renderStepper() {
    document.querySelectorAll('#studio-stepper [data-step]').forEach((btn) => {
      const s = parseInt(btn.getAttribute('data-step'), 10);
      const active = s === state.step;
      btn.classList.toggle('is-active', active);
      if (active) btn.setAttribute('aria-current', 'step');
      else btn.removeAttribute('aria-current');
    });
    const prevBtn = document.getElementById('studio-prev-btn');
    const nextBtn = document.getElementById('studio-next-btn');
    const nextHelp = document.getElementById('studio-next-help');
    if (prevBtn) prevBtn.disabled = state.step <= 1;
    if (nextBtn) {
      nextBtn.style.display = state.step >= 5 ? 'none' : 'inline-flex';
      nextBtn.disabled = !state.modelData;
    }
    if (nextHelp) {
      nextHelp.textContent = state.modelData ? '' : 'Selecciona un vehículo base para continuar.';
      nextHelp.hidden = !!state.modelData || state.step >= 5;
    }
  }

  function renderGroupOptions(group) {
    const isMulti = group.maxSelect > 1;
    const selectedSingle = state.selectedByGroup.get(group.id);
    const selectedMulti = state.multiByGroup.get(group.id) || new Set();

    return `
      <div class="space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="font-display font-bold text-lg uppercase tracking-wide">${esc(group.name)}</h3>
          <span class="text-[10px] font-mono-tech uppercase" style="color: var(--studio-ink-muted);">
            ${isMulti ? `Opcional · Máx. ${group.maxSelect}` : 'Selección única'}
          </span>
        </div>
        <div class="space-y-2.5">
          ${(group.options || [])
            .map((opt) => {
              const active = isMulti ? selectedMulti.has(opt.id) : selectedSingle === opt.id;
              return `
                <button type="button" class="studio-option-card ${active ? 'is-selected' : ''}" data-opt-id="${esc(opt.id)}" data-group-id="${esc(group.id)}" data-multi="${isMulti ? '1' : '0'}" aria-pressed="${active}">
                  <div class="flex items-start gap-3 min-w-0">
                    ${opt.swatchHex ? `<span class="studio-swatch" style="background-color:${esc(opt.swatchHex)};"></span>` : ''}
                    <div class="min-w-0">
                      <div class="font-semibold text-sm">${esc(opt.name)}</div>
                      <div class="text-xs mt-0.5" style="color: var(--studio-ink-muted);">${esc(opt.description || '')}</div>
                    </div>
                  </div>
                  <div class="text-right shrink-0">
                    <span class="text-xs font-mono-tech font-semibold studio-num ${opt.priceRd === 0 ? 'text-[#28CD41]' : ''}">
                      ${optionPrice(opt)}
                    </span>
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  function renderStepContent() {
    const container = document.getElementById('studio-step-content');
    if (!container) return;

    if (state.step === 1) {
      container.innerHTML = `
        <div class="space-y-1">
          <span class="text-[10px] font-mono-tech uppercase text-[#DA291C] tracking-widest">Paso 01 / 05</span>
          <h2 class="font-display font-bold text-2xl uppercase">Seleccione el Modelo Base</h2>
        </div>
        <div class="space-y-3 max-h-96 overflow-y-auto pr-1">
          ${state.models
            .map((m) => `
              <button type="button" class="studio-option-card ${m.id === state.selectedModelId ? 'is-selected' : ''}" data-select-model="${esc(m.id)}" aria-pressed="${m.id === state.selectedModelId}">
                <div class="flex items-center gap-3.5 min-w-0">
                  <img src="${esc(m.image)}" alt="${esc(m.model)}" class="w-20 h-14 object-cover rounded-lg border shrink-0" style="border-color: var(--studio-border);">
                  <div class="min-w-0">
                    <div class="text-[10px] font-mono-tech uppercase" style="color: var(--studio-ink-muted);">${esc(m.brand)} · ${esc(m.year)} · ${esc(m.condition)}</div>
                    <div class="font-display font-bold text-lg truncate" title="${esc(m.title || m.model)}">${esc(m.title || m.model)}</div>
                  </div>
                </div>
                <div class="text-right shrink-0">
                  <span class="text-xs font-mono-tech font-semibold studio-num">${formatRd(m.basePriceRd)}</span>
                </div>
              </button>
            `)
            .join('') || '<p class="text-sm">No hay vehículos disponibles para configurar.</p>'}
        </div>
      `;

      container.querySelectorAll('[data-select-model]').forEach((btn) => {
        btn.onclick = async () => {
          const mid = btn.getAttribute('data-select-model');
          if (mid && mid !== state.selectedModelId) {
            try {
              await loadModelOptions(mid);
            } catch (error) {
              showRuleAlert(error.message);
            }
          }
        };
      });
      return;
    }

    if (state.step === 2 || state.step === 3 || state.step === 4) {
      const stageCode = state.step === 2 ? 'EXTERIOR' : state.step === 3 ? 'INTERIOR' : 'EQUIPAMIENTO';
      const stageTitle = state.step === 2 ? 'Exterior y Aros' : state.step === 3 ? 'Acabados de Cabina' : 'Equipamiento y Protección';
      const groups = state.groups.filter((g) => g.stage === stageCode);

      container.innerHTML = `
        <div class="space-y-1">
          <span class="text-[10px] font-mono-tech uppercase text-[#DA291C] tracking-widest">Paso 0${state.step} / 05</span>
          <h2 class="font-display font-bold text-2xl uppercase">${esc(stageTitle)}</h2>
        </div>
        ${groups.length ? groups.map(renderGroupOptions).join('<hr style="border-color:var(--studio-border);">') : '<p class="text-xs" style="color:var(--studio-ink-muted);">Sin opciones adicionales en esta etapa para el modelo seleccionado.</p>'}
        ${state.step === 4 && state.selectedModelId === 'c3e43dec-f0fb-473a-8b56-051f40429c74' ? `
          <section class="space-y-3" aria-labelledby="studio-accessory-heading">
            <h3 id="studio-accessory-heading" class="font-display font-bold text-lg">Accesorios por consultar</h3>
            <p class="text-xs" style="color:var(--studio-ink-muted);">Solicita al atelier la confirmación de compatibilidad, disponibilidad y precio. Estos accesorios se cotizan por separado.</p>
            <ul class="space-y-2 text-sm">
              <li><a class="studio-option-card" href="/pages/contacto.html?vehicle=${esc(state.selectedModelId)}&amp;intent=accesorio-red">Consultar red horizontal de carga</a></li>
              <li><a class="studio-option-card" href="/pages/contacto.html?vehicle=${esc(state.selectedModelId)}&amp;intent=accesorio-tapa">Consultar tapa rígida plegable para la caja</a></li>
              <li><a class="studio-option-card" href="/pages/contacto.html?vehicle=${esc(state.selectedModelId)}&amp;intent=accesorio-seguro">Consultar seguro para la rueda de repuesto</a></li>
            </ul>
          </section>
        ` : ''}
        ${state.rules.length ? `
          <div class="p-3.5 rounded-xl border text-[11px] font-mono-tech space-y-1" style="border-color: var(--studio-border); background: var(--studio-surface-soft);">
            <span class="block text-[#FFC000] uppercase font-semibold">Reglas Técnicas del Modelo</span>
            ${state.rules.map((r) => `<div style="color: var(--studio-ink-sec);">• ${esc(r.message)}</div>`).join('')}
          </div>
        ` : ''}
      `;

      container.querySelectorAll('[data-opt-id]').forEach((btn) => {
        btn.onclick = async () => {
          const optId = btn.getAttribute('data-opt-id');
          const grpId = btn.getAttribute('data-group-id');
          const isMulti = btn.getAttribute('data-multi') === '1';

          const prevSingle = state.selectedByGroup.get(grpId);
          const prevMulti = new Set(state.multiByGroup.get(grpId) || []);

          if (isMulti) {
            const setIds = state.multiByGroup.get(grpId) || new Set();
            if (setIds.has(optId)) setIds.delete(optId);
            else setIds.add(optId);
            state.multiByGroup.set(grpId, setIds);
          } else {
            if (prevSingle === optId) state.selectedByGroup.delete(grpId);
            else state.selectedByGroup.set(grpId, optId);
          }

          const check = await recalculateOnServer();
          if (check.stale) return;
          if (!check.ok) {
            // Intentar resolver si es regla REQUIERE o mantener alerta clara
            if (isMulti) state.multiByGroup.set(grpId, prevMulti);
            else if (prevSingle) state.selectedByGroup.set(grpId, prevSingle);
            else state.selectedByGroup.delete(grpId);
            await recalculateOnServer();
            showRuleAlert(check.error);
          }
          renderAll();
        };
      });
      return;
    }

    // Paso 5: Resumen Final & Acciones Reales
    const ev = state.evaluation || {};
    const m = state.modelData || {};
    const opts = ev.selectedOptions || [];
    const total = ev.totalPriceRd ?? m.basePriceRd ?? 0;

    container.innerHTML = `
      <div class="space-y-1">
        <span class="text-[10px] font-mono-tech uppercase text-[#DA291C] tracking-widest">Paso 05 / 05</span>
        <h2 class="font-display font-bold text-2xl uppercase">Resumen de Configuración</h2>
      </div>

      <div class="space-y-2.5 text-xs border rounded-xl p-4" style="border-color: var(--studio-border); background: var(--studio-surface-soft);">
        <div class="flex items-center justify-between font-semibold">
          <span>Base · ${esc(m.brand)} ${esc(m.model)} ${esc(m.version)}</span>
          <span class="studio-num">${formatRd(ev.basePriceRd ?? m.basePriceRd)}</span>
        </div>
        ${opts.map((o) => `
          <div class="flex items-center justify-between" style="color: var(--studio-ink-sec);">
            <span>${esc(o.name)}</span>
            <span class="studio-num font-mono-tech">${optionPrice(o)}</span>
          </div>
        `).join('')}
        <div class="pt-2.5 border-t flex items-center justify-between text-sm font-bold" style="border-color: var(--studio-border);">
          <span>${ev.requiresQuote ? 'SUBTOTAL CONOCIDO' : 'TOTAL CONFIGURADO'}</span>
          <span class="text-[#DA291C] font-display text-xl studio-num">${formatRd(total)}</span>
        </div>
      </div>
      ${ev.requiresQuote ? '<p class="text-xs">El atelier confirmará compatibilidad, disponibilidad y precio de las opciones por cotizar.</p>' : ''}

      <div id="studio-save-feedback" class="hidden p-3.5 rounded-xl border text-xs font-mono-tech"></div>

      <div class="space-y-2.5">
        <button type="button" id="studio-save-btn" class="w-full py-3 rounded-xl border font-mono-tech text-xs font-semibold uppercase tracking-wider transition-colors" style="border-color: var(--studio-border); background: var(--studio-surface-soft);">
          Guardar Configuración en Mi Aura
        </button>
        <button type="button" id="studio-quote-btn" class="w-full btn-rosso py-3 rounded-xl font-mono-tech text-xs font-semibold uppercase tracking-wider">
          Solicitar Cotización con esta Configuración
        </button>
        <button type="button" id="studio-share-btn" class="w-full py-2.5 rounded-xl border font-mono-tech text-[11px] uppercase transition-colors" style="border-color: var(--studio-border);">
          Copiar Enlace Compartible
        </button>
      </div>
    `;

    const setFeedback = (msg, ok = true) => {
      const fb = document.getElementById('studio-save-feedback');
      if (!fb) return;
      fb.className = ok
        ? 'p-3.5 rounded-xl border border-[#28CD41]/40 bg-[#28CD41]/10 text-[#28CD41] text-xs font-mono-tech'
        : 'p-3.5 rounded-xl border border-[#DA291C]/40 bg-[#DA291C]/10 text-[#DA291C] text-xs font-mono-tech';
      fb.textContent = msg;
      fb.classList.remove('hidden');
    };

    const persistConfig = async (convertToInquiry) => {
      if (saving) return null;
      if (!window.AuraAuth?.getUser?.()) {
        window.AuraAuth?.openModal?.(
          () => persistConfig(convertToInquiry),
          'Inicie sesión o cree su cuenta para guardar su configuración en Mi Aura y enviarla a un asesor.'
        );
        return null;
      }
      const modelId = state.selectedModelId;
      const selectedOptionIds = getSelectedOptionIds();
      saving = true;
      try {
        const res = await fetch('/api/mi-aura/configuraciones', {
          method: 'POST',
          credentials: 'same-origin',
          headers: window.AuraAuth.getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ modelId, selectedOptionIds, convertToInquiry })
        });
        const data = await res.json();
        if (!res.ok) {
          setFeedback(data.error || 'No se pudo guardar la configuración.', false);
          return null;
        }
        if (modelId === state.selectedModelId && selectedOptionIds.join(',') === getSelectedOptionIds().join(',')) {
          state.lastSavedShareToken = data.configuration.shareToken || null;
          setFeedback(convertToInquiry
            ? `Configuración ${data.configuration.code} guardada y solicitud enviada a nuestro Concierge.`
            : `Configuración ${data.configuration.code} guardada en tu portal Mi Aura.`);
        }
        return data.configuration;
      } catch {
        setFeedback('No se pudo verificar el guardado. Revisa Mis Configuraciones en Mi Aura antes de reintentar.', false);
        return null;
      } finally {
        saving = false;
      }
    };

    document.getElementById('studio-save-btn')?.addEventListener('click', () => persistConfig(false));
    document.getElementById('studio-quote-btn')?.addEventListener('click', () => persistConfig(true));
    document.getElementById('studio-share-btn')?.addEventListener('click', async () => {
      let token = state.lastSavedShareToken;
      if (!token) {
        const saved = await persistConfig(false);
        token = saved?.shareToken || null;
      }
      if (!token) return;
      const shareUrl = `${window.location.origin}${window.location.pathname}?share=${encodeURIComponent(token)}`;
      try {
        await navigator.clipboard.writeText(shareUrl);
        setFeedback(`Enlace copiado: ${shareUrl}`, true);
      } catch {
        setFeedback(`Enlace listo para compartir: ${shareUrl}`, true);
      }
    });
  }

  function renderAll() {
    renderStepper();
    renderStage();
    renderStepContent();
  }

  async function loadConfigurationFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const savedId = params.get('configuration');
    const shareToken = params.get('share');
    if (!savedId && !shareToken) return false;
    const endpoint = savedId ? '/api/mi-aura/configuraciones/' : '/api/configurador/compartido/';
    const res = await fetch(endpoint + encodeURIComponent(savedId || shareToken), { credentials: 'same-origin' });
    if (savedId && res.status === 401) throw new Error('Inicia sesión en Mi Aura para abrir esta configuración.');
    if (!res.ok) throw new Error(savedId ? 'La configuración guardada no está disponible.' : 'El enlace compartido no está disponible.');
    const data = await res.json();
    const cfg = savedId ? data.configuration : data.sharedConfiguration;
    const optionIds = cfg.selectedOptions.map(option => option.optionId);
    await loadModelOptions(cfg.modelId, optionIds);
    const banner = document.getElementById('studio-shared-banner');
    const bannerTxt = document.getElementById('studio-shared-text');
    if (banner && bannerTxt) {
      const amount = cfg.requiresQuote ? 'Subtotal conocido ' + formatRd(cfg.totalPriceRd) : formatRd(cfg.totalPriceRd);
      const type = savedId ? 'guardada' : 'compartida';
      bannerTxt.textContent = `Visualizando configuración ${type} ${cfg.code} · ${cfg.modelName} (${amount})`;
      banner.classList.remove('hidden');
    }
    state.step = 5;
    renderAll();
    if (getSelectedOptionIds().length < optionIds.length) {
      showRuleAlert('Algunas opciones guardadas ya no están disponibles para este vehículo.');
    }
    return true;
  }

  document.addEventListener('DOMContentLoaded', async () => {
    document.querySelectorAll('#studio-stepper [data-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!state.modelData) return;
        state.step = parseInt(btn.getAttribute('data-step'), 10) || 1;
        renderAll();
      });
    });

    document.getElementById('studio-prev-btn')?.addEventListener('click', () => {
      if (state.step > 1) {
        state.step -= 1;
        renderAll();
      }
    });
    document.getElementById('studio-next-btn')?.addEventListener('click', () => {
      if (state.step < 5) {
        state.step += 1;
        renderAll();
      }
    });
    document.getElementById('studio-shared-dismiss')?.addEventListener('click', () => {
      document.getElementById('studio-shared-banner')?.classList.add('hidden');
    });

    try {
      await loadModels();
      let linkError;
      const loaded = await loadConfigurationFromUrl().catch(error => {
        linkError = error;
        return false;
      });
      if (!loaded && state.selectedModelId) {
        await loadModelOptions(state.selectedModelId);
      } else if (!state.models.length) {
        renderAll();
      }
      if (linkError) showRuleAlert(linkError.message);
    } catch (err) {
      showRuleAlert(err.message || 'No se pudo inicializar Aura Studio.');
    }
  });
})();
