CREATE TABLE rewards_levels (
  id smallint PRIMARY KEY CHECK (id BETWEEN 1 AND 4),
  name varchar(80) NOT NULL CHECK (length(trim(name))>0),
  threshold integer NOT NULL UNIQUE DEFERRABLE CHECK (threshold>=0),
  discount_pct numeric(5,2) NOT NULL CHECK (discount_pct BETWEEN 0 AND 100),
  benefits jsonb NOT NULL CHECK (jsonb_typeof(benefits)='array')
);
INSERT INTO rewards_levels VALUES
 (1,'Aura Silver',0,0,'["Promociones exclusivas","Notificaciones de novedades","Ofertas personalizadas"]'),
 (2,'Aura Gold',1000,2,'["Atención comercial preferencial","Acceso anticipado a promociones elegibles","Beneficios en servicios seleccionados"]'),
 (3,'Aura Platinum',2500,3,'["Atención prioritaria","Pruebas de manejo preferenciales","Beneficios de posventa e invitaciones cuando estén disponibles"]'),
 (4,'Aura Black Elite',5000,5,'["Atención personalizada VIP","Acceso anticipado a unidades seleccionadas","Prioridad según disponibilidad","Beneficios de mantenimiento y posventa elegibles"]');

CREATE TABLE rewards_rules (
  activity text PRIMARY KEY CHECK (activity IN ('sale','tradein','referral','service','anniversary')),
  points integer NOT NULL CHECK (points BETWEEN 0 AND 1000000),
  unit_rd numeric(14,2) CHECK (unit_rd>0),
  valid_days integer CHECK (valid_days BETWEEN 1 AND 3650),
  enabled boolean NOT NULL DEFAULT true,
  CHECK ((activity='sale')=(unit_rd IS NOT NULL))
);
INSERT INTO rewards_rules VALUES ('sale',10,10000,730,true),('tradein',250,NULL,730,true),
 ('referral',500,NULL,730,true),('service',100,NULL,730,true),('anniversary',200,NULL,730,true);

CREATE TABLE rewards_policy (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  margin_pct numeric(5,2) NOT NULL CHECK (margin_pct BETWEEN 0 AND 99),
  downgrade boolean NOT NULL DEFAULT true,
  inactive_days integer NOT NULL CHECK (inactive_days>=30),
  high_value_rd numeric(14,2) NOT NULL CHECK (high_value_rd>0),
  vip_value_rd numeric(14,2) NOT NULL CHECK (vip_value_rd>=high_value_rd)
);
INSERT INTO rewards_policy VALUES (true,5,true,540,5000000,10000000);

CREATE TABLE rewards_members (
  customer_id uuid PRIMARY KEY REFERENCES usuarios(id_usuario),
  number uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  referral_code text NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(12),'hex'),
  joined_at timestamptz NOT NULL DEFAULT now(),
  suspended boolean NOT NULL DEFAULT false,
  suspension_reason varchar(240),
  level_id smallint NOT NULL DEFAULT 1 REFERENCES rewards_levels(id),
  anniversary_year integer NOT NULL DEFAULT 0 CHECK (anniversary_year>=0),
  CHECK (NOT suspended OR coalesce(length(trim(suspension_reason)),0)>0)
);
CREATE INDEX rewards_members_level_idx ON rewards_members(level_id,customer_id);

CREATE TABLE rewards_level_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id uuid NOT NULL REFERENCES rewards_members(customer_id),
  previous_level smallint REFERENCES rewards_levels(id),
  level_id smallint NOT NULL REFERENCES rewards_levels(id),
  points bigint NOT NULL CHECK (points>=0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rewards_level_history_member_idx ON rewards_level_history(customer_id,id DESC);

CREATE TABLE rewards_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(140) NOT NULL CHECK (length(trim(name))>0),
  description varchar(1200) NOT NULL,
  category text NOT NULL CHECK (category IN ('Vehículo','Accesorios','Mantenimiento','Preparación','Posventa','Experiencia','Atención','Promoción')),
  points integer NOT NULL CHECK (points>=0),
  min_level smallint NOT NULL REFERENCES rewards_levels(id),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  active boolean NOT NULL DEFAULT false,
  stock integer CHECK (stock>0),
  per_customer integer NOT NULL DEFAULT 1 CHECK (per_customer>0),
  period_days integer CHECK (period_days BETWEEN 1 AND 3650),
  conditions varchar(1200) NOT NULL DEFAULT '',
  requires_approval boolean NOT NULL DEFAULT true,
  stacks_with_promotion boolean NOT NULL DEFAULT false,
  discount_pct numeric(5,2) NOT NULL DEFAULT 0 CHECK (discount_pct BETWEEN 0 AND 100),
  cost_rd numeric(14,2) NOT NULL DEFAULT 0 CHECK (cost_rd>=0),
  brand_id integer REFERENCES marcas(id_marca),
  model_id integer REFERENCES modelos(id_modelo),
  vehicle_id uuid REFERENCES vehiculos(id_vehiculo),
  site_id integer REFERENCES sedes_ateliers(id_sede),
  CHECK (ends_at>starts_at),
  CHECK ((category='Vehículo')=(discount_pct>0))
);

