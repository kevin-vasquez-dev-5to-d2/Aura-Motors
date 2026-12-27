# GUÍA DE MIGRACIONES Y PUESTA EN MARCHA POSTGRESQL (WINDOWS & LINUX)

> **Fuente de verdad:** Actualizada según el código vigente en [`scripts/migrate.js`](../scripts/migrate.js), [`server/postgres/schema.js`](../server/postgres/schema.js), [`server/db.js`](../server/db.js) y [`server/postgres/routes/auth.js`](../server/postgres/routes/auth.js).

---

## 1. Requisitos previos reales

- **Node.js:** `>= 20` (verificado en `v24.21.0`).
- **PostgreSQL:** `18.x` en entorno local (compatible con `17.x` en la nube) con las extensiones `pgcrypto`, `plpgsql` y `unaccent`.
- **Archivo `.env`:** Creado a partir de [`.env.example`](../.env.example) y mantenido siempre fuera de Git.
  - Variables mínimas en local: `DATABASE_URL` **o** `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL=false`, `AURA_DB_EXPECTED_NAME=AuraMotorsDB`, `APP_URL=http://localhost:3000`.
  - *Nota:* El backend PostgreSQL **no utiliza `SESSION_SECRET`**; las sesiones generan tokens aleatorios cuyo hash SHA-256 se almacena en `sesiones_usuario`.

---

## 2. Cómo funciona realmente `scripts/migrate.js`

- **Tabla de control:** `public.aura_migraciones` (columna `version`), **no** `schema_migrations`.
- **Validación previa (`inspectExistingSchema()`):** Antes de aplicar nada, [`scripts/migrate.js`](../scripts/migrate.js) verifica que:
  1. La base conectada coincida con `AURA_DB_EXPECTED_NAME` (por defecto `AuraMotorsDB`).
  2. Existan registradas en `aura_migraciones` las migraciones históricas **`02` hasta `30`**.
- **Rango aplicado por `npm run db:migrate`:** Aplica de forma idempotente y transaccional (con `SET LOCAL lock_timeout = '3s'` y `pg_advisory_xact_lock(84721063)`) únicamente los scripts **`31` a `43`**:

| Archivo en `database/` | Alcance principal |
|---|---|
| `31-conversaciones-integradas.sql` | Conversaciones integradas y enlace con `mensajes_cliente`. |
| `32-financiamiento-por-precio.sql` | Función `public.fn_calcular_financiamiento_por_precio(numeric, numeric, smallint)`. |
| `33-venta-financiamiento.sql` | Columna `ventas.financiamiento_id`. |
| `34-financiamiento-oportunidad.sql` | Relación `fk_financiamiento_oportunidad` en `simulaciones_financiamiento`. |
| `35-ubicaciones-ateliers.sql` | Coordenadas, municipio, sector, `google_place_id` y `foto_url` en `sedes_ateliers`. |
| `36-studio-personalizaciones.sql` | Ampliación de personalizaciones de Aura Studio. |
| `37-aura-rewards.sql` | Tablas y vistas de Aura Rewards (`rewards_ledger`, `rewards_balances`, `rewards_redemptions`, etc.). |
| `38-asignacion-reservas.sql` | `historial_asignacion_reservas`, `asesores_contacto_comercial` y `notificaciones.destinatario_id`. |
| `39-lead-scoring.sql` | Modelo y vista `lead_scoring_eventos`. |
| `40-aura-automations.sql` | Motor y registro `aura_automatizaciones`. |
| `41-aura-experience.sql` | Encuestas NPS y vista `aura_encuestas_operaciones`. |
| `42-aura-intelligence.sql` | Demanda e indicadores (`aura_demanda_eventos`, `aura_conversion_citas`). |
| `43-reinicio-bloqueo-autenticacion.sql` | Corrección de `fn_trg_bloquear_por_intentos_fallidos()` tras recuperación de contraseña. |

---

## 3. Brecha histórica `08`–`30` y reconstrucción desde respaldo post-43

Actualmente la carpeta `database/` contiene `01-esquema.sql` a `07-studio-crm-avanzado.sql` y salta directamente a `31-conversaciones-integradas.sql` hasta `43-reinicio-bloqueo-autenticacion.sql`:
- **Los scripts `08` a `30` no existen en el repositorio** (y en `aura_migraciones` figuran versiones históricas `06-tipos-cita.sql` y `07-correo-consultas.sql` distintas a `06-mi-aura-operaciones.sql` y `07-studio-crm-avanzado.sql`).
- Por este motivo, **no es posible reconstruir una base de datos vacía desde cero usando únicamente `npm run db:migrate`**.

