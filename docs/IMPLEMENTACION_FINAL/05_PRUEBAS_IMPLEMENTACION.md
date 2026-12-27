# Pruebas de implementación

El Worker que sirve la URL pública aún devuelve el 503 del piloto. La versión corregida se ejecutó en Wrangler con Express y PostgreSQL de QA. Además, una instancia local de workerd recorrió el túnel HTTPS activo, el Express de la PC y el Supabase real. Las escrituras comerciales de prueba usaron copias aisladas. En Supabase se probaron lectura, escritura y procedimientos de autenticación en transacciones revertidas. Se capturaron los correos de prueba en SMTP local.

## Matriz de aceptación

| Caso | Evidencia ejecutada | Entorno |
| --- | --- | --- |
| CP-001 · Arranque | Express inició con ambos perfiles y Wrangler sirvió la compilación local | PostgreSQL local, Supabase, Wrangler |
| CP-002 · Conexión | Node consultó `postgres` como `aura_app`. TLS verificado en ambos tramos | Supabase real |
| CP-003 · Cliente | Login mediante API real, panel y permisos | Wrangler y PostgreSQL QA |
| CP-004 · Administrador | Login real, cookie, panel, informes y permisos | Wrangler y PostgreSQL QA |
| CP-005 · Empleado | Login real, cookie, panel e informes de cartera | Wrangler y PostgreSQL QA |
| CP-006 · Credenciales incorrectas | 401, bloqueo a los cinco intentos, desbloqueo por recuperación, rechazo de la contraseña anterior y acceso con la nueva | Wrangler y PostgreSQL QA. Procedimientos contrastados en Supabase con ROLLBACK |
| CP-007 · Registro | Alta aislada, correo, token de verificación y nuevo inicio de sesión | Wrangler, PostgreSQL y SMTP QA |
| CP-008 · Sesión | Cookie segura, sesión tras reiniciar Express, revocación y expiración | Wrangler y PostgreSQL QA |
| CP-009 · Catálogo | API 200 y 13 vehículos públicos. Chrome a 1366 y 390 px | Workerd local con Supabase real, y Chrome con base QA |
| CP-010 · Alta de vehículo | Creación por API con montaje de inventario y compra | PostgreSQL QA |
| CP-011 · Inventario | Movimientos, estado tras venta, protección contra doble venta y liberación de reserva | PostgreSQL QA |
| CP-012 · Reserva | Creación, conflictos, cancelación y persistencia con contraste SQL | PostgreSQL QA y Chrome |
| CP-013 · Asignación | Continuidad, balance, concurrencia, exclusiones y visibilidad por asesor | PostgreSQL QA y Chrome |
| CP-014 · Cotización | Borrador, edición, emisión, aceptación, restricciones y PDF | PostgreSQL QA |
| CP-015 · Financiamiento | Precio, entrada, cuota, plazo, crédito, aprobación y cierre | PostgreSQL QA |
| CP-016 · Autorizaciones | Descuento y precio especial, contexto e impedimento de autoaprobación | PostgreSQL QA |
| CP-017 · Customer 360 | Eventos, filtros y aislamiento de expedientes | PostgreSQL QA |
| CP-018 · Lead Scoring | Vigencia, clasificación, repetición, permisos y expedientes | PostgreSQL QA |
| CP-019 · Aura Rewards | Niveles, canjes, margen, campañas, referidos, 16 reportes y persistencia | PostgreSQL QA |
| CP-020 · Aura Automations | Reintentos, concurrencia, alertas únicas y expiración | PostgreSQL QA |
| CP-021 · Aura Intelligence | Indicadores, filtros, permisos y exportaciones contrastados con SQL | PostgreSQL QA |
| CP-022 · Aura Experience | Encuesta única, NPS, reclamaciones y acceso por titular | PostgreSQL QA |
| CP-023 · Mensajería y notificaciones | Mensajería y asignación con Chrome. SSE real en Wrangler y control de acceso para polling temporal | PostgreSQL QA, Wrangler, Workerd local con Supabase |
| CP-024 · PDF | Cotización, reportes, expediente y descarga de cliente | Wrangler, PostgreSQL QA y Chrome |
| CP-025 · Excel | Archivos XLSX válidos, exportación y permisos de los tres catálogos de reportes | Wrangler, PostgreSQL QA y Chrome |
| CP-026 · Carga | Imagen creada y accesible tras reinicio. Foto real de catálogo servida por túnel | PostgreSQL QA y origen temporal |
| CP-027 · Documentos autorizados | Descarga como titular, evidencia de siete clases de expediente | PostgreSQL QA y Chrome |
| CP-028 · Acceso indebido | 401/403, reportes financieros, recursos de otra cartera y origen extranjero | PostgreSQL QA, Wrangler, Supabase real por el túnel |
| CP-029 · Persistencia | Sesión e imagen tras reinicio. Rewards conserva sus registros | PostgreSQL QA |
| CP-030 · Wrangler | 34 comprobaciones HTTP y recorrido real con Node | Workerd local |
| CP-031 · Empaquetado | 6,39 KiB, 2,15 KiB gzip, 126 assets, sin subida | Wrangler 4.172.1 |
| CP-032 · Archivos internos | Configuración, Git, servidor, privados y datos de trabajo fuera de la distribución | Workerd local y revisión de build |
| CP-033 · Caída del origen | HTTP 503 genérico sin caché y recuperación tras reiniciar Express | Workerd local |
| CP-034 · Otro dispositivo | Pendiente de promoción manual y prueba con un teléfono u otro equipo | URL pública |
| CP-035 · Rutas reales | Los endpoints ejecutaron Express. Se comprobaron salud real, catálogo y permisos a través del túnel | Workerd local con Supabase real y QA |

