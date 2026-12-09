import express from 'express';
import { createHash, randomUUID } from 'node:crypto';
import { one, pool, tx } from './db.js';
import { perm } from './middleware/auth.js';
import { asyncRoute as route, fail, id } from './services/util.js';
import { availableOption, estimate, publicUnit } from './services/studio.js';
import { settings, notify } from './repositories/operations.js';

const modelsSQL = `SELECT v.id_vehiculo id,v.titulo AS title,v.anio AS "year",v.condicion AS "condition",v.precio_rd AS "basePriceRd",
   u.modalidad AS "availabilityNote",m.nombre model,b.nombre brand,
   coalesce((SELECT array_agg(i.url ORDER BY i.es_principal DESC,i.orden,i.id_imagen) FROM vehiculo_imagenes i WHERE i.vehiculo_id=v.id_vehiculo),'{}') gallery
   FROM studio_unidades u JOIN vehiculos v ON v.id_vehiculo=u.vehiculo_id
   JOIN modelos m ON m.id_modelo=v.modelo_id JOIN marcas b ON b.id_marca=m.marca_id
   WHERE ${publicUnit}`;
const modelDto = m => ({...m, version:'', image:m.gallery[0]||'/assets/images/hero-poster.webp', basePriceRd:Number(m.basePriceRd)});
const stage = { Exterior:'EXTERIOR', Interior:'INTERIOR', Tecnología:'EQUIPAMIENTO' };
const selected = o => ({optionId:o.id,id:o.id,name:o.nombre,priceRd:o.precio_rd===null?null:Number(o.precio_rd),stage:stage[o.etapa]});
const totals = result => ({
  modelId:result.vehiculo,modelName:result.titulo,basePriceRd:result.precioBase,totalPriceRd:result.total,
  optionsTotalRd:Math.round((result.total-result.precioBase)*100)/100,selectedOptions:result.opciones.map(selected),
  requiresQuote:result.opciones.some(option=>option.precio_rd===null),
  valid:result.valida, violations:result.pendientes.map(message=>({message}))
});
const digest = token => createHash('sha256').update(token).digest('hex');

export function studioWebRoutes() {
  const r=express.Router();
  r.get('/modelos',route(async(req,res)=>{
    const {rows}=await pool.query(modelsSQL+" ORDER BY (u.modalidad='Instalación en inventario') DESC,b.nombre,m.nombre,v.anio DESC,v.titulo");
    res.json({models:rows.map(modelDto)});
  }));
  r.get('/opciones',route(async(req,res)=>{
    const key=id(req.query.modelId), model=await one(pool,modelsSQL+' AND v.id_vehiculo=$1',[key]);
    if(!model)throw fail(404,'Modelo no disponible para configurar.');
    const [{rows:options},{rows:constraints},config]=await Promise.all([
      pool.query(`SELECT o.id,o.etapa,o.grupo,o.nombre,o.precio_rd,o.color FROM studio_opciones o
        WHERE o.vehiculo_id=$1 AND ${availableOption} AND ($2='Nuevo' OR o.accesorio) ORDER BY o.etapa,o.grupo,o.nombre`,[key,model.condition]),
      pool.query('SELECT etapa,grupo,minimo,maximo FROM studio_reglas_grupo WHERE vehiculo_id=$1',[key]),settings()
    ]);
    const groups=new Map();
    for(const o of options){
      const id=o.etapa+':'+o.grupo.toLowerCase();
      if(!groups.has(id)){
        const rule=constraints.find(x=>x.etapa===o.etapa&&x.grupo===o.grupo.toLowerCase());
        groups.set(id,{id,name:o.grupo,stage:stage[o.etapa],minSelect:rule?.minimo??0,maxSelect:rule?.maximo??1,options:[]});
      }
      groups.get(id).options.push({...selected(o),swatchHex:o.color});
    }
    res.json({model:modelDto(model),groups:[...groups.values()],rules:constraints.map(x=>({
      message:x.etapa+' · '+x.grupo+' ('+x.minimo+'–'+x.maximo+')'
    })),referenceInterestRate:config.referenceInterestRate});
  }));
  r.post('/calcular',route(async(req,res,next)=>{
    if(!req.body.modelId)return next();
    const result=await estimate(pool,req.body.modelId,req.body.selectedOptionIds??[],{preview:true});
    res.json(totals(result));
  }));
  r.get('/compartido/:token',route(async(req,res)=>{
    const token=id(req.params.token);
    const record=await one(pool,`SELECT id,estimacion,creado_en FROM studio_configuraciones
     WHERE compartir_hash=$1 AND compartir_hasta>now() AND estado<>'Archivada'`,[digest(token.toLowerCase())]);
    if(!record)throw fail(404,'Enlace compartido no disponible.');
    res.json({sharedConfiguration:{...totals(record.estimacion),code:record.id,createdAt:record.creado_en}});
  }));
  return r;
}

