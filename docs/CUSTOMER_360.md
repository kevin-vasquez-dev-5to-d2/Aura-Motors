# Customer 360

El expediente conserva los datos del CRM e incorpora un historial comercial con cursor. Incluye perfil, contacto autorizado, asesor, atelier, antigüedad, preferencias, intereses, compras, tareas, seguimiento recomendado y datos de Aura Rewards mediante su servicio existente.

Las señales proceden de consultas, oportunidades y sus cambios, cotizaciones, reservas, citas, pruebas, financiamientos, tasaciones, ventas, entregas, posventa, Studio, comparaciones, lista de espera, mensajes, seguimientos, cambios de membresía y Aura Experience. El historial indica el tipo y fecha del evento y enlaza al módulo o registro según el permiso. Usa un cursor de fecha e identificador estable. La consulta se ejecuta en una transacción de solo lectura con snapshot consistente.

`GET /api/admin/inteligencia-comercial/clientes/:id` y su equivalente de empleado admiten `cursor` y `limit`. En el panel de empleado se aplican el ámbito del expediente, los permisos por módulo y el responsable de la operación. La delegación de una reserva activa comparte el contexto de esa operación. Los costos internos y los márgenes excluyen el expediente personal del asesor. El servicio original de Aura Rewards limita la información de fidelización en accesos delegados.
