import { getDbPool } from '../db.js';

export async function inspectExistingSchema({ current = false } = {}) {
  const pool = getDbPool();
  if (!pool) throw new Error('Falta la configuración de PostgreSQL.');
  const db = await pool.connect();
  try {
    await db.query('BEGIN READ ONLY');
    const { rows: [identity] } = await db.query(
      "SELECT current_database() AS nombre, current_setting('server_version') AS version"
    );
    const expected = process.env.AURA_DB_EXPECTED_NAME?.trim() || 'AuraMotorsDB';
    if (identity.nombre !== expected) throw new Error('La base PostgreSQL no coincide con AURA_DB_EXPECTED_NAME.');
    const { rows: migrations } = await db.query('SELECT version FROM aura_migraciones ORDER BY version');
    const applied = new Set(migrations.map(({ version }) => version.split('-')[0]));
    for (let number = 2; number <= (current ? 42 : 30); number++) {
      const prefix = String(number).padStart(2, '0');
      if (!applied.has(prefix)) throw new Error('Falta la migración histórica ' + prefix + '.');
    }
    if (current) {
      const {rows:[ready]}=await db.query(`SELECT
        to_regprocedure('public.fn_calcular_financiamiento_por_precio(numeric,numeric,smallint)') IS NOT NULL
        AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='ventas' AND column_name='financiamiento_id')
        AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='simulaciones_financiamiento' AND column_name='oportunidad_id') AS ok`);
      if (!ready.ok) throw new Error('El esquema comercial no coincide con las migraciones 32 a 34.');
      const {rows:[ateliers]}=await db.query(`SELECT count(*)::int columnas FROM information_schema.columns
        WHERE table_schema='public' AND table_name='sedes_ateliers'
          AND column_name IN ('latitud','longitud','municipio','sector','google_place_id','foto_url')`);
      if(ateliers.columnas!==6)throw new Error('El esquema de ateliers no coincide con la migración 35.');
      const {rows:[rewards]}=await db.query(`SELECT to_regclass('public.rewards_ledger') IS NOT NULL
        AND to_regclass('public.rewards_balances') IS NOT NULL AND to_regclass('public.rewards_redemptions') IS NOT NULL AS ready`);
      if(!rewards.ready)throw new Error('El esquema de Aura Rewards no coincide con la migración 37.');
      const {rows:[assignment]}=await db.query(`SELECT to_regclass('public.historial_asignacion_reservas') IS NOT NULL
        AND to_regclass('public.asesores_contacto_comercial') IS NOT NULL
        AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public'
          AND table_name='notificaciones' AND column_name='destinatario_id') AS ready`);
      if(!assignment.ready)throw new Error('El esquema de asignación de reservas no coincide con la migración 38.');
      const {rows:[commercial]}=await db.query(`SELECT to_regclass('public.lead_scoring_eventos') IS NOT NULL
        AND to_regclass('public.aura_automatizaciones') IS NOT NULL AND to_regclass('public.aura_encuestas_operaciones') IS NOT NULL
        AND to_regclass('public.aura_demanda_eventos') IS NOT NULL AS ready`);
      if(!commercial.ready)throw new Error('El esquema de ampliación comercial no coincide con las migraciones 39 a 42.');
    }
    const { rows: [catalog] } = await db.query(`SELECT
      (SELECT count(*)::int FROM pg_tables WHERE schemaname='public') AS tablas,
      (SELECT count(*)::int FROM pg_views WHERE schemaname='public') AS vistas,
      (SELECT count(*)::int FROM usuarios) AS usuarios,
      (SELECT count(*)::int FROM vehiculos) AS vehiculos,
      (SELECT count(*)::int FROM ventas) AS ventas,
      (SELECT count(*)::int FROM reservas_citas) AS reservas_y_citas,
      (SELECT count(*)::int FROM favoritos_cliente) AS favoritos,
      (SELECT count(*)::int FROM solicitudes_contacto) AS consultas`);
    return { ...identity, ...catalog, migraciones: migrations.length };
  } finally {
    await db.query('ROLLBACK').finally(() => db.release());
  }
}
