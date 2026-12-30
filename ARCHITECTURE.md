# ARCHITECTURE.md — Arquitectura Técnica de Aura Motors

> **Fuente de verdad:** Verificada directamente sobre `server.js`, `server/app.js`, `server/db.js`, `server/postgres/*`, `workers/*` y PostgreSQL 18.6 (`AuraMotorsDB`).

---

## 1. Arquitectura general y flujo de solicitudes

Aura Motors soporta dos modos de operación con el mismo código backend:
- **Modo Local (`npm run dev` / `npm start`):** El navegador accede directamente a Express (`127.0.0.1:3000`), que sirve estáticos, `/uploads`, `/api/*` y conecta a PostgreSQL local (`AuraMotorsDB`).
- **Modo Cloudflare Workers + Origen Express (`AURA_WORKER_ORIGIN=true`):** El navegador accede al Worker (`aura-motors`), que sirve estáticos desde `ASSETS` (`.worker-assets`) y reenvía `/api/*`, `/uploads/vehicles/*` y `/__worker/health` a Express por VPC Service (`AURA_ORIGIN`) o HTTPS con token compartido.
- **Modo Render Free + Cloudflare Pages (`RENDER=true`, `AURA_WORKER_ORIGIN=false`):** Perfil preparado para alojar el backend Express en Render Free (`0.0.0.0:$PORT`, `GET /health`, CORS estricto, cookie `SameSite=None; Secure`) conectado a Supabase PostgreSQL Free, con URL centralizada en `js/api-config.js`. Detalles, variables de entorno y limitaciones en [`docs/DESPLIEGUE_RENDER_FREE.md`](docs/DESPLIEGUE_RENDER_FREE.md).

```mermaid
flowchart LR
    Browser["Navegador (Portal Público / Mi Aura / Employee / Admin)"]

    subgraph Edge["Cloudflare Workers (Modo Producción / Preview Local)"]
        Worker["workers/index.mjs + workers/origin.mjs"]
        Assets["Static Assets (.worker-assets)"]
    end

    subgraph Origin["Origen Node.js + Express (server.js -> server/app.js)"]
        Guard["worker-origin.js (x-aura-origin-token + origin)"]
        Sec["Security Headers + Block 404 + JSON Limits (2MB/15MB)"]
        Router["server/postgres/router.js (/api)"]
        Jobs["Background Jobs (Reservas, Mail, Rewards, Automations)"]
        Disk["DATA_ROOT (uploads/vehicles + private_uploads)"]
    end

    subgraph Data["Capa de Datos"]
        PGLocal["PostgreSQL 18.6 Local (AuraMotorsDB)"]
        Supa["Supabase PostgreSQL 17.12 (Pooler 6543/5432 + TLS verify-full)"]
    end

    Browser -->|"Estáticos (HTML/CSS/JS/Media)"| Worker
    Worker --> Assets
    Worker -->|"/api/*, /uploads/vehicles/*, /__worker/health"| Guard
    Browser -.->|"Modo Local directo (:3000)"| Sec
    Guard --> Sec
    Sec --> Router
    Router --> Disk
    Router --> PGLocal
    Router -.->|"Perfil Workers/Supabase"| Supa
    Jobs --> PGLocal
    Jobs -.->|"Si AURA_BACKGROUND_JOBS=true"| Supa
```

---

## 2. Arquitectura Frontend (MPA Modular Vanilla JS)

El frontend es una **Multi-Page Application (MPA)** sin frameworks SPA, con CSS precompilado por Tailwind (`css/utilidades.css`) y hojas modulares en `css/`.

| Portal | Entrada HTML | Controladores JS | Alcance |
|---|---|---|---|
| **Portal Público + Studio** | `index.html`, `pages/*.html`, `verificar.html`, `recuperar.html` | `js/auth.js`, `js/navigation.js`, `js/home.js`, `js/interactions.js`, `js/vehicle-components.js`, `js/studio.js`, `js/atelier-map.js`, `js/public-sync.js`, `js/theme.js` | Catálogo, detalle, comparador, configurador 5 pasos, mapa Ateliers, autenticación |
| **Mi Aura** | `mi-aura.html` | `js/mi-aura/app.js`, `api.js`, `modules-overview.js`, `modules-commercial.js`, `modules-service.js`, `js/rewards.js`, `js/aura-experience.js` | Portal privado `CLIENTE_VIP` |
| **Employee Workspace** | `empleado.html` | `js/empleado/app.js`, `api.js`, `charts.js`, `modules-home.js`, `modules-crm.js`, `modules-ops.js`, `modules-advanced.js`, `js/customer-360-ui.js` | CRM y ventas aisladas por `ASESOR_CONCIERGE` |
| **Admin Enterprise** | `admin.html` | `js/admin/app.js`, `api.js`, `charts.js`, `modules-core.js`, `modules-crm.js`, `modules-ops.js`, `modules-enterprise.js`, `report-center.js`, `rewards.js`, `ateliers.js`, `aura-automations.js`, `aura-intelligence.js` | Gobierno integral `ADMIN` / `INSPECTOR_TECNICO` |

---

## 3. Backend PostgreSQL activo vs. Backend JSON legado

