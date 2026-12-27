# Servicios necesarios

| Servicio | Función | Estado |
| --- | --- | --- |
| Worker `aura-motors` | HTTPS, archivos públicos y enrutamiento de solicitudes | Versión `a4158a2d` activa en la inspección. Pasarela corregida probada en Wrangler y con el origen HTTPS real |
| Express en Node.js | API, reglas comerciales, sesiones, SSE y tareas de fondo | Activo de forma temporal en la PC y accesible desde Cloudflare con token. El origen permanente queda pendiente |
| Supabase PostgreSQL | Usuarios, sesiones y expedientes de Aura Motors | PostgreSQL 17.12. Conexión Node con rol `aura_app` y CA verificada |
| SMTP | Verificación, recuperación y notificaciones | Flujo de cuentas probado con SMTP aislado. Autenticación del proveedor habitual comprobada sin mandar correos |
| FFmpeg y Chromium | Normalización multimedia y PDF de cotizaciones | Se ejecutan en el origen. Compatibilidad de la VM definitiva por comprobar |
| Disco persistente | Imágenes dinámicas y archivos privados | Persistencia tras reinicio aprobada en QA. El origen temporal ya sirve fotos desde el disco de la PC |

Hyperdrive no es necesario cuando `pg` ya se ejecuta en el origen Node. La cuenta de Cloudflare devolvió cero configuraciones Hyperdrive. No se usaron Supabase Auth ni Data API.
