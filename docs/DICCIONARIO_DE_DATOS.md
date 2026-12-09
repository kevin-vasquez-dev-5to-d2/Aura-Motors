# DICCIONARIO DE DATOS RESUMIDO — AURA MOTORS (3FN)

Catálogo de entidades principales implementadas entre el esquema SQL (`database/01..07*.sql`) y el motor operativo (`server/`).

---

## 1. Identidad, Seguridad y Preferencias

| Entidad / Tabla | Clave Primaria | Claves Foráneas | Atributos Críticos y Restricciones |
|---|---|---|---|
| `roles` | `id_rol` | — | `codigo` UNIQUE (`ADMIN`, `ASESOR_CONCIERGE`, `INSPECTOR_TECNICO`, `CLIENTE_VIP`), `nivel_privilegio` (1–10). |
| `permisos` | `id_permiso` | — | `clave` UNIQUE (ej. `profitability:read`), `modulo`, `descripcion`. |
| `usuarios` | `id_usuario` | `id_rol -> roles`, `id_sede -> sedes` | `correo_electronico` UNIQUE, `hash_contrasena` (`scrypt`), `correo_verificado`, `es_contacto_crm`, `activo`. |
| `sesiones_usuario` | `id_sesion` | `id_usuario -> usuarios` | `token_hash`, `expira_en`, `revocada`. |
| `tokens_verificacion_correo` | `id_token` | `id_usuario -> usuarios` | `token_hash`, `expira_en`, `usado_en`. |
| `tokens_recuperacion_password` | `id_token` | `id_usuario -> usuarios` | `token_hash`, `expira_en`, `usado_en`. |
| `preferencias_usuario` | `id_preferencia` | `id_usuario -> usuarios` (UNIQUE) | `tema_ui` (`dark` / `light`), `moneda_preferida`, `notificar_correo`. |
| `auditoria_eventos` | `id_evento` | `id_usuario -> usuarios` | `accion`, `entidad`, `id_entidad`, `detalle`, `creado_en` (solo inserción). |

---

## 2. Catálogo Automotriz, Multimedia y Cliente

| Entidad / Tabla | Clave Primaria | Claves Foráneas | Atributos Críticos |
|---|---|---|---|
| `vehiculos` | `id_vehiculo` | `id_marca`, `id_modelo`, `id_sede`, `id_carroceria` | `sku` UNIQUE, `vin` UNIQUE, `anio` (1990–2027), `precio_rd`, `costo_adquisicion_rd`, `estado_operativo`, `publicado`, `peritaje_certificado`. |
| `vehiculo_imagenes` | `id_imagen` | `id_vehiculo -> vehiculos` | `url_publica` (`/uploads/vehicles/*`), `es_principal`, `orden`. |
| `vehiculo_audios` | `id_audio` | `id_vehiculo -> vehiculos` | `titulo`, `url_audio`, `creado_en`. |
| `vehiculo_videos` | `id_video` | `id_vehiculo -> vehiculos` | `titulo`, `url_video`, `creado_en`. |
| `favoritos_cliente` | `id_favorito` | `id_cliente -> perfiles_crm`, `id_vehiculo -> vehiculos` | Restricción única `(id_cliente, id_vehiculo)`. |
| `suscripciones_marca` | `id_suscripcion` | `id_cliente -> perfiles_crm` | `marca`, `presupuesto_max_rd`, `notificar_nuevos`, `notificar_bajadas`. |
| `perfiles_crm` | `id_cliente` | `id_usuario -> usuarios`, `id_asesor_dueno -> usuarios` | `nombre`, `correo`, `telefono`, `documento_identidad`, `ciudad`, `segmento`. |

---

## 3. Operaciones Comerciales, ERP y Posventa