## Regresión y cobertura por módulo

- `npm run lint`, `npm run db:smoke`, pruebas unitarias de proxy y ejecución de `scripts/test-workers-integration.mjs`. Se comprobaron tres roles, CSRF, caducidad y revocación de sesión, flujos de correo, SSE, FFmpeg y respuesta parcial HTTP 206.
- Chrome recorrió Inicio, Catálogo, ficha de vehículo, Comparador, Studio, Nosotros y Contacto a 1366 px con tema oscuro y a 390 px con tema claro. Las 14 cargas devolvieron HTTP 200 sin excepciones de página ni 5xx del servidor local. Se interceptaron las escrituras de estas comprobaciones de navegación.
- `test:commercial` aprobó descuentos, cotización, autorización, financiación, venta, comisión y liberación de reservas. El escenario genera su propia oportunidad y unidad en la copia QA y evita depender de promociones comerciales activas.
- `test:reports` recorrió 54 reportes administrativos y 19 por cada uno de dos asesores. La prueba incluyó PDF, XLSX, CSV, impresión y datos SQL. Chrome verificó filtros, carga, vacío, descarga e impresión en admin, empleado y Mi Aura.
- `test:operations`, `test:ampliacion`, `test:rewards` y `test:reservation-advisors` cubrieron inventario, compras, proveedores, gastos, traslados, citas, posventa, reactivación, conocimiento, Customer 360, lead scoring, automatización, Rewards, NPS, reportes y reservas. `db:smoke` incluyó Studio, comparaciones, consultas, administración y los espacios de cliente y empleado.
- `test:ateliers` comprobó navegación, mapa, estados de proveedor, indicaciones alternativas, accesibilidad con Axe y persistencia de coordenadas en QA. El servicio Google remoto requiere clave autorizada. En las sedes sin coordenadas verificadas se presenta la dirección y la aproximación. No se cargaron coordenadas de prueba en Supabase.
- La base Supabase respondió con certificados verificados y cero claves foráneas sin validar. Se comprobó que la migración 43 está aplicada en ambos entornos. En Supabase se probó el procedimiento de autenticación con registro, verificación, bloqueo, recuperación y acceso con la contraseña nueva en una transacción revertida. Los avisos a Gmail se validaron solo con `verifySmtp()`, sin mensajes a destinatarios reales. Las tareas remotas permanecieron pausadas durante las pruebas.

## Verificación que queda en producción

Tras la promoción, abre `/__worker/health`, confirma `workers-origin`, revisa catálogo y multimedia, y comprueba inicio de sesión con cada rol desde el enlace. En otra red verifica la navegación. Para evidencia escrita crea solo el registro autorizado para la exposición y consulta por la clave exacta obtenida en pantalla.

```sql
SELECT current_database(), current_setting('server_version');
SELECT sku, titulo, estado_inventario
FROM public.vehiculos WHERE sku = 'SKU_DEMOSTRACION';
SELECT codigo_reserva, estado, asesor_id IS NOT NULL AS asignada
FROM public.reservas_citas WHERE codigo_reserva = 'CODIGO_DEMOSTRACION';
```

Consulta las [evidencias depuradas](evidencias/resultados-verificados.md) y el [manual de actualización](15_MANUAL_ACTUALIZACION_PRODUCCION.md).
