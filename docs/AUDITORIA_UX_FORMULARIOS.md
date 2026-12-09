# Auditoría UX de formularios de Aura Motors

## Alcance

La revisión identificó 106 declaraciones de formulario en las páginas y plantillas JavaScript activas. También se revisaron controles que no usan `<form>`, entre ellos el recorrido de Studio y el simulador referencial de Inicio. Las plantillas pueden generar varias instancias según la pantalla o el registro. El inventario excluye copias de respaldo, pruebas, referencias visuales y el código del servidor.

Los controles existentes conservan sus validaciones de servidor. El comportamiento compartido añade mensajes asociados al control, aplica las restricciones HTML cuando están presentes y permite declarar comprobaciones específicas para campos dependientes. Las pantallas montadas después de la carga reciben el mismo comportamiento. El alcance visual se limita a los mensajes, indicadores de requisitos y controles de formulario.

### Clasificación

- **Y** — Ya implementado correctamente.
- **P** — Implementado parcialmente.
- **C** — Corregido.
- **N** — Implementado desde cero.
- **NA** — No aplica.
- **V** — Pendiente de verificación.

## Matriz de cumplimiento

Un estado parcial en la columna de validación indica que los controles con restricciones declaradas reciben errores contextuales y quedan reglas específicas que requieren verificación por flujo. **API** indica una solicitud real en el servidor local. **UI** indica una interacción en Chrome mediante Playwright. Los envíos exitosos en la prueba de navegador usan respuestas simuladas donde se indica.

