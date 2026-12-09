import {one, tx} from '../db.js';
import {sendInquiry} from './mail.js';

let processing = false;
export async function deliverInquiries() {
  if (processing) return;
  processing = true;
  try {
    while (await tx(async db => {
      const inquiry = await one(db, `SELECT s.id_solicitud, s.codigo_seguimiento, s.comentarios,
          coalesce(v.titulo, s.vehiculo_interes_ref) AS vehiculo
        FROM correo_consultas_pendiente q
        JOIN solicitudes_contacto s ON s.id_solicitud = q.solicitud_id
        LEFT JOIN vehiculos v ON v.id_vehiculo = s.vehiculo_id
        WHERE q.proximo_intento <= now()
        ORDER BY q.proximo_intento LIMIT 1 FOR UPDATE OF q SKIP LOCKED`);
      if (!inquiry) return false;
      try {
        await sendInquiry(inquiry);
      } catch (error) {
        await db.query("UPDATE correo_consultas_pendiente SET proximo_intento = now() + interval '10 minutes' WHERE solicitud_id = $1", [inquiry.id_solicitud]);
        console.error('Correo de consulta pendiente', inquiry.codigo_seguimiento, error.code || 'SMTP');
        return true;
      }
      await db.query('DELETE FROM correo_consultas_pendiente WHERE solicitud_id = $1', [inquiry.id_solicitud]);
      return true;
    })) { /* Continuar hasta vaciar los avisos disponibles. */ }
  } catch (error) {
    console.error('No se pudo procesar el correo de consultas', error.code || 'BD');
  } finally {
    processing = false;
  }
}
