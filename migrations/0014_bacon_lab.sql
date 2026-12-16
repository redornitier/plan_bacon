ALTER TABLE accesos ADD COLUMN lab_nivel INTEGER NOT NULL DEFAULT 0 CHECK(lab_nivel IN (0,1,2,3));
CREATE TABLE lab_publicaciones (
 id TEXT PRIMARY KEY, grupo_id TEXT NOT NULL REFERENCES grupos(id),
 tipo TEXT NOT NULL CHECK(tipo IN ('idea','prompt')),
 titulo TEXT NOT NULL CHECK(length(trim(titulo)) BETWEEN 1 AND 160),
 contenido TEXT NOT NULL CHECK(length(trim(contenido)) BETWEEN 1 AND 50000),
 autor_id TEXT REFERENCES perfiles(id) ON DELETE SET NULL,
 origen_sistema INTEGER NOT NULL DEFAULT 0 CHECK(origen_sistema IN (0,1)),
 creada_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 actualizada_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX lab_publicaciones_grupo ON lab_publicaciones(grupo_id,tipo,actualizada_en);
CREATE INDEX lab_publicaciones_autor ON lab_publicaciones(autor_id);
CREATE TABLE lab_comentarios (
 id TEXT PRIMARY KEY, publicacion_id TEXT NOT NULL REFERENCES lab_publicaciones(id) ON DELETE CASCADE,
 autor_id TEXT REFERENCES perfiles(id) ON DELETE SET NULL,
 contenido TEXT NOT NULL CHECK(length(trim(contenido)) BETWEEN 1 AND 10000),
 creada_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 actualizada_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX lab_comentarios_publicacion ON lab_comentarios(publicacion_id,creada_en);
CREATE INDEX lab_comentarios_autor ON lab_comentarios(autor_id);
INSERT OR IGNORE INTO lab_publicaciones(id,grupo_id,tipo,titulo,contenido,origen_sistema) SELECT id || ':perfiles-restaurantes',id,'idea','Perfiles de restaurantes','Crear un nuevo tipo de perfil destinado a restaurantes que permita administrar los contenidos y funcionalidades relacionados con su establecimiento.',1 FROM grupos WHERE id='plan-bacon';
INSERT OR IGNORE INTO lab_publicaciones(id,grupo_id,tipo,titulo,contenido,origen_sistema) SELECT id || ':showroom',id,'idea','Showroom para restaurantes','Crear una página privada y configurable que los restaurantes puedan mostrar en sus pantallas. Inicialmente permitirá mostrar las fichas de los platos del menú del día.',1 FROM grupos WHERE id='plan-bacon';
INSERT OR IGNORE INTO lab_publicaciones(id,grupo_id,tipo,titulo,contenido,origen_sistema) SELECT id || ':brillo',id,'idea','Brillo de usuario','Desarrollar un sistema de reputación, karma, insignias y reconocimiento que incentive la participación y fidelización de los usuarios.',1 FROM grupos WHERE id='plan-bacon';
INSERT OR IGNORE INTO lab_publicaciones(id,grupo_id,tipo,titulo,contenido,origen_sistema) SELECT id || ':mvp',id,'idea','Definición del MVP','Definir las funcionalidades imprescindibles de la primera versión comercial de Plan Bacon.',1 FROM grupos WHERE id='plan-bacon';
INSERT OR IGNORE INTO lab_publicaciones(id,grupo_id,tipo,titulo,contenido,origen_sistema) SELECT id || ':codex',id,'idea','Integración de Bacon Lab con Codex','Estudiar e implementar en una fase futura la aprobación y ejecución de prompts desde la propia web mediante una conexión segura con Codex en mi ordenador.',1 FROM grupos WHERE id='plan-bacon';
CREATE TRIGGER lab_semilla_grupo AFTER INSERT ON grupos WHEN NEW.id='plan-bacon' BEGIN
INSERT OR IGNORE INTO lab_publicaciones(id,grupo_id,tipo,titulo,contenido,origen_sistema) SELECT NEW.id || ':perfiles-restaurantes',NEW.id,'idea','Perfiles de restaurantes','Crear un nuevo tipo de perfil destinado a restaurantes que permita administrar los contenidos y funcionalidades relacionados con su establecimiento.',1 ;
INSERT OR IGNORE INTO lab_publicaciones(id,grupo_id,tipo,titulo,contenido,origen_sistema) SELECT NEW.id || ':showroom',NEW.id,'idea','Showroom para restaurantes','Crear una página privada y configurable que los restaurantes puedan mostrar en sus pantallas. Inicialmente permitirá mostrar las fichas de los platos del menú del día.',1 ;
INSERT OR IGNORE INTO lab_publicaciones(id,grupo_id,tipo,titulo,contenido,origen_sistema) SELECT NEW.id || ':brillo',NEW.id,'idea','Brillo de usuario','Desarrollar un sistema de reputación, karma, insignias y reconocimiento que incentive la participación y fidelización de los usuarios.',1 ;
INSERT OR IGNORE INTO lab_publicaciones(id,grupo_id,tipo,titulo,contenido,origen_sistema) SELECT NEW.id || ':mvp',NEW.id,'idea','Definición del MVP','Definir las funcionalidades imprescindibles de la primera versión comercial de Plan Bacon.',1 ;
INSERT OR IGNORE INTO lab_publicaciones(id,grupo_id,tipo,titulo,contenido,origen_sistema) SELECT NEW.id || ':codex',NEW.id,'idea','Integración de Bacon Lab con Codex','Estudiar e implementar en una fase futura la aprobación y ejecución de prompts desde la propia web mediante una conexión segura con Codex en mi ordenador.',1 ;
END;