export function studioClientRoutes() {
  const r=express.Router();
  r.use(perm('studio:configurar'));
  r.get('/',route(async(req,res)=>{
    const {rows}=await pool.query(`SELECT c.id,c.estado,c.estimacion,c.creado_en,c.actualizado_en,
      (SELECT imagen.url FROM vehiculo_imagenes imagen WHERE imagen.vehiculo_id=c.vehiculo_id
        ORDER BY imagen.es_principal DESC,imagen.orden LIMIT 1) image
      FROM studio_configuraciones c WHERE c.cliente_id=$1 AND c.estado<>'Archivada' ORDER BY c.actualizado_en DESC LIMIT 100`,[req.user.id]);
    res.json({configurations:rows.map(c=>({...totals(c.estimacion),id:c.id,code:c.id,status:c.estado,image:c.image,createdAt:c.creado_en,updatedAt:c.actualizado_en}))});
  }));
  r.get('/:id',route(async(req,res)=>{
    const record=await one(pool,`SELECT id,estimacion FROM studio_configuraciones
      WHERE id=$1 AND cliente_id=$2 AND estado<>'Archivada'`,[id(req.params.id),req.user.id]);
    if(!record)throw fail(404,'Configuración guardada no disponible.');
    res.json({configuration:{...totals(record.estimacion),code:record.id}});
  }));
  r.post('/',route(async(req,res)=>{
    const token=randomUUID();
    const configuration=await tx(async db=>{
      const selection=req.body.selectedOptionIds??[];
      const result=await estimate(db,req.body.modelId,selection);
      const record=await one(db,`INSERT INTO studio_configuraciones(cliente_id,vehiculo_id,nombre,estimacion,compartir_hash,compartir_hasta)
        VALUES($1,$2,$3,$4,$5,now()+interval '30 days') RETURNING id,estado,creado_en`,
      [req.user.id,result.vehiculo,result.titulo.slice(0,100),result,digest(token)]);
      await db.query('INSERT INTO studio_selecciones(configuracion_id,opcion_id) SELECT $1,unnest($2::uuid[])',[record.id,selection]);
      if(req.body.convertToInquiry===true){
        const inquiry=await one(db,`CALL sp_crear_solicitud_contacto($1::text,$2::varchar,NULL,NULL,$3::uuid,$4::varchar,
          'INFORMACION'::enum_tipo_solicitud,$5::text)`,[req.accessToken,result.sede,result.vehiculo,'Aura Studio',
          'Configuración '+record.id+' · '+result.titulo+' · '+result.opciones.map(option=>option.nombre).join(', ')
            +' · '+(result.requiereCotizacion?'Subtotal conocido RD$ ':'Estimación RD$ ')+result.total]);
        await db.query("UPDATE studio_configuraciones SET estado='Solicitada',solicitud_id=$2 WHERE id=$1",[record.id,inquiry.p_solicitud_id]);
        await notify(db,'inquiry','Configuración de Aura Studio',inquiry.p_codigo_seguimiento,'consultas',inquiry.p_solicitud_id);
        await db.query('INSERT INTO correo_consultas_pendiente(solicitud_id) VALUES ($1)',[inquiry.p_solicitud_id]);
        record.estado='Solicitada';
      }
      return {...totals(result),id:record.id,code:record.id,status:record.estado,shareToken:token,createdAt:record.creado_en};
    });
    res.status(201).json({configuration});
  }));
  r.delete('/:id',route(async(req,res)=>{
    const record=await one(pool,`UPDATE studio_configuraciones SET estado='Archivada',compartir_hash=NULL,compartir_hasta=NULL,actualizado_en=now()
      WHERE id=$1 AND cliente_id=$2 AND estado='Borrador' RETURNING id`,[id(req.params.id),req.user.id]);
    if(!record)throw fail(409,'Solo se pueden archivar configuraciones propias en borrador.');
    res.json({ok:true});
  }));
  return r;
}
