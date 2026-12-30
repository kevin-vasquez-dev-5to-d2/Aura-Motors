import { createApp } from './server/app.js';
import { closeDbPool } from './server/db.js';
import { inspectExistingSchema } from './server/postgres/schema.js';
import { deliverCustomerMessages } from './server/postgres/services/message-mail.js';
import { expireDueReservations } from './server/postgres/services/reservations.js';
import { deliverInquiries } from './server/postgres/services/inquiry-mail.js';
import { processRewards } from './server/postgres/services/rewards.js';
import { processAutomations } from './server/postgres/services/aura-automations.js';

try {
  const { nombre } = await inspectExistingSchema({ current: true });
  const port = Number(process.env.PORT || 3000);
  const isCloudRuntime = process.env.RENDER === 'true' || process.env.NODE_ENV === 'production';
  const requiresLoopback = process.env.AURA_TUNNEL === 'true' || process.env.AURA_WORKER_ORIGIN === 'true';
  const host = process.env.HOST || (isCloudRuntime && !requiresLoopback ? '0.0.0.0' : '127.0.0.1');
  const server = createApp().listen(port, host, () => {
    const publicInfo = process.env.BACKEND_PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || process.env.APP_URL || '';
    const listenDisplay = `http://${host}:${port}`;
    console.log('Aura Motors Web Studio · ' + nombre + ' · ' + listenDisplay + (publicInfo && !isCloudRuntime ? '' : (publicInfo ? ' · public=' + publicInfo : '')));
  });
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
  if (process.env.AURA_BACKGROUND_JOBS !== 'false') {
    const expire = () => void expireDueReservations().catch(error => console.error('Expiración de reservas:', error.code || error.name));
    const reservationTimer = setInterval(expire, 60000).unref();
    expire();
    const inquiryTimer = setInterval(() => {
      void deliverInquiries();
      void deliverCustomerMessages();
    }, 15000).unref();
    const rewards=()=>void processRewards().catch(error=>console.error('Aura Rewards:',error.code||error.name));
    const rewardsTimer=setInterval(rewards,60000).unref();
    rewards();
    const automate=()=>void processAutomations().catch(error=>console.error('Aura Automations:',error.code||error.name));
    const automationTimer=setInterval(automate,60000).unref();
    automate();
    server.once('close', () => { clearInterval(inquiryTimer); clearInterval(reservationTimer); clearInterval(rewardsTimer); clearInterval(automationTimer); });
  }
  server.on('error', async error => {
    console.error('No se pudo iniciar el servidor:', error.code || error.message);
    await closeDbPool();
    process.exitCode = 1;
  });
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.once(signal, () => {
      const forceClose = setTimeout(() => {
        void closeDbPool().finally(() => process.exit(0));
      }, 10000);
      forceClose.unref();
      server.close(() => {
        clearTimeout(forceClose);
        void closeDbPool();
      });
    });
  }
} catch (error) {
  console.error('Inicio detenido:', error.code || error.message);
  await closeDbPool();
  process.exitCode = 1;
}
