import { buildPushPayload, type VapidKeys } from '@block65/webcrypto-web-push';
import type { PushPreferences, PushStatus } from '../shared/notifications';
import { checkAuthor, requireMember, sessionFingerprint } from './accounts';
import type { Env } from './env';
import { HttpError } from './errors';

interface Device { id: number; endpoint: string; auth: string; p256dh: string; respuestas: number; valoraciones: number; gustos: number }
const respond = (data: unknown) => Response.json(data, { headers: { 'Cache-Control': 'private, no-store' } });
function keys(env: Env): { publicKey: string; privateKey: string; subject: string } {
  if (!env.PUSH_VAPID) throw new HttpError(503, 'Los avisos móviles no están disponibles en este momento.');
  return JSON.parse(env.PUSH_VAPID);
}

function subscriptionEndpoint(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048) throw new HttpError(400, 'Suscripción no válida.');
  const url = URL.canParse(value) ? new URL(value) : null;
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port || url.hash ||
      !/^(?:fcm\.googleapis\.com|(?:[\w-]+\.)*push\.apple\.com|(?:[\w-]+\.)*push\.services\.mozilla\.com|(?:[\w-]+\.)*notify\.windows\.com)$/.test(url.hostname))
    throw new HttpError(400, 'El servicio de avisos de este navegador no es compatible.');
  return url.href;
}
async function send(device: Device, vapid: VapidKeys, aviso: number, tag: string, text: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tag)));
  const topic = Array.from(digest.slice(0, 16), n => n.toString(16).padStart(2, '0')).join('');
  const payload = await buildPushPayload({ data: { aviso, tag: topic, texto: text },
    options: { ttl: 3600, topic, urgency: 'normal' } }, {
    endpoint: device.endpoint, expirationTime: null, keys: { auth: device.auth, p256dh: device.p256dh },
  }, vapid);
  const response = await fetch(device.endpoint, { ...payload, redirect: 'manual', signal: AbortSignal.timeout(10000) });
  return response.status;
}

