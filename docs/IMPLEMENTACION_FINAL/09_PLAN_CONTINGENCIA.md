# Contingencia y reversión

| Síntoma | Acción |
| --- | --- |
| Cloudflare muestra el error del piloto | Comprueba el ID en Deployments. La versión que genera ese mensaje es `a4158a2d` |
| La versión nueva devuelve 503 | Comprueba URL y token del origen, `APP_URL`, servicio Node, conectividad HTTPS, TLS y perfil de Supabase con `/__worker/health` |
| Error TLS en Node | Usa la CA suministrada por Supabase y `PGSSLMODE=verify-full`. Verifica certificado y hostname con el procedimiento del manual |
| Hubo una regresión al promover | En Deployments, selecciona la versión activa anterior y ejecuta Rollback. La base y los archivos persistentes se conservan |
| Se cayó el origen público | Si solo se detuvo Express, relánzalo en el puerto 3001 con el manual 15. Si terminó cloudflared, genera otro túnel y actualiza su URL privada en la versión siguiente. La demostración local en el puerto 3000 funciona como contingencia |
| Los avisos tardan unos segundos | Quick Tunnel no transporta SSE. Los paneles consultan avisos cada 30 s en administración y 45 s en empleado cuando el stream está cerrado |
| Falla una notificación o documento | Verifica el proveedor SMTP desde el origen sin enviar a clientes. Comprueba FFmpeg, Chromium, espacio, permisos y el log técnico |

Se conservó un bundle privado, backup PostgreSQL, la configuración cifrada, cambios locales y archivos de carga. El identificador del respaldo y los pasos están en [HANDOFF](../../HANDOFF.md).
