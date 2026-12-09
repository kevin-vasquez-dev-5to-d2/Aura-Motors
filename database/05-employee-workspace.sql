-- ============================================================================
-- AURA MOTORS DOMINICANA — MIGRACIÓN 05: EMPLOYEE WORKSPACE BASE
-- ============================================================================

ALTER TABLE perfiles_crm
  ADD COLUMN IF NOT EXISTS asesor_id UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS contacto_preferido VARCHAR(40) NOT NULL DEFAULT 'WhatsApp';

ALTER TABLE simulaciones_financiamiento
  ADD COLUMN IF NOT EXISTS asesor_id UUID REFERENCES usuarios(id_usuario) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS estado_bancario VARCHAR(50) NOT NULL DEFAULT 'Simulación';

CREATE TABLE IF NOT EXISTS notas_cliente_crm (
  id_nota               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id            UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE CASCADE,
  autor_id              UUID NOT NULL REFERENCES usuarios(id_usuario) ON DELETE RESTRICT,
  texto                 TEXT NOT NULL,
  vencimiento           TIMESTAMPTZ,
  completado_en         TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notas_cliente_usuario_autor ON notas_cliente_crm (usuario_id, autor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_perfiles_crm_asesor ON perfiles_crm (asesor_id);
