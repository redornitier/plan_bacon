-- Position active votes alongside the existing Pringue history. A changed
-- vote replaces its previous value; deleting it removes that contribution.
ALTER TABLE votos_opinion ADD COLUMN tras_pringue INTEGER NOT NULL DEFAULT 0;
ALTER TABLE votos_opinion ADD COLUMN orden_voto INTEGER NOT NULL DEFAULT 0;
CREATE INDEX votos_opinion_orden ON votos_opinion(orden_voto);
CREATE INDEX opiniones_autor ON opiniones(perfil_id);

-- Older votes have no timestamp. Apply their net contribution as one group
-- after the existing ledger, before any subsequent activity.
UPDATE votos_opinion SET tras_pringue=COALESCE((SELECT seq FROM sqlite_sequence WHERE name='pringue'),0);

CREATE TRIGGER votos_orden_pringue AFTER INSERT ON votos_opinion BEGIN
  UPDATE votos_opinion SET
    tras_pringue=COALESCE((SELECT seq FROM sqlite_sequence WHERE name='pringue'),0),
    orden_voto=(SELECT MAX(orden_voto)+1 FROM votos_opinion)
  WHERE opinion_id=NEW.opinion_id AND perfil_id=NEW.perfil_id;
END;
