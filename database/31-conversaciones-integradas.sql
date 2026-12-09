CREATE TABLE IF NOT EXISTS public.conversaciones_cliente (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES public.usuarios(id_usuario),
  asesor_id uuid NOT NULL REFERENCES public.usuarios(id_usuario),
  asunto varchar(150) NOT NULL CHECK (length(btrim(asunto)) > 0),
  creada_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conversaciones_cliente_participantes UNIQUE (id, cliente_id, asesor_id)
);

ALTER TABLE public.mensajes_cliente
  ADD COLUMN IF NOT EXISTS conversacion_id uuid,
  ADD COLUMN IF NOT EXISTS aviso_correo_pendiente_en timestamptz;

ALTER TABLE public.mensajes_cliente
  ADD CONSTRAINT mensajes_cliente_conversacion_fk
  FOREIGN KEY (conversacion_id, cliente_id, asesor_id)
  REFERENCES public.conversaciones_cliente (id, cliente_id, asesor_id);

CREATE INDEX IF NOT EXISTS conversaciones_cliente_cliente_fecha_idx
  ON public.conversaciones_cliente (cliente_id, creada_en DESC);

CREATE INDEX IF NOT EXISTS conversaciones_cliente_asesor_fecha_idx
  ON public.conversaciones_cliente (asesor_id, creada_en DESC);

CREATE INDEX IF NOT EXISTS mensajes_cliente_conversacion_fecha_idx
  ON public.mensajes_cliente (conversacion_id, enviado_en);

CREATE INDEX IF NOT EXISTS mensajes_cliente_aviso_pendiente_idx
  ON public.mensajes_cliente (aviso_correo_pendiente_en) WHERE aviso_correo_pendiente_en IS NOT NULL;
