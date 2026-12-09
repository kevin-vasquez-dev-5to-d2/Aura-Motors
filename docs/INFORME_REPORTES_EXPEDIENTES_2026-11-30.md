# Reportes y expedientes comerciales de Aura Motors

Verificación del 30 de noviembre de 2026.

## Incidencia y corrección

La venta del expediente informado existe en PostgreSQL. Las consultas recuperaron la venta, su oportunidad y su cotización. El campo de financiamiento estaba vacío y es opcional.

El error se reprodujo con la venta original en modo de solo lectura. La traza local mostró `TypeError: Cannot read properties of undefined (reading 'length')` en `server/postgres/services/report-files.js:130`, llamado por `commercialPdf` en `commercial-documents.js:108`. El renderizador de reportes esperaba una lista de agrupaciones, que los documentos comerciales individuales omiten.

El renderizador usa una lista vacía cuando genera un documento sin agrupaciones. El expediente volvió a descargarse con HTTP 200, `application/pdf`, `Content-Disposition: attachment; filename="aura-expediente.pdf"` y `Cache-Control: private, no-store`. El enlace sigue en la misma tabla y la descarga conserva la página de reportes.

La ruta del expediente exige el rol ADMIN y `sales:read`. Se verificaron HTTP 401 sin sesión, 403 para clientes y asesores, 400 con un identificador inválido y 404 para una venta inexistente. Las cotizaciones formales conservan su apertura en línea y aplican caché privada con `no-store`.

## Catálogo verificado

Cada informe autorizado se consultó por API para sus opciones, vista previa, impresión y descargas PDF, XLSX y CSV.

| Categoría administrativa | Informes comprobados |
| --- | --- |
| Ventas | Ventas registradas, con período, asesor, cliente, atelier, marca, modelo y forma de pago. |
| Inventario | Inventario y antigüedad, baja rotación, última unidad, movimientos, días hasta la venta, inventario comercial y costos del inventario. |
| Finanzas | Rentabilidad, financiamientos, comisiones, gastos, descuentos e ingresos por ventas. |
| CRM | Oportunidades, cotizaciones, clientes, citas y reservas, autorizaciones, demanda, pruebas de manejo y seguimientos. |
| Empleados | Metas y rendimiento por ventas. |
| Operaciones | Compras, traslados, entregas, posventa, tasaciones y proveedores. |
| Auditoría | Historial administrativo. |

Los 13 informes personales se probaron con dos asesores. Incluyen ventas, clientes, oportunidades, seguimientos, cotizaciones, financiamientos, citas y reservas, pruebas de manejo, entregas, comisiones, rendimiento, metas e inventario comercial. Los intentos de consultar o exportar datos administrativos o datos de otra cartera recibieron 403. El inventario comercial presentó solo unidades publicadas y disponibles con precios públicos.

## Resultados

| Prueba | Resultado |
| --- | --- |
| Botón **Expediente**, Edge | Descargó el PDF de la venta indicada desde el reporte de ventas. Una sesión de asesor recibió 403 en esa ruta. |
| Documentos comerciales | Se abrieron y extrajeron ocho PDF, incluidos expediente, cita, reserva, venta, financiamiento con amortización, entrega, Trade-In y posventa. La cotización formal también se verificó desde la API de su titular. Mi Aura descargó un documento desde Seguimiento. |
| Titularidad | Se comprobó el rechazo del asesor y de un cliente distinto para los documentos de la cuenta titular. |
| Reportes y exportación | 31 informes administrativos y 13 para cada asesor. Las celdas de Excel y CSV coincidieron con las filas de impresión y la primera página de la vista previa. Los PDF se generaron con encabezado válido. |
| PostgreSQL | Se contrastaron ventas, inventario, cartera, financiamientos, comisiones, rentabilidad, gastos, compras, conversiones, cotizaciones, traslados y auditoría. En el expediente original se comprobaron referencia, vehículo, fecha, forma de pago e importe. |
| Controles de navegador | Edge a 1440 px en Administración y 390 px en Empleado. Se probaron vista previa, filtros, estado vacío, carga, actualizar, restablecer, impresión y las tres descargas. Restablecer conserva el informe activo. Las vistas probadas no registraron errores JavaScript ni respuestas API inesperadas. |
| Estabilidad | `npm.cmd run lint` y `npm.cmd run db:smoke` pasaron. El cambio de interfaz se limitó a la lógica de Restablecer. |
| Continuidad del mapa | La prueba pendiente de reintentar la carga terminó correctamente. Se simuló una caída de teselas y se comprobó una nueva solicitud tras pulsar Reintentar. También pasaron el guardado de puntos en QA, la selección de marcadores y el mapa alternativo. |

## Archivos

- `server/postgres/services/report-files.js` aplica el valor por defecto para documentos sin agrupación.
- `server/postgres/routes/admin.js` valida rol y permiso del expediente.
- `server/postgres/routes/cotizaciones.js` completa la generación antes de enviar encabezados PDF privados.
- `js/admin/report-center.js` restablece filtros sin cambiar el informe seleccionado.
- `scripts/report-center-qa.js` comprueba documentos, permisos, descargas y controles del navegador.

## Límites de datos y verificación

- Los importes de cotizaciones se contrastaron con las cotizaciones en RD$ registradas. El informe actual agrega montos en RD$ y deja vacío el importe de otras monedas.
- Los costos y márgenes dependen de que exista un costo de adquisición registrado. Los ingresos representan ventas contabilizadas comercialmente. La base carece de los registros necesarios para certificar cobros, desembolsos y utilidad neta contable.
- El mapa conserva zonas de referencia hasta que se registren los puntos oficiales de ambas sedes. El servicio remoto de Google Maps queda sujeto a disponer de una clave autorizada. La alternancia con el proveedor se probó con una respuesta controlada del iframe.
