CREATE TABLE respuestas_opinion (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  opinion_id INTEGER NOT NULL REFERENCES opiniones(id) ON DELETE CASCADE,
  perfil_id TEXT REFERENCES perfiles(id) ON DELETE SET NULL,
  texto TEXT NOT NULL CHECK(length(trim(texto)) BETWEEN 1 AND 500),
  solicitud_id TEXT NOT NULL UNIQUE,
  creada_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX respuestas_opinion_hilo ON respuestas_opinion(opinion_id, id);
CREATE INDEX respuestas_opinion_autor ON respuestas_opinion(perfil_id);

CREATE TABLE votos_opinion (
  opinion_id INTEGER NOT NULL REFERENCES opiniones(id) ON DELETE CASCADE,
  perfil_id TEXT NOT NULL REFERENCES perfiles(id) ON DELETE CASCADE,
  voto INTEGER NOT NULL CHECK(voto IN (-1, 1)),
  PRIMARY KEY (opinion_id, perfil_id)
) WITHOUT ROWID;
CREATE INDEX votos_opinion_recuento ON votos_opinion(opinion_id, voto);
CREATE INDEX votos_opinion_autor ON votos_opinion(perfil_id);
