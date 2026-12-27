# AuraMotors.md — Documento Maestro del Proyecto

> **Última actualización:** 2026-12-26 · **Rama de trabajo:** `antigravity/continuidad-20261226` (base `main` en `e785368`)
> **Fuente de verdad:** Este documento se redactó contrastando directamente el código activo y el esquema real de PostgreSQL 18.6 (`AuraMotorsDB`). Se distinguen explícitamente los hechos verificados de la información documental histórica.

---

## 1. Propósito y alcance

**Aura Motors** es una plataforma web integral para la operación comercial, financiera, técnica y digital de un concesionario automotriz de alta gama en República Dominicana (*Aura New Fleet* para vehículos 0 KM y *Aura Certified Pre-Owned* para usados certificados de 150 puntos).

Cubre el ciclo completo del concesionario a través de **cuatro portales**:
1. **Portal Público + Aura Studio:** Catálogo dinámico, ficha técnica y multimedia, comparador lado a lado, configurador en 5 pasos con reglas de compatibilidad en servidor, mapa de Ateliers y formularios de contacto/consulta.
2. **Mi Aura (`CLIENTE_VIP`):** Portal privado del cliente con garaje, favoritos, alertas, seguimiento en 10 etapas, agenda de citas, reservas, cotizaciones/PDF, financiamiento referencial, tasación Trade-In, mensajería Concierge, posventa, Aura Rewards y Aura Experience.
3. **Employee Workspace (`ASESOR_CONCIERGE`):** CRM operativo con cartera aislada por asesor, Clientes 360°, Lead Scoring, consultas, oportunidades (Kanban/Tabla), agenda, recepción en showroom, pruebas de manejo, modo **Aura Digital Showroom** (sin costos ni márgenes), cotizaciones, autorizaciones comerciales, reservas, ventas, simulador financiero, reactivación, transferencias, base de conocimiento y centro de reportes personales.
4. **Panel Admin Enterprise (`ADMIN` / `INSPECTOR_TECNICO`):** Gobierno integral con inventario multi-sede, peritaje 150 puntos, multimedia, proveedores, compras, gastos/rentabilidad, comisiones/metas, traslados, entregas, Trade-In, promociones, posventa, Aura Studio Admin, supervisión CRM, Aura Automations, Aura Intelligence, Aura Rewards Admin, Centro de Reportes (54 reportes), usuarios/roles, auditoría inmutable, ateliers y configuración.

---

## 2. Stack tecnológico confirmado

- **Runtime:** Node.js `>=20` (verificado en `v24.21.0`, ESM `"type": "module"`).
- **Backend:** Express `^4.21.2`, `pg ^8.13.1`, `dotenv ^17.2.3`.
- **Documentos y correo:** `pdfkit 0.21.0`, `exceljs 4.4.0` (con overrides `uuid 11.1.1` y `unzipper 0.12.5`), `nodemailer 10.6.1`.
- **Frontend:** HTML5 semántico, **JavaScript Vanilla modular** (sin React/Next.js/Vue), **Tailwind CSS `3.4.17`** precompilado a [`css/utilidades.css`](css/utilidades.css) + CSS modular (`css/`), **Leaflet `1.9.4`** servido localmente desde `/assets/vendor/leaflet`.
- **Edge / Despliegue:** Cloudflare Workers + Static Assets (`wrangler 4.172.1`, [`wrangler.jsonc`](wrangler.jsonc), [`workers/index.mjs`](workers/index.mjs), [`workers/origin.mjs`](workers/origin.mjs)).
- **Base de datos local (verificada):** PostgreSQL **18.6** (`AuraMotorsDB`, extensiones `pgcrypto 1.4`, `plpgsql 1.0`, `unaccent 1.1`).
- **Base de datos en la nube (documentada en [`ESTADO_SUPABASE.md`](ESTADO_SUPABASE.md), no consultada directamente en esta auditoría):** Supabase PostgreSQL **17.12** (`postgres`, rol limitado `aura_app`, pooler puerto `6543` con TLS `verify-full`).

---

## 3. Estructura de carpetas

```text
Aurawebstudio/
├── index.html, admin.html, empleado.html, mi-aura.html, recuperar.html, verificar.html
├── pages/                      # vehiculos, nuevos, usados, comparador, studio, nosotros, contacto, restablecer
├── css/                        # global.css, utilidades.css (Tailwind), components/, pages/
├── js/                         # Módulos públicos + admin/, empleado/, mi-aura/
├── assets/, public/assets/, src/assets/   # Medios estáticos y vendor
├── uploads/vehicles/           # Imágenes públicas del catálogo
├── server.js                   # Entrypoint activo + 4 tareas en segundo plano
├── server/
│   ├── app.js, db.js           # Express app, seguridad HTTP y pool PostgreSQL
│   ├── middleware/             # worker-origin.js (validación de origen Workers)
│   ├── services/               # uploads.js, util.js
│   ├── postgres/               # BACKEND ACTIVO (router.js, schema.js, middleware/, repositories/, routes/, services/)
│   └── [LEGADO INACTIVO]       # routes.js, empleado.js, mi-aura.js, enterprise.js, studio-crm.js, store.js, auth.js, repositories/
├── workers/                    # Cloudflare Worker (index.mjs, origin.mjs, local.env)
├── database/                   # Scripts SQL 01–07 y 31–43 (brecha histórica 08–30)
├── scripts/                    # migrate.js, check.js, smoke.js, lint-js.mjs, *-qa.js, exposicion/
├── tests/                      # 6 suites *.test.js (prueban backend legado JSON) + formularios-ux.mjs
├── deploy/                     # Plantillas systemd, cloudflared y origin.env.example
└── docs/                       # Documentación técnica, DERs, manuales y docs/IMPLEMENTACION_FINAL/
```

