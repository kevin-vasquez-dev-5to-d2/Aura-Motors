import { getDbPool, query, withTransaction as tx } from '../db.js';

export const pool = getDbPool();
export { query, tx };
export async function one(db, sql, params = []) {
  return (await db.query(sql, params)).rows[0] ?? null;
}
