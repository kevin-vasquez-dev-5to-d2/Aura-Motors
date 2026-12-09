import express from 'express';
import {tx} from '../db.js';
import {authenticated,perm} from '../middleware/auth.js';
import {asyncRoute as route,fail} from '../services/util.js';
import {automationSnapshot,runAutomation,updateAutomation} from '../services/aura-automations.js';

export function automationRoutes(){
  const r=express.Router();
  r.use(authenticated,(req,res,next)=>req.user.roleCode==='ADMIN'?next():next(fail(403,'Área administrativa.')),
    perm('settings:read'),(req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
  r.get('/',route(async(req,res)=>res.json(await automationSnapshot())));
  r.patch('/:key',perm('settings:write'),route(async(req,res)=>{
    await tx(db=>updateAutomation(db,req.params.key,req.user.id,req.body));res.sendStatus(204);
  }));
  r.post('/:key/run',perm('settings:write'),route(async(req,res)=>{
    const result=await runAutomation(req.params.key,req.user.id);
    if(!result)throw fail(409,'La automatización está inactiva, ocupada o no existe.');
    res.json(result);
  }));
  return r;
}
