import express from 'express';
import {pool,tx} from '../db.js';
import {authenticated,perm} from '../middleware/auth.js';
import {asyncRoute as route,fail,id} from '../services/util.js';
import {answerExperience,clientExperience,createClaim,staffExperience,updateClaim} from '../services/aura-experience.js';

export function experienceRoutes(role){
  const r=express.Router(),client=role==='CLIENTE_VIP';
  r.use(authenticated,(req,res,next)=>req.user.roleCode===role?next():next(fail(403,'Área de experiencia restringida.')),
    perm(client?'atencion:propia':'atencion:gestionar'),(req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
  if(client){
    r.get('/',route(async(req,res)=>res.json(await clientExperience(pool,req.user.id))));
    r.post('/encuestas/:id/responder',route(async(req,res)=>{
      await tx(db=>answerExperience(db,req.user.id,id(req.params.id),req.body));res.sendStatus(204);
    }));
    r.post('/reclamaciones',route(async(req,res)=>res.status(201).json(await tx(db=>createClaim(db,req.user.id,req.body)))));
  }else{
    r.get('/',route(async(req,res)=>{
      const from=parseDay(req.query.from),to=parseDay(req.query.to);
      const site=req.query.site==null||req.query.site===''?null:Number(req.query.site);
      if((from&&to&&from>to)||(site!==null&&(!Number.isSafeInteger(site)||site<1||site>2147483647)))
        throw fail(400,'Período o atelier no válido.');
      res.json(await staffExperience(pool,req.user,{from,to,site}));
    }));
    r.patch('/reclamaciones/:id',route(async(req,res)=>{
      await tx(db=>updateClaim(db,req.user,id(req.params.id),req.body));res.sendStatus(204);
    }));
  }
  return r;
}
function parseDay(value){
  if(value==null||value==='')return null;
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||
    new Date(value).toISOString().slice(0,10)!==value||value.startsWith('0000'))throw fail(400,'Fecha inválida.');
  return value;
}
