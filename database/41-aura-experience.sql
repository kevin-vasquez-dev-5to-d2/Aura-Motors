ALTER TABLE servicios_posventa ADD COLUMN completado_en timestamptz;
CREATE FUNCTION aura_fecha_servicio_completado() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.estado='Completado' AND (TG_OP='INSERT' OR OLD.estado IS DISTINCT FROM NEW.estado) THEN NEW.completado_en:=now();
  ELSIF NEW.estado<>'Completado' THEN NEW.completado_en:=NULL;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER aura_fecha_servicio_completado BEFORE INSERT OR UPDATE OF estado ON servicios_posventa
  FOR EACH ROW EXECUTE FUNCTION aura_fecha_servicio_completado();

CREATE TABLE aura_encuestas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cita_id uuid UNIQUE REFERENCES reservas_citas(id_reserva),
  prueba_id uuid UNIQUE REFERENCES pruebas_manejo(id),
  entrega_venta_id uuid UNIQUE REFERENCES ventas(id_venta),
  servicio_id uuid UNIQUE REFERENCES servicios_posventa(id),
  creada_en timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(cita_id,prueba_id,entrega_venta_id,servicio_id)=1)
);
CREATE TABLE aura_encuesta_respuestas (
  encuesta_id uuid PRIMARY KEY REFERENCES aura_encuestas(id),
  valoracion smallint NOT NULL CHECK(valoracion BETWEEN 1 AND 5),
  atencion smallint NOT NULL CHECK(atencion BETWEEN 1 AND 5),
  respuesta smallint NOT NULL CHECK(respuesta BETWEEN 1 AND 5),
  claridad smallint NOT NULL CHECK(claridad BETWEEN 1 AND 5),
  asesor smallint NOT NULL CHECK(asesor BETWEEN 1 AND 5),
  servicio smallint NOT NULL CHECK(servicio BETWEEN 1 AND 5),
  nps smallint CHECK(nps BETWEEN 0 AND 10),
  comentario text NOT NULL DEFAULT '' CHECK(length(comentario)<=1500),
  respondida_en timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE aura_reclamaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES usuarios(id_usuario),
  responsable_id uuid REFERENCES usuarios(id_usuario),
  encuesta_id uuid REFERENCES aura_encuestas(id),
  cita_id uuid REFERENCES reservas_citas(id_reserva),
  cotizacion_id uuid REFERENCES cotizaciones(id),
  venta_id uuid REFERENCES ventas(id_venta),
  servicio_id uuid REFERENCES servicios_posventa(id),
  categoria text NOT NULL CHECK(categoria IN ('Atención','Respuesta','Información','Entrega','Posventa','Otro')),
  tipo text NOT NULL CHECK(tipo IN ('Queja','Sugerencia')),
  descripcion text NOT NULL CHECK(length(trim(descripcion)) BETWEEN 10 AND 2000),
  prioridad text NOT NULL DEFAULT 'Normal' CHECK(prioridad IN ('Normal','Alta','Urgente')),
  estado text NOT NULL DEFAULT 'Recibida' CHECK(estado IN ('Recibida','En revisión','En gestión','Resuelta','Cerrada')),
  creada_en timestamptz NOT NULL DEFAULT now(),
  resuelta_en timestamptz,
  CHECK(num_nonnulls(encuesta_id,cita_id,cotizacion_id,venta_id,servicio_id)<=1),
  CHECK((estado IN ('Resuelta','Cerrada'))=(resuelta_en IS NOT NULL))
);
CREATE INDEX aura_reclamaciones_cliente_idx ON aura_reclamaciones(cliente_id,creada_en DESC);
CREATE INDEX aura_reclamaciones_responsable_idx ON aura_reclamaciones(responsable_id,creada_en DESC);
CREATE TABLE aura_reclamacion_historial (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reclamacion_id uuid NOT NULL REFERENCES aura_reclamaciones(id),
  actor_id uuid NOT NULL REFERENCES usuarios(id_usuario),
  responsable_id uuid REFERENCES usuarios(id_usuario),
  estado text NOT NULL CHECK(estado IN ('Recibida','En revisión','En gestión','Resuelta','Cerrada')),
  respuesta text NOT NULL DEFAULT '' CHECK(length(respuesta)<=2000),
  resolucion text NOT NULL DEFAULT '' CHECK(length(resolucion)<=2000),
  creada_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX aura_reclamaciones_historial_idx ON aura_reclamacion_historial(reclamacion_id,id DESC);

CREATE VIEW aura_encuestas_operaciones AS
 SELECT e.id,'Cita' tipo,r.id_reserva operacion_id,r.usuario_id cliente_id,r.asesor_id,r.sede_id,r.codigo_reserva referencia,e.creada_en
 FROM aura_encuestas e JOIN reservas_citas r ON r.id_reserva=e.cita_id
 UNION ALL SELECT e.id,'Prueba de manejo',p.id,p.cliente_id,p.asesor_id,r.sede_id,r.codigo_reserva,e.creada_en
 FROM aura_encuestas e JOIN pruebas_manejo p ON p.id=e.prueba_id JOIN reservas_citas r ON r.id_reserva=p.cita_id
 UNION ALL SELECT e.id,'Entrega',v.id_venta,v.usuario_id,v.asesor_id,v.sede_id,v.codigo,e.creada_en
 FROM aura_encuestas e JOIN ventas v ON v.id_venta=e.entrega_venta_id
 UNION ALL SELECT e.id,'Posventa',s.id,v.usuario_id,v.asesor_id,v.sede_id,v.codigo,e.creada_en
 FROM aura_encuestas e JOIN servicios_posventa s ON s.id=e.servicio_id JOIN ventas v ON v.id_venta=s.venta_id;

INSERT INTO aura_automatizaciones(clave,titulo,plazo_horas) VALUES ('experience','Encuestas de experiencia',1);
