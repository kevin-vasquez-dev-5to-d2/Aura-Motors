# MATRIZ DE PERMISOS RBAC — AURA MOTORS

## Flujos vigentes

| Acción | Permiso y alcance |
|---|---|
| Cotizar | `cotizaciones:gestionar`. El asesor trabaja su cartera y expediente. |
| Solicitar condición especial | `autorizaciones:solicitar`. Solo se vincula al borrador u oportunidad del solicitante. |
| Resolver autorización | `autorizaciones:resolver`. Otra persona autorizada debe resolver. |
| Aceptar o rechazar cotización | Cliente propietario con `cotizaciones:leer` en una cotización vigente y emitida. |
| Cerrar venta | `sales:create`. Asesor del expediente o administración. |
| Gestionar estado bancario | `financing:write`. Asesor del cliente o administración. El crédito utilizado queda protegido. |
| Configurar Studio | `studio:gestionar`, aplicado por el servidor. |
| Registrar lista de espera | `espera:gestionar` para el asesor de la cartera o para administración. |

---


Definida en `server/auth.js` (`ROLES_CATALOG`, `PERMISSIONS_CATALOG`, `ROLE_PERMISSIONS`) y reflejada en las tablas PostgreSQL `roles`, `permisos` y `rol_permisos`.

---

## 1. Roles y Redirección de Acceso

| Código de Rol | Nivel Privilegio | Portal Destino (`/login`) | Alcance General |
|---|---:|---|---|
| `ADMIN` | 10 | `/admin.html` | Control absoluto de plataforma, RBAC, finanzas, inventario, compras, rentabilidad, Studio, supervisión y auditoría. |
| `INSPECTOR_TECNICO` | 6 | `/admin.html` | Certificación de peritaje 150 puntos, edición técnica de inventario, lectura de citas, pruebas de manejo y trade-in. |
| `ASESOR_CONCIERGE` | 5 | `/empleado.html` | Employee Workspace independiente: cartera CRM propia + leads sin asignar, pipeline, showroom sanitizado, pruebas, citas, ventas y mensajería. |
| `CLIENTE_VIP` | 1 | `/mi-aura.html` | Portal privado Mi Aura con aislamiento estricto por propietario (`client:self`). |

---

## 2. Matriz Detallada de Permisos por Módulo

| Permiso (`clave`) | Módulo | ADMIN | INSPECTOR | ASESOR | CLIENTE_VIP |
|---|---|:---:|:---:|:---:|:---:|
| `public:read` | Portal Público | ✓ | — | — | ✓ |
| `client:self` | Mi Aura | ✓ | — | — | ✓ |
| `contacto:crear`, `reserva:crear`, `reserva:cancelar` | Contacto / Reservas | ✓ | — | ✓ | ✓ |
| `employee:workspace`, `employee:reports:self`, `employee:profile:self` | Employee Workspace | ✓ | — | ✓ | — |
| `dashboard:read` | Dashboard | ✓ | ✓ | ✓ | — |
| `inventory:read` / `vehicles:read` | Inventario | ✓ / ✓ | ✓ / ✓ | ✓ / ✓ | — |
| `inventory:write` / `vehicles:update` / `vehiculo:gestionar` | Edición Técnica | ✓ | ✓ | — | — |
| `vehicles:create` / `vehicles:publish` / `vehicles:delete` | Gobierno Catálogo | ✓ | — | — | — |
| `peritaje:certificar` | Peritaje 150 Pts | ✓ | ✓ | — | — |
| `clients:read` / `clients:write` | Clientes CRM | ✓ | — | ✓ | — |
| `inquiries:read` / `inquiries:write` | Consultas y Mensajes | ✓ | — | ✓ | — |
| `appointments:read` / `appointments:write` | Citas | ✓ | ✓ (read) | ✓ | — |
| `reservations:read` / `reservations:write` | Reservas | ✓ | — | ✓ | — |
| `sales:read` / `sales:create` | Ventas | ✓ | — | ✓ | — |
| `financing:read` / `financing:write` | Financiamiento | ✓ | — | ✓ | — |
| `suppliers:read` / `suppliers:write` | Proveedores | ✓ | — | — | — |
| `purchases:read` / `purchases:write` | Compras | ✓ | — | — | — |
| `expenses:read` / `expenses:write` | Gastos | ✓ | — | — | — |
| `profitability:read` | Rentabilidad Neta | ✓ | — | — | — |
| `commissions:read` / `commissions:write` | Comisiones y Metas | ✓ | — | `read` | — |
| `transfers:read` / `transfers:write` | Traslados Sedes | ✓ | — | — | — |
| `deliveries:read` / `deliveries:write` | Entregas | ✓ | — | ✓ | — |
| `tradein:read` / `tradein:write` | Trade-In | ✓ | `read` | ✓ | — |
| `promotions:read` / `promotions:write` | Promociones | ✓ | — | `read` | — |
| `aftersales:read` / `aftersales:write` | Posventa | ✓ | — | ✓ | — |
| `studio:admin` | Configurador Admin | ✓ | — | — | — |
| `opportunities:read` / `opportunities:write` | Pipeline Oportunidades | ✓ | — | ✓ | — |
| `authorizations:request` | Solicitar Descuento | ✓ | — | ✓ | — |
| `authorizations:approve` | Aprobar Descuento | ✓ (no propio) | — | — | — |
| `reception:write` | Recepción Showroom | ✓ | — | ✓ | — |
| `testdrives:write` | Pruebas de Manejo | ✓ | ✓ | ✓ | — |
| `showroom:present` | Digital Showroom | ✓ | — | ✓ | — |
| `filetransfers:request` / `filetransfers:approve` | Transferencia Expediente | ✓ / ✓ | — | `request` | — |
| `knowledge:read` / `knowledge:write` | Base de Conocimiento | ✓ / ✓ | `read` | `read` | — |
| `demand:read` | Demanda No Satisfecha | ✓ | — | — | — |
| `reports:read` / `reports:export` | Reportes & CSV | ✓ | — | — | — |
| `users:read` / `users:write` | Usuarios & RBAC | ✓ | — | — | — |
| `audit:read` / `settings:read` / `settings:write` | Auditoría y Config | ✓ | `settings:read` | — | — |

---

## 3. Controles Internos Adicionales
- **Segregación de funciones en autorizaciones:** Ningún usuario (incluido `ADMIN`) puede aprobar ni rechazar una solicitud cuya `requestedByUserId` coincida con su propio `req.user.id` (`HTTP 403`).
- **Protección del último administrador:** El servidor impide desactivar, degradar o eliminar al usuario autenticado actual o al último usuario `ADMIN` activo (`HTTP 409`).
- **Aislamiento de Showroom y Mi Aura:** `GET /api/empleado/showroom` nunca expone `acquisitionCostRd`, `purchaseCostRd`, `netMarginRd` ni `commissionRd`; `/api/mi-aura/*` restringe toda lectura y modificación al titular de la cuenta.

## Centro de reportes, ateliers y documentos

| Acción | Control aplicado |
| --- | --- |
| Leer o exportar reportes administrativos | reports:read y reports:export, respectivamente |
| Reportes de empleado | employee:reports:self y alcance obligatorio por el identificador de la sesión |
| Consultar o guardar configuración de ateliers | settings:read y settings:write, respectivamente |
| Documentos de Mi Aura | atencion:propia y titularidad del registro |
| Expediente interno de venta | sales:read en la ruta administrativa |
