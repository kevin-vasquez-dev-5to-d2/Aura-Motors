-- ============================================================================
-- AURA MOTORS DOMINICANA — MIGRACIÓN 02: INTEGRACIÓN CRM, VENTAS Y NOTIFICACIONES
-- ============================================================================

CREATE TABLE IF NOT EXISTS perfiles_crm (
  id_perfil_crm         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id            UUID NOT NULL UNIQUE REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  ciudad_sector         VARCHAR(140),
  segmento              VARCHAR(80) NOT NULL DEFAULT 'Prospecto Web',
  notas_privadas        TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notas_contacto (
  id_nota               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  solicitud_id          UUID NOT NULL REFERENCES solicitudes_contacto(id_solicitud) ON DELETE CASCADE,
  autor_id              UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  contenido             TEXT NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ventas (
  id_venta              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_venta          VARCHAR(30) NOT NULL UNIQUE,
  cliente_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  vehiculo_id           UUID NOT NULL REFERENCES vehiculos(id_vehiculo) ON DELETE RESTRICT,
  asesor_id             UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  sede_id               INT NOT NULL REFERENCES sedes_ateliers(id_sede) ON DELETE RESTRICT,
  moneda_codigo         enum_codigo_moneda NOT NULL DEFAULT 'RD' REFERENCES monedas(codigo),
  tipo_cambio_usado     NUMERIC(12, 4) NOT NULL DEFAULT 1.0000 CHECK (tipo_cambio_usado > 0),
  precio_venta_rd       NUMERIC(14, 2) NOT NULL CHECK (precio_venta_rd > 0),
  metodo_pago           VARCHAR(80) NOT NULL,
  notas                 TEXT,
  vendido_en            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ajustes_portal (
  clave                 VARCHAR(60) PRIMARY KEY,
  valor_json            JSONB NOT NULL,
  updated_by            UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notificaciones (
  id_notificacion       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key            VARCHAR(120) UNIQUE,
  tipo                  VARCHAR(40) NOT NULL,
  prioridad             VARCHAR(20) NOT NULL DEFAULT 'normal',
  titulo                VARCHAR(180) NOT NULL,
  mensaje               TEXT NOT NULL,
  modulo                VARCHAR(60) NOT NULL,
  entidad_id            TEXT,
  destinatario_id       UUID REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notificaciones_usuario (
  notificacion_id       UUID NOT NULL REFERENCES notificaciones(id_notificacion) ON DELETE CASCADE,
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  leida_en              TIMESTAMPTZ,
  archivada_en          TIMESTAMPTZ,
  PRIMARY KEY (notificacion_id, usuario_id)
);

CREATE OR REPLACE PROCEDURE sp_solicitar_recuperacion_password(
  IN  p_correo        VARCHAR(180),
  IN  p_ip_origen     INET DEFAULT NULL,
  OUT p_token_reset   TEXT
)
LANGUAGE plpgsql AS $$
DECLARE v_usuario_id UUID;
BEGIN
  SELECT id_usuario INTO v_usuario_id
  FROM usuarios
  WHERE LOWER(correo_electronico) = LOWER(TRIM(p_correo)) AND activo = TRUE;
  IF v_usuario_id IS NULL THEN RETURN; END IF;

  p_token_reset := encode(gen_random_bytes(24), 'hex');
  INSERT INTO tokens_recuperacion_password (usuario_id, token_hash, ip_solicitud, expira_en)
  VALUES (v_usuario_id, encode(digest(p_token_reset, 'sha256'), 'hex'), p_ip_origen, NOW() + INTERVAL '30 minutes');

  INSERT INTO historial_accesos_auth (usuario_id, identificador_usado, tipo_evento, exitoso, ip_origen, detalle)
  VALUES (v_usuario_id, LOWER(TRIM(p_correo)), 'SOLICITUD_RECUPERACION', TRUE, p_ip_origen, 'Token generado');
END;
$$;

CREATE OR REPLACE PROCEDURE sp_cancelar_reserva(
  IN p_reserva_id UUID,
  IN p_actor_id   UUID
)
LANGUAGE plpgsql AS $$
DECLARE v_veh_id UUID;
BEGIN
  UPDATE reservas_citas
  SET estado = 'CANCELADA', updated_at = NOW()
  WHERE id_reserva = p_reserva_id AND estado IN ('SOLICITADA', 'CONFIRMADA')
  RETURNING vehiculo_id INTO v_veh_id;

  IF v_veh_id IS NULL THEN
    RAISE EXCEPTION 'Reserva no encontrada o no cancelable';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM reservas_citas
    WHERE vehiculo_id = v_veh_id AND tipo_cita = 'RESERVA_COMPRA' AND estado IN ('SOLICITADA', 'CONFIRMADA')
  ) THEN
    UPDATE vehiculos
    SET estado_inventario = 'DISPONIBLE', updated_at = NOW()
    WHERE id_vehiculo = v_veh_id AND estado_inventario = 'RESERVADO';
  END IF;

  INSERT INTO auditoria_eventos (tabla_afectada, registro_id, operacion, usuario_actor_id, datos_nuevos)
  VALUES ('reservas_citas', p_reserva_id::TEXT, 'UPDATE', p_actor_id, jsonb_build_object('estado', 'CANCELADA'));
END;
$$;
