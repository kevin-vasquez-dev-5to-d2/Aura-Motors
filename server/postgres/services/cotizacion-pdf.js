import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,writeFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,extname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {fail} from './util.js';

const run=promisify(execFile);
const root=fileURLToPath(new URL('../../../',import.meta.url));
const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
async function executable(){
 const candidates=[process.env.AURA_PDF_BROWSER,process.env['ProgramFiles(x86)']&&join(process.env['ProgramFiles(x86)'],'Microsoft/Edge/Application/msedge.exe'),'/usr/bin/chromium','/usr/bin/google-chrome'].filter(Boolean);
 for(const name of candidates){try{await access(name);return name;}catch{}}
 throw fail(503,'Configure AURA_PDF_BROWSER con la ruta de Edge o Chromium.');
}
async function photo(url){
 if(!/^\/(?:uploads\/vehicles|src\/assets\/images|assets\/images)\/[\w.-]+\.(jpe?g|png|webp)$/i.test(url||''))return '';
 try{const data=await readFile(join(root,url)),type=extname(url).slice(1).replace('jpg','jpeg');return 'data:image/'+type+';base64,'+data.toString('base64');}catch{return '';}
}
export async function pdfCotizacion(c){
 const d=c.datos,v=d.vehiculo,branch=d.sede;
 const money=n=>new Intl.NumberFormat('es-DO',{style:'currency',currency:d.moneda==='RD'?'DOP':d.moneda}).format(n);
 const date=s=>new Intl.DateTimeFormat('es-DO',{dateStyle:'long',timeZone:'America/Santo_Domingo'}).format(new Date(s));
 
const promo = d.promocion;

const exchangeRate = Number(d.cambio);
const originalRd = Number(promo?.precioOriginalRd);
const offerRd = Number(promo?.precioOfertaRd);

const hasPromotion = Boolean(
    promo &&
    Number.isFinite(exchangeRate) &&
    exchangeRate > 0 &&
    Number.isFinite(originalRd) &&
    Number.isFinite(offerRd) &&
    originalRd > offerRd &&
    offerRd > 0
);

const originalPrice = hasPromotion
    ? Math.round(originalRd / exchangeRate * 100) / 100
    : Number(d.precio);

const promotionDiscount = hasPromotion
    ? Math.round(
        (originalPrice - Number(d.precio)) * 100
      ) / 100
    : 0;

const priceRows = hasPromotion
    ? [
        ['Precio original del vehículo', originalPrice],
        [
            `Descuento promocional (${Number(promo.porcentaje)}%)`,
            -promotionDiscount
        ],
        ['Precio promocional del vehículo', d.precio]
    ]
    : [
        ['Precio del vehículo', d.precio]
    ];

const values = [
    ...priceRows,

    ...d.conceptos.map(x => [
        x.tipo + ' · ' + x.concepto,
        x.importe
    ]),

    ['Subtotal', d.subtotal],
    ...(d.rewards?.discountRd ? [['Aura Rewards · '+d.rewards.name,-d.rewards.discountRd]] : []),

    [
        hasPromotion ? 'Descuento adicional' : 'Descuento',
        -d.descuento
    ],

    ['Impuestos adicionales', d.impuestos],
    ['Total cotizado', d.total],
    ['Trade-in reconocido', d.credito],
    ['Separación prevista', d.separacion],
    ['Entrada inicial', d.entrada],
    ['Saldo pendiente', d.saldo],
    ['Monto financiado', d.financiado]
];

const promotionHtml = hasPromotion ? `
    <section style="
        margin-top:14px;
        padding:12px;
        border:1px solid #bbdfc5;
        border-left:4px solid #15803d;
        border-radius:5px;
        background:#f3faf5;
        break-inside:avoid;
        overflow-wrap:anywhere;
    ">

        <strong style="
            color:#15803d;
            font-size:14px;
        ">
            ${esc(promo.nombre)}
        </strong>

        <div style="
            margin-top:6px;
            color:#15803d;
            font-weight:bold;
        ">
            Ahorro promocional:
            ${esc(money(promotionDiscount))}
        </div>

        ${promo.fin && Number.isFinite(Date.parse(promo.fin)) ? `
            <div style="margin-top:5px;font-size:11px;">
                Fin programado de la campaña:
                ${esc(date(promo.fin))}
            </div>
        ` : ''}

        <div style="margin-top:5px;font-size:11px;">
            Precio cotizado válido hasta:
            ${esc(date(c.vence_en))}
        </div>

        ${promo.condiciones ? `
            <div style="
                margin-top:8px;
                font-size:11px;
                line-height:1.5;
            ">
                ${esc(promo.condiciones)}
            </div>
        ` : ''}

    </section>
` : '';

 const logo=(await readFile(join(root,'assets/icons/aura.png'))).toString('base64'),image=await photo(v.imagen);
 const reward=d.rewards;
 const rewardsTerms=reward?.discountRd ? `<p><strong>Aura Rewards</strong> · ${esc(reward.name)}
   ${reward.points?` · ${esc(reward.points)} puntos reservados`:''}
   ${reward.conditions?`<br>${esc(reward.conditions)}`:''}</p>` : '';
 const header=c.emitida_en?'Cotización comercial':'Borrador de cotización';
 const html=`<!doctype html><html lang="es"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><style>@page{size:A4;margin:18mm}body{font:12px Arial;color:#202023}header{display:flex;align-items:center;gap:12px;border-bottom:3px solid #da291c;padding-bottom:12px}h1{margin:0;font-size:24px}h2{font-size:18px}p{line-height:1.5}table{width:100%;border-collapse:collapse}td{padding:5px;border-bottom:1px solid #ddd}td+td{text-align:right}tr{break-inside:avoid}.car{width:160px;height:92px;object-fit:cover;float:right}.notes{white-space:pre-wrap;overflow-wrap:anywhere}footer{margin-top:16px;border-top:1px solid #333;padding-top:8px}</style><header><img width="40" src="data:image/png;base64,${logo}"><div>AURA MOTORS<h1>${header} · COT-${esc(c.numero)}</h1></div></header><p>${c.emitida_en?'Emisión':'Preparación'} · ${date(c.emitida_en||c.creada_en)} &nbsp; | &nbsp; Vigencia hasta ${date(c.vence_en)}</p><p>Cliente · ${esc(d.cliente.nombre)} · ${esc(d.cliente.correo)}<br>Asesor · ${esc(d.asesor)}<br>Sede · ${esc(branch.nombre)} · ${esc(branch.direccion)}</p>${image?`<img class="car" src="${image}" alt="Fotografía del vehículo">`:''}<h2>${esc(v.titulo)}</h2><p>${[v.marca,v.modelo,v.anio,v.km,v.transmision,v.potencia].filter(Boolean).map(esc).join(' · ')}</p><table>${values.map(([k,n])=>`<tr><td>${esc(k)}</td><td>${esc(money(n))}</td></tr>`).join('')}</table>${promotionHtml}${rewardsTerms}<p>Forma de pago · ${esc(d.forma)}${d.meses?`<br>Financiamiento estimado · ${d.meses} meses · ${d.interes}% anual · ${money(d.cuota)} al mes`:''}</p><p class="notes">${esc(d.observaciones)}<br>${esc(d.condiciones)}</p><footer>Cotización comercial. Este documento no constituye una factura fiscal ni un comprobante de pago.<br>${esc(branch.telefono)} · ${esc(branch.correo)}</footer></html>`;
 const browser=await executable(),dir=await mkdtemp(join(tmpdir(),'aura-cot-'));
 try{
  const input=join(dir,'cotizacion.html'),output=join(dir,'cotizacion.pdf');
  await writeFile(input,html);
  await run(browser,['--headless','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-pdf-header-footer','--user-data-dir='+join(dir,'profile'),'--print-to-pdf='+output,pathToFileURL(input).href],{windowsHide:true,timeout:30000});
  return await readFile(output);
 }finally{await rm(dir,{recursive:true,force:true,maxRetries:4,retryDelay:200}).catch(()=>{});}
}
