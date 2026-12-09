# DOCUMENTACIÓN DE API REST & SSE — AURA MOTORS

## Rutas operativas del corte actual

- `GET /api/cotizaciones/opciones` devuelve clientes, unidades, monedas y oportunidades compatibles.
- `POST /api/cotizaciones` crea un borrador. `oportunidad` vincula un expediente compatible en la misma transacción.
- `PUT /api/cotizaciones/:id`, `POST /api/cotizaciones/:id/autorizacion` y `POST /api/cotizaciones/:id/acciones` editan condiciones, aplican autorizaciones y ejecutan transiciones.
- `GET /api/cotizaciones/:id/pdf` devuelve el documento con los permisos de la cotización.
- `GET/POST /api/autorizaciones`, `GET /api/autorizaciones/opciones` y `PATCH /api/autorizaciones/:id` son las rutas de solicitud, historial y resolución.
- `POST /api/empleado/financing/simulate` calcula precio negociado, promocional o de inventario y persiste si `save` es verdadero. Para un cliente exige un expediente de oportunidad al guardar.
- `GET /api/empleado/sale-opportunities` y `GET /api/admin/sale-opportunities` consultan el expediente para el par `clientId` y `vehicleId`. Las rutas `POST …/sales` aplican el mismo cierre.
- `POST /api/lista-espera/registrar` registra una solicitud para un cliente de la cartera. `POST /api/comparaciones-comerciales` admite publicación atómica con `publicar: true`.
- `/api/configurador/admin` usa las unidades del inventario, sus opciones y sus relaciones de compatibilidad. Las secciones históricas de la API describen otras versiones de exportación.

---


Base URL local por defecto: `http://localhost:3000/api`  
Autenticación: Cookie `aura_sid` (`HttpOnly`, `SameSite=Lax`, firmada HMAC-SHA256) y/o cabecera `Authorization: Bearer <token>`. Toda petición mutante (`POST`, `PUT`, `PATCH`, `DELETE`) valida `Origin`/`Referer` contra el host activo (`403 FORBIDDEN_ORIGIN`).

---

## 1. Autenticación, Sesiones y Cuentas (`/api/auth/*`)

| Método | Ruta | Acceso | Descripción / Respuesta |
|---|---|---|---|
| `GET` | `/api/auth/status` | Público | Indica si existe al menos un usuario (`needsAdminBootstrap`), disponibilidad SMTP y estado de BD. |
| `POST` | `/api/auth/bootstrap-admin` | Público (solo si 0 usuarios) | Crea el primer `ADMIN` (`201`). Devuelve `409` si ya existe administrador. |
| `POST` | `/api/auth/register` | Público | Registra `CLIENTE_VIP` (`201`) o reenvía verificación (`200 pendingVerification: true`) sin sobreescribir clave ni duplicar CRM. |
| `POST` | `/api/auth/login` | Público | Autentica por correo/contraseña, emite `aura_sid` y retorna `{ user, redirectTo }`. |
| `POST` | `/api/auth/logout` | Autenticado | Revoca sesión y limpia cookie `aura_sid`. |
| `GET` | `/api/auth/me` | Autenticado / Anónimo | Retorna usuario autenticado, permisos y `redirectTo`. |
| `POST` | `/api/auth/verify-email` | Público | Verifica correo electrónico mediante token emitido por correo/admin. |
| `POST` | `/api/auth/resend-verification` | Público | Reenvía token de verificación para cuentas pendientes. |
| `POST` | `/api/auth/forgot-password` | Público | Genera token de recuperación (`15 min`) y dispara correo SMTP si está configurado. |
| `POST` | `/api/auth/reset-password` | Público | Restablece contraseña validando token activo y lo revoca inmediatamente (`200`). |
| `PUT` | `/api/auth/preferences` | Autenticado | Guarda preferencia de tema claro/oscuro en `preferencias_usuario`. |

---

## 2. Portal Público & Aura Studio (`/api/public/*`, `/api/configurador/*`)

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| `GET` | `/api/public/vehicles` | Público | Catálogo de unidades publicadas y disponibles (`estado_operativo` distinto de `Vendido`, `Oculto`, `En Tránsito`), con multimedia (`audios`, `videos`). |
| `GET` | `/api/public/vehicles/:id` | Público | Detalle completo de vehículo y suma de vista real. |
| `POST` | `/api/public/inquiries` | Público | Registra consulta comercial o solicitud de prueba/contacto CRM. |
| `POST` | `/api/public/financing/simulate` | Público | Calcula cuota estimada (soporta tasa `0%`) y tabla referencial. |
| `GET` | `/api/configurador/modelos` | Público | Lista modelos configurables activos en Aura Studio. |
| `GET` | `/api/configurador/opciones?modelId=` | Público | Devuelve grupos, opciones asignadas, precios en RD$ y reglas de compatibilidad del modelo. |
| `POST` | `/api/configurador/calcular` | Público | Evalúa combinación en servidor; retorna desglose RD$/USD (`200`) o violaciones de compatibilidad (`409`). |
| `GET` | `/api/configurador/compartido/:token` | Público | Proyección sanitizada (sin datos personales del propietario) de configuración compartida (`404` si fue revocada). |

