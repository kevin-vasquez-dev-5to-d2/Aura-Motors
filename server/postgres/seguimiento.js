
import { pool, query } from './db.js';
import { customerReservations } from './services/reservation-advisor.js';

const ETAPAS = [
    { code: 'SOLICITUD', label: 'Solicitud Recibida', order: 1 },
    { code: 'ASESOR_ASIGNADO', label: 'Asesor Concierge Asignado', order: 2 },
    { code: 'COTIZACION', label: 'Cotización Formal', order: 3 },
    { code: 'RESERVA', label: 'Unidad Separada', order: 4 },
    { code: 'FINANCIAMIENTO', label: 'Evaluación Financiera', order: 5 },
    { code: 'VENTA', label: 'Cierre de Venta', order: 6 },
    { code: 'DOCUMENTACION', label: 'Documentación Legal', order: 7 },
    { code: 'PREPARACION', label: 'Preparación en Taller', order: 8 },
    { code: 'ENTREGA_PROGRAMADA', label: 'Entrega Programada', order: 9 },
    { code: 'ENTREGADO', label: 'Vehículo Entregado', order: 10 }
];

const ETAPAS_ENTREGA = {
    'Documentación': 'DOCUMENTACION',
    'Preparación': 'PREPARACION',
    'Entrega programada': 'ENTREGA_PROGRAMADA',
    'Entregado': 'ENTREGADO'
};

