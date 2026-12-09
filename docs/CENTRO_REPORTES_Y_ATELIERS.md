# Centro de Reportes, ateliers y documentos

## Usar el Centro de Reportes

En Administración, abre **Gobernanza → Reportes**. El selector **Reporte** muestra los 31 informes agrupados por categoría. Las pestañas permiten ir al primer informe de cada área. Selecciona un período y pulsa **Aplicar filtros**. En **Filtros avanzados** aparecen los criterios disponibles para ese informe. El gráfico permite agrupar por el campo seleccionado. La tabla muestra 30 registros por página.

- **Ventas** registra operaciones, importes y comparaciones entre períodos, con agrupación por fecha, asesor, cliente, atelier, marca, modelo, condición, unidad o forma de pago.
- **Inventario** muestra existencias, valor a precio de catálogo, costos de adquisición y preparación registrados, antigüedad, baja rotación desde 90 días, tiempo en inventario hasta la venta, últimos ejemplares y movimientos auditados.
- **Finanzas** incluye ingresos por ventas, rentabilidad con adquisición, costos directos, comisiones, beneficio bruto y comercial, además de financiamientos, gastos y descuentos registrados.
- **CRM** incluye clientes, oportunidades, cotizaciones, autorizaciones, citas, reservas, pruebas de manejo, demanda y seguimientos.
- **Empleados** incluye ventas por asesor, la comparación entre períodos y las metas individuales frente a las ventas de su vigencia.
- **Operaciones** incluye compras, proveedores por estado, traslados, entregas, posventa y Trade-In.
- **Auditoría** permite consultar el historial administrativo por entidad, responsable, fecha y operación.

**CSV**, **Excel XLSX**, **PDF** e **Imprimir** usan los filtros de la última vista previa. Si los registros cambian antes de la descarga, actualiza los resultados. Si hay más de 5,000 coincidencias, acota el período o combina filtros. Los desplegables muestran hasta 300 valores por criterio y los gráficos hasta 60 grupos. Los totales corresponden al conjunto completo filtrado.

Las cifras de venta representan operaciones registradas. La base no separa aquí cobros, desembolsos ni utilidad contable neta. Las unidades sin costo de adquisición registrado quedan sin margen calculado. Las ventas no tienen un estado de cancelación en su tabla actual.

En Employee Workspace, abre **Mis reportes comerciales**. **Resumen de rendimiento** conserva la vista de indicadores existente y consulta solo los registros de la sesión en PostgreSQL.

### Matriz de permisos y alcance

| Cuenta y acceso | Permisos | Alcance |
| --- | --- | --- |
| ADMIN en Administración | `reports:read` para catálogo, opciones y vista previa. `reports:export` adicional para imprimir o descargar. | Catálogo empresarial de 31 informes. El selector de empleado se ofrece en informes que registran un responsable. |
| ASESOR_CONCIERGE en Employee Workspace | `employee:reports:self` y el permiso funcional de cada informe cuando aplica. | Catálogo de 13 informes en 10 categorías. El identificador se toma de la sesión validada. |
| ADMIN en Employee Workspace | La misma política de informes propios. | Sesión propia. El acceso empresarial se ejerce en Administración. |
| Cliente, inspector u otro rol | Sin acceso a estos centros. | Una sesión válida sin el rol requerido recibe 403. Sin sesión se responde 401. |

| Categoría del empleado | Informe o informes | Permiso funcional y ámbito |
| --- | --- | --- |
| Mis ventas | Ventas históricas por período, marca, modelo y forma de pago. | `sales:read`. Asesor de la venta. |
| Mis clientes | Cartera asignada, compras propias, oportunidades activas y seguimientos pendientes. | `clients:read`. Asignación de `perfiles_crm`. |
| Mis oportunidades | Pipeline, conversión, estado, motivos de pérdida y seguimientos. | `oportunidades:gestionar` o `clients:read` para seguimientos. Asesor o responsable y asignación de cartera. |
| Mis cotizaciones | Cotizaciones y su historial por estado y fecha. | `cotizaciones:leer`. Asesor de la cotización y cliente asignado. |
| Mis financiamientos | Expedientes propios por banco y estado. | `financing:read`. Asesor del expediente. |
| Mis reservas y citas | Citas y reservas, y pruebas de manejo. | `appointments:read` para citas, `reservations:read` para reservas y `pruebas-manejo:gestionar` para pruebas. Asesor en el registro. |
| Mis entregas | Última etapa de las entregas de mis ventas. | `entregas:gestionar`. Asesor de la venta. |
| Mis comisiones | Mis comisiones por estado e importe. | `employee:reports:self`. Asesor de la comisión. La base de cálculo está reservada a Administración. |
| Mi rendimiento | Comparación de ventas y cumplimiento de metas. | `sales:read`. Asesor de la venta y de la meta. |
| Inventario comercial | Disponibilidad, precio público, promoción, vigencia y oferta publicada. | `inventory:read`. Unidades disponibles y publicadas de sedes activas. Su agrupación cuenta unidades. |

