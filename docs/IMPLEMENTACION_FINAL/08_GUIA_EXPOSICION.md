# Guía de exposición

1. **Integrante 1, cuatro minutos.** Abre GitHub, `package.json`, `package-lock.json` y `wrangler.jsonc`. Muestra qué archivos quedan en Worker, qué ejecuta Express y dónde se guardan los datos. Criterios 1 y 2.
2. **Integrante 2, cuatro minutos.** Abre Supabase, ejecuta la consulta de inventario, muestra el rol `aura_app`, TLS y los nombres de los dos secrets. Presenta los resultados de Wrangler y los servicios nativos. Criterios 3 y 4.
3. **Integrante 3, cuatro minutos.** Mantén la PC y cloudflared en ejecución y realiza la promoción según el [manual de actualización](15_MANUAL_ACTUALIZACION_PRODUCCION.md). Desde el enlace público comprueba `/__worker/health`, catálogo y los tres roles. Demuestra alta y reserva con datos autorizados. Si falla el túnel, muestra el flujo en QA y la evidencia de conexión a Supabase. Criterio 5.

El [guion 11](11_GUION_EXPOSICION_PASO_A_PASO.docx) indica qué decir, qué pulsar y cómo recuperar la demostración.
