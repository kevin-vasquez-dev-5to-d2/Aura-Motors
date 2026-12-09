import express from 'express';
import { pool, one, tx } from './db.js';
import { authenticated, perm, userById } from './middleware/auth.js';
import { asyncRoute as route, date, fail, id, text, validPhone } from './services/util.js';
import { vehicles } from './repositories/catalog.js';
import { clientCommercialRoutes } from './client-commercial.js';
import { bookings, sales, notify } from './repositories/operations.js';
import { availableSlots, publicAppointmentTypes, validateAppointment } from './services/agenda.js';
import { studioClientRoutes } from './studio-web.js';
import { pdfCotizacion } from './services/cotizacion-pdf.js';
import { lookup } from './routes/cotizaciones.js';
import { concierge, customerReservations } from './services/reservation-advisor.js';

const rows = async (sql, args) => (await pool.query(sql, args)).rows;
const role = (req, res, next) => req.user.roleCode === 'CLIENTE_VIP'
  ? next() : next(fail(403, 'Acceso exclusivo de clientes.'));
const alertFields = `id,mensaje AS message,fecha AS "createdAt",leido AS read,
  CASE WHEN origen_comercial LIKE 'experience:%' THEN 'Aura Experience' END title,
  CASE WHEN origen_comercial LIKE 'experience:%' THEN '/mi-aura.html?tab=experiencia'
       WHEN origen_comercial LIKE 'auto:quote_due:%' THEN '/mi-aura.html?tab=cotizaciones'
       WHEN origen_comercial LIKE 'auto:reservation_due:%' THEN '/mi-aura.html?tab=reservas'
       WHEN origen_comercial LIKE 'auto:waitlist:%' OR origen_comercial LIKE 'auto:aftersales:%' THEN '/mi-aura.html?tab=posventa' END href`;
const alerts = id => rows('SELECT '+alertFields+' FROM avisos_cliente WHERE cliente_id=$1 ORDER BY id DESC LIMIT 100',[id]);

const quoteRows = id => rows(`
    SELECT
        c.id,

        'COT-' || c.numero AS code,

        CASE
            WHEN c.estado IN ('Emitida', 'Enviada')
                AND c.vence_en <= now()
            THEN 'Vencida'
            ELSE c.estado
        END AS status,

        c.emitida_en AS "createdAt",

        c.vence_en AS "expiresAt",

        COALESCE(
            c.datos->'vehiculo'->>'titulo',
            v.titulo
        ) AS "vehicleTitle",

        ROUND(
            (c.datos->>'total')::numeric *
            COALESCE(
                (c.datos->>'cambio')::numeric,
                1
            ),
            2
        ) AS "totalRd",

        (c.datos->>'precio')::numeric AS "quotedPrice",

        c.datos->>'moneda' AS currency,

        (c.datos->>'cambio')::numeric AS "exchangeRate",

        c.datos->'promocion' AS promotion,c.datos->'rewards' AS rewards

    FROM cotizaciones c

    JOIN vehiculos v
        ON v.id_vehiculo = c.vehiculo_id

    WHERE c.cliente_id = $1

        AND c.emitida_en IS NOT NULL

    ORDER BY c.emitida_en DESC

`, [id]);

const favoriteIds = id => rows('SELECT vehiculo_id AS id,creado_en AS "createdAt" FROM favoritos_cliente WHERE cliente_id=$1 ORDER BY creado_en DESC',[id]);
const ownedBookings = id => bookings(pool, id);

import {listDocuments,commercialPdf} from './services/commercial-documents.js';

