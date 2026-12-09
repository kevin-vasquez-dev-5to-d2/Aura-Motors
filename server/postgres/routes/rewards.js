import express from 'express';
import { pool, one, tx } from '../db.js';
import { fail, id, text, amount, date, asyncRoute as a } from '../services/util.js';
import { audit } from '../repositories/operations.js';
import { enroll, lockMember, memberView, requestReward, releaseRedemption, confirmRedemption, reverseSale,
  adjustPoints, refreshLevel, accrueSale, rewardsNotice, tidyMember, segments, vehicleRewardOptions } from '../services/rewards.js';

const categories=['Vehículo','Accesorios','Mantenimiento','Preparación','Posventa','Experiencia','Atención','Promoción'];
const allow=(role,permission)=>(req,res,next)=>!req.user?next(fail(401,'Inicia sesión para continuar.')):
  req.user.roleCode===role&&(!permission||req.user.permissions.includes(permission))?next():next(fail(403,'Área restringida.'));
const rows=async(db,sql,args=[])=>(await db.query(sql,args)).rows;
const bool=value=>value===true;
function int(value,min,max){
  if(value===null||value===''||value===undefined||typeof value==='boolean'||!Number.isInteger(Number(value))||Number(value)<min||Number(value)>max)
    throw fail(400,'Introduce un número válido entre '+min+' y '+max+'.');
  return Number(value);
}
const optionalInt=(value,min,max)=>value==null||value===''?null:int(value,min,max);
function required(value,max,min=1){const result=text(value,max);if(result.length<min)throw fail(400,'Completa los campos obligatorios.');return result;}
const optionalId=v=>v?id(v):null;
const interval=b=>[date(b.starts_at),date(b.ends_at)];
async function inScope(db,user,customer){
  if(!await one(db,'SELECT 1 FROM perfiles_crm WHERE usuario_id=$1 AND asesor_id=$2 FOR SHARE',[customer,user.id]))
    throw fail(404,'Cliente fuera de la cartera.');
  return customer;
}
function claim(db,req,customer){
  return requestReward(db,customer,id(req.body.reward_id),optionalId(req.body.vehicle_id),id(req.body.request_key),req.user.id);
}

export function clientRewards(){
  const r=express.Router();r.use(allow('CLIENTE_VIP'));
  r.get('/',a(async(req,res)=>res.json(await memberView(pool,req.user.id))));
  r.post('/enroll',a(async(req,res)=>{
    await tx(db=>enroll(db,req.user.id));
    res.json(await memberView(pool,req.user.id));
  }));
  r.get('/vehicles/:id',a(async(req,res)=>{
    const key=id(req.params.id);
    if(!(await memberView(pool,req.user.id)).catalog?.some(offer=>offer.id===key))throw fail(404,'Recompensa no disponible.');
    res.json({items:await vehicleRewardOptions(pool,key)});
  }));
  r.post('/redemptions',a(async(req,res)=>res.status(201).json(await tx(db=>claim(db,req,req.user.id)))));
  r.post('/redemptions/:id/release',a(async(req,res)=>{
    await tx(async db=>{
      await lockMember(db,req.user.id);
      const key=id(req.params.id);
      const match=await one(db,`SELECT 1 FROM rewards_redemptions WHERE id=$1 AND customer_id=$2 AND quote_id IS NULL`,[key,req.user.id]);
      if(!match||!await releaseRedemption(db,key,'Cancelada por el titular'))throw fail(409,'La solicitud ya no se puede cancelar desde Mi Aura.');
      await tidyMember(db,req.user.id);
    });
    res.sendStatus(204);
  }));
  return r;
}

export function employeeRewards(){
  const r=express.Router();r.use(allow('ASESOR_CONCIERGE','clients:read'));
  r.get('/:customer',a(async(req,res)=>{
    const view=await tx(async db=>memberView(db,await inScope(db,req.user,id(req.params.customer)),{staff:true}));
    res.json(view);
  }));
  r.get('/:customer/vehicles/:id',a(async(req,res)=>{
    const key=id(req.params.id);
    const items=await tx(async db=>{
      const customer=await inScope(db,req.user,id(req.params.customer));
      if(!(await memberView(db,customer,{staff:true})).catalog?.some(offer=>offer.id===key))throw fail(404,'Recompensa no disponible.');
      return vehicleRewardOptions(db,key);
    });
    res.json({items});
  }));
  r.post('/:customer/redemptions',a(async(req,res)=>{
    const value=await tx(async db=>claim(db,req,await inScope(db,req.user,id(req.params.customer))));
    res.status(201).json(value);
  }));
  return r;
}

