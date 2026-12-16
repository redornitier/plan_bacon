-- Manual interventions. No job queue and no execution credentials.
CREATE TABLE lab_informes (
  id TEXT PRIMARY KEY, grupo_id TEXT NOT NULL REFERENCES grupos(id),
  agente TEXT NOT NULL CHECK(agente IN ('destructor','inventor','perfeccionista')),
  modo TEXT NOT NULL CHECK(modo IN ('auditoria','experimental','ejecutivo')),
  fecha TEXT NOT NULL, contenido TEXT NOT NULL, tokens INTEGER CHECK(tokens>=0),
  autor_id TEXT REFERENCES perfiles(id) ON DELETE SET NULL,
  creado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX lab_informes_grupo ON lab_informes(grupo_id,fecha,creado_en);

CREATE TABLE lab_hallazgos (
  id TEXT PRIMARY KEY, grupo_id TEXT NOT NULL REFERENCES grupos(id),
  agente TEXT NOT NULL CHECK(agente IN ('destructor','inventor','perfeccionista')),
  clave TEXT NOT NULL, titulo TEXT NOT NULL, descripcion TEXT NOT NULL,
  categoria TEXT NOT NULL, prioridad TEXT NOT NULL CHECK(prioridad IN ('alta','media','baja')),
  impacto TEXT NOT NULL CHECK(impacto IN ('alto','medio','bajo')),
  complejidad TEXT NOT NULL CHECK(complejidad IN ('alta','media','baja')),
  evidencias TEXT NOT NULL, propuesta TEXT NOT NULL,
  idea_id TEXT REFERENCES lab_publicaciones(id) ON DELETE SET NULL,
  autor_id TEXT REFERENCES perfiles(id) ON DELETE SET NULL,
  creado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(grupo_id,clave)
);
CREATE INDEX lab_hallazgos_idea ON lab_hallazgos(idea_id);

-- The latest event determines the current state. No event means pending.
CREATE TABLE lab_actuaciones (
  revision INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE,
  hallazgo_id TEXT NOT NULL REFERENCES lab_hallazgos(id) ON DELETE CASCADE,
  estado TEXT NOT NULL CHECK(estado IN ('aceptada','rechazada','aplazada','solicitada','resuelta','pendiente')),
  nota TEXT NOT NULL, autor_id TEXT REFERENCES perfiles(id) ON DELETE SET NULL,
  creado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX lab_actuaciones_hallazgo ON lab_actuaciones(hallazgo_id,revision);
