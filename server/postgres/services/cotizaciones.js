import {amount,fail} from './util.js';

export const quoteStatusSql=alias=>`CASE WHEN ${alias}.estado IN ('Emitida','Enviada') AND ${alias}.vence_en<=now()
  THEN 'Vencida' ELSE ${alias}.estado END `;

export function calcular(b, precio, credito, interes, impuesto, fidelizacion=0) {
  const centavos = n => Math.round(amount(n ?? 0)*100);
  const cent = n => Math.round(n*100)/100;
  const lineas=(b.lineas ?? []);
  if(!Array.isArray(lineas)||lineas.length>30) throw fail(400,'Máximo 30 conceptos');
  const conceptos=lineas.map(x=>{
    if(!x||!['Accesorio','Servicio','Gasto administrativo'].includes(x.tipo)||typeof x.concepto!=='string'||!x.concepto.trim()||x.concepto.length>120) throw fail(400,'Concepto comercial inválido');
    return {tipo:x.tipo,concepto:x.concepto.trim(),importe:amount(x.importe)};
  });
  const subtotal=centavos(precio)+conceptos.reduce((s,x)=>s+centavos(x.importe),0);
  const descuento=centavos(b.descuento);
  const rewardsDiscount=centavos(fidelizacion);
  if(descuento+rewardsDiscount>subtotal) throw fail(400,'Descuento superior al subtotal');
  const neto=subtotal-descuento-rewardsDiscount;
  const impuestos=Math.round(neto*impuesto/100);
  const total=neto+impuestos;
  const saldo=total-centavos(credito)-centavos(b.entrada)-centavos(b.separacion);
  if(saldo<0) throw fail(400,'Las aportaciones superan el total');
  const meses=Number(b.meses||0);
  if(!Number.isInteger(meses)||meses<0||meses>120)throw fail(400,'Plazo inválido');
  const r=interes/1200;
  return {precio,conceptos,subtotal:subtotal/100,descuento:descuento/100,impuestoPct:impuesto,impuestos:impuestos/100,total:total/100,credito,entrada:centavos(b.entrada)/100,separacion:centavos(b.separacion)/100,saldo:saldo/100,financiado:meses?saldo/100:0,meses,interes,cuota:meses?cent(r?(saldo/100)*r/(1-(1+r)**(-meses)):saldo/100/meses):0};
}
