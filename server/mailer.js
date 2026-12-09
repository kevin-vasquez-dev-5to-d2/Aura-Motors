import nodemailer from 'nodemailer';

let cachedTransporter = null;

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getSmtpPassword() {
  return process.env.SMTP_PASSWORD || process.env.SMTP_PASS || '';
}

function getMailFrom() {
  return (process.env.MAIL_FROM || process.env.SMTP_FROM || process.env.SMTP_USER || '').trim();
}

export function isSmtpConfigured() {
  return Boolean(
    process.env.SMTP_HOST &&
    process.env.SMTP_HOST.trim() &&
    process.env.SMTP_USER &&
    process.env.SMTP_USER.trim() &&
    getSmtpPassword().trim()
  );
}

function getTransporter() {
  if (!isSmtpConfigured()) return null;
  if (cachedTransporter) return cachedTransporter;

  const port = Number(process.env.SMTP_PORT) || 587;
  const secure = String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || port === 465;

  cachedTransporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST.trim(),
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER.trim(),
      pass: getSmtpPassword()
    }
  });
  return cachedTransporter;
}

export async function sendPasswordResetEmail({ to, name, resetUrl, token, expiresMinutes = 30 }) {
  const transporter = getTransporter();
  if (!transporter) {
    return { sent: false, configured: false };
  }

  const from = getMailFrom();
  const safeName = escHtml(name || 'Usuario');
  const safeUrl = escHtml(resetUrl);
  const safeToken = escHtml(token);

  const text = [
    `Hola ${name || 'Usuario'},`,
    '',
    'Recibimos una solicitud para restablecer tu contraseña en Aura Motors Dominicana.',
    '',
    `Abre este enlace para establecer una nueva contraseña (válido por ${expiresMinutes} minutos):`,
    resetUrl,
    '',
    'O ingresa manualmente este código de recuperación en el apartado de Restablecer Contraseña:',
    token,
    '',
    'Si no realizaste esta solicitud, puedes ignorar este mensaje de forma segura.',
    '',
    '— Aura Motors Dominicana'
  ].join('\n');

  const html = `
    <div style="font-family: Inter, Arial, sans-serif; background:#0B0B0D; color:#FBFBFD; padding:32px; border-radius:12px; max-width:560px; margin:0 auto; border:1px solid #27272D;">
      <div style="font-size:11px; letter-spacing:0.2em; text-transform:uppercase; color:#DA291C; font-weight:700;">AURA MOTORS DOMINICANA</div>
      <h1 style="font-size:22px; margin:10px 0 8px; color:#FFFFFF;">Restablecer Contraseña</h1>
      <p style="font-size:14px; color:#D1D1D6; line-height:1.6;">
        Hola <strong>${safeName}</strong>, recibimos una solicitud para restablecer la contraseña de tu cuenta.
      </p>
      <div style="margin:24px 0;">
        <a href="${safeUrl}" style="display:inline-block; background:#DA291C; color:#FFFFFF; text-decoration:none; padding:12px 24px; border-radius:8px; font-weight:700; font-size:13px; letter-spacing:0.08em; text-transform:uppercase;">
          Restablecer Contraseña
        </a>
      </div>
      <p style="font-size:12px; color:#9E9EA7; line-height:1.6;">
        También puedes copiar y pegar este código de recuperación en el apartado de Restablecer Contraseña:
      </p>
      <div style="background:#151519; border:1px solid #27272D; border-radius:8px; padding:12px 14px; font-family:monospace; font-size:13px; color:#FFC000; word-break:break-all;">
        ${safeToken}
      </div>
      <p style="font-size:11px; color:#7A7A85; margin-top:20px; line-height:1.5;">
        Este enlace y código expiran en ${expiresMinutes} minutos y solo pueden utilizarse una vez.
      </p>
    </div>
  `;

  try {
    await transporter.sendMail({
      from,
      to,
      subject: 'Restablecer contraseña — Aura Motors Dominicana',
      text,
      html
    });
    return { sent: true, configured: true };
  } catch (err) {
    console.warn('No se pudo enviar correo SMTP de restablecimiento:', err.message);
    return { sent: false, configured: true, error: err.message };
  }
}

export async function sendVerificationEmail({ to, name, verifyUrl, token, expiresHours = 24 }) {
  const transporter = getTransporter();
  if (!transporter) {
    return { sent: false, configured: false };
  }

  const from = getMailFrom();
  const safeName = escHtml(name || 'Cliente');
  const safeUrl = escHtml(verifyUrl);
  const safeToken = escHtml(token);

  const text = [
    `Hola ${name || 'Cliente'},`,
    '',
    'Confirma tu correo electrónico para activar completamente tu cuenta en Aura Motors Dominicana:',
    verifyUrl,
    '',
    `Código de verificación (vigente por ${expiresHours} horas): ${token}`,
    '',
    '— Aura Motors Dominicana'
  ].join('\n');

  const html = `
    <div style="font-family: Inter, Arial, sans-serif; background:#0B0B0D; color:#FBFBFD; padding:32px; border-radius:12px; max-width:560px; margin:0 auto; border:1px solid #27272D;">
      <div style="font-size:11px; letter-spacing:0.2em; text-transform:uppercase; color:#DA291C; font-weight:700;">AURA MOTORS DOMINICANA</div>
      <h1 style="font-size:22px; margin:10px 0 8px; color:#FFFFFF;">Verifica tu Correo Electrónico</h1>
      <p style="font-size:14px; color:#D1D1D6; line-height:1.6;">
        Hola <strong>${safeName}</strong>, confirma la titularidad de tu correo para habilitar tu portal Mi Aura.
      </p>
      <div style="margin:24px 0;">
        <a href="${safeUrl}" style="display:inline-block; background:#DA291C; color:#FFFFFF; text-decoration:none; padding:12px 24px; border-radius:8px; font-weight:700; font-size:13px; letter-spacing:0.08em; text-transform:uppercase;">
          Verificar Correo
        </a>
      </div>
      <div style="background:#151519; border:1px solid #27272D; border-radius:8px; padding:12px 14px; font-family:monospace; font-size:13px; color:#FFC000; word-break:break-all;">
        ${safeToken}
      </div>
      <p style="font-size:11px; color:#7A7A85; margin-top:20px;">Vigencia del enlace: ${expiresHours} horas. Uso único.</p>
    </div>
  `;

  try {
    await transporter.sendMail({
      from,
      to,
      subject: 'Verifica tu cuenta — Aura Motors Dominicana',
      text,
      html
    });
    return { sent: true, configured: true };
  } catch (err) {
    console.warn('No se pudo enviar correo SMTP de verificación:', err.message);
    return { sent: false, configured: true, error: err.message };
  }
}
