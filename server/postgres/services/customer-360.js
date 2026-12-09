import { one } from '../db.js';
import { clientScopeSql } from './commercial-scope.js';
import { quoteStatusSql } from './cotizaciones.js';
import { opportunityStages } from './opportunity-stages.js';
import { reservationScope } from './reservation-advisor.js';
import { memberView } from './rewards.js';
import { fail, id } from './util.js';

const pageSize = 20;
const commercialDay = new Intl.DateTimeFormat('sv-SE',{dateStyle:'short',timeZone:'America/Santo_Domingo'});
const appointmentLabels = {
  TEST_DRIVE_PRIVADO:'Prueba de manejo', VISITA_PRIVADA:'Visita privada', ENTREGA_LLAVES:'Entrega de vehículo',
  SEGUIMIENTO:'Seguimiento', INSPECCION_TECNICA:'Inspección técnica'
};
const bookingStates = {
  SOLICITADA:'Solicitada', CONFIRMADA:'Confirmada', COMPLETADA:'Completada', CANCELADA:'Cancelada', EXPIRADA:'Expirada'
};
const employeeTargets = {
  inquiry:'consultas', opportunity:'oportunidades', opportunity_change:'oportunidades', quote:'cotizaciones',
  reservation:'reservas', appointment:'agenda', test_drive:'pruebasManejo', financing:'financiamiento',
  sale:'ventas', comparison:'comparaciones', waitlist:'comparaciones', satisfaction:'cotizaciones', claim:'cotizaciones'
};
const adminTargets = {
  inquiry:'consultas', opportunity:'supervisionCrm', opportunity_change:'supervisionCrm',
  reservation:'reservas', appointment:'citas', test_drive:'supervisionCrm', financing:'financiamiento',
  sale:'ventas', delivery:'entregas', trade_in:'tradein', after_sales:'posventa', studio:'studioAdmin',
  comparison:'supervisionCrm', waitlist:'supervisionCrm', rewards_level:'rewards', satisfaction:'posventa', claim:'posventa'
};
const reports = {
  opportunity:'oportunidades', opportunity_change:'oportunidades', quote:'cotizaciones', reservation:'citas',
  appointment:'citas', test_drive:'pruebas', financing:'financiamientos', trade_in:'tasaciones',
  sale:'ventas', after_sales:'posventa', waitlist:'demanda'
};
const mine = alias => '($3 OR '+alias+'.asesor_id=$2)';
const portfolioOperation = alias => '($3 OR ($4 AND '+alias+'.asesor_id=$2))';
const commercialOperation = alias =>
  '($3 OR ('+alias+'.asesor_id=$2 AND ($4 OR '+
    reservationScope('$1','$2',alias+'.vehiculo_id')+')))';
const byInquiry = '($3 OR q.asesor_asignado_id=$2 OR ($4 AND q.asesor_asignado_id IS NULL))';

function cursorOf(value) {
  if (value == null || value === '') return [null,null];
  if (typeof value!=='string'||value.length>240||!/^[\w-]+$/.test(value))throw fail(400,'Cursor del expediente inválido.');
  try {
    const [at,key] = JSON.parse(Buffer.from(value,'base64url').toString('utf8'));
    if (typeof at!=='string'||typeof key!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(at)
      ||!Number.isFinite(Date.parse(at))||!/^[a-z_]+:[\w:-]{1,90}$/.test(key))throw new Error('cursor');
    return [at,key];
  } catch {
    throw fail(400,'Cursor del expediente inválido.');
  }
}

const event = (kind,record,stamp,title,status,detail,source,{
  vehicle='NULL::uuid', key=record, reference=stamp
}={}) => `SELECT '${kind}:'||(${key})::text,'${kind}',(${record})::text,${stamp},(${title})::text,
    (${status})::text,(${detail})::text,${vehicle},${reference} ${source}`;

