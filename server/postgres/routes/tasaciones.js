import express from 'express';
import {pool,one,tx} from '../db.js';
import {authenticated,perm} from '../middleware/auth.js';
import {asyncRoute as route,fail,id,amount,date} from '../services/util.js';

const roles = {ADMIN:'administrar',ASESOR_CONCIERGE:'asignadas',CLIENTE_VIP:'propias'};
const pending = ['Pendiente','En revisión','Inspección programada','En tasación'];
const visible = `( $1::text='ADMIN' OR ($1='ASESOR_CONCIERGE' AND t.asesor_id=$2) OR ($1='CLIENTE_VIP' AND t.cliente_id=$2) )`;
const access = user => [user.roleCode,user.id];

function string(value,max,required=false) {
  if (value == null || value==='') { if(required) throw fail(400,'Complete los datos obligatorios'); return null; }
  if(typeof value!=='string' || value.trim().length>max || (required && !value.trim())) throw fail(400,'Texto inválido o demasiado largo');
  return value.trim();
}

function number(value,min,max) {
  if(value == null || value==='' || !Number.isInteger(Number(value)) || Number(value)<min || Number(value)>max) throw fail(400,'Número fuera de rango');
  return Number(value);
}

export function tradePhoto(photo) {
  const parts = typeof photo?.data === 'string' && photo.data.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if(!parts || !['Exterior','Interior','Daños'].includes(photo.category)) throw fail(400,'Fotografía inválida');
  const data = Buffer.from(parts[2],'base64');
  const magic = parts[1]==='jpeg' ? data[0]===255 && data[1]===216 && data[2]===255 :
    parts[1]==='png' ? data.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')) :
    data.toString('ascii',0,4)==='RIFF' && data.toString('ascii',8,12)==='WEBP';
  if(!magic || data.length<12 || data.length>2097152) throw fail(400,'Fotografía incompatible o mayor de 2 MB');
  return {category:photo.category,mime:'image/'+parts[1],data};
}

async function record(db,key,user,lock=false) {
  const row=await one(db,`SELECT t.*, c.nombre_completo AS cliente, a.nombre_completo AS asesor,
    v.titulo AS vehiculo_interes FROM tasaciones t JOIN usuarios c ON c.id_usuario=t.cliente_id
    LEFT JOIN usuarios a ON a.id_usuario=t.asesor_id LEFT JOIN vehiculos v ON v.id_vehiculo=t.vehiculo_interes_id
    WHERE ${visible} AND t.id=$3 ${lock?'FOR UPDATE OF t':''}`,[...access(user),id(key)]);
  if(!row) throw fail(404,'Tasación no encontrada');
  return row;
}

function log(db,t,user,note,internal=false) {
  return db.query('INSERT INTO tasacion_historial(tasacion_id,autor_id,estado,detalle,interno) VALUES($1,$2,$3,$4,$5)',[t.id,user.id,t.estado,note,internal]);
}

