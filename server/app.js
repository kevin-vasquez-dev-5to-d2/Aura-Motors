import express from 'express';
import path from 'path';
import { accessSync, constants } from 'node:fs';
import { configureWorkerOrigin } from './middleware/worker-origin.js';
import { DATA_ROOT } from './services/uploads.js';
import { getDbPool } from './db.js';
import { fileURLToPath } from 'url';
import { createPostgresRouter } from './postgres/router.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.join(__dirname, '..');

export function createApp(api = createPostgresRouter()) {
  const app = express();
  app.disable('x-powered-by');

  const workerOrigin = process.env.AURA_WORKER_ORIGIN === 'true';
  if (workerOrigin) {
    if (process.env.NODE_ENV === 'production') {
      if (!path.isAbsolute(process.env.AURA_DATA_DIR || '')) {
        throw new Error('Configura un AURA_DATA_DIR persistente y absoluto para el origen Workers.');
      }
      accessSync(DATA_ROOT, constants.R_OK | constants.W_OK);
    }
    configureWorkerOrigin(app);
  }

  if (process.env.AURA_TUNNEL === 'true') {
    const origin = new URL(process.env.APP_URL);
    if (origin.protocol !== 'https:' || !['127.0.0.1', '::1'].includes(process.env.HOST || '127.0.0.1')) {
      throw new Error('El túnel requiere APP_URL HTTPS y que Express escuche en loopback.');
    }
    app.set('trust proxy', 'loopback');
    app.use((req, res, next) => {
      if (req.get('host') !== origin.host || !req.secure) return res.sendStatus(421);
      next();
    });
  }

  // Cabeceras de seguridad base para Portal, Employee Workspace, Mi Aura y Admin
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.path.startsWith('/api')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  // Límites JSON diferenciados: 15 MiB para rutas de carga de imágenes/tasaciones, 2 MiB general
  const uploadJsonParser = express.json({ limit: '15mb' });
  const defaultJsonParser = express.json({ limit: '2mb' });

  app.use(
    [
      '/api/admin/upload-image',
      '/api/admin/vehicles',
      '/api/mi-aura/trade-in',
      '/api/tasaciones',
      /^\/api\/atencion\/clientes\/[^/]+\/documentos$/,
      '/api/empleado/pruebas-manejo',
      '/api/mi-aura/conversaciones'
    ],
    uploadJsonParser
  );
  app.use(defaultJsonParser);

  // Bloquear acceso directo HTTP a rutas internas, código fuente, SQL, pruebas, uploads privados y secretos
  app.use((req, res, next) => {
    const reqPath = req.path.toLowerCase();
    const blockedPrefixes = [
      '/server/',
      '/database/',
      '/scripts/',
      '/tests/',
      '/private_uploads/',
      '/docs/',
      '/design/',
      '/references/',
      '/public/assets/aistudio/',
      '/assets/aistudio/',
      '/node_modules/',
      '/.git',
      '/.env'
    ];
    const blockedExact = [
      '/server',
      '/server.js',
      '/package.json',
      '/package-lock.json',
      '/bun.lock',
      '/metadata.json',
      '/readme.md',
      '/design.md',
      '/.env',
      '/.env.example'
    ];
    if (blockedPrefixes.some((p) => reqPath.startsWith(p)) || blockedExact.includes(reqPath)) {
      return res.status(404).send('Not found');
    }
    next();
  });

  if (workerOrigin) {
    app.get('/api/_aura/origin-health', async (_req, res) => {
      try {
        await getDbPool().query('SELECT 1');
        res.json({ ok: true });
      } catch (error) {
        console.warn('Aura PostgreSQL no disponible:', error.code || error.name);
        res.status(503).json({ error: 'Base de datos no disponible.' });
      }
    });
  }

  // Rutas API reales (Auth RBAC, Inventario, Mi Aura, Aura Studio, Enterprise, CRM, Auditoría)
  app.use('/api', api);

  // Archivos públicos subidos desde el panel administrativo (nunca private_uploads)
  app.use('/uploads', express.static(path.join(DATA_ROOT, 'uploads'), { index: false, dotfiles: 'deny' }));
  app.use('/assets/vendor/leaflet', express.static(path.join(ROOT_DIR, 'node_modules', 'leaflet', 'dist'), { index: false }));

  // Servir archivos estáticos públicos (HTML, CSS, JS, imágenes, videos)
  for (const dir of ['assets', 'css', 'js', 'pages', 'src/assets', 'public/assets']) {
    app.use('/' + dir, express.static(path.join(ROOT_DIR, dir), { index: false, dotfiles: 'deny' }));
  }

  app.get(['/', '/index.html'], (req, res) => {
    res.sendFile(path.join(ROOT_DIR, 'index.html'));
  });

  for (const [canonical, aliases] of [
    ['/admin.html', ['/admin', '/pages/admin.html']],
    ['/empleado.html', ['/empleado', '/pages/empleado.html']],
    ['/mi-aura.html', ['/mi-aura', '/pages/mi-aura.html']],
    ['/pages/studio.html', ['/studio', '/configurador']],
    ['/verificar.html', ['/verificar']],
    ['/recuperar.html', ['/recuperar']],
    ['/pages/restablecer.html', ['/restablecer', '/restablecer.html', '/restablecer-contrasena']]
  ]) {
    app.get(aliases, (req, res) => res.redirect(canonical + req.originalUrl.slice(req.path.length)));
  }

  app.get('/admin.html', (req, res) => {
    res.sendFile(path.join(ROOT_DIR, 'admin.html'));
  });

  app.get('/empleado.html', (req, res) => {
    res.sendFile(path.join(ROOT_DIR, 'empleado.html'));
  });

  app.get('/mi-aura.html', (req, res) => {
    res.sendFile(path.join(ROOT_DIR, 'mi-aura.html'));
  });

  app.get('/verificar.html', (req, res) => {
    res.sendFile(path.join(ROOT_DIR, 'verificar.html'));
  });

  app.get('/recuperar.html', (req, res) => {
    res.sendFile(path.join(ROOT_DIR, 'recuperar.html'));
  });

  app.get('/descargar-base-datos', (req, res) => {
    const filePath = path.join(ROOT_DIR, 'docs', 'aura_motors_base_de_datos_3fn.md');
    res.download(filePath, 'aura_motors_base_de_datos_3fn.md');
  });

  // Middleware unificado de errores JSON (incluyendo payloads 413 > 15MB o JSON malformado)
  app.use((err, req, res, next) => {
    if (!err) return next();
    if (err.type === 'entity.too.large' || err.status === 413) {
      return res.status(413).json({
        error: 'El archivo o carga útil supera el límite máximo permitido por el servidor (15 MB).'
      });
    }
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res.status(400).json({ error: 'Formato JSON inválido en la solicitud.' });
    }
    const status = err.status || ({ '23505':409, '23P01':409, '23503':400, '23514':400, '23502':400, '22P02':400, '22001':400, '22003':400, P0001:400 })[err.code] || 500;
    if (status >= 500) console.error('Error de servidor:', req.method, req.path, err.code || err.name);
    const message = err.status < 500 || err.code === 'P0001' ? err.message
      : status === 409 ? 'El registro ya existe o entra en conflicto con otro.'
      : status === 400 ? 'Datos inválidos o relacionados con otros registros.' : 'Error interno del servidor.';
    return res.status(status).json({ error: message });
  });

  return app;
}
