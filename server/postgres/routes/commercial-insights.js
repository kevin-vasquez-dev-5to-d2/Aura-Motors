import express from 'express';
import { pool, tx } from '../db.js';
import { authenticated, perm } from '../middleware/auth.js';
import { asyncRoute as route,fail,id,text } from '../services/util.js';
import { leadDetail,leadList,saveLeadRules } from '../services/lead-scoring.js';
import { customer360 } from '../services/customer-360.js';
import { businessIntelligence } from '../services/aura-intelligence.js';

export function commercialInsightsRoutes(role){
  const r=express.Router();
  r.use(authenticated,(req,res,next)=>req.user.roleCode===role?next():next(fail(403,'Área comercial restringida.')),
    perm('clients:read'),(req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
  r.get('/leads',route(async(req,res)=>{
    const offset=Number(req.query.offset??0);
    if(!Number.isSafeInteger(offset)||offset<0||offset>100000)throw fail(400,'Página inválida.');
    res.json(await leadList(pool,req.user,{level:text(req.query.level,20),query:text(req.query.q,100),offset}));
  }));
  r.get('/leads/:id',route(async(req,res)=>res.json(await leadDetail(pool,req.user,id(req.params.id)))));
  r.get('/clientes/:id',route(async(req,res)=>{
    const key=id(req.params.id);
    const payload=await tx(async db=>{
      await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const dossier=await customer360(db,req.user,key,{cursor:req.query.cursor,limit:req.query.limit});
      return {...dossier,lead:await leadDetail(db,req.user,key)};
    });
    res.json(payload);
  }));
  if(role==='ADMIN'){
    r.get('/company',perm('reports:read'),route(async(req,res)=>{
      const days=Number(req.query.days??90),site=req.query.site?Number(req.query.site):null;
      if(!Number.isInteger(days)||days<1||days>730||(site!==null&&(!Number.isSafeInteger(site)||site<1||site>2147483647)))
        throw fail(400,'Período o atelier no válido.');
      res.json(await businessIntelligence(pool,{days,site,costs:req.user.permissions.includes('rentabilidad:leer')}));
    }));
    r.put('/lead-rules',perm('settings:write'),route(async(req,res)=>{
      await tx(db=>saveLeadRules(db,req.user,req.body));
      res.sendStatus(204);
    }));
  }
  return r;
}
