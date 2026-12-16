import { nuevoTitulo } from './titulos';
import { photoUrl } from '../shared/domain';
import type { Inbox, InboxCount, InboxItem, MutedDish } from '../shared/notifications';
import { checkAuthor, requireMember } from './accounts';
import { avatarUrlColumn } from './avatars';
import type { Env } from './env';
import { HttpError } from './errors';
import { groupScope } from './group';

const base = '/api/mi-perfil/notificaciones';
const pageSize = 30;
const reply = (data: unknown) => Response.json(data, { headers: {
  'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
} });

const events = 'FROM notificaciones n LEFT JOIN opiniones o ON o.id=n.opinion_id';
const groups = 'GROUP BY n.autor_me_gusta, o.plato_id, n.respuesta_id, n.lote_leido';

async function unreadCount(db: D1Database, owner: string) {
  const count = await db.prepare(`SELECT COUNT(*) AS nuevas FROM (SELECT 1 ${events}
    WHERE n.destinatario_id=? AND n.lote_leido IS NULL ${groups})`).bind(owner).first<number>('nuevas');
  return count ?? 0;
}

type Row = {
  id: number; fecha: string; lote_leido: number | null; total: number; autor: string;
  avatar_url: string | null; foto_clave: string | null; plato_id: string | null;
  plato: string; restaurante: string; opinion_id: number; respuesta_id: number | null;
};

async function readInbox(env: Env, owner: string, before: number | null, onlyUnread: boolean): Promise<Inbox> {
  const [page, muted, summary] = await env.DB.batch([
    env.DB.prepare(`WITH grupos AS (SELECT MAX(n.id) id, COUNT(*) total
      ${events} WHERE n.destinatario_id=? ${onlyUnread ? 'AND n.lote_leido IS NULL' : ''} ${groups})
      SELECT g.id, g.total, n.creada_en fecha, n.lote_leido, n.opinion_id, n.respuesta_id,
        COALESCE(p.nombre_visible,'Persona eliminada') autor,
        ${avatarUrlColumn}, o.foto_clave, d.id plato_id, d.nombre plato, r.nombre restaurante
      FROM grupos g JOIN notificaciones n ON n.id=g.id
      LEFT JOIN opiniones o ON o.id=n.opinion_id LEFT JOIN platos d ON d.id=o.plato_id
      LEFT JOIN restaurantes r ON r.id=d.restaurante_id
      LEFT JOIN respuestas_opinion b ON b.id=n.respuesta_id
      LEFT JOIN perfiles p ON p.id=CASE WHEN n.respuesta_id IS NOT NULL THEN b.perfil_id ELSE COALESCE(n.autor_me_gusta,o.perfil_id) END
      LEFT JOIN fotos_perfil f ON f.perfil_id=p.id
      WHERE (? IS NULL OR g.id<?) ORDER BY g.id DESC LIMIT ?`).bind(owner, before, before, pageSize + 1),
    env.DB.prepare(`SELECT d.id,d.nombre plato,r.nombre restaurante FROM platos_silenciados s
      JOIN platos d ON d.id=s.plato_id JOIN restaurantes r ON r.id=d.restaurante_id
      WHERE s.perfil_id=? ORDER BY r.nombre,d.nombre,d.id`).bind(owner),
    env.DB.prepare(`SELECT COUNT(*) nuevas, COALESCE(MAX(id),0) hasta FROM
      (SELECT MAX(n.id) id ${events} WHERE n.destinatario_id=? AND n.lote_leido IS NULL ${groups})`).bind(owner),
  ]);
  const avisos = (page.results as Row[]).slice(0, pageSize).map((row): InboxItem => {
    const item = { id: row.id, fecha: row.fecha, nueva: row.lote_leido === null, autor: row.autor };
    if (row.plato_id && row.foto_clave) {
      const dish = { ...item, imagen: photoUrl(row.foto_clave, true), plato_id: row.plato_id, plato: row.plato, restaurante: row.restaurante };
      return row.respuesta_id !== null
        ? { ...dish, tipo: 'respuesta', opinion_id: row.opinion_id, respuesta_id: row.respuesta_id }
        : { ...dish, tipo: 'valoracion', total: row.total };
    }
    return { ...item, tipo: 'me_gusta', imagen: row.avatar_url };
  });
  return { perfil_id: owner, ...summary.results[0] as { nuevas: number; hasta: number }, avisos, silenciados: muted.results as unknown as MutedDish[],
    siguiente: page.results.length > pageSize ? avisos[avisos.length - 1].id : null };
}

