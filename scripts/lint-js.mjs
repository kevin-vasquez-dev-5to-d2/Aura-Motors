import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, '..');

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(js|mjs)$/i.test(entry.name)) out.push(full);
  }
  return out;
}

const files = [
  path.join(ROOT, 'server.js'),
  ...walk(path.join(ROOT, 'server')),
  ...walk(path.join(ROOT, 'scripts')),
  ...walk(path.join(ROOT, 'js')),
  ...walk(path.join(ROOT, 'tests'))
];

let failed = 0;
for (const file of files) {
  const res = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (res.status !== 0) {
    console.error(`[lint] Syntax error in ${path.relative(ROOT, file)}:\n${res.stderr}`);
    failed++;
  }
}

if (failed > 0) {
  console.error(`[lint] ${failed} archivo(s) con error de sintaxis.`);
  process.exit(1);
}
console.log(`[lint] Verificados ${files.length} archivos JS/MJS sin errores de sintaxis.`);
