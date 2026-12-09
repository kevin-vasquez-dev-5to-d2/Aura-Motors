/**
 * AURA MOTORS — CATÁLOGOS DE REFERENCIA Y EXTENSIONES NORMALIZADAS 3FN
 * Solo define catálogos del dominio (Aura Studio basado en modelos reales, etapas,
 * políticas de comisión, categorías de gasto y artículos de conocimiento).
 * NO crea usuarios ficticios, contraseñas ni tokens.
 */
import { appointmentLabelFromEnumOrLabel, appointmentEnumFromLabelOrCode } from './services/util.js';

export function buildExtendedReferenceSeeds(vehicles = []) {
  const findVeh = (brand, modelPart) =>
    vehicles.find((v) => v.brand.toLowerCase() === brand.toLowerCase() && v.model.toLowerCase().includes(modelPart.toLowerCase()));

  const prado = findVeh('Toyota', 'Prado');
  const gt3 = findVeh('Porsche', '911');
  const gle = findVeh('Mercedes-Benz', 'GLE');
  const hilux = findVeh('Toyota', 'Hilux');

  const studioModels = [
    {
      id: 'st_mod_prado',
      code: 'CFG-PRADO-2025',
      vehicleId: prado?.id || 'veh_04',
      brand: 'Toyota',
      model: 'Land Cruiser Prado',
      version: 'TXL 2.8 D-4D',
      year: 2025,
      condition: 'Nuevo',
      currency: 'RD',
      basePriceRd: prado?.priceNumeric || 5850000,
      image: prado?.image || '/src/assets/images/toyota_prado_txl_1794259287371.jpg',
      gallery: [
        prado?.image || '/src/assets/images/toyota_prado_txl_1794259287371.jpg',
        '/src/assets/images/nosotros_suv_architecture_1795490464725.jpg',
        '/src/assets/images/nosotros_interior_craft_1795489127008.jpg'
      ],
      availabilityNote: 'Disponible en Atelier Piantini / Encargo configurable',
      active: true
    },
    {
      id: 'st_mod_gt3rs',
      code: 'CFG-911-GT3RS',
      vehicleId: gt3?.id || 'veh_12',
      brand: 'Porsche',
      model: '911',
      version: 'GT3 RS Weissach',
      year: 2025,
      condition: 'Nuevo',
      currency: 'RD',
      basePriceRd: gt3?.priceNumeric || 19850000,
      image: gt3?.image || '/src/assets/images/porsche_911_gt3rs_1794259292474.jpg',
      gallery: [
        gt3?.image || '/src/assets/images/porsche_911_gt3rs_1794259292474.jpg',
        '/src/assets/images/nosotros_aero_detail_1795489128159.jpg',
        '/src/assets/images/nosotros_cockpit_wheel_1795489126980.jpg'
      ],
      availabilityNote: 'Unidad en Atelier Santo Domingo · Pedido Weissach',
      active: true
    },
    {
      id: 'st_mod_gle450',
      code: 'CFG-GLE450-AMG',
      vehicleId: gle?.id || 'veh_11',
      brand: 'Mercedes-Benz',
      model: 'GLE 450',
      version: '4MATIC AMG Line',
      year: 2024,
      condition: 'Usado',
      currency: 'RD',
      basePriceRd: gle?.priceNumeric || 5850000,
      image: gle?.image || '/src/assets/images/mercedes_gle_suv_1794259292066.jpg',
      gallery: [
        gle?.image || '/src/assets/images/mercedes_gle_suv_1794259292066.jpg',
        '/src/assets/images/nosotros_detail_steering_1795490465525.jpg'
      ],
      availabilityNote: 'Accesorios oficiales autorizados para unidad certificada',
      active: true
    },
    {
      id: 'st_mod_hilux',
      code: 'CFG-HILUX-SR5',
      vehicleId: hilux?.id || 'veh_03',
      brand: 'Toyota',
      model: 'Hilux',
      version: 'SR5 4x4 2.8 D-4D',
      year: 2025,
      condition: 'Nuevo',
      currency: 'RD',
      basePriceRd: hilux?.priceNumeric || 3450000,
      image: hilux?.image || '/src/assets/images/toyota_hilux_truck_1794259286378.jpg',
      gallery: [
        hilux?.image || '/src/assets/images/toyota_hilux_truck_1794259286378.jpg',
        '/src/assets/images/nosotros_horizon_road_1795489128321.jpg'
      ],
      availabilityNote: 'Disponible en Santo Domingo · Accesorios 4x4',
      active: true
    }
  ];

  const studioOptionGroups = [
    { id: 'grp_ext_paint', code: 'EXT_PINTURA', name: 'Acabado Exterior / Color de Carrocería', stage: 'EXTERIOR', minSelect: 1, maxSelect: 1, order: 1, active: true },
    { id: 'grp_ext_wheels', code: 'EXT_AROS', name: 'Juego de Aros y Neumáticos', stage: 'EXTERIOR', minSelect: 1, maxSelect: 1, order: 2, active: true },
    { id: 'grp_int_trim', code: 'INT_TAPICERIA', name: 'Tapicería y Acabados de Cabina', stage: 'INTERIOR', minSelect: 1, maxSelect: 1, order: 3, active: true },
    { id: 'grp_equip', code: 'EQUIP_PAQUETES', name: 'Tecnología, Protección y Equipamiento Atelier', stage: 'EQUIPAMIENTO', minSelect: 0, maxSelect: 4, order: 4, active: true }
  ];

  const studioOptions = [
    // Pintura
    { id: 'opt_paint_obsidian', groupId: 'grp_ext_paint', code: 'PNT_OBSIDIAN', name: 'Negro Obsidiana Metálico', description: 'Acabado profundo con sellador cerámico de fábrica.', swatchHex: '#121316', active: true },
    { id: 'opt_paint_pearl', groupId: 'grp_ext_paint', code: 'PNT_PEARL', name: 'Blanco Perla Nacarado', description: 'Pintura tricapa de alta reflectividad solar.', swatchHex: '#F3F4F6', active: true },
    { id: 'opt_paint_rosso', groupId: 'grp_ext_paint', code: 'PNT_ROSSO', name: 'Rojo Carmín Atelier', description: 'Tono deportivo de edición especial.', swatchHex: '#BF292D', active: true },
    // Aros
    { id: 'opt_rim_std', groupId: 'grp_ext_wheels', code: 'ARO_18_STD', name: 'Aros Aleación 18" Serie Atelier', description: 'Equilibrio óptimo entre confort urbano y pista.', swatchHex: '#7A7F88', active: true },
    { id: 'opt_rim_forged20', groupId: 'grp_ext_wheels', code: 'ARO_20_FORGED', name: 'Aros Forjados 20" Bitono Satinado', description: 'Menor masa no suspendida y diseño deportivo.', swatchHex: '#373D46', active: true },
    { id: 'opt_rim_track21', groupId: 'grp_ext_wheels', code: 'ARO_21_MAG', name: 'Aros Magnesio Forjado 20/21" Weissach', description: 'Exclusivos para configuración de circuito.', swatchHex: '#D4A94B', active: true },
    // Interior
    { id: 'opt_int_black', groupId: 'grp_int_trim', code: 'INT_CUERO_NEGRO', name: 'Cuero Genuino Negro / Costura Grafito', description: 'Asientos eléctricos climatizados con memoria.', swatchHex: '#18181B', active: true },
    { id: 'opt_int_cognac', groupId: 'grp_int_trim', code: 'INT_CUERO_COGNAC', name: 'Cuero Nappa Cognac / Inserciones Nogal', description: 'Tapicería artesanal en tono terracota cálido.', swatchHex: '#8C4A27', active: true },
    { id: 'opt_int_alcantara', groupId: 'grp_int_trim', code: 'INT_RACE_TEX', name: 'Race-Tex / Alcantara & Carbono Mate', description: 'Agarre lateral de competición con volante Alcantara.', swatchHex: '#2A2C32', active: true },
    // Equipamiento
    { id: 'opt_eq_ppf', groupId: 'grp_equip', code: 'EQ_PPF_FULL', name: 'Blindaje Estético PPF Frontal + Cerámico', description: 'Película autorregenerativa contra gravilla y UV.', swatchHex: null, active: true },
    { id: 'opt_eq_audio', groupId: 'grp_equip', code: 'EQ_AUDIO_SURROUND', name: 'Sistema Acústico Surround Premium', description: 'Calibración multicanal de alta fidelidad.', swatchHex: null, active: true },
    { id: 'opt_eq_4x4kit', groupId: 'grp_equip', code: 'EQ_EXPEDITION_4X4', name: 'Paquete Expedición (Snorkel, Bedliner & Winch)', description: 'Preparación certificada para terreno dominicano.', swatchHex: null, active: true },
    { id: 'opt_eq_chrono', groupId: 'grp_equip', code: 'EQ_TRACK_TELEMETRY', name: 'Paquete Chrono & Frenos Carbocerámicos', description: 'Optimización de frenado repetitivo en pista.', swatchHex: null, active: true }
  ];

  // Asignación por modelo configurable con precios reales en RD$
  const studioModelOptions = [
    // Prado
    { modelId: 'st_mod_prado', optionId: 'opt_paint_pearl', priceRd: 0, isDefault: true, available: true },
    { modelId: 'st_mod_prado', optionId: 'opt_paint_obsidian', priceRd: 95000, isDefault: false, available: true },
    { modelId: 'st_mod_prado', optionId: 'opt_rim_std', priceRd: 0, isDefault: true, available: true },
    { modelId: 'st_mod_prado', optionId: 'opt_rim_forged20', priceRd: 245000, isDefault: false, available: true },
    { modelId: 'st_mod_prado', optionId: 'opt_int_black', priceRd: 0, isDefault: true, available: true },
    { modelId: 'st_mod_prado', optionId: 'opt_int_cognac', priceRd: 185000, isDefault: false, available: true },
    { modelId: 'st_mod_prado', optionId: 'opt_eq_ppf', priceRd: 165000, isDefault: false, available: true },
    { modelId: 'st_mod_prado', optionId: 'opt_eq_audio', priceRd: 140000, isDefault: false, available: true },
    { modelId: 'st_mod_prado', optionId: 'opt_eq_4x4kit', priceRd: 220000, isDefault: false, available: true },

    // Porsche 911 GT3 RS
    { modelId: 'st_mod_gt3rs', optionId: 'opt_paint_pearl', priceRd: 0, isDefault: true, available: true },
    { modelId: 'st_mod_gt3rs', optionId: 'opt_paint_rosso', priceRd: 420000, isDefault: false, available: true },
    { modelId: 'st_mod_gt3rs', optionId: 'opt_paint_obsidian', priceRd: 210000, isDefault: false, available: true },
    { modelId: 'st_mod_gt3rs', optionId: 'opt_rim_forged20', priceRd: 0, isDefault: true, available: true },
    { modelId: 'st_mod_gt3rs', optionId: 'opt_rim_track21', priceRd: 980000, isDefault: false, available: true },
    { modelId: 'st_mod_gt3rs', optionId: 'opt_int_alcantara', priceRd: 0, isDefault: true, available: true },
    { modelId: 'st_mod_gt3rs', optionId: 'opt_int_black', priceRd: 260000, isDefault: false, available: true },
    { modelId: 'st_mod_gt3rs', optionId: 'opt_eq_ppf', priceRd: 240000, isDefault: false, available: true },
    { modelId: 'st_mod_gt3rs', optionId: 'opt_eq_chrono', priceRd: 790000, isDefault: false, available: true },

    // Mercedes GLE 450
    { modelId: 'st_mod_gle450', optionId: 'opt_paint_obsidian', priceRd: 0, isDefault: true, available: true },
    { modelId: 'st_mod_gle450', optionId: 'opt_rim_forged20', priceRd: 0, isDefault: true, available: true },
    { modelId: 'st_mod_gle450', optionId: 'opt_int_black', priceRd: 0, isDefault: true, available: true },
    { modelId: 'st_mod_gle450', optionId: 'opt_int_cognac', priceRd: 195000, isDefault: false, available: true },
    { modelId: 'st_mod_gle450', optionId: 'opt_eq_ppf', priceRd: 155000, isDefault: false, available: true },
    { modelId: 'st_mod_gle450', optionId: 'opt_eq_audio', priceRd: 120000, isDefault: false, available: true },

    // Hilux SR5
    { modelId: 'st_mod_hilux', optionId: 'opt_paint_pearl', priceRd: 0, isDefault: true, available: true },
    { modelId: 'st_mod_hilux', optionId: 'opt_paint_obsidian', priceRd: 65000, isDefault: false, available: true },
    { modelId: 'st_mod_hilux', optionId: 'opt_rim_std', priceRd: 0, isDefault: true, available: true },
    { modelId: 'st_mod_hilux', optionId: 'opt_rim_forged20', priceRd: 165000, isDefault: false, available: true },
    { modelId: 'st_mod_hilux', optionId: 'opt_int_black', priceRd: 0, isDefault: true, available: true },
    { modelId: 'st_mod_hilux', optionId: 'opt_eq_ppf', priceRd: 115000, isDefault: false, available: true },
    { modelId: 'st_mod_hilux', optionId: 'opt_eq_4x4kit', priceRd: 195000, isDefault: false, available: true }
  ];

  // Reglas de compatibilidad reales validadas en servidor
  const studioCompatibilityRules = [
    {
      id: 'rule_gt3_track_chrono',
      modelId: 'st_mod_gt3rs',
      sourceOptionId: 'opt_rim_track21',
      targetOptionId: 'opt_eq_chrono',
      ruleType: 'REQUIERE',
      message: 'Los aros de magnesio 20/21" Weissach requieren el Paquete Chrono & Frenos Carbocerámicos.'
    },
    {
      id: 'rule_prado_4x4_wheels',
      modelId: 'st_mod_prado',
      sourceOptionId: 'opt_eq_4x4kit',
      targetOptionId: 'opt_rim_forged20',
      ruleType: 'INCOMPATIBLE',
      message: 'El Paquete Expedición 4x4 no es compatible con Aros 20" Satinados de perfil bajo.'
    }
  ];

  const expenseCategories = [
    { id: 'cat_exp_transp', name: 'Transporte y Aduana', directVehicle: true },
    { id: 'cat_exp_prep', name: 'Preparación Estética / Detailing', directVehicle: true },
    { id: 'cat_exp_mech', name: 'Mantenimiento y Mecánica', directVehicle: true },
    { id: 'cat_exp_docs', name: 'Documentación y Traspaso', directVehicle: true },
    { id: 'cat_exp_sede', name: 'Gasto Operativo de Sede', directVehicle: false }
  ];

  const commissionPolicies = [
    { id: 'pol_std', name: 'Política Estándar Atelier 2.5%', pct: 2.5, fixedBonusRd: 0, active: true },
    { id: 'pol_lux', name: 'Política Gama Superdeportivos / Luxury 3.0%', pct: 3.0, fixedBonusRd: 15000, active: true }
  ];

  const opportunityLossReasons = [
    { id: 'loss_budget', code: 'PRECIO_PRESUPUESTO', name: 'Fuera de presupuesto / Diferencia de precio', active: true },
    { id: 'loss_stock', code: 'NO_DISPONIBLE', name: 'Unidad, versión o color no disponible', active: true },
    { id: 'loss_fin', code: 'FINANCIAMIENTO_NO_APROBADO', name: 'Condiciones financieras no favorables', active: true },
    { id: 'loss_comp', code: 'COMPRA_COMPETENCIA', name: 'Adquirió en otro concesionario', active: true },
    { id: 'loss_post', code: 'POSTERGADA', name: 'Decisión postergada por el cliente', active: true }
  ];

  const testDriveChecklistCatalog = [
    { id: 'chk_lic', category: 'Seguridad', name: 'Verificación licencia de conducir vigente y seguro de prueba', order: 1 },
    { id: 'chk_ext', category: 'Exterior', name: 'Inspección visual de carrocería, cristales y aros', order: 2 },
    { id: 'chk_dash', category: 'Interior', name: 'Tablero sin testigos de advertencia encendidos', order: 3 },
    { id: 'chk_safety', category: 'Seguridad', name: 'Cinturones, presión de neumáticos y kit de emergencia', order: 4 }
  ];

  const knowledgeCategories = [
    { id: 'kcat_pol', name: 'Políticas Comerciales', description: 'Normativa oficial de reservas, descuentos y entregas en RD' },
    { id: 'kcat_tech', name: 'Fichas y Motorizaciones', description: 'Guías LPi, Diésel D-4D, Híbridos e inspección de 150 puntos' },
    { id: 'kcat_fin', name: 'Financiamiento Referencial', description: 'Parámetros informativos, tasas y requisitos bancarios' }
  ];

  const knowledgeArticles = [
    {
      id: 'art_reservas',
      categoryId: 'kcat_pol',
      title: 'Política Oficial de Reservas y Expiración de Unidades',
      slug: 'politica-reservas-expiracion',
      status: 'PUBLICADO',
      version: 1,
      content: 'Toda reserva confirmada aparta la unidad por el plazo acordado (máximo estándar 7 días calendario). No está permitido generar dos reservas activas simultáneas sobre un mismo vehículo ni reservar unidades marcadas como Vendidas o En Tránsito. La reserva comercial es independiente de las citas ordinarias de Visita Privada o Prueba de Manejo.',
      versions: [
        { version: 1, editorName: 'Sistema Editorial Aura Motors', content: 'Toda reserva confirmada aparta la unidad por el plazo acordado (máximo estándar 7 días calendario).', createdAt: new Date().toISOString() }
      ],
      publishedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: 'art_peritaje',
      categoryId: 'kcat_tech',
      title: 'Protocolo Aura Certified Selection (150 Puntos)',
      slug: 'protocolo-peritaje-150-puntos',
      status: 'PUBLICADO',
      version: 1,
      content: 'Las unidades usadas certificadas pasan por verificación de chasis, espesor de pintura, escaneo OBD2 y prueba de compresión de motor. Solo un Inspector Técnico o Administrador autorizado emite la certificación tras completar el checklist real.',
      versions: [
        { version: 1, editorName: 'Sistema Editorial Aura Motors', content: 'Las unidades usadas certificadas pasan por verificación de chasis, espesor de pintura, escaneo OBD2 y prueba de compresión de motor.', createdAt: new Date().toISOString() }
      ],
      publishedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: 'art_descuentos',
      categoryId: 'kcat_pol',
      title: 'Escalamiento de Descuentos y Autorizaciones Comerciales',
      slug: 'autorizaciones-descuentos-comerciales',
      status: 'PUBLICADO',
      version: 1,
      content: 'Cualquier descuento extraordinario o condición especial por encima de tarifa requiere solicitud formal al Centro de Autorizaciones indicando la operación vinculada, valor original, valor solicitado y justificación. El asesor solicitante no puede autoaprobar su propia solicitud.',
      versions: [
        { version: 1, editorName: 'Sistema Editorial Aura Motors', content: 'Cualquier descuento extraordinario requiere aprobación administrativa trazada en bitácora.', createdAt: new Date().toISOString() }
      ],
      publishedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
  ];

  return {
    studioModels,
    studioOptionGroups,
    studioOptions,
    studioModelOptions,
    studioCompatibilityRules,
    expenseCategories,
    commissionPolicies,
    opportunityLossReasons,
    testDriveChecklistCatalog,
    knowledgeCategories,
    knowledgeArticles
  };
}

export function ensureExtendedCollections(db) {
  if (!db) return false;
  let changed = false;

  const seeds = buildExtendedReferenceSeeds(db.vehicles || []);
  const arrayDefaults = {
    emailVerificationTokens: [],
    favorites: [],
    brandSubscriptions: [],
    vehicleAlerts: [],
    priceHistory: [],
    tradeIns: [],
    quotes: [],
    conversations: [],
    messages: [],
    suppliers: [],
    purchases: [],
    expenses: [],
    transfers: [],
    employeeGoals: [],
    promotions: [],
    commissions: [],
    operations: [],
    deliveries: [],
    aftersales: [],
    commercialDocs: [],
    vehicleAudios: [],
    vehicleVideos: [],
    clientConfigurations: [],
    configShareTokens: [],
    opportunities: [],
    waitlist: [],
    advisorComparisons: [],
    authorizations: [],
    attendanceRecords: [],
    testDrives: [],
    fileTransfers: [],
    knowledgeFavorites: [],
    reactivationDismissals: []
  };

  for (const [key, defVal] of Object.entries(arrayDefaults)) {
    if (!Array.isArray(db[key])) {
      db[key] = defVal;
      changed = true;
    }
  }

  const seedCollections = {
    studioModels: seeds.studioModels,
    studioOptionGroups: seeds.studioOptionGroups,
    studioOptions: seeds.studioOptions,
    studioModelOptions: seeds.studioModelOptions,
    studioCompatibilityRules: seeds.studioCompatibilityRules,
    expenseCategories: seeds.expenseCategories,
    commissionPolicies: seeds.commissionPolicies,
    opportunityLossReasons: seeds.opportunityLossReasons,
    testDriveChecklistCatalog: seeds.testDriveChecklistCatalog,
    knowledgeCategories: seeds.knowledgeCategories,
    knowledgeArticles: seeds.knowledgeArticles
  };

  for (const [key, seedVal] of Object.entries(seedCollections)) {
    if (!Array.isArray(db[key]) || db[key].length === 0) {
      db[key] = seedVal;
      changed = true;
    }
  }

  // Normalizar tipos de cita existentes de forma segura (Corrección 3.3)
  (db.appointments || []).forEach((a) => {
    const label = appointmentLabelFromEnumOrLabel(a.typeCode || a.type);
    const code = appointmentEnumFromLabelOrCode(a.typeCode || a.type, { allowReservation: true }) || 'VISITA_PRIVADA';
    if (a.type !== label || a.typeCode !== code) {
      a.type = label;
      a.typeCode = code;
      changed = true;
    }
  });

  // Asegurar arreglo de media en vehículos
  (db.vehicles || []).forEach((v) => {
    if (!Array.isArray(v.audios)) {
      v.audios = [];
      changed = true;
    }
    if (!Array.isArray(v.videos)) {
      v.videos = [];
      changed = true;
    }
  });

  return changed;
}
