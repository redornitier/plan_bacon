CREATE TABLE ajustes_grupo (
  grupo_id TEXT PRIMARY KEY REFERENCES grupos(id) ON DELETE CASCADE,
  pringue_activo INTEGER NOT NULL DEFAULT 0 CHECK (pringue_activo IN (0,1))
);
