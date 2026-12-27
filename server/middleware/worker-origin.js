import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);

export function configureWorkerOrigin(app) {
  const publicUrl = new URL(process.env.APP_URL);
  const token = process.env.AURA_WORKER_ORIGIN_TOKEN ?? '';
  const test = process.env.NODE_ENV === 'test' && loopback.has(publicUrl.hostname) && publicUrl.protocol === 'http:';
  const production = process.env.NODE_ENV === 'production' && publicUrl.protocol === 'https:' && !loopback.has(publicUrl.hostname);
  if ((!test && !production) || publicUrl.href !== publicUrl.origin + '/' || publicUrl.username || publicUrl.password
      || !/^[a-f0-9]{64}$/.test(token)
      || !['127.0.0.1', '::1'].includes(process.env.HOST || '127.0.0.1')
      || process.env.AURA_TUNNEL === 'true') {
    throw new Error('El origen Workers requiere APP_URL canónica, un token válido y escucha en loopback.');
  }

  const expected = Buffer.from(token, 'hex');
  app.set('trust proxy', 'loopback');
  app.use((req, res, next) => {
    const header = req.get('x-aura-origin-token') ?? '';
    if (!/^[a-f0-9]{64}$/.test(header)
        || !timingSafeEqual(Buffer.from(header, 'hex'), expected)
        || req.get('x-aura-public-origin') !== publicUrl.origin) {
      return res.status(403).set('Cache-Control', 'no-store').json({ error: 'Acceso denegado.' });
    }

    const client = req.get('x-aura-client-ip');
    req.headers['x-forwarded-for'] = isIP(client || '') ? client : req.socket.remoteAddress;
    req.headers['x-forwarded-host'] = publicUrl.host;
    req.headers['x-forwarded-proto'] = publicUrl.protocol.slice(0, -1);
    for (const name of ['x-aura-origin-token', 'x-aura-public-origin', 'x-aura-client-ip', 'x-aura-origin-verified']) {
      delete req.headers[name];
    }
    res.set('X-Aura-Origin-Verified', '1');
    next();
  });
}
