import {pool} from '../db.js';

export async function sendDueReminders() {
  await pool.query(`WITH due AS (
    UPDATE notas_cliente_crm n SET aviso_en=now()
    FROM perfiles_crm p
    WHERE n.usuario_id=p.usuario_id AND coalesce(n.responsable_id,n.autor_id)=p.asesor_id
      AND n.aviso_en IS NULL AND n.completado_en IS NULL AND n.vencimiento<=now()
    RETURNING n.id,n.usuario_id,n.autor_id
  ) SELECT count(*) FROM due`);
  await pool.query(`WITH pending AS (
    SELECT usuario_id cliente, asesor_id asesor,
      CASE WHEN tipo_cita='RESERVA_COMPRA' THEN 'Vence la reserva ' ELSE 'Próxima cita ' END||codigo_reserva mensaje,
      'reserva:'||id_reserva||':'||coalesce(expira_en,fecha_hora_cita)::text AS origen,
      CASE WHEN tipo_cita='RESERVA_COMPRA' THEN expira_en ELSE fecha_hora_cita END fecha
    FROM reservas_citas WHERE estado IN('SOLICITADA','CONFIRMADA')
    UNION ALL SELECT cliente_id,asesor_id,'Vence la cotización COT-'||numero,'cotizacion:'||id,vence_en
      FROM cotizaciones WHERE estado IN('Emitida','Enviada','Aceptada')
    UNION ALL SELECT s.usuario_id,s.asesor_id,'Entrega programada · '||s.codigo,'entrega:'||e.id,e.cita
      FROM ventas s JOIN LATERAL (SELECT id,etapa,cita FROM seguimiento_entregas WHERE venta_id=s.id_venta ORDER BY id DESC LIMIT 1) e ON e.etapa='Entrega programada'
    UNION ALL SELECT t.cliente_id,t.asesor_id,'Inspección de tasación programada','tasacion:'||t.id||':'||t.inspeccion_en::text,t.inspeccion_en
      FROM tasaciones t WHERE t.estado='Inspección programada'
    UNION ALL SELECT NULL,t.asesor_id,'Tasación pendiente de revisión','tasacion-pendiente:'||t.id,now()+interval '1 hour'
      FROM tasaciones t WHERE t.estado='Pendiente' AND t.creado_en<=now()-interval '1 day'
    UNION ALL SELECT s.usuario_id,s.asesor_id,'Próximo servicio posventa','servicio:'||p.id||':'||p.cita::text,p.cita
      FROM servicios_posventa p JOIN ventas s ON s.id_venta=p.venta_id WHERE p.estado='Programado'
  ), recipients AS (
    SELECT DISTINCT recipient.id,p.mensaje,'recordatorio:'||p.origen origen
    FROM pending p CROSS JOIN LATERAL (VALUES(p.cliente),(p.asesor)) recipient(id)
    JOIN usuarios u ON u.id_usuario=recipient.id AND u.activo
    WHERE p.fecha>now() AND p.fecha<=now()+interval '1 day'
  )
  INSERT INTO avisos_cliente(cliente_id,mensaje,origen_comercial)
  SELECT id,mensaje,origen FROM recipients ON CONFLICT DO NOTHING`);
}
