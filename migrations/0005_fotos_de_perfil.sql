CREATE TABLE fotos_perfil (
  perfil_id TEXT PRIMARY KEY REFERENCES perfiles(id) ON DELETE CASCADE,
  version TEXT NOT NULL UNIQUE,
  jpeg BLOB NOT NULL
);
