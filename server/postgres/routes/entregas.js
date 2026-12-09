
import express from 'express';

import { pool, one, tx } from '../db.js';

import {
    authenticated,
    perm
} from '../middleware/auth.js';

import {
    asyncRoute as a,
    fail,
    id,
    text
} from '../services/util.js';


const STAGES = [
    'Documentación',
    'Preparación',
    'Entrega programada',
    'Entregado'
];


function isStaff(user) {

    return ['ADMIN', 'ASESOR_CONCIERGE']
        .includes(user.roleCode);

}


function canManage(user) {

    return isStaff(user)
        && user.permissions.includes('entregas:gestionar');

}


function validateRead(req, res, next) {

    if (
        req.user.roleCode === 'CLIENTE_VIP'
        || canManage(req.user)
    ) {
        return next();
    }

    return next(fail(403, 'Acceso denegado.'));

}


async function readDeliveries(user, saleId = null) {

    const { rows } = await pool.query(`

        SELECT
            s.id_venta,
            s.codigo,
            s.vendido_en,
            v.titulo,
            u.nombre_completo AS asesor,

            COALESCE((
                SELECT json_agg(
                    json_build_object(
                        'etapa', e.etapa,
                        'fecha', e.fecha,
                        'cita', e.cita,
                        'nota', e.observacion
                    )
                    ORDER BY e.id
                )
                FROM public.seguimiento_entregas e
                WHERE e.venta_id = s.id_venta
            ), '[]'::json) AS historial

        FROM public.ventas s

        JOIN public.vehiculos v
            ON v.id_vehiculo = s.vehiculo_id

        JOIN public.usuarios u
            ON u.id_usuario = s.asesor_id

        WHERE (
            $2 = 'ADMIN'

            OR (
                $2 = 'CLIENTE_VIP'
                AND s.usuario_id = $1
            )

            OR (
                $2 = 'ASESOR_CONCIERGE'
                AND s.asesor_id = $1
            )
        )

        AND (
            $3::uuid IS NULL
            OR s.id_venta = $3
        )

        ORDER BY s.vendido_en DESC

        LIMIT 200

    `, [
        user.id,
        user.roleCode,
        saleId
    ]);

    return rows.map(row => {

        const history = row.historial || [];

        const last = history[history.length - 1];

        const index = last
            ? STAGES.indexOf(last.etapa)
            : -1;

        const nextStage = last && index === -1
            ? null
            : STAGES[index + 1] || null;

        return {

            ...row,

            etapaActual: last?.etapa || 'Cierre de venta',

            siguienteEtapa: nextStage,

            puedeGestionar:
                canManage(user)
                && Boolean(nextStage)
                && (
                    nextStage !== 'Entregado'
                    || user.roleCode === 'ADMIN'
                )

        };

    });

}


export default function deliveryRoutes() {

    const r = express.Router();

    r.use(authenticated);


    // ==========================================
    // CONSULTAR ENTREGAS AUTORIZADAS
    // ==========================================

    r.get('/', validateRead, a(async (req, res) => {

        const rows = await readDeliveries(req.user);

        res.json(rows);

    }));


    // ==========================================
    // CONSULTAR EL SEGUIMIENTO DE UNA VENTA
    // ==========================================

    r.get('/:id', validateRead, a(async (req, res) => {

        const key = id(req.params.id);

        const rows = await readDeliveries(
            req.user,
            key
        );

        if (!rows.length) {

            throw fail(404, 'Operación no encontrada.');

        }

        res.json(rows[0]);

    }));


    // ==========================================
    // REGISTRAR LA SIGUIENTE ETAPA
    // ==========================================

    r.post(
        '/:id',
        perm('entregas:gestionar'),

        a(async (req, res) => {

            if (!isStaff(req.user)) {

                throw fail(403, 'Acceso denegado.');

            }

            const key = id(req.params.id);

            const stage = req.body.etapa;

            const note = text(
                req.body.observacion,
                1500
            );

            if (!STAGES.includes(stage)) {

                throw fail(400, 'Etapa inválida.');

            }

            if (!note) {

                throw fail(
                    400,
                    'Debes escribir una observación.'
                );

            }

            if (
                stage === 'Entregado'
                && req.user.roleCode !== 'ADMIN'
            ) {

                throw fail(
                    403,
                    'Solo el administrador puede confirmar la entrega.'
                );

            }

            let appointment = null;

            if (stage === 'Entrega programada') {

                appointment = new Date(req.body.cita);

                if (
                    !Number.isFinite(appointment.getTime())
                    || appointment.getTime() <= Date.now()
                ) {

                    throw fail(
                        400,
                        'Selecciona una fecha de entrega futura.'
                    );

                }

            }


            await tx(async db => {

                // Bloquear la venta durante la actualización.

                const sale = await one(db, `

                    SELECT
                        usuario_id,
                        codigo

                    FROM public.ventas

                    WHERE id_venta = $1

                    AND (
                        $2::boolean
                        OR asesor_id = $3
                    )

                    FOR UPDATE

                `, [
                    key,
                    req.user.roleCode === 'ADMIN',
                    req.user.id
                ]);

                if (!sale) {

                    throw fail(
                        404,
                        'Operación no encontrada.'
                    );

                }


                // Consultar la última etapa registrada.

                const last = await one(db, `

                    SELECT etapa

                    FROM public.seguimiento_entregas

                    WHERE venta_id = $1

                    ORDER BY id DESC

                    LIMIT 1

                `, [key]);


                const currentIndex = last
                    ? STAGES.indexOf(last.etapa)
                    : -1;

                if (last && currentIndex === -1) {

                    throw fail(
                        409,
                        'El historial contiene una etapa desconocida.'
                    );

                }

                const nextStage = STAGES[currentIndex + 1];

                if (!nextStage) {

                    throw fail(
                        409,
                        'El vehículo ya fue entregado.'
                    );

                }

                if (stage !== nextStage) {

                    throw fail(
                        409,
                        `La siguiente etapa permitida es ${nextStage}.`
                    );

                }


                // Registrar historial y responsable.

                await db.query(`

                    INSERT INTO public.seguimiento_entregas (

                        venta_id,
                        etapa,
                        responsable_id,
                        observacion,
                        cita

                    )

                    VALUES ($1, $2, $3, $4, $5)

                `, [

                    key,
                    stage,
                    req.user.id,
                    note,
                    appointment

                ]);


                // Notificar al cliente.

                await db.query(`

                    INSERT INTO public.avisos_cliente (
                        cliente_id,
                        mensaje
                    )

                    VALUES ($1, $2)

                `, [

                    sale.usuario_id,
                    `${sale.codigo} · ${stage}`

                ]);

            });


            res.status(201).json({

                ok: true,

                etapa: stage

            });

        })

    );


    return r;

}
