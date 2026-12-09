import { pool } from '../db.js';
import { fail, id } from './util.js';
import { opportunityStages } from './opportunity-stages.js';
import { quoteStatusSql } from './cotizaciones.js';
import { rewardsReports } from './rewards-reports.js';
import { analyticsReports } from './analytics-reports.js';

const localDay = value => `(${value} AT TIME ZONE 'America/Santo_Domingo')::date`;
const vehicleJoins = `JOIN modelos m ON m.id_modelo=v.modelo_id JOIN marcas b ON b.id_marca=m.marca_id`;
const vehicleFields = `v.titulo vehiculo,b.nombre marca,m.nombre modelo,b.slug marca_id,m.id_modelo modelo_id,v.condicion::text condicion`;
const salesJoins = `FROM ventas s JOIN vehiculos v ON v.id_vehiculo=s.vehiculo_id ${vehicleJoins}
  JOIN sedes_ateliers a ON a.id_sede=s.sede_id JOIN usuarios c ON c.id_usuario=s.usuario_id
  JOIN usuarios e ON e.id_usuario=s.asesor_id LEFT JOIN simulaciones_financiamiento f ON f.id_simulacion=s.financiamiento_id`;
const salesFields = `s.id_venta clave,s.codigo::text codigo,${localDay('s.vendido_en')} fecha,${vehicleFields},
  a.nombre_comercial atelier,a.codigo_sede sede,e.nombre_completo empleado,e.id_usuario empleado_id,c.nombre_completo cliente,c.id_usuario cliente_id,
  s.metodo_pago::text pago,f.banco banco,s.precio_rd monto`;
const fields = (...columns) => columns.map(([key, label, type])=>({key,label,type}));
const base = [['fecha','Fecha','date'],['codigo','Referencia'],['vehiculo','Vehículo'],['atelier','Atelier']];
const amount = label => ['monto',label,'money'];
const saleFilters = ['sede','empleado_id','cliente_id','marca_id','modelo_id','condicion','pago','banco'];
const inventoryFilters = ['sede','marca_id','modelo_id','condicion','estado'];
const customerAssignment = 'EXISTS (SELECT 1 FROM perfiles_crm p WHERE p.usuario_id=report_data.cliente_id AND p.asesor_id=report_data.empleado_id)';
const sellableInventory = `SELECT v.id_vehiculo clave,(now() AT TIME ZONE 'America/Santo_Domingo')::date fecha,v.sku codigo,${vehicleFields},
  a.nombre_comercial atelier,a.codigo_sede sede,v.estado_inventario::text estado,v.precio_rd monto,
  p.nombre promocion,p.fin vigencia,p.precio_oferta
  FROM vehiculos v ${vehicleJoins} JOIN sedes_ateliers a ON a.id_sede=v.sede_id
  LEFT JOIN vw_promociones_aplicables p ON p.vehiculo_id=v.id_vehiculo
  WHERE v.publicado AND v.estado_inventario='DISPONIBLE' AND a.activa`;
const opportunityStates=`(ARRAY[${opportunityStages.map(stage=>"'"+stage+"'").join(',')}])[o.etapa]`;

