import { reservationScope } from './reservation-advisor.js';

export function clientScopeSql(user,profile,all,actor) {
  return `(${all}::boolean OR ${profile}.asesor_id=${actor} OR
    ${reservationScope(user+'.id_usuario',actor)} OR
    (${profile}.asesor_id IS NULL AND (
      EXISTS(SELECT 1 FROM solicitudes_contacto s WHERE s.usuario_id=${user}.id_usuario AND
        s.asesor_asignado_id=${actor})
      OR EXISTS(SELECT 1 FROM reservas_citas r WHERE r.usuario_id=${user}.id_usuario AND
        r.asesor_id=${actor})
      OR EXISTS(SELECT 1 FROM ventas v WHERE v.usuario_id=${user}.id_usuario AND v.asesor_id=${actor})
    )))`;
}
