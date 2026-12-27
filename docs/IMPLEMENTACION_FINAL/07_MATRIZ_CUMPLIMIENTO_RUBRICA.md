# Matriz de la rúbrica Hosting

Rúbrica RA3, 6to D2, 20 puntos posibles. Se leyó el documento `Rubrica Hosting.docx` y se usó la descripción de nivel Excelente de sus cinco criterios.

| Criterio | Qué demostrar | Evidencia y estado |
| --- | --- | --- |
| 1. Requisitos de instalación y distribución | Node, npm, Git, Wrangler, proceso Node, PostgreSQL y herramientas nativas | Documentos 01 y 15, compilación local verificada |
| 2. Estructura de directorios | Separación de web, Worker, servidor, migraciones, persistencia y archivos privados | Documento 02, distribución inspeccionada |
| 3. Servicios necesarios | Mostrar Workerd, Express, Supabase con rol limitado, SMTP, FFmpeg y Chromium | Servicios comprobados en sus entornos registrados. Workerd local alcanzó el origen HTTPS y la base remota |
| 4. Parámetros del servidor y cliente | Mostrar `wrangler.jsonc`, `deploy/origin.env.example`, TLS, host, base, secrets y cookie | Validado en QA, origen HTTPS y base remota. Pendiente activación pública |
| 5. Ejecución y almacenamiento | Navegación, tres roles, alta de vehículo, reserva y consulta que confirme la persistencia | Verificado en QA conforme a la matriz de casos. Falta repetir desde el URL público y verificar una escritura autorizada en Supabase |

Los puntos corresponden a la evaluación docente. El [informe de pruebas](05_PRUEBAS_IMPLEMENTACION.md) distingue evidencia local, remota y pendiente.
