# Aura Intelligence

El dashboard administrativo ofrece filtros de período y atelier, comparaciones y recomendaciones con evidencia. El [servicio de indicadores](../server/postgres/services/aura-intelligence.js) consulta vistas y operaciones de PostgreSQL. Las recomendaciones sugieren revisión, seguimiento o análisis y enlazan al centro de reportes. La [migración 42](../database/42-aura-intelligence.sql) crea vistas de demanda y conversión de citas.

| Indicador | Criterio |
| --- | --- |
| Señales de demanda | Operaciones registradas de consulta, reserva, Studio enviado o lista de espera. La categoría se deriva del inventario vinculado |
| Conversión de oportunidades | Ganadas con venta vigente divididas entre oportunidades creadas en el período |
| Conversión de cotizaciones | Cotizaciones emitidas vinculadas a una venta sobre emitidas en el período |
| Conversión de citas y pruebas | Operaciones completadas con compra del mismo cliente y unidad en 60 días sobre completadas del mismo tipo |
| Tiempo de cierre | Días entre creación y venta registrada en oportunidades ganadas |
| Inventario | Unidades disponibles y días desde alta. Adquisiciones y gastos respetan permiso de rentabilidad |
| RFM | Días desde la última compra, cantidad de compras registradas e importe acumulado. Más de 365 días indica revisión de reactivación |
| Rendimiento por segmento | Compras recurrentes, reactivación y alto valor según el umbral configurado en Aura Rewards |

Los datos de cliente e inventario actual se muestran como estado de corte. Las fechas de cohorte de los reportes se indican en su descripción. La conversión de citas usa asociación temporal. Los datos disponibles reflejan señales comerciales de demanda. Las búsquedas de categorías requerirían un registro específico.

`GET /api/admin/inteligencia-comercial/company?days=90&site=` requiere acceso administrativo de reportes y CRM. El centro incorpora demanda, coincidencias, conversión, citas, RFM, satisfacción y reclamaciones. Los módulos de conversión y citas habilitados para el empleado filtran operaciones propias. El centro conserva sus filtros, gráficos, PDF, XLSX, CSV e impresión.
