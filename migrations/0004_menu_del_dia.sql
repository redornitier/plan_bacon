-- A dish and its names always belong to the same restaurant.
CREATE UNIQUE INDEX platos_restaurante_id ON platos(restaurante_id, id);

CREATE TABLE platos_alias (
  restaurante_id TEXT NOT NULL,
  nombre_normalizado TEXT NOT NULL,
  nombre TEXT NOT NULL,
  plato_id TEXT NOT NULL,
  PRIMARY KEY(restaurante_id, nombre_normalizado),
  FOREIGN KEY(restaurante_id, plato_id) REFERENCES platos(restaurante_id, id) ON DELETE CASCADE
);
CREATE INDEX platos_alias_ficha ON platos_alias(restaurante_id, plato_id);

-- Keep canonical names and confirmed aliases in one unambiguous namespace,
-- including ordinary catalog additions and maintenance renames.
CREATE TRIGGER alias_comprobar BEFORE INSERT ON platos_alias
WHEN EXISTS (SELECT 1 FROM platos WHERE restaurante_id=NEW.restaurante_id
             AND nombre_normalizado=NEW.nombre_normalizado AND id<>NEW.plato_id)
  OR EXISTS (SELECT 1 FROM platos_alias WHERE restaurante_id=NEW.restaurante_id
             AND nombre_normalizado=NEW.nombre_normalizado AND plato_id<>NEW.plato_id)
BEGIN SELECT RAISE(ABORT, 'menu_nombre_ocupado'); END;
CREATE TRIGGER platos_comprobar_alias BEFORE INSERT ON platos
WHEN EXISTS (SELECT 1 FROM platos_alias WHERE restaurante_id=NEW.restaurante_id
             AND nombre_normalizado=NEW.nombre_normalizado AND plato_id<>NEW.id)
BEGIN SELECT RAISE(ABORT, 'menu_nombre_ocupado'); END;
CREATE TRIGGER platos_renombrar_alias BEFORE UPDATE OF nombre_normalizado, restaurante_id ON platos
WHEN EXISTS (SELECT 1 FROM platos_alias WHERE restaurante_id=NEW.restaurante_id
             AND nombre_normalizado=NEW.nombre_normalizado AND plato_id<>NEW.id)
BEGIN SELECT RAISE(ABORT, 'menu_nombre_ocupado'); END;

CREATE TABLE menus_dia (
  restaurante_id TEXT NOT NULL REFERENCES restaurantes(id) ON DELETE CASCADE,
  fecha TEXT NOT NULL,
  revision TEXT NOT NULL,
  revision_anterior TEXT,
  PRIMARY KEY(restaurante_id, fecha)
);
-- Abort the entire confirmation batch if another editor has already published.
CREATE TRIGGER menus_comprobar_revision BEFORE INSERT ON menus_dia
WHEN NEW.revision_anterior IS NOT (SELECT revision FROM menus_dia
  WHERE restaurante_id=NEW.restaurante_id AND fecha=NEW.fecha)
BEGIN SELECT RAISE(ABORT, 'menu_revision_cambiada'); END;

CREATE TABLE menu_platos (
  restaurante_id TEXT NOT NULL,
  fecha TEXT NOT NULL,
  orden INTEGER NOT NULL,
  nombre TEXT NOT NULL,
  plato_id TEXT NOT NULL,
  PRIMARY KEY(restaurante_id, fecha, orden),
  FOREIGN KEY(restaurante_id, fecha) REFERENCES menus_dia(restaurante_id, fecha) ON DELETE CASCADE,
  FOREIGN KEY(restaurante_id, plato_id) REFERENCES platos(restaurante_id, id) ON DELETE CASCADE
);
CREATE INDEX menu_platos_ficha_fecha ON menu_platos(plato_id, fecha);
