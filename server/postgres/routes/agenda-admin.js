import express from 'express';
import {pool,one} from '../db.js';
import {authenticated} from '../middleware/auth.js';
import {asyncRoute as route,fail,id,text} from '../services/util.js';

const router=express.Router();
router.use(authenticated,(req,res,next)=>req.user.roleCode==='ADMIN'?next():next(fail(403,'La configuración de agenda requiere administración.')));

router.get('/',route(async(req,res)=>{
 const [sites,staff,blocks]=await Promise.all([
   pool.query('SELECT id_sede id,nombre_comercial nombre FROM sedes_ateliers WHERE activa ORDER BY nombre'),
   pool.query(`SELECT u.id_usuario id,u.nombre_completo nombre FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id
     WHERE u.activo AND r.codigo IN ('ASESOR_CONCIERGE','INSPECTOR_TECNICO') ORDER BY nombre`),
   pool.query(`SELECT e.id,e.desde,e.hasta,e.motivo,coalesce(s.nombre_comercial,u.nombre_completo) AS nombre
     FROM excepciones_agenda e LEFT JOIN sedes_ateliers s ON s.id_sede=e.sede_id
     LEFT JOIN usuarios u ON u.id_usuario=e.asesor_id WHERE e.cancelado_en IS NULL AND e.hasta>now()
     ORDER BY e.desde LIMIT 200`)
 ]);
 res.json({sedes:sites.rows,personal:staff.rows,bloqueos:blocks.rows});
}));

function localDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))throw fail(400,'Indica una fecha y hora válidas.');
 const parsed=new Date(value+'-04:00');
 if(!Number.isFinite(parsed.getTime())||new Date(parsed.getTime()-14400000).toISOString().slice(0,16)!==value)throw fail(400,'Indica una fecha y hora válidas.');
 return parsed;
}

router.post('/',route(async(req,res)=>{
 const {ambito,destino}=req.body;
 if(!['sede','personal'].includes(ambito))throw fail(400,'Selecciona el ámbito del bloqueo.');
 const sede=ambito==='sede'?Number(destino):null, asesor=ambito==='personal'?id(destino):null;
 if(sede!==null&&(!Number.isInteger(sede)||sede<1||sede>2147483647))throw fail(400,'Selecciona una sede.');
 const desde=localDate(req.body.desde),hasta=localDate(req.body.hasta),motivo=text(req.body.motivo,140);
 if(hasta<=desde||hasta<=new Date()||!motivo)throw fail(400,'Indica un intervalo vigente y su motivo.');
 const row=await one(pool,`INSERT INTO excepciones_agenda(sede_id,asesor_id,desde,hasta,motivo,registrado_por)
   SELECT $1,$2,$3,$4,$5,$6
   WHERE ($1::int IS NULL OR EXISTS(SELECT 1 FROM sedes_ateliers WHERE id_sede=$1 AND activa))
   AND ($2::uuid IS NULL OR EXISTS(SELECT 1 FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id
     WHERE u.id_usuario=$2 AND u.activo AND r.codigo IN ('ASESOR_CONCIERGE','INSPECTOR_TECNICO')))
   RETURNING id`,[sede,asesor,desde,hasta,motivo,req.user.id]);
 if(!row)throw fail(404,'El destino del bloqueo no está disponible.');
 res.status(201).json(row);
}));

router.delete('/:id',route(async(req,res)=>{
 const row=await one(pool,`UPDATE excepciones_agenda SET cancelado_en=now(),cancelado_por=$2
   WHERE id=$1 AND cancelado_en IS NULL RETURNING id`,[id(req.params.id),req.user.id]);
 if(!row)throw fail(404,'Bloqueo no disponible.');
 res.sendStatus(204);
}));

export default router;
