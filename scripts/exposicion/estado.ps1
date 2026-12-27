param([ValidateRange(1,65535)][int]$Puerto=3000)
$ErrorActionPreference='Stop'
foreach ($ruta in @('/','/api/auth/me','/api/public/vehicles')) {
 $res=Invoke-WebRequest -Uri "http://127.0.0.1:$Puerto$ruta" -UseBasicParsing -TimeoutSec 10
 if ($res.StatusCode -ne 200){throw "Fallo en $ruta"}
 "HTTP $($res.StatusCode) $ruta"
}