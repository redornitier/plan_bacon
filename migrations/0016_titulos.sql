-- Stable keys identify awards even when their display names change.
CREATE TABLE titulos_catalogo (
  clave TEXT PRIMARY KEY, nombre TEXT NOT NULL, regla TEXT NOT NULL,
  unidad TEXT NOT NULL, meta INTEGER NOT NULL,
  unidad2 TEXT NOT NULL DEFAULT '', meta2 INTEGER NOT NULL DEFAULT 0,
  unidad3 TEXT NOT NULL DEFAULT '', meta3 INTEGER NOT NULL DEFAULT 0
);
INSERT INTO titulos_catalogo VALUES
 ('paladar','Paladar de la Casa','Valora 10 platos del mismo restaurante con al menos 3 meses entre la primera y la última valoración.','platos',10,'meses',3,'',0),
 ('espada','Primera Espada de la Carta','Firma la primera valoración de 8 platos de un restaurante que después valore otra persona.','platos',8,'',0,'',0),
 ('memoria','Memoria de la Casa','Valora en el mismo restaurante durante 4 trimestres naturales distintos.','trimestres',4,'',0,'',0),
 ('voz','La Voz de [restaurante]','Valora 15 platos del local y recibe votos positivos de otras personas en 5 valoraciones de ese restaurante.','platos',15,'valoraciones con votos',5,'',0),
 ('lengua','Lengua de Oro','Estrena 5 platos que luego reciban notas de 85 o más de dos personas distintas por plato.','platos',5,'',0,'',0),
 ('corresponsal','Corresponsal de Mantel','Documenta con foto y comentario 3 platos distintos en cada uno de 4 restaurantes.','restaurantes con 3 platos',4,'',0,'',0),
 ('cartografo','Cartógrafo de la Buena Mesa','Añade 12 platos que después valoren otras personas, repartidos entre al menos 3 restaurantes.','platos',12,'restaurantes',3,'',0),
 ('tenedor','Gran Tenedor','Valora 30 platos en al menos 5 restaurantes con 6 meses entre la primera y la última valoración.','platos',30,'restaurantes',5,'meses',6),
 ('firma','Firma de Referencia','Recibe votos positivos de al menos 3 personas distintas repartidos entre 8 valoraciones tuyas.','valoraciones con votos',8,'personas',3,'',0),
 ('maestre','Maestre de la Sobremesa','Abre 5 hilos con tus valoraciones en los que respondan al menos otras dos personas por hilo.','conversaciones',5,'',0,'',0),
 ('cronista','Cronista de la Casa','Documenta 12 platos de un local con foto y comentario y vuelve a reseñar 3 de ellos en otra fecha.','platos documentados',12,'platos revisitados',3,'',0),
 ('menu','Leyenda del Menú del Día','Publica el primer menú de un restaurante en 30 fechas repartidas entre al menos 3 meses naturales.','fechas',30,'meses naturales',3,'',0),
 ('catedra','La Cátedra del [plato]','Valora el mismo plato en 5 fechas distintas con al menos 6 meses entre la primera y la última.','fechas',5,'meses',6,'',0),
 ('leyenda','Leyenda de [restaurante]','Reúne Paladar de la Casa, Memoria de la Casa y La Voz en el mismo restaurante.','títulos del local',3,'',0,'',0);

