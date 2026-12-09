import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import {
  hashPassword,
  normalizeRoleCode,
  ROLES_CATALOG,
  PERMISSIONS_CATALOG,
  ROLE_PERMISSIONS
} from './auth.js';
import { ensureExtendedCollections } from './extended-seeds.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_PATH = path.join(__dirname, 'data', 'aura_db.json');

function id(prefix) {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}

function daysAgoIso(days, hour = 14) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 15, 0, 0);
  return d.toISOString();
}

function daysAheadIso(days, hour = 11) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
}

function buildRbacSchemaTables() {
  return {
    roles: Object.values(ROLES_CATALOG),
    permisos: PERMISSIONS_CATALOG,
    rolPermisos: ROLE_PERMISSIONS
  };
}

function createInitialData() {
  const vehicles = [
    {
      id: 'veh_01',
      sku: 'AM-2022-01',
      vin: 'KMHL14JA4NA104821',
      title: 'Hyundai Sonata LF 2.0 LPi Smart',
      brand: 'Hyundai',
      model: 'Sonata',
      year: 2022,
      priceNumeric: 845000,
      mileageNumeric: 34200,
      mileageText: '34,200 km',
      power: '155 CV / 196 Nm',
      transmission: 'Automática Shiftronic 6 Vel.',
      category: 'Usado',
      bodyType: 'sedan',
      location: 'Santo Domingo',
      traction: 'Delantera FWD',
      fuel: 'Gas Licuado LPi (Original de Fábrica)',
      capacity: '5 Pasajeros Cómodos',
      status: 'Disponible',
      published: true,
      featured: true,
      inspectionCertified: true,
      inspectionScore: 148,
      views: 342,
      image: '/src/assets/images/hyundai_sonata_lf_1794259285846.jpg',
      gallery: ['/src/assets/images/hyundai_sonata_lf_1794259285846.jpg'],
      description: 'El sedán por excelencia de República Dominicana. Motor 2.0L a gas LPi original de fábrica de altísimo rendimiento y mínimo costo por kilómetro. Interior espacioso en piel negra, pantalla táctil con Apple CarPlay/Android Auto, cámara de reversa y llave inteligente.',
      createdAt: daysAgoIso(25),
      updatedAt: daysAgoIso(2)
    },
    {
      id: 'veh_02',
      sku: 'AM-2021-02',
      vin: 'JTDKTUD32M5901142',
      title: 'Toyota Vitz F 1.3L VVT-i Eco',
      brand: 'Toyota',
      model: 'Vitz',
      year: 2021,
      priceNumeric: 625000,
      mileageNumeric: 38500,
      mileageText: '38,500 km',
      power: '99 CV VVT-i',
      transmission: 'Automática Super CVT-i',
      category: 'Usado',
      bodyType: 'compacto',
      location: 'Santiago',
      traction: 'Delantera FWD',
      fuel: 'Gasolina (22 km / litro)',
      capacity: '5 Pasajeros',
      status: 'Disponible',
      published: true,
      featured: false,
      inspectionCertified: true,
      inspectionScore: 147,
      views: 289,
      image: '/src/assets/images/toyota_vitz_hatch_1794259286877.jpg',
      gallery: ['/src/assets/images/toyota_vitz_hatch_1794259286877.jpg'],
      description: 'El hatchback más querido y buscado en República Dominicana por su legendaria fiabilidad japonesa. Motor 1.3L de mínimo consumo, aire acondicionado congelando, cámara de retroceso, 5 puertas y facilidad insuperable de estacionamiento.',
      createdAt: daysAgoIso(22),
      updatedAt: daysAgoIso(4)
    },
    {
      id: 'veh_03',
      sku: 'AM-2025-03',
      vin: 'MROKA3CD101288403',
      title: 'Toyota Hilux SR5 4x4 2.8 D-4D Doble Cabina',
      brand: 'Toyota',
      model: 'Hilux',
      year: 2025,
      priceNumeric: 3450000,
      mileageNumeric: 0,
      mileageText: '0 km',
      power: '204 CV / 500 Nm',
      transmission: 'Automática Secuencial 6 Vel.',
      category: 'Nuevo',
      bodyType: 'pickup camioneta',
      location: 'Santo Domingo',
      traction: '4x4 con Bloqueo y Reductora',
      fuel: 'Diésel 2.8 D-4D Turbo',
      capacity: '5 Pasajeros · 1 Ton Carga',
      status: 'Disponible',
      published: true,
      featured: true,
      inspectionCertified: true,
      inspectionScore: 150,
      views: 518,
      image: '/src/assets/images/toyota_hilux_truck_1794259286378.jpg',
      gallery: ['/src/assets/images/toyota_hilux_truck_1794259286378.jpg'],
      description: 'La camioneta pickup insustituible en República Dominicana. Tracción 4x4 con caja reductora y bloqueo de diferencial trasero, estribos tubulares, protector de cama bedliner resistente, capacidad de carga de 1 tonelada y 3,500 kg de remolque.',
      createdAt: daysAgoIso(19),
      updatedAt: daysAgoIso(1)
    },
    {
      id: 'veh_04',
      sku: 'AM-2025-04',
      vin: 'JTEBR3FJ90K254910',
      title: 'Toyota Land Cruiser Prado TXL 2.8 D-4D',
      brand: 'Toyota',
      model: 'Prado',
      year: 2025,
      priceNumeric: 5850000,
      mileageNumeric: 0,
      mileageText: '0 km',
      power: '204 CV / 500 Nm',
      transmission: 'Automática Direct Shift 6 Vel.',
      category: 'Nuevo',
      bodyType: 'suv jeepeta',
      location: 'Santo Domingo',
      traction: '4WD Permanente con Bloqueo Torsen',
      fuel: 'Diésel 2.8 D-4D Turbo Intercooler',
      capacity: '7 Pasajeros VIP (3 Filas)',
      status: 'Disponible',
      published: true,
      featured: true,
      inspectionCertified: true,
      inspectionScore: 150,
      views: 640,
      image: '/src/assets/images/toyota_prado_txl_1794259287371.jpg',
      gallery: ['/src/assets/images/toyota_prado_txl_1794259287371.jpg'],
      description: 'El símbolo indiscutible de jerarquía y confort familiar en la República Dominicana: La Prado. Configuración TXL con 3 filas de asientos en cuero, neverita CoolBox en consola central, climatizador digital bizona trasero, sunroof y estribos con iluminación.',
      createdAt: daysAgoIso(18),
      updatedAt: daysAgoIso(1)
    },
    {
      id: 'veh_05',
      sku: 'AM-2022-05',
      vin: '5XXG64J26NG132755',
      title: 'Kia K5 SX 2.0 Turbo GT-Line',
      brand: 'Kia',
      model: 'K5',
      year: 2022,
      priceNumeric: 895000,
      mileageNumeric: 29800,
      mileageText: '29,800 km',
      power: '160 CV',
      transmission: 'Automática Deportiva 6 Vel.',
      category: 'Usado',
      bodyType: 'sedan',
      location: 'Santo Domingo',
      traction: 'Delantera FWD',
      fuel: 'Gas Licuado LPi / Gasolina',
      capacity: '5 Pasajeros',
      status: 'Reservado',
      published: true,
      featured: false,
      inspectionCertified: true,
      inspectionScore: 146,
      views: 274,
      image: '/src/assets/images/kia_k5_sedan_1794259289397.jpg',
      gallery: ['/src/assets/images/kia_k5_sedan_1794259289397.jpg'],
      description: 'El sedán deportivo que domina las avenidas de Santo Domingo. Diseño vanguardista con faros LED Heartbeat, rines bitono de 18 pulgadas, asientos deportivos en cuero con costuras rojas, pantalla panorámica digital y techo panorámico.',
      createdAt: daysAgoIso(17),
      updatedAt: daysAgoIso(1)
    },
    {
      id: 'veh_06',
      sku: 'AM-2022-06',
      vin: '7FARW2H89NE048219',
      title: 'Honda CR-V EX-L 1.5 Turbo AWD',
      brand: 'Honda',
      model: 'CR-V',
      year: 2022,
      priceNumeric: 1680000,
      mileageNumeric: 31200,
      mileageText: '31,200 km',
      power: '190 CV Earth Dreams',
      transmission: 'CVT con Modo Sport',
      category: 'Usado',
      bodyType: 'suv jeepeta',
      location: 'Santiago',
      traction: 'Real Time AWD Inteligente',
      fuel: 'Gasolina Turbo 1.5L',
      capacity: '5 Pasajeros Familiares',
      status: 'Disponible',
      published: true,
      featured: false,
      inspectionCertified: true,
      inspectionScore: 148,
      views: 310,
      image: '/src/assets/images/honda_crv_suv_1794259290558.jpg',
      gallery: ['/src/assets/images/honda_crv_suv_1794259290558.jpg'],
      description: 'La Jeepeta predilecta de las familias dominicanas por su durabilidad y altísimo valor de reventa. Versión EX-L con techo solar eléctrico, compuerta trasera automática, asientos en piel genuina, suite de seguridad Honda Sensing y tracción integral AWD.',
      createdAt: daysAgoIso(15),
      updatedAt: daysAgoIso(3)
    },
    {
      id: 'veh_07',
      sku: 'AM-2023-07',
      vin: '2HGFE1F95PH319044',
      title: 'Honda Civic Touring 1.5 Turbo',
      brand: 'Honda',
      model: 'Civic',
      year: 2023,
      priceNumeric: 1420000,
      mileageNumeric: 24500,
      mileageText: '24,500 km',
      power: '182 CV / 240 Nm',
      transmission: 'CVT con Paddle Shifters',
      category: 'Usado',
      bodyType: 'sedan coupe',
      location: 'La Vega',
      traction: 'Delantera FWD',
      fuel: 'Gasolina 1.5L VTEC Turbo',
      capacity: '5 Pasajeros',
      status: 'Disponible',
      published: true,
      featured: false,
      inspectionCertified: true,
      inspectionScore: 149,
      views: 256,
      image: '/src/assets/images/honda_civic_sedan_1794259289266.jpg',
      gallery: ['/src/assets/images/honda_civic_sedan_1794259289266.jpg'],
      description: 'Un ícono de la pasión automotriz en Quisqueya. Nivel de equipamiento Touring con sistema de audio premium Bose de 12 bocinas, asientos de cuero eléctricos, pantalla táctil de 9 pulgadas con Apple CarPlay inalámbrico y rines de 18 pulgadas.',
      createdAt: daysAgoIso(14),
      updatedAt: daysAgoIso(5)
    },
    {
      id: 'veh_08',
      sku: 'AM-2022-08',
      vin: 'JTEBU5JR5N5983210',
      title: 'Toyota 4Runner Limited 4x4 V6',
      brand: 'Toyota',
      model: '4Runner',
      year: 2022,
      priceNumeric: 3150000,
      mileageNumeric: 36000,
      mileageText: '36,000 km',
      power: '270 CV / 377 Nm',
      transmission: 'Automática ECT 5 Vel.',
      category: 'Usado',
      bodyType: 'suv jeepeta',
      location: 'Punta Cana',
      traction: '4x4 Full-Time con Reductora',
      fuel: 'Gasolina 4.0L V6 DOHC',
      capacity: '7 Pasajeros (3 Filas)',
      status: 'Disponible',
      published: true,
      featured: true,
      inspectionCertified: true,
      inspectionScore: 147,
      views: 398,
      image: '/src/assets/images/toyota_4runner_suv_1794259290664.jpg',
      gallery: ['/src/assets/images/toyota_4runner_suv_1794259290664.jpg'],
      description: 'La Jeepeta todoterreno por excelencia para aventuras en las dunas de Baní, ríos de Jarabacoa o autovías del Este. Versión Limited con rines pulidos de 20 pulgadas, suspensión X-REAS deportiva y asientos ventilados en piel camel.',
      createdAt: daysAgoIso(12),
      updatedAt: daysAgoIso(2)
    },
    {
      id: 'veh_09',
      sku: 'AM-2025-09',
      vin: 'MROKA3GS000511209',
      title: 'Toyota Fortuner Legender 4x4 2.8 D-4D',
      brand: 'Toyota',
      model: 'Fortuner',
      year: 2025,
      priceNumeric: 4650000,
      mileageNumeric: 0,
      mileageText: '0 km',
      power: '204 CV / 500 Nm',
      transmission: 'Automática Secuencial 6 Vel.',
      category: 'Nuevo',
      bodyType: 'suv jeepeta',
      location: 'Santo Domingo',
      traction: '4x4 con Reductora',
      fuel: 'Diésel D-4D Turbo',
      capacity: '7 Pasajeros (3 Filas)',
      status: 'Disponible',
      published: true,
      featured: true,
      inspectionCertified: true,
      inspectionScore: 150,
      views: 475,
      image: '/src/assets/images/toyota_fortuner_suv_1794259290778.jpg',
      gallery: ['/src/assets/images/toyota_fortuner_suv_1794259290778.jpg'],
      description: 'La SUV todoterreno moderna por excelencia en República Dominicana. Paquete Legender con iluminación Bi-LED, 3 filas de asientos en cuero bitono, tracción 4x4 con bloqueo de diferencial y suite de seguridad Toyota Safety Sense.',
      createdAt: daysAgoIso(11),
      updatedAt: daysAgoIso(1)
    },
    {
      id: 'veh_10',
      sku: 'AM-2021-10',
      vin: 'S510P0394812021RD',
      title: 'Daihatsu Hijet Truck 4x4 Cabina A/C',
      brand: 'Daihatsu',
      model: 'Hijet',
      year: 2021,
      priceNumeric: 485000,
      mileageNumeric: 32000,
      mileageText: '32,000 km',
      power: '53 CV Twin Cam',
      transmission: 'Manual 5 Vel. con 4x4',
      category: 'Usado',
      bodyType: 'pickup camioneta',
      location: 'Santiago',
      traction: '4x4 Desconectable',
      fuel: 'Gasolina (Más de 30 km / galón)',
      capacity: '2 Pasajeros · 350 kg Carga',
      status: 'Disponible',
      published: true,
      featured: false,
      inspectionCertified: false,
      inspectionScore: null,
      views: 196,
      image: '/src/assets/images/daihatsu_hijet_truck_1794259288390.jpg',
      gallery: ['/src/assets/images/daihatsu_hijet_truck_1794259288390.jpg'],
      description: 'El emblemático vehículo utilitario y de carga liviana que mueve el comercio diario en República Dominicana (El Platanerito). Cabina con aire acondicionado original, tracción 4x4 y compuertas abatibles a tres costados.',
      createdAt: daysAgoIso(10),
      updatedAt: daysAgoIso(4)
    },
    {
      id: 'veh_11',
      sku: 'AM-2024-11',
      vin: '4JGFB5KE1RA882104',
      title: 'Mercedes-Benz GLE 450 4MATIC AMG Line',
      brand: 'Mercedes-Benz',
      model: 'GLE 450',
      year: 2024,
      priceNumeric: 5850000,
      mileageNumeric: 18200,
      mileageText: '18,200 km',
      power: '381 CV EQ Boost',
      transmission: '9G-TRONIC Automática',
      category: 'Usado',
      bodyType: 'suv jeepeta',
      location: 'Santo Domingo',
      traction: '4MATIC Tracción Integral',
      fuel: 'Gasolina Turbo + Microhíbrido 48V',
      capacity: '7 Pasajeros',
      status: 'Disponible',
      published: true,
      featured: true,
      inspectionCertified: true,
      inspectionScore: 149,
      views: 421,
      image: '/src/assets/images/mercedes_gle_suv_1794259292066.jpg',
      gallery: ['/src/assets/images/mercedes_gle_suv_1794259292066.jpg'],
      description: 'Elegancia alemana y capacidad todoterreno suprema. Paquete AMG Line exterior e interior, suspensión neumática AIRMATIC con nivelación automática, techo panorámico corredizo doble y sistema de audio Burmester Surround 3D.',
      createdAt: daysAgoIso(9),
      updatedAt: daysAgoIso(2)
    },
    {
      id: 'veh_12',
      sku: 'AM-2025-12',
      vin: 'WP0AC2A98SS270019',
      title: 'Porsche 911 GT3 RS Weissach',
      brand: 'Porsche',
      model: '911',
      year: 2025,
      priceNumeric: 19850000,
      mileageNumeric: 0,
      mileageText: '0 km',
      power: '525 CV Atmosférico 9,000 RPM',
      transmission: 'PDK 7 Velocidades',
      category: 'Nuevo',
      bodyType: 'coupe deportivo',
      location: 'Santo Domingo',
      traction: 'Trasera RWD con Autoblocante',
      fuel: 'Gasolina 4.0L Boxer 6 Cilindros',
      capacity: '2 Plazas Competición',
      status: 'Disponible',
      published: true,
      featured: true,
      inspectionCertified: true,
      inspectionScore: 150,
      views: 785,
      image: '/src/assets/images/porsche_911_gt3rs_1794259292474.jpg',
      gallery: ['/src/assets/images/porsche_911_gt3rs_1794259292474.jpg'],
      description: 'Superdeportivo de circuito homologado para la calle con paquete Weissach en fibra de carbono expuesta, sistema DRS de alerón activo, jaula antivuelco de titanio y frenos PCCB carbocerámicos.',
      createdAt: daysAgoIso(7),
      updatedAt: daysAgoIso(1)
    },
    {
      id: 'veh_13',
      sku: 'AM-2024-13',
      vin: '4T1K61AK6RU209114',
      title: 'Toyota Camry XSE 2.5L Híbrido',
      brand: 'Toyota',
      model: 'Camry',
      year: 2024,
      priceNumeric: 2350000,
      mileageNumeric: 12400,
      mileageText: '12,400 km',
      power: '225 CV Hybrid Synergy',
      transmission: 'e-CVT con Paddle Shifters',
      category: 'Usado',
      bodyType: 'sedan',
      location: 'Santo Domingo',
      traction: 'Delantera FWD',
      fuel: 'Híbrido Gasolina / Eléctrico',
      capacity: '5 Pasajeros',
      status: 'Vendido',
      published: false,
      featured: false,
      inspectionCertified: true,
      inspectionScore: 149,
      views: 312,
      image: '/src/assets/images/toyota_camry_xse_1794259738036.jpg',
      gallery: ['/src/assets/images/toyota_camry_xse_1794259738036.jpg'],
      description: 'Berlina ejecutiva híbrida con acabado deportivo XSE, techo bitono negro, tapicería en cuero rojo Cockpit Red y paquete Toyota Safety Sense 3.0.',
      createdAt: daysAgoIso(40),
      updatedAt: daysAgoIso(6)
    }
  ];

  const clients = [
    {
      id: 'cli_01',
      userId: null,
      name: 'Roberto Almonte Vásquez',
      email: 'ralmonte@cliente.do',
      phone: '+1 (849) 555-6677',
      documentId: '001-1482910-4',
      city: 'Santo Domingo · Piantini',
      segment: 'VIP Coleccionista',
      notes: 'Interesado en SUVs Toyota 4x4 y vehículos LPi para flota ejecutiva.',
      createdAt: daysAgoIso(90)
    },
    {
      id: 'cli_02',
      userId: null,
      name: 'Valeria Benítez Peña',
      email: 'valeria.b@cliente.do',
      phone: '+1 (849) 555-9012',
      documentId: '031-0459182-7',
      city: 'Santiago de los Caballeros',
      segment: 'Corporativo',
      notes: 'Solicitó evaluación bancaria para Kia K5 GT-Line con inicial del 30%.',
      createdAt: daysAgoIso(75)
    },
    {
      id: 'cli_03',
      userId: null,
      name: 'Eduardo Castillo Guzmán',
      email: 'ecastillo@vip.do',
      phone: '+1 (809) 555-7763',
      documentId: '001-0891432-1',
      city: 'La Altagracia · Punta Cana',
      segment: 'Alto Patrimonio',
      notes: 'Cliente recurrente de Atelier Piantini. Adquirió Camry XSE y evalúa Porsche 911.',
      createdAt: daysAgoIso(60)
    },
    {
      id: 'cli_04',
      userId: null,
      name: 'Laura Méndez Franco',
      email: 'lmendez@constructora.do',
      phone: '+1 (809) 555-1940',
      documentId: '402-2218491-9',
      city: 'Santo Domingo · Naco',
      segment: 'Flota Empresarial',
      notes: 'Cotizando 2 unidades Hilux SR5 4x4 para dirección de proyectos.',
      createdAt: daysAgoIso(30)
    }
  ];

  const inquiries = [
    {
      id: 'inq_01',
      code: 'INQ-2026-000101',
      clientId: 'cli_04',
      clientName: 'Laura Méndez Franco',
      clientEmail: 'lmendez@constructora.do',
      clientPhone: '+1 (809) 555-1940',
      vehicleId: 'veh_03',
      vehicleTitle: 'Toyota Hilux SR5 4x4 2.8 D-4D Doble Cabina',
      location: 'Santo Domingo',
      channel: 'Web Pública',
      status: 'En Seguimiento',
      assignedTo: null,
      assignedName: 'Sin asignar',
      message: 'Requerimos cotización formal con ITBIS desglosado para compra corporativa de Hilux SR5 2025.',
      notes: [],
      createdAt: daysAgoIso(2, 10),
      updatedAt: daysAgoIso(1, 16)
    },
    {
      id: 'inq_02',
      code: 'INQ-2026-000102',
      clientId: 'cli_01',
      clientName: 'Roberto Almonte Vásquez',
      clientEmail: 'ralmonte@cliente.do',
      clientPhone: '+1 (849) 555-6677',
      vehicleId: 'veh_04',
      vehicleTitle: 'Toyota Land Cruiser Prado TXL 2.8 D-4D',
      location: 'Santo Domingo',
      channel: 'Atelier Piantini',
      status: 'Nueva',
      assignedTo: null,
      assignedName: 'Sin asignar',
      message: 'Deseo coordinar prueba de manejo privada esta semana y evaluar trade-in de Prado 2020.',
      notes: [],
      createdAt: daysAgoIso(0, 9),
      updatedAt: daysAgoIso(0, 9)
    }
  ];

  const appointments = [
    {
      id: 'cit_01',
      code: 'CIT-2026-021',
      clientId: 'cli_01',
      clientName: 'Roberto Almonte Vásquez',
      clientPhone: '+1 (849) 555-6677',
      vehicleId: 'veh_04',
      vehicleTitle: 'Toyota Land Cruiser Prado TXL 2.8 D-4D',
      advisorId: null,
      advisorName: 'Por asignar',
      showroom: 'Atelier Piantini · Santo Domingo',
      scheduledAt: daysAheadIso(1, 10),
      type: 'Prueba de Manejo',
      driverLicense: 'LIC-RD-00114829',
      status: 'Confirmada',
      notes: 'Cliente llegará con Prado 2020 para tasación simultánea.',
      createdAt: daysAgoIso(1, 14)
    },
    {
      id: 'cit_02',
      code: 'CIT-2026-022',
      clientId: 'cli_04',
      clientName: 'Laura Méndez Franco',
      clientPhone: '+1 (809) 555-1940',
      vehicleId: 'veh_03',
      vehicleTitle: 'Toyota Hilux SR5 4x4 2.8 D-4D Doble Cabina',
      advisorId: null,
      advisorName: 'Por asignar',
      showroom: 'Atelier Piantini · Santo Domingo',
      scheduledAt: daysAheadIso(2, 15),
      type: 'Inspección Corporativa',
      driverLicense: 'LIC-RD-40222184',
      status: 'Programada',
      notes: 'Revisión de capacidad de batea y accesorios 4x4.',
      createdAt: daysAgoIso(0, 11)
    }
  ];

  const reservations = [
    {
      id: 'res_01',
      code: 'RES-2026-0041',
      clientId: 'cli_02',
      clientName: 'Valeria Benítez Peña',
      vehicleId: 'veh_05',
      vehicleTitle: 'Kia K5 SX 2.0 Turbo GT-Line',
      vehiclePrice: 895000,
      depositAmount: 100000,
      advisorId: null,
      advisorName: 'Atelier Santiago',
      status: 'Activa',
      expiresAt: daysAheadIso(5, 18),
      notes: 'Depósito recibido vía transferencia Banco Popular. Pendiente desembolso final.',
      createdAt: daysAgoIso(1, 12)
    }
  ];

  const sales = [
    {
      id: 'vta_01',
      code: 'VTA-2026-0088',
      clientId: 'cli_03',
      clientName: 'Eduardo Castillo Guzmán',
      vehicleId: 'veh_13',
      vehicleTitle: 'Toyota Camry XSE 2.5L Híbrido',
      vehicleBrand: 'Toyota',
      advisorId: null,
      advisorName: 'Atelier Piantini',
      salePrice: 2350000,
      paymentMethod: 'Contado / Transferencia',
      showroom: 'Atelier Piantini',
      soldAt: daysAgoIso(6, 15)
    },
    {
      id: 'vta_02',
      code: 'VTA-2026-0084',
      clientId: 'cli_01',
      clientName: 'Roberto Almonte Vásquez',
      vehicleId: null,
      vehicleTitle: 'Toyota RAV4 Limited Hybrid 2024',
      vehicleBrand: 'Toyota',
      advisorId: null,
      advisorName: 'Atelier Piantini',
      salePrice: 2890000,
      paymentMethod: 'Financiamiento Bancario',
      showroom: 'Atelier Piantini',
      soldAt: daysAgoIso(19, 13)
    },
    {
      id: 'vta_03',
      code: 'VTA-2026-0079',
      clientId: 'cli_04',
      clientName: 'Laura Méndez Franco',
      vehicleId: null,
      vehicleTitle: 'Hyundai Tucson SEL AWD 2024',
      vehicleBrand: 'Hyundai',
      advisorId: null,
      advisorName: 'Atelier Piantini',
      salePrice: 1980000,
      paymentMethod: 'Leasing Corporativo',
      showroom: 'Atelier Piantini',
      soldAt: daysAgoIso(36, 11)
    },
    {
      id: 'vta_04',
      code: 'VTA-2026-0071',
      clientId: 'cli_02',
      clientName: 'Valeria Benítez Peña',
      vehicleId: null,
      vehicleTitle: 'Honda Accord Touring 2.0T 2023',
      vehicleBrand: 'Honda',
      advisorId: null,
      advisorName: 'Atelier Santiago',
      salePrice: 1750000,
      paymentMethod: 'Financiamiento Bancario',
      showroom: 'Atelier Santiago',
      soldAt: daysAgoIso(64, 16)
    }
  ];

  const financing = [
    {
      id: 'fin_01',
      code: 'FIN-2026-0301',
      clientId: 'cli_02',
      clientName: 'Valeria Benítez Peña',
      clientEmail: 'valeria.b@cliente.do',
      vehicleId: 'veh_05',
      vehicleTitle: 'Kia K5 SX 2.0 Turbo GT-Line',
      vehiclePrice: 895000,
      downPayment: 268500,
      downPaymentPct: 30,
      loanAmount: 626500,
      months: 48,
      annualRatePct: 8.9,
      estimatedMonthly: 15560,
      bankPartner: 'Banco Popular Dominicano',
      status: 'En Evaluación Bancaria',
      isReferenceOnly: true,
      notes: 'Simulación con 30% de inicial. Expediente enviado a oficial de crédito.',
      createdAt: daysAgoIso(1, 13)
    }
  ];

  const settings = {
    companyName: 'AURA MOTORS DOMINICANA S.R.L.',
    brandTagline: 'CONCESIONARIO INTEGRAL DE ALTO RENDIMIENTO',
    primaryPhone: '+1 (809) 555-2872',
    whatsappDirect: '+1 (809) 555-2873',
    contactEmail: 'contacto@auramotors.do',
    piantiniAddress: 'Av. Winston Churchill #1099, Ensanche Piantini, Distrito Nacional',
    santiagoAddress: 'Av. Juan Pablo Duarte, Villa Olga, Santiago de los Caballeros',
    businessHours: 'Lunes a Sábado: 9:00 AM – 7:00 PM',
    referenceInterestRate: 8.9,
    defaultDownPaymentPct: 20,
    announcementText: 'FLOTA MULTI-GAMA OFICIAL 2026 · ENTREGA INMEDIATA EN SANTO DOMINGO Y SANTIAGO',
    updatedAt: daysAgoIso(2, 9)
  };

  const initialData = {
    ...buildRbacSchemaTables(),
    users: [], // Sin usuarios de prueba: listo para BD real o configuración inicial única
    vehicles,
    clients,
    inquiries,
    appointments,
    reservations,
    sales,
    financing,
    inspections: [],
    settings,
    auditLogs: [],
    notifications: [],
    passwordResetTokens: []
  };
  ensureNotificationsStore(initialData);
  ensureExtendedCollections(initialData);
  return initialData;
}

