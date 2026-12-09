-- ============================================================================
-- AURA MOTORS DOMINICANA — MIGRACIÓN 03: VISTAS, RUTINAS Y TRIGGERS 3FN
-- ============================================================================

CREATE OR REPLACE FUNCTION fn_trg_actualizar_timestamp()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fn_trg_usuario_preferencias_defecto()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO preferencias_usuario (usuario_id, tema_visual, moneda_preferida)
  VALUES (NEW.id_usuario, 'dark', 'RD')
  ON CONFLICT (usuario_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fn_trg_bloquear_por_intentos_fallidos()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.intentos_fallidos >= 5 AND OLD.intentos_fallidos < 5 THEN
    NEW.bloqueado_hasta := NOW() + INTERVAL '15 minutes';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fn_trg_vehiculo_regla_cero_km()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.condicion = 'Nuevo' THEN
    NEW.kilometraje_km := 0;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fn_trg_auditoria_vehiculos()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO auditoria_eventos (tabla_afectada, registro_id, operacion, datos_nuevos)
    VALUES ('vehiculos', NEW.id_vehiculo::TEXT, 'INSERT', to_jsonb(NEW));
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO auditoria_eventos (tabla_afectada, registro_id, operacion, datos_anteriores, datos_nuevos)
    VALUES ('vehiculos', NEW.id_vehiculo::TEXT, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW));
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION fn_trg_contacto_codigo()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF COALESCE(TRIM(NEW.codigo_seguimiento), '') = '' THEN
    NEW.codigo_seguimiento := CONCAT('INQ-', TO_CHAR(NOW(), 'YYYY'), '-', SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', ''), 1, 6));
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fn_trg_reserva_sync_vehiculo()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.tipo_cita = 'RESERVA_COMPRA' AND NEW.estado IN ('SOLICITADA', 'CONFIRMADA') THEN
    UPDATE vehiculos SET estado_inventario = 'RESERVADO', updated_at = NOW()
    WHERE id_vehiculo = NEW.vehiculo_id AND estado_inventario = 'DISPONIBLE';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fn_trg_peritaje_certificar()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fn_trg_unico_plazo_defecto()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.es_defecto = TRUE THEN
    UPDATE planes_financiamiento_plazos
    SET es_defecto = FALSE
    WHERE config_id = NEW.config_id AND id_plazo <> NEW.id_plazo AND es_defecto = TRUE;
  END IF;
  RETURN NEW;
END;
$$;

-- TRIGGERS IDEMPOTENTES
DO $$ BEGIN
  DROP TRIGGER IF EXISTS trg_usuarios_updated_at ON usuarios;
  CREATE TRIGGER trg_usuarios_updated_at BEFORE UPDATE ON usuarios FOR EACH ROW EXECUTE FUNCTION fn_trg_actualizar_timestamp();

  DROP TRIGGER IF EXISTS trg_vehiculos_updated_at ON vehiculos;
  CREATE TRIGGER trg_vehiculos_updated_at BEFORE UPDATE ON vehiculos FOR EACH ROW EXECUTE FUNCTION fn_trg_actualizar_timestamp();

  DROP TRIGGER IF EXISTS trg_preferencias_updated_at ON preferencias_usuario;
  CREATE TRIGGER trg_preferencias_updated_at BEFORE UPDATE ON preferencias_usuario FOR EACH ROW EXECUTE FUNCTION fn_trg_actualizar_timestamp();

  DROP TRIGGER IF EXISTS trg_solicitudes_updated_at ON solicitudes_contacto;
  CREATE TRIGGER trg_solicitudes_updated_at BEFORE UPDATE ON solicitudes_contacto FOR EACH ROW EXECUTE FUNCTION fn_trg_actualizar_timestamp();

  DROP TRIGGER IF EXISTS trg_reservas_updated_at ON reservas_citas;
  CREATE TRIGGER trg_reservas_updated_at BEFORE UPDATE ON reservas_citas FOR EACH ROW EXECUTE FUNCTION fn_trg_actualizar_timestamp();

  DROP TRIGGER IF EXISTS trg_peritajes_updated_at ON peritajes_tecnicos;
  CREATE TRIGGER trg_peritajes_updated_at BEFORE UPDATE ON peritajes_tecnicos FOR EACH ROW EXECUTE FUNCTION fn_trg_actualizar_timestamp();

  DROP TRIGGER IF EXISTS trg_usuario_crear_preferencias_defecto ON usuarios;
  CREATE TRIGGER trg_usuario_crear_preferencias_defecto AFTER INSERT ON usuarios FOR EACH ROW EXECUTE FUNCTION fn_trg_usuario_preferencias_defecto();

  DROP TRIGGER IF EXISTS trg_limitar_intentos_login ON usuarios;
  CREATE TRIGGER trg_limitar_intentos_login BEFORE UPDATE ON usuarios FOR EACH ROW EXECUTE FUNCTION fn_trg_bloquear_por_intentos_fallidos();

  DROP TRIGGER IF EXISTS trg_vehiculo_regla_cero_km ON vehiculos;
  CREATE TRIGGER trg_vehiculo_regla_cero_km BEFORE INSERT OR UPDATE ON vehiculos FOR EACH ROW EXECUTE FUNCTION fn_trg_vehiculo_regla_cero_km();

  DROP TRIGGER IF EXISTS trg_vehiculo_auditoria_cambios ON vehiculos;
  CREATE TRIGGER trg_vehiculo_auditoria_cambios AFTER INSERT OR UPDATE ON vehiculos FOR EACH ROW EXECUTE FUNCTION fn_trg_auditoria_vehiculos();

  DROP TRIGGER IF EXISTS trg_contacto_autogenerar_codigo ON solicitudes_contacto;
  CREATE TRIGGER trg_contacto_autogenerar_codigo BEFORE INSERT ON solicitudes_contacto FOR EACH ROW EXECUTE FUNCTION fn_trg_contacto_codigo();

  DROP TRIGGER IF EXISTS trg_reserva_actualizar_estado_vehiculo ON reservas_citas;
  CREATE TRIGGER trg_reserva_actualizar_estado_vehiculo AFTER INSERT OR UPDATE ON reservas_citas FOR EACH ROW EXECUTE FUNCTION fn_trg_reserva_sync_vehiculo();

  DROP TRIGGER IF EXISTS trg_peritaje_certificar_vehiculo ON peritajes_tecnicos;
  CREATE TRIGGER trg_peritaje_certificar_vehiculo AFTER INSERT OR UPDATE ON peritajes_tecnicos FOR EACH ROW EXECUTE FUNCTION fn_trg_peritaje_certificar();

  DROP TRIGGER IF EXISTS trg_unico_plazo_defecto ON planes_financiamiento_plazos;
  CREATE TRIGGER trg_unico_plazo_defecto AFTER INSERT OR UPDATE ON planes_financiamiento_plazos FOR EACH ROW EXECUTE FUNCTION fn_trg_unico_plazo_defecto();
END $$;

-- VISTAS PRINCIPALES
CREATE OR REPLACE VIEW vw_catalogo_vehiculos_completo AS
SELECT
  v.id_vehiculo, v.sku, v.vin_chasis, v.titulo, v.titulo_corto, v.etiqueta_categoria_ui,
  m.nombre AS marca, m.slug AS marca_slug, mo.nombre AS modelo, mo.slug AS modelo_slug, mo.apodo_dominicano,
  tc.clave_filtro AS tipo_carroceria_clave, tc.nombre_mostrar AS tipo_carroceria,
  v.anio, v.condicion, v.estado_inventario, v.publicado, v.precio_rd,
  ROUND(v.precio_rd / mon_usd.tasa_respecto_rd, 2) AS precio_usd_referencial,
  CONCAT('RD$ ', TO_CHAR(v.precio_rd, 'FM999,999,999')) AS precio_rd_formateado,
  v.impuestos_incluidos, v.kilometraje_km,
  CASE WHEN v.kilometraje_km = 0 THEN '0 km' ELSE CONCAT(TO_CHAR(v.kilometraje_km, 'FM999,999'), ' km') END AS kilometraje_formateado,
  v.potencia_cv, v.torque_nm, tt.nombre AS transmision, ttr.nombre AS traccion, tco.nombre AS combustible,
  v.capacidad_pasajeros, v.capacidad_carga_kg, v.insignia_texto, v.insignia_color, v.badge_secundario,
  v.descripcion, v.garantia_meses, v.es_destacado_home, v.orden_destacado, v.vistas_totales,
  img.url AS imagen_principal_url, img.texto_alternativo AS imagen_principal_alt,
  p.slug AS provincia_slug, p.nombre AS provincia, p.etiqueta_filtro AS provincia_filtro,
  s.id_sede, s.codigo_sede, s.nombre_comercial AS sede,
  pt.codigo_certificado AS codigo_peritaje, pt.estado AS peritaje_estado, pt.puntos_aprobados
FROM vehiculos v
JOIN modelos mo ON mo.id_modelo = v.modelo_id
JOIN marcas m ON m.id_marca = mo.marca_id
JOIN tipos_carroceria tc ON tc.id_tipo = v.tipo_carroceria_id
JOIN sedes_ateliers s ON s.id_sede = v.sede_id
JOIN provincias p ON p.id_provincia = s.provincia_id
JOIN tipos_transmision tt ON tt.id_transmision = v.transmision_id
JOIN tipos_traccion ttr ON ttr.id_traccion = v.traccion_id
JOIN tipos_combustible tco ON tco.id_combustible = v.combustible_id
JOIN monedas mon_usd ON mon_usd.codigo = 'USD'
LEFT JOIN vehiculo_imagenes img ON img.vehiculo_id = v.id_vehiculo AND img.es_principal = TRUE
LEFT JOIN LATERAL (
  SELECT p_tec.codigo_certificado, p_tec.estado,
         COUNT(ep.numero_punto) FILTER (WHERE ep.resultado = 'APROBADO')::SMALLINT AS puntos_aprobados
  FROM peritajes_tecnicos p_tec
  LEFT JOIN peritaje_evaluacion_puntos ep ON ep.peritaje_id = p_tec.id_peritaje
  WHERE p_tec.vehiculo_id = v.id_vehiculo
  GROUP BY p_tec.id_peritaje, p_tec.codigo_certificado, p_tec.estado, p_tec.fecha_inspeccion
  ORDER BY p_tec.fecha_inspeccion DESC
  LIMIT 1
) pt ON TRUE;

CREATE OR REPLACE VIEW vw_vehiculos_nuevos_0km AS
SELECT * FROM vw_catalogo_vehiculos_completo
WHERE condicion = 'Nuevo' AND estado_inventario IN ('DISPONIBLE', 'RESERVADO') AND publicado = TRUE
ORDER BY orden_destacado ASC, precio_rd DESC;

CREATE OR REPLACE VIEW vw_vehiculos_usados_certificados AS
SELECT * FROM vw_catalogo_vehiculos_completo
WHERE condicion = 'Usado' AND estado_inventario IN ('DISPONIBLE', 'RESERVADO') AND publicado = TRUE
ORDER BY orden_destacado ASC, anio DESC;

CREATE OR REPLACE VIEW vw_filtros_disponibles_dominicana AS
SELECT tc.clave_filtro, tc.nombre_mostrar, tc.columna_panel, tc.orden_panel,
       COUNT(v.id_vehiculo) FILTER (WHERE v.estado_inventario = 'DISPONIBLE' AND v.publicado = TRUE) AS unidades_disponibles,
       MIN(v.precio_rd) FILTER (WHERE v.estado_inventario = 'DISPONIBLE' AND v.publicado = TRUE) AS precio_min_rd,
       MAX(v.precio_rd) FILTER (WHERE v.estado_inventario = 'DISPONIBLE' AND v.publicado = TRUE) AS precio_max_rd
FROM tipos_carroceria tc
LEFT JOIN vehiculos v ON v.tipo_carroceria_id = tc.id_tipo
WHERE tc.activo = TRUE
GROUP BY tc.id_tipo, tc.clave_filtro, tc.nombre_mostrar, tc.columna_panel, tc.orden_panel
ORDER BY tc.columna_panel, tc.orden_panel;

CREATE OR REPLACE VIEW vw_resumen_financiamiento_vehiculos AS
SELECT v.id_vehiculo, v.sku, v.titulo, v.precio_rd,
       ROUND(v.precio_rd * (pf.inicial_defecto_pct / 100.0), 2) AS inicial_sugerido_rd,
       ROUND(v.precio_rd * (1 - pf.inicial_defecto_pct / 100.0), 2) AS monto_financiar_rd,
       COALESCE(pp.tasa_anual_especifica, pf.tasa_anual_defecto) AS tasa_anual_aplicada,
       pp.plazo_meses AS plazo_defecto_meses,
       ROUND(
         CASE WHEN COALESCE(pp.tasa_anual_especifica, pf.tasa_anual_defecto) = 0
              THEN (v.precio_rd * (1 - pf.inicial_defecto_pct / 100.0)) / pp.plazo_meses
              ELSE ((v.precio_rd * (1 - pf.inicial_defecto_pct / 100.0)) *
                   ((COALESCE(pp.tasa_anual_especifica, pf.tasa_anual_defecto) / 100.0) / 12.0) *
                   POWER(1 + ((COALESCE(pp.tasa_anual_especifica, pf.tasa_anual_defecto) / 100.0) / 12.0), pp.plazo_meses)) /
                   NULLIF(POWER(1 + ((COALESCE(pp.tasa_anual_especifica, pf.tasa_anual_defecto) / 100.0) / 12.0), pp.plazo_meses) - 1, 0)
         END, 0
       ) AS cuota_mensual_estimada_rd
FROM vehiculos v
JOIN parametros_financiamiento pf ON pf.activo = TRUE
JOIN planes_financiamiento_plazos pp ON pp.config_id = pf.id_config AND pp.es_defecto = TRUE AND pp.activo = TRUE
WHERE v.estado_inventario = 'DISPONIBLE';

CREATE OR REPLACE VIEW vw_bandeja_solicitudes_contacto AS
SELECT sc.id_solicitud, sc.codigo_seguimiento, sc.estado, sc.tipo_solicitud,
       u.nombre_completo AS cliente_nombre, u.telefono_whatsapp AS cliente_telefono, u.correo_electronico AS cliente_correo,
       COALESCE(v.titulo, sc.vehiculo_interes_ref, 'Encargo Especial') AS vehiculo_solicitado,
       v.sku AS vehiculo_sku, s.nombre_comercial AS sede_preferida,
       asesor.nombre_completo AS asesor_asignado, sc.comentarios, sc.created_at, sc.respondido_en
FROM solicitudes_contacto sc
JOIN usuarios u ON u.id_usuario = sc.usuario_id
JOIN sedes_ateliers s ON s.id_sede = sc.sede_preferida_id
LEFT JOIN vehiculos v ON v.id_vehiculo = sc.vehiculo_id
LEFT JOIN usuarios asesor ON asesor.id_usuario = sc.asesor_asignado_id
ORDER BY sc.created_at DESC;

CREATE OR REPLACE VIEW vw_agenda_citas_reservas AS
SELECT rc.id_reserva, rc.codigo_reserva, rc.tipo_cita, rc.estado, rc.fecha_hora_cita,
       u.nombre_completo AS cliente_nombre, u.telefono_whatsapp AS cliente_telefono, u.correo_electronico AS cliente_correo,
       v.sku, v.titulo AS vehiculo, v.precio_rd, s.nombre_comercial AS sede,
       rc.requiere_plataforma, pe.nombre AS provincia_entrega, rc.direccion_entrega, rc.monto_separacion_rd
FROM reservas_citas rc
JOIN usuarios u ON u.id_usuario = rc.usuario_id
JOIN vehiculos v ON v.id_vehiculo = rc.vehiculo_id
JOIN sedes_ateliers s ON s.id_sede = rc.sede_id
LEFT JOIN provincias pe ON pe.id_provincia = rc.provincia_entrega_id
ORDER BY rc.fecha_hora_cita ASC;

CREATE OR REPLACE VIEW vw_sesiones_activas_usuarios AS
SELECT se.id_sesion, u.id_usuario, u.nombre_completo, u.correo_electronico, u.correo_verificado,
       r.codigo AS rol_codigo, r.nombre AS rol_nombre, pu.tema_visual, pu.moneda_preferida,
       se.ip_origen, se.created_at AS inicio_sesion, se.expira_en
FROM sesiones_usuario se
JOIN usuarios u ON u.id_usuario = se.usuario_id
JOIN roles r ON r.id_rol = u.rol_id
LEFT JOIN preferencias_usuario pu ON pu.usuario_id = u.id_usuario
WHERE se.revocada = FALSE AND se.expira_en > NOW();

-- PROCEDIMIENTOS Y FUNCIONES
CREATE OR REPLACE PROCEDURE sp_registrar_usuario(
  IN  p_nombre_completo     VARCHAR(150),
  IN  p_correo              VARCHAR(180),
  IN  p_telefono            VARCHAR(40),
  IN  p_password_plano      TEXT,
  IN  p_cedula_rnc          VARCHAR(20) DEFAULT NULL,
  IN  p_tema_inicial        enum_tema_visual DEFAULT 'dark',
  OUT p_usuario_id          UUID,
  OUT p_token_verificacion  TEXT
)
LANGUAGE plpgsql AS $$
DECLARE
  v_rol_cliente SMALLINT;
  v_existing RECORD;
BEGIN
  IF LENGTH(COALESCE(p_password_plano, '')) < 8 OR octet_length(p_password_plano) > 72 THEN
    RAISE EXCEPTION 'La contraseña debe tener entre 8 y 72 bytes.';
  END IF;
  SELECT id_rol INTO v_rol_cliente FROM roles WHERE codigo = 'CLIENTE_VIP';
  IF v_rol_cliente IS NULL THEN RAISE EXCEPTION 'Rol CLIENTE_VIP no configurado'; END IF;

  SELECT * INTO v_existing FROM usuarios WHERE LOWER(correo_electronico) = LOWER(TRIM(p_correo));
  IF v_existing.id_usuario IS NOT NULL THEN
    IF v_existing.contacto_crm = TRUE AND v_existing.activo = FALSE THEN
      UPDATE usuarios SET
        nombre_completo = INITCAP(TRIM(p_nombre_completo)),
        telefono_whatsapp = TRIM(p_telefono),
        cedula_rnc = COALESCE(NULLIF(TRIM(p_cedula_rnc), ''), cedula_rnc),
        password_hash = crypt(p_password_plano, gen_salt('bf', 12)),
        contacto_crm = FALSE,
        activo = TRUE,
        correo_verificado = FALSE
      WHERE id_usuario = v_existing.id_usuario
      RETURNING id_usuario INTO p_usuario_id;
    ELSE
      RAISE EXCEPTION 'El correo % ya está registrado', p_correo;
    END IF;
  ELSE
    INSERT INTO usuarios (rol_id, nombre_completo, correo_electronico, telefono_whatsapp, cedula_rnc, password_hash, correo_verificado, contacto_crm, activo)
    VALUES (v_rol_cliente, INITCAP(TRIM(p_nombre_completo)), LOWER(TRIM(p_correo)), TRIM(p_telefono), NULLIF(TRIM(p_cedula_rnc), ''), crypt(p_password_plano, gen_salt('bf', 12)), FALSE, FALSE, TRUE)
    RETURNING id_usuario INTO p_usuario_id;
  END IF;

  UPDATE preferencias_usuario SET tema_visual = p_tema_inicial WHERE usuario_id = p_usuario_id;
  p_token_verificacion := encode(gen_random_bytes(32), 'hex');
  INSERT INTO tokens_verificacion_correo (usuario_id, token_hash, expira_en)
  VALUES (p_usuario_id, encode(digest(p_token_verificacion, 'sha256'), 'hex'), NOW() + INTERVAL '24 hours');
  INSERT INTO historial_accesos_auth (usuario_id, identificador_usado, tipo_evento, exitoso, detalle)
  VALUES (p_usuario_id, LOWER(TRIM(p_correo)), 'REGISTRO', TRUE, 'Cuenta registrada; verificación emitida');
END;
$$;

CREATE OR REPLACE PROCEDURE sp_verificar_correo(IN p_token_plano TEXT)
LANGUAGE plpgsql AS $$
DECLARE v_token RECORD;
BEGIN
  SELECT * INTO v_token FROM tokens_verificacion_correo
  WHERE token_hash = encode(digest(p_token_plano, 'sha256'), 'hex') AND usado_en IS NULL AND expira_en > NOW()
  FOR UPDATE;
  IF v_token.id_token IS NULL THEN RAISE EXCEPTION 'Token de verificación inválido o expirado'; END IF;
  UPDATE tokens_verificacion_correo SET usado_en = NOW() WHERE id_token = v_token.id_token;
  UPDATE usuarios SET correo_verificado = TRUE WHERE id_usuario = v_token.usuario_id;
  INSERT INTO historial_accesos_auth (usuario_id, identificador_usado, tipo_evento, exitoso, detalle)
  VALUES (v_token.usuario_id, v_token.usuario_id::TEXT, 'VERIFICACION_CORREO', TRUE, 'Correo verificado correctamente');
END;
$$;

CREATE OR REPLACE PROCEDURE sp_iniciar_sesion(
  IN p_correo VARCHAR(180), IN p_password_plano TEXT, IN p_ip_origen INET DEFAULT NULL, IN p_user_agent TEXT DEFAULT NULL,
  OUT p_sesion_id UUID, OUT p_usuario_id UUID, OUT p_access_token TEXT, OUT p_refresh_token TEXT,
  OUT p_nombre_completo VARCHAR(150), OUT p_rol_codigo VARCHAR(40)
)
LANGUAGE plpgsql AS $$
DECLARE v_user RECORD;
BEGIN
  SELECT u.*, r.codigo AS rol_cod INTO v_user FROM usuarios u JOIN roles r ON r.id_rol = u.rol_id
  WHERE LOWER(u.correo_electronico) = LOWER(TRIM(p_correo));
  IF v_user.id_usuario IS NULL THEN
    INSERT INTO historial_accesos_auth (identificador_usado, tipo_evento, exitoso, ip_origen, user_agent, detalle)
    VALUES (LOWER(TRIM(p_correo)), 'LOGIN_FALLIDO', FALSE, p_ip_origen, p_user_agent, 'Credenciales inválidas');
    RAISE EXCEPTION 'Credenciales inválidas';
  END IF;
  IF NOT v_user.activo THEN RAISE EXCEPTION 'Cuenta inactiva'; END IF;
  IF v_user.bloqueado_hasta IS NOT NULL AND v_user.bloqueado_hasta > NOW() THEN RAISE EXCEPTION 'Cuenta bloqueada temporalmente'; END IF;
  IF v_user.password_hash <> crypt(p_password_plano, v_user.password_hash) THEN
    UPDATE usuarios SET intentos_fallidos = intentos_fallidos + 1 WHERE id_usuario = v_user.id_usuario;
    INSERT INTO historial_accesos_auth (usuario_id, identificador_usado, tipo_evento, exitoso, ip_origen, user_agent, detalle)
    VALUES (v_user.id_usuario, v_user.correo_electronico, 'LOGIN_FALLIDO', FALSE, p_ip_origen, p_user_agent, 'Contraseña incorrecta');
    RAISE EXCEPTION 'Credenciales inválidas';
  END IF;
  UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL, ultimo_acceso_en = NOW() WHERE id_usuario = v_user.id_usuario;
  p_access_token := encode(gen_random_bytes(32), 'hex');
  p_refresh_token := encode(gen_random_bytes(48), 'hex');
  INSERT INTO sesiones_usuario (usuario_id, access_token_hash, refresh_token_hash, ip_origen, user_agent, expira_en)
  VALUES (v_user.id_usuario, encode(digest(p_access_token, 'sha256'), 'hex'), encode(digest(p_refresh_token, 'sha256'), 'hex'), p_ip_origen, p_user_agent, NOW() + INTERVAL '12 hours')
  RETURNING id_sesion INTO p_sesion_id;
  p_usuario_id := v_user.id_usuario; p_nombre_completo := v_user.nombre_completo; p_rol_codigo := v_user.rol_cod;
  INSERT INTO historial_accesos_auth (usuario_id, identificador_usado, tipo_evento, exitoso, ip_origen, user_agent, detalle)
  VALUES (v_user.id_usuario, v_user.correo_electronico, 'LOGIN_EXITOSO', TRUE, p_ip_origen, p_user_agent, 'Sesión iniciada');
END;
$$;

CREATE OR REPLACE PROCEDURE sp_restablecer_password(IN p_token_reset TEXT, IN p_nuevo_password TEXT)
LANGUAGE plpgsql AS $$
DECLARE v_tok RECORD;
BEGIN
  IF LENGTH(COALESCE(p_nuevo_password, '')) < 8 OR octet_length(p_nuevo_password) > 72 THEN
    RAISE EXCEPTION 'La nueva contraseña debe tener entre 8 y 72 bytes';
  END IF;
  SELECT * INTO v_tok FROM tokens_recuperacion_password
  WHERE token_hash = encode(digest(p_token_reset, 'sha256'), 'hex') AND usado_en IS NULL AND expira_en > NOW() FOR UPDATE;
  IF v_tok.id_token IS NULL THEN RAISE EXCEPTION 'Token inválido o expirado'; END IF;
  UPDATE tokens_recuperacion_password SET usado_en = NOW() WHERE id_token = v_tok.id_token;
  UPDATE usuarios SET password_hash = crypt(p_nuevo_password, gen_salt('bf', 12)), intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id_usuario = v_tok.usuario_id;
  UPDATE sesiones_usuario SET revocada = TRUE, revocada_en = NOW() WHERE usuario_id = v_tok.usuario_id AND revocada = FALSE;
  INSERT INTO historial_accesos_auth (usuario_id, identificador_usado, tipo_evento, exitoso, detalle)
  VALUES (v_tok.usuario_id, v_tok.usuario_id::TEXT, 'CAMBIO_PASSWORD', TRUE, 'Contraseña restablecida y sesiones revocadas');
END;
$$;

CREATE OR REPLACE PROCEDURE sp_cerrar_sesion(IN p_access_token TEXT)
LANGUAGE plpgsql AS $$
DECLARE v_uid UUID;
BEGIN
  UPDATE sesiones_usuario SET revocada = TRUE, revocada_en = NOW()
  WHERE access_token_hash = encode(digest(p_access_token, 'sha256'), 'hex') AND revocada = FALSE RETURNING usuario_id INTO v_uid;
  IF v_uid IS NOT NULL THEN
    INSERT INTO historial_accesos_auth (usuario_id, identificador_usado, tipo_evento, exitoso, detalle)
    VALUES (v_uid, v_uid::TEXT, 'LOGOUT', TRUE, 'Cierre de sesión');
  END IF;
END;
$$;

CREATE OR REPLACE PROCEDURE sp_actualizar_preferencia_tema(IN p_usuario_id UUID, IN p_tema enum_tema_visual, IN p_moneda enum_codigo_moneda DEFAULT NULL)
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE preferencias_usuario SET tema_visual = p_tema, moneda_preferida = COALESCE(p_moneda, moneda_preferida) WHERE usuario_id = p_usuario_id;
END;
$$;

CREATE OR REPLACE PROCEDURE sp_crear_solicitud_contacto(
  IN p_usuario_id UUID, IN p_sede_id INT, IN p_vehiculo_id UUID DEFAULT NULL,
  IN p_tipo enum_tipo_solicitud DEFAULT 'INFORMACION', IN p_comentarios TEXT DEFAULT NULL,
  OUT p_solicitud_id UUID
)
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO solicitudes_contacto (codigo_seguimiento, usuario_id, vehiculo_id, sede_preferida_id, tipo_solicitud, comentarios)
  VALUES ('', p_usuario_id, p_vehiculo_id, p_sede_id, p_tipo, p_comentarios)
  RETURNING id_solicitud INTO p_solicitud_id;
END;
$$;

CREATE OR REPLACE PROCEDURE sp_reservar_vehiculo_cita(
  IN p_usuario_id UUID, IN p_vehiculo_id UUID, IN p_sede_id INT, IN p_tipo_cita enum_tipo_cita,
  IN p_fecha_hora TIMESTAMPTZ, IN p_monto_separacion NUMERIC DEFAULT 0, OUT p_reserva_id UUID
)
LANGUAGE plpgsql AS $$
DECLARE v_code VARCHAR(30);
BEGIN
  v_code := CONCAT('CIT-', TO_CHAR(NOW(), 'YYYY'), '-', SUBSTRING(REPLACE(gen_random_uuid()::TEXT, '-', ''), 1, 6));
  INSERT INTO reservas_citas (codigo_reserva, usuario_id, vehiculo_id, sede_id, tipo_cita, fecha_hora_cita, monto_separacion_rd, estado)
  VALUES (v_code, p_usuario_id, p_vehiculo_id, p_sede_id, p_tipo_cita, p_fecha_hora, COALESCE(p_monto_separacion, 0), 'SOLICITADA')
  RETURNING id_reserva INTO p_reserva_id;
END;
$$;

CREATE OR REPLACE FUNCTION fn_buscar_vehiculos_filtros(
  p_condicion VARCHAR DEFAULT 'all', p_marca_slug VARCHAR DEFAULT 'all', p_modelo_slug VARCHAR DEFAULT 'all',
  p_anio_desde INT DEFAULT NULL, p_anio_hasta INT DEFAULT NULL, p_moneda enum_codigo_moneda DEFAULT 'RD',
  p_precio_min NUMERIC DEFAULT NULL, p_precio_max NUMERIC DEFAULT NULL, p_provincia_slug VARCHAR DEFAULT 'all',
  p_tipo_carroceria VARCHAR DEFAULT 'all', p_codigo_sku VARCHAR DEFAULT NULL, p_texto_busqueda VARCHAR DEFAULT NULL
)
RETURNS SETOF vw_catalogo_vehiculos_completo LANGUAGE plpgsql AS $$
BEGIN
  RETURN QUERY
  SELECT v.* FROM vw_catalogo_vehiculos_completo v
  WHERE v.publicado = TRUE AND v.estado_inventario IN ('DISPONIBLE', 'RESERVADO')
    AND (LOWER(COALESCE(p_condicion, 'all')) = 'all' OR LOWER(v.condicion::TEXT) = LOWER(p_condicion))
    AND (LOWER(COALESCE(p_marca_slug, 'all')) = 'all' OR LOWER(v.marca_slug) = LOWER(p_marca_slug))
    AND (LOWER(COALESCE(p_modelo_slug, 'all')) = 'all' OR LOWER(v.modelo_slug) = LOWER(p_modelo_slug))
    AND (p_anio_desde IS NULL OR v.anio >= p_anio_desde)
    AND (p_anio_hasta IS NULL OR v.anio <= p_anio_hasta)
    AND (p_precio_min IS NULL OR (CASE WHEN p_moneda = 'USD' THEN v.precio_usd_referencial ELSE v.precio_rd END) >= p_precio_min)
    AND (p_precio_max IS NULL OR (CASE WHEN p_moneda = 'USD' THEN v.precio_usd_referencial ELSE v.precio_rd END) <= p_precio_max)
    AND (LOWER(COALESCE(p_provincia_slug, 'all')) = 'all' OR LOWER(v.provincia_slug) = LOWER(p_provincia_slug) OR LOWER(v.codigo_sede) = LOWER(p_provincia_slug))
    AND (LOWER(COALESCE(p_tipo_carroceria, 'all')) = 'all' OR LOWER(v.tipo_carroceria_clave) = LOWER(p_tipo_carroceria))
    AND (COALESCE(TRIM(p_codigo_sku), '') = '' OR LOWER(v.sku) LIKE '%' || LOWER(TRIM(p_codigo_sku)) || '%')
    AND (COALESCE(TRIM(p_texto_busqueda), '') = '' OR unaccent(LOWER(v.titulo)) LIKE '%' || unaccent(LOWER(TRIM(p_texto_busqueda))) || '%')
  ORDER BY v.es_destacado_home DESC, v.orden_destacado ASC, v.anio DESC;
END;
$$;

CREATE OR REPLACE FUNCTION fn_calcular_cuota_financiamiento(
  p_vehiculo_id UUID, p_entrada_inicial_rd NUMERIC DEFAULT NULL, p_plazo_meses SMALLINT DEFAULT 48,
  p_usuario_id UUID DEFAULT NULL, p_guardar_simulacion BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
  precio_rd NUMERIC(14,2), entrada_inicial_rd NUMERIC(14,2), porcentaje_inicial NUMERIC(5,2),
  monto_financiar_rd NUMERIC(14,2), plazo_meses SMALLINT, tasa_anual_aplicada NUMERIC(5,2), cuota_mensual_rd NUMERIC(14,2)
)
LANGUAGE plpgsql AS $$
DECLARE
  v_precio NUMERIC(14,2); v_config RECORD; v_plan RECORD; v_tasa NUMERIC(5,2);
  v_inicial NUMERIC(14,2); v_pct NUMERIC(5,2); v_financiar NUMERIC(14,2); v_cuota NUMERIC(14,2);
BEGIN
  SELECT v.precio_rd INTO v_precio FROM vehiculos v WHERE v.id_vehiculo = p_vehiculo_id;
  IF v_precio IS NULL THEN RAISE EXCEPTION 'Debes seleccionar un vehículo del inventario'; END IF;
  SELECT * INTO v_config FROM parametros_financiamiento WHERE activo = TRUE LIMIT 1;
  SELECT * INTO v_plan FROM planes_financiamiento_plazos WHERE config_id = v_config.id_config AND plazo_meses = p_plazo_meses AND activo = TRUE LIMIT 1;
  IF v_plan.id_plazo IS NULL THEN RAISE EXCEPTION 'Plazo de financiamiento no disponible'; END IF;
  v_tasa := COALESCE(v_plan.tasa_anual_especifica, v_config.tasa_anual_defecto);
  v_inicial := LEAST(v_precio, GREATEST(0, COALESCE(p_entrada_inicial_rd, ROUND(v_precio * (v_config.inicial_defecto_pct / 100.0), 2))));
  v_pct := ROUND((v_inicial / v_precio) * 100.0, 2);
  v_financiar := GREATEST(0, v_precio - v_inicial);
  IF v_financiar = 0 THEN v_cuota := 0;
  ELSIF v_tasa = 0 THEN v_cuota := ROUND(v_financiar / p_plazo_meses, 2);
  ELSE
    v_cuota := ROUND((v_financiar * ((v_tasa / 100.0) / 12.0) * POWER(1 + ((v_tasa / 100.0) / 12.0), p_plazo_meses)) / NULLIF(POWER(1 + ((v_tasa / 100.0) / 12.0), p_plazo_meses) - 1, 0), 2);
  END IF;
  IF p_guardar_simulacion = TRUE THEN
    INSERT INTO simulaciones_financiamiento (vehiculo_id, usuario_id, plazo_id, precio_snapshot_rd, entrada_inicial_rd, tasa_anual_aplicada, cuota_mensual_calc_rd)
    VALUES (p_vehiculo_id, p_usuario_id, v_plan.id_plazo, v_precio, v_inicial, v_tasa, v_cuota);
  END IF;
  RETURN QUERY SELECT v_precio, v_inicial, v_pct, v_financiar, p_plazo_meses, v_tasa, v_cuota;
END;
$$;
