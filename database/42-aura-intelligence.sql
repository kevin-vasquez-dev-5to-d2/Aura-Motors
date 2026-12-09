CREATE VIEW aura_demanda_eventos(clave,tipo,fecha,vehiculo_id,modelo_id,sede_id) AS
  SELECT s.id_solicitud,CASE WHEN s.tipo_solicitud::text='COTIZACION' THEN 'Cotización solicitada' ELSE 'Consulta' END,
    s.created_at,s.vehiculo_id,v.modelo_id,coalesce(s.sede_preferida_id,v.sede_id)
  FROM solicitudes_contacto s LEFT JOIN vehiculos v ON v.id_vehiculo=s.vehiculo_id
  WHERE s.estado<>'CANCELADA' AND NOT EXISTS(SELECT 1 FROM studio_configuraciones c WHERE c.solicitud_id=s.id_solicitud)
  UNION ALL SELECT r.id_reserva,'Reserva',r.created_at,r.vehiculo_id,v.modelo_id,r.sede_id
  FROM reservas_citas r JOIN vehiculos v ON v.id_vehiculo=r.vehiculo_id
  WHERE r.tipo_cita='RESERVA_COMPRA' AND r.estado<>'CANCELADA'
  UNION ALL SELECT c.id,'Configuración enviada',c.actualizado_en,c.vehiculo_id,v.modelo_id,v.sede_id
  FROM studio_configuraciones c JOIN vehiculos v ON v.id_vehiculo=c.vehiculo_id WHERE c.solicitud_id IS NOT NULL
  UNION ALL SELECT l.id,'Lista de espera',l.creada_en,l.vehiculo_localizado,l.modelo_id,l.sede_id
  FROM lista_espera_vehiculos l WHERE l.estado<>'Cancelada';

CREATE VIEW aura_conversion_citas AS
  SELECT r.id_reserva id,r.usuario_id cliente_id,r.asesor_id,r.sede_id,r.vehiculo_id,r.fecha_hora_cita fecha,r.updated_at completada,
    r.tipo_cita tipo,r.codigo_reserva codigo,r.estado,
    EXISTS(SELECT 1 FROM ventas v WHERE v.usuario_id=r.usuario_id AND v.vehiculo_id=r.vehiculo_id
      AND v.vendido_en BETWEEN r.updated_at AND r.updated_at+interval '60 days'
      AND NOT EXISTS(SELECT 1 FROM rewards_sale_reversals x WHERE x.sale_id=v.id_venta)) convertida
  FROM reservas_citas r WHERE r.tipo_cita<>'RESERVA_COMPRA' AND r.estado='COMPLETADA';
