CREATE TABLE me_gusta_perfil (
  destinatario_id TEXT NOT NULL REFERENCES perfiles(id) ON DELETE CASCADE,
  autor_id TEXT NOT NULL REFERENCES perfiles(id) ON DELETE CASCADE,
  PRIMARY KEY (destinatario_id, autor_id),
  CHECK (destinatario_id <> autor_id)
) WITHOUT ROWID;

CREATE INDEX me_gusta_perfil_autor ON me_gusta_perfil(autor_id);

CREATE TABLE fotos_perfil_grandes (
  version TEXT PRIMARY KEY REFERENCES fotos_perfil(version) ON DELETE CASCADE,
  jpeg BLOB NOT NULL CHECK (length(jpeg) <= 49152)
) WITHOUT ROWID;

CREATE TRIGGER fotos_perfil_retirar_grande BEFORE UPDATE OF version ON fotos_perfil
WHEN NEW.version <> OLD.version
BEGIN
  DELETE FROM fotos_perfil_grandes WHERE version = OLD.version;
END;