CREATE TABLE rewards_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(140) NOT NULL CHECK (length(trim(name))>0),
  description varchar(1200) NOT NULL,
  min_level smallint REFERENCES rewards_levels(id),
  segment text CHECK (segment IN ('Nuevo','Activo','Recurrente','Alto valor','VIP','Inactivo','Reactivación')),
  promotion_id uuid REFERENCES promociones(id),
  reward_id uuid REFERENCES rewards_catalog(id),
  bonus integer NOT NULL DEFAULT 0 CHECK (bonus BETWEEN 0 AND 1000000),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  active boolean NOT NULL DEFAULT false,
  CHECK (ends_at>starts_at)
);

CREATE TABLE rewards_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES rewards_members(customer_id),
  reward_id uuid NOT NULL REFERENCES rewards_catalog(id),
  vehicle_id uuid REFERENCES vehiculos(id_vehiculo),
  quote_id uuid REFERENCES cotizaciones(id),
  sale_id uuid REFERENCES ventas(id_venta),
  request_key uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('Solicitado','Reservado','Canjeado','Liberado','Revertido')),
  points integer NOT NULL CHECK (points>=0),
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot)='object'),
  requested_by uuid NOT NULL REFERENCES usuarios(id_usuario),
  approved_by uuid REFERENCES usuarios(id_usuario),
  note varchar(240),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  finished_at timestamptz,
  UNIQUE(customer_id,request_key)
);
CREATE UNIQUE INDEX rewards_one_open_offer ON rewards_redemptions(customer_id,reward_id)
 WHERE state IN ('Solicitado','Reservado');
CREATE UNIQUE INDEX rewards_one_quote ON rewards_redemptions(quote_id)
 WHERE quote_id IS NOT NULL AND state IN ('Reservado','Canjeado','Revertido');
CREATE INDEX rewards_redemptions_offer_idx ON rewards_redemptions(reward_id,state,created_at);
CREATE INDEX rewards_redemptions_expiry_idx ON rewards_redemptions(expires_at) WHERE state IN ('Solicitado','Reservado');

CREATE TABLE rewards_referrals (
  referred_id uuid PRIMARY KEY REFERENCES usuarios(id_usuario),
  referrer_id uuid NOT NULL REFERENCES rewards_members(customer_id),
  sale_id uuid UNIQUE REFERENCES ventas(id_venta),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (referred_id<>referrer_id)
);
CREATE INDEX rewards_referrals_referrer_idx ON rewards_referrals(referrer_id);

