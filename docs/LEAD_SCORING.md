# Lead Scoring

El CRM calcula el puntaje comercial de 0 a 100 en PostgreSQL. Lo muestra en los directorios, expedientes y oportunidades. Los puntos de Aura Rewards se consultan por separado.

Las reglas de la [migración 39](../database/39-lead-scoring.sql) usan solicitudes, favoritos, Studio enviado, financiamiento en gestión, citas y pruebas completadas, Trade-In, cotización solicitada o aceptada y reservas activas. Cada tipo aporta una vez dentro de su ventana. El último evento del tipo conserva su referencia. Una cancelación o rechazo resta una vez durante 30 días. La inactividad aplica la penalización cuando se cumple el plazo configurado. El resultado se recalcula al consultar. Las señales muestran fecha, puntos y si se aplicaron.

Clasificaciones iniciales de 0–25 frío, 26–50 interesado, 51–75 potencial y 76–100 alta prioridad. La tasa del CRM usa oportunidades ganadas sobre todas las oportunidades de los clientes de la clasificación vigente. Puede variar cuando el cliente cambia de clasificación. La escala representa reglas comerciales.

Bajo `/api/admin/inteligencia-comercial` y `/api/empleado/inteligencia-comercial`, `GET /leads` filtra por `level` y `q`, y pagina con `offset`. `GET /leads/:id` muestra los motivos autorizados. Administración cambia reglas con `PUT /lead-rules`, con auditoría y validación. Clientes y empleados carecen de acceso a esa escritura. Un asesor de cartera ve la puntuación del cliente, con referencias de terceros ocultas. Una delegación por reserva limita la evidencia comercial a operaciones propias.

El botón Cotizar del catálogo distingue la solicitud de cotización en el formulario existente. El backend reutiliza solicitudes de la misma unidad mientras estén abiertas y serializa reintentos por cliente.
