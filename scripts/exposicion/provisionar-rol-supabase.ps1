param(
  [Parameter(Mandatory)][ValidatePattern('^[a-z0-9]{20}$')][string]$Proyecto,
  [Parameter(Mandatory)][string]$TokenGestionDPAPI,
  [Parameter(Mandatory)][string]$SalidaDPAPI
)
$ErrorActionPreference='Stop'
$credentialFile=[IO.Path]::GetFullPath($SalidaDPAPI)
$repository=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
if ($credentialFile.StartsWith($repository+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase) -or
    (Test-Path -LiteralPath $credentialFile) -or !(Test-Path -LiteralPath (Split-Path $credentialFile) -PathType Container)) {
  throw 'La salida debe ser nueva y estar en una carpeta privada fuera del repositorio.'
}

$secret=([Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))).ToLowerInvariant()
$secure=ConvertTo-SecureString $secret -AsPlainText -Force
$pat=Get-Content -LiteralPath $TokenGestionDPAPI | ConvertTo-SecureString
try {
  # La Management API recibe un verificador SCRAM. La contraseña se guarda cifrada para esta cuenta de Windows.
  $salt=[Security.Cryptography.RandomNumberGenerator]::GetBytes(16)
  $iterations=4096
  $algorithm=[Security.Cryptography.HashAlgorithmName]::SHA256
  $salted=[Security.Cryptography.Rfc2898DeriveBytes]::Pbkdf2($secret,$salt,$iterations,$algorithm,32)
  $client=[Security.Cryptography.HMACSHA256]::HashData($salted,[Text.Encoding]::ASCII.GetBytes('Client Key'))
  $stored=[Security.Cryptography.SHA256]::HashData($client)
  $server=[Security.Cryptography.HMACSHA256]::HashData($salted,[Text.Encoding]::ASCII.GetBytes('Server Key'))
  $verifier=('SCRAM-SHA-256${0}:{1}${2}:{3}' -f $iterations,[Convert]::ToBase64String($salt),[Convert]::ToBase64String($stored),[Convert]::ToBase64String($server))
  [Array]::Clear($salted)
  [Array]::Clear($client)
  [Array]::Clear($stored)
  [Array]::Clear($server)
  $secure | ConvertFrom-SecureString | Set-Content -LiteralPath $credentialFile -Encoding ascii
  $token=[Net.NetworkCredential]::new('',$pat).Password
  $sql=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'permisos-origen-supabase.sql'))
  $query="BEGIN;`n$sql`nALTER ROLE aura_app WITH LOGIN PASSWORD '$verifier';`nCOMMIT;"
  try {
    Invoke-RestMethod "https://api.supabase.com/v1/projects/$Proyecto/database/query" -Method Post -TimeoutSec 20 `
      -Headers @{Authorization="Bearer $token"} -ContentType 'application/json' `
      -Body (@{read_only=$false;query=$query}|ConvertTo-Json -Compress) | Out-Null
  } catch {
    throw ('Supabase no confirmó la creación transaccional. HTTP ' + [int]$_.Exception.Response.StatusCode +
      '. Comprueba si aura_app existe antes de repetir.')
  }
  'Rol aura_app creado y credencial guardada mediante DPAPI.'
} finally {
  $query=$null
  $verifier=$null
  $token=$null
  $secret=$null
  $secure.Dispose()
  $pat.Dispose()
}
