# Despliegue del Backend en Render Free (Cloudflare Pages + Supabase)

> **Estado actual:** Backend desplegado y verificado en **`https://aura-motors-c5az.onrender.com`** (Render Free, rama `antigravity/continuidad-20261226`, Supabase PostgreSQL `17.12` vía Supavisor pooler `6543` con `PGSSLMODE=verify-full` y `PGSSLROOTCERT_PEM`). Frontend y proxy first-party activos en el Cloudflare Worker **`https://aura-motors.kevinazaeldelacruzvasquez34.workers.dev`** (`AURA_RENDER_ORIGIN_URL`, versión `2684d4e8-aa47-41c3-bf06-829e6593ca0e`).

---

## 1. Arquitectura objetivo

```text
Navegador (HTTPS)
   │
   ├──► Cloudflare Pages  (Frontend estático: HTML, CSS, JS, assets)
   │        └─ js/api-config.js reescribe /api/* y /uploads/* hacia Render
   │
   └──► Render Free Web Service  (Backend Node.js/Express: server.js)
            ├─ CORS estricto + CSRF cross-site controlado (server/config/origins.js)
            ├─ Cookies de sesión HttpOnly (SameSite=None; Secure en cross-origin)
            ├─ Health check público: GET /health y GET /api/health
            └─ Conexión TLS verify-full hacia Supabase PostgreSQL Free (Supavisor)
```

- **No se migra ni reconstruye la base de datos.** Se reutiliza la instancia actual de **Supabase PostgreSQL Free**.
- **No se altera el modo local (`npm start` / `http://localhost:3000`)** ni el modo opcional **Cloudflare Workers + Origen Express**.

---

## 2. Configuración de Render Free (`render.yaml`)

Archivo Blueprint en la raíz del repositorio: [`render.yaml`](../render.yaml).

| Parámetro | Valor |
|---|---|
| Tipo de servicio | Web Service (`runtime: node`) |
| Plan | `free` (sin planes de pago) |
| Build Command | `npm ci` |
| Start Command | `npm start` (`node server.js`) |
| Health Check Path | `/health` (también responde `/api/health`) |
| Puerto / Host | `process.env.PORT` dinámico en `0.0.0.0` (requerido por Render) |
| Versión de Node | `NODE_VERSION=22.14.0` (`package.json` requiere `>=20`) |
| Keep-Alive HTTP | `keepAliveTimeout = 65000`, `headersTimeout = 66000` |
| Apagado controlado | Manejo de `SIGTERM`/`SIGINT` con `server.close()` + `closeDbPool()` y límite de `10s` |

---

## 3. Conexión a Supabase PostgreSQL Free y SSL

El pool en [`server/db.js`](../server/db.js) mantiene soporte para Supavisor (`5432` sesión o `6543` transacciones IPv4):

- **`DATABASE_URL`**: URL PostgreSQL usando el rol limitado `aura_app.<PROJECT_REF>` y base `postgres`. Evitar parámetros extra de SSL dentro de la URL; configurar TLS con variables de entorno.
- **`PGSSLMODE=verify-full`**: Obliga verificación estricta del certificado TLS.
- **`PGSSLROOTCERT_PEM`** (recomendado en Render) o **`PGSSLROOTCERT`** (ruta de archivo): permite pasar el certificado CA de Supabase (`prod-ca-2021.crt`) directamente como variable secreta en Render sin subirlo al repositorio (acepta saltos de línea reales o literales `\n`).
- **`PGPOOL_MAX=3`**: Mantiene el consumo de conexiones controlado en el plan gratuito de Supabase.
- **`AURA_DB_EXPECTED_NAME=postgres`**: Validado al arranque por `inspectExistingSchema({ current: true })` (solo lectura, no ejecuta migraciones).

---

## 4. Variables de entorno

### 4.1 No secretas (definidas en `render.yaml`)

| Variable | Valor en Render | Propósito |
|---|---|---|
| `NODE_ENV` | `production` | Activa modo producción y seguridad estricta |
| `NODE_VERSION` | `22.14.0` | Runtime Node.js compatible (`>=20`) |
| `HOST` | `0.0.0.0` | Escucha en todas las interfaces del contenedor |
| `TRUST_PROXY` | `true` | `app.set('trust proxy', 1)` para IP real y HTTPS detrás del proxy de Render |
| `AURA_WORKER_ORIGIN` | `false` | Desactiva la validación exclusiva del token de Cloudflare Workers |
| `AURA_TUNNEL` | `false` | Desactiva la comprobación del túnel local |
| `AURA_BACKGROUND_JOBS` | `true` | Activa tareas periódicas mientras la instancia está despierta |
| `AURA_DB_EXPECTED_NAME` | `postgres` | Nombre esperado de la BD en Supabase |
| `PGSSLMODE` | `verify-full` | TLS estricto hacia Supabase |
| `PGPOOL_MAX` | `3` | Máximo de conexiones simultáneas del pool |
| `COOKIE_SAMESITE` | `none` | Permite cookie `aura_sid` (`HttpOnly`, `Secure`) entre Cloudflare Pages y Render |

### 4.2 Secretas o específicas del despliegue (`sync: false` en Render Dashboard)

