# GUÍA DE MIGRACIONES Y PUESTA EN MARCHA POSTGRESQL 18 (WINDOWS & LINUX)

## Operación vigente

`npm.cmd run db:migrate` trabaja exclusivamente sobre `AuraMotorsDB` con su historial de migraciones hasta la 30. Aplica la lista explícita de 31 a 34 bajo bloqueos de PostgreSQL. La migración 32 registra la función existente solo si su definición coincide. La 33 agrega `ventas.financiamiento_id`. La 34 registra la FK entre simulación y oportunidad. Ejecutar de nuevo el comando verifica el historial sin repetir cambios.

Usa `npm.cmd run db:check` después de migrar. Mantén `.env` fuera de archivos compartidos. Para validar un respaldo usa `pg_restore --list`. Para restaurar, el destino debe ser una base PostgreSQL **distinta** y dedicada a QA, con `pg_restore --exit-on-error --single-transaction --no-owner --no-privileges --dbname <base_QA> <respaldo>`. No restaures sobre el entorno de presentación.

La función `public.fn_calcular_financiamiento_por_precio(numeric,numeric,smallint)` toma un precio validado por el servidor, consulta el plan RD activo, verifica inicial mínima y máxima, admite tasa 0 y calcula cuota. La definición instalada redondea la cuota con interés a pesos completos. El cálculo de referencia por vehículo sigue disponible para otros flujos.

---


## 1. Requisitos Previos
- **Node.js** 20+ (probado en Node.js v22.x).
- **PostgreSQL 16 o 18** con usuario con privilegios de creación de objetos sobre la base destino (por ejemplo `AuraMotorsDB`).
- **Archivo `.env`** creado a partir de `.env.example`.

---

## 2. Secuencia Oficial de Migraciones (`database/`)

| Orden | Archivo | Contenido Principal |
|---|---|---|
| 01 | `database/01-esquema.sql` | Enums, tablas maestras RBAC (`roles`, `permisos`, `rol_permisos`, `usuarios`, `sesiones_usuario`), inventario (`sedes`, `marcas`, `vehiculos`, `vehiculo_imagenes`), peritaje 150 puntos, clientes CRM, consultas, reservas/citas, ventas, financiamiento y auditoría. |
| 02 | `database/02-integracion.sql` | Vistas públicas y operativas (`vw_catalogo_vehiculos_completo`, `vw_peritaje_resumen`), extensiones de compatibilidad y datos de catálogo base. |
| 03 | `database/03-rutinas.sql` | Funciones almacenadas, triggers de integridad y rutinas de expiración/cálculo en PostgreSQL. |
| 04 | `database/04-peritaje-resumen.sql` | Tablas y vistas de resumen técnico de 150 puntos por unidad certificada. |
| 05 | `database/05-employee-workspace.sql` | Tablas del Employee Workspace (seguimientos, notas comerciales, metas y notificaciones por rol/asesor). |
| 06 | `database/06-mi-aura-operaciones.sql` | Portales Mi Aura y Enterprise Admin: `favoritos_cliente`, `suscripciones_marca`, `proveedores`, `compras_vehiculos`, `gastos_operacion`, `comisiones`, `metas_empleado`, `traslados_sede`, `entregas`, `tasaciones_tradein`, `promociones`, `ordenes_posventa`, `conversaciones`, `mensajes`. |
| 07 | `database/07-studio-crm-avanzado.sql` | Aura Studio (`studio_modelos`, `studio_grupos_opciones`, `studio_opciones`, `studio_modelo_opciones`, `studio_reglas_compatibilidad`, `configuraciones_cliente`, `config_enlaces_compartidos`) y CRM avanzado (`oportunidades`, `autorizaciones_comerciales`, `asistencia_showroom`, `pruebas_manejo`, `transferencias_expediente`, `base_conocimiento`, `listas_espera`). |

Las migraciones ejecutadas se registran de forma idempotente en la tabla `schema_migrations` por `scripts/migrate.js`.

---

## 3. Paso a Paso en Windows (PowerShell + pgAdmin / psql)

### Paso 1: Crear la base de datos en PostgreSQL 18
Desde **psql** o **pgAdmin Query Tool**:
```sql
CREATE DATABASE "AuraMotorsDB"
  WITH ENCODING 'UTF8'
  LC_COLLATE = 'Spanish_Dominican Republic.1252'
  LC_CTYPE = 'Spanish_Dominican Republic.1252'
  TEMPLATE template0;
```
*(Si el sistema operativo está en inglés, usa `TEMPLATE template0` con el locale por defecto de tu instalación PostgreSQL).*

### Paso 2: Configurar `.env`
```env
PORT=3000
APP_URL=http://localhost:3000
DATABASE_URL=postgresql://postgres:TU_CLAVE@localhost:5432/AuraMotorsDB
DB_SSL=false
SESSION_SECRET=reemplazar_por_secreto_aleatorio_de_64_caracteres_hex
```

### Paso 3: Ejecutar migraciones y validar estado
```powershell
npm install
npm run db:migrate
npm run db:check
```
- `npm run db:migrate`: aplica en orden `01` a `07` dentro de transacciones seguras.
- `npm run db:check`: valida conexión, presencia de tablas críticas, vistas y conteo de catálogos.

### Paso 4: Importar inventario y catálogos iniciales (opcional)
Si deseas poblar el catálogo inicial y modelos de Aura Studio desde `server/data/aura_db.json`:
```powershell
npm run db:import-json
```

### Paso 5: Provisionar el primer Administrador (obligatorio en entorno limpio)
No existen contraseñas predeterminadas en el repositorio. Ejecuta el CLI de administración:
```powershell
$env:ADMIN_NAME="Administrador Aura Motors"
$env:ADMIN_EMAIL="admin@auramotors.do"
$env:ADMIN_PASSWORD="ClaveFuerte!2026Aura"
npm run db:admin
Remove-Item Env:ADMIN_PASSWORD
```
También es posible crear el primer `ADMIN` una única vez desde `/login.html` vía `POST /api/auth/bootstrap-admin` mientras `usuarios` esté vacía.

### Paso 6: Verificar smoke test con PostgreSQL activo
```powershell
npm run db:smoke
```
Cuando `DATABASE_URL` o `DB_HOST` está configurado, `smoke.js` verifica los cálculos de dominio más una transacción con rollback contra PostgreSQL sin ensuciar datos reales.

## Migración 35 de ubicaciones

Ejecuta npm.cmd run db:migrate. La migración 35-ubicaciones-ateliers.sql añade coordenadas en pares, municipio, sector, Place ID y ruta de imagen. Los campos son opcionales y las sedes existentes conservan sus datos.
