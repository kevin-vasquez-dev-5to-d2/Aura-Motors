ALTER TABLE studio_opciones ALTER COLUMN precio_rd DROP NOT NULL;

CREATE FUNCTION registrar_catalogo_studio(p_vehiculo uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO studio_unidades(vehiculo_id,activa,modalidad)
    VALUES(p_vehiculo,true,'Sujeta a pedido')
    ON CONFLICT(vehiculo_id) DO NOTHING;

  INSERT INTO studio_opciones(vehiculo_id,etapa,grupo,nombre,precio_rd,accesorio)
  SELECT u.vehiculo_id,o.etapa,o.grupo,o.nombre,NULL,o.accesorio
  FROM studio_unidades u JOIN vehiculos v ON v.id_vehiculo=u.vehiculo_id
  CROSS JOIN (VALUES
    ('Exterior','Película de protección','PPF transparente',true),
    ('Exterior','Película de protección','PPF satinado',true),
    ('Exterior','Acabado de pintura','Tratamiento cerámico',true),
    ('Exterior','Aros','Aros forjados a medida',true),
    ('Interior','Tapicería','Cuero napa',false),
    ('Interior','Acabados de cabina','Inserciones de microfibra prémium',true),
    ('Interior','Alfombras','Alfombras a medida con ribete personalizado',true),
    ('Tecnología','Cámaras','Cámara de conducción delantera y trasera',true),
    ('Tecnología','Protección de carga','Protector a medida para maletero o caja',true)
  ) o(etapa,grupo,nombre,accesorio)
  WHERE u.vehiculo_id=p_vehiculo AND u.activa AND (v.condicion='Nuevo' OR o.accesorio)
  ON CONFLICT(vehiculo_id,grupo,nombre) DO NOTHING;
END;
$$;

CREATE FUNCTION publicar_catalogo_studio() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF OLD.publicado AND OLD.estado_inventario='DISPONIBLE' THEN RETURN NEW; END IF;
  END IF;
  PERFORM registrar_catalogo_studio(NEW.id_vehiculo);
  RETURN NEW;
END;
$$;

CREATE TRIGGER vehiculo_publicado_studio
  AFTER INSERT OR UPDATE OF publicado,estado_inventario ON vehiculos
  FOR EACH ROW WHEN (NEW.publicado AND NEW.estado_inventario='DISPONIBLE')
  EXECUTE FUNCTION publicar_catalogo_studio();

SELECT registrar_catalogo_studio(id_vehiculo)
FROM vehiculos WHERE publicado AND estado_inventario='DISPONIBLE';
