ALTER TABLE public.ventas
  ADD COLUMN IF NOT EXISTS financiamiento_id uuid REFERENCES public.simulaciones_financiamiento(id_simulacion);

CREATE UNIQUE INDEX IF NOT EXISTS ventas_financiamiento_unico
  ON public.ventas (financiamiento_id) WHERE financiamiento_id IS NOT NULL;