let dbCache = null;
let writeQueue = Promise.resolve();

function ensureEnvAdminIfConfigured(db) {
  const envEmail = String(process.env.AURA_ADMIN_EMAIL || '').trim().toLowerCase();
  const envPass = String(process.env.AURA_ADMIN_PASS || '').trim();
  const envName = String(process.env.AURA_ADMIN_NAME || 'Administrador General').trim();
  if (!envEmail || !envPass) return false;

  const hasEnvAdmin = db.users.some((u) => String(u.email || '').toLowerCase() === envEmail);
  if (hasEnvAdmin) return false;

  db.users.push({
    id: id('usr'),
    name: envName,
    email: envEmail,
    phone: '',
    documentId: '',
    sedeId: 'santo-domingo',
    role: 'ADMIN',
    title: 'Administrador General',
    passwordHash: hashPassword(envPass),
    emailVerified: true,
    active: true,
    lastLoginAt: null,
    createdAt: new Date().toISOString()
  });
  return true;
}

function ensureRbacAndNormalizeUsers(db) {
  if (!db) return false;
  let changed = false;

  if (!Array.isArray(db.users)) {
    db.users = [];
    changed = true;
  }

  db.users.forEach((u) => {
    const normalized = normalizeRoleCode(u.role);
    if (u.role !== normalized) {
      u.role = normalized;
      changed = true;
    }
  });

  if (!Array.isArray(db.inspections)) {
    db.inspections = [];
    changed = true;
  }

  if (!Array.isArray(db.passwordResetTokens)) {
    db.passwordResetTokens = [];
    changed = true;
  } else {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const before = db.passwordResetTokens.length;
    db.passwordResetTokens = db.passwordResetTokens.filter((t) => {
      const exp = new Date(t.expiresAt || 0).getTime();
      return !Number.isNaN(exp) && exp > cutoff;
    });
    if (db.passwordResetTokens.length !== before) changed = true;
  }

  if (!Array.isArray(db.emailVerificationTokens)) {
    db.emailVerificationTokens = [];
    changed = true;
  } else {
    const cutoffVer = Date.now() - 48 * 60 * 60 * 1000;
    const beforeVer = db.emailVerificationTokens.length;
    db.emailVerificationTokens = db.emailVerificationTokens.filter((t) => {
      const exp = new Date(t.expiresAt || 0).getTime();
      return !Number.isNaN(exp) && exp > cutoffVer;
    });
    if (db.emailVerificationTokens.length !== beforeVer) changed = true;
  }

  const schema = buildRbacSchemaTables();
  db.roles = schema.roles;
  db.permisos = schema.permisos;
  db.rolPermisos = schema.rolPermisos;

  return changed;
}