const reports = {
  ventas: {
    recordIsSale:true,
    category:'Ventas', title:'Ventas registradas', dimensions:['fecha','atelier','empleado','cliente','marca','modelo','condicion','pago','vehiculo'],
    help:'Importes de ventas registradas. El sistema no identifica en este reporte el efectivo cobrado ni los desembolsos.',
    columns:fields(...base,['marca','Marca'],['modelo','Modelo'],['empleado','Asesor'],['cliente','Cliente'],['pago','Forma de pago'],amount('Venta registrada')),
    filters:saleFilters, source:`SELECT ${salesFields} ${salesJoins}`,
  },
  inventario: {
    category:'Inventario', title:'Estado y antigüedad del inventario', dimensions:['atelier','marca','modelo','estado','condicion'],
    help:'El período filtra la fecha de alta. El total suma el precio de catálogo de las unidades que coinciden con los filtros. Usa el estado para valorar stock disponible.',
    columns:fields(...base,['condicion','Condición'],['estado','Estado'],['dias','Días desde alta','number'],amount('Precio de catálogo')),
    filters:inventoryFilters, source:`SELECT v.id_vehiculo clave,v.sku codigo,${localDay('v.created_at')} fecha,${vehicleFields},
      a.nombre_comercial atelier,a.codigo_sede sede,v.estado_inventario::text estado,
      (now() AT TIME ZONE 'America/Santo_Domingo')::date-${localDay('v.created_at')} dias,v.precio_rd monto
      FROM vehiculos v ${vehicleJoins} JOIN sedes_ateliers a ON a.id_sede=v.sede_id`,
  },
  rentabilidad: {
    recordIsSale:true,
    category:'Finanzas', title:'Rentabilidad comercial de ventas', dimensions:['atelier','marca','modelo','vehiculo','fecha'],
    help:'La rentabilidad se calcula solo con costo de adquisición registrado. El beneficio comercial resta costos directos y comisiones registradas. Se excluyen gastos generales y no equivale al beneficio neto contable.',
    columns:fields(...base,amount('Ingreso registrado'),['adquisicion','Adquisición','money'],['directos','Costos directos','money'],
      ['comision','Comisiones','money'],['bruto','Beneficio bruto','money'],['comercial','Beneficio comercial','money'],['margen','Margen (%)','number']),
    totals:['monto','adquisicion','directos','comision','bruto','comercial'], filters:saleFilters, groupAmounts:['bruto','comercial'],
    source:`SELECT ${salesFields},r.adquisicion,r.preparacion+r.gastos_venta directos,r.comisiones comision,
      r.beneficio_bruto bruto,r.beneficio_comercial comercial,r.margen
      ${salesJoins} LEFT JOIN vw_rentabilidad_vehiculos r ON r.id=s.vehiculo_id AND r.venta_id=s.id_venta`,
  },
  financiamientos: {
    category:'Finanzas', title:'Solicitudes de financiamiento', dimensions:['banco','estado','atelier','empleado'],
    help:'Monto solicitado, calculado como precio registrado menos inicial. Los estados de gestión no indican desembolso.',
    columns:fields(...base,['cliente','Cliente'],['banco','Banco'],['estado','Estado'],amount('Monto solicitado')),
    filters:['sede','empleado_id','cliente_id','marca_id','modelo_id','condicion','banco','estado'],
    source:`SELECT f.id_simulacion clave,v.sku codigo,${localDay('f.created_at')} fecha,${vehicleFields},
      a.nombre_comercial atelier,a.codigo_sede sede,e.nombre_completo empleado,f.asesor_id empleado_id,f.usuario_id cliente_id,c.nombre_completo cliente,
      f.banco,f.estado_gestion::text estado,(f.precio_snapshot_rd-f.entrada_inicial_rd) monto
      FROM simulaciones_financiamiento f JOIN vehiculos v ON v.id_vehiculo=f.vehiculo_id ${vehicleJoins}
      JOIN sedes_ateliers a ON a.id_sede=v.sede_id LEFT JOIN usuarios e ON e.id_usuario=f.asesor_id LEFT JOIN usuarios c ON c.id_usuario=f.usuario_id`,
  },
  comisiones: {
    category:'Finanzas', title:'Comisiones de venta', dimensions:['empleado','estado','atelier','fecha'],
    help:'Filtra por estado para distinguir comisiones calculadas, aprobadas, pagadas y anuladas.',
    columns:fields(...base,['empleado','Asesor'],['estado','Estado'],['base','Base de cálculo','money'],amount('Comisión')),
    filters:[...saleFilters,'estado'],
    source:`SELECT k.id clave,s.codigo::text codigo,${localDay('k.fecha')} fecha,${vehicleFields},
      a.nombre_comercial atelier,a.codigo_sede sede,e.nombre_completo empleado,k.asesor_id empleado_id,c.nombre_completo cliente,s.usuario_id cliente_id,
      s.metodo_pago::text pago,f.banco,k.estado::text estado,k.base_rd base,k.importe_rd monto
      FROM comisiones_ventas k JOIN ventas s ON s.id_venta=k.venta_id JOIN vehiculos v ON v.id_vehiculo=s.vehiculo_id ${vehicleJoins}
      JOIN sedes_ateliers a ON a.id_sede=s.sede_id JOIN usuarios c ON c.id_usuario=s.usuario_id JOIN usuarios e ON e.id_usuario=k.asesor_id
      LEFT JOIN simulaciones_financiamiento f ON f.id_simulacion=s.financiamiento_id`,
  },
  gastos: {
    category:'Finanzas', title:'Gastos registrados', dimensions:['estado','atelier','marca','fecha','vehiculo','tipo'],
    help:'Importes convertidos a pesos con el tipo de cambio registrado para cada gasto. Incluye gastos generales sin vehículo asociado.',
    columns:fields(...base,['tipo','Clase'],['estado','Categoría'],['concepto','Concepto'],amount('Gasto')),
    filters:['sede','marca_id','modelo_id','estado','tipo'],
    source:`SELECT g.id clave,coalesce(g.documento,v.sku,'—') codigo,g.fecha::date fecha,v.titulo vehiculo,
      a.nombre_comercial atelier,a.codigo_sede sede,b.nombre marca,b.slug marca_id,m.id_modelo modelo_id,m.nombre modelo,
      g.clase::text tipo,g.categoria estado,g.concepto,round(g.importe*g.cambio,2) monto FROM gastos_vehiculos g
      LEFT JOIN vehiculos v ON v.id_vehiculo=g.vehiculo_id LEFT JOIN sedes_ateliers a ON a.id_sede=v.sede_id
      LEFT JOIN modelos m ON m.id_modelo=v.modelo_id LEFT JOIN marcas b ON b.id_marca=m.marca_id`,
  },
  compras: {
    category:'Operaciones', title:'Compras a proveedores', dimensions:['atelier','marca','proveedor','fecha'],
    columns:fields(...base,['proveedor','Proveedor'],amount('Adquisición registrada')),
    filters:['sede','marca_id','modelo_id','condicion'],
    source:`SELECT p.id clave,coalesce(p.documento,v.sku) codigo,p.fecha::date fecha,${vehicleFields},
      a.nombre_comercial atelier,a.codigo_sede sede,d.nombre proveedor,round(p.precio*p.cambio,2) monto
      FROM compras_vehiculos p JOIN vehiculos v ON v.id_vehiculo=p.vehiculo_id ${vehicleJoins}
      JOIN sedes_ateliers a ON a.id_sede=p.sede_id LEFT JOIN proveedores d ON d.id=p.proveedor_id`,
  },
  traslados: {
    category:'Operaciones', title:'Traslados entre ateliers', dimensions:['atelier','estado','marca','fecha'],
    columns:fields(...base,['destino','Destino'],['estado','Estado'],['motivo','Motivo']),
    filters:inventoryFilters,
    source:`SELECT t.id clave,v.sku codigo,${localDay('t.creado')} fecha,${vehicleFields},
      a.nombre_comercial atelier,a.codigo_sede sede,d.nombre_comercial destino,t.estado::text estado,t.motivo
      FROM traslados_vehiculos t JOIN vehiculos v ON v.id_vehiculo=t.vehiculo_id ${vehicleJoins}
      JOIN sedes_ateliers a ON a.id_sede=t.origen JOIN sedes_ateliers d ON d.id_sede=t.destino`,
  },
  oportunidades: {
    category:'CRM', title:'Oportunidades comerciales', dimensions:['estado','empleado','atelier','marca','fecha','motivo'],
    help:'El importe es el valor estimado del expediente. La conversión usa oportunidades ganadas sobre el total filtrado.',
    columns:fields(...base,['empleado','Asesor'],['cliente','Cliente'],['estado','Etapa'],['motivo','Motivo de pérdida'],amount('Valor estimado')),
    filters:['sede','empleado_id','cliente_id','marca_id','modelo_id','condicion','estado','situacion','motivo'],
    source:`SELECT o.id clave,o.codigo::text codigo,${localDay('o.creada_en')} fecha,v.titulo vehiculo,
      b.nombre marca,b.slug marca_id,m.nombre modelo,m.id_modelo modelo_id,v.condicion::text condicion,
      a.nombre_comercial atelier,a.codigo_sede sede,e.nombre_completo empleado,o.asesor_id empleado_id,
      c.nombre_completo cliente,o.cliente_id,${opportunityStates} estado,o.etapa,
      CASE WHEN o.etapa<8 THEN 'Activa' WHEN o.etapa=8 THEN 'Ganada' ELSE 'Perdida' END situacion,
      o.motivo_perdida motivo,o.valor_rd monto
      FROM oportunidades_comerciales o LEFT JOIN vehiculos v ON v.id_vehiculo=o.vehiculo_id
      LEFT JOIN modelos m ON m.id_modelo=v.modelo_id LEFT JOIN marcas b ON b.id_marca=m.marca_id
      LEFT JOIN sedes_ateliers a ON a.id_sede=v.sede_id LEFT JOIN usuarios e ON e.id_usuario=o.asesor_id
      JOIN usuarios c ON c.id_usuario=o.cliente_id`,
  },
  cotizaciones: {
    category:'CRM', title:'Cotizaciones comerciales', dimensions:['estado','empleado','atelier','fecha'],
    help:'El período usa la fecha de emisión cuando existe, o la de creación para borradores.',
    columns:fields(...base,['empleado','Asesor'],['cliente','Cliente'],['estado','Estado'],amount('Total de la cotización')),
    filters:['sede','empleado_id','cliente_id','marca_id','modelo_id','condicion','estado'],
    source:`SELECT q.id clave,q.numero::text codigo,${localDay('coalesce(q.emitida_en,q.creada_en)')} fecha,${vehicleFields},
      a.nombre_comercial atelier,a.codigo_sede sede,e.nombre_completo empleado,q.asesor_id empleado_id,
      c.nombre_completo cliente,q.cliente_id,(${quoteStatusSql('q')})::text estado,
      CASE WHEN coalesce(q.datos->>'moneda','RD') IN ('RD','RD$','DOP')
        AND q.datos->>'total' ~ '^[0-9]+([.][0-9]+)?$' THEN (q.datos->>'total')::numeric END monto
      FROM cotizaciones q JOIN vehiculos v ON v.id_vehiculo=q.vehiculo_id ${vehicleJoins}
      JOIN sedes_ateliers a ON a.id_sede=v.sede_id JOIN usuarios e ON e.id_usuario=q.asesor_id JOIN usuarios c ON c.id_usuario=q.cliente_id`,
  },
  clientes: {
    category:'CRM',title:'Clientes registrados y asignación',dimensions:['empleado','estado','fecha','seguimiento','oportunidad','compra'],
    columns:fields(['fecha','Alta','date'],['cliente','Cliente'],['empleado','Asesor'],['estado','Estado'],
      ['seguimiento','Seguimiento'],['oportunidad','Oportunidad'],['compras','Compras','number'],amount('Compras registradas')),
    filters:['empleado_id','cliente_id','estado','seguimiento','oportunidad','compra'],
    source:personal=>`SELECT c.id_usuario clave,${localDay('c.created_at')} fecha,c.nombre_completo cliente,c.id_usuario cliente_id,
      e.nombre_completo empleado,p.asesor_id empleado_id,CASE WHEN c.activo THEN 'Activo' ELSE 'Inactivo' END estado,
      coalesce(v.compras,0)::int compras,v.monto,
      CASE WHEN EXISTS (SELECT 1 FROM notas_cliente_crm n WHERE n.usuario_id=c.id_usuario AND n.vencimiento IS NOT NULL
        AND n.completado_en IS NULL ${personal?'AND coalesce(n.responsable_id,n.autor_id)=p.asesor_id':''})
        THEN 'Pendiente' ELSE 'Sin pendientes' END seguimiento,
      CASE WHEN EXISTS (SELECT 1 FROM oportunidades_comerciales o WHERE o.cliente_id=c.id_usuario
        AND o.etapa<8 ${personal?'AND o.asesor_id=p.asesor_id':''})
        THEN 'Activa' ELSE 'Sin activa' END oportunidad,
      CASE WHEN v.compras>0 THEN 'Con compras' ELSE 'Sin compras' END compra
      FROM usuarios c JOIN roles r ON r.id_rol=c.rol_id AND r.codigo='CLIENTE_VIP'
      LEFT JOIN perfiles_crm p ON p.usuario_id=c.id_usuario LEFT JOIN usuarios e ON e.id_usuario=p.asesor_id
      LEFT JOIN LATERAL (SELECT count(*) compras,sum(precio_rd) monto FROM ventas
        WHERE usuario_id=c.id_usuario ${personal?'AND asesor_id=p.asesor_id':''}) v ON true`,
    help:'El período usa el alta del cliente. Compras e importes abarcan el historial completo del cliente.',
  },
  citas: {
    category:'CRM',title:'Citas y reservas',dimensions:['estado','atelier','empleado','fecha','tipo'],
    columns:fields(...base,['empleado','Asesor'],['cliente','Cliente'],['tipo','Tipo'],['estado','Estado'],amount('Separación registrada')),
    filters:['sede','empleado_id','cliente_id','marca_id','modelo_id','condicion','estado','tipo'],
    source:`SELECT q.id_reserva clave,q.codigo_reserva codigo,${localDay('q.fecha_hora_cita')} fecha,${vehicleFields},
      a.nombre_comercial atelier,a.codigo_sede sede,e.nombre_completo empleado,q.asesor_id empleado_id,
      c.nombre_completo cliente,q.usuario_id cliente_id,q.tipo_cita::text tipo,q.estado::text estado,q.monto_separacion_rd monto
      FROM reservas_citas q JOIN vehiculos v ON v.id_vehiculo=q.vehiculo_id ${vehicleJoins}
      JOIN sedes_ateliers a ON a.id_sede=q.sede_id LEFT JOIN usuarios e ON e.id_usuario=q.asesor_id JOIN usuarios c ON c.id_usuario=q.usuario_id`,
  },
  metas: {
    category:'Empleados',title:'Cumplimiento de metas de ventas',dimensions:['empleado','fecha'],
    columns:fields(['fecha','Inicio','date'],['hasta','Fin','date'],['empleado','Asesor'],['objetivo','Meta unidades','number'],
      ['vendidas','Unidades vendidas','number'],['meta','Meta ingresos','money'],amount('Ventas registradas')),
    filters:['empleado_id'],
    help:'El período filtra el inicio de cada meta. Los resultados de cada fila abarcan su vigencia completa. Los períodos de metas pueden solaparse.',
    totals:[], aggregateAmount:false,
    source:`SELECT g.id clave,g.desde::date fecha,g.hasta::date hasta,e.nombre_completo empleado,g.asesor_id empleado_id,
      g.unidades objetivo,g.ingresos_rd meta,q.vendidas,q.monto
      FROM metas_comerciales g JOIN usuarios e ON e.id_usuario=g.asesor_id
      CROSS JOIN LATERAL (SELECT count(*)::int vendidas,coalesce(sum(precio_rd),0) monto FROM ventas v
        WHERE v.asesor_id=g.asesor_id AND ${localDay('v.vendido_en')} BETWEEN g.desde AND g.hasta) q`,
  },
  autorizaciones: {
    category:'CRM',title:'Autorizaciones comerciales',dimensions:['estado','tipo','empleado','fecha'],
    columns:fields(['fecha','Emisión','date'],['codigo','Referencia'],['empleado','Solicitante'],['tipo','Tipo'],['estado','Estado'],['solicitado','Valor solicitado','number']),
    filters:['empleado_id','estado','tipo'],
    help:'El valor solicitado conserva la unidad definida por el tipo de autorización.',
    source:`SELECT c.id clave,${localDay('c.creada_en')} fecha,c.numero::text codigo,e.nombre_completo empleado,
      c.solicitante_id empleado_id,c.tipo::text tipo,c.estado::text estado,c.valor_solicitado solicitado
      FROM autorizaciones_comerciales c JOIN usuarios e ON e.id_usuario=c.solicitante_id`,
  },
  demanda: {
    category:'CRM',title:'Lista de espera y demanda',dimensions:['estado','marca','modelo','atelier','fecha'],
    columns:fields(['fecha','Alta','date'],['marca','Marca'],['modelo','Modelo'],['atelier','Atelier'],['estado','Estado'],amount('Presupuesto declarado')),
    filters:['sede','empleado_id','cliente_id','marca_id','modelo_id','condicion','estado'],
    source:`SELECT q.id clave,${localDay('q.creada_en')} fecha,b.nombre marca,b.slug marca_id,m.nombre modelo,m.id_modelo modelo_id,
      a.nombre_comercial atelier,a.codigo_sede sede,e.nombre_completo empleado,q.asesor_id empleado_id,
      c.nombre_completo cliente,q.cliente_id,q.condicion::text condicion,q.estado::text estado,q.presupuesto_rd monto
      FROM lista_espera_vehiculos q LEFT JOIN modelos m ON m.id_modelo=q.modelo_id LEFT JOIN marcas b ON b.id_marca=m.marca_id
      LEFT JOIN sedes_ateliers a ON a.id_sede=q.sede_id LEFT JOIN usuarios e ON e.id_usuario=q.asesor_id JOIN usuarios c ON c.id_usuario=q.cliente_id`,
  },
  pruebas: {
    category:'CRM',title:'Pruebas de manejo',dimensions:['estado','atelier','empleado','fecha'],
    columns:fields(...base,['empleado','Asesor'],['estado','Estado'],['km','Km recorridos','number']),
    filters:['sede','empleado_id','cliente_id','marca_id','modelo_id','condicion','estado'],
    source:`SELECT q.id clave,cita.codigo_reserva codigo,${localDay('q.salida')} fecha,${vehicleFields},
      a.nombre_comercial atelier,a.codigo_sede sede,e.nombre_completo empleado,q.asesor_id empleado_id,
      c.nombre_completo cliente,q.cliente_id,CASE WHEN q.regreso IS NULL THEN 'En curso' ELSE 'Finalizada' END estado,(q.km_final-q.km_inicial) km
      FROM pruebas_manejo q JOIN reservas_citas cita ON cita.id_reserva=q.cita_id JOIN vehiculos v ON v.id_vehiculo=q.vehiculo_id
      ${vehicleJoins} JOIN sedes_ateliers a ON a.id_sede=cita.sede_id LEFT JOIN usuarios e ON e.id_usuario=q.asesor_id JOIN usuarios c ON c.id_usuario=q.cliente_id`,
  },
  entregas: {
    category:'Operaciones',title:'Seguimiento de entregas',dimensions:['estado','atelier','fecha'],
    columns:fields(...base,['cliente','Cliente'],['estado','Etapa'],['programada','Cita registrada','date']),
    filters:[...saleFilters,'estado'],
    help:'Muestra la última etapa registrada por venta. El período filtra la fecha de esa actualización.',
    source:`SELECT x.id clave,s.codigo::text codigo,${localDay('x.fecha')} fecha,${vehicleFields},
       a.nombre_comercial atelier,a.codigo_sede sede,e.nombre_completo empleado,e.id_usuario empleado_id,c.nombre_completo cliente,c.id_usuario cliente_id,
       s.metodo_pago::text pago,f.banco,x.etapa::text estado,${localDay('x.cita')} programada
       ${salesJoins} JOIN LATERAL (SELECT * FROM seguimiento_entregas d WHERE d.venta_id=s.id_venta ORDER BY d.fecha DESC,d.id DESC LIMIT 1) x ON true`,
  },
  posventa: {
    category:'Operaciones',title:'Solicitudes de posventa',dimensions:['estado','atelier','tipo','fecha'],
    columns:fields(...base,['tipo','Tipo'],['estado','Estado']),
    filters:[...saleFilters,'estado'],
    source:`SELECT q.id clave,s.codigo::text codigo,${localDay('q.creado_en')} fecha,${vehicleFields},
       a.nombre_comercial atelier,a.codigo_sede sede,e.nombre_completo empleado,e.id_usuario empleado_id,c.nombre_completo cliente,c.id_usuario cliente_id,
       s.metodo_pago::text pago,f.banco,q.estado::text estado,q.tipo::text tipo
       ${salesJoins} JOIN servicios_posventa q ON q.venta_id=s.id_venta`,
  },
  tasaciones: {
    category:'Operaciones',title:'Tasaciones Trade-In',dimensions:['estado','empleado','marca','fecha'],
    columns:fields(['fecha','Alta','date'],['vehiculo','Vehículo'],['empleado','Asesor'],['estado','Estado'],['preliminar','Valor preliminar','money'],amount('Oferta')),
    filters:['empleado_id','cliente_id','condicion','estado'],
    source:`SELECT q.id clave,${localDay('q.creado_en')} fecha,concat_ws(' ',q.marca,q.modelo,q.anio) vehiculo,q.marca,
      e.nombre_completo empleado,q.asesor_id empleado_id,c.nombre_completo cliente,q.cliente_id,q.condicion,q.estado::text estado,
      q.preliminar_rd preliminar,q.oferta_rd monto
      FROM tasaciones q JOIN usuarios c ON c.id_usuario=q.cliente_id LEFT JOIN usuarios e ON e.id_usuario=q.asesor_id`,
  },
  actividad: {
    category:'Auditoría',title:'Historial de operaciones administrativas',dimensions:['estado','modulo','empleado','fecha'],
    columns:fields(['fecha','Fecha','date'],['codigo','Registro'],['modulo','Entidad'],['estado','Operación'],['empleado','Usuario']),
    filters:['empleado_id','estado','modulo'],
    source:`SELECT q.id_auditoria clave,${localDay('q.created_at')} fecha,q.registro_id codigo,q.tabla_afectada modulo,q.operacion::text estado,
      e.nombre_completo empleado,q.usuario_actor_id empleado_id
      FROM auditoria_eventos q LEFT JOIN usuarios e ON e.id_usuario=q.usuario_actor_id`,
  },
  rotacion: {
    category:'Inventario',title:'Unidades disponibles con baja rotación',dimensions:['atelier','marca','modelo'],
    columns:fields(...base,['condicion','Condición'],['dias','Días desde alta','number'],amount('Precio de catálogo')),
    filters:['sede','marca_id','modelo_id','condicion'],
    help:'Unidades disponibles desde hace 90 días o más. El período filtra su fecha de alta.',
    source:`SELECT v.id_vehiculo clave,v.sku codigo,${localDay('v.created_at')} fecha,${vehicleFields},
      a.nombre_comercial atelier,a.codigo_sede sede,(now() AT TIME ZONE 'America/Santo_Domingo')::date-${localDay('v.created_at')} dias,v.precio_rd monto
      FROM vehiculos v ${vehicleJoins} JOIN sedes_ateliers a ON a.id_sede=v.sede_id
      WHERE v.estado_inventario='DISPONIBLE' AND v.created_at<=now()-interval '90 days'`,
  },
  existencias: {
    category:'Inventario',title:'Última unidad disponible por modelo y atelier',dimensions:['atelier','marca','modelo'],
    columns:fields(...base,['condicion','Condición'],amount('Precio de catálogo')),
    filters:['sede','marca_id','modelo_id','condicion'],
    help:'Modelos con una sola unidad publicada y disponible en su atelier. Excluye unidades reservadas y en tránsito.',
    source:`SELECT z.* FROM (SELECT v.id_vehiculo clave,v.sku codigo,${localDay('v.created_at')} fecha,${vehicleFields},
      a.nombre_comercial atelier,a.codigo_sede sede,v.precio_rd monto,count(*) OVER (PARTITION BY v.modelo_id,v.sede_id) existencias
      FROM vehiculos v ${vehicleJoins} JOIN sedes_ateliers a ON a.id_sede=v.sede_id
      WHERE v.estado_inventario='DISPONIBLE' AND v.publicado AND a.activa) z WHERE existencias=1`,
  },
  descuentos: {
    category:'Finanzas',title:'Descuentos registrados en cotizaciones',dimensions:['tipo','atelier','empleado','fecha'],
    columns:fields(...base,['empleado','Asesor'],['tipo','Concepto'],amount('Descuento registrado')),
    filters:['sede','empleado_id','cliente_id','marca_id','modelo_id','condicion'],
    help:'Solo cotizaciones emitidas. El descuento se convierte con el cambio registrado. La promoción se toma del ahorro en RD$ almacenado en la cotización.',
    source:`SELECT q.id clave,q.numero::text codigo,${localDay('q.emitida_en')} fecha,${vehicleFields},
      a.nombre_comercial atelier,a.codigo_sede sede,e.nombre_completo empleado,q.asesor_id empleado_id,
      c.nombre_completo cliente,q.cliente_id,x.tipo,x.monto
      FROM cotizaciones q JOIN vehiculos v ON v.id_vehiculo=q.vehiculo_id ${vehicleJoins}
      JOIN sedes_ateliers a ON a.id_sede=v.sede_id JOIN usuarios e ON e.id_usuario=q.asesor_id JOIN usuarios c ON c.id_usuario=q.cliente_id
      CROSS JOIN LATERAL (SELECT
        CASE WHEN q.datos#>>'{promocion,descuentoRd}' ~ '^[0-9]+([.][0-9]+)?$' THEN 'Promoción'
             ELSE coalesce(q.datos#>>'{condicionAutorizada,tipo}','Descuento') END tipo,
        CASE WHEN q.datos#>>'{promocion,descuentoRd}' ~ '^[0-9]+([.][0-9]+)?$' THEN (q.datos#>>'{promocion,descuentoRd}')::numeric
             WHEN q.datos->>'descuento' ~ '^[0-9]+([.][0-9]+)?$' AND q.datos->>'cambio' ~ '^[0-9]+([.][0-9]+)?$'
             THEN round((q.datos->>'descuento')::numeric*(q.datos->>'cambio')::numeric,2) END monto) x
      WHERE q.emitida_en IS NOT NULL AND x.monto>0`,
  },
  movimientos: {
    category:'Inventario',title:'Historial de movimientos de inventario',dimensions:['estado','fecha','empleado'],
    columns:fields(['fecha','Fecha','date'],['codigo','Registro'],['vehiculo','Vehículo'],['estado','Movimiento'],['empleado','Responsable']),
    filters:['empleado_id','estado'],
    source:`SELECT q.id_auditoria clave,${localDay('q.created_at')} fecha,q.registro_id codigo,
      coalesce(v.titulo,q.datos_nuevos->>'resumen') vehiculo,q.operacion::text estado,e.nombre_completo empleado,q.usuario_actor_id empleado_id
      FROM auditoria_eventos q LEFT JOIN usuarios e ON e.id_usuario=q.usuario_actor_id
      LEFT JOIN vehiculos v ON v.id_vehiculo::text=q.registro_id
      WHERE q.tabla_afectada='vehiculos'`,
  },
  rotacion_ventas: {
    recordIsSale:true,
    category:'Inventario',title:'Tiempo en inventario de unidades vendidas',dimensions:['atelier','marca','modelo','fecha'],
    columns:fields(...base,['marca','Marca'],['modelo','Modelo'],['dias','Días en inventario','number']),
    filters:saleFilters,averages:['dias'],
    help:'Días desde el registro de la unidad hasta la venta. El indicador resume el promedio de las unidades con fechas válidas.',
    source:`SELECT ${salesFields},CASE WHEN ${localDay('s.vendido_en')}>=${localDay('v.created_at')}
      THEN ${localDay('s.vendido_en')}-${localDay('v.created_at')} END dias ${salesJoins}`,
  },
  proveedores: {
    category:'Operaciones',title:'Directorio de proveedores',dimensions:['tipo','estado'],
    columns:fields(['fecha','Fecha de corte','date'],['proveedor','Proveedor'],['tipo','Tipo'],['pais','País'],['estado','Estado']),
    filters:['tipo','estado'],snapshot:true,
    help:'Directorio actual. Usa Estado para consultar los proveedores activos o inactivos.',
    source:`SELECT d.id clave,(now() AT TIME ZONE 'America/Santo_Domingo')::date fecha,d.nombre proveedor,d.tipo,d.pais,
      CASE WHEN d.activo THEN 'Activo' ELSE 'Inactivo' END estado FROM proveedores d`,
  },
  seguimientos: {
    category:'CRM',title:'Seguimientos comerciales',dimensions:['estado','empleado','fecha'],
    filters:['empleado_id','cliente_id','estado'],
    columns:fields(['fecha','Alta','date'],['cliente','Cliente'],['empleado','Responsable'],['estado','Estado'],
      ['vence','Vencimiento','date'],['detalle','Actividad']),
    source:`SELECT n.id clave,${localDay('n.created_at')} fecha,c.nombre_completo cliente,c.id_usuario cliente_id,
      e.nombre_completo empleado,coalesce(n.responsable_id,n.autor_id) empleado_id,n.texto detalle,${localDay('n.vencimiento')} vence,
      CASE WHEN n.completado_en IS NOT NULL THEN 'Completado' WHEN n.vencimiento<=now() THEN 'Atrasado' ELSE 'Pendiente' END estado
      FROM notas_cliente_crm n JOIN usuarios c ON c.id_usuario=n.usuario_id
      LEFT JOIN usuarios e ON e.id_usuario=coalesce(n.responsable_id,n.autor_id)`,
  },
  comercial: {
    category:'Inventario',title:'Disponibilidad y promociones vigentes',dimensions:['atelier','marca','modelo','condicion'],
    columns:fields(['codigo','SKU'],['vehiculo','Vehículo'],['marca','Marca'],['modelo','Modelo'],['atelier','Atelier'],
      ['estado','Disponibilidad'],amount('Precio público'),['promocion','Promoción'],['precio_oferta','Precio de oferta','money'],['vigencia','Oferta hasta','date']),
    filters:['sede','marca_id','modelo_id','condicion'],source:sellableInventory,snapshot:true,totals:[],aggregateAmount:false,
    help:'Disponibilidad y promociones publicadas al día de hoy. Cada registro corresponde a una unidad.',
  },
  costos_inventario: {
    category:'Inventario',title:'Valor y costos del inventario actual',dimensions:['atelier','marca','modelo','estado'],
    columns:fields(...base,['estado','Estado'],amount('Precio de catálogo'),['adquisicion','Costo de adquisición','money'],['costo','Adquisición y preparación','money']),
    filters:inventoryFilters,snapshot:true,totals:['monto','adquisicion','costo'],groupAmounts:['monto','adquisicion','costo'],
    help:'Incluye unidades disponibles, reservadas y en tránsito. Los costos sin compra registrada quedan sin dato.',
    source:`SELECT v.id_vehiculo clave,v.sku codigo,(now() AT TIME ZONE 'America/Santo_Domingo')::date fecha,${vehicleFields},
      a.nombre_comercial atelier,a.codigo_sede sede,v.estado_inventario::text estado,v.precio_rd monto,r.adquisicion,r.costo_total costo
      FROM vehiculos v ${vehicleJoins} JOIN sedes_ateliers a ON a.id_sede=v.sede_id
      LEFT JOIN vw_rentabilidad_vehiculos r ON r.id=v.id_vehiculo AND r.venta_id IS NULL
      WHERE v.estado_inventario IN ('DISPONIBLE','RESERVADO','EN_TRANSITO')`,
  },
  ingresos: {
    recordIsSale:true,
    category:'Finanzas',title:'Ingresos registrados por ventas',dimensions:['fecha','atelier','pago','marca'],
    columns:fields(...base,['pago','Forma de pago'],amount('Ingreso por venta')),
    filters:saleFilters,source:`SELECT ${salesFields} ${salesJoins}`,
    help:'Ingresos comerciales de ventas registradas. El sistema no dispone aquí de un registro completo de cobros o desembolsos.',
  },
  rendimiento: {
    recordIsSale:true,
    category:'Empleados',title:'Rendimiento comercial por ventas',dimensions:['empleado','fecha','atelier','marca','pago'],
    columns:fields(...base,['empleado','Asesor'],['pago','Forma de pago'],amount('Ventas registradas')),
    filters:saleFilters.filter(filter=>filter!=='cliente_id'),source:`SELECT ${salesFields} ${salesJoins}`,
    help:'La comparación usa otro período de la misma duración, inmediatamente anterior al seleccionado.',
  },
};

