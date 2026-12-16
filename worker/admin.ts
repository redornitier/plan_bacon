import { charLength, cleanName, normalizeName } from '../shared/domain';
import { requireMember } from './accounts';
import type { Env } from './env';
import { HttpError } from './errors';
import { groupScope, pringueActivo } from './group';
import { estadoValoracion, incidenciasAdmin, invalidarValoracion, resolverIncidencia } from './pringue';

type Body = Record<string, unknown>;
type Entity = 'platos' | 'restaurantes';

const reply = (data: unknown, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
});
const restaurantList = `SELECT r.id, r.nombre, r.archivado,
  (SELECT COUNT(*) FROM platos d WHERE d.restaurante_id=r.id) total_platos,
  (SELECT COUNT(*) FROM opiniones o JOIN platos d ON d.id=o.plato_id WHERE d.restaurante_id=r.id) total_opiniones
  FROM restaurantes r WHERE r.grupo_id=${groupScope}`;
const dishList = `SELECT d.id, d.nombre, d.restaurante_id, d.archivado,
  (SELECT COUNT(*) FROM opiniones o WHERE o.plato_id=d.id) total_opiniones
  FROM platos d JOIN restaurantes r ON r.id=d.restaurante_id WHERE r.grupo_id=${groupScope}`;
const dishScope = `restaurante_id IN (SELECT id FROM restaurantes WHERE grupo_id=${groupScope})`;
const restaurantScope = `grupo_id=${groupScope}`;

