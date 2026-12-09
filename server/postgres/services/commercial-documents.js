import { pool,one } from '../db.js';
import { fail,id } from './util.js';
import { reportPdf } from './report-files.js';

const customer='JOIN usuarios c ON c.id_usuario=';
const v='JOIN vehiculos v ON v.id_vehiculo=';
const a='JOIN sedes_ateliers a ON a.id_sede=';
const sale=`FROM ventas s ${v}s.vehiculo_id ${customer}s.usuario_id ${a}s.sede_id`;
const variants={
  reserva:{title:'Comprobante de reserva',query:`SELECT q.id_reserva id,q.usuario_id owner,q.created_at fecha,q.codigo_reserva referencia,
    v.titulo vehiculo,c.nombre_completo cliente,a.nombre_comercial atelier,a.direccion direccion,q.estado estado,
    q.fecha_hora_cita cita,q.expira_en vence,q.monto_separacion_rd separacion
    FROM reservas_citas q ${v}q.vehiculo_id ${customer}q.usuario_id ${a}q.sede_id
    WHERE q.tipo_cita::text='RESERVA_COMPRA'`},
  cita:{title:'Detalle de cita',query:`SELECT q.id_reserva id,q.usuario_id owner,q.created_at fecha,q.codigo_reserva referencia,
    v.titulo vehiculo,c.nombre_completo cliente,a.nombre_comercial atelier,a.direccion direccion,q.estado estado,
    q.fecha_hora_cita cita,q.tipo_cita tipo
    FROM reservas_citas q ${v}q.vehiculo_id ${customer}q.usuario_id ${a}q.sede_id WHERE q.tipo_cita::text<>'RESERVA_COMPRA'`},
  financiamiento:{title:'Resumen y amortización referencial',query:`SELECT f.id_simulacion id,f.usuario_id owner,f.created_at fecha,
    v.sku referencia,v.titulo vehiculo,c.nombre_completo cliente,a.nombre_comercial atelier,f.estado_gestion estado,
    f.banco banco,f.precio_snapshot_rd precio,f.entrada_inicial_rd inicial,f.tasa_anual_aplicada tasa,
    (f.precio_snapshot_rd-f.entrada_inicial_rd) capital,f.cuota_mensual_calc_rd cuota,p.plazo_meses plazo
    FROM simulaciones_financiamiento f ${v}f.vehiculo_id ${customer}f.usuario_id ${a}v.sede_id
    JOIN planes_financiamiento_plazos p ON p.id_plazo=f.plazo_id`},
  venta:{title:'Resumen de venta',query:`SELECT s.id_venta id,s.usuario_id owner,s.vendido_en fecha,s.codigo referencia,
    v.titulo vehiculo,c.nombre_completo cliente,a.nombre_comercial atelier,
    s.metodo_pago tipo,s.precio_rd precio ${sale}`},
  entrega:{title:'Comprobante comercial de entrega',query:`SELECT s.id_venta id,s.usuario_id owner,d.fecha fecha,s.codigo referencia,
    v.titulo vehiculo,c.nombre_completo cliente,a.nombre_comercial atelier,d.etapa estado ${sale}
    JOIN LATERAL(SELECT e.fecha,e.etapa FROM seguimiento_entregas e WHERE e.venta_id=s.id_venta ORDER BY e.fecha DESC,e.id DESC LIMIT 1)d ON true
    WHERE upper(d.etapa)='ENTREGADO'`},
  tasacion:{title:'Resumen de evaluación Trade-In',query:`SELECT q.id id,q.cliente_id owner,q.creado_en fecha,
    left(q.id::text,8) referencia,concat_ws(' ',q.marca,q.modelo,q.anio) vehiculo,c.nombre_completo cliente,
    q.estado estado,q.inspeccion_en inspeccion,q.oferta_rd oferta FROM tasaciones q ${customer}q.cliente_id`},
  posventa:{title:'Solicitud de posventa',query:`SELECT q.id id,s.usuario_id owner,q.creado_en fecha,s.codigo referencia,
    v.titulo vehiculo,c.nombre_completo cliente,a.nombre_comercial atelier,q.tipo tipo,q.estado estado,q.cita cita,q.solicitud solicitud
    ${sale} JOIN servicios_posventa q ON q.venta_id=s.id_venta`},
  expediente:{title:'Expediente comercial resumido',internal:true,query:`SELECT s.id_venta id,s.usuario_id owner,s.vendido_en fecha,
    s.codigo referencia,v.titulo vehiculo,c.nombre_completo cliente,a.nombre_comercial atelier,
    a.direccion direccion,s.metodo_pago tipo,s.precio_rd precio,e.nombre_completo asesor,
    (SELECT string_agg('OP-'||codigo::text,', ' ORDER BY codigo) FROM oportunidades_comerciales o WHERE o.venta_id=s.id_venta) oportunidades,
    (SELECT string_agg('COT-'||numero::text,', ' ORDER BY numero) FROM cotizaciones q WHERE q.venta_id=s.id_venta) cotizaciones,
    f.estado_gestion estado,f.banco banco
    ${sale} JOIN usuarios e ON e.id_usuario=s.asesor_id
    LEFT JOIN simulaciones_financiamiento f ON f.id_simulacion=s.financiamiento_id`},
};
const label={
  referencia:'Referencia',vehiculo:'Vehículo',cliente:'Cliente',atelier:'Atelier',direccion:'Dirección',estado:'Estado',
  cita:'Fecha y hora de cita',vence:'Vencimiento',separacion:'Separación registrada',tipo:'Tipo o forma de pago',
  banco:'Entidad bancaria',precio:'Precio registrado',inicial:'Inicial',tasa:'Tasa anual',capital:'Capital financiado',
  cuota:'Cuota registrada',plazo:'Plazo en meses',inspeccion:'Inspección',oferta:'Oferta al cliente',solicitud:'Solicitud',
  asesor:'Asesor',oportunidades:'Oportunidades',cotizaciones:'Cotizaciones',
};
const dateFmt=new Intl.DateTimeFormat('es-DO',{timeZone:'America/Santo_Domingo',dateStyle:'medium',timeStyle:'short'});
const dayFmt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santo_Domingo',year:'numeric',month:'2-digit',day:'2-digit'});
const cash=new Intl.NumberFormat('es-DO',{style:'currency',currency:'DOP'});