| Módulo | Formulario | Validación contextual | Reglas preventivas | Explicación para continuar | Teclado adecuado | Autocompletado | Accesibilidad | Validación backend | Estado anterior | Cambios implementados | Resultado de pruebas | Limitaciones pendientes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Acceso público | Inicio de sesión y acceso en Contacto | C | C | C | C | C | C | C | Aviso general y validación repetida | Correo y contraseña semánticos, errores por campo, diálogo por teclado y rechazo genérico | UI de acceso y API de credenciales inválidas | Sesión verificada en la segunda ronda |
| Acceso público | Registro | C | C | C | C | C | C | C | Requisitos de contraseña divergentes y teléfono más restrictivo | Ocho caracteres, hasta 72 bytes, confirmación y teléfonos internacionales de 7 a 15 dígitos | UI inválida, corrección, pegado y confirmación simulada. API 400 por datos inválidos | Enlace recibido por SMTP local y consumido en Chrome |
| Acceso público | Recuperación de contraseña | C | C | C | C | Y | C | Y | Aviso general y botón sin explicación de carga | Error junto al correo, estado de envío y mensaje de conexión | UI en diez combinaciones, Enter, foco, doble envío y fallos de red/servidor simulados | Entrega por SMTP local verificada |
| Acceso público | Restablecimiento, verificación y reenvío | C | C | C | C | C | C | Y | Regla de contraseña divergente y token sin longitud informada | Código hexadecimal de 64 caracteres, requisitos sincronizados y avisos accesibles | API rechazó contraseña corta | Reenvío, invalidación del enlace anterior, activación y restablecimiento con enlaces recibidos por SMTP local |
| Acceso público y Mi Aura | Cambio de contraseña | C | C | C | Y | Y | C | Y | Reglas locales y errores en resumen | Longitud real, confirmación, diferencia con la actual y cierre por teclado | Política contrastada con PostgreSQL y UI común del diálogo | Cambio con sesión real y rechazo de la contraseña anterior verificados |
| Contacto | Consulta, información y solicitud de cotización | C | C | C | Y | Y | C | Y | Selección de vehículo opcional incluso en solicitud de cotización | Campo requerido solo cuando la intención es cotizar, bloqueo durante envío y error recuperable | Inspección de formulario y ruta Express | Cotización enviada desde Contacto y aviso recibido por SMTP local |
| Catálogo | Reserva de compra | C | C | C | Y | NA | C | Y | Fecha inválida en aviso general | Validación de fecha futura junto al campo, aviso de disponibilidad y guardas existentes | UI de fecha inválida y reserva simulada, API 401 de reserva sin sesión | Reserva con asignación, concurrencia y cancelación verificada |
| Inicio | Buscador y simulador referencial | Y | Y | NA | Y | NA | P | NA | Filtros y cálculo inmediato existentes | Se conservó el cálculo referencial y el manejo propio del buscador | Revisión de controles y lógica | Recorrido completo de filtros pendiente |
| Aura Studio | Vehículo base, configuración y solicitud | P | Y | C | NA | NA | C | Y | Siguiente podía quedar deshabilitado sin instrucción contextual | Estado explica cuándo falta elegir una unidad base | Revisión de flujo y restricciones existentes | Opciones y cálculo de los modelos disponibles comprobados por API. Se guardaron dos configuraciones |
| Mi Aura | Agendamiento y prueba de manejo | C | C | C | Y | NA | C | Y | Solicita horarios, sin estados completos de espera, error o cupos vacíos | Selección explícita, reintento, estado de carga y bloqueo contra doble confirmación | UI de falta de cupos y cita simulada | Prueba real en Chrome, un registro por horario en la comprobación concurrente y cancelación |
| Mi Aura | Financiamiento | C | C | C | C | NA | C | Y | Inicial sin rango dinámico, tasa editable sin efecto y errores de cálculo sin captura | Inicial, plazos y tasa de configuración. Límite visible, comprobación de cálculo y mensaje por fallo | UI de límites, error y cálculo simulado. API rechazó plazo e inicial inválidos | Solicitud guardada y recuperada con PostgreSQL desde Chrome |
| Mi Aura | Trade-In y fotografías | C | C | C | C | NA | C | Y | Tamaño comprobado al enviar, ayuda sin asociación | Límite de 2 MiB bajo el campo y requisitos de fotos asociados. Tipo y contenido permanecen validados por API | Lectura de controles y reglas de carga | Envío de dos imágenes PNG en QA, rechazo de fotos faltantes y acceso por rol verificados |
| Mi Aura | Mensajería, respuestas y comentarios | P | C | C | Y | NA | C | Y | Reglas de longitud y estados desiguales | Mensajes contextuales en restricciones existentes y límites de texto al enfocar | Revisión de flujos de mensajes y permisos | Mensaje, respuesta, ambos paneles y aviso SMTP local verificados |
| Mi Aura | Perfil, suscripciones, posventa, lista de espera y configuraciones | P | P | C | C | P | C | Y | Campos y avisos definidos por cada módulo | Estados de campo, teclados según tipo y ayuda para restricciones existentes | Revisión de plantillas y rutas | Perfil, suscripciones, lista de espera, configuración y posventa cubiertos. Consultar la segunda ronda |
| Mi Aura | Aura Experience, encuestas, reclamaciones y sugerencias | C | C | P | Y | NA | C | Y | Reglas nativas y aviso general | Mensajes por campo, grupo de radio y guía de longitud de comentarios | Revisión de plantillas y reglas de API | Asignación, respuesta y resolución del personal verificadas |
| Mi Aura | Aura Rewards y canjes | P | C | C | Y | NA | C | C | Estado genérico de elegibilidad | El servidor distingue saldo, nivel, membresía, límite, canje abierto, cupo y unidad elegible | UI con faltante simulado, consulta PostgreSQL de solo lectura compiló la regla | Suite de Rewards aprobada con escenarios aislados. No se ejercitó cada explicación individual del catálogo |
| Administración | Alta y edición de vehículo | C | C | C | C | NA | C | Y | Rango de año distinto del servidor y etiqueta VIN ambigua | Año 1990–2030, chasis de 11–30 caracteres admitidos, mínimo de precio y estado de guardado | UI de modal real con sesión simulada, corrección y ceros iniciales. API 401 sin sesión | Alta real con proveedor y reversión ante un proveedor inválido. Edición no recorrida en Chrome |
| Administración | Usuarios, empleados y configuración general | C | C | C | C | C | C | Y | Lista de contraseña incoherente y captura de terceros | Requisitos reales, autocompletado de terceros desactivado y mensajes asociados | Inspección de formularios y permisos | Alta efectiva, inicio de empleado y revocación tras editar el rol |
| Administración | Proveedores, compras, ventas, comisiones, metas y gastos | P | P | C | C | C | C | Y | Formularios con tipos y restricciones desiguales | Mejora transversal de restricciones y teclados, autocompletado de terceros y foco al fallar | Revisión de plantillas y guardas | Proveedor, adquisición, gasto, ventas y comisiones comprobados en QA. Cobertura de metas por lectura |
| Administración | Promociones, traslados, entregas, documentos y multimedia | P | P | C | C | NA | C | Y | Validaciones específicas en módulos | Mensajes junto al control y ayudas para límites declarados. Se conservan validaciones especializadas | Revisión de plantillas y rutas | Traslados, entregas y documentos válidos e inválidos probados. Cobertura parcial en multimedia y promociones |
| Administración | Ateliers, Rewards, Automations, Lead Scoring e Intelligence | P | P | C | C | NA | C | Y | Formularios dinámicos con avisos propios | Cobertura compartida al montar formularios, mensajes numéricos y foco | Revisión de plantillas y servicios | Ateliers, Rewards, Automations e Intelligence verificados con sus suites |
| Administración y empleado | Filtros de reportes e impresión | C | C | C | C | NA | C | Y | Rangos incoherentes se detectaban en servidor | Orden de fechas e importes validado junto al campo. Estados de consulta y exportación existentes | Inspección de filtros y servicio | 54 reportes de administración y 19 por asesor exportados en la segunda ronda |
| Administración y empleado | CRM, clientes, Customer 360, oportunidades y seguimientos | P | P | C | C | C | C | Y | Variantes con etiquetas y validaciones propias | Asociación de etiquetas, modo de entrada y validación de restricciones declaradas | Revisión de módulos y rutas | Carteras, expedientes y cambios de etapa cubiertos por las suites. Cobertura parcial en seguimientos individuales |
| Empleado | Cotizaciones y autorizaciones vinculadas | C | C | C | C | C | C | Y | Selecciones requeridas y mensajes generales | Requisitos que se actualizan al seleccionar cliente y unidad. Bloqueo de envíos paralelos | UI del modal con opciones simuladas y API 401 sin sesión | Emisión, autorizaciones, aceptación y PDF probados sobre PostgreSQL aislado |
| Empleado | Reservas, citas, ventas, financiamiento, perfil y tareas | P | P | C | C | P | C | Y | Mezcla de validaciones nativas, toasts y guardas existentes | Estados de campo accesibles y teclados acordes con datos. Contraseña de perfil alineada con el servidor | Revisión de plantillas y permisos | Reservas, recepciones, ventas, financiamiento y restricciones verificados en QA. Los formularios individuales de tareas siguen con cobertura parcial |