CREATE TABLE titulos_ganados (
  id INTEGER PRIMARY KEY, perfil_id TEXT NOT NULL REFERENCES accesos(perfil_id) ON DELETE CASCADE,
  clave TEXT NOT NULL REFERENCES titulos_catalogo(clave), contexto TEXT NOT NULL,
  lugar TEXT NOT NULL, visto INTEGER NOT NULL DEFAULT 0, concedido_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(perfil_id,clave,contexto)
);
CREATE TABLE titulos_firma (
  perfil_id TEXT PRIMARY KEY REFERENCES accesos(perfil_id) ON DELETE CASCADE,
  ganado INTEGER REFERENCES titulos_ganados(id) ON DELETE CASCADE
);
-- A missing preference uses the current Pringue rank. A row with NULL shows only the name.
-- Europe/Madrid changes offset at 01:00 UTC on the last Sundays of March and October.
CREATE VIEW titulos_opiniones AS
 SELECT o.id, o.perfil_id, o.plato_id, d.restaurante_id, o.valoracion, o.creada_en,
   length(trim(coalesce(o.comentario,'')))>0 AND length(o.foto_clave)>0 AS documentada,
   date(o.creada_en, CASE WHEN julianday(o.creada_en) >= julianday(strftime('%Y-03-31',o.creada_en),'+1 day','weekday 0','-7 days','+1 hour') 
     AND julianday(o.creada_en) < julianday(strftime('%Y-10-31',o.creada_en),'+1 day','weekday 0','-7 days','+1 hour')
     THEN '+2 hours' ELSE '+1 hour' END) AS dia
 FROM opiniones o JOIN platos d ON d.id=o.plato_id;

CREATE VIEW titulos_por_plato AS
 SELECT perfil_id,restaurante_id,plato_id, count(DISTINCT dia) fechas,
   max(documentada) documentado, count(DISTINCT CASE WHEN documentada THEN dia END) fechas_documentadas,
   min(dia) primero, max(dia) ultimo
 FROM titulos_opiniones GROUP BY perfil_id,restaurante_id,plato_id;
CREATE VIEW titulos_estrenos AS
 SELECT o.perfil_id,o.plato_id,d.restaurante_id,
   count(DISTINCT otro.perfil_id) seguidores,
   count(DISTINCT CASE WHEN otro.valoracion>=85 THEN otro.perfil_id END) entusiastas
 FROM opiniones o JOIN platos d ON d.id=o.plato_id
 JOIN opiniones otro ON otro.plato_id=o.plato_id AND otro.perfil_id<>o.perfil_id
 JOIN perfiles real ON real.id=otro.perfil_id AND real.anonimo=0
 WHERE o.id=(SELECT p.id FROM opiniones p WHERE p.plato_id=o.plato_id ORDER BY p.creada_en,p.id LIMIT 1)
 GROUP BY o.perfil_id,o.plato_id,d.restaurante_id;
CREATE VIEW titulos_votos AS
 SELECT o.perfil_id,d.restaurante_id,o.id,v.perfil_id votante
 FROM votos_opinion v JOIN opiniones o ON o.id=v.opinion_id JOIN platos d ON d.id=o.plato_id
 WHERE v.voto=1 AND v.perfil_id<>o.perfil_id;

-- D1 limits each compound SELECT to five terms. Keep each family independently queryable.
CREATE VIEW titulos_metricas_carta(perfil_id,clave,contexto,n,m,k) AS
 SELECT perfil_id,'paladar',restaurante_id,count(DISTINCT plato_id),(strftime('%Y',max(dia))-strftime('%Y',min(dia)))*12
   + strftime('%m',max(dia))-strftime('%m',min(dia))
   - (strftime('%d',max(dia))<strftime('%d',min(dia)) AND max(dia)<>date(max(dia),'start of month','+1 month','-1 day')),0
 FROM titulos_opiniones GROUP BY perfil_id,restaurante_id
 UNION ALL SELECT perfil_id,'espada',restaurante_id,count(*),0,0 FROM titulos_estrenos GROUP BY perfil_id,restaurante_id
 UNION ALL SELECT perfil_id,'memoria',restaurante_id,count(DISTINCT substr(dia,1,4)||((cast(substr(dia,6,2) AS integer)-1)/3)),0,0
 FROM titulos_opiniones GROUP BY perfil_id,restaurante_id
 UNION ALL SELECT p.perfil_id,'voz',p.restaurante_id,count(*),
   (SELECT count(DISTINCT v.id) FROM titulos_votos v WHERE v.perfil_id=p.perfil_id AND v.restaurante_id=p.restaurante_id),0
 FROM titulos_por_plato p GROUP BY p.perfil_id,p.restaurante_id LIMIT -1;

