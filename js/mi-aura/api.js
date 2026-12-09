/**
 * MI AURA — CLIENTE API COMPARTIDO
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
    return `RD$ ${Math.round(Number(num) || 0).toLocaleString('en-US')}`;
  }

  function formatDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('es-DO', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('es-DO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function showToast(msg, ok = true) {
    const el = document.getElementById('miaura-toast');
    if (!el) return;
    el.className = ok
      ? 'fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl border border-[#28CD41]/50 bg-[#111115] text-[#28CD41] text-xs font-mono-tech shadow-2xl'
      : 'fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl border border-[#DA291C]/50 bg-[#111115] text-[#DA291C] text-xs font-mono-tech shadow-2xl';
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.add('hidden'), 3600);
  }

  async function apiFetch(url, options = {}) {
    const headers = window.AuraAuth?.getAuthHeaders
      ? window.AuraAuth.getAuthHeaders({ 'Content-Type': 'application/json', ...(options.headers || {}) })
      : { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', ...(options.headers || {}) };

    const res = await fetch(url, {
      credentials: 'same-origin',
      ...options,
      headers
    });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    if (!res.ok) {
      throw new Error(data.error || `Error HTTP ${res.status}`);
    }
    return data;
  }

  window.MiAuraAPI = {
    esc,
    formatRd,
    formatDate,
    formatDateTime,
    showToast,
    apiFetch,
    modules: {}
  };
})();
