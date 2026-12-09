import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { isPostgresConfigured, withTransaction, closeDbPool } from '../server/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const JSON_PATH = path.join(__dirname, '..', 'server', 'data', 'aura_db.json');

async function run() {
  if (!isPostgresConfigured()) {
    console.error('[db:import-json] ERROR: PostgreSQL no configurado en .env.');
    process.exit(1);
  }
  if (!fs.existsSync(JSON_PATH)) {
    console.error('[db:import-json] ERROR: No existe server/data/aura_db.json.');
    process.exit(1);
  }

  const raw = JSON.parse(fs.readFileSync(JSON_PATH, 'utf8'));
  const report = { importedVehicles: 0, skippedVehicles: 0, importedClients: 0, skippedClients: 0, errors: [] };

  try {
    await withTransaction(async (client) => {
      const { rows: sedes } = await client.query(`SELECT id_sede, etiqueta_ui FROM sedes_ateliers`);
      const sedeByUi = new Map(sedes.map((s) => [s.etiqueta_ui.toLowerCase(), s.id_sede]));
      const defaultSedeId = sedes[0]?.id_sede || 1;

      const { rows: carrocerias } = await client.query(`SELECT id_tipo, clave_filtro FROM tipos_carroceria`);
      const defaultTipoId = carrocerias[0]?.id_tipo || 1;
      const { rows: trans } = await client.query(`SELECT id_transmision FROM tipos_transmision LIMIT 1`);
      const { rows: trac } = await client.query(`SELECT id_traccion FROM tipos_traccion LIMIT 1`);
      const { rows: comb } = await client.query(`SELECT id_combustible FROM tipos_combustible LIMIT 1`);
      const { rows: cliRole } = await client.query(`SELECT id_rol FROM roles WHERE codigo = 'CLIENTE_VIP' LIMIT 1`);

      for (const v of raw.vehicles || []) {
        try {
          if (!v.sku || !v.brand || !v.model || !v.priceNumeric) {
            report.skippedVehicles++;
            report.errors.push(`Vehículo rechazado por campos faltantes: ${v.id || v.sku}`);
            continue;
          }
          const brandSlug = String(v.brand).toLowerCase().replace(/[^a-z0-9]+/g, '-');
          const modelSlug = String(v.model).toLowerCase().replace(/[^a-z0-9]+/g, '-');
          const mRes = await client.query(
            `INSERT INTO marcas (slug, nombre, etiqueta_filtro, pais_origen)
             VALUES ($1, $2, $2, 'Importado')
             ON CONFLICT (slug) DO UPDATE SET nombre = EXCLUDED.nombre
             RETURNING id_marca`,
            [brandSlug, v.brand]
          );
          const marcaId = mRes.rows[0].id_marca;
          const modRes = await client.query(
            `INSERT INTO modelos (marca_id, slug, nombre, etiqueta_filtro)
             VALUES ($1, $2, $3, $3)
             ON CONFLICT (marca_id, slug) DO UPDATE SET nombre = EXCLUDED.nombre
             RETURNING id_modelo`,
            [marcaId, modelSlug, v.model]
          );
          const modeloId = modRes.rows[0].id_modelo;
          const sedeId = sedeByUi.get(String(v.location || '').toLowerCase()) || defaultSedeId;
          const cond = v.category === 'Nuevo' ? 'Nuevo' : 'Usado';
          const km = cond === 'Nuevo' ? 0 : Math.max(0, Number(v.mileageNumeric) || 0);
          const statusMap = { Disponible: 'DISPONIBLE', Reservado: 'RESERVADO', Vendido: 'VENDIDO', Oculto: 'INACTIVO', 'En Tránsito': 'EN_TRANSITO' };
          const invState = statusMap[v.status] || 'DISPONIBLE';
          const cv = Math.max(50, parseInt(String(v.power || '200').replace(/\D/g, ''), 10) || 200);

          const vIns = await client.query(
            `INSERT INTO vehiculos (sku, vin_chasis, modelo_id, tipo_carroceria_id, sede_id, transmision_id, traccion_id, combustible_id,
              titulo, titulo_corto, anio, condicion, estado_inventario, publicado, precio_rd, kilometraje_km, potencia_cv, insignia_texto, descripcion, es_destacado_home, vistas_totales)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
             ON CONFLICT (sku) DO NOTHING
             RETURNING id_vehiculo`,
            [
              v.sku, v.vin || null, modeloId, defaultTipoId, sedeId,
              trans[0].id_transmision, trac[0].id_traccion, comb[0].id_combustible,
              v.title, `${v.brand} ${v.model}`.slice(0, 99), Number(v.year) || 2024, cond, invState,
              Boolean(v.published), Number(v.priceNumeric), km, cv,
              cond === 'Nuevo' ? 'NUEVO 0 KM' : 'USADO CERTIFIED',
              v.description || v.title, Boolean(v.featured), Number(v.views) || 0
            ]
          );
          if (vIns.rows.length > 0) {
            if (v.image) {
              await client.query(
                `INSERT INTO vehiculo_imagenes (vehiculo_id, url, texto_alternativo, es_principal, orden)
                 VALUES ($1, $2, $3, TRUE, 1)`,
                [vIns.rows[0].id_vehiculo, v.image, v.title]
              );
            }
            report.importedVehicles++;
          } else {
            report.skippedVehicles++;
          }
        } catch (e) {
          report.skippedVehicles++;
          report.errors.push(`Vehículo ${v.sku}: ${e.message}`);
        }
      }

      // Importar clientes CRM legítimos (sin tokens ni contraseñas inseguras)
      for (const c of raw.clients || []) {
        const email = String(c.email || '').trim().toLowerCase();
        if (!email || !c.name) {
          report.skippedClients++;
          continue;
        }
        const exists = await client.query(`SELECT 1 FROM usuarios WHERE LOWER(correo_electronico) = $1`, [email]);
        if (exists.rows.length > 0) {
          report.skippedClients++;
          continue;
        }
        const uIns = await client.query(
          `INSERT INTO usuarios (rol_id, nombre_completo, correo_electronico, telefono_whatsapp, cedula_rnc, password_hash, correo_verificado, contacto_crm, activo)
           VALUES ($1, $2, $3, $4, $5, '__CRM_CLAIM_PENDING__', FALSE, TRUE, FALSE)
           RETURNING id_usuario`,
          [cliRole[0].id_rol, c.name, email, c.phone || '+1 (809) 000-0000', c.documentId || null]
        );
        await client.query(
          `INSERT INTO perfiles_crm (usuario_id, ciudad_sector, segmento, notas_privadas)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (usuario_id) DO NOTHING`,
          [uIns.rows[0].id_usuario, c.city || null, c.segment || 'CRM Importado', c.notes || null]
        );
        report.importedClients++;
      }
    });

    console.log('[db:import-json] Resultado:', JSON.stringify(report, null, 2));
  } finally {
    await closeDbPool();
  }
}

run().catch((err) => {
  console.error('[db:import-json] ERROR:', err.message);
  process.exit(1);
});
