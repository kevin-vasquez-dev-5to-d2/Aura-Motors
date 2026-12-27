# QUICKSTART.md — Guía Rápida de Puesta en Marcha

> **Seguridad:** Esta guía utiliza exclusivamente valores de ejemplo. **Nunca** guardes contraseñas reales, tokens ni archivos `.env` en Git ni en documentos compartidos.

---

## 1. Versiones requeridas

- **Node.js:** `>= 20` (verificado en `v24.21.0`).
- **PostgreSQL:** `18.x` local (verificado en `18.6`; compatible con Supabase `17.12`).
- **npm:** Incluido con Node.js (usar `npm.cmd` en PowerShell de Windows si hay políticas de ejecución).
- **Opcional para Workers / multimedia / PDF:** `wrangler` (incluido en `devDependencies`), Chromium y FFmpeg (solo para flujos avanzados de renderizado/transcodificación).

---

## 2. Instalación de dependencias

```powershell
cd <ruta-del-repositorio>
npm.cmd install
```

> **Nota de Git en Windows (`dubious ownership`):** Si `.git` tiene un propietario distinto al usuario de la sesión, ejecuta comandos Git con:
> ```powershell
> git -c safe.directory=<ruta-del-repositorio-con-barras-normales> status -sb
> ```

---

## 3. Configuración de variables de entorno (`.env`)

Copia [`.env.example`](.env.example) a `.env` y completa los valores locales (sin subir `.env` a Git):

```powershell
Copy-Item .env.example .env
```

Ejemplo seguro para desarrollo local:

```env
PORT=3000
HOST=127.0.0.1
DB_HOST=localhost
DB_PORT=5432
DB_NAME=AuraMotorsDB
DB_USER=postgres
DB_PASSWORD=<tu_password_local>
DB_SSL=false
AURA_DB_EXPECTED_NAME=AuraMotorsDB
PGPOOL_MAX=10
APP_URL=http://localhost:3000
AURA_BACKGROUND_JOBS=true
AURA_TUNNEL=false
AURA_WORKER_ORIGIN=false
```

- **SMTP (opcional en local, requerido para correos de recuperación/consultas):** configura `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` y `MAIL_FROM`.
- **Google Maps (opcional):** `GOOGLE_MAPS_EMBED_KEY` restringida a dominios autorizados.

---

## 4. Configuración de PostgreSQL local

### Caso A — Base `AuraMotorsDB` ya existente (entorno actual)
Verifica el esquema y aplica migraciones pendientes (`31` a `43`) de forma idempotente:

```powershell
npm.cmd run db:migrate
npm.cmd run db:check
```

### Caso B — Entorno nuevo o base QA aislada
> **Importante:** En `database/` faltan los scripts históricos `08`–`30`. Para levantar una base limpia, restaura un respaldo `.dump` validado (almacenado fuera del repositorio, p. ej. `AuraMotorsDB-post43.dump`) sobre una base nueva dedicada:

```powershell
# 1. Crear base destino (ej. AuraMotorsDB_qa) en PostgreSQL
# 2. Restaurar el respaldo en la base destino (nunca sobre producción)
pg_restore --no-owner --exit-on-error -d AuraMotorsDB_qa "<ruta_al_dump>"
```

---

## 5. Compilación de Tailwind CSS y verificación de sintaxis

El proyecto ya no usa Tailwind por CDN; los estilos utilitarios se compilan en `css/utilidades.css`:

```powershell
npm.cmd run css:build
npm.cmd run lint
# O ambos en un solo comando:
npm.cmd run build
```

---

## 6. Inicio del servidor local

```powershell
npm.cmd run dev     # Desarrollo con recarga automática (node --watch server.js)
# o
npm.cmd start       # Ejecución estándar
```

Abre `http://localhost:3000`:
- Portal público: `/`
- Mi Aura (`CLIENTE_VIP`): `/mi-aura.html`
- Employee Workspace (`ASESOR_CONCIERGE`): `/empleado.html`
- Panel Admin (`ADMIN` / `INSPECTOR_TECNICO`): `/admin.html`

---

## 7. Pruebas y QA disponibles

| Comando | Qué verifica |
|---|---|
| `npm.cmd run lint` | Sintaxis JS/MJS en todo el repositorio (165 archivos). |
| `npm.cmd run db:check` | Esquema PostgreSQL en modo `BEGIN READ ONLY` y catálogo publicado. |
| `npm.cmd run db:smoke` / `npm.cmd test` | Smoke test de dominio e integración base (`scripts/smoke.js`). |
| `npm.cmd run test:commercial` | Flujo comercial: descuentos, cotización, autorización, financiamiento y venta. |
| `npm.cmd run test:operations` | Inventario, compras, proveedores, gastos, traslados, citas y posventa. |
| `npm.cmd run test:reports` | Centro de reportes (PDF, XLSX, CSV) en Admin y Employee. |
| `npm.cmd run test:rewards` | Aura Rewards (niveles, canjes, margen, campañas, referidos). |
| `npm.cmd run test:reservation-advisors` | Asignación automática y balanceo de asesores en reservas. |
| `npm.cmd run test:ampliacion` | Lead Scoring, Customer 360, Automations, Experience e Intelligence. |
| `npm.cmd run test:ateliers` | Mapa Leaflet de Ateliers y accesibilidad. |

> **Recomendación:** Ejecuta las suites QA de escritura (`test:commercial`, `test:operations`, etc.) únicamente contra una base QA aislada, nunca sobre la base de presentación ni producción.

---

## 8. Cloudflare Workers (desarrollo y empaquetado local)

1. Construye los assets estáticos en `.worker-assets/` (sin archivos privados ni secretos):
   ```powershell
   npm.cmd run build:workers
   ```
2. Inicia Wrangler en local (`http://127.0.0.1:8787`, usando `workers/local.env` que aísla las credenciales de Express):
   ```powershell
   npm.cmd run dev:workers
   ```
3. Para validar el empaquetado sin subir a Cloudflare:
   ```powershell
   node --env-file=workers/local.env node_modules/wrangler/bin/wrangler.js versions upload --dry-run --config wrangler.jsonc
   ```
4. En modo origen Workers (`AURA_WORKER_ORIGIN=true`, perfil de producción en `deploy/origin.env.example`), Express requiere fuera de Git: `AURA_WORKER_ORIGIN_TOKEN` (64 hex), `APP_URL` HTTPS canónica, `AURA_DATA_DIR` absoluto con permisos R/W, `AURA_SUPABASE_PROJECT_REF`, `AURA_SUPABASE_DB_ROLE=aura_app`, `AURA_DB_EXPECTED_NAME=postgres`, `PGSSLMODE=verify-full` y `PGSSLROOTCERT`. Ver detalle en [`docs/IMPLEMENTACION_FINAL/06_MANUAL_DESPLIEGUE_CLOUDFLARE.md`](docs/IMPLEMENTACION_FINAL/06_MANUAL_DESPLIEGUE_CLOUDFLARE.md).