export async function pushRoute(request: Request, env: Env, path: string, readBody: () => Promise<Record<string, unknown>>) {
  const user = await requireMember(request, env);
  const body = await readBody();
  if (typeof body.perfil_id !== 'string') throw new HttpError(400, 'Falta el perfil.');
  checkAuthor(body.perfil_id, user);
  const session = await sessionFingerprint(request);
  const endpoint = body.endpoint ? subscriptionEndpoint(body.endpoint) : '';
  const device = await env.DB.prepare('SELECT * FROM push_dispositivos WHERE sesion=? AND endpoint=?')
    .bind(session, endpoint).first<Device>();
  if (path === '/estado' && request.method === 'POST') {
    return respond({ clave: keys(env).publicKey, preferencias: device ? {
      respuestas: !!device.respuestas, valoraciones: !!device.valoraciones, gustos: !!device.gustos,
    } : null } satisfies PushStatus);
  }
  if (!endpoint) throw new HttpError(400, 'Falta la suscripción del dispositivo.');
  if (path === '' && request.method === 'PUT') {
    keys(env);
    const { p256dh, auth } = body;
    if (typeof auth !== 'string' || !/^[\w-]{22}$/.test(auth) ||
        typeof p256dh !== 'string' || !/^[\w-]{87}$/.test(p256dh))
      throw new HttpError(400, 'Claves del dispositivo no válidas.');
    try {
      const bytes = Uint8Array.from(atob(p256dh.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
      await crypto.subtle.importKey('raw', bytes, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    } catch { throw new HttpError(400, 'Clave del dispositivo no válida.'); }
    // A changed browser subscription or a new login must not inherit the previous delivery queue.
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM push_dispositivos WHERE (sesion=? AND (endpoint<>? OR auth<>? OR p256dh<>?))
        OR (sesion<>? AND endpoint=? AND auth=? AND p256dh=?)`).bind(session, endpoint, auth, p256dh, session, endpoint, auth, p256dh),
      env.DB.prepare(`INSERT INTO push_dispositivos(sesion,endpoint,p256dh,auth) VALUES (?,?,?,?)
        ON CONFLICT(endpoint) DO NOTHING`).bind(session, endpoint, p256dh, auth),
    ]);
    if (!await env.DB.prepare('SELECT id FROM push_dispositivos WHERE sesion=? AND endpoint=?').bind(session, endpoint).first())
      throw new HttpError(409, 'Vuelve a crear la suscripción en este móvil.');
    return respond({ ok: true });
  }
  if (path === '' && request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM push_dispositivos WHERE sesion=? AND endpoint=?').bind(session, endpoint).run();
    return respond({ ok: true });
  }
  if (!device) throw new HttpError(404, 'Activa primero los avisos en este dispositivo.');
  if (path === '/preferencias' && request.method === 'PUT') {
    const { respuestas, valoraciones, gustos } = body as Partial<PushPreferences>;
    if ([respuestas, valoraciones, gustos].some(v => typeof v !== 'boolean')) throw new HttpError(400, 'Preferencias no válidas.');
    await env.DB.batch([
      env.DB.prepare('UPDATE push_dispositivos SET respuestas=?,valoraciones=?,gustos=? WHERE id=?')
        .bind(Number(respuestas), Number(valoraciones), Number(gustos), device.id),
      env.DB.prepare(`DELETE FROM push_envios WHERE dispositivo=? AND aviso IN (SELECT id FROM notificaciones WHERE
        CASE WHEN respuesta_id IS NOT NULL THEN ? WHEN opinion_id IS NOT NULL THEN ? ELSE ? END=0)`)
        .bind(device.id, Number(respuestas), Number(valoraciones), Number(gustos)),
    ]);
    return respond({ ok: true });
  }
  if (path === '/prueba' && request.method === 'POST') {
    const result = await env.DB.prepare('UPDATE push_dispositivos SET ultima_prueba=unixepoch() WHERE id=? AND ultima_prueba<=unixepoch()-30').bind(device.id).run();
    if (!result.meta.changes) throw new HttpError(429, 'Espera unos segundos antes de repetir la prueba.');
    const status = await send(device, keys(env), 0, 'prueba', 'Ya puedes recibir avisos en este dispositivo.');
    if (status === 404 || status === 410) {
      await env.DB.prepare('DELETE FROM push_dispositivos WHERE id=?').bind(device.id).run();
      throw new HttpError(410, 'La suscripción ha caducado. Vuelve a activar los avisos.');
    }
    if (status < 200 || status >= 300) throw new HttpError(503, 'El servicio de avisos no ha aceptado la prueba. Reintenta más tarde.');
    return respond({ ok: true });
  }
  throw new HttpError(404, 'No encontramos esta opción.');
}

export async function deliverPending(env: Env) {
  if (!env.PUSH_VAPID) return;
  const db = env.DB;
  const { results: groups } = await db.prepare(`SELECT dispositivo,tema,MAX(aviso) hasta FROM push_envios
    GROUP BY dispositivo,tema HAVING MAX(siguiente)<=unixepoch() ORDER BY MIN(siguiente),MIN(aviso) LIMIT 16`)
    .all<{ dispositivo: number; tema: string; hasta: number }>();
  for (const { dispositivo, tema, hasta } of groups) {
    const token = crypto.randomUUID();
    // An atomic lease prevents concurrent drains from sending the same group.
    const claimed = await db.prepare(`UPDATE push_envios SET reserva=?, siguiente=unixepoch()+120, intentos=intentos+1
      WHERE dispositivo=? AND tema=? AND aviso<=? AND siguiente<=unixepoch()
        AND NOT EXISTS (SELECT 1 FROM push_envios WHERE dispositivo=? AND tema=? AND reserva IS NOT NULL AND siguiente>unixepoch())
      RETURNING aviso`).bind(token, dispositivo, tema, hasta, dispositivo, tema).all();
    if (!claimed.results.length) continue;
    const job = await db.prepare(`SELECT d.*, n.id aviso,n.respuesta_id,n.opinion_id, e.intentos
      FROM push_envios e JOIN push_dispositivos d ON d.id=e.dispositivo JOIN sesiones s ON s.huella=d.sesion
      JOIN accesos a ON a.perfil_id=s.perfil_id JOIN notificaciones n ON n.id=e.aviso
      WHERE e.reserva=? AND s.vence>unixepoch() AND a.activo=1 AND n.destinatario_id=s.perfil_id
        AND n.lote_leido IS NULL AND CASE WHEN n.respuesta_id IS NOT NULL THEN d.respuestas
        WHEN n.opinion_id IS NOT NULL THEN d.valoraciones ELSE d.gustos END=1
      ORDER BY n.id DESC LIMIT 1`).bind(token).first<Device & { aviso: number; respuesta_id: number | null; opinion_id: number | null; intentos: number }>();
    let status = 0;
    if (job) {
      const label = job.respuesta_id ? 'Tienes una respuesta en una conversación.' : job.opinion_id ?
        'Hay nuevas valoraciones en un plato que has valorado.' : 'A alguien le gusta tu perfil.';
      try { status = await send(job, keys(env), job.aviso, tema, label); } catch { /* Retry temporary transport failures. */ }
      if (status === 404 || status === 410) {
        await db.prepare('DELETE FROM push_dispositivos WHERE id=?').bind(job.id).run();
        continue;
      }
      if ((status < 200 || status >= 300) && job.intentos < 8) {
        await db.prepare('UPDATE push_envios SET reserva=NULL,siguiente=unixepoch()+? WHERE reserva=?')
          .bind(Math.min(3600, 30 * 2 ** job.intentos), token).run();
        continue;
      }
      if (status < 200 || status >= 300) console.warn('push_entrega_agotada', status);
    }
    await db.prepare('DELETE FROM push_envios WHERE reserva=?').bind(token).run();
  }
}
