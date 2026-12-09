import express from 'express';
import { one, pool, tx } from './db.js';
import { authenticated, perm } from './middleware/auth.js';
import { asyncRoute as route, fail, id, text } from './services/util.js';
import { notify } from './repositories/operations.js';
import { concierge, reservationActive } from './services/reservation-advisor.js';

const messageLimit=2000;

export function messagesRoutes(context) {
  const r=express.Router();
  const isClient=context==='client';
  const isAdmin=context==='admin';
  const scope=isClient?'cliente_id':isAdmin?null:'asesor_id';
  r.use(authenticated,perm(isClient?'atencion:propia':'atencion:gestionar'));
  r.get('/',route(async(req,res)=>{
    const account=req.user.id;
    const {rows:threads}=await pool.query(`WITH history AS (
      SELECT ${isClient?'asesor_id':'cliente_id'} AS counterpart,cliente_id,asesor_id,min(enviado_en) fecha
      FROM mensajes_cliente WHERE conversacion_id IS NULL AND (${scope?' '+scope+'=$1':'$1::uuid IS NOT NULL'})
      GROUP BY cliente_id,asesor_id
    ), threads AS (
      SELECT c.id::text id,c.id origin,c.cliente_id,c.asesor_id,c.asunto,c.creada_en
      FROM conversaciones_cliente c WHERE ${scope?'c.'+scope+'=$1':'$1::uuid IS NOT NULL'}
      UNION ALL
      SELECT 'legacy-'||cliente_id||'-'||asesor_id,NULL,cliente_id,asesor_id,'Conversación con el asesor',fecha FROM history
    )
    SELECT t.id,left(t.id,8) code,t.asunto subject,c.nombre_completo AS "clientName",a.nombre_completo AS "advisorName",
    coalesce(history.fecha,t.creada_en) AS "updatedAt",'Abierta' status,coalesce(history.messages,'[]') messages
    FROM threads t JOIN usuarios c ON c.id_usuario=t.cliente_id JOIN usuarios a ON a.id_usuario=t.asesor_id
    LEFT JOIN LATERAL (
      SELECT max(enviado_en) fecha,jsonb_agg(jsonb_build_object('id',id,'senderName',nombre,'senderRole',rol,
        'body',contenido,'createdAt',enviado_en) ORDER BY enviado_en,id) messages FROM (
        SELECT m.id,m.contenido,m.enviado_en,u.nombre_completo nombre,r.codigo rol
        FROM mensajes_cliente m JOIN usuarios u ON u.id_usuario=m.autor_id JOIN roles r ON r.id_rol=u.rol_id
        WHERE m.cliente_id=t.cliente_id AND m.asesor_id=t.asesor_id AND m.conversacion_id IS NOT DISTINCT FROM t.origin
        ORDER BY m.enviado_en DESC,m.id DESC LIMIT 100
      ) last_messages
    ) history ON true
    ORDER BY coalesce(history.fecha,t.creada_en) DESC LIMIT 50`,[account]);
    const experienceUpdates=isClient?(await pool.query(`SELECT c.id,"update".estado status,"update".respuesta response,
      "update".resolucion resolution,"update".creada_en AS "createdAt"
      FROM aura_reclamaciones c JOIN aura_reclamacion_historial "update" ON "update".reclamacion_id=c.id
      WHERE c.cliente_id=$1 AND ("update".respuesta<>'' OR "update".resolucion<>'')
      ORDER BY "update".id DESC LIMIT 5`,[account])).rows:undefined;
    res.json({conversations:threads,experienceUpdates});
  }));

  if(isAdmin)return r;
  if(isClient)r.post('/',route(async(req,res)=>{
    const subject=text(req.body.subject,150),content=readMessage(req.body.message);
    if(!subject)throw fail(400,'Escribe el asunto del mensaje.');
    const conversation=await tx(async db=>{
      await enforceFrequency(db,req.user.id);
      const selected=req.body.reservationId?{id_reserva:id(req.body.reservationId)}:await concierge(db,req.user.id);
      const owner=selected?.id_reserva?await one(db,`SELECT r.asesor_id FROM reservas_citas r
        LEFT JOIN usuarios u ON u.id_usuario=r.asesor_id LEFT JOIN roles ro ON ro.id_rol=u.rol_id
        WHERE r.id_reserva=$1 AND r.usuario_id=$2 AND ${reservationActive('r')}
          AND u.activo AND ro.codigo='ASESOR_CONCIERGE' FOR SHARE OF r`,[selected.id_reserva,req.user.id]):
        await one(db,`SELECT p.asesor_id FROM perfiles_crm p JOIN usuarios u ON u.id_usuario=p.asesor_id
          JOIN roles r ON r.id_rol=u.rol_id WHERE p.usuario_id=$1 AND u.activo AND r.codigo='ASESOR_CONCIERGE' FOR SHARE OF p`,[req.user.id]);
      if(!owner)throw fail(req.body.reservationId?404:409,'No hay un asesor disponible para esta conversación.');
      const thread=await one(db,`INSERT INTO conversaciones_cliente(cliente_id,asesor_id,asunto) VALUES($1,$2,$3)
        RETURNING id,cliente_id,asesor_id`,[req.user.id,owner.asesor_id,subject]);
      await recordMessage(db,thread,req.user.id,content,true);
      return {id:thread.id,subject};
    });
    res.status(201).json({conversation});
  }));

  r.post(isClient?'/:id/mensajes':'/:id',route(async(req,res)=>{
    const content=readMessage(req.body.message), actor=req.user.id;
    const message=await tx(async db=>{
      await enforceFrequency(db,actor);
      const conversation=await findThread(db,req.params.id,scope,actor);
      if(!conversation)throw fail(404,'Conversación no disponible.');
      return recordMessage(db,conversation,actor,content,isClient);
    });
    res.status(201).json({message});
  }));
  return r;
}

