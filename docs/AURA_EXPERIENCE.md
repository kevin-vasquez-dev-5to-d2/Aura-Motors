# Aura Experience

Mi Aura muestra encuestas pendientes y respondidas y permite registrar quejas y sugerencias. Las invitaciones proceden de citas completadas, pruebas con registro de regreso, entregas marcadas como Entregado y posventa con fecha de finalización verificable. [Migración 41](../database/41-aura-experience.sql)

Cada operación tiene una encuesta única. El titular responde seis valoraciones de 1 a 5 y puede añadir un comentario y una recomendación de 0 a 10. NPS es el porcentaje de promotores (9–10) menos el de detractores (0–6) entre quienes respondieron la pregunta. Se informa el número de respuestas. Los desgloses de promedios y NPS se muestran con al menos cinco observaciones respectivas.

Una reclamación admite un vínculo con una operación propia, responsable, prioridad, estado e historial. Administración asigna, prioriza y supervisa. El empleado atiende únicamente sus reclamaciones. El cierre exige resolución y los cambios relevantes generan avisos de Mi Aura. Las respuestas y resoluciones del titular se muestran en Mensajería Concierge con enlace al caso, utilizando el mismo historial. La evaluación no admite edición de personal.

Cliente en `/api/mi-aura/experiencia`, `POST /encuestas/:id/responder` y `POST /reclamaciones`. Administración y asesor en `/api/admin/experiencia` y `/api/empleado/experiencia`, con `PATCH /reclamaciones/:id`. Los indicadores admiten `from`, `to` y `site`. Los reportes usan el centro existente.
