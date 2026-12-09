/**
 * AURA MOTORS — REPOSITORIO DE CATÁLOGO Y MULTIMEDIA
 * Centraliza lecturas de vehículos públicos, historial de precios y multimedia.
 * Soporta consulta en PostgreSQL (`vw_catalogo_vehiculos_completo`) cuando está activo
 * y respalda operaciones atómicas sobre el store consistente.
 */
import { query, isPostgresConfigured } from '../db.js';
import { loadDb, saveDb, generateId } from '../store.js';

const RECENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function isRecentVehicle(createdAt) {
  if (!createdAt) return false;
  const ts = Date.parse(createdAt);
  return Number.isFinite(ts) && (Date.now() - ts) <= RECENT_WINDOW_MS;
}

export async function listPublicVehicles({ category = '', search = '', brand = '' } = {}) {
  const db = loadDb();

  if (isPostgresConfigured()) {
    try {
      const { rows } = await query(
        `SELECT v.id_vehiculo, v.sku, v.titulo, v.marca, v.modelo, v.anio,
                v.precio_rd, v.kilometraje_km AS kilometraje, v.condicion AS categoria,
                v.tipo_carroceria AS carroceria, v.sede,
                v.estado_inventario AS estado_operativo, v.publicado, v.es_destacado_home AS destacado,
                (v.peritaje_estado = 'APROBADO') AS peritaje_certificado,
                v.puntos_aprobados AS puntuacion_peritaje, v.vistas_totales AS vistas,
                v.imagen_principal_url AS imagen_principal, v.descripcion, vh.created_at
         FROM vw_catalogo_vehiculos_completo v
         JOIN vehiculos vh ON vh.id_vehiculo = v.id_vehiculo
         WHERE v.publicado = TRUE AND v.estado_inventario NOT IN ('VENDIDO', 'INACTIVO', 'EN_TRANSITO')
         ORDER BY vh.created_at DESC, v.es_destacado_home DESC, v.anio DESC`
      );
      if (rows && rows.length > 0) {
        return rows
          .filter((r) => {
            if (category === 'nuevo') return String(r.categoria).toLowerCase() === 'nuevo';
            if (category === 'usado') return String(r.categoria).toLowerCase() === 'usado';
            if (brand && String(r.marca).toLowerCase() !== brand.toLowerCase()) return false;
            return true;
          })
          .map((r) => {
            const createdAt = r.created_at ? new Date(r.created_at).toISOString() : null;
            return {
              id: String(r.id_vehiculo),
              sku: r.sku,
              title: r.titulo,
              brand: r.marca,
              model: r.modelo,
              year: Number(r.anio),
              priceNumeric: Number(r.precio_rd),
              mileageNumeric: Number(r.kilometraje || 0),
              mileageText: `${Number(r.kilometraje || 0).toLocaleString('en-US')} km`,
              category: r.categoria,
              bodyType: r.carroceria,
              location: r.sede,
              status: r.estado_operativo,
              published: Boolean(r.publicado),
              featured: Boolean(r.destacado),
              inspectionCertified: Boolean(r.peritaje_certificado),
              inspectionScore: r.puntuacion_peritaje ? Number(r.puntuacion_peritaje) : null,
              views: Number(r.vistas || 0),
              image: r.imagen_principal,
              description: r.descripcion || '',
              createdAt,
              isRecent: isRecentVehicle(createdAt)
            };
          });
      }
    } catch {
      // Si la instancia PG aún no tiene migradas las vistas, continúa con store local consistente
    }
  }

  const catLower = String(category || '').trim().toLowerCase();
  const brandLower = String(brand || '').trim().toLowerCase();
  const searchLower = String(search || '').trim().toLowerCase();

  return (db.vehicles || [])
    .filter((v) => {
      if (!v.published || v.status === 'Vendido' || v.status === 'Oculto' || v.status === 'En Tránsito') return false;
      if (catLower === 'nuevo' && v.category !== 'Nuevo') return false;
      if (catLower === 'usado' && v.category !== 'Usado') return false;
      if (brandLower && String(v.brand || '').toLowerCase() !== brandLower) return false;
      if (searchLower) {
        const hay = `${v.title} ${v.brand} ${v.model} ${v.sku} ${v.location}`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    })
    .slice()
    .sort((a, b) => (Date.parse(b.createdAt || 0) || 0) - (Date.parse(a.createdAt || 0) || 0))
    .map((v) => {
      const audios = (db.vehicleAudios || []).filter((a) => a.vehicleId === v.id);
      const videos = (db.vehicleVideos || []).filter((vid) => vid.vehicleId === v.id);
      const createdAt = v.createdAt || null;
      // Nunca exponer costos internos ni VINs privados si no corresponde en listado público
      return {
        id: v.id,
        sku: v.sku,
        title: v.title,
        brand: v.brand,
        model: v.model,
        year: v.year,
        priceNumeric: v.priceNumeric,
        mileageNumeric: v.mileageNumeric,
        mileageText: v.mileageText,
        power: v.power,
        transmission: v.transmission,
        category: v.category,
        bodyType: v.bodyType,
        location: v.location,
        traction: v.traction,
        fuel: v.fuel,
        capacity: v.capacity,
        status: v.status,
        published: Boolean(v.published),
        featured: Boolean(v.featured),
        inspectionCertified: Boolean(v.inspectionCertified),
        inspectionScore: v.inspectionScore || null,
        views: Number(v.views) || 0,
        image: v.image,
        gallery: Array.isArray(v.gallery) && v.gallery.length ? v.gallery : [v.image].filter(Boolean),
        audios,
        videos,
        description: v.description || '',
        createdAt,
        isRecent: isRecentVehicle(createdAt)
      };
    });
}

export async function recordVehiclePriceChange(db, vehicle, prevPrice, nextPrice, actorUser, reason = 'Actualización comercial de precio') {
  if (!db || !vehicle || prevPrice === nextPrice) return null;
  if (!Array.isArray(db.priceHistory)) db.priceHistory = [];

  const entry = {
    id: generateId('prc'),
    vehicleId: vehicle.id,
    vehicleTitle: vehicle.title,
    previousPriceRd: Number(prevPrice) || 0,
    newPriceRd: Number(nextPrice) || 0,
    deltaRd: (Number(nextPrice) || 0) - (Number(prevPrice) || 0),
    changedByUserId: actorUser?.id || null,
    changedByName: actorUser?.name || 'Sistema',
    reason,
    createdAt: new Date().toISOString()
  };
  db.priceHistory.unshift(entry);

  // Generar alertas para clientes con el vehículo en favoritos o suscritos a la marca
  if (!Array.isArray(db.vehicleAlerts)) db.vehicleAlerts = [];
  if (nextPrice < prevPrice) {
    const interestedClients = new Set([
      ...(db.favorites || []).filter((f) => f.vehicleId === vehicle.id).map((f) => f.clientId),
      ...(db.brandSubscriptions || []).filter((s) => String(s.brand || '').toLowerCase() === String(vehicle.brand || '').toLowerCase()).map((s) => s.clientId)
    ]);

    interestedClients.forEach((clientId) => {
      db.vehicleAlerts.unshift({
        id: generateId('alr'),
        clientId,
        vehicleId: vehicle.id,
        type: 'BAJADA_PRECIO',
        title: `Ajuste de precio · ${vehicle.title}`,
        message: `El precio cambió de RD$ ${Number(prevPrice).toLocaleString('en-US')} a RD$ ${Number(nextPrice).toLocaleString('en-US')}.`,
        read: false,
        createdAt: new Date().toISOString()
      });
    });
  }

  return entry;
}

export async function incrementVehicleViews(vehicleIdOrSku) {
  const db = loadDb();
  const v = (db.vehicles || []).find((item) => item.id === vehicleIdOrSku || item.sku === vehicleIdOrSku);
  if (!v) return null;
  v.views = (Number(v.views) || 0) + 1;
  await saveDb();
  return v.views;
}
