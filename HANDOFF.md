# Continuidad de la integración de Aura Motors

El repositorio está en `C:/Users/K1024/Downloads/Aurawebstudio`. Express está activo en `127.0.0.1:3001` usando Supabase por `6543`. El túnel privado `aura-motors-pc` funciona con Proton VPN conectado. La versión `678b794a` quedó cargada sin tráfico y el expositor puede promoverla desde **Deployments**. [Activación manual](docs/IMPLEMENTACION_FINAL/15_MANUAL_ACTUALIZACION_PRODUCCION.md)

## Respaldo privado verificado

- Referencia Git `codex/restore-workers-supabase-20261209-172241` en `e785368`.
- Carpeta `%LOCALAPPDATA%\AuraMotorsMigration\workers-supabase-20261209-172241-8be086ca`.
- Incluye `repositorio.bundle`, `cambios-locales.patch`, `estado-git.txt`, copia de uploads, guías anteriores y configuraciones cifradas por DPAPI.
- Dump `AuraMotorsDB-actual.dump` de 887 977 bytes. SHA-256 `B602BDCF4B9820A7A1A25F483671C4AE5612E9E4EFDF285D9E3AA1F2E640C55F`.
- En esa carpeta quedaron `supabase-aura-app.dpapi` y `prod-ca-2021.crt`. La credencial se puede leer con la misma cuenta Windows mediante los scripts que la usan. No sale en logs ni en Git.
- Los inventarios y logs de pruebas quedan en esa carpeta. `bases-qa.json` identifica las copias aisladas.
- La migración 43 se aplicó en ambas bases. `antes-43-local.sql` y `antes-43-supabase.sql` guardan la definición previa del disparador en la carpeta privada. El rollback del Worker no requiere revertir esta corrección.
- La subcarpeta `origen-temporal` contiene el directorio de datos, el token cifrado y `worker-secrets-vpc.json`. El túnel privado conserva su identidad al reiniciar cloudflared.
- Para recuperar código usa el bundle o la referencia de respaldo en otra carpeta y comprueba el patch. La documentación de producción incluye rollback de Worker. No es necesario restaurar PostgreSQL para revertir código.

## Reanudar después de la promoción

Comprueba el enlace público y su salud, incluida la navegación desde otro dispositivo. La PC tiene las tareas de Express pausadas hasta terminar la fase de pruebas. El manual 15 incluye cómo iniciar el proceso con tareas habilitadas. Para desvincularse de la PC se necesita un origen permanente con disco, Chromium, FFmpeg y SMTP. Consulta [ESTADO_PRODUCCION](ESTADO_PRODUCCION.md).
