-- Each source has one outcome. Historical contributions start with no credit.
CREATE TABLE pringue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  perfil_id TEXT NOT NULL REFERENCES perfiles(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK(tipo IN ('plato','menu','valoracion','nombre')),
  origen TEXT NOT NULL,
  detalle TEXT NOT NULL,
  base INTEGER NOT NULL,
  puntos INTEGER NOT NULL,
  motivo TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 0,
  revision TEXT NOT NULL DEFAULT '' CHECK(revision IN ('','solicitada','confirmada')),
  UNIQUE(tipo, origen),
  CHECK ((tipo='plato' AND base=1 AND puntos=1)
    OR (tipo='menu' AND base=2 AND puntos=2)
    OR (tipo='valoracion' AND base IN (0,2) AND (puntos=base OR puntos=-1))
    OR (tipo='nombre' AND base=0 AND puntos IN (-1,0)))
);
CREATE INDEX pringue_perfil ON pringue(perfil_id,id);

-- The author of the current name may change after a correction or a menu rename.
ALTER TABLE platos ADD COLUMN autor_nombre TEXT REFERENCES perfiles(id) ON DELETE SET NULL;
ALTER TABLE platos ADD COLUMN cambio_de_carta INTEGER NOT NULL DEFAULT 0 CHECK(cambio_de_carta IN (0,1));
UPDATE platos SET autor_nombre=creado_por;
CREATE TRIGGER pringue_alta_plato AFTER INSERT ON platos BEGIN
  UPDATE platos SET autor_nombre=NEW.creado_por WHERE id=NEW.id;
  INSERT INTO pringue(perfil_id,tipo,origen,detalle,base,puntos)
    VALUES(NEW.creado_por,'plato',NEW.id,NEW.nombre,1,1);
END;
CREATE TRIGGER pringue_corregir_nombre AFTER UPDATE OF nombre ON platos
WHEN OLD.nombre<>NEW.nombre AND NEW.cambio_de_carta=0 AND OLD.autor_nombre IS NOT NULL BEGIN
  INSERT INTO pringue(perfil_id,tipo,origen,detalle,base,puntos,motivo)
    SELECT id,'nombre',lower(hex(randomblob(16))),NEW.nombre,0,-1,
      'Nombre corregido: «' || OLD.nombre || '» por «' || NEW.nombre || '».'
    FROM perfiles WHERE id=OLD.autor_nombre AND anonimo=0;
END;
CREATE TRIGGER pringue_alta_valoracion AFTER INSERT ON opiniones
WHEN length(trim(COALESCE(NEW.comentario,'')))>0 AND length(NEW.foto_clave)>0 BEGIN
  INSERT INTO pringue(perfil_id,tipo,origen,detalle,base,puntos)
    SELECT NEW.perfil_id,'valoracion',CAST(NEW.id AS TEXT),nombre,2,2 FROM platos WHERE id=NEW.plato_id;
END;
