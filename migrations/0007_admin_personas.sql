ALTER TABLE perfiles ADD COLUMN anonimo INTEGER NOT NULL DEFAULT 0 CHECK (anonimo IN (0, 1));
CREATE UNIQUE INDEX perfiles_firma_anonima ON perfiles(grupo_id) WHERE anonimo = 1;

-- The original seed is repeatable. Remember retired identifiers so running
-- setup cannot recreate an account after its owner has been removed.
CREATE TABLE perfiles_retirados (id TEXT PRIMARY KEY);
CREATE TRIGGER perfiles_omitir_retirado BEFORE INSERT ON perfiles
WHEN EXISTS (SELECT 1 FROM perfiles_retirados WHERE id = NEW.id)
BEGIN SELECT RAISE(IGNORE); END;

CREATE TRIGGER perfiles_anonimos_sin_acceso BEFORE INSERT ON accesos
WHEN EXISTS (SELECT 1 FROM perfiles WHERE id = NEW.perfil_id AND anonimo = 1)
BEGIN SELECT RAISE(ABORT, 'firma_sin_acceso'); END;

-- A single DELETE removes the identity and its sessions while preserving
-- contributions under one anonymous, non-login signature per group.
CREATE TRIGGER personas_conservar_aportaciones BEFORE DELETE ON perfiles
WHEN OLD.anonimo = 0
BEGIN
  INSERT INTO perfiles(id, grupo_id, nombre_visible, anonimo)
    SELECT lower(hex(randomblob(16))), OLD.grupo_id, 'Persona eliminada', 1
    WHERE NOT EXISTS (SELECT 1 FROM perfiles WHERE grupo_id = OLD.grupo_id AND anonimo = 1)
      AND (EXISTS (SELECT 1 FROM platos WHERE creado_por = OLD.id)
        OR EXISTS (SELECT 1 FROM opiniones WHERE perfil_id = OLD.id));
  UPDATE platos SET creado_por = (SELECT id FROM perfiles WHERE grupo_id = OLD.grupo_id AND anonimo = 1)
    WHERE creado_por = OLD.id;
  UPDATE opiniones SET perfil_id = (SELECT id FROM perfiles WHERE grupo_id = OLD.grupo_id AND anonimo = 1)
    WHERE perfil_id = OLD.id;
  DELETE FROM sesiones WHERE perfil_id = OLD.id;
  DELETE FROM accesos WHERE perfil_id = OLD.id;
  INSERT INTO perfiles_retirados(id) VALUES (OLD.id);
END;
