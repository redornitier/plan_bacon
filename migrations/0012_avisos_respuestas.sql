-- Keep the existing event ids and read batches. Both kinds of dish event
-- reference the original review; only a reply event has a respuesta_id.
ALTER TABLE notificaciones ADD COLUMN respuesta_id INTEGER REFERENCES respuestas_opinion(id) ON DELETE CASCADE
  CHECK (respuesta_id IS NULL OR opinion_id IS NOT NULL);
DROP INDEX notificaciones_opinion;
CREATE UNIQUE INDEX notificaciones_opinion ON notificaciones(opinion_id, destinatario_id)
  WHERE opinion_id IS NOT NULL AND respuesta_id IS NULL;
CREATE UNIQUE INDEX notificaciones_respuesta ON notificaciones(respuesta_id, destinatario_id)
  WHERE respuesta_id IS NOT NULL;
CREATE INDEX notificaciones_por_opinion ON notificaciones(opinion_id) WHERE opinion_id IS NOT NULL;

CREATE TRIGGER respuestas_notificar AFTER INSERT ON respuestas_opinion
BEGIN
  INSERT INTO notificaciones(destinatario_id, opinion_id, respuesta_id, creada_en)
    SELECT participantes.perfil_id, NEW.opinion_id, NEW.id, NEW.creada_en
    FROM (
      SELECT perfil_id FROM opiniones WHERE id=NEW.opinion_id
      UNION
      SELECT perfil_id FROM respuestas_opinion WHERE opinion_id=NEW.opinion_id AND id<NEW.id
    ) participantes
    JOIN accesos a ON a.perfil_id=participantes.perfil_id AND a.activo=1
    JOIN opiniones o ON o.id=NEW.opinion_id
    WHERE participantes.perfil_id<>NEW.perfil_id AND NOT EXISTS (
      SELECT 1 FROM platos_silenciados s WHERE s.perfil_id=participantes.perfil_id AND s.plato_id=o.plato_id
    );
END;
