-- ============================================================================
-- AURA MOTORS DOMINICANA — MIGRACIÓN 04: RESUMEN DE PERITAJE 150 PUNTOS
-- ============================================================================

ALTER TABLE peritajes_tecnicos
  ADD COLUMN IF NOT EXISTS puntuacion_declarada SMALLINT CHECK (puntuacion_declarada BETWEEN 0 AND 150);

CREATE OR REPLACE VIEW vw_resumen_peritajes_150 AS
SELECT
  pt.id_peritaje,
  pt.vehiculo_id,
  pt.codigo_certificado,
  pt.fecha_inspeccion,
  pt.estado,
  COUNT(ep.numero_punto)::SMALLINT AS puntos_evaluados,
  COUNT(ep.numero_punto) FILTER (WHERE ep.resultado = 'APROBADO')::SMALLINT AS puntos_aprobados_reales,
  COUNT(ep.numero_punto) FILTER (WHERE ep.resultado = 'REPROBADO')::SMALLINT AS puntos_reprobados_reales,
  (pt.estado = 'APROBADO_CERTIFICADO' AND COUNT(ep.numero_punto) = 150 AND COUNT(ep.numero_punto) FILTER (WHERE ep.resultado = 'REPROBADO') = 0) AS certificado_valido
FROM peritajes_tecnicos pt
LEFT JOIN peritaje_evaluacion_puntos ep ON ep.peritaje_id = pt.id_peritaje
GROUP BY pt.id_peritaje;
