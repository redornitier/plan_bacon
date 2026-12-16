import { agents, findingKey, modes, states, type Action, type Cycle, type Finding, type Report } from '../shared/labAgents';
import { serviceDate } from '../shared/menu';
import { actorGroup, actorId, content, isAdmin, missing, reply, submissionId, type Query } from './labAccess';
import { HttpError } from './errors';

const author = `CASE WHEN t.id LIKE 'ciclo1:%' THEN 'Sistema' ELSE coalesce(p.nombre_visible,'Persona eliminada') END autor`;
const joinAuthor = 'LEFT JOIN perfiles p ON p.id=t.autor_id AND p.grupo_id=' + actorGroup;

export async function readCycle(db: D1Database, query: Query): Promise<Cycle> {
  const [reports, discoveries, actions] = await db.batch([
    query(`SELECT t.id,t.agente,t.modo,t.fecha,t.contenido,t.tokens,t.creado_en,${author}
      FROM lab_informes t ${joinAuthor} WHERE t.grupo_id=${actorGroup} ORDER BY fecha DESC,creado_en DESC,t.id DESC`),
    query(`SELECT t.id,t.agente,t.titulo,t.descripcion,t.categoria,t.prioridad,t.impacto,t.complejidad,
      t.evidencias,t.propuesta,t.idea_id,t.creado_en,${author}
      FROM lab_hallazgos t ${joinAuthor} WHERE t.grupo_id=${actorGroup} ORDER BY t.creado_en DESC,t.id DESC`),
    query(`SELECT t.id,t.revision,t.hallazgo_id,t.estado,t.nota,t.creado_en,${author}
      FROM lab_actuaciones t JOIN lab_hallazgos h ON h.id=t.hallazgo_id ${joinAuthor}
      WHERE h.grupo_id=${actorGroup} ORDER BY t.revision`),
  ]);
  const history = new Map<string, Action[]>();
  for (const action of actions.results as unknown as Action[]) {
    const list = history.get(action.hallazgo_id) ?? [];
    list.push(action);
    history.set(action.hallazgo_id, list);
  }
  return { informes: reports.results as unknown as Report[],
    hallazgos: (discoveries.results as unknown as Finding[]).map(h => ({ ...h, historial: history.get(h.id) ?? [] })) };
}

function choice(value: unknown, allowed: object) {
  if (typeof value !== 'string' || !Object.hasOwn(allowed, value)) throw new HttpError(400, 'Opción no válida.');
  return value;
}

const levels = { alta: true, media: true, baja: true };
const conflict = () => new HttpError(409, 'El registro ha cambiado. Revisa la última versión antes de continuar.');

export async function saveCycle(query: Query, path: string, body: Record<string, unknown>, admin: boolean) {
  const id = submissionId(body.solicitud_id);
  const decision = path.match(/^hallazgos\/([\w:-]+)\/estado$/);
  if (decision) {
    if (!admin) throw missing();
    const estado = choice(body.estado, states);
    const nota = body.nota === '' ? '' : content(body.nota, 1000).trim();
    if (!Number.isSafeInteger(body.revision) || Number(body.revision) < 0) throw new HttpError(400, 'Revisión no válida.');
    const saved = await query(`INSERT INTO lab_actuaciones(id,hallazgo_id,estado,nota,autor_id)
      SELECT ?,h.id,?,?,${actorId} FROM lab_hallazgos h WHERE h.id=? AND h.grupo_id=${actorGroup} AND ${isAdmin}
      AND coalesce((SELECT max(revision) FROM lab_actuaciones WHERE hallazgo_id=h.id),0)=?
      AND coalesce((SELECT estado FROM lab_actuaciones WHERE hallazgo_id=h.id ORDER BY revision DESC LIMIT 1),'pendiente')<>?
      ON CONFLICT(id) DO NOTHING RETURNING id`, id, estado, nota, decision[1], body.revision, estado).first();
    if (saved) return reply({ id }, 201);
    const prior = await query(`SELECT h.id, EXISTS(SELECT 1 FROM lab_actuaciones a WHERE a.hallazgo_id=h.id
      AND a.id=? AND a.autor_id=${actorId} AND a.estado=? AND a.nota=?) AS repetida
      FROM lab_hallazgos h WHERE h.id=? AND h.grupo_id=${actorGroup} AND ${isAdmin}`, id, estado, nota, decision[1]).first();
    if (!prior) throw missing();
    if (prior.repetida) return reply({ id });
    throw conflict();
  }
  if (path !== 'informes' && path !== 'hallazgos') throw missing();
  const agent = choice(body.agente, agents);
  if (path === 'informes') {
    const mode = choice(body.modo, modes);
    if (mode === 'ejecutivo' && !admin) throw missing();
    const date = content(body.fecha, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date || date > serviceDate()) throw new HttpError(400, 'Revisa la fecha de la intervención.');
    const tokens = body.tokens ?? null;
    if (tokens !== null && (!Number.isSafeInteger(tokens) || Number(tokens) < 0)) throw new HttpError(400, 'Revisa el consumo de tokens.');
    const saved = await query(`INSERT INTO lab_informes(id,grupo_id,agente,modo,fecha,contenido,tokens,autor_id)
      SELECT ?,grupo_id,?,?,?,?,?,id FROM actor WHERE (?<>'ejecutivo' OR lab_nivel=1)
      ON CONFLICT(id) DO UPDATE SET id=excluded.id WHERE grupo_id=excluded.grupo_id AND autor_id=excluded.autor_id
      AND agente=excluded.agente AND modo=excluded.modo AND fecha=excluded.fecha AND contenido=excluded.contenido
      AND tokens IS excluded.tokens RETURNING id`, id, agent, mode, date, content(body.contenido, 20000), tokens, mode).first();
    if (!saved) throw missing();
    return reply({ id }, 201);
  }
  const title = content(body.titulo, 160).trim();
  const key = findingKey(title);
  if (!key) throw new HttpError(400, 'Incluye letras o cifras en el título.');
  const idea = body.idea_id == null ? null : content(body.idea_id, 200);
  const saved = await query(`INSERT INTO lab_hallazgos(id,grupo_id,agente,clave,titulo,descripcion,categoria,prioridad,
    impacto,complejidad,evidencias,propuesta,idea_id,autor_id)
    SELECT ?,grupo_id,?,?,?,?,?,?,?,?,?,?,?,id FROM actor WHERE ? IS NULL OR EXISTS(
      SELECT 1 FROM lab_publicaciones WHERE id=? AND grupo_id=actor.grupo_id AND tipo='idea')
    ON CONFLICT DO NOTHING RETURNING id`, id, agent, key, title, content(body.descripcion, 4000), content(body.categoria, 60),
    choice(body.prioridad, levels), choice(body.impacto, { alto: true, medio: true, bajo: true }),
    choice(body.complejidad, levels), content(body.evidencias, 4000), content(body.propuesta, 4000), idea, idea, idea).first();
  if (saved) return reply({ id }, 201);
  const existing = await query(`SELECT id,autor_id=${actorId} AS propio FROM lab_hallazgos WHERE grupo_id=${actorGroup} AND clave=?`, key).first();
  if (!existing) throw missing();
  if (existing.id === id && existing.propio) return reply({ id });
  throw new HttpError(409, 'Ya existe este hallazgo en el registro.', { duplicado: existing.id });
}