const historyQuery=`SELECT v.id_venta id,v.codigo,v.precio_rd,v.vendido_en,s.etiqueta_ui site,
  (SELECT qualifying FROM rewards_ledger WHERE event_key='sale:'||v.id_venta) credited,
  EXISTS(SELECT 1 FROM rewards_sale_reversals x WHERE x.sale_id=v.id_venta) reversed
  FROM ventas v JOIN sedes_ateliers s ON s.id_sede=v.sede_id WHERE v.usuario_id=$1
  ORDER BY v.vendido_en DESC LIMIT 200`;
const recordValues={
  rewards_catalog:b=>{
    if(!categories.includes(b.category))throw fail(400,'Categoría inválida.');
    const pct=amount(b.discount_pct||0);
    if(pct>100||(b.category==='Vehículo')!==(pct>0))throw fail(400,'Los descuentos porcentuales corresponden a recompensas de vehículo.');
    return {name:required(b.name,140),description:required(b.description,1200),category:b.category,
      points:int(b.points,0,1000000),min_level:int(b.min_level,1,4),starts_at:date(b.starts_at),ends_at:date(b.ends_at),
      active:bool(b.active),stock:optionalInt(b.stock,1,1000000),per_customer:int(b.per_customer,1,1000000),
      period_days:optionalInt(b.period_days,1,3650),conditions:text(b.conditions,1200),requires_approval:bool(b.requires_approval),
      stacks_with_promotion:bool(b.stacks_with_promotion),discount_pct:pct,cost_rd:amount(b.cost_rd||0),
      brand_id:optionalInt(b.brand_id,1,2147483647),model_id:optionalInt(b.model_id,1,2147483647),
      vehicle_id:optionalId(b.vehicle_id),site_id:optionalInt(b.site_id,1,2147483647)};
  },
  rewards_campaigns:b=>{
    if(b.segment&&!segments.includes(b.segment))throw fail(400,'Segmento inválido.');
    return {name:required(b.name,140),description:required(b.description,1200),min_level:optionalInt(b.min_level,1,4),
      segment:b.segment||null,promotion_id:optionalId(b.promotion_id),reward_id:optionalId(b.reward_id),
      bonus:int(b.bonus||0,0,1000000),starts_at:date(b.starts_at),ends_at:date(b.ends_at),active:bool(b.active)};
  }
};
async function saveRecord(db,table,key,body){
  const [start,end]=interval(body);
  if(Date.parse(start)>=Date.parse(end))throw fail(400,'El vencimiento debe ser posterior al inicio.');
  const data=recordValues[table](body);
  const fields=Object.keys(data);
  const params=fields.map((_,i)=>'$'+(i+1));
  const values=Object.values(data);
  if(key){
    const updated=await one(db,`UPDATE ${table} SET ${fields.map((f,i)=>f+'='+params[i]).join(',')}
      WHERE id=$${fields.length+1} RETURNING *`,[...values,key]);
    if(!updated)throw fail(404,'Registro no encontrado.');
    return updated;
  }
  return one(db,`INSERT INTO ${table}(${fields.join(',')}) VALUES(${params.join(',')}) RETURNING *`,values);
}

