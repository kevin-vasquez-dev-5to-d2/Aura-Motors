import {one,pool} from '../db.js';
import {audit,notify} from '../repositories/operations.js';
import {fail} from './util.js';

export const reservationActive = alias=>`${alias}.tipo_cita='RESERVA_COMPRA' AND ${alias}.estado IN ('SOLICITADA','CONFIRMADA')
  AND ${alias}.expira_en>now()`;
export const reservationScope=(client,advisor,vehicle=null,reservation=null)=>`EXISTS(SELECT 1 FROM reservas_citas ar
  WHERE ar.usuario_id=${client} AND ar.asesor_id=${advisor} AND ${reservationActive('ar')}
  ${vehicle?'AND ar.vehiculo_id='+vehicle:''} ${reservation?'AND ar.id_reserva='+reservation:''})`;
const eligible=`u.activo AND u.correo_verificado AND NOT u.contacto_crm AND
  (u.bloqueado_hasta IS NULL OR u.bloqueado_hasta<=now()) AND coalesce(c.recibe_reservas,true)
  AND EXISTS(SELECT 1 FROM rol_permisos rp JOIN permisos p ON p.id_permiso=rp.permiso_id WHERE rp.rol_id=u.rol_id AND p.clave='reservations:read')
  AND EXISTS(SELECT 1 FROM rol_permisos rp JOIN permisos p ON p.id_permiso=rp.permiso_id WHERE rp.rol_id=u.rol_id AND p.clave='reservations:write')`;

const candidatesSql=`SELECT u.id_usuario id,u.nombre_completo name,u.sede_asignada_id "siteId",s.nombre_comercial site,
  c.correo email,c.telefono phone,c.foto_url photo,coalesce(c.recibe_reservas,true) "acceptsReservations",
  (${eligible} AND s.activa AND NOT agenda_tiene_bloqueo(s.id_sede,u.id_usuario,now())) IS TRUE eligible,
  work.active reservations,work.appointments,work.last_assignment,op.opportunities
  FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id AND r.codigo='ASESOR_CONCIERGE'
  LEFT JOIN sedes_ateliers s ON s.id_sede=u.sede_asignada_id
  LEFT JOIN asesores_contacto_comercial c ON c.asesor_id=u.id_usuario
  CROSS JOIN LATERAL(SELECT count(*) FILTER(WHERE ${reservationActive('a')})::int active,
    count(*) FILTER(WHERE a.tipo_cita<>'RESERVA_COMPRA' AND a.estado IN ('SOLICITADA','CONFIRMADA') AND a.fecha_hora_cita>now())::int appointments,
    max(a.created_at) FILTER(WHERE a.tipo_cita='RESERVA_COMPRA') last_assignment
    FROM reservas_citas a WHERE a.asesor_id=u.id_usuario) work
  CROSS JOIN LATERAL(SELECT count(*)::int opportunities FROM oportunidades_comerciales o
    WHERE o.asesor_id=u.id_usuario AND o.etapa<8 AND o.venta_id IS NULL) op`;

export async function reservationAdvisors(db=pool,site=null){
  return (await db.query(candidatesSql+` WHERE ($1::int IS NULL OR s.id_sede=$1)
    ORDER BY work.active+work.appointments+op.opportunities,work.active,work.last_assignment NULLS FIRST,u.id_usuario`,[site])).rows;
}

const commercialAdvisorSql = site => `CASE WHEN a.id_usuario IS NULL THEN NULL ELSE jsonb_build_object(
  'name',a.nombre_completo,'title',coalesce(nullif(a.titulo_cargo,''),'Asesor Concierge'),
  'photo',ac.foto_url,'email',coalesce(ac.correo,${site}.correo),'phone',coalesce(ac.telefono,${site}.telefono),
  'emailIsAtelier',ac.correo IS NULL,'phoneIsAtelier',ac.telefono IS NULL,'available',a.activo) END`;
const commercialAdvisorJoins = advisor => `LEFT JOIN usuarios a ON a.id_usuario=${advisor}
  LEFT JOIN asesores_contacto_comercial ac ON ac.asesor_id=a.id_usuario`;