CREATE VIEW titulos_metricas_descubrimiento(perfil_id,clave,contexto,n,m,k) AS
 SELECT perfil_id,'lengua','',count(*),0,0 FROM titulos_estrenos WHERE entusiastas>=2 GROUP BY perfil_id
 UNION ALL SELECT perfil_id,'corresponsal','',count(*),0,0 FROM
 (SELECT perfil_id,restaurante_id FROM titulos_por_plato WHERE documentado GROUP BY perfil_id,restaurante_id HAVING count(*)>=3) GROUP BY perfil_id
 UNION ALL SELECT d.creado_por,'cartografo','',count(*),count(DISTINCT d.restaurante_id),0 FROM platos d
 WHERE EXISTS (SELECT 1 FROM opiniones o JOIN perfiles p ON p.id=o.perfil_id WHERE o.plato_id=d.id AND o.perfil_id<>d.creado_por AND p.anonimo=0)
 GROUP BY d.creado_por
 UNION ALL SELECT perfil_id,'tenedor','',count(DISTINCT plato_id),count(DISTINCT restaurante_id),(strftime('%Y',max(dia))-strftime('%Y',min(dia)))*12
   + strftime('%m',max(dia))-strftime('%m',min(dia))
   - (strftime('%d',max(dia))<strftime('%d',min(dia)) AND max(dia)<>date(max(dia),'start of month','+1 month','-1 day'))
 FROM titulos_opiniones GROUP BY perfil_id LIMIT -1;

CREATE VIEW titulos_metricas_mesa(perfil_id,clave,contexto,n,m,k) AS
 SELECT perfil_id,'firma','',count(DISTINCT id),count(DISTINCT votante),0 FROM titulos_votos GROUP BY perfil_id
 UNION ALL SELECT perfil_id,'maestre','',count(*),0,0 FROM
 (SELECT o.perfil_id,o.id FROM opiniones o JOIN respuestas_opinion h ON h.opinion_id=o.id AND h.perfil_id<>o.perfil_id
 GROUP BY o.perfil_id,o.id HAVING count(DISTINCT h.perfil_id)>=2) GROUP BY perfil_id
 UNION ALL SELECT perfil_id,'cronista',restaurante_id,sum(documentado),sum(fechas_documentadas>=2),0
 FROM titulos_por_plato GROUP BY perfil_id,restaurante_id
 UNION ALL SELECT perfil_id,'menu',substr(origen,1,length(origen)-11),count(DISTINCT substr(origen,-10)),count(DISTINCT substr(origen,-10,7)),0
 FROM pringue WHERE tipo='menu' GROUP BY perfil_id,substr(origen,1,length(origen)-11) LIMIT -1;

CREATE VIEW titulos_metricas_especiales(perfil_id,clave,contexto,n,m,k) AS
 SELECT perfil_id,'catedra',plato_id,count(DISTINCT dia),(strftime('%Y',max(dia))-strftime('%Y',min(dia)))*12
   + strftime('%m',max(dia))-strftime('%m',min(dia))
   - (strftime('%d',max(dia))<strftime('%d',min(dia)) AND max(dia)<>date(max(dia),'start of month','+1 month','-1 day')),0 FROM titulos_opiniones GROUP BY perfil_id,plato_id
 UNION ALL SELECT perfil_id,'leyenda',contexto,count(*),0,0 FROM titulos_ganados
 WHERE clave IN ('paladar','memoria','voz') GROUP BY perfil_id,contexto LIMIT -1;

CREATE VIEW titulos_metricas(perfil_id,clave,contexto,n,m,k) AS
 SELECT * FROM titulos_metricas_carta
 UNION ALL SELECT * FROM titulos_metricas_descubrimiento
 UNION ALL SELECT * FROM titulos_metricas_mesa
 UNION ALL SELECT * FROM titulos_metricas_especiales;