## Implementación

- `js/formularios.js` usa el estado nativo de validez, delegación de eventos y un observador para controles dinámicos. Un campo responde al salir y, una vez marcado, se actualiza al escribir. El primer error recibe el foco al intentar enviar. Los avisos preservan asociaciones `aria-describedby` existentes y el grupo de radio recibe un solo mensaje.
- `css/components/formularios.css` contiene los estilos de ayuda, estado y foco. El archivo y el script se cargan en 14 pantallas públicas, de clientes y de personal.
- `js/auth.js`, `js/restablecer.js`, los portales de acceso y sus módulos usan la política verificada en Node.js y PostgreSQL. Las contraseñas existentes solo se comprueban como credenciales durante el acceso. El diálogo público admite Tab, Shift+Tab y Escape y devuelve el foco al control que lo abrió.
- `js/interactions.js`, `js/studio.js`, `js/vehicle-components.js`, `js/mi-aura/modules-commercial.js` y `js/mi-aura/modules-service.js` ajustan los requisitos, estados y respuestas de los flujos públicos y de clientes.
- `js/admin/modules-core.js`, `js/admin/modules-ops.js`, `js/admin/report-center.js` y `js/empleado/modules-advanced.js` ajustan el alta de vehículos, usuarios, cotizaciones, filtros de reportes y ayudas contextuales.
- `server/postgres/routes/auth.js` y `server/postgres/services/util.js` conservan el rechazo genérico de credenciales y validan la contraseña antes de intentar notificaciones. `server/postgres/client-commercial.js` entrega los valores vigentes de financiamiento. `server/postgres/services/rewards.js` y `js/rewards.js` publican y presentan la causa del canje pendiente.
- La revisión comprobó el uso de consultas parametrizadas, propiedad de citas, permisos, restricciones de las fotografías y reglas de importes en las rutas cubiertas. Las comprobaciones de navegador complementan esas restricciones.

