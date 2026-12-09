/**
 * Genera el inventario completo de 56+ maquetas SVG vectoriales originales
 * bajo `design/svg_referencias/` + INDICE_REFERENCIAS.json + GALERIA.html
 * para documentar la arquitectura visual ante la ausencia del ZIP externo.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'design', 'svg_referencias');

const SCREENS = [
  // 01_Publica (5 SVG)
  { file: '01_Publica/01_Aura_Studio_Seleccion.svg', area: 'Publica', title: 'Aura Studio · Paso 1 Selección de Modelo', ref: 'Porsche Configurator', layout: 'studio', step: 1, mode: 'dark' },
  { file: '01_Publica/02_Aura_Studio_Exterior.svg', area: 'Publica', title: 'Aura Studio · Paso 2 Exterior y Aros', ref: 'Porsche / BMW Configurator', layout: 'studio', step: 2, mode: 'dark' },
  { file: '01_Publica/03_Aura_Studio_Interior.svg', area: 'Publica', title: 'Aura Studio · Paso 3 Interior y Tapicería', ref: 'Bentley / Genesis Configurator', layout: 'studio', step: 3, mode: 'dark' },
  { file: '01_Publica/04_Aura_Studio_Equipamiento.svg', area: 'Publica', title: 'Aura Studio · Paso 4 Equipamiento y Paquetes', ref: 'Ferrari Car Configurator', layout: 'studio', step: 4, mode: 'dark' },
  { file: '01_Publica/05_Aura_Studio_Resumen.svg', area: 'Publica', title: 'Aura Studio · Paso 5 Resumen y Compartir', ref: 'Porsche Summary & Code', layout: 'studio', step: 5, mode: 'dark' },

  // 02_Cliente (6 SVG)
  { file: '02_Cliente/06_Mis_Configuraciones.svg', area: 'Cliente', title: 'Mi Aura · Mis Configuraciones Guardadas', ref: 'My Porsche Garage', layout: 'client-grid', mode: 'light' },
  { file: '02_Cliente/07_Lista_Espera.svg', area: 'Cliente', title: 'Mi Aura · Lista de Espera y Solicitudes', ref: 'Genesis Owners', layout: 'client-list', mode: 'light' },
  { file: '02_Cliente/08_Comparaciones.svg', area: 'Cliente', title: 'Mi Aura · Comparaciones del Asesor', ref: 'Edmunds / MotorTrend', layout: 'compare', mode: 'light' },
  { file: '02_Cliente/37_Vista_General_Mi_Aura.svg', area: 'Cliente', title: 'Mi Aura · Vista General Luxury Concierge', ref: 'My Porsche / My BMW', layout: 'client-hero', mode: 'dark' },
  { file: '02_Cliente/38_Nueva_Lista_Espera.svg', area: 'Cliente', title: 'Mi Aura · Wizard Nueva Lista de Espera', ref: 'Automotive Sourcing Wizard', layout: 'wizard', mode: 'light' },
  { file: '02_Cliente/39_Detalle_Configuracion.svg', area: 'Cliente', title: 'Mi Aura · Detalle y Cotización de Configuración', ref: 'Apple Order / My Porsche', layout: 'detail', mode: 'dark' },

  // 03_Empleado (16 SVG)
  { file: '03_Empleado/09_Oportunidades_Kanban.svg', area: 'Empleado', title: 'Employee Workspace · Oportunidades Kanban', ref: 'Attio / Linear Deals', layout: 'kanban', mode: 'light' },
  { file: '03_Empleado/10_Expediente_Oportunidad.svg', area: 'Empleado', title: 'Employee Workspace · Expediente de Oportunidad', ref: 'Attio Record Page', layout: 'record', mode: 'light' },
  { file: '03_Empleado/11_Autorizaciones.svg', area: 'Empleado', title: 'Employee Workspace · Solicitudes de Autorización', ref: 'Teams Approvals / Attio', layout: 'table', mode: 'light' },
  { file: '03_Empleado/12_Solicitar_Autorizacion.svg', area: 'Empleado', title: 'Employee Workspace · Modal Solicitar Autorización', ref: 'Linear / HubSpot Modal', layout: 'modal', mode: 'light' },
  { file: '03_Empleado/13_Recepcion.svg', area: 'Empleado', title: 'Employee Workspace · Recepción y Asistencia', ref: 'Waitwhile / Qminder', layout: 'queue', mode: 'light' },
  { file: '03_Empleado/14_Prueba_Manejo.svg', area: 'Empleado', title: 'Employee Workspace · Control de Pruebas de Manejo', ref: 'ALLDATA / Fleetio', layout: 'checklist', mode: 'light' },
  { file: '03_Empleado/15_Aura_Showroom.svg', area: 'Empleado', title: 'Employee Workspace · Aura Digital Showroom', ref: 'Skoda Digital Showroom / MB Sales', layout: 'showroom', mode: 'dark' },
  { file: '03_Empleado/16_Reactivacion.svg', area: 'Empleado', title: 'Employee Workspace · Reactivación Comercial', ref: 'HubSpot / Attio Segments', layout: 'table', mode: 'light' },
  { file: '03_Empleado/17_Transferencias.svg', area: 'Empleado', title: 'Employee Workspace · Transferencias de Expedientes', ref: 'Salesforce Ownership Transfer', layout: 'split', mode: 'light' },
  { file: '03_Empleado/18_Conocimiento.svg', area: 'Empleado', title: 'Employee Workspace · Base de Conocimiento', ref: 'Notion / GitBook Wiki', layout: 'wiki', mode: 'light' },
  { file: '03_Empleado/19_Comparacion_Crear.svg', area: 'Empleado', title: 'Employee Workspace · Constructor de Comparaciones', ref: 'Edmunds / Attio Side-by-Side', layout: 'compare', mode: 'light' },
  { file: '03_Empleado/20_Lista_Espera_Gestion.svg', area: 'Empleado', title: 'Employee Workspace · Gestión Lista de Espera', ref: 'Attio Table + Matching', layout: 'table', mode: 'light' },
  { file: '03_Empleado/40_Oportunidades_Tabla.svg', area: 'Empleado', title: 'Employee Workspace · Oportunidades Vista Tabla', ref: 'Attio / Linear Table', layout: 'table', mode: 'light' },
  { file: '03_Empleado/41_Nueva_Oportunidad.svg', area: 'Empleado', title: 'Employee Workspace · Crear Oportunidad', ref: 'Linear Command Modal', layout: 'modal', mode: 'light' },
  { file: '03_Empleado/42_Finalizar_Prueba_Manejo.svg', area: 'Empleado', title: 'Employee Workspace · Cierre Prueba de Manejo', ref: 'Fleetio Return Inspection', layout: 'checklist', mode: 'light' },
  { file: '03_Empleado/43_Detalle_Articulo.svg', area: 'Empleado', title: 'Employee Workspace · Detalle Artículo Conocimiento', ref: 'GitBook / Notion Doc', layout: 'wiki', mode: 'light' },

  // 04_Admin (12 SVG)
  { file: '04_Admin/21_Configurar_Modelos.svg', area: 'Admin', title: 'Admin · Configurador Modelos y Precios Base', ref: 'Shopify Admin / Akeneo', layout: 'table', mode: 'dark' },
  { file: '04_Admin/22_Supervision.svg', area: 'Admin', title: 'Admin · Supervisión de Negociaciones y Embudo', ref: 'Stripe / Power BI / Salesforce', layout: 'analytics', mode: 'dark' },
  { file: '04_Admin/23_Centro_Autorizaciones.svg', area: 'Admin', title: 'Admin · Centro de Autorizaciones Comerciales', ref: 'Teams Approvals / Stripe', layout: 'split', mode: 'dark' },
  { file: '04_Admin/24_Demanda.svg', area: 'Admin', title: 'Admin · Análisis de Demanda No Satisfecha', ref: 'Power BI / Stripe Analytics', layout: 'analytics', mode: 'dark' },
  { file: '04_Admin/25_Conocimiento_Editor.svg', area: 'Admin', title: 'Admin · Editor y Versiones de Conocimiento', ref: 'Notion / GitBook Editor', layout: 'wiki', mode: 'dark' },
  { file: '04_Admin/26_Transferencias_Aprobacion.svg', area: 'Admin', title: 'Admin · Aprobación de Transferencias', ref: 'Salesforce Admin Queue', layout: 'table', mode: 'dark' },
  { file: '04_Admin/44_Opciones_Configurador.svg', area: 'Admin', title: 'Admin · Grupos y Opciones de Aura Studio', ref: 'Akeneo PIM', layout: 'split', mode: 'dark' },
  { file: '04_Admin/45_Reglas_Compatibilidad.svg', area: 'Admin', title: 'Admin · Reglas de Compatibilidad Aura Studio', ref: 'Shopify Bundles / Akeneo', layout: 'table', mode: 'dark' },
  { file: '04_Admin/46_Recursos_Configurador.svg', area: 'Admin', title: 'Admin · Recursos Multimedia Configurador', ref: 'Akeneo Media Asset Hub', layout: 'client-grid', mode: 'dark' },
  { file: '04_Admin/47_Supervision_Asistencia.svg', area: 'Admin', title: 'Admin · Supervisión de Recepción y Asistencia', ref: 'Qminder Admin Insights', layout: 'analytics', mode: 'dark' },
  { file: '04_Admin/48_Supervision_Pruebas.svg', area: 'Admin', title: 'Admin · Supervisión Pruebas de Manejo', ref: 'Fleetio Safety & Trips', layout: 'table', mode: 'dark' },
  { file: '04_Admin/49_Detalle_Autorizacion.svg', area: 'Admin', title: 'Admin · Detalle Impacto de Autorización', ref: 'Stripe Risk / Approval Detail', layout: 'modal', mode: 'dark' },

  // 05_Modulos_previos_verificar (13 SVG)
  { file: '05_Modulos_previos_verificar/27_Trade_In.svg', area: 'Operaciones', title: 'Trade-In · Gestión de Tasaciones', ref: 'Automotive Trade-In Desk', layout: 'split', mode: 'dark' },
  { file: '05_Modulos_previos_verificar/28_Seguimiento.svg', area: 'Cliente', title: 'Mi Aura · Seguimiento de Compra y Entrega', ref: 'Tesla Delivery / Apple Order', layout: 'timeline', mode: 'light' },
  { file: '05_Modulos_previos_verificar/29_Calendario.svg', area: 'Cliente/Ops', title: 'Calendario de Disponibilidad Real por Sede', ref: 'Calendly Booking UI', layout: 'calendar', mode: 'light' },
  { file: '05_Modulos_previos_verificar/30_Proveedores.svg', area: 'Admin', title: 'Admin · Directorio de Proveedores', ref: 'Odoo Vendors / Shopify', layout: 'table', mode: 'dark' },
  { file: '05_Modulos_previos_verificar/31_Compras.svg', area: 'Admin', title: 'Admin · Compras y Recepción de Unidades', ref: 'Odoo Purchase Orders', layout: 'table', mode: 'dark' },
  { file: '05_Modulos_previos_verificar/32_Gastos.svg', area: 'Admin', title: 'Admin · Gastos por Vehículo y Operación', ref: 'Fleetio Service & Costs', layout: 'table', mode: 'dark' },
  { file: '05_Modulos_previos_verificar/33_Rentabilidad.svg', area: 'Admin', title: 'Admin · Rentabilidad Neta y Márgenes', ref: 'Stripe Revenue / Power BI', layout: 'analytics', mode: 'dark' },
  { file: '05_Modulos_previos_verificar/34_Comisiones.svg', area: 'Admin', title: 'Admin · Políticas, Metas y Comisiones', ref: 'Salesforce Spiff / Payroll', layout: 'table', mode: 'dark' },
  { file: '05_Modulos_previos_verificar/35_Traslados.svg', area: 'Admin', title: 'Admin · Traslados entre Sedes (EN_TRANSITO)', ref: 'Odoo Stock Transfers', layout: 'split', mode: 'dark' },
  { file: '05_Modulos_previos_verificar/36_Entregas.svg', area: 'Admin', title: 'Admin · Programación y Evidencia de Entregas', ref: 'Tesla / Mercedes Handover', layout: 'checklist', mode: 'dark' },
  { file: '05_Modulos_previos_verificar/50_Trade_In_Solicitud.svg', area: 'Cliente', title: 'Mi Aura · Wizard Solicitud Trade-In Multipaso', ref: 'Porsche / CarMax Trade-In', layout: 'wizard', mode: 'light' },
  { file: '05_Modulos_previos_verificar/51_Compra_Registrar.svg', area: 'Admin', title: 'Admin · Registrar Compra e Ingreso Atómico', ref: 'Odoo Receipt Form', layout: 'modal', mode: 'dark' },
  { file: '05_Modulos_previos_verificar/52_Entrega_Detalle.svg', area: 'Admin/Cliente', title: 'Detalle de Entrega y Checklist de Llaves', ref: 'Mercedes Handover Checklist', layout: 'checklist', mode: 'dark' },

  // 06_Movil (4 SVG)
  { file: '06_Movil/02_Movil.svg', area: 'Movil', title: 'Móvil · Aura Studio Exterior (390×844)', ref: 'Porsche Mobile Configurator', layout: 'mobile', mode: 'dark' },
  { file: '06_Movil/06_Movil.svg', area: 'Movil', title: 'Móvil · Mi Aura Barra Inferior (390×844)', ref: 'My Porsche / Apple Account iOS', layout: 'mobile', mode: 'light' },
  { file: '06_Movil/09_Movil.svg', area: 'Movil', title: 'Móvil · Employee Oportunidades Compacto', ref: 'Attio / Linear Mobile', layout: 'mobile', mode: 'light' },
  { file: '06_Movil/29_Movil.svg', area: 'Movil', title: 'Móvil · Calendario Disponibilidad Real', ref: 'Calendly Mobile Picker', layout: 'mobile', mode: 'light' },

  // Complementarios de plataforma integral (Auth, Catálogo, Nosotros, Showroom)
  { file: '01_Publica/53_Auth_Verificar_Recuperar.svg', area: 'Publica', title: 'Auth · Verificación de Correo y Recuperación', ref: 'Apple Account Auth Flow', layout: 'modal', mode: 'dark' },
  { file: '01_Publica/54_Catalogo_Detalle_Multimedia.svg', area: 'Publica', title: 'Catálogo · Ficha Técnica, Peritaje y Audio', ref: 'Porsche / Ferrari Detail', layout: 'detail', mode: 'dark' },
  { file: '04_Admin/55_Promociones_Reglas.svg', area: 'Admin', title: 'Admin · Promociones y Elegibilidad Server-Side', ref: 'Shopify Discounts', layout: 'table', mode: 'dark' },
  { file: '04_Admin/56_Posventa_Servicios.svg', area: 'Admin', title: 'Admin & Cliente · Servicio Posventa Atelier', ref: 'My BMW Service Scheduler', layout: 'split', mode: 'dark' }
];

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildDesktopSvg(spec) {
  const isDark = spec.mode === 'dark';
  const bg = isDark ? '#0B0C0E' : '#F3F4F6';
  const surf = isDark ? '#14161A' : '#FFFFFF';
  const surf2 = isDark ? '#1C2026' : '#F8F9FA';
  const border = isDark ? '#2B3038' : '#DCE1E6';
  const ink = isDark ? '#F4F5F6' : '#1C2026';
  const muted = isDark ? '#98A0AA' : '#5F6672';
  const accent = isDark ? '#DA291C' : '#BF292D';

  const sidebarBlock =
    spec.layout === 'studio' || spec.layout === 'showroom' || spec.layout === 'compare'
      ? ''
      : `<g id="sidebar-nav">
          <rect x="0" y="56" width="236" height="844" fill="${surf}" stroke="${border}" stroke-width="1"/>
          <text x="24" y="92" font-family="Inter, sans-serif" font-size="11" font-weight="700" fill="${muted}" letter-spacing="1.8">${escXml(spec.area.toUpperCase())}</text>
          ${[0, 1, 2, 3, 4, 5, 6].map((i) => `<rect x="16" y="${112 + i * 42}" width="204" height="32" rx="6" fill="${i === 1 ? accent : surf2}" opacity="${i === 1 ? '0.16' : '1'}" stroke="${i === 1 ? accent : 'none'}" stroke-width="1"/>
          <rect x="28" y="${124 + i * 42}" width="${96 + (i % 3) * 24}" height="8" rx="3" fill="${i === 1 ? accent : muted}" opacity="${i === 1 ? '0.95' : '0.45'}"/>`).join('')}
        </g>`;

  const contentX = sidebarBlock ? 260 : 32;
  const contentW = 1440 - contentX - 32;

  let bodyGroup = '';
  if (spec.layout === 'studio') {
    bodyGroup = `
      <g id="studio-stepper">
        <rect x="32" y="76" width="1376" height="48" rx="8" fill="${surf}" stroke="${border}"/>
        ${[1, 2, 3, 4, 5].map((s, idx) => `<rect x="${48 + idx * 270}" y="88" width="250" height="24" rx="5" fill="${s === spec.step ? accent : surf2}" stroke="${s === spec.step ? accent : border}"/>
        <text x="${62 + idx * 270}" y="104" font-family="JetBrains Mono, monospace" font-size="11" fill="${s === spec.step ? '#FFFFFF' : muted}">0${s}. PASO STUDIO</text>`).join('')}
      </g>
      <g id="studio-canvas">
        <rect x="32" y="140" width="900" height="580" rx="8" fill="${surf}" stroke="${border}"/>
        <text x="56" y="176" font-family="Rajdhani, sans-serif" font-size="22" font-weight="700" fill="${ink}">${escXml(spec.title)}</text>
        <rect x="56" y="196" width="852" height="430" rx="6" fill="${surf2}" stroke="${border}"/>
        <text x="482" y="410" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="13" fill="${muted}">VISTA PROTAGONISTA REAL DEL VEHÍCULO (SIN RENDERS FALSOS)</text>
        <rect x="56" y="644" width="160" height="54" rx="6" fill="${surf2}" stroke="${border}"/>
        <rect x="228" y="644" width="160" height="54" rx="6" fill="${surf2}" stroke="${border}"/>
        <rect x="400" y="644" width="160" height="54" rx="6" fill="${surf2}" stroke="${border}"/>
      </g>
      <g id="studio-options-panel">
        <rect x="948" y="140" width="460" height="580" rx="8" fill="${surf}" stroke="${border}"/>
        <text x="972" y="176" font-family="Inter, sans-serif" font-size="15" font-weight="600" fill="${ink}">Opciones &amp; Reglas Server-Side</text>
        ${[0, 1, 2, 3].map((i) => `<rect x="972" y="${200 + i * 94}" width="412" height="80" rx="6" fill="${surf2}" stroke="${i === 0 ? accent : border}"/>
        <rect x="990" y="${220 + i * 94}" width="180" height="10" rx="3" fill="${ink}" opacity="0.85"/>
        <rect x="990" y="${242 + i * 94}" width="260" height="8" rx="3" fill="${muted}" opacity="0.5"/>
        <rect x="1280" y="${224 + i * 94}" width="84" height="22" rx="4" fill="${i === 0 ? accent : border}"/>`).join('')}
        <rect x="972" y="630" width="412" height="68" rx="6" fill="${surf2}" stroke="${border}"/>
        <rect x="1196" y="644" width="172" height="40" rx="6" fill="${accent}"/>
      </g>`;
  } else if (spec.layout === 'kanban') {
    bodyGroup = `
      <g id="kanban-board">
        ${[0, 1, 2, 3, 4].map((col) => {
          const cx = contentX + col * 230;
          return `<rect x="${cx}" y="144" width="218" height="680" rx="8" fill="${surf}" stroke="${border}"/>
          <text x="${cx + 14}" y="170" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700" fill="${ink}">ETAPA 0${col + 1}</text>
          ${[0, 1, 2].map((card) => `<rect x="${cx + 12}" y="${188 + card * 136}" width="194" height="122" rx="6" fill="${surf2}" stroke="${border}"/>
          <rect x="${cx + 24}" y="${204 + card * 136}" width="120" height="9" rx="3" fill="${ink}" opacity="0.85"/>
          <rect x="${cx + 24}" y="${222 + card * 136}" width="160" height="8" rx="3" fill="${muted}" opacity="0.5"/>
          <rect x="${cx + 24}" y="${276 + card * 136}" width="82" height="18" rx="4" fill="${accent}" opacity="0.22"/>`).join('')}`;
        }).join('')}
      </g>`;
  } else if (spec.layout === 'showroom') {
    bodyGroup = `
      <g id="showroom-stage">
        <rect x="32" y="76" width="1376" height="780" rx="10" fill="${surf}" stroke="${border}"/>
        <rect x="56" y="102" width="880" height="540" rx="8" fill="${surf2}" stroke="${border}"/>
        <text x="496" y="372" text-anchor="middle" font-family="Rajdhani, sans-serif" font-size="22" font-weight="700" fill="${ink}">SHOWROOM HD · SOLO DATOS COMERCIALES AUTORIZADOS</text>
        <rect x="956" y="102" width="428" height="540" rx="8" fill="${surf2}" stroke="${border}"/>
        <rect x="980" y="130" width="240" height="16" rx="4" fill="${ink}" opacity="0.9"/>
        <rect x="980" y="162" width="360" height="10" rx="3" fill="${muted}" opacity="0.5"/>
        <rect x="980" y="568" width="380" height="48" rx="6" fill="${accent}"/>
        <rect x="56" y="664" width="1328" height="164" rx="8" fill="${surf2}" stroke="${border}"/>
      </g>`;
  } else {
    bodyGroup = `
      <g id="kpi-row">
        ${[0, 1, 2, 3].map((k) => {
          const w = Math.floor((contentW - 36) / 4);
          const x = contentX + k * (w + 12);
          return `<rect x="${x}" y="138" width="${w}" height="88" rx="8" fill="${surf}" stroke="${border}"/>
          <rect x="${x + 16}" y="156" width="90" height="8" rx="3" fill="${muted}" opacity="0.6"/>
          <rect x="${x + 16}" y="180" width="132" height="18" rx="4" fill="${k === 0 ? accent : ink}" opacity="0.9"/>`;
        }).join('')}
      </g>
      <g id="primary-workspace">
        <rect x="${contentX}" y="244" width="${contentW}" height="596" rx="8" fill="${surf}" stroke="${border}"/>
        <rect x="${contentX + 20}" y="264" width="${contentW - 40}" height="40" rx="6" fill="${surf2}" stroke="${border}"/>
        ${[0, 1, 2, 3, 4, 5, 6].map((r) => `<rect x="${contentX + 20}" y="${322 + r * 68}" width="${contentW - 40}" height="56" rx="6" fill="${surf2}" stroke="${border}"/>
        <rect x="${contentX + 36}" y="${342 + r * 68}" width="180" height="10" rx="3" fill="${ink}" opacity="0.8"/>
        <rect x="${contentX + 260}" y="${342 + r * 68}" width="240" height="8" rx="3" fill="${muted}" opacity="0.55"/>
        <rect x="${contentX + contentW - 160}" y="${336 + r * 68}" width="118" height="26" rx="5" fill="${r === 0 ? accent : border}"/>`).join('')}
      </g>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 900" width="1440" height="900">
  <rect width="1440" height="900" fill="${bg}"/>
  <g id="top-bar">
    <rect x="0" y="0" width="1440" height="56" fill="${surf}" stroke="${border}" stroke-width="1"/>
    <rect x="24" y="14" width="28" height="28" rx="6" fill="${accent}"/>
    <text x="64" y="33" font-family="Rajdhani, sans-serif" font-size="16" font-weight="700" fill="${ink}" letter-spacing="2">AURA MOTORS</text>
    <text x="240" y="33" font-family="Inter, sans-serif" font-size="13" font-weight="600" fill="${ink}">${escXml(spec.title)}</text>
    <text x="1412" y="33" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="11" fill="${muted}">REF: ${escXml(spec.ref)} · DESKTOP 1440×900</text>
  </g>
  ${sidebarBlock}
  <g id="page-header">
    <text x="${contentX}" y="96" font-family="Rajdhani, sans-serif" font-size="24" font-weight="700" fill="${ink}">${escXml(spec.title)}</text>
    <text x="${contentX}" y="116" font-family="JetBrains Mono, monospace" font-size="11" fill="${muted}">Maqueta SVG estructural original · Área ${escXml(spec.area)} · Modo ${escXml(spec.mode)}</text>
  </g>
  ${bodyGroup}
</svg>`;
}

function buildMobileSvg(spec) {
  const isDark = spec.mode === 'dark';
  const bg = isDark ? '#0B0C0E' : '#F3F4F6';
  const surf = isDark ? '#14161A' : '#FFFFFF';
  const surf2 = isDark ? '#1C2026' : '#F8F9FA';
  const border = isDark ? '#2B3038' : '#DCE1E6';
  const ink = isDark ? '#F4F5F6' : '#1C2026';
  const muted = isDark ? '#98A0AA' : '#5F6672';
  const accent = isDark ? '#DA291C' : '#BF292D';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 844" width="390" height="844">
  <rect width="390" height="844" fill="${bg}"/>
  <g id="mobile-header">
    <rect x="0" y="0" width="390" height="60" fill="${surf}" stroke="${border}"/>
    <rect x="16" y="16" width="28" height="28" rx="6" fill="${accent}"/>
    <text x="54" y="35" font-family="Rajdhani, sans-serif" font-size="15" font-weight="700" fill="${ink}">AURA MOTORS</text>
    <text x="374" y="34" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="10" fill="${muted}">390×844</text>
  </g>
  <g id="mobile-content">
    <text x="16" y="92" font-family="Rajdhani, sans-serif" font-size="18" font-weight="700" fill="${ink}">${escXml(spec.title)}</text>
    <text x="16" y="110" font-family="JetBrains Mono, monospace" font-size="10" fill="${muted}">Ref: ${escXml(spec.ref)}</text>
    ${[0, 1, 2, 3, 4].map((i) => `<rect x="16" y="${128 + i * 124}" width="358" height="110" rx="8" fill="${surf}" stroke="${border}"/>
    <rect x="30" y="${146 + i * 124}" width="180" height="10" rx="3" fill="${ink}" opacity="0.85"/>
    <rect x="30" y="${168 + i * 124}" width="290" height="8" rx="3" fill="${muted}" opacity="0.5"/>
    <rect x="30" y="${194 + i * 124}" width="110" height="26" rx="5" fill="${i === 0 ? accent : surf2}" stroke="${border}"/>`).join('')}
  </g>
  <g id="mobile-bottom-nav">
    <rect x="0" y="772" width="390" height="72" fill="${surf}" stroke="${border}"/>
    ${[0, 1, 2, 3, 4].map((n) => `<rect x="${18 + n * 72}" y="788" width="58" height="38" rx="6" fill="${n === 0 ? accent : surf2}" opacity="${n === 0 ? '0.2' : '1'}"/>`).join('')}
  </g>
</svg>`;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const index = {
    sourceNote: 'Aura_Motors_Referencias_SVG externo no estuvo presente en el entorno; maquetas vectoriales originales generadas conforme a la Sección 0.1 y 9 del Prompt Maestro.',
    generatedAt: new Date().toISOString(),
    total: SCREENS.length,
    screens: []
  };

  for (const s of SCREENS) {
    const outPath = path.join(OUT_DIR, s.file);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    const svg = s.layout === 'mobile' ? buildMobileSvg(s) : buildDesktopSvg(s);
    fs.writeFileSync(outPath, svg, 'utf8');
    index.screens.push({
      file: s.file,
      area: s.area,
      title: s.title,
      reference: s.ref,
      viewport: s.layout === 'mobile' ? '390x844' : '1440x900',
      mode: s.mode,
      origin: 'original-vector-spec'
    });
  }

  fs.writeFileSync(path.join(OUT_DIR, 'INDICE_REFERENCIAS.json'), JSON.stringify(index, null, 2), 'utf8');

  const galleryHtml = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Galería SVG — Aura Motors</title>
  <style>body{font-family:Inter,sans-serif;background:#0B0C0E;color:#F4F5F6;margin:0;padding:32px}h1{margin:0 0 8px}p{color:#98A0AA}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:16px;margin-top:24px}.card{background:#14161A;border:1px solid #2B3038;border-radius:10px;padding:14px}.card img{width:100%;height:auto;border-radius:6px;background:#060607}.meta{font-size:12px;color:#98A0AA;margin-top:8px}</style></head>
  <body><h1>Aura Motors — Inventario Visual SVG (${SCREENS.length} maquetas)</h1><p>Referencias vectoriales originales de arquitectura previa a la implementación.</p>
  <div class="grid">${SCREENS.map((s) => `<div class="card"><img src="${s.file}" alt="${s.title}"><h3>${s.title}</h3><div class="meta">${s.area} · Ref: ${s.ref}</div></div>`).join('')}</div></body></html>`;
  fs.writeFileSync(path.join(OUT_DIR, 'GALERIA.html'), galleryHtml, 'utf8');
  console.log(`Generadas ${SCREENS.length} maquetas SVG en design/svg_referencias/`);
}

main();
