import { pool,one,tx } from '../db.js';
import { audit } from '../repositories/operations.js';
import { fail } from './util.js';
import { leadScoringCte } from './lead-scoring.js';
import { waitlistStockCondition } from './waitlist-stock.js';
import { inviteExperience } from './aura-experience.js';

const fifteenMinutes=15;
const jobs={
  quote_due: {
    sql:`SELECT q.id,q.cliente_id client,q.asesor_id advisor,'COT-'||q.numero label,q.vence_en::text version
      FROM cotizaciones q WHERE q.estado IN ('Emitida','Enviada') AND q.vence_en>now()
        AND q.vence_en<=now()+$1*interval '1 hour' AND NOT EXISTS
        (SELECT 1 FROM aura_automatizacion_efectos d WHERE d.regla='quote_due' AND d.evento=q.id||':'||q.vence_en::text)
      ORDER BY q.vence_en LIMIT 100 FOR UPDATE OF q SKIP LOCKED`,
    customer:'Tu cotización está próxima a vencer',staff:'Cotización próxima a vencer',module:'cotizaciones',task:'Revisar cotización próxima a vencer'
  },
  quote_expired: {
    sql:`SELECT q.id,q.asesor_id advisor,'COT-'||q.numero label
      FROM cotizaciones q WHERE q.estado IN ('Emitida','Enviada') AND q.vence_en<=now() AND $1::int>0
      ORDER BY q.vence_en LIMIT 100 FOR UPDATE OF q SKIP LOCKED`,
    staff:'Cotización vencida',module:'cotizaciones',
    update:(db,row)=>db.query("UPDATE cotizaciones SET estado='Vencida' WHERE id=$1",[row.id])
  },
  followup: {
    sql:`SELECT o.id,o.cliente_id client,o.asesor_id advisor,o.codigo label,coalesce(t.fecha,o.actualizada_en)::text version,
      coalesce(t.fecha,o.actualizada_en)<=now()-$2*interval '1 hour' escalation
      FROM oportunidades_comerciales o LEFT JOIN LATERAL (
        SELECT greatest(o.actualizada_en,max(n.created_at),max(n.completado_en)) fecha
        FROM notas_cliente_crm n WHERE n.usuario_id=o.cliente_id AND coalesce(n.responsable_id,n.autor_id)=o.asesor_id AND (n.vencimiento IS NULL OR n.completado_en IS NOT NULL)
      ) t ON true
      WHERE o.etapa<8 AND o.venta_id IS NULL AND coalesce(t.fecha,o.actualizada_en)<=now()-$1*interval '1 hour'
        AND (NOT EXISTS(SELECT 1 FROM aura_automatizacion_efectos d WHERE d.regla='followup'
          AND d.evento=o.id||':'||coalesce(t.fecha,o.actualizada_en)::text)
          OR (coalesce(t.fecha,o.actualizada_en)<=now()-$2*interval '1 hour'
          AND NOT EXISTS(SELECT 1 FROM aura_automatizacion_efectos d WHERE d.regla='followup'
            AND d.evento=o.id||':'||coalesce(t.fecha,o.actualizada_en)::text||':escalar')))
      ORDER BY o.actualizada_en LIMIT 100`,
    staff:'Oportunidad sin actividad',module:'oportunidades',task:'Retomar seguimiento comercial'
  },
  inventory: {
    sql:`SELECT v.id_vehiculo id,v.titulo||' · '||
      (SELECT count(*) FROM solicitudes_contacto s WHERE s.vehiculo_id=v.id_vehiculo AND s.estado NOT IN ('CERRADA','CANCELADA'))||' consultas abiertas' label
      FROM vehiculos v WHERE v.estado_inventario='DISPONIBLE' AND v.created_at<=now()-$1*interval '1 hour'
        AND NOT EXISTS(SELECT 1 FROM aura_automatizacion_efectos d WHERE d.regla='inventory' AND d.evento=v.id_vehiculo::text)
      ORDER BY v.created_at LIMIT 100`,
    staff:'Unidad con baja rotación · revisar demanda y disponibilidad',module:'vehiculos',admin:true
  },
  reservation_due: {
    sql:`SELECT r.id_reserva id,r.usuario_id client,r.asesor_id advisor,r.codigo_reserva label,r.expira_en::text version
      FROM reservas_citas r WHERE r.tipo_cita='RESERVA_COMPRA' AND r.estado IN ('SOLICITADA','CONFIRMADA')
        AND r.expira_en>now() AND r.expira_en<=now()+$1*interval '1 hour'
        AND NOT EXISTS(SELECT 1 FROM aura_automatizacion_efectos d WHERE d.regla='reservation_due' AND d.evento=r.id_reserva||':'||r.expira_en::text)
      ORDER BY r.expira_en LIMIT 100 FOR UPDATE OF r SKIP LOCKED`,
    customer:'Tu reserva está próxima a vencer',staff:'Reserva próxima a vencer',module:'reservas'
  },
  waitlist: {
    sql:`SELECT l.id,l.cliente_id client,l.asesor_id advisor,v.titulo label,v.id_vehiculo::text version,
      coalesce(p.recibir_alertas_stock,false) consent
      FROM lista_espera_vehiculos l
      JOIN LATERAL (SELECT v.* FROM vehiculos v WHERE ${waitlistStockCondition} ORDER BY v.created_at DESC,v.id_vehiculo LIMIT 1) v ON true
      LEFT JOIN preferencias_usuario p ON p.usuario_id=l.cliente_id
      WHERE l.estado IN ('Pendiente','En búsqueda','Vehículo localizado') AND l.color IS NULL
        AND (coalesce(p.recibir_alertas_stock,false) OR l.asesor_id IS NOT NULL)
        AND NOT EXISTS(SELECT 1 FROM aura_automatizacion_efectos d WHERE d.regla='waitlist' AND d.evento=l.id||':'||v.id_vehiculo)
      ORDER BY l.creada_en LIMIT 100`,
    customer:'Hay un vehículo compatible con tu lista de espera',staff:'Coincidencia en lista de espera',module:'listaEspera',task:'Revisar coincidencia en lista de espera'
  },
  priority: {
    sql:`WITH ${leadScoringCte} SELECT s.id,s.id client,s."advisorId" advisor,s.name label
      FROM scored s JOIN usuarios u ON u.id_usuario=s."advisorId" AND u.activo
      WHERE s.level='alto' AND NOT s."hasFollowUp"
        AND NOT EXISTS(SELECT 1 FROM aura_automatizacion_efectos d WHERE d.regla='priority' AND d.evento=s.id::text)
      ORDER BY score DESC,s.id LIMIT 100`,
    staff:'Cliente de alta prioridad',module:'clientes',task:'Atender prospecto de alta prioridad'
  },
  aftersales: {
    sql:`SELECT p.id,v.usuario_id client,v.asesor_id advisor,v.codigo||' · '||p.tipo label,p.cita::text version
      FROM servicios_posventa p JOIN ventas v ON v.id_venta=p.venta_id
      WHERE p.estado='Programado' AND p.cita>now() AND p.cita<=now()+$1*interval '1 hour'
        AND v.asesor_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM aura_automatizacion_efectos d
          WHERE d.regla='aftersales' AND d.evento=p.id||':'||p.cita::text)
      ORDER BY p.cita LIMIT 100`,
    customer:'Tienes un servicio de posventa programado',staff:'Servicio de posventa programado',module:'posventa',task:'Confirmar cita de posventa'
  }
};

