# DESIGN.md — Sistema de Diseño Unificado de Aura Motors

**Versión vigente:** 2.0 (Portal Público, Aura Studio, Mi Aura, Employee Workspace, Admin Enterprise)  
**Documento base de origen:** `design/design.md` · **Referencias vectoriales:** `design/svg_referencias/` (60 vistas) y `docs/MATRIZ_REFERENCIAS_VISUALES.md`.

---

## 1. Dirección Artística: *Kinetic Luxury & Architectural Precision*
Aura Motors combina tres ejes visuales adaptados a cada contexto operativo:
1. **Portal Público (`index.html`, `pages/catalogo.html`, `pages/comparador.html`, `pages/nosotros.html`, `pages/contacto.html`, `pages/studio.html`):**  
   Lienzo oscuro calibrado (*Void Black* `#060607`, *Carbon Surface* `#111113`), acentos **Rosso Corsa (`#DA291C`)** para acciones primarias / unidades nuevas `0 KM`, y **Giallo Tracing (`#FFC000`)** para certificación técnica de 150 puntos (*Aura Certified Selection*).
2. **Mi Aura (`mi-aura.html`, `css/pages/mi-aura.css`):**  
   Experiencia *Luxury Digital Concierge* con conmutador de tema claro/oscuro persistido por usuario (`preferencias_usuario.tema_ui`), barra lateral de escritorio, barra inferior táctil móvil (sin solapamientos horizontales), tarjetas con tipografía tabular (`tabular-nums`) para cuotas RD$/USD y trazabilidad de 10 etapas.
3. **Employee Workspace (`empleado.html`, `css/pages/empleado.css`) & Admin Enterprise (`admin.html`, `css/pages/admin.css`):**  
   Productividad CRM inspirada en Attio: superficies limpias con alto contraste de lectura, barras laterales colapsables, tableros Kanban con transición controlada, tablas con encabezados fijos, modales enfocados y modo **Aura Digital Showroom** completamente sanitizado para presentación frente al cliente.

---

## 2. Tokens de Color y Superficies

| Token | Oscuro (Showroom / Público) | Claro (Workspace / Mi Aura Light) | Uso Semántico |
|---|---|---|---|
| `--aura-bg-void` | `#060607` | `#F7F7F9` | Fondo primario de pantalla |
| `--aura-surface-base` | `#111113` | `#FFFFFF` | Tarjetas, paneles modales y tablas |
| `--aura-surface-elevated` | `#1A1A1E` | `#F1F2F6` | Inputs, filtros y subtarjetas |
| `--aura-border-hairline` | `#27272D` | `#E4E5EC` | Líneas capilares `1px` |
| `--aura-text-head` | `#FBFBFD` | `#111115` | Títulos y cifras clave |
| `--aura-text-muted` | `#9E9EA7` | `#646672` | Etiquetas técnicas y metadatos |
| `--aura-red-primary` | `#DA291C` | `#DA291C` | CTA principal, reserva, 0 KM |
| `--aura-yellow-certified` | `#FFC000` | `#B88600` | Peritaje 150 pts y ofertas Trade-In |
| `--aura-status-success` | `#28CD41` | `#16A34A` | Disponibilidad, aprobaciones y cierres |

---

## 3. Tipografía y Reglas de Legibilidad
- **Display (`Rajdhani` / `Barlow Condensed`):** Títulos de alto impacto y denominación de modelos en mayúsculas con `letter-spacing` expandido.
- **Interfaz (`Inter` / sistema):** Cuerpo de lectura, formularios y navegación con `font-variant-numeric: tabular-nums`.
- **Telemetría (`JetBrains Mono`):** Códigos SKU, VIN, cuotas RD$/USD, kilometraje, horas de cita y trazabilidad de auditoría.

---

## 4. Navegación y Patrones de Interacción
- **Navegación pública unificada (`js/navigation.js`):** `Inicio`, `Catálogo`, `Comparador`, `Aura Studio`, `Nosotros`, `Contacto` y acceso contextual a `Mi Aura` / `Employee Workspace` / `Admin` según rol autenticado, tanto en navbar de escritorio, drawer móvil y footer.
- **Imágenes y multimedia real:** Carga de galería multi-archivo validada por firma binaria (JPG/PNG/WebP hasta 10 MiB decodificado / 15 MiB payload JSON), soporte para audio de motor (`vehiculo_audios`) y videos (`vehiculo_videos`) sin reproductores falsos.
- **Modales y accesibilidad:** Atributos `role="dialog"`, manejo de teclado (`Escape`), estados `:focus-visible`, etiquetas explícitas en español y ausencia total de `window.alert` / `window.confirm` bloqueantes en vistas administrativas y de cliente.