## Evidencias y método

- **Chrome DevTools MCP 1.15.0**. Se inspeccionó el DOM real y se capturaron los formularios en Chrome a 390 × 844. La consola de Inicio registró el 404 de `/favicon.ico`. [Registro anterior](evidencias/formularios/antes-registro-390.webp) · [Registro actualizado](evidencias/formularios/despues-registro-390.webp) · [Error junto al teléfono](evidencias/formularios/despues-registro-error-390.webp) · [Recuperación anterior](evidencias/formularios/antes-recuperacion-390.webp) · [Recuperación actualizada](evidencias/formularios/despues-recuperacion-390.webp)
- **Playwright con Google Chrome**. La regresión se ejecuta con `tests/formularios-ux.mjs`. Recorre el formulario de recuperación a 1920 × 1080, 1366 × 768, 768 × 1024, 390 × 844 y 360 × 800 con claro y oscuro. La suite combina solicitudes directas contra la API local con sesiones y respuestas simuladas para escrituras. Las variables de prueba son `AURA_QA_URL`, `AURA_QA_CHROME` y, si Playwright está instalado fuera del proyecto, `AURA_PLAYWRIGHT_DIR`.
- **Modern Web Guidance**. Se ejecutaron las búsquedas y la consulta oficial de validación posterior a la interacción, ayuda para requeridos, avisos accesibles, autocompletado en acceso y registro, y formularios HTML. Se aplicaron ValidityState, tipos e inputmode, hints vinculados, confirmación sin anuncio a cada pulsación y semántica de autocompletado. [Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance)
- **PostgreSQL**. Se leyó la definición vigente de los procedimientos de registro y restablecimiento, las restricciones de vehículos, el cálculo de inicial y la consulta de elegibilidad. La configuración activa observada para la inicial fue 0 % a 60 %, con 20 % por defecto. El servidor de verificación se ejecutó con transacciones de solo lectura.

La regresión terminó con código 0. Se comprobaron seis solicitudes rechazadas por credenciales o datos inválidos y tres solicitudes rechazadas por falta de sesión. El linter verificó 158 archivos JS y MJS.

La emulación de Chrome confirma la distribución y los atributos HTML. Queda pendiente ver los teclados físicos/virtuales en iOS y Android, probar autocompletado con un gestor de contraseñas personal y hacer una pasada con lector de pantalla real. Los registros comerciales y correos de producción quedan fuera de las pruebas de escritura.

## Segunda ronda de verificación

### Correcciones

- `verificar.html` y `js/restablecer.js` leen el código al abrir un correo incluso si la pantalla ya estaba abierta y conservan la compatibilidad con los parámetros anteriores. El navegador limpia la URL antes de validar el código.
- `js/formularios.js` asocia la etiqueta cuando el control dinámico tiene un contenedor relativo. En los controles sin ese contenedor mantiene la búsqueda de un hermano anterior sin provocar una excepción.
- `js/admin/report-center.js` mantiene separados el nombre accesible del filtro por fecha y su texto de ayuda. «Fecha inicial» y «Fecha final» se identifican individualmente sin alterar la distribución del módulo.
- `js/mi-aura/modules-service.js`, `server/postgres/client-web.js`, `server/postgres/routes/auth.js` y `server/postgres/services/util.js` guardan la ciudad y el canal preferido, aplican la misma regla de teléfono en perfil y registro, e informan los errores de guardado. La cédula o RNC se muestra desde la cuenta en modo de consulta y el personal conserva su flujo de actualización.
- `tests/formularios-ux.mjs` añade comprobaciones del código de correo en fragmento, de los enlaces anteriores y de un control dinámico sin etiqueta adyacente y del error recuperable de guardado de perfil.

### Resultados de integración