export function expireOverdueReservations(db) {
  if (!db || !Array.isArray(db.reservations)) return false;
  const nowMs = Date.now();
  let changed = false;

  db.reservations.forEach((r) => {
    if (r.status === 'Activa' && r.expiresAt) {
      const expMs = new Date(r.expiresAt).getTime();
      if (!Number.isNaN(expMs) && expMs < nowMs) {
        r.status = 'Expirada';
        r.updatedAt = new Date().toISOString();
        changed = true;

        const veh = (db.vehicles || []).find((v) => v.id === r.vehicleId);
        const stillReserved = db.reservations.some((other) => other.id !== r.id && other.vehicleId === r.vehicleId && other.status === 'Activa');
        const hasSale = (db.sales || []).some((s) => s.vehicleId === r.vehicleId);
        if (veh && veh.status === 'Reservado' && !stillReserved && !hasSale) {
          veh.status = 'Disponible';
          veh.updatedAt = new Date().toISOString();
        }
      }
    }
  });
  return changed;
}

export function syncClientForUser(db, user) {
  if (!db || !user) return null;
  if (!Array.isArray(db.clients)) db.clients = [];
  const email = String(user.email || '').trim().toLowerCase();
  let client = db.clients.find((c) => c.userId === user.id || (email && String(c.email || '').trim().toLowerCase() === email));
  const now = new Date().toISOString();
  if (!client) {
    client = {
      id: id('cli'),
      userId: user.id,
      name: user.name,
      email,
      phone: user.phone || '',
      documentId: user.documentId || '',
      city: 'Santo Domingo',
      segment: 'Cliente VIP',
      notes: 'Sincronizado automáticamente con cuenta del portal Mi Aura.',
      createdAt: now,
      updatedAt: now
    };
    db.clients.push(client);
  } else {
    client.userId = user.id;
    if (user.name) client.name = user.name;
    if (user.phone) client.phone = user.phone;
    if (user.documentId) client.documentId = user.documentId;
    client.updatedAt = now;
  }
  return client;
}

