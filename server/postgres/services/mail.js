import nodemailer from 'nodemailer';
import {lookup} from 'node:dns/promises';
import {fail} from './util.js';

export function mailReady() {
  if (!process.env.SMTP_HOST || !process.env.MAIL_FROM) {
    throw fail(503,'El envío de correo no está configurado. Contacte al administrador.');
  }
}

function transport(address) {
  mailReady();
  return nodemailer.createTransport({
    host: address || process.env.SMTP_HOST,
    ...(address ? {tls:{servername:process.env.SMTP_HOST}} : {}),
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? {user:process.env.SMTP_USER, pass:process.env.SMTP_PASSWORD} : undefined,
    disableFileAccess:true, disableUrlAccess:true,
    connectionTimeout:10000, greetingTimeout:10000, socketTimeout:20000
  });
}

async function usingTransport(action) {
  try { return await action(transport()); }
  catch (error) {
    if (error.code!=='EDNS') throw error;
    const {address}=await lookup(process.env.SMTP_HOST,{order:'ipv4first'});
    return action(transport(address));
  }
}

const send = message => usingTransport(client=>client.sendMail(message));
export const verifySmtp = () => usingTransport(client=>client.verify());

const appUrl = path => new URL(path, process.env.APP_URL || 'http://localhost:3000');
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const emailText = value => escapeHtml(value).replace(/\r\n?|\n/g, '<br>');

