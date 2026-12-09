const day=value=>`(${value} AT TIME ZONE 'America/Santo_Domingo')::date`;
const fields=(...columns)=>columns.map(([key,label,type])=>({key,label,type}));
const date=['fecha','Fecha','date'],client=['cliente','Cliente'],level=['nivel','Nivel'];
const money=['monto','Importe RD$','money'],points=['puntos','Puntos','number'];
const profileFields=`p.customer_id cliente_id,p.name cliente,p.advisor_id empleado_id,l.name nivel,p.segment estado`;
const profileJoins=`FROM rewards_profiles p JOIN rewards_levels l ON l.id=p.level_id`;
const customerFilters=['cliente_id','nivel','estado'];
const members=`SELECT p.customer_id clave,${day('p.joined_at')} fecha,${profileFields},
 p.purchases compras,p.available puntos,p.qualifying clasificacion,p.amount_rd monto,${day('p.last_sale')} ultima,
 p.average_days frecuencia,p.tradeins,p.services,p.referrals ${profileJoins}`;
const movements=`SELECT a.id clave,${day('a.created_at')} fecha,${profileFields},
 CASE a.kind WHEN 'Earn' THEN 'Acumulación' WHEN 'Adjust' THEN 'Ajuste' WHEN 'Hold' THEN 'Reserva' WHEN 'Release' THEN 'Liberación'
 WHEN 'Redeem' THEN 'Canje' WHEN 'Expire' THEN 'Vencimiento' ELSE 'Reversión' END tipo,
 a.description concepto,a.available puntos,CASE WHEN a.kind='Redeem' THEN rd.points ELSE 0 END utilizados,
 a.qualifying clasificacion,c.name campana,c.id campana_id,s.codigo_sede sede,s.nombre_comercial atelier
 FROM rewards_ledger a JOIN rewards_profiles p USING(customer_id) JOIN rewards_levels l ON l.id=p.level_id
 LEFT JOIN rewards_redemptions rd ON rd.id=a.redemption_id
 LEFT JOIN rewards_campaigns c ON c.id=a.campaign_id LEFT JOIN ventas v ON v.id_venta=a.sale_id
 LEFT JOIN sedes_ateliers s ON s.id_sede=v.sede_id`;
const uses=`SELECT r.id clave,${day('coalesce(r.finished_at,r.created_at)')} fecha,${profileFields.replace('p.segment estado','r.state estado')},
 r.snapshot->>'name' recompensa,r.snapshot->>'category' tipo,r.points puntos,
 (r.snapshot->>'cost_rd')::numeric monto,s.codigo_sede sede,s.nombre_comercial atelier
 FROM rewards_redemptions r JOIN rewards_profiles p USING(customer_id) JOIN rewards_levels l ON l.id=p.level_id
 LEFT JOIN ventas v ON v.id_venta=r.sale_id LEFT JOIN sedes_ateliers s ON s.id_sede=v.sede_id`;
const referrals=`SELECT f.referred_id clave,${day('coalesce(v.vendido_en,f.created_at)')} fecha,${profileFields.replace('p.segment estado',`CASE
  WHEN f.sale_id IS NULL THEN 'Registrado' WHEN x.sale_id IS NOT NULL THEN 'Revertido' ELSE 'Convertido' END estado`)},
 s.codigo_sede sede,s.nombre_comercial atelier
 FROM rewards_referrals f JOIN rewards_profiles p ON p.customer_id=f.referrer_id JOIN rewards_levels l ON l.id=p.level_id
 LEFT JOIN ventas v ON v.id_venta=f.sale_id LEFT JOIN rewards_sale_reversals x ON x.sale_id=f.sale_id
 LEFT JOIN sedes_ateliers s ON s.id_sede=v.sede_id`;
