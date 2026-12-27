# Estructura de directorios

| Ruta | Función |
| --- | --- |
| `index.html`, `pages/`, `admin.html`, `empleado.html`, `mi-aura.html` | Entradas del navegador |
| `css/`, `js/`, `assets/`, `public/assets/`, `src/assets/` | Diseño, cliente y recursos públicos |
| `workers/index.mjs`, `workers/origin.mjs` | Rutas públicas y pasarela HTTPS |
| `wrangler.jsonc`, `.worker-assets/` | Configuración de Cloudflare y salida generada |
| `server.js`, `server/app.js`, `server/middleware/worker-origin.js` | Proceso Node, entrada Express y control de acceso del origen |
| `server/postgres/`, `server/db.js`, `database/` | Operaciones, autenticación, conexión y migraciones |
| `deploy/` | Plantillas de servicios, configuración y túnel administrado |
| `AURA_DATA_DIR/uploads/vehicles`, `AURA_DATA_DIR/private_uploads` | Archivos persistentes públicos y privados del origen |
| `scripts/exposicion/`, `docs/IMPLEMENTACION_FINAL/` | Preparación, comprobaciones y documentación |

El paquete de Workers incluye únicamente archivos públicos elegidos y la descarga pública del esquema. Node atiende las cargas operativas bajo `/uploads/vehicles/*`. PostgreSQL conserva los adjuntos que se almacenan como `bytea`. El despliegue de código se puede revertir sin reinicializar la base ni cambiar el directorio persistente.

```mermaid
flowchart LR
  Navegador -->|HTTPS| Worker["Worker aura-motors"]
  Worker -->|Páginas y recursos| Assets["Static Assets"]
  Worker -->|API y fotos por HTTPS| Express["Express en la PC"]
  Express -->|TLS por Session pooler| DB["PostgreSQL de Supabase"]
  Express -->|Cargas| Disco["Almacenamiento persistente"]
```
