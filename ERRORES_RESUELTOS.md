# Registro de incidencias

| ID | Causa y alcance | Corrección | Evidencia |
| --- | --- | --- | --- |
| W-001 | `workers/index.mjs:36` en e785368 devolvía 503 por diseño en la API | Enrutamiento HTTPS a Express y diagnóstico de origen real | Tail, Chrome y Playwright sobre la versión anterior. Pruebas locales sobre la nueva |
| DB-001 | La CA privada del Session pooler faltaba en la confianza de Node | `PGSSLROOTCERT` con CA verificada y validación de hostname | OpenSSL y Node con autorización TLS |
| DB-002 | El tramo de Supavisor hacia PostgreSQL estaba sin TLS | Activación de SSL enforcement después de comprobar que no había conexiones de usuario y nueva consulta | API aplicada y `pg_stat_ssl.ssl=true` en conexión nueva |
| DB-003 | Faltaba un usuario de ejecución con privilegios limitados | Creación de `aura_app` con permisos de datos y sin DDL ni modificación de migraciones | Verificado con credencial DPAPI y consultas efectivas |
| QA-001 | La primera prueba de navegador bloqueó el CDN del CSS existente | Se permitió la carga GET de los recursos públicos usados por la aplicación | Chrome 1366 y 390 sin errores de JavaScript |
| SEC-001 | ExcelJS resolvía una versión de `unzipper` alcanzada por un aviso alto | Override al parche `0.12.5` | npm audit baja de dos altas a cero. Validación de PDF y XLSX registrada en resultados |
| SEC-002 | El stream administrativo podía incluir un token de sesión en el URL, aunque PostgreSQL solo usa la cookie o Authorization | `js/admin/app.js` utiliza la cookie existente en EventSource | Chrome y reportes de administración revisados en QA |
| W-002 | Quick Tunnel no transporta SSE | `workers/origin.mjs` habilita el polling de los paneles después de validar la sesión. `js/empleado/app.js` refresca avisos cuando el stream está cerrado | Tres estados de autorización en la prueba unitaria y 401 en el túnel para ambos paneles anónimos. SSE real en Wrangler con origen directo |
| QA-002 | El test de cotizaciones dependía de OP-3 y AC-1 ya consumidas, y el inventario reutilizado podía tener promoción | `scripts/commercial-qa.js` registra su propia unidad, oportunidad y autorización en PostgreSQL QA | Prueba comercial completa aprobada |
| AUTH-001 | Después de recuperar la contraseña, un intento incorrecto podía reaplicar el bloqueo contando fallos de la serie anterior | `database/43-reinicio-bloqueo-autenticacion.sql` exige también cinco fallos desde el último reinicio del contador antes de bloquear | Pasó en Express con Wrangler y en los procedimientos de Supabase. El test remoto se revirtió. Se conservó la auditoría |
