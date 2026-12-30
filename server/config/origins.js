/**
 * AURA MOTORS — CONFIGURACIÓN CENTRALIZADA DE ORÍGENES Y CORS
 * Permite separar el entorno local (same-origin) del despliegue cruzado
 * Cloudflare Pages (frontend) <-> Render Free (backend).
 */

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function parseOrigin(raw) {
  const value = String(raw ?? '').trim();
  if (!value || value === '*') return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function addWithLoopbackAlias(origins, rawUrl) {
  const parsed = parseOrigin(rawUrl);
  if (!parsed) return;
  origins.add(parsed);
  if (process.env.NODE_ENV === 'production') return;

  try {
    const url = new URL(parsed);
    if (url.hostname === 'localhost') {
      origins.add(`${url.protocol}//127.0.0.1${url.port ? `:${url.port}` : ''}`);
    } else if (url.hostname === '127.0.0.1') {
      origins.add(`${url.protocol}//localhost${url.port ? `:${url.port}` : ''}`);
    }
  } catch {
    // Ignorar alias si la URL no puede analizarse
  }
}

export function getAllowedOrigins() {
  const allowed = new Set();
  const appUrl = process.env.APP_URL || 'http://localhost:3000';
  addWithLoopbackAlias(allowed, appUrl);

  for (const extra of [process.env.BACKEND_PUBLIC_URL, process.env.RENDER_EXTERNAL_URL]) {
    const parsed = parseOrigin(extra);
    if (parsed) allowed.add(parsed);
  }

  const corsList = String(process.env.CORS_ORIGINS || '').split(',');
  for (const entry of corsList) {
    const parsed = parseOrigin(entry);
    if (parsed) allowed.add(parsed);
  }

  return allowed;
}

export function hasCrossOriginFrontend() {
  const corsEntries = String(process.env.CORS_ORIGINS || '')
    .split(',')
    .map(parseOrigin)
    .filter(Boolean);
  if (!corsEntries.length) return false;

  const backendOrigins = new Set(
    [process.env.BACKEND_PUBLIC_URL, process.env.RENDER_EXTERNAL_URL]
      .map(parseOrigin)
      .filter(Boolean)
  );

  const isCloud = process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';
  return corsEntries.some((origin) => {
    try {
      const url = new URL(origin);
      if (url.protocol !== 'https:') return false;
      if (backendOrigins.size > 0) return !backendOrigins.has(origin);
      return isCloud && !LOOPBACK_HOSTS.has(url.hostname);
    } catch {
      return false;
    }
  });
}

export function isOriginAllowed(origin) {
  const parsed = parseOrigin(origin);
  if (!parsed) return false;
  return getAllowedOrigins().has(parsed);
}
