# MANUAL DEL ADMINISTRADOR — AURA MOTORS (`admin.html`)

## Operación para la presentación

En **Ventas**, usa **Documentos** sobre una venta cerrada para compartir un PDF con el cliente. El archivo queda vinculado a la venta y aparece en Mi Aura. En **Trade-In**, abre una solicitud para asignarla, valorar, ofertar y registrar la adquisición según el estado.

En **Ventas**, elige cliente y vehículo. El selector de oportunidad carga el precio validado y muestra los estados de cotización, reserva y financiamiento. El cierre financiado requiere el banco y una aprobación compatible. Administración puede cerrar la operación de un asesor y la venta conserva a ese asesor.

Resuelve autorizaciones en **Supervisión CRM** desde una cuenta distinta a la solicitante. En **Aura Studio**, elige una unidad real, habilita su configuración y registra sus opciones autorizadas. El catálogo público de Studio requiere por lo menos una opción disponible. En **Comisiones y metas**, registra la política autorizada con nombre, tipo y tarifa. Para calcular una comisión selecciona la venta y la política registrada. El sistema admite monto fijo y porcentajes sobre el importe de venta o el beneficio bruto.

---


**Rol autorizado:** `ADMIN` (y acceso técnico parcial para `INSPECTOR_TECNICO` según permisos RBAC).

---

## 1. Primer Acceso e Inicialización
1. En un entorno nuevo sin usuarios en base de datos, crea el Administrador inicial mediante `npm run db:admin` o desde la pantalla inicial de `login.html` (`POST /api/auth/bootstrap-admin`).
2. Inicia sesión en `/login.html`; el sistema redirige automáticamente a `/admin.html`.

---

## 2. Operación de Inventario, Multimedia y Peritaje
- **Vehículos (`vehiculos`):** Crea o edita unidades validando VIN único (mínimo 11 caracteres), SKU único y precio en RD$.
- **Subida múltiple de fotos:** En el modal del vehículo puedes seleccionar varias fotografías JPG, PNG o WebP a la vez (máximo **10 MiB** por imagen). El sistema valida la firma binaria real y bloquea SVG/archivos manipulados.
- **Multimedia por unidad:** Desde el botón **Multimedia** en cada fila agrega URLs reales de audio de motor (`vehiculo_audios`), videos (`vehiculo_videos`) o fotos adicionales de galería.
- **Peritaje 150 Puntos (`inspeccion`):** Certifica seminuevos y registra puntuación técnica.

---

## 3. Operación Financiera y ERP (`Módulos Enterprise`)
1. **Proveedores (`proveedores`) & Compras (`compras`):** Da de alta al importador/concesionario y registra la compra; la unidad ingresa automáticamente al inventario con `costo_adquisicion_rd` vinculado sin duplicar VIN.
2. **Gastos (`gastos`) & Rentabilidad:** Registra gastos directos por unidad (transporte, detailing, mecánica) o generales de sede y consulta en tiempo real el margen neto estimado/realizado.
3. **Traslados (`traslados`):** Al despachar un traslado entre Santo Domingo y Santiago, el vehículo pasa a `En Tránsito` (evitando disponibilidad simultánea en dos sedes) hasta confirmar **Recibido**.
4. **Comisiones y Metas (`comisiones`):** Calcula comisiones sobre ventas cerradas (el servidor impide duplicar comisión sobre la misma venta), aprueba/liquida pagos y asigna metas mensuales por asesor.
5. **Entregas (`entregas`), Trade-In (`tradein`), Promociones (`promociones`) y Posventa (`posventa`):** Programa entregas sobre ventas cerradas con checklist de 4 puntos, emite ofertas versionadas para tasaciones y actualiza órdenes de taller.

---

## 4. Aura Studio y Supervisión CRM
- **Aura Studio Admin (`studioAdmin`):** Configura modelos base, opciones con precios en RD$ y reglas `INCOMPATIBLE` o `REQUIERE`.
- **Supervisión CRM (`supervisionCrm`):**
  - **Autorizaciones:** Aprueba o rechaza solicitudes de descuento de los asesores *(control interno: ningún usuario puede aprobar su propia solicitud)*.
  - **Transferencias:** Aprueba el traspaso de un cliente entre asesores; las oportunidades abiertas se reasignan atómicamente.
  - **Demanda No Satisfecha:** Consulta modelos solicitados en lista de espera deduplicados por cliente y presupuesto promedio.
  - **Conocimiento:** Crea, versiona y publica políticas y guías comerciales visibles para los asesores.

---

## 5. Gobierno RBAC, Reportes y Seguridad
- **Usuarios (`usuarios`):** Crea cuentas para asesores/inspectores, actualiza roles y elimina cuentas obsoletas. Por seguridad, no puedes eliminar ni desactivar tu propia cuenta ni al último `ADMIN` activo.
- **Reportes CSV & Auditoría (`reportes`, `auditoria`):** Exporta CSV neutralizado contra inyección de fórmulas Excel y audita toda acción crítica en la bitácora inmutable.

## Centro de Reportes y Ateliers

Consulta categorías, exportaciones y ubicaciones en [Centro de Reportes, ateliers y documentos](CENTRO_REPORTES_Y_ATELIERS.md). La vista previa es la referencia para exportar. Desde Ventas puedes abrir el expediente interno.
