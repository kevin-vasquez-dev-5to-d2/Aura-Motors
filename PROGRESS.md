# PROGRESS.md — Estado Real de Funcionalidades de Aura Motors

> **Última actualización:** 2026-12-26 · **Rama:** `antigravity/continuidad-20261226`
> **Criterio de clasificación:** Solo se marca `COMPLETADA Y VERIFICADA` aquello comprobado directamente en el entorno actual. Los módulos probados en ciclos previos de QA (registrados en [`docs/IMPLEMENTACION_FINAL/05_PRUEBAS_IMPLEMENTACION.md`](docs/IMPLEMENTACION_FINAL/05_PRUEBAS_IMPLEMENTACION.md)) que aún no se re-ejecutaron en esta etapa de continuidad se clasifican como `IMPLEMENTADA, NO VERIFICADA` o `INCOMPLETA` si presentan defectos conocidos en código.

**Estados válidos:** `COMPLETADA Y VERIFICADA` · `IMPLEMENTADA, NO VERIFICADA` · `EN DESARROLLO` · `INCOMPLETA` · `PENDIENTE` · `BLOQUEADA`

---

## 1. Infraestructura, continuidad y base de datos

| Área / Funcionalidad | Estado | Evidencia / Observaciones |
|---|---|---|
| Sintaxis JS/MJS del repositorio (`npm run lint`) | **COMPLETADA Y VERIFICADA** | `165` archivos verificados sin errores de sintaxis (2026-12-26). |
| Esquema PostgreSQL local (`AuraMotorsDB`, PG 18.6) | **COMPLETADA Y VERIFICADA** | `npm run db:check` + inspección `BEGIN READ ONLY`: `119` tablas, `19` vistas, `67` funciones, `10` SPs, `30` triggers, `274` índices, `266` FKs validadas, `42` migraciones (`02`–`43`), `13` vehículos publicados. |
| Respaldo íntegro + prueba de recuperación (Fase 2 y Fase 3) | **COMPLETADA Y VERIFICADA** | Bundle Git + patch (`50` modificados) + `47` sin seguimiento + ignorados + `AuraMotorsDB-post43.dump` restaurado en `AuraMotorsDB_restore_test` con `0` diferencias. |
| Consolidación Git en `antigravity/continuidad-20261226` | **COMPLETADA Y VERIFICADA** | `5` commits atómicos (`6691bf9`..`0dc5a92`), `97` archivos clasificados, `main` intacta en `e785368`. |
| Pasarela Cloudflare Workers + origen Express (`workers/origin.mjs`) | **IMPLEMENTADA, NO VERIFICADA** | Código y scripts de QA consolidados; verificación previa en Wrangler/workerd documentada el 09–10/12/2026, pendiente re-verificación actual. |
| Conexión Express → Supabase (PG 17.12, rol `aura_app`, TLS `verify-full`) | **IMPLEMENTADA, NO VERIFICADA** | Documentada en [`ESTADO_SUPABASE.md`](ESTADO_SUPABASE.md); no auditada directamente en esta sesión. |
| Reproducibilidad del esquema desde cero en `database/` | **INCOMPLETA** | Faltan scripts históricos `08`–`30` en `database/`; actualmente se depende del dump base (`AuraMotorsDB-post43.dump`). |
| Origen HTTPS permanente independiente de la PC local | **PENDIENTE** | Actualmente el origen Express en producción depende de la PC local y túnel temporal `aura-motors-pc`. |
| Verificación en producción desde otro dispositivo/red (`CP-034`) | **PENDIENTE** | Pendiente según [`CHECKLIST_IMPLEMENTACION.md`](CHECKLIST_IMPLEMENTACION.md) y reactivación de `AURA_BACKGROUND_JOBS`. |

---

## 2. Portales y módulos funcionales

| Módulo / Portal | Estado | Observaciones verificadas en código |
|---|---|---|
| Portal Público (Home, Catálogo, Ficha, Comparador, Nosotros, Contacto, Ateliers) | **IMPLEMENTADA, NO VERIFICADA** | Migrado a Tailwind compilado (`css/utilidades.css`). Evidencia previa de QA en Chrome `1366px`/`390px`. |
| Aura Studio (Configurador 5 pasos + reglas de compatibilidad) | **IMPLEMENTADA, NO VERIFICADA** | Backend `studio.js`/`studio-web.js` y frontend `js/studio.js` integrados. |
| Autenticación, registro inmediato, bloqueo 5 intentos (migración 43) y RBAC | **IMPLEMENTADA, NO VERIFICADA** | SPs en PostgreSQL + migración `43` aplicada + `sessionRevision` en `js/auth.js`. |
| Simulador financiero público (`POST /api/public/financing-simulations`) | **INCOMPLETA** | **Bug confirmado:** calcula sobre `vehiculos.precio_rd` (vía `fn_calcular_cuota_financiamiento`) ignorando promociones activas mostradas en el catálogo. |
| Mi Aura — Portal cliente (`CLIENTE_VIP`) | **INCOMPLETA** | Módulos comerciales/posventa/garaje implementados, pero **bug confirmado** en persistencia de tema: `js/mi-aura/app.js` envía `{ themePreference }` a `PATCH /api/auth/preferences` que espera `req.body.theme` (`400` silencioso). |
| Employee Workspace — CRM, Oportunidades, Cotizaciones, Autorizaciones, Ventas | **INCOMPLETA** | Flujo completo implementado con segregación de funciones, pero presenta: (1) comparación de flotantes sin redondeo a centavos en cierre financiado (`employee.js:658`), (2) validación duplicada de oportunidad en `/financing/simulate`, y (3) bloqueo `400` al simular financiamiento sobre cotizaciones con crédito Trade-In o separación. |
| Panel Admin Enterprise (Inventario, Peritaje, Compras, Rentabilidad, Reportes, Usuarios, Auditoría) | **IMPLEMENTADA, NO VERIFICADA** | Completo en código y con QA previo (`test:operations`, `test:reports`). Detalle menor en `admin.js:58`: mensaje dice `20 MB` cuando el límite real es `10 MiB`. |
| Ampliación comercial (Lead Scoring, Customer 360, Aura Automations, Aura Experience, Aura Intelligence) | **IMPLEMENTADA, NO VERIFICADA** | Migraciones `39`–`42` confirmadas en `AuraMotorsDB`; pendiente re-ejecutar `test:ampliacion` en copia QA. |
| Aura Rewards y Asignación automática de asesores en reservas | **IMPLEMENTADA, NO VERIFICADA** | Migraciones `37`–`38` confirmadas en `AuraMotorsDB`; pendiente re-ejecutar `test:rewards` y `test:reservation-advisors`. |
| Pruebas de integración en `tests/*.test.js` | **INCOMPLETA** | Las 6 suites prueban el backend legado JSON (`server/routes.js`), no el backend PostgreSQL activo (`server/postgres/`). |

---

## 3. Historial resumido de hitos previos

- **2026-12-07:** Ampliación comercial completada (migraciones `39`–`42`: Lead Scoring, Customer 360, Automations, Experience, Intelligence).
- **2026-12-09 / 12-10:** Integración Cloudflare Workers + origen Express + Supabase (`verify-full`, rol `aura_app`), migración `43` (reinicio de bloqueo de autenticación), migración a Tailwind local y QA en copias aisladas.
- **2026-12-26 (Fases 0–5):** Auditoría inicial, respaldo completo verificado, prueba exitosa de recuperación en copia temporal y `AuraMotorsDB_restore_test`, consolidación en 5 commits atómicos en `antigravity/continuidad-20261226` y documentación maestra.
