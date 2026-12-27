import { updateFinancingCase } from '../services/financing-case.js';
import { listSaleOpportunities, registerCommercialSale } from './employee.js';
import {appointmentType,appointmentStatus} from '../services/appointments.js';
import express from 'express';
import fs from 'node:fs/promises';
import { PUBLIC_UPLOADS_DIR } from '../../services/uploads.js';
import path from 'node:path';
import crypto from 'node:crypto';
import {pool,one,tx} from '../db.js';
import {staff,perm,userById} from '../middleware/auth.js';
import {asyncRoute as a,fail,id,text,email,validEmail,password,amount,date,code,dealerDate} from '../services/util.js';
import {vehicles,vehicle,saveVehicle,statuses} from '../repositories/catalog.js';
import * as repo from '../repositories/operations.js';
import {sendLink} from '../services/mail.js';
import {dashboard,reports} from '../services/reporting.js';
import {reportCenterRoutes,requireReportRole} from './report-center.js';
import {ateliers,saveAtelier} from '../services/ateliers.js';
import {commercialPdf} from '../services/commercial-documents.js';
import {operationalAlerts} from '../services/operational-alerts.js';
import {registerVehiclePurchase} from './rentabilidad.js';
import {assignReservation,reservationAdvisors} from '../services/reservation-advisor.js';
const roleCodes={admin:'ADMIN',empleado:'ASESOR_CONCIERGE',cliente:'CLIENTE_VIP',inspector:'INSPECTOR_TECNICO',ADMIN:'ADMIN',ASESOR_CONCIERGE:'ASESOR_CONCIERGE',CLIENTE_VIP:'CLIENTE_VIP',INSPECTOR_TECNICO:'INSPECTOR_TECNICO'};
const find=(list,key)=>{const x=list.find(x=>x.id===key);if(!x)throw fail(404,'Registro no encontrado');return x;};
const staffList=async()=> (await repo.users()).filter(u=>u.role!=='cliente'&&u.active);
const noteStatus={'Nueva':'PENDIENTE','En Seguimiento':'EN_REVISION','Cotización Enviada':'CONTACTADO','Cerrada / Convertida':'CERRADA','Descartada':'CANCELADA'};
async function checkClient(db,key){const x=await one(db,`SELECT u.id_usuario FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id WHERE u.id_usuario=$1 AND r.codigo='CLIENTE_VIP'`,[id(key)]);if(!x)throw fail(400,'Cliente inválido');}
async function lockedVehicle(db,key){const v=await one(db,'SELECT * FROM vehiculos WHERE id_vehiculo=$1 FOR UPDATE',[id(key)]);if(!v)throw fail(404,'Vehículo no encontrado');return v;}
async function advisor(db,key){const x=await one(db,`SELECT u.id_usuario FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id WHERE u.id_usuario=$1 AND u.activo AND r.codigo IN ('ADMIN','ASESOR_CONCIERGE')`,[id(key)]);if(!x)throw fail(400,'Asesor inválido');return key;}
async function notificationSnapshot(uid){const rows=(await pool.query(`SELECT n.id,n.tipo AS type,n.prioridad AS priority,n.titulo AS title,n.mensaje AS message,n.modulo AS module,n.entidad_id AS "entityId",coalesce(s.leida,false) AS read,n.created_at AS at FROM notificaciones n LEFT JOIN notificaciones_usuario s ON s.notificacion_id=n.id AND s.usuario_id=$1 WHERE NOT coalesce(s.archivada,false) ORDER BY n.created_at DESC LIMIT 100`,[uid])).rows;return {items:rows,unreadCount:rows.filter(x=>!x.read).length,totalCount:rows.length,count:rows.filter(x=>!x.read).length,serverTime:new Date().toISOString()};}
export function adminRoutes(){const r=express.Router();r.use(staff);
const get=(p,permission,fn)=>r.get(p,perm(permission),a(fn));const post=(p,permission,fn)=>r.post(p,perm(permission),a(fn));const patch=(p,permission,fn)=>r.patch(p,perm(permission),a(fn));const put=(p,permission,fn)=>r.put(p,perm(permission),a(fn));const del=(p,permission,fn)=>r.delete(p,perm(permission),a(fn));
get('/dashboard','dashboard:read',async(req,res)=>{const d=await repo.snapshot();for(const [key,permission] of Object.entries({clients:'clients:read',inquiries:'inquiries:read',appointments:'appointments:read',reservations:'reservations:read',sales:'sales:read',auditLogs:'audit:read'}))if(!req.user.permissions.includes(permission))d[key]=[];const result=dashboard(d,req.query);
if(req.user.roleCode==='ADMIN'&&req.user.permissions.includes('reports:read'))result.feeds.operational=await operationalAlerts();
res.json(result);});
async function persistVehicle(req,key){
  const {purchase,...fields}=req.body;
  if(purchase!==undefined){
    if(req.user.roleCode!=='ADMIN'||!['compras:gestionar','rentabilidad:leer'].every(p=>req.user.permissions.includes(p)))
      throw fail(403,'Permiso insuficiente para registrar adquisiciones.');
    if(!purchase||!purchase.supplierId||purchase.costRd===undefined||purchase.costRd==='')
      throw fail(400,'Selecciona un proveedor y registra el costo de adquisición.');
  }
  return tx(async db=>{
    const unit=await saveVehicle(db,key,fields,req.user.id);
    if(purchase!==undefined){
      const order=await registerVehiclePurchase(db,{vehiculo:unit.id,proveedor:purchase.supplierId,precio:purchase.costRd,
        documento:purchase.invoiceRef,moneda:'RD',cambio:1,fecha:dealerDate()},req.user.id);
      await repo.audit(db,req.user.id,'compras',order.id,'Adquisición registrada con la ficha del vehículo','INSERT');
    }
    return {vehicle:unit};
  });
}
get('/vehicles','vehicles:read',async(req,res)=>res.json({vehicles:await vehicles()}));
post('/vehicles','vehicles:create',async(req,res)=>res.status(201).json(await persistVehicle(req,null)));
put('/vehicles/:id','vehicles:update',async(req,res)=>res.json(await persistVehicle(req,id(req.params.id))));
patch('/vehicles/:id/status','vehicles:publish',async(req,res)=>{const v=await tx(async db=>{const old=await lockedVehicle(db,req.params.id);const s=req.body.status?statuses[req.body.status]:old.estado_inventario;if(!s)throw fail(400,'Estado inválido');if(s!==old.estado_inventario&&(['RESERVADO','VENDIDO'].includes(s)||['RESERVADO','VENDIDO'].includes(old.estado_inventario)))throw fail(409,'Usa el módulo de ventas o reservas');await db.query('UPDATE vehiculos SET estado_inventario=$2,publicado=$3 WHERE id_vehiculo=$1',[old.id_vehiculo,s,s!=='INACTIVO'&&(typeof req.body.published==='boolean'?req.body.published:old.publicado)]);await repo.audit(db,req.user.id,'vehiculos',old.id_vehiculo,'Estado de inventario actualizado');return vehicle(db,old.id_vehiculo);});res.json({vehicle:v});});
del('/vehicles/:id','vehicles:delete',async(req,res)=>{await tx(async db=>{const v=await lockedVehicle(db,req.params.id);if(['RESERVADO','VENDIDO'].includes(v.estado_inventario))throw fail(409,'No se puede retirar una unidad reservada o vendida');await db.query("UPDATE vehiculos SET estado_inventario='INACTIVO',publicado=false WHERE id_vehiculo=$1",[v.id_vehiculo]);await repo.audit(db,req.user.id,'vehiculos',v.id_vehiculo,'Unidad retirada del catálogo');});res.json({ok:true,id:req.params.id});});
post('/upload-image','vehicles:update',async(req,res)=>{const m=String(req.body.dataUrl||'').match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);if(!m)throw fail(400,'Formato de imagen inválido');const b=Buffer.from(m[2],'base64');const valid=(m[1]==='png'&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))||(['jpeg','jpg'].includes(m[1])&&b[0]===255&&b[1]===216)||(m[1]==='webp'&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP');if(!valid||b.length>10*1024*1024)throw fail(400,'Imagen inválida o superior a 20 MB');const dir=PUBLIC_UPLOADS_DIR;await fs.mkdir(dir,{recursive:true});const name=crypto.randomUUID()+'.'+(m[1]==='jpeg'?'jpg':m[1]);await fs.writeFile(path.join(dir,name),b,{flag:'wx'});res.status(201).json({url:'/uploads/vehicles/'+name});});
post('/vehicles/:id/inspect','peritaje:certificar',async(req,res)=>{const key=id(req.params.id),b=req.body,score=Number(b.score),notes=text(b.notes);if(!Number.isInteger(score)||score<100||score>150||!notes)throw fail(400,'Puntuación y dictamen válidos requeridos');if(b.certified===true&&score!==150)throw fail(400,'La certificación 150/150 requiere 150 puntos aprobados');await tx(async db=>{const v=await lockedVehicle(db,key);if(v.condicion!=='Usado')throw fail(400,'El peritaje de certificación corresponde a vehículos usados');const r=await one(db,`INSERT INTO peritajes_tecnicos(vehiculo_id,inspector_id,codigo_certificado,estado,observaciones,puntuacion_declarada,sin_siniestros,kilometraje_verificado,escaneo_obd2_limpio,compresion_motor_ok) VALUES($1,$2,$3,$4,$5,$6,$7,$7,$7,$7) RETURNING id_peritaje`,[key,req.user.id,code('PER'),b.certified===true?'APROBADO_CERTIFICADO':'EN_PROCESO',notes,score,b.certified===true]);await repo.audit(db,req.user.id,'peritajes_tecnicos',r.id_peritaje,'Peritaje declarado por inspector','INSERT');});res.status(201).json({vehicle:await vehicle(pool,key)});});
get('/clients','clients:read',async(req,res)=>{const [clients,inquiries,b,sales]=await Promise.all([repo.clients(),repo.inquiries(),repo.bookings(),repo.sales()]);res.json({clients:clients.map(c=>({...c,inquiriesCount:inquiries.filter(i=>i.clientId===c.id).length,appointmentsCount:b.appointments.filter(i=>i.clientId===c.id).length,reservationsCount:b.reservations.filter(i=>i.clientId===c.id).length,salesCount:sales.filter(i=>i.clientId===c.id).length}))});});
post('/clients','clients:write',async(req,res)=>{const b=req.body,e=email(b.email),n=text(b.name,150),p=text(b.phone,40);if(!n||!validEmail(e)||!p)throw fail(400,'Nombre, correo y teléfono obligatorios');const key=await tx(async db=>{const x=await one(db,`INSERT INTO usuarios(rol_id,nombre_completo,correo_electronico,telefono_whatsapp,cedula_rnc,password_hash,activo,contacto_crm) SELECT id_rol,$1,$2,$3,$4,crypt(encode(gen_random_bytes(32),'hex'),gen_salt('bf',12)),false,true FROM roles WHERE codigo='CLIENTE_VIP' RETURNING id_usuario`,[n,e,p,text(b.documentId,20)||null]);await db.query('INSERT INTO perfiles_crm(usuario_id,ciudad,segmento,notas) VALUES($1,$2,$3,$4)',[x.id_usuario,text(b.city)||'Santo Domingo',text(b.segment)||'Particular',text(b.notes)]);await repo.audit(db,req.user.id,'clientes',x.id_usuario,'Contacto CRM creado','INSERT');return x.id_usuario;});res.status(201).json({client:find(await repo.clients(),key)});});
put('/clients/:id','clients:write',async(req,res)=>{const key=id(req.params.id),b=req.body;await tx(async db=>{await checkClient(db,key);await db.query('UPDATE usuarios SET nombre_completo=coalesce($2,nombre_completo),telefono_whatsapp=coalesce($3,telefono_whatsapp),cedula_rnc=CASE WHEN $4::boolean THEN $5 ELSE cedula_rnc END WHERE id_usuario=$1',[key,text(b.name,150)||null,text(b.phone,40)||null,b.documentId!==undefined,text(b.documentId,20)||null]);const current=await one(db,'SELECT * FROM perfiles_crm WHERE usuario_id=$1',[key]);await db.query('INSERT INTO perfiles_crm(usuario_id,ciudad,segmento,notas) VALUES($1,$2,$3,$4) ON CONFLICT(usuario_id) DO UPDATE SET ciudad=excluded.ciudad,segmento=excluded.segmento,notas=excluded.notas',[key,b.city===undefined?current?.ciudad||'Santo Domingo':text(b.city),b.segment===undefined?current?.segmento||'Particular':text(b.segment),b.notes===undefined?current?.notas||'':text(b.notes)]);await repo.audit(db,req.user.id,'clientes',key,'Cliente actualizado');});res.json({client:find(await repo.clients(),key)});});
get('/inquiries','inquiries:read',async(req,res)=>res.json({inquiries:await repo.inquiries(),staff:await staffList()}));
patch('/inquiries/:id','inquiries:write',async(req,res)=>{const key=id(req.params.id),b=req.body;await tx(async db=>{if(b.status&&!noteStatus[b.status])throw fail(400,'Estado inválido');const who=b.assignedTo?await advisor(db,b.assignedTo):null;const x=await one(db,`UPDATE solicitudes_contacto SET estado=coalesce($2::enum_estado_solicitud,estado),asesor_asignado_id=CASE WHEN $3 THEN $4::uuid ELSE asesor_asignado_id END WHERE id_solicitud=$1 RETURNING id_solicitud`,[key,noteStatus[b.status]||null,b.assignedTo!==undefined,who]);if(!x)throw fail(404,'Consulta no encontrada');if(text(b.noteText))await db.query('INSERT INTO notas_contacto(solicitud_id,autor_id,texto) VALUES($1,$2,$3)',[key,req.user.id,text(b.noteText)]);await repo.audit(db,req.user.id,'solicitudes_contacto',key,'Consulta actualizada');});res.json({inquiry:find(await repo.inquiries(),key)});});
get('/appointments','appointments:read',async(req,res)=>res.json({appointments:(await repo.bookings()).appointments,staff:await staffList()}));
get('/reservations','reservations:read',async(req,res)=>res.json({reservations:(await repo.bookings()).reservations}));
get('/reservation-advisors','reservations:read',async(req,res)=>res.json({advisors:await reservationAdvisors()}));
put('/reservation-advisors/:id','settings:write',async(req,res)=>{
  const key=id(req.params.id),b=req.body;
  const e=email(b.email),phone=text(b.phone,40),photo=text(b.photo,500);
  if((e&&!validEmail(e))||(phone&&!/^\+?[0-9 ().-]{7,40}$/.test(phone))||
    (photo&&!/^(?:\/uploads\/[A-Za-z0-9/_\-.]+|https:\/\/[^\s]+)$/.test(photo))||typeof b.acceptsReservations!=='boolean')
    throw fail(400,'Verifica los datos de contacto comercial.');
  await tx(async db=>{
    if(!await one(db,`SELECT 1 FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id
      WHERE u.id_usuario=$1 AND r.codigo='ASESOR_CONCIERGE' FOR UPDATE OF u`,[key]))throw fail(404,'Asesor no encontrado.');
    await db.query(`INSERT INTO asesores_contacto_comercial(asesor_id,correo,telefono,foto_url,recibe_reservas)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT(asesor_id) DO UPDATE SET correo=excluded.correo,telefono=excluded.telefono,
      foto_url=excluded.foto_url,recibe_reservas=excluded.recibe_reservas`,[key,e||null,phone||null,photo||null,b.acceptsReservations]);
    await repo.audit(db,req.user.id,'asesores_contacto_comercial',key,'Datos comerciales y disponibilidad registrados');
  });
  res.sendStatus(204);
});
get('/reservations/:id/assignment','reservations:read',async(req,res)=>{
  const key=id(req.params.id);
  const r=await one(pool,"SELECT sede_id FROM reservas_citas WHERE id_reserva=$1 AND tipo_cita='RESERVA_COMPRA'",[key]);
  if(!r)throw fail(404,'Reserva no encontrada.');
  const history=(await pool.query(`SELECT h.id,h.tipo,h.motivo,h.creada_en AS "createdAt",a.nombre_completo advisor,
    o.nombre_completo previous,u.nombre_completo actor FROM historial_asignacion_reservas h
    LEFT JOIN usuarios a ON a.id_usuario=h.asesor_id LEFT JOIN usuarios o ON o.id_usuario=h.anterior_id
    JOIN usuarios u ON u.id_usuario=h.actor_id WHERE h.reserva_id=$1 ORDER BY h.id DESC`,[key])).rows;
  res.json({advisors:(await reservationAdvisors(pool,r.sede_id)).filter(a=>a.eligible),history});
});
patch('/reservations/:id/assignment','reservations:write',async(req,res)=>{
  const key=id(req.params.id),target=id(req.body.advisorId),reason=text(req.body.reason,400);
  if(reason.length<5)throw fail(400,'Indica el motivo de la reasignación.');
  await tx(async db=>{
    const item=await one(db,"SELECT usuario_id,vehiculo_id FROM reservas_citas WHERE id_reserva=$1 AND tipo_cita='RESERVA_COMPRA'",[key]);
    if(!item)throw fail(404,'Reserva no encontrada.');
    await db.query('SELECT id_usuario FROM usuarios WHERE id_usuario=$1 FOR UPDATE',[item.usuario_id]);
    await lockedVehicle(db,item.vehiculo_id);
    await assignReservation(db,key,req.user.id,{target,reason});
  });
  res.json({reservation:find((await repo.bookings()).reservations,key)});
});
async function makeBooking(req,kind){const b=req.body;return tx(async db=>{await checkClient(db,b.clientId);const v=await lockedVehicle(db,b.vehicleId);if(v.estado_inventario!=='DISPONIBLE')throw fail(409,'Unidad no disponible');const who=await advisor(db,b.advisorId||req.user.id),when=kind==='RESERVA_COMPRA'?new Date().toISOString():date(b.scheduledAt);if(kind!=='RESERVA_COMPRA'&&new Date(when)<=new Date())throw fail(400,'La cita debe ser futura');if(kind!=='RESERVA_COMPRA'&&await one(db,`SELECT 1 FROM reservas_citas WHERE vehiculo_id=$1 AND tipo_cita<>'RESERVA_COMPRA' AND estado IN ('SOLICITADA','CONFIRMADA') AND abs(extract(epoch FROM fecha_hora_cita-$2::timestamptz))<3600`,[v.id_vehiculo,when]))throw fail(409,'Conflicto de horario');const dep=kind==='RESERVA_COMPRA'?amount(b.depositAmount??0):0;if(dep>Number(v.precio_rd))throw fail(400,'Separación superior al precio');const exp=kind==='RESERVA_COMPRA'?(b.expiresAt?date(b.expiresAt):new Date(Date.now()+72*3600000).toISOString()):null;if(exp&&new Date(exp)<=new Date())throw fail(400,'Vencimiento inválido');const x=await one(db,`INSERT INTO reservas_citas(codigo_reserva,usuario_id,vehiculo_id,sede_id,asesor_id,tipo_cita,fecha_hora_cita,monto_separacion_rd,estado,expira_en,notas_privadas,licencia_conducir) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id_reserva,codigo_reserva`,[code(kind==='RESERVA_COMPRA'?'RES':'CIT'),b.clientId,v.id_vehiculo,v.sede_id,who,kind,when,dep,kind==='RESERVA_COMPRA'?'CONFIRMADA':'SOLICITADA',exp,text(b.notes),text(b.driverLicense)]);await repo.audit(db,req.user.id,'reservas_citas',x.id_reserva,'Reserva o cita creada','INSERT');await repo.notify(db,kind==='RESERVA_COMPRA'?'reservation':'appointment','Nueva reserva o cita',x.codigo_reserva,kind==='RESERVA_COMPRA'?'reservas':'citas',x.id_reserva);return x.id_reserva;});}
post('/appointments','appointments:write',async(req,res)=>{const key=await makeBooking(req,appointmentType(req.body.type));res.status(201).json({appointment:find((await repo.bookings()).appointments,key)});});
post('/reservations','reservations:write',async(req,res)=>{const key=await makeBooking(req,'RESERVA_COMPRA');const reservation=find((await repo.bookings()).reservations,key);res.status(201).json({reservation,vehicle:await vehicle(pool,reservation.vehicleId)});});

patch('/appointments/:id', 'appointments:write', async (req, res) => {
    const key = id(req.params.id), b = req.body;

    await tx(async db => {
        const old = await one(db,
            "SELECT * FROM reservas_citas WHERE id_reserva=$1 AND tipo_cita<>'RESERVA_COMPRA'",
            [key]
        );

        if (!old) throw fail(404, 'Cita no encontrada');

        await lockedVehicle(db, old.vehiculo_id);

        const status = b.status === undefined ? null : appointmentStatus(b.status);

        const when = b.scheduledAt ? date(b.scheduledAt) : null;

        if (when && new Date(when) <= new Date())
            throw fail(400, 'La fecha debe ser futura');

        if (when && await one(db, `
            SELECT 1 FROM reservas_citas
            WHERE vehiculo_id=$1
            AND id_reserva<>$2
            AND tipo_cita<>'RESERVA_COMPRA'
            AND estado IN ('SOLICITADA','CONFIRMADA')
            AND abs(extract(epoch FROM fecha_hora_cita-$3::timestamptz))<3600
        `, [old.vehiculo_id, key, when]))
            throw fail(409, 'Conflicto de horario');

        await db.query(`
            UPDATE reservas_citas
            SET
                estado=COALESCE($2::enum_estado_reserva, estado),
                fecha_hora_cita=COALESCE($3::timestamptz, fecha_hora_cita),
                notas_privadas=COALESCE($4, notas_privadas),
                tipo_cita=COALESCE($5::enum_tipo_cita, tipo_cita)
            WHERE id_reserva=$1
        `, [
            key,
            status,
            when,
            b.notes === undefined ? null : text(b.notes),
            b.type === undefined ? null : appointmentType(b.type)
        ]);

        await repo.audit(
            db, req.user.id, 'reservas_citas',
            key, 'Cita actualizada'
        );
    });

    res.json({
        appointment: find((await repo.bookings()).appointments, key)
    });
});

patch('/reservations/:id','reservations:write',async(req,res)=>{const key=id(req.params.id);if(req.body.status!=='Cancelada')throw fail(400,'Para convertir en venta utiliza el módulo Ventas; crea una nueva reserva para reactivar');await tx(async db=>{const old=await one(db,"SELECT vehiculo_id FROM reservas_citas WHERE id_reserva=$1 AND tipo_cita='RESERVA_COMPRA'",[key]);if(!old)throw fail(404,'Reserva no encontrada');await lockedVehicle(db,old.vehiculo_id);const x=await one(db,"UPDATE reservas_citas SET estado='CANCELADA' WHERE id_reserva=$1 AND estado IN ('SOLICITADA','CONFIRMADA') RETURNING id_reserva",[key]);if(!x)throw fail(409,'Reserva no cancelable');await repo.audit(db,req.user.id,'reservas_citas',key,'Reserva cancelada');});res.json({reservation:find((await repo.bookings()).reservations,key)});});
get('/sales','sales:read',async(req,res)=>res.json({sales:await repo.sales()}));
get('/sale-opportunities','sales:create',listSaleOpportunities);
post('/sales','sales:create',registerCommercialSale);
get('/financing','financing:read',async(req,res)=>res.json({financing:await repo.financing()}));
patch('/financing/:id','financing:write',async(req,res)=>{
 const key=id(req.params.id);
 await updateFinancingCase(req.user,key,req.body);
 res.json({item:find(await repo.financing(),key)});
});
get('/ateliers','settings:read',async(req,res)=>res.json({ateliers:await ateliers({all:true}),
 provinces:(await pool.query('SELECT id_provincia id,nombre name FROM provincias ORDER BY nombre')).rows}));
post('/ateliers','settings:write',async(req,res)=>res.status(201).json({id:await saveAtelier(req.user.id,null,req.body)}));
put('/ateliers/:code','settings:write',async(req,res)=>res.json({id:await saveAtelier(req.user.id,req.params.code,req.body)}));
r.get('/documentos-comerciales/expediente/:id',requireReportRole(false),perm('sales:read'),a(async(req,res)=>{
 const pdf=await commercialPdf('expediente',req.params.id,req.user,{internal:true});
 res.set('Cache-Control','private, no-store').type('pdf').attachment('aura-expediente.pdf').send(pdf);
}));
r.use('/reports/center',reportCenterRoutes({personal:false}));
r.get(['/reports','/reports/export.csv'],requireReportRole(false));
get('/reports','reports:read',async(req,res)=>res.json(reports(await repo.snapshot(),req.query)));
get('/reports/export.csv','reports:export',async(req,res)=>{const result=reports(await repo.snapshot(),req.query);const esc=v=>'"'+String(v??'').replace(/^[=+@\-\t\r]/,"'$&").replace(/"/g,'""')+'"';const rows=[['Tipo','Código','Vehículo','Cliente','Estado','Monto RD$','Fecha'],...result.sales.map(s=>['Venta',s.code,s.vehicleTitle,s.clientName,'Completada',s.salePrice,s.soldAt]),...result.vehicles.map(v=>['Inventario',v.sku,v.title,v.location,v.status,v.priceNumeric,v.createdAt])];res.attachment('aura_motors_reporte.csv').type('text/csv').send('\uFEFF'+rows.map(r=>r.map(esc).join(',')).join('\n'));});
get('/users','users:read',async(req,res)=>res.json({users:await repo.users(),roles:(await pool.query(`SELECT r.codigo,r.nombre,r.descripcion,r.nivel_privilegio,ARRAY(SELECT p.clave FROM rol_permisos rp JOIN permisos p ON p.id_permiso=rp.permiso_id WHERE rp.rol_id=r.id_rol ORDER BY p.clave) AS permisos FROM roles r ORDER BY r.nivel_privilegio DESC`)).rows,sedes:(await pool.query('SELECT codigo_sede,nombre_comercial FROM sedes_ateliers WHERE activa ORDER BY nombre_comercial')).rows}));
post('/users','users:write',async(req,res)=>{const b=req.body,e=email(b.email),p=password(b.password),n=text(b.name,150),role=roleCodes[b.role];if(!validEmail(e)||!n||!role||!text(b.phone,40))throw fail(400,'Datos de usuario incompletos');const key=await tx(async db=>{const x=await one(db,`INSERT INTO usuarios(rol_id,nombre_completo,correo_electronico,telefono_whatsapp,password_hash,correo_verificado,titulo_cargo,sede_asignada_id) SELECT id_rol,$1,$2,$3,crypt($4,gen_salt('bf',12)),true,$5,(SELECT id_sede FROM sedes_ateliers WHERE codigo_sede=$7 AND activa) FROM roles WHERE codigo=$6 RETURNING id_usuario`,[n,e,text(b.phone,40),p,text(b.title,100),role,text(b.sedeId,30)||null]);await repo.audit(db,req.user.id,'usuarios',x.id_usuario,'Usuario creado','INSERT');return x.id_usuario;});res.status(201).json({user:await userById(pool,key)});});
patch('/users/:id','users:write',async(req,res)=>{const key=id(req.params.id),b=req.body;if(key===req.user.id&&(b.active===false||(b.role&&roleCodes[b.role]!=='ADMIN')))throw fail(409,'No puedes degradar tu cuenta');if(b.role&&!roleCodes[b.role])throw fail(400,'Rol inválido');await tx(async db=>{const x=await one(db,`UPDATE usuarios SET rol_id=coalesce((SELECT id_rol FROM roles WHERE codigo=$2),rol_id),activo=coalesce($3,activo),titulo_cargo=coalesce($4,titulo_cargo) WHERE id_usuario=$1 AND NOT contacto_crm RETURNING id_usuario`,[key,roleCodes[b.role]||null,typeof b.active==='boolean'?b.active:null,b.title===undefined?null:text(b.title,100)]);if(!x)throw fail(404,'Usuario no encontrado');if(b.active===false||b.role)await db.query('UPDATE sesiones_usuario SET revocada=true,revocada_en=now() WHERE usuario_id=$1 AND NOT revocada',[key]);await repo.audit(db,req.user.id,'usuarios',key,'Usuario actualizado');});res.json({user:await userById(pool,key)});});
post('/users/:id/reset-password','users:write',async(req,res)=>{if(req.user.roleCode!=='ADMIN')throw fail(403,'Acceso denegado');const u=await userById(pool,id(req.params.id));if(!u||!u.active)throw fail(404,'Usuario activo no encontrado');const x=await one(pool,'CALL sp_solicitar_recuperacion_password($1::varchar,NULL,$2::inet)',[u.email,req.ip]);if(!x?.p_token_reset)throw fail(400,'No se pudo crear enlace');const tok=x.p_token_reset,resetUrl=new URL('/restablecer.html',process.env.APP_URL||'http://localhost:3000');resetUrl.hash=tok;const smtpConfigured=!!(process.env.SMTP_HOST&&process.env.MAIL_FROM);let emailSent=false;if(smtpConfigured)try{await sendLink(u.email,'reset',tok);emailSent=true;}catch{}res.json({token:tok,resetUrl:String(resetUrl),expiresAt:new Date(Date.now()+30*60000).toISOString(),smtpConfigured,emailSent});});
get('/audit','audit:read',async(req,res)=>res.json({logs:await repo.logs()}));
get('/db-status','settings:read',async(req,res)=>{await pool.query('SELECT 1');res.json({database:{configured:true,connected:true,engine:'postgresql',schemaReady:true}});});
get('/settings','settings:read',async(req,res)=>res.json({settings:await repo.settings()}));
put('/settings','settings:write',async(req,res)=>{const b=req.body;await tx(async db=>{for(const key of ['companyName','brandTagline','announcementText'])if(b[key]!==undefined)await db.query('INSERT INTO ajustes_portal(clave,valor) VALUES($1,$2) ON CONFLICT(clave) DO UPDATE SET valor=excluded.valor',[key,text(b[key])]);for(const [key,col] of Object.entries({primaryPhone:'telefono',whatsappDirect:'whatsapp_directo',contactEmail:'correo',piantiniAddress:'direccion',businessHours:'horario_atencion'}))if(b[key]!==undefined)await db.query(`UPDATE sedes_ateliers SET ${col}=$1 WHERE es_sede_principal`,[text(b[key])]);if(b.santiagoAddress!==undefined)await db.query("UPDATE sedes_ateliers SET direccion=$1 WHERE codigo_sede='santiago'",[text(b.santiagoAddress)]);if(b.referenceInterestRate!==undefined||b.defaultDownPaymentPct!==undefined)await db.query("UPDATE parametros_financiamiento SET tasa_anual_defecto=coalesce($1,tasa_anual_defecto),inicial_defecto_pct=coalesce($2,inicial_defecto_pct) WHERE activo AND moneda_codigo='RD'",[b.referenceInterestRate===undefined?null:amount(b.referenceInterestRate),b.defaultDownPaymentPct===undefined?null:amount(b.defaultDownPaymentPct)]);await repo.audit(db,req.user.id,'ajustes_portal','global','Configuración actualizada');});res.json({settings:await repo.settings()});});
get('/notifications','dashboard:read',async(req,res)=>res.json(await notificationSnapshot(req.user.id)));
get('/notifications/stream','dashboard:read',async(req,res)=>{res.set({'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});res.flushHeaders();let busy=false;const send=async()=>{if(busy)return;busy=true;try{const valid=await one(pool,`SELECT 1 FROM sesiones_usuario s JOIN usuarios u ON u.id_usuario=s.usuario_id WHERE s.access_token_hash=encode(digest($1,'sha256'),'hex') AND NOT s.revocada AND s.expira_en>now() AND u.activo`,[req.accessToken]);if(!valid){res.end();return;}res.write('event: sync\ndata: '+JSON.stringify(await notificationSnapshot(req.user.id))+'\n\n');}catch{res.end();}finally{busy=false;}};const timer=setInterval(send,15000);req.on('close',()=>clearInterval(timer));res.on('close',()=>clearInterval(timer));await send();});
patch('/notifications/:id/read','dashboard:read',async(req,res)=>{await pool.query('INSERT INTO notificaciones_usuario(notificacion_id,usuario_id,leida) VALUES($1,$2,true) ON CONFLICT(notificacion_id,usuario_id) DO UPDATE SET leida=true',[id(req.params.id),req.user.id]);res.json(await notificationSnapshot(req.user.id));});
post('/notifications/read-all','dashboard:read',async(req,res)=>{await pool.query('INSERT INTO notificaciones_usuario(notificacion_id,usuario_id,leida) SELECT id,$1,true FROM notificaciones ON CONFLICT(notificacion_id,usuario_id) DO UPDATE SET leida=true',[req.user.id]);res.json(await notificationSnapshot(req.user.id));});
del('/notifications/:id','dashboard:read',async(req,res)=>{await pool.query('INSERT INTO notificaciones_usuario(notificacion_id,usuario_id,archivada) VALUES($1,$2,true) ON CONFLICT(notificacion_id,usuario_id) DO UPDATE SET archivada=true',[id(req.params.id),req.user.id]);res.json(await notificationSnapshot(req.user.id));});return r;}
