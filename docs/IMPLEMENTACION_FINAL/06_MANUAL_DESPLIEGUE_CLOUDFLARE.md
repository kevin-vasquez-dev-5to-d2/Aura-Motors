# Configuración de Cloudflare Workers

Aura Motors utiliza el Worker existente `aura-motors`. Workers sirve los archivos públicos y reenvía `/api/*` y `/uploads/vehicles/*` a Express mediante HTTPS. Express usa Supabase, genera documentos, procesa multimedia y ejecuta las tareas. La URL pública se conserva.

## GitHub y compilación

| Campo de Builds | Valor |
| --- | --- |
| Repositorio | `kevin-vasquez-dev-5to-d2/Aura-Motors` |
| Worker | `aura-motors` |
| Rama | `main` |
| Root directory | `/` |
| Build command | `npm ci --include=dev && npm run build:workers` |
| Deploy command para validar | `npx wrangler versions upload --dry-run --config wrangler.jsonc` |
| Build variables | `SKIP_DEPENDENCY_INSTALL=1` y `WRANGLER_BUILD_PLATFORM=node` |
| Preview builds | Configuración recomendada desactivada para conservar el control de publicación |

En la inspección, la versión servida fue `a4158a2d-ca01-482f-9fc5-607fe0f2387a`. La configuración local declara `workers_dev: true` para reflejar la dirección existente. El último log de Builds proporcionado confirma que Cloudflare omitió Bun y ejecutó el comando npm indicado. La API de Builds devolvió 403 con la sesión CLI y no permitió confirmar el valor remoto actual de **Deploy command**. La actualización final la ejecuta el expositor.

Para una validación local:

```powershell
npm.cmd run build:workers
node --env-file=workers/local.env node_modules/wrangler/bin/wrangler.js versions upload --dry-run --config wrangler.jsonc
```

Express y su túnel temporal están preparados en la PC. El [manual 15](15_MANUAL_ACTUALIZACION_PRODUCCION.md) indica cómo subir, promover, comprobar y revertir la versión con los Secrets correspondientes. [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) · [Versiones de Workers](https://developers.cloudflare.com/workers/versions-and-deployments/deployment-management/)