export function adminRewards(){
  const r=express.Router();r.use(allow('ADMIN','clients:read'));
  const write=allow('ADMIN','settings:write');
  r.get('/',a(async(req,res)=>{
    const lvl=optionalInt(req.query.level,1,4);
    const q='%'+text(req.query.q,100)+'%';
    const data=await Promise.all([
      rows(pool,`SELECT p.*, l.name level_name FROM rewards_profiles p LEFT JOIN rewards_levels l ON l.id=p.level_id
        WHERE p.name ILIKE $1 AND ($2::int IS NULL OR p.level_id=$2) ORDER BY (p.joined_at IS NULL),p.name LIMIT 100 OFFSET $3`,
        [q,lvl,optionalInt(req.query.offset,0,1000000)||0]),
      rows(pool,`SELECT l.*,count(m.customer_id)::int members FROM rewards_levels l LEFT JOIN rewards_members m ON m.level_id=l.id GROUP BY l.id ORDER BY l.id`),
      rows(pool,'SELECT * FROM rewards_rules ORDER BY activity'),one(pool,'SELECT * FROM rewards_policy'),
      one(pool,`SELECT count(*) FILTER(WHERE joined_at IS NOT NULL)::int enrolled,
         count(*) FILTER(WHERE purchases>=2)::int recurring,count(*) FILTER(WHERE segment='VIP')::int vip,
         coalesce(round(100.0*count(*) FILTER(WHERE purchases>=2)/nullif(count(*) FILTER(WHERE purchases>0),0),2),0) repurchase_rate,
         coalesce(sum(amount_rd) FILTER(WHERE purchases>=2),0) recurring_revenue,
         (SELECT coalesce(sum(available),0) FROM rewards_ledger WHERE kind='Earn') issued,
         (SELECT coalesce(-sum(available),0) FROM rewards_ledger WHERE kind='Expire') expired,
         (SELECT coalesce(sum(points),0) FROM rewards_redemptions WHERE state='Canjeado') redeemed,
         (SELECT count(*) FROM rewards_redemptions WHERE state='Canjeado') benefits_used,
         (SELECT coalesce(sum((snapshot->>'cost_rd')::numeric),0) FROM rewards_redemptions WHERE state='Canjeado') fulfillment_cost,
         (SELECT coalesce(sum(d.discount),0) FROM (SELECT DISTINCT ON(q.venta_id)
           (q.datos->'rewards'->>'discountRd')::numeric discount FROM cotizaciones q
           WHERE q.venta_id IS NOT NULL AND q.datos->'rewards'->>'discountRd' IS NOT NULL
           AND NOT EXISTS(SELECT 1 FROM rewards_sale_reversals x WHERE x.sale_id=q.venta_id)
           ORDER BY q.venta_id,q.emitida_en) d) discounts
       FROM rewards_profiles`),
      rows(pool,'SELECT * FROM rewards_catalog ORDER BY name LIMIT 250'),
      rows(pool,'SELECT * FROM rewards_campaigns ORDER BY starts_at DESC LIMIT 250'),
      rows(pool,`SELECT r.id,p.name customer,r.snapshot->>'name' reward,r.state,r.points,r.quote_id,
        r.snapshot->>'category' category,r.expires_at,r.created_at FROM rewards_redemptions r
        JOIN rewards_profiles p USING(customer_id) ORDER BY r.created_at DESC LIMIT 100`)
    ]);
    const [members,levels,rules,policy,metrics,rewards,campaigns,redemptions]=data;
    res.json({members,levels,rules,policy,metrics,rewards,campaigns,redemptions,categories,segments});
  }));
  r.get('/options',a(async(req,res)=>{
    const [brands,models,vehicles,sites,promotions]=await Promise.all([
      rows(pool,'SELECT id_marca id,nombre name FROM marcas ORDER BY nombre'),
      rows(pool,'SELECT id_modelo id,nombre name FROM modelos ORDER BY nombre'),
      rows(pool,'SELECT id_vehiculo id,titulo name FROM vehiculos ORDER BY titulo'),
      rows(pool,'SELECT id_sede id,nombre_comercial name FROM sedes_ateliers WHERE activa ORDER BY nombre_comercial'),
      rows(pool,'SELECT id,nombre name FROM promociones ORDER BY nombre')
    ]);
    res.json({brands,models,vehicles,sites,promotions});
  }));
  r.get('/members/:id',a(async(req,res)=>{
    const key=id(req.params.id);
    res.json({...await memberView(pool,key),sales:await rows(pool,historyQuery,[key])});
  }));
  r.post('/members/:id/enroll',write,a(async(req,res)=>{
    const key=id(req.params.id);
    await tx(async db=>{
      if(await enroll(db,key))await audit(db,req.user.id,'rewards_members',key,'Incorporación administrativa','INSERT');
      if(!await lockMember(db,key))throw fail(409,'Se requiere una cuenta de cliente activa y verificada.');
    });
    res.sendStatus(204);
  }));
  r.post('/members/:id/adjust',write,a(async(req,res)=>{
    const key=id(req.params.id), points=int(req.body.points,-1000000,1000000);
    if(points===0)throw fail(400,'Indica un ajuste distinto de cero.');
    await tx(db=>adjustPoints(db,key,points,required(req.body.reason,240,5),req.user.id,id(req.body.request_key)));
    res.sendStatus(204);
  }));
  r.post('/members/:id/suspend',write,a(async(req,res)=>{
    const key=id(req.params.id),reason=required(req.body.reason,240,5);
    if(typeof req.body.suspended!=='boolean')throw fail(400,'Estado inválido.');
    await tx(async db=>{
      if(!await lockMember(db,key))throw fail(404,'Membresía no encontrada.');
      await db.query('UPDATE rewards_members SET suspended=$2,suspension_reason=$3 WHERE customer_id=$1',[key,req.body.suspended,reason]);
      if(req.body.suspended){
        const releases=await rows(db,"SELECT id FROM rewards_redemptions WHERE customer_id=$1 AND state IN ('Solicitado','Reservado')",[key]);
        for(const item of releases)await releaseRedemption(db,item.id,'Membresía suspendida');
      }
      await audit(db,req.user.id,'rewards_members',key,reason);
    });
    res.sendStatus(204);
  }));
  r.post('/members/:id/backfill',write,a(async(req,res)=>{
    const key=id(req.params.id),reason=required(req.body.reason,240,5),sales=req.body.sales;
    if(!Array.isArray(sales)||sales.length===0||sales.length>200)throw fail(400,'Selecciona ventas del historial para importar.');
    const count=await tx(async db=>{
      await enroll(db,key);
      if(!await lockMember(db,key))throw fail(409,'Se requiere una cuenta de cliente activa y verificada.');
      let credited=0;
      for(const sale of [...new Set(sales.map(id))]){
        if(!await one(db,'SELECT 1 FROM ventas WHERE id_venta=$1 AND usuario_id=$2',[sale,key]))throw fail(400,'La venta no corresponde al cliente.');
        if(await accrueSale(db,sale,{historical:true}))credited++;
      }
      await audit(db,req.user.id,'rewards_members',key,'Incorporación histórica · '+credited+' ventas · '+reason);
      return credited;
    });
    res.json({credited:count});
  }));
  r.post('/sales/:id/reverse',write,a(async(req,res)=>{
    await tx(db=>reverseSale(db,id(req.params.id),required(req.body.reason,240,5),req.user.id));
    res.sendStatus(204);
  }));
  r.patch('/rules/:activity',write,a(async(req,res)=>{
    const b=req.body,key=req.params.activity;
    const result=await tx(async db=>{
      if(!(await db.query(`UPDATE rewards_rules SET points=$2,unit_rd=$3,valid_days=$4,enabled=$5 WHERE activity=$1`,
        [key,int(b.points,0,1000000),key==='sale'?amount(b.unit_rd,1):null,optionalInt(b.valid_days,1,3650),bool(b.enabled)])).rowCount)
        throw fail(404,'Actividad inválida.');
      await audit(db,req.user.id,'rewards_rules',null,'Regla actualizada · '+key);
      return {ok:true};
    });
    res.json(result);
  }));
  r.put('/levels',write,a(async(req,res)=>{
    if(!Array.isArray(req.body.levels)||req.body.levels.length!==4)throw fail(400,'Completa los cuatro niveles.');
    const levels=req.body.levels.map((level,index)=>{
      if(!Array.isArray(level.benefits)||level.benefits.length>12)throw fail(400,'Introduce hasta doce beneficios por nivel.');
      const pct=amount(level.discount_pct);
      if(pct>100)throw fail(400,'Porcentaje de descuento inválido.');
      return {id:index+1,name:required(level.name,80),threshold:int(level.threshold,0,1000000000),pct,
        benefits:level.benefits.map(value=>required(value,160))};
    });
    if(levels[0].threshold!==0||levels.slice(1).some((l,i)=>l.threshold<=levels[i].threshold))
      throw fail(400,'El primer nivel comienza en cero y los siguientes deben ascender.');
    await tx(async db=>{
      const members=await rows(db,'SELECT customer_id,level_id FROM rewards_members ORDER BY customer_id FOR UPDATE');
      await db.query('SET CONSTRAINTS ALL DEFERRED');
      for(const l of levels)await db.query('UPDATE rewards_levels SET name=$2,threshold=$3,discount_pct=$4,benefits=$5 WHERE id=$1',
        [l.id,l.name,l.threshold,l.pct,JSON.stringify(l.benefits)]);
      await db.query('UPDATE rewards_policy SET downgrade=$1',[bool(req.body.downgrade)]);
      for(const m of members)await refreshLevel(db,m.customer_id,m.level_id);
      await audit(db,req.user.id,'rewards_levels',null,'Niveles Aura Rewards configurados');
    });
    res.sendStatus(204);
  }));
  r.put('/policy',write,a(async(req,res)=>{
    const b=req.body, margin=amount(b.margin_pct),high=amount(b.high_value_rd,1),vip=amount(b.vip_value_rd,high);
    if(margin>99)throw fail(400,'El margen debe estar entre 0% y 99%.');
    await tx(async db=>{
      await db.query('UPDATE rewards_policy SET margin_pct=$1,inactive_days=$2,high_value_rd=$3,vip_value_rd=$4',
        [margin,int(b.inactive_days,30,3650),high,vip]);
      await audit(db,req.user.id,'rewards_policy',null,'Política Aura Rewards configurada');
    });
    res.sendStatus(204);
  }));
  for(const [path,table] of [['rewards','rewards_catalog'],['campaigns','rewards_campaigns']]){
    const save=async(req,res)=>{
      const item=await tx(async db=>{
        const key=req.params.id?id(req.params.id):null;
        const record=await saveRecord(db,table,key,req.body);
        await audit(db,req.user.id,table,record.id,'Registro Aura Rewards '+(key?'actualizado':'creado'),key?'UPDATE':'INSERT');
        return record;
      });
      res.status(req.params.id?200:201).json(item);
    };
    r.post('/'+path,write,a(save));r.put('/'+path+'/:id',write,a(save));
  }
  r.post('/redemptions/:id',write,a(async(req,res)=>{
    await tx(async db=>{
      const key=id(req.params.id), action=req.body.action, reason=required(req.body.reason,240,5);
      const initial=await one(db,'SELECT customer_id FROM rewards_redemptions WHERE id=$1',[key]);
      if(!initial)throw fail(404,'Canje no encontrado.');
      const member=await lockMember(db,initial.customer_id);
      const item=await one(db,'SELECT * FROM rewards_redemptions WHERE id=$1 FOR UPDATE',[key]);
      if(action==='release'){
        if(!await releaseRedemption(db,key,reason))throw fail(409,'Canje cerrado.');
        await tidyMember(db,item.customer_id);
      }else if(member.suspended)throw fail(409,'Membresía suspendida.');
      else if(action==='approve'){
        if(!await one(db,'SELECT 1 FROM rewards_catalog WHERE id=$1 AND active AND starts_at<=now() AND ends_at>now()',[item.reward_id]))
          throw fail(409,'La recompensa está desactivada o vencida.');
        const approved=await one(db,`UPDATE rewards_redemptions SET state='Reservado',approved_by=$2,note=$3
          WHERE id=$1 AND state='Solicitado' AND expires_at>now() RETURNING id`,[key,req.user.id,reason]);
        if(!approved)throw fail(409,'Canje no disponible para autorización.');
        await rewardsNotice(db,item.customer_id,'approved:'+key,'Tu recompensa está autorizada · '+item.snapshot.name+'.');
      }else if(action==='complete'&&item.snapshot.category!=='Vehículo')await confirmRedemption(db,item.customer_id,key);
      else throw fail(409,'Los beneficios de vehículo se confirman al cerrar la venta.');
      await audit(db,req.user.id,'rewards_redemptions',key,reason);
    });
    res.sendStatus(204);
  }));
  return r;
}
