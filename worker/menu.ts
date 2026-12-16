import { charLength, cleanName, normalizeName } from '../shared/domain';
import { serviceDate, type DailyMenuSnapshot, type MenuDish, type MenuLine } from '../shared/menu';
import { hex } from '../shared/pin';
import { HttpError } from './errors';

const header = 'SELECT revision FROM menus_dia WHERE restaurante_id=? AND fecha=?';
const changed = (message: string) => new HttpError(409, message, { codigo: 'menu_cambiado' });

export async function readMenu(db: D1Database, restaurant: string): Promise<DailyMenuSnapshot> {
  const fecha = serviceDate();
  const [version, entries, catalog] = await db.batch([
    db.prepare(`SELECT m.revision, EXISTS (
      SELECT 1 FROM menu_platos p WHERE p.restaurante_id=m.restaurante_id AND p.fecha=m.fecha
    ) AS publicado FROM menus_dia m WHERE m.restaurante_id=? AND m.fecha=?`).bind(restaurant, fecha),
    db.prepare(`SELECT m.nombre, m.plato_id FROM menu_platos m JOIN platos d ON d.id=m.plato_id
      WHERE m.restaurante_id=? AND m.fecha=? AND d.archivado=0 ORDER BY m.orden`)
      .bind(restaurant, fecha),
    db.prepare(`SELECT d.id, d.nombre, a.nombre alias FROM platos d
      LEFT JOIN platos_alias a ON a.restaurante_id=d.restaurante_id AND a.plato_id=d.id
      WHERE d.restaurante_id=? AND d.archivado=0 ORDER BY d.nombre_normalizado, a.nombre_normalizado`).bind(restaurant),
  ]);
  const dishes = new Map<string, MenuDish>();
  for (const row of catalog.results as { id: string; nombre: string; alias: string | null }[]) {
    const dish = dishes.get(row.id) ?? { id: row.id, nombre: row.nombre, aliases: [] };
    if (row.alias) dish.aliases.push(row.alias);
    dishes.set(row.id, dish);
  }
  const current = version.results[0] as { revision: string; publicado: number } | undefined;
  return { fecha, revision: current?.revision ?? null, publicado: !!current?.publicado,
    platos: entries.results as unknown as MenuLine[], catalogo: [...dishes.values()] };
}

function menuEntries(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > 100) {
    throw new HttpError(400, 'El menú debe tener entre 1 y 100 platos.');
  }
  const names = new Set<string>();
  return value.map((entry: unknown) => {
    if (!entry || typeof entry !== 'object' || !('nombre' in entry) || typeof entry.nombre !== 'string') {
      throw new HttpError(400, 'Escribe el nombre de cada plato.');
    }
    const nombre = cleanName(entry.nombre);
    const normalizado = normalizeName(nombre);
    if (!nombre || charLength(nombre) > 80) throw new HttpError(400, 'Cada plato debe tener entre 1 y 80 caracteres.');
    if (names.has(normalizado)) throw new HttpError(400, 'Hay un nombre repetido en el menú. Revisa las líneas.');
    names.add(normalizado);
    const plato_id = 'plato_id' in entry ? entry.plato_id : null;
    if (plato_id != null && (typeof plato_id !== 'string' || !plato_id || plato_id.length > 128)) {
      throw new HttpError(400, 'Revisa la ficha elegida para cada plato.');
    }
    return { nombre, normalizado, plato_id: plato_id ?? null };
  });
}

