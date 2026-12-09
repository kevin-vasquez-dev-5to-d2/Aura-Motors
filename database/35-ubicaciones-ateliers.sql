ALTER TABLE sedes_ateliers
  ADD COLUMN latitud numeric(9,6),
  ADD COLUMN longitud numeric(9,6),
  ADD COLUMN municipio varchar(100),
  ADD COLUMN sector varchar(100),
  ADD COLUMN google_place_id varchar(255),
  ADD COLUMN foto_url text,
  ADD CONSTRAINT ck_atelier_coordenadas CHECK (
    (latitud IS NULL AND longitud IS NULL)
    OR (latitud IS NOT NULL AND longitud IS NOT NULL AND latitud BETWEEN -90 AND 90 AND longitud BETWEEN -180 AND 180)
  );
