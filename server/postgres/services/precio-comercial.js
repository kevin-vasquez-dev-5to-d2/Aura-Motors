import { one } from '../db.js';
import { fail, id } from './util.js';

export async function commercialPrices(db, vehicleIds) {

    const { rows } = await db.query(`
        SELECT
            v.id_vehiculo,
            v.precio_rd,
            v.publicado,
            v.estado_inventario,

            CASE
                WHEN v.publicado
                    AND v.estado_inventario = 'DISPONIBLE'
                    AND promo.precio_oferta > 0
                    AND promo.precio_oferta < v.precio_rd
                THEN promo.precio_oferta
                ELSE v.precio_rd
            END AS precio_comercial_rd,

            promo.promocion_id,
            promo.nombre AS promocion_nombre,
            promo.condiciones AS promocion_condiciones,
            promo.fin AS promocion_fin

        FROM vehiculos v

        LEFT JOIN LATERAL (

            SELECT
                a.promocion_id,
                a.nombre,
                a.condiciones,
                a.fin,
                a.precio_oferta

            FROM vw_promociones_aplicables a

            JOIN promociones p
                ON p.id = a.promocion_id

            WHERE a.vehiculo_id = v.id_vehiculo

            ORDER BY
                p.prioridad DESC,
                a.precio_oferta ASC,
                a.promocion_id

            LIMIT 1

        ) promo ON TRUE

        WHERE v.id_vehiculo = ANY($1::uuid[])

    `, [vehicleIds]);

    return new Map(
        rows.map(v => [v.id_vehiculo, v])
    );

}

export async function retailLoyalty(db,{customer,vehicle,commercial,promotion,choice,quote=null,manual=false,currency='RD'}){
    if(choice==='none')return null;
    const explicit=Boolean(choice);
    if(manual||currency!=='RD'){
        if(explicit)throw fail(409,'El beneficio Aura Rewards debe cotizarse en RD$ y sin otro descuento manual.');
        return null;
    }
    const terms=await one(db,`SELECT l.name,l.discount_pct,p.margin_pct,m.suspended,
      v.publicado,v.estado_inventario,f.adquisicion,f.costo_total
      FROM rewards_members m JOIN rewards_levels l ON l.id=m.level_id
      CROSS JOIN rewards_policy p CROSS JOIN vehiculos v LEFT JOIN vw_rentabilidad_vehiculos f ON f.id=v.id_vehiculo
      WHERE m.customer_id=$1 AND v.id_vehiculo=$2`,[customer,vehicle]);
    const unavailable=()=>{if(explicit)throw fail(409,'El beneficio no está disponible con el nivel, promoción o margen de esta unidad.');return null;};
    if(!commercial||!terms||terms.suspended||!terms.publicado||terms.estado_inventario!=='DISPONIBLE'
      ||!(Number(terms.adquisicion)>0)||!(Number(terms.costo_total)>0))return unavailable();
    let redemption;
    if(explicit){
        redemption=await one(db,`SELECT r.id,r.snapshot,r.expires_at,o.stacks_with_promotion,o.discount_pct FROM rewards_redemptions r
          JOIN rewards_catalog o ON o.id=r.reward_id JOIN rewards_members m USING(customer_id) JOIN vehiculos v ON v.id_vehiculo=r.vehicle_id
          JOIN modelos model ON model.id_modelo=v.modelo_id
          WHERE r.id=$1 AND r.customer_id=$2 AND r.vehicle_id=$3 AND (r.quote_id IS NULL OR r.quote_id=$4)
           AND r.state='Reservado' AND r.expires_at>now() AND o.active AND o.starts_at<=now() AND o.ends_at>now()
           AND o.min_level<=m.level_id AND r.snapshot->>'category'='Vehículo'
           AND (o.vehicle_id IS NULL OR o.vehicle_id=v.id_vehiculo) AND (o.site_id IS NULL OR o.site_id=v.sede_id)
           AND (o.model_id IS NULL OR o.model_id=v.modelo_id) AND (o.brand_id IS NULL OR o.brand_id=model.marca_id)`,
          [id(choice),customer,vehicle,quote]);
        if(!redemption)return unavailable();
    }
    if(promotion&&(!redemption?.snapshot.stacks_with_promotion||!redemption.stacks_with_promotion
      ||/no\s+(?:(?:es|son)\s+)?acumulabl|no\s+se\s+acumula/i.test(promotion.condiciones||'')))return unavailable();
    const cap=Number(terms.discount_pct);
    const rate=Math.min(cap,Number(redemption?.snapshot.discount_pct??cap),Number(redemption?.discount_pct??cap));
    const base=Number(promotion?commercial.precio_comercial_rd:commercial.precio_rd);
    const floor=Math.max(100000,Math.ceil(Number(terms.costo_total)/(1-Number(terms.margin_pct)/100)*100)/100);
    const desired=Math.floor(base*rate+1e-7);
    const discountCents=Math.min(desired,Math.round((base-floor)*100));
    if(!Number.isSafeInteger(discountCents)||discountCents<=0||(redemption&&discountCents<desired))return unavailable();
    return {name:redemption?.snapshot.name||terms.name,discountRd:discountCents/100,points:redemption?.snapshot.points||0,
      redemptionId:redemption?.id||null,expiresAt:redemption?.expires_at||null,conditions:redemption?.snapshot.conditions||''};
}
