import express from 'express';
import { attach, csrf, perm } from './middleware/auth.js';
import { fail } from './services/util.js';
import { reportCenterRoutes } from './routes/report-center.js';
import { authRoutes } from './routes/auth.js';
import { publicRoutes } from './routes/public.js';
import { adminRoutes } from './routes/admin.js';
import { employeeRoutes } from './routes/employee.js';
import { multimediaRoutes } from './routes/multimedia.js';
import inventory, { promocionesPublicas } from './routes/operaciones-inventario.js';
import quotesRoutes from './routes/cotizaciones.js';
import comparisons from './routes/comparaciones.js';
import waitlist from './routes/lista-espera.js';
import authorizations from './routes/autorizaciones.js';
import opportunities from './routes/oportunidades.js';
import studio from './routes/studio.js';
import agenda from './routes/agenda-admin.js';
import attention from './routes/atencion.js';
import client from './routes/mi-aura.js';
import deliveryRoutes from './routes/entregas.js';
import { tasacionesRoutes } from './routes/tasaciones.js';
import profitability from './routes/rentabilidad.js';
import { recepcion, pruebas } from './routes/recepcion.js';
import reactivation from './routes/reactivacion.js';
import transfers from './routes/transferencias.js';
import knowledge from './routes/conocimiento.js';
import showroom from './routes/showroom.js';
import { uiUser, staffAdminRoutes, employeeQuoteRoutes } from './staff-web.js';
import { messagesRoutes } from './messages-web.js';
import { studioWebRoutes } from './studio-web.js';
import { clientWebRoutes } from './client-web.js';
import { operationsWebRoutes } from './operations-web.js';
import { seguimientoPg } from './seguimiento.js';
import { adminRewards, clientRewards, employeeRewards } from './routes/rewards.js';
import { commercialInsightsRoutes } from './routes/commercial-insights.js';
import { automationRoutes } from './routes/automations.js';
import { experienceRoutes } from './routes/experience.js';

export function createPostgresRouter() {
  const router = express.Router();
  router.use((req, res, next) => {
    req.body ??= {};
    const json = res.json.bind(res);
    res.json = data => {
      if (data?.user?.roleCode) data = { ...data, user: uiUser(data.user) };
      if (Array.isArray(data?.users)) data = { ...data, users: data.users.map(uiUser) };
      return json(data);
    };
    next();
  }, csrf, attach);
  router.use('/admin', (req, res, next) => req.user?.roleCode === 'ASESOR_CONCIERGE'
    ? next(fail(403, 'Utiliza Employee Workspace')) : next());
  router.use('/auth', authRoutes());
  router.use('/public', publicRoutes());
  router.use('/multimedia', multimediaRoutes());
  router.use('/promociones', promocionesPublicas);
  router.use('/configurador', studioWebRoutes(), studio);
  router.use('/oportunidades', opportunities);
  router.use('/autorizaciones', authorizations);
  router.use('/lista-espera', waitlist);
  router.use('/comparaciones-comerciales', comparisons);
  router.use('/cotizaciones', quotesRoutes());
  router.use('/atencion', attention);
  router.use('/admin/inteligencia-comercial',commercialInsightsRoutes('ADMIN'));
  router.use('/empleado/inteligencia-comercial',commercialInsightsRoutes('ASESOR_CONCIERGE'));
  router.use('/admin/automations',automationRoutes());
  router.use('/admin/experiencia',experienceRoutes('ADMIN'));
  router.use('/empleado/experiencia',experienceRoutes('ASESOR_CONCIERGE'));
  router.use('/mi-aura/experiencia',experienceRoutes('CLIENTE_VIP'));
  router.use('/admin/rewards',adminRewards());
  router.use('/empleado/rewards',employeeRewards());
  router.use('/mi-aura/rewards',clientRewards());
  router.use('/mi-aura/conversaciones', messagesRoutes('client'));
  router.use('/admin/mensajes', messagesRoutes('admin'));
  router.use('/empleado/mensajes', messagesRoutes('employee'));
 router.use('/empleado/cotizaciones', employeeQuoteRoutes());
 
// Seguimiento comercial integrado con PostgreSQL.

router.get('/mi-aura/seguimiento', seguimientoPg);


// Gestión de entregas para los roles autorizados.

router.use('/mi-aura/entregas', deliveryRoutes());


// Rutas privadas del cliente.

router.use('/mi-aura', clientWebRoutes(), client);

router.use('/tasaciones', tasacionesRoutes());
  router.use('/admin/rentabilidad', profitability);
  router.use('/admin/operaciones-inventario', perm('rentabilidad:leer'), inventory);
  router.use('/admin/agenda', agenda);
  router.use('/admin', operationsWebRoutes(), staffAdminRoutes());
  for (const [name, module] of Object.entries({
    asistencia: recepcion, 'pruebas-manejo': pruebas, reactivacion: reactivation,
    transferencias: transfers, conocimiento: knowledge, showroom
  })) {
    router.use('/empleado/' + name, module);
    router.use('/admin/' + name, perm('users:read'), module);
  }
  router.use('/admin', adminRoutes());
  router.use('/empleado/reports/center',reportCenterRoutes({personal:true}));
  router.use('/empleado', employeeRoutes());
  router.use((req, res) => res.status(404).json({ error: 'Ruta no disponible en la integración con PostgreSQL.' }));
  return router;
}
