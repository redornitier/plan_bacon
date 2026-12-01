ALTER TABLE platos ADD COLUMN archivado INTEGER NOT NULL DEFAULT 0 CHECK(archivado IN (0,1));
ALTER TABLE restaurantes ADD COLUMN archivado INTEGER NOT NULL DEFAULT 0 CHECK(archivado IN (0,1));

CREATE TABLE grupos_app (
  restaurante_base TEXT PRIMARY KEY,
  grupo_id TEXT NOT NULL REFERENCES grupos(id)
);
INSERT INTO grupos_app SELECT id, grupo_id FROM restaurantes;
CREATE TRIGGER restaurantes_registrar_grupo AFTER INSERT ON restaurantes
BEGIN INSERT INTO grupos_app VALUES(NEW.id, NEW.grupo_id); END;
-- A repeated initial seed must not bring a deliberately removed venue back.
CREATE TRIGGER restaurantes_omitir_retirado BEFORE INSERT ON restaurantes
WHEN EXISTS (SELECT 1 FROM grupos_app WHERE restaurante_base=NEW.id)
 AND NOT EXISTS (SELECT 1 FROM restaurantes WHERE id=NEW.id)
BEGIN SELECT RAISE(IGNORE); END;

CREATE VIEW admin_comprobacion AS SELECT 1 AS coincide;
CREATE TRIGGER admin_comprobar INSTEAD OF INSERT ON admin_comprobacion
WHEN NEW.coincide IS NOT 1 BEGIN SELECT RAISE(ABORT, 'admin_ficha_cambiada'); END;

-- Check at write time as a manager may archive while a photo or menu is being submitted.
CREATE TRIGGER platos_local_activo BEFORE INSERT ON platos
WHEN EXISTS (SELECT 1 FROM restaurantes WHERE id=NEW.restaurante_id AND archivado=1)
BEGIN SELECT RAISE(ABORT, 'catalogo_archivado'); END;
CREATE TRIGGER menus_local_activo BEFORE INSERT ON menus_dia
WHEN EXISTS (SELECT 1 FROM restaurantes WHERE id=NEW.restaurante_id AND archivado=1)
BEGIN SELECT RAISE(ABORT, 'catalogo_archivado'); END;
CREATE VIEW platos_archivados AS SELECT d.id FROM platos d JOIN restaurantes r ON r.id=d.restaurante_id
 WHERE d.archivado=1 OR r.archivado=1;
CREATE TRIGGER menu_plato_activo BEFORE INSERT ON menu_platos
WHEN NEW.plato_id IN (SELECT id FROM platos_archivados)
BEGIN SELECT RAISE(ABORT, 'catalogo_archivado'); END;
CREATE TRIGGER opiniones_plato_activo BEFORE INSERT ON opiniones
WHEN NEW.plato_id IN (SELECT id FROM platos_archivados)
BEGIN SELECT RAISE(ABORT, 'catalogo_archivado'); END;
CREATE TRIGGER opiniones_editar_plato_activo BEFORE UPDATE OF foto_clave,valoracion,comentario ON opiniones
WHEN NEW.plato_id IN (SELECT id FROM platos_archivados)
BEGIN SELECT RAISE(ABORT, 'catalogo_archivado'); END;
CREATE INDEX opiniones_foto ON opiniones(foto_clave);
