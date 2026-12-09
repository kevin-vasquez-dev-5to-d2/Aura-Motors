import { one } from '../db.js';
import { audit } from '../repositories/operations.js';
import { fail } from './util.js';
import { clientScopeSql } from './commercial-scope.js';

export const leadLevels=['frio','interesado','potencial','alto'];
const policySql=`SELECT ARRAY[frio_hasta,interesado_hasta,potencial_hasta] thresholds,
  inactividad_dias "inactiveDays",penalizacion_inactividad "inactivePenalty",
  penalizacion_cancelacion "cancellationPenalty" FROM lead_scoring_politica`;
const rulesSql=`SELECT clave key,nombre title,puntos points,vigencia_dias days,activa enabled
  FROM lead_scoring_reglas ORDER BY clave`;

export const leadScoringCte=`
  prospects AS (
    SELECT u.id_usuario id,u.nombre_completo name,u.created_at enrolled,p.asesor_id owner
    FROM usuarios u JOIN roles role ON role.id_rol=u.rol_id
    LEFT JOIN perfiles_crm p ON p.usuario_id=u.id_usuario
    WHERE role.codigo='CLIENTE_VIP' AND (u.activo OR u.contacto_crm)
      AND ($3::uuid IS NULL OR u.id_usuario=$3) AND ${clientScopeSql('u','p','$1','$2')}
  ), evidence AS (
    SELECT e.cliente_id,e.clave,e.origen id,e.fecha at,coalesce(r.nombre,'Cancelación o rechazo') title,
      CASE WHEN e.clave='cancelacion' THEN -cfg.penalizacion_cancelacion ELSE r.puntos END points,
      ($1::boolean OR e.asesor_id=$2 OR e.asesor_id IS NULL) "visibleReference",
      row_number() OVER(PARTITION BY e.cliente_id,e.clave ORDER BY e.fecha DESC,e.origen) occurrence,
      (CASE WHEN e.clave='cancelacion' THEN 30 ELSE r.vigencia_dias END) days,
      (e.clave='cancelacion' OR r.activa) enabled
    FROM lead_scoring_eventos e JOIN prospects p ON p.id=e.cliente_id
    CROSS JOIN lead_scoring_politica cfg LEFT JOIN lead_scoring_reglas r ON r.clave=e.clave
    WHERE e.fecha<=now() AND ($1::boolean OR p.owner=$2 OR e.asesor_id=$2)
  ), counted AS (
    SELECT *, (occurrence=1 AND enabled AND at>now()-days*interval '1 day') applied FROM evidence
  ), activity AS (
    SELECT cliente_id,max(at) last,coalesce(sum(points) FILTER(WHERE applied),0)::int points
    FROM counted GROUP BY cliente_id
  ), stats AS (
    SELECT p.id,p.name,p.owner "advisorId",greatest(a.last,p.enrolled) "lastActivity",
      greatest(0,least(100,coalesce(a.points,0)-CASE WHEN greatest(a.last,p.enrolled)
        <=now()-cfg.inactividad_dias*interval '1 day' THEN cfg.penalizacion_inactividad ELSE 0 END))::int score,
      (greatest(a.last,p.enrolled)<=now()-cfg.inactividad_dias*interval '1 day') inactive,
      cfg.penalizacion_inactividad "inactivePenalty",cfg.frio_hasta,cfg.interesado_hasta,cfg.potencial_hasta,
      EXISTS(SELECT 1 FROM notas_cliente_crm n WHERE n.usuario_id=p.id AND n.vencimiento IS NOT NULL
        AND n.completado_en IS NULL AND ($1::boolean OR coalesce(n.responsable_id,n.autor_id)=$2)) "hasFollowUp"
    FROM prospects p CROSS JOIN lead_scoring_politica cfg LEFT JOIN activity a ON a.cliente_id=p.id
  ), scored AS (
    SELECT id,name,"advisorId","lastActivity",score,inactive,"inactivePenalty","hasFollowUp",
      CASE WHEN score<=frio_hasta THEN 'frio' WHEN score<=interesado_hasta THEN 'interesado'
        WHEN score<=potencial_hasta THEN 'potencial' ELSE 'alto' END level
    FROM stats
  )`;

