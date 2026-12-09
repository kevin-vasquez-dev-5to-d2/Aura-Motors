import { pool, one, tx } from '../db.js';
import { audit } from '../repositories/operations.js';
import { fail } from './util.js';

const open = "state IN ('Solicitado','Reservado')";
const vehicleMatch = `(o.vehicle_id IS NULL OR o.vehicle_id=v.id_vehiculo)
 AND (o.brand_id IS NULL OR o.brand_id=m.marca_id) AND (o.model_id IS NULL OR o.model_id=v.modelo_id)
 AND (o.site_id IS NULL OR o.site_id=v.sede_id)`;
export const segments = ['Nuevo','Activo','Recurrente','Alto valor','VIP','Inactivo','Reactivación'];

export async function rewardsNotice(db, customer, key, message, promotional=false) {
  await db.query(`INSERT INTO avisos_cliente(cliente_id,mensaje,origen_comercial)
    SELECT $1,$2,'rewards:'||$3 WHERE (NOT $4::boolean OR EXISTS(
      SELECT 1 FROM preferencias_usuario WHERE usuario_id=$1 AND alertas_promociones))
    AND NOT EXISTS (SELECT 1 FROM avisos_cliente WHERE cliente_id=$1 AND origen_comercial='rewards:'||$3)
    ON CONFLICT DO NOTHING`, [customer,message,key,promotional]);
}

export async function enroll(db,customer) {
  const created=await one(db,`INSERT INTO rewards_members(customer_id)
    SELECT u.id_usuario FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id
    WHERE u.id_usuario=$1 AND r.codigo='CLIENTE_VIP' AND u.activo AND u.correo_verificado AND NOT u.contacto_crm
    ON CONFLICT DO NOTHING RETURNING *`,[customer]);
  if(created)await db.query('INSERT INTO rewards_level_history(customer_id,level_id,points) VALUES($1,1,0)',[customer]);
  return created;
}

export async function lockMember(db,customer) {
  return one(db,'SELECT * FROM rewards_members WHERE customer_id=$1 FOR UPDATE',[customer]);
}

export async function refreshLevel(db,customer,previous) {
  const row=await one(db,`SELECT l.id,l.name,b.qualifying,l.benefits FROM rewards_balances b CROSS JOIN rewards_levels l
    WHERE b.customer_id=$1 AND l.threshold<=b.qualifying ORDER BY l.threshold DESC LIMIT 1`,[customer]);
  if(!row||row.id===previous)return;
  if(row.id<previous&&!(await one(db,'SELECT downgrade FROM rewards_policy')).downgrade)return;
  await db.query('UPDATE rewards_members SET level_id=$2 WHERE customer_id=$1',[customer,row.id]);
  const history=await one(db,`INSERT INTO rewards_level_history(customer_id,previous_level,level_id,points)
    VALUES($1,$2,$3,$4) RETURNING id`,[customer,previous,row.id,row.qualifying]);
  if(row.id>previous)await rewardsNotice(db,customer,'level:'+history.id,
    'Ascendiste a '+row.name+'. Consulta los beneficios de tu nivel en Aura Rewards.');
}

export async function credit(db,customer,{key,points,validDays=null,description,sale=null,campaign=null,actor=null,kind='Earn'}) {
  if(points<=0)return null;
  const member=await lockMember(db,customer);
  if(!member||member.suspended&&kind==='Earn')return null;
  const event=await one(db,`INSERT INTO rewards_ledger(customer_id,event_key,kind,available,qualifying,description,sale_id,campaign_id,actor_id,expires_at)
    VALUES($1,$2,$3,$4,$4,$5,$6,$7,$8,now()+make_interval(days=>$9))
    ON CONFLICT(event_key) DO NOTHING RETURNING id`,[customer,key,kind,points,description,sale,campaign,actor,validDays]);
  if(event){
    await refreshLevel(db,customer,member.level_id);
    await rewardsNotice(db,customer,'credit:'+event.id,description+' · +' + points.toLocaleString('es-DO')+' puntos.');
  }
  return event;
}

export async function earnActivity(db,customer,activity,origin,description,sale=null,amountRd=null) {
  const rule=await one(db,`SELECT least(1000000000,points*CASE WHEN unit_rd IS NULL THEN 1 ELSE floor($2::numeric/unit_rd) END)::int points,valid_days
    FROM rewards_rules WHERE activity=$1 AND enabled`,[activity,amountRd]);
  if(!rule)return null;
  return credit(db,customer,{key:activity+':'+origin,points:rule.points,validDays:rule.valid_days,description,sale});
}

