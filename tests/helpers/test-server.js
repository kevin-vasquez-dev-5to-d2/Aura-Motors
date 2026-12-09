import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createApp } from '../../server/app.js';
import { createApiRouter } from '../../server/routes.js';
import { resetDbCache, loadDb } from '../../server/store.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, '..', '..');
const DB_PATH = path.join(ROOT, 'server', 'data', 'aura_db.json');
const UPLOADS_DIR = path.join(ROOT, 'uploads', 'vehicles');
const PRIVATE_UPLOADS_DIR = path.join(ROOT, 'private_uploads');

function listFilesRecursive(dir, out = new Set()) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listFilesRecursive(full, out);
    else out.add(full);
  }
  return out;
}

export class TestHttpClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
    this.bearerToken = null;
  }

  _updateCookies(setCookieHeaders = []) {
    const arr = Array.isArray(setCookieHeaders) ? setCookieHeaders : [setCookieHeaders];
    for (const raw of arr) {
      if (!raw) continue;
      const [pair] = String(raw).split(';');
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      const val = pair.slice(eq + 1).trim();
      if (!val || /Max-Age=0/i.test(raw)) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, val);
      }
    }
  }

  async request(method, reqPath, { body, headers = {}, includeOrigin = true } = {}) {
    const finalHeaders = { ...headers };
    if (includeOrigin && !('Origin' in finalHeaders) && !('origin' in finalHeaders)) {
      finalHeaders.Origin = this.baseUrl;
    }
    if (this.cookies.size > 0 && !finalHeaders.Cookie) {
      finalHeaders.Cookie = Array.from(this.cookies.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join('; ');
    }
    let payload = undefined;
    if (body !== undefined) {
      if (typeof body === 'string') {
        payload = body;
      } else {
        payload = JSON.stringify(body);
        if (!finalHeaders['Content-Type']) finalHeaders['Content-Type'] = 'application/json';
      }
    }

    const res = await fetch(`${this.baseUrl}${reqPath}`, {
      method,
      headers: finalHeaders,
      body: payload,
      redirect: 'manual'
    });

    const getSetCookie = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
    this._updateCookies(getSetCookie);

    const ct = res.headers.get('content-type') || '';
    const text = await res.text();
    let json = null;
    if (ct.includes('application/json') || (text.startsWith('{') || text.startsWith('['))) {
      try { json = JSON.parse(text); } catch {}
    }
    return { status: res.status, headers: res.headers, text, json };
  }

  get(p, opts) { return this.request('GET', p, opts); }
  post(p, body, opts = {}) { return this.request('POST', p, { ...opts, body }); }
  put(p, body, opts = {}) { return this.request('PUT', p, { ...opts, body }); }
  patch(p, body, opts = {}) { return this.request('PATCH', p, { ...opts, body }); }
  delete(p, body, opts = {}) { return this.request('DELETE', p, { ...opts, body }); }
}

export async function startTestServer() {
  const dbExisted = fs.existsSync(DB_PATH);
  const originalDbRaw = dbExisted ? fs.readFileSync(DB_PATH, 'utf8') : null;
  const beforeUploads = listFilesRecursive(UPLOADS_DIR);
  const beforePrivate = listFilesRecursive(PRIVATE_UPLOADS_DIR);

  resetDbCache();
  loadDb();

  const app = createApp(createApiRouter());
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    server,
    newClient: () => new TestHttpClient(baseUrl),
    async seedRoles() {
      const admin = new TestHttpClient(baseUrl);
      const boot = await admin.post('/api/auth/bootstrap-admin', {
        name: 'Director General Test',
        email: 'admin.test@auramotors.do',
        password: 'AuraTest!2026Admin'
      });
      if (boot.status !== 201) {
        throw new Error(`Bootstrap admin failed (${boot.status}): ${boot.text}`);
      }

      const advisorCreate = await admin.post('/api/admin/users', {
        name: 'Asesor Concierge Test',
        email: 'asesor.test@auramotors.do',
        role: 'ASESOR_CONCIERGE',
        password: 'AuraTest!2026Asesor'
      });
      if (advisorCreate.status !== 201) {
        throw new Error(`Create advisor failed (${advisorCreate.status}): ${advisorCreate.text}`);
      }

      const advisor = new TestHttpClient(baseUrl);
      const advLogin = await advisor.post('/api/auth/login', {
        email: 'asesor.test@auramotors.do',
        password: 'AuraTest!2026Asesor'
      });
      if (advLogin.status !== 200) {
        throw new Error(`Advisor login failed (${advLogin.status}): ${advLogin.text}`);
      }

      const client = new TestHttpClient(baseUrl);
      const cliReg = await client.post('/api/auth/register', {
        name: 'Cliente VIP Test',
        email: 'cliente.test@auramotors.do',
        phone: '+1 (809) 555-7700',
        password: 'AuraTest!2026Cliente'
      });
      if (cliReg.status !== 201) {
        throw new Error(`Client register failed (${cliReg.status}): ${cliReg.text}`);
      }

      return {
        admin,
        adminUser: boot.json.user,
        advisor,
        advisorUser: advLogin.json.user,
        client,
        clientUser: cliReg.json.user
      };
    },
    async cleanup() {
      await new Promise((resolve) => server.close(resolve));
      // Allow any in-flight saveDb rename to finish before restoring snapshot
      await new Promise((r) => setTimeout(r, 40));
      if (dbExisted && originalDbRaw !== null) {
        fs.writeFileSync(DB_PATH, originalDbRaw, 'utf8');
      } else if (!dbExisted && fs.existsSync(DB_PATH)) {
        fs.unlinkSync(DB_PATH);
      }
      resetDbCache();

      for (const f of listFilesRecursive(UPLOADS_DIR)) {
        if (!beforeUploads.has(f) && fs.existsSync(f)) {
          fs.unlinkSync(f);
        }
      }
      for (const f of listFilesRecursive(PRIVATE_UPLOADS_DIR)) {
        if (!beforePrivate.has(f) && fs.existsSync(f)) {
          fs.unlinkSync(f);
        }
      }
    }
  };
}