Object.assign(reports,rewardsReports,analyticsReports);

const optionsColumns = {
  sede:['sede','atelier'], empleado_id:['empleado_id','empleado'], cliente_id:['cliente_id','cliente'],
  marca_id:['marca_id','marca'], modelo_id:['modelo_id','modelo'], condicion:['condicion','condicion'],
  pago:['pago','pago'], banco:['banco','banco'], estado:['estado','estado'], tipo:['tipo','tipo'], modulo:['modulo','modulo'],
  situacion:['situacion','situacion'], motivo:['motivo','motivo'], seguimiento:['seguimiento','seguimiento'],
  oportunidad:['oportunidad','oportunidad'], compra:['compra','compra'],
  nivel:['nivel','nivel'], campana_id:['campana_id','campana'],
};
export const reportFormats=Object.freeze(['csv','xlsx','pdf','print']);
const personalReports = {
  ventas:{category:'Mis ventas',permission:'sales:read'},
  clientes:{category:'Mis clientes',permission:'clients:read',
    help:'Clientes con asignación activa a tu cartera comercial. Las compras registradas corresponden a tus ventas.'},
  oportunidades:{category:'Mis oportunidades',permission:'oportunidades:gestionar',scope:customerAssignment},
  seguimientos:{category:'Mis oportunidades',permission:'clients:read',scope:customerAssignment+' AND vence IS NOT NULL',
    omit:['detalle'],title:'Seguimientos asignados'},
  cotizaciones:{category:'Mis cotizaciones',permission:'cotizaciones:leer',scope:customerAssignment},
  financiamientos:{category:'Mis financiamientos',permission:'financing:read'},
  citas:{category:'Mis reservas y citas',permission:['appointments:read','reservations:read'],
    scope:user=>user.permissions.includes('appointments:read')
      ? (user.permissions.includes('reservations:read')?'TRUE':"tipo<>'RESERVA_COMPRA'")
      : "tipo='RESERVA_COMPRA'"},
  pruebas:{category:'Mis reservas y citas',permission:'pruebas-manejo:gestionar'},
  entregas:{category:'Mis entregas',permission:'entregas:gestionar'},
  comisiones:{category:'Mis comisiones',omit:['base']},
  rendimiento:{category:'Mi rendimiento',permission:'sales:read',title:'Comparación de mis ventas'},
  metas:{category:'Mi rendimiento',permission:'sales:read'},
  comercial:{category:'Inventario comercial',permission:'inventory:read',publicInventory:true},
  inteligencia_conversion:{category:'Mi rendimiento',permission:'oportunidades:gestionar',scope:customerAssignment},
  inteligencia_citas:{category:'Mis reservas y citas',permission:'appointments:read'},
  rewards_cartera:{category:'Aura Rewards',permission:'clients:read'},
  rewards_beneficios_propios:{category:'Aura Rewards',permission:'clients:read'},
  rewards_reactivar:{category:'Aura Rewards',permission:'clients:read'},
  rewards_referidos:{category:'Aura Rewards',permission:'clients:read'},
};

