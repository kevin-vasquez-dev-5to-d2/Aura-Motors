-- ============================================================================
-- AURA MOTORS DOMINICANA — MIGRACIÓN 07: AURA STUDIO Y CRM AVANZADO
-- ============================================================================

-- A. CONFIGURADOR AURA STUDIO
CREATE TABLE IF NOT EXISTS modelos_configurables (
  id_modelo_cfg         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo                VARCHAR(40) NOT NULL UNIQUE,
  vehiculo_base_id      UUID REFERENCES vehiculos(id_vehiculo) ON DELETE SET NULL,
  marca                 VARCHAR(80) NOT NULL,
  modelo                VARCHAR(80) NOT NULL,
  version               VARCHAR(100) NOT NULL,
  anio                  SMALLINT NOT NULL CHECK (anio BETWEEN 2020 AND 2030),
  condicion             enum_condicion_vehiculo NOT NULL DEFAULT 'Nuevo',
  moneda_codigo         enum_codigo_moneda NOT NULL DEFAULT 'RD' REFERENCES monedas(codigo),
  precio_base_rd        NUMERIC(14, 2) NOT NULL CHECK (precio_base_rd > 0),
  imagen_principal_url  TEXT NOT NULL,
  disponible_entrega    VARCHAR(60) NOT NULL DEFAULT 'En Atelier / Pedido Especial',
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS grupos_opciones_configuracion (
  id_grupo              SERIAL PRIMARY KEY,
  codigo                VARCHAR(40) NOT NULL UNIQUE,
  nombre                VARCHAR(100) NOT NULL,
  etapa                 VARCHAR(30) NOT NULL CHECK (etapa IN ('EXTERIOR','INTERIOR','EQUIPAMIENTO')),
  seleccion_min         SMALLINT NOT NULL DEFAULT 0 CHECK (seleccion_min >= 0),
  seleccion_max         SMALLINT NOT NULL DEFAULT 1 CHECK (seleccion_max >= 1),
  orden                 SMALLINT NOT NULL DEFAULT 10,
  activo                BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS opciones_configuracion (
  id_opcion             SERIAL PRIMARY KEY,
  grupo_id              INT NOT NULL REFERENCES grupos_opciones_configuracion(id_grupo) ON DELETE CASCADE,
  codigo                VARCHAR(50) NOT NULL UNIQUE,
  nombre                VARCHAR(120) NOT NULL,
  descripcion           TEXT,
  swatch_hex            VARCHAR(20),
  activo                BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS modelo_opciones_configuracion (
  id_modelo_opcion      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  modelo_cfg_id         UUID NOT NULL REFERENCES modelos_configurables(id_modelo_cfg) ON DELETE CASCADE,
  opcion_id             INT NOT NULL REFERENCES opciones_configuracion(id_opcion) ON DELETE CASCADE,
  precio_adicional_rd   NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (precio_adicional_rd >= 0),
  es_por_defecto        BOOLEAN NOT NULL DEFAULT FALSE,
  disponible            BOOLEAN NOT NULL DEFAULT TRUE,
  orden                 SMALLINT NOT NULL DEFAULT 10,
  UNIQUE (modelo_cfg_id, opcion_id)
);

CREATE TABLE IF NOT EXISTS reglas_compatibilidad_opciones (
  id_regla              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  modelo_cfg_id         UUID NOT NULL REFERENCES modelos_configurables(id_modelo_cfg) ON DELETE CASCADE,
  opcion_origen_id      INT NOT NULL REFERENCES opciones_configuracion(id_opcion) ON DELETE CASCADE,
  opcion_destino_id     INT NOT NULL REFERENCES opciones_configuracion(id_opcion) ON DELETE CASCADE,
  tipo_regla            VARCHAR(20) NOT NULL CHECK (tipo_regla IN ('INCOMPATIBLE','REQUIERE')),
  mensaje               VARCHAR(220) NOT NULL,
  CHECK (opcion_origen_id <> opcion_destino_id),
  UNIQUE (modelo_cfg_id, opcion_origen_id, opcion_destino_id, tipo_regla)
);

CREATE TABLE IF NOT EXISTS recursos_configuracion (
  id_recurso            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  modelo_cfg_id         UUID NOT NULL REFERENCES modelos_configurables(id_modelo_cfg) ON DELETE CASCADE,
  opcion_id             INT REFERENCES opciones_configuracion(id_opcion) ON DELETE SET NULL,
  tipo                  VARCHAR(20) NOT NULL DEFAULT 'IMAGEN' CHECK (tipo IN ('IMAGEN','VIDEO')),
  vista                 VARCHAR(40) NOT NULL DEFAULT 'EXTERIOR',
  ruta_archivo          TEXT NOT NULL,
  procedencia           VARCHAR(120) NOT NULL DEFAULT 'Fotografía Oficial Aura Atelier',
  orden                 SMALLINT NOT NULL DEFAULT 1,
  activo                BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS configuraciones_clientes (
  id_configuracion      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_configuracion  VARCHAR(30) NOT NULL UNIQUE,
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  modelo_cfg_id         UUID NOT NULL REFERENCES modelos_configurables(id_modelo_cfg) ON DELETE RESTRICT,
  nombre                VARCHAR(140) NOT NULL,
  precio_base_snap_rd   NUMERIC(14, 2) NOT NULL CHECK (precio_base_snap_rd > 0),
  precio_total_snap_rd  NUMERIC(14, 2) NOT NULL CHECK (precio_total_snap_rd > 0),
  estado                VARCHAR(30) NOT NULL DEFAULT 'BORRADOR' CHECK (estado IN ('BORRADOR','ENVIADA','COTIZADA','ARCHIVADA')),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS configuracion_detalles (
  configuracion_id      UUID NOT NULL REFERENCES configuraciones_clientes(id_configuracion) ON DELETE CASCADE,
  opcion_id             INT NOT NULL REFERENCES opciones_configuracion(id_opcion) ON DELETE RESTRICT,
  precio_snap_rd        NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (precio_snap_rd >= 0),
  PRIMARY KEY (configuracion_id, opcion_id)
);

CREATE TABLE IF NOT EXISTS configuraciones_compartidas (
  id_compartido         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  configuracion_id      UUID NOT NULL REFERENCES configuraciones_clientes(id_configuracion) ON DELETE CASCADE,
  token_hash            VARCHAR(128) NOT NULL UNIQUE,
  expira_en             TIMESTAMPTZ NOT NULL,
  revocada_en           TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- B. COMERCIAL AVANZADO
CREATE TABLE IF NOT EXISTS etapas_oportunidades (
  codigo                VARCHAR(30) PRIMARY KEY,
  nombre                VARCHAR(60) NOT NULL,
  orden                 SMALLINT NOT NULL UNIQUE,
  resultado             VARCHAR(20) NOT NULL DEFAULT 'ACTIVA' CHECK (resultado IN ('ACTIVA','GANADA','PERDIDA')),
  activa                BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS motivos_perdida_oportunidad (
  id_motivo             SMALLSERIAL PRIMARY KEY,
  codigo                VARCHAR(40) NOT NULL UNIQUE,
  nombre                VARCHAR(120) NOT NULL,
  activo                BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS oportunidades_comerciales (
  id_oportunidad        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_oportunidad    VARCHAR(30) NOT NULL UNIQUE,
  cliente_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  asesor_id             UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  vehiculo_id           UUID REFERENCES vehiculos(id_vehiculo) ON DELETE SET NULL,
  configuracion_id      UUID REFERENCES configuraciones_clientes(id_configuracion) ON DELETE SET NULL,
  etapa_codigo          VARCHAR(30) NOT NULL REFERENCES etapas_oportunidades(codigo),
  origen                VARCHAR(60) NOT NULL DEFAULT 'CRM Interno',
  presupuesto_rd        NUMERIC(14, 2) CHECK (presupuesto_rd >= 0),
  valor_estimado_rd     NUMERIC(14, 2) NOT NULL CHECK (valor_estimado_rd >= 0),
  moneda_codigo         enum_codigo_moneda NOT NULL DEFAULT 'RD' REFERENCES monedas(codigo),
  probabilidad_pct      SMALLINT NOT NULL DEFAULT 30 CHECK (probabilidad_pct BETWEEN 0 AND 100),
  prioridad             VARCHAR(20) NOT NULL DEFAULT 'MEDIA',
  fecha_cierre_estimada DATE,
  siguiente_accion      TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS historial_oportunidades (
  id_historial          BIGSERIAL PRIMARY KEY,
  oportunidad_id        UUID NOT NULL REFERENCES oportunidades_comerciales(id_oportunidad) ON DELETE CASCADE,
  etapa_anterior        VARCHAR(30),
  etapa_nueva           VARCHAR(30) NOT NULL,
  responsable_id        UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  motivo                TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cierres_oportunidades (
  id_cierre             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  oportunidad_id        UUID NOT NULL UNIQUE REFERENCES oportunidades_comerciales(id_oportunidad) ON DELETE CASCADE,
  resultado             VARCHAR(20) NOT NULL CHECK (resultado IN ('GANADA','PERDIDA')),
  motivo_id             SMALLINT REFERENCES motivos_perdida_oportunidad(id_motivo) ON DELETE RESTRICT,
  venta_id              UUID REFERENCES ventas(id_venta) ON DELETE SET NULL,
  responsable_id        UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  notas                 TEXT,
  cerrado_en            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS listas_espera_vehiculos (
  id_lista              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_lista          VARCHAR(30) NOT NULL UNIQUE,
  cliente_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  asesor_id             UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  sede_id               INT REFERENCES sedes_ateliers(id_sede) ON DELETE SET NULL,
  marca                 VARCHAR(80) NOT NULL,
  modelo                VARCHAR(80) NOT NULL,
  version               VARCHAR(100),
  anio_min              SMALLINT,
  color_preferido       VARCHAR(60),
  condicion             VARCHAR(20),
  presupuesto_max_rd    NUMERIC(14, 2) CHECK (presupuesto_max_rd > 0),
  vehiculo_match_id     UUID REFERENCES vehiculos(id_vehiculo) ON DELETE SET NULL,
  estado                VARCHAR(30) NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','en_busqueda','localizado','contactado','convertido','cancelado')),
  observaciones         TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS comparaciones_comerciales (
  id_comparacion        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_comparacion    VARCHAR(30) NOT NULL UNIQUE,
  cliente_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  asesor_id             UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  titulo                VARCHAR(160) NOT NULL,
  observaciones         TEXT,
  estado                VARCHAR(30) NOT NULL DEFAULT 'ENVIADA',
  respuesta_cliente     TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS comparacion_comercial_detalles (
  comparacion_id        UUID NOT NULL REFERENCES comparaciones_comerciales(id_comparacion) ON DELETE CASCADE,
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE CASCADE,
  orden                 SMALLINT NOT NULL DEFAULT 1,
  es_recomendado        BOOLEAN NOT NULL DEFAULT FALSE,
  observacion           TEXT,
  PRIMARY KEY (comparacion_id, vehiculo_id)
);

-- C. PRODUCTIVIDAD Y AUTORIZACIONES
CREATE TABLE IF NOT EXISTS solicitudes_autorizacion_comercial (
  id_autorizacion       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_autorizacion   VARCHAR(30) NOT NULL UNIQUE,
  solicitante_id        UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  autorizador_id        UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  operacion_tipo        VARCHAR(40) NOT NULL,
  operacion_id          TEXT NOT NULL,
  tipo_autorizacion     VARCHAR(60) NOT NULL,
  valor_original_rd     NUMERIC(14, 2) NOT NULL CHECK (valor_original_rd >= 0),
  valor_solicitado_rd   NUMERIC(14, 2) NOT NULL CHECK (valor_solicitado_rd >= 0),
  justificacion         TEXT NOT NULL,
  estado                VARCHAR(30) NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','en_revision','aprobada','rechazada','vencida','cancelada')),
  consumida_en          TIMESTAMPTZ,
  expira_en             TIMESTAMPTZ NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (autorizador_id IS NULL OR autorizador_id <> solicitante_id)
);

CREATE TABLE IF NOT EXISTS historial_autorizaciones_comerciales (
  id_historial          BIGSERIAL PRIMARY KEY,
  autorizacion_id       UUID NOT NULL REFERENCES solicitudes_autorizacion_comercial(id_autorizacion) ON DELETE CASCADE,
  usuario_id            UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  estado_anterior       VARCHAR(30),
  estado_nuevo          VARCHAR(30) NOT NULL,
  observacion           TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS registros_asistencia_citas (
  id_asistencia         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cita_id               UUID NOT NULL UNIQUE REFERENCES reservas_citas(id_reserva) ON DELETE CASCADE,
  registrado_por_id     UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  estado_asistencia     VARCHAR(30) NOT NULL DEFAULT 'ESPERADO' CHECK (estado_asistencia IN ('ESPERADO','PRESENTE','RETRASADO','EN_ATENCION','ATENDIDO','AUSENTE')),
  llegada_en            TIMESTAMPTZ,
  inicio_atencion_en    TIMESTAMPTZ,
  fin_atencion_en       TIMESTAMPTZ,
  resultado             TEXT,
  notas                 TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS pruebas_manejo (
  id_prueba             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_prueba         VARCHAR(30) NOT NULL UNIQUE,
  cita_id               UUID REFERENCES reservas_citas(id_reserva) ON DELETE SET NULL,
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE RESTRICT,
  cliente_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  asesor_id             UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  hora_salida           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  hora_regreso          TIMESTAMPTZ,
  kilometraje_inicial   INTEGER NOT NULL CHECK (kilometraje_inicial >= 0),
  kilometraje_final     INTEGER CHECK (kilometraje_final IS NULL OR kilometraje_final >= kilometraje_inicial),
  nivel_combustible_ini VARCHAR(30) NOT NULL DEFAULT '3/4',
  nivel_combustible_fin VARCHAR(30),
  incidencias           TEXT,
  nivel_interes         VARCHAR(40),
  estado                VARCHAR(20) NOT NULL DEFAULT 'EN_CURSO' CHECK (estado IN ('EN_CURSO','FINALIZADA','CANCELADA')),
  notas                 TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS catalogo_puntos_control_prueba (
  id_punto              SMALLSERIAL PRIMARY KEY,
  categoria             VARCHAR(60) NOT NULL,
  nombre                VARCHAR(120) NOT NULL UNIQUE,
  orden                 SMALLINT NOT NULL DEFAULT 10,
  activo                BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS evaluaciones_prueba_manejo (
  prueba_id             UUID NOT NULL REFERENCES pruebas_manejo(id_prueba) ON DELETE CASCADE,
  punto_id              SMALLINT NOT NULL REFERENCES catalogo_puntos_control_prueba(id_punto) ON DELETE RESTRICT,
  momento               VARCHAR(20) NOT NULL CHECK (momento IN ('PREVIO','POSTERIOR')),
  resultado             VARCHAR(30) NOT NULL DEFAULT 'OK',
  observacion           TEXT,
  evaluador_id          UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (prueba_id, punto_id, momento)
);

CREATE TABLE IF NOT EXISTS transferencias_expedientes (
  id_transferencia      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_transferencia  VARCHAR(30) NOT NULL UNIQUE,
  cliente_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  asesor_origen_id      UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  asesor_destino_id     UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  solicitante_id        UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  autorizador_id        UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  motivo                TEXT NOT NULL,
  resumen_pendientes    TEXT,
  estado                VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE','APROBADA','RECHAZADA','CANCELADA')),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resuelta_en           TIMESTAMPTZ
);

-- D. BASE DE CONOCIMIENTO
CREATE TABLE IF NOT EXISTS categorias_conocimiento (
  id_categoria          SERIAL PRIMARY KEY,
  nombre                VARCHAR(80) NOT NULL UNIQUE,
  descripcion           TEXT,
  activa                BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS articulos_conocimiento (
  id_articulo           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  categoria_id          INT NOT NULL REFERENCES categorias_conocimiento(id_categoria) ON DELETE RESTRICT,
  autor_id              UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  titulo                VARCHAR(180) NOT NULL,
  slug                  VARCHAR(140) NOT NULL UNIQUE,
  estado                VARCHAR(20) NOT NULL DEFAULT 'BORRADOR' CHECK (estado IN ('BORRADOR','PUBLICADO','ARCHIVADO')),
  publicado_en          TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS versiones_articulos_conocimiento (
  id_version            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  articulo_id           UUID NOT NULL REFERENCES articulos_conocimiento(id_articulo) ON DELETE CASCADE,
  editor_id             UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  numero_version        SMALLINT NOT NULL CHECK (numero_version >= 1),
  contenido             TEXT NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (articulo_id, numero_version)
);

CREATE TABLE IF NOT EXISTS favoritos_conocimiento (
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  articulo_id           UUID NOT NULL REFERENCES articulos_conocimiento(id_articulo) ON DELETE CASCADE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (usuario_id, articulo_id)
);

-- SEMILLAS IDEMPOTENTES
INSERT INTO etapas_oportunidades (codigo, nombre, orden, resultado) VALUES
  ('identificada', 'Identificada', 1, 'ACTIVA'),
  ('calificada', 'Calificada', 2, 'ACTIVA'),
  ('necesidades', 'Análisis de Necesidades', 3, 'ACTIVA'),
  ('seleccion', 'Selección de Unidad', 4, 'ACTIVA'),
  ('negociacion', 'Negociación', 5, 'ACTIVA'),
  ('propuesta', 'Propuesta / Cotización', 6, 'ACTIVA'),
  ('decision', 'Decisión Final', 7, 'ACTIVA'),
  ('ganada', 'Ganada', 8, 'GANADA'),
  ('perdida', 'Perdida', 9, 'PERDIDA')
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO motivos_perdida_oportunidad (codigo, nombre) VALUES
  ('PRECIO_PRESUPUESTO', 'Fuera de presupuesto / Diferencia de precio'),
  ('NO_DISPONIBLE', 'Unidad / versión / color no disponible'),
  ('FINANCIAMIENTO_NO_APROBADO', 'Condiciones financieras no favorables'),
  ('COMPRA_COMPETENCIA', 'Adquirió en otro concesionario'),
  ('POSTERGADA', 'Decisión postergada por el cliente')
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO catalogo_puntos_control_prueba (categoria, nombre, orden) VALUES
  ('Seguridad', 'Verificación licencia de conducir vigente', 1),
  ('Exterior', 'Inspección visual de carrocería y aros', 2),
  ('Interior', 'Verificación tablero sin testigos de alerta', 3),
  ('Seguridad', 'Cinturones, espejos y presión de neumáticos', 4)
ON CONFLICT (nombre) DO NOTHING;

INSERT INTO categorias_conocimiento (nombre, descripcion) VALUES
  ('Políticas Comerciales', 'Lineamientos de reservas, descuentos y entregas en RD'),
  ('Fichas y Motores', 'Comparativas LPi, Diésel D-4D, Híbridos y GT'),
  ('Financiamiento y Bancos', 'Requisitos referenciales de bancos locales')
ON CONFLICT (nombre) DO NOTHING;

-- FUNCIONES Y VISTAS SOLICITADAS EN 10.5
CREATE OR REPLACE FUNCTION fn_calcular_precio_configuracion(p_modelo_cfg_id UUID, p_opciones INT[])
RETURNS NUMERIC(14,2) LANGUAGE plpgsql AS $$
DECLARE v_base NUMERIC(14,2); v_extras NUMERIC(14,2);
BEGIN
  SELECT precio_base_rd INTO v_base FROM modelos_configurables WHERE id_modelo_cfg = p_modelo_cfg_id;
  IF v_base IS NULL THEN RAISE EXCEPTION 'Modelo configurable no encontrado'; END IF;
  SELECT COALESCE(SUM(precio_adicional_rd), 0) INTO v_extras
  FROM modelo_opciones_configuracion
  WHERE modelo_cfg_id = p_modelo_cfg_id AND opcion_id = ANY(COALESCE(p_opciones, '{}')) AND disponible = TRUE;
  RETURN v_base + v_extras;
END;
$$;

CREATE OR REPLACE FUNCTION fn_calcular_valor_ponderado_oportunidad(p_valor NUMERIC, p_prob SMALLINT)
RETURNS NUMERIC(14,2) LANGUAGE SQL IMMUTABLE AS $$
  SELECT ROUND(COALESCE(p_valor, 0) * (COALESCE(p_prob, 0) / 100.0), 2);
$$;

CREATE OR REPLACE FUNCTION fn_calcular_tiempo_espera_cliente(p_llegada TIMESTAMPTZ, p_inicio TIMESTAMPTZ)
RETURNS INT LANGUAGE SQL IMMUTABLE AS $$
  SELECT CASE WHEN p_llegada IS NULL OR p_inicio IS NULL THEN 0 ELSE GREATEST(0, EXTRACT(EPOCH FROM (p_inicio - p_llegada))::INT / 60) END;
$$;

CREATE OR REPLACE FUNCTION fn_calcular_duracion_prueba_manejo(p_salida TIMESTAMPTZ, p_regreso TIMESTAMPTZ)
RETURNS INT LANGUAGE SQL IMMUTABLE AS $$
  SELECT CASE WHEN p_salida IS NULL OR p_regreso IS NULL THEN 0 ELSE GREATEST(0, EXTRACT(EPOCH FROM (p_regreso - p_salida))::INT / 60) END;
$$;

CREATE OR REPLACE FUNCTION fn_calcular_distancia_prueba_manejo(p_km_ini INT, p_km_fin INT)
RETURNS INT LANGUAGE SQL IMMUTABLE AS $$
  SELECT CASE WHEN p_km_fin IS NULL OR p_km_ini IS NULL THEN 0 ELSE GREATEST(0, p_km_fin - p_km_ini) END;
$$;

CREATE OR REPLACE VIEW vw_modelos_configurables AS
SELECT * FROM modelos_configurables WHERE activo = TRUE;

CREATE OR REPLACE VIEW vw_opciones_configuracion_disponibles AS
SELECT moc.modelo_cfg_id, g.codigo AS grupo_codigo, g.nombre AS grupo_nombre, g.etapa,
       o.id_opcion, o.codigo AS opcion_codigo, o.nombre AS opcion_nombre,
       moc.precio_adicional_rd, moc.es_por_defecto, moc.disponible
FROM modelo_opciones_configuracion moc
JOIN opciones_configuracion o ON o.id_opcion = moc.opcion_id
JOIN grupos_opciones_configuracion g ON g.id_grupo = o.grupo_id
WHERE moc.disponible = TRUE AND o.activo = TRUE AND g.activo = TRUE;

CREATE OR REPLACE VIEW vw_configuraciones_clientes AS
SELECT c.*, m.marca, m.modelo, m.version, m.anio
FROM configuraciones_clientes c
JOIN modelos_configurables m ON m.id_modelo_cfg = c.modelo_cfg_id;

CREATE OR REPLACE VIEW vw_configuraciones_mas_solicitadas AS
SELECT m.id_modelo_cfg, m.marca, m.modelo, m.version, COUNT(c.id_configuracion) AS total_configuraciones
FROM modelos_configurables m
LEFT JOIN configuraciones_clientes c ON c.modelo_cfg_id = m.id_modelo_cfg
GROUP BY m.id_modelo_cfg, m.marca, m.modelo, m.version;

CREATE OR REPLACE VIEW vw_oportunidades_activas AS
SELECT o.*, eo.nombre AS etapa_nombre, fn_calcular_valor_ponderado_oportunidad(o.valor_estimado_rd, o.probabilidad_pct) AS valor_ponderado_rd
FROM oportunidades_comerciales o
JOIN etapas_oportunidades eo ON eo.codigo = o.etapa_codigo
WHERE eo.resultado = 'ACTIVA';

CREATE OR REPLACE VIEW vw_oportunidades_por_asesor AS
SELECT o.asesor_id, COUNT(*) AS total,
       COALESCE(SUM(o.valor_estimado_rd), 0) AS total_estimado_rd,
       COALESCE(SUM(fn_calcular_valor_ponderado_oportunidad(o.valor_estimado_rd, o.probabilidad_pct)), 0) AS total_ponderado_rd
FROM oportunidades_comerciales o
GROUP BY o.asesor_id;

CREATE OR REPLACE VIEW vw_valor_ponderado_oportunidades AS
SELECT etapa_codigo, COUNT(*) AS cantidad,
       COALESCE(SUM(valor_estimado_rd), 0) AS valor_bruto_rd,
       COALESCE(SUM(fn_calcular_valor_ponderado_oportunidad(valor_estimado_rd, probabilidad_pct)), 0) AS valor_ponderado_rd
FROM oportunidades_comerciales
GROUP BY etapa_codigo;

CREATE OR REPLACE VIEW vw_oportunidades_estancadas AS
SELECT * FROM vw_oportunidades_activas WHERE updated_at < NOW() - INTERVAL '7 days';

CREATE OR REPLACE VIEW vw_autorizaciones_pendientes AS
SELECT * FROM solicitudes_autorizacion_comercial WHERE estado IN ('pendiente','en_revision');

CREATE OR REPLACE VIEW vw_asistencia_citas AS
SELECT ra.*, rc.codigo_reserva, rc.fecha_hora_cita, rc.tipo_cita,
       fn_calcular_tiempo_espera_cliente(ra.llegada_en, ra.inicio_atencion_en) AS espera_minutos
FROM registros_asistencia_citas ra
JOIN reservas_citas rc ON rc.id_reserva = ra.cita_id;

CREATE OR REPLACE VIEW vw_pruebas_manejo_activas AS
SELECT pm.*, fn_calcular_duracion_prueba_manejo(pm.hora_regreso, pm.hora_salida) AS duracion_min,
       fn_calcular_distancia_prueba_manejo(pm.kilometraje_inicial, pm.kilometraje_final) AS distancia_km
FROM pruebas_manejo pm;

CREATE OR REPLACE VIEW vw_listas_espera_pendientes AS
SELECT * FROM listas_espera_vehiculos WHERE estado IN ('pendiente','en_busqueda','localizado','contactado');

CREATE OR REPLACE VIEW vw_demanda_no_satisfecha AS
SELECT marca, modelo, COUNT(*) AS solicitudes_activas, AVG(presupuesto_max_rd) AS presupuesto_promedio_rd
FROM listas_espera_vehiculos
WHERE estado NOT IN ('cancelado','convertido')
GROUP BY marca, modelo;

CREATE OR REPLACE VIEW vw_clientes_candidatos_reactivacion AS
SELECT o.id_oportunidad, o.codigo_oportunidad, o.cliente_id, o.asesor_id, o.etapa_codigo, o.updated_at
FROM oportunidades_comerciales o
WHERE o.etapa_codigo IN ('perdida','negociacion','propuesta')
  AND o.updated_at < NOW() - INTERVAL '14 days';

CREATE OR REPLACE VIEW vw_transferencias_pendientes AS
SELECT * FROM transferencias_expedientes WHERE estado = 'PENDIENTE';

CREATE OR REPLACE VIEW vw_articulos_conocimiento_publicados AS
SELECT a.id_articulo, a.titulo, a.slug, a.publicado_en, c.nombre AS categoria,
       v.numero_version, v.contenido
FROM articulos_conocimiento a
JOIN categorias_conocimiento c ON c.id_categoria = a.categoria_id
JOIN LATERAL (
  SELECT numero_version, contenido FROM versiones_articulos_conocimiento vc
  WHERE vc.articulo_id = a.id_articulo ORDER BY numero_version DESC LIMIT 1
) v ON TRUE
WHERE a.estado = 'PUBLICADO';
