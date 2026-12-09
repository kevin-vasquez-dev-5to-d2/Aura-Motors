-- ============================================================================
-- AURA MOTORS DOMINICANA — MIGRACIÓN 06: MI AURA, MULTIMEDIA, COMPRAS,
-- RENTABILIDAD, COMISIONES, TRASLADOS, ENTREGAS, TRADE-IN, POSVENTA Y CITAS
-- ============================================================================

-- Corrección 3.3: ampliación segura de enum_tipo_cita
ALTER TYPE enum_tipo_cita ADD VALUE IF NOT EXISTS 'VISITA_PRIVADA';
ALTER TYPE enum_tipo_cita ADD VALUE IF NOT EXISTS 'SEGUIMIENTO';
ALTER TYPE enum_tipo_cita ADD VALUE IF NOT EXISTS 'INSPECCION_TECNICA';

-- Corrección 3.5: Favoritos del cliente
CREATE TABLE IF NOT EXISTS favoritos_cliente (
  id_favorito           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE CASCADE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (usuario_id, vehiculo_id)
);
CREATE INDEX IF NOT EXISTS idx_favoritos_usuario ON favoritos_cliente (usuario_id, created_at DESC);

-- Suscripciones por marca y alertas de vehículos
CREATE TABLE IF NOT EXISTS suscripciones_marcas (
  id_suscripcion        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  marca_id              INT NOT NULL REFERENCES marcas(id_marca) ON DELETE CASCADE,
  alerta_nuevo_stock    BOOLEAN NOT NULL DEFAULT TRUE,
  alerta_baja_precio    BOOLEAN NOT NULL DEFAULT TRUE,
  alerta_promocion      BOOLEAN NOT NULL DEFAULT FALSE,
  canal_preferido       VARCHAR(30) NOT NULL DEFAULT 'portal',
  consentimiento        BOOLEAN NOT NULL DEFAULT TRUE,
  activa                BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (usuario_id, marca_id)
);

CREATE TABLE IF NOT EXISTS alertas_vehiculos (
  id_alerta             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE CASCADE,
  tipo_evento           VARCHAR(40) NOT NULL CHECK (tipo_evento IN ('DISPONIBILIDAD','REDUCCION_PRECIO','PROMOCION')),
  activa                BOOLEAN NOT NULL DEFAULT TRUE,
  ultimo_aviso_en       TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (usuario_id, vehiculo_id, tipo_evento)
);

