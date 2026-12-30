const authHeader = 'x-aura-origin-token';
const publicHeader = 'x-aura-public-origin';
const clientHeader = 'x-aura-client-ip';
const verifiedHeader = 'x-aura-origin-verified';
const healthPath = '/api/_aura/origin-health';
const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);
const hopHeaders = [
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
  'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade'
];

function cleanHeaders(headers) {
  const nominated = (headers.get('connection') ?? '').split(',').map(header => header.trim()).filter(Boolean);
  for (const header of [...hopHeaders, ...nominated]) headers.delete(header);
  return headers;
}

function unavailable(reason) {
  console.warn('aura_origin_unavailable', reason);
  return Response.json({ error: 'El servicio de Aura Motors no está disponible en este momento.' }, {
    status: 503,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
  });
}

function configuredOrigin(env, visitor, privateService) {
  if (!/^[a-f0-9]{64}$/.test(env.AURA_WORKER_ORIGIN_TOKEN ?? '')) return null;
  if (privateService) return new URL('http://aura-origin.internal');
  try {
    const url = new URL(env.AURA_WORKER_ORIGIN_URL);
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash || url.host === visitor.host) return null;
    if (loopback.has(url.hostname)) {
      const local = env.AURA_WORKER_TEST_LOOPBACK === 'true' && loopback.has(visitor.hostname);
      return local && url.protocol === 'http:' ? url : null;
    }
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

function configuredRenderOrigin(env, visitor) {
  const raw = env.AURA_RENDER_ORIGIN_URL;
  if (!raw) return { enabled: false, url: null };
  try {
    const url = new URL(raw);
    if (
      url.protocol !== 'https:'
      || url.username
      || url.password
      || url.pathname !== '/'
      || url.search
      || url.hash
      || url.host === visitor.host
      || loopback.has(url.hostname)
    ) {
      return { enabled: true, url: null };
    }
    return { enabled: true, url };
  } catch {
    return { enabled: true, url: null };
  }
}

export async function forwardOrigin(request, env, visitor, { health = false } = {}) {
  if (env.AURA_WORKER_TEST_LOOPBACK !== 'true') {
    const renderConfig = configuredRenderOrigin(env, visitor);
    if (renderConfig.enabled) {
      if (!renderConfig.url) return unavailable('configuration');
      const target = new URL(renderConfig.url);
      target.pathname = health ? '/health' : visitor.pathname;
      target.search = health ? '' : visitor.search;

      const method = health ? 'GET' : request.method.toUpperCase();
      let headers;
      if (health) {
        headers = new Headers({ Accept: 'application/json' });
      } else {
        headers = cleanHeaders(new Headers(request.headers));
        for (const name of [authHeader, publicHeader, clientHeader, verifiedHeader, 'forwarded',
          'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'host',
          'cf-access-client-id', 'cf-access-client-secret', 'cf-access-jwt-assertion']) headers.delete(name);
        const clientIp = request.headers.get('cf-connecting-ip');
        if (clientIp) headers.set('x-forwarded-for', clientIp);
      }

      const hasBody = !health && !['GET', 'HEAD'].includes(method);
      const options = {
        method,
        headers,
        body: hasBody ? request.body : undefined,
        redirect: 'manual',
        cache: 'no-store',
        ...(hasBody ? { duplex: 'half' } : {})
      };

      let upstream;
      try {
        upstream = await fetch(target, options);
      } catch {
        return unavailable('connection');
      }

      if (health) {
        const payload = await upstream.json().catch(() => null);
        if (!upstream.ok || !payload?.ok) return unavailable('database');
        return Response.json(
          { ok: true, profile: 'render-origin', database: payload.database || 'connected' },
          { headers: { 'Cache-Control': 'no-store' } }
        );
      }

      const responseHeaders = cleanHeaders(new Headers(upstream.headers));
      for (const name of [authHeader, publicHeader, clientHeader, verifiedHeader]) responseHeaders.delete(name);
      if (/^\/api(?:\/|$)/i.test(visitor.pathname)) responseHeaders.set('Cache-Control', 'no-store');

      const location = responseHeaders.get('location');
      if (location) {
        try {
          const redirect = new URL(location, target);
          if (redirect.origin === target.origin) {
            const publicLocation = new URL(visitor.origin);
            publicLocation.pathname = redirect.pathname;
            publicLocation.search = redirect.search;
            publicLocation.hash = redirect.hash;
            responseHeaders.set('location', publicLocation.href);
          }
        } catch {
          responseHeaders.delete('location');
        }
      }
      return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: responseHeaders });
    }
  }

  const privateService = env.AURA_WORKER_TEST_LOOPBACK === 'true' ? null : env.AURA_ORIGIN;
  const target = configuredOrigin(env, visitor, privateService);
  if (!target) return unavailable('configuration');

  // shortcut: Quick Tunnels cannot forward SSE, so use the existing polling until a named HTTPS origin is available.
  const pollingTransport = request.method === 'GET' && target.hostname.endsWith('.trycloudflare.com')
    && /^\/api\/(?:admin|empleado)\/notifications\/stream\/?$/i.test(visitor.pathname);
  target.pathname = health ? healthPath : pollingTransport ? visitor.pathname.replace(/\/stream\/?$/i, '') : visitor.pathname;
  target.search = health ? '' : visitor.search;
  const headers = health ? new Headers() : cleanHeaders(new Headers(request.headers));
  for (const name of [authHeader, publicHeader, clientHeader, verifiedHeader, 'forwarded',
    'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'host',
    'cf-access-client-id', 'cf-access-client-secret', 'cf-access-jwt-assertion']) headers.delete(name);
  headers.set(authHeader, env.AURA_WORKER_ORIGIN_TOKEN);
  headers.set(publicHeader, visitor.origin);
  const clientIp = request.headers.get('cf-connecting-ip');
  if (clientIp) headers.set(clientHeader, clientIp);

  let upstream;
  try {
    const options = {
      method: health ? 'GET' : request.method,
      headers,
      body: health ? null : request.body,
      redirect: 'manual',
      cache: 'no-store',
      duplex: 'half'
    };
    upstream = await (privateService ? privateService.fetch(target, options) : fetch(target, options));
  } catch {
    return unavailable('connection');
  }
  if (upstream.headers.get(verifiedHeader) !== '1') {
    await upstream.body?.cancel().catch(() => {});
    return unavailable('unverified-response');
  }
  if (health) {
    await upstream.body?.cancel().catch(() => {});
    if (!upstream.ok) return unavailable('database');
    return Response.json({ ok: true, profile: 'workers-origin' }, { headers: { 'Cache-Control': 'no-store' } });
  }

  if (pollingTransport && upstream.ok) {
    await upstream.body?.cancel().catch(() => {});
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  }

  const responseHeaders = cleanHeaders(new Headers(upstream.headers));
  for (const name of [authHeader, publicHeader, clientHeader, verifiedHeader]) responseHeaders.delete(name);
  if (/^\/api(?:\/|$)/i.test(visitor.pathname)) responseHeaders.set('Cache-Control', 'no-store');

  const location = responseHeaders.get('location');
  if (location) {
    try {
      const redirect = new URL(location, target);
      if (redirect.origin === target.origin) {
        const publicLocation = new URL(visitor.origin);
        publicLocation.pathname = redirect.pathname;
        publicLocation.search = redirect.search;
        publicLocation.hash = redirect.hash;
        responseHeaders.set('location', publicLocation.href);
      }
    } catch {
      responseHeaders.delete('location');
    }
  }
  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: responseHeaders });
}

export { healthPath };
