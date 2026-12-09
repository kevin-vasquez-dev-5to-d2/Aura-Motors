/**
 * AURA MOTORS — EMPLOYEE WORKSPACE SVG CHARTS (ZERO EXTERNAL LIBS)
 */
window.AuraEmployee = window.AuraEmployee || {};

(function (ns) {
  const { esc, formatCompactRd, formatRd } = ns.utils;

  function renderCommercialTrendChart(container, timeline = [], metric = 'inquiries') {
    if (!container) return;
    if (!timeline.length) {
      container.innerHTML = `<p class="text-xs text-[var(--emp-text-muted)] py-8 text-center">Sin datos disponibles en este período.</p>`;
      return;
    }

    const w = 640;
    const h = 210;
    const padL = 52;
    const padR = 16;
    const padT = 18;
    const padB = 30;
    const innerW = w - padL - padR;
    const innerH = h - padT - padB;

    const getVal = (pt) => {
      if (metric === 'salesAmount') return Number(pt.salesAmount) || 0;
      if (metric === 'salesCount') return Number(pt.salesCount) || 0;
      if (metric === 'appointments') return Number(pt.appointmentsCount) || 0;
      return (Number(pt.inquiriesCount) || 0) + (Number(pt.salesCount) || 0) + (Number(pt.appointmentsCount) || 0);
    };

    const values = timeline.map(getVal);
    const maxVal = Math.max(4, ...values) * 1.15;
    const stepX = timeline.length > 1 ? innerW / (timeline.length - 1) : innerW;

    const coords = timeline.map((pt, idx) => {
      const val = getVal(pt);
      const x = padL + (timeline.length === 1 ? innerW / 2 : idx * stepX);
      const y = padT + innerH - (val / maxVal) * innerH;
      return { x, y, val, label: pt.label, pt };
    });

    const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + innerH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`;

    const gridLines = [0, 0.25, 0.5, 0.75, 1].map((r) => {
      const y = padT + innerH - r * innerH;
      const tickVal = Math.round(maxVal * r);
      const tickLabel = metric === 'salesAmount' ? formatCompactRd(tickVal) : String(tickVal);
      return `
        <line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="var(--emp-chart-grid)" stroke-width="1" />
        <text x="${padL - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end" fill="var(--emp-text-muted)" font-size="9.5" font-family="JetBrains Mono, monospace">${esc(tickLabel)}</text>
      `;
    }).join('');

    container.innerHTML = `
      <div class="relative">
        <svg viewBox="0 0 ${w} ${h}" class="w-full h-52 overflow-visible" role="img" aria-label="Evolución de actividad comercial">
          <defs>
            <linearGradient id="empTrendArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#DA291C" stop-opacity="0.22" />
              <stop offset="100%" stop-color="#DA291C" stop-opacity="0.01" />
            </linearGradient>
          </defs>
          ${gridLines}
          <path d="${areaPath}" fill="url(#empTrendArea)" />
          <path d="${linePath}" fill="none" stroke="#DA291C" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          ${coords.map((c, idx) => `
            <g class="emp-chart-pt cursor-pointer" data-pt-idx="${idx}">
              <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4" fill="var(--emp-surface)" stroke="#DA291C" stroke-width="2" />
              <text x="${c.x.toFixed(1)}" y="${h - 8}" text-anchor="middle" fill="var(--emp-text-muted)" font-size="10" font-family="JetBrains Mono, monospace">${esc(c.label)}</text>
            </g>
          `).join('')}
        </svg>
        <div id="emp-chart-tooltip" class="hidden mt-1 px-2.5 py-1.5 rounded border border-[var(--emp-border)] bg-[var(--emp-surface-2)] text-[11px] font-mono-emp text-[var(--emp-text)] flex items-center justify-between"></div>
      </div>
    `;

    const tooltip = container.querySelector('#emp-chart-tooltip');
    container.querySelectorAll('.emp-chart-pt').forEach((g) => {
      g.addEventListener('mouseenter', () => {
        const idx = Number(g.getAttribute('data-pt-idx'));
        const c = coords[idx];
        if (!c || !tooltip) return;
        tooltip.innerHTML = `
          <span>${esc(c.label)} · Ventas: ${c.pt.salesCount} (${formatRd(c.pt.salesAmount)})</span>
          <span>Consultas: ${c.pt.inquiriesCount} · Citas: ${c.pt.appointmentsCount}</span>
        `;
        tooltip.classList.remove('hidden');
      });
    });
  }

  function renderBrandBars(container, items = []) {
    if (!container) return;
    if (!items.length) {
      container.innerHTML = `<p class="text-xs text-[var(--emp-text-muted)] py-6 text-center">Sin cierres comerciales por marca en el período.</p>`;
      return;
    }
    const maxRd = Math.max(1, ...items.map((x) => Number(x.salesRd) || 0));
    container.innerHTML = `
      <div class="space-y-3">
        ${items.map((item) => {
          const pct = Math.max(6, Math.round(((Number(item.salesRd) || 0) / maxRd) * 100));
          return `
            <div class="space-y-1">
              <div class="flex items-center justify-between text-xs">
                <span class="font-medium">${esc(item.brand)} <span class="text-[var(--emp-text-muted)]">(${item.salesCount} unid.)</span></span>
                <span class="font-mono-emp tabular-nums font-medium">${formatRd(item.salesRd)}</span>
              </div>
              <div class="h-2 rounded-sm bg-[var(--emp-surface-2)] overflow-hidden">
                <div class="h-full bg-[#DA291C]" style="width:${pct}%"></div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  ns.charts = {
    renderCommercialTrendChart,
    renderBrandBars
  };
})(window.AuraEmployee);
