import { pool } from '../db.js';

export async function expireDueReservations() {
  const result=await pool.query(`WITH units AS MATERIALIZED (
    SELECT v.id_vehiculo FROM vehiculos v WHERE EXISTS (
      SELECT 1 FROM reservas_citas r WHERE r.vehiculo_id=v.id_vehiculo AND r.tipo_cita='RESERVA_COMPRA'
        AND r.estado='CONFIRMADA' AND r.expira_en<=now()
    )
    ORDER BY v.id_vehiculo LIMIT 100 FOR UPDATE OF v SKIP LOCKED
  )
  UPDATE reservas_citas r SET estado='EXPIRADA' FROM units
  WHERE r.vehiculo_id=units.id_vehiculo AND r.tipo_cita='RESERVA_COMPRA'
    AND r.estado='CONFIRMADA' AND r.expira_en<=now()`);
  return result.rowCount;
}
