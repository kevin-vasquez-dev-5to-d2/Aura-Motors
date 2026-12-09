import express from 'express';
import {authenticated,perm} from '../middleware/auth.js';
import {pool,one,tx} from '../db.js';
import {asyncRoute as a,fail,id,text,amount} from '../services/util.js';
import { enroll, earnActivity } from '../services/rewards.js';

const r=express.Router();
r.use(authenticated,(req,res,next)=>req.user.permissions.some(k=>['atencion:propia','atencion:gestionar'].includes(k))?next():next(fail(403,'Acceso denegado')));
async function customer(req,key,db=pool) {
 const who=await one(db,`SELECT u.id_usuario id,p.asesor_id FROM usuarios u JOIN roles rol ON rol.id_rol=u.rol_id
 LEFT JOIN perfiles_crm p ON p.usuario_id=u.id_usuario WHERE u.id_usuario=$1 AND rol.codigo='CLIENTE_VIP'
 AND ($3='ADMIN' OR ($3='CLIENTE_VIP' AND u.id_usuario=$2) OR ($3='ASESOR_CONCIERGE' AND p.asesor_id=$2))`,
 [id(key),req.user.id,req.user.roleCode]);
 if(!who)throw fail(404,'Cliente no disponible');return who;
}



// Listado administrativo de servicios posventa.
r.get('/posventa', perm('atencion:gestionar'), a(async (req, res) => {

    if (req.user.roleCode !== 'ADMIN') {
        throw fail(403, 'Acceso exclusivo de administración.');
    }

    const offset = Math.min(
        100000,
        Math.max(0, parseInt(req.query.offset, 10) || 0)
    );

    const { rows } = await pool.query(`

        SELECT
            p.id,
            p.tipo,
            p.solicitud,
            p.estado,
            p.cita,
            p.respuesta,
            p.creado_en,

            s.id_venta AS venta_id,
            s.codigo AS codigo_venta,
            s.usuario_id AS cliente_id,

            u.nombre_completo AS cliente,
            v.titulo AS vehiculo

        FROM public.servicios_posventa p

        JOIN public.ventas s
            ON s.id_venta = p.venta_id

        JOIN public.usuarios u
            ON u.id_usuario = s.usuario_id

        JOIN public.vehiculos v
            ON v.id_vehiculo = s.vehiculo_id

        ORDER BY p.creado_en DESC, p.id DESC

        LIMIT 100 OFFSET $1

    `, [offset]);

    res.json(rows);

}));



