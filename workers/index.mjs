import { forwardOrigin, healthPath } from './origin.mjs';

const aliases = new Map([
  ['/admin', '/admin.html'],
  ['/pages/admin.html', '/admin.html'],
  ['/empleado', '/empleado.html'],
  ['/pages/empleado.html', '/empleado.html'],
  ['/mi-aura', '/mi-aura.html'],
  ['/pages/mi-aura.html', '/mi-aura.html'],
  ['/studio', '/pages/studio.html'],
  ['/configurador', '/pages/studio.html'],
  ['/verificar', '/verificar.html'],
  ['/recuperar', '/recuperar.html'],
  ['/restablecer', '/pages/restablecer.html'],
  ['/restablecer.html', '/pages/restablecer.html'],
  ['/restablecer-contrasena', '/pages/restablecer.html']
]);

export default {
  fetch(request, env) {
    const url = new URL(request.url);

    const pathname = url.pathname.toLowerCase();
    if (pathname === '/__worker/health') {
      if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
      return forwardOrigin(request, env, url, { health: true });
    }
    if (pathname === healthPath || pathname.startsWith(healthPath + '/')) return new Response(null, { status: 404 });
    if (/^\/(?:api|uploads\/vehicles)(?:\/|$)/.test(pathname)) {
      return forwardOrigin(request, env, url);
    }

    const alias = aliases.get(url.pathname.toLowerCase().replace(/\/$/, ''));
    if (alias) {
      url.pathname = alias;
      return Response.redirect(url, 302);
    }

    if (url.pathname === '/') {
      url.pathname = '/index.html';
      return env.ASSETS.fetch(new Request(url, request));
    }

    return env.ASSETS.fetch(request);
  }
};
