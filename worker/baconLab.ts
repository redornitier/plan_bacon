import { labLimits, labMarkdown, sortLabPosts } from '../shared/baconLab';
import type { LabComment, LabPerson, LabPost } from '../shared/baconLab';
import { actor, actorGroup, actorId, content, headers, isAdmin, missing, reply, submissionId, type Query } from './labAccess';
import { sessionFingerprint } from './accounts';
import type { Env } from './env';
import { HttpError } from './errors';
import { readCycle, saveCycle } from './labAgents';

const root = '/api/bacon-lab';
// A second update within the same millisecond must also advance the revision.
const now = "max(strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ',actualizada_en,'+0.001 seconds'))";

async function posts(db: D1Database, query: Query): Promise<LabPost[]> {
  const postRows = query(`SELECT l.id,l.tipo,l.titulo,l.contenido,l.autor_id,l.creada_en,l.actualizada_en,
    CASE WHEN l.origen_sistema=1 THEN 'Sistema' ELSE COALESCE(p.nombre_visible,'Persona eliminada') END autor
    FROM lab_publicaciones l LEFT JOIN perfiles p ON p.id=l.autor_id AND p.grupo_id=l.grupo_id
    WHERE l.grupo_id=${actorGroup}`);
  const commentRows = query(`SELECT c.id,c.publicacion_id,c.autor_id,c.contenido,c.creada_en,c.actualizada_en,
    COALESCE(p.nombre_visible,'Persona eliminada') autor FROM lab_comentarios c
    JOIN lab_publicaciones l ON l.id=c.publicacion_id
    LEFT JOIN perfiles p ON p.id=c.autor_id AND p.grupo_id=l.grupo_id
    WHERE l.grupo_id=${actorGroup} ORDER BY c.creada_en,c.id`);
  const [publications, comments] = await db.batch<Omit<LabPost, 'comentarios'> | LabComment>([postRows, commentRows]);
  const threads = new Map<string, LabComment[]>();
  for (const comment of comments.results as LabComment[]) {
    const thread = threads.get(comment.publicacion_id);
    if (thread) thread.push(comment);
    else threads.set(comment.publicacion_id, [comment]);
  }
  return sortLabPosts((publications.results as Omit<LabPost, 'comentarios'>[]).map(post =>
    ({ ...post, comentarios: threads.get(post.id) ?? [] })));
}

async function changed(statement: D1PreparedStatement) {
  if (!await statement.first()) throw missing();
  return reply({ ok: true });
}

