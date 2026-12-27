# Compatibilidad de Workers con Aura Motors

| Módulo | Evaluación y decisión |
| --- | --- |
| HTTP y Express | Express puede adaptar HTTP a workerd. Aura Motors mantiene todas las rutas reales en Node y Workers las reenvía. Método, cuerpo, origen, cookies y respuesta se probaron con Wrangler |
| Supabase y Hyperdrive | Session pooler 5432 probado con pg, CA y `aura_app`. Hyperdrive sería relevante si consultas SQL vivieran en el Worker. No está configurado ni es necesario en esta arquitectura |
| FFmpeg | workerd no ejecuta `child_process.spawn`. La transcodificación existente se mantiene en Node |
| Chromium y PDF | `execFile` y temporales son parte del render de cotizaciones. Node usa Chromium. Browser Run Free ofrece 10 min por día y tres sesiones, y requeriría reimplementar y verificar el render |
| PDFKit, ExcelJS y CSV | Se generan en Node, preservando la paginación, buffers y permisos. Así el CPU de los reportes no se carga al Worker |
| SMTP | Sigue en Node. Workers bloquea TCP 25. Se probó el flujo con SMTP privado de QA y se verificó la autenticación TLS del proveedor habitual sin enviar correo |
| SSE | El Worker transmite el body de Express. Se recibió un evento comercial real en QA. La PC usa Quick Tunnel, que no admite SSE. Durante la exposición los paneles consultan avisos cada 30 y 45 s |
| WebSockets | El proyecto usa SSE para avisos y no declara Socket.IO ni rutas a WebSocket |
| Upload y persistencia | El origen sirve `/uploads/vehicles/*` desde disco persistente. Fotos privadas y documentos conservan sus controles. PostgreSQL conserva los adjuntos `bytea`. No se creó un bucket público |
| Automatizaciones | Node mantiene los procesos de 15 s y de un minuto. Cron de Workers trabaja con granularidad de minutos. Una instancia Node ejecuta reservas, correo pendiente, Rewards y automatizaciones. Se pausaron para las pruebas del origen temporal |
| Cookies, CORS y CSRF | Un solo origen web, cookie segura y comprobación CSRF de Express. El token del enlace permanece en los servidores |
| Assets | 126 recursos generados. Archivo mayor de 4 528 441 bytes. Archivos inmutables separados de cargas dinámicas |
| CPU y duración | Workers Free tiene 10 ms de CPU por petición, 128 MB, 100 mil peticiones/día y 50 subsolicitudes. El procesamiento largo queda en Node. El tiempo de CPU de producción sigue pendiente de medición |

Cloudflare Containers exige Workers Paid. Una VM Always Free de OCI puede alojar el origen con disco y salida HTTPS si existe capacidad. Debe verificarse su elegibilidad, política de recuperación por inactividad, soporte de Chromium/FFmpeg y conectividad SMTP. El origen de la exposición ya funciona en la PC y depende de que esta y cloudflared sigan activos. El túnel temporal carece de garantía de disponibilidad y admite hasta 200 solicitudes simultáneas. Un servidor con un túnel nombrado o proxy HTTPS es la siguiente opción para disponibilidad permanente y SSE. [Node.js en Workers](https://developers.cloudflare.com/workers/runtime-apis/nodejs/) · [Límites Free](https://developers.cloudflare.com/workers/platform/limits/) · [Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) · [Containers](https://developers.cloudflare.com/containers/platform/pricing/) · [Browser Run](https://developers.cloudflare.com/browser-run/pricing/) · [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)
