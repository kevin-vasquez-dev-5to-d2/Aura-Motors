# Matriz de funcionalidades

Corte del 29 de noviembre de 2026. Las pruebas mutables se realizaron sobre copias locales y separadas de PostgreSQL.

| Área | Estado | Evidencia y límite |
|---|---|---|
| Portada, catálogo, detalles, contacto y comparador | Implementada, con navegación probada | Catálogo conectado a PostgreSQL. Operaciones especiales desde formularios públicos requieren regresión propia. |
| Acceso y cierre de sesión | Implementada y probada | Inicio, cookie HttpOnly y SameSite=Lax, sesión persistida y revocación real en QA. Recuperación y verificación por correo quedaron fuera de las pruebas de envío. |
| Inventario, citas y reservas | Probada en los casos de cierre y expiración | La venta cambia el estado y oculta la unidad. Se verificó que una reserva expirada libera la unidad. Compras, traslados y citas requieren más escenarios. |
| Oportunidades, cotizaciones y autorizaciones | Implementada y probada en el flujo crítico | Borrador vinculable, edición, aplicación de autorización, precio especial, PDF, aceptación, cierre y casos de denegación. También se verificaron accesorios, vigencia, bonificación, reserva, rechazo, cancelación y expiración de autorización. |
| Financiamiento | Implementada y probada | Precio de cotización validado, inicial, persistencia, banco, rechazo de manipulación y protección tras la venta. Tasa de 0% y conversión a USD comprobadas en una copia aislada con la configuración de QA. |
| Ventas financiadas y al contado | Implementada y probada | Cierre común, integridad de datos, asesor, crédito y auditoría. La prueba de pago al contado usó el precio comercial del inventario. |
| ERP y comisiones | Parcialmente probada | Consultas de proveedores, compras, gastos, rentabilidad y comisiones en PostgreSQL. Comisión registrada y duplicación rechazada en QA. La Política Estándar Atelier del 2.5 % está registrada en producción. |
| Administración y Empleado | Navegación y lecturas probadas | Roles reales, filtros básicos y reportes CSV. La escritura se probó en los módulos de cierre prioritarios, no para cada botón. |
| Mi Aura | Probada en los casos cubiertos | Cotizaciones, comparaciones, lista de espera, configuración, Mi Garaje y etapa de entrega. Documentos PDF de venta y reintentos de avisos SMTP verificados en QA. El correo de prueba de producción llegó a Recibidos. Quedan pruebas adicionales de posventa. |
| Studio | Implementada y probada en QA | Unidad del inventario, opciones, incompatibilidad, guardado y enlace compartido. Producción ofrece la configuración original de la Ford F-150 Raptor R. El flujo de consulta de accesorios se verificó en QA. |
| Recepción, prueba de manejo, reactivación, transferencia y Trade-In | Implementada y probada en QA | Casos positivos, reglas de estado y acceso por propietario. También se comprobaron los traslados de unidades entre sedes. |
| Showroom y base de conocimiento | Implementada y probada en QA | Cotización referencial sobre precio promocional y publicación y favoritos de artículos. |
| Reportes | Lecturas y exportación CSV verificadas | Historial, programación y exportación XLSX nativa quedan fuera de lo validado. |
