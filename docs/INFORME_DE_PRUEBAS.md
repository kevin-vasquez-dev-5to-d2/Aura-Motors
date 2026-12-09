# INFORME DE PRUEBAS Y EVIDENCIA TÉCNICA — AURA MOTORS

## Evidencia ejecutada el 29 de noviembre de 2026

| ID | Condiciones y pasos | Esperado y resultado | Estado |
|---|---|---|---|
| QA-C01 | Copia aislada con OP-3 y AC-1. Crear y editar el borrador, aplicar la autorización, consultar desglose, emitir y generar PDF. | Descuento RD$50,000, total RD$2,450,000 y PDF válido. PostgreSQL conservó el vínculo. | Aprobada |
| QA-C02 | Solicitar precio especial sobre otro borrador. Aprobar con Administración y aplicarlo. Intentar autoaprobación y reutilizar AC-1 en otra operación. | Precio especial aplicado solo al borrador autorizado. Autoaprobación y reutilización rechazadas. | Aprobada |
| QA-F01 | Aceptar el documento como cliente, financiar 20% a 48 meses y guardar. | Entrada RD$490,000, monto financiado RD$1,960,000, tasa 8.9%, cuota RD$48,682. El expediente guardó el precio comercial. | Aprobada |
| QA-F02 | Alterar precio y tasa, usar plazo inexistente y 99% de inicial. | HTTP 409 para cambios de precio o tasa, HTTP 400 para plan o inicial inválidos. | Aprobada |
| QA-V01 | Intentar cierre sin aceptación y sin aprobación. Aprobar con banco y cerrar desde Administración. | Rechazos previos, cierre único, crédito y asesor persistidos, oportunidad ganada y unidad vendida. | Aprobada |
| QA-V02 | Cerrar al contado con empleado y probar un precio distinto. Crear etapa de entrega y consultar Mi Garaje. | Rechazo de precio manipulado. Cierre válido, garaje y etapa visible para el propietario. | Aprobada |
| QA-R01 | Registrar vencimiento y calcular comisión de prueba en la copia. Intentar segunda comisión activa. | Reserva expirada y vehículo liberado. Segunda comisión rechazada. | Aprobada |
| QA-S01 | Configurar una unidad real en QA, agregar opciones, establecer incompatibilidad, guardar y compartir. | Dos opciones incompatibles obtuvieron 409. La configuración válida quedó visible por enlace. | Aprobada |
| QA-R02 | Publicar comparación y registrar demanda del cliente desde Employee Workspace. | Mi Aura mostró ambos registros propios. | Aprobada |
| QA-A01 | Autenticar con contraseña de prueba en la copia, comprobar cookie y cerrar sesión. | Cookie HttpOnly/SameSite=Lax, sesión válida y revocada al salir. | Aprobada |
| QA-UI01 | Comparar cotizador anterior y vigente en Edge a 1920, 1440, 1366, 1024, 768, 390 y 360 px, ambos temas. | 28 capturas. El formulario final cabe en los siete tamaños y no registró errores JavaScript. Axe no reportó incumplimientos A/AA en su alcance. | Aprobada |
| QA-N01 | Recorrer menús de tres roles y páginas públicas en navegador. | Se detectaron tres rutas 404 y se corrigieron. La pasada posterior recorrió 66 pantallas y selecciones sin errores JS ni respuestas API 4xx/5xx registradas. | Regresión verificada con evidencia de navegador |
| QA-UI02 | Completar los formularios reales en Edge como asesor y cliente sobre otra copia local. | Creación del borrador, vínculo OP-3, aplicación de AC-1, emisión y aceptación desde Mi Aura. PostgreSQL conservó el total y la aceptación. | Aprobada |
| QA-C03 | Pedir, aprobar y aplicar bonificación, separación, vigencia y accesorio. Simular rechazo, cancelación y vencimiento en QA. | Se conservaron condición, desglose e historial. La autorización vencida recibió HTTP 404 al intentar aplicarla. | Aprobada |
| QA-R03 | Crear reserva sobre la cotización aceptada desde el expediente. | La reserva confirmó el mismo vínculo en oportunidad y cotización. La unidad pasó a Reservado. | Aprobada |
| QA-F03 | Habilitar tasa 0 únicamente en una copia local y recalcular un crédito de 48 meses. | Cuota igual al principal dividido por plazo, con redondeo a centavos. Se verificó la conversión USD con el tipo configurado. | Aprobada |
| QA-O01 | Habilitar una cita de prueba en QA y registrar recepción, salida y regreso. | Transiciones guardadas. Se rechazó ausencia prematura, salto de estado, odómetro inferior, duplicado y fotos ajenas. | Aprobada |
| QA-O02 | Reactivar una negociación inactiva y programar una tarea. | Tarea persistida. Se rechazó otro asesor y la repetición de la evidencia. | Aprobada |
| QA-O03 | Transferir un expediente a otro asesor; probar omisión, autorización vigente, duplicado y permisos. | Administración aprobó el expediente válido. El nuevo asesor lo pudo consultar y el anterior dejó de tener acceso. | Aprobada |
| QA-O04 | Solicitar Trade-In, revisar fotografías, valorar, ofertar, aceptar y vincular a una compra. | El importe de la oferta se mostró al cliente, con historial interno reservado. Se rechazó la versión desactualizada. | Aprobada |
| QA-O05 | Asociar un PDF generado por el cotizador a una venta y descargarlo desde Mi Aura. | Contenido idéntico al original. Se rechazó un archivo inválido y el acceso de un asesor ajeno. | Aprobada |
| QA-O06 | Enviar mediante SMTP local, simular un 451 y reintentar la consulta y el mensaje. | Los avisos conservaron su cola, salieron una vez en reintento y el de mensajería omitió el texto privado. Se comprobó también el PDF de cotización y el enlace de verificación. | Aprobada |
| QA-O07 | Solicitar, autorizar, despachar y recibir una unidad en otra sede. | Se rechazaron una unidad con cita y una transición fuera de orden. La unidad desapareció del catálogo en tránsito y se publicó en destino. | Aprobada |
| QA-O08 | Consultar Showroom con una promoción activa y pedir la cuota. | El servidor calculó sobre el precio promocional mostrado. | Aprobada |
| QA-O09 | Crear un artículo como borrador, publicarlo y marcarlo favorito como asesor. | El borrador quedó reservado a Administración. La versión publicada y su favorito aparecieron en Employee Workspace. | Aprobada |
| QA-UI03 | Usar Mi Aura y Administración en Edge. | Se envió el formulario Trade-In con fotos, se asignó al asesor y se verificaron recepción y el enlace privado al PDF. También se usaron la consulta de cuota en Showroom y la lectura del procedimiento favorito. | Aprobada |
| QA-O10 | Registrar una política fija y utilizarla desde Comisiones y metas en Edge. | El formulario guardó la política por identificador y PostgreSQL calculó el monto de prueba autorizado en QA. | Aprobada |
| QA-X01 | Enviar un correo de prueba al buzón del concesionario con autorización. | El SMTP de producción aceptó el mensaje con respuesta 250. El usuario confirmó con una captura que QA-EC3869FF apareció en Recibidos de Gmail. | Aprobada |
| QA-X02 | Enviar desde Edge una consulta de accesorio de Aura Studio. | La solicitud vinculó la Ford F-150 Raptor R y el accesorio, apareció en Administración y Empleado, y el SMTP local recibió el aviso HTML dirigido al buzón del concesionario. PostgreSQL retiró la solicitud de la cola tras la entrega. | Aprobada en QA |
| QA-P01 | Ejecutar dos tandas de lecturas con hasta 32 solicitudes en paralelo sobre PostgreSQL local de QA en modo de solo lectura. | 320 solicitudes de catálogo y Studio, p95 de 454 ms. 384 solicitudes de Administración, Empleado y Mi Aura, p95 de 419 ms. Las 704 respondieron sin errores. | Aprobada en QA local |
| QA-A03 | Ejecutar Axe en Edge sobre 68 vistas por tema, con movimiento reducido y navegación de menús mediante Enter. | 136 combinaciones de vista y tema. Axe no reportó infracciones en las reglas automatizadas WCAG 2.0 y 2.1 A/AA aplicadas. El alcance comprende páginas públicas, Mi Aura y los paneles de Administración y Empleado. | Aprobada en QA |
| QA-A02 | Probar por teclado Contacto, Nosotros y Aura Studio en Edge con una ventana de 390 px. Comprobar el campo de comentarios. | La etiqueta mueve el foco, Tab muestra el foco, los campos obligatorios bloquean el envío vacío, el comentario admite 2,000 caracteres y el formulario cabe en la ventana. Flechas e Inicio navegan las pestañas de Nosotros y Enter activa un paso de Studio. | Aprobada en QA |