function activities(user){
  const has=permission=>user.permissions.includes(permission);
  const activity=[
    event('registration','u.id_usuario','u.created_at',"'Registro del cliente'",'NULL','NULL',
      'FROM usuarios u WHERE u.id_usuario=$1')
  ];
  if(has('inquiries:read'))activity.push(
    event('inquiry','q.id_solicitud','q.created_at',"'Consulta '||q.codigo_seguimiento",
      'q.estado::text',"coalesce(v.titulo,q.vehiculo_interes_ref,q.tipo_solicitud::text)",
      'FROM solicitudes_contacto q LEFT JOIN vehiculos v ON v.id_vehiculo=q.vehiculo_id WHERE q.usuario_id=$1 AND '+byInquiry,
      {vehicle:'q.vehiculo_id'})
  );
  if(has('oportunidades:gestionar'))activity.push(
    event('opportunity','o.id','o.creada_en',"'Oportunidad '||o.codigo",'o.etapa::text',
      "concat_ws(' · ',v.titulo,o.siguiente_accion)",
      'FROM oportunidades_comerciales o LEFT JOIN vehiculos v ON v.id_vehiculo=o.vehiculo_id WHERE o.cliente_id=$1 AND '+commercialOperation('o'),
      {vehicle:'o.vehiculo_id'}),
    event('opportunity_change','o.id','h.fecha',"'Cambio en '||o.codigo",'h.etapa_nueva::text','h.motivo','FROM historial_oportunidades h JOIN oportunidades_comerciales o ON o.id=h.oportunidad_id WHERE o.cliente_id=$1 AND '+commercialOperation('o'),
      {key:'h.id',vehicle:'o.vehiculo_id',reference:'o.creada_en'})
  );
  if(has('cotizaciones:leer'))activity.push(
    event('quote','q.id','coalesce(q.emitida_en,q.creada_en)',"'Cotización COT-'||q.numero",quoteStatusSql('q'),
      'v.titulo','FROM cotizaciones q JOIN vehiculos v ON v.id_vehiculo=q.vehiculo_id WHERE q.cliente_id=$1 AND '+commercialOperation('q'),
      {vehicle:'q.vehiculo_id'})
  );
  const commercialAppointments='FROM reservas_citas q JOIN vehiculos v ON v.id_vehiculo=q.vehiculo_id JOIN sedes_ateliers s ON s.id_sede=q.sede_id ';
  if(has('reservations:read'))activity.push(
    event('reservation','q.id_reserva','q.created_at',"'Reserva '||q.codigo_reserva",'q.estado::text',
      "concat_ws(' · ',v.titulo,s.nombre_comercial)",commercialAppointments+"WHERE q.usuario_id=$1 AND q.tipo_cita='RESERVA_COMPRA' AND "+mine('q'),
      {vehicle:'q.vehiculo_id',reference:'q.fecha_hora_cita'})
  );
  if(has('appointments:read'))activity.push(
    event('appointment','q.id_reserva',"CASE WHEN q.estado='COMPLETADA' THEN coalesce(c.fin,q.updated_at) ELSE q.created_at END",
      "q.tipo_cita::text||' · '||q.codigo_reserva",'q.estado::text',"concat_ws(' · ',v.titulo,s.nombre_comercial)",
      commercialAppointments+"LEFT JOIN asistencia_comercial c ON c.cita_id=q.id_reserva WHERE q.usuario_id=$1 AND q.tipo_cita<>'RESERVA_COMPRA' "
        +'AND ($3 OR q.asesor_id=$2 OR ($4 AND q.asesor_id IS NULL))',
      {vehicle:'q.vehiculo_id',reference:'q.fecha_hora_cita'})
  );
  if(has('pruebas-manejo:gestionar'))activity.push(
    event('test_drive','t.id','coalesce(t.regreso,t.salida)',"'Prueba de manejo · '||q.codigo_reserva",
      "CASE WHEN t.regreso IS NOT NULL THEN 'Finalizada' ELSE 'En curso' END",'v.titulo',
      'FROM pruebas_manejo t JOIN reservas_citas q ON q.id_reserva=t.cita_id JOIN vehiculos v ON v.id_vehiculo=t.vehiculo_id '
        +'WHERE t.cliente_id=$1 AND '+mine('t'),
      {vehicle:'t.vehiculo_id',reference:'t.salida'})
  );
  if(has('financing:read'))activity.push(
    event('financing','f.id_simulacion','f.created_at',"'Financiamiento · '||v.titulo",
      'f.estado_gestion::text','f.banco',
      'FROM simulaciones_financiamiento f JOIN vehiculos v ON v.id_vehiculo=f.vehiculo_id WHERE f.usuario_id=$1 AND '+mine('f'),
      {vehicle:'f.vehiculo_id'})
  );
  if(has('tasaciones:administrar')||has('tasaciones:asignadas'))activity.push(
    event('trade_in','t.id','t.creado_en',"'Tasación Trade-In'",'t.estado::text',
      "concat_ws(' ',t.marca,t.modelo,t.anio)",'FROM tasaciones t WHERE t.cliente_id=$1 AND '+mine('t'),
      {vehicle:'t.vehiculo_interes_id'})
  );
  const sales='JOIN ventas s ON s.id_venta=x.venta_id JOIN vehiculos v ON v.id_vehiculo=s.vehiculo_id '
    +'WHERE s.usuario_id=$1 AND '+mine('s');
  if(has('sales:read'))activity.push(
    event('sale','s.id_venta','s.vendido_en',"'Compra '||s.codigo","'Registrada'",'v.titulo',
      'FROM ventas s JOIN vehiculos v ON v.id_vehiculo=s.vehiculo_id WHERE s.usuario_id=$1 AND '+mine('s'),
      {vehicle:'s.vehiculo_id'})
  );
  if(has('entregas:gestionar'))activity.push(
    event('delivery','s.id_venta','x.fecha',"'Entrega · '||s.codigo",'x.etapa::text','v.titulo',
      'FROM seguimiento_entregas x '+sales,{key:'x.id',vehicle:'s.vehiculo_id'})
  );
  if(has('atencion:gestionar'))activity.push(
    event('satisfaction','q.id','r.respondida_en',"'Evaluación · '||q.tipo","'Respondida'","r.valoracion||' de 5'",
      'FROM aura_encuestas_operaciones q JOIN aura_encuesta_respuestas r ON r.encuesta_id=q.id WHERE q.cliente_id=$1 AND '+mine('q')),
    event('claim','q.id','coalesce(q.resuelta_en,q.creada_en)',"'Experiencia · '||q.tipo",'q.estado','q.categoria',
      'FROM aura_reclamaciones q WHERE q.cliente_id=$1 AND ($3 OR q.responsable_id=$2)'),
    event('after_sales','x.id','x.creado_en',"'Posventa · '||x.tipo",'x.estado::text','v.titulo',
      'FROM servicios_posventa x '+sales,{vehicle:'s.vehiculo_id'}),
    event('message','m.id','m.enviado_en',"coalesce('Mensaje · '||c.asunto,'Mensaje comercial')","CASE WHEN m.leido_en IS NULL THEN 'Sin leer' ELSE 'Leído' END",'left(m.contenido,240)',
      'FROM mensajes_cliente m LEFT JOIN conversaciones_cliente c ON c.id=m.conversacion_id WHERE m.cliente_id=$1 AND '+mine('m'))
  );
  if(has('studio:atender'))activity.push(
    event('studio','q.id','q.actualizado_en',"'Aura Studio · '||q.nombre",'q.estado::text','v.titulo',
      'FROM studio_configuraciones q JOIN vehiculos v ON v.id_vehiculo=q.vehiculo_id '
        +'JOIN solicitudes_contacto c ON c.id_solicitud=q.solicitud_id WHERE q.cliente_id=$1 AND ($3 OR $4 OR c.asesor_asignado_id=$2)',
      {vehicle:'q.vehiculo_id'})
  );
  if(has('comparaciones:gestionar'))activity.push(
    event('comparison','c.id','c.creada_en',"'Comparación · '||c.titulo",
      "CASE WHEN c.publicada_en IS NOT NULL THEN 'Publicada' ELSE 'Borrador' END",`(SELECT string_agg(d.titulo,' · ' ORDER BY d.posicion) FROM comparacion_comercial_detalles d WHERE d.comparacion_id=c.id)`,
      'FROM comparaciones_comerciales c WHERE c.cliente_id=$1 AND '+portfolioOperation('c'))
  );
  if(has('espera:gestionar'))activity.push(
    event('waitlist','q.id','q.creada_en',"'Lista de espera'",'q.estado::text',"concat_ws(' · ',b.nombre,m.nombre,q.version_preferida)",
      'FROM lista_espera_vehiculos q JOIN modelos m ON m.id_modelo=q.modelo_id JOIN marcas b ON b.id_marca=m.marca_id WHERE q.cliente_id=$1 AND '+portfolioOperation('q'),
      {vehicle:'q.vehiculo_localizado'})
  );
  activity.push(
    event('note','n.id','n.created_at',"'Nota comercial'",'NULL','left(n.texto,500)',
      'FROM notas_cliente_crm n WHERE n.usuario_id=$1 AND n.vencimiento IS NULL AND ($3 OR coalesce(n.responsable_id,n.autor_id)=$2)'),
    event('follow_up','n.id','coalesce(n.completado_en,n.created_at)',"'Seguimiento comercial'",
      "CASE WHEN n.completado_en IS NULL THEN 'Pendiente' ELSE 'Completado' END",'left(n.texto,500)',
      'FROM notas_cliente_crm n WHERE n.usuario_id=$1 AND n.vencimiento IS NOT NULL AND ($3 OR coalesce(n.responsable_id,n.autor_id)=$2)',
      {reference:'n.vencimiento'}),
    event('rewards_level','h.id','h.created_at',"'Aura Rewards · cambio de nivel'",'l.name','NULL',
      'FROM rewards_level_history h JOIN rewards_levels l ON l.id=h.level_id WHERE h.customer_id=$1 AND $4')
  );
  return activity.join('\nUNION ALL\n');
}