export async function customerReservations(db,customer,key=null,includeAppointments=false){
  return (await db.query(`SELECT r.id_reserva,r.codigo_reserva,r.tipo_cita,r.estado,r.fecha_hora_cita,r.expira_en,r.vehiculo_id,
    v.titulo,v.anio,c.imagen_principal_url imagen,s.nombre_comercial sede,a.nombre_completo asesor,
    ${commercialAdvisorSql('s')} advisor,
    CASE WHEN r.asesor_id IS NULL THEN 'Pendiente' ELSE 'Asignado' END "assignmentStatus",
    (${reservationActive('r')} AND coalesce(a.activo,false)) "canMessage",
    (${reservationActive('r')}) "canCancel"
    FROM reservas_citas r JOIN vehiculos v ON v.id_vehiculo=r.vehiculo_id
    LEFT JOIN vw_catalogo_vehiculos_completo c ON c.id_vehiculo=v.id_vehiculo
    JOIN sedes_ateliers s ON s.id_sede=r.sede_id ${commercialAdvisorJoins('r.asesor_id')}
    WHERE r.usuario_id=$1 AND ($2::uuid IS NULL OR r.id_reserva=$2)
      AND ($3::boolean OR r.tipo_cita='RESERVA_COMPRA') ORDER BY r.created_at DESC`,[customer,key,includeAppointments])).rows;
}

export async function concierge(db,customer){
  const active=await one(db,`SELECT r.id_reserva FROM reservas_citas r
    WHERE r.usuario_id=$1 AND ${reservationActive('r')}
    ORDER BY r.created_at DESC,r.id_reserva LIMIT 1`,[customer]);
  if(active)return (await customerReservations(db,customer,active.id_reserva))[0];
  return one(db,`SELECT ${commercialAdvisorSql('s')} advisor,a.activo "canMessage"
    FROM perfiles_crm p ${commercialAdvisorJoins('p.asesor_id')}
    JOIN roles r ON r.id_rol=a.rol_id AND r.codigo='ASESOR_CONCIERGE'
    LEFT JOIN sedes_ateliers s ON s.id_sede=a.sede_asignada_id WHERE p.usuario_id=$1 AND a.activo`,[customer]);
}

async function recordAssignment(db,r,advisor,actor,type,reason){
  await db.query(`INSERT INTO historial_asignacion_reservas(reserva_id,anterior_id,asesor_id,actor_id,tipo,motivo)
    VALUES($1,$2,$3,$4,$5,$6)`,[r.id_reserva,r.asesor_id,advisor,actor,type,reason]);
  await audit(db,actor,'reservas_citas',r.id_reserva,type+' · '+reason);
  const recipients=type==='Reasignada'&&r.asesor_id?[advisor,r.asesor_id]:[advisor];
  for(const recipient of recipients){
    const title=!recipient?'Reserva pendiente de asesor':recipient===r.asesor_id?'Reserva reasignada a otro asesor':
      type==='Reasignada'?'Reserva reasignada a tu cartera':'Nueva reserva asignada';
    await db.query(`INSERT INTO notificaciones(tipo,titulo,mensaje,modulo,entidad_id,destinatario_id)
      VALUES('reservation',$2,$3,'reservas',$1,$4)`,[r.id_reserva,title,r.codigo_reserva,recipient]);
  }
}

const openOpportunity = `etapa<8 AND venta_id IS NULL`;
async function linkOpportunity(db,r,advisor,actor,manual){
  const opp=await one(db,`SELECT o.* FROM oportunidades_comerciales o
    WHERE cliente_id=$1 AND vehiculo_id=$2 AND ${openOpportunity}
      AND (reserva_id=$3 OR reserva_id IS NULL OR NOT EXISTS(
        SELECT 1 FROM reservas_citas ar WHERE ar.id_reserva=o.reserva_id AND ${reservationActive('ar')}))
    ORDER BY (reserva_id=$3) DESC NULLS LAST,(asesor_id=$4) DESC,actualizada_en DESC,id LIMIT 1 FOR UPDATE`,
    [r.usuario_id,r.vehiculo_id,r.id_reserva,advisor]);
  if(opp){
    if(opp.asesor_id!==advisor){
      const protectedTerms=opp.cotizacion_id||await one(db,`SELECT 1 FROM autorizaciones_comerciales a
        WHERE a.oportunidad_id=$1 AND a.estado IN ('Pendiente','Aprobada')
        UNION ALL SELECT 1 FROM simulaciones_financiamiento f WHERE f.oportunidad_id=$1 LIMIT 1`,[opp.id]);
      if(protectedTerms){
        if(manual)throw fail(409,'La oportunidad ya tiene condiciones o financiamiento. Resuelve primero su transferencia en CRM.');
        await notify(db,'reservation','Transferencia comercial pendiente',
          r.codigo_reserva+' requiere revisar la transferencia del expediente en CRM.','asignacion-reservas',r.id_reserva);
        return;
      }
    }
    if(opp.reserva_id===r.id_reserva&&opp.asesor_id===advisor)return;
    await db.query('UPDATE oportunidades_comerciales SET asesor_id=$2,reserva_id=$3,actualizada_en=now() WHERE id=$1',
      [opp.id,advisor,r.id_reserva]);
    return;
  }
  const created=await one(db,`INSERT INTO oportunidades_comerciales(cliente_id,asesor_id,vehiculo_id,reserva_id,origen,etapa,presupuesto_rd,valor_rd,
     probabilidad,siguiente_accion,prioridad)
    SELECT $1,$2,v.id_vehiculo,$4,'Directa',4,0,v.precio_rd,50,'Contactar al cliente por la reserva','Normal'
    FROM vehiculos v WHERE v.id_vehiculo=$3 AND NOT EXISTS(SELECT 1 FROM oportunidades_comerciales o
      WHERE o.cliente_id=$1 AND o.vehiculo_id=$3 AND ${openOpportunity}) RETURNING id`,[r.usuario_id,advisor,r.vehiculo_id,r.id_reserva]);
  if(created)await db.query(`INSERT INTO historial_oportunidades(oportunidad_id,usuario_id,etapa_nueva,motivo)
    VALUES($1,$2,4,'Apertura por reserva de compra')`,[created.id,actor]);
}

