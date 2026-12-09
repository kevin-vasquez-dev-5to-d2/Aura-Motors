import {one, tx} from '../db.js';
import {sendStockAlert} from './mail.js';

let running = false;

export async function processCommercialAlerts() {
  if (running) return;
  running = true;
  try {
    await tx(async db => {
      await db.query(`WITH due AS (
        SELECT p.* FROM promociones p WHERE activa AND NOT avisos_procesados
          AND (now() AT TIME ZONE 'America/Santo_Domingo')::date BETWEEN inicio AND fin
          AND EXISTS(SELECT 1 FROM vw_promociones_aplicables v WHERE v.promocion_id=p.id)
        ORDER BY inicio,id LIMIT 25 FOR UPDATE SKIP LOCKED
      ), deliveries AS (
        SELECT DISTINCT d.id, u.usuario_id, d.nombre
        FROM due d JOIN vw_promociones_aplicables promo ON promo.promocion_id=d.id
        JOIN vehiculos v ON v.id_vehiculo=promo.vehiculo_id
        JOIN modelos m ON m.id_modelo=v.modelo_id
        JOIN preferencias_usuario u ON u.alertas_promociones
        WHERE EXISTS(SELECT 1 FROM favoritos_cliente f WHERE f.cliente_id=u.usuario_id AND f.vehiculo_id=v.id_vehiculo)
           OR EXISTS(SELECT 1 FROM marcas_seguidas f WHERE f.cliente_id=u.usuario_id AND f.marca_id=m.marca_id)
      ), generated AS (
        INSERT INTO avisos_cliente(cliente_id,mensaje,origen_comercial)
        SELECT usuario_id,'Promoción vigente: '||nombre,'promocion:'||id FROM deliveries
        ON CONFLICT DO NOTHING
      )
      UPDATE promociones p SET avisos_procesados=true
      WHERE EXISTS(SELECT 1 FROM due d JOIN vw_promociones_aplicables v ON v.promocion_id=d.id WHERE d.id=p.id)`);
    });
    if (!process.env.SMTP_HOST || !process.env.MAIL_FROM) return;
    for (let i=0;i<20;i++) {
      const handled = await tx(async db => {
        const alert=await one(db,`SELECT a.id,a.mensaje,a.origen_comercial,u.correo_electronico,
            coalesce(p.correo_alertas,false) AND u.activo AND u.correo_verificado AS authorised
          FROM correo_alertas_pendiente q JOIN avisos_cliente a ON a.id=q.aviso_id
          JOIN usuarios u ON u.id_usuario=a.cliente_id
          LEFT JOIN preferencias_usuario p ON p.usuario_id=u.id_usuario
          WHERE q.proximo_intento<=now() ORDER BY q.proximo_intento,q.aviso_id
          LIMIT 1 FOR UPDATE OF q SKIP LOCKED`);
        if (!alert) return false;
        if (alert.authorised) {
          try { await sendStockAlert(alert); }
          catch (error) {
            await db.query("UPDATE correo_alertas_pendiente SET proximo_intento=now()+interval '10 minutes' WHERE aviso_id=$1",[alert.id]);
            console.error('Correo de alerta pendiente',alert.id,error.code||'SMTP');
            return true;
          }
        }
        await db.query('DELETE FROM correo_alertas_pendiente WHERE aviso_id=$1',[alert.id]);
        return true;
      });
      if (!handled) break;
    }
  } finally { running=false; }
}
