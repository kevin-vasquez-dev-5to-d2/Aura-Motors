# Matriz de permisos de la ampliación comercial

Complementa la [matriz general](MATRIZ_DE_PERMISOS.md).

| Recurso | Administración | Asesor | Cliente |
| --- | --- | --- | --- |
| Lead Scoring | Lectura total con clients:read. Configura con settings:write | Lectura con clients:read y ámbito de cartera | Sin acceso |
| Customer 360 | Expedientes con clients:read y permisos de módulo | Cartera o reserva delegada. Operaciones según vínculo y permiso | Sin acceso al expediente interno |
| Aura Automations | Consulta settings:read. Configuración y ejecución settings:write | Recibe avisos y gestiona tareas propias | Recibe avisos asociados |
| Aura Intelligence | Dashboard con reports:read y clients:read. Costos con rentabilidad:leer | Sólo informes personales autorizados | Sin acceso |
| Encuestas | Agregados con atencion:gestionar | Línea de tiempo propia cuando corresponde | Respuesta única a encuestas propias con atencion:propia |
| Reclamaciones | Asignación, prioridad, respuesta, resolución y cierre con atencion:gestionar | Respuesta y gestión únicamente si es responsable | Crea y consulta sus propios casos con atencion:propia |
| Exportaciones | reports:export y ámbito de administración | employee:reports:self y filtros propios | Sin acceso |

La API controla los permisos. La asignación a una reserva activa conserva su ámbito comercial específico. Se aplican validaciones de tipos y propiedad en cada escritura.
