CREATE OR REPLACE FUNCTION public.fn_calcular_financiamiento_por_precio(p_precio_rd numeric, p_entrada_inicial_rd numeric, p_plazo_meses smallint)
 RETURNS TABLE(precio_rd numeric, entrada_inicial_rd numeric, porcentaje_inicial numeric, monto_financiar_rd numeric, plazo_meses smallint, tasa_anual_aplicada numeric, cuota_mensual_rd numeric)
 LANGUAGE plpgsql
AS $function$

DECLARE
    v_precio       NUMERIC(14,2);
    v_config       RECORD;
    v_plan         RECORD;
    v_tasa_anual   NUMERIC(5,2);
    v_inicial      NUMERIC(14,2);
    v_pct          NUMERIC(5,2);
    v_financiar    NUMERIC(14,2);
    v_tasa_mensual NUMERIC(12,8);
    v_cuota        NUMERIC(14,2);

BEGIN

    -- Validar el precio recibido.

    IF p_precio_rd IS NULL
        OR p_precio_rd <= 0
        OR p_precio_rd::text IN (
            'NaN', 'Infinity', '-Infinity'
        )
    THEN
        RAISE EXCEPTION
            'El precio financiero no es válido';
    END IF;

    v_precio := ROUND(p_precio_rd, 2);

    IF v_precio <= 0 THEN
        RAISE EXCEPTION 'Precio inválido';
    END IF;

    -- Obtener configuración financiera activa.

    SELECT *
    INTO v_config
    FROM parametros_financiamiento
    WHERE activo = TRUE
        AND moneda_codigo = 'RD'
    ORDER BY id_config
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'No hay configuración de financiamiento activa';
    END IF;

    -- Obtener el plan financiero.

    SELECT p.*
    INTO v_plan
    FROM planes_financiamiento_plazos p
    WHERE p.config_id = v_config.id_config
        AND p.plazo_meses = p_plazo_meses
        AND p.activo = TRUE
    ORDER BY p.id_plazo
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Plazo de % meses no habilitado',
            p_plazo_meses;
    END IF;

    -- Obtener tasa anual.

    v_tasa_anual := COALESCE(
        v_plan.tasa_anual_especifica,
        v_config.tasa_anual_defecto
    );

    -- Calcular entrada inicial.

    v_inicial := COALESCE(
        p_entrada_inicial_rd,
        ROUND(
            v_precio *
            (v_config.inicial_defecto_pct / 100.0),
            2
        )
    );

    -- Validar límites de la inicial.

    IF v_inicial::text IN (
        'NaN', 'Infinity', '-Infinity'
    )
    OR v_inicial < ROUND(
        v_precio *
        (v_config.inicial_minimo_pct / 100.0),
        2
    )
    OR v_inicial > ROUND(
        v_precio *
        (v_config.inicial_maximo_pct / 100.0),
        2
    ) THEN

        RAISE EXCEPTION
            'La entrada inicial debe estar entre % y % por ciento',
            v_config.inicial_minimo_pct,
            v_config.inicial_maximo_pct;

    END IF;

    -- Calcular porcentaje inicial.

    v_pct := ROUND(
        (v_inicial / v_precio) * 100.0,
        2
    );

    -- Calcular monto financiado.

    v_financiar := GREATEST(
        0,
        v_precio - v_inicial
    );

    v_tasa_mensual :=
        (v_tasa_anual / 100.0) / 12.0;

    -- Calcular cuota mensual.

    v_cuota := CASE

        WHEN v_financiar = 0 THEN 0

        WHEN v_tasa_mensual = 0 THEN
            ROUND(
                v_financiar / p_plazo_meses,
                2
            )

        ELSE ROUND(
            (
                v_financiar
                * v_tasa_mensual
                * POWER(
                    1 + v_tasa_mensual,
                    p_plazo_meses
                )
            ) /
            (
                POWER(
                    1 + v_tasa_mensual,
                    p_plazo_meses
                ) - 1
            ),
            0
        )

    END;

    RETURN QUERY
    SELECT
        v_precio,
        v_inicial,
        v_pct,
        v_financiar,
        p_plazo_meses,
        v_tasa_anual,
        v_cuota;

END;

$function$;
