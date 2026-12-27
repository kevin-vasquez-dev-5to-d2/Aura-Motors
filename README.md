# AURA MOTORS — Plataforma Integral de Concesionario Automotriz

Sistema web integral para la gestión comercial, financiera, técnica y digital de un concesionario automotriz de alta gama (*Aura New Fleet* y *Aura Certified Pre-Owned*).

> **Documentación maestra de referencia:**
> - [`AuraMotors.md`](AuraMotors.md) — Visión completa del sistema, stack, RBAC, convenciones y riesgos conocidos.
> - [`ARCHITECTURE.md`](ARCHITECTURE.md) — Arquitectura detallada y diagramas Mermaid.
> - [`QUICKSTART.md`](QUICKSTART.md) — Puesta en marcha paso a paso.
> - [`PROGRESS.md`](PROGRESS.md) — Estado real de funcionalidades (distinguiendo implementación y verificación).
> - [`HANDOFF.md`](HANDOFF.md) — Contexto de continuidad y transferencia técnica.

---

## Inicio rápido local

En la carpeta raíz del repositorio (`<ruta-del-repositorio>`):

```powershell
npm.cmd install
Copy-Item .env.example .env
# Completar .env con los parámetros locales de PostgreSQL (sin subir .env a Git)
npm.cmd run db:migrate
npm.cmd run db:check
npm.cmd run build
npm.cmd run dev
```

Abre `http://localhost:3000`. Consulta [`docs/GUIA_DE_MIGRACIONES.md`](docs/GUIA_DE_MIGRACIONES.md) para detalles sobre el esquema PostgreSQL existente y cómo restaurar una base limpia desde el respaldo post-migración 43.

---

## Arquitectura actual (PostgreSQL + Express + Cloudflare Workers)

- **Frontend:** HTML5 semántico, **JavaScript Vanilla modular** (`js/`), **Tailwind CSS `3.4.17`** precompilado a [`css/utilidades.css`](css/utilidades.css) (`npm run css:build`), CSS modular (`css/`) y **Leaflet `1.9.4`** servido localmente.
- **Backend activo:** Node.js `>=20` (ESM) + Express (`server.js`, `server/app.js`, `server/db.js`, `server/postgres/*`), con 4 tareas periódicas configurables (`AURA_BACKGROUND_JOBS`), generación documental (`pdfkit`, `exceljs`) y correo (`nodemailer`).
- **Base de datos:** PostgreSQL 3FN (`119` tablas, `19` vistas, `67` funciones, `10` procedimientos almacenados, `30` triggers y `42` migraciones registradas en `aura_migraciones`, de la `02` a la `43`).
  - *Nota sobre código legado:* Los archivos JSON heredados en `server/` (`server/routes.js`, `server/store.js`, `server/repositories/*`, `server/data/aura_db.json`) **no se utilizan en producción**; solo permanecen para las suites heredadas en `tests/*.test.js`.
- **Cloudflare Workers + Origen Express:**
  - `npm run build:workers` compila CSS y genera `.worker-assets/`.
  - `npm run dev:workers` levanta Wrangler localmente en `http://127.0.0.1:8787` (aislado mediante `workers/local.env`).
  - `workers/index.mjs` y `workers/origin.mjs` sirven activos estáticos (`ASSETS`) y reenvían `/api/*`, `/uploads/vehicles/*` y `/__worker/health` al origen Express validando `x-aura-origin-token`. Ver [`docs/IMPLEMENTACION_FINAL/06_MANUAL_DESPLIEGUE_CLOUDFLARE.md`](docs/IMPLEMENTACION_FINAL/06_MANUAL_DESPLIEGUE_CLOUDFLARE.md).
- **Seguridad:** Sesiones en PostgreSQL (`sesiones_usuario`) con cookie `aura_sid` (`HttpOnly`, `SameSite=Lax`, `Secure` en producción/túnel/worker-origin) o `Authorization: Bearer`, validación CSRF por `Origin` y `Sec-Fetch-Site`, bloqueo `404` de rutas internas/fuente/SQL/privadas, validación de imágenes por *magic bytes*, bloqueo tras 5 intentos fallidos (migración `43`), segregación de funciones en autorizaciones comerciales y neutralización de fórmulas CSV.

---

## Portales y módulos