CREATE VIEW titulos_progreso AS
 SELECT s.*, coalesce(d.nombre,r.nombre,'') lugar
 FROM titulos_metricas s
 LEFT JOIN platos d ON s.clave='catedra' AND d.id=s.contexto
 LEFT JOIN restaurantes r ON s.clave<>'catedra' AND r.id=s.contexto;

-- Each evaluation and its underlying action share the same transaction.
CREATE VIEW titulos_evaluar AS SELECT perfil_id FROM accesos WHERE 0;
CREATE TRIGGER titulos_conceder INSTEAD OF INSERT ON titulos_evaluar BEGIN
 INSERT INTO titulos_ganados(perfil_id,clave,contexto,lugar)
 SELECT p.perfil_id,p.clave,p.contexto,p.lugar FROM titulos_progreso p JOIN titulos_catalogo c USING(clave)
 WHERE p.perfil_id=NEW.perfil_id AND p.clave<>'leyenda' AND p.n>=c.meta AND p.m>=c.meta2 AND p.k>=c.meta3
 ON CONFLICT(perfil_id,clave,contexto) DO NOTHING;
 INSERT INTO titulos_ganados(perfil_id,clave,contexto,lugar)
 SELECT perfil_id,'leyenda',contexto,max(lugar) FROM titulos_ganados WHERE perfil_id=NEW.perfil_id
 AND clave IN ('paladar','memoria','voz') GROUP BY perfil_id,contexto HAVING count(*)=3
 ON CONFLICT(perfil_id,clave,contexto) DO NOTHING;
END;
INSERT INTO titulos_evaluar SELECT perfil_id FROM accesos;
CREATE TRIGGER titulos_opinion AFTER INSERT ON opiniones BEGIN
 INSERT INTO titulos_evaluar SELECT perfil_id FROM accesos WHERE perfil_id IN (SELECT NEW.perfil_id UNION SELECT creado_por FROM platos WHERE id=NEW.plato_id
     UNION SELECT perfil_id FROM (SELECT perfil_id FROM opiniones WHERE plato_id=NEW.plato_id ORDER BY creada_en,id LIMIT 1));
END;
CREATE TRIGGER titulos_edicion AFTER UPDATE OF valoracion,comentario,foto_clave ON opiniones BEGIN
 INSERT INTO titulos_evaluar SELECT perfil_id FROM accesos WHERE perfil_id IN (SELECT NEW.perfil_id UNION SELECT perfil_id FROM
     (SELECT perfil_id FROM opiniones WHERE plato_id=NEW.plato_id ORDER BY creada_en,id LIMIT 1));
END;
CREATE TRIGGER titulos_voto AFTER INSERT ON votos_opinion WHEN NEW.voto=1 BEGIN
 INSERT INTO titulos_evaluar SELECT perfil_id FROM accesos WHERE perfil_id IN (SELECT perfil_id FROM opiniones WHERE id=NEW.opinion_id);
END;
CREATE TRIGGER titulos_cambio_voto AFTER UPDATE OF voto ON votos_opinion WHEN NEW.voto=1 BEGIN
 INSERT INTO titulos_evaluar SELECT perfil_id FROM accesos WHERE perfil_id IN (SELECT perfil_id FROM opiniones WHERE id=NEW.opinion_id);
END;
CREATE TRIGGER titulos_respuesta AFTER INSERT ON respuestas_opinion BEGIN
 INSERT INTO titulos_evaluar SELECT perfil_id FROM accesos WHERE perfil_id IN (SELECT perfil_id FROM opiniones WHERE id=NEW.opinion_id);
END;
CREATE TRIGGER titulos_menu AFTER INSERT ON pringue WHEN NEW.tipo='menu' BEGIN
 INSERT INTO titulos_evaluar SELECT perfil_id FROM accesos WHERE perfil_id IN (SELECT NEW.perfil_id);
END;
