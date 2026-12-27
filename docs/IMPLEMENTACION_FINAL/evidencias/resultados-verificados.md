# Evidencias de la integración

| Evidencia | Resultado observado |
| --- | --- |
| Cloudflare, versión pública y Wrangler tail | `a4158a2d-ca01-482f-9fc5-607fe0f2387a` al 100 %. `POST /api/auth/login` y `GET /api/auth/me` devolvieron 503. Tail registró las solicitudes sin excepción |
| Supabase y cliente PostgreSQL | 119 tablas, 1 141 registros, 42 migraciones, 266 claves foráneas validadas. TLS autorizado en Node y TLS activo en el servidor PostgreSQL |
| Escritura reversible | `aura_app` insertó una sesión de prueba, revocada y vencida. Una segunda transacción hizo registro y recuperación vía SQL. Tras ROLLBACK no quedaron cuenta ni sesión de prueba |
| Migración 43 | PostgreSQL local y Supabase registraron la corrección. Los recuentos de usuarios y eventos de auditoría se conservaron. La regresión comprobó bloqueo a los cinco fallos y nuevo inicio tras recuperar contraseña |
| Express de solo lectura con Supabase | 200 para salud, catálogo y sesión anónima. 401 para panel sin sesión |
| Workerd local con origen HTTPS y Supabase real | `/__worker/health` 200 `workers-origin`. Catálogo 200 con 13 unidades. Foto en disco 200 `image/jpeg`. Sesión anónima 200. Ambos streams sin sesión 401. Sonda interna 404 en el enlace Worker |
| Protección del túnel | Al llamarlo sin credencial, Express respondió 403. También rechazó un origen público distinto del configurado |
| Paquete Wrangler | 126 archivos públicos. El mayor mide 4 528 441 bytes. El código compilado mide 6,39 KiB y 2,15 KiB gzip. Wrangler terminó con `--dry-run: exiting now` |
| Instalación limpia | `npm ci --include=dev` instaló 249 dependencias en una carpeta temporal con el lockfile de la entrega. Wrangler 4.172.1 inició correctamente |
| Integración local | 34 respuestas HTTP previstas. Inicio de sesión de tres roles. Registro, verificación, recuperación, cierre, cookies, SSE, FFmpeg, HTTP 206, PDF y Excel |
| Chrome y Playwright | Siete vistas públicas a 1366 y 390 px. Reportes de admin a 1440 px. Reportes de empleado y mapa a 390 px. Mi Aura y reserva desde el navegador |
| Archivos y reinicio | La foto de QA y la sesión siguieron disponibles después de reiniciar Express. El corte se detectó como 503 controlado |
| SMTP | Dos mensajes recibidos por el servidor ficticio de pruebas. Autenticación Gmail confirmada con `verifySmtp()` sin enviar mensajes |
| Seguridad | Pruebas unitarias de origen, redirecciones y polling. Auditoría de npm de siete a cinco avisos, ninguno alto en el resumen final. Revisión de los dos commits accesibles |
| Versión pública corregida | Pendiente de subida y promoción manual. La prueba desde un segundo equipo y las operaciones públicas siguen pendientes |

La [captura de Chrome](catalogo-local-chrome.png) corresponde al catálogo público del entorno local. Los logs técnicos originales se conservan fuera de Git en la carpeta privada de [HANDOFF](../../../HANDOFF.md). En PowerShell se pueden repetir los comandos descritos en [las pruebas](../05_PRUEBAS_IMPLEMENTACION.md).