CREATE TABLE rewards_sale_reversals (
  sale_id uuid PRIMARY KEY REFERENCES ventas(id_venta),
  actor_id uuid NOT NULL REFERENCES usuarios(id_usuario),
  reason varchar(240) NOT NULL CHECK (length(trim(reason))>=5),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE rewards_ledger (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id uuid NOT NULL REFERENCES rewards_members(customer_id),
  kind text NOT NULL CHECK (kind IN ('Earn','Adjust','Hold','Release','Redeem','Expire','Reverse')),
  available integer NOT NULL,
  qualifying integer NOT NULL DEFAULT 0,
  description varchar(240) NOT NULL,
  event_key text NOT NULL UNIQUE,
  lot_id bigint REFERENCES rewards_ledger(id),
  sale_id uuid REFERENCES ventas(id_venta),
  redemption_id uuid REFERENCES rewards_redemptions(id),
  campaign_id uuid REFERENCES rewards_campaigns(id),
  actor_id uuid REFERENCES usuarios(id_usuario),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (lot_id IS NOT NULL OR available>=0),
  CHECK (expires_at IS NULL OR (lot_id IS NULL AND available>0))
);
CREATE INDEX rewards_ledger_member_idx ON rewards_ledger(customer_id,id DESC);
CREATE INDEX rewards_ledger_lot_idx ON rewards_ledger(lot_id) WHERE lot_id IS NOT NULL;
CREATE INDEX rewards_ledger_sale_idx ON rewards_ledger(sale_id) WHERE sale_id IS NOT NULL;
CREATE INDEX rewards_ledger_redemption_idx ON rewards_ledger(redemption_id) WHERE redemption_id IS NOT NULL;
CREATE INDEX rewards_ledger_expiry_idx ON rewards_ledger(expires_at) WHERE expires_at IS NOT NULL;

CREATE VIEW rewards_lots AS
 SELECT g.id,g.customer_id,g.created_at,g.expires_at,g.sale_id,
   g.available+coalesce((SELECT sum(d.available) FROM rewards_ledger d WHERE d.lot_id=g.id),0) AS balance
 FROM rewards_ledger g WHERE g.lot_id IS NULL AND g.available>0;

CREATE VIEW rewards_balances AS
 SELECT m.customer_id,
   coalesce((SELECT sum(l.balance) FROM rewards_lots l WHERE l.customer_id=m.customer_id AND (l.expires_at IS NULL OR l.expires_at>now())),0) AS available,
   greatest(coalesce((SELECT sum(l.qualifying) FROM rewards_ledger l WHERE l.customer_id=m.customer_id),0),0) AS qualifying
 FROM rewards_members m;

CREATE VIEW rewards_profiles AS
 SELECT u.id_usuario customer_id, u.nombre_completo name, u.created_at customer_since, p.asesor_id advisor_id,
   m.joined_at,m.level_id,m.suspended,b.available,b.qualifying,
   coalesce(s.purchases,0) purchases, coalesce(s.amount,0) amount_rd,s.last_sale,s.first_sale,s.average_days,
   coalesce(t.total,0) tradeins,coalesce(a.total,0) services,coalesce(f.total,0) referrals,
   CASE WHEN coalesce(s.last_sale,u.created_at)<now()-make_interval(days=>cfg.inactive_days)
      THEN CASE WHEN s.purchases>=1 THEN 'Reactivación' ELSE 'Inactivo' END
      WHEN s.amount>=cfg.vip_value_rd THEN 'VIP'
      WHEN s.amount>=cfg.high_value_rd THEN 'Alto valor'
      WHEN s.purchases>=2 THEN 'Recurrente'
      WHEN s.purchases=1 OR a.total>0 OR t.total>0 THEN 'Activo' ELSE 'Nuevo' END AS segment
 FROM usuarios u JOIN roles r ON r.id_rol=u.rol_id AND r.codigo='CLIENTE_VIP'
 LEFT JOIN perfiles_crm p ON p.usuario_id=u.id_usuario
 LEFT JOIN rewards_members m ON m.customer_id=u.id_usuario LEFT JOIN rewards_balances b ON b.customer_id=u.id_usuario
 CROSS JOIN rewards_policy cfg
 LEFT JOIN LATERAL (SELECT count(*)::int purchases,sum(v.precio_rd) amount,max(v.vendido_en) last_sale,min(v.vendido_en) first_sale,
   round(extract(epoch FROM (max(v.vendido_en)-min(v.vendido_en)))/86400/nullif(count(*)-1,0),1) average_days
   FROM ventas v WHERE v.usuario_id=u.id_usuario AND NOT EXISTS(SELECT 1 FROM rewards_sale_reversals x WHERE x.sale_id=v.id_venta)) s ON true
 LEFT JOIN LATERAL (SELECT count(*)::int total FROM tasaciones t WHERE t.cliente_id=u.id_usuario AND t.estado='Completada'
   AND EXISTS(SELECT 1 FROM compras_vehiculos c WHERE c.tasacion_id=t.id)) t ON true
 LEFT JOIN LATERAL (SELECT count(*)::int total FROM servicios_posventa a JOIN ventas v ON v.id_venta=a.venta_id
   WHERE v.usuario_id=u.id_usuario AND a.estado='Completado'
   AND NOT EXISTS(SELECT 1 FROM rewards_sale_reversals x WHERE x.sale_id=v.id_venta)) a ON true
 LEFT JOIN LATERAL (SELECT count(*)::int total FROM rewards_referrals f WHERE f.referrer_id=u.id_usuario AND f.sale_id IS NOT NULL
   AND NOT EXISTS(SELECT 1 FROM rewards_sale_reversals x WHERE x.sale_id=f.sale_id)) f ON true
 WHERE NOT u.contacto_crm;

CREATE UNIQUE INDEX IF NOT EXISTS avisos_rewards_origin_idx ON avisos_cliente(cliente_id,origen_comercial)
 WHERE origen_comercial LIKE 'rewards:%';
