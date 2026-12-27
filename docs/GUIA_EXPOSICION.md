# GUÍA DE EXPOSICIÓN TÉCNICA Y DEMOSTRACIÓN — AURA MOTORS

## Exposición con Cloudflare Workers

Usa el Worker existente con Express protegido y conectado a Supabase. Después de promover la versión corregida, abre `/__worker/health` desde el enlace público y confirma el perfil `workers-origin`. Durante la exposición conserva la PC, Express y cloudflared en ejecución. Si necesitas la contingencia local, abre `http://localhost:3000/`. Consulta el [guion actualizado](IMPLEMENTACION_FINAL/11_GUION_EXPOSICION_PASO_A_PASO.docx) y los [pasos de activación manual](IMPLEMENTACION_FINAL/15_MANUAL_ACTUALIZACION_PRODUCCION.md).

## Recorrido comprobado para el lunes 30 de noviembre

1. Abre [Aura Motors](http://localhost:3000) y muestra el catálogo real y una ficha con fotos.
2. En el panel del empleado, abre la oportunidad de una demostración preparada. Muestra cliente, vehículo y estado.
3. Abre el cotizador, guarda un borrador vinculado, aplica la autorización aprobada y muestra el desglose. Presenta el PDF local.
4. Desde Mi Aura, muestra la aceptación. Regresa al empleado y calcula el financiamiento desde el precio negociado. El caso OP-3 reproducido en QA arrojó RD$2,450,000, inicial de RD$490,000 y 48 cuotas referenciales de RD$48,682.
5. Muestra una venta ya cerrada en QA o una operación histórica autorizada, el inventario, el cambio de etapa, Mi Garaje y el estado de entrega. Evita registrar una venta real como parte de la exposición.
6. Cierra con el dashboard administrativo, el CSV, las reglas de acceso y el resultado de `npm.cmd run db:check`.

**Recuperación.** Si la aplicación no responde, verifica el directorio, ejecuta `npm.cmd run db:check` y reinicia `npm.cmd run dev` desde la carpeta correcta. Si el puerto está ocupado, verifica el proceso antes de actuar. Si PostgreSQL no está disponible, usa las capturas y el informe del caso comprobado durante la explicación. Conserva los SQL y el respaldo privado para recuperación fuera de la exposición.

El guion histórico inferior contiene ejemplos de la exportación y modelos que requieren datos autorizados para aparecer en el entorno vigente.

---


Duración sugerida: **10 a 12 minutos** · Enfoque en arquitectura real, reglas de negocio y seguridad.

---

## 1. Guion Estructurado (5 Actos)

### Acto 1 · Experiencia Pública y Aura Studio (2 min)
1. Abrir `http://localhost:3000/` (`index.html`) y recorrer el Home cinemático y el Catálogo (`pages/catalogo.html`).
2. Abrir `pages/studio.html`, elegir **Toyota Land Cruiser Prado** o **Porsche 911 GT3 RS**:
   - Probar una combinación restringida (ej. *Paquete Expedición 4x4* + *Aros Forjados 20"*) y mostrar cómo el servidor bloquea la incompatibilidad (`HTTP 409`).
   - Guardar la configuración como cliente y mostrar el enlace compartido público sin datos privados.

### Acto 2 · Concierge Digital Mi Aura (`mi-aura.html`) (2 min)
1. Mostrar **Mi Garaje**, **Favoritos sincronizados**, **Seguimiento de 10 etapas** y **Simulador con amortización**.
2. Enviar una solicitud **Trade-In** con fotografía válida (resaltando almacenamiento privado en `private_uploads/tradein/` y validación por *magic bytes*) y aceptar la oferta emitida por Administración.

### Acto 3 · Employee Workspace (`empleado.html`) (2.5 min)
1. Mostrar la separación estricta respecto al panel administrativo (cero costos de compra, márgenes ni RBAC).
2. Mover una oportunidad en **Pipeline Kanban** (señalar motivo obligatorio si es `PERDIDA`), abrir **Aura Digital Showroom** (proyección limpia para cliente), iniciar/cerrar una **Prueba de Manejo** validando odómetro (`kmFinal >= kmInitial`) y solicitar una autorización de descuento `> 3%`.

### Acto 4 · Panel Admin Enterprise (`admin.html`) (2.5 min)
1. Registrar un **Proveedor** y una **Compra** mostrando ingreso atómico al inventario + bloqueo de **VIN duplicado**.
2. Despachar un **Traslado** entre sedes (`En Tránsito` sin doble disponibilidad) y confirmarlo en destino.
3. Revisar **Rentabilidad Real** (precio menos costo de adquisición, gastos directos y comisiones) y resolver en **Supervisión CRM** la autorización del asesor (destacando segregación de funciones: nadie puede autoaprobarse).

### Acto 5 · Base de Datos 3FN, Seguridad y Pruebas Automatizadas (2 min)
1. Mostrar los 5 diagramas **DER en notación Peter Chen** (`docs/der/*.svg`) y las 7 migraciones PostgreSQL (`database/01..07*.sql`).
2. Destacar controles de seguridad verificados (`404` sobre código/SQL/env, bloqueo CSRF por `Origin`, CSV anti-fórmula, protección del último `ADMIN`, rechazo de SVG/XSS camuflado como imagen).
3. Mostrar la ejecución en vivo de:
   ```bash
   npm run lint
   npm run db:smoke
   npm test
   ```
   *(24 pruebas de integración en verde sobre `server/app.js`)*.

## Demostración rápida del Centro de Reportes

En Administración, abre Reportes y elige Ventas. Agrupa por atelier, cambia el período y abre la vista previa. Descarga PDF y XLSX. En Ateliers, abre la vista pública y cambia de sede para verificar que se actualicen la dirección, los contactos y las indicaciones. Para mostrar el alcance por rol, abre Centro de Reportes con un asesor y compara sus ventas con el total administrativo.