function nameFrom(body: Body, limit: number) {
  const name = typeof body.nombre === 'string' ? cleanName(body.nombre) : '';
  if (!name || charLength(name) > limit) throw new HttpError(400, `Escribe un nombre de entre 1 y ${limit} caracteres.`);
  return name;
}
function missing(entity: Entity) {
  return new HttpError(404, entity === 'platos' ? 'No encontramos ese plato.' : 'No encontramos ese restaurante.');
}
function checked(db: D1Database, select: string, ...values: (string | number)[]) {
  // The view aborts the whole batch when the record no longer matches the preview.
  return db.prepare(`INSERT INTO admin_comprobacion(coincide) VALUES (EXISTS (${select}))`).bind(...values);
}
function reviseMenus(db: D1Database, dish: string, nextArchived?: boolean) {
  // A form loaded before this change must re-read its list before publishing.
  // An identical archive/restore retry leaves the current revision valid.
  return db.prepare(`UPDATE menus_dia SET revision_anterior=revision, revision=lower(hex(randomblob(32)))
    WHERE (restaurante_id, fecha) IN (
      SELECT m.restaurante_id, m.fecha FROM menu_platos m JOIN platos d ON d.id=m.plato_id
      WHERE d.id=? AND d.archivado IS NOT ?
    )`).bind(dish, nextArchived === undefined ? null : Number(nextArchived));
}
function positiveOrZero(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

async function removeReview(env: Env, id: string, body: Body) {
  const { plato_id: dish, autor_id: author, actualizada_en: updated } = body;
  if (!Number.isSafeInteger(Number(id)) || typeof dish !== 'string' || !dish ||
      typeof author !== 'string' || !author || typeof updated !== 'string' || !updated) {
    throw new HttpError(400, 'Abre la valoración que quieres borrar y revisa la confirmación.');
  }
  const db = env.DB;
  // Replies, votes and notifications cascade. Pringue uses a text source, without a foreign key.
  await db.batch([
    checked(db, `SELECT 1 FROM opiniones o JOIN platos d ON d.id=o.plato_id
      WHERE o.id=? AND o.plato_id=? AND o.perfil_id=? AND o.actualizada_en=? AND ${dishScope}`,
      id, dish, author, updated, env.RESTAURANT_ID),
    db.prepare("DELETE FROM pringue WHERE tipo='valoracion' AND origen=?").bind(id),
    db.prepare('DELETE FROM opiniones WHERE id=?').bind(id),
  ]);
}

async function remove(env: Env, entity: Entity, id: string, body: Body) {
  const { nombre_esperado: name, total_opiniones: reviews, total_platos: dishes } = body;
  if (typeof name !== 'string' || !positiveOrZero(reviews) || (entity === 'restaurantes' && !positiveOrZero(dishes))) {
    throw new HttpError(400, 'Abre la confirmación de eliminación para revisar el contenido.');
  }
  const db = env.DB;
  if (entity === 'restaurantes' && typeof dishes === 'number') {
    await db.batch([
      checked(db, `SELECT 1 FROM (${restaurantList}) WHERE id=? AND nombre=? AND total_platos=? AND total_opiniones=?`,
        env.RESTAURANT_ID, id, name, dishes, reviews),
      db.prepare('DELETE FROM opiniones WHERE plato_id IN (SELECT id FROM platos WHERE restaurante_id=?)').bind(id),
      db.prepare('DELETE FROM platos WHERE restaurante_id=?').bind(id),
      db.prepare('DELETE FROM restaurantes WHERE id=?').bind(id),
    ]);
  } else {
    await db.batch([
      checked(db, `SELECT 1 FROM (${dishList}) WHERE id=? AND nombre=? AND total_opiniones=?`,
        env.RESTAURANT_ID, id, name, reviews),
      reviseMenus(db, id),
      db.prepare('DELETE FROM opiniones WHERE plato_id=?').bind(id),
      db.prepare('DELETE FROM platos WHERE id=?').bind(id),
    ]);
  }
}

async function merge(env: Env, source: string, destination: unknown) {
  if (typeof destination !== 'string' || !destination || destination === source) {
    throw new HttpError(400, 'Elige otra ficha del mismo restaurante.');
  }
  const db = env.DB;
  await db.batch([
    checked(db, `SELECT 1 FROM platos a JOIN platos b ON b.restaurante_id=a.restaurante_id
      JOIN restaurantes r ON r.id=a.restaurante_id WHERE a.id=? AND b.id=? AND b.archivado=0 AND r.grupo_id=${groupScope}`,
      source, destination, env.RESTAURANT_ID),
    reviseMenus(db, source),
    // Register the old canonical name on its own card before moving all its aliases.
    // This keeps the name unique throughout the transaction, including on retries.
    db.prepare(`INSERT INTO platos_alias(restaurante_id,nombre_normalizado,nombre,plato_id)
      SELECT restaurante_id,nombre_normalizado,nombre,id FROM platos WHERE id=?
      ON CONFLICT(restaurante_id,nombre_normalizado) DO NOTHING`).bind(source),
    db.prepare('UPDATE platos_alias SET plato_id=? WHERE plato_id=?').bind(destination, source),
    db.prepare('UPDATE menu_platos SET plato_id=? WHERE plato_id=?').bind(destination, source),
    db.prepare(`INSERT INTO platos_silenciados(perfil_id,plato_id)
      SELECT perfil_id,? FROM platos_silenciados WHERE plato_id=?
      ON CONFLICT(perfil_id,plato_id) DO NOTHING`).bind(destination, source),
    db.prepare('UPDATE opiniones SET plato_id=? WHERE plato_id=?').bind(destination, source),
    db.prepare('DELETE FROM platos WHERE id=?').bind(source),
  ]);
}

async function changeName(env: Env, entity: Entity, id: string, body: Body, editor: string) {
  const name = nameFrom(body, entity === 'restaurantes' ? 120 : 80);
  let result;
  if (entity === 'restaurantes') {
    result = await env.DB.prepare(`UPDATE restaurantes SET nombre=? WHERE id=? AND ${restaurantScope}
      AND NOT EXISTS (SELECT 1 FROM restaurantes otro WHERE otro.grupo_id=restaurantes.grupo_id
      AND otro.id<>restaurantes.id AND otro.nombre=? COLLATE NOCASE)`)
      .bind(name, id, env.RESTAURANT_ID, name).run();
    if (!result.meta.changes) {
      const found = await env.DB.prepare(`SELECT 1 FROM restaurantes WHERE id=? AND ${restaurantScope}`)
        .bind(id, env.RESTAURANT_ID).first();
      if (found) throw new HttpError(409, 'Ya hay un restaurante con ese nombre.');
    }
  } else {
    if (body.causa !== undefined && body.causa !== 'carta' && body.causa !== 'error') {
      throw new HttpError(400, 'Indica si el nombre era erróneo o ha cambiado la carta.');
    }
    const db = env.DB;
    const writes: D1PreparedStatement[] = [];
    if (typeof body.nombre_esperado === 'string') {
      writes.push(checked(db, `SELECT 1 FROM platos WHERE id=? AND ${dishScope} AND nombre IN (?,?)`,
        id, env.RESTAURANT_ID, body.nombre_esperado, name));
    }
    writes.push(db.prepare(`UPDATE platos SET autor_nombre=CASE WHEN nombre<>? THEN ? ELSE autor_nombre END,
      cambio_de_carta=?, nombre=?, nombre_normalizado=? WHERE id=? AND ${dishScope}`)
      .bind(name, editor, Number(body.causa==='carta'), name, normalizeName(name), id, env.RESTAURANT_ID));
    const results = await db.batch(writes);
    result = results[results.length-1];
  }
  if (!result.meta.changes) throw missing(entity);
}

async function archive(env: Env, entity: Entity, id: string, archived: boolean) {
  const scope = entity === 'restaurantes' ? restaurantScope : dishScope;
  const update = env.DB.prepare(`UPDATE ${entity} SET archivado=? WHERE id=? AND ${scope}`)
    .bind(Number(archived), id, env.RESTAURANT_ID);
  if (entity === 'restaurantes') {
    if (!(await update.run()).meta.changes) throw missing(entity);
  } else {
    await env.DB.batch([
      checked(env.DB, `SELECT 1 FROM platos WHERE id=? AND ${dishScope}`, id, env.RESTAURANT_ID),
      reviseMenus(env.DB, id, archived), update,
    ]);
  }
}

export async function adminRoute(request: Request, env: Env, path: string, readJson: () => Promise<Body>) {
  const member = await requireMember(request, env);
  if (!member.administrador) throw new HttpError(403, 'Solo la persona administradora puede gestionar el catálogo.');
  if (path === '/api/admin/ajustes/pringue' && request.method === 'PUT') {
    const { activo } = await readJson();
    if (typeof activo !== 'boolean') throw new HttpError(400, 'Indica si el Pringue está activado.');
    await env.DB.prepare(`INSERT INTO ajustes_grupo(grupo_id,pringue_activo) VALUES(${groupScope},?)
      ON CONFLICT(grupo_id) DO UPDATE SET pringue_activo=excluded.pringue_activo`)
      .bind(env.RESTAURANT_ID, Number(activo)).run();
    return reply({ pringue_activo: activo });
  }
  if ((path.startsWith('/api/admin/pringue/') || /^\/api\/admin\/opiniones\/\d+\/(pringue|invalidar)$/.test(path))
      && !await pringueActivo(env)) throw new HttpError(404, 'Esta función está desactivada.');
  if (request.method === 'GET' && path === '/api/admin/pringue/incidencias') return reply(await incidenciasAdmin(env));
  const reviewState = path.match(/^\/api\/admin\/opiniones\/(\d+)\/pringue$/);
  if (request.method === 'GET' && reviewState) {
    return reply(await estadoValoracion(env, Number(reviewState[1])));
  }
  if (request.method === 'GET' && path === '/api/admin/catalogo') {
    const [restaurants, dishes] = await env.DB.batch([
      env.DB.prepare(`${restaurantList} ORDER BY r.nombre COLLATE NOCASE, r.id`).bind(env.RESTAURANT_ID),
      env.DB.prepare(`${dishList} ORDER BY d.nombre COLLATE NOCASE, d.id`).bind(env.RESTAURANT_ID),
    ]);
    return reply({ restaurantes: restaurants.results, platos: dishes.results });
  }
  if (request.method !== 'POST') throw new HttpError(404, 'No encontramos esa acción.');
  const body = await readJson();
  const opinion = path.match(/^\/api\/admin\/opiniones\/(\d+)\/invalidar$/);
  if (opinion) {
    await invalidarValoracion(env, Number(opinion[1]), body.motivo, body.version);
    return reply({ ok: true });
  }
  const incident = path.match(/^\/api\/admin\/pringue\/incidencias\/(\d+)$/);
  if (incident) {
    await resolverIncidencia(env, Number(incident[1]), body.decision, body.version);
    return reply({ ok: true });
  }
  if (path === '/api/admin/restaurantes') {
    const name = nameFrom(body, 120);
    const id = crypto.randomUUID();
    const result = await env.DB.prepare(`INSERT INTO restaurantes(id,grupo_id,nombre)
      SELECT ?,grupo_id,? FROM grupos_app g WHERE restaurante_base=? AND NOT EXISTS
      (SELECT 1 FROM restaurantes r WHERE r.grupo_id=g.grupo_id AND r.nombre=? COLLATE NOCASE)`)
      .bind(id, name, env.RESTAURANT_ID, name).run();
    if (!result.meta.changes) throw new HttpError(409, 'Ya hay un restaurante con ese nombre.');
    return reply({ id }, 201);
  }
  const deletion = path.match(/^\/api\/admin\/opiniones\/([1-9]\d*)\/eliminar$/);
  try {
    if (deletion) {
      await removeReview(env, deletion[1], body);
      return reply({ ok: true });
    }
    const match = path.match(/^\/api\/admin\/(platos|restaurantes)\/([\w-]+)\/(nombre|archivar|restaurar|eliminar|unir)$/);
    if (!match) throw new HttpError(404, 'No encontramos esa acción.');
    const [, target, id, action] = match;
    const entity = target as Entity;
    if (action === 'nombre') await changeName(env, entity, id, body, member.id);
    else if (action === 'archivar' || action === 'restaurar') await archive(env, entity, id, action === 'archivar');
    else if (action === 'eliminar') await remove(env, entity, id, body);
    else if (entity === 'platos') await merge(env, id, body.destino_id);
    else throw new HttpError(404, 'No encontramos esa acción.');
  } catch (error) {
    const message = String(error);
    if (message.includes('admin_ficha_cambiada')) {
      if (deletion) throw new HttpError(409, 'La valoración ha cambiado o ya no está disponible. Actualiza la ficha para revisarla.');
      throw new HttpError(409, 'La selección ha cambiado o ya no está disponible. Actualiza la lista y revisa la operación.');
    }
    if (message.includes('menu_nombre_ocupado') || message.includes('UNIQUE constraint failed: platos.')) {
      throw new HttpError(409, 'Otra ficha de este restaurante ya usa ese nombre. Revisa los platos antes de unirlos.');
    }
    throw error;
  }
  return reply({ ok: true });
}