async function updatePortfolio(db,r,advisor,previous){
  if(previous===advisor)return;
  const unrelated=previous&&await one(db,`SELECT 1 FROM oportunidades_comerciales o
      WHERE o.cliente_id=$1 AND o.asesor_id=$2 AND ${openOpportunity}
      UNION ALL SELECT 1 FROM reservas_citas ar WHERE ar.usuario_id=$1 AND ar.asesor_id=$2
        AND ar.id_reserva<>$3 AND ${reservationActive('ar')}
      UNION ALL SELECT 1 FROM cotizaciones c WHERE c.cliente_id=$1 AND c.asesor_id=$2 AND c.venta_id IS NULL
        AND c.estado IN ('Borrador','Emitida','Enviada','Aceptada','Convertida') AND c.vence_en>now() LIMIT 1`,
    [r.usuario_id,previous,r.id_reserva]);
  if(!unrelated)await db.query(`INSERT INTO perfiles_crm(usuario_id,asesor_id) VALUES($1,$2)
    ON CONFLICT(usuario_id) DO UPDATE SET asesor_id=excluded.asesor_id`,[r.usuario_id,advisor]);
}

export async function assignReservation(db,key,actor,{target=null,reason=null}={}){
  const r=await one(db,`SELECT * FROM reservas_citas a WHERE id_reserva=$1 AND ${reservationActive('a')} FOR UPDATE`,[key]);
  if(!r)throw fail(409,'La reserva de compra ya no está activa.');
  await db.query('SELECT pg_advisory_xact_lock(84721069,$1::int)',[r.sede_id]);
  const profile=await one(db,'SELECT asesor_id FROM perfiles_crm WHERE usuario_id=$1 FOR UPDATE',[r.usuario_id]);
  const candidates=(await reservationAdvisors(db,r.sede_id)).filter(a=>a.eligible);
  const advisor=target?candidates.find(a=>a.id===target):candidates.find(a=>a.id===profile?.asesor_id)||candidates[0];
  if(target&&!advisor)throw fail(409,'Selecciona un asesor comercial disponible de este atelier.');
  if(!advisor){
    await recordAssignment(db,r,null,actor,'Pendiente','Sin asesores disponibles en el atelier');
    return;
  }
  await db.query('SELECT id_usuario FROM usuarios WHERE id_usuario=$1 AND activo FOR SHARE',[advisor.id]);
  if(!(await reservationAdvisors(db,r.sede_id)).some(a=>a.id===advisor.id&&a.eligible))
    throw fail(409,'La disponibilidad del asesor cambió. Vuelve a intentar.');
  if(r.asesor_id===advisor.id)return;
  await linkOpportunity(db,r,advisor.id,actor,Boolean(target));
  await db.query('UPDATE reservas_citas SET asesor_id=$2 WHERE id_reserva=$1',[key,advisor.id]);
  if(!target||!profile?.asesor_id||profile.asesor_id===r.asesor_id)await updatePortfolio(db,r,advisor.id,profile?.asesor_id);
  await recordAssignment(db,r,advisor.id,actor,target?'Reasignada':'Automática',
    reason||(advisor.id===profile?.asesor_id?'Continuidad del asesor de cartera':'Asignación por carga del atelier'));
}
