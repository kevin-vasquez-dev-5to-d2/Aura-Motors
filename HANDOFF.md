# HANDOFF.md — Transferencia de Contexto y Continuidad Técnica

> **Fecha:** 2026-12-26 · **Responsable de continuidad:** Fase 5 (Documentación Maestra y Transferencia)
> **Seguridad:** Este documento no contiene contraseñas, tokens ni credenciales reales.

---

## 1. Estado actual de Git y commits consolidados

- **Rama activa:** `antigravity/continuidad-20261226` (creada desde `main`).
- **Último commit en rama de continuidad:** `0dc5a92` (`docs: documentación de implementación y continuidad`).
- **Rama `main` y `origin/main`:** Intactas en `e785368` (`Prepare Aura Motors Cloudflare Workers build`). **No se ha realizado `git push`.**
- **Propiedad NTFS en Windows:** `.git` pertenece a `BUILTIN\Administradores` y el directorio de trabajo al usuario local. Mientras no se normalice el propietario, usar en cada comando:
  ```powershell
  git -c safe.directory=<ruta-del-repositorio> <comando>
  ```
- **Commits consolidados sobre `e785368` (`97` archivos en total: `50` modificados + `47` nuevos):**
  1. `6691bf9` — `feat(auth): registro inmediato y bloqueo de autenticación` (5 archivos: migración 43, `migrate.js`, `routes/auth.js`, `middleware/auth.js`, `js/auth.js`).
  2. `6b5cab2` — `feat(workers): integración Cloudflare y origen Express` (31 archivos: pasarela Workers, origen Express, Supabase TLS, `deploy/`, `scripts/exposicion/`).
  3. `e0ccffb` — `feat(ui): compilación local de Tailwind y mejoras frontend` (30 archivos: Tailwind local `css/utilidades.css`, 14 HTMLs, 6 CSS, 5 JS incl. fix SSE sin token en query).
  4. `f55ee69` — `test(qa): actualización de pruebas y validaciones` (6 archivos: QA comercial, reportes, Workers y formularios UX).
  5. `0dc5a92` — `docs: documentación de implementación y continuidad` (25 archivos: docs raíz y `docs/IMPLEMENTACION_FINAL/`).
- **Cambios locales actuales sin commit (Fase 5):** Solo los 5 archivos documentales (`AuraMotors.md`, `ARCHITECTURE.md`, `QUICKSTART.md`, `PROGRESS.md`, `HANDOFF.md`), listos para revisión antes de confirmar.

---

## 2. Respaldos verificados disponibles (fuera de Git)

### Respaldo vigente (Fase 2 — 2026-12-26, recuperación probada en Fase 3)
- **Ubicación:** Carpeta local privada fuera del repositorio (`AuraMotorsBackups/pre-fase2-20261226/`).
- **Contenido verificado:**
  - `git/repositorio-actual.bundle` + `working-tree-binary.patch` (`50` archivos) + `sin-seguimiento/` (`47/47` archivos) + `ignorados-importantes/` (`563` archivos: `.docx`, `backups/`, `uploads/vehicles/`, `server/data/`, `.bak`, `.log`).
  - `privado-no-compartir/`: `.env` y `.env.supabase.local` aislados (sin fugas fuera de esa carpeta).
  - `postgresql/AuraMotorsDB-post43.dump` (`888,168 B`, SHA-256 `4E46D95EA49A15D7E9215BFA1603C311B1C82C0C7CDCC2AE07091207C135A0EF`, `992` entradas verificadas con `pg_restore --list`) y `AuraMotorsDB-schema-only.sql` (`354,998 B`, SHA-256 `5B947C2490D9A5B7EF7C8B4B2D344F6F7571EA034DD95BE6E993AD69E2939C4A`).
- **Prueba de recuperación (Fase 3):** Clon temporal fuera del repositorio reconstruido desde el bundle + patch + archivos sin seguimiento con `0` diferencias en `git status`; dump restaurado en la base temporal local `AuraMotorsDB_restore_test` con `0` diferencias en `119` tablas, `19` vistas, `67` funciones, `10` SPs, `30` triggers, `274` índices, `266` FKs y `42` migraciones. (`AuraMotorsDB_restore_test` sigue disponible para inspección.)

### Respaldo histórico previo de Codex (2026-12-09)
- Referencia Git `codex/restore-workers-supabase-20261209-172241` en `e785368` y carpeta privada local de migración (`AuraMotorsMigration/workers-supabase-20261209-172241-8be086ca/`, que conserva credenciales cifradas DPAPI de Supabase, `prod-ca-2021.crt`, `antes-43-local.sql`, `antes-43-supabase.sql` y `origen-temporal/`). *Nota: su `AuraMotorsDB-actual.dump` es anterior a la migración 43.*

---

## 3. Arquitectura actual y últimos trabajos de Codex consolidados

