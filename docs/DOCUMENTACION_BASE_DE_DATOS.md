# DOCUMENTACIÓN DE BASE DE DATOS POSTGRESQL (3FN) — AURA MOTORS

El esquema relacional de Aura Motors está diseñado en **Tercera Forma Normal (3FN)** e implementado mediante **7 scripts SQL idempotentes** en `database/`, junto con **5 Diagramas Entidad-Relación en Notación Peter Chen** almacenados en `docs/der/`.

---

## 1. Diagramas Entidad-Relación (Notación Peter Chen)

Consulta el índice completo y la convención gráfica (rectángulos de entidad, rombos de relación con cardinalidades, óvalos PK rojos subrayados, FK azules discontinuos y atributos simples) en [docs/der/INDICE_DER.md](./der/INDICE_DER.md):

1. [01_auth_rbac.svg](./der/01_auth_rbac.svg) — Autenticación, Roles, Permisos, Sesiones, Verificación/Recuperación, Preferencias y Notificaciones.
2. [02_catalogo_peritaje.svg](./der/02_catalogo_peritaje.svg) — Sedes, Catálogos de Vehículo, Inventario, Multimedia (Imágenes/Audio/Video), Peritaje 150 Puntos y Favoritos.
3. [03_aura_studio.svg](./der/03_aura_studio.svg) — Modelos Configurables, Grupos, Opciones, Reglas de Compatibilidad, Configuraciones Guardadas y Enlaces Compartidos.
4. [04_comercial_operaciones.svg](./der/04_comercial_operaciones.svg) — Clientes CRM, Consultas, Citas, Reservas, Ventas, Financiamiento, Proveedores, Compras, Gastos, Comisiones, Metas, Traslados, Entregas y Trade-In.
5. [05_crm_avanzado.svg](./der/05_crm_avanzado.svg) — Oportunidades, Motivos de Pérdida, Autorizaciones, Asistencia, Pruebas de Manejo, Transferencias de Expediente, Conocimiento, Listas de Espera, Posventa y Mensajería.

---

## 2. Arquitectura por Dominios SQL (`database/01..07*.sql`)

### 2.1 Autenticación y RBAC (`01-esquema.sql`)
- `roles` (`id_rol`, `codigo`, `nombre`, `nivel_privilegio`)
- `permisos` (`id_permiso`, `clave`, `modulo`, `descripcion`)
- `rol_permisos` (`id_rol`, `id_permiso`)
- `usuarios` (`id_usuario`, `id_rol`, `id_sede`, `correo_electronico` UNIQUE, `hash_contrasena`, `correo_verificado`, `activo`)
- `sesiones_usuario`, `tokens_verificacion_correo`, `tokens_recuperacion_password`, `preferencias_usuario`
- `auditoria_eventos` (bitácora inmutable de accesos, cambios y exportaciones)

### 2.2 Catálogo Automotriz y Peritaje 150 Puntos (`01-esquema.sql`, `02-integracion.sql`, `04-peritaje-resumen.sql`)
- Tablas normalizadas de catálogo: `sedes`, `marcas`, `modelos`, `carrocerias`, `tipos_combustible`, `tipos_transmision`.
- `vehiculos` (`id_vehiculo`, `sku` UNIQUE, `vin` UNIQUE, `precio_rd`, `costo_adquisicion_rd`, `estado_operativo`, `publicado`).
- Multimedia: `vehiculo_imagenes`, `vehiculo_audios`, `vehiculo_videos`, `historial_precios_vehiculo`.
- Peritaje técnico: `inspecciones_150_puntos`, `inspeccion_detalles`, y vistas `vw_catalogo_vehiculos_completo` / `vw_peritaje_resumen`.

### 2.3 Portal Mi Aura y Operaciones Enterprise (`06-mi-aura-operaciones.sql`)
- Fidelización cliente: `favoritos_cliente`, `suscripciones_marca`, `alertas_vehiculo`, `conversaciones`, `mensajes`.
- ERP Concesionario: `proveedores`, `compras_vehiculos`, `categorias_gasto`, `gastos_operacion`, `politicas_comision`, `comisiones`, `metas_empleado`, `traslados_sede`, `entregas`, `tasaciones_tradein`, `ofertas_tradein`, `tasacion_imagenes`, `promociones`, `ordenes_posventa`.

### 2.4 Configurador Aura Studio & CRM Avanzado (`07-studio-crm-avanzado.sql`)
- Configurador: `studio_modelos`, `studio_grupos_opciones`, `studio_opciones`, `studio_modelo_opciones`, `studio_reglas_compatibilidad` (`INCOMPATIBLE` / `REQUIERE`), `configuraciones_cliente`, `config_enlaces_compartidos`.
- CRM Avanzado: `oportunidades`, `motivos_perdida_oportunidad`, `oportunidad_historial`, `autorizaciones_comerciales`, `asistencia_showroom`, `pruebas_manejo`, `transferencias_expediente`, `categorias_conocimiento`, `articulos_conocimiento`, `listas_espera`, `comparaciones_asesor`.

---

## 3. Reglas de Integridad Críticas
1. **Unicidad de VIN y SKU:** Todo ingreso por compra (`registerVehicleIntakeFromPurchase`) o alta manual valida `vin` y `sku` antes de persistir (`409 Conflict` ante duplicados).
2. **Traslados sin doble disponibilidad:** Un vehículo `En Tránsito` no aparece como disponible en ninguna sede pública ni admite nuevas ventas hasta confirmarse `RECIBIDO`.
3. **Rentabilidad trazable:** El margen neto por vehículo suma `compras_vehiculos.costo_adquisicion_rd + gastos_operacion (directos) + comisiones (activas)` contra el precio de venta o lista.
4. **Cero usuarios pre-sembrados:** `usuarios` inicia completamente vacía tras migrar; el administrador inicial se crea vía `npm run db:admin` o `POST /api/auth/bootstrap-admin`.
