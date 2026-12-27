DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.historial_accesos_auth'::regclass
      AND tgfoid = to_regprocedure('public.fn_trg_bloquear_por_intentos_fallidos()')
      AND tgtype = 5
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'La base no tiene el disparador histórico de bloqueo por intentos.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_trg_bloquear_por_intentos_fallidos()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_fallos_recientes integer;
BEGIN
  IF NEW.tipo_evento = 'LOGIN_FALLIDO' AND NEW.usuario_id IS NOT NULL THEN
    SELECT count(*) INTO v_fallos_recientes
    FROM public.historial_accesos_auth
    WHERE usuario_id = NEW.usuario_id
      AND tipo_evento = 'LOGIN_FALLIDO'
      AND created_at >= now() - interval '15 minutes';

    IF v_fallos_recientes >= 5 THEN
      -- A successful login or password reset starts a new series without removing audit records.
      UPDATE public.usuarios
      SET bloqueado_hasta = now() + interval '15 minutes'
      WHERE id_usuario = NEW.usuario_id
        AND intentos_fallidos >= 5;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
