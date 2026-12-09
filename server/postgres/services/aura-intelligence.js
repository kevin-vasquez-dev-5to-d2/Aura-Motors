import {one} from '../db.js';
import {leadScoringCte} from './lead-scoring.js';
import {waitlistStockCondition} from './waitlist-stock.js';

export async function businessIntelligence(db,{days,site,costs}){
  const since=column=>`${column}>=now()-$1*interval '1 day'`;
  const siteScope=column=>`($2::int IS NULL OR ${column}=$2)`;
  const values=[days,site];
  const [demand,conversion,advisors,sites,rental,cases,customers,priorities,options]=await Promise.all([
    db.query(`WITH demand AS (
      SELECT e.*,b.nombre brand,concat_ws(' · ',b.nombre,m.nombre) model,v.titulo vehicle,c.nombre_mostrar category,
        concat_ws(' · ',v.titulo,(SELECT string_agg(x->>'nombre',', ' ORDER BY x->>'nombre')
          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(sc.estimacion->'opciones')='array' THEN sc.estimacion->'opciones' ELSE '[]' END) x)) configuration
      FROM aura_demanda_eventos e LEFT JOIN vehiculos v ON v.id_vehiculo=e.vehiculo_id
      LEFT JOIN modelos m ON m.id_modelo=e.modelo_id LEFT JOIN marcas b ON b.id_marca=m.marca_id
      LEFT JOIN tipos_carroceria c ON c.id_tipo=v.tipo_carroceria_id
      LEFT JOIN studio_configuraciones sc ON e.tipo='Configuración enviada' AND sc.id=e.clave
      WHERE ${since('e.fecha')} AND ${siteScope('e.sede_id')}
    ), totals AS (
      SELECT x.kind,x.item,count(*)::int total FROM demand e
      CROSS JOIN LATERAL(VALUES('Marca',e.brand),('Modelo',e.model),('Vehículo',e.vehicle),('Categoría',e.category),
        ('Configuración',CASE WHEN e.tipo='Configuración enviada' THEN e.configuration END),
        ('Vehículo reservado',CASE WHEN e.tipo='Reserva' THEN e.vehicle END)) x(kind,item)
      WHERE nullif(x.item,'') IS NOT NULL GROUP BY x.kind,x.item
    ), ranked AS (
      SELECT *,row_number() OVER(PARTITION BY kind ORDER BY total DESC,item) position FROM totals
    ) SELECT kind,item,total FROM ranked WHERE position<=5 ORDER BY kind,position`,values),
    one(db,`WITH opp AS (
      SELECT o.*,s.vendido_en,(o.etapa=8 AND s.id_venta IS NOT NULL AND x.sale_id IS NULL) won
      FROM oportunidades_comerciales o LEFT JOIN vehiculos v ON v.id_vehiculo=o.vehiculo_id
      LEFT JOIN ventas s ON s.id_venta=o.venta_id LEFT JOIN rewards_sale_reversals x ON x.sale_id=s.id_venta
      WHERE ${since('o.creada_en')} AND ${siteScope('coalesce(s.sede_id,v.sede_id)')}
    ), quote AS (
      SELECT q.*,CASE WHEN x.sale_id IS NULL THEN s.id_venta END converted FROM cotizaciones q JOIN vehiculos v ON v.id_vehiculo=q.vehiculo_id
      LEFT JOIN ventas s ON s.id_venta=q.venta_id LEFT JOIN rewards_sale_reversals x ON x.sale_id=q.venta_id
      WHERE q.emitida_en IS NOT NULL AND ${since('q.emitida_en')} AND ${siteScope('coalesce(s.sede_id,v.sede_id)')}
    ), booked AS (
      SELECT c.* FROM aura_conversion_citas c WHERE ${since('c.fecha')} AND ${siteScope('c.sede_id')}
    ) SELECT (SELECT count(*)::int FROM opp) total,(SELECT count(*)::int FROM opp WHERE won) won,
      (SELECT count(*)::int FROM opp WHERE etapa=9) lost,
      (SELECT round(avg(extract(epoch FROM vendido_en-creada_en)/86400),1)::float FROM opp WHERE won AND vendido_en>=creada_en) "closeDays",
      (SELECT count(*)::int FROM quote) quotes,(SELECT count(*)::int FROM quote WHERE converted IS NOT NULL) "quoteSales",
      (SELECT count(*)::int FROM quote WHERE estado IN ('Emitida','Enviada') AND vence_en>now()) "pendingQuotes",
      (SELECT count(*)::int FROM booked WHERE tipo<>'TEST_DRIVE_PRIVADO') appointments,
      (SELECT count(*)::int FROM booked WHERE convertida AND tipo<>'TEST_DRIVE_PRIVADO') "appointmentSales",
      (SELECT count(*)::int FROM booked WHERE tipo='TEST_DRIVE_PRIVADO') drives,
      (SELECT count(*)::int FROM booked WHERE convertida AND tipo='TEST_DRIVE_PRIVADO') "driveSales",
      (SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.total DESC,l.reason),'[]') FROM (
        SELECT motivo_perdida reason,count(*)::int total FROM opp WHERE etapa=9 GROUP BY motivo_perdida
      ) l) "lossReasons"`,values),
    db.query(`SELECT u.nombre_completo label,count(*)::int total,
      count(*) FILTER(WHERE o.etapa=8 AND x.sale_id IS NULL)::int won
      FROM oportunidades_comerciales o JOIN usuarios u ON u.id_usuario=o.asesor_id
      LEFT JOIN vehiculos v ON v.id_vehiculo=o.vehiculo_id LEFT JOIN ventas s ON s.id_venta=o.venta_id
      LEFT JOIN rewards_sale_reversals x ON x.sale_id=o.venta_id
      WHERE ${since('o.creada_en')} AND ${siteScope('coalesce(s.sede_id,v.sede_id)')}
      GROUP BY u.id_usuario ORDER BY total DESC,label LIMIT 50`,values),
    db.query(`SELECT a.nombre_comercial label,count(*)::int total,
      count(*) FILTER(WHERE o.etapa=8 AND x.sale_id IS NULL)::int won
      FROM oportunidades_comerciales o LEFT JOIN vehiculos v ON v.id_vehiculo=o.vehiculo_id
      LEFT JOIN ventas s ON s.id_venta=o.venta_id LEFT JOIN sedes_ateliers a ON a.id_sede=coalesce(s.sede_id,v.sede_id)
      LEFT JOIN rewards_sale_reversals x ON x.sale_id=o.venta_id
      WHERE ${since('o.creada_en')} AND ${siteScope('a.id_sede')}
      GROUP BY a.id_sede ORDER BY total DESC,label NULLS LAST LIMIT 50`,values),
    db.query(`WITH stock AS (
      SELECT v.id_vehiculo id,v.titulo title,a.nombre_comercial atelier,v.created_at,
        floor(extract(epoch FROM now()-v.created_at)/86400)::int age,
        (SELECT count(*)::int FROM aura_demanda_eventos e WHERE e.vehiculo_id=v.id_vehiculo AND ${since('e.fecha')}) demand
        ${costs?',cost.acquisition,cost.expenses':''}
      FROM vehiculos v JOIN sedes_ateliers a ON a.id_sede=v.sede_id
      ${costs?`LEFT JOIN LATERAL(SELECT
        (SELECT sum(p.precio*p.cambio)::text FROM compras_vehiculos p WHERE p.vehiculo_id=v.id_vehiculo) acquisition,
        (SELECT sum(g.importe*g.cambio)::text FROM gastos_vehiculos g WHERE g.vehiculo_id=v.id_vehiculo) expenses) cost ON true`:''}
      WHERE v.estado_inventario='DISPONIBLE' AND ${siteScope('v.sede_id')}
    ) SELECT * FROM stock ORDER BY demand DESC,age DESC,id LIMIT 80`,values),
    one(db,`SELECT count(*)::int active,
      count(*) FILTER(WHERE l.color IS NULL AND x.matched)::int matched,
      count(*) FILTER(WHERE NOT x.matched)::int unfulfilled,
      count(*) FILTER(WHERE l.color IS NOT NULL AND x.matched)::int "colorReview"
      FROM lista_espera_vehiculos l CROSS JOIN LATERAL(SELECT EXISTS(SELECT 1 FROM vehiculos v WHERE ${waitlistStockCondition}) matched) x
      WHERE l.estado NOT IN ('Convertida','Cancelada') AND ${since('l.creada_en')} AND ${siteScope('l.sede_id')}`,values),
    db.query(`SELECT p.segment label,count(*)::int total,count(*) FILTER(WHERE p.purchases>=2)::int recurrent,
      count(*) FILTER(WHERE p.purchases>0 AND p.last_sale<now()-interval '365 days')::int reactivation,
      count(*) FILTER(WHERE p.amount_rd>=cfg.high_value_rd)::int "highValue",count(*) FILTER(WHERE p.purchases>0)::int buyers
      FROM rewards_profiles p CROSS JOIN rewards_policy cfg LEFT JOIN usuarios u ON u.id_usuario=p.advisor_id
      WHERE ${siteScope('u.sede_asignada_id')} AND $1::int>0
      GROUP BY p.segment ORDER BY total DESC,label`,values),
    db.query(`WITH ${leadScoringCte}
      SELECT p.id,p.name,p.score,p."lastActivity" FROM scored p LEFT JOIN usuarios u ON u.id_usuario=p."advisorId"
      WHERE p.level='alto' AND NOT p."hasFollowUp" AND ($4::int IS NULL OR u.sede_asignada_id=$4) ORDER BY p.score DESC,p.id LIMIT 12`,
      [true,null,null,site]),
    db.query('SELECT id_sede id,nombre_comercial name FROM sedes_ateliers WHERE activa ORDER BY name')
  ]);
  const when=new Date().toISOString();
  const recommendations=[];
  const advise=(condition,title,reason,action,report,priority='Media')=>{
    if(condition)recommendations.push({title,reason,action,priority,at:when,href:'/admin.html?report='+report});
  };
  const inventoryThreshold=Number((await one(db,"SELECT plazo_horas FROM aura_automatizaciones WHERE clave='inventory'"))?.plazo_horas||2160)/24;
  const stockBySite=(await db.query(`SELECT a.nombre_comercial label,count(v.id_vehiculo)::int available,
    count(v.id_vehiculo) FILTER(WHERE v.created_at<=now()-$2*interval '1 day')::int slow
    FROM sedes_ateliers a LEFT JOIN vehiculos v ON v.sede_id=a.id_sede AND v.estado_inventario='DISPONIBLE'
    WHERE a.activa AND ($1::int IS NULL OR a.id_sede=$1) GROUP BY a.id_sede ORDER BY a.nombre_comercial`,
    [site,inventoryThreshold])).rows;
  const modelSignals=(await db.query(`WITH signals AS(
    SELECT m.id_modelo,m.nombre,b.nombre brand,count(*)::int total
    FROM aura_demanda_eventos e JOIN modelos m ON m.id_modelo=e.modelo_id JOIN marcas b ON b.id_marca=m.marca_id
    WHERE ${since('e.fecha')} AND ${siteScope('e.sede_id')} GROUP BY m.id_modelo,b.nombre
  ) SELECT s.brand||' · '||s.nombre model,s.total,(SELECT count(*)::int FROM vehiculos v
    WHERE v.modelo_id=s.id_modelo AND v.publicado AND v.estado_inventario='DISPONIBLE' AND ${siteScope('v.sede_id')}) stock
    FROM signals s ORDER BY total DESC,model LIMIT 20`,values)).rows;
  const shortage=modelSignals.find(m=>m.total>=3&&m.stock===0);
  advise(shortage,'Demanda sin unidades disponibles',shortage?shortage.model+' registra '+shortage.total+' señales y 0 unidades disponibles.':'',
    'Consulta las solicitudes y compara disponibilidad.','inteligencia_demanda','Alta');
  const slow=stockBySite.reduce((sum,s)=>sum+s.slow,0);
  advise(slow,'Revisar inventario con baja rotación',slow+' unidades disponibles superan '+inventoryThreshold+' días.',
    'Revisa las consultas y antigüedad de las unidades.','inventario');
  advise(priorities.rows.length,'Impulsar seguimiento prioritario',priorities.rows.length+' prospectos prioritarios visibles sin tarea pendiente.',
    'Abre el CRM para acordar el próximo paso.','clientes','Alta');
  advise(conversion.pendingQuotes,'Responder cotizaciones vigentes',conversion.pendingQuotes+' cotizaciones emitidas o enviadas esperan una decisión.',
    'Revisa la vigencia y confirma el seguimiento.','cotizaciones');
  advise(cases.unfulfilled,'Atender demanda pendiente',cases.unfulfilled+' solicitudes de espera carecen de una unidad compatible.',
    'Consulta modelos, sedes y condiciones solicitadas.','inteligencia_espera');
  const reactivation=customers.rows.reduce((sum,r)=>sum+r.reactivation,0);
  advise(reactivation,'Revisar oportunidades de recompra',reactivation+' clientes compraron hace más de 365 días.',
    'Valida el historial y las preferencias antes de contactar.','inteligencia_clientes');
  return {demand:demand.rows,conversion,advisors:advisors.rows,sites:sites.rows,inventory:rental.rows,
    cases,customers:customers.rows,priorities:priorities.rows,options:options.rows,modelSignals,stockBySite,recommendations,days,site};
}