1. **Portal Público (`index.html`, `pages/*.html`):** Home, Catálogo dinámico con filtros y promociones, Comparador técnico lado a lado, Aura Studio (`pages/studio.html`, configurador en 5 pasos con motor de compatibilidad en servidor), mapa de Ateliers, Nosotros, Contacto y flujos de verificación/recuperación (`verificar.html`, `recuperar.html`, `pages/restablecer.html`).
2. **Mi Aura (`mi-aura.html`):** Portal privado del `CLIENTE_VIP` con Resumen, Mi Garaje, Favoritos y alertas, Suscripciones a marcas, Seguimiento de compra en 10 etapas, Agenda de citas, Reservas, Cotizaciones/PDF, Financiamiento referencial, Configuraciones guardadas, Lista de espera, Tasación Trade-In, Mensajería Concierge, Posventa, Aura Rewards, Aura Experience y Perfil/Seguridad.
3. **Employee Workspace (`empleado.html`):** Espacio comercial aislado para `ASESOR_CONCIERGE` con métricas personales, Clientes 360°, Lead Scoring, Consultas, Oportunidades (Kanban + Tabla), Agenda/Citas, Recepción en Showroom, Pruebas de Manejo, Modo **Aura Digital Showroom** (sin costos ni márgenes), Cotizaciones, Autorizaciones comerciales, Reservas, Ventas, Simulador Financiero, Reactivación, Transferencias, Base de Conocimiento, Comparaciones, Mensajería y Centro de Reportes personales.
4. **Panel Admin Enterprise (`admin.html`):** Gobierno integral con RBAC 3FN (`ADMIN` / `INSPECTOR_TECNICO`), inventario multi-sede, peritaje 150 puntos, multimedia, Proveedores, Compras, Gastos y Rentabilidad, Comisiones y Metas, Traslados entre sedes, Entregas, Trade-In, Promociones, Posventa, Aura Studio Admin, Supervisión CRM, Aura Automations, Aura Intelligence, Aura Rewards Admin, Centro de Reportes (PDF/XLSX/CSV), Usuarios/Roles, Ateliers, Configuración y Auditoría inmutable.

---

## Scripts disponibles en `package.json`

| Comando | Descripción real |
|---|---|
| `npm run dev` | Inicia Express en modo desarrollo (`node --watch server.js`). |
| `npm start` | Inicia Express (`node server.js`). |
| `npm run db:migrate` | Aplica migraciones pendientes `31`–`43` en `aura_migraciones` (requiere `02`–`30` previas). |
| `npm run db:check` | Inspecciona esquema y catálogo publicado en modo `BEGIN READ ONLY`. |
| `npm run db:smoke` / `npm test` | Ejecuta `scripts/smoke.js` (smoke test HTTP de solo lectura contra Express y PostgreSQL para los 3 roles y alias de portales). |
| `npm run css:build` | Compila Tailwind CSS a `css/utilidades.css` minificado. |
| `npm run lint` | Verifica sintaxis JS/MJS en todo el repositorio (`scripts/lint-js.mjs`). |
| `npm run build` | Ejecuta `npm run css:build && npm run lint`. |
| `npm run build:workers` | Compila CSS y prepara `.worker-assets/` para Cloudflare Workers. |
| `npm run dev:workers` | Compila assets e inicia Wrangler local en `127.0.0.1:8787`. |
| `npm run test:commercial` | QA del flujo comercial (descuentos, cotización, autorización, financiamiento, venta). |
| `npm run test:operations` | QA operativo (inventario, compras, proveedores, gastos, traslados, citas, posventa). |
| `npm run test:reports` | QA del Centro de Reportes (PDF, XLSX, CSV). |
| `npm run test:rewards` | QA de Aura Rewards. |
| `npm run test:reservation-advisors` | QA de asignación automática de asesores en reservas. |
| `npm run test:ampliacion` | QA de Lead Scoring, Customer 360, Automations, Experience e Intelligence. |
| `npm run test:ateliers` | QA de mapa de Ateliers y accesibilidad. |

> **Nota sobre pruebas:** Ejecuta las suites de escritura (`test:commercial`, `test:operations`, etc.) únicamente sobre una copia QA aislada de PostgreSQL. Las 6 suites heredadas en `tests/*.test.js` no son ejecutadas por `npm test` porque prueban el backend JSON legado (`server/routes.js`).

---

## Documentación adicional del proyecto

- [`DESIGN.md`](DESIGN.md) — Sistema de diseño unificado.
- [`docs/GUIA_DE_MIGRACIONES.md`](docs/GUIA_DE_MIGRACIONES.md) — Operación de migraciones PostgreSQL y recuperación desde respaldo.
- [`docs/AURA_REWARDS.md`](docs/AURA_REWARDS.md) — Fidelización, canjes y reportes.
- [`docs/DOCUMENTACION_BASE_DE_DATOS.md`](docs/DOCUMENTACION_BASE_DE_DATOS.md) y [`docs/DICCIONARIO_DE_DATOS.md`](docs/DICCIONARIO_DE_DATOS.md) — Arquitectura 3FN y diccionario de entidades.
- [`docs/der/INDICE_DER.md`](docs/der/INDICE_DER.md) — Diagramas Entidad-Relación (`.svg`).
- [`docs/DOCUMENTACION_API.md`](docs/DOCUMENTACION_API.md) y [`docs/MATRIZ_DE_PERMISOS.md`](docs/MATRIZ_DE_PERMISOS.md) — Referencia de endpoints y permisos RBAC.
- [`docs/DOCUMENTACION_CONFIGURADOR.md`](docs/DOCUMENTACION_CONFIGURADOR.md) — Motor de reglas y precios de Aura Studio.
- [`docs/MANUAL_ADMINISTRADOR.md`](docs/MANUAL_ADMINISTRADOR.md), [`docs/MANUAL_EMPLEADO.md`](docs/MANUAL_EMPLEADO.md), [`docs/MANUAL_CLIENTE.md`](docs/MANUAL_CLIENTE.md) y [`docs/GUIA_EXPOSICION.md`](docs/GUIA_EXPOSICION.md).
- [`docs/IMPLEMENTACION_FINAL/`](docs/IMPLEMENTACION_FINAL/) — Documentos de despliegue, migración a Supabase y pruebas.
