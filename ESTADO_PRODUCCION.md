# Estado del enlace público

## Cloudflare Worker actualizado (2026-12-30)

El Worker público **`aura-motors`** quedó actualizado y recibiendo el **100 % del tráfico**, conectado directamente por HTTPS al backend de Render Free (ya no depende del túnel VPC de la PC local):
- **URL pública del sitio:** `https://aura-motors.kevinazaeldelacruzvasquez34.workers.dev`
- **Versión activa:** `2684d4e8-aa47-41c3-bf06-829e6593ca0e` (Deployment `8dc68c66-9824-4881-9e4d-ecfd2609c74d`, 100 %).
- **Assets estáticos:** 128 recursos publicados (20 nuevos/actualizados, incluyendo el rediseño de `pages/nosotros.html`, la corrección de selectores en `css/pages/home.css` y `js/api-config.js`).
- **Enrutamiento del Worker:** `/api/*`, `/uploads/vehicles/*` y `/__worker/health` (mapeado a `/health`) se reenvían por HTTPS hacia `AURA_RENDER_ORIGIN_URL` (`https://aura-motors-c5az.onrender.com`) vía `workers/origin.mjs`.
- **Sesiones first-party:** En `*.workers.dev`, `js/api-config.js` usa mismo origen (`''`), de modo que las cookies `aura_sid` operan como **first-party** (compatibles con Safari/iOS y sin preflights CORS). En hosts estáticos como `*.pages.dev`, mantiene `PRODUCTION_API_BASE_URL = https://aura-motors-c5az.onrender.com`.
- **Verificación en vivo:** `GET /`, `/css/pages/home.css`, `/js/api-config.js`, `/pages/nosotros.html`, `/__worker/health` (`{"ok":true,"profile":"render-origin","database":"connected"}`), `/api/public/vehicles` (`13`), `/api/public/ateliers` (`2`), `/api/configurador/modelos` (`13`), `/api/auth/me` (`authenticated:false`), `/api/admin/dashboard` (`401`), CSRF (`401` origen válido / `403` origen no autorizado) y ciclo de cookie first-party (`register -> me -> logout`, `201 -> 200 -> 200` con usuario QA controlado `qa.worker.1798645190701@auramotors.test`).
- **Observability:** `observability.enabled: true` habilitado en el Worker.

## Backend activo en Render Free (2026-12-30)

El backend Node.js/Express de Aura Motors quedó desplegado y verificado en **Render Free**:
- **URL pública del backend:** `https://aura-motors-c5az.onrender.com`
- **Health checks:** `https://aura-motors-c5az.onrender.com/health` y `/api/health` (`HTTP 200`, `"database":"connected"`)
- **Base de datos:** Supabase PostgreSQL `17.12` vía Supavisor pooler IPv4 (`aws-2-us-east-1.pooler.supabase.com:6543`, rol `aura_app`, `PGSSLMODE=verify-full`, `PGSSLROOTCERT_PEM`).
- **Rama desplegada:** `antigravity/continuidad-20261226` (con **Build Command** `npm ci` y **Start Command** `npm start`).
- **Frontend:** `js/api-config.js` apunta en producción a `https://aura-motors-c5az.onrender.com` (y mantiene mismo origen en desarrollo local). CORS/CSRF autorizan `https://aura-motors.kevinazaeldelacruzvasquez34.workers.dev`. Ver detalles y limitaciones de Render Free en [`docs/DESPLIEGUE_RENDER_FREE.md`](docs/DESPLIEGUE_RENDER_FREE.md).

---

## Histórico — Túnel local previo (2026-12-10)

El 10 de diciembre de 2026, Cloudflare confirmó que la versión `678b794a-b6ea-4c8d-b936-ecb388146a46` recibe el 100 % del tráfico. La página de inicio, el catálogo y la consulta de sesión respondieron HTTP 200 mediante el túnel de la PC. [Activación en Cloudflare](docs/IMPLEMENTACION_FINAL/15_MANUAL_ACTUALIZACION_PRODUCCION.md)

Con Proton VPN activo en el mismo Wi-Fi, Express conectó con Supabase por el pooler IPv4 de transacciones en `6543` con el rol `aura_app` y TLS verificado. El arranque comprueba el `search_path` del rol porque el pooler puede cambiar la conexión física. La opción de sesión en `5432` sigue disponible y agotó su tiempo de conexión desde esta red.

El túnel `aura-motors-pc` estableció cuatro conexiones QUIC. Workers VPC dirige las peticiones de `AURA_ORIGIN` al servicio privado `aura-motors-express` en `127.0.0.1:3001`. Express conserva su comprobación del token de origen. [Cloudflare Workers VPC](https://developers.cloudflare.com/workers-vpc/configuration/vpc-services/)

Wrangler con el servicio VPC remoto comprobó HTTP 200 en Inicio, salud, catálogo y sesión anónima. El catálogo devolvió 13 vehículos de Supabase. Las rutas de administrador sin sesión devolvieron 401 y el endpoint interno del origen devolvió 404 a través del Worker. El ensayo aislado pasó 35 comprobaciones HTTP, incluido el registro inmediato. Playwright probó Chrome a 390 y 1366 px y DevTools abrió el formulario de acceso a 390 px usando el nuevo origen. Las URL públicas de previsualización quedaron deshabilitadas.
