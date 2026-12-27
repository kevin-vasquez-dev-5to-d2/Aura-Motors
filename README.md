# AURA MOTORS — Plataforma Integral de Concesionario Automotriz

## Inicio de la versión actual

En PowerShell, abre `C:\Users\K1024\Downloads\Aurawebstudio` y ejecuta los comandos siguientes.

```powershell
npm.cmd install
npm.cmd run db:migrate
npm.cmd run db:check
npm.cmd run dev
```

Abre [Aura Motors](http://localhost:3000). El archivo local `.env` conserva la conexión a `AuraMotorsDB`. La [guía de migración](docs/GUIA_DE_MIGRACIONES.md) explica cómo operar sobre una base existente. Las secciones históricas de este README describen la exportación original de AI Studio.

---


Sistema web completo para gestión comercial, financiera, técnica y digital de concesionario automotriz de alta gama (*Aura New Fleet* y *Aura Certified Pre-Owned*).

## Cloudflare Workers y Express

Ejecuta `npm run dev` para el desarrollo habitual con PostgreSQL local. `npm run dev:workers` sirve los archivos públicos en el puerto 8787. Para probar también la API con Wrangler, el origen Express y sus parámetros de QA se configuran en `scripts/test-workers-integration.mjs`. La ruta `/__worker/health` confirma que el origen responde y que PostgreSQL está conectado. [Manual de Cloudflare Workers](docs/IMPLEMENTACION_FINAL/06_MANUAL_DESPLIEGUE_CLOUDFLARE.md)

## Portales y Módulos
1. **Portal Público (`index.html`, `pages/*.html`):** Home cinemático, Catálogo dinámico con filtros reales, Comparador técnico lado a lado, Aura Studio (`pages/studio.html` configurador en 5 pasos con motor de compatibilidad en servidor y enlace compartido), Nosotros, Contacto y flujos de verificación/recuperación de cuenta (`verificar.html`, `recuperar.html`, `pages/restablecer.html`).
2. **Mi Aura (`mi-aura.html`):** Portal privado del `CLIENTE_VIP` con Vista General, Mi Garaje, Favoritos sincronizados (`favoritos_cliente`), Suscripciones gratuitas a marcas, Seguimiento de compra en 10 etapas, Agenda de citas con franjas disponibles reales, Cotizaciones con documento imprimible, Simulador de financiamiento con tabla de amortización, Configuraciones guardadas, Lista de espera, Tasación Trade-In con fotos privadas, Mensajería Concierge, Posventa y Preferencias/Seguridad.
3. **Employee Workspace (`empleado.html`):** Espacio comercial independiente para `ASESOR_CONCIERGE` con métricas personales, Clientes 360°, Consultas, Agenda/Citas, Reservas, Ventas, Simulador Financiero, Pipeline de Oportunidades (Kanban + Tabla + motivo de pérdida), Solicitud de Autorizaciones, Recepción en Showroom, Pruebas de Manejo controladas (checklist + odómetro), Modo **Aura Digital Showroom** (proyección sin costos ni márgenes), Reactivación de inactivos, Transferencias de expediente, Base de Conocimiento, Comparaciones y Mensajería.
4. **Panel Admin Enterprise (`admin.html`):** Gobierno integral con RBAC 3FN, inventario multi-sede, multimedia (múltiples fotos, audio y video), Proveedores, Compras con alta atómica por VIN único, Gastos y Rentabilidad neta realizada/estimada, Comisiones y Metas, Traslados entre sedes (estado `En Tránsito`), Entregas ceremoniales, Trade-In, Promociones, Posventa, Administración de Aura Studio, Supervisión CRM, Centro de Autorizaciones con segregación de funciones, Demanda no satisfecha deduplicada, Editor de Conocimiento, Reportes CSV anti-fórmula y Bitácora inmutable.

---

## Arquitectura Técnica
- **Frontend:** HTML5 semántico, Tailwind CSS + CSS modular (`css/`), JavaScript Vanilla modular (`js/`).
- **Backend:** Node.js + Express (`server.js`, `server/app.js`, `server/routes.js`, `server/empleado.js`, `server/mi-aura.js`, `server/enterprise.js`, `server/studio-crm.js`).
- **Base de Datos:** Esquema PostgreSQL 3FN en `database/01-esquema.sql` hasta `database/07-studio-crm-avanzado.sql`, con repositorios en `server/repositories/` y respaldo operativo local en `server/data/aura_db.json` (sin usuarios ni contraseñas pre-sembradas).
- **Seguridad:** Cookies `HttpOnly` + `SameSite=Lax` firmadas HMAC-SHA256, validación de `Origin` contra CSRF, bloqueo `404` de archivos fuente/SQL/entorno/privados, validación de imágenes por *magic bytes*, protección del último `ADMIN`, segregación de funciones en autorizaciones y neutralización de fórmulas CSV.

---

## Instalación y Puesta en Marcha (Windows / Linux + PostgreSQL 18)

### 1. Variables de Entorno
Copia `.env.example` a `.env` y completa al menos `DATABASE_URL` (o `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`) y `SESSION_SECRET` (mínimo 32 caracteres aleatorios):
```bash
cp .env.example .env
```
En PowerShell (Windows):
```powershell
Copy-Item .env.example .env
```

### 2. Instalar Dependencias y Migrar PostgreSQL 18
```bash
npm install
npm run db:migrate
npm run db:check
```

### 3. Crear Administrador Inicial (sin usuarios pre-sembrados)
Usa el CLI oficial (o la pantalla inicial de bootstrap si la BD aún no tiene usuarios):
```bash
ADMIN_NAME="Dirección General" ADMIN_EMAIL="admin@auramotors.do" ADMIN_PASSWORD="TuPasswordSeguro!2026" npm run db:admin
```
Opcional: importar inventario/catálogos iniciales de `server/data/aura_db.json` hacia PostgreSQL:
```bash
npm run db:import-json
```
*(Ver detalle paso a paso en [docs/GUIA_DE_MIGRACIONES.md](./docs/GUIA_DE_MIGRACIONES.md)).*

### 4. Iniciar Servidor y Ejecutar Verificaciones
```bash
npm start            # Inicia en http://localhost:3000
npm run lint         # Verifica sintaxis JS/MJS en todo el repositorio
npm run db:smoke     # Smoke test de dominio (y transacción PG si está configurado)
npm test             # Ejecuta las 6 suites de integración HTTP (24 pruebas)
```

---

## Documentación del Proyecto
- [docs/AURA_REWARDS.md](./docs/AURA_REWARDS.md) — Fidelización, canjes, integración comercial y verificación por rol.
- [docs/INFORME_DE_PRUEBAS.md](./docs/INFORME_DE_PRUEBAS.md) — Evidencia real de pruebas automatizadas y alcance ejecutado.
- [docs/DOCUMENTACION_BASE_DE_DATOS.md](./docs/DOCUMENTACION_BASE_DE_DATOS.md) — Arquitectura PostgreSQL 3FN, vistas, funciones y migraciones.
- [docs/DICCIONARIO_DE_DATOS.md](./docs/DICCIONARIO_DE_DATOS.md) — Diccionario de entidades y campos clave.
- [docs/der/INDICE_DER.md](./docs/der/INDICE_DER.md) — 5 diagramas Entidad-Relación en notación Peter Chen (`.svg`).
- [docs/DOCUMENTACION_API.md](./docs/DOCUMENTACION_API.md) — Catálogo de endpoints REST y SSE.
- [docs/MATRIZ_DE_PERMISOS.md](./docs/MATRIZ_DE_PERMISOS.md) — Matriz completa de Roles × Permisos RBAC.
- [docs/DOCUMENTACION_CONFIGURADOR.md](./docs/DOCUMENTACION_CONFIGURADOR.md) — Motor de reglas y precios de Aura Studio.
- [docs/NUEVAS_FUNCIONALIDADES.md](./docs/NUEVAS_FUNCIONALIDADES.md) — Resumen funcional de mejoras Enterprise, Studio, Mi Aura y Workspace.
- [docs/MANUAL_ADMINISTRADOR.md](./docs/MANUAL_ADMINISTRADOR.md), [docs/MANUAL_EMPLEADO.md](./docs/MANUAL_EMPLEADO.md), [docs/MANUAL_CLIENTE.md](./docs/MANUAL_CLIENTE.md).
- [docs/GUIA_EXPOSICION.md](./docs/GUIA_EXPOSICION.md) — Guion técnico y demostración paso a paso.
