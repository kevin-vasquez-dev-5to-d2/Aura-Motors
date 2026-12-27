# Estado del enlace público

El 10 de diciembre de 2026, Cloudflare confirmó que la versión `678b794a-b6ea-4c8d-b936-ecb388146a46` recibe el 100 % del tráfico. La página de inicio, el catálogo y la consulta de sesión respondieron HTTP 200 mediante el túnel de la PC. [Activación en Cloudflare](docs/IMPLEMENTACION_FINAL/15_MANUAL_ACTUALIZACION_PRODUCCION.md)

Con Proton VPN activo en el mismo Wi-Fi, Express conectó con Supabase por el pooler IPv4 de transacciones en `6543` con el rol `aura_app` y TLS verificado. El arranque comprueba el `search_path` del rol porque el pooler puede cambiar la conexión física. La opción de sesión en `5432` sigue disponible y agotó su tiempo de conexión desde esta red.

El túnel `aura-motors-pc` estableció cuatro conexiones QUIC. Workers VPC dirige las peticiones de `AURA_ORIGIN` al servicio privado `aura-motors-express` en `127.0.0.1:3001`. Express conserva su comprobación del token de origen. [Cloudflare Workers VPC](https://developers.cloudflare.com/workers-vpc/configuration/vpc-services/)

Wrangler con el servicio VPC remoto comprobó HTTP 200 en Inicio, salud, catálogo y sesión anónima. El catálogo devolvió 13 vehículos de Supabase. Las rutas de administrador sin sesión devolvieron 401 y el endpoint interno del origen devolvió 404 a través del Worker. El ensayo aislado pasó 35 comprobaciones HTTP, incluido el registro inmediato. Playwright probó Chrome a 390 y 1366 px y DevTools abrió el formulario de acceso a 390 px usando el nuevo origen. Las URL públicas de previsualización quedaron deshabilitadas.
