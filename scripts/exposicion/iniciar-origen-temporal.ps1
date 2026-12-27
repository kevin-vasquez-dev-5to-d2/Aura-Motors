param(
  [Parameter(Mandatory)][string]$CredencialDPAPI,
  [Parameter(Mandatory)][string]$TokenOrigenDPAPI,
  [Parameter(Mandatory)][string]$CertificadoCA,
  [Parameter(Mandatory)][string]$Datos,
  [ValidateRange(1024,65535)][int]$Puerto=3001,
  [ValidateSet('5432','6543')][string]$PuertoPooler='5432',
  [switch]$ActivarServiciosProgramados
)
$ErrorActionPreference='Stop'
$db=Get-Content -LiteralPath $CredencialDPAPI | ConvertTo-SecureString
$origin=Get-Content -LiteralPath $TokenOrigenDPAPI | ConvertTo-SecureString
$project='ppbdukqqgugwrzgfksvs'
$settings=@{
 NODE_ENV='production'; HOST='127.0.0.1'; PORT="$Puerto"
 APP_URL='https://aura-motors.kevinazaeldelacruzvasquez34.workers.dev'
 AURA_WORKER_ORIGIN='true'; AURA_TUNNEL='false'
 AURA_WORKER_ORIGIN_TOKEN=[Net.NetworkCredential]::new('',$origin).Password
 AURA_DATA_DIR=(Resolve-Path -LiteralPath $Datos).Path
 DATABASE_URL=' '; DB_HOST='aws-2-us-east-1.pooler.supabase.com'; DB_PORT=$PuertoPooler; DB_NAME='postgres'
 DB_USER="aura_app.$project"; DB_PASSWORD=[Net.NetworkCredential]::new('',$db).Password
 AURA_DB_EXPECTED_NAME='postgres'; AURA_SUPABASE_PROJECT_REF=$project; AURA_SUPABASE_DB_ROLE='aura_app'
 PGSSLMODE='verify-full'; PGSSLROOTCERT=(Resolve-Path -LiteralPath $CertificadoCA).Path; PGPOOL_MAX='3'
 AURA_BACKGROUND_JOBS=if($ActivarServiciosProgramados){'true'}else{'false'}
}
$chrome=Join-Path $env:LOCALAPPDATA 'Google/Chrome/Application/chrome.exe'
if(Test-Path -LiteralPath $chrome){$settings.AURA_PDF_BROWSER=$chrome}
$prior=@{}
Push-Location -LiteralPath (Join-Path $PSScriptRoot '../..')
try {
 foreach ($entry in $settings.GetEnumerator()) {
  $prior[$entry.Key]=[Environment]::GetEnvironmentVariable($entry.Key,'Process')
  [Environment]::SetEnvironmentVariable($entry.Key,$entry.Value,'Process')
 }
 & node.exe server.js
 if ($LASTEXITCODE -ne 0) { throw 'El origen temporal no arrancó.' }
} finally {
 foreach ($entry in $prior.GetEnumerator()) {
  [Environment]::SetEnvironmentVariable($entry.Key,$entry.Value,'Process')
 }
 $settings.Remove('DB_PASSWORD')
 $settings.Remove('AURA_WORKER_ORIGIN_TOKEN')
 $db.Dispose()
 $origin.Dispose()
 Pop-Location
}
