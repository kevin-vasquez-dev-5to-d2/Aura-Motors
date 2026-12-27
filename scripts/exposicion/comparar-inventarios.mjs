import { readFile, writeFile } from 'node:fs/promises';

const read = async name => JSON.parse((await readFile(name, 'utf8')).replace(/^\uFEFF/, ''));
const [mode, first, second, output] = process.argv.slice(2);
if (mode === 'local' && first) {
  const { getDbPool, closeDbPool } = await import('../../server/db.js');
  const db = await getDbPool().connect();
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { rows: [row] } = await db.query(await readFile(new URL('inventario-db.sql', import.meta.url), 'utf8'));
    if (row.payload.database !== 'AuraMotorsDB') throw new Error('El perfil vigente no es AuraMotorsDB.');
    await writeFile(first, JSON.stringify(row.payload, null, 2));
  } finally {
    await db.query('ROLLBACK').finally(() => db.release());
    await closeDbPool();
  }
} else if (mode === 'comparar' && first && second && output) {
  const local = await read(first);
  const remote = await read(second);
  const keys = (entries, other) => Object.keys(entries).filter(key => !Object.hasOwn(other, key));
  const describe = db => {
    const objects = {};
    for (const key of Object.keys(db.structures)) {
      const kind = key.split(':')[0];
      objects[kind] = (objects[kind] || 0) + 1;
    }
    const total = i => Object.values(db.counts).reduce((sum, counters) => sum + Number(counters[i]), 0);
    const behind = Object.entries(db.sequences || {}).filter(([, s]) =>
      s.max !== null && (s.last < s.max || (s.last === s.max && !s.called))
    ).map(([name]) => name);
    return { database:db.database, version:db.version, bytes:db.bytes, objects, rows:total(0), binaryBytes:total(1),
      migrations:db.migrations.length, sequencesBehind:behind, extensions:db.extensions, roles:db.roles, privileges:db.privileges };
  };
  const result = {
    local:describe(local),
    remote:describe(remote),
    absentRemote:keys(local.structures,remote.structures),
    additionalRemote:keys(remote.structures,local.structures),
    differentDefinitions:Object.keys(local.structures).filter(key => Object.hasOwn(remote.structures,key)
      && JSON.stringify(local.structures[key]) !== JSON.stringify(remote.structures[key])),
    differentCounts:Object.keys(local.counts).filter(key => JSON.stringify(local.counts[key]) !== JSON.stringify(remote.counts[key]))
      .map(key => ({ table:key, local:local.counts[key], remote:remote.counts[key] ?? null })),
    missingMigrations:local.migrations.filter(key => !remote.migrations.includes(key))
  };
  await writeFile(output, JSON.stringify(result,null,2));
  const { local: a, remote: b, absentRemote, additionalRemote, differentDefinitions, differentCounts, missingMigrations } = result;
  console.log(JSON.stringify({ local:a, remote:b, absentRemote:absentRemote.length, additionalRemote:additionalRemote.length,
    differentDefinitions, differentCounts, missingMigrations },null,2));
} else {
  throw new Error('Uso: local RUTA_JSON o comparar LOCAL_JSON REMOTO_JSON SALIDA_JSON');
}