---

## 4. Arquitectura y acceso a datos (resumen)

> Para diagramas Mermaid y flujo detallado de solicitudes, consultar [`ARCHITECTURE.md`](ARCHITECTURE.md).

- **Backend activo:** [`server.js`](server.js) valida el esquema con `inspectExistingSchema({ current: true })`, monta [`server/app.js`](server/app.js) con `createPostgresRouter()` ([`server/postgres/router.js`](server/postgres/router.js)) y ejecuta 4 *jobs* periódicos (expiración de reservas `60s`, correo de consultas/mensajes `15s`, Aura Rewards `60s`, Aura Automations `60s`; desactivables con `AURA_BACKGROUND_JOBS=false`).
- **PostgreSQL (`AuraMotorsDB`):** Verificado en solo lectura con **119 tablas**, **19 vistas**, **67 funciones** (26 propias + extensiones), **10 procedimientos almacenados**, **30 triggers**, **274 índices**, **266 claves foráneas** (0 sin validar) y **42 migraciones registradas** en `aura_migraciones` (`02` a `43`).
- **Cloudflare Workers + Origen Express:** `workers/index.mjs` sirve estáticos desde `.worker-assets` (`ASSETS`) y reenvía `/api/*`, `/uploads/vehicles/*` y `/__worker/health` a Express mediante `workers/origin.mjs` (VPC Service `AURA_ORIGIN` o URL HTTPS con token `x-aura-origin-token` verificado con `timingSafeEqual`).
- **Supabase vs. Entorno local:** `server/db.js` soporta PostgreSQL local sin TLS y Supabase (`*.pooler.supabase.com` puerto `5432` o `6543`) exigiendo `verify-full`, `PGSSLROOTCERT` y verificación de `search_path = public, extensions` en modo `AURA_WORKER_ORIGIN=true`.

---

## 5. Autenticación, autorización, roles y permisos

- **Sesiones ([`server/postgres/middleware/auth.js`](server/postgres/middleware/auth.js)):** Cookie `aura_sid` (`HttpOnly`, `SameSite=Lax`, `Secure` en producción/túnel/worker-origin, 7 días) o `Authorization: Bearer <64 hex>`. Token validado por hash `SHA-256` contra `sesiones_usuario` activa y no expirada.
- **Flujos en BD ([`server/postgres/routes/auth.js`](server/postgres/routes/auth.js)):** `sp_iniciar_sesion`, `sp_registrar_usuario` (alta inmediata con verificación automática y sesión abierta), `sp_verificar_correo`, `sp_cerrar_sesion`, `sp_solicitar_recuperacion_password`, `sp_restablecer_password`. Bloqueo tras 5 fallos recientes (`trg_limitar_intentos_login`, corregido en migración `43`) y límite en memoria de 30 solicitudes / 10 min por `path:ip`.
- **CSRF y aislamiento:** Validación de `Origin` contra `APP_URL` (con alias loopback en desarrollo) y rechazo de `Sec-Fetch-Site: cross-site`. `ASESOR_CONCIERGE` recibe `403` en `/api/admin/*`.
- **Roles verificados en PostgreSQL:**
  - `ADMIN` (nivel 10): **68 permisos**.
  - `INSPECTOR_TECNICO` (nivel 6): **4 permisos**.
  - `ASESOR_CONCIERGE` (nivel 5): **44 permisos**.
  - `CLIENTE_VIP` (nivel 1): **11 permisos**.

---

## 6. Servicios y APIs principales (`/api`)

- **Público:** `/api/public/*` (catálogo con promociones, vistas, disponibilidad, consultas, simulaciones, reservas, ateliers), `/api/multimedia/*`, `/api/promociones`, `/api/configurador/*` (Aura Studio).
- **Auth:** `/api/auth/*` (`me`, `login`, `register`, `logout`, `verify`, `resend`, `recover`/`forgot-password`, `reset`/`reset-password`, `change-password`, `profile`, `preferences`).
- **Comercial transversal:** `/api/oportunidades`, `/api/autorizaciones`, `/api/cotizaciones`, `/api/comparaciones-comerciales`, `/api/lista-espera`, `/api/atencion`, `/api/tasaciones`.
- **Mi Aura:** `/api/mi-aura/*` (resumen, garaje, favoritos, seguimiento, entregas, conversaciones, rewards, experiencia).
- **Employee Workspace:** `/api/empleado/*` (dashboard, clientes 360, consultas, agenda, reservas, ventas, financiamiento, asistencia, pruebas-manejo, reactivacion, transferencias, conocimiento, showroom, cotizaciones, mensajes, rewards, experiencia, inteligencia-comercial, `reports/center`, notificaciones/SSE).
- **Admin Enterprise:** `/api/admin/*` (dashboard, vehículos, peritajes, clientes, consultas, citas, reservas/asignación, ventas, financiamiento, rentabilidad, operaciones-inventario, agenda, automations, rewards, experiencia, inteligencia-comercial, `reports/center`, usuarios/roles, auditoría, ateliers, configuración, notificaciones/SSE).