function ensureNotificationsStore(db) {
  if (!db) return false;
  if (Array.isArray(db.notifications)) return false;

  const seeded = [];
  (db.inquiries || []).filter((i) => i.status === 'Nueva' || i.status === 'En Seguimiento').forEach((i) => {
    seeded.push({
      id: id('ntf'),
      sourceKey: `seed_inq_${i.id}`,
      type: 'inquiry',
      priority: 'high',
      title: `Nueva consulta · ${i.code}`,
      message: `${i.clientName} preguntó por ${i.vehicleTitle}`,
      module: 'consultas',
      entityId: i.id,
      readBy: [],
      archivedBy: [],
      createdAt: i.createdAt || new Date().toISOString()
    });
  });

  (db.appointments || []).filter((a) => a.status === 'Programada' || a.status === 'Confirmada').forEach((a) => {
    seeded.push({
      id: id('ntf'),
      sourceKey: `seed_cit_${a.id}`,
      type: 'appointment',
      priority: 'medium',
      title: `Cita ${a.status} · ${a.code}`,
      message: `${a.clientName} · ${a.vehicleTitle}`,
      module: 'citas',
      entityId: a.id,
      readBy: [],
      archivedBy: [],
      createdAt: a.createdAt || a.scheduledAt || new Date().toISOString()
    });
  });

  (db.reservations || []).filter((r) => r.status === 'Activa').forEach((r) => {
    seeded.push({
      id: id('ntf'),
      sourceKey: `seed_res_${r.id}`,
      type: 'reservation',
      priority: 'high',
      title: `Reserva activa · ${r.code}`,
      message: `${r.clientName} · ${r.vehicleTitle} (Depósito RD$ ${Number(r.depositAmount).toLocaleString('en-US')})`,
      module: 'reservas',
      entityId: r.id,
      readBy: [],
      archivedBy: [],
      createdAt: r.createdAt || new Date().toISOString()
    });
  });

  (db.financing || []).filter((f) => f.status === 'Simulación Pública').forEach((f) => {
    seeded.push({
      id: id('ntf'),
      sourceKey: `seed_fin_${f.id}`,
      type: 'financing',
      priority: 'medium',
      title: `Simulación recibida · ${f.code}`,
      message: `${f.clientName} · RD$ ${Number(f.estimatedMonthly).toLocaleString('en-US')}/mes`,
      module: 'financiamiento',
      entityId: f.id,
      readBy: [],
      archivedBy: [],
      createdAt: f.createdAt || new Date().toISOString()
    });
  });

  seeded.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  db.notifications = seeded.slice(0, 120);
  return true;
}

