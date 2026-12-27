param(
 [ValidateSet('Local','Supabase')][string]$Perfil='Local',
 [ValidateRange(1,65535)][int]$Puerto=3000,
 [string]$UrlPublica, [switch]$Comprobar, [switch]$ActivarServiciosProgramados
)
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$values=@{
 PORT="$Puerto"; HOST='127.0.0.1'; NODE_ENV='development'; AURA_TUNNEL='false'
 APP_URL="http://localhost:$Puerto"
 AURA_BACKGROUND_JOBS=if($ActivarServiciosProgramados){'true'}else{'false'}
}
if ($UrlPublica) {
 $url=[uri]$UrlPublica
 if (!$url.IsAbsoluteUri -or $url.Scheme -ne 'https' -or $url.AbsolutePath -ne '/' -or $url.UserInfo -or $url.Query -or $url.Fragment) {
  throw 'Usa un origen HTTPS completo y sin ruta.'
 }
 $values.APP_URL=$url.GetLeftPart([UriPartial]::Authority)
 $values.NODE_ENV='production'
 $values.AURA_TUNNEL='true'
}
$secret=$null
if ($Perfil -eq 'Supabase') {
 foreach ($line in [IO.File]::ReadAllLines((Join-Path $root '.env.supabase.local'))) {
  if ($line -match '^(DB_HOST|DB_PORT|DB_NAME|DB_USER|DB_SSL|PGSSLMODE|PGPOOL_MAX|AURA_DB_EXPECTED_NAME)=(.+)$') {$values[$Matches[1]]=$Matches[2]}
 }
 if ($values.DB_HOST -ne 'aws-2-us-east-1.pooler.supabase.com' -or $values.DB_PORT -ne '5432' -or
     $values.DB_NAME -ne 'postgres' -or $values.AURA_DB_EXPECTED_NAME -ne 'postgres' -or
     $values.PGSSLMODE -ne 'verify-full' -or !$values.DB_USER) {throw 'Verifica el perfil privado de Supabase.'}
 $values.DATABASE_URL=' '
 $secret=Read-Host 'Contraseña PostgreSQL del perfil Supabase' -AsSecureString
 if (!$secret.Length) {$secret.Dispose(); throw 'Falta la contraseña.'}
 $values.DB_PASSWORD=[Net.NetworkCredential]::new('', $secret).Password
}
$prior=@{}
Push-Location -LiteralPath $root
try {
 foreach ($item in $values.GetEnumerator()) {
  $prior[$item.Key]=[Environment]::GetEnvironmentVariable($item.Key,'Process')
  [Environment]::SetEnvironmentVariable($item.Key,$item.Value,'Process')
 }
 if ($Comprobar) { & node.exe scripts/check.js } else { & node.exe server.js }
 if ($LASTEXITCODE -ne 0) {throw "Falló el perfil $Perfil."}
} finally {
 foreach ($item in $prior.GetEnumerator()) {[Environment]::SetEnvironmentVariable($item.Key,$item.Value,'Process')}
 if ($secret) {$secret.Dispose()}
 $values.Remove('DB_PASSWORD')
 Pop-Location
}