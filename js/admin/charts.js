/**
 * AURA MOTORS — INTERACTIVE SVG CHARTS (AIDRIVE PROPORTIONS + AURA PALETTE)
 */
window.AuraAdmin = window.AuraAdmin || {};

(function (ns) {
  const { esc, formatCompactRd, formatRd } = ns.utils;

  function renderDonutChart(segments, centerLabel, centerSub) {
    const list = (segments || []).filter((s) => Number(s.count) > 0);
    const total = list.reduce((acc, s) => acc + Number(s.count), 0);

    if (!total) {
      return `
        <div class="py-8 text-center text-xs font-mono-tech text-[var(--adm-text-muted)]">
          Sin registros suficientes para graficar.
        </div>
      `;
    }

    const r = 38;
    const c = 2 * Math.PI * r;
    let offset = 0;

    const arcs = list.map((seg) => {
      const pct = seg.count / total;
      const dash = pct * c;
      const arc = `
        <circle
          cx="52" cy="52" r="${r}"
          fill="transparent"
          stroke="${esc(seg.color)}"
          stroke-width="10"
          stroke-dasharray="${dash.toFixed(2)} ${(c - dash).toFixed(2)}"
          stroke-dashoffset="${(-offset).toFixed(2)}"
          stroke-linecap="butt"
        ></circle>
      `;
      offset += dash;
      return arc;
    }).join('');

    const legend = list.map((seg) => {
      const pct = Math.round((seg.count / total) * 100);
      return `
        <div class="flex items-center justify-between gap-2 text-[11px] min-w-0">
          <span class="flex items-center gap-1.5 text-[var(--adm-text-muted)] min-w-0">
            <span class="w-2 h-2 rounded-full flex-shrink-0" style="background:${esc(seg.color)}"></span>
            <span class="truncate">${esc(seg.label)}</span>
          </span>
          <span class="font-mono-tech font-semibold tabular-nums whitespace-nowrap flex-shrink-0 text-[var(--adm-text)]">
            ${seg.count} <span class="text-[10px] font-normal text-[var(--adm-text-dim)]">(${pct}%)</span>
          </span>
        </div>
      `;
    }).join('');

    return `
      <div class="flex flex-col sm:flex-row items-center gap-3.5 pt-1 w-full min-w-0 overflow-hidden">
        <div class="relative w-24 h-24 flex-shrink-0">
          <svg viewBox="0 0 104 104" class="w-full h-full -rotate-90">
            <circle cx="52" cy="52" r="${r}" fill="transparent" stroke="var(--adm-surface-3)" stroke-width="10"></circle>
            ${arcs}
          </svg>
          <div class="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-2">
            <span class="font-display font-bold text-xl leading-none tabular-nums">${esc(centerLabel ?? total)}</span>
            <span class="font-mono-tech text-[9px] uppercase text-[var(--adm-text-dim)] mt-0.5 truncate max-w-full">${esc(centerSub || 'Unidades')}</span>
          </div>
        </div>
        <div class="flex-1 min-w-0 w-full space-y-2">${legend}</div>
      </div>
    `;
  }

  function catmullRomPath(points) {
    if (!points.length) return '';
    if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i === 0 ? i : i - 1];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[i + 2 < points.length ? i + 2 : i + 1];
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  }

  function renderTimelineChart(containerEl, timeline) {
    const data = timeline || [];
    const hasValues = data.some((d) => d.salesAmount > 0 || d.inquiriesCount > 0);
    if (!data.length || !hasValues) {
      containerEl.innerHTML = `
        <div class="h-56 flex flex-col items-center justify-center text-center text-xs font-mono-tech text-[var(--adm-text-muted)]">
          <span>Sin movimientos comerciales registrados en el período.</span>
        </div>
      `;
      return;
    }

    const W = 560;
    const H = 220;
    const pad = { top: 18, right: 16, bottom: 28, left: 60 };
    const iw = W - pad.left - pad.right;
    const ih = H - pad.top - pad.bottom;

    const maxSales = Math.max(1000000, ...data.map((d) => Number(d.salesAmount) || 0));
    const maxInq = Math.max(4, ...data.map((d) => Number(d.inquiriesCount) || 0));

    const salesPts = data.map((d, i) => ({
      x: pad.left + (data.length === 1 ? iw / 2 : (i / (data.length - 1)) * iw),
      y: pad.top + ih - ((Number(d.salesAmount) || 0) / maxSales) * ih,
      raw: d
    }));

    const inqPts = data.map((d, i) => ({
      x: pad.left + (data.length === 1 ? iw / 2 : (i / (data.length - 1)) * iw),
      y: pad.top + ih - ((Number(d.inquiriesCount) || 0) / maxInq) * (ih * 0.72),
      raw: d
    }));

    const salesPath = catmullRomPath(salesPts);
    const inqPath = catmullRomPath(inqPts);
    const areaPath = `${salesPath} L ${salesPts[salesPts.length - 1].x.toFixed(1)} ${(pad.top + ih).toFixed(1)} L ${salesPts[0].x.toFixed(1)} ${(pad.top + ih).toFixed(1)} Z`;

    const gridLines = [0, 0.25, 0.5, 0.75, 1].map((t) => {
      const y = pad.top + ih * (1 - t);
      const val = formatCompactRd(maxSales * t).replace('RD$ ', '');
      return `
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="var(--adm-chart-grid)" stroke-width="1" />
        <text x="${pad.left - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end" fill="var(--adm-chart-axis)" font-size="9" font-family="JetBrains Mono, monospace">${val}</text>
      `;
    }).join('');

    const xLabels = salesPts.map((p) => `
      <text x="${p.x.toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="var(--adm-chart-axis)" font-size="9" font-family="JetBrains Mono, monospace">${esc(p.raw.label)}</text>
    `).join('');

    const hitNodes = salesPts.map((p, idx) => `
      <g class="chart-node cursor-pointer" data-idx="${idx}">
        <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="#DA291C" stroke="var(--adm-surface)" stroke-width="2"></circle>
        <circle cx="${inqPts[idx].x.toFixed(1)}" cy="${inqPts[idx].y.toFixed(1)}" r="3.5" fill="#FFC000" stroke="var(--adm-surface)" stroke-width="1.5"></circle>
        <rect x="${(p.x - 22).toFixed(1)}" y="${pad.top}" width="44" height="${ih}" fill="transparent"></rect>
      </g>
    `).join('');

    containerEl.innerHTML = `
      <div class="relative w-full min-w-0 overflow-hidden">
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-56 block">
          <defs>
            <linearGradient id="auraSalesGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#DA291C" stop-opacity="0.28"/>
              <stop offset="100%" stop-color="#DA291C" stop-opacity="0.0"/>
            </linearGradient>
          </defs>
          ${gridLines}
          ${xLabels}
          <path d="${areaPath}" fill="url(#auraSalesGrad)"></path>
          <path d="${inqPath}" fill="none" stroke="#FFC000" stroke-width="2" stroke-dasharray="4 3"></path>
          <path d="${salesPath}" fill="none" stroke="#DA291C" stroke-width="2.5"></path>
          ${hitNodes}
        </svg>
        <div class="timeline-tooltip hidden absolute top-2 right-2 px-3 py-2 rounded-lg admin-card-subtle text-[11px] font-mono-tech pointer-events-none z-10 shadow-lg"></div>
      </div>
    `;

    const tooltip = containerEl.querySelector('.timeline-tooltip');
    containerEl.querySelectorAll('.chart-node').forEach((node) => {
      node.addEventListener('mouseenter', () => {
        const idx = parseInt(node.getAttribute('data-idx'), 10);
        const item = data[idx];
        if (!item || !tooltip) return;
        tooltip.innerHTML = `
          <div class="font-bold text-[var(--adm-text)]">${esc(item.label)}</div>
          <div class="text-[#DA291C]">Ventas: ${formatRd(item.salesAmount)} (${item.salesCount})</div>
          <div class="text-[var(--adm-gold)]">Consultas: ${item.inquiriesCount}</div>
        `;
        tooltip.classList.remove('hidden');
      });
      node.addEventListener('mouseleave', () => tooltip && tooltip.classList.add('hidden'));
    });
  }

  function renderBarTrendChart(containerEl, items, mode = 'brand') {
    const list = (items || []).slice(0, 6);
    if (!list.length) {
      containerEl.innerHTML = `<div class="h-56 flex items-center justify-center text-xs font-mono-tech text-[var(--adm-text-muted)]">Sin datos para graficar.</div>`;
      return;
    }

    const values = list.map((x) => (mode === 'views' ? Number(x.views) || 0 : Number(x.count) || 0));
    const maxVal = Math.max(1, ...values);

    const W = 400;
    const H = 220;
    const pad = { top: 20, right: 12, bottom: 32, left: 32 };
    const iw = W - pad.left - pad.right;
    const ih = H - pad.top - pad.bottom;
    const slot = iw / list.length;
    const barW = Math.min(34, slot * 0.56);

    const grid = [0, 0.5, 1].map((t) => {
      const y = pad.top + ih * (1 - t);
      return `
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}" stroke="var(--adm-chart-grid)" stroke-width="1"></line>
        <text x="${pad.left - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" fill="var(--adm-chart-axis)" font-size="9" font-family="JetBrains Mono, monospace">${Math.round(maxVal * t)}</text>
      `;
    }).join('');

    const trendPts = [];
    const bars = list.map((item, i) => {
      const val = values[i];
      const barH = Math.max(6, (val / maxVal) * ih);
      const x = pad.left + i * slot + (slot - barW) / 2;
      const y = pad.top + ih - barH;
      const cx = x + barW / 2;
      trendPts.push({ x: cx, y });

      const rawLabel = mode === 'views' ? item.label : item.brand;
      const shortLabel = String(rawLabel || '').slice(0, 9);
      const isTop = i === 0;

      return `
        <g>
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="4"
            fill="${isTop ? '#DA291C' : 'var(--adm-surface-3)'}"
            stroke="${isTop ? '#DA291C' : 'var(--adm-border)'}" stroke-width="1"></rect>
          <text x="${cx.toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" fill="var(--adm-text-muted)" font-size="9" font-family="JetBrains Mono, monospace">${val}</text>
          <text x="${cx.toFixed(1)}" y="${H - 10}" text-anchor="middle" fill="var(--adm-chart-axis)" font-size="9" font-family="JetBrains Mono, monospace">${esc(shortLabel)}</text>
        </g>
      `;
    }).join('');

    const linePath = catmullRomPath(trendPts);
    const nodes = trendPts.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5" fill="#FFC000" stroke="var(--adm-surface)" stroke-width="1.5"></circle>`).join('');

    containerEl.innerHTML = `
      <div class="w-full min-w-0 overflow-hidden">
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-56 block">
          ${grid}
          ${bars}
          <path d="${linePath}" fill="none" stroke="#FFC000" stroke-width="2"></path>
          ${nodes}
        </svg>
      </div>
    `;
  }

  ns.charts = {
    renderDonutChart,
    renderTimelineChart,
    renderBarTrendChart
  };
})(window.AuraAdmin);
