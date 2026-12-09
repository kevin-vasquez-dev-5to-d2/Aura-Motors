# REFERENCIAS VISUALES Y DIRECCIÓN DE DISEÑO — AURA MOTORS

> **Nota de auditoría (Sección 0.1 y 9):** La carpeta externa `Aura_Motors_Referencias_SVG/` y el archivo `Aura_Motors_SVG_Completos.zip` no se encontraron adjuntos en el entorno local. En cumplimiento estricto de las instrucciones del Prompt Maestro, se generaron **56+ maquetas vectoriales SVG originales estructuradas** en `design/svg_referencias/` (con `INDICE_REFERENCIAS.json` y `GALERIA.html`) antes de construir las nuevas pantallas, y **no** se expone esa carpeta de diseño por HTTP (`server.js` bloquea `/design/`).

## 1. Sistema Visual Unificado
- **Oscuro Principal (Público, Aura Studio, Admin, Showroom):** `#060607` (void), `#111113` (carbon), `#1A1A1E` (elevated), `#27272D` (hairline), texto `#FBFBFD` / `#9E9EA7`, acento **Rosso Scuderia `#DA291C`**, certificación **Giallo `#FFC000`**.
- **Claro Editorial (Mi Aura, Employee Workspace, Comparador):** `#F3F4F6` / `#FFFFFF` / `#F8F9FA`, bordes `#DCE1E6`, tinta `#1C2026` / `#5F6672`, acento `#BF292D` / `#DA291C`.
- **Tipografías y Precisión Numérica:** `Rajdhani` / `Plus Jakarta Sans` en títulos, `Inter` / `Public Sans` en lectura, `JetBrains Mono` en códigos, precios, cuotas, VIN y métricas con `tabular-nums`.

## 2. Catálogo de Referencias por Dominio Funcional

| Área | Pantallas | Ruta SVG Original | Referencia de Industria | Principios Aplicados | Desktop / Móvil | Estado |
|---|---|---|---|---|---|---|
| Pública | Home, Catálogo, Nuevos, Usados, Comparador, Nosotros, Contacto | `design/svg_referencias/01_Publica/54_Catalogo_Detalle_Multimedia.svg` | Porsche, Ferrari, Lamborghini, Pagani, Apple, Edmunds | Fotografía real protagonista, sin renders ficticios, contraste WCAG AA, sin scroll secuestrado | `1440×900` / `390×844` | Implementado y unificado |
| Pública | Aura Studio (Selección, Exterior, Interior, Equipamiento, Resumen) | `design/svg_referencias/01_Publica/01_*` .. `05_*` | Porsche Car Configurator, BMW, Bentley, Ferrari | Flujo en 5 pasos, panel derecho compacto de opciones con reglas y precio en vivo desde servidor | `1440×900` / `390×844` | SVG creado -> En implementación |
| Pública | Auth Verificación / Recuperación | `design/svg_referencias/01_Publica/53_Auth_Verificar_Recuperar.svg` | Apple Account | Flujo seguro sin enumeración, visibilidad toggleable (`ojito`), confirmación por token hash | `1440×900` / `390×844` | SVG creado -> En implementación |
| Cliente (`Mi Aura`) | Overview, Garaje, Favoritos, Suscripciones, Citas/Calendario, Seguimiento, Cotizaciones PDF, Financiamiento, Trade-In, Mensajes, Posventa, Configuraciones, Lista de Espera, Comparaciones | `design/svg_referencias/02_Cliente/*.svg`, `05_Modulos_previos_verificar/28_*`, `29_*`, `50_*` | My Porsche, My BMW, Genesis Owners, Tesla Delivery, Apple Order, Calendly | Sidebar agrupada + barra inferior móvil, cero métricas administrativas o telemetría vehicular falsa | `1440×900` / `390×844` | SVG creado -> En implementación |
| Empleado (`Employee Workspace`) | Inicio, Inventario, CRM, Consultas, Agenda/Reservas, Ventas, Financiamiento, Oportunidades Kanban/Tabla, Autorizaciones, Recepción, Pruebas Manejo, Aura Showroom, Reactivación, Transferencias, Conocimiento, Comparaciones, Lista de Espera | `design/svg_referencias/03_Empleado/*.svg` | Attio, Linear, HubSpot, Waitwhile, Qminder, Fleetio, ALLDATA, Škoda Digital Showroom, Notion/GitBook | Densidad operativa compacta, expediente 360°, Showroom sin costos ni datos privados ajenos | `1440×900` / `390×844` | SVG creado -> En implementación |
| Admin (`Panel Administrativo`) | Dashboard, Inventario, Vehículos, Peritajes, CRM, Citas, Reservas, Ventas, Financiamiento, Proveedores, Compras, Gastos, Rentabilidad, Comisiones, Traslados, Entregas, Trade-In, Promociones, Posventa, Usuarios RBAC, Reportes, Auditoría, Configurador Admin, Supervisión, Autorizaciones, Demanda, Conocimiento Editor, Transferencias | `design/svg_referencias/04_Admin/*.svg`, `05_Modulos_previos_verificar/30..36`, `51`, `52`, `55`, `56` | Stripe Dashboard, Power BI, Odoo, Shopify Admin, Akeneo, Salesforce, Teams Approvals | Control financiero, trazabilidad transaccional, aprobación centralizada sin autoaprobación | `1440×900` / `1366×768` | SVG creado -> En implementación |

## 3. Reglas de Honestidad Multimedia y Datos
- Ningún archivo SVG de referencia se expone al público ni sustituye HTML/CSS responsive real (CSS Grid / Flexbox).
- No se simulan vistas 360° o sonidos de motor sintéticos si la unidad no posee media real vinculada en catálogo.