### Cómo levantar una base nueva o de QA (procedimiento verificado)
Mientras no se recuperen las migraciones `08`–`30`, reconstruye cualquier entorno nuevo o base QA restaurando el respaldo binario validado post-migración 43 (`AuraMotorsDB-post43.dump`, almacenado fuera del repositorio):

1. Valida el respaldo antes de restaurar:
   ```powershell
   pg_restore --list "<ruta_al_respaldo>/AuraMotorsDB-post43.dump"
   ```
2. Crea una base de datos **distinta** y dedicada (nunca sobrescribas la base principal):
   ```sql
   CREATE DATABASE "AuraMotorsDB_qa" WITH ENCODING 'UTF8';
   ```
3. Restaura el respaldo en esa base nueva:
   ```powershell
   pg_restore --no-owner --exit-on-error -d AuraMotorsDB_qa "<ruta_al_respaldo>/AuraMotorsDB-post43.dump"
   ```
4. Ajusta `DB_NAME` / `AURA_DB_EXPECTED_NAME` (o `DATABASE_URL`) en tu entorno hacia la base destino y verifica:
   ```powershell
   npm.cmd run db:check
   ```

---

## 4. Operación sobre una base existente

Cuando `AuraMotorsDB` ya existe con su historial `02`–`30` (o posterior):

```powershell
npm.cmd install
npm.cmd run db:migrate
npm.cmd run db:check
npm.cmd run db:smoke
```

- `npm.cmd run db:migrate`: verifica el historial y aplica solo las migraciones pendientes dentro de `31`–`43`.
- `npm.cmd run db:check`: ejecuta `inspectExistingSchema({ current: true })` y consulta el catálogo publicado en una transacción `BEGIN READ ONLY`.
- `npm.cmd run db:smoke` (equivalente a `npm.cmd test`): ejecuta `scripts/smoke.js` en modo `default_transaction_read_only=on`, comprobando endpoints `GET` de `ADMIN`, `ASESOR_CONCIERGE` y `CLIENTE_VIP` y redirecciones de portales.

---

## 5. Autenticación y alta de cuentas (comportamiento actual)

> **Corrección sobre documentación previa:** Ya **no existen** `/login.html`, `POST /api/auth/bootstrap-admin`, `npm run db:admin` ni `npm run db:import-json` en `package.json`. El endpoint `GET /api/auth/setup-status` devuelve siempre `{ needsInitialAdmin: false, postgresConfigured: true, bootstrapMethod: null }`.

Flujos reales implementados en [`server/postgres/routes/auth.js`](../server/postgres/routes/auth.js) y [`server/postgres/routes/admin.js`](../server/postgres/routes/admin.js):
- **Registro de clientes (`POST /api/auth/register`):** Ejecuta `sp_registrar_usuario`, marca la cuenta como verificada de inmediato, procesa referido si aplica y abre sesión con cookie `aura_sid`.
- **Inicio y cierre de sesión (`POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`):** Delegan en `sp_iniciar_sesion` y `sp_cerrar_sesion`.
- **Verificación y recuperación de contraseña:** `POST /api/auth/verify`, `POST /api/auth/resend`, `POST /api/auth/recover` (alias `/forgot-password`), `GET /api/auth/reset-password/verify`, `POST /api/auth/reset` (alias `/reset-password`) y `POST /api/auth/change-password`.
- **Creación y gestión de cuentas administrativas o de personal:** Se realiza desde el Panel Admin (`admin.html`) mediante `POST /api/admin/users` y `PATCH /api/admin/users/:id` con una cuenta `ADMIN` autenticada (las contraseñas se cifran en PostgreSQL con `crypt(..., gen_salt('bf', 12))`).
- **Base restaurada desde respaldo:** El respaldo `AuraMotorsDB-post43.dump` ya incluye los roles (`ADMIN`, `INSPECTOR_TECNICO`, `ASESOR_CONCIERGE`, `CLIENTE_VIP`), permisos y cuentas existentes del entorno.

---

## 6. Nota técnica sobre `fn_calcular_financiamiento_por_precio`

La función `public.fn_calcular_financiamiento_por_precio(numeric, numeric, smallint)` (migración `32`) recibe un precio validado por el servidor, consulta el plan activo en `RD`, valida la entrada inicial mínima y máxima, admite tasa `0` y devuelve la cuota mensual redondeada a pesos completos cuando aplica interés. El cálculo por vehículo (`fn_calcular_cuota_financiamiento`) sigue existiendo en PostgreSQL.