export async function baconLabRoute(request: Request, env: Env, path: string, readJson: () => Promise<Record<string, unknown>>) {
  const fingerprint = await sessionFingerprint(request);
  if (!fingerprint) throw missing();
  const query: Query = (sql, ...args) => env.DB.prepare(actor + ' ' + sql).bind(fingerprint, env.RESTAURANT_ID, ...args);
  const member = await query('SELECT id,lab_nivel FROM actor').first<Pick<LabPerson, 'id' | 'lab_nivel'>>();
  if (!member) throw missing();
  const expected = request.headers.get('X-Plan-Bacon-Profile');
  if (expected !== null && expected !== member.id) {
    throw new HttpError(409, 'El perfil ha cambiado. Vuelve a abrir Bacon Lab.', { sesion_cambiada: true });
  }
  const method = request.method;
  if (path === root && method === 'GET') return reply({ publicaciones: await posts(env.DB, query) });
  if (path === root + '/agentes' && method === 'GET') return reply(await readCycle(env.DB, query));
  if (path.startsWith(root + '/agentes/') && method === 'POST') {
    return saveCycle(query, path.slice((root + '/agentes/').length), await readJson(), member.lab_nivel === 1);
  }
  if (path === root + '/exportar' && method === 'GET') {
    return new Response(labMarkdown(await posts(env.DB, query), await readCycle(env.DB, query)), { headers: {
      ...headers, 'Content-Type': 'text/markdown; charset=utf-8', 'Content-Disposition': 'attachment; filename="bacon-lab.md"',
    } });
  }
  if (path === root + '/personas' && method === 'GET' && member.lab_nivel === 1) {
    const { results } = await query(`SELECT p.id,p.nombre_visible,a.lab_nivel FROM perfiles p
      JOIN accesos a ON a.perfil_id=p.id AND a.activo=1
      WHERE p.grupo_id=${actorGroup} AND ${isAdmin} ORDER BY p.nombre_visible COLLATE NOCASE,p.id`).all<LabPerson>();
    return reply({ personas: results });
  }
  const role = path.match(/^\/api\/bacon-lab\/personas\/([\w-]+)$/);
  if (role && method === 'PUT' && member.lab_nivel === 1) {
    if (role[1] === member.id) throw new HttpError(400, 'Otro administrador debe modificar tu nivel.');
    const { nivel } = await readJson();
    if (typeof nivel !== 'number' || ![0, 1, 2, 3].includes(nivel)) throw new HttpError(400, 'Nivel no válido.');
    return changed(query(`UPDATE accesos SET lab_nivel=? WHERE activo=1 AND perfil_id=?
      AND perfil_id IN (SELECT id FROM perfiles WHERE grupo_id=${actorGroup}) AND ${isAdmin} RETURNING perfil_id`, nivel, role[1]));
  }

  if (path === root && method === 'POST') {
    const body = await readJson();
    if (body.tipo !== 'idea' && body.tipo !== 'prompt') throw new HttpError(400, 'Tipo no válido.');
    const id = submissionId(body.solicitud_id);
    const saved = await query(`INSERT INTO lab_publicaciones(id,grupo_id,tipo,titulo,contenido,autor_id)
      SELECT ?,grupo_id,?,?,?,id FROM actor WHERE 1
      ON CONFLICT(id) DO UPDATE SET id=excluded.id WHERE grupo_id=excluded.grupo_id AND autor_id=excluded.autor_id
        AND tipo=excluded.tipo AND titulo=excluded.titulo AND contenido=excluded.contenido RETURNING id`,
      id, body.tipo, content(body.titulo, labLimits.title).trim(), content(body.contenido, labLimits.post)).first();
    if (!saved) throw missing();
    return reply({ id }, 201);
  }
  const match = path.match(/^\/api\/bacon-lab\/publicaciones\/((?:[\w:-]|%3[aA])+)(?:\/(comentarios)(?:\/([\w-]+))?)?$/);
  if (!match) throw missing();
  const [, encodedId, comments, commentId] = match;
  const postId = decodeURIComponent(encodedId);
  const postScope = `id=? AND grupo_id=${actorGroup}`;
  const commentScope = `id=? AND publicacion_id IN (SELECT id FROM lab_publicaciones WHERE ${postScope})`;
  if ((!comments || commentId) && method === 'PUT') {
    const body = await readJson();
    const version = body.version ?? null; // Legacy clients did not send a revision.
    if (version !== null && typeof version !== 'string') throw new HttpError(400, 'Revisión no válida.');
    const table = commentId ? 'lab_comentarios' : 'lab_publicaciones';
    const where = commentId ? `${commentScope} AND autor_id=${actorId}`
      : `${postScope} AND (autor_id=${actorId} OR (autor_id IS NULL AND ${isAdmin}))`;
    const ids = commentId ? [commentId, postId] : [postId];
    const fields = commentId ? [content(body.contenido, labLimits.comment)]
      : [content(body.titulo, labLimits.title).trim(), content(body.contenido, labLimits.post)];
    const set = commentId ? 'contenido=?' : 'titulo=?,contenido=?';
    const updated = await query(`UPDATE ${table} SET ${set},actualizada_en=${now}
      WHERE ${where} AND (? IS NULL OR actualizada_en=?) RETURNING id`, ...fields, ...ids, version, version).first();
    if (updated) return reply({ ok: true });
    if (version && await query(`SELECT id FROM ${table} WHERE ${where}`, ...ids).first()) {
      throw new HttpError(409, 'Hay una versión más reciente. Copia tus cambios y pulsa Cancelar para verla.', { revision_cambiada: true });
    }
    throw missing();
  }
  if (!comments && method === 'DELETE' && member.lab_nivel === 1) {
    return changed(query(`DELETE FROM lab_publicaciones WHERE ${postScope} AND ${isAdmin} RETURNING id`, postId));
  }
  if (comments && !commentId && method === 'POST') {
    const body = await readJson();
    const id = submissionId(body.solicitud_id);
    const saved = await query(`INSERT INTO lab_comentarios(id,publicacion_id,autor_id,contenido)
      SELECT ?,id,${actorId},? FROM lab_publicaciones WHERE ${postScope}
      ON CONFLICT(id) DO UPDATE SET id=excluded.id WHERE publicacion_id=excluded.publicacion_id
        AND autor_id=excluded.autor_id AND contenido=excluded.contenido RETURNING id`,
      id, content(body.contenido, labLimits.comment), postId).first();
    if (!saved) throw missing();
    return reply({ id }, 201);
  }
  if (commentId && method === 'DELETE' && member.lab_nivel === 1) {
    return changed(query(`DELETE FROM lab_comentarios WHERE ${commentScope} AND ${isAdmin} RETURNING id`, commentId, postId));
  }
  throw missing();
}