| Entidad / Tabla | Clave Primaria | Claves Foráneas | Reglas de Negocio |
|---|---|---|---|
| `reservas_citas` | `id_cita` | `id_cliente`, `id_vehiculo`, `id_asesor` | `tipo` (`TEST_DRIVE_PRIVADO`, `VISITA_PRIVADA`, `ENTREGA_LLAVES`, `SEGUIMIENTO`, `INSPECCION_TECNICA`, o reserva de compra), `fecha_programada`, `expira_en`. |
| `ventas` | `id_venta` | `id_cliente`, `id_vehiculo`, `id_asesor` | Al insertar cambia vehículo a `Vendido` (`publicado=false`) y convierte reservas activas. |
| `simulaciones_financiamiento` | `id_simulacion` | `id_cliente`, `id_vehiculo`, `id_asesor` | `precio_vehiculo_rd`, `inicial_rd`, `plazo_meses`, `tasa_anual_pct` (>= 0%), `cuota_estimada_rd`, `solo_referencial`. |
| `proveedores` | `id_proveedor` | — | `codigo`, `nombre_razon_social`, `rnc_fiscal`, `pais`, `activo`. |
| `compras_vehiculos` | `id_compra` | `id_proveedor`, `id_vehiculo`, `id_usuario` | `codigo`, `costo_adquisicion_rd`, `precio_lista_rd`, `factura_ref`. |
| `gastos_operacion` | `id_gasto` | `id_categoria`, `id_vehiculo` (nullable), `id_sede` | `monto_rd > 0`, distingue gastos directos de unidad vs operativos generales. |
| `comisiones` | `id_comision` | `id_venta`, `id_asesor`, `id_politica` | Máximo 1 comisión activa (no anulada) por `id_venta`; estados `PENDIENTE`, `APROBADA`, `LIQUIDADA`, `ANULADA`. |
| `traslados_sede` | `id_traslado` | `id_vehiculo`, `id_sede_origen`, `id_sede_destino` | `EN_TRANSITO` bloquea disponibilidad hasta `RECIBIDO`. |
| `entregas` | `id_entrega` | `id_venta`, `id_cliente`, `id_vehiculo` | Siempre ligada a venta cerrada; checklist de 4 verificaciones. |
| `tasaciones_tradein` | `id_tasacion` | `id_cliente`, `id_vehiculo_objetivo` | Almacena rutas privadas de fotos en `private_uploads/tradein/` y ofertas versionadas. |
| `promociones` | `id_promocion` | — | `descuento_pct` (0–35%), `descuento_fijo_rd`, elegibilidad por marca/sede/vigencia. |
| `ordenes_posventa` | `id_orden` | `id_cliente`, `id_vehiculo` | `tipo_servicio`, `estado`, `notas_tecnicas`. |

---

## 4. Aura Studio & CRM Avanzado

| Entidad / Tabla | Clave Primaria | Claves Foráneas | Reglas de Negocio |
|---|---|---|---|
| `studio_modelos` | `id_studio_modelo` | `id_vehiculo` (nullable) | `codigo`, `marca`, `modelo`, `version`, `precio_base_rd`, `activo`. |
| `studio_grupos_opciones` | `id_grupo` | — | `etapa` (`EXTERIOR`, `INTERIOR`, `EQUIPAMIENTO`), `min_seleccion`, `max_seleccion`. |
| `studio_opciones` | `id_opcion` | `id_grupo -> studio_grupos_opciones` | `codigo`, `nombre`, `swatch_hex`. |
| `studio_modelo_opciones` | `(id_studio_modelo, id_opcion)` | `studio_modelos`, `studio_opciones` | `precio_rd`, `por_defecto`, `disponible`. |
| `studio_reglas_compatibilidad` | `id_regla` | `id_studio_modelo`, `id_opcion_origen`, `id_opcion_destino` | `tipo_regla` (`INCOMPATIBLE` / `REQUIERE`), `mensaje_error`. |
| `configuraciones_cliente` | `id_configuracion` | `id_cliente`, `id_studio_modelo` | `total_rd` calculado en servidor + `config_enlaces_compartidos.token`. |
| `oportunidades` | `id_oportunidad` | `id_cliente`, `id_vehiculo`, `id_asesor`, `id_motivo_perdida` | Etapas de pipeline (`PROSPECTO` -> `GANADA`/`PERDIDA`); exige motivo en `PERDIDA`. |
| `autorizaciones_comerciales` | `id_autorizacion` | `id_solicitante`, `id_revisor`, `id_cliente`, `id_vehiculo` | Segregación obligatoria: `id_revisor != id_solicitante`. |
| `asistencia_showroom` | `id_asistencia` | `id_cita`, `id_cliente`, `id_asesor` | Separa recepción física (`EN_ESPERA`, `ATENDIDO`, `NO_SHOW`) del estado de cita. |
| `pruebas_manejo` | `id_prueba` | `id_cliente`, `id_vehiculo`, `id_asesor` | Evita doble prueba `EN_CURSO` por unidad y exige `km_final >= km_inicial`. |
| `transferencias_expediente` | `id_transferencia` | `id_cliente`, `id_asesor_origen`, `id_asesor_destino` | Al aprobar reasigna cliente y oportunidades abiertas atómicamente. |
| `listas_espera` | `id_lista` | `id_cliente`, `id_asesor` | Base de demanda no satisfecha deduplicada por `(marca, modelo)`. |
| `articulos_conocimiento` | `id_articulo` | `id_categoria` | Versionado de contenido y estados `BORRADOR`, `PUBLICADO`, `ARCHIVADO`. |
