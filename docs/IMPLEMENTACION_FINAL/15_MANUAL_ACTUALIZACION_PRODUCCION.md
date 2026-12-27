# Actualización manual de Aura Motors

## Activar la versión preparada

La versión `678b794a-b6ea-4c8d-b936-ecb388146a46` recibe el 100 % del tráfico desde el 10 de diciembre de 2026. Incluye el acceso móvil, el registro inmediato y la conexión con Express mediante `aura-motors-express`. Usa los siguientes pasos si preparas y verificas una versión posterior.

1. Mantén encendida la PC y conectado Proton VPN. Express y el túnel `aura-motors-pc` quedaron iniciados.
2. En **Deployments** del Worker `aura-motors`, abre **⋯ → Promote version** en la fila de la versión verificada y confirma **100 %**. [Abrir Deployments](https://dash.cloudflare.com/46540e1d046a871acf847bb6cc16dd9c/workers/services/view/aura-motors/production/deployments)
3. Comprueba que **Active deployment** muestra el ID de la versión elegida al 100 %. La verificación del enlace principal debe devolver HTTP 200 con `"profile":"workers-origin"`. [Comprobación pública](https://aura-motors.kevinazaeldelacruzvasquez34.workers.dev/__worker/health)

## Recuperar el origen después de reiniciar la PC

Conecta Proton VPN en el mismo Wi-Fi. Desde `C:\Users\K1024\Downloads\Aurawebstudio`, inicia Express en una ventana de PowerShell dedicada.

```powershell
$p = Join-Path $env:LOCALAPPDATA 'AuraMotorsMigration\workers-supabase-20261209-172241-8be086ca'
.\scripts\exposicion\iniciar-origen-temporal.ps1 `
  -CredencialDPAPI (Join-Path $p 'supabase-aura-app.dpapi') `
  -TokenOrigenDPAPI (Join-Path $p 'origen-temporal\origen-token.dpapi') `
  -CertificadoCA (Join-Path $p 'prod-ca-2021.crt') `
  -Datos (Join-Path $p 'origen-temporal\datos') `
  -PuertoPooler 6543
```

Abre otra ventana de PowerShell en la misma carpeta y levanta el túnel privado. El túnel conserva su identidad al volver a arrancar. [Conector para Workers VPC](https://developers.cloudflare.com/workers-vpc/configuration/tunnel/)

```powershell
$env:CLOUDFLARED_PATH = Join-Path $env:LOCALAPPDATA 'AuraMotorsTools\cloudflared.exe'
$env:TUNNEL_TRANSPORT_PROTOCOL = 'quic'
$env:TUNNEL_METRICS = '127.0.0.1:20241'
node --env-file=workers/local.env node_modules/wrangler/bin/wrangler.js tunnel run aura-motors-pc
```

El puerto de Supabase debe responder y `readyConnections` debe ser mayor que cero. Express escucha en `127.0.0.1:3001`. [Conexiones de Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres)

```powershell
Test-NetConnection 'aws-2-us-east-1.pooler.supabase.com' -Port 6543 -InformationLevel Quiet
(Invoke-RestMethod 'http://127.0.0.1:20241/ready').readyConnections
```

Durante la verificación las tareas programadas de Express permanecieron pausadas. Para habilitarlas, añade `-ActivarServiciosProgramados` al reiniciar Express. Mantén una sola instancia con tareas activas sobre esa base.

## Preparar una versión posterior

Conserva **Deploy command** en modo de prueba para promover las versiones manualmente. Compila los archivos estáticos, sube la versión con el secreto privado y pulsa **Promote version** en Cloudflare. [Campos de Builds](06_MANUAL_DESPLIEGUE_CLOUDFLARE.md) · [Versiones y despliegues de Workers](https://developers.cloudflare.com/workers/versions-and-deployments/deployment-management/)

```powershell
$secrets = Join-Path $env:LOCALAPPDATA 'AuraMotorsMigration\workers-supabase-20261209-172241-8be086ca\origen-temporal\worker-secrets-vpc.json'
npm.cmd run build:workers
if ($LASTEXITCODE -ne 0) { throw 'Falló la compilación de los recursos.' }
node --env-file=workers/local.env node_modules/wrangler/bin/wrangler.js versions upload --config wrangler.jsonc --secrets-file $secrets
```

Cloudflare conserva el código y los ajustes de cada versión. La versión `7d1536d9` depende del túnel temporal anterior y su API devuelve 503. Para una reversión posterior, elige una versión que siga usando un origen disponible. [Reversiones de Workers](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)
