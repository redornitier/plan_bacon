CREATE TABLE push_dispositivos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sesion TEXT NOT NULL REFERENCES sesiones(huella) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL, auth TEXT NOT NULL,
  respuestas INTEGER NOT NULL DEFAULT 1,
  valoraciones INTEGER NOT NULL DEFAULT 0,
  gustos INTEGER NOT NULL DEFAULT 0,
  ultima_prueba INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX push_por_sesion ON push_dispositivos(sesion);

CREATE TABLE push_envios (
  dispositivo INTEGER NOT NULL REFERENCES push_dispositivos(id) ON DELETE CASCADE,
  aviso INTEGER NOT NULL REFERENCES notificaciones(id) ON DELETE CASCADE,
  tema TEXT NOT NULL,
  siguiente INTEGER NOT NULL DEFAULT (unixepoch()),
  intentos INTEGER NOT NULL DEFAULT 0,
  reserva TEXT,
  PRIMARY KEY(dispositivo,aviso)
) WITHOUT ROWID;
CREATE INDEX push_pendientes ON push_envios(siguiente);
CREATE INDEX push_por_aviso ON push_envios(aviso);
CREATE INDEX push_por_tema ON push_envios(dispositivo,tema);

CREATE TRIGGER encolar_aviso_movil AFTER INSERT ON notificaciones
BEGIN
  INSERT INTO push_envios(dispositivo,aviso,tema)
    SELECT d.id, NEW.id, CASE WHEN NEW.respuesta_id IS NULL AND NEW.opinion_id IS NOT NULL
      THEN 'plato-' || (SELECT plato_id FROM opiniones WHERE id=NEW.opinion_id)
      ELSE 'aviso-' || NEW.id END
    FROM push_dispositivos d JOIN sesiones s ON s.huella=d.sesion
    WHERE s.perfil_id=NEW.destinatario_id AND s.vence>unixepoch()
      AND CASE WHEN NEW.respuesta_id IS NOT NULL THEN d.respuestas
        WHEN NEW.opinion_id IS NOT NULL THEN d.valoraciones ELSE d.gustos END=1;
END;
CREATE TRIGGER cancelar_push_leido AFTER UPDATE OF lote_leido ON notificaciones
WHEN NEW.lote_leido IS NOT NULL
BEGIN
  DELETE FROM push_envios WHERE aviso=NEW.id;
END;