function report(title,source,columns,filters=customerFilters,dimensions=['nivel','estado'],extra={}){
  return {category:'Aura Rewards',title,source,columns:fields(...columns),filters,dimensions,...extra};
}
const membership=[date,client,level,['estado','Segmento'],['compras','Compras','number'],['ultima','Última compra','date']];
const eventColumns=[date,client,level,['tipo','Movimiento'],['concepto','Concepto'],points,['clasificacion','Clasificación','number'],['campana','Campaña']];
const useColumns=[date,client,level,['recompensa','Recompensa'],['estado','Estado'],points];
const moveFilters=['cliente_id','nivel','tipo','campana_id','sede'];
const useFilters=['cliente_id','nivel','estado','tipo','sede'];
export const rewardsReports={
  rewards_miembros:report('Clientes por nivel',members,[...membership,points,['clasificacion','Clasificación','number']]),
  rewards_top:report('Mejores clientes por compras',members+' WHERE p.purchases>0',[...membership,money,['frecuencia','Días entre compras','number']]),
  rewards_recurrentes:report('Clientes recurrentes',members+' WHERE p.purchases>=2',[...membership,money]),
  rewards_vip:report('Clientes VIP',members+" WHERE p.segment='VIP'",[...membership,money]),
  rewards_puntos:report('Puntos emitidos y canjeados',movements+" WHERE a.kind IN ('Earn','Redeem','Expire')",
    [...eventColumns,['utilizados','Puntos canjeados','number']],moveFilters,['fecha','tipo','nivel','campana'],{totals:['puntos','clasificacion','utilizados']}),
  rewards_vencimientos:report('Puntos próximos a vencer',`SELECT a.id clave,${day('now()')} fecha,${profileFields},
      ${day('a.expires_at')} vence,a.balance puntos FROM rewards_lots a JOIN rewards_profiles p USING(customer_id)
      JOIN rewards_levels l ON l.id=p.level_id WHERE a.balance>0 AND a.expires_at>now() AND a.expires_at<=now()+interval '30 days'`,
    [client,level,['vence','Vencimiento','date'],points],customerFilters,['nivel','estado'],{snapshot:true,totals:['puntos']}),
  rewards_usos:report('Recompensas utilizadas',uses+" WHERE r.state='Canjeado'",[...useColumns,money],
    useFilters,['recompensa','tipo','nivel'],{totals:['puntos','monto']}),
  rewards_campanas:report('Rentabilidad de campañas',`SELECT c.id clave,${day('c.starts_at')} fecha,c.name campana,c.id campana_id,
    c.segment estado,coalesce(i.ventas,0) ventas,coalesce(i.ingresos,0) ingresos,coalesce(i.margen,0) margen,
    coalesce(f.costo,0) costo,CASE WHEN i.margen IS NOT NULL AND i.con_costo=i.ventas THEN i.margen-coalesce(f.costo,0) END monto
    FROM rewards_campaigns c
    LEFT JOIN LATERAL (SELECT count(*) ventas,sum(v.precio_rd) ingresos,sum(f.beneficio_comercial) margen,
      count(f.beneficio_comercial) con_costo FROM rewards_ledger a JOIN ventas v ON v.id_venta=a.sale_id
      LEFT JOIN vw_rentabilidad_vehiculos f ON f.venta_id=v.id_venta
      WHERE a.campaign_id=c.id AND a.kind='Earn' AND NOT EXISTS(SELECT 1 FROM rewards_sale_reversals r WHERE r.sale_id=v.id_venta)) i ON true
    LEFT JOIN LATERAL (SELECT sum((r.snapshot->>'cost_rd')::numeric) costo FROM rewards_redemptions r
      WHERE r.reward_id=c.reward_id AND r.state='Canjeado' AND r.created_at>=c.starts_at AND r.created_at<c.ends_at
      AND NOT EXISTS(SELECT 1 FROM rewards_campaigns other WHERE other.id<>c.id AND other.reward_id=c.reward_id
        AND r.created_at>=other.starts_at AND r.created_at<other.ends_at)) f ON true`,
    [date,['campana','Campaña'],['ventas','Ventas atribuidas','number'],['ingresos','Ingresos','money'],['margen','Margen registrado','money'],
      ['costo','Costo directo','money'],['monto','Resultado con costo completo','money']],['campana_id','estado'],['campana','estado'],
    {help:'La atribución requiere una bonificación vinculada a una venta. El costo de recompensas con campañas superpuestas se excluye porque la atribución es ambigua.'}),
  rewards_descuentos:report('Descuentos por fidelización',`SELECT DISTINCT ON(q.venta_id) q.id clave,${day('v.vendido_en')} fecha,${profileFields},
    v.codigo codigo,s.codigo_sede sede,s.nombre_comercial atelier,(q.datos->'rewards'->>'discountRd')::numeric monto,
    q.datos->'rewards'->>'name' recompensa ${profileJoins}
    JOIN ventas v ON v.usuario_id=p.customer_id JOIN cotizaciones q ON q.venta_id=v.id_venta JOIN sedes_ateliers s ON s.id_sede=v.sede_id
    WHERE q.datos->'rewards'->>'discountRd' IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM rewards_sale_reversals r WHERE r.sale_id=v.id_venta) ORDER BY q.venta_id,q.emitida_en`,
    [date,client,['codigo','Venta'],['atelier','Atelier'],['recompensa','Beneficio'],money],['cliente_id','nivel','sede'],['atelier','nivel','fecha']),
  rewards_recompra:report('Tasa de recompra',`SELECT p.customer_id clave,${day('p.first_sale')} fecha,${profileFields},
    p.purchases compras,CASE WHEN p.purchases>=2 THEN 100 ELSE 0 END tasa ${profileJoins} WHERE p.purchases>0`,
    [date,client,level,['compras','Compras','number'],['tasa','Recompra (%)','number']],customerFilters,['nivel','fecha'],
    {averages:['tasa'],help:'La fecha agrupa por la primera compra. La tasa promedio es el porcentaje de compradores de ese grupo que volvió a comprar.'}),
  rewards_niveles:report('Historial de ascensos y descensos',`SELECT h.id clave,${day('h.created_at')} fecha,p.name cliente,p.customer_id cliente_id,
    p.advisor_id empleado_id,l.name nivel,a.name anterior,h.points puntos,
    CASE WHEN h.previous_level IS NULL THEN 'Inscripción' WHEN h.level_id>h.previous_level THEN 'Ascenso' ELSE 'Descenso' END estado
    FROM rewards_level_history h JOIN rewards_profiles p USING(customer_id) JOIN rewards_levels l ON l.id=h.level_id
    LEFT JOIN rewards_levels a ON a.id=h.previous_level`,
    [date,client,['anterior','Nivel anterior'],level,['estado','Cambio'],points],customerFilters,['nivel','estado','fecha']),
  rewards_referidos:report('Conversión de referidos',referrals,[date,client,level,['estado','Estado']],['cliente_id','nivel','estado','sede'],['estado','nivel','fecha']),
  rewards_evolucion:report('Evolución del programa por período',movements,[date,client,level,['tipo','Movimiento'],points,['clasificacion','Clasificación','number']],
    moveFilters,['fecha','tipo','nivel'],{totals:['puntos','clasificacion']}),
  rewards_cartera:report('Miembros inscritos de la cartera',members,membership),
  rewards_beneficios_propios:report('Beneficios aplicados en la cartera',uses+" WHERE r.state='Canjeado'",useColumns,useFilters,['recompensa','nivel','fecha']),
  rewards_reactivar:report('Oportunidades de recompra',members+" WHERE p.segment IN ('Reactivación','Recurrente','Alto valor','VIP')",membership),
};
