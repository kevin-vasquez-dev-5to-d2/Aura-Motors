import express from 'express';
import { httpServerHandler } from 'cloudflare:node';

const probe = express();
probe.disable('x-powered-by');
probe.get('/__worker/health', (_req, res) => {
  res.set('Cache-Control', 'no-store').json({ ok: true, express: true, profile: 'workers-pilot' });
});
probe.listen(8080);
const expressHandler = httpServerHandler({ port: 8080 });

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
  fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === '/__worker/health') {
      return expressHandler.fetch(request, env, ctx);
    }

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return Response.json({ error: 'El backend de Aura Motors no está conectado a este piloto de Workers.' }, {
        status: 503,
        headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
      });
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