function personalAllowed(user,key) {
  if(!Object.hasOwn(personalReports,key))return false;
  const permission=personalReports[key].permission;
  return permission===undefined||[permission].flat().some(value=>user.permissions.includes(value));
}

export function reportRoleAllowed(role,personal) {
  return role==='ADMIN'||(personal&&role==='ASESOR_CONCIERGE');
}

function requireReportAccess({personal,user},exporting=false) {
  if(!user)throw fail(401,'Inicie sesión nuevamente.');
  if(!reportRoleAllowed(user.roleCode,personal)||
    !user.permissions.includes(personal?'employee:reports:self':'reports:read')||
    (!personal&&exporting&&!user.permissions.includes('reports:export')))throw fail(403,'Acceso denegado a este centro de reportes.');
}

export function reportCatalog({personal,user}) {
  requireReportAccess({personal,user});
  const keys=personal?Object.keys(personalReports).filter(key=>personalAllowed(user,key)):Object.keys(reports);
  return keys.map(key=>describe(reportDefinition(key,{personal,user})));
}

function describe(report) {
  const {key,category,title,help,columns,filters,dimensions,snapshot,recordIsSale}=report;
  return {key,category,title,help,columns,filters,dimensions,snapshot,recordIsSale,formats:reportFormats};
}