Las escrituras se ejecutaron en copias de PostgreSQL 18 en un clúster temporal local. Los datos de prueba se generaron allí. Para la suite comercial se renovó la autorización vencida del caso de prueba solo en su copia y, para reportes, se asignó un cliente de prueba a cada cartera para contrastar el aislamiento cruzado. El buzón SMTP local interceptó todos los correos de prueba.

| Verificación | Resultado |
| --- | --- |
| Acceso y perfil | Registro, reenvío con revocación del enlace anterior, verificación, inicio de sesión, recuperación, restablecimiento, cambio de contraseña y cierre en Chrome y API. El perfil conservó ciudad y canal después de recargar, y rechazó teléfonos y canales inválidos. |
| Contacto y mensajería | Cotización desde Chrome con registro en PostgreSQL y aviso SMTP local. Se comprobó la deduplicación. El mensaje de Mi Aura llegó a ambos paneles, el cliente vio la respuesta y el aviso por correo excluyó el cuerpo privado del mensaje. |
| Mi Aura y Studio | Financiamiento calculado, guardado y recuperado en Chrome. Altas, lectura y cancelación de lista de espera y suscripciones. Opciones y cálculo de los modelos disponibles de Studio, con dos configuraciones guardadas y compartidas. |
| Reservas y operaciones | Asignación automática, prioridades, concurrencia, historial y cancelación de reservas. En Chrome, confirmación, mensajería, Mi Aura móvil y los dos paneles de personal. En la agenda se guardó una prueba de manejo desde Chrome, se comprobó el rechazo del segundo intento concurrente para el mismo horario y se canceló una cita. La suite operacional cubrió recepción, checklist, tasaciones, fotografías, traslados, reactivación, Showroom y artículos. |
| Administración y ventas | Alta de proveedor, alta de vehículo con adquisición, reversión con proveedor inexistente, etiqueta «Reciente», gastos, alta de empleado y revocación de sesión al cambiar el rol. Emisión y PDF de cotización, precio autorizado, financiamiento, venta, comisión y entrega con PostgreSQL. |
| Centro de reportes | 54 reportes de administración y 19 por cada uno de dos asesores, con PDF, XLSX, CSV e impresión. Se contrastaron totales con SQL, carteras y filtros cruzados. Chrome verificó estados de carga y vacío, filtros, restablecimiento, descargas y expedientes en los paneles, además de una descarga comercial en Mi Aura. |
| Rewards, Experiencia y Automations | Canjes, campañas, vencimientos y persistencia de Rewards. Encuestas, reclamaciones y resolución. Activación, concurrencia, deduplicación y reintentos de automatizaciones. |
| Ateliers | Marcadores, navegación, alternativa al fallo de cartografía, accesibilidad automática y persistencia de Santo Domingo y Santiago en la copia de prueba. |
| Regresiones | `npm run lint` verificó 158 archivos. Pasaron el smoke de lectura por rol, la regresión de formularios y las suites específicas de operaciones, reservas, comercial, reportes, Rewards, ampliación y Ateliers. |

### Evidencia y límites

- Playwright ejecutó Google Chrome 158. La regresión de recuperación cubrió los cinco tamaños solicitados y ambos temas. Chrome DevTools MCP 1.15.0 verificó el árbol de accesibilidad, el ancho y el tipo de teclado declarado en emulación móvil de 390 × 844. [Captura de la segunda ronda](evidencias/formularios/continuidad-recuperacion-390.webp)
- La entrega se verificó por SMTP local. La recepción externa en Gmail, el mapa remoto con credenciales autorizadas, los dispositivos iOS y Android, el gestor de contraseñas personal y el lector de pantalla físico quedan fuera de la verificación.
- Las pruebas de escritura cubrieron los recorridos detallados y usan datos QA. La matriz conserva las limitaciones por formulario donde la verificación se hizo por lectura o inspección.

## Inventario de declaraciones

Los números precedidos de § indican la línea de plantillas identificadas por clases o atributos dinámicos.

