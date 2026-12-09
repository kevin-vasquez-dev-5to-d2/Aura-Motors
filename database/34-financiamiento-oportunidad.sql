ALTER TABLE public.simulaciones_financiamiento ADD COLUMN IF NOT EXISTS oportunidad_id uuid;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.simulaciones_financiamiento'::regclass AND conname='fk_financiamiento_oportunidad'
  ) THEN
    ALTER TABLE public.simulaciones_financiamiento
      ADD CONSTRAINT fk_financiamiento_oportunidad FOREIGN KEY (oportunidad_id)
      REFERENCES public.oportunidades_comerciales(id) ON DELETE SET NULL;
  END IF;
END;
$migration$;

CREATE INDEX IF NOT EXISTS idx_financiamiento_oportunidad ON public.simulaciones_financiamiento(oportunidad_id);