// Pass all lines as one bound parameter so even a large menu uses a fixed number
// of database statements. IDs and restaurant scope are resolved inside the batch.
const inputRows = `WITH lineas AS (
  SELECT key orden, value->>'$.nombre' nombre, value->>'$.normalizado' normalizado,
    value->>'$.plato_id' elegido, value->>'$.nuevo' nuevo FROM json_each(?)
)`;
export async function writeMenu(db: D1Database, restaurant: string, profile: string,
  body: Record<string, unknown>, action: 'publish' | 'withdraw') {
  const fecha = serviceDate();
  if (body.fecha !== fecha) throw changed('Ha cambiado el día del menú. Carga el menú de hoy para continuar.');
  const previous = body.revision;
  if (previous !== null && (typeof previous !== 'string' || !/^[a-f0-9]{64}$/.test(previous))) {
    throw new HttpError(400, 'Vuelve a abrir el menú para revisarlo.');
  }
  if (action === 'withdraw' && previous === null) throw changed('Este menú todavía no se ha publicado.');
  const entries = action === 'publish' ? menuEntries(body.platos) : [];
  const identity = JSON.stringify([restaurant, fecha, profile, previous, entries]);
  const revision = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity)));
  const statements = [
    db.prepare(`INSERT INTO menus_dia(restaurante_id,fecha,revision,revision_anterior) VALUES(?,?,?,?)
        ON CONFLICT(restaurante_id,fecha) DO UPDATE SET revision=excluded.revision, revision_anterior=excluded.revision_anterior`)
      .bind(restaurant, fecha, revision, previous),
    db.prepare('DELETE FROM menu_platos WHERE restaurante_id=? AND fecha=?').bind(restaurant, fecha),
  ];
  // The new revision also represents a withdrawal. Keeping it blocks stale
  // editors, including those opened before the first publication of the day.
  if (action === 'publish') {
    const rows = JSON.stringify(entries.map(entry => ({ ...entry, nuevo: crypto.randomUUID() })));
    if (previous === null) {
      statements.push(db.prepare(`INSERT INTO pringue(perfil_id,tipo,origen,detalle,base,puntos)
        SELECT ?,'menu',?,nombre || ' · ' || ?,2,2 FROM restaurantes WHERE id=?
        ON CONFLICT(tipo,origen) DO NOTHING`)
        .bind(profile, restaurant+'/'+fecha, fecha, restaurant));
    }
    statements.push(
      db.prepare(`${inputRows} INSERT INTO platos(id,restaurante_id,nombre,nombre_normalizado,creado_por)
        SELECT nuevo,?,nombre,normalizado,? FROM lineas l WHERE elegido IS NULL
        AND NOT EXISTS (SELECT 1 FROM platos_alias a WHERE a.restaurante_id=? AND a.nombre_normalizado=l.normalizado)
        ON CONFLICT(restaurante_id,nombre_normalizado) DO NOTHING`).bind(rows, restaurant, profile, restaurant),
      db.prepare(`${inputRows} INSERT INTO platos_alias(restaurante_id,nombre_normalizado,nombre,plato_id)
        SELECT ?,normalizado,nombre,elegido FROM lineas l WHERE elegido IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM platos d WHERE d.restaurante_id=? AND d.id=l.elegido AND d.nombre_normalizado=l.normalizado)
        ON CONFLICT(restaurante_id,nombre_normalizado) DO NOTHING`).bind(rows, restaurant, restaurant),
      db.prepare(`${inputRows} INSERT INTO menu_platos(restaurante_id,fecha,orden,nombre,plato_id)
        SELECT ?,?,l.orden,l.nombre,COALESCE(l.elegido, d.id, a.plato_id) FROM lineas l
        LEFT JOIN platos d ON d.restaurante_id=? AND d.nombre_normalizado=l.normalizado
        LEFT JOIN platos_alias a ON a.restaurante_id=? AND a.nombre_normalizado=l.normalizado`)
        .bind(rows, restaurant, fecha, restaurant, restaurant),
    );
  }
  try {
    await db.batch(statements);
  } catch (error) {
    const reason = String(error);
    if (reason.includes('menu_revision_cambiada')) {
      // An identical retry after a lost success response must succeed without
      // rolling an intervening, different confirmation back.
      const current = await db.prepare(header).bind(restaurant, fecha).first<string>('revision');
      if (current !== revision) throw changed('El menú se ha actualizado. Carga la versión actual antes de continuar.');
    } else if (reason.includes('catalogo_archivado')) {
      throw changed('El plato o el restaurante se ha archivado. Revisa el catálogo antes de continuar.');
    } else if (reason.includes('menu_nombre_ocupado') || reason.includes('FOREIGN KEY constraint failed')) {
      throw changed('Alguna ficha ha cambiado o pertenece a otro restaurante. Vuelve a revisar el catálogo.');
    } else {
      throw error;
    }
  }
  return { fecha, revision };
}