- **Backend activo:** `server.js` → `server/app.js` → `server/postgres/*` sobre PostgreSQL 18.6 (`AuraMotorsDB`). El código JSON legado (`server/routes.js`, `server/store.js`, etc.) permanece inactivo en producción y solo lo usa `tests/*.test.js`.
- **Últimos trabajos consolidados de Codex:** Pasarela Cloudflare Workers VPC (`workers/origin.mjs`) hacia Express + Supabase (`aura_app`, TLS `verify-full`, pooler `6543`/`5432`), migración `43` (corrección de bloqueo de login post-recuperación), registro inmediato en `POST /api/auth/register`, compilación local de Tailwind (`css/utilidades.css`) y eliminación del token en query de SSE en `js/admin/app.js`.
- **Referencia completa:** Ver [`AuraMotors.md`](AuraMotors.md) y [`ARCHITECTURE.md`](ARCHITECTURE.md).

---

## 4. Bugs identificados y limitaciones conocidas

1. **[Bug] Persistencia de tema en Mi Aura:** `js/mi-aura/app.js:55` envía `{ themePreference }` a `PATCH /api/auth/preferences`, pero `server/postgres/routes/auth.js:64` valida `req.body.theme` → `400` silencioso.
2. **[Bug] Simulador financiero público sin promociones:** `POST /api/public/financing-simulations` (`server/postgres/routes/public.js:152`) llama a `fn_calcular_cuota_financiamiento()` sobre `precio_rd` en lugar de usar `commercialPrices()` + `fn_calcular_financiamiento_por_precio()`.
3. **[Riesgo] Precisión y redundancia en financiamiento de empleados:** `server/postgres/routes/employee.js:658` compara `precio_snapshot_rd` en flotante directo (`!==`) en vez de centavos redondeados; `POST /financing/simulate` duplica la validación de oportunidad (líneas 1599–1651 y 1865–1907).
4. **[Limitación] Cotizaciones con Trade-In o separación en simulador de empleados:** `employee.js:1696-1704` bloquea con `400` simular financiamiento si `credito > 0` o `separacion > 0`.
5. **[Detalle] Mensaje de upload en Admin:** `server/postgres/routes/admin.js:58` valida `10 MiB` pero responde `20 MB`.
6. **[Deuda] Brecha de migraciones `08`–`30` en `database/`** y desalineación de `README.md` / `docs/GUIA_DE_MIGRACIONES.md` respecto a `package.json` y `scripts/migrate.js`.
7. **[Operación] Producción acoplada a PC local:** El origen Express en `127.0.0.1:3001` y el túnel `aura-motors-pc` dependen de la PC local; `AURA_BACKGROUND_JOBS` permanecieron pausados durante las pruebas de exposición.

---

## 5. Pruebas ejecutadas y pendientes

- **Ejecutadas y aprobadas en esta continuidad (2026-12-26):** `npm run lint` (`165` archivos OK), `npm run db:check` (esquema `AuraMotorsDB` OK), inspección SQL `BEGIN READ ONLY`, validación de respaldos (`git bundle verify`, `pg_restore --list`) y restauración íntegra en `AuraMotorsDB_restore_test`.
- **Pendientes de re-ejecutar sobre la rama actual (en base QA aislada, como `AuraMotorsDB_restore_test`):**
  - `npm run db:smoke`, `test:commercial`, `test:operations`, `test:reports`, `test:rewards`, `test:reservation-advisors`, `test:ampliacion`, `test:ateliers`, `scripts/test-worker-origin-guards.mjs` y `scripts/test-workers-integration.mjs`.
  - Verificación externa en URL pública desde otro dispositivo/red (`CP-034`).

---

## 6. Próximas tareas priorizadas y cómo retomar sin perder contexto

1. **Revisar y confirmar la documentación de Fase 5** en `antigravity/continuidad-20261226` (commit documental dedicado).
2. **Corregir los bugs confirmados de prioridad alta** (tema en Mi Aura, simulador financiero público con promociones, redondeo a centavos y consulta duplicada en `employee.js`, mensaje `10 MB` en `admin.js`).
3. **Ejecutar la batería completa de QA** sobre `AuraMotorsDB_restore_test` (o copia QA dedicada) tras las correcciones.
4. **Limpiar y alinear documentación/scripts:** actualizar `README.md`, `docs/GUIA_DE_MIGRACIONES.md` y decidir el destino del backend legado JSON + `tests/*.test.js` y de los archivos `.bak`/`financing-debug.log`.
5. **Cerrar despliegue independiente:** aprovisionar origen HTTPS permanente fuera de la PC, reactivar `AURA_BACKGROUND_JOBS` y completar `CP-034`.

### Cómo retomar inmediatamente en la siguiente sesión
1. Leer en orden: `HANDOFF.md` → `AuraMotors.md` → `ARCHITECTURE.md` → `PROGRESS.md`.
2. Verificar rama y estado: `git -c safe.directory=<ruta-del-repositorio> status -sb`.
3. Verificar salud local: `npm.cmd run db:check` y `npm.cmd run lint`.
4. Trabajar siempre sobre `antigravity/continuidad-20261226` (o una subrama) y probar escrituras solo contra una base QA aislada.