export async function listDocuments(owner){
  const publicDocs=Object.entries(variants).filter(([,definition])=>!definition.internal);
  const results=await Promise.all(publicDocs.map(async ([kind,definition])=>{
    const {rows}=await pool.query(`SELECT id,fecha,referencia,vehiculo FROM (${definition.query}) t WHERE owner=$1 ORDER BY fecha DESC,id LIMIT 30`,[owner]);
    return rows.map(row=>({...row,kind,title:definition.title}));
  }));
  return results.flat().sort((l,r)=>+r.fecha-+l.fecha).slice(0,100);
}

function describe(field,value) {
  if(value instanceof Date)return dateFmt.format(value);
  if(['separacion','precio','inicial','capital','cuota','oferta'].includes(field))return cash.format(Number(value));
  if(field==='tasa')return value+' %';
  return String(value);
}

function amortization({capital,tasa,cuota,plazo}){
  let remaining=Math.round(Number(capital)*100);
  const rate=Number(tasa)/1200;
  const fixed=Math.round(Number(cuota)*100);
  const lines=[];
  for(let month=1;month<=plazo&&remaining>0;month++){
    const interest=Math.round(remaining*rate);
    const principal=month===plazo?remaining:Math.max(0,Math.min(remaining,fixed-interest));
    remaining-=principal;
    lines.push({field:'Cuota '+month,value:'Total '+cash.format((principal+interest)/100)+' · Capital '+cash.format(principal/100)
      +' · Interés '+cash.format(interest/100)+' · Saldo '+cash.format(remaining/100)});
  }
  return lines;
}

export async function commercialPdf(kind,record,user,{internal=false}={}){
  if(!Object.hasOwn(variants,kind)||variants[kind].internal&&!internal)throw fail(404,'Documento no disponible.');
  const definition=variants[kind];
  const key=id(record);
  const args=internal?[key]:[key,user.id];
  const row=await one(pool,`SELECT * FROM (${definition.query}) t WHERE id=$1 ${internal?'':'AND owner=$2'}`,args);
  if(!row)throw fail(404,'Documento no disponible.');
  const values=Object.entries(label).filter(([field])=>row[field]!=null&&row[field]!=='')
    .map(([field,title])=>({field:title,value:describe(field,row[field])}));
  if(kind==='financiamiento')values.push(...amortization(row));
  const date=dayFmt.format(row.fecha);
  const help=kind==='financiamiento'
    ?'Estimación con los parámetros registrados. La última cuota se ajusta por redondeo. Este documento no acredita aprobación ni desembolso.'
    :'Documento comercial de Aura Motors. No constituye factura fiscal ni certifica el cobro del importe indicado.';
  const data={
    report:{title:definition.title+' · '+row.referencia,help,columns:[{key:'field',label:'Concepto'},{key:'value',label:'Detalle'}]},
    period:{from:date,to:date},filters:{},summary:{registros:values.length},rows:values,
    footer:'Aura Motors · '+(internal?'Uso interno':'Documento del cliente'),
  };
  return reportPdf(data,user.name);
}
