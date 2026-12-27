# Reparación de la API detrás de Workers

## Incidente W-001

El 9 de diciembre de 2026 se comprobó el Worker público con `wrangler deployments status`, `versions view`, `wrangler tail`, Playwright y Chrome DevTools. La versión `a4158a2d` devolvió 503 en `POST /api/auth/login` y `GET /api/auth/me`. Tail registró los POST y el estado deliberado, sin excepciones. La rama responsable estaba en [workers/index.mjs de e785368](https://github.com/kevin-vasquez-dev-5to-d2/Aura-Motors/blob/e7853686091508e2f31c0bed1cc2c59dd37b1f05/workers/index.mjs#L36-L42). La versión solo tenía `ASSETS` y un Secret de compilación guardado por el usuario en Runtime.

## Solución preparada

El Worker reenvía al origen HTTPS mediante `workers/origin.mjs`. El origen valida el token sin filtrarlo, usa la URL pública canónica y repone encabezados de proxy verificados. Se conservan métodos, cuerpos, cookies, Range, códigos y SSE. El navegador mantiene un solo origen. Un fallo de conexión produce 503 con mensaje genérico. La ruta `/__worker/health` consulta la salud real del origen y la base.

El proceso remoto exige el proyecto Supabase, la base y el rol de aplicación configurados, validación TLS, un directorio de datos persistente y escucha en loopback. Las cargas operativas salen del almacenamiento de Node y los adjuntos privados conservan autorización en Express. FFmpeg, Chromium, SMTP y las tareas conservan su implementación.

## Verificación

Wrangler sirvió el frontend y ejecutó la API de Express con PostgreSQL aislado. Sesiones, permisos, registro, recuperación, SSE y cargas pasaron. En el entorno temporal, workerd alcanzó por HTTPS el Express de la PC y consultó el Supabase real con el rol limitado. Respondieron la salud, catálogo y fotos, y se respetaron permisos y rutas privadas. La versión que recibe tráfico cambia cuando el expositor promueve la versión corregida.

## Controles revisados

| Área | Control comprobado |
| --- | --- |
| Credenciales y archivos | Configuración, certificados y backups privados. Los Secrets de origen quedan en servidores. Verificación de índices de Git y empaquetado. La revisión de los dos commits disponibles no encontró coincidencias con los patrones de credenciales comprobados |
| Cuentas y cookies | bcrypt, token de sesión guardado por hash, rotación por recuperación, HTTP-only, Secure, SameSite=Lax y vencimiento. El enlace EventSource administrativo usa la cookie |
| Límites de autenticación | Validación de longitud, respuestas genéricas y límite por IP. El disparador SQL limita intentos recientes. La migración 43 respeta el reinicio del contador después de recuperar la cuenta |
| Solicitudes y frontend | Consultas parametrizadas en autenticación y rutas examinadas, validación de IDs, XSS mitigado con escape al generar contenido y CSRF sustentado en origen y cookies. Se mantuvieron encabezados base de protección |
| Autorización | Pruebas de acceso anónimo, cruce de cartera, adjuntos, informes de personal y selección por rol. Las rutas privadas validan al titular o permiso en Express |
| Dependencias | Dos avisos npm de nivel alto quedaron resueltos al cambiar la versión de `unzipper`. Persisten cinco avisos moderados en dependencias de empaquetado de ExcelJS. PDF, XLSX, CSV e impresión se volvieron a probar |

## Archivos de la integración

| Área | Archivos |
| --- | --- |
| Worker y compilación | `workers/index.mjs`, `workers/origin.mjs`, `workers/local.env`, `wrangler.jsonc`, `scripts/build-workers-assets.mjs` |
| Express y persistencia | `server.js`, `server/app.js`, `server/db.js`, `server/middleware/worker-origin.js`, `server/services/uploads.js`, administración y middleware de PostgreSQL |
| Base de datos | `database/43-reinicio-bloqueo-autenticacion.sql`, `scripts/migrate.js` y las comprobaciones de `scripts/exposicion/` |
| Paneles y dependencias | `js/admin/app.js`, `js/empleado/app.js`, `package.json` y `package-lock.json`. Los cambios de paneles afectan al transporte de avisos |
| Operación y pruebas | Plantillas de `deploy/`, configuración de ejemplo, suites de Workers, regresiones comercial y de reportes, documentación y evidencias |