| Variable | Ejemplo ficticio / Descripción |
|---|---|
| `DATABASE_URL` | `postgresql://aura_app.tu-ref:PASSWORD@aws-0-us-east-1.pooler.supabase.com:6543/postgres` |
| `PGSSLROOTCERT_PEM` | Contenido PEM del certificado CA raíz de Supabase (`-----BEGIN CERTIFICATE-----\n...`) |
| `APP_URL` | URL pública del frontend en Cloudflare Pages (ej. `https://aura-motors.pages.dev`) — usada en enlaces de correo y verificación/recuperación |
| `CORS_ORIGINS` | Lista separada por comas de orígenes HTTPS autorizados (ej. `https://aura-motors.pages.dev`) |
| `BACKEND_PUBLIC_URL` | URL real HTTPS que asigne Render (ej. `https://aura-motors-backend.onrender.com`) |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | Datos del servidor SMTP (ej. `587`, `false`) |
| `SMTP_USER` / `SMTP_PASSWORD` / `MAIL_FROM` | Credenciales SMTP y remitente oficial |
| `GOOGLE_MAPS_EMBED_KEY` | Opcional; clave de navegador restringida por dominio |

> **Nunca** guardes credenciales reales en `.env.example`, `render.yaml` ni en Git.

---

## 5. Health Check

Endpoints públicos sin caché (`Cache-Control: no-store`):
- `https://aura-motors-c5az.onrender.com/health`
- `https://aura-motors-c5az.onrender.com/api/health`

Comportamiento:
- Ejecuta `SELECT 1` sobre el pool activo de PostgreSQL.
- **HTTP `200`:** `{ "ok": true, "service": "aura-motors-backend", "database": "connected", "uptimeSeconds": ..., "timestamp": "..." }`
- **HTTP `503`:** `{ "ok": false, "service": "aura-motors-backend", "database": "disconnected" }` (o `"unconfigured"` si falta configuración de BD).

---

## 6. Integración con Cloudflare Pages

1. Toda la configuración de URL del backend en frontend está centralizada en [`js/api-config.js`](../js/api-config.js), cargado antes de `formularios.js` en las 14 páginas HTML públicas y portales.
2. En desarrollo local (`localhost`, `127.0.0.1`, `[::1]`) usa mismo origen (`''`), preservando el flujo local sin cambios.
3. En producción, `PRODUCTION_API_BASE_URL` en `js/api-config.js` ya apunta a `https://aura-motors-c5az.onrender.com` (y también acepta `<meta name="aura-api-base" content="...">` o `window.__AURA_API_BASE__`).
4. En modo cross-origin (`Cloudflare Pages` → `Render`):
   - `fetch` reescribe automáticamente rutas relativas `/api/*` y `/uploads/*` y establece `credentials: 'include'`.
   - `EventSource` (notificaciones SSE) añade `{ withCredentials: true }`.
   - Las imágenes `<img src="/uploads/...">` se reescriben hacia el origen del backend.
5. **Nota sobre cookies de terceros (Safari / navegadores con ITP estricta):** Al estar el frontend (`*.pages.dev`) y el backend (`*.onrender.com`) en dominios distintos, navegadores como Safari pueden restringir cookies `SameSite=None` de terceros. Los paneles y clientes ya soportan encabezado `Authorization: Bearer <token>` en memoria; si se requiere persistencia de cookie de primera parte en todos los navegadores, se recomienda usar un dominio propio compartido (ej. `app.tudominio.com` + `api.tudominio.com`) o un proxy en Cloudflare Workers.

---

## 7. Ejecución local

```powershell
# Desarrollo local (usa .env con AuraMotorsDB local, sin CORS cross-origin ni Render)
npm run dev

# Validación de sintaxis JS/MJS
npm run lint
```

El archivo `.env` local no debe modificarse con credenciales de producción de Render.

---

## 8. Despliegues futuros y recuperación ante fallos

- **Despliegue continuo:** Con `autoDeploy: true`, cada `git push` autorizado a la rama configurada en Render dispara una nueva compilación (`npm ci`) y reinicio controlado tras validar `GET /health`.
- **Reversión en Render:** Desde *Events / Deploys* del servicio en Render Dashboard se puede seleccionar cualquier despliegue anterior estable y ejecutar **Rollback**.
- **Reversión local de código:** Antes de preparar estos cambios se guardó un respaldo recuperable en la rama local `backup/pre-render-20261230` (sin push) y en `backups/pre-render-deploy-20261230/`.
- **Error de conexión a Supabase al iniciar:** Verificar en logs de Render si falla `PGSSLROOTCERT_PEM`, la contraseña de `aura_app` o si el puerto `6543` / `5432` corresponde al pooler de la región del proyecto.

---

## 9. Limitaciones del plan gratuito de Render Free

1. **Suspensión por inactividad (15 minutos):** Si el servicio no recibe solicitudes HTTP durante 15 minutos, Render apaga la instancia.
2. **Arranque en frío (~50 segundos):** La primera visita o llamada a `/api/*` después de una suspensión puede tardar hasta ~50 segundos en responder. No se deben agregar pings artificiales para mantenerlo despierto.
3. **750 horas/mes por workspace gratuito:** Suficientes para un servicio con suspensión automática, pero compartidas si se crean otros servicios gratuitos.
4. **Sistema de archivos efímero:** Render Free no ofrece disco persistente. Cualquier imagen cargada en `/uploads/vehicles/` o archivo privado en `private_uploads/` **se pierde al reiniciar o redesplegar** el contenedor. Para persistencia real de archivos subidos se requiere almacenamiento externo de objetos (ej. Supabase Storage o Cloudflare R2).
5. **Binarios del sistema ausentes (Chromium / FFmpeg):** La imagen Node estándar de Render no incluye `chromium` (necesario para generar PDF HTML en `cotizacion-pdf.js`) ni `ffmpeg` (necesario para transcodificación/validación de video y audio en `multimedia.js`). Esas rutas responderán `503` con mensaje explícito hasta contar con un entorno que los incluya.
6. **Tareas en segundo plano pausadas en reposo:** Los `setInterval` internos (expiración de reservas, envío de correos pendientes, Aura Rewards y Aura Automations) solo se ejecutan mientras el servicio está activo.
