# Compatibilidad con Cloudflare

Static Assets distribuye los archivos públicos de la aplicación. Express procesa la API y las cargas y conecta directo con el Session pooler de Supabase, sin Hyperdrive. En el túnel temporal los paneles conservan los avisos mediante consultas periódicas. Con un origen que admita SSE se mantiene el stream. [Límites y servicios necesarios](docs/IMPLEMENTACION_FINAL/12_INFORME_COMPATIBILIDAD_WORKERS.md)