const campaignsFor = `c.active AND c.starts_at<=now() AND c.ends_at>now()
 AND (c.min_level IS NULL OR c.min_level<=p.level_id) AND (c.segment IS NULL OR c.segment=p.segment)`;

export async function accrueSale(db,key,{historical=false,campaignContext=null}={}) {
  const sale=await one(db,`SELECT v.* FROM ventas v WHERE v.id_venta=$1
    AND NOT EXISTS(SELECT 1 FROM rewards_sale_reversals x WHERE x.sale_id=v.id_venta)`,[key]);
  if(!sale)return null;
  const customer=sale.usuario_id;
  await enroll(db,customer);
  const event=await earnActivity(db,customer,'sale',key,'Compra completada · '+sale.codigo,key,sale.precio_rd);
  if(!historical){
    const campaign=campaignContext?await one(db,`SELECT c.id,c.name,c.bonus,r.valid_days FROM rewards_campaigns c
      CROSS JOIN (SELECT $1::smallint level_id,$3::text segment) p CROSS JOIN rewards_rules r
      WHERE r.activity='sale' AND r.enabled AND c.bonus>0 AND ${campaignsFor}
      AND (c.promotion_id IS NULL OR EXISTS(SELECT 1 FROM cotizaciones q WHERE q.venta_id=$2
        AND q.datos->'promocion'->>'id'=c.promotion_id::text))
      ORDER BY c.bonus DESC,c.id LIMIT 1`,[campaignContext.level_id??1,key,campaignContext.segment]):null;
    if(campaign)await credit(db,customer,{key:'campaign:'+key,points:campaign.bonus,validDays:campaign.valid_days,
      campaign:campaign.id,sale:key,description:'Campaña · '+campaign.name});
    const referral=await one(db,`UPDATE rewards_referrals f SET sale_id=$2 FROM usuarios u,usuarios ref
      WHERE f.referred_id=$1 AND f.sale_id IS NULL AND f.created_at<=$3
      AND u.id_usuario=f.referred_id AND ref.id_usuario=f.referrer_id AND u.activo AND u.correo_verificado AND ref.activo AND ref.correo_verificado
      AND NOT u.contacto_crm AND NOT EXISTS(SELECT 1 FROM ventas WHERE usuario_id=$1 AND id_venta<>$2)
      AND (u.cedula_rnc IS NULL OR ref.cedula_rnc IS NULL OR regexp_replace(u.cedula_rnc,'[^[:alnum:]]','','g')<>regexp_replace(ref.cedula_rnc,'[^[:alnum:]]','','g'))
      AND NOT EXISTS(SELECT 1 FROM usuarios other WHERE other.id_usuario<>u.id_usuario AND other.correo_verificado
        AND (regexp_replace(other.telefono_whatsapp,'[^0-9]','','g')=regexp_replace(u.telefono_whatsapp,'[^0-9]','','g')
          OR (nullif(regexp_replace(u.cedula_rnc,'[^[:alnum:]]','','g'),'') IS NOT NULL
           AND regexp_replace(other.cedula_rnc,'[^[:alnum:]]','','g')=regexp_replace(u.cedula_rnc,'[^[:alnum:]]','','g'))))
      RETURNING f.referrer_id`,[customer,key,sale.vendido_en]);
    if(referral)await earnActivity(db,referral.referrer_id,'referral',key,'Referido con compra completada',key);
  }
  return event;
}

export async function registerReferral(db,customer,code) {
  if(!/^[0-9a-f]{24}$/.test(code||''))return;
  await db.query(`INSERT INTO rewards_referrals(referred_id,referrer_id)
    SELECT $1,m.customer_id FROM rewards_members m JOIN usuarios ref ON ref.id_usuario=m.customer_id
      JOIN usuarios u ON u.id_usuario=$1
    WHERE m.referral_code=$2 AND NOT m.suspended AND ref.activo AND ref.correo_verificado AND m.customer_id<>$1
      AND regexp_replace(ref.telefono_whatsapp,'[^0-9]','','g')<>regexp_replace(u.telefono_whatsapp,'[^0-9]','','g')
    ON CONFLICT DO NOTHING`,[customer,code]);
}

