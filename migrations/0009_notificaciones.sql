CREATE TABLE platos_silenciados (
  perfil_id TEXT NOT NULL REFERENCES perfiles(id) ON DELETE CASCADE,
  plato_id TEXT NOT NULL REFERENCES platos(id) ON DELETE CASCADE,
  PRIMARY KEY (perfil_id, plato_id)
) WITHOUT ROWID;
CREATE INDEX platos_silenciados_plato ON platos_silenciados(plato_id);

CREATE TABLE notificaciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  destinatario_id TEXT NOT NULL REFERENCES perfiles(id) ON DELETE CASCADE,
  autor_me_gusta TEXT,
  opinion_id INTEGER REFERENCES opiniones(id) ON DELETE CASCADE,
  creada_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  -- Events opened together remain one item in this recipient's history.
  lote_leido INTEGER,
  CHECK ((autor_me_gusta IS NULL) <> (opinion_id IS NULL)),
  FOREIGN KEY (destinatario_id, autor_me_gusta)
    REFERENCES me_gusta_perfil(destinatario_id, autor_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX notificaciones_me_gusta ON notificaciones(destinatario_id, autor_me_gusta)
  WHERE autor_me_gusta IS NOT NULL;
CREATE UNIQUE INDEX notificaciones_opinion ON notificaciones(opinion_id, destinatario_id)
  WHERE opinion_id IS NOT NULL;
CREATE INDEX notificaciones_bandeja ON notificaciones(destinatario_id, lote_leido, id DESC);

-- Generate events in the same transaction as the action. Edits and repeated PUT/POSTs
-- that do not insert a row cannot issue another notification.
CREATE TRIGGER me_gusta_notificar AFTER INSERT ON me_gusta_perfil
BEGIN
  INSERT INTO notificaciones(destinatario_id, autor_me_gusta)
    SELECT NEW.destinatario_id, NEW.autor_id
    FROM accesos WHERE perfil_id=NEW.destinatario_id AND activo=1;
END;

CREATE TRIGGER opiniones_notificar AFTER INSERT ON opiniones
BEGIN
  INSERT INTO notificaciones(destinatario_id, opinion_id, creada_en)
    SELECT DISTINCT o.perfil_id, NEW.id, NEW.creada_en
    FROM opiniones o JOIN accesos a ON a.perfil_id=o.perfil_id AND a.activo=1
    WHERE o.plato_id=NEW.plato_id AND o.perfil_id<>NEW.perfil_id
      AND NOT EXISTS (SELECT 1 FROM platos_silenciados s
        WHERE s.perfil_id=o.perfil_id AND s.plato_id=NEW.plato_id);
END;