export function pushNotification(db, payload) {
  if (!db) return null;
  if (!Array.isArray(db.notifications)) db.notifications = [];
  if (payload.sourceKey && db.notifications.some((n) => n.sourceKey === payload.sourceKey)) {
    return null;
  }

  const notif = {
    id: id('ntf'),
    sourceKey: payload.sourceKey || null,
    type: payload.type || 'system',
    priority: payload.priority || 'normal',
    title: String(payload.title || 'Notificación del Sistema'),
    message: String(payload.message || ''),
    module: payload.module || 'dashboard',
    entityId: payload.entityId || null,
    readBy: [],
    archivedBy: [],
    createdAt: payload.createdAt || new Date().toISOString()
  };

  db.notifications.unshift(notif);
  if (db.notifications.length > 150) {
    db.notifications.length = 150;
  }
  return notif;
}

export function loadDb() {
  if (dbCache) return dbCache;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      dbCache = JSON.parse(raw);
      const changedRbac = ensureRbacAndNormalizeUsers(dbCache);
      const changedEnvAdmin = ensureEnvAdminIfConfigured(dbCache);
      const changedNotifs = ensureNotificationsStore(dbCache);
      const changedExt = ensureExtendedCollections(dbCache);
      const changedExpired = expireOverdueReservations(dbCache);
      if (changedRbac || changedEnvAdmin || changedNotifs || changedExt || changedExpired) {
        fs.writeFileSync(DB_PATH, JSON.stringify(dbCache, null, 2), 'utf8');
      }
      return dbCache;
    } catch (err) {
      console.error('Error leyendo aura_db.json, regenerando estructura inicial:', err);
    }
  }
  dbCache = createInitialData();
  ensureEnvAdminIfConfigured(dbCache);
  fs.writeFileSync(DB_PATH, JSON.stringify(dbCache, null, 2), 'utf8');
  return dbCache;
}

