
import express from 'express';
import { pool, one } from '../db.js';
import { perm } from '../middleware/auth.js';
import {
    asyncRoute as a,
    amount,
    fail,
    id
} from '../services/util.js';

import { vehicles } from '../repositories/catalog.js';

import {
    commercialPrices
} from '../services/precio-comercial.js';

const r = express.Router();

r.use(perm('showroom:presentar'));

// ======================================================
// CATÁLOGO DEL SHOWROOM
// ======================================================

r.get('/', a(async (req, res) => {

    const list = await vehicles(pool, {
        publicOnly: true
    });

    const prices = await commercialPrices(
        pool,
        list.map(v => v.id)
    );

    const result = list.map(v => {

        const commercial = prices.get(v.id);

        const originalPrice = Number(v.priceNumeric);

        const currentPrice = Number(
            commercial?.precio_comercial_rd ??
            originalPrice
        );

        const hasPromotion =
            currentPrice > 0 &&
            currentPrice < originalPrice;

        return {

            id: v.id,
            title: v.title,
            brand: v.brand,
            model: v.model,
            year: v.year,

            priceNumeric: currentPrice,

            originalPriceNumeric: originalPrice,

            hasPromotion,

            promotionName: hasPromotion
                ? commercial.promocion_nombre
                : null,

            promotionConditions: hasPromotion
                ? commercial.promocion_condiciones
                : null,

            promotionEndsAt: hasPromotion
                ? commercial.promocion_fin
                : null,

            promotionSavings: hasPromotion
                ? originalPrice - currentPrice
                : 0,

            promotionPercent: hasPromotion
                ? Number(
                    (
                        (originalPrice - currentPrice) /
                        originalPrice * 100
                    ).toFixed(2)
                )
                : 0,

            mileageText: v.mileageText,
            transmission: v.transmission,
            power: v.power,
            fuel: v.fuel,
            traction: v.traction,
            description: v.description,
            location: v.location,
            status: v.status,
            category: v.category,
            inspectionCertified: v.inspectionCertified,
            inspectionScore: v.inspectionScore,
            image: v.image,
            gallery: v.gallery

        };

    });

    res.json(result);

}));

// ======================================================
// FINANCIAMIENTO DEL SHOWROOM
// ======================================================

r.post('/:id/financiamiento', a(async (req, res) => {

    const key = id(req.params.id);

    const months = Number(req.body.meses);

    if (
        !Number.isInteger(months) ||
        months < 1 ||
        months > 120
    ) {
        throw fail(
            400,
            'Selecciona un plazo válido.'
        );
    }

    const prices = await commercialPrices(pool, [key]);

    const unit = prices.get(key);

    if (
        !unit ||
        !unit.publicado ||
        !['DISPONIBLE', 'RESERVADO'].includes(
            unit.estado_inventario
        )
    ) {
        throw fail(404, 'Unidad no disponible.');
    }

    const entry = amount(req.body.entrada);

    if (entry > Number(unit.precio_comercial_rd)) {

        throw fail(
            400,
            'La entrada supera el precio comercial de la unidad.'
        );

    }

    const result = await one(pool, `
        SELECT *
        FROM fn_calcular_financiamiento_por_precio($1::numeric,$2::numeric,$3::smallint)
    `, [unit.precio_comercial_rd, entry, months]);

    if (
        Number(result.precio_rd) !==
        Number(unit.precio_comercial_rd)
    ) {
        throw fail(
            409,
            'El precio comercial cambió. Vuelve a calcular el financiamiento.'
        );
    }

    res.json(result);

}));

export default r;
