import { pool } from './db.js';

export async function rowsForTasaciones(owner) {
  const {rows}=await pool.query(`SELECT t.id,t.id::text AS code,t.marca brand,t.modelo model,t.anio AS "year",t.kilometraje AS "mileageKm",
    t.condicion AS "conditionGrade",t.observaciones notes,t.estado status,t.preliminar_rd AS "estimatedValueRd",
    t.oferta_rd AS "offerRd",t.creado_en AS "createdAt",t.actualizado_en AS "updatedAt"
    FROM tasaciones t WHERE ($1::uuid IS NULL OR t.cliente_id=$1) ORDER BY t.creado_en DESC LIMIT 200`,[owner]);
  return rows;
}