-- Historial de precios
CREATE TABLE IF NOT EXISTS historial_precios (
  id_historial          BIGSERIAL PRIMARY KEY,
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE CASCADE,
  precio_anterior_rd    NUMERIC(14, 2) NOT NULL CHECK (precio_anterior_rd >= 0),
  precio_nuevo_rd       NUMERIC(14, 2) NOT NULL CHECK (precio_nuevo_rd > 0),
  moneda_codigo         enum_codigo_moneda NOT NULL DEFAULT 'RD' REFERENCES monedas(codigo),
  responsable_id        UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  motivo                TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Trade-In / Tasaciones
CREATE TABLE IF NOT EXISTS solicitudes_tasacion (
  id_tasacion           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_tasacion       VARCHAR(30) NOT NULL UNIQUE,
  cliente_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  asesor_id             UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  vehiculo_interes_id   UUID REFERENCES vehiculos(id_vehiculo) ON DELETE SET NULL,
  marca                 VARCHAR(80) NOT NULL,
  modelo                VARCHAR(80) NOT NULL,
  anio                  SMALLINT NOT NULL CHECK (anio BETWEEN 1985 AND 2030),
  kilometraje_km        INTEGER NOT NULL CHECK (kilometraje_km >= 0),
  vin_declarado         VARCHAR(30),
  condicion_declarada   VARCHAR(40) NOT NULL,
  estado                VARCHAR(40) NOT NULL DEFAULT 'SOLICITADA',
  notas_cliente         TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tasacion_imagenes (
  id_imagen             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tasacion_id           UUID NOT NULL REFERENCES solicitudes_tasacion(id_tasacion) ON DELETE CASCADE,
  ruta_privada          TEXT NOT NULL,
  mime_type             VARCHAR(60) NOT NULL,
  tamano_bytes          INTEGER NOT NULL CHECK (tamano_bytes > 0),
  orden                 SMALLINT NOT NULL DEFAULT 1,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ofertas_tasacion (
  id_oferta             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tasacion_id           UUID NOT NULL REFERENCES solicitudes_tasacion(id_tasacion) ON DELETE CASCADE,
  version               SMALLINT NOT NULL DEFAULT 1 CHECK (version >= 1),
  monto_ofrecido_rd     NUMERIC(14, 2) NOT NULL CHECK (monto_ofrecido_rd > 0),
  moneda_codigo         enum_codigo_moneda NOT NULL DEFAULT 'RD' REFERENCES monedas(codigo),
  vigente_hasta         TIMESTAMPTZ NOT NULL,
  condiciones           TEXT,
  estado                VARCHAR(30) NOT NULL DEFAULT 'EMITIDA',
  emitida_por_id        UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tasacion_id, version)
);

CREATE TABLE IF NOT EXISTS historial_tasaciones (
  id_historial          BIGSERIAL PRIMARY KEY,
  tasacion_id           UUID NOT NULL REFERENCES solicitudes_tasacion(id_tasacion) ON DELETE CASCADE,
  actor_id              UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  estado_anterior       VARCHAR(40),
  estado_nuevo          VARCHAR(40) NOT NULL,
  observacion           TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Cotizaciones formales
CREATE TABLE IF NOT EXISTS cotizaciones (
  id_cotizacion         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_cotizacion     VARCHAR(30) NOT NULL UNIQUE,
  cliente_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  asesor_id             UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  vehiculo_id           UUID REFERENCES vehiculos(id_vehiculo) ON DELETE SET NULL,
  moneda_codigo         enum_codigo_moneda NOT NULL DEFAULT 'RD' REFERENCES monedas(codigo),
  subtotal_rd           NUMERIC(14, 2) NOT NULL CHECK (subtotal_rd >= 0),
  descuento_rd          NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (descuento_rd >= 0),
  impuestos_rd          NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (impuestos_rd >= 0),
  total_rd              NUMERIC(14, 2) NOT NULL CHECK (total_rd >= 0),
  vigente_hasta         TIMESTAMPTZ NOT NULL,
  estado                VARCHAR(30) NOT NULL DEFAULT 'EMITIDA',
  condiciones           TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cotizacion_detalles (
  id_detalle            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cotizacion_id         UUID NOT NULL REFERENCES cotizaciones(id_cotizacion) ON DELETE CASCADE,
  concepto              VARCHAR(180) NOT NULL,
  cantidad              NUMERIC(10, 2) NOT NULL DEFAULT 1 CHECK (cantidad > 0),
  precio_unitario_rd    NUMERIC(14, 2) NOT NULL CHECK (precio_unitario_rd >= 0),
  total_linea_rd        NUMERIC(14, 2) NOT NULL CHECK (total_linea_rd >= 0)
);

-- Conversaciones y mensajería directa cliente <-> asesor
CREATE TABLE IF NOT EXISTS conversaciones (
  id_conversacion       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asunto                VARCHAR(180) NOT NULL,
  vehiculo_id           UUID REFERENCES vehiculos(id_vehiculo) ON DELETE SET NULL,
  estado                VARCHAR(30) NOT NULL DEFAULT 'ABIERTA',
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS conversacion_participantes (
  conversacion_id       UUID NOT NULL REFERENCES conversaciones(id_conversacion) ON DELETE CASCADE,
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  rol_participacion     VARCHAR(30) NOT NULL DEFAULT 'PARTICIPANTE',
  joined_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (conversacion_id, usuario_id)
);

CREATE TABLE IF NOT EXISTS mensajes (
  id_mensaje            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversacion_id       UUID NOT NULL REFERENCES conversaciones(id_conversacion) ON DELETE CASCADE,
  autor_id              UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  cuerpo                TEXT NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mensajes_lecturas (
  mensaje_id            UUID NOT NULL REFERENCES mensajes(id_mensaje) ON DELETE CASCADE,
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  leido_en              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (mensaje_id, usuario_id)
);

CREATE TABLE IF NOT EXISTS mensajes_adjuntos (
  id_adjunto            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mensaje_id            UUID NOT NULL REFERENCES mensajes(id_mensaje) ON DELETE CASCADE,
  nombre_original       VARCHAR(180) NOT NULL,
  ruta_privada          TEXT NOT NULL,
  mime_type             VARCHAR(80) NOT NULL,
  tamano_bytes          INTEGER NOT NULL CHECK (tamano_bytes > 0)
);

-- Proveedores, Compras, Gastos
CREATE TABLE IF NOT EXISTS proveedores (
  id_proveedor          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo                VARCHAR(30) NOT NULL UNIQUE,
  nombre_comercial      VARCHAR(160) NOT NULL,
  rnc_tax_id            VARCHAR(40) NOT NULL UNIQUE,
  contacto_nombre       VARCHAR(120) NOT NULL,
  telefono              VARCHAR(40) NOT NULL,
  correo                VARCHAR(160) NOT NULL,
  tipo                  VARCHAR(60) NOT NULL DEFAULT 'Importador / Flota',
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS compras_vehiculos (
  id_compra             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_compra         VARCHAR(30) NOT NULL UNIQUE,
  proveedor_id          UUID NOT NULL REFERENCES proveedores(id_proveedor) ON DELETE RESTRICT,
  vehiculo_id           UUID REFERENCES vehiculos(id_vehiculo) ON DELETE SET NULL,
  documento_referencia  VARCHAR(80) NOT NULL,
  moneda_codigo         enum_codigo_moneda NOT NULL DEFAULT 'RD' REFERENCES monedas(codigo),
  tipo_cambio           NUMERIC(12, 4) NOT NULL DEFAULT 1.0000 CHECK (tipo_cambio > 0),
  costo_unitario_orig   NUMERIC(14, 2) NOT NULL CHECK (costo_unitario_orig > 0),
  costo_total_rd        NUMERIC(14, 2) NOT NULL CHECK (costo_total_rd > 0),
  fecha_compra          DATE NOT NULL,
  estado                VARCHAR(30) NOT NULL DEFAULT 'AUTORIZADA',
  registrado_por_id     UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS categorias_gastos (
  id_categoria          SMALLSERIAL PRIMARY KEY,
  nombre                VARCHAR(80) NOT NULL UNIQUE,
  es_directo_vehiculo   BOOLEAN NOT NULL DEFAULT TRUE,
  activa                BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS gastos_vehiculos (
  id_gasto              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_gasto          VARCHAR(30) NOT NULL UNIQUE,
  categoria_id          SMALLINT NOT NULL REFERENCES categorias_gastos(id_categoria) ON DELETE RESTRICT,
  vehiculo_id           UUID REFERENCES vehiculos(id_vehiculo) ON DELETE RESTRICT,
  sede_id               INT REFERENCES sedes_ateliers(id_sede) ON DELETE RESTRICT,
  concepto              VARCHAR(180) NOT NULL,
  moneda_codigo         enum_codigo_moneda NOT NULL DEFAULT 'RD' REFERENCES monedas(codigo),
  monto_rd              NUMERIC(14, 2) NOT NULL CHECK (monto_rd > 0),
  fecha_gasto           DATE NOT NULL,
  evidencia_ref         VARCHAR(140),
  responsable_id        UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Movimientos entre sedes
CREATE TABLE IF NOT EXISTS movimientos_inventario (
  id_movimiento         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_traslado       VARCHAR(30) NOT NULL UNIQUE,
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE RESTRICT,
  sede_origen_id        INT NOT NULL REFERENCES sedes_ateliers(id_sede) ON DELETE RESTRICT,
  sede_destino_id       INT NOT NULL REFERENCES sedes_ateliers(id_sede) ON DELETE RESTRICT,
  estado                VARCHAR(30) NOT NULL DEFAULT 'SOLICITADO',
  solicitado_por_id     UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  autorizado_por_id     UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  recibido_por_id       UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  salida_en             TIMESTAMPTZ,
  recepcion_en          TIMESTAMPTZ,
  incidencias           TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (sede_origen_id <> sede_destino_id)
);

-- Metas y Comisiones
CREATE TABLE IF NOT EXISTS metas_empleados (
  id_meta               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asesor_id             UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  periodo               VARCHAR(20) NOT NULL,
  unidades_objetivo     SMALLINT NOT NULL CHECK (unidades_objetivo > 0),
  monto_objetivo_rd     NUMERIC(14, 2) NOT NULL CHECK (monto_objetivo_rd > 0),
  estado                VARCHAR(30) NOT NULL DEFAULT 'ACTIVA',
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (asesor_id, periodo)
);

CREATE TABLE IF NOT EXISTS politicas_comisiones (
  id_politica           SMALLSERIAL PRIMARY KEY,
  nombre                VARCHAR(100) NOT NULL UNIQUE,
  porcentaje_venta      NUMERIC(5, 2) NOT NULL CHECK (porcentaje_venta >= 0 AND porcentaje_venta <= 25),
  bono_fijo_rd          NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (bono_fijo_rd >= 0),
  activa                BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS comisiones_ventas (
  id_comision           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  venta_id              UUID NOT NULL UNIQUE REFERENCES ventas(id_venta) ON DELETE RESTRICT,
  asesor_id             UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  politica_id           SMALLINT NOT NULL REFERENCES politicas_comisiones(id_politica) ON DELETE RESTRICT,
  base_calculo_rd       NUMERIC(14, 2) NOT NULL CHECK (base_calculo_rd > 0),
  tasa_aplicada_pct     NUMERIC(5, 2) NOT NULL CHECK (tasa_aplicada_pct >= 0),
  monto_comision_rd     NUMERIC(14, 2) NOT NULL CHECK (monto_comision_rd >= 0),
  estado                VARCHAR(30) NOT NULL DEFAULT 'PENDIENTE',
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS historial_comisiones (
  id_historial          BIGSERIAL PRIMARY KEY,
  comision_id           UUID NOT NULL REFERENCES comisiones_ventas(id_comision) ON DELETE CASCADE,
  actor_id              UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  estado_anterior       VARCHAR(30),
  estado_nuevo          VARCHAR(30) NOT NULL,
  observacion           TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Promociones
CREATE TABLE IF NOT EXISTS promociones (
  id_promocion          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo                VARCHAR(30) NOT NULL UNIQUE,
  titulo                VARCHAR(160) NOT NULL,
  tipo_descuento        VARCHAR(20) NOT NULL CHECK (tipo_descuento IN ('PORCENTAJE','MONTO_FIJO')),
  valor_descuento       NUMERIC(14, 2) NOT NULL CHECK (valor_descuento > 0),
  fecha_inicio          TIMESTAMPTZ NOT NULL,
  fecha_fin             TIMESTAMPTZ NOT NULL,
  acumulable            BOOLEAN NOT NULL DEFAULT FALSE,
  activa                BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (fecha_fin > fecha_inicio)
);

CREATE TABLE IF NOT EXISTS promocion_vehiculos (
  promocion_id UUID NOT NULL REFERENCES promociones(id_promocion) ON DELETE CASCADE,
  vehiculo_id  UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE CASCADE,
  PRIMARY KEY (promocion_id, vehiculo_id)
);

CREATE TABLE IF NOT EXISTS promocion_marcas (
  promocion_id UUID NOT NULL REFERENCES promociones(id_promocion) ON DELETE CASCADE,
  marca_id     INT NOT NULL REFERENCES marcas(id_marca) ON DELETE CASCADE,
  PRIMARY KEY (promocion_id, marca_id)
);

CREATE TABLE IF NOT EXISTS promocion_sedes (
  promocion_id UUID NOT NULL REFERENCES promociones(id_promocion) ON DELETE CASCADE,
  sede_id      INT NOT NULL REFERENCES sedes_ateliers(id_sede) ON DELETE CASCADE,
  PRIMARY KEY (promocion_id, sede_id)
);

-- Seguimiento de compra, Entregas, Posventa y Documentos privados
CREATE TABLE IF NOT EXISTS etapas_operacion_comercial (
  codigo                VARCHAR(40) PRIMARY KEY,
  nombre                VARCHAR(80) NOT NULL,
  orden                 SMALLINT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS operaciones_comerciales (
  id_operacion          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_operacion      VARCHAR(30) NOT NULL UNIQUE,
  cliente_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  asesor_id             UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  vehiculo_id           UUID REFERENCES vehiculos(id_vehiculo) ON DELETE SET NULL,
  venta_id              UUID REFERENCES ventas(id_venta) ON DELETE SET NULL,
  etapa_actual          VARCHAR(40) NOT NULL REFERENCES etapas_operacion_comercial(codigo),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS historial_etapas_operacion (
  id_historial          BIGSERIAL PRIMARY KEY,
  operacion_id          UUID NOT NULL REFERENCES operaciones_comerciales(id_operacion) ON DELETE CASCADE,
  etapa_codigo          VARCHAR(40) NOT NULL REFERENCES etapas_operacion_comercial(codigo),
  actor_id              UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  visible_cliente       BOOLEAN NOT NULL DEFAULT TRUE,
  nota                  TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS entregas_vehiculos (
  id_entrega            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_entrega        VARCHAR(30) NOT NULL UNIQUE,
  venta_id              UUID NOT NULL UNIQUE REFERENCES ventas(id_venta) ON DELETE RESTRICT,
  sede_id               INT NOT NULL REFERENCES sedes_ateliers(id_sede) ON DELETE RESTRICT,
  responsable_id        UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  fecha_programada      TIMESTAMPTZ NOT NULL,
  fecha_realizada       TIMESTAMPTZ,
  checklist_json        JSONB NOT NULL DEFAULT '[]'::jsonb,
  confirmacion_cliente  BOOLEAN NOT NULL DEFAULT FALSE,
  estado                VARCHAR(30) NOT NULL DEFAULT 'PROGRAMADA',
  notas                 TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS servicios_postventa (
  id_servicio           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_servicio       VARCHAR(30) NOT NULL UNIQUE,
  cliente_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  vehiculo_id           UUID REFERENCES vehiculos(id_vehiculo) ON DELETE SET NULL,
  asesor_id             UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  tipo_servicio         VARCHAR(80) NOT NULL,
  descripcion           TEXT NOT NULL,
  fecha_preferida       TIMESTAMPTZ,
  estado                VARCHAR(30) NOT NULL DEFAULT 'SOLICITADO',
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS documentos_comerciales (
  id_documento          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  propietario_id        UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  operacion_tipo        VARCHAR(40) NOT NULL,
  operacion_id          TEXT NOT NULL,
  titulo                VARCHAR(160) NOT NULL,
  ruta_privada          TEXT NOT NULL,
  mime_type             VARCHAR(80) NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Multimedia vehicular adicional (Audio motor real & Video autorizado)
CREATE TABLE IF NOT EXISTS vehiculo_audios (
  id_audio              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE CASCADE,
  titulo                VARCHAR(120) NOT NULL,
  ruta_archivo          TEXT NOT NULL,
  duracion_seg          SMALLINT,
  orden                 SMALLINT NOT NULL DEFAULT 1,
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vehiculo_videos (
  id_video              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE CASCADE,
  titulo                VARCHAR(120) NOT NULL,
  vista                 VARCHAR(40) NOT NULL DEFAULT 'EXTERIOR',
  ruta_archivo          TEXT NOT NULL,
  poster_url            TEXT,
  orden                 SMALLINT NOT NULL DEFAULT 1,
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Horarios, Disponibilidad, Recordatorios y Preferencias
CREATE TABLE IF NOT EXISTS horarios_sedes (
  id_horario            SERIAL PRIMARY KEY,
  sede_id               INT NOT NULL REFERENCES sedes_ateliers(id_sede) ON DELETE CASCADE,
  dia_semana            SMALLINT NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
  hora_apertura         TIME NOT NULL,
  hora_cierre           TIME NOT NULL,
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (sede_id, dia_semana)
);

CREATE TABLE IF NOT EXISTS disponibilidad_asesores (
  id_disp               SERIAL PRIMARY KEY,
  asesor_id             UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  sede_id               INT NOT NULL REFERENCES sedes_ateliers(id_sede) ON DELETE CASCADE,
  dia_semana            SMALLINT NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
  hora_inicio           TIME NOT NULL,
  hora_fin              TIME NOT NULL
);

CREATE TABLE IF NOT EXISTS excepciones_horarios (
  id_excepcion          SERIAL PRIMARY KEY,
  sede_id               INT REFERENCES sedes_ateliers(id_sede) ON DELETE CASCADE,
  asesor_id             UUID REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  fecha                 DATE NOT NULL,
  bloqueado             BOOLEAN NOT NULL DEFAULT TRUE,
  motivo                VARCHAR(140)
);

CREATE TABLE IF NOT EXISTS preferencias_notificaciones (
  usuario_id            UUID PRIMARY KEY REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  canal_portal          BOOLEAN NOT NULL DEFAULT TRUE,
  canal_correo          BOOLEAN NOT NULL DEFAULT TRUE,
  canal_whatsapp        BOOLEAN NOT NULL DEFAULT FALSE,
  consentimiento_alertas BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS recordatorios_programados (
  id_recordatorio       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  destinatario_id       UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  tipo_evento           VARCHAR(40) NOT NULL,
  entidad_id            TEXT NOT NULL,
  canal                 VARCHAR(20) NOT NULL,
  programado_para       TIMESTAMPTZ NOT NULL,
  clave_idempotencia    VARCHAR(120) NOT NULL UNIQUE,
  estado                VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE'
);

CREATE TABLE IF NOT EXISTS historial_envios_recordatorios (
  id_envio              BIGSERIAL PRIMARY KEY,
  recordatorio_id       UUID NOT NULL REFERENCES recordatorios_programados(id_recordatorio) ON DELETE CASCADE,
  enviado_en            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  exitoso               BOOLEAN NOT NULL,
  detalle               TEXT
);

-- Semillas de catálogos operativos idempotentes
INSERT INTO categorias_gastos (nombre, es_directo_vehiculo) VALUES
  ('Transporte y Aduana', TRUE),
  ('Preparación Estética / Detailing', TRUE),
  ('Mantenimiento y Mecánica', TRUE),
  ('Documentación y Traspaso', TRUE),
  ('Gasto Operativo de Sede', FALSE)
ON CONFLICT (nombre) DO NOTHING;

INSERT INTO politicas_comisiones (nombre, porcentaje_venta, bono_fijo_rd, activa) VALUES
  ('Política Estándar Atelier 2.5%', 2.50, 0, TRUE),
  ('Política Gama Superdeportivos / Luxury 3.0%', 3.00, 15000, TRUE)
ON CONFLICT (nombre) DO NOTHING;

INSERT INTO etapas_operacion_comercial (codigo, nombre, orden) VALUES
  ('SOLICITUD', 'Solicitud Recibida', 1),
  ('ASESOR_ASIGNADO', 'Asesor Concierge Asignado', 2),
  ('COTIZACION', 'Cotización Formal Emitida', 3),
  ('RESERVA', 'Unidad Separada', 4),
  ('FINANCIAMIENTO', 'Evaluación Financiera', 5),
  ('VENTA', 'Cierre de Venta Confirmado', 6),
  ('DOCUMENTACION', 'Documentación Legal y Matrícula', 7),
  ('PREPARACION', 'Alistamiento Final en Taller', 8),
  ('ENTREGA_PROGRAMADA', 'Entrega Programada', 9),
  ('ENTREGADO', 'Vehículo Entregado', 10)
ON CONFLICT (codigo) DO NOTHING;

-- Vistas operativas reales (sin materialización redundante)
CREATE OR REPLACE VIEW vw_rentabilidad_unidades AS
SELECT
  v.id_vehiculo, v.sku, v.titulo, v.estado_inventario,
  COALESCE(cv.costo_total_rd, 0) AS costo_adquisicion_rd,
  COALESCE(gv.total_gastos_rd, 0) AS gastos_directos_rd,
  COALESCE(ven.precio_venta_rd, v.precio_rd) AS valor_venta_rd,
  COALESCE(com.monto_comision_rd, 0) AS comision_rd,
  (COALESCE(ven.precio_venta_rd, v.precio_rd) - COALESCE(cv.costo_total_rd, 0) - COALESCE(gv.total_gastos_rd, 0) - COALESCE(com.monto_comision_rd, 0)) AS margen_estimado_o_real_rd,
  (ven.id_venta IS NOT NULL) AS es_realizado
FROM vehiculos v
LEFT JOIN LATERAL (SELECT costo_total_rd FROM compras_vehiculos c WHERE c.vehiculo_id = v.id_vehiculo ORDER BY c.created_at DESC LIMIT 1) cv ON TRUE
LEFT JOIN LATERAL (SELECT SUM(monto_rd) AS total_gastos_rd FROM gastos_vehiculos g WHERE g.vehiculo_id = v.id_vehiculo) gv ON TRUE
LEFT JOIN ventas ven ON ven.vehiculo_id = v.id_vehiculo
LEFT JOIN comisiones_ventas com ON com.venta_id = ven.id_venta;

CREATE OR REPLACE VIEW vw_inventario_edad AS
SELECT id_vehiculo, sku, titulo, condicion, estado_inventario, precio_rd,
       EXTRACT(DAY FROM (NOW() - created_at))::INT AS dias_en_inventario
FROM vehiculos;

CREATE OR REPLACE VIEW vw_compras_gastos_sede AS
SELECT s.id_sede, s.nombre_comercial AS sede,
       COUNT(DISTINCT g.id_gasto) AS cantidad_gastos,
       COALESCE(SUM(g.monto_rd), 0) AS total_gastos_rd
FROM sedes_ateliers s
LEFT JOIN gastos_vehiculos g ON g.sede_id = s.id_sede
GROUP BY s.id_sede, s.nombre_comercial;

CREATE OR REPLACE VIEW vw_comisiones_asesor_periodo AS
SELECT u.id_usuario AS asesor_id, u.nombre_completo AS asesor_nombre,
       TO_CHAR(cv.created_at, 'YYYY-MM') AS periodo,
       COUNT(*) AS ventas_comisionadas,
       COALESCE(SUM(cv.monto_comision_rd), 0) AS total_comision_rd
FROM comisiones_ventas cv
JOIN usuarios u ON u.id_usuario = cv.asesor_id
GROUP BY u.id_usuario, u.nombre_completo, TO_CHAR(cv.created_at, 'YYYY-MM');
