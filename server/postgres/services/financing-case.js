import { one, tx } from '../db.js';
import { audit } from '../repositories/operations.js';
import { fail, id, text } from './util.js';

const statuses=['Simulación Pública','En Evaluación Bancaria','Pre-calificado','Aprobado por Banco','Rechazado'];

export async function updateFinancingCase(actor, key, body) {
  if(body.status&&!statuses.includes(body.status))throw fail(400,'Estado inválido');
  const simulation=id(key);
  await tx(async db=>{
    const row=await one(db,`SELECT f.estado_gestion,f.banco FROM simulaciones_financiamiento f
      WHERE f.id_simulacion=$1 AND ($3::boolean OR (f.asesor_id=$2 AND (f.usuario_id IS NULL OR EXISTS(
        SELECT 1 FROM perfiles_crm p WHERE p.usuario_id=f.usuario_id AND p.asesor_id=$2)))) FOR UPDATE`,
    [simulation,actor.id,actor.roleCode==='ADMIN']);
    if(!row)throw fail(404,'Simulación no encontrada');
    if(await one(db,'SELECT 1 FROM ventas WHERE financiamiento_id=$1',[simulation]))throw fail(409,'El financiamiento ya forma parte de una venta.');
    const status=body.status||row.estado_gestion;
    const bank=body.bankPartner===undefined?row.banco:text(body.bankPartner,120);
    if(status==='Aprobado por Banco'&&!bank?.trim())throw fail(400,'Identifica el banco que aprobó el financiamiento.');
    await db.query('UPDATE simulaciones_financiamiento SET estado_gestion=$2,banco=$3,notas=coalesce($4,notas) WHERE id_simulacion=$1',
      [simulation,status,bank,body.notes===undefined?null:text(body.notes)]);
    await audit(db,actor.id,'simulaciones_financiamiento',simulation,'Expediente bancario actualizado');
  });
}