---

## 7. Convenciones, diseño visual y restricciones permanentes

- **Diseño visual ([`DESIGN.md`](DESIGN.md), [`css/global.css`](css/global.css)):** Dirección *Kinetic Luxury & Architectural Precision* con soporte Oscuro/Claro (`html.theme-light`), tokens `--aura-*`, acentos Rosso Corsa (`#DA291C`) y Giallo Tracing (`#FFC000`), tipografías `Rajdhani`, `Inter` (`tabular-nums`) y `JetBrains Mono`. Sin `window.alert` ni `window.confirm` bloqueantes en paneles.
- **Convenciones de código:** ESM en backend (`server/`), JS Vanilla en namespaces globales en frontend (`window.AuraAuth`, `window.AuraAdmin`, `window.AuraEmployee`, `window.MiAuraAPI`), consultas SQL parametrizadas con `pg` (`one`, `rows`, `tx`), sin duplicación de módulos.
- **Decisiones técnicas que NO deben revertirse sin justificación:**
  1. Mantener HTML5 + JS Vanilla + Tailwind compilado localmente (`css/utilidades.css`); **no migrar a React/Next.js**.
  2. Mantener el backend real en `server/postgres/*` sobre PostgreSQL 3FN; **no reinicializar ni ejecutar migraciones destructivas**.
  3. Mantener la segregación de funciones en autorizaciones comerciales (`solicitante_id !== aprobador`), validación binaria de imágenes, bloqueo `404` de archivos internos y validación `x-aura-origin-token` en modo Workers.
  4. Mantener Node/Express como origen para PDFKit, ExcelJS, Chromium, FFmpeg, SMTP y *background jobs* (no moverlos a `workerd`).

---

## 8. Comandos principales (resumen)

> Guía paso a paso en [`QUICKSTART.md`](QUICKSTART.md).

- Desarrollo local: `npm run dev` (`http://localhost:3000`) | Producción: `npm start`
- Base de datos: `npm run db:migrate`, `npm run db:check`, `npm run db:smoke`
- CSS y lint: `npm run css:build`, `npm run lint`, `npm run build`
- Workers: `npm run build:workers`, `npm run dev:workers`
- QA especializado: `test:commercial`, `test:operations`, `test:reports`, `test:rewards`, `test:reservation-advisors`, `test:ampliacion`, `test:ateliers`

---

## 9. Riesgos y problemas conocidos

1. **Bug confirmado — Persistencia de tema en Mi Aura:** [`js/mi-aura/app.js`](js/mi-aura/app.js#L51-L56) envía `{ themePreference }` a `PATCH /api/auth/preferences`, pero [`server/postgres/routes/auth.js`](server/postgres/routes/auth.js#L64) valida `req.body.theme` (fallo `400` silencioso).
2. **Bug confirmado — Simulador financiero público ignora promociones:** `POST /api/public/financing-simulations` ([`server/postgres/routes/public.js`](server/postgres/routes/public.js#L152)) llama a `fn_calcular_cuota_financiamiento()` sobre `precio_rd` en vez de usar `commercialPrices()` + `fn_calcular_financiamiento_por_precio()`.
3. **Precisión y redundancia en financiamiento de empleados:** [`server/postgres/routes/employee.js`](server/postgres/routes/employee.js#L658) compara `precio_snapshot_rd` en flotante directo (`!==`) en vez de centavos redondeados; `POST /financing/simulate` valida la oportunidad dos veces y bloquea cotizaciones con crédito Trade-In o separación (`> 0`).
4. **Brecha histórica de migraciones `08`–`30` en `database/`:** El repositorio no puede recrear la BD desde cero solo con `database/`; depende de un dump base (`AuraMotorsDB-post43.dump`).
5. **Doble backend y `tests/*.test.js`:** El backend legado JSON (`server/routes.js`, `server/store.js`, etc.) está inactivo en producción pero sigue siendo lo que prueban las 6 suites `tests/*.test.js`.
6. **Origen de producción dependiente de PC local:** El túnel `aura-motors-pc` depende de la PC encendida; falta aprovisionar un origen HTTPS permanente.
7. **Mensaje inexacto en upload admin:** [`server/postgres/routes/admin.js`](server/postgres/routes/admin.js#L58) valida `10 MiB` pero responde `20 MB`.