const pageSize=30;
export const reportExportLimit=5000;
const orders={recent:'fecha DESC',oldest:'fecha ASC',highest:'monto DESC NULLS LAST',lowest:'monto ASC NULLS LAST'};
const steps=['day','week','month','year'];
const formatDate = day => day.toISOString().slice(0,10);
const addDays=(date,days)=>new Date(date.getTime()+days*86400000);

function dateValue(value) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))throw fail(400,'Usa una fecha con formato AAAA-MM-DD.');
  const date=new Date(value+'T00:00:00Z');
  if(!Number.isFinite(+date)||formatDate(date)!==value||date.getUTCFullYear()<1900)throw fail(400,'Fecha inválida.');
  return date;
}

function range(query) {
  const today=dateValue(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santo_Domingo',year:'numeric',month:'2-digit',day:'2-digit'}).format());
  let from=today, to=today;
  const year=today.getUTCFullYear(), month=today.getUTCMonth();
  function start(m){return new Date(Date.UTC(year,m,1));}
  switch(query.period??'year') {
    case 'today': break;
    case 'yesterday': from=to=addDays(today,-1); break;
    case 'week': from=addDays(today,-6); break;
    case 'month': from=start(month); break;
    case 'lastMonth': from=start(month-1);to=addDays(start(month),-1);break;
    case 'quarter': from=start(Math.floor(month/3)*3);break;
    case 'year': from=start(0);break;
    case 'custom': from=dateValue(query.from);to=dateValue(query.to);break;
    default: throw fail(400,'Período inválido.');
  }
  const days=(to-from)/86400000+1;
  if(days<=0||days>3660)throw fail(400,'Indica un período válido de hasta diez años.');
  return {from:formatDate(from),to:formatDate(to),previousFrom:formatDate(addDays(from,-days)),previousTo:formatDate(addDays(from,-1))};
}

function reportDefinition(key,{personal,user}) {
  if(typeof key!=='string')throw fail(400,'Reporte inválido.');
  if(personal&&!personalAllowed(user,key))throw fail(403,'Este reporte está fuera de tu alcance comercial.');
  if(!Object.hasOwn(reports,key))throw fail(404,'Reporte no disponible.');
  const report={key,...reports[key]};
  if(!personal)return report;
  const rule=personalReports[key];
  const extraScope=typeof rule.scope==='function'?rule.scope(user):rule.scope;
  const scope=['empleado_id=$SELF::uuid',extraScope].filter(Boolean).join(' AND ');
  return {...report,...rule,scope,self:rule.publicInventory?null:user.id,
    columns:report.columns.filter(column=>column.key!=='empleado'&&!rule.omit?.includes(column.key)),
    filters:report.filters.filter(filter=>filter!=='empleado_id'),
    dimensions:report.dimensions.filter(dimension=>dimension!=='empleado'),
  };
}

function scopedSource(report,values) {
  const source=typeof report.source==='function'?report.source(Boolean(report.self)):report.source;
  if(!report.self)return source;
  values.push(report.self);
  return `SELECT * FROM (${source}) report_data WHERE ${report.scope.replace('$SELF','$'+values.length)}`;
}

function validateQuery(query,allowed,personal) {
  for(const key of Object.keys(query)) {
    if(!allowed.includes(key))throw fail(personal?403:400,'El filtro solicitado no está disponible para este reporte.');
    if(typeof query[key]!=='string')throw fail(400,'Parámetro de reporte inválido.');
  }
}

export async function personalPerformanceInputs(user) {
  const allowed=permission=>user.permissions.includes(permission);
  const rows=async sql=>(await pool.query(sql,[user.id])).rows;
  const [sales,inquiries,bookings,clients]=await Promise.all([
    allowed('sales:read')?rows(`SELECT s.codigo code,c.nombre_completo "clientName",s.usuario_id "clientId",
      v.titulo "vehicleTitle",b.nombre "vehicleBrand",s.metodo_pago::text "paymentMethod",s.precio_rd "salePrice",s.vendido_en "soldAt"
      ${salesJoins} WHERE s.asesor_id=$1 ORDER BY s.vendido_en DESC,s.id_venta`):[],
    allowed('inquiries:read')?rows(`SELECT usuario_id "clientId",created_at "createdAt",
      CASE WHEN estado='CERRADA' THEN 'Cerrada / Convertida' END status
      FROM solicitudes_contacto WHERE asesor_asignado_id=$1`):[],
    allowed('appointments:read')||allowed('reservations:read')?rows(`SELECT tipo_cita,estado,usuario_id "clientId",
      fecha_hora_cita "scheduledAt",created_at "createdAt" FROM reservas_citas WHERE asesor_id=$1`):[],
    allowed('clients:read')?rows(`SELECT u.id_usuario id,u.created_at "createdAt"
      FROM perfiles_crm p JOIN usuarios u ON u.id_usuario=p.usuario_id
      JOIN roles r ON r.id_rol=u.rol_id AND r.codigo='CLIENTE_VIP' WHERE p.asesor_id=$1`):[],
  ]);
  return {
    sales:sales.map(sale=>({...sale,salePrice:Number(sale.salePrice)})),
    inquiries,clients,
    appointments:allowed('appointments:read')?bookings.filter(row=>row.tipo_cita!=='RESERVA_COMPRA'):[],
    reservations:allowed('reservations:read')?bookings.filter(row=>row.tipo_cita==='RESERVA_COMPRA'):[],
  };
}

export async function reportOptions(query,access) {
  requireReportAccess(access);
  const report=reportDefinition(query.report,access);
  validateQuery(query,['report'],access.personal);
  if(!report.filters.length)return {};
  const values=[];
  const source=scopedSource(report,values);
  const selections=report.filters.map(filter=>{
    const [value,label]=optionsColumns[filter];
    return `'${filter}',(SELECT coalesce(json_agg(o),'[]') FROM (
      SELECT DISTINCT ${value}::text value, ${label}::text label FROM report_source
      WHERE ${value} IS NOT NULL AND ${label} IS NOT NULL ORDER BY label,value LIMIT 300
    ) o)`;
  });
  const {rows:[result]}=await pool.query(`WITH report_source AS (${source})
    SELECT json_build_object(${selections.join(',')}) options`,values);
  return result.options;
}

export async function runReport(query,access,{exporting=false}={}) {
  requireReportAccess(access,exporting);
  const report=reportDefinition(query.report??'ventas',access);
  const {key}=report;
  const money=report.columns.some(column=>column.key==='monto');
  const canAggregate=money&&report.aggregateAmount!==false;
  validateQuery(query,['report','period','from','to','sort','group','grain','page',
    ...(exporting?['fingerprint']:[]),...(!access.personal?['record']:[]),...(money?['min','max']:[]),...report.filters],access.personal);
  const dateRange=range(report.snapshot&&query.period===undefined?{period:'today'}:query);
  if(report.snapshot&&(dateRange.from!==dateRange.to||dateRange.from!==range({period:'today'}).from)){
    throw fail(400,'Este informe solo está disponible al corte de hoy.');
  }
  const values=[dateRange.from,dateRange.to,dateRange.previousFrom,dateRange.previousTo];
  const source=scopedSource(report,values);
  const filters={};
  const criteria=[];
  const bind=value=>{values.push(value);return '$'+values.length;};
  if(query.record!==undefined&&query.record!==''){
    const record=query.record;
    if(typeof record!=='string'||!/^(?:[0-9]{1,20}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(record))throw fail(400,'Referencia inválida.');
    criteria.push('clave::text='+bind(record));
    filters.record={value:record};
  }
  for(const filter of report.filters) {
    const value=query[filter];
    if(value===undefined||value==='')continue;
    if(typeof value!=='string'||value.length>150)throw fail(400,'Filtro inválido.');
    if(filter==='modelo_id'&&!/^\d{1,9}$/.test(value))throw fail(400,'Modelo inválido.');
    if(['empleado_id','cliente_id'].includes(filter))id(value);
    const [column,label]=optionsColumns[filter];
    const parameter=bind(value);
    criteria.push(`${column}::text=${parameter}`);
    filters[filter]={value,label,parameter};
  }
  for(const [filter,op] of [['min','>='],['max','<=']]) {
    const value=query[filter];
    if(value===undefined||value==='')continue;
    if(!money||typeof value!=='string'||!/^\d{1,13}(\.\d{1,2})?$/.test(value))throw fail(400,'Importe inválido.');
    criteria.push(`monto${op}${bind(value)}::numeric`);
    filters[filter]={value};
  }
  if(filters.min&&filters.max&&Number(filters.min.value)>Number(filters.max.value))throw fail(400,'El importe mínimo supera al máximo.');
  const sorting=query.sort??'recent';
  const group=query.group??report.dimensions[0];
  const grain=query.grain??'month';
  if(access.personal&&!report.dimensions.includes(group))throw fail(403,'La agrupación está fuera de tu alcance comercial.');
  if(typeof sorting!=='string'||!Object.hasOwn(orders,sorting)||(!money&&['highest','lowest'].includes(sorting))||
     !report.dimensions.includes(group)||!steps.includes(grain))throw fail(400,'Orden o agrupación inválidos.');
  const page=Number(query.page??1);
  if(!Number.isInteger(page)||page<1||page>100000)throw fail(400,'Página inválida.');
  const rangeCriteria='fecha BETWEEN $3::date AND $2::date';
  const conditions=[rangeCriteria,...criteria].join(' AND ');
  const totalFields=report.totals??(money?['monto']:[]);
  const sums=totalFields.map(field=>`,sum(${field})::text ${field}, count(${field})::int ${field}_registrados`).join('');
  const averages=(report.averages??[]).map(field=>`,round(avg(${field}),1) ${field},count(${field})::int ${field}_registrados`).join('');
  const amountSummary=canAggregate?',sum(monto)::text monto':'';
  const groupAmounts=(report.groupAmounts??[]).filter(field=>field!=='monto');
  const groupSums=groupAmounts.map(field=>`,sum(${field})::text ${field}`).join('');
  const sorted=orders[sorting]+', clave';
  const bucket=group==='fecha'?`to_char(date_trunc('${grain}',fecha::timestamp),'YYYY-MM-DD')`:`coalesce(nullif(${group}::text,''),'Sin registro')`;
  const groupOrder=group==='fecha'?'etiqueta':'registros DESC,etiqueta';
  const limit=bind(exporting?reportExportLimit:pageSize);
  const offset=bind(exporting?0:(page-1)*pageSize);
  const filterLabels=Object.entries(filters).filter(([,v])=>v.label).map(([name,v])=>
    `'${name}',(SELECT min(${v.label}::text) FROM report_source WHERE ${optionsColumns[name][0]}::text=${v.parameter})`);
  const clientScope=access.personal&&filters.cliente_id
    ? `(SELECT EXISTS(SELECT 1 FROM report_source WHERE cliente_id::text=${filters.cliente_id.parameter}))` : 'TRUE';
  const selected=report.columns.map(c=>c.type==='money'?`${c.key}::text AS ${c.key}`:c.key).join(',');
  const {rows:[result]}=await pool.query(`WITH report_source AS (${source}),
    candidates AS (SELECT * FROM report_source WHERE ${conditions}),
    current_range AS (SELECT * FROM candidates WHERE fecha >= $1::date),
    previous_range AS (SELECT count(*)::int registros ${amountSummary} FROM candidates WHERE fecha<=$4::date),
    totals AS (SELECT count(*)::int registros ${sums} ${averages}
      ${key==='oportunidades'?",count(*) FILTER (WHERE etapa=8)::int ganadas":''}
      ${key==='experiencia_satisfaccion'?",count(nps)::int respuestas_nps,round(100.0*(count(*) FILTER(WHERE nps>=9)-count(*) FILTER(WHERE nps<=6))/nullif(count(nps),0),1) nps":''} FROM current_range),
    groups AS (SELECT ${bucket} etiqueta,count(*)::int registros ${amountSummary} ${groupSums}
      FROM current_range GROUP BY 1 ORDER BY ${groupOrder} LIMIT 60),
    preview AS (SELECT clave::text id,${selected} FROM current_range ORDER BY ${sorted} LIMIT ${limit} OFFSET ${offset})
    SELECT (SELECT row_to_json(totals) FROM totals) summary,(SELECT row_to_json(previous_range) FROM previous_range) previous,
      coalesce((SELECT json_agg(groups) FROM groups),'[]') groups,coalesce((SELECT json_agg(preview) FROM preview),'[]') rows,
      json_build_object(${filterLabels.join(',')}) labels, ${clientScope} allowed,
      md5(json_build_array($1::date,$2::date,(SELECT row_to_json(totals) FROM totals),(SELECT row_to_json(previous_range) FROM previous_range),
        (SELECT json_agg(groups) FROM groups),json_build_object(${filterLabels.join(',')}),
        (SELECT coalesce(string_agg(md5(row_to_json(snapshot)::text),'' ORDER BY clave),'')
         FROM (SELECT clave,${selected} FROM current_range ORDER BY clave LIMIT ${reportExportLimit}) snapshot))::text) fingerprint`,values);
  if(!result.allowed)throw fail(403,'El cliente está fuera del alcance de este reporte.');
  if(exporting&&result.summary.registros>reportExportLimit)throw fail(422,'El reporte supera 5,000 registros. Acota los filtros para exportarlo.');
  if(exporting&&query.fingerprint!==undefined&&query.fingerprint!==result.fingerprint)throw fail(409,'Los resultados cambiaron. Actualiza la vista previa antes de exportar.');
  const {allowed,labels,...publicResult}=result;
  return {...publicResult,report:describe(report),period:dateRange, group,grain,page,pageSize,
    filters:Object.fromEntries(Object.entries(filters).map(([name,v])=>[name,labels[name]??v.value]))};
}