`npm.cmd run lint`, `npm.cmd test`, `npm.cmd run db:check`, `npm.cmd run db:smoke` y el arranque local se ejecutaron durante el corte. El script `npm.cmd run test:commercial` requiere `DB_NAME` de una copia local `AuraMotorsQA_*` anterior al cierre de OP-3. Usa roles de PostgreSQL y escribe en esa copia. No se ejecuta con la base de producción. `npm.cmd run test:operations` también exige una copia local QA y verifica los flujos operativos con una cita, una tasación, una transferencia y un documento de prueba. Usa una copia recién restaurada para repetirlo.

---


**Fecha de ejecución:** 2026-11-25  
**Entorno de ejecución:** Node.js v22.23.5 (Linux sandbox sin demonio PostgreSQL local ni servidor SMTP externo activo).

---

## 1. Resumen Ejecutivo de Resultados Reales

| Verificación | Comando Ejecutado | Resultado | Detalle Exacto |
|---|---|---|---|
| **Linting JS / MJS** | `npm run lint` (`node scripts/lint-js.mjs`) | **PASS (0 errores)** | 63 archivos `.js` y `.mjs` verificados sintácticamente (`server.js`, `server/`, `scripts/`, `js/`, `tests/`). |
| **Smoke Test de Dominio** | `npm run db:smoke` (`node scripts/smoke.js`) | **PASS (exit 0)** | Validó normalización bidireccional de citas (3.3), cálculo de financiamiento tasa 0% y estándar (3.4) y catálogo público (`listPublicVehicles`). *Nota: rama transaccional PG omitida por ausencia de PG local.* |
| **Suite de Integración HTTP** | `npm test` (`node --test tests/*.test.js`) | **PASS (24 / 24)** | **6 suites, 24 casos aprobados, 0 fallos, 0 omitidos** (~5.05 s) ejecutados contra servidor Express efímero real (`createApp()` en `127.0.0.1:0`) con restauración íntegra de `server/data/aura_db.json` y limpieza de archivos subidos. |

