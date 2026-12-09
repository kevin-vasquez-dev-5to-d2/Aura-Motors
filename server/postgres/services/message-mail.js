import { one, tx } from '../db.js';
import { sendCustomerMessageNotice } from './mail.js';

let busy = false;
export async function deliverCustomerMessages() {
  if (busy) return;
  busy = true;
  try {
    await tx(async db => {
      const item=await one(db,`SELECT m.id,t.asunto FROM mensajes_cliente m LEFT JOIN conversaciones_cliente t ON t.id=m.conversacion_id
        WHERE m.aviso_correo_pendiente_en<=now() ORDER BY m.aviso_correo_pendiente_en,m.id LIMIT 1 FOR UPDATE OF m SKIP LOCKED`);
      if(!item)return;
      try { await sendCustomerMessageNotice(item); }
      catch(error) {
        await db.query("UPDATE mensajes_cliente SET aviso_correo_pendiente_en=now()+interval '10 minutes' WHERE id=$1",[item.id]);
        console.error('Aviso de mensaje pendiente:',error.code||error.name);
        return;
      }
      await db.query('UPDATE mensajes_cliente SET aviso_correo_pendiente_en=NULL WHERE id=$1',[item.id]);
    });
  } catch(error) {
    console.error('Error en cola de mensajes:',error.code||error.name);
  } finally { busy=false; }
}
