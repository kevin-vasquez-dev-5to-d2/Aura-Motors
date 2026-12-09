import { inspectExistingSchema } from '../server/postgres/schema.js';
import { pool } from '../server/postgres/db.js';
import { closeDbPool } from '../server/db.js';
import { vehicles } from '../server/postgres/repositories/catalog.js';

try {
  console.log(await inspectExistingSchema({ current: true }));
  const db = await pool.connect();
  try {
    await db.query('BEGIN READ ONLY');
    const catalog = await vehicles(db, { publicOnly: true });
    await db.query('SELECT clave FROM ajustes_portal LIMIT 1');
    console.log(catalog.length + ' vehículos publicados consultados.');
  } finally {
    await db.query('ROLLBACK').finally(() => db.release());
  }
} catch (error) {
  console.error('Comprobación fallida:', error.code || error.message);
  process.exitCode = 1;
} finally {
  await closeDbPool();
}
