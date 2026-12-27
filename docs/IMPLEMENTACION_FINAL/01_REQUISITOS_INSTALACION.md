# Requisitos de instalación y distribución

| Entorno | Requisitos |
| --- | --- |
| Desarrollo Express | Node.js 20.19 o superior, npm, PostgreSQL local y el archivo .env privado |
| Cloudflare Workers | Wrangler del lockfile, Node.js 22.12 o superior para compilar, Git y npm |
| Origen en Internet | Node.js LTS, almacenamiento persistente, FFmpeg, FFprobe, Chromium, salida SMTP y un nombre HTTPS alcanzable desde Workers. En la exposición se usa la PC con cloudflared |
| Base remota | Supabase PostgreSQL, rol aura_app, certificado CA y Session pooler en 5432. Secrets del origen fuera del repositorio |

Usa Node 24 para reproducir el entorno de prueba. En Windows ejecuta `npm.cmd ci`, `npm.cmd run db:check` y `npm.cmd run dev`. Armado de Workers con `npm.cmd run build:workers`. Sigue el [manual de actualización](15_MANUAL_ACTUALIZACION_PRODUCCION.md) para el enlace HTTPS y el almacenamiento. [Wrangler](https://developers.cloudflare.com/workers/wrangler/install-and-update/) · [TLS de Supabase](https://supabase.com/docs/guides/database/psql)