function brandedMail(envelope, {section, title, paragraphs, facts = [], quote, action, note}) {
  const text = [
    'AURA MOTORS', title, '', ...paragraphs.flatMap(paragraph => [paragraph, '']),
    ...facts.map(([label, value]) => label + ': ' + value),
    ...(quote ? ['', quote] : []),
    ...(action ? ['', action.label + ':', String(action.url)] : []),
    ...(note ? ['', note] : []), '', 'Equipo de Aura Motors'
  ].join('\n');
  const html = `<!doctype html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#efeee9;font-family:Arial,Helvetica,sans-serif;color:#212227;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#efeee9;">
<tr><td align="center" style="padding:24px 12px;">
  <!--[if mso]><table role="presentation" width="600" align="center"><tr><td><![endif]-->
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;border:1px solid #d3d1cc;background:#fffefa;">
    <tr><td style="background:#121316;border-top:4px solid #da291c;padding:21px 28px;color:#ffffff;">
      <span style="font-size:15px;font-weight:bold;letter-spacing:3px;">AURA MOTORS</span>
    </td></tr>
    <tr><td style="padding:28px;">
      <p style="margin:0 0 9px;color:#9b261e;font-size:11px;font-weight:bold;letter-spacing:1.7px;text-transform:uppercase;">${escapeHtml(section)}</p>
      <h1 style="margin:0 0 20px;font-size:29px;line-height:1.12;color:#121316;">${escapeHtml(title)}</h1>
      ${paragraphs.map(paragraph => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;">${emailText(paragraph)}</p>`).join('')}
      ${facts.length ? `<table width="100%" cellspacing="0" cellpadding="0" style="margin:4px 0 18px;background:#f3f2ef;border:1px solid #d3d1cc;">${
        facts.map(([label, value]) => `<tr><th scope="row" align="left" style="padding:10px 12px;font-size:13px;color:#55565c;">${escapeHtml(label)}</th><td style="padding:10px 12px;font-size:14px;overflow-wrap:anywhere;">${emailText(value)}</td></tr>`).join('')
      }</table>` : ''}
      ${quote ? `<p style="margin:0 0 18px;padding:12px 14px;border-left:3px solid #da291c;background:#f3f2ef;font-size:14px;line-height:1.6;overflow-wrap:anywhere;">${emailText(quote)}</p>` : ''}
      ${action ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:6px 0 16px;"><tr><td bgcolor="#a7231b" style="border-radius:4px;"><a href="${escapeHtml(action.url)}" style="display:inline-block;padding:14px 20px;border:1px solid #a7231b;border-radius:4px;color:#ffffff;font-size:14px;font-weight:bold;text-decoration:none;">${escapeHtml(action.label)}</a></td></tr></table>` : ''}
      ${note ? `<p style="margin:0;color:#50535a;font-size:13px;line-height:1.55;">${emailText(note)}</p>` : ''}
    </td></tr>
    <tr><td style="padding:17px 28px;background:#f3f2ef;border-top:1px solid #d3d1cc;color:#50535a;font-size:12px;line-height:1.5;">Equipo de Aura Motors · República Dominicana</td></tr>
  </table>
  <!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`;
  return send({from:process.env.MAIL_FROM,...envelope,text,html});
}

export async function sendLink(to,kind,token) {
  const verify = kind === 'verify';
  const url = appUrl(verify ? '/verificar.html' : '/restablecer.html');
  url.hash = token;
  await brandedMail({to, subject:verify ? 'Verifica tu cuenta Aura Motors' : 'Recupera tu contraseña Aura Motors'}, {
    section: 'Mi Aura · Seguridad',
    title: verify ? 'Verifica tu cuenta' : 'Restablece tu contraseña',
    paragraphs: [verify ? 'Confirma tu correo electrónico para activar tu cuenta y acceder a Mi Aura.'
      : 'Recibimos una solicitud para restablecer la contraseña de tu cuenta Aura Motors. Abre el enlace para elegir una nueva contraseña.'],
    action: {url, label:verify ? 'Verificar mi correo' : 'Restablecer contraseña'},
    note: 'Si no solicitaste esta acción, puedes ignorar este mensaje.'
  });
}

export async function sendStockAlert(alert) {
  const reminder = alert.origen_comercial?.startsWith('recordatorio:');
  const title = reminder ? 'Recordatorio de tu operación' : 'Aviso de inventario';
  await brandedMail({
    to:alert.correo_electronico,
    messageId:`<alerta-${alert.id}@auramotors.do>`,
    subject:`Aura Motors | ${title}`
  }, {
    section:'Mi Aura',
    title,
    paragraphs:[alert.mensaje],
    action:{url:appUrl('/mi-aura.html?tab=favoritos'),label:'Abrir Mi Aura'},
    note:'Puedes consultar los detalles y gestionar tus preferencias de correo en Mi Aura.'
  });
}

export async function sendInquiry(inquiry) {
  const code = inquiry.codigo_seguimiento;
  await brandedMail({
    to:'auramotors.notificaciones@gmail.com',
    messageId:`<consulta-${inquiry.id_solicitud}@auramotors.do>`,
    subject:`Aura Motors | Nueva consulta ${code}`
  }, {
    section:'Atención al cliente · Uso interno',
    title:'Nueva consulta comercial',
    paragraphs:['Se registró una solicitud en el portal del concesionario. Revise la consulta y registre el seguimiento en el panel.'],
    facts:[['Código de seguimiento',code],['Vehículo de interés',inquiry.vehiculo || 'Sin especificar']],
    quote:inquiry.comentarios || 'Sin mensaje adicional.',
    action:{url:appUrl('/admin.html'),label:'Abrir administración'},
    note:'Utilice la información del cliente únicamente para atender esta solicitud.'
  });
}

export async function sendQuotation(to,numero,pdf) {
  await brandedMail({
    to,subject:'Aura Motors | Cotización COT-'+numero,
    attachments:[{filename:'Cotizacion-'+numero+'.pdf',content:pdf,contentType:'application/pdf'}]
  }, {
    section:'Equipo comercial',
    title:'Tu cotización de Aura Motors',
    paragraphs:['Adjuntamos la cotización comercial solicitada. En Mi Aura puedes revisar sus condiciones y registrar tu respuesta.'],
    facts:[['Cotización','COT-'+numero]],
    action:{url:appUrl('/mi-aura.html?tab=cotizaciones'),label:'Consultar cotizaciones'}
  });
}

export async function sendCustomerMessageNotice(message) {
  await brandedMail({
    to:'auramotors.notificaciones@gmail.com',
    messageId:'<mensaje-'+message.id+'@auramotors.do>',
    subject:'Aura Motors | Nuevo mensaje de Mi Aura'
  }, {
    section:'Atención al cliente · Uso interno',
    title:'Nuevo mensaje en Mi Aura',
    paragraphs:['Un cliente escribió al equipo comercial desde Mi Aura. Accede al panel para leer el mensaje y registrar tu respuesta.'],
    facts:[['Referencia del mensaje',message.id]],
    action:{url:appUrl('/empleado.html'),label:'Abrir Employee Workspace'},
    note:'El contenido del mensaje se consulta desde el panel con una sesión autorizada.'
  });
}