export async function releaseRedemption(db,redemption,reason,state='Liberado') {
  const item=await one(db,`UPDATE rewards_redemptions SET state=$2,note=$3,finished_at=now()
    WHERE id=$1 AND ( ${open} OR ($2='Revertido' AND state='Canjeado')) RETURNING *`,[redemption,state,reason]);
  if(!item)return null;
  await db.query(`INSERT INTO rewards_ledger(customer_id,kind,available,description,event_key,lot_id,redemption_id)
    SELECT h.customer_id,'Release',-h.available,$2,'release:'||h.id,h.lot_id,h.redemption_id
    FROM rewards_ledger h WHERE h.redemption_id=$1 AND h.kind='Hold'
    AND NOT EXISTS(SELECT 1 FROM rewards_ledger a WHERE a.lot_id=h.lot_id AND a.kind='Reverse')
    ON CONFLICT DO NOTHING`,[item.id,reason]);
  return item;
}

const closedQuote = `EXISTS(SELECT 1 FROM cotizaciones q LEFT JOIN reservas_citas a ON a.id_reserva=q.reserva_id
  WHERE q.id=rewards_redemptions.quote_id AND q.venta_id IS NULL
  AND (q.estado IN ('Cancelada','Rechazada') OR q.vence_en<=now() OR a.estado IN ('CANCELADA','EXPIRADA')))`;

export async function tidyMember(db,customer) {
  const stale=(await db.query(`SELECT id FROM rewards_redemptions WHERE customer_id=$1 AND ${open}
    AND (expires_at<=now() OR ${closedQuote})
    ORDER BY id FOR UPDATE`,[customer])).rows;
  for(const row of stale)await releaseRedemption(db,row.id,'Reserva de puntos vencida o cancelada');
  const policy=(await db.query(`SELECT id,balance FROM rewards_lots WHERE customer_id=$1 AND expires_at<=now() AND balance>0`,[customer])).rows;
  for(const lot of policy)await db.query(`INSERT INTO rewards_ledger(customer_id,kind,available,description,event_key,lot_id)
    VALUES($1,'Expire',-$2::int,'Puntos vencidos','expire:'||($3::bigint)::text||':'||coalesce((SELECT max(id)::text FROM rewards_ledger WHERE lot_id=$3),'0'),$3)
    ON CONFLICT DO NOTHING`,[customer,lot.balance,lot.id]);
}

