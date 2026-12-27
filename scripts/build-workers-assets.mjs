import { execFileSync } from 'node:child_process';
import { copyFile, lstat, mkdir, realpath, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = await realpath(fileURLToPath(new URL('..', import.meta.url)));
const output = path.join(root, '.worker-assets');
const tracked = execFileSync('git', ['-c', `safe.directory=${root.replaceAll(path.sep, '/')}`, 'ls-files', '-z', '--',
  'index.html', 'admin.html', 'empleado.html', 'mi-aura.html', 'recuperar.html', 'verificar.html',
  'assets', 'css', 'js', 'pages', 'src/assets', 'public/assets'
], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
if (!tracked.includes('css/utilidades.css')) tracked.push('css/utilidades.css');

const publicType = /\.(?:html|css|js|mjs|png|jpe?g|webp|avif|svg|ico|woff2?|mp4|webm|ogg|mp3)$/i;
const files = tracked
  .filter(file => publicType.test(file) && !file.split('/').some(part => part.startsWith('.') || part === 'aistudio'))
  .map(file => [file, file]);

const leaflet = 'node_modules/leaflet/dist';
for (const file of ['leaflet.css', 'leaflet.js', 'leaflet.js.map',
  ...(await readdir(path.join(root, leaflet, 'images'))).filter(file => file.endsWith('.png')).map(file => `images/${file}`)]) {
  files.push([`${leaflet}/${file}`, `assets/vendor/leaflet/${file}`]);
}

files.push(['docs/aura_motors_base_de_datos_3fn.md', 'descargar-base-datos']);

if (!files.some(([, destination]) => destination === 'index.html')) {
  throw new Error('La distribución debe generarse desde el repositorio Git de Aura Motors.');
}

if (files.length > 20_000) throw new Error('La distribución excede el límite de archivos de Workers Free.');

let largest = { name: '', size: 0 };
for (const [source] of files) {
  const absolute = path.join(root, source);
  if (await realpath(absolute) !== absolute) throw new Error(`Recurso enlazado fuera de la distribución: ${source}`);
  const info = await stat(absolute);
  if (!info.isFile() || info.size > 25 * 1024 * 1024) {
    throw new Error(`Recurso inválido o superior a 25 MiB: ${source}`);
  }
  if (info.size > largest.size) largest = { name: source, size: info.size };
}

const previous = await lstat(output).catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return null;
});
if (previous) {
  if (!previous.isDirectory() || previous.isSymbolicLink() || await realpath(output) !== output) {
    throw new Error('La salida debe ser el directorio generado .worker-assets dentro del proyecto.');
  }
  await rm(output, { recursive: true });
}

for (const [source, destination] of files) {
  const target = path.join(output, destination);
  await mkdir(path.dirname(target), { recursive: true });
  await copyFile(path.join(root, source), target);
}

await writeFile(path.join(output, '_headers'), `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: strict-origin-when-cross-origin
/descargar-base-datos
  Content-Type: text/markdown; charset=utf-8
  Content-Disposition: attachment; filename="aura_motors_base_de_datos_3fn.md"
`);

console.log(`Workers: ${files.length} recursos. Mayor archivo: ${largest.name} (${largest.size} bytes).`);
