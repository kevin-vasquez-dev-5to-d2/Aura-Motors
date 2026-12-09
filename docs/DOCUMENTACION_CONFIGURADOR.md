# DOCUMENTACIÓN DEL CONFIGURADOR AURA STUDIO

**Rutas clave:**
- Vista pública: `/pages/studio.html` (`css/pages/studio.css`, `js/studio.js`)
- API pública y cálculo: `/api/configurador/modelos`, `/api/configurador/opciones`, `/api/configurador/calcular`, `/api/configurador/compartido/:token`
- Persistencia de cliente: `/api/mi-aura/configuraciones`
- Gobierno administrativo: `/api/admin/configurador/modelos`, `/opciones`, `/reglas` (`js/admin/modules-enterprise.js`)

---

## 1. Flujo de 5 Etapas en Aura Studio
1. **Selección de Modelo Base:** Lista modelos configurables activos (`studio_modelos`) con año, versión, condición (`Nuevo` / `Usado`), disponibilidad real y precio base en RD$.
2. **Exterior (Pintura & Aros):** Selección con *swatches* cromáticos (`swatchHex`) y precios diferenciados por modelo.
3. **Interior & Tapicería:** Acabados de cabina y tapicería asignados al modelo.
4. **Equipamiento & Paquetes Atelier:** Paquetes opcionales acumulables (protección PPF, sonido Surround, paquetes 4x4 o pista).
5. **Resumen, Financiamiento, Compartir o Solicitar Cotización:**  
   - Calcula precio final en RD$ y su equivalente referencial en USD según `settings.usdExchangeRate`.
   - Permite guardar en **Mi Aura** (`POST /api/mi-aura/configuraciones`), generar enlace público compartible (`shareToken`) sin exponer identidad ni correo del autor, o abrir directamente una consulta comercial vinculada (`convertToInquiry: true`).

---

## 2. Motor de Precios y Compatibilidad en Servidor
El cliente web nunca es la fuente de verdad del precio ni de las restricciones técnicas:
- **`evaluateStudioConfiguration(db, { modelId, selectedOptionIds })`** (`server/repositories/studio-crm.js`):
  1. Verifica que `modelId` exista y esté activo.
  2. Resuelve cada `optionId` contra `studioModelOptions` filtrando opciones no asignadas o inactivas.
  3. Evalúa `studioCompatibilityRules` asociadas al modelo:
     - **`INCOMPATIBLE`:** Si tanto `sourceOptionId` como `targetOptionId` están seleccionadas, rechaza la solicitud con **HTTP 409** y devuelve `{ error, violations }`.
     - **`REQUIERE`:** Si `sourceOptionId` está presente sin `targetOptionId`, rechaza con **HTTP 409** indicando el paquete requerido.
  4. Suma `basePriceRd + SUM(options.priceRd)` y calcula `totalPriceUsd`.

### Ejemplos de Reglas Precargadas
- *Toyota Land Cruiser Prado (`st_mod_prado`):* El **Paquete Expedición 4x4** (`opt_eq_4x4kit`) es `INCOMPATIBLE` con **Aros Forjados 20" Satinados** (`opt_rim_forged20`).
- *Porsche 911 GT3 RS (`st_mod_gt3rs`):* Los **Aros de Magnesio 20/21" Weissach** (`opt_rim_track21`) `REQUIERE` el **Paquete Chrono & Frenos Carbocerámicos** (`opt_eq_chrono`).

---

## 3. Enlaces Compartidos y Privacidad
- Cada configuración guardada emite un token aleatorio criptográfico (`crypto.randomBytes(12).toString('base64url')`) guardado en `configShareTokens`.
- `GET /api/configurador/compartido/:token` proyecta únicamente `{ code, modelId, modelName, selectedOptions, basePriceRd, optionsTotalRd, totalPriceRd, createdAt }` omitiendo `clientId`, `userId`, `clientName` y correo.
- Al eliminar una configuración desde **Mi Aura** (`DELETE /api/mi-aura/configuraciones/:id`), se remueve la configuración y se desactiva `configShareTokens.active = false`, devolviendo **HTTP 404** de forma inmediata ante cualquier visita posterior al enlace.