async function debitLots(db,customer,points,{kind,key,description,redemption=null,actor=null,qualifying=false}) {
  const lots=(await db.query(`SELECT id,balance FROM rewards_lots WHERE customer_id=$1 AND balance>0
    AND (expires_at IS NULL OR expires_at>now()) ORDER BY expires_at NULLS LAST,id`,[customer])).rows;
  if(lots.reduce((sum,l)=>sum+Number(l.balance),0)<points)throw fail(409,'Saldo de puntos insuficiente.');
  let pending=points;
  for(const lot of lots){
    if(!pending)break;
    const value=Math.min(pending,Number(lot.balance));
    await db.query(`INSERT INTO rewards_ledger(customer_id,kind,available,qualifying,description,event_key,lot_id,redemption_id,actor_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[customer,kind,-value,qualifying?-value:0,description,key+':'+lot.id,lot.id,redemption,actor]);
    pending-=value;
  }
}

export async function adjustPoints(db,customer,points,reason,actor,key) {
  const m=await lockMember(db,customer);
  if(!m)throw fail(404,'Membresía no encontrada.');
  if(await one(db,`SELECT 1 FROM rewards_ledger WHERE customer_id=$1 AND event_key LIKE $2`,[customer,'adjust:'+key+'%']))return;
  if(points>0)await credit(db,customer,{key:'adjust:'+key,points,description:reason,actor,kind:'Adjust'});
  else{
    await tidyMember(db,customer);
    await debitLots(db,customer,-points,{kind:'Adjust',key:'adjust:'+key,description:reason,actor,qualifying:true});
    await refreshLevel(db,customer,m.level_id);
  }
  await audit(db,actor,'rewards_members',customer,'Ajuste Aura Rewards · '+points+' puntos · '+reason);
}

export async function vehicleRewardOptions(db,offer) {
  return (await db.query(`SELECT v.id_vehiculo id,v.titulo name FROM rewards_catalog o CROSS JOIN vehiculos v JOIN modelos m ON m.id_modelo=v.modelo_id
    WHERE o.id=$1 AND v.estado_inventario='DISPONIBLE' AND v.publicado AND ${vehicleMatch} ORDER BY v.titulo LIMIT 100`,[offer])).rows;
}

export async function catalogFor(db,customer) {
  return (await db.query(`SELECT o.id,o.name,o.description,o.category,o.points,o.min_level,o.ends_at,o.conditions,o.requires_approval,
    o.discount_pct,l.name min_level_name,
    (o.category='Vehículo' OR num_nonnulls(o.vehicle_id,o.brand_id,o.model_id,o.site_id)>0) requires_vehicle,
    eligibility.reason IS NULL eligible, eligibility.reason ineligible_reason,
    greatest(0,o.points-coalesce(p.available,0)) missing_points
    FROM rewards_catalog o JOIN rewards_levels l ON l.id=o.min_level JOIN rewards_profiles p ON p.customer_id=$1
    LEFT JOIN LATERAL (SELECT count(*) total,
      count(*) FILTER (WHERE r.customer_id=$1 AND (o.period_days IS NULL OR r.created_at>=now()-make_interval(days=>o.period_days))) mine,
      coalesce(bool_or(r.customer_id=$1 AND r.state IN ('Solicitado','Reservado')),false) has_open
      FROM rewards_redemptions r WHERE r.reward_id=o.id AND (r.state='Canjeado' OR (r.state IN('Solicitado','Reservado') AND r.expires_at>now()))) used ON true
    CROSS JOIN LATERAL (SELECT CASE
      WHEN p.suspended IS NOT FALSE THEN 'membership'
      WHEN (p.level_id>=o.min_level) IS NOT TRUE THEN 'level'
      WHEN (p.available>=o.points) IS NOT TRUE THEN 'points'
      WHEN o.stock IS NOT NULL AND used.total>=o.stock THEN 'stock'
      WHEN used.has_open THEN 'open'
      WHEN used.mine>=o.per_customer THEN 'limit'
      WHEN (o.category='Vehículo' OR num_nonnulls(o.vehicle_id,o.brand_id,o.model_id,o.site_id)>0)
        AND NOT EXISTS(SELECT 1 FROM vehiculos v JOIN modelos m ON m.id_modelo=v.modelo_id
          WHERE v.publicado AND v.estado_inventario='DISPONIBLE' AND ${vehicleMatch}) THEN 'vehicle'
    END AS reason) eligibility
    WHERE o.active AND o.starts_at<=now() AND o.ends_at>now()
    AND (NOT EXISTS(SELECT 1 FROM rewards_campaigns c WHERE c.reward_id=o.id AND c.active)
      OR EXISTS(SELECT 1 FROM rewards_campaigns c WHERE c.reward_id=o.id AND ${campaignsFor}))
    ORDER BY o.ends_at,o.name LIMIT 100`,[customer])).rows;
}

export async function requestReward(db,customer,offer,vehicle,key,actor) {
  const m=await lockMember(db,customer);
  if(!m||m.suspended)throw fail(409,'La membresía debe estar activa.');
  const replay=await one(db,'SELECT id,reward_id,vehicle_id,state FROM rewards_redemptions WHERE customer_id=$1 AND request_key=$2',[customer,key]);
  if(replay){
    if(replay.reward_id!==offer||replay.vehicle_id!==vehicle)throw fail(409,'Esta solicitud corresponde a otra recompensa.');
    return replay;
  }
  await tidyMember(db,customer);
  const item=await one(db,'SELECT * FROM rewards_catalog WHERE id=$1 FOR UPDATE',[offer]);
  if(!item)throw fail(404,'Recompensa no encontrada.');
  const available=(await catalogFor(db,customer)).find(row=>row.id===offer);
  if(!available?.eligible)throw fail(409,'Recompensa vencida, no elegible o con saldo insuficiente.');
  if(item.category==='Vehículo'&&!vehicle)throw fail(400,'Selecciona la unidad a la que aplicarás el beneficio.');
  if(vehicle){
    const applies=await one(db,`SELECT 1 FROM rewards_catalog o CROSS JOIN vehiculos v JOIN modelos m ON m.id_modelo=v.modelo_id
      WHERE o.id=$1 AND v.id_vehiculo=$2 AND v.publicado AND v.estado_inventario='DISPONIBLE' AND ${vehicleMatch}`,[offer,vehicle]);
    if(!applies)throw fail(409,'La recompensa no aplica a esta unidad.');
  }else if(item.vehicle_id||item.brand_id||item.model_id||item.site_id)throw fail(400,'Selecciona un vehículo elegible.');
  const result=await one(db,`INSERT INTO rewards_redemptions(customer_id,reward_id,vehicle_id,request_key,state,points,snapshot,requested_by,expires_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,least($9,now()+interval '30 days')) RETURNING id,state,points,expires_at`,
    [customer,offer,vehicle,key,item.requires_approval?'Solicitado':'Reservado',item.points,item,actor,item.ends_at]);
  await debitLots(db,customer,item.points,{kind:'Hold',key:'hold:'+result.id,description:'Puntos reservados · '+item.name,redemption:result.id});
  await rewardsNotice(db,customer,'requested:'+result.id,'Registramos tu solicitud de recompensa · '+item.name+'.');
  return result;
}

export async function confirmRedemption(db,customer,key,sale=null,quote=null) {
  const item=await one(db,`UPDATE rewards_redemptions SET state='Canjeado',sale_id=$3,finished_at=now()
    WHERE id=$1 AND customer_id=$2 AND state='Reservado' AND expires_at>now()
    AND quote_id IS NOT DISTINCT FROM $4::uuid RETURNING *`,[key,customer,sale,quote]);
  if(!item)throw fail(409,'La reserva de puntos venció o ya fue utilizada.');
  await db.query(`INSERT INTO rewards_ledger(customer_id,kind,available,event_key,description,redemption_id,sale_id)
    VALUES($1,'Redeem',0,'redeem:'||($2::uuid)::text,$3,$2,$4)`,[customer,key,'Recompensa utilizada · '+item.snapshot.name,sale]);
  await rewardsNotice(db,customer,'redeemed:'+key,'Canje confirmado · '+item.snapshot.name+'.');
  return item;
}

export async function bindQuoteReward(db,quote,customer,reward){
  const key=reward?.redemptionId;
  const existing=await one(db,`SELECT id,customer_id FROM rewards_redemptions WHERE quote_id=$1 AND state='Reservado'`,[quote]);
  if(!key&&!existing)return;
  const member=await lockMember(db,existing?.customer_id||customer);
  if(existing&&existing.id!==key)await releaseRedemption(db,existing.id,'La cotización dejó de utilizar la recompensa');
  if(key){
    if(!member||member.customer_id!==customer||member.suspended)throw fail(409,'Membresía no disponible.');
    const record=await one(db,`UPDATE rewards_redemptions SET quote_id=$2 WHERE id=$1 AND customer_id=$3
      AND (quote_id IS NULL OR quote_id=$2) AND state='Reservado' AND expires_at>now() RETURNING id`,[key,quote,customer]);
    if(!record)throw fail(409,'La recompensa ya está comprometida o venció.');
  }
}

export async function reverseSale(db,key,reason,actor) {
  const sale=await one(db,'SELECT id_venta FROM ventas WHERE id_venta=$1 FOR UPDATE',[key]);
  if(!sale)throw fail(404,'Venta no encontrada.');
  const fresh=await one(db,`INSERT INTO rewards_sale_reversals(sale_id,actor_id,reason) VALUES($1,$2,$3)
    ON CONFLICT DO NOTHING RETURNING sale_id`,[key,actor,reason]);
  if(!fresh)return;
  const customers=(await db.query(`SELECT customer_id FROM rewards_ledger WHERE sale_id=$1
    UNION SELECT customer_id FROM rewards_redemptions WHERE sale_id=$1 ORDER BY 1`,[key])).rows;
  for(const {customer_id:customer} of customers){
    const m=await lockMember(db,customer);
    const held=(await db.query(`SELECT DISTINCT r.id FROM rewards_redemptions r JOIN rewards_ledger h ON h.redemption_id=r.id
      JOIN rewards_ledger g ON g.id=h.lot_id WHERE r.customer_id=$1 AND
      ((r.state IN ('Solicitado','Reservado') AND g.sale_id=$2) OR (r.state='Canjeado' AND r.sale_id=$2))
      UNION SELECT id FROM rewards_redemptions WHERE customer_id=$1 AND sale_id=$2 AND state='Canjeado'`,[customer,key])).rows;
    for(const row of held){
      const record=await one(db,'SELECT state FROM rewards_redemptions WHERE id=$1',[row.id]);
      await releaseRedemption(db,row.id,'Reversión de la venta',record.state==='Canjeado'?'Revertido':'Liberado');
    }
    await tidyMember(db,customer);
    await db.query(`INSERT INTO rewards_ledger(customer_id,kind,available,qualifying,description,event_key,lot_id,sale_id,actor_id)
      SELECT g.customer_id,'Reverse',-l.balance::int,-g.qualifying,$3,'reverse:'||g.id,g.id,$2,$4
      FROM rewards_ledger g JOIN rewards_lots l USING(id) WHERE g.customer_id=$1 AND g.sale_id=$2
      ON CONFLICT DO NOTHING`,[customer,key,reason,actor]);
    await refreshLevel(db,customer,m.level_id);
    await rewardsNotice(db,customer,'reversal:'+key,'Registramos una reversión de puntos. Consulta tu historial en Aura Rewards.');
  }
  await audit(db,actor,'rewards_sale_reversals',key,reason,'INSERT');
}

export async function processRewards() {
  return tx(async db=>{
    if(!(await one(db,'SELECT pg_try_advisory_xact_lock(84721068) locked')).locked)return;
    const pending=(await db.query(`SELECT m.*, years.completed_years anniversary,
        (years.completed_years>m.anniversary_year AND anniversary.occurs_on>=dates.joined AND u.activo AND u.correo_verificado
          AND NOT m.suspended AND p.purchases>0 AND p.segment NOT IN ('Inactivo','Reactivación')) anniversary_due
      FROM rewards_members m JOIN rewards_profiles p USING(customer_id) JOIN usuarios u ON u.id_usuario=m.customer_id
      CROSS JOIN LATERAL (SELECT (now() AT TIME ZONE 'America/Santo_Domingo')::date today,
        (p.customer_since AT TIME ZONE 'America/Santo_Domingo')::date customer_since,
        (m.joined_at AT TIME ZONE 'America/Santo_Domingo')::date joined) dates
      CROSS JOIN LATERAL (SELECT extract(year FROM age(dates.today,dates.customer_since))::int AS completed_years) years
      CROSS JOIN LATERAL (SELECT (dates.customer_since+make_interval(years=>years.completed_years))::date AS occurs_on) anniversary
      WHERE EXISTS(SELECT 1 FROM rewards_lots l WHERE l.customer_id=m.customer_id AND l.balance>0 AND l.expires_at<=now()+interval '30 days')
      OR EXISTS(SELECT 1 FROM rewards_redemptions WHERE customer_id=m.customer_id AND ${open}
         AND (expires_at<=now() OR ${closedQuote}))
      OR (u.activo AND u.correo_verificado AND NOT m.suspended AND p.purchases>0 AND p.segment NOT IN ('Inactivo','Reactivación')
        AND years.completed_years>m.anniversary_year AND anniversary.occurs_on>=dates.joined)
      ORDER BY m.customer_id FOR UPDATE OF m SKIP LOCKED`)).rows;
    for(const m of pending){
      await tidyMember(db,m.customer_id);
      if(m.anniversary_due){
        await earnActivity(db,m.customer_id,'anniversary',m.customer_id+':'+m.anniversary,'Aniversario Aura Rewards');
        await db.query('UPDATE rewards_members SET anniversary_year=$2 WHERE customer_id=$1',[m.customer_id,m.anniversary]);
      }
      const lots=(await db.query(`SELECT id,balance,expires_at::date::text expires FROM rewards_lots
        WHERE customer_id=$1 AND balance>0 AND expires_at>now() AND expires_at<=now()+interval '30 days'`,[m.customer_id])).rows;
      for(const lot of lots)await rewardsNotice(db,m.customer_id,'expiry:'+lot.id,lot.balance+' puntos vencen el '+lot.expires+'.');
    }
    await db.query(`INSERT INTO avisos_cliente(cliente_id,mensaje,origen_comercial)
      SELECT p.customer_id,'Aura Rewards · '||c.name,'rewards:campaign:'||c.id FROM rewards_campaigns c
      CROSS JOIN rewards_profiles p JOIN preferencias_usuario pref ON pref.usuario_id=p.customer_id AND pref.alertas_promociones
      JOIN usuarios u ON u.id_usuario=p.customer_id AND u.activo AND u.correo_verificado
      WHERE p.joined_at IS NOT NULL AND NOT p.suspended AND ${campaignsFor}
      AND NOT EXISTS(SELECT 1 FROM avisos_cliente n WHERE n.cliente_id=p.customer_id AND n.origen_comercial='rewards:campaign:'||c.id)
      ON CONFLICT DO NOTHING`);
    await db.query(`INSERT INTO avisos_cliente(cliente_id,mensaje,origen_comercial)
      SELECT m.customer_id,'Recompensa disponible · '||o.name,'rewards:offer:'||o.id 
      FROM rewards_members m JOIN preferencias_usuario pref ON pref.usuario_id=m.customer_id AND pref.alertas_promociones
      JOIN usuarios u ON u.id_usuario=m.customer_id AND u.activo AND u.correo_verificado
      JOIN rewards_catalog o ON o.min_level<=m.level_id AND o.active AND o.starts_at<=now() AND o.ends_at>now()
      WHERE NOT m.suspended AND NOT EXISTS(SELECT 1 FROM rewards_campaigns c WHERE c.reward_id=o.id AND c.active)
      AND NOT EXISTS(SELECT 1 FROM avisos_cliente n WHERE n.cliente_id=m.customer_id AND n.origen_comercial='rewards:offer:'||o.id)
      ON CONFLICT DO NOTHING`);
  });
}

export async function memberView(db,customer,{staff=false}={}) {
  const profile=await one(db,`SELECT p.*, l.name level_name,l.benefits,l.discount_pct,l.threshold,m.number,m.referral_code,
    next_level.name next_name,next_level.threshold next_threshold,next_level.benefits next_benefits
    FROM rewards_profiles p LEFT JOIN rewards_members m USING(customer_id) LEFT JOIN rewards_levels l ON l.id=p.level_id
    LEFT JOIN LATERAL(SELECT name,threshold,benefits FROM rewards_levels WHERE id>p.level_id ORDER BY id LIMIT 1) next_level ON true
    WHERE p.customer_id=$1`,[customer]);
  if(!profile)throw fail(404,'Cliente no encontrado.');
  if(!profile.joined_at)return {member:null,purchases:profile.purchases,lastSale:profile.last_sale};
  const {name,number,joined_at,level_id,level_name,benefits,discount_pct,threshold,suspended,available,qualifying,next_name,
    next_threshold,next_benefits,referral_code,purchases,last_sale,segment}=profile;
  const catalog=await catalogFor(db,customer);
  const campaigns=await db.query(`SELECT c.id,c.name,c.description,c.ends_at,c.bonus,promo.nombre promotion FROM rewards_campaigns c
      JOIN rewards_profiles p ON p.customer_id=$1 LEFT JOIN promociones promo ON promo.id=c.promotion_id
      WHERE NOT p.suspended AND ${campaignsFor} ORDER BY c.ends_at`,[customer]);
  const history=staff?[]:(await db.query(`SELECT id,kind,available AS delta,qualifying,description,created_at,expires_at,
      sum(available) OVER(ORDER BY id) AS balance FROM rewards_ledger WHERE customer_id=$1 ORDER BY id DESC LIMIT 100`,[customer])).rows;
  const redemptions=await db.query(`SELECT id,reward_id,vehicle_id,quote_id,snapshot->>'name' name,snapshot->>'category' category,points,
      CASE WHEN ${open} AND expires_at<=now() THEN 'Vencido' ELSE state END state,created_at,expires_at,finished_at
      FROM rewards_redemptions WHERE customer_id=$1 ORDER BY created_at DESC LIMIT 100`,[customer]);
  const referrals=await db.query(`SELECT count(*)::int total,count(*) FILTER(WHERE sale_id IS NOT NULL AND NOT EXISTS(
      SELECT 1 FROM rewards_sale_reversals x WHERE x.sale_id=f.sale_id))::int converted
      FROM rewards_referrals f WHERE referrer_id=$1`,[customer]);
  const levels=await db.query(`SELECT h.id,l.name,h.points,h.created_at FROM rewards_level_history h JOIN rewards_levels l ON l.id=h.level_id
      WHERE h.customer_id=$1 ORDER BY h.id DESC LIMIT 100`,[customer]);
  return {member:{name,number,joined_at,level_id,level_name,benefits,discount_pct,threshold,suspended,available,qualifying,next_name,
    next_threshold,next_benefits,purchases,last_sale,...(staff?{segment}:{referral_code})},
    catalog,campaigns:campaigns.rows,history,redemptions:redemptions.rows,
    referrals:referrals.rows[0],levels:levels.rows};
}
