CREATE TABLE asesores_contacto_comercial (
  asesor_id uuid PRIMARY KEY REFERENCES usuarios(id_usuario),
  correo varchar(180),
  telefono varchar(40),
  foto_url varchar(500),
  recibe_reservas boolean NOT NULL DEFAULT true
);

CREATE TABLE historial_asignacion_reservas (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reserva_id uuid NOT NULL REFERENCES reservas_citas(id_reserva),
  anterior_id uuid REFERENCES usuarios(id_usuario),
  asesor_id uuid REFERENCES usuarios(id_usuario),
  actor_id uuid NOT NULL REFERENCES usuarios(id_usuario),
  tipo varchar(20) NOT NULL CHECK (tipo IN ('Automática','Pendiente','Reasignada')),
  motivo varchar(400) NOT NULL CHECK (length(trim(motivo))>0),
  creada_en timestamptz NOT NULL DEFAULT now(),
  CHECK ((tipo='Pendiente')=(asesor_id IS NULL))
);
CREATE INDEX historial_asignacion_reservas_idx ON historial_asignacion_reservas(reserva_id,id DESC);
CREATE INDEX reservas_asesor_compra_activa_idx ON reservas_citas(asesor_id,usuario_id,vehiculo_id,expira_en)
 WHERE tipo_cita='RESERVA_COMPRA' AND estado IN ('SOLICITADA','CONFIRMADA');
CREATE INDEX oportunidades_reserva_asignacion_idx ON oportunidades_comerciales(reserva_id) WHERE reserva_id IS NOT NULL;
ALTER TABLE notificaciones ADD COLUMN destinatario_id uuid REFERENCES usuarios(id_usuario);
CREATE INDEX notificaciones_destinatario_idx ON notificaciones(destinatario_id,created_at DESC) WHERE destinatario_id IS NOT NULL;
