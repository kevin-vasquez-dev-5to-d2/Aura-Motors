import { readFile } from 'node:fs/promises';
import { inspectExistingSchema } from '../server/postgres/schema.js';
import { closeDbPool, withTransaction } from '../server/db.js';

const migration = '31-conversaciones-integradas.sql';

try {
  const info = await inspectExistingSchema();
  const sql = await readFile(new URL('../database/' + migration, import.meta.url), 'utf8');
  const applied = await withTransaction(async db => {
    await db.query("SET LOCAL lock_timeout = '3s'");
    await db.query('SELECT pg_advisory_xact_lock(84721063)');
    if ((await db.query('SELECT 1 FROM aura_migraciones WHERE version=$1', [migration])).rowCount) return false;
    const { rows:[state] } = await db.query(`SELECT to_regclass('public.conversaciones_cliente') AS table_name,
      EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public'
        AND table_name='mensajes_cliente' AND column_name='conversacion_id') AS existing_column`);
    if (state.table_name || state.existing_column) throw new Error('La estructura de conversaciones existe sin la migración registrada.');
    await db.query(sql);
    await db.query('INSERT INTO aura_migraciones(version) VALUES($1)', [migration]);
    return true;
  });
  console.log(info.nombre + ' · ' + (applied ? 'Aplicada: ' : 'Ya aplicada: ') + migration);

  const financing = '32-financiamiento-por-precio.sql';
  const definition = await readFile(new URL('../database/' + financing, import.meta.url), 'utf8');
  const result = await withTransaction(async db => {
    await db.query("SET LOCAL lock_timeout = '3s'");
    await db.query('SELECT pg_advisory_xact_lock(84721063)');
    if ((await db.query('SELECT 1 FROM aura_migraciones WHERE version=$1',[financing])).rowCount) return 'Ya aplicada';
    const {rows:[{existing}]} = await db.query("SELECT pg_get_functiondef(to_regprocedure('public.fn_calcular_financiamiento_por_precio(numeric,numeric,smallint)')) existing");
    if (existing) {
      const normalize = value => value.replace(/\r\n/g,'\n').trim().replace(/;$/,'').trimEnd();
      if (normalize(existing) !== normalize(definition)) throw new Error('La función financiera instalada difiere de la migración 32.');
    } else {
      await db.query(definition);
    }
    await db.query('INSERT INTO aura_migraciones(version) VALUES($1)',[financing]);
    return existing ? 'Registrada la definición existente' : 'Aplicada';
  });
  console.log(info.nombre + ' · ' + result + ': ' + financing);

  const sales = '33-venta-financiamiento.sql';
  const salesSql = await readFile(new URL('../database/' + sales, import.meta.url), 'utf8');
  const salesApplied = await withTransaction(async db => {
    await db.query("SET LOCAL lock_timeout = '3s'");
    await db.query('SELECT pg_advisory_xact_lock(84721063)');
    if ((await db.query('SELECT 1 FROM aura_migraciones WHERE version=$1',[sales])).rowCount) return false;
    if ((await db.query("SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='ventas' AND column_name='financiamiento_id'")).rowCount) {
      throw new Error('La columna de venta financiada existe sin la migración 33 registrada.');
    }
    await db.query(salesSql);
    await db.query('INSERT INTO aura_migraciones(version) VALUES($1)',[sales]);
    return true;
  });
  console.log(info.nombre + ' · ' + (salesApplied ? 'Aplicada' : 'Ya aplicada') + ': ' + sales);

  const link='34-financiamiento-oportunidad.sql';
  const linkSql=await readFile(new URL('../database/'+link,import.meta.url),'utf8');
  const linked=await withTransaction(async db=>{
    await db.query("SET LOCAL lock_timeout = '3s'");
    await db.query('SELECT pg_advisory_xact_lock(84721063)');
    if((await db.query('SELECT 1 FROM aura_migraciones WHERE version=$1',[link])).rowCount)return false;
    const {rows:[state]}=await db.query(`SELECT pg_get_constraintdef(oid) definition
      FROM pg_constraint WHERE conrelid='public.simulaciones_financiamiento'::regclass AND conname='fk_financiamiento_oportunidad'`);
    if(state&&!/^FOREIGN KEY \(oportunidad_id\) REFERENCES (public\.)?oportunidades_comerciales\(id\) ON DELETE SET NULL$/.test(state.definition))
      throw new Error('La relación de financiamiento con oportunidad tiene una definición diferente.');
    await db.query(linkSql);
    await db.query('INSERT INTO aura_migraciones(version) VALUES($1)',[link]);
    return true;
  });
  console.log(info.nombre + ' · ' + (linked ? 'Aplicada' : 'Ya aplicada') + ': ' + link);
  const ateliers='35-ubicaciones-ateliers.sql';
  const atelierSql=await readFile(new URL('../database/'+ateliers,import.meta.url),'utf8');
  const installed=await withTransaction(async db=>{
    await db.query("SET LOCAL lock_timeout = '3s'");
    await db.query('SELECT pg_advisory_xact_lock(84721063)');
    if((await db.query('SELECT 1 FROM aura_migraciones WHERE version=$1',[ateliers])).rowCount)return false;
    await db.query(atelierSql);
    await db.query('INSERT INTO aura_migraciones(version) VALUES($1)',[ateliers]);
    return true;
  });
  console.log(info.nombre + ' · ' + (installed ? 'Aplicada' : 'Ya aplicada') + ': ' + ateliers);
  const studio='36-studio-personalizaciones.sql';
  const studioSql=await readFile(new URL('../database/'+studio, import.meta.url),'utf8');
  const expanded=await withTransaction(async db=>{
    await db.query("SET LOCAL lock_timeout = '3s'");
    await db.query('SELECT pg_advisory_xact_lock(84721063)');
    if((await db.query('SELECT 1 FROM aura_migraciones WHERE version=$1',[studio])).rowCount)return false;
    await db.query(studioSql);
    await db.query('INSERT INTO aura_migraciones(version) VALUES($1)',[studio]);
    return true;
  });
  console.log(info.nombre + ' · ' + (expanded ? 'Aplicada' : 'Ya aplicada') + ': ' + studio);
  const rewards='37-aura-rewards.sql';
  const rewardsSql=await readFile(new URL('../database/'+rewards,import.meta.url),'utf8');
  const rewardsApplied=await withTransaction(async db=>{
    await db.query("SET LOCAL lock_timeout = '3s'");
    await db.query('SELECT pg_advisory_xact_lock(84721063)');
    if((await db.query('SELECT 1 FROM aura_migraciones WHERE version=$1',[rewards])).rowCount)return false;
    await db.query(rewardsSql);
    await db.query('INSERT INTO aura_migraciones(version) VALUES($1)',[rewards]);
    return true;
  });
  console.log(info.nombre+' · '+(rewardsApplied?'Aplicada':'Ya aplicada')+': '+rewards);
  const advisors='38-asignacion-reservas.sql';
  const advisorSql=await readFile(new URL('../database/'+advisors,import.meta.url),'utf8');
  const advisorMigration=await withTransaction(async db=>{
    await db.query("SET LOCAL lock_timeout = '3s'");
    await db.query('SELECT pg_advisory_xact_lock(84721063)');
    if((await db.query('SELECT 1 FROM aura_migraciones WHERE version=$1',[advisors])).rowCount)return false;
    await db.query(advisorSql);
    await db.query('INSERT INTO aura_migraciones(version) VALUES($1)',[advisors]);
    return true;
  });
  console.log(info.nombre+' · '+(advisorMigration?'Aplicada':'Ya aplicada')+': '+advisors);
  for(const migration of ['39-lead-scoring.sql','40-aura-automations.sql','41-aura-experience.sql','42-aura-intelligence.sql','43-reinicio-bloqueo-autenticacion.sql']){
    const definition=await readFile(new URL('../database/'+migration,import.meta.url),'utf8');
    const applied=await withTransaction(async db=>{
      await db.query("SET LOCAL lock_timeout = '3s'");
      await db.query('SELECT pg_advisory_xact_lock(84721063)');
      if((await db.query('SELECT 1 FROM aura_migraciones WHERE version=$1',[migration])).rowCount)return false;
      await db.query(definition);
      await db.query('INSERT INTO aura_migraciones(version) VALUES($1)',[migration]);
      return true;
    });
    console.log(info.nombre+' · '+(applied?'Aplicada':'Ya aplicada')+': '+migration);
  }
} catch (error) {
  console.error('Migración detenida:', error.code || error.message);
  process.exitCode = 1;
} finally {
  await closeDbPool();
}