export async function saveDb() {
  if (!dbCache) return;
  const payload = JSON.stringify(dbCache, null, 2);
  writeQueue = writeQueue.then(async () => {
    const tmpPath = `${DB_PATH}.tmp`;
    await fs.promises.writeFile(tmpPath, payload, 'utf8');
    await fs.promises.rename(tmpPath, DB_PATH);
  }).catch((err) => {
    console.error('Error guardando aura_db.json:', err);
  });
  return writeQueue;
}

export function appendAudit(db, user, action, entity, entityId, summary) {
  if (!Array.isArray(db.auditLogs)) db.auditLogs = [];
  const roleCode = user ? normalizeRoleCode(user.role) : 'PUBLICO';
  db.auditLogs.unshift({
    id: id('aud'),
    userId: user ? user.id : 'public_web',
    actorName: user ? user.name : 'Visitante Público',
    actorEmail: user ? user.email : 'web@auramotors.do',
    userName: user ? user.name : 'Visitante Público',
    userRole: roleCode,
    action,
    entity,
    entityId: entityId || '-',
    detail: summary,
    summary,
    createdAt: new Date().toISOString()
  });
  if (db.auditLogs.length > 500) {
    db.auditLogs.length = 500;
  }
}

export function generateId(prefix) {
  return id(prefix);
}

export function resetDbCache() {
  dbCache = null;
}