### 3.1 Backend activo (`server/postgres/`)
[`server/app.js`](server/app.js) instancia `createPostgresRouter()` por defecto. Su estructura interna se divide en:
- **Middleware (`server/postgres/middleware/auth.js`):** `csrf`, `attach` (resolución de sesión), `authenticated`, `staff`, `perm(clave)`.
- **Repositorios (`server/postgres/repositories/`):** `catalog.js`, `operations.js`.
- **Rutas (`server/postgres/routes/`):** 28 archivos de rutas por dominio (`auth`, `public`, `admin`, `employee`, `cotizaciones`, `autorizaciones`, `oportunidades`, `entregas`, `tasaciones`, `rentabilidad`, `operaciones-inventario`, `recepcion`, `reactivacion`, `transferencias`, `conocimiento`, `showroom`, `studio`, `rewards`, `commercial-insights`, `automations`, `experience`, `report-center`, `mi-aura`, `atencion`, `agenda-admin`, `comparaciones`, `lista-espera`, `multimedia`).
- **Adaptadores web (`server/postgres/`):** `client-web.js`, `client-commercial.js`, `staff-web.js`, `messages-web.js`, `operations-web.js`, `studio-web.js`, `seguimiento.js`, `trade-in-web.js`.
- **Servicios de dominio (`server/postgres/services/`):** 32 servicios incluyendo `precio-comercial.js`, `financing-case.js`, `cotizaciones.js`, `cotizacion-pdf.js`, `commercial-documents.js`, `report-center.js`, `report-files.js`, `rewards.js`, `aura-automations.js`, `aura-experience.js`, `aura-intelligence.js`, `customer-360.js`, `lead-scoring.js`, `reservation-advisor.js`, `mail.js`.

### 3.2 Backend JSON legado (inactivo en producción)
Los archivos en raíz de `server/` (`routes.js`, `empleado.js`, `mi-aura.js`, `enterprise.js`, `studio-crm.js`, `store.js`, `auth.js`, `mailer.js`, `extended-seeds.js` y `server/repositories/*`) **no se cargan en `server.js` ni en producción**. Solo son importados por [`tests/helpers/test-server.js`](tests/helpers/test-server.js) para las 6 suites heredadas `tests/*.test.js`. Deben mantenerse intactos hasta decidir explícitamente su migración o retiro.

---

## 4. Autenticación, sesiones y RBAC

```mermaid
sequenceDiagram
    participant C as Cliente/Navegador
    participant M as middleware/auth.js (csrf + attach)
    participant R as routes/auth.js / Rutas API
    participant DB as PostgreSQL (SPs + sesiones_usuario)

    C->>M: POST /api/auth/login (email, password)
    M->>M: Valida Origin vs APP_URL y Sec-Fetch-Site
    M->>R: Solicitud permitida
    R->>DB: CALL sp_iniciar_sesion(...)
    DB-->>R: p_exitoso, p_access_token (hash SHA-256 guardado en sesiones_usuario)
    R-->>C: Set-Cookie: aura_sid (HttpOnly, SameSite=Lax, Secure) + user

    C->>M: GET/POST /api/empleado/* (Cookie aura_sid)
    M->>DB: Valida SHA-256(token) en sesiones_usuario + usuario activo + permisos del rol
    DB-->>M: req.user (roleCode, permissions[])
    M->>R: Verifica staff / perm('clave') / alcance de cartera
    R-->>C: Respuesta JSON (Cache-Control: no-store)
```

---

## 5. Relaciones entre módulos de negocio y procedimientos en PostgreSQL

- **Precios comerciales y promociones:** `precio-comercial.js` consulta `vw_promociones_aplicables` + `promociones` priorizando `prioridad DESC, precio_oferta ASC`. Las cotizaciones (`cotizaciones.js`) bloquean acumulación de promociones con descuentos manuales o autorizaciones de precio, y verifican margen mínimo para `Aura Rewards`.
- **Ciclo comercial enlazado:** `Consulta / Lead` → `Oportunidad comercial` → `Cotización (Borrador → Emitida → Aceptada)` + `Autorización comercial (con segregación de funciones)` → `Simulación / Evaluación financiera (fn_calcular_financiamiento_por_precio)` → `Reserva (con asignación automática de asesor)` → `Venta cerrada` → `Comisión / Entrega / Rewards / Encuesta Experience`.
- **Lógica crítica en PostgreSQL:**
  - **10 procedimientos (`sp_*`):** Autenticación, registro, verificación, cierre de sesión, recuperación/restablecimiento de contraseña, tema visual, contacto, reserva y cancelación.
  - **Funciones clave:** `fn_calcular_financiamiento_por_precio`, `fn_calcular_cuota_financiamiento`, `fn_buscar_vehiculos_filtros`, validadores de agenda y triggers de integridad (`trg_limitar_intentos_login`, `trg_vehiculo_regla_cero_km`, `trg_reserva_actualizar_estado_vehiculo`, `proteger_cotizacion`, `proteger_unidad_en_traslado`, `trg_peritaje_certificar_vehiculo`).

---

## 6. Cloudflare Workers y conectividad PostgreSQL / Supabase

- **Workers (`workers/index.mjs`, `workers/origin.mjs`):**
  - `run_worker_first` intercepta `/`, `/api/*`, `/uploads/vehicles/*` y `/__worker/health`.
  - Bloquea acceso directo del visitante a `/api/_aura/origin-health` (`404`).
  - Adjunta `x-aura-origin-token`, `x-aura-public-origin` y `x-aura-client-ip`; exige respuesta `X-Aura-Origin-Verified: 1` de Express.
  - Si detecta Quick Tunnel (`*.trycloudflare.com`) en `/notifications/stream`, valida sesión y responde `204` para degradar SSE a polling en los paneles.
- **PostgreSQL local vs. Supabase (`server/db.js`):**
  - En modo `AURA_WORKER_ORIGIN=true` (no-test), exige `AURA_SUPABASE_PROJECT_REF`, rol `aura_app` (nunca `postgres`), base `postgres`, `sslmode=verify-full`, `PGSSLROOTCERT` y `search_path = public, extensions` (verificado en cada conexión del pooler transaccional `6543`).
  - En modo local (`AURA_WORKER_ORIGIN=false`), conecta a `AuraMotorsDB` en `localhost:5432`.