---

## 3. Portal Cliente Mi Aura (`/api/mi-aura/*`)
Requiere rol `CLIENTE_VIP` (o `ADMIN`) y aplica aislamiento estricto por propiedad (`clientId` / `userId`).

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/mi-aura/overview` | KPIs del cliente, próximas citas, alertas y operaciones activas. |
| `GET` | `/api/mi-aura/garage` | Unidades adquiridas y reservas activas vinculadas al cliente. |
| `GET`/`POST`/`DELETE` | `/api/mi-aura/favoritos` | Gestión idempotente de favoritos + `POST /api/mi-aura/favoritos/sync-guest`. |
| `GET`/`PUT`/`DELETE` | `/api/mi-aura/suscripciones-marcas` | Alertas gratuitas por marca (nuevos ingresos y bajadas de precio). |
| `GET` | `/api/mi-aura/calendario/disponibilidad` | Franjas horarias reales libres para vehículo y fecha. |
| `GET`/`POST`/`PATCH` | `/api/mi-aura/citas` | Consulta, agenda y cancela citas del cliente (5 tipos válidos). |
| `GET` | `/api/mi-aura/seguimiento` | Trazabilidad en 10 etapas de consultas, reservas, compras y entregas. |
| `GET` | `/api/mi-aura/cotizaciones` & `/:id/documento` | Lista cotizaciones recibidas y genera hoja HTML imprimible/PDF. |
| `GET`/`POST` | `/api/mi-aura/financiamiento` | Simulación con tabla de amortización y envío de solicitud vinculada a vehículo real. |
| `GET`/`POST`/`PATCH` | `/api/mi-aura/trade-in` & `/:id/offer` | Solicitud de retoma con hasta 6 fotos privadas y respuesta (`ACEPTAR` / `RECHAZAR`). |
| `GET`/`POST`/`DELETE` | `/api/mi-aura/configuraciones` | Configuraciones Aura Studio guardadas (al eliminar revoca `shareToken`). |
| `GET`/`POST`/`DELETE` | `/api/mi-aura/lista-espera` | Solicitudes en lista de espera por marca/modelo/presupuesto. |
| `GET` | `/api/mi-aura/comparaciones` | Comparativas enviadas por el asesor al cliente. |
| `GET`/`POST` | `/api/mi-aura/conversaciones` & `/:id/mensajes` | Mensajería privada Concierge Cliente <-> Asesor. |
| `GET`/`POST` | `/api/mi-aura/posventa` & `/:id/servicios` | Órdenes de mantenimiento y servicio posventa. |
| `GET`/`PATCH` | `/api/mi-aura/perfil` & `POST /perfil/password` | Actualización de perfil personal y cambio de contraseña. |

---

## 4. Employee Workspace (`/api/empleado/*`)
Requiere `employee:workspace` (`ASESOR_CONCIERGE` o `ADMIN`). Aplica ámbito propio de cartera y prospectos compartidos sin costos internos ni márgenes.

| Método | Ruta | Permiso Requerido | Descripción |
|---|---|---|---|
| `GET` | `/api/empleado/dashboard` | `employee:workspace` | Métricas personales, agenda y seguimiento diario. |
| `GET`/`POST`/`PATCH` | `/api/empleado/clients` & `/:id/notes` | `clients:read` / `clients:write` | Cartera CRM, expediente 360°, notas y follow-ups. |
| `GET`/`PATCH` | `/api/empleado/inquiries` | `inquiries:read` / `inquiries:write` | Inbox comercial y asignación (*claim*). |
| `GET`/`POST`/`PATCH` | `/api/empleado/appointments` | `appointments:read` / `appointments:write` | Agenda con detección de conflictos de horario. |
| `GET`/`POST`/`PATCH` | `/api/empleado/reservations` | `reservations:read` / `reservations:write` | Separaciones con vencimiento automático. |
| `GET`/`POST` | `/api/empleado/sales` | `sales:read` / `sales:create` | Cierre de venta comercial. |
| `POST` | `/api/empleado/financing/simulate` | `financing:write` | Simulador RD$/USD con tasa 0% y validación de vehículo para guardar. |
| `GET`/`POST`/`PATCH` | `/api/empleado/oportunidades` | `opportunities:read` / `write` | Pipeline Kanban/Tabla con motivo obligatorio al cerrar `PERDIDA`. |
| `GET`/`POST` | `/api/empleado/autorizaciones` | `authorizations:request` | Solicitud de descuentos >3% o condiciones especiales. |
| `GET`/`POST` | `/api/empleado/asistencia` | `reception:write` | Recepción en showroom (`PENDIENTE_LLEGADA`, `EN_ESPERA`, `ATENDIDO`, `NO_SHOW`). |
| `GET`/`POST`/`PATCH` | `/api/empleado/pruebas-manejo/*` | `testdrives:write` | Inicio (`start` bloqueando unidad en curso) y cierre (`finish` validando `kmFinal >= kmInitial`). |
| `GET` | `/api/empleado/showroom` | `showroom:present` | Catálogo sanitizado sin costos de adquisición, márgenes ni comisiones. |
| `GET`/`POST` | `/api/empleado/reactivacion` | `clients:read` / `write` | Clientes inactivos y registro/descarte de seguimiento. |
| `GET`/`POST` | `/api/empleado/transferencias` | `filetransfers:request` | Solicitud de transferencia de expediente a otro asesor. |
| `GET`/`POST` | `/api/empleado/conocimiento` | `knowledge:read` | Lectura de artículos publicados y favoritos personales. |
| `GET`/`POST` | `/api/empleado/comparaciones`, `/cotizaciones`, `/mensajes` | Varios (`clients:write`, `inquiries:write`) | Comparativas para clientes, cotizaciones (control >3%) y respuestas Mi Aura. |
| `GET` | `/api/empleado/notifications/stream` | `employee:workspace` | Stream SSE de notificaciones en tiempo real. |

---

## 5. Panel Admin Enterprise (`/api/admin/*`)

| Grupo | Rutas Clave | Permiso | Función Principal |
|---|---|---|---|
| **Vehículos & Media** | `/admin/vehicles`, `POST /admin/upload-image`, `POST /admin/vehicles/:id/media` | `vehicles:*` | CRUD inventario, validación binaria JPG/PNG/WebP (10 MiB / payload 15 MiB), audios y videos. |
| **Proveedores & Compras** | `/admin/suppliers`, `/admin/purchases` | `suppliers:*`, `purchases:*` | Proveedores fiscales y compra con ingreso atómico al inventario + bloqueo VIN duplicado. |
| **Gastos & Rentabilidad** | `/admin/expenses`, `/admin/profitability` | `expenses:*`, `profitability:read` | Registro de gastos y cálculo neto real (`venta - compra - gastos - comisión`). |
| **Comisiones & Metas** | `/admin/commissions`, `/admin/goals` | `commissions:*` | Generación sin duplicidad por venta (`409`), aprobación/liquidación y metas por asesor. |
| **Traslados & Entregas** | `/admin/transfers`, `/admin/deliveries` | `transfers:*`, `deliveries:*` | Traslados con estado `En Tránsito` y entregas vinculadas con checklist de 4 puntos. |
| **Trade-In, Promos, Posventa** | `/admin/trade-in`, `/admin/promotions`, `/admin/aftersales` | `tradein:*`, `promotions:*`, `aftersales:*` | Ofertas versionadas, reglas promocionales y órdenes de taller. |
| **Studio & Supervisión CRM** | `/admin/configurador/*`, `/admin/oportunidades`, `/admin/autorizaciones/:id`, `/admin/transferencias/:id`, `/admin/demanda`, `/admin/conocimiento`, `/admin/supervision-operativa` | `studio:admin`, `authorizations:approve`, `filetransfers:approve`, `demand:read`, `knowledge:write` | Gobierno del configurador, segregación de funciones en autorizaciones (`403` si autoaprueba), transferencia atómica de cartera, demanda deduplicada y base de conocimiento versionada. |
| **RBAC, Auditoría y CSV** | `/admin/users`, `/admin/reports/export.csv`, `/admin/audit`, `/admin/settings` | `users:*`, `reports:export`, `audit:read`, `settings:*` | Gestión de roles, protección del último `ADMIN`, CSV seguro anti-fórmula y bitácora. |

## Centro de Reportes, ateliers y documentos

- Administración usa GET /api/admin/reports/center, /catalog, /options, /print y /export/:format. Lectura y exportación usan reports:read y reports:export.
- Empleado usa las mismas rutas bajo /api/empleado/reports/center. El alcance de empleado se deriva de la sesión. Solo los informes personales disponibles se aceptan.
- Filtros de reportes: report, period, from, to, page, sort, group, grain y filtros declarados en /catalog. La vista previa entrega fingerprint para comprobar versiones al exportar.
- GET /api/public/ateliers devuelve sedes activas. GET, POST y PUT /api/admin/ateliers consultan y guardan ubicaciones con permisos de configuración.
- GET /api/mi-aura/documentos-comerciales y /:kind/:id comprueban la titularidad de los documentos. El expediente de venta interno exige sales:read.