- [admin.html](../admin.html) · `admin-login-form`, `adm-reset-req-form`, `adm-reset-confirm-form`, `admin-bootstrap-form`.
- [empleado.html](../empleado.html) · `emp-login-form`, `emp-reset-req-form`, `emp-reset-confirm-form`.
- [index.html](../index.html) · `home-finder-form`.
- [js/admin/ateliers.js](../js/admin/ateliers.js) · `admin-atelier-form`.
- [js/admin/aura-automations.js](../js/admin/aura-automations.js) · `§59`.
- [js/admin/aura-intelligence.js](../js/admin/aura-intelligence.js) · `§20`.
- [js/admin/modules-core.js](../js/admin/modules-core.js) · `vehicle-crud-form`, `inspection-form`, `veh-media-form`.
- [js/admin/modules-crm.js](../js/admin/modules-crm.js) · `client-crud-form`, `appt-form`, `resched-form`, `res-contact-form`, `res-assignment-form`, `res-form`, `sale-doc-upload`, `sale-form`.
- [js/admin/modules-enterprise.js](../js/admin/modules-enterprise.js) · `prv-form`, `cmp-form`, `exp-form`, `com-policy-form`, `com-form`, `goal-form`, `trs-form`, `adm-delivery-form`, `trade-admin-action`, `prm-form`, `pos-form`, `st-managed-form`, `crm-attendance-filter`, `crm-decision-form`, `crm-knowledge-form`.
- [js/admin/modules-ops.js](../js/admin/modules-ops.js) · `usr-form`, `settings-form`.
- [js/admin/report-center.js](../js/admin/report-center.js) · `§79`.
- [js/admin/rewards.js](../js/admin/rewards.js) · `ar-member-search`, `§74`, `ar-levels`, `ar-policy`, `ar-adjust`, `ar-suspend`, `ar-enroll-admin`, `ar-backfill`, `ar-reverse`, `§175`, `§208`.
- [js/aura-experience.js](../js/aura-experience.js) · `§49`, `exp-new-claim`, `§113`, `§149`.
- [js/auth.js](../js/auth.js) · `auth-login-form`, `auth-register-form`, `auth-reset-request-form`, `auth-reset-confirm-form`, `auth-chpwd-form`.
- [js/customer-360-ui.js](../js/customer-360-ui.js) · `§287`.
- [js/empleado/modules-advanced.js](../js/empleado/modules-advanced.js) · `emp-opp-close-form`, `emp-opp-drawer-form`, `emp-new-opp-form`, `emp-auth-form`, `emp-operation`, `§1028`, `§1313`, `emp-comp-form`, `emp-wait-form`, `emp-qt-form`, `emp-qt-apply`, `emp-qt-request`, `§1847`.
- [js/empleado/modules-crm.js](../js/empleado/modules-crm.js) · `emp-cli-activity-form`, `emp-cli-details-form`, `emp-new-client-form`, `emp-inq-update-form`, `emp-new-appt-form`, `emp-appt-edit-form`.
- [js/empleado/modules-ops.js](../js/empleado/modules-ops.js) · `emp-new-res-form`, `emp-res-edit-form`, `emp-new-sale-form`, `emp-sale-delivery-form`, `emp-fin-edit-form`, `emp-fin-sim-form`, `emp-profile-form`, `emp-password-form`.
- [js/mi-aura/modules-commercial.js](../js/mi-aura/modules-commercial.js) · `ma-appt-form`, `ma-fin-form`.
- [js/mi-aura/modules-overview.js](../js/mi-aura/modules-overview.js) · `ma-sub-form`.
- [js/mi-aura/modules-service.js](../js/mi-aura/modules-service.js) · `ma-trade-form`, `ma-msg-new-form`, `§176`, `ma-pos-form`, `ma-wait-form`, `ma-prof-form`.
- [js/rewards.js](../js/rewards.js) · `§116`.
- [js/vehicle-components.js](../js/vehicle-components.js) · `detail-reservation-form`.
- [pages/contacto.html](../pages/contacto.html) · `gate-quick-login-form`, `dealership-contact-form`.
- [pages/restablecer.html](../pages/restablecer.html) · `rst-request-form`, `rst-confirm-form`.
- [recuperar.html](../recuperar.html) · `rec-form`.
- [verificar.html](../verificar.html) · `ver-token-form`, `ver-resend-form`.