const toLead = row => ({...row,recommendation:row.hasFollowUp?'Revisa el seguimiento pendiente.':
  row.level==='alto'?'Contacta al cliente y confirma su próximo paso.':
  row.inactive?'Retoma el contacto y valida si sigue interesado.':
  row.level==='potencial'?'Revisa la última operación y acuerda el próximo paso.':
  'Confirma el vehículo de interés y las preferencias de contacto.'});

export async function leadList(db,user,{level='',query='',offset=0}={}){
  const all=user.roleCode==='ADMIN',params=[all,user.id,null];
  if(level&&!leadLevels.includes(level))throw fail(400,'Clasificación inválida.');
  const [{rows},rules,policy,conversion]=await Promise.all([
    db.query(`WITH ${leadScoringCte}
      SELECT * FROM scored WHERE ($4='' OR level=$4) AND ($5='' OR name ILIKE '%'||$5||'%')
      ORDER BY score DESC,"lastActivity" DESC,id LIMIT 201 OFFSET $6`,[...params,level,query,offset]),
    all?db.query(rulesSql):null,
    all?one(db,policySql):null,
    all?db.query(`WITH ${leadScoringCte} SELECT s.level,count(o.id)::int total,
      count(o.id) FILTER(WHERE o.etapa=8 AND o.venta_id IS NOT NULL)::int won
      FROM scored s JOIN oportunidades_comerciales o ON o.cliente_id=s.id GROUP BY s.level`,params):null
  ]);
  return {items:rows.slice(0,200).map(toLead),next:rows.length>200?offset+200:null,
    ...(all?{rules:rules.rows,...policy,conversion:conversion.rows}:{})};
}

export async function leadDetail(db,user,key){
  const params=[user.roleCode==='ADMIN',user.id,key];
  const row=await one(db,`WITH ${leadScoringCte}
    SELECT s.*,coalesce(events.items,'[]') events FROM scored s
    LEFT JOIN LATERAL(SELECT jsonb_agg(to_jsonb(last) ORDER BY last.at DESC,last.id) items FROM (
      SELECT c.clave kind,CASE WHEN c."visibleReference" THEN c.id ELSE c.clave||':'||c.occurrence END id,
        c.title,c.at,c.points,c.applied
      FROM counted c WHERE c.cliente_id=s.id ORDER BY c.at DESC,c.id LIMIT 50
    ) last) events ON true`,params);
  if(!row)throw fail(404,'Cliente fuera del expediente autorizado.');
  if(row.inactive)row.events.unshift({kind:'inactividad',id:'inactividad',title:'Inactividad prolongada',
    at:row.lastActivity,points:-row.inactivePenalty,applied:true});
  return toLead(row);
}

function integer(value,min,max){
  if(!Number.isInteger(value)||value<min||value>max)throw fail(400,'Verifica los valores de puntuación y vigencia.');
  return value;
}

export async function saveLeadRules(db,user,body){
  await db.query('SELECT 1 FROM lead_scoring_politica FOR UPDATE');
  const existing=(await db.query(rulesSql)).rows;
  if(!Array.isArray(body.rules)||body.rules.length!==existing.length||
      !existing.every(e=>body.rules.filter(r=>r?.key===e.key).length===1)||
      !Array.isArray(body.thresholds)||body.thresholds.length!==3)
    throw fail(400,'Completa todas las reglas y umbrales.');
  const [cold,interested,potential]=body.thresholds.map(n=>integer(n,0,99));
  if(!(cold<interested&&interested<potential))throw fail(400,'Los umbrales deben ser crecientes.');
  const idle=integer(body.inactiveDays,1,365),idlePenalty=integer(body.inactivePenalty,0,100),
    cancellation=integer(body.cancellationPenalty,0,100);
  for(const rule of body.rules){
    if(typeof rule.enabled!=='boolean')throw fail(400,'Verifica el estado de la regla.');
    await db.query('UPDATE lead_scoring_reglas SET puntos=$2,vigencia_dias=$3,activa=$4 WHERE clave=$1',
      [rule.key,integer(rule.points,0,100),integer(rule.days,1,365),rule.enabled]);
  }
  await db.query(`UPDATE lead_scoring_politica SET frio_hasta=$1,interesado_hasta=$2,potencial_hasta=$3,
    inactividad_dias=$4,penalizacion_inactividad=$5,penalizacion_cancelacion=$6`,
    [cold,interested,potential,idle,idlePenalty,cancellation]);
  await audit(db,user.id,'lead_scoring_politica',user.id,'Reglas y clasificación comercial actualizadas');
}