export function tasacionesRoutes() {
  const r=express.Router();
  r.use(authenticated,(req,res,next)=>perm('tasaciones:'+roles[req.user.roleCode])(req,res,next));
  r.get('/',route(async(req,res)=>{
    const page=number(req.query.page??1,1,100000);
    const search=string(req.query.q,100)||'';
    const state=string(req.query.estado,40)||'';
    const {rows}=await pool.query(`SELECT t.id,t.estado,t.marca,t.modelo,t.anio,t.creado_en,c.nombre_completo AS cliente
      FROM tasaciones t JOIN usuarios c ON c.id_usuario=t.cliente_id WHERE ${visible}
      AND ($3='' OR t.estado=$3) AND concat_ws(' ',t.marca,t.modelo,c.nombre_completo) ILIKE '%'||$4||'%'
      ORDER BY t.creado_en DESC,t.id LIMIT 26 OFFSET $5`,[...access(req.user),state,search,(page-1)*25]);
    res.json({items:rows.slice(0,25),next:rows.length>25});
  }));
  r.get('/reporte',perm('tasaciones:administrar'),route(async(req,res)=>{
    const {rows}=await pool.query(`SELECT estado,count(*)::integer AS solicitudes,
      sum(oferta_rd) AS importe_ofertado_rd,
      sum(oferta_rd) FILTER (WHERE adquirido_en IS NOT NULL) AS importe_adquirido_rd
      FROM tasaciones GROUP BY estado ORDER BY estado`);
    const csv=['Estado,Solicitudes,Ofertas RD$,Adquisiciones RD$', ...rows.map(r =>
      [r.estado,r.solicitudes,r.importe_ofertado_rd||0,r.importe_adquirido_rd||0].join(','))].join('\r\n');
    res.attachment('tasaciones.csv').type('text/csv; charset=utf-8').send('\uFEFF'+csv);
  }));
  r.get('/asesores',perm('tasaciones:administrar'),route(async(req,res)=>{
    res.json((await pool.query("SELECT u.id_usuario AS id,u.nombre_completo AS nombre FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id WHERE u.activo AND r.codigo='ASESOR_CONCIERGE' ORDER BY 2")).rows);
  }));
  r.get('/:id',route(async(req,res)=>{
    const t=await record(pool,req.params.id,req.user);
    const client=req.user.roleCode==='CLIENTE_VIP';
    if(client) delete t.preliminar_rd;
    const history=(await pool.query('SELECT estado,detalle,creado_en FROM tasacion_historial WHERE tasacion_id=$1 AND (NOT interno OR NOT $2) ORDER BY id',[t.id,client])).rows;
    const fotos=(await pool.query('SELECT id,categoria FROM tasacion_fotos WHERE tasacion_id=$1 ORDER BY categoria,id',[t.id])).rows;
    const ventas=req.user.roleCode==='ADMIN' && t.estado==='Oferta aceptada' ? (await pool.query('SELECT id_venta AS id,codigo FROM ventas WHERE usuario_id=$1 AND ($2::uuid IS NULL OR vehiculo_id=$2) AND NOT EXISTS(SELECT 1 FROM tasaciones WHERE venta_id=ventas.id_venta) ORDER BY vendido_en DESC',[t.cliente_id,t.vehiculo_interes_id])).rows : [];
    res.json({item:t,history,fotos,ventas});
  }));
  r.get('/:id/fotos/:foto',route(async(req,res)=>{
    const row=await one(pool,`SELECT f.mime,f.contenido FROM tasacion_fotos f JOIN tasaciones t ON t.id=f.tasacion_id WHERE ${visible} AND t.id=$3 AND f.id=$4`,[...access(req.user),id(req.params.id),id(req.params.foto)]);
    if(!row) throw fail(404,'Fotografía no encontrada');
    res.type(row.mime).send(row.contenido);
  }));
  r.post('/',perm('tasaciones:propias'),route(async(req,res)=>{
    const b=req.body;
    const fields=['marca','modelo','version','combustible','transmision','color','vin','matricula','condicion','accidentes','mecanica','carroceria','observaciones'];
    const values=fields.map((field,i)=>string(b[field],[80,100,100,80,80,80,17,25,1000,1000,1000,1000,2000][i],!['version','vin','matricula','observaciones'].includes(field)));
    if(values[6] && !/^[A-HJ-NPR-Z0-9]{17}$/i.test(values[6])) throw fail(400,'El VIN debe tener 17 caracteres válidos');
    if(!Array.isArray(b.fotos) || b.fotos.length>9) throw fail(400,'Seleccione hasta nueve fotografías');
    const fotos=b.fotos.map(tradePhoto);
    if(!['Exterior','Interior'].every(category=>fotos.some(f=>f.category===category))) throw fail(400,'Incluya al menos una fotografía exterior y una interior');
    const row=await tx(async db=>{
      const interest=b.vehiculo_interes_id?id(b.vehiculo_interes_id):null;
      if(interest && !await one(db,'SELECT 1 FROM vehiculos WHERE id_vehiculo=$1 AND publicado',[interest])) throw fail(400,'Vehículo de interés no disponible');
      const args=[req.user.id,number(b.anio,1886,new Date().getFullYear()+1),number(b.kilometraje,0,9999999),interest,...values];
      const t=await one(db,`INSERT INTO tasaciones(cliente_id,anio,kilometraje,vehiculo_interes_id,${fields.join(',')}) VALUES(${args.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING id,estado`,args);
      for(const f of fotos) await db.query('INSERT INTO tasacion_fotos(tasacion_id,categoria,mime,contenido) VALUES($1,$2,$3,$4)',[t.id,f.category,f.mime,f.data]);
      await log(db,t,req.user,'Solicitud registrada');
      return t;
    });
    res.status(201).json({item:row});
  }));
  r.patch('/:id',route(async(req,res)=>{
    const result=await tx(async db=>{
      const t=await record(db,req.params.id,req.user,true);
      const b=req.body, action=b.accion, admin=req.user.roleCode==='ADMIN', client=req.user.roleCode==='CLIENTE_VIP';
      if(!Number.isFinite(Date.parse(b.version)) || new Date(t.actualizado_en).getTime()!==Date.parse(b.version)) throw fail(409,'La tasación cambió. Actualice la ficha.');
      const changes={}; let note; let internal=false;
      const allow=(role,states)=>{if(!role) throw fail(403,'Acción no autorizada');if(!states.includes(t.estado)) throw fail(409,'La acción no corresponde al estado actual');};
      switch(action) {
        case 'asignar':
          allow(admin,pending);
          if(!await one(db,"SELECT 1 FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id WHERE u.id_usuario=$1 AND r.codigo='ASESOR_CONCIERGE' AND u.activo",[id(b.asesor_id)])) throw fail(400,'Asesor inválido');
          changes.asesor_id=b.asesor_id; changes.estado=t.estado==='Pendiente'?'En revisión':t.estado;note='Responsable comercial asignado';break;
        case 'nota':
          allow(!client,pending); internal=true; note=string(b.nota,2000,true);break;
        case 'inspeccionar':
          allow(!client,pending.slice(1));changes.inspeccion_en=date(b.fecha);
          if(Date.parse(changes.inspeccion_en)<=Date.now()) throw fail(400,'Seleccione una fecha futura');
          changes.estado='Inspección programada';note='Inspección programada';break;
        case 'valorar':
          allow(!client,pending.slice(1));changes.preliminar_rd=amount(b.importe,0.01);
          changes.estado='En tasación';note='Valoración preliminar RD$ '+changes.preliminar_rd;internal=true;break;
        case 'ofertar':
          allow(admin,['En tasación']);changes.oferta_rd=amount(b.importe,0.01);
          changes.estado='Oferta enviada';note='Oferta aprobada de RD$ '+changes.oferta_rd;break;
        case 'aceptar': case 'rechazar':
          allow(client,['Oferta enviada']);changes.estado=action==='aceptar'?'Oferta aceptada':'Oferta rechazada';note=changes.estado+' por el cliente';break;
        case 'cancelar':
          allow(client || admin,[...pending,'Oferta enviada']);changes.estado='Cancelada';note='Solicitud cancelada';break;
        case 'adquirir':
          allow(admin,['Oferta aceptada']);
          if(!await one(db,'SELECT 1 FROM ventas WHERE id_venta=$1 AND usuario_id=$2 AND ($3::uuid IS NULL OR vehiculo_id=$3) FOR UPDATE',[id(b.venta_id),t.cliente_id,t.vehiculo_interes_id])) throw fail(400,'Venta incompatible con la tasación');
          changes.venta_id=b.venta_id;changes.adquirido_en=new Date();changes.adquirido_por=req.user.id;changes.estado='Completada';note='Adquisición registrada contra la venta';break;
        default: throw fail(400,'Acción inválida');
      }
      const keys=Object.keys(changes);
      const assignments=keys.map((k,i)=>k+'=$'+(i+2));
      assignments.push("actualizado_en=greatest(clock_timestamp(),actualizado_en+interval '1 millisecond')");
      const updated=await one(db,`UPDATE tasaciones SET ${assignments.join(',')} WHERE id=$1 RETURNING id,estado`,[t.id,...Object.values(changes)]);
      await log(db,updated,req.user,note,internal);
      return updated;
    });
    res.json({item:result});
  }));
  return r;
}