export async function customer360(db,user,customer,{limit=pageSize,cursor=null}={}){
  const admin=user.roleCode==='ADMIN';
  if(!(admin||user.roleCode==='ASESOR_CONCIERGE')||!user.permissions.includes('clients:read'))
    throw fail(403,'Acceso al expediente no autorizado.');
  const size=Number(limit);
  if(!Number.isInteger(size)||size<1||size>50)throw fail(400,'El expediente admite de 1 a 50 eventos por consulta.');
  const bound=[id(customer),user.id,admin];
  const after=cursorOf(cursor);
  const profile=await one(db,`SELECT u.id_usuario id,u.nombre_completo name,u.correo_electronico email,u.telefono_whatsapp phone,
    u.created_at "createdAt",p.asesor_id "advisorId",z.nombre_completo "advisorName",
    CASE WHEN $3 OR p.asesor_id=$2 THEN u.cedula_rnc END "documentId",
    p.ciudad city,p.segmento segment,p.contacto_preferido "preferredContact",s.nombre_comercial atelier
    FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id LEFT JOIN perfiles_crm p ON p.usuario_id=u.id_usuario
    LEFT JOIN usuarios z ON z.id_usuario=p.asesor_id LEFT JOIN preferencias_usuario pref ON pref.usuario_id=u.id_usuario
    LEFT JOIN sedes_ateliers s ON s.id_sede=coalesce(pref.sede_preferida_id,z.sede_asignada_id,u.sede_asignada_id)
    WHERE u.id_usuario=$1 AND r.codigo='CLIENTE_VIP' AND ${clientScopeSql('u','p','$3','$2')}`,bound);
  if(!profile)throw fail(404,'Expediente no disponible.');
  const portfolio=admin||profile.advisorId===user.id;
  const {activity,summary,interests,brands}=await one(db,`WITH options AS (SELECT $1::uuid customer,$2::uuid actor,$3::boolean admin,$4::boolean portfolio),
    events(id,kind,"recordId",at,title,status,detail,vehicle_id,"referenceAt") AS (
      ${activities(user)}
    ), vehicle_interest AS (
      SELECT vehicle_id,max(at) at FROM (
        SELECT vehicle_id,at FROM events WHERE vehicle_id IS NOT NULL AND kind IN ('inquiry','opportunity','quote','reservation','studio','waitlist')
        UNION ALL SELECT vehiculo_id,creado_en FROM favoritos_cliente WHERE cliente_id=$1 AND $4
      ) v GROUP BY vehicle_id
    ), branch AS (
      SELECT json_agg(d) items FROM (
        SELECT v.id_vehiculo id,v.titulo title,v.publicado published
        FROM vehicle_interest x JOIN vehiculos v ON v.id_vehiculo=x.vehicle_id ORDER BY x.at DESC,v.id_vehiculo LIMIT 12
      ) d
    ), brand_interest AS (
      SELECT m.marca_id id FROM vehicle_interest x JOIN vehiculos v ON v.id_vehiculo=x.vehicle_id JOIN modelos m ON m.id_modelo=v.modelo_id
      UNION SELECT m.marca_id FROM lista_espera_vehiculos l JOIN modelos m ON m.id_modelo=l.modelo_id
        WHERE l.cliente_id=$1 AND ${portfolioOperation('l')}
      UNION SELECT marca_id FROM marcas_seguidas WHERE cliente_id=$1 AND $4
    )
    SELECT coalesce((SELECT json_agg(d ORDER BY d.at DESC,d.id DESC) FROM (
      SELECT id,kind,"recordId",at,title,status,detail,"referenceAt",
        to_char(at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') "cursorAt"
      FROM events WHERE ($5::timestamptz IS NULL OR (at,id)<($5::timestamptz,$6::text))
      ORDER BY at DESC,id DESC LIMIT $7::int
    ) d),'[]') activity,
    (SELECT json_build_object(
      'lastActivityAt',max(at) FILTER(WHERE at<=now()),'purchases',count(*) FILTER(WHERE kind='sale'),
      'lastPurchaseAt',max(at) FILTER(WHERE kind='sale'),
      'openOpportunities',count(*) FILTER(WHERE kind='opportunity' AND status IN ('1','2','3','4','5','6','7')),
      'pendingTasks',count(*) FILTER(WHERE kind='follow_up' AND status='Pendiente')
    ) FROM events) summary,
    coalesce((SELECT items FROM branch),'[]') interests,
    coalesce((SELECT json_agg(json_build_object('id',b.id_marca,'name',b.nombre) ORDER BY b.nombre)
      FROM marcas b JOIN brand_interest i ON i.id=b.id_marca),'[]') brands`,[...bound,portfolio,...after,size+1]);
  const result=activity.slice(0,size);
  const last=result.at(-1);
  const nextCursor=activity.length>size?Buffer.from(JSON.stringify([last.cursorAt,last.id])).toString('base64url'):null;
  const lastPurchaseAt=summary.lastPurchaseAt;
  const monthsSincePurchase=lastPurchaseAt?(Date.now()-Date.parse(lastPurchaseAt))/86400000/30.4375:0;
  const repurchaseSuggested=portfolio&&summary.openOpportunities===0&&monthsSincePurchase>=36;
  const rewards=portfolio?await memberView(db,customer,{staff:true}):null;
  return {
    profile:{...profile,lastActivityAt:summary.lastActivityAt,vehicles:interests,brands},
    summary:{...summary,repurchaseSuggested,repurchaseReason:repurchaseSuggested?'Última compra hace al menos 36 meses y sin oportunidad abierta.':null},
    rewards,
    events:result.map(row=>present(row,admin,user.permissions.includes('reports:read'))),
    nextCursor
  };
}

function present({cursorAt,referenceAt,...item},admin,canReport){
  const stage=['opportunity','opportunity_change'].includes(item.kind);
  const booking=['appointment','reservation'].includes(item.kind);
  const status=stage?opportunityStages[Number(item.status)-1]||item.status:
    booking?bookingStates[item.status]||item.status:item.status;
  const title=item.kind==='appointment'?item.title.replace(/^\w+/,word=>appointmentLabels[word]||word):item.title;
  const report=reports[item.kind];
  const href=admin&&canReport&&report&&referenceAt
    ?'/admin.html?'+new URLSearchParams({report,record:item.recordId,day:commercialDay.format(new Date(referenceAt))})
    :item.kind==='quote'&&status!=='Borrador'?'/api/cotizaciones/'+encodeURIComponent(item.recordId)+'/pdf':undefined;
  return {...item,status,title,href,module:(admin?adminTargets:employeeTargets)[item.kind],scheduledAt:item.kind==='follow_up'?referenceAt:undefined};
}

