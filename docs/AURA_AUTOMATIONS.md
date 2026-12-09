# Aura Automations

El servidor comprueba cada minuto si una regla activa debe ejecutarse. Usa las tareas del CRM, las notificaciones del personal y los avisos de Mi Aura. [Migración 40](../database/40-aura-automations.sql)

| Regla | Condición y resultado |
| --- | --- |
| Cotización próxima a vencer | Desde 48 h, avisa a cliente y asesor y registra seguimiento si corresponde |
| Cotización vencida | Pasa de Emitida o Enviada a Vencida. Aura Rewards libera sus recursos mediante su proceso habitual |
| Oportunidad sin actividad | Crea seguimiento según plazo y escala a Administración al superar el segundo plazo |
| Inventario antiguo | Alerta con referencia y cantidad de consultas abiertas de la unidad |
| Reserva próxima a vencer | Avisa a cliente y asesor. El proceso de reservas existente aplica la expiración y libera la unidad |
| Lista de espera | Reutiliza la coincidencia de modelo, versión, año, presupuesto, condición y atelier. El color pendiente queda para confirmación. Mi Aura respeta la preferencia de alertas de stock |
| Prioridad alta | Avisa al asesor de cartera y crea una tarea en ausencia de seguimiento |
| Posventa | Recuerda citas efectivamente programadas |
| Experiencia | Invita a evaluar operaciones que registran finalización verificable |

`GET /api/admin/automations` muestra reglas, horarios y ejecuciones. `PATCH /:key` administra vigencia y plazos. `POST /:key/run` ejecuta una regla activa cuando está libre. Las escrituras requieren `settings:write`.

El bloqueo de fila evita ejecuciones simultáneas. La clave única por evento protege avisos y tareas en reintentos. Un punto de guardado revierte los efectos de una corrida fallida y conserva el registro de error. La regla reintenta tras 5 y 10 minutos. Al tercer fallo se desactiva y puede reactivarla un administrador. Los registros muestran códigos sanitizados.

El cierre de venta mantiene las metas derivadas de ventas, la entrada de seguimiento y entrega, y la atribución de Rewards existentes. La comisión conserva la política autorizada y su aprobación en el flujo financiero. La encuesta corresponde a la entrega efectivamente completada.