### API y consultas

Prefijos `/api/admin/reports/center` y `/api/empleado/reports/center`. Cada uno ofrece estos endpoints GET:

| Sufijo | Respuesta |
| --- | --- |
| `/catalog` | Informes autorizados, categorías, filtros, columnas, agrupaciones y formatos. |
| `/options?report=…` | Valores de filtro que pertenecen al alcance autorizado. |
| `?report=…` | Vista previa, totales y gráficos del mismo conjunto filtrado. |
| `/print?report=…` | Filas de impresión, totales, responsable y fecha. |
| `/export/{csv\|xlsx\|pdf}?report=…` | Documento generado en el servidor. |

`server/postgres/services/report-center.js` define el catálogo, las proyecciones, las fuentes SQL y los permisos específicos. PostgreSQL limita primero la fuente a las operaciones propias, asignadas o de inventario comercial publicadas. Las opciones, etiquetas de filtros, totales, filas paginadas y exportaciones usan esa fuente. La aplicación rechaza con 403 los filtros de asesor, referencias directas y clientes ajenos en el centro personal. Las rutas históricas `/api/admin/reports` y `/api/admin/reports/export.csv` exigen ADMIN.

Las exportaciones usan el identificador de resultados de la vista previa y responden 409 si el conjunto cambió. PDF y Excel incluyen identidad de Aura Motors, responsable, fecha, período, filtros y totales. Excel incluye una hoja de agrupación cuando hay grupos y el PDF añade subtotales cuando hay más de uno. Las fechas de los reportes usan la zona horaria de Santo Domingo.

### Verificación y límites

- Pruebas HTTP con las sesiones de un administrador, dos asesores existentes en una copia PostgreSQL de QA y un cliente. Se comprobaron 31 reportes administrativos y 13 por asesor, vista previa, impresión y descarga en los tres formatos.
- Los valores de XLSX y CSV se cotejaron con las filas de impresión y la primera página de vista previa. Se compararon ventas, clientes, cartera, financiamientos, comisiones e inventario con consultas PostgreSQL independientes. Se ejercitó el rechazo 403 entre asesores y el rechazo de descargas empresariales.
- Playwright en Edge comprobó la navegación, filtros, impresión y descarga en los dos centros, con revisión Axe en tema oscuro a 1440 px y tema claro a 390 px. Se renderizaron y revisaron los PDF de ejemplo de ambos roles.
- `npm.cmd run test:reports` reproduce las pruebas con `DB_NAME` apuntando a una copia `AuraMotorsQA_…` local con dos asesores activos y una comisión existente. `AURA_REPORT_BROWSER_MODULE` indica el `package.json` desde el que cargar `playwright-core` y `axe-core` para la verificación visual. Las sesiones de prueba se revierten al terminar.
- Los costos y márgenes dependen de una compra registrada. Los ingresos representan ventas comerciales registradas. Beneficio neto contable, cobros completos, desembolsos y bonificaciones independientes requieren registros contables que el esquema actual no captura.

## Ateliers y Google Maps

En Administración, abre **Gobernanza → Ateliers** para actualizar dirección, contactos, horario y estado público. Latitud y longitud se registran juntas, con hasta seis decimales. Municipio, sector, Google Place ID y fotografía propia son opcionales. La sede principal permanece activa. La fotografía apunta a un recurso propio que ya existe localmente.

Abre **Mapa de ubicación** para revisar las coordenadas del formulario. El modo **Seleccionar el punto en el mapa** rellena latitud y longitud. **Guardar atelier** es la acción que persiste y publica el cambio. Comprueba la entrada antes de guardar.

Contacto toma las ubicaciones activas de PostgreSQL. El selector actualiza dirección, datos de contacto, enlace de indicaciones y sede preferida del formulario. **Ver vehículos disponibles** filtra el catálogo por esa sede. **Agendar visita** abre el formulario de citas de Mi Aura, con el inventario disponible del atelier. El detalle del vehículo, las citas del cliente y las compras y reservas de Mi Garaje enlazan al atelier registrado.

