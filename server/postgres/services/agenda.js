import {one} from '../db.js';
import {fail} from './util.js';

export const publicAppointmentTypes = ['TEST_DRIVE_PRIVADO','VISITA_PRIVADA','SEGUIMIENTO','INSPECCION_TECNICA'];

export function availableSlots(db, {vehicle, day, type, advisor=null}) {
  return db.query(`SELECT slot AS cita,u.id_usuario AS asesor,u.nombre_completo AS nombre
    FROM vehiculos v JOIN sedes_ateliers s ON s.id_sede=v.sede_id AND s.activa
    JOIN horarios_sede d ON d.sede_id=s.id_sede AND d.dia=extract(isodow FROM $2::date)
    CROSS JOIN LATERAL generate_series(($2::date+d.apertura) AT TIME ZONE 'America/Santo_Domingo',
      (($2::date+d.cierre) AT TIME ZONE 'America/Santo_Domingo') - interval '1 hour',interval '1 hour') slot
    LEFT JOIN (usuarios u JOIN roles rol ON rol.id_rol=u.rol_id AND u.activo AND u.correo_verificado
      AND rol.codigo=CASE WHEN $3='INSPECCION_TECNICA' THEN 'INSPECTOR_TECNICO' ELSE 'ASESOR_CONCIERGE' END)
      ON $3 IS NOT NULL AND u.sede_asignada_id=s.id_sede AND ($4::uuid IS NULL OR u.id_usuario=$4)
    WHERE v.id_vehiculo=$1 AND v.publicado AND v.estado_inventario='DISPONIBLE' AND slot>now()
    AND ($4::uuid IS NULL OR u.id_usuario IS NOT NULL)
    AND NOT agenda_tiene_bloqueo(s.id_sede,u.id_usuario,slot)
    AND NOT EXISTS (SELECT 1 FROM reservas_citas c WHERE (c.vehiculo_id=v.id_vehiculo OR c.asesor_id=u.id_usuario)
      AND c.tipo_cita<>'RESERVA_COMPRA' AND c.estado IN ('SOLICITADA','CONFIRMADA')
      AND c.fecha_hora_cita>slot-interval '1 hour' AND c.fecha_hora_cita<slot+interval '1 hour')
    ORDER BY slot,u.nombre_completo`,[vehicle,day,type,advisor]);
}

export async function validateAppointment(db,{vehicle,location,when,type,advisor}) {
  const valid=await one(db,`SELECT s.id_sede FROM vehiculos v JOIN sedes_ateliers s ON s.id_sede=v.sede_id AND s.activa
    JOIN horarios_sede h ON h.sede_id=s.id_sede CROSS JOIN LATERAL (SELECT $3::timestamptz AT TIME ZONE 'America/Santo_Domingo' AS local) t
    WHERE v.id_vehiculo=$1 AND s.codigo_sede=$2 AND v.estado_inventario='DISPONIBLE' AND h.dia=extract(isodow FROM t.local)
    AND t.local::time>=h.apertura AND t.local::time+interval '1 hour'<=h.cierre AND $3::timestamptz>now()
    AND NOT agenda_tiene_bloqueo(s.id_sede,$4,$3::timestamptz)
    AND ($4::uuid IS NULL OR EXISTS (SELECT 1 FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id
      WHERE u.id_usuario=$4 AND u.sede_asignada_id=s.id_sede AND u.activo AND u.correo_verificado
      AND r.codigo=CASE WHEN $5='INSPECCION_TECNICA' THEN 'INSPECTOR_TECNICO' ELSE 'ASESOR_CONCIERGE' END))`,
    [vehicle,location,when,advisor,type]);
  if (!valid) throw fail(409,'El horario, el asesor o la sede ya no están disponibles.');
}
