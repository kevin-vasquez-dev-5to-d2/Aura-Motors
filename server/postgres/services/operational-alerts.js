import { pool } from '../db.js';

const day=value=>`(${value} AT TIME ZONE 'America/Santo_Domingo')::date`;

export async function operationalAlerts(){
  const {rows}=await pool.query(`WITH latest_delivery AS (
      SELECT DISTINCT ON (venta_id) id,venta_id,etapa,cita,fecha
      FROM seguimiento_entregas ORDER BY venta_id,fecha DESC,id DESC
    ), pending AS (
      SELECT 'cotizaciones' report,q.id::text record,${day('q.emitida_en')} fecha,q.vence_en due,'warning' level,
        'Cotización próxima a vencer' title,'COT-'||q.numero detail
        FROM cotizaciones q WHERE q.estado IN ('Emitida','Enviada','Aceptada')
          AND q.emitida_en IS NOT NULL AND q.vence_en BETWEEN now() AND now()+interval '3 days'
      UNION ALL
      SELECT 'autorizaciones',q.id::text,${day('q.creada_en')},q.expira_en,'warning',
        CASE WHEN q.expira_en<=now()+interval '3 days' THEN 'Autorización próxima a vencer' ELSE 'Autorización pendiente' END,
        'AUT-'||q.numero||' · '||q.tipo
        FROM autorizaciones_comerciales q WHERE q.estado IN ('Pendiente','En revisión') AND (q.expira_en IS NULL OR q.expira_en>now())
      UNION ALL
      SELECT 'citas',q.id_reserva::text,${day('q.fecha_hora_cita')},q.expira_en,'warning','Reserva próxima a vencer',q.codigo_reserva
        FROM reservas_citas q WHERE q.tipo_cita='RESERVA_COMPRA' AND q.estado IN ('SOLICITADA','CONFIRMADA')
          AND q.expira_en BETWEEN now() AND now()+interval '3 days'
      UNION ALL
      SELECT 'seguimientos',q.id::text,${day('q.created_at')},q.vencimiento,'warning','Seguimiento comercial atrasado',c.nombre_completo
        FROM notas_cliente_crm q JOIN usuarios c ON c.id_usuario=q.usuario_id
        WHERE q.completado_en IS NULL AND q.vencimiento<=now()
      UNION ALL
      SELECT 'financiamientos',f.id_simulacion::text,${day('f.created_at')},f.created_at,'info','Financiamiento pendiente de respuesta',v.titulo
        FROM simulaciones_financiamiento f JOIN vehiculos v ON v.id_vehiculo=f.vehiculo_id WHERE f.estado_gestion='En Evaluación Bancaria'
      UNION ALL
      SELECT 'entregas',d.id::text,${day('d.fecha')},d.cita,'info','Entrega programada',s.codigo
        FROM latest_delivery d JOIN ventas s ON s.id_venta=d.venta_id
        WHERE d.etapa='Entrega programada' AND d.cita>=now()
      UNION ALL
      SELECT 'rotacion',v.id_vehiculo::text,${day('v.created_at')},v.created_at,'neutral','Unidad disponible con baja rotación',v.titulo
        FROM vehiculos v WHERE v.estado_inventario='DISPONIBLE' AND v.created_at<=now()-interval '90 days'
      UNION ALL
      SELECT 'traslados',t.id::text,${day('t.creado')},t.programado::timestamp,'info','Traslado pendiente',v.titulo
        FROM traslados_vehiculos t JOIN vehiculos v ON v.id_vehiculo=t.vehiculo_id WHERE t.estado='Pendiente'
      UNION ALL
      SELECT 'posventa',p.id::text,${day('p.creado_en')},p.creado_en,'info','Solicitud de posventa pendiente',v.titulo
        FROM servicios_posventa p JOIN ventas s ON s.id_venta=p.venta_id JOIN vehiculos v ON v.id_vehiculo=s.vehiculo_id WHERE p.estado='Pendiente'
    ), ranked AS (
      SELECT *,row_number() OVER (PARTITION BY report ORDER BY due NULLS LAST,record) position FROM pending
    )
    SELECT report,record,to_char(fecha,'YYYY-MM-DD') AS "day",level,title,detail
    FROM ranked WHERE position<=3 ORDER BY position,due NULLS LAST,report LIMIT 18`);
  return rows;
}
