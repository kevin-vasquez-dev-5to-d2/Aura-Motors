# Parámetros del cliente y el servidor

| Parámetro | Valores |
| --- | --- |
| URL del cliente | `https://aura-motors.kevinazaeldelacruzvasquez34.workers.dev` |
| Origen Express | Quick Tunnel HTTPS de Cloudflare hacia `127.0.0.1:3001` durante la exposición. Para el entorno permanente usa un host HTTPS estable |
| Secrets de Workers | `AURA_WORKER_ORIGIN_URL` y `AURA_WORKER_ORIGIN_TOKEN` |
| Configuración de Express | `AURA_WORKER_ORIGIN=true`, el mismo token, `APP_URL` con URL pública, `NODE_ENV=production`, `AURA_DATA_DIR` persistente |
| Conexión PostgreSQL | `aws-2-us-east-1.pooler.supabase.com:5432`, `postgres`, `aura_app.ppbdukqqgugwrzgfksvs` |
| TLS y pool | `PGSSLMODE=verify-full`, `PGSSLROOTCERT` con CA de Supabase, `PGPOOL_MAX=3`, `search_path=public, extensions` |
| Sesiones | Cookie `aura_sid` con `HttpOnly`, `Secure`, `SameSite=Lax`, origen web único y permisos verificados en backend |

En local se conserva el perfil PostgreSQL original. En el perfil de origen publicado el servidor rechaza un host local, otra base, otro proyecto o el uso del usuario administrador. Los tokens se comparan en tiempo constante en Express. Workers descarta encabezados de proxy suministrados por el navegador y no sigue redirecciones hacia otros destinos con el token.

La contraseña de `aura_app` quedó cifrada con DPAPI. La pareja de Secrets de la exposición está preparada en el archivo privado que indica el [manual 15](15_MANUAL_ACTUALIZACION_PRODUCCION.md).
