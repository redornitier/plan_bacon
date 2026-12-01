CREATE TABLE accesos (
  perfil_id TEXT PRIMARY KEY REFERENCES perfiles(id),
  verificador TEXT NOT NULL,
  administrador INTEGER NOT NULL DEFAULT 0 CHECK(administrador IN (0,1)),
  activo INTEGER NOT NULL DEFAULT 1 CHECK(activo IN (0,1)),
  intentos INTEGER NOT NULL DEFAULT 0,
  fin_ventana INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE sesiones (
  huella TEXT PRIMARY KEY,
  perfil_id TEXT NOT NULL REFERENCES accesos(perfil_id),
  vence INTEGER NOT NULL
);
CREATE INDEX sesiones_perfil ON sesiones(perfil_id);
CREATE INDEX sesiones_caducidad ON sesiones(vence);
