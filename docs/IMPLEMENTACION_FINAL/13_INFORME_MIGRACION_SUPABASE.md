# Verificación de la migración a Supabase

Se compararon `AuraMotorsDB` PostgreSQL 18.6 y el proyecto remoto `postgres` PostgreSQL 17.12. El inventario consultó los catálogos de PostgreSQL y contó cada tabla. El informe usa agregados y las definiciones se compararon localmente sin publicar datos privados.

| Componente de `public` | Local | Supabase |
| --- | ---: | ---: |
| Tablas | 119 | 119 |
| Registros del inventario | 1 143 | 1 141 |
| Columnas de las relaciones | 1 288 | 1 288 |
| Restricciones comparables | 684 | 684 |
| Claves foráneas validadas | 266 | 266 |
| Índices | 274 | 274 |
| Vistas / vistas materializadas | 19 / 0 | 19 / 0 |
| Funciones propias / procedimientos | 26 / 10 | 26 / 10 |
| Triggers | 30 | 30 |
| Secuencias / secuencias rezagadas | 39 / 0 | 39 / 0 |
| Tipos ENUM y tipos propios | 13 | 13 |
| Migraciones registradas | 42 | 42 |
| Bytes en columnas `bytea` | 284 440 | 284 440 |

La comparación normalizada encontró cero objetos faltantes o adicionales. Las 684 restricciones remotas comparables incluyen 118 PK, 266 FK, 72 UNIQUE y 228 CHECK. Se excluyó la representación de `NOT NULL` como objeto separado de PostgreSQL 18 y las rutinas propiedad de extensiones. Las diferencias de conteo se concentran en `sesiones_usuario` (109 local y 108 remoto) e `historial_accesos_auth` (221 local y 220 remoto), dos tablas operativas de autenticación. Se conservaron ambos historiales. Un inventario por conteos y tamaño binario no equivale a una comparación byte por byte de todas las filas.

La migración 43 reemplazó el cuerpo del disparador de bloqueo en ambas bases y registró su versión. El total de cada inventario aumentó en ese registro de migración. El procedimiento sigue bloqueando cinco intentos recientes. Después de restablecer la contraseña, el disparador respeta el inicio de una nueva serie de intentos. Las comprobaciones antes y después confirmaron los mismos usuarios y eventos de auditoría.

## Diferencias de definición explicadas

- Las dos restricciones sobre operación de auditoría y tipo de asignación de reservas aceptan los mismos valores. Los motores expanden los casts del arreglo de forma diferente.
- `rewards_members.referral_code` usa el mismo default funcional `encode(gen_random_bytes(12), 'hex'::text)`; la calificación visible depende del `search_path`.
- Nueve procedimientos relacionados con registro, sesión, recuperación, contacto y reserva, más la función de búsqueda de vehículos, tienen la misma configuración de rutina y el mismo hash del cuerpo al normalizar espacios y calificadores de `public` y `extensions`.
- `pgcrypto` es 1.4 local y 1.3 remoto. `pgcrypto` y `unaccent` están en `extensions` en Supabase. Node fija `public, extensions` y verificó directamente SHA-256, bcrypt y normalización de acentos.

## Conexión y permisos

El Session pooler usa 5432 y el rol de aplicación `aura_app`. Hay tres conexiones máximas en el pool de Node y seis en el límite del rol. El proceso puede seleccionar y modificar datos de la aplicación. Carece de superusuario, `BYPASSRLS`, creación de esquemas/tablas, truncate de usuarios y escritura del historial de migraciones. La credencial está cifrada mediante DPAPI fuera del repositorio. El acceso a Data API queda fuera de la arquitectura.

Se validó la CA oficial y el nombre del servidor con `verify-full`. Supabase exige SSL y la conexión real verificó TLS en el cliente y en `pg_stat_ssl` en el PostgreSQL alcanzado desde Supavisor. La configuración rechaza perfiles locales, usuarios administrativos y nombres de base incorrectos al iniciar como origen del Worker. [Guía de psql](https://supabase.com/docs/guides/database/psql) · [SSL enforcement](https://supabase.com/docs/guides/platform/ssl-enforcement)

## Operaciones y límites

El Express conectado al Supabase real devolvió HTTP 200 para salud, catálogo y sesión anónima, y 401 para el panel sin sesión. Una escritura de sesión de prueba fue visible dentro de su transacción y se comprobó su ausencia después de ROLLBACK. Una segunda transacción verificó registro, correo, inicio de sesión, bloqueo a los cinco fallos, recuperación y acceso posterior mediante los procedimientos de Supabase. Se revirtió la transacción y se confirmó la ausencia del usuario de prueba. Los recorridos comerciales completos de escritura usaron copias locales aisladas. El recorrido por el enlace público queda por verificar tras promover el Worker.

La base remota ocupaba 21 198 515 bytes en el inventario final, por debajo de los 500 MB del plan Free. Los archivos en disco se sirven desde el origen. Quedan por medir los consumos de tráfico y CPU bajo uso público. Supabase Free puede pausar proyectos por inactividad. [Plan Free](https://supabase.com/pricing)

El archivo `scripts/exposicion/inventario-db.sql` contiene la consulta de auditoría y `scripts/exposicion/comparar-inventarios.mjs` compara los resultados. El verificador conectado se ejecuta con `scripts/exposicion/verificar-origen-supabase.ps1`. Los inventarios y el respaldo privados constan en [HANDOFF](../../HANDOFF.md).
