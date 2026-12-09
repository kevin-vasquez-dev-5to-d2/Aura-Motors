# Informe de continuidad de Aura Motors

30 de noviembre de 2026. Versión de trabajo en `C:\Users\K1024\Downloads\Aurawebstudio`.

## Funcionalidades y correcciones

- **Mapa público de ateliers.** Mantiene la selección, los datos de contacto, el inventario y la cita sincronizados. Dibuja un marcador por sede con coordenadas registradas y ofrece una vista conjunta al contar con dos o más. Las sedes sin un punto registrado muestran su zona de referencia y la búsqueda de dirección en Google Maps.
- **Google Maps.** Google Maps Embed se activa para una sede con coordenadas o Place ID y una clave configurada. Leaflet con OpenStreetMap conserva la navegación por zona, los marcadores registrados y el enlace a indicaciones. Un aviso informa cuando no se puede cargar la cartografía. Se corrigió el contraste del enlace de atribución, que Axe midió en 3,23:1 en tema oscuro.
- **Mapa de Administración.** El mapa se abre en el formulario existente de Ateliers. El selector de punto rellena las coordenadas a seis decimales. El botón de guardado valida permisos, persiste el punto en PostgreSQL y lo publica en Contacto. El selector queda disponible únicamente para cuentas con permiso de escritura.
- **Navegación de los tres paneles.** Una respuesta tardía podía escribir sobre el módulo recién seleccionado. Se reprodujo en Administración retrasando la respuesta del dashboard mientras se abría Ateliers. Cada navegación trabaja ahora con su propio contenedor y conserva los mismos atributos y estilos. Se probó el retraso en Administración, Empleado y Mi Aura.
- **Comprobación del esquema.** El arranque y `db:check` ahora comprueban las seis columnas geográficas de la migración 35. Esto permite detectar instalaciones que tienen registrada la versión pero carecen de las columnas necesarias.

## Resultados de pruebas

| Prueba | Resultado |
| --- | --- |
| Arranque normal con `server.js` | Express inició con PostgreSQL 18.6 en modo de solo lectura. `/api/public/ateliers` devolvió 200. El correo externo se mantuvo deshabilitado durante la prueba. |
| `npm.cmd run db:check` | Esquema actual válido. 97 tablas, 12 vistas y 12 vehículos publicados. |
| `npm.cmd run db:smoke` | Lecturas de Administración, Empleado y Mi Aura aprobadas, con catálogo público y rechazos de acceso comprobados. |
| `npm.cmd run test:reports` | 31 reportes en Administración y 13 para cada uno de dos asesores de QA. Vista previa, PDF, XLSX, CSV, impresión y rechazos 403 verificados. Ventas, cartera, financiamientos, comisiones e inventario contrastados con PostgreSQL. |
| `npm.cmd run test:commercial` | En una copia local nueva, se verificaron borrador, autorización, emisión, PDF, aceptación, financiamiento, rechazo de alteraciones, venta al contado y financiada, inventario, entrega en Mi Aura, comisión y expiración. |
| `npm.cmd run test:operations` | En otra copia local se verificaron recepción, prueba de manejo, reactivación, Trade-In, documentos privados, transferencia, traslado, promoción en Showroom y publicación y favoritos de conocimiento. |
| Playwright en Edge | 68 pantallas y selecciones de navegación revisadas. La última pasada registró cero errores de JavaScript y cero respuestas API inesperadas. |
| Mapa con Playwright y Axe | Sedes, enlaces, cita y encuadre probados a 1440 y 390 px. Se forzó una caída de teselas y se verificaron el aviso, el reintento y el enlace alternativo a Google Maps. Se seleccionaron y guardaron dos puntos en QA, se cambiaron los marcadores desde el mapa y se verificó la alternancia de proveedor con una respuesta controlada del iframe. |
| Preservación visual | La ficha de contacto contigua al mapa obtuvo el mismo SHA-256 antes y después, tanto a 1440 como a 390 px. Los estilos y componentes de los reportes se conservaron. |
| Rendimiento local | 80 lecturas de reportes y ateliers, con hasta 8 en paralelo y HTTP 200 en todas. Mediana 10 ms, p95 142 ms y máximo 180 ms. Medición sobre el volumen actual de la base local. |
| `npm.cmd run lint` y `npm.cmd audit --omit=dev --audit-level=high` | 130 archivos JavaScript y MJS validados. El registro de paquetes informó cero vulnerabilidades para las dependencias instaladas. |

Las operaciones de prueba se realizaron en copias PostgreSQL separadas. Los puntos seleccionados en QA se usaron para comprobar el guardado y los marcadores. La base activa no recibió esas ubicaciones, ventas, citas ni documentos.

## Archivos modificados

| Archivo | Cambio |
| --- | --- |
| `pages/contacto.html`, `css/pages/contacto.css`, `js/ateliers.js` | Controles de mapa público, marcadores, alternativas y contraste. |
| `js/atelier-map.js` | Configuración de Leaflet compartida por ambos mapas y manejo de errores de teselas. |
| `admin.html`, `css/pages/atelier-admin-map.css`, `js/admin/ateliers.js` | Mapa y selección de coordenadas en el formulario existente. |
| `js/admin/app.js`, `js/empleado/app.js`, `js/mi-aura/app.js` | Aislamiento de la vista durante la navegación asíncrona. |
| `server/postgres/services/ateliers.js`, `server/postgres/schema.js` | Activación de Embed para puntos registrados y validación de columnas geográficas. |
| `scripts/atelier-map-qa.js`, `package.json` | Prueba reproducible de mapa, guardado y navegación con respuesta tardía. |
| `docs/CENTRO_REPORTES_Y_ATELIERS.md` | Instrucciones operativas del mapa y de Google Maps. |

## Pendientes sujetos a información externa

- **Ubicaciones exactas.** Piantini y Santiago siguen sin coordenadas ni Place ID en la base activa. Se requiere el punto de entrada confirmado de cada atelier para publicar los marcadores. Tampoco hay fotografías de las sedes asociadas a esos registros.
- **Google Maps remoto.** La base activa no tiene una clave para Google Maps Embed configurada en el entorno. La prueba controlada comprueba el cableado del iframe, el cambio de proveedor y la alternativa, y queda pendiente una prueba contra Google con una clave autorizada. Los pasos están en [Centro de Reportes y Ateliers](CENTRO_REPORTES_Y_ATELIERS.md).
- **Contabilidad completa.** Beneficio neto contable, cobros y desembolsos requieren registros contables que el sistema todavía no conserva. Los reportes muestran la rentabilidad comercial disponible en PostgreSQL.
- **Alcance de accesibilidad y carga.** Se ejecutaron Axe y pruebas de navegación por navegador. Un recorrido con Narrador y una prueba sostenida con mayor volumen quedan fuera de la evidencia de este corte.

Para repetir el mapa en QA, configura `DB_NAME` con una copia local de la base activa sin puntos registrados, `AURA_REPORT_BROWSER_MODULE` con el `package.json` desde el que se cargan Playwright y Axe, y ejecuta `npm.cmd run test:ateliers`. La prueba guarda dos coordenadas en la copia y no se conecta al servicio de pago de Google.
