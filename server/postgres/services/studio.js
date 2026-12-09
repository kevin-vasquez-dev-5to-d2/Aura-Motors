import {one} from '../db.js';
import {id,fail} from './util.js';

export const availableOption="o.activa AND (o.disponible_desde IS NULL OR o.disponible_desde<=now()) AND (o.disponible_hasta IS NULL OR o.disponible_hasta>now())";
export const publicUnit="u.activa AND v.publicado AND v.estado_inventario='DISPONIBLE'";

export async function estimate(db,vehicleId,selections,{preview=false}={}) {
 const key=id(vehicleId);
 if(!Array.isArray(selections)||selections.length>20)throw fail(400,'Selecciona hasta 20 opciones.');
 const ids=selections.map(id);
 if(new Set(ids).size!==ids.length)throw fail(400,'Hay opciones duplicadas.');
 const v=await one(db,`SELECT v.id_vehiculo id,v.titulo,v.precio_rd,v.condicion,v.anio,u.modalidad,s.codigo_sede
  FROM studio_unidades u JOIN vehiculos v ON v.id_vehiculo=u.vehiculo_id
  JOIN sedes_ateliers s ON s.id_sede=v.sede_id
  WHERE v.id_vehiculo=$1 AND ${publicUnit}`,[key]);
 if(!v)throw fail(404,'La unidad no está habilitada para configurar.');
 const catalog=await db.query(`SELECT o.id,o.etapa,o.grupo,o.nombre,o.precio_rd,o.imagen,o.color FROM studio_opciones o
   WHERE o.vehiculo_id=$1 AND ${availableOption} AND ($2='Nuevo' OR o.accesorio) ORDER BY o.etapa,o.grupo,o.nombre`,[key,v.condicion]);
 const rules=await db.query('SELECT etapa,grupo,minimo,maximo FROM studio_reglas_grupo WHERE vehiculo_id=$1',[key]);
 const dependencies=await db.query(`SELECT d.opcion_id,d.requiere_id,r.nombre FROM studio_dependencias d
   JOIN studio_opciones r ON r.id=d.requiere_id WHERE d.vehiculo_id=$1 AND d.opcion_id=ANY($2::uuid[])`,[key,ids]);
 const selected=new Set(ids);
 const options=catalog.rows.filter(option=>selected.has(option.id));
 if(options.length!==ids.length)throw fail(409,'Una opción dejó de estar disponible para esta unidad.');
 const counts=new Map(),configured=new Map(rules.rows.map(rule=>[rule.etapa+':'+rule.grupo,rule]));
 for(const option of options){
  const group=option.etapa+':'+option.grupo.toLowerCase();
  const maximum=configured.get(group)?.maximo??1;
  const count=(counts.get(group)||0)+1;
  if(count>maximum)throw fail(409,option.grupo+' admite hasta '+maximum+' opciones.');
  counts.set(group,count);
 }
 if(ids.length>1&&await one(db,'SELECT 1 FROM studio_incompatibilidades WHERE primera=ANY($1::uuid[]) AND segunda=ANY($1::uuid[]) LIMIT 1',[ids]))throw fail(409,'Dos opciones seleccionadas son incompatibles.');
 const pending=rules.rows.filter(rule=>(counts.get(rule.etapa+':'+rule.grupo)||0)<rule.minimo)
  .map(rule=>rule.etapa+' · '+rule.grupo+': selecciona al menos '+rule.minimo+'.');
 for(const rule of dependencies.rows){
  if(!selected.has(rule.requiere_id))pending.push('La opción seleccionada requiere '+rule.nombre+'.');
 }
 if(!preview&&pending.length)throw fail(409,pending[0]);
 const cents=n=>Math.round(Number(n)*100);
 const base=cents(v.precio_rd);
 const total=options.reduce((sum,o)=>o.precio_rd===null?sum:sum+cents(o.precio_rd),base);
 return {vehiculo:v.id,titulo:v.titulo,anio:v.anio,condicion:v.condicion,modalidad:v.modalidad,sede:v.codigo_sede,
  precioBase:base/100,total:total/100,opciones:options,moneda:'RD',valida:!pending.length,pendientes:pending,
  requiereCotizacion:options.some(option=>option.precio_rd===null)};
}

export async function studioQuotation(db,user,key,customer,vehicle) {
 const row=await one(db,`SELECT c.id FROM studio_configuraciones c
   WHERE c.id=$1 AND c.cliente_id=$2 AND c.vehiculo_id=$3 AND c.estado='Solicitada'
   AND ($4='ADMIN' OR EXISTS(SELECT 1 FROM perfiles_crm p WHERE p.usuario_id=c.cliente_id AND p.asesor_id=$5)
     OR EXISTS(SELECT 1 FROM solicitudes_contacto s WHERE s.id_solicitud=c.solicitud_id AND s.asesor_asignado_id=$5))`,
   [id(key),customer,vehicle,user.roleCode,user.id]);
 if(!row)throw fail(404,'Configuración solicitada no disponible.');
 const {rows}=await db.query('SELECT opcion_id FROM studio_selecciones WHERE configuracion_id=$1',[row.id]);
 const current=await estimate(db,vehicle,rows.map(r=>r.opcion_id));
 if(current.modalidad==='Ilustrativa')throw fail(409,'La configuración ilustrativa requiere asesoramiento antes de cotizar.');
 if(current.requiereCotizacion)throw fail(409,'Confirma los precios pendientes de Aura Studio antes de emitir la cotización.');
 return current;
}