Contacto usa Leaflet con cartografía de OpenStreetMap cuando no hay una clave de Google Maps Embed. Los botones cambian de sede. El mapa de respaldo permite seleccionar los marcadores de las sedes con coordenadas registradas y verlos juntos cuando hay más de uno. Si falla la cartografía, el aviso y el enlace a Google Maps siguen disponibles. [Política de teselas de OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/)

Los recuadros de Piantini y Villa Olga sirven como referencia. La dirección de Piantini corresponde al complejo Acrópolis Center y la de Villa Olga identifica una avenida y un sector. Las fuentes consultadas ubican ambas zonas y queda por confirmar la entrada de cada atelier. [Banco Central](https://cdn.bancentral.gov.do/documents/sistema-de-pagos/informacion-general/documents/lbtr.pdf?v=1574380800114) · [Oficina Nacional de Estadística](https://www.one.gob.do/media/ni2j1tt1/atlascondici%C3%B3ndelainfraestructuradelsistemavialurbanosantiagodeloscaballerosrepdom2015.pdf)

Cuando Administración registra coordenadas, el mapa alternativo muestra su marcador. Con `GOOGLE_MAPS_EMBED_KEY` y coordenadas o Place ID registrados, Contacto abre Google Maps Embed para la sede seleccionada. El control **Usar mapa alternativo** permanece disponible.

Si ya existe una clave autorizada por el titular, configura `GOOGLE_MAPS_EMBED_KEY`, restringida a los sitios web autorizados y a Maps Embed API, y reinicia el servidor. Esta es una clave de navegador y debe ser distinta de cualquier secreto de servidor. Estado sin credenciales y recomendaciones de Google. [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) · [Maps Embed API](https://developers.google.com/maps/documentation/embed/embedding-map)

## Documentos comerciales

En Mi Aura, abre **Seguimiento → Mis documentos → Documentos de mis operaciones**. Según los registros de la cuenta, aparecen comprobantes de reserva, detalles de cita, resumen y amortización referencial, resumen de venta, comprobante de entrega, evaluación Trade-In y solicitud de posventa. Las cotizaciones formales conservan su descarga desde **Cotizaciones & Comparaciones**.

En Administración, cada fila de **Reportes** ofrece **Expediente**. Ventas, rentabilidad, ingresos, rendimiento y tiempo hasta la venta enlazan al expediente comercial para cuentas con permiso de lectura de ventas. Los demás informes descargan el detalle de la fila en PDF con el permiso de exportación de reportes. Estos PDF identifican el uso interno o del cliente. Los documentos de venta y reserva son documentos comerciales y no tienen efectos fiscales ni acreditan cobros. Las cuotas de amortización son referenciales y la última cuota se ajusta por redondeo.

## Arranque y migración

```powershell
npm.cmd install
npm.cmd run db:migrate
npm.cmd run dev
```

La migración `35-ubicaciones-ateliers.sql` añade campos geográficos opcionales. El registro de migraciones conserva la aplicación idempotente. Se mantienen las rutas anteriores de reportes para compatibilidad.

## Archivos principales

| Área | Archivos |
| --- | --- |
| Consultas y permisos | server/postgres/services/report-center.js, opportunity-stages.js, cotizaciones.js |
| Exportadores de reportes | server/postgres/services/report-files.js |
| Rutas | server/postgres/routes/report-center.js, admin.js, employee.js, oportunidades.js, cotizaciones.js, server/postgres/router.js |
| Ateliers y filtros geográficos | server/postgres/services/ateliers.js, repositories/catalog.js, repositories/operations.js |
| Centro de Reportes | js/admin/report-center.js, js/empleado/app.js, css/pages/report-center.css, empleado.html |
| Pruebas de reportes | scripts/report-center-qa.js, package.json |
| Administración, Contacto y Mi Aura | js/admin/ateliers.js, js/admin/app.js, js/admin/modules-core.js, js/empleado/app.js, pages/contacto.html, css/pages/contacto.css, js/ateliers.js, js/public-sync.js, js/vehicle-components.js, js/mi-aura/modules-commercial.js |
| Migración y configuración | database/35-ubicaciones-ateliers.sql, scripts/migrate.js, .env.example, package.json, package-lock.json |

## Alertas operativas

El dashboard de Administración muestra pendientes operativos y enlaces al registro exacto en el Centro de Reportes. El listado se calcula a partir del estado actual de PostgreSQL. 