---

## 2. Desglose de Suites Automatizadas (`node --test`)

### 2.1 `tests/auth-rbac.test.js` — 4/4 aprobados
- Bloqueo de segundo `POST /api/auth/bootstrap-admin` tras crear el Administrador inicial.
- Devolución exacta de `redirectTo` según rol (`ADMIN -> /admin.html`, `ASESOR_CONCIERGE -> /empleado.html`, `CLIENTE_VIP -> /mi-aura.html`).
- Denegación cruzada `401`/`403` entre Cliente VIP, Asesor y Administrador.
- Flujo de recuperación/restablecimiento de contraseña y revocación inmediata del token usado.

### 2.2 `tests/enterprise.test.js` — 2/2 aprobados
- Flujo contable y operativo completo: Proveedor -> Compra con alta atómica al inventario -> Bloqueo VIN duplicado (`409`) -> Gasto directo -> Rentabilidad estimada -> Traslado entre sedes (`En Tránsito`, bloqueo de sede igual `400`, recepción atómica `RECIBIDO`) -> Venta (`Vendido`, `published: false`) -> Comisión + guard de doble comisión (`409`) + liquidación -> Rentabilidad neta realizada verificada (`RD$ 1,000,000` exactos) -> Meta comercial -> Entrega vinculada (`ENTREGADO`).
- Creación de promociones comerciales y bloqueo `403` al asesor sobre `/api/admin/suppliers` y `/api/admin/profitability`.

### 2.3 `tests/mi-aura.test.js` — 4/4 aprobados
- `GET /api/mi-aura/overview` sin exposición de métricas administrativas ni márgenes internos.
- Suscripciones gratuitas a alertas por marca (`PUT`/`GET`/`DELETE /api/mi-aura/suscripciones-marcas`).
- Flujo completo Trade-In: solicitud de cliente (`201`) -> oferta versionada de Admin (`200`) -> aceptación del cliente (`200`, estado `ACEPTADA`).
- Mensajería Concierge: cliente crea hilo (`201`), asesor responde (`201`) y cliente visualiza el historial actualizado.

### 2.4 `tests/regressions.test.js` — 7/7 aprobados
- **3.1:** Rechazo CSRF ante mutación con cookie desde `Origin: https://evil-domain.invalid` (`403 FORBIDDEN_ORIGIN`).
- **3.2:** Protección ante re-registro de correo pendiente de verificación y flujo de reclamo de contacto CRM previo.
- **3.3:** Persistencia bidireccional de los 5 tipos de cita válidos y rechazo de `RESERVA_COMPRA` (`400`).
- **3.4:** Exigencia de vehículo real al guardar financiamiento y cálculo exacto con `annualRatePct: 0`.
- **3.5:** Sincronización idempotente y eliminación de favoritos en `/api/mi-aura/favoritos`.
- **3.6:** Subida válida de PNG (`201`) y respuesta controlada `HTTP 413` JSON en español al exceder 15 MiB.
- **3.7:** Protección del administrador actual y último administrador activo contra auto-eliminación o desactivación (`409`).

