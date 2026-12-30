/**
 * AURA MOTORS — CONFIGURACIÓN CENTRALIZADA DE API (LOCAL / CLOUDFLARE PAGES -> RENDER FREE)
 * En desarrollo local (localhost / 127.0.0.1 / [::1]) siempre usa mismo origen ('').
 * En producción (Cloudflare Pages), establecer PRODUCTION_API_BASE_URL con la URL real
 * HTTPS del backend en Render (sin barra final), o definir:
 *   <meta name="aura-api-base" content="https://tu-backend.onrender.com">
 *   o window.__AURA_API_BASE__ = 'https://tu-backend.onrender.com';
 */
(function () {
  const PRODUCTION_API_BASE_URL = 'https://aura-motors-c5az.onrender.com';
  const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

  function normalizeOrigin(raw) {
    const value = String(raw || '').trim();
    if (!value) return '';
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      return parsed.origin;
    } catch {
      return '';
    }
  }

  function detectApiBaseUrl() {
    if (LOOPBACK_HOSTS.has(window.location.hostname)) {
      return '';
    }
    const meta = document.querySelector('meta[name="aura-api-base"]');
    const explicit = window.__AURA_API_BASE__ || (meta ? meta.getAttribute('content') : '');
    if (explicit) {
      return normalizeOrigin(explicit);
    }
    if (window.location.hostname.endsWith('.workers.dev')) {
      return '';
    }
    return normalizeOrigin(PRODUCTION_API_BASE_URL);
  }

  const apiBaseUrl = detectApiBaseUrl();
  const isCrossOrigin = Boolean(apiBaseUrl && apiBaseUrl !== window.location.origin);

  function shouldRewritePath(value) {
    if (typeof value !== 'string') return false;
    return /^\/(?:api|uploads)(?:\/|$|\?)/.test(value);
  }

  function resolveUrl(input) {
    if (!isCrossOrigin || !shouldRewritePath(input)) return input;
    return apiBaseUrl + input;
  }

  window.AuraConfig = {
    apiBaseUrl,
    isCrossOrigin,
    resolveUrl
  };

  if (!isCrossOrigin) return;

  // Reescribir solicitudes relativas /api y /uploads enviando cookies cruzadas (SameSite=None; Secure)
  const nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    if (typeof input === 'string' && shouldRewritePath(input)) {
      const nextInit = { ...(init || {}) };
      if (!nextInit.credentials || nextInit.credentials === 'same-origin') {
        nextInit.credentials = 'include';
      }
      return nativeFetch(resolveUrl(input), nextInit);
    }
    if (input instanceof Request) {
      try {
        const parsed = new URL(input.url);
        if (parsed.origin === window.location.origin && shouldRewritePath(parsed.pathname + parsed.search)) {
          const nextUrl = apiBaseUrl + parsed.pathname + parsed.search;
          const nextCredentials = !input.credentials || input.credentials === 'same-origin' ? 'include' : input.credentials;
          const nextReq = new Request(nextUrl, input);
          return nativeFetch(new Request(nextReq, { credentials: nextCredentials }), init);
        }
      } catch {
        // Dejar la solicitud intacta si no es una URL estándar
      }
    }
    return nativeFetch(input, init);
  };

  // Reescribir EventSource (notificaciones SSE) hacia el backend en Render con credenciales
  if (typeof window.EventSource === 'function') {
    const NativeEventSource = window.EventSource;
    window.EventSource = function (url, config) {
      if (typeof url === 'string' && shouldRewritePath(url)) {
        return new NativeEventSource(resolveUrl(url), { ...(config || {}), withCredentials: true });
      }
      return new NativeEventSource(url, config);
    };
    window.EventSource.prototype = NativeEventSource.prototype;
    window.EventSource.CONNECTING = NativeEventSource.CONNECTING;
    window.EventSource.OPEN = NativeEventSource.OPEN;
    window.EventSource.CLOSED = NativeEventSource.CLOSED;
  }

  // Reescribir imágenes servidas desde /uploads/... hacia el origen del backend
  function rewriteUploadImages(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    const images = root.querySelectorAll('img[src^="/uploads/"]');
    images.forEach((img) => {
      const rawSrc = img.getAttribute('src');
      if (rawSrc && shouldRewritePath(rawSrc)) {
        img.setAttribute('src', resolveUrl(rawSrc));
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => rewriteUploadImages(document));
  } else {
    rewriteUploadImages(document);
  }

  if (typeof MutationObserver === 'function') {
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.type === 'attributes' && mutation.target.tagName === 'IMG') {
          const rawSrc = mutation.target.getAttribute('src');
          if (rawSrc && shouldRewritePath(rawSrc)) {
            mutation.target.setAttribute('src', resolveUrl(rawSrc));
          }
        }
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType !== 1) return;
          if (node.tagName === 'IMG') {
            const rawSrc = node.getAttribute('src');
            if (rawSrc && shouldRewritePath(rawSrc)) {
              node.setAttribute('src', resolveUrl(rawSrc));
            }
          } else {
            rewriteUploadImages(node);
          }
        });
      });
    });
    const startObserve = () => {
      if (document.documentElement) {
        observer.observe(document.documentElement, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['src']
        });
      }
    };
    startObserve();
  }
})();
