CREATE TABLE aura_automatizaciones (
  clave text PRIMARY KEY,
  titulo text NOT NULL,
  activa boolean NOT NULL DEFAULT true,
  plazo_horas smallint NOT NULL CHECK (plazo_horas BETWEEN 1 AND 8760),
  escalado_horas smallint CHECK (escalado_horas>=plazo_horas AND escalado_horas<=8760),
  proxima_en timestamptz NOT NULL DEFAULT now(),
  fallos_consecutivos smallint NOT NULL DEFAULT 0 CHECK (fallos_consecutivos BETWEEN 0 AND 3)
);
INSERT INTO aura_automatizaciones(clave,titulo,plazo_horas,escalado_horas) VALUES
  ('quote_due','Cotizaciones próximas a vencer',48,NULL),('quote_expired','Cotizaciones vencidas',24,NULL),
  ('followup','Oportunidades sin seguimiento',120,240),('inventory','Inventario con baja rotación',2160,NULL),
  ('reservation_due','Reservas próximas a vencer',24,NULL),('waitlist','Coincidencias en lista de espera',24,NULL),
  ('priority','Clientes de alta prioridad',48,NULL),('aftersales','Seguimiento de posventa programado',24,NULL);
CREATE TABLE aura_automatizacion_ejecuciones (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  regla text NOT NULL REFERENCES aura_automatizaciones(clave),
  iniciada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  terminada_en timestamptz,
  estado text NOT NULL CHECK (estado IN ('En curso','Completada','Error')),
  afectados integer NOT NULL DEFAULT 0,
  avisos integer NOT NULL DEFAULT 0,
  tareas integer NOT NULL DEFAULT 0,
  error_codigo varchar(20),
  solicitante_id uuid REFERENCES usuarios(id_usuario)
);
CREATE INDEX aura_automatizacion_ejecuciones_regla_idx ON aura_automatizacion_ejecuciones(regla,id DESC);
CREATE TABLE aura_automatizacion_efectos (
  regla text NOT NULL REFERENCES aura_automatizaciones(clave),
  evento text NOT NULL,
  ejecucion_id bigint NOT NULL REFERENCES aura_automatizacion_ejecuciones(id),
  PRIMARY KEY(regla,evento)
);

ALTER TABLE cotizaciones DROP CONSTRAINT cotizaciones_estado_check,
  ADD CONSTRAINT cotizaciones_estado_check CHECK (estado IN
    ('Borrador','Emitida','Enviada','Aceptada','Rechazada','Convertida','Cancelada','Vencida')) NOT VALID;
ALTER TABLE cotizaciones VALIDATE CONSTRAINT cotizaciones_estado_check;
