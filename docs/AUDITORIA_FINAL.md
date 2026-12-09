# Auditoría final de Aura Motors

Corte de trabajo del 29 de noviembre de 2026. Proyecto `C:\Users\K1024\Downloads\Aurawebstudio`.

## Versión y alcance

La carpeta conserva los cambios manuales del 28 y 29 de noviembre. Se verificaron los archivos PostgreSQL de empleado, cotizaciones, oportunidades y autorizaciones, el servicio de precio comercial, los módulos JS correspondientes y la conexión real. Git resuelve la carpeta personal como raíz del repositorio y considera Aurawebstudio sin seguimiento propio. Se usó el respaldo de fuentes como punto de comparación.

El servidor arranca con Express y PostgreSQL. Las pantallas usan HTML, CSS, JavaScript modular y la integración existente de Tailwind. La portada conserva GSAP y ScrollTrigger. Node.js 24.21.0 y PostgreSQL 18.6 ejecutaron las pruebas. El código de demostración JSON permanece como referencia histórica fuera del router activo.

El cotizador toma la jerarquía compacta, los números tabulares y el rojo de acción del sistema propio de Aura Motors. Se revisaron `DESIGN.md`, `design/design.md`, SVG del repositorio y las referencias históricas de Ferrari y Lamborghini para conservar las superficies, la jerarquía y el uso dosificado del acento. Se aplicó Refero Design con los recursos locales y Ponytail para mantener acotados los cambios.

Playwright y Axe se ejecutaron con Microsoft Edge. Product Design, Refero Design, Impeccable, Taste, Emil Design Engineering, Make Interfaces Feel Better, Anti UI Slop, Web Design Guidelines, Transitions.dev, Canvas Design y Animate estaban disponibles como skills locales. Context7 figura disponible como herramienta. Mobbin y Refero MCP no estaban expuestos en esta sesión. Lighthouse no se ejecutó.

## Integridad y seguridad

- Se guardó un archivo de fuentes y un respaldo PostgreSQL local, comprobados mediante sus índices de contenido. El respaldo de datos se mantuvo fuera de la entrega compartible.
- Se reutilizó la función financiera instalada. Se registraron las migraciones 32 a 34. Los registros de producción conservaron sus conteos de referencia y OP-3 sigue abierta sin cotización ni venta.
- Las ventas de ambos paneles pasan por el mismo cierre, con bloqueos de oportunidad, cotización, unidad y crédito. El usuario que cierra queda en auditoría y el asesor del expediente queda en la venta.
- Una cotización vinculada conserva cliente, vehículo y moneda. Las autorizaciones vigentes protegen la unidad y el borrador original. Una autorización aprobada se aplica a un único borrador compatible.
- El expediente bancario exige identificar el banco antes de aprobar y queda protegido cuando se usa en una venta. Se limitaron los detalles de errores del servidor.
- La expiración libera reservas vencidas utilizando los triggers existentes. El cierre de sesión se verificó con una cookie real en la copia QA.

## Continuación operativa

Se alinearon los formularios de Employee Workspace, Administración y Mi Aura con sus rutas PostgreSQL. Se conectaron documentos PDF de venta, se corrigieron los enlaces de correo a Mi Aura y se protegieron expedientes al transferir clientes con operaciones activas. La prueba de correo de producción QA-EC3869FF apareció en Recibidos de Gmail, según la confirmación y captura del usuario.

## Prioridades y cierre

| Prioridad | Estado | Alcance |
|---|---|---|
| P0 | Probado | OP-3 y AC-1, precio especial, emisión, PDF, aceptación, financiamiento persistido, aprobación, cierre financiado, cierre al contado, expiración, entrega y Mi Garaje. |
| P0 | Probado | Las seis clases de autorización, expiración, autoaprobación, autorización ajena, cierre sin aceptación o aprobación bancaria, precio o tasa modificados y doble venta o comisión. |
| P1 | Probado en QA | Studio administrativo, compatibilidad y guardado, comparación publicada y lista de espera del empleado. |
| P1 | Configuración inicial verificada en producción | Aura Studio ofrece la configuración original de la Ford F-150 Raptor R con cuatro fotos del catálogo y un total de RD$2,500,000, sin recargo. Se registró la Política Estándar Atelier 2.5% sobre el importe de venta. El alta quedó en auditoría. |
| P1 | Probado en QA | Recepción, salida y regreso de prueba de manejo, reactivación, transferencia de expedientes, traslados entre sedes, Trade-In, PDF de venta, Showroom y base de conocimiento. SMTP local verificó entrega, privacidad y reintentos. |
| P2 | Verificado en QA local | Axe en Edge sobre 68 vistas por tema claro y oscuro, con activación de menús por teclado. También se verificaron recorridos a 390 px y 704 lecturas con hasta 32 solicitudes en paralelo. |
| P2 | Pendiente de cobertura adicional | Pruebas manuales con lectores de pantalla, combinaciones de formatos y estados en otros formularios secundarios y medición de carga sostenida con volumen representativo de producción. |
| P3 | Fuera del corte | Rediseño global y ampliaciones de reportería. |

La pasada previa de navegación cubrió 66 pantallas y selecciones de menú sin errores de JavaScript detectados. La revisión posterior de accesibilidad cubrió 68 vistas por tema en Edge. El detalle y las limitaciones están en [Informe de pruebas](INFORME_DE_PRUEBAS.md) y [Matriz de funcionalidades](MATRIZ_FUNCIONALIDADES.md).

## Cambio de prioridad

La ampliación de reportes y ateliers pasó a prioridad inmediata. El punto de respaldo conserva el código previo a esta fase con las mejoras de accesibilidad. Quedaron pendientes de la fase anterior la prueba manual con Narrador y la cobertura adicional de formularios.
El detalle operativo y de instalación se encuentra en [Centro de Reportes, ateliers y documentos](CENTRO_REPORTES_Y_ATELIERS.md).
