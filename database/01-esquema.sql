-- ============================================================================
-- AURA MOTORS DOMINICANA — MIGRACIÓN 01: ESQUEMA CENTRAL 3FN (33 TABLAS)
-- Compatible con PostgreSQL 16+ / 18
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "unaccent";

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_evento_auth') THEN
    CREATE TYPE enum_evento_auth AS ENUM (
      'REGISTRO','VERIFICACION_CORREO','LOGIN_EXITOSO','LOGIN_FALLIDO',
      'REFRESH_TOKEN','SOLICITUD_RECUPERACION','CAMBIO_PASSWORD','LOGOUT','BLOQUEO_CUENTA'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_tema_visual') THEN
    CREATE TYPE enum_tema_visual AS ENUM ('dark','light');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_codigo_moneda') THEN
    CREATE TYPE enum_codigo_moneda AS ENUM ('RD','USD');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_condicion_vehiculo') THEN
    CREATE TYPE enum_condicion_vehiculo AS ENUM ('Nuevo','Usado');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_estado_inventario') THEN
    CREATE TYPE enum_estado_inventario AS ENUM ('DISPONIBLE','RESERVADO','VENDIDO','EN_TRANSITO','INACTIVO');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_color_insignia') THEN
    CREATE TYPE enum_color_insignia AS ENUM ('ROJO','AMARILLO','VERDE','BLANCO');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_tema_imagen') THEN
    CREATE TYPE enum_tema_imagen AS ENUM ('ANY','DARK','LIGHT');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_resultado_punto') THEN
    CREATE TYPE enum_resultado_punto AS ENUM ('APROBADO','OBSERVACION','REEMPLAZADO','REPROBADO');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_estado_peritaje') THEN
    CREATE TYPE enum_estado_peritaje AS ENUM ('EN_PROCESO','APROBADO_CERTIFICADO','RECHAZADO');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_tipo_solicitud') THEN
    CREATE TYPE enum_tipo_solicitud AS ENUM (
      'INFORMACION','PRUEBA_MANEJO','FINANCIAMIENTO','RESERVA_UNIDAD','ENCARGO_ESPECIAL','VALORACION_TRADEIN'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_estado_solicitud') THEN
    CREATE TYPE enum_estado_solicitud AS ENUM ('PENDIENTE','EN_REVISION','CONTACTADO','AGENDADO','CERRADA','CANCELADA');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_tipo_cita') THEN
    CREATE TYPE enum_tipo_cita AS ENUM ('TEST_DRIVE_PRIVADO','RESERVA_COMPRA','ENTREGA_LLAVES');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_estado_reserva') THEN
    CREATE TYPE enum_estado_reserva AS ENUM ('SOLICITADA','CONFIRMADA','COMPLETADA','CANCELADA','EXPIRADA');
  END IF;
END $$;

-- 1. MONEDAS
CREATE TABLE IF NOT EXISTS monedas (
  codigo                enum_codigo_moneda PRIMARY KEY,
  nombre                VARCHAR(60) NOT NULL UNIQUE,
  simbolo               VARCHAR(10) NOT NULL,
  tasa_respecto_rd      NUMERIC(12, 4) NOT NULL CHECK (tasa_respecto_rd > 0),
  es_base               BOOLEAN NOT NULL DEFAULT FALSE,
  activa                BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. PROVINCIAS DE REPÚBLICA DOMINICANA
CREATE TABLE IF NOT EXISTS provincias (
  id_provincia          SERIAL PRIMARY KEY,
  slug                  VARCHAR(60) NOT NULL UNIQUE,
  nombre                VARCHAR(100) NOT NULL UNIQUE,
  etiqueta_filtro       VARCHAR(120) NOT NULL,
  zona_geografica       VARCHAR(40) NOT NULL,
  disponible_entrega    BOOLEAN NOT NULL DEFAULT TRUE,
  orden_visual          SMALLINT NOT NULL DEFAULT 10
);

-- 3. SEDES Y ATELIERS
CREATE TABLE IF NOT EXISTS sedes_ateliers (
  id_sede               SERIAL PRIMARY KEY,
  provincia_id          INT NOT NULL REFERENCES provincias(id_provincia) ON DELETE RESTRICT,
  codigo_sede           VARCHAR(30) NOT NULL UNIQUE,
  nombre_comercial      VARCHAR(120) NOT NULL,
  etiqueta_ui           VARCHAR(60) NOT NULL,
  direccion             TEXT NOT NULL,
  telefono              VARCHAR(30) NOT NULL,
  whatsapp_directo      VARCHAR(30),
  correo                VARCHAR(120) NOT NULL UNIQUE,
  horario_atencion      VARCHAR(180) NOT NULL,
  superficie_m2         INT CHECK (superficie_m2 > 0),
  es_sede_principal     BOOLEAN NOT NULL DEFAULT FALSE,
  activa                BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. MARCAS DE VEHÍCULOS
CREATE TABLE IF NOT EXISTS marcas (
  id_marca              SERIAL PRIMARY KEY,
  slug                  VARCHAR(60) NOT NULL UNIQUE,
  nombre                VARCHAR(80) NOT NULL UNIQUE,
  etiqueta_filtro       VARCHAR(100) NOT NULL,
  pais_origen           VARCHAR(60) NOT NULL,
  logo_url              TEXT,
  orden_filtro          SMALLINT NOT NULL DEFAULT 50,
  activa                BOOLEAN NOT NULL DEFAULT TRUE
);

-- 5. MODELOS DE VEHÍCULOS
CREATE TABLE IF NOT EXISTS modelos (
  id_modelo             SERIAL PRIMARY KEY,
  marca_id              INT NOT NULL REFERENCES marcas(id_marca) ON DELETE RESTRICT,
  slug                  VARCHAR(80) NOT NULL,
  nombre                VARCHAR(80) NOT NULL,
  etiqueta_filtro       VARCHAR(120) NOT NULL,
  apodo_dominicano      VARCHAR(80),
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (marca_id, slug)
);

-- 6. TIPOS DE CARROCERÍA
CREATE TABLE IF NOT EXISTS tipos_carroceria (
  id_tipo               SERIAL PRIMARY KEY,
  clave_filtro          VARCHAR(40) NOT NULL UNIQUE,
  nombre_mostrar        VARCHAR(60) NOT NULL UNIQUE,
  descripcion           VARCHAR(200),
  columna_panel         SMALLINT NOT NULL CHECK (columna_panel IN (1, 2)),
  orden_panel           SMALLINT NOT NULL,
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (columna_panel, orden_panel)
);

-- 7. TIPOS DE TRANSMISIÓN
CREATE TABLE IF NOT EXISTS tipos_transmision (
  id_transmision        SMALLSERIAL PRIMARY KEY,
  nombre                VARCHAR(80) NOT NULL UNIQUE,
  velocidades           SMALLINT CHECK (velocidades > 0),
  es_automatica         BOOLEAN NOT NULL DEFAULT TRUE
);

-- 8. TIPOS DE TRACCIÓN
CREATE TABLE IF NOT EXISTS tipos_traccion (
  id_traccion           SMALLSERIAL PRIMARY KEY,
  codigo                VARCHAR(20) NOT NULL UNIQUE,
  nombre                VARCHAR(80) NOT NULL UNIQUE
);

-- 9. TIPOS DE COMBUSTIBLE
CREATE TABLE IF NOT EXISTS tipos_combustible (
  id_combustible        SMALLSERIAL PRIMARY KEY,
  codigo                VARCHAR(30) NOT NULL UNIQUE,
  nombre                VARCHAR(100) NOT NULL UNIQUE,
  es_ecologico          BOOLEAN NOT NULL DEFAULT FALSE
);

-- 10. ROLES DE SISTEMA
CREATE TABLE IF NOT EXISTS roles (
  id_rol                SMALLSERIAL PRIMARY KEY,
  codigo                VARCHAR(40) NOT NULL UNIQUE,
  nombre                VARCHAR(80) NOT NULL UNIQUE,
  descripcion           TEXT,
  nivel_privilegio      SMALLINT NOT NULL CHECK (nivel_privilegio >= 1)
);

-- 11. PERMISOS GRANULARES
CREATE TABLE IF NOT EXISTS permisos (
  id_permiso            SMALLSERIAL PRIMARY KEY,
  clave                 VARCHAR(80) NOT NULL UNIQUE,
  modulo                VARCHAR(40) NOT NULL,
  descripcion           TEXT NOT NULL
);

-- 12. ASIGNACIÓN ROLES <-> PERMISOS
CREATE TABLE IF NOT EXISTS rol_permisos (
  rol_id                SMALLINT NOT NULL REFERENCES roles(id_rol) ON DELETE CASCADE,
  permiso_id            SMALLINT NOT NULL REFERENCES permisos(id_permiso) ON DELETE CASCADE,
  PRIMARY KEY (rol_id, permiso_id)
);

-- 13. USUARIOS REALES
CREATE TABLE IF NOT EXISTS usuarios (
  id_usuario            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rol_id                SMALLINT NOT NULL REFERENCES roles(id_rol) ON DELETE RESTRICT,
  sede_asignada_id      INT REFERENCES sedes_ateliers(id_sede) ON DELETE SET NULL,
  nombre_completo       VARCHAR(150) NOT NULL,
  correo_electronico    VARCHAR(180) NOT NULL UNIQUE,
  telefono_whatsapp     VARCHAR(40) NOT NULL,
  cedula_rnc            VARCHAR(20) UNIQUE,
  password_hash         TEXT NOT NULL,
  correo_verificado     BOOLEAN NOT NULL DEFAULT FALSE,
  contacto_crm          BOOLEAN NOT NULL DEFAULT FALSE,
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  intentos_fallidos     SMALLINT NOT NULL DEFAULT 0 CHECK (intentos_fallidos >= 0),
  bloqueado_hasta       TIMESTAMPTZ,
  ultimo_acceso_en      TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_correo_valido CHECK (correo_electronico ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$')
);

-- 14. TOKENS DE VERIFICACIÓN DE CORREO
CREATE TABLE IF NOT EXISTS tokens_verificacion_correo (
  id_token              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  token_hash            VARCHAR(128) NOT NULL UNIQUE,
  expira_en             TIMESTAMPTZ NOT NULL,
  usado_en              TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. TOKENS DE RECUPERACIÓN DE CONTRASEÑA
CREATE TABLE IF NOT EXISTS tokens_recuperacion_password (
  id_token              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  token_hash            VARCHAR(128) NOT NULL UNIQUE,
  ip_solicitud          INET,
  expira_en             TIMESTAMPTZ NOT NULL,
  usado_en              TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. SESIONES ACTIVAS
CREATE TABLE IF NOT EXISTS sesiones_usuario (
  id_sesion             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  access_token_hash     VARCHAR(128) NOT NULL UNIQUE,
  refresh_token_hash    VARCHAR(128) NOT NULL UNIQUE,
  ip_origen             INET,
  user_agent            TEXT,
  expira_en             TIMESTAMPTZ NOT NULL,
  revocada              BOOLEAN NOT NULL DEFAULT FALSE,
  revocada_en           TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. PREFERENCIAS DEL USUARIO
CREATE TABLE IF NOT EXISTS preferencias_usuario (
  usuario_id            UUID PRIMARY KEY REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  tema_visual           enum_tema_visual NOT NULL DEFAULT 'dark',
  moneda_preferida      enum_codigo_moneda NOT NULL DEFAULT 'RD' REFERENCES monedas(codigo),
  sede_preferida_id     INT REFERENCES sedes_ateliers(id_sede) ON DELETE SET NULL,
  recibir_alertas_stock BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18. HISTORIAL INMUTABLE DE ACCESOS AUTH
CREATE TABLE IF NOT EXISTS historial_accesos_auth (
  id_evento_auth        BIGSERIAL PRIMARY KEY,
  usuario_id            UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  identificador_usado   VARCHAR(180) NOT NULL,
  tipo_evento           enum_evento_auth NOT NULL,
  exitoso               BOOLEAN NOT NULL,
  ip_origen             INET,
  user_agent            TEXT,
  detalle               TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 19. VEHÍCULOS
CREATE TABLE IF NOT EXISTS vehiculos (
  id_vehiculo           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku                   VARCHAR(30) NOT NULL UNIQUE,
  vin_chasis            VARCHAR(30) UNIQUE,
  modelo_id             INT NOT NULL REFERENCES modelos(id_modelo) ON DELETE RESTRICT,
  tipo_carroceria_id    INT NOT NULL REFERENCES tipos_carroceria(id_tipo) ON DELETE RESTRICT,
  sede_id               INT NOT NULL REFERENCES sedes_ateliers(id_sede) ON DELETE RESTRICT,
  transmision_id        SMALLINT NOT NULL REFERENCES tipos_transmision(id_transmision) ON DELETE RESTRICT,
  traccion_id           SMALLINT NOT NULL REFERENCES tipos_traccion(id_traccion) ON DELETE RESTRICT,
  combustible_id        SMALLINT NOT NULL REFERENCES tipos_combustible(id_combustible) ON DELETE RESTRICT,
  titulo                VARCHAR(180) NOT NULL,
  titulo_corto          VARCHAR(100) NOT NULL,
  etiqueta_categoria_ui VARCHAR(80),
  anio                  SMALLINT NOT NULL CHECK (anio BETWEEN 1990 AND 2030),
  condicion             enum_condicion_vehiculo NOT NULL,
  estado_inventario     enum_estado_inventario NOT NULL DEFAULT 'DISPONIBLE',
  publicado             BOOLEAN NOT NULL DEFAULT TRUE,
  precio_rd             NUMERIC(14, 2) NOT NULL CHECK (precio_rd > 0),
  impuestos_incluidos   BOOLEAN NOT NULL DEFAULT TRUE,
  kilometraje_km        INTEGER NOT NULL DEFAULT 0 CHECK (kilometraje_km >= 0),
  potencia_cv           SMALLINT NOT NULL CHECK (potencia_cv > 0),
  torque_nm             SMALLINT CHECK (torque_nm > 0),
  capacidad_pasajeros   SMALLINT NOT NULL DEFAULT 5 CHECK (capacidad_pasajeros > 0),
  capacidad_carga_kg    SMALLINT CHECK (capacidad_carga_kg >= 0),
  insignia_texto        VARCHAR(60) NOT NULL,
  insignia_color        enum_color_insignia NOT NULL DEFAULT 'ROJO',
  badge_secundario      VARCHAR(40),
  descripcion           TEXT NOT NULL,
  garantia_meses        SMALLINT NOT NULL DEFAULT 24 CHECK (garantia_meses >= 0),
  es_destacado_home     BOOLEAN NOT NULL DEFAULT FALSE,
  orden_destacado       SMALLINT NOT NULL DEFAULT 100,
  vistas_totales        INTEGER NOT NULL DEFAULT 0 CHECK (vistas_totales >= 0),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_nuevo_kilometraje_cero CHECK (condicion <> 'Nuevo' OR kilometraje_km = 0)
);

-- 20. IMÁGENES DE VEHÍCULOS
CREATE TABLE IF NOT EXISTS vehiculo_imagenes (
  id_imagen             SERIAL PRIMARY KEY,
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE CASCADE,
  url                   TEXT NOT NULL,
  texto_alternativo     VARCHAR(180) NOT NULL,
  tema_recomendado      enum_tema_imagen NOT NULL DEFAULT 'ANY',
  es_principal          BOOLEAN NOT NULL DEFAULT FALSE,
  orden                 SMALLINT NOT NULL DEFAULT 1 CHECK (orden >= 1),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_vehiculo_imagen_principal ON vehiculo_imagenes (vehiculo_id) WHERE es_principal = TRUE;

-- 21. CATÁLOGO DE ATRIBUTOS TÉCNICOS
CREATE TABLE IF NOT EXISTS catalogo_atributos_tecnicos (
  id_atributo           SERIAL PRIMARY KEY,
  grupo                 VARCHAR(60) NOT NULL,
  nombre                VARCHAR(80) NOT NULL UNIQUE,
  unidad_medida         VARCHAR(30)
);

-- 22. ESPECIFICACIONES POR VEHÍCULO
CREATE TABLE IF NOT EXISTS vehiculo_especificaciones (
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE CASCADE,
  atributo_id           INT NOT NULL REFERENCES catalogo_atributos_tecnicos(id_atributo) ON DELETE RESTRICT,
  valor                 VARCHAR(180) NOT NULL,
  destacado_tarjeta     BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (vehiculo_id, atributo_id)
);

-- 23. CATEGORÍAS DE PERITAJE
CREATE TABLE IF NOT EXISTS categorias_peritaje (
  id_categoria          SMALLSERIAL PRIMARY KEY,
  nombre                VARCHAR(80) NOT NULL UNIQUE,
  orden                 SMALLINT NOT NULL UNIQUE
);

-- 24. CATÁLOGO MAESTRO DE LOS 150 PUNTOS DE PERITAJE
CREATE TABLE IF NOT EXISTS catalogo_puntos_peritaje (
  numero_punto          SMALLINT PRIMARY KEY CHECK (numero_punto BETWEEN 1 AND 150),
  categoria_id          SMALLINT NOT NULL REFERENCES categorias_peritaje(id_categoria) ON DELETE RESTRICT,
  descripcion_item      VARCHAR(160) NOT NULL UNIQUE
);

-- 25. PERITAJES TÉCNICOS FORENSES
CREATE TABLE IF NOT EXISTS peritajes_tecnicos (
  id_peritaje           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE CASCADE,
  inspector_id          UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  codigo_certificado    VARCHAR(40) NOT NULL UNIQUE,
  fecha_inspeccion      DATE NOT NULL DEFAULT CURRENT_DATE,
  sin_siniestros        BOOLEAN NOT NULL DEFAULT TRUE,
  kilometraje_verificado BOOLEAN NOT NULL DEFAULT TRUE,
  espesor_pintura_micras NUMERIC(6, 2) CHECK (espesor_pintura_micras > 0),
  escaneo_obd2_limpio   BOOLEAN NOT NULL DEFAULT TRUE,
  compresion_motor_ok   BOOLEAN NOT NULL DEFAULT TRUE,
  estado                enum_estado_peritaje NOT NULL DEFAULT 'EN_PROCESO',
  observaciones         TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 26. EVALUACIÓN INDIVIDUAL DE PUNTOS
CREATE TABLE IF NOT EXISTS peritaje_evaluacion_puntos (
  peritaje_id           UUID NOT NULL REFERENCES peritajes_tecnicos(id_peritaje) ON DELETE CASCADE,
  numero_punto          SMALLINT NOT NULL REFERENCES catalogo_puntos_peritaje(numero_punto) ON DELETE RESTRICT,
  resultado             enum_resultado_punto NOT NULL DEFAULT 'APROBADO',
  nota_tecnica          TEXT,
  PRIMARY KEY (peritaje_id, numero_punto)
);

-- 27. PARÁMETROS GENERALES DE FINANCIAMIENTO
CREATE TABLE IF NOT EXISTS parametros_financiamiento (
  id_config             SMALLSERIAL PRIMARY KEY,
  moneda_codigo         enum_codigo_moneda NOT NULL REFERENCES monedas(codigo),
  tasa_anual_defecto    NUMERIC(5, 2) NOT NULL CHECK (tasa_anual_defecto >= 0),
  inicial_minimo_pct    NUMERIC(5, 2) NOT NULL DEFAULT 0.00 CHECK (inicial_minimo_pct >= 0),
  inicial_defecto_pct   NUMERIC(5, 2) NOT NULL DEFAULT 20.00,
  inicial_maximo_pct    NUMERIC(5, 2) NOT NULL DEFAULT 60.00 CHECK (inicial_maximo_pct <= 100),
  paso_slider_rd        NUMERIC(12, 2) NOT NULL DEFAULT 1.00 CHECK (paso_slider_rd > 0),
  tiempo_preaprobacion_h SMALLINT NOT NULL DEFAULT 24 CHECK (tiempo_preaprobacion_h > 0),
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_porcentajes_inicial CHECK (inicial_minimo_pct <= inicial_defecto_pct AND inicial_defecto_pct <= inicial_maximo_pct)
);

-- 28. PLANES Y PLAZOS DE FINANCIAMIENTO
CREATE TABLE IF NOT EXISTS planes_financiamiento_plazos (
  id_plazo              SMALLSERIAL PRIMARY KEY,
  config_id             SMALLINT NOT NULL REFERENCES parametros_financiamiento(id_config) ON DELETE CASCADE,
  plazo_meses           SMALLINT NOT NULL CHECK (plazo_meses > 0),
  tasa_anual_especifica NUMERIC(5, 2) CHECK (tasa_anual_especifica >= 0),
  es_defecto            BOOLEAN NOT NULL DEFAULT FALSE,
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (config_id, plazo_meses)
);

-- 29. HISTORIAL DE SIMULACIONES FINANCIERAS
CREATE TABLE IF NOT EXISTS simulaciones_financiamiento (
  id_simulacion         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE CASCADE,
  usuario_id            UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  plazo_id              SMALLINT NOT NULL REFERENCES planes_financiamiento_plazos(id_plazo) ON DELETE RESTRICT,
  precio_snapshot_rd    NUMERIC(14, 2) NOT NULL CHECK (precio_snapshot_rd > 0),
  entrada_inicial_rd    NUMERIC(14, 2) NOT NULL CHECK (entrada_inicial_rd >= 0),
  tasa_anual_aplicada   NUMERIC(5, 2) NOT NULL CHECK (tasa_anual_aplicada >= 0),
  cuota_mensual_calc_rd NUMERIC(14, 2) NOT NULL CHECK (cuota_mensual_calc_rd >= 0),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_entrada_no_excede_precio CHECK (entrada_inicial_rd <= precio_snapshot_rd)
);

-- 30. SOLICITUDES DE CONTACTO
CREATE TABLE IF NOT EXISTS solicitudes_contacto (
  id_solicitud          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_seguimiento    VARCHAR(30) NOT NULL UNIQUE,
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  vehiculo_id           UUID REFERENCES vehiculos(id_vehiculo) ON DELETE SET NULL,
  sede_preferida_id     INT NOT NULL REFERENCES sedes_ateliers(id_sede) ON DELETE RESTRICT,
  asesor_asignado_id    UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  vehiculo_interes_ref  VARCHAR(150),
  tipo_solicitud        enum_tipo_solicitud NOT NULL DEFAULT 'INFORMACION',
  comentarios           TEXT,
  estado                enum_estado_solicitud NOT NULL DEFAULT 'PENDIENTE',
  origen_pagina         VARCHAR(60) NOT NULL DEFAULT 'contacto.html',
  respondido_en         TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 31. RESERVAS DE UNIDADES Y CITAS PRIVADAS
CREATE TABLE IF NOT EXISTS reservas_citas (
  id_reserva            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_reserva        VARCHAR(30) NOT NULL UNIQUE,
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE RESTRICT,
  sede_id               INT NOT NULL REFERENCES sedes_ateliers(id_sede) ON DELETE RESTRICT,
  asesor_id             UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  solicitud_contacto_id UUID REFERENCES solicitudes_contacto(id_solicitud) ON DELETE SET NULL,
  tipo_cita             enum_tipo_cita NOT NULL,
  fecha_hora_cita       TIMESTAMPTZ NOT NULL,
  monto_separacion_rd   NUMERIC(14, 2) NOT NULL DEFAULT 0.00 CHECK (monto_separacion_rd >= 0),
  requiere_plataforma   BOOLEAN NOT NULL DEFAULT FALSE,
  provincia_entrega_id  INT REFERENCES provincias(id_provincia) ON DELETE RESTRICT,
  direccion_entrega     TEXT,
  estado                enum_estado_reserva NOT NULL DEFAULT 'SOLICITADA',
  notas_privadas        TEXT,
  expira_en             TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_entrega_plataforma_completa CHECK (
    requiere_plataforma = FALSE OR (provincia_entrega_id IS NOT NULL AND COALESCE(TRIM(direccion_entrega), '') <> '')
  )
);

-- 32. CONFIGURACIÓN EDITORIAL Y MEDIA DEL SITIO
CREATE TABLE IF NOT EXISTS configuracion_editorial_sitio (
  clave                 VARCHAR(80) PRIMARY KEY,
  seccion               VARCHAR(60) NOT NULL,
  titulo                VARCHAR(180) NOT NULL,
  subtitulo             VARCHAR(180),
  contenido             TEXT,
  media_url_principal   TEXT,
  media_url_respaldo    TEXT,
  poster_url            TEXT,
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 33. BITÁCORA INMUTABLE DE AUDITORÍA
CREATE TABLE IF NOT EXISTS auditoria_eventos (
  id_auditoria          BIGSERIAL PRIMARY KEY,
  tabla_afectada        VARCHAR(60) NOT NULL,
  registro_id           TEXT NOT NULL,
  operacion             VARCHAR(10) NOT NULL CHECK (operacion IN ('INSERT', 'UPDATE', 'DELETE')),
  usuario_actor_id      UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  datos_anteriores      JSONB,
  datos_nuevos          JSONB,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ÍNDICES ESTRATÉGICOS
CREATE INDEX IF NOT EXISTS idx_vehiculos_catalogo ON vehiculos (condicion, estado_inventario, modelo_id, anio, precio_rd);
CREATE INDEX IF NOT EXISTS idx_vehiculos_tipo ON vehiculos (tipo_carroceria_id) WHERE estado_inventario = 'DISPONIBLE';
CREATE INDEX IF NOT EXISTS idx_vehiculos_destacados ON vehiculos (es_destacado_home, orden_destacado);
CREATE INDEX IF NOT EXISTS idx_sesiones_activas ON sesiones_usuario (access_token_hash) WHERE revocada = FALSE;
CREATE INDEX IF NOT EXISTS idx_auth_historial_fallos ON historial_accesos_auth (usuario_id, created_at DESC) WHERE tipo_evento = 'LOGIN_FALLIDO';
CREATE INDEX IF NOT EXISTS idx_solicitudes_bandeja ON solicitudes_contacto (estado, sede_preferida_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reservas_vehiculo ON reservas_citas (vehiculo_id, estado);

-- CATÁLOGOS SEMILLA IDEMPOTENTES
INSERT INTO monedas (codigo, nombre, simbolo, tasa_respecto_rd, es_base, activa) VALUES
  ('RD', 'Peso Dominicano', 'RD$', 1.0000, TRUE, TRUE),
  ('USD', 'Dólar Estadounidense', 'US$', 60.5000, FALSE, TRUE)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO provincias (slug, nombre, etiqueta_filtro, zona_geografica, disponible_entrega, orden_visual) VALUES
  ('santo-domingo', 'Distrito Nacional / Santo Domingo', 'Santo Domingo', 'Metropolitana', TRUE, 1),
  ('santiago', 'Santiago de los Caballeros', 'Santiago', 'Cibao Norte', TRUE, 2),
  ('la-altagracia', 'La Altagracia (Punta Cana)', 'Punta Cana', 'Este', TRUE, 3),
  ('la-vega', 'La Vega', 'La Vega', 'Cibao Central', TRUE, 4)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO sedes_ateliers (provincia_id, codigo_sede, nombre_comercial, etiqueta_ui, direccion, telefono, whatsapp_directo, correo, horario_atencion, superficie_m2, es_sede_principal, activa)
SELECT p.id_provincia, 'SDQ-PIANTINI', 'Atelier Piantini · Santo Domingo', 'Santo Domingo', 'Av. Winston Churchill #1099, Ensanche Piantini', '+1 (809) 555-2872', '+1 (809) 555-2873', 'piantini@auramotors.do', 'Lunes a Sábado: 9:00 AM - 7:00 PM', 2800, TRUE, TRUE
FROM provincias p WHERE p.slug = 'santo-domingo'
ON CONFLICT (codigo_sede) DO NOTHING;

INSERT INTO sedes_ateliers (provincia_id, codigo_sede, nombre_comercial, etiqueta_ui, direccion, telefono, whatsapp_directo, correo, horario_atencion, superficie_m2, es_sede_principal, activa)
SELECT p.id_provincia, 'STI-VILLAOLGA', 'Atelier Villa Olga · Santiago', 'Santiago', 'Av. Juan Pablo Duarte, Villa Olga, Santiago', '+1 (809) 555-2880', '+1 (809) 555-2881', 'santiago@auramotors.do', 'Lunes a Sábado: 9:00 AM - 7:00 PM', 1900, FALSE, TRUE
FROM provincias p WHERE p.slug = 'santiago'
ON CONFLICT (codigo_sede) DO NOTHING;

INSERT INTO roles (codigo, nombre, descripcion, nivel_privilegio) VALUES
  ('CLIENTE_VIP', 'Cliente Portal VIP', 'Acceso al portal Mi Aura y solicitudes propias', 1),
  ('ASESOR_CONCIERGE', 'Asesor Concierge de Atelier', 'Employee Workspace comercial', 5),
  ('INSPECTOR_TECNICO', 'Inspector Forense 150 Puntos', 'Peritaje técnico vehicular', 6),
  ('ADMIN', 'Administrador General', 'Control total estratégico, financiero y RBAC', 10)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO tipos_carroceria (clave_filtro, nombre_mostrar, descripcion, columna_panel, orden_panel) VALUES
  ('suv', 'SUV / Jeepeta', 'Utilitarios familiares y todoterreno', 1, 1),
  ('sedan', 'Sedán', 'Berlinas ejecutivas y ciudad', 1, 2),
  ('pickup', 'Pickup / Camioneta', 'Doble cabina y utilitarios 4x4', 1, 3),
  ('coupe', 'Coupé / Deportivo', 'Deportivos y gran turismo', 2, 1),
  ('compacto', 'Compacto / Hatch', 'Urbanos eficientes', 2, 2)
ON CONFLICT (clave_filtro) DO NOTHING;

INSERT INTO tipos_transmision (nombre, velocidades, es_automatica) VALUES
  ('Automática Direct Shift 6 Vel.', 6, TRUE),
  ('Automática CVT', NULL, TRUE),
  ('PDK 7 Velocidades', 7, TRUE),
  ('9G-TRONIC Automática', 9, TRUE),
  ('Manual 5 Vel. con 4x4', 5, FALSE)
ON CONFLICT (nombre) DO NOTHING;

INSERT INTO tipos_traccion (codigo, nombre) VALUES
  ('FWD', 'Delantera FWD'),
  ('RWD', 'Trasera RWD'),
  ('AWD', 'Integral AWD'),
  ('4X4', '4x4 con Bloqueo y Reductora')
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO tipos_combustible (codigo, nombre, es_ecologico) VALUES
  ('GASOLINA', 'Gasolina', FALSE),
  ('DIESEL', 'Diésel D-4D Turbo', FALSE),
  ('LPI', 'Gas Licuado LPi (Fábrica)', TRUE),
  ('HIBRIDO', 'Híbrido Gasolina / Eléctrico', TRUE)
ON CONFLICT (codigo) DO NOTHING;

INSERT INTO parametros_financiamiento (moneda_codigo, tasa_anual_defecto, inicial_minimo_pct, inicial_defecto_pct, inicial_maximo_pct, paso_slider_rd)
SELECT 'RD', 8.90, 0.00, 20.00, 80.00, 1.00
WHERE NOT EXISTS (SELECT 1 FROM parametros_financiamiento WHERE activo = TRUE);

INSERT INTO planes_financiamiento_plazos (config_id, plazo_meses, tasa_anual_especifica, es_defecto, activo)
SELECT pf.id_config, p.meses, pf.tasa_anual_defecto, (p.meses = 48), TRUE
FROM parametros_financiamiento pf
CROSS JOIN (VALUES (12),(24),(36),(48),(60),(72),(84)) AS p(meses)
WHERE pf.activo = TRUE
ON CONFLICT (config_id, plazo_meses) DO NOTHING;

INSERT INTO categorias_peritaje (nombre, orden) VALUES
  ('Motor y Tren Motriz', 1),
  ('Chasis, Suspensión y Dirección', 2),
  ('Electrónica y Seguridad Activa', 3),
  ('Carrocería, Pintura y Cristales', 4),
  ('Cabina y Equipamiento', 5)
ON CONFLICT (nombre) DO NOTHING;

DO $$
DECLARE v_num INT := 1; v_cat INT;
BEGIN
  IF (SELECT COUNT(*) FROM catalogo_puntos_peritaje) = 0 THEN
    WHILE v_num <= 150 LOOP
      v_cat := ((v_num - 1) / 30) + 1;
      INSERT INTO catalogo_puntos_peritaje (numero_punto, categoria_id, descripcion_item)
      VALUES (v_num, v_cat, CONCAT('Punto de Inspección Técnica Atelier #', LPAD(v_num::TEXT, 3, '0')))
      ON CONFLICT DO NOTHING;
      v_num := v_num + 1;
    END LOOP;
  END IF;
END $$;
