ALTER TYPE enum_tipo_solicitud ADD VALUE IF NOT EXISTS 'COTIZACION';

CREATE TABLE lead_scoring_reglas (
  clave text PRIMARY KEY,
  nombre text NOT NULL,
  puntos smallint NOT NULL CHECK (puntos BETWEEN 0 AND 100),
  vigencia_dias smallint NOT NULL CHECK (vigencia_dias BETWEEN 1 AND 365),
  activa boolean NOT NULL DEFAULT true
);
INSERT INTO lead_scoring_reglas(clave,nombre,puntos,vigencia_dias) VALUES
  ('informacion','Solicitud de información',10,60),('favorito','Vehículo guardado',5,30),
  ('studio','Configuración de Aura Studio enviada',10,60),('financiamiento','Solicitud de financiamiento',15,90),
  ('cita','Cita comercial completada',15,90),('prueba','Prueba de manejo completada',20,90),
  ('tradein','Solicitud de Trade-In',15,90),('cotizacion','Solicitud de cotización',25,90),
  ('aceptacion','Cotización aceptada',30,90),('reserva','Reserva activa',25,30);

CREATE TABLE lead_scoring_politica (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  frio_hasta smallint NOT NULL DEFAULT 25,
  interesado_hasta smallint NOT NULL DEFAULT 50,
  potencial_hasta smallint NOT NULL DEFAULT 75,
  inactividad_dias smallint NOT NULL DEFAULT 60 CHECK (inactividad_dias BETWEEN 1 AND 365),
  penalizacion_inactividad smallint NOT NULL DEFAULT 15 CHECK (penalizacion_inactividad BETWEEN 0 AND 100),
  penalizacion_cancelacion smallint NOT NULL DEFAULT 10 CHECK (penalizacion_cancelacion BETWEEN 0 AND 100),
  CHECK (0<=frio_hasta AND frio_hasta<interesado_hasta AND interesado_hasta<potencial_hasta AND potencial_hasta<100)
);
INSERT INTO lead_scoring_politica DEFAULT VALUES;

CREATE VIEW lead_scoring_eventos(cliente_id,asesor_id,clave,origen,fecha) AS
  SELECT s.usuario_id,s.asesor_asignado_id,CASE WHEN s.tipo_solicitud::text='COTIZACION' THEN 'cotizacion' ELSE 'informacion' END,
    s.id_solicitud::text,s.created_at FROM solicitudes_contacto s
    WHERE s.tipo_solicitud::text IN ('INFORMACION','COTIZACION') AND s.estado<>'CANCELADA'
  UNION ALL SELECT f.cliente_id,NULL,'favorito',f.vehiculo_id::text,f.creado_en FROM favoritos_cliente f
  UNION ALL SELECT c.cliente_id,NULL,'studio',c.id::text,c.actualizado_en FROM studio_configuraciones c WHERE c.solicitud_id IS NOT NULL
  UNION ALL SELECT f.usuario_id,f.asesor_id,'financiamiento',f.id_simulacion::text,f.created_at FROM simulaciones_financiamiento f
    WHERE f.usuario_id IS NOT NULL AND f.estado_gestion IN ('En Evaluación Bancaria','Aprobado por Banco')
  UNION ALL SELECT s.usuario_id,s.asesor_asignado_id,'financiamiento',s.id_solicitud::text,s.created_at
    FROM solicitudes_contacto s WHERE s.tipo_solicitud::text='FINANCIAMIENTO' AND s.estado<>'CANCELADA'
  UNION ALL SELECT r.usuario_id,r.asesor_id,'cita',r.id_reserva::text,r.updated_at FROM reservas_citas r
    WHERE r.tipo_cita IN ('VISITA_PRIVADA','SEGUIMIENTO','INSPECCION_TECNICA') AND r.estado='COMPLETADA'
  UNION ALL SELECT p.cliente_id,p.asesor_id,'prueba',p.id::text,p.regreso FROM pruebas_manejo p WHERE p.regreso IS NOT NULL
  UNION ALL SELECT t.cliente_id,t.asesor_id,'tradein',t.id::text,t.creado_en FROM tasaciones t WHERE t.estado NOT IN ('Rechazada','Cancelada')
  UNION ALL SELECT q.cliente_id,q.asesor_id,'aceptacion',q.id::text,coalesce(a.fecha,q.emitida_en)
    FROM cotizaciones q LEFT JOIN LATERAL (
      SELECT max(e.created_at) fecha FROM auditoria_eventos e WHERE e.tabla_afectada='cotizaciones' AND e.registro_id=q.id::text
        AND e.datos_nuevos->>'resumen'='Cotización Aceptada'
    ) a ON true WHERE q.estado IN ('Aceptada','Convertida') AND q.emitida_en IS NOT NULL
  UNION ALL SELECT r.usuario_id,r.asesor_id,'reserva',r.id_reserva::text,r.created_at FROM reservas_citas r
    WHERE r.tipo_cita='RESERVA_COMPRA' AND r.estado IN ('SOLICITADA','CONFIRMADA') AND r.expira_en>now()
  UNION ALL SELECT s.usuario_id,s.asesor_asignado_id,'cancelacion',s.id_solicitud::text,s.updated_at FROM solicitudes_contacto s WHERE s.estado='CANCELADA'
  UNION ALL SELECT o.cliente_id,o.asesor_id,'cancelacion',o.id::text,o.actualizada_en FROM oportunidades_comerciales o WHERE o.etapa=9
  UNION ALL SELECT r.usuario_id,r.asesor_id,'cancelacion',r.id_reserva::text,r.updated_at FROM reservas_citas r WHERE r.estado='CANCELADA'
  UNION ALL SELECT q.cliente_id,q.asesor_id,'cancelacion',q.id::text,coalesce(q.rechazada_en,a.fecha,q.vence_en)
    FROM cotizaciones q LEFT JOIN LATERAL (
      SELECT max(e.created_at) fecha FROM auditoria_eventos e WHERE e.tabla_afectada='cotizaciones' AND e.registro_id=q.id::text
        AND e.datos_nuevos->>'resumen'='Cotización Cancelada'
    ) a ON true WHERE q.estado IN ('Cancelada','Rechazada');
