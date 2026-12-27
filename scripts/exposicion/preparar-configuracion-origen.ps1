param(
  [Parameter(Mandatory)][uri]$OrigenHttps,
  [Parameter(Mandatory)][string]$CredencialDPAPI,
  [Parameter(Mandatory)][string]$DirectorioPrivado
)
$ErrorActionPreference='Stop'
if (!$OrigenHttps.IsAbsoluteUri -or $OrigenHttps.Scheme -ne 'https' -or $OrigenHttps.UserInfo -or $OrigenHttps.IsLoopback -or
    $OrigenHttps.AbsolutePath -ne '/' -or $OrigenHttps.Query -or $OrigenHttps.Fragment -or
    $OrigenHttps.IdnHost -eq 'aura-motors.kevinazaeldelacruzvasquez34.workers.dev') {
  throw 'Indica el URL HTTPS del origen Express sin credenciales, ruta ni el dominio del Worker.'
}
$target=(Resolve-Path -LiteralPath $DirectorioPrivado).Path
$repo=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
if ($target -eq $repo -or $target.StartsWith($repo+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) {
  throw 'Los dos archivos contienen credenciales. Usa una carpeta privada fuera del repositorio.'
}
$envFile=Join-Path $target 'origin.env'
$workerFile=Join-Path $target 'worker-secrets.json'
if ((Test-Path -LiteralPath $envFile) -or (Test-Path -LiteralPath $workerFile)) { throw 'La salida ya existe. Elige una carpeta nueva.' }

$secure=Get-Content -LiteralPath $CredencialDPAPI | ConvertTo-SecureString
try {
  $dbPassword=[Net.NetworkCredential]::new('',$secure).Password
  if ($dbPassword -notmatch '^[a-f0-9]{48}$') { throw 'Usa la credencial generada para aura_app por el procedimiento de provisión.' }
  $shared=([Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))).ToLowerInvariant()
  $template=[IO.File]::ReadAllText((Join-Path $repo 'deploy/origin.env.example')).Replace("`r`n","`n")
  $template=$template.Replace("AURA_WORKER_ORIGIN_TOKEN=`n","AURA_WORKER_ORIGIN_TOKEN=$shared`n").Replace("DB_PASSWORD=`n","DB_PASSWORD=$dbPassword`n")
  if (!$template.Contains("AURA_WORKER_ORIGIN_TOKEN=$shared") -or !$template.Contains("DB_PASSWORD=$dbPassword")) {
    throw 'La plantilla de origen no se pudo rellenar.'
  }
  [IO.File]::WriteAllText($envFile,$template)
  @{AURA_WORKER_ORIGIN_URL=$OrigenHttps.GetLeftPart([UriPartial]::Authority);AURA_WORKER_ORIGIN_TOKEN=$shared} |
    ConvertTo-Json -Compress | Set-Content -LiteralPath $workerFile -Encoding utf8NoBOM
  'Configuración de origen y Worker generadas fuera de Git. Completa SMTP en origin.env.'
} finally {
  $template=$null
  $shared=$null
  $dbPassword=$null
  $secure.Dispose()
}