### 2.5 `tests/security.test.js` — 5/5 aprobados
- Bloqueo `HTTP 404` sobre código fuente y secretos (`/server/routes.js`, `/server.js`, `/database/01-esquema.sql`, `/package.json`, `/.env`, `/.env.example`, `/private_uploads/*`, `/tests/*`).
- Presencia de cabeceras `X-Content-Type-Options: nosniff` y `X-Frame-Options: SAMEORIGIN`.
- Rechazo de payload SVG/XSS camuflado como `image/png` mediante validación por firma binaria (*magic bytes*) (`400`) y aceptación de PNG válido (`201`).
- Neutralización de inyección de fórmulas (`=HYPERLINK(...)`, `+`, `-`, `@`) en exportación CSV (`/api/admin/reports/export.csv`).
- Aislamiento estricto entre clientes VIP en Mi Aura (`404` cruzado) y protección del último `ADMIN`.

### 2.6 `tests/studio-crm.test.js` — 2/2 aprobados
- Cálculo de configuración en servidor, rechazo `409` de reglas `INCOMPATIBLE` y `REQUIERE`, guardado en Mi Aura, proyección pública compartida sin PII y revocación inmediata (`404`) al eliminar la configuración.
- Pipeline de Oportunidades (exigencia de `lossReasonCode` al marcar `PERDIDA`), segregación de funciones en Autorizaciones (`403` al autoaprobar), control de Pruebas de Manejo (`409` unidad ocupada, `400` `kmFinal < kmInitial`), sanitización estricta de `GET /api/empleado/showroom` (sin costos/márgenes/comisiones), transferencia atómica de expediente con actualización de oportunidades abiertas, y deduplicación de demanda no satisfecha.

---

## 3. Estado de Integridad Post-Pruebas y Alcance No Ejecutado en Sandbox
- **Estado limpio comprobado:** Tras concluir todas las pruebas, `server/data/aura_db.json` conservó `users: []` y las carpetas `uploads/vehicles/` y `private_uploads/` quedaron con `0` archivos residuales.
- **No ejecutado en este entorno (requiere infraestructura externa):**
  1. **PostgreSQL 16/18 real (`npm run db:migrate`, `npm run db:check`, `npm run db:import-json`):** No existe un demonio PostgreSQL en ejecución dentro del sandbox; los 7 scripts SQL fueron verificados manualmente y están listos para ejecutarse contra PostgreSQL 18 en Windows/Linux.
  2. **Envío SMTP real (`server/mailer.js`):** Requiere credenciales SMTP válidas en `.env`.
  3. **Suite E2E de navegador (Playwright / Chromium headless):** No ejecutada automáticamente en este sandbox; las vistas HTML/JS fueron verificadas mediante inspección de endpoints, linter y pruebas HTTP de extremo a extremo.

## QA del Centro de Reportes, ateliers y documentos

| Verificación | Resultado |
| --- | --- |
| Reportes PostgreSQL | 26 consultas y sus opciones ejecutadas. Se comprobó el total de ventas con una consulta independiente, filtros combinados, períodos inválidos, ausencia de resultados y rechazo de una vista previa desactualizada. |
| Permisos | El asesor no accede al centro administrativo ni a rentabilidad. Las ventas personales coinciden con el asesor de la sesión. Un cliente distinto del titular recibió 404 al abrir documentos ajenos. |
| Edge | Reportes en escritorio oscuro y móvil claro, sin desborde del módulo. Axe no señaló infracciones en la pantalla probada. Se descargaron PDF, XLSX y CSV. Se verificó que Imprimir prepara la tabla antes de invocar el diálogo del navegador. |
| Archivos | PDF analizado con pypdf y renderizado con Poppler. Un reporte de ventas quedó en una página. El documento de amortización de prueba quedó en cinco, con encabezados y numeración. XLSX abierto con ExcelJS y openpyxl, con importes numéricos y fechas reales. |
| Ateliers | Migración 35 probada en una copia y aplicada a AuraMotorsDB. Se verificaron validación, persistencia, desactivación y restauración en QA. Contacto seleccionó la sede, su enlace de Google y los vehículos disponibles. Sin clave de Maps Embed para la prueba en vivo. |
| Documentos | Se generaron siete tipos de PDF para el titular y se verificó la ruta de expediente interno. No se emitieron facturas fiscales. |
| Regresión | npm.cmd test, npm.cmd run lint, npm.cmd run db:check y npm.cmd audit --omit=dev finalizaron correctamente. Se verificó la migración activa y una respuesta 200 de ateliers en localhost. |