r.get('/clientes',a(async(req,res)=>{
 const {rows}=await pool.query(`SELECT u.id_usuario id,u.nombre_completo nombre,a.nombre_completo asesor FROM usuarios u
 JOIN roles z ON z.id_rol=u.rol_id LEFT JOIN perfiles_crm p ON p.usuario_id=u.id_usuario LEFT JOIN usuarios a ON a.id_usuario=p.asesor_id
 WHERE z.codigo='CLIENTE_VIP' AND ($2='ADMIN' OR ($2='CLIENTE_VIP' AND u.id_usuario=$1) OR ($2='ASESOR_CONCIERGE' AND p.asesor_id=$1))
 AND u.nombre_completo ILIKE '%'||$3||'%' ORDER BY u.nombre_completo,u.id_usuario LIMIT 100 OFFSET $4`,[req.user.id,req.user.roleCode,text(req.query.q,100),Math.min(100000,Math.max(0,parseInt(req.query.offset)||0))]);res.json(rows);
}));
r.get('/clientes/:id',a(async(req,res)=>{
 const c=await customer(req,req.params.id);
 const list=async(q,params=[c.id])=>(await pool.query(q,params)).rows;
 const [mensajes,compras,servicios,documentos,vinculos]=await Promise.all([
 list(`SELECT m.id,m.autor_id=$3::uuid AS propio,u.nombre_completo autor,m.contenido,m.enviado_en FROM mensajes_cliente m JOIN usuarios u ON u.id_usuario=m.autor_id WHERE m.cliente_id=$1 AND ($2<>'ASESOR_CONCIERGE' OR m.asesor_id=$3) ORDER BY m.id DESC LIMIT 100`,[c.id,req.user.roleCode,req.user.id]),
 list('SELECT s.id_venta id,s.codigo,v.titulo FROM ventas s JOIN vehiculos v ON v.id_vehiculo=s.vehiculo_id WHERE s.usuario_id=$1'),
 list('SELECT p.id,p.tipo,p.solicitud,p.estado,p.cita,p.respuesta FROM servicios_posventa p JOIN ventas s ON s.id_venta=p.venta_id WHERE s.usuario_id=$1 ORDER BY creado_en DESC LIMIT 100'),
 list('SELECT id,titulo,fecha,categoria,cotizacion_id,tasacion_id,venta_id,entrega_id FROM documentos_cliente WHERE cliente_id=$1 ORDER BY fecha DESC LIMIT 100'),
 list(`SELECT * FROM (
   SELECT 'cotizacion' AS tipo,id::text,'COT-'||numero AS referencia FROM cotizaciones WHERE cliente_id=$1 AND emitida_en IS NOT NULL
   UNION ALL SELECT 'tasacion',id::text,marca||' '||modelo FROM tasaciones WHERE cliente_id=$1
   UNION ALL SELECT 'venta',id_venta::text,codigo FROM ventas WHERE usuario_id=$1
   UNION ALL SELECT 'entrega',e.id::text,v.codigo||' · '||e.etapa FROM seguimiento_entregas e JOIN ventas v ON v.id_venta=e.venta_id
   WHERE v.usuario_id=$1
 ) refs ORDER BY tipo,referencia LIMIT 150`)]);
 res.json({mensajes,compras,servicios,documentos,vinculos,asignado:Boolean(c.asesor_id)});
}));
r.get('/clientes/:id/actividad',perm('atencion:gestionar'),a(async(req,res)=>{
 const c=await customer(req,req.params.id);
 const {rows}=await pool.query(`SELECT * FROM (
   SELECT n.created_at fecha,CASE WHEN vencimiento IS NOT NULL THEN 'Seguimiento' ELSE tipo_actividad END tipo,
     n.texto detalle FROM notas_cliente_crm n WHERE usuario_id=$1 AND ($2 OR n.autor_id=$3 OR n.responsable_id=$3)
   UNION ALL SELECT enviado_en,'Mensaje',contenido FROM mensajes_cliente WHERE cliente_id=$1 AND ($2 OR asesor_id=$3)
   UNION ALL SELECT created_at,'Consulta',codigo_seguimiento||' · '||estado FROM solicitudes_contacto WHERE usuario_id=$1
   UNION ALL SELECT created_at,CASE WHEN tipo_cita='RESERVA_COMPRA' THEN 'Reserva' ELSE 'Cita' END,codigo_reserva||' · '||estado FROM reservas_citas WHERE usuario_id=$1
   UNION ALL SELECT coalesce(emitida_en,creada_en),'Cotización','COT-'||numero||' · '||estado FROM cotizaciones WHERE cliente_id=$1 AND ($2 OR asesor_id=$3)
   UNION ALL SELECT creado_en,'Tasación',marca||' '||modelo||' · '||estado FROM tasaciones WHERE cliente_id=$1 AND ($2 OR asesor_id=$3)
   UNION ALL SELECT vendido_en,'Venta',codigo FROM ventas WHERE usuario_id=$1
   UNION ALL SELECT e.fecha,'Entrega',v.codigo||' · '||e.etapa FROM seguimiento_entregas e JOIN ventas v ON v.id_venta=e.venta_id WHERE v.usuario_id=$1
 ) activity ORDER BY fecha DESC,tipo LIMIT 100`,[c.id,req.user.roleCode==='ADMIN',req.user.id]);
 res.json(rows);
}));
r.post('/clientes/:id/actividad',perm('atencion:gestionar'),a(async(req,res)=>{
 const c=await customer(req,req.params.id),tipo=req.body.tipo,detalle=text(req.body.detalle);
 if(!['Nota','Llamada','Correo','Reunión'].includes(tipo)||!detalle)throw fail(400,'Indique el tipo y el resumen');
 await pool.query('INSERT INTO notas_cliente_crm(usuario_id,autor_id,tipo_actividad,texto) VALUES($1,$2,$3,$4)',[c.id,req.user.id,tipo,detalle]);
 res.sendStatus(201);
}));
r.post('/clientes/:id/mensajes',a(async(req,res)=>{
 const c=await customer(req,req.params.id),body=text(req.body.contenido,2000);
 if(!c.asesor_id||!body)throw fail(400,'Se requiere un asesor asignado y un mensaje');
 if(req.user.roleCode==='ADMIN') throw fail(403,'La conversación corresponde al cliente y su asesor');
 await tx(async db=>{
 await db.query('SELECT id_usuario FROM usuarios WHERE id_usuario=$1 FOR UPDATE',[req.user.id]);
 const {count}=await one(db,"SELECT count(*)::int count FROM mensajes_cliente WHERE autor_id=$1 AND enviado_en>now()-interval '1 minute'",[req.user.id]);
 if(count>=10)throw fail(429,'Espera un minuto antes de enviar otro mensaje');
 await db.query('INSERT INTO mensajes_cliente(cliente_id,asesor_id,autor_id,contenido) VALUES($1,$2,$3,$4)',[c.id,c.asesor_id,req.user.id,body]);
 if(req.user.id!==c.id)await db.query("INSERT INTO avisos_cliente(cliente_id,mensaje) VALUES($1,'Tu asesor te ha enviado un mensaje.')",[c.id]);
 });res.sendStatus(201);
}));
r.post('/clientes/:id/servicios',a(async(req,res)=>{
 const c=await customer(req,req.params.id),b=req.body;
 if(!['Mantenimiento','Garantía','Inspección','Reparación'].includes(b.tipo)||!text(b.solicitud))throw fail(400,'Tipo y descripción requeridos');
 const row=await one(pool,`INSERT INTO servicios_posventa(venta_id,tipo,solicitud) SELECT id_venta,$3,$4 FROM ventas WHERE id_venta=$1 AND usuario_id=$2 RETURNING id`,[id(b.venta),c.id,b.tipo,text(b.solicitud)]);
 if(!row)throw fail(404,'Venta no disponible');res.status(201).json(row);
}));
r.patch('/clientes/:id/servicios/:servicio',perm('atencion:gestionar'),a(async(req,res)=>{
 const c=await customer(req,req.params.id),{estado,cita,respuesta}=req.body;
 if(!['Programado','En servicio','Completado','Cancelado'].includes(estado)||!text(respuesta)||(estado==='Programado'&&!(new Date(cita)>new Date())))throw fail(400,'Datos de seguimiento inválidos');
 const row=await tx(async db=>{
   const item=await one(db,`UPDATE servicios_posventa p SET estado=$3,cita=coalesce($4,cita),respuesta=$5 FROM ventas v WHERE v.id_venta=p.venta_id AND v.usuario_id=$1 AND p.id=$2 AND p.estado NOT IN ('Cancelado','Completado') RETURNING p.id,p.tipo,p.venta_id`,[c.id,id(req.params.servicio),estado,estado==='Programado'?cita:null,text(respuesta)]);
   if(!item)throw fail(409,'Servicio cerrado o no disponible');
   if(estado==='Completado'&&item.tipo==='Mantenimiento'&&!await one(db,'SELECT 1 FROM rewards_sale_reversals WHERE sale_id=$1',[item.venta_id])){
     await enroll(db,c.id);
     await earnActivity(db,c.id,'service',item.id,'Mantenimiento completado',item.venta_id);
   }
   return {id:item.id};
 });res.json(row);
}));
r.post('/clientes/:id/documentos',a(async(req,res)=>{
 const c=await customer(req,req.params.id),title=text(req.body.titulo,120);
 const bytes=Buffer.from(String(req.body.pdf||''),'base64');
 if(!title||bytes.length>4000000||!bytes.subarray(0,5).equals(Buffer.from('%PDF-'))||!bytes.subarray(-1024).includes(Buffer.from('%%EOF')))throw fail(400,'Adjunte un PDF de hasta 4 MB y un título');
 const categoria=req.body.categoria||'General';
 if(!['General','Identificación','Contrato','Comprobante','Inspección','Entrega'].includes(categoria))throw fail(400,'Categoría inválida');
 const types={
   cotizacion:['cotizacion_id','SELECT 1 FROM cotizaciones WHERE id=$1 AND cliente_id=$2 AND emitida_en IS NOT NULL'],
   tasacion:['tasacion_id','SELECT 1 FROM tasaciones WHERE id=$1 AND cliente_id=$2'],
   venta:['venta_id','SELECT 1 FROM ventas WHERE id_venta=$1 AND usuario_id=$2'],
   entrega:['entrega_id','SELECT 1 FROM seguimiento_entregas e JOIN ventas v ON v.id_venta=e.venta_id WHERE e.id=$1 AND v.usuario_id=$2']
 };
 await tx(async db=>{
   if(!req.body.tipoVinculo&&!req.body.referencia){
     await db.query('INSERT INTO documentos_cliente(cliente_id,autor_id,titulo,contenido,categoria) VALUES($1,$2,$3,$4,$5)',[c.id,req.user.id,title,bytes,categoria]);
     return;
   }
   if(!Object.hasOwn(types,req.body.tipoVinculo)) throw fail(400,'Tipo de vínculo inválido');
   const [column,lookup]=types[req.body.tipoVinculo];
   const ref=req.body.tipoVinculo==='entrega'?String(req.body.referencia):id(req.body.referencia);
   if(req.body.tipoVinculo==='entrega'&&!/^\d{1,18}$/.test(ref))throw fail(400,'Referencia de entrega inválida');
   if(!await one(db,lookup,[ref,c.id]))throw fail(404,'Operación no disponible');
   await db.query(`INSERT INTO documentos_cliente(cliente_id,autor_id,titulo,contenido,categoria,${column}) VALUES($1,$2,$3,$4,$5,$6)`,[c.id,req.user.id,title,bytes,categoria,ref]);
 });
 res.sendStatus(201);
}));
r.get('/clientes/:id/documentos/:doc',a(async(req,res)=>{
 const c=await customer(req,req.params.id);const row=await one(pool,'SELECT contenido FROM documentos_cliente WHERE cliente_id=$1 AND id=$2',[c.id,id(req.params.doc)]);
 if(!row)throw fail(404,'Documento no disponible');
 res.set('Content-Security-Policy',"sandbox; default-src 'none'");
 if(req.query.preview==='1')res.set('Content-Disposition','inline; filename="documento.pdf"').type('pdf');
 else res.attachment('documento.pdf');
 res.send(row.contenido);
}));
r.get('/metas',perm('atencion:gestionar'),a(async(req,res)=>{
 const {rows}=await pool.query(`SELECT m.*,u.nombre_completo asesor,
 (SELECT count(*)::int FROM perfiles_crm p JOIN usuarios c ON c.id_usuario=p.usuario_id
  WHERE p.asesor_id=m.asesor_id AND (c.created_at AT TIME ZONE 'America/Santo_Domingo')::date BETWEEN m.desde AND m.hasta) clientes,
 (SELECT count(*)::int FROM reservas_citas a WHERE a.asesor_id=m.asesor_id AND a.tipo_cita<>'RESERVA_COMPRA' AND a.estado='COMPLETADA'
  AND (a.fecha_hora_cita AT TIME ZONE 'America/Santo_Domingo')::date BETWEEN m.desde AND m.hasta) citas,
 (SELECT count(*)::int FROM reservas_citas a WHERE a.asesor_id=m.asesor_id AND a.tipo_cita='RESERVA_COMPRA' AND a.estado='COMPLETADA'
  AND (a.updated_at AT TIME ZONE 'America/Santo_Domingo')::date BETWEEN m.desde AND m.hasta) reservas,
 (SELECT count(*)::int FROM solicitudes_contacto c WHERE c.asesor_asignado_id=m.asesor_id AND c.estado NOT IN('PENDIENTE','CANCELADA')
  AND (c.updated_at AT TIME ZONE 'America/Santo_Domingo')::date BETWEEN m.desde AND m.hasta) consultas,
 EXISTS(SELECT 1 FROM bonos_metas b WHERE b.meta_id=m.id) bono_aprobado,count(v.id_venta)::int vendidas,coalesce(sum(v.precio_rd),0) ventas_rd FROM metas_comerciales m JOIN usuarios u ON u.id_usuario=m.asesor_id LEFT JOIN ventas v ON v.asesor_id=m.asesor_id AND (v.vendido_en AT TIME ZONE 'America/Santo_Domingo')::date BETWEEN m.desde AND m.hasta WHERE $1 OR m.asesor_id=$2 GROUP BY m.id,u.nombre_completo ORDER BY m.hasta DESC LIMIT 100`,[req.user.roleCode==='ADMIN',req.user.id]);res.json(rows);
}));
function goalTargets(b){
 if(!Number.isInteger(b.unidades)||b.unidades<1||b.unidades>2147483647||!/^\d{4}-\d\d-\d\d$/.test(b.desde)||!/^\d{4}-\d\d-\d\d$/.test(b.hasta)||b.desde>b.hasta)throw fail(400,'Período o unidades inválidos');
 const extra=['clientes_objetivo','citas_objetivo','reservas_objetivo','consultas_objetivo'].map(k=>b[k]??0);
 if(extra.some(x=>!Number.isInteger(x)||x<0||x>2147483647))throw fail(400,'Objetivo inválido');
 return [b.desde,b.hasta,b.unidades,amount(b.ingresos_rd,1),amount(b.bono_rd??0),...extra];
}
r.post('/metas',perm('metas:gestionar'),a(async(req,res)=>{
 const b=req.body;
 const row=await one(pool,`INSERT INTO metas_comerciales(asesor_id,desde,hasta,unidades,ingresos_rd,bono_rd,clientes_objetivo,citas_objetivo,reservas_objetivo,consultas_objetivo) SELECT u.id_usuario,$2,$3,$4,$5,$6,$7,$8,$9,$10 FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id WHERE u.id_usuario=$1 AND u.activo AND r.codigo='ASESOR_CONCIERGE' RETURNING id`,[id(b.asesor),...goalTargets(b)]);
 if(!row)throw fail(404,'Asesor no disponible');res.status(201).json(row);
}));
r.patch('/metas/:id',perm('metas:gestionar'),a(async(req,res)=>{
 await tx(async db=>{
  const key=id(req.params.id);
  if(!await one(db,'SELECT id FROM metas_comerciales WHERE id=$1 FOR UPDATE',[key]))throw fail(404,'Meta no disponible');
  if(await one(db,'SELECT 1 FROM bonos_metas WHERE meta_id=$1',[key]))throw fail(409,'La meta ya tiene un bono aprobado');
  await db.query(`UPDATE metas_comerciales SET desde=$2,hasta=$3,unidades=$4,ingresos_rd=$5,bono_rd=$6,
   clientes_objetivo=$7,citas_objetivo=$8,reservas_objetivo=$9,consultas_objetivo=$10 WHERE id=$1`,[key,...goalTargets(req.body)]);
 });
 res.sendStatus(204);
}));
r.post('/metas/:id/bono',perm('metas:gestionar'),a(async(req,res)=>{
 const row=await tx(async db=>{
 const key=id(req.params.id);
 await one(db,'SELECT id FROM metas_comerciales WHERE id=$1 FOR UPDATE',[key]);
 return one(db,`INSERT INTO bonos_metas(meta_id,importe_rd,ventas,ingresos_rd,aprobador_id)
  SELECT m.id,m.bono_rd,count(v.id_venta),sum(v.precio_rd),$2
  FROM metas_comerciales m JOIN ventas v ON v.asesor_id=m.asesor_id
  AND (v.vendido_en AT TIME ZONE 'America/Santo_Domingo')::date BETWEEN m.desde AND m.hasta
  WHERE m.id=$1 AND m.bono_rd>0 GROUP BY m.id
  HAVING count(v.id_venta)>=m.unidades AND sum(v.precio_rd)>=m.ingresos_rd
  ON CONFLICT DO NOTHING RETURNING meta_id`,[key,req.user.id]);
 });
 if(!row)throw fail(409,'El bono ya se aprobó o la meta aún no reúne los requisitos');
 res.status(201).json(row);
}));
r.get('/asesores',perm('metas:gestionar'),a(async(req,res)=>{
 const {rows}=await pool.query("SELECT u.id_usuario id,u.nombre_completo nombre FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id WHERE u.activo AND r.codigo='ASESOR_CONCIERGE' ORDER BY nombre");
 res.json(rows);
}));
r.get('/productividad',perm('atencion:gestionar'),a(async(req,res)=>{
 const [tareas,comisiones,avisos]=await Promise.all([
 pool.query(`SELECT n.id,n.texto,n.vencimiento,u.nombre_completo cliente FROM notas_cliente_crm n JOIN usuarios u ON u.id_usuario=n.usuario_id
 JOIN perfiles_crm p ON p.usuario_id=n.usuario_id AND p.asesor_id=coalesce(n.responsable_id,n.autor_id)
 WHERE coalesce(n.responsable_id,n.autor_id)=$1 AND n.vencimiento IS NOT NULL AND n.completado_en IS NULL ORDER BY n.vencimiento LIMIT 100`,[req.user.id]),
 pool.query(`SELECT v.codigo,c.importe_rd,c.estado,c.fecha FROM comisiones_ventas c JOIN ventas v ON v.id_venta=c.venta_id WHERE c.asesor_id=$1 ORDER BY c.fecha DESC LIMIT 100`,[req.user.id]),
 pool.query("SELECT id,mensaje,fecha,leido FROM avisos_cliente WHERE cliente_id=$1 AND origen_comercial LIKE 'recordatorio:%' ORDER BY id DESC LIMIT 100",[req.user.id])]);
 res.json({tareas:tareas.rows,comisiones:comisiones.rows,avisos:avisos.rows});
}));
r.patch('/productividad/seguimientos/:id',perm('atencion:gestionar'),a(async(req,res)=>{
 const key=id(req.params.id);
 const done=await one(pool,`UPDATE notas_cliente_crm n SET completado_en=now() FROM perfiles_crm p
   WHERE n.id=$1 AND coalesce(n.responsable_id,n.autor_id)=$2 AND p.usuario_id=n.usuario_id AND p.asesor_id=coalesce(n.responsable_id,n.autor_id)
   AND n.vencimiento IS NOT NULL AND n.completado_en IS NULL RETURNING n.id`,[key,req.user.id]);
 if(!done)throw fail(404,'Seguimiento no disponible');
 res.sendStatus(204);
}));
export default r;
