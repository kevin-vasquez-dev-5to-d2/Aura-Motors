param(
  [Parameter(Mandatory)][ValidatePattern('^[a-z0-9]{20}$')][string]$Proyecto,
  [Parameter(Mandatory)][ValidatePattern('^[a-z0-9-]+\.pooler\.supabase\.com$')][string]$Pooler,
  [Parameter(Mandatory)][string]$CredencialDPAPI,
  [Parameter(Mandatory)][string]$CertificadoCA, [switch]$PruebaHTTP, [switch]$PruebaTransaccion
)
$ErrorActionPreference='Stop'
$secure=Get-Content -LiteralPath $CredencialDPAPI | ConvertTo-SecureString
$values=@{
  DATABASE_URL=' '; DB_NAME='postgres'; DB_HOST=$Pooler; DB_PORT='5432'
  DB_USER=('aura_app.'+$Proyecto); DB_PASSWORD=[Net.NetworkCredential]::new('',$secure).Password
  PGSSLMODE='verify-full'; PGSSLROOTCERT=(Resolve-Path -LiteralPath $CertificadoCA).Path
  PGPOOL_MAX='3'; AURA_DB_EXPECTED_NAME='postgres'; AURA_SUPABASE_PROJECT_REF=$Proyecto
  AURA_SUPABASE_DB_ROLE='aura_app'; AURA_WORKER_ORIGIN='true'; NODE_ENV='production'
}
$prior=@{}
Push-Location -LiteralPath (Join-Path $PSScriptRoot '../..')
try {
  foreach ($item in $values.GetEnumerator()) {
    $prior[$item.Key]=[Environment]::GetEnvironmentVariable($item.Key,'Process')
    [Environment]::SetEnvironmentVariable($item.Key,$item.Value,'Process')
  }
  $nodeArgs=@('scripts/exposicion/verificar-origen-supabase.mjs')
  if ($PruebaHTTP) { $nodeArgs+='--http' }
  if ($PruebaTransaccion) { $nodeArgs+='--transaction' }
  & node.exe @nodeArgs
  if ($LASTEXITCODE -ne 0) { throw 'La comprobación del origen Supabase falló.' }
} finally {
  foreach ($item in $prior.GetEnumerator()) { [Environment]::SetEnvironmentVariable($item.Key,$item.Value,'Process') }
  $values.Remove('DB_PASSWORD')
  $secure.Dispose()
  Pop-Location
}