export function clientWebRoutes() {
  const r = express.Router();
  r.use(authenticated, role);
  r.use('/configuraciones', studioClientRoutes());
  r.get('/reservas',route(async(req,res)=>res.json({reservations:await customerReservations(pool,req.user.id)})));
  r.get('/reservas/:id',route(async(req,res)=>{
    const [reservation]=await customerReservations(pool,req.user.id,id(req.params.id));
    if(!reservation)throw fail(404,'Reserva no disponible.');
    res.json({reservation});
  }));
  r.get('/asesor',route(async(req,res)=>res.json({concierge:await concierge(pool,req.user.id)})));

  r.get('/documentos-comerciales',perm('atencion:propia'),route(async(req,res)=>res.set('Cache-Control','private, no-store').json({documents:await listDocuments(req.user.id)})));
  r.get('/documentos-comerciales/:kind/:id',perm('atencion:propia'),route(async(req,res)=>{
    const pdf=await commercialPdf(req.params.kind,req.params.id,req.user);
    res.set('Cache-Control','private, no-store').type('pdf').attachment('aura-'+req.params.kind+'.pdf').send(pdf);
  }));
  r.get('/overview', route(async (req, res) => {
    const uid = req.user.id;
    const [b, ownedSales, favorites, availableQuotes, notifications, totals] = await Promise.all([
      ownedBookings(uid), sales(pool, uid), favoriteIds(uid), quoteRows(uid), alerts(uid),
      one(pool,`SELECT (SELECT count(*)::int FROM studio_configuraciones WHERE cliente_id=$1 AND estado<>'Archivada') AS configs,
        (SELECT count(*)::int FROM tasaciones WHERE cliente_id=$1) AS tasaciones,
        (SELECT count(*)::int FROM avisos_cliente WHERE cliente_id=$1 AND NOT leido) AS avisos,
        (SELECT count(*)::int FROM mensajes_cliente WHERE cliente_id=$1 AND autor_id<>$1 AND leido_en IS NULL) AS mensajes,
        (SELECT count(*)::int FROM marcas_seguidas WHERE cliente_id=$1) AS marcas`,[uid])
    ]);
    const upcoming = b.appointments.filter(x => ['Programada','Confirmada'].includes(x.status) && new Date(x.scheduledAt) > new Date())
      .sort((a,b) => new Date(a.scheduledAt)-new Date(b.scheduledAt));
    const reserves = b.reservations.filter(x => x.status==='Activa' && new Date(x.expiresAt)>new Date());
    res.json({ user:req.user, emailVerified:req.user.emailVerified, subscriptionsCount:totals.marcas,
      upcomingAppointments:upcoming.slice(0,4), recentAlerts:notifications.slice(0,5), kpis:{
        favoritesCount:favorites.length, garageCount:ownedSales.length+reserves.length,
        upcomingAppointmentsCount:upcoming.length, activeReservationsCount:reserves.length, quotesCount:availableQuotes.length,
        savedConfigsCount:totals.configs, tradeInsCount:totals.tasaciones, unreadAlertsCount:totals.avisos, unreadMessagesCount:totals.mensajes
      } });
  }));
  r.get('/garage', route(async (req,res) => {
    const results=await rows(`SELECT 'ADQUIRIDO' AS "relationType",'Unidad adquirida' AS "relationLabel",s.codigo AS code,s.vehiculo_id AS "vehicleId",
      v.titulo AS title,c.marca AS brand,v.anio AS year,c.imagen_principal_url AS image,s.precio_rd AS "priceRd",
      a.nombre_comercial AS location,a.codigo_sede AS "sedeCode",s.vendido_en AS date,(SELECT e.etapa FROM seguimiento_entregas e WHERE e.venta_id=s.id_venta ORDER BY id DESC LIMIT 1) AS "deliveryStatus",
      (SELECT e.fecha FROM seguimiento_entregas e WHERE e.venta_id=s.id_venta ORDER BY id DESC LIMIT 1) AS "deliveryDate"
      FROM ventas s JOIN vehiculos v ON v.id_vehiculo=s.vehiculo_id JOIN sedes_ateliers a ON a.id_sede=s.sede_id LEFT JOIN vw_catalogo_vehiculos_completo c ON c.id_vehiculo=v.id_vehiculo WHERE s.usuario_id=$1
      UNION ALL
      SELECT 'RESERVADO','Reserva activa',r.codigo_reserva,r.vehiculo_id,v.titulo,c.marca,v.anio,c.imagen_principal_url,
       v.precio_rd,a.nombre_comercial,a.codigo_sede,r.created_at,NULL,r.expira_en FROM reservas_citas r JOIN vehiculos v ON v.id_vehiculo=r.vehiculo_id JOIN sedes_ateliers a ON a.id_sede=r.sede_id
       LEFT JOIN vw_catalogo_vehiculos_completo c ON c.id_vehiculo=v.id_vehiculo WHERE r.usuario_id=$1 AND r.tipo_cita='RESERVA_COMPRA'
       AND r.estado='CONFIRMADA' AND r.expira_en>now() ORDER BY date DESC`,[req.user.id]);
    res.json({ garage:results });
  }));

  r.get('/favoritos',route(async (req,res)=>{
    const favorites=await favoriteIds(req.user.id);
    const catalog=await vehicles(pool,{publicOnly:true,keys:favorites.map(x=>x.id)});
    const byId=new Map(catalog.map(v=>[v.id,v]));
    res.json({ vehicleIds:favorites.map(f=>f.id), favorites:favorites.filter(f=>byId.has(f.id)).map(f=>({...f,vehicle:byId.get(f.id)})) });
  }));
  async function addFavorites(req,res,keys) {
    if (!Array.isArray(keys) || keys.length>100) throw fail(400,'Lista de favoritos inválida.');
    const clean=[...new Set(keys.map(k=>text(k,100)).filter(Boolean))];
    const result=await pool.query(`INSERT INTO favoritos_cliente(cliente_id,vehiculo_id)
      SELECT $1,id_vehiculo FROM vehiculos WHERE (id_vehiculo::text=ANY($2::text[]) OR sku=ANY($2::text[]))
      AND publicado AND estado_inventario IN ('DISPONIBLE','RESERVADO') ON CONFLICT DO NOTHING`,[req.user.id,clean]);
    const favorites=await favoriteIds(req.user.id);
    res.json({ok:true,mergedCount:result.rowCount,vehicleIds:favorites.map(f=>f.id)});
  }
  r.post('/favoritos',route((req,res)=>addFavorites(req,res,[req.body.vehicleId])));
  r.post('/favoritos/sync-guest',route((req,res)=>addFavorites(req,res,req.body.vehicleIds)));
  r.delete('/favoritos/:id',route(async(req,res)=>{
    await pool.query(`DELETE FROM favoritos_cliente f USING vehiculos v WHERE f.vehiculo_id=v.id_vehiculo
       AND f.cliente_id=$1 AND (v.id_vehiculo::text=$2 OR v.sku=$2)`,[req.user.id,text(req.params.id,100)]);
    res.json({ok:true,vehicleIds:(await favoriteIds(req.user.id)).map(f=>f.id)});
  }));
  r.get('/notificaciones',route(async(req,res)=>{
    const list=await alerts(req.user.id);res.json({alerts:list,unreadCount:list.filter(x=>!x.read).length});
  }));
  r.patch('/notificaciones/:id/read',route(async(req,res)=>{
    if(!/^\d{1,18}$/.test(req.params.id))throw fail(400,'Aviso inválido.');
    const alert=await one(pool,'UPDATE avisos_cliente SET leido=true WHERE cliente_id=$1 AND id=$2 RETURNING '+alertFields,[req.user.id,req.params.id]);
    if(!alert)throw fail(404,'Aviso no disponible.');
    res.json({alert});
  }));
  r.get('/suscripciones-marcas',route(async(req,res)=>{
    const brands=await rows(`SELECT m.id_marca id,m.nombre brand,(f.cliente_id IS NOT NULL) subscribed
      FROM marcas m LEFT JOIN marcas_seguidas f ON f.marca_id=m.id_marca AND f.cliente_id=$1 ORDER BY m.nombre`,[req.user.id]);
    res.json({subscriptions:brands.filter(x=>x.subscribed),availableBrands:brands.map(x=>x.brand)});
  }));
  r.put('/suscripciones-marcas',route(async(req,res)=>{
    const brand=text(req.body.brand,80);
    const found=await one(pool,'SELECT id_marca id,nombre brand FROM marcas WHERE lower(nombre)=lower($1)',[brand]);
    if(!found)throw fail(404,'Marca no encontrada.');
    await pool.query('INSERT INTO marcas_seguidas(cliente_id,marca_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[req.user.id,found.id]);
    res.json({subscription:found});
  }));
  r.delete('/suscripciones-marcas/:id',route(async(req,res)=>{
    if(!/^\d{1,9}$/.test(req.params.id))throw fail(400,'Marca inválida.');
    await pool.query('DELETE FROM marcas_seguidas WHERE cliente_id=$1 AND marca_id=$2',[req.user.id,req.params.id]);
    res.json({ok:true});
  }));
  r.get('/perfil',route(async(req,res)=>res.json({user:req.user,client:await profile(req.user.id)})));
  r.patch('/perfil',route(async(req,res)=>{
    const b=req.body,name=text(b.name,150),phone=text(b.phone,40);
    const city=b.city===undefined?null:text(b.city,120),contact=b.preferredContact??null;
    if(name.length<3||!validPhone(phone))throw fail(400,'Nombre y teléfono válidos son obligatorios.');
    if(contact!==null&&!['WhatsApp','Correo','Llamada'].includes(contact))throw fail(400,'Selecciona un canal de contacto válido.');
    await tx(async db=>{
      await db.query('UPDATE usuarios SET nombre_completo=$2,telefono_whatsapp=$3 WHERE id_usuario=$1',[req.user.id,name,phone]);
      if(city!==null||contact!==null)await db.query(`INSERT INTO perfiles_crm(usuario_id,ciudad,contacto_preferido)
        VALUES($1,coalesce($2,'Santo Domingo'),coalesce($3,'WhatsApp')) ON CONFLICT(usuario_id) DO UPDATE
        SET ciudad=coalesce($2,perfiles_crm.ciudad),contacto_preferido=coalesce($3,perfiles_crm.contacto_preferido)`,
        [req.user.id,city,contact]);
    });
    res.json({user:await userById(pool,req.user.id),client:await profile(req.user.id)});
  }));
  r.get('/citas',route(async(req,res)=>res.json({appointments:(await ownedBookings(req.user.id)).appointments})));
  r.get('/calendario/disponibilidad',route(async(req,res)=>{
    const vehicle=id(req.query.vehicleId),day=text(req.query.date,10),type=req.query.type||'TEST_DRIVE_PRIVADO';
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day||!publicAppointmentTypes.includes(type))throw fail(400,'Fecha o tipo de cita inválido.');
    const found=await availableSlots(pool,{vehicle,day,type});
    const slots=[...new Set(found.rows.map(x=>new Date(x.cita).toISOString()))].map(scheduledAt=>({
      scheduledAt,time:new Intl.DateTimeFormat('es-DO',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'America/Santo_Domingo'}).format(new Date(scheduledAt)),available:true
    }));
    res.json({slots});
  }));
  r.post('/citas',perm('reserva:crear'),route(async(req,res)=>{
    const vehicle=id(req.body.vehicleId),type=req.body.type,when=date(req.body.scheduledAt);
    if(!publicAppointmentTypes.includes(type))throw fail(400,'Tipo de cita no disponible.');
    const key=await tx(async db=>{
      const unit=await one(db,`SELECT s.codigo_sede FROM vehiculos v JOIN sedes_ateliers s ON s.id_sede=v.sede_id
        WHERE v.id_vehiculo=$1 AND v.publicado FOR UPDATE OF v`,[vehicle]);
      if(!unit)throw fail(404,'Vehículo no disponible.');
      await validateAppointment(db,{vehicle,location:unit.codigo_sede,when,type,advisor:null});
      const item=await one(db,`CALL sp_reservar_vehiculo_cita($1::text,$2::uuid,$3::varchar,$4::enum_tipo_cita,$5::timestamptz,
         NULL,NULL,0::numeric,false,NULL,NULL)`,[req.accessToken,vehicle,unit.codigo_sede,type,when]);
      if(text(req.body.notes))await db.query('UPDATE reservas_citas SET notas_privadas=$2 WHERE id_reserva=$1',[item.p_reserva_id,text(req.body.notes)]);
      await notify(db,'appointment','Nueva cita',item.p_codigo_reserva,'citas',item.p_reserva_id);
      return item.p_reserva_id;
    });
    res.status(201).json({appointment:(await ownedBookings(req.user.id)).appointments.find(x=>x.id===key)});
  }));
  r.patch('/citas/:id',perm('reserva:cancelar'),route(async(req,res)=>{
    if(req.body.status!=='Cancelada')throw fail(400,'Estado de cita inválido.');
    const key=id(req.params.id);
    if(!await one(pool,"SELECT 1 FROM reservas_citas WHERE id_reserva=$1 AND usuario_id=$2 AND tipo_cita<>'RESERVA_COMPRA'",[key,req.user.id]))throw fail(404,'Cita no disponible.');
    await pool.query('CALL sp_cancelar_reserva($1::text,$2::uuid,$3::text)',[req.accessToken,key,'Cancelada desde Mi Aura']);
    res.json({appointment:(await ownedBookings(req.user.id)).appointments.find(x=>x.id===key)});
  }));
  r.get('/cotizaciones',perm('cotizaciones:leer'),route(async(req,res)=>res.json({quotes:await quoteRows(req.user.id)})));
  r.get('/cotizaciones/:id/documento',perm('cotizaciones:leer'),route(async(req,res)=>{
    const item=await lookup(pool,req.user,id(req.params.id));
    res.attachment('Aura-Motors-COT-'+item.numero+'.pdf').type('pdf').send(await pdfCotizacion(item));
  }));
  r.use(clientCommercialRoutes());
  return r;
}
async function profile(uid) {
  return one(pool,`SELECT u.id_usuario id,u.nombre_completo name,u.correo_electronico email,u.telefono_whatsapp phone,
   u.cedula_rnc AS "documentId",p.ciudad city,p.contacto_preferido AS "preferredContact" FROM usuarios u LEFT JOIN perfiles_crm p ON p.usuario_id=u.id_usuario WHERE u.id_usuario=$1`,[uid]);
}
