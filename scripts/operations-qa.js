import assert from 'node:assert/strict';
import express from 'express';
import {randomBytes} from 'node:crypto';
if (!/^AuraMotorsQA_[A-Za-z0-9_]+$/.test(process.env.DB_NAME || '') || process.env.DATABASE_URL ||
    !['localhost','127.0.0.1','::1'].includes(process.env.DB_HOST || 'localhost')) throw new Error('DB_NAME debe apuntar a una copia QA local.');
const {createApp}=await import('../server/app.js');
const {pool}=await import('../server/postgres/db.js');
const {userById}=await import('../server/postgres/middleware/auth.js');
const identity=(await pool.query('SELECT current_database() name,inet_server_addr()::text address')).rows[0];
assert.equal(identity.name,process.env.DB_NAME);
assert.match(identity.address,/^(127\.|::1)/);
const one=async(sql,args)=>(await pool.query(sql,args)).rows[0];
const op=await one('SELECT cliente_id,asesor_id FROM oportunidades_comerciales WHERE codigo=3');
const account=await one("SELECT u.id_usuario id FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id WHERE r.codigo='ADMIN' AND u.activo ORDER BY u.created_at LIMIT 1");
const roles=new Map(await Promise.all(Object.entries({advisor:op.asesor_id,customer:op.cliente_id,admin:account.id}).map(async ([role,id])=>[role,await userById(pool,id)])));
const app=express();
app.use((req,res,next)=>{req.user=roles.get(req.get('x-aura-qa'));next()});
app.use(createApp());
const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
const base='http://127.0.0.1:'+server.address().port+'/api';
async function request(label,role,method,path,body,status,cookie){
 const res=await fetch(base+path,{method,headers:{'x-aura-qa':role,'content-type':'application/json',...(cookie?{cookie}:{})},body:body?JSON.stringify(body):undefined});
 const raw=await res.text();
 const data=res.headers.get('content-type')?.includes('application/json')?JSON.parse(raw):raw;
 assert.equal(res.status,status,label+' '+(data?.error||''));
 console.log('OK',label,status);
 return {data,res};
}
try{

 const unit=await one("SELECT id_vehiculo id,sede_id FROM vehiculos WHERE publicado AND estado_inventario='DISPONIBLE' ORDER BY id_vehiculo LIMIT 1");
 const other=await one(`INSERT INTO usuarios(rol_id,nombre_completo,correo_electronico,telefono_whatsapp,password_hash,correo_verificado,sede_asignada_id)
   SELECT id_rol,'Asesor de destino QA','destino-'\||gen_random_uuid()||'@example.invalid','8095550100',crypt(gen_random_uuid()::text,gen_salt('bf')),true,$1
   FROM roles WHERE codigo='ASESOR_CONCIERGE' RETURNING id_usuario`,[unit.sede_id]);
 roles.set('destination',await userById(pool,other.id_usuario));
 const appointment=await one("INSERT INTO reservas_citas(codigo_reserva,usuario_id,vehiculo_id,sede_id,asesor_id,tipo_cita,fecha_hora_cita,estado) VALUES('QA-CITA-'||left(gen_random_uuid()::text,8),$1,$2,$3,$4,'TEST_DRIVE_PRIVADO',now(),'CONFIRMADA') RETURNING id_reserva",[op.cliente_id,unit.id,unit.sede_id,op.asesor_id]);
 const reach='/empleado/asistencia', test='/empleado/pruebas-manejo', reception=reach+'/'+appointment.id_reserva;
 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/vasAAAAASUVORK5CYII=';
 const current=await request('Recepción lista la cita de hoy','advisor','GET',reach,null,200);
 assert.ok(current.data.items.some(x=>x.id===appointment.id_reserva));
 await request('Recepción fuera de cartera','destination','PATCH',reception,{estado:'Presente'},404);
 await request('No asistió antes de tolerancia','advisor','PATCH',reception,{estado:'No asistió'},409);
 await request('Recepción sin saltos de estado','advisor','PATCH',reception,{estado:'Atendido',resultado:'Control'},409);
 for(const state of ['Presente','En atención','Atendido'])await request('Recepción '+state,'advisor','PATCH',reception,{estado:state,resultado:'Seguimiento QA'},204);
 const {data:drive}=await request('Consultar agenda y checklist de prueba','advisor','GET',test,null,200);
 assert.ok(drive.citas.some(x=>x.id===appointment.id_reserva));
 const start={cita_id:appointment.id_reserva,km:100,combustible:85,exterior:'Revisado',interior:'Revisado',checklist:drive.checks.salida,foto:png,foto_autorizada:true};
 await request('Rechaza fotografía sin autorización','advisor','POST',test,{...start,foto_autorizada:false},400);
 const {data:driveId}=await request('Registrar salida','advisor','POST',test,start,201);
 await request('Evitar segunda salida','advisor','POST',test,start,409);
 const close={km:110,combustible:83,estado:'Revisado',interes:'Medio',siguiente_accion:'Seguimiento QA',checklist:drive.checks.regreso};
 await request('Rechaza odómetro inferior','advisor','PATCH',test+'/'+driveId.id,{...close,km:99},400);
 await request('Registra regreso','advisor','PATCH',test+'/'+driveId.id,close,204);
 const photo=await one('SELECT id FROM fotos_prueba_manejo WHERE prueba_id=$1',[driveId.id]);
 await request('Foto autorizada visible para asesor','advisor','GET',test+'/foto/'+photo.id,null,200);
 await request('Foto privada para asesor ajeno','destination','GET',test+'/foto/'+photo.id,null,404);

 const radar='/empleado/reactivacion';
 await pool.query("UPDATE oportunidades_comerciales SET etapa=5,actualizada_en=now()-interval '20 days' WHERE codigo=3");
 const {data:rad}=await request('Reactivación lista evidencia comercial','advisor','GET',radar+'?motivo=negociacion',null,200);
 const item=rad.items.find(x=>x.cliente===op.cliente_id);
 assert.ok(item);
 const track={cliente:item.cliente,motivo:item.motivo,evidencia:item.evidencia,accion:'Programado',resultado:'Seguimiento QA',fecha:new Date(Date.now()+86400000).toISOString()};
 await request('Reactivación restringida a cartera','destination','POST',radar,track,404);
 await request('Registrar reactivación programada','advisor','POST',radar,track,204);
 await request('Rechaza la misma evidencia dos veces','advisor','POST',radar,track,409);
 assert.ok(await one('SELECT 1 FROM notas_cliente_crm WHERE usuario_id=$1 AND texto=$2 AND vencimiento>now()',[op.cliente_id,track.resultado]));

 const trade='/tasaciones';
 const form={marca:'Marca QA',modelo:'Modelo QA',anio:2022,kilometraje:65000,combustible:'Gasolina',transmision:'Automática',color:'Gris',condicion:'Buena',accidentes:'Ninguno',mecanica:'Revisada',carroceria:'Revisada',fotos:['Exterior','Interior'].map(category=>({category,data:'data:image/png;base64,'+png}))};
 await request('Tasación requiere fotos exterior e interior','customer','POST',trade,{...form,fotos:form.fotos.slice(0,1)},400);
 const {data:created}=await request('Cliente registra tasación y fotografías','customer','POST',trade,form,201);
 const tid=trade+'/'+created.item.id;
 async function version(role){return (await request('Consultar versión de tasación',role,'GET',tid,null,200)).data.item.actualizado_en;}
 const v=await version('admin');
 await request('Asignar tasación','admin','PATCH',tid,{accion:'asignar',asesor_id:op.asesor_id,version:v},200);
 await request('Rechaza versión desactualizada','admin','PATCH',tid,{accion:'cancelar',version:v},409);
 await request('Asesor ajeno no ve tasación','destination','GET',tid,null,404);
 await request('Asesor registra valoración','advisor','PATCH',tid,{accion:'valorar',importe:200000,version:await version('advisor')},200);
 await request('Administración envía oferta','admin','PATCH',tid,{accion:'ofertar',importe:180000,version:await version('admin')},200);
 const {data:quote}=await request('Cliente consulta oferta','customer','GET',tid,null,200);
 assert.equal(Number(quote.item.oferta_rd),180000);
 assert.ok(!('preliminar_rd' in quote.item)&&quote.fotos.length===2);
 await request('Cliente acepta oferta','customer','PATCH',tid,{accion:'aceptar',version:quote.item.actualizado_en},200);
 const prior=await one('SELECT id_venta FROM ventas WHERE usuario_id=$1 ORDER BY vendido_en DESC LIMIT 1',[op.cliente_id]);
 assert.ok(prior,'La copia de QA debe contener una venta histórica del cliente.');
 await request('Registrar adquisición vinculada a compra','admin','PATCH',tid,{accion:'adquirir',venta_id:prior.id_venta,version:await version('admin')},200);
 const proof=await one('SELECT id FROM cotizaciones WHERE emitida_en IS NOT NULL ORDER BY emitida_en DESC LIMIT 1');
 assert.ok(proof,'La copia de QA requiere una cotización emitida.');
 const pdfResponse=await fetch(base+'/cotizaciones/'+proof.id+'/pdf',{headers:{'x-aura-qa':'admin'}});
 assert.equal(pdfResponse.status,200);
 const pdf=Buffer.from(await pdfResponse.arrayBuffer());
 assert.match(pdf.subarray(0,8).toString(),/^%PDF-/);
 const docRoute='/atencion/clientes/'+op.cliente_id+'/documentos';
 const doc={titulo:'Documento de una venta QA',categoria:'Comprobante',tipoVinculo:'venta',referencia:prior.id_venta,pdf:pdf.toString('base64')};
 await request('Rechaza archivo que no es PDF','admin','POST',docRoute,{...doc,pdf:Buffer.from('Archivo no admitido').toString('base64')},400);
 await request('Asocia un PDF real a la venta','admin','POST',docRoute,doc,201);
 const {data:files}=await request('Mi Aura lista los documentos propios','customer','GET','/mi-aura/documentos',null,200);
 const invoice=files.documentos.find(item=>item.titulo===doc.titulo);
 assert.ok(invoice?.venta);
 const download=await fetch(base+'/mi-aura/documentos/'+invoice.id+'/descargar',{headers:{'x-aura-qa':'customer'}});
 assert.equal(download.status,200);
 assert.deepEqual(Buffer.from(await download.arrayBuffer()),pdf);
 await request('Asesor ajeno no puede descargar el PDF','destination','GET',docRoute+'/'+invoice.id,null,404);

 const newCustomer=await one("INSERT INTO usuarios(rol_id,nombre_completo,correo_electronico,telefono_whatsapp,password_hash,correo_verificado) SELECT id_rol,'Cliente de transferencia QA','qa-'||gen_random_uuid()||'@example.invalid','8095550144',crypt(gen_random_uuid()::text,gen_salt('bf')),true FROM roles WHERE codigo='CLIENTE_VIP' RETURNING id_usuario");
 await pool.query('INSERT INTO perfiles_crm(usuario_id,asesor_id) VALUES($1,$2)',[newCustomer.id_usuario,op.asesor_id]);
 const {data:opp}=await request('Crear oportunidad transferible','advisor','POST','/oportunidades',{cliente_id:newCustomer.id_usuario,vehiculo_id:unit.id,origen:'Directa',presupuesto_rd:300000,valor_rd:300000,probabilidad:20,prioridad:'Normal',siguiente_accion:'Revisar QA'},201);
 const transfers='/empleado/transferencias', adminTransfer='/admin/transferencias';
 const transfer={cliente_id:newCustomer.id_usuario,destino_id:other.id_usuario,motivo:'Cobertura QA',resumen:'Traslado de oportunidad QA',operaciones:[{tipo:'oportunidad',id:opp.id}]};
 const protectedOp=await one('SELECT id FROM oportunidades_comerciales WHERE codigo=3');
 await request('Transferencia protege oportunidad con autorización','advisor','POST',transfers,{...transfer,cliente_id:op.cliente_id,operaciones:[{tipo:'oportunidad',id:protectedOp.id}]},409);
 await request('Protege una oportunidad abierta omitida','advisor','POST',transfers,{...transfer,operaciones:[]},409);
 const {data:tx}=await request('Solicitar transferencia','advisor','POST',transfers,transfer,201);
 await request('Evitar duplicar transferencia pendiente','advisor','POST',transfers,transfer,409);
 await request('Empleado no aprueba traspaso','advisor','PATCH',transfers+'/'+tx.id,{estado:'Aprobada',decision:'QA'},403);
 await request('Administración aprueba traspaso','admin','PATCH',adminTransfer+'/'+tx.id,{estado:'Aprobada',decision:'QA'},204);
 const owner=await one('SELECT o.asesor_id,p.asesor_id perfil FROM oportunidades_comerciales o JOIN perfiles_crm p ON p.usuario_id=o.cliente_id WHERE o.id=$1',[opp.id]);
 assert.equal(owner.asesor_id,other.id_usuario);assert.equal(owner.perfil,other.id_usuario);
 await request('Asesor original pierde la oportunidad trasladada','advisor','GET','/oportunidades/'+opp.id,null,404);
 await request('Asesor de destino consulta la oportunidad','destination','GET','/oportunidades/'+opp.id,null,200);

 const inventory='/admin/operaciones-inventario';
 const free=await one(`SELECT v.id_vehiculo id,v.sede_id FROM vehiculos v
   WHERE v.publicado AND v.estado_inventario='DISPONIBLE'
   AND NOT EXISTS(SELECT 1 FROM reservas_citas c WHERE c.vehiculo_id=v.id_vehiculo AND c.estado IN ('SOLICITADA','CONFIRMADA')
     AND (c.expira_en IS NULL OR c.expira_en>now())) ORDER BY v.id_vehiculo LIMIT 1`);
 assert.ok(free);
 const site=await one('SELECT id_sede FROM sedes_ateliers WHERE activa AND id_sede<>$1 LIMIT 1',[free.sede_id]);
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santo_Domingo'}).format(new Date());
 const move={vehiculo:free.id,origen:free.sede_id,destino:site.id_sede,responsable:op.asesor_id,programado:today,motivo:'Traslado QA'};
 await request('Traslado rechaza una unidad con cita activa','admin','POST',inventory+'/traslados',{...move,vehiculo:unit.id},409);
 const {data:moveId}=await request('Registrar traslado entre sedes','admin','POST',inventory+'/traslados',move,201);
 const movePath=inventory+'/traslados/'+moveId.id;
 await request('Traslado no permite omitir autorización','admin','PATCH',movePath,{estado:'Recibido'},409);
 await request('Autorizar traslado','admin','PATCH',movePath,{estado:'Autorizado'},200);
 await request('Despachar unidad','admin','PATCH',movePath,{estado:'En tránsito'},200);
 const {data:transit}=await request('Catálogo público durante traslado','','GET','/public/vehicles',null,200);
 assert.ok(!transit.vehicles.some(v=>v.id===free.id));
 await request('Recibir unidad en destino','admin','PATCH',movePath,{estado:'Recibido'},200);
 const at=await one('SELECT estado_inventario,publicado,sede_id FROM vehiculos WHERE id_vehiculo=$1',[free.id]);
 assert.equal(at.sede_id,site.id_sede);assert.equal(at.estado_inventario,'DISPONIBLE');assert.equal(at.publicado,true);

 const showroom='/empleado/showroom';
 await request('Activar precio promocional de QA','admin','POST',inventory+'/promociones',
  {nombre:'Promoción QA',descripcion:'Prueba local',condiciones:'No acumulable',tipo:'Monto RD',valor:10000,inicio:today,fin:today,prioridad:100,vehiculo:free.id},201);
 const {data:presented}=await request('Showroom consulta inventario real','advisor','GET',showroom,null,200);
 const promo=presented.find(x=>x.id===free.id);
 assert.equal(promo.hasPromotion,true);
 const {data:simulation}=await request('Calcular cuota sobre precio promocional','advisor','POST',showroom+'/'+free.id+'/financiamiento',
  {meses:60,entrada:Math.round(promo.priceNumeric*.2*100)/100},200);
 assert.equal(Number(simulation.precio_rd),promo.priceNumeric);

 const knowledge='/empleado/conocimiento',kbAdmin='/admin/conocimiento';
 const {data:catalog}=await request('Consultar categorías de conocimiento','admin','GET',kbAdmin,null,200);
 const topic={categoria_id:catalog.categorias[0].id,titulo:'Procedimiento de prueba QA',cuerpo:'Versión uno para pruebas.'};
 const {data:draft}=await request('Crear borrador de conocimiento','admin','POST',kbAdmin,topic,201);
 await request('Borrador no visible para el asesor','advisor','GET',knowledge+'/'+draft.id,null,404);
 await request('Publicar procedimiento','admin','PATCH',kbAdmin+'/'+draft.id,{estado:'Publicado'},204);
 const {data:published}=await request('Leer versión publicada','advisor','GET',knowledge+'/'+draft.id,null,200);
 assert.equal(published.cuerpo,topic.cuerpo);
 await request('Guardar artículo como favorito','advisor','PUT',knowledge+'/'+draft.id+'/favorito',{favorito:true},204);
 const {data:favorite}=await request('Consultar artículos favoritos','advisor','GET',knowledge+'?favoritos=true',null,200);
 assert.ok(favorite.items.some(x=>x.id===draft.id));
} finally {await new Promise(resolve=>server.close(resolve));await pool.end();}