async function openItem(db: D1Database, owner: string, id: number) {
  // Mark only the displayed group up to its latest event. A review arriving
  // between viewing the inbox and tapping the item stays unread.
  const [, target] = await db.batch<{ plato_id: string | null; opinion_id: number | null; respuesta_id: number | null }>([
    db.prepare(`UPDATE notificaciones SET lote_leido=?
      WHERE destinatario_id=? AND lote_leido IS NULL AND id<=? AND
        (id=? OR (respuesta_id IS NULL AND opinion_id IN (SELECT id FROM opiniones WHERE plato_id=(
          SELECT o.plato_id ${events} WHERE n.id=? AND n.destinatario_id=? AND n.lote_leido IS NULL AND n.respuesta_id IS NULL))))`)
      .bind(id, owner, id, id, id, owner),
    db.prepare(`SELECT o.plato_id,o.id opinion_id,n.respuesta_id ${events} WHERE n.destinatario_id=? AND n.id=?`).bind(owner, id),
  ]);
  const row = target.results[0];
  if (!row) throw new HttpError(404, 'Este aviso ya no está disponible.');
  if (!row.plato_id) return { destino: '/mi-perfil/me-gusta' };
  const review = `/platos/${row.plato_id}/opiniones/${row.opinion_id}`;
  return { destino: row.respuesta_id === null ? review : `${review}/hilo/respuestas/${row.respuesta_id}` };
}

async function muteDish(env: Env, owner: string, dish: string) {
  const db = env.DB;
  const [saved] = await db.batch([
    db.prepare(`INSERT INTO platos_silenciados(perfil_id,plato_id)
      SELECT ?,d.id FROM platos d JOIN restaurantes r ON r.id=d.restaurante_id
      WHERE d.id=? AND r.grupo_id=${groupScope}
        AND (EXISTS (SELECT 1 FROM opiniones WHERE plato_id=d.id AND perfil_id=?)
          OR EXISTS (SELECT 1 FROM respuestas_opinion b JOIN opiniones o ON o.id=b.opinion_id
            WHERE b.perfil_id=? AND o.plato_id=d.id))
      ON CONFLICT(perfil_id,plato_id) DO NOTHING`).bind(owner, dish, env.RESTAURANT_ID, owner, owner),
    db.prepare(`WITH pendientes AS MATERIALIZED (SELECT n.id ${events}
      WHERE n.destinatario_id=? AND o.plato_id=? AND n.lote_leido IS NULL)
      UPDATE notificaciones SET lote_leido=(SELECT MAX(id) FROM pendientes)
      WHERE id IN (SELECT id FROM pendientes)`).bind(owner, dish),
  ]);
  if (!saved.meta.changes && !await db.prepare('SELECT 1 FROM platos_silenciados WHERE perfil_id=? AND plato_id=?')
    .bind(owner, dish).first()) throw new HttpError(404, 'Solo puedes silenciar un plato en el que has participado.');
}

export async function notificationRoute(request: Request, env: Env, url: URL, readBody: () => Promise<Record<string, unknown>>) {
  const owner = await requireMember(request, env);
  const suffix = url.pathname.slice(base.length);
  if (request.method === 'GET') {
    checkAuthor(url.searchParams.get('perfil'), owner);
    if (suffix === '/resumen') {
      const [nuevas,titulo_nuevo] = await Promise.all([unreadCount(env.DB,owner.id),nuevoTitulo(env.DB,owner.id)]);
      return reply({perfil_id:owner.id,nuevas,titulo_nuevo} satisfies InboxCount);
    }
    if (!suffix) {
      const cursor = url.searchParams.get('antes');
      if (cursor !== null && (!/^[1-9]\d*$/.test(cursor) || !Number.isSafeInteger(Number(cursor))))
        throw new HttpError(400, 'La página de avisos no es válida.');
      return reply(await readInbox(env, owner.id, cursor === null ? null : Number(cursor), url.searchParams.get('estado') === 'sin-leer'));
    }
  }
  if (suffix === '/leer-todas' && request.method === 'POST') {
    const body = await readBody();
    if (typeof body.perfil_id !== 'string' || typeof body.hasta !== 'number' || !Number.isSafeInteger(body.hasta) || body.hasta < 1)
      throw new HttpError(400, 'La selección de avisos no es válida.');
    checkAuthor(body.perfil_id, owner);
    await env.DB.prepare(`WITH pendientes AS MATERIALIZED (SELECT n.id,
      MAX(n.id) OVER (PARTITION BY n.autor_me_gusta,o.plato_id,n.respuesta_id) lote
      ${events} WHERE n.destinatario_id=? AND n.lote_leido IS NULL AND n.id<=?)
      UPDATE notificaciones SET lote_leido=p.lote FROM pendientes p WHERE notificaciones.id=p.id`)
      .bind(owner.id, body.hasta).run();
    return reply({ ok: true });
  }
  const open = /^\/([1-9]\d*)\/abrir$/.exec(suffix);
  const mute = /^\/silencios\/([\w-]+)$/.exec(suffix);
  if ((open && request.method === 'POST') || (mute && ['PUT', 'DELETE'].includes(request.method))) {
    const body = await readBody();
    if (typeof body.perfil_id !== 'string') throw new HttpError(400, 'Falta el perfil de la sesión.');
    checkAuthor(body.perfil_id, owner);
    if (open && Number.isSafeInteger(Number(open[1]))) return reply(await openItem(env.DB, owner.id, Number(open[1])));
    if (mute) {
      if (request.method === 'PUT') await muteDish(env, owner.id, mute[1]);
      else await env.DB.prepare('DELETE FROM platos_silenciados WHERE perfil_id=? AND plato_id=?').bind(owner.id, mute[1]).run();
      return reply({ silenciado: request.method === 'PUT' });
    }
  }
  throw new HttpError(404, 'No encontramos esta página.');
}
