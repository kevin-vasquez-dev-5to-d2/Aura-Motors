$ErrorActionPreference='Stop'
Push-Location -LiteralPath (Join-Path $PSScriptRoot '../..')
try {
 & node.exe --version
 & npm.cmd --version
 node.exe -e "if(Number(process.versions.node.split('.')[0])<20)process.exit(1);for(const p of ['express','pg','exceljs','pdfkit','nodemailer','leaflet'])require.resolve(p);console.log('Dependencias verificadas.')"
 if ($LASTEXITCODE -ne 0) {throw 'Verifica Node.js >=20 y ejecuta npm ci.'}
 foreach ($name in @('ffmpeg','ffprobe')) {
  $tool=Get-Command $name -ErrorAction SilentlyContinue
  if ($tool) {"$name disponible."} else {"$name no está en PATH."}
 }
 if (Test-Path -LiteralPath 'node_modules/wrangler/bin/wrangler.js') {
  & node.exe node_modules/wrangler/bin/wrangler.js --version
  if ($LASTEXITCODE -ne 0) {throw 'Para el piloto Workers, verifica Node.js 22.12 o superior y ejecuta npm ci.'}
 } else {'Wrangler falta. Para preparar el piloto, instala las dependencias con npm ci.'}
 $chrome=@((Join-Path $env:LOCALAPPDATA 'Google/Chrome/Application/chrome.exe'),(Join-Path $env:ProgramFiles 'Google/Chrome/Application/chrome.exe')) | Where-Object {Test-Path -LiteralPath $_}
 if ($chrome) {'Google Chrome localizado.'}
} finally {Pop-Location}