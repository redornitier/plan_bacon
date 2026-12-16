import { charLength } from '../shared/domain';
import { MAX_REPLY_LENGTH } from '../shared/reviewThread';
import type { ReviewReply, ReviewThreadData, ReviewVotes, SavedReply, SavedReviewVote } from '../shared/reviewThread';
import { checkAuthor, requireMember } from './accounts';
import type { Env } from './env';
import { HttpError } from './errors';
import { groupScope } from './group';
import { progreso, saldoAutorValoracion } from './pringue';

const reviewTables = `FROM opiniones o JOIN platos d ON d.id=o.plato_id
  JOIN restaurantes r ON r.id=d.restaurante_id`;
const location = `o.id=? AND d.id=? AND r.grupo_id=${groupScope}`;
const writableReview = `${reviewTables} WHERE ${location} AND d.archivado=0 AND r.archivado=0`;
const archivedColumn = '(d.archivado OR r.archivado) AS archivado';
const replyColumns = `b.id, COALESCE(p.nombre_visible,'Persona eliminada') AS nombre_visible, b.texto, b.creada_en`;
export const replyCountColumn = '(SELECT COUNT(*) FROM respuestas_opinion WHERE opinion_id=o.id) AS total_respuestas';
export const voteColumns = `(SELECT COUNT(*) FROM votos_opinion WHERE opinion_id=o.id AND voto=1) AS positivos,
  (SELECT COUNT(*) FROM votos_opinion WHERE opinion_id=o.id AND voto=-1) AS negativos,
  COALESCE((SELECT voto FROM votos_opinion WHERE opinion_id=o.id AND perfil_id=?),0) AS mi_voto`;

const reviewMissing = () => new HttpError(404, 'No encontramos esa valoración en este plato.');
function requireOpen<T extends { archivado: number }>(result: D1Result<T>) {
  const row = result.results[0];
  if (!row) throw reviewMissing();
  if (row.archivado) throw new HttpError(409, 'El plato está archivado. Puedes leer la conversación.');
  return row;
}

type Location = [opinion: string, dish: string, restaurant: string];
type ReplyRow = ReviewReply | { id: null; nombre_visible: string; texto: null; creada_en: null };
async function readReplies(db: D1Database, scope: Location): Promise<ReviewThreadData> {
  const { results } = await db.prepare(`SELECT ${replyColumns} ${reviewTables}
    LEFT JOIN respuestas_opinion b ON b.opinion_id=o.id LEFT JOIN perfiles p ON p.id=b.perfil_id
    WHERE ${location} ORDER BY b.id`).bind(...scope).all<ReplyRow>();
  if (!results.length) throw reviewMissing();
  // The left join preserves the original review when the thread is empty.
  const respuestas = results.filter((row): row is ReviewReply => row.id !== null);
  return { respuestas, total_respuestas: respuestas.length };
}

async function saveReply(db: D1Database, scope: Location, author: string, body: Record<string, unknown>): Promise<SavedReply> {
  const text = typeof body.texto === 'string' ? body.texto.trim() : '';
  if (!text || text.includes('\u0000') || charLength(text) > MAX_REPLY_LENGTH) {
    throw new HttpError(400, `Escribe una respuesta de entre 1 y ${MAX_REPLY_LENGTH} caracteres.`);
  }
  const token = body.solicitud_id;
  if (typeof token !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) {
    throw new HttpError(400, 'Falta una clave de envío válida para esta respuesta.');
  }
  // Check visibility and archive status at the instant of the write. The
  // confirmation reads the same transaction, including on an idempotent retry.
  const [, confirmation] = await db.batch<ReplyRow & { archivado: number; total_respuestas: number }>([
    db.prepare(`INSERT INTO respuestas_opinion(perfil_id,texto,solicitud_id,opinion_id)
      SELECT ?,?,?,o.id ${writableReview}
      ON CONFLICT(solicitud_id) DO NOTHING`).bind(author, text, token.toLowerCase(), ...scope),
    db.prepare(`SELECT ${archivedColumn}, ${replyColumns}, ${replyCountColumn} ${reviewTables}
      LEFT JOIN respuestas_opinion b ON b.opinion_id=o.id AND b.perfil_id=? AND b.solicitud_id=? AND b.texto=?
      LEFT JOIN perfiles p ON p.id=b.perfil_id WHERE ${location}`).bind(author, token.toLowerCase(), text, ...scope),
  ]);
  const { id, nombre_visible, texto, creada_en, total_respuestas } = requireOpen(confirmation);
  if (id === null) throw new HttpError(409, 'Esta clave de envío ya se usó para otra respuesta.');
  return { respuesta: { id, nombre_visible, texto, creada_en }, total_respuestas };
}

async function saveVote(db: D1Database, scope: Location, author: string, vote: unknown): Promise<SavedReviewVote> {
  if (vote !== 1 && vote !== -1 && vote !== 0) throw new HttpError(400, 'Elige un voto válido.');
  const write = vote === 0
    ? db.prepare(`DELETE FROM votos_opinion WHERE perfil_id=? AND opinion_id IN (SELECT o.id ${writableReview})`).bind(author, ...scope)
    : db.prepare(`INSERT INTO votos_opinion(perfil_id,voto,opinion_id)
        SELECT ?,?,o.id ${writableReview}
        ON CONFLICT(opinion_id,perfil_id) DO UPDATE SET voto=excluded.voto`).bind(author, vote, ...scope);
  const [, confirmation, balance] = await db.batch([
    write,
    db.prepare(`SELECT ${archivedColumn}, ${voteColumns} ${reviewTables} WHERE ${location}`).bind(author, ...scope),
    saldoAutorValoracion(db, scope[0], scope[1]),
  ]);
  const { positivos, negativos, mi_voto } = requireOpen(confirmation as D1Result<ReviewVotes & { archivado: number }>);
  const result: SavedReviewVote = { positivos, negativos, mi_voto };
  const authorBalance = balance.results[0] as { saldo: number } | undefined;
  if (authorBalance) {
    const { numero, titulo } = progreso(authorBalance.saldo).nivel;
    result.nivel_autor = { numero, titulo };
  }
  return result;
}

export async function reviewThreadRoute(request: Request, env: Env, dish: string, opinion: string,
  action: string, readBody: () => Promise<Record<string, unknown>>) {
  const scope: Location = [opinion, dish, env.RESTAURANT_ID];
  if (action === 'respuestas' && request.method === 'GET') return readReplies(env.DB, scope);
  if (!((action === 'respuestas' && request.method === 'POST') || (action === 'voto' && request.method === 'PUT'))) {
    throw new HttpError(405, 'Esta acción no está disponible.');
  }
  const member = await requireMember(request, env);
  const body = await readBody();
  if (typeof body.perfil_id !== 'string') throw new HttpError(400, 'Falta el perfil de la sesión.');
  const author = checkAuthor(body.perfil_id, member);
  return action === 'voto' ? saveVote(env.DB, scope, author, body.voto) : saveReply(env.DB, scope, author, body);
}