const intervalOnly=new Set(['quote_expired','waitlist','priority','experience']);
const adminNotificationSql=`INSERT INTO notificaciones(tipo,prioridad,titulo,mensaje,modulo,entidad_id,destinatario_id)
  VALUES('alert','high',$1,$2,$3,$4,$5)`;
export const automationNotification=(db,title,label,module,id,advisor=null)=>
  db.query(adminNotificationSql,[title,label,module,id,advisor]);

async function uniqueEffect(db,key,event,run){
  return Boolean(await one(db,`INSERT INTO aura_automatizacion_efectos(regla,evento,ejecucion_id)
    VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING 1`,[key,event,run]));
}

async function applyJob(db,rule,run){
  const {clave:key,plazo_horas:hours,escalado_horas:escalation}=rule;
  if(key==='experience')return inviteExperience(db);
  const job=jobs[key];
  const params=key==='priority'?[true,null,null]:key==='followup'?[hours,escalation]:
    key==='waitlist'?[]:[hours];
  const {rows}=await db.query(job.sql,params);
  const result={affected:0,notices:0,tasks:0};
  for(const row of rows){
    const event=row.version?row.id+':'+row.version:row.id;
    if(await uniqueEffect(db,key,event,run)){
      await job.update?.(db,row);
      if(job.customer&&row.client&&row.consent!==false){
        const notice=await db.query(`INSERT INTO avisos_cliente(cliente_id,mensaje,origen_comercial)
          SELECT id_usuario,$2,$3 FROM usuarios WHERE id_usuario=$1 AND activo AND correo_verificado
          ON CONFLICT DO NOTHING`,[row.client,job.customer+' · '+row.label,'auto:'+key+':'+event]);
        result.notices+=notice.rowCount;
      }
      const advisor=row.advisor&&(await one(db,`SELECT u.id_usuario FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id
        WHERE u.id_usuario=$1 AND u.activo AND r.codigo='ASESOR_CONCIERGE'`,[row.advisor]))?.id_usuario;
      if(job.staff&&(advisor||job.admin)){
        await automationNotification(db,job.staff,row.label,job.module,row.id,advisor||null);
        result.notices++;
      }
      if(job.task&&advisor&&row.client){
        const note=await db.query(`INSERT INTO notas_cliente_crm(usuario_id,autor_id,responsable_id,texto,vencimiento)
          SELECT $1,$2,$2,$3,now() WHERE NOT EXISTS(
            SELECT 1 FROM notas_cliente_crm WHERE usuario_id=$1 AND coalesce(responsable_id,autor_id)=$2
              AND vencimiento IS NOT NULL AND completado_en IS NULL
              AND ($4::boolean OR texto=$3))`,
          [row.client,advisor,job.task+' · '+row.label,key==='priority'||key==='followup']);
        result.tasks+=note.rowCount;
      }
      result.affected++;
    }
    if(row.escalation&&await uniqueEffect(db,key,event+':escalar',run)){
      await automationNotification(db,'Seguimiento comercial escalado',row.label,job.module,row.id);
      result.notices++;
    }
  }
  return result;
}