function readMessage(value) {
  if(typeof value!=='string'||!value.trim()||value.length>messageLimit)throw fail(400,'Escribe un mensaje de hasta 2000 caracteres.');
  return value.trim();
}
async function enforceFrequency(db,uid) {
  await db.query('SELECT 1 FROM usuarios WHERE id_usuario=$1 FOR UPDATE',[uid]);
  const row=await one(db,"SELECT count(*)::int total FROM mensajes_cliente WHERE autor_id=$1 AND enviado_en>now()-interval '1 minute'",[uid]);
  if(row.total>=10)throw fail(429,'Espera un minuto antes de enviar otro mensaje.');
}

async function findThread(db,key,scope,actor) {
  if(key.startsWith('legacy-')){
    const client=id(key.slice(7,43)),advisor=id(key.slice(44));
    if(key!=='legacy-'+client+'-'+advisor||(scope==='cliente_id'?client:advisor)!==actor)return null;
    return one(db,`SELECT NULL::uuid id,cliente_id,asesor_id FROM mensajes_cliente
      WHERE cliente_id=$1 AND asesor_id=$2 AND conversacion_id IS NULL LIMIT 1`,[client,advisor]);
  }
  return one(db,'SELECT id,cliente_id,asesor_id FROM conversaciones_cliente WHERE id=$1 AND '+scope+'=$2',[id(key),actor]);
}

async function recordMessage(db,thread,actor,content,fromClient) {
  const message=await one(db,`INSERT INTO mensajes_cliente(cliente_id,asesor_id,autor_id,contenido,conversacion_id,aviso_correo_pendiente_en)
    VALUES($1,$2,$3,$4,$5,CASE WHEN $6 THEN now() END) RETURNING id,enviado_en AS "createdAt"`,
    [thread.cliente_id,thread.asesor_id,actor,content,thread.id,fromClient]);
  if(fromClient) {
    await notify(db,'inquiry','Nuevo mensaje en Mi Aura','El equipo comercial tiene un nuevo mensaje de cliente.','consultas',null);
  } else {
    await db.query("INSERT INTO avisos_cliente(cliente_id,mensaje) VALUES($1,'Tu asesor te ha enviado un mensaje.')",[thread.cliente_id]);
  }
  return message;
}
