import { waitlistStockCondition } from './waitlist-stock.js';
const day=value=>`(${value} AT TIME ZONE 'America/Santo_Domingo')::date`;
const fields=(...rows)=>rows.map(([key,label,type])=>({key,label,type}));
const inventory=`v.titulo vehiculo,b.nombre marca,b.slug marca_id,m.nombre modelo,m.id_modelo modelo_id,
  v.condicion::text condicion,a.nombre_comercial atelier,a.codigo_sede sede`;
const stockJoin=`LEFT JOIN modelos m ON m.id_modelo=v.modelo_id LEFT JOIN marcas b ON b.id_marca=m.marca_id
  LEFT JOIN sedes_ateliers a ON a.id_sede=v.sede_id`;
const salesConversion="o.etapa=8 AND o.venta_id IS NOT NULL AND x.sale_id IS NULL";
const common=[['fecha','Fecha','date'],['codigo','Referencia'],['vehiculo','Vehículo'],['atelier','Atelier']];
export const analyticsReports={
  inteligencia_demanda:{
    category:'Aura Intelligence',title:'Demanda comercial registrada',dimensions:['tipo','marca','modelo','categoria','atelier','fecha'],
    filters:['tipo','marca_id','modelo_id','sede'],
    columns:fields(...common,['tipo','Señal comercial'],['marca','Marca'],['modelo','Modelo'],['categoria','Categoría']),
    help:'Cada fila es una consulta, reserva, configuración enviada o registro de espera. Las categorías reflejan demanda registrada.',
    source:`SELECT q.clave,q.clave::text codigo,${day('q.fecha')} fecha,v.titulo vehiculo,b.nombre marca,b.slug marca_id,
      m.nombre modelo,m.id_modelo modelo_id,a.nombre_comercial atelier,a.codigo_sede sede,c.nombre_mostrar categoria,q.tipo
      FROM aura_demanda_eventos q LEFT JOIN vehiculos v ON v.id_vehiculo=q.vehiculo_id
      LEFT JOIN modelos m ON m.id_modelo=q.modelo_id LEFT JOIN marcas b ON b.id_marca=m.marca_id
      LEFT JOIN tipos_carroceria c ON c.id_tipo=v.tipo_carroceria_id LEFT JOIN sedes_ateliers a ON a.id_sede=q.sede_id`
  },
  inteligencia_espera:{
    category:'Aura Intelligence',title:'Demanda pendiente y coincidencias',dimensions:['estado','marca','modelo','atelier'],
    filters:['estado','marca_id','modelo_id','sede'],
    columns:fields(...common,['marca','Marca'],['modelo','Modelo'],['estado','Cobertura'],['coincidencias','Coincidencias verificables','number']),
    help:'La cobertura se evalúa contra inventario actual. El color requiere confirmación del asesor.',
    source:`SELECT l.id clave,l.id::text codigo,${day('l.creada_en')} fecha,coalesce(l.version_preferida,m.nombre) vehiculo,b.nombre marca,
      b.slug marca_id,m.nombre modelo,m.id_modelo modelo_id,a.nombre_comercial atelier,a.codigo_sede sede,
      CASE WHEN l.color IS NOT NULL THEN 'Confirmar color' WHEN x.total>0 THEN 'Con coincidencias' ELSE 'Sin unidades compatibles' END estado,
      CASE WHEN l.color IS NULL THEN x.total END coincidencias
      FROM lista_espera_vehiculos l JOIN modelos m ON m.id_modelo=l.modelo_id JOIN marcas b ON b.id_marca=m.marca_id
      LEFT JOIN sedes_ateliers a ON a.id_sede=l.sede_id
      CROSS JOIN LATERAL (SELECT count(*)::int total FROM vehiculos v WHERE ${waitlistStockCondition}) x
      WHERE l.estado NOT IN ('Convertida','Cancelada')`
  },
  inteligencia_conversion:{
    category:'Aura Intelligence',title:'Conversión y tiempo de cierre',dimensions:['estado','empleado','atelier','marca','motivo','fecha'],
    filters:['estado','empleado_id','sede','marca_id','motivo','cliente_id'],
    columns:fields(...common,['empleado','Asesor'],['estado','Resultado'],['motivo','Motivo de pérdida'],['dias','Días de cierre','number']),
    totals:['ganada','perdida'],averages:['dias'],
    help:'Ganadas sobre oportunidades abiertas en el período. El promedio de cierre usa las ganadas con fecha de venta; excluye ventas revertidas.',
    source:`SELECT o.id clave,o.codigo,${day('o.creada_en')} fecha,${inventory},e.nombre_completo empleado,o.asesor_id empleado_id,
      u.nombre_completo cliente,o.cliente_id,o.motivo_perdida motivo,
      CASE WHEN ${salesConversion} THEN 'Ganada' WHEN o.etapa=9 THEN 'Perdida' WHEN x.sale_id IS NOT NULL THEN 'Revertida' ELSE 'Abierta' END estado,
      CASE WHEN ${salesConversion} THEN 1 ELSE 0 END ganada,CASE WHEN o.etapa=9 THEN 1 ELSE 0 END perdida,
      CASE WHEN ${salesConversion} AND s.vendido_en>=o.creada_en THEN round(extract(epoch FROM s.vendido_en-o.creada_en)/86400,1) END dias
      FROM oportunidades_comerciales o LEFT JOIN vehiculos v ON v.id_vehiculo=o.vehiculo_id ${stockJoin}
      JOIN usuarios e ON e.id_usuario=o.asesor_id JOIN usuarios u ON u.id_usuario=o.cliente_id
      LEFT JOIN ventas s ON s.id_venta=o.venta_id LEFT JOIN rewards_sale_reversals x ON x.sale_id=s.id_venta`
  },
  inteligencia_citas:{
    category:'Aura Intelligence',title:'Conversión de citas y pruebas',dimensions:['tipo','estado','empleado','atelier','fecha'],
    filters:['tipo','estado','empleado_id','sede','cliente_id'],
    columns:fields(...common,['empleado','Asesor'],['tipo','Tipo de cita'],['estado','Compra asociada']),
    totals:['convertida'],
    help:'Completadas en el período con compra del mismo cliente y vehículo en los 60 días siguientes. Asociación operativa.',
    source:`SELECT q.id clave,q.codigo,${day('q.fecha')} fecha,${inventory},e.nombre_completo empleado,q.asesor_id empleado_id,
      u.nombre_completo cliente,q.cliente_id,q.tipo::text tipo,CASE WHEN q.convertida THEN 'Con compra' ELSE 'Sin compra' END estado,
      q.convertida::int convertida FROM aura_conversion_citas q JOIN vehiculos v ON v.id_vehiculo=q.vehiculo_id
      JOIN modelos m ON m.id_modelo=v.modelo_id JOIN marcas b ON b.id_marca=m.marca_id JOIN sedes_ateliers a ON a.id_sede=q.sede_id
      LEFT JOIN usuarios e ON e.id_usuario=q.asesor_id JOIN usuarios u ON u.id_usuario=q.cliente_id`
  },
  inteligencia_clientes:{
    category:'Aura Intelligence',title:'Clientes y recompra (RFM)',dimensions:['estado','nivel','atelier','empleado'],
    filters:['estado','nivel','sede','empleado_id','cliente_id'],
    columns:fields(['fecha','Registro','date'],['cliente','Cliente'],['empleado','Asesor'],['atelier','Atelier'],['nivel','Nivel Rewards'],
      ['estado','Segmento de recompra'],['dias','Días desde compra','number'],['compras','Compras','number'],['monto','Importe acumulado en ventas registradas','money']),
    help:'Recencia, frecuencia e importe del historial disponible. Los filtros de período corresponden a la fecha de alta del cliente.',
    source:`SELECT p.customer_id clave,${day('p.customer_since')} fecha,p.name cliente,p.customer_id cliente_id,
      p.advisor_id empleado_id,u.nombre_completo empleado,a.nombre_comercial atelier,a.codigo_sede sede,
      coalesce(l.name,'Sin membresía') nivel,p.purchases compras,p.amount_rd monto,
      CASE WHEN p.last_sale IS NOT NULL THEN current_date-${day('p.last_sale')} END dias,
      CASE WHEN p.purchases=0 THEN 'Sin compra' WHEN p.last_sale<now()-interval '365 days' THEN 'Reactivación'
        WHEN p.purchases>=2 THEN 'Recurrente' ELSE 'Compra reciente' END estado
      FROM rewards_profiles p LEFT JOIN usuarios u ON u.id_usuario=p.advisor_id
      LEFT JOIN sedes_ateliers a ON a.id_sede=u.sede_asignada_id LEFT JOIN rewards_levels l ON l.id=p.level_id`
  },
  experiencia_satisfaccion:{
    category:'Aura Experience',title:'Evaluaciones de servicio',dimensions:['tipo','atelier','empleado','estado','fecha'],
    filters:['tipo','sede','empleado_id','estado'],
    columns:fields(['fecha','Respuesta','date'],['codigo','Operación'],['tipo','Tipo'],['atelier','Atelier'],['empleado','Asesor'],
      ['valoracion','Satisfacción','number'],['nps','Recomendación','number'],['estado','Categoría NPS']),
    averages:['valoracion'],
    help:'NPS = (promotores − detractores) / respuestas NPS × 100. Sin respuesta opcional excluida del denominador.',
    source:`SELECT q.id clave,q.referencia codigo,${day('r.respondida_en')} fecha,q.tipo,a.nombre_comercial atelier,a.codigo_sede sede,
      u.nombre_completo empleado,q.asesor_id empleado_id,r.valoracion,r.nps,
      CASE WHEN r.nps>=9 THEN 'Promotor' WHEN r.nps>=7 THEN 'Pasivo' WHEN r.nps IS NOT NULL THEN 'Detractor' ELSE 'Sin respuesta NPS' END estado
      FROM aura_encuesta_respuestas r JOIN aura_encuestas_operaciones q ON q.id=r.encuesta_id
      LEFT JOIN usuarios u ON u.id_usuario=q.asesor_id JOIN sedes_ateliers a ON a.id_sede=q.sede_id`
  },
  experiencia_reclamaciones:{
    category:'Aura Experience',title:'Reclamaciones y resolución',dimensions:['tipo','estado','empleado','atelier','fecha'],
    filters:['tipo','estado','empleado_id','sede'],
    columns:fields(['fecha','Registro','date'],['tipo','Tipo'],['categoria','Motivo'],['estado','Estado'],['prioridad','Prioridad'],['atelier','Atelier'],
      ['empleado','Responsable'],['horas','Horas hasta resolución','number']),averages:['horas'],
    help:'El promedio usa reclamaciones con resolución registrada. El atelier corresponde a la operación vinculada.',
    source:`SELECT q.id clave,${day('q.creada_en')} fecha,q.tipo,q.categoria,q.estado,q.prioridad,a.nombre_comercial atelier,a.codigo_sede sede,
      u.nombre_completo empleado,q.responsable_id empleado_id,
      round(extract(epoch FROM q.resuelta_en-q.creada_en)/3600,2) horas
      FROM aura_reclamaciones q LEFT JOIN usuarios u ON u.id_usuario=q.responsable_id
      LEFT JOIN aura_encuestas_operaciones e ON e.id=q.encuesta_id LEFT JOIN reservas_citas r ON r.id_reserva=q.cita_id
      LEFT JOIN ventas v ON v.id_venta=q.venta_id LEFT JOIN cotizaciones c ON c.id=q.cotizacion_id
      LEFT JOIN vehiculos cv ON cv.id_vehiculo=c.vehiculo_id LEFT JOIN servicios_posventa p ON p.id=q.servicio_id
      LEFT JOIN ventas pv ON pv.id_venta=p.venta_id
      LEFT JOIN sedes_ateliers a ON a.id_sede=coalesce(e.sede_id,r.sede_id,v.sede_id,cv.sede_id,pv.sede_id)`
  }
};