const ruleSql=`SELECT a.clave key,a.titulo title,a.activa enabled,a.plazo_horas "windowHours",a.escalado_horas "escalationHours",
  CASE WHEN a.activa THEN a.proxima_en END "nextRun",l.iniciada_en "lastRun",l.estado "lastStatus",l.error_codigo "lastError"
  FROM aura_automatizaciones a LEFT JOIN LATERAL (
    SELECT iniciada_en,estado,error_codigo FROM aura_automatizacion_ejecuciones WHERE regla=a.clave ORDER BY id DESC LIMIT 1
  ) l ON true`;
export async function automationSnapshot(){
  const [{rows:rules},{rows:history}]=await Promise.all([
    pool.query(ruleSql+' ORDER BY a.clave'),
    pool.query(`SELECT e.regla rule,a.titulo title,e.iniciada_en "startedAt",e.terminada_en "finishedAt",
      e.estado status,e.error_codigo error,e.afectados affected,e.avisos notices,e.tareas tasks
      FROM aura_automatizacion_ejecuciones e JOIN aura_automatizaciones a ON a.clave=e.regla ORDER BY e.id DESC LIMIT 80`)
  ]);
  return {rules:rules.map(r=>({...r,canRun:r.enabled,usesInterval:intervalOnly.has(r.key),
    limits:{windowHours:{min:1,max:8760},...(r.key==='followup'?{escalationHours:{min:1,max:8760}}:{})}})),history};
}

export async function updateAutomation(db,key,user,input){
  const old=await one(db,'SELECT * FROM aura_automatizaciones WHERE clave=$1 FOR UPDATE',[key]);
  if(!old)throw fail(404,'Automatización no disponible.');
  const hours=input.windowHours??old.plazo_horas,escalation=input.escalationHours??old.escalado_horas;
  if(typeof input.enabled!=='boolean'||!Number.isInteger(hours)||hours<1||hours>8760||
    (key==='followup'?(!Number.isInteger(escalation)||escalation<hours||escalation>8760):escalation!==null))
    throw fail(400,'Verifica la activación y los plazos permitidos.');
  await db.query(`UPDATE aura_automatizaciones SET activa=$2,plazo_horas=$3,escalado_horas=$4,
    proxima_en=now(),fallos_consecutivos=0 WHERE clave=$1`,[key,input.enabled,hours,escalation]);
  await audit(db,user,'aura_automatizaciones',key,'Política de automatización actualizada');
}

export async function runAutomation(key,actor=null){
  return tx(async db=>{
    const rule=await one(db,`SELECT * FROM aura_automatizaciones WHERE clave=$1 AND activa
      AND ($2::uuid IS NOT NULL OR proxima_en<=now()) FOR UPDATE SKIP LOCKED`,[key,actor]);
    if(!rule)return null;
    const {id}=await one(db,`INSERT INTO aura_automatizacion_ejecuciones(regla,estado,solicitante_id)
      VALUES($1,'En curso',$2) RETURNING id`,[key,actor]);
    await db.query('SAVEPOINT automation_work');
    try{
      const result=await applyJob(db,rule,id);
      const interval=intervalOnly.has(key)?rule.plazo_horas*60:fifteenMinutes;
      await db.query(`UPDATE aura_automatizaciones SET proxima_en=now()+$2*interval '1 minute',
        fallos_consecutivos=0 WHERE clave=$1`,[key,interval]);
      await db.query(`UPDATE aura_automatizacion_ejecuciones SET estado='Completada',terminada_en=clock_timestamp(),
        afectados=$2,avisos=$3,tareas=$4 WHERE id=$1`,[id,result.affected,result.notices,result.tasks]);
      return {id,status:'Completada',...result};
    }catch(error){
      await db.query('ROLLBACK TO SAVEPOINT automation_work');
      const failure=Math.min(3,rule.fallos_consecutivos+1);
      const code=typeof error.code==='string'&&/^[A-Z0-9]{5}$/.test(error.code)?error.code:'INTERNAL';
      await db.query(`UPDATE aura_automatizaciones SET fallos_consecutivos=$2::smallint,activa=($2::smallint<3),
        proxima_en=now()+$2::smallint*interval '5 minutes' WHERE clave=$1`,[key,failure]);
      await db.query(`UPDATE aura_automatizacion_ejecuciones SET estado='Error',terminada_en=clock_timestamp(),
        error_codigo=$2 WHERE id=$1`,[id,code]);
      console.error('Aura Automations',key,code);
      return {id,status:'Error',error:code};
    }
  });
}

export async function processAutomations(){
  const {rows}=await pool.query('SELECT clave FROM aura_automatizaciones WHERE activa AND proxima_en<=now() ORDER BY clave');
  for(const {clave} of rows)await runAutomation(clave);
}