export async function seguimientoPg(req, res) {

    try {

        // Verificar autenticación.
        if (!req.user) {
            return res.status(401).json({
                error: 'Debes iniciar sesión.'
            });
        }

        // Restringir el acceso al portal del cliente.
        if (req.user.roleCode !== 'CLIENTE_VIP') {
            return res.status(403).json({
                error: 'Acceso no autorizado.'
            });
        }

        const usuarioId =
            req.user.id ?? req.user.id_usuario;

        if (!usuarioId) {
            return res.status(401).json({
                error: 'No se pudo identificar al cliente.'
            });
        }

        // Obtener las ventas reales del cliente.
        const resultado = await query(`
            SELECT
                v.id_venta AS id,
                v.codigo AS code,
                v.vehiculo_id AS "vehicleId",
                ve.titulo AS "vehicleTitle",
                v.precio_rd AS "amountRd",
                v.vendido_en AS "updatedAt",

                COALESCE(
                    u.nombre_completo,
                    'Asesor Concierge'
                ) AS "advisorName",

                COALESCE(
                    (
                        SELECT jsonb_agg(
                            jsonb_build_object(
                                'etapa', s.etapa,
                                'fecha', s.fecha,
                                'cita', s.cita
                            )
                            ORDER BY s.fecha, s.id
                        )
                        FROM public.seguimiento_entregas s
                        WHERE s.venta_id = v.id_venta
                    ),
                    '[]'::jsonb
                ) AS historial

            FROM public.ventas v

            INNER JOIN public.vehiculos ve
                ON ve.id_vehiculo = v.vehiculo_id

            LEFT JOIN public.usuarios u
                ON u.id_usuario = v.asesor_id

            WHERE v.usuario_id = $1

            ORDER BY v.vendido_en DESC
        `, [usuarioId]);

        // Construir el seguimiento de cada compra.
        const operations = resultado.rows.map(venta => {

            const historial = venta.historial || [];

            const ultimaEtapa =
                historial[historial.length - 1];

            const currentStageCode =
                ultimaEtapa
                    ? ETAPAS_ENTREGA[ultimaEtapa.etapa]
                        || 'VENTA'
                    : 'VENTA';

            const etapasRegistradas = new Set([
                'VENTA',
                ...historial
                    .map(h => ETAPAS_ENTREGA[h.etapa])
                    .filter(Boolean)
            ]);

            return {
                id: venta.id,
                code: venta.code,
                vehicleId: venta.vehicleId,
                vehicleTitle: venta.vehicleTitle,
                advisorName: venta.advisorName,
                amountRd: Number(venta.amountRd),
                currentStageCode,

                updatedAt:
                    ultimaEtapa?.fecha ||
                    venta.updatedAt,

                stages: ETAPAS.map(etapa => ({

                    ...etapa,

                   completed:
    etapasRegistradas.has(etapa.code)
    && (
        etapa.code !== currentStageCode
        || currentStageCode === 'ENTREGADO'
    ),

current:
    etapa.code === currentStageCode
    && currentStageCode !== 'ENTREGADO'

                }))
            };
        });



// ==========================================
// CONSULTAS, COTIZACIONES Y RESERVAS
// ==========================================

const [consultas, cotizaciones, reservas, oportunidades] =
    await Promise.all([

    // Solicitudes del cliente.
    query(`
        SELECT
            s.id_solicitud AS id,
            s.codigo_seguimiento AS code,
            s.vehiculo_id AS "vehicleId",
            v.titulo AS "vehicleTitle",
            v.precio_rd AS "amountRd",
            s.updated_at AS "updatedAt",
            s.asesor_asignado_id AS "advisorId",
            COALESCE(u.nombre_completo,
                'Pendiente de asignación'
            ) AS "advisorName"

        FROM public.solicitudes_contacto s

        JOIN public.vehiculos v
            ON v.id_vehiculo = s.vehiculo_id

        LEFT JOIN public.usuarios u
            ON u.id_usuario = s.asesor_asignado_id

        WHERE s.usuario_id = $1
        AND s.estado::text NOT IN (
            'CANCELADA', 'CERRADA'
        )
        AND s.tipo_solicitud::text IN ('INFORMACION','COTIZACION')

    `, [usuarioId]),

    // Cotizaciones formalmente emitidas.
    query(`
        SELECT
            c.id,
            c.numero::text AS code,
            c.vehiculo_id AS "vehicleId",
            v.titulo AS "vehicleTitle",
            v.precio_rd AS "amountRd",
            c.emitida_en AS "updatedAt",
            c.asesor_id AS "advisorId",
            c.reserva_id AS "reservationId",
            c.venta_id AS "saleId",
            c.revision_de AS "revisionId",
            COALESCE(u.nombre_completo,
                'Asesor Concierge'
            ) AS "advisorName"

        FROM public.cotizaciones c

        JOIN public.vehiculos v
            ON v.id_vehiculo = c.vehiculo_id

        LEFT JOIN public.usuarios u
            ON u.id_usuario = c.asesor_id

        WHERE c.cliente_id = $1
        AND c.emitida_en IS NOT NULL
        AND c.rechazada_en IS NULL
        AND LOWER(c.estado) NOT IN (
            'borrador', 'rechazada', 'cancelada'
        )
        AND (
            c.vence_en > NOW()
            OR c.venta_id IS NOT NULL
            OR c.reserva_id IS NOT NULL
        )

    `, [usuarioId]),

    // Reservas de compra.
    query(`
        SELECT
            r.id_reserva AS id,
            r.codigo_reserva AS code,
            r.vehiculo_id AS "vehicleId",
            v.titulo AS "vehicleTitle",
            v.precio_rd AS "amountRd",
            r.updated_at AS "updatedAt",
            r.asesor_id AS "advisorId",
            r.solicitud_contacto_id AS "inquiryId",
            r.estado::text AS status,
            COALESCE(u.nombre_completo,
                'Pendiente de asignación'
            ) AS "advisorName"

        FROM public.reservas_citas r

        JOIN public.vehiculos v
            ON v.id_vehiculo = r.vehiculo_id

        LEFT JOIN public.usuarios u
            ON u.id_usuario = r.asesor_id

        WHERE r.usuario_id = $1
        AND r.tipo_cita::text = 'RESERVA_COMPRA'
        AND r.estado::text IN (
            'SOLICITADA',
            'CONFIRMADA',
            'COMPLETADA'
        )
        AND (
            r.estado::text = 'COMPLETADA'
            OR r.expira_en IS NULL
            OR r.expira_en > NOW()
        )

    `, [usuarioId]),

    // Relaciones entre operaciones comerciales.
    query(`
        SELECT
            id,
            vehiculo_id AS "vehicleId",
            cotizacion_id AS "quoteId",
            reserva_id AS "reservationId",
            venta_id AS "saleId"

        FROM public.oportunidades_comerciales

        WHERE cliente_id = $1
        AND motivo_perdida IS NULL

    `, [usuarioId])
]);

// ==========================================
// ORGANIZAR LAS ETAPAS
// ==========================================

function crearOperacion(registro, etapaActual, evidencias) {

    const registradas = new Set(evidencias);

    return {
        ...registro,

        code: String(registro.code),

        amountRd: Number(registro.amountRd || 0),

        currentStageCode: etapaActual,

        stages: ETAPAS.map(etapa => ({
            ...etapa,

           completed:
    registradas.has(etapa.code)
    && (
        etapa.code !== etapaActual
        || etapaActual === 'ENTREGADO'
    ),

current:
    etapa.code === etapaActual
    && etapaActual !== 'ENTREGADO'
        }))
    };
}

// ==========================================
// REGISTRAR LAS OPERACIONES
// ==========================================

const nodos = new Map();
const padres = new Map();

function registrar(clave, operacion) {
    nodos.set(clave, operacion);
    padres.set(clave, clave);
}

// Ventas recuperadas anteriormente.
for (const venta of operations) {
    registrar(`venta:${venta.id}`, venta);
}

// Solicitudes de información.
for (const consulta of consultas.rows) {

    const evidencias = ['SOLICITUD'];

    if (consulta.advisorId) {
        evidencias.push('ASESOR_ASIGNADO');
    }

    registrar(
        `consulta:${consulta.id}`,

        crearOperacion(
            consulta,
            consulta.advisorId
                ? 'ASESOR_ASIGNADO'
                : 'SOLICITUD',
            evidencias
        )
    );
}

// Cotizaciones emitidas.
for (const cotizacion of cotizaciones.rows) {

    const evidencias = ['COTIZACION'];

    if (cotizacion.advisorId) {
        evidencias.push('ASESOR_ASIGNADO');
    }

    registrar(
        `cotizacion:${cotizacion.id}`,

        crearOperacion(
            cotizacion,
            'COTIZACION',
            evidencias
        )
    );
}

// Reservas solicitadas y confirmadas.
for (const reserva of reservas.rows) {

    const confirmada = [
        'CONFIRMADA',
        'COMPLETADA'
    ].includes(reserva.status);

    const evidencias = ['SOLICITUD'];

    if (reserva.advisorId) {
        evidencias.push('ASESOR_ASIGNADO');
    }

    if (confirmada) {
        evidencias.push('RESERVA');
    }

    const etapaActual = confirmada
        ? 'RESERVA'
        : reserva.advisorId
            ? 'ASESOR_ASIGNADO'
            : 'SOLICITUD';

    registrar(
        `reserva:${reserva.id}`,

        crearOperacion(
            reserva,
            etapaActual,
            evidencias
        )
    );
}

// ==========================================
// VINCULAR REGISTROS SIN DUPLICARLOS
// ==========================================

function raiz(clave) {

    if (!padres.has(clave)) return null;

    const padre = padres.get(clave);

    if (padre !== clave) {
        padres.set(clave, raiz(padre));
    }

    return padres.get(clave);
}

function vincular(a, b) {

    if (!nodos.has(a) || !nodos.has(b)) {
        return;
    }

    const opA = nodos.get(a);
    const opB = nodos.get(b);

    // No vincular vehículos diferentes.
    if (!opA.vehicleId ||
        opA.vehicleId !== opB.vehicleId) {
        return;
    }

    const raizA = raiz(a);
    const raizB = raiz(b);

    if (raizA !== raizB) {
        padres.set(raizB, raizA);
    }
}


// =============================================
// RELACIÓN ENTRE CONSULTAS Y COTIZACIONES
// =============================================

const atribuciones = await query(`
    SELECT
        ac.consulta_id AS "inquiryId",
        ac.cotizacion_id AS "quoteId"

    FROM public.atribucion_consulta_cotizacion ac

    INNER JOIN public.cotizaciones c
        ON c.id = ac.cotizacion_id

    INNER JOIN public.solicitudes_contacto s
        ON s.id_solicitud = ac.consulta_id

    WHERE c.cliente_id = $1
      AND s.usuario_id = $1
      AND c.vehiculo_id = s.vehiculo_id

`, [usuarioId]);

for (const atribucion of atribuciones.rows) {

    vincular(
        `consulta:${atribucion.inquiryId}`,
        `cotizacion:${atribucion.quoteId}`
    );

}



// Relación entre reserva y solicitud.
for (const reserva of reservas.rows) {

    vincular(
        `reserva:${reserva.id}`,
        `consulta:${reserva.inquiryId}`
    );
}

// Relación entre cotización, reserva y venta.
for (const c of cotizaciones.rows) {

    vincular(
        `cotizacion:${c.id}`,
        `reserva:${c.reservationId}`
    );

    vincular(
        `cotizacion:${c.id}`,
        `venta:${c.saleId}`
    );

    vincular(
        `cotizacion:${c.id}`,
        `cotizacion:${c.revisionId}`
    );
}

// Utilizar los vínculos de las oportunidades.
for (const o of oportunidades.rows) {

    const claves = [
        `cotizacion:${o.quoteId}`,
        `reserva:${o.reservationId}`,
        `venta:${o.saleId}`
    ].filter(clave =>
        nodos.has(clave) &&
        (!o.vehicleId ||
            nodos.get(clave).vehicleId === o.vehicleId)
    );

    for (let i = 1; i < claves.length; i++) {
        vincular(claves[0], claves[i]);
    }
}

// ==========================================
// EVALUACIONES FINANCIERAS
// ==========================================

const financiamientos = await query(`

    WITH ultima_evaluacion AS (

        SELECT DISTINCT ON (o.id)

            f.id_simulacion AS id,
            o.codigo::text AS code,
            f.oportunidad_id AS "opportunityId",
            f.vehiculo_id AS "vehicleId",
            v.titulo AS "vehicleTitle",
            f.precio_snapshot_rd AS "amountRd",
            f.estado_gestion AS "financialStatus",
            f.created_at AS "updatedAt",

            o.cotizacion_id AS "quoteId",
            o.reserva_id AS "reservationId",
            o.venta_id AS "saleId",

            COALESCE(
                u.nombre_completo,
                'Asesor Concierge'
            ) AS "advisorName"

        FROM public.simulaciones_financiamiento f

        INNER JOIN public.oportunidades_comerciales o
            ON o.id = f.oportunidad_id
            AND o.cliente_id = f.usuario_id
            AND o.vehiculo_id = f.vehiculo_id

        INNER JOIN public.vehiculos v
            ON v.id_vehiculo = f.vehiculo_id

        LEFT JOIN public.usuarios u
            ON u.id_usuario =
                COALESCE(f.asesor_id, o.asesor_id)

        WHERE f.usuario_id = $1
        AND o.motivo_perdida IS NULL
        AND f.estado_gestion <> 'Simulación Pública'

        ORDER BY
            o.id,
            f.created_at DESC,
            f.id_simulacion DESC
    )

    SELECT *
    FROM ultima_evaluacion

    WHERE "financialStatus" IN (
        'En Evaluación Bancaria',
        'Pre-calificado',
        'Aprobado por Banco'
    )

`, [usuarioId]);

for (const financiamiento of financiamientos.rows) {

    const clave =
        `financiamiento:${financiamiento.id}`;

    const operacion = crearOperacion(
        financiamiento,
        'FINANCIAMIENTO',
        [
            'ASESOR_ASIGNADO',
            'FINANCIAMIENTO'
        ]
    );

    registrar(clave, operacion);

    vincular(
        clave,
        `cotizacion:${financiamiento.quoteId}`
    );

    vincular(
        clave,
        `reserva:${financiamiento.reservationId}`
    );

    vincular(
        clave,
        `venta:${financiamiento.saleId}`
    );
}


// ==========================================
// CONSOLIDAR LOS SEGUIMIENTOS
// ==========================================

const grupos = new Map();

for (const [clave, operacion] of nodos) {

    const principal = raiz(clave);

    if (!grupos.has(principal)) {
        grupos.set(principal, []);
    }

    grupos.get(principal).push(operacion);
}

function ordenEtapa(codigo) {

    return ETAPAS.find(
        etapa => etapa.code === codigo
    )?.order || 0;
}

const consolidadas = [];
const assignmentById = new Map((await customerReservations(pool,usuarioId)).map(r=>[r.id_reserva,r]));

for (const grupo of grupos.values()) {

    grupo.sort((a, b) =>
        ordenEtapa(b.currentStageCode)
        - ordenEtapa(a.currentStageCode)
        ||
        new Date(b.updatedAt)
        - new Date(a.updatedAt)
    );

    const principal = grupo[0];
    const assigned = grupo.map(op=>assignmentById.get(op.reservationId)||assignmentById.get(op.id)).find(Boolean);
    const evidencias = new Set();

    for (const operacion of grupo) {

        for (const etapa of operacion.stages) {

            if (etapa.completed || etapa.current) {
                evidencias.add(etapa.code);
            }
        }
    }

    consolidadas.push(
        crearOperacion(
            assigned?{...principal,reservationId:assigned.id_reserva,reservation:assigned,
              advisorName:assigned.advisor?.name||'Pendiente de asignación'}:principal,
            principal.currentStageCode,
            [...evidencias]
        )
    );
}

// Reemplazar los resultados por las operaciones
// consolidadas.

operations.splice(
    0,
    operations.length,
    ...consolidadas
);

operations.sort(
    (a, b) =>
        new Date(b.updatedAt)
        - new Date(a.updatedAt)
);





        // Recuperar el resumen comercial del cliente.
        const resumen = await query(`
            SELECT
                (
                    SELECT COUNT(*)::int
                    FROM public.solicitudes_contacto
                    WHERE usuario_id = $1
                ) AS "inquiriesCount",

                (
                    SELECT COUNT(*)::int
                    FROM public.reservas_citas
                    WHERE usuario_id = $1
                    AND tipo_cita::text = 'RESERVA_COMPRA'
                ) AS "reservationsCount",

                (
                    SELECT COUNT(*)::int
                    FROM public.ventas
                    WHERE usuario_id = $1
                ) AS "salesCount",

                (
                    SELECT COUNT(*)::int
                    FROM public.cotizaciones
                    WHERE cliente_id = $1
                ) AS "quotesCount",

                (
                    SELECT COUNT(*)::int
                    FROM public.simulaciones_financiamiento
                    WHERE usuario_id = $1
                ) AS "financingCount"

        `, [usuarioId]);

        // Enviar los datos al frontend.
        return res.json({
            stagesCatalog: ETAPAS,
            operations,
            summary: resumen.rows[0]
        });

    } catch (error) {

        console.error(
            '[Seguimiento PostgreSQL]',
            error.code,
            error.message
        );

        return res.status(500).json({
            error: 'No se pudo consultar el seguimiento.'
        });
    }
}
