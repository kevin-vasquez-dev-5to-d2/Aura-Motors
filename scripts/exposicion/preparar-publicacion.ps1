param([ValidateRange(1,65535)][int]$Puerto=3000,[Parameter(Mandatory)][uri]$UrlPublica)
$ErrorActionPreference='Stop'
if (!$UrlPublica.IsAbsoluteUri -or $UrlPublica.Scheme -ne 'https' -or $UrlPublica.UserInfo -or $UrlPublica.AbsolutePath -ne '/' -or $UrlPublica.Query -or $UrlPublica.Fragment) {
 throw 'Usa un origen HTTPS sin ruta ni credenciales.'
}
$tool=Get-Command cloudflared -ErrorAction SilentlyContinue
if ($tool) { & $tool.Source --version } else {
 $p=Join-Path $env:LOCALAPPDATA 'AuraMotorsTools/cloudflared.exe'
 if (!(Test-Path -LiteralPath $p)) {throw 'Falta cloudflared.'}
 & $p --version
}
if ($LASTEXITCODE -ne 0) {throw 'cloudflared no se pudo verificar.'}
"Origen local http://127.0.0.1:$Puerto"
"APP_URL $($UrlPublica.GetLeftPart([UriPartial]::Authority))"
'La publicación se inicia manualmente en otra consola.'