/**
 * AURA MOTORS — SERVICIO SEGURO DE CARGA DE IMÁGENES Y ARCHIVOS PRIVADOS (Corrección 3.6)
 * Valida firma binaria (magic bytes), decodificación Base64, límite 10 MiB y nombres UUID controlados.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.join(__dirname, '..', '..');

export const DATA_ROOT = path.resolve(process.env.AURA_DATA_DIR || ROOT_DIR);
export const PUBLIC_UPLOADS_DIR = path.join(DATA_ROOT, 'uploads', 'vehicles');
export const PRIVATE_UPLOADS_DIR = path.join(DATA_ROOT, 'private_uploads');
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MiB decodificado

function detectBinaryImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

/**
 * Valida y guarda una imagen Base64 comprobando firma real (no confía en extensión ni prefijo MIME).
 */
export async function saveValidatedBase64Image({
  dataUrl,
  scope = 'public',
  subFolder = '',
  prefix = 'img',
  maxBytes = MAX_IMAGE_BYTES
}) {
  if (!dataUrl || typeof dataUrl !== 'string') {
    const err = new Error('Archivo de imagen inválido o ausente.');
    err.statusCode = 400;
    throw err;
  }

  const match = dataUrl.match(/^data:(image\/(jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    const err = new Error('Formato no permitido. Solo se aceptan imágenes reales JPG, PNG o WebP.');
    err.statusCode = 400;
    throw err;
  }

  const cleanB64 = match[3].replace(/\s+/g, '');
  const buffer = Buffer.from(cleanB64, 'base64');
  if (!buffer.length) {
    const err = new Error('La imagen enviada está vacía o corrupta.');
    err.statusCode = 400;
    throw err;
  }
  if (buffer.length > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    const err = new Error(`La imagen supera el límite máximo permitido de ${maxMb} MB.`);
    err.statusCode = 413;
    throw err;
  }

  const detected = detectBinaryImageType(buffer);
  if (!detected) {
    const err = new Error('La firma binaria del archivo no corresponde a una imagen válida JPG, PNG o WebP.');
    err.statusCode = 400;
    throw err;
  }

  const safeFolder = String(subFolder || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const baseDir = scope === 'private'
    ? path.join(PRIVATE_UPLOADS_DIR, safeFolder || 'misc')
    : PUBLIC_UPLOADS_DIR;

  fs.mkdirSync(baseDir, { recursive: true });
  const fileName = `${prefix}_${crypto.randomUUID()}.${detected.ext}`;
  const fullPath = path.join(baseDir, fileName);

  await fs.promises.writeFile(fullPath, buffer);

  return {
    fileName,
    fullPath,
    mimeType: detected.mime,
    sizeBytes: buffer.length,
    publicUrl: scope === 'public' ? `/uploads/vehicles/${fileName}` : null,
    privateRelPath: scope === 'private' ? `${safeFolder || 'misc'}/${fileName}` : null
  };
}

export function resolveSafePrivateFilePath(privateRelPath) {
  const normalized = path.normalize(String(privateRelPath || '')).replace(/^([/\\])+/, '');
  if (!normalized || normalized.includes('..')) return null;
  const full = path.join(PRIVATE_UPLOADS_DIR, normalized);
  if (!full.startsWith(PRIVATE_UPLOADS_DIR + path.sep)) return null;
  return full;
}

export async function removePublicVehicleFileIfOrphan(urlPath, remainingRefsCount) {
  if (remainingRefsCount > 0) return;
  if (!urlPath || !String(urlPath).startsWith('/uploads/vehicles/')) return;
  const fileName = path.basename(urlPath);
  if (!fileName || fileName.includes('..')) return;
  const full = path.join(PUBLIC_UPLOADS_DIR, fileName);
  if (full.startsWith(PUBLIC_UPLOADS_DIR + path.sep) && fs.existsSync(full)) {
    await fs.promises.unlink(full).catch(() => {});
  }
}
