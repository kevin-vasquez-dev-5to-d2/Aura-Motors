param([Parameter(Mandatory)][string]$Respaldo)
$ErrorActionPreference='Stop'
$path=(Resolve-Path -LiteralPath $Respaldo).Path
$private=(Resolve-Path -LiteralPath (Join-Path $env:LOCALAPPDATA 'AuraMotorsMigration')).Path
if (!$path.StartsWith($private+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase) -or [IO.Path]::GetFileName($path) -ne 'local.env') {throw 'Selecciona el archivo local.env del respaldo privado.'}
$target=Join-Path (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path '.env'
if (Test-Path -LiteralPath $target) {
 if ((Get-FileHash -LiteralPath $path).Hash -eq (Get-FileHash -LiteralPath $target).Hash) {'La configuración local ya coincide.'; return}
 $prior=Join-Path (Split-Path -Parent $path) ('antes-de-recuperar-'+[guid]::NewGuid().ToString('N')+'.env')
 Copy-Item -LiteralPath $target -Destination $prior
}
Copy-Item -LiteralPath $path -Destination $target -Force
if ((Get-FileHash -LiteralPath $path).Hash -ne (Get-FileHash -LiteralPath $target).Hash) {throw 'El archivo recuperado no coincide.'}
'Perfil recuperado. Reinicia Aura Motors con iniciar.ps1 -Perfil Local.'