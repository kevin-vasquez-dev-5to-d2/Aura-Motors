export const waitlistStockCondition=`v.publicado AND v.estado_inventario='DISPONIBLE' AND v.modelo_id=l.modelo_id
 AND (l.anio_preferido IS NULL OR v.anio=l.anio_preferido) AND (l.presupuesto_rd IS NULL OR v.precio_rd<=l.presupuesto_rd)
 AND (l.condicion IS NULL OR v.condicion::text=l.condicion) AND (l.sede_id IS NULL OR v.sede_id=l.sede_id)
 AND (l.version_preferida IS NULL OR strpos(lower(v.titulo),lower(l.version_preferida))>0)`;
