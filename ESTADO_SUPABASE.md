# Estado de Supabase

PostgreSQL `postgres` 17.12. Se verificaron 119 tablas, 1 141 registros, 42 migraciones y 266 claves foráneas. El rol `aura_app` conecta con `verify-full`. TLS está activo de Node a Supavisor y de Supavisor a PostgreSQL. La migración 43 corrigió el bloqueo posterior a la recuperación. Las pruebas de escritura y autenticación usaron transacciones revertidas y se verificó la ausencia de los registros de prueba. Las dos diferencias de conteo se limitan al historial de accesos y las sesiones. [Informe de migración](docs/IMPLEMENTACION_FINAL/13_INFORME_MIGRACION_SUPABASE.md)
