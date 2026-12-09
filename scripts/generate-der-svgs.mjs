/**
 * AURA MOTORS — GENERADOR AUTOMÁTICO DE DIAGRAMAS ENTIDAD-RELACIÓN (NOTACIÓN PETER CHEN)
 * Genera 5 diagramas SVG vectoriales limpios, legibles y sin solapamientos en docs/der/
 * alineados al esquema PostgreSQL 3FN (database/01..07*.sql).
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'docs', 'der');

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderChenSvg({ title, subtitle, domainTag, width = 1800, height = 1220, entities = [], relationships = [] }) {
  const parts = [];
  parts.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escXml(title)}">`);
  parts.push(`<defs>
    <style>
      .bg { fill: #0D0E12; }
      .grid { stroke: #1A1D24; stroke-width: 1; }
      .header-title { font-family: 'Inter', 'Segoe UI', sans-serif; font-size: 26px; font-weight: 700; fill: #F4F5F7; letter-spacing: 0.04em; }
      .header-sub { font-family: 'JetBrains Mono', monospace; font-size: 13px; fill: #9CA3AF; }
      .tag-box { fill: #DA291C; rx: 4; }
      .tag-txt { font-family: 'JetBrains Mono', monospace; font-size: 11px; font-weight: 700; fill: #FFFFFF; letter-spacing: 0.1em; }
      .entity-box { fill: #16181F; stroke: #E5E7EB; stroke-width: 2; }
      .entity-txt { font-family: 'Inter', 'Segoe UI', sans-serif; font-size: 13px; font-weight: 700; fill: #F9FAFB; text-anchor: middle; dominant-baseline: central; }
      .rel-diamond { fill: #251315; stroke: #DA291C; stroke-width: 2; }
      .rel-txt { font-family: 'Inter', 'Segoe UI', sans-serif; font-size: 11px; font-weight: 700; fill: #FCA5A5; text-anchor: middle; dominant-baseline: central; }
      .conn-line { stroke: #6B7280; stroke-width: 1.6; fill: none; }
      .attr-line { stroke: #4B5563; stroke-width: 1.2; fill: none; }
      .attr-oval { fill: #111318; stroke: #6B7280; stroke-width: 1.3; }
      .attr-oval-pk { fill: #1C1414; stroke: #DA291C; stroke-width: 1.8; }
      .attr-oval-fk { fill: #121722; stroke: #60A5FA; stroke-width: 1.3; stroke-dasharray: 4 3; }
      .attr-txt { font-family: 'JetBrains Mono', monospace; font-size: 10px; fill: #D1D5DB; text-anchor: middle; dominant-baseline: central; }
      .attr-txt-pk { font-family: 'JetBrains Mono', monospace; font-size: 10px; font-weight: 700; fill: #FCA5A5; text-decoration: underline; text-anchor: middle; dominant-baseline: central; }
      .attr-txt-fk { font-family: 'JetBrains Mono', monospace; font-size: 10px; font-style: italic; fill: #93C5FD; text-anchor: middle; dominant-baseline: central; }
      .card-bg { fill: #0D0E12; stroke: #374151; stroke-width: 1; }
      .card-txt { font-family: 'JetBrains Mono', monospace; font-size: 10.5px; font-weight: 700; fill: #FCD34D; text-anchor: middle; dominant-baseline: central; }
      .legend-box { fill: #14161D; stroke: #2D323E; stroke-width: 1.5; rx: 8; }
      .legend-hdr { font-family: 'JetBrains Mono', monospace; font-size: 11px; font-weight: 700; fill: #E5E7EB; letter-spacing: 0.08em; }
      .legend-lbl { font-family: 'Inter', 'Segoe UI', sans-serif; font-size: 11px; fill: #9CA3AF; dominant-baseline: central; }
    </style>
  </defs>`);

  // Background + subtle blueprint grid
  parts.push(`<rect width="${width}" height="${height}" class="bg"/>`);
  for (let gx = 40; gx < width; gx += 80) {
    parts.push(`<line x1="${gx}" y1="90" x2="${gx}" y2="${height - 110}" class="grid"/>`);
  }
  for (let gy = 100; gy < height - 100; gy += 80) {
    parts.push(`<line x1="0" y1="${gy}" x2="${width}" y2="${gy}" class="grid"/>`);
  }

  // Header
  parts.push(`<rect x="36" y="24" width="160" height="22" class="tag-box"/>`);
  parts.push(`<text x="116" y="38" text-anchor="middle" class="tag-txt">${escXml(domainTag)}</text>`);
  parts.push(`<text x="210" y="42" class="header-title">${escXml(title)}</text>`);
  parts.push(`<text x="36" y="72" class="header-sub">${escXml(subtitle)}</text>`);
  parts.push(`<line x1="36" y1="88" x2="${width - 36}" y2="88" stroke="#2D323E" stroke-width="1.5"/>`);

  const entityMap = new Map(entities.map((e) => [e.id, e]));

  // 1. Render Relationship connector lines first (so diamonds & entity boxes sit above lines)
  for (const rel of relationships) {
    for (const link of rel.links) {
      const ent = entityMap.get(link.entity);
      if (!ent) continue;
      parts.push(`<line x1="${rel.x}" y1="${rel.y}" x2="${ent.x}" y2="${ent.y}" class="conn-line"/>`);
      // Cardinality badge at 55% from diamond toward entity
      const bx = Math.round(rel.x + (ent.x - rel.x) * 0.52);
      const by = Math.round(rel.y + (ent.y - rel.y) * 0.52);
      parts.push(`<rect x="${bx - 22}" y="${by - 10}" width="44" height="20" rx="4" class="card-bg"/>`);
      parts.push(`<text x="${bx}" y="${by}" class="card-txt">${escXml(link.card)}</text>`);
    }
  }

  // 2. Render Attribute connector lines & attribute ellipses
  for (const ent of entities) {
    const attrs = ent.attrs || [];
    for (const attr of attrs) {
      parts.push(`<line x1="${ent.x}" y1="${ent.y}" x2="${attr.x}" y2="${attr.y}" class="attr-line"/>`);
    }
  }

  // 3. Render Relationship diamonds
  for (const rel of relationships) {
    const dw = rel.w || 66;
    const dh = rel.h || 34;
    const pts = `${rel.x},${rel.y - dh} ${rel.x + dw},${rel.y} ${rel.x},${rel.y + dh} ${rel.x - dw},${rel.y}`;
    parts.push(`<polygon points="${pts}" class="rel-diamond"/>`);
    parts.push(`<text x="${rel.x}" y="${rel.y}" class="rel-txt">${escXml(rel.label)}</text>`);
  }

  // 4. Render Attributes (ovals)
  for (const ent of entities) {
    for (const attr of ent.attrs || []) {
      const rx = attr.rx || Math.max(46, Math.min(78, Math.round(attr.name.length * 3.8 + 16)));
      const ry = 15;
      const clsOval = attr.kind === 'pk' ? 'attr-oval-pk' : attr.kind === 'fk' ? 'attr-oval-fk' : 'attr-oval';
      const clsTxt = attr.kind === 'pk' ? 'attr-txt-pk' : attr.kind === 'fk' ? 'attr-txt-fk' : 'attr-txt';
      parts.push(`<ellipse cx="${attr.x}" cy="${attr.y}" rx="${rx}" ry="${ry}" class="${clsOval}"/>`);
      parts.push(`<text x="${attr.x}" y="${attr.y}" class="${clsTxt}">${escXml(attr.name)}</text>`);
    }
  }

  // 5. Render Entities (rectangles)
  for (const ent of entities) {
    const bw = ent.w || Math.max(168, Math.round(ent.id.length * 8.6 + 28));
    const bh = 42;
    parts.push(`<rect x="${ent.x - bw / 2}" y="${ent.y - bh / 2}" width="${bw}" height="${bh}" rx="3" class="entity-box"/>`);
    parts.push(`<text x="${ent.x}" y="${ent.y}" class="entity-txt">${escXml(ent.id)}</text>`);
  }

  // 6. Legend Footer
  const ly = height - 88;
  parts.push(`<rect x="36" y="${ly}" width="${width - 72}" height="64" class="legend-box"/>`);
  parts.push(`<text x="58" y="${ly + 24}" class="legend-hdr">LEYENDA NOTACIÓN PETER CHEN</text>`);

  // Sample icons inside legend
  parts.push(`<rect x="58" y="${ly + 34}" width="64" height="20" rx="2" class="entity-box"/>`);
  parts.push(`<text x="90" y="${ly + 44}" class="attr-txt">Entidad</text>`);
  parts.push(`<text x="132" y="${ly + 44}" class="legend-lbl">Tabla fuerte PostgreSQL</text>`);

  const rdx = 345;
  const rdy = ly + 44;
  parts.push(`<polygon points="${rdx},${rdy - 14} ${rdx + 36},${rdy} ${rdx},${rdy + 14} ${rdx - 36},${rdy}" class="rel-diamond"/>`);
  parts.push(`<text x="${rdx}" y="${rdy}" class="rel-txt">verbo</text>`);
  parts.push(`<text x="${rdx + 48}" y="${rdy}" class="legend-lbl">Relación semántica + cardinalidad (min,max)</text>`);

  parts.push(`<ellipse cx="760" cy="${rdy}" rx="42" ry="13" class="attr-oval-pk"/>`);
  parts.push(`<text x="760" y="${rdy}" class="attr-txt-pk">id_pk</text>`);
  parts.push(`<text x="812" y="${rdy}" class="legend-lbl">Clave Primaria (PK subrayada)</text>`);

  parts.push(`<ellipse cx="1055" cy="${rdy}" rx="42" ry="13" class="attr-oval-fk"/>`);
  parts.push(`<text x="1055" y="${rdy}" class="attr-txt-fk">fk_id</text>`);
  parts.push(`<text x="1107" y="${rdy}" class="legend-lbl">Clave Foránea (FK)</text>`);

  parts.push(`<ellipse cx="1295" cy="${rdy}" rx="42" ry="13" class="attr-oval"/>`);
  parts.push(`<text x="1295" y="${rdy}" class="attr-txt">atributo</text>`);
  parts.push(`<text x="1347" y="${rdy}" class="legend-lbl">Atributo simple / único</text>`);

  parts.push(`<rect x="1555" y="${rdy - 10}" width="46" height="20" rx="4" class="card-bg"/>`);
  parts.push(`<text x="1578" y="${rdy}" class="card-txt">(1,N)</text>`);
  parts.push(`<text x="1610" y="${rdy}" class="legend-lbl">Cardinalidad</text>`);

  parts.push(`</svg>`);
  return parts.join('\n');
}

const DIAGRAMS = [
  {
    file: '01_auth_rbac.svg',
    domainTag: 'MÓDULO 01 · AUTH & RBAC',
    title: 'DER Chen — Autenticación, Roles, Sesiones y Notificaciones',
    subtitle: 'Tablas 3FN en database/01-esquema.sql y 02-integracion.sql · Control RBAC, tokens de verificación/reset y auditoría',
    width: 1800,
    height: 1180,
    entities: [
      {
        id: 'roles', x: 300, y: 260,
        attrs: [
          { name: 'id', kind: 'pk', x: 130, y: 180 },
          { name: 'codigo', x: 250, y: 155 },
          { name: 'nombre', x: 400, y: 155 },
          { name: 'nivel_privilegio', x: 130, y: 340 }
        ]
      },
      {
        id: 'rol_permisos', x: 760, y: 260,
        attrs: [
          { name: 'rol_id', kind: 'pk', x: 690, y: 155 },
          { name: 'permiso_id', kind: 'pk', x: 835, y: 155 }
        ]
      },
      {
        id: 'permisos', x: 1280, y: 260,
        attrs: [
          { name: 'id', kind: 'pk', x: 1450, y: 180 },
          { name: 'codigo', x: 1280, y: 155 },
          { name: 'modulo', x: 1450, y: 335 }
        ]
      },
      {
        id: 'usuarios', x: 300, y: 610,
        attrs: [
          { name: 'id', kind: 'pk', x: 105, y: 515 },
          { name: 'rol_id', kind: 'fk', x: 105, y: 565 },
          { name: 'email', x: 105, y: 615 },
          { name: 'password_hash', x: 105, y: 665 },
          { name: 'correo_verificado', x: 105, y: 715 },
          { name: 'activo', x: 260, y: 745 }
        ]
      },
      {
        id: 'sesiones_usuario', x: 820, y: 470,
        attrs: [
          { name: 'id', kind: 'pk', x: 985, y: 405 },
          { name: 'usuario_id', kind: 'fk', x: 1045, y: 455 },
          { name: 'token_hash', x: 1020, y: 505 },
          { name: 'expira_en', x: 820, y: 380 }
        ]
      },
      {
        id: 'preferencias_usuario', x: 820, y: 640,
        attrs: [
          { name: 'usuario_id', kind: 'pk', x: 1030, y: 600 },
          { name: 'tema', x: 1030, y: 655 },
          { name: 'idioma', x: 960, y: 715 }
        ]
      },
      {
        id: 'tokens_verificacion_correo', x: 300, y: 950,
        attrs: [
          { name: 'id', kind: 'pk', x: 115, y: 895 },
          { name: 'usuario_id', kind: 'fk', x: 115, y: 955 },
          { name: 'token_hash', x: 115, y: 1015 },
          { name: 'usado_en', x: 300, y: 1040 }
        ]
      },
      {
        id: 'tokens_recuperacion_password', x: 820, y: 950,
        attrs: [
          { name: 'id', kind: 'pk', x: 645, y: 1030 },
          { name: 'usuario_id', kind: 'fk', x: 820, y: 1040 },
          { name: 'expira_en', x: 990, y: 1030 }
        ]
      },
      {
        id: 'historial_accesos_auth', x: 1460, y: 600,
        attrs: [
          { name: 'id', kind: 'pk', x: 1645, y: 525 },
          { name: 'usuario_id', kind: 'fk', x: 1645, y: 580 },
          { name: 'evento', x: 1645, y: 635 },
          { name: 'ip_origen', x: 1645, y: 690 }
        ]
      },
      {
        id: 'notificaciones', x: 1460, y: 920,
        attrs: [
          { name: 'id', kind: 'pk', x: 1645, y: 865 },
          { name: 'modulo', x: 1645, y: 920 },
          { name: 'prioridad', x: 1645, y: 975 },
          { name: 'titulo', x: 1460, y: 1020 }
        ]
      }
    ],
    relationships: [
      { id: 'r_rp1', label: 'asigna', x: 520, y: 260, links: [{ entity: 'roles', card: '(1,N)' }, { entity: 'rol_permisos', card: '(N,1)' }] },
      { id: 'r_rp2', label: 'contiene', x: 1020, y: 260, links: [{ entity: 'rol_permisos', card: '(N,1)' }, { entity: 'permisos', card: '(1,N)' }] },
      { id: 'r_ru', label: 'define', x: 300, y: 435, links: [{ entity: 'roles', card: '(1,1)' }, { entity: 'usuarios', card: '(1,N)' }] },
      { id: 'r_us', label: 'abre', x: 560, y: 525, links: [{ entity: 'usuarios', card: '(1,1)' }, { entity: 'sesiones_usuario', card: '(0,N)' }] },
      { id: 'r_up', label: 'guarda', x: 560, y: 640, links: [{ entity: 'usuarios', card: '(1,1)' }, { entity: 'preferencias_usuario', card: '(1,1)' }] },
      { id: 'r_utv', label: 'verifica', x: 300, y: 790, links: [{ entity: 'usuarios', card: '(1,1)' }, { entity: 'tokens_verificacion_correo', card: '(0,N)' }] },
      { id: 'r_utr', label: 'recupera', x: 560, y: 830, links: [{ entity: 'usuarios', card: '(1,1)' }, { entity: 'tokens_recuperacion_password', card: '(0,N)' }] },
      { id: 'r_uha', label: 'registra', x: 1210, y: 540, links: [{ entity: 'sesiones_usuario', card: '(0,N)' }, { entity: 'historial_accesos_auth', card: '(1,N)' }] },
      { id: 'r_un', label: 'emite', x: 1210, y: 810, links: [{ entity: 'usuarios', card: '(0,N)' }, { entity: 'notificaciones', card: '(0,N)' }] }
    ]
  },
  {
    file: '02_catalogo_peritaje.svg',
    domainTag: 'MÓDULO 02 · INVENTARIO & PERITAJE',
    title: 'DER Chen — Catálogo Maestro, Multimedia, Peritaje 150 Pts y Favoritos',
    subtitle: 'Tablas 3FN en database/01-esquema.sql, 04-peritaje-resumen.sql y 06-mi-aura-operaciones.sql',
    width: 1800,
    height: 1200,
    entities: [
      {
        id: 'marcas', x: 250, y: 220,
        attrs: [
          { name: 'id', kind: 'pk', x: 100, y: 155 },
          { name: 'nombre', x: 250, y: 135 }
        ]
      },
      {
        id: 'modelos', x: 760, y: 220,
        attrs: [
          { name: 'id', kind: 'pk', x: 640, y: 135 },
          { name: 'marca_id', kind: 'fk', x: 775, y: 135 },
          { name: 'nombre', x: 910, y: 135 }
        ]
      },
      {
        id: 'sedes_ateliers', x: 1480, y: 220,
        attrs: [
          { name: 'id', kind: 'pk', x: 1650, y: 165 },
          { name: 'nombre', x: 1480, y: 135 },
          { name: 'ciudad', x: 1650, y: 265 }
        ]
      },
      {
        id: 'vehiculos', x: 760, y: 560,
        attrs: [
          { name: 'id', kind: 'pk', x: 545, y: 455 },
          { name: 'modelo_id', kind: 'fk', x: 545, y: 505 },
          { name: 'sede_id', kind: 'fk', x: 545, y: 555 },
          { name: 'vin', x: 545, y: 605 },
          { name: 'sku', x: 545, y: 655 },
          { name: 'precio_rd', x: 760, y: 445 },
          { name: 'estado_inventario', x: 975, y: 465 }
        ]
      },
      {
        id: 'vehiculo_imagenes', x: 240, y: 540,
        attrs: [
          { name: 'id', kind: 'pk', x: 95, y: 465 },
          { name: 'vehiculo_id', kind: 'fk', x: 95, y: 525 },
          { name: 'url', x: 95, y: 585 },
          { name: 'es_portada', x: 240, y: 640 }
        ]
      },
      {
        id: 'vehiculo_audios', x: 240, y: 800,
        attrs: [
          { name: 'id', kind: 'pk', x: 95, y: 745 },
          { name: 'vehiculo_id', kind: 'fk', x: 95, y: 805 },
          { name: 'url_audio', x: 95, y: 865 }
        ]
      },
      {
        id: 'vehiculo_videos', x: 240, y: 1010,
        attrs: [
          { name: 'id', kind: 'pk', x: 95, y: 970 },
          { name: 'vehiculo_id', kind: 'fk', x: 95, y: 1025 },
          { name: 'url_video', x: 240, y: 1090 }
        ]
      },
      {
        id: 'peritajes_tecnicos', x: 1380, y: 560,
        attrs: [
          { name: 'id', kind: 'pk', x: 1615, y: 495 },
          { name: 'vehiculo_id', kind: 'fk', x: 1615, y: 550 },
          { name: 'inspector_id', kind: 'fk', x: 1615, y: 605 },
          { name: 'puntuacion', x: 1380, y: 455 },
          { name: 'certificado', x: 1615, y: 655 }
        ]
      },
      {
        id: 'peritaje_evaluacion_puntos', x: 1380, y: 930,
        attrs: [
          { name: 'id', kind: 'pk', x: 1625, y: 865 },
          { name: 'peritaje_id', kind: 'fk', x: 1625, y: 925 },
          { name: 'punto_id', kind: 'fk', x: 1625, y: 985 },
          { name: 'resultado', x: 1380, y: 1025 }
        ]
      },
      {
        id: 'favoritos_cliente', x: 760, y: 960,
        attrs: [
          { name: 'id', kind: 'pk', x: 615, y: 1045 },
          { name: 'usuario_id', kind: 'fk', x: 760, y: 1055 },
          { name: 'vehiculo_id', kind: 'fk', x: 905, y: 1045 }
        ]
      },
      {
        id: 'historial_precios', x: 1080, y: 840,
        attrs: [
          { name: 'id', kind: 'pk', x: 1080, y: 940 },
          { name: 'vehiculo_id', kind: 'fk', x: 1210, y: 910 },
          { name: 'precio_nuevo', x: 1220, y: 825 }
        ]
      },
      {
        id: 'promociones', x: 1480, y: 380,
        attrs: [
          { name: 'id', kind: 'pk', x: 1650, y: 350 },
          { name: 'titulo', x: 1650, y: 405 },
          { name: 'descuento_pct', x: 1650, y: 455 }
        ]
      }
    ],
    relationships: [
      { id: 'r_mm', label: 'agrupa', x: 505, y: 220, links: [{ entity: 'marcas', card: '(1,1)' }, { entity: 'modelos', card: '(1,N)' }] },
      { id: 'r_mv', label: 'instancia', x: 760, y: 365, links: [{ entity: 'modelos', card: '(1,1)' }, { entity: 'vehiculos', card: '(0,N)' }] },
      { id: 'r_sv', label: 'ubica', x: 1120, y: 365, links: [{ entity: 'sedes_ateliers', card: '(1,1)' }, { entity: 'vehiculos', card: '(0,N)' }] },
      { id: 'r_vi', label: 'exhibe', x: 470, y: 545, links: [{ entity: 'vehiculos', card: '(1,1)' }, { entity: 'vehiculo_imagenes', card: '(1,N)' }] },
      { id: 'r_va', label: 'reproduce', x: 470, y: 700, links: [{ entity: 'vehiculos', card: '(1,1)' }, { entity: 'vehiculo_audios', card: '(0,N)' }] },
      { id: 'r_vv', label: 'muestra', x: 470, y: 855, links: [{ entity: 'vehiculos', card: '(1,1)' }, { entity: 'vehiculo_videos', card: '(0,N)' }] },
      { id: 'r_vp', label: 'audita', x: 1080, y: 560, links: [{ entity: 'vehiculos', card: '(1,1)' }, { entity: 'peritajes_tecnicos', card: '(0,N)' }] },
      { id: 'r_pp', label: 'detalla', x: 1380, y: 745, links: [{ entity: 'peritajes_tecnicos', card: '(1,1)' }, { entity: 'peritaje_evaluacion_puntos', card: '(1,N)' }] },
      { id: 'r_vf', label: 'marca_fav', x: 760, y: 765, links: [{ entity: 'vehiculos', card: '(1,1)' }, { entity: 'favoritos_cliente', card: '(0,N)' }] },
      { id: 'r_vhp', label: 'registra', x: 950, y: 710, links: [{ entity: 'vehiculos', card: '(1,1)' }, { entity: 'historial_precios', card: '(0,N)' }] },
      { id: 'r_vpr', label: 'aplica', x: 1120, y: 455, links: [{ entity: 'vehiculos', card: '(N,M)' }, { entity: 'promociones', card: '(N,M)' }] }
    ]
  },
  {
    file: '03_aura_studio.svg',
    domainTag: 'MÓDULO 03 · AURA STUDIO',
    title: 'DER Chen — Configurador Bespoke, Opciones, Reglas y Compartición',
    subtitle: 'Tablas 3FN en database/07-studio-crm-avanzado.sql · Validación server-side y tokens revocables',
    width: 1800,
    height: 1160,
    entities: [
      {
        id: 'modelos_configurables', x: 320, y: 310,
        attrs: [
          { name: 'id', kind: 'pk', x: 120, y: 235 },
          { name: 'vehiculo_id', kind: 'fk', x: 120, y: 290 },
          { name: 'marca', x: 120, y: 345 },
          { name: 'precio_base_rd', x: 320, y: 195 }
        ]
      },
      {
        id: 'grupos_opciones_configuracion', x: 1460, y: 220,
        attrs: [
          { name: 'id', kind: 'pk', x: 1660, y: 170 },
          { name: 'nombre', x: 1460, y: 135 },
          { name: 'seleccion_max', x: 1660, y: 265 }
        ]
      },
      {
        id: 'opciones_configuracion', x: 1460, y: 520,
        attrs: [
          { name: 'id', kind: 'pk', x: 1660, y: 470 },
          { name: 'grupo_id', kind: 'fk', x: 1660, y: 525 },
          { name: 'codigo', x: 1660, y: 580 },
          { name: 'nombre', x: 1460, y: 615 }
        ]
      },
      {
        id: 'modelo_opciones_configuracion', x: 890, y: 310,
        attrs: [
          { name: 'id', kind: 'pk', x: 760, y: 195 },
          { name: 'modelo_id', kind: 'fk', x: 890, y: 180 },
          { name: 'opcion_id', kind: 'fk', x: 1020, y: 195 },
          { name: 'precio_adicional', x: 890, y: 410 }
        ]
      },
      {
        id: 'reglas_compatibilidad_opciones', x: 890, y: 630,
        attrs: [
          { name: 'id', kind: 'pk', x: 740, y: 730 },
          { name: 'modelo_id', kind: 'fk', x: 890, y: 740 },
          { name: 'tipo_regla', x: 1040, y: 730 },
          { name: 'mensaje', x: 890, y: 530 }
        ]
      },
      {
        id: 'recursos_configuracion', x: 320, y: 620,
        attrs: [
          { name: 'id', kind: 'pk', x: 120, y: 560 },
          { name: 'modelo_id', kind: 'fk', x: 120, y: 620 },
          { name: 'tipo_recurso', x: 120, y: 680 }
        ]
      },
      {
        id: 'configuraciones_clientes', x: 320, y: 930,
        attrs: [
          { name: 'id', kind: 'pk', x: 120, y: 870 },
          { name: 'usuario_id', kind: 'fk', x: 120, y: 925 },
          { name: 'modelo_id', kind: 'fk', x: 120, y: 980 },
          { name: 'estado', x: 320, y: 1030 }
        ]
      },
      {
        id: 'configuracion_detalles', x: 890, y: 930,
        attrs: [
          { name: 'id', kind: 'pk', x: 750, y: 1025 },
          { name: 'configuracion_id', kind: 'fk', x: 890, y: 1035 },
          { name: 'opcion_id', kind: 'fk', x: 1030, y: 1025 }
        ]
      },
      {
        id: 'configuraciones_compartidas', x: 1460, y: 930,
        attrs: [
          { name: 'id', kind: 'pk', x: 1660, y: 875 },
          { name: 'configuracion_id', kind: 'fk', x: 1660, y: 930 },
          { name: 'token_hash', x: 1660, y: 985 },
          { name: 'revocada', x: 1460, y: 1025 }
        ]
      }
    ],
    relationships: [
      { id: 'r_go', label: 'clasifica', x: 1460, y: 370, links: [{ entity: 'grupos_opciones_configuracion', card: '(1,1)' }, { entity: 'opciones_configuracion', card: '(1,N)' }] },
      { id: 'r_mmo', label: 'habilita', x: 605, y: 310, links: [{ entity: 'modelos_configurables', card: '(1,1)' }, { entity: 'modelo_opciones_configuracion', card: '(1,N)' }] },
      { id: 'r_omo', label: 'asocia', x: 1185, y: 410, links: [{ entity: 'modelo_opciones_configuracion', card: '(N,1)' }, { entity: 'opciones_configuracion', card: '(1,N)' }] },
      { id: 'r_mr', label: 'restringe', x: 605, y: 470, links: [{ entity: 'modelos_configurables', card: '(1,1)' }, { entity: 'reglas_compatibilidad_opciones', card: '(0,N)' }] },
      { id: 'r_or', label: 'evalúa', x: 1185, y: 585, links: [{ entity: 'reglas_compatibilidad_opciones', card: '(N,1)' }, { entity: 'opciones_configuracion', card: '(1,N)' }] },
      { id: 'r_mrc', label: 'ilustra', x: 320, y: 465, links: [{ entity: 'modelos_configurables', card: '(1,1)' }, { entity: 'recursos_configuracion', card: '(0,N)' }] },
      { id: 'r_mcc', label: 'crea', x: 320, y: 785, links: [{ entity: 'modelos_configurables', card: '(1,1)' }, { entity: 'configuraciones_clientes', card: '(0,N)' }] },
      { id: 'r_ccd', label: 'selecciona', x: 605, y: 930, links: [{ entity: 'configuraciones_clientes', card: '(1,1)' }, { entity: 'configuracion_detalles', card: '(1,N)' }] },
      { id: 'r_ccc', label: 'comparte', x: 1185, y: 930, links: [{ entity: 'configuraciones_clientes', card: '(1,1)' }, { entity: 'configuraciones_compartidas', card: '(0,N)' }] }
    ]
  },
  {
    file: '04_comercial_operaciones.svg',
    domainTag: 'MÓDULO 04 · OPERACIONES ERP & COMERCIAL',
    title: 'DER Chen — CRM Base, Ventas, Compras, Gastos, Comisiones y Entregas',
    subtitle: 'Tablas 3FN en database/01, 02 y 06 · Flujo económico completo desde adquisición hasta entrega y posventa',
    width: 1860,
    height: 1240,
    entities: [
      { id: 'perfiles_crm', x: 260, y: 240, attrs: [{ name: 'usuario_id', kind: 'pk', x: 105, y: 170 }, { name: 'asesor_id', kind: 'fk', x: 105, y: 230 }, { name: 'canal_pref', x: 260, y: 145 }] },
      { id: 'solicitudes_contacto', x: 740, y: 220, attrs: [{ name: 'id', kind: 'pk', x: 630, y: 135 }, { name: 'codigo', x: 750, y: 135 }, { name: 'estado', x: 870, y: 135 }] },
      { id: 'reservas_citas', x: 1220, y: 220, attrs: [{ name: 'id', kind: 'pk', x: 1105, y: 135 }, { name: 'tipo_cita', x: 1225, y: 135 }, { name: 'estado', x: 1345, y: 135 }] },
      { id: 'proveedores', x: 1620, y: 220, attrs: [{ name: 'id', kind: 'pk', x: 1750, y: 165 }, { name: 'rnc', x: 1620, y: 135 }] },
      { id: 'cotizaciones', x: 260, y: 540, attrs: [{ name: 'id', kind: 'pk', x: 105, y: 495 }, { name: 'numero', x: 105, y: 550 }, { name: 'total_rd', x: 105, y: 605 }] },
      { id: 'simulaciones_financiamiento', x: 740, y: 500, attrs: [{ name: 'id', kind: 'pk', x: 620, y: 405 }, { name: 'vehiculo_id', kind: 'fk', x: 745, y: 400 }, { name: 'cuota_mensual', x: 875, y: 405 }] },
      { id: 'ventas', x: 740, y: 740, attrs: [{ name: 'id', kind: 'pk', x: 560, y: 695 }, { name: 'vehiculo_id', kind: 'fk', x: 560, y: 745 }, { name: 'asesor_id', kind: 'fk', x: 560, y: 795 }, { name: 'precio_venta', x: 740, y: 645 }] },
      { id: 'compras_vehiculos', x: 1620, y: 500, attrs: [{ name: 'id', kind: 'pk', x: 1765, y: 445 }, { name: 'proveedor_id', kind: 'fk', x: 1765, y: 500 }, { name: 'costo_rd', x: 1765, y: 555 }] },
      { id: 'gastos_vehiculos', x: 1220, y: 500, attrs: [{ name: 'id', kind: 'pk', x: 1120, y: 405 }, { name: 'vehiculo_id', kind: 'fk', x: 1240, y: 405 }, { name: 'monto_rd', x: 1360, y: 405 }] },
      { id: 'movimientos_inventario', x: 1220, y: 740, attrs: [{ name: 'id', kind: 'pk', x: 1390, y: 690 }, { name: 'sede_destino', x: 1390, y: 745 }, { name: 'estado', x: 1390, y: 800 }] },
      { id: 'comisiones_ventas', x: 740, y: 1010, attrs: [{ name: 'id', kind: 'pk', x: 585, y: 1070 }, { name: 'venta_id', kind: 'fk', x: 740, y: 1095 }, { name: 'monto_rd', x: 895, y: 1070 }] },
      { id: 'metas_empleados', x: 260, y: 1010, attrs: [{ name: 'id', kind: 'pk', x: 105, y: 970 }, { name: 'asesor_id', kind: 'fk', x: 105, y: 1025 }, { name: 'meta_unidades', x: 260, y: 1090 }] },
      { id: 'entregas_vehiculos', x: 1220, y: 1010, attrs: [{ name: 'id', kind: 'pk', x: 1085, y: 1085 }, { name: 'venta_id', kind: 'fk', x: 1225, y: 1095 }, { name: 'estado', x: 1365, y: 1085 }] },
      { id: 'solicitudes_tasacion', x: 260, y: 770, attrs: [{ name: 'id', kind: 'pk', x: 105, y: 730 }, { name: 'codigo', x: 105, y: 785 }, { name: 'estado', x: 105, y: 840 }] },
      { id: 'servicios_postventa', x: 1620, y: 1010, attrs: [{ name: 'id', kind: 'pk', x: 1765, y: 965 }, { name: 'venta_id', kind: 'fk', x: 1765, y: 1020 }, { name: 'estado', x: 1620, y: 1095 }] }
    ],
    relationships: [
      { id: 'r1', label: 'origina', x: 500, y: 230, links: [{ entity: 'perfiles_crm', card: '(1,1)' }, { entity: 'solicitudes_contacto', card: '(0,N)' }] },
      { id: 'r2', label: 'agenda', x: 980, y: 220, links: [{ entity: 'solicitudes_contacto', card: '(0,1)' }, { entity: 'reservas_citas', card: '(0,N)' }] },
      { id: 'r3', label: 'cotiza', x: 260, y: 390, links: [{ entity: 'perfiles_crm', card: '(1,1)' }, { entity: 'cotizaciones', card: '(0,N)' }] },
      { id: 'r4', label: 'calcula', x: 500, y: 520, links: [{ entity: 'cotizaciones', card: '(0,1)' }, { entity: 'simulaciones_financiamiento', card: '(0,N)' }] },
      { id: 'r5', label: 'concreta', x: 500, y: 650, links: [{ entity: 'cotizaciones', card: '(0,1)' }, { entity: 'ventas', card: '(0,1)' }] },
      { id: 'r6', label: 'suministra', x: 1620, y: 360, links: [{ entity: 'proveedores', card: '(1,1)' }, { entity: 'compras_vehiculos', card: '(0,N)' }] },
      { id: 'r7', label: 'imputa', x: 1420, y: 500, links: [{ entity: 'gastos_vehiculos', card: '(0,N)' }, { entity: 'compras_vehiculos', card: '(1,1)' }] },
      { id: 'r8', label: 'traslada', x: 1220, y: 620, links: [{ entity: 'gastos_vehiculos', card: '(0,N)' }, { entity: 'movimientos_inventario', card: '(0,N)' }] },
      { id: 'r9', label: 'devenga', x: 740, y: 875, links: [{ entity: 'ventas', card: '(1,1)' }, { entity: 'comisiones_ventas', card: '(0,1)' }] },
      { id: 'r10', label: 'mide', x: 500, y: 1010, links: [{ entity: 'metas_empleados', card: '(1,N)' }, { entity: 'comisiones_ventas', card: '(0,N)' }] },
      { id: 'r11', label: 'programa', x: 980, y: 880, links: [{ entity: 'ventas', card: '(1,1)' }, { entity: 'entregas_vehiculos', card: '(0,1)' }] },
      { id: 'r12', label: 'habilita', x: 1420, y: 1010, links: [{ entity: 'entregas_vehiculos', card: '(1,1)' }, { entity: 'servicios_postventa', card: '(0,N)' }] },
      { id: 'r13', label: 'aporta', x: 500, y: 760, links: [{ entity: 'solicitudes_tasacion', card: '(0,1)' }, { entity: 'ventas', card: '(0,1)' }] }
    ]
  },
  {
    file: '05_crm_avanzado.svg',
    domainTag: 'MÓDULO 05 · CRM AVANZADO',
    title: 'DER Chen — Oportunidades, Autorizaciones, Asistencia, Pruebas, Conocimiento y Mensajería',
    subtitle: 'Tablas 3FN en database/06 y 07 · Employee Workspace + Gobernanza Admin',
    width: 1860,
    height: 1240,
    entities: [
      { id: 'etapas_oportunidades', x: 260, y: 230, attrs: [{ name: 'codigo', kind: 'pk', x: 110, y: 175 }, { name: 'nombre', x: 260, y: 145 }] },
      { id: 'oportunidades_comerciales', x: 760, y: 230, attrs: [{ name: 'id', kind: 'pk', x: 615, y: 135 }, { name: 'etapa_codigo', kind: 'fk', x: 760, y: 135 }, { name: 'valor_estimado', x: 910, y: 135 }] },
      { id: 'motivos_perdida_oportunidad', x: 1260, y: 230, attrs: [{ name: 'id', kind: 'pk', x: 1435, y: 175 }, { name: 'descripcion', x: 1260, y: 145 }] },
      { id: 'historial_oportunidades', x: 760, y: 490, attrs: [{ name: 'id', kind: 'pk', x: 945, y: 445 }, { name: 'oportunidad_id', kind: 'fk', x: 955, y: 500 }] },
      { id: 'solicitudes_autorizacion_comercial', x: 260, y: 530, attrs: [{ name: 'id', kind: 'pk', x: 105, y: 470 }, { name: 'solicitante_id', kind: 'fk', x: 105, y: 530 }, { name: 'estado', x: 105, y: 590 }] },
      { id: 'registros_asistencia_citas', x: 1620, y: 230, attrs: [{ name: 'id', kind: 'pk', x: 1765, y: 170 }, { name: 'cita_id', kind: 'fk', x: 1765, y: 230 }, { name: 'estado', x: 1620, y: 140 }] },
      { id: 'pruebas_manejo', x: 1620, y: 530, attrs: [{ name: 'id', kind: 'pk', x: 1765, y: 475 }, { name: 'km_inicial', x: 1765, y: 530 }, { name: 'km_final', x: 1765, y: 585 }] },
      { id: 'transferencias_expedientes', x: 260, y: 820, attrs: [{ name: 'id', kind: 'pk', x: 105, y: 765 }, { name: 'cliente_id', kind: 'fk', x: 105, y: 820 }, { name: 'estado', x: 105, y: 875 }] },
      { id: 'listas_espera_vehiculos', x: 760, y: 780, attrs: [{ name: 'id', kind: 'pk', x: 945, y: 735 }, { name: 'marca_modelo', x: 955, y: 790 }] },
      { id: 'comparaciones_comerciales', x: 1220, y: 780, attrs: [{ name: 'id', kind: 'pk', x: 1390, y: 735 }, { name: 'asesor_id', kind: 'fk', x: 1390, y: 790 }] },
      { id: 'articulos_conocimiento', x: 260, y: 1040, attrs: [{ name: 'id', kind: 'pk', x: 105, y: 995 }, { name: 'slug', x: 105, y: 1050 }, { name: 'estado', x: 260, y: 1120 }] },
      { id: 'versiones_articulos_conocimiento', x: 760, y: 1040, attrs: [{ name: 'id', kind: 'pk', x: 760, y: 1125 }, { name: 'articulo_id', kind: 'fk', x: 935, y: 1085 }] },
      { id: 'conversaciones', x: 1220, y: 1040, attrs: [{ name: 'id', kind: 'pk', x: 1220, y: 1125 }, { name: 'cliente_id', kind: 'fk', x: 1370, y: 1095 }] },
      { id: 'mensajes', x: 1620, y: 1040, attrs: [{ name: 'id', kind: 'pk', x: 1765, y: 990 }, { name: 'conversacion_id', kind: 'fk', x: 1765, y: 1050 }, { name: 'cuerpo', x: 1620, y: 1125 }] }
    ],
    relationships: [
      { id: 'rc1', label: 'clasifica', x: 510, y: 230, links: [{ entity: 'etapas_oportunidades', card: '(1,1)' }, { entity: 'oportunidades_comerciales', card: '(0,N)' }] },
      { id: 'rc2', label: 'justifica', x: 1010, y: 230, links: [{ entity: 'oportunidades_comerciales', card: '(0,N)' }, { entity: 'motivos_perdida_oportunidad', card: '(0,1)' }] },
      { id: 'rc3', label: 'audita', x: 760, y: 360, links: [{ entity: 'oportunidades_comerciales', card: '(1,1)' }, { entity: 'historial_oportunidades', card: '(1,N)' }] },
      { id: 'rc4', label: 'solicita', x: 510, y: 380, links: [{ entity: 'oportunidades_comerciales', card: '(1,1)' }, { entity: 'solicitudes_autorizacion_comercial', card: '(0,N)' }] },
      { id: 'rc5', label: 'habilita', x: 1620, y: 380, links: [{ entity: 'registros_asistencia_citas', card: '(1,1)' }, { entity: 'pruebas_manejo', card: '(0,1)' }] },
      { id: 'rc6', label: 'reasigna', x: 510, y: 660, links: [{ entity: 'transferencias_expedientes', card: '(0,N)' }, { entity: 'oportunidades_comerciales', card: '(1,N)' }] },
      { id: 'rc7', label: 'recomienda', x: 990, y: 780, links: [{ entity: 'listas_espera_vehiculos', card: '(0,N)' }, { entity: 'comparaciones_comerciales', card: '(0,N)' }] },
      { id: 'rc8', label: 'versiona', x: 510, y: 1040, links: [{ entity: 'articulos_conocimiento', card: '(1,1)' }, { entity: 'versiones_articulos_conocimiento', card: '(1,N)' }] },
      { id: 'rc9', label: 'contiene', x: 1420, y: 1040, links: [{ entity: 'conversaciones', card: '(1,1)' }, { entity: 'mensajes', card: '(1,N)' }] },
      { id: 'rc10', label: 'vincula', x: 1220, y: 530, links: [{ entity: 'pruebas_manejo', card: '(0,N)' }, { entity: 'comparaciones_comerciales', card: '(0,N)' }] }
    ]
  }
];

function run() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const generated = [];

  for (const d of DIAGRAMS) {
    const svg = renderChenSvg(d);
    const dest = path.join(OUT_DIR, d.file);
    fs.writeFileSync(dest, svg, 'utf8');
    generated.push({ file: d.file, title: d.title, entities: d.entities.length, rels: d.relationships.length });
  }

  const indexMd = `# Índice de Diagramas Entidad-Relación (Notación Peter Chen)

Diagramas vectoriales generados desde el esquema PostgreSQL 3FN (\`database/01..07*.sql\`) mediante \`scripts/generate-der-svgs.mjs\`.

## Convención aplicada (Notación Peter Chen)
- **Rectángulo**: Entidad fuerte del esquema relacional PostgreSQL.
- **Rombo**: Relación semántica con verbo y cardinalidades \`(min,max)\`.
- **Óvalo rojo subrayado**: Clave Primaria (\`PK\`).
- **Óvalo azul discontinuo en cursiva**: Clave Foránea (\`FK\`).
- **Óvalo gris sólido**: Atributo descriptivo o único.

## Diagramas generados
| Archivo | Dominio | Entidades | Relaciones |
|---|---|---:|---:|
${generated.map((g) => `| [${g.file}](./${g.file}) | ${g.title} | ${g.entities} | ${g.rels} |`).join('\n')}

## Regeneración
\`\`\`bash
node scripts/generate-der-svgs.mjs
\`\`\`
`;
  fs.writeFileSync(path.join(OUT_DIR, 'INDICE_DER.md'), indexMd, 'utf8');
  console.log(`[der] Generados ${generated.length} diagramas Chen SVG e INDICE_DER.md en docs/der/.`);
}

run();
