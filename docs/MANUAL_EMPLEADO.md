# MANUAL DEL EMPLEADO — EMPLOYEE WORKSPACE (`empleado.html`)

## Cotizar y cerrar desde el expediente

Abre **Cotizaciones** y elige **Nueva cotización**. Selecciona el cliente y el vehículo. Si la operación ya existe, elige su oportunidad antes de guardar el borrador. Desde el borrador puedes solicitar o aplicar la autorización compatible, revisar el PDF y emitir. La emisión directa queda disponible para cotizaciones RD$ sin condiciones especiales.

Para financiamiento con cliente, elige la oportunidad y comprueba el origen de precio, la inicial y el plazo antes de guardar. Registra el banco al actualizar la aprobación. Para cerrar, usa el mismo cliente, vehículo y expediente desde Ventas. La pestaña de mensajería permanece en el espacio de cotizaciones.

En **Comparaciones y Lista de espera**, registra recomendaciones por unidad y elige un modelo del catálogo en las solicitudes de espera.

---


**Rol autorizado:** `ASESOR_CONCIERGE` (y `ADMIN`).  
El **Employee Workspace** está aislado de configuraciones globales, costos de adquisición, márgenes internos y gestión de usuarios.

---

## 1. Flujo Diario del Asesor
1. **Mi Jornada (`dashboard`) & Notificaciones SSE:** Revisa leads asignables, citas del día, seguimientos pendientes y alertas en tiempo real.
2. **Clientes 360° (`clientes`) & Consultas (`consultas`):** Toma leads sin asignar (*Claim*), registra notas comerciales o seguimientos con fecha límite y revisa la línea de tiempo completa del cliente.
3. **Agenda y Citas (`citas`):** Crea o actualiza citas en cualquiera de los 5 tipos válidos (`Prueba de Manejo`, `Visita Privada`, `Entrega de Vehículo`, `Seguimiento`, `Inspección Técnica Atelier`). Al editar notas o tipo de una cita histórica, su fecha original se conserva intacta si no la modificas.
4. **Financiamiento (`financiamiento`):** Simula cuotas en RD$ o USD (incluyendo tasa `0%`) y vincula obligatoriamente un vehículo del inventario al guardar la solicitud.

---

## 2. CRM Avanzado y Atención en Showroom
- **Pipeline de Oportunidades (`oportunidades`):** Alterna entre vista **Kanban** y **Tabla**. Para mover una oportunidad a `PERDIDA`, selecciona obligatoriamente un motivo formal.
- **Solicitar Autorización (`autorizaciones`):** Cuando una cotización requiera descuento superior al `3%`, envía solicitud con justificación comercial para aprobación de Dirección.
- **Recepción (`recepcion`) & Pruebas de Manejo (`pruebasManejo`):**
  - Marca al cliente como `EN_ESPERA`, `ATENDIDO` o `NO_SHOW` sin alterar el estado formal de la cita.
  - Para iniciar una prueba de manejo registra licencia vigente y kilometraje inicial; el sistema bloquea pruebas simultáneas sobre la misma unidad. Al finalizar, el kilometraje final debe ser mayor o igual al inicial.
- **Aura Digital Showroom (`showroom`):** Activa la vista limpia para mostrar vehículos, multimedia y financiamiento frente al cliente sin exponer costos ni márgenes.
- **Reactivación, Transferencias, Conocimiento, Comparativas y Mensajería:** Recupera clientes inactivos, solicita transferencias de expediente a otro asesor, consulta políticas publicadas, arma comparativas de hasta 3 unidades y responde hilos de **Mi Aura**.

---

## 3. Reportes Personales y Seguridad de Cuenta
- En **Mis Reportes** consulta únicamente tus ventas, citas y tasa de conversión personal.
- En **Mi Perfil** actualiza tus datos de contacto, tema visual y contraseña personal con validación de fortaleza.

## Centro de Reportes personal

Abre Centro de Reportes y selecciona el informe y el período. Los resultados y los archivos se limitan a tus operaciones. [Guía de reportes](CENTRO_REPORTES_Y_ATELIERS.md).
