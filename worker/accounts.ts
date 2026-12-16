import { charLength, cleanName } from '../shared/domain';
import type { Member } from '../shared/domain';
import { hex, newPin, pinVerifier } from '../shared/pin';
import type { Env } from './env';
import { HttpError } from './errors';
import { avatarUrlColumn } from './avatars';
import { groupScope as group } from './group';

const cookieName = 'pb_sesion';
const persistentSeconds = 90 * 86400;
const reply = (body: unknown, cookie?: string) => Response.json(body, { headers: {
  'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', ...(cookie ? { 'Set-Cookie': cookie } : {}),
} });

async function fingerprint(value: string) {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
}
function token(request: Request) {
  return request.headers.get('Cookie')?.match(/(?:^|;\s*)pb_sesion=([a-f0-9]{64})(?:;|$)/)?.[1];
}
export async function sessionFingerprint(request: Request) {
  const value = token(request);
  return value ? fingerprint(value) : null;
}
function cookie(value: string, maxAge?: number) {
  return `${cookieName}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax${maxAge === undefined ? '' : '; Max-Age=' + maxAge}`;
}
export async function currentMember(request: Request, env: Env): Promise<Member | null> {
  const hash = await sessionFingerprint(request);
  if (!hash) return null;
  const row = await env.DB.prepare(`SELECT p.id, p.nombre_visible, ${avatarUrlColumn}, a.administrador, a.lab_nivel, a.verificador NOT GLOB 'p3-*' AS pin_antiguo FROM sesiones s
    JOIN accesos a ON a.perfil_id = s.perfil_id JOIN perfiles p ON p.id = a.perfil_id
    LEFT JOIN fotos_perfil f ON f.perfil_id = p.id
    WHERE s.huella = ? AND s.vence > unixepoch() AND a.activo = 1 AND p.grupo_id = ${group}`)
    .bind(hash, env.RESTAURANT_ID).first<{ id: string; nombre_visible: string; avatar_url: string | null; administrador: number; lab_nivel: 0 | 1 | 2 | 3; pin_antiguo: number }>();
  if (!row) return null;
  const { lab_nivel, ...profile } = row;
  return { ...profile, administrador: !!profile.administrador, pin_antiguo: !!profile.pin_antiguo, ...(lab_nivel ? { lab_nivel } : {}) };
}
export async function requireMember(request: Request, env: Env) {
  const member = await currentMember(request, env);
  if (!member) throw new HttpError(401, 'Entra con tu PIN para continuar.');
  return member;
}
export function checkAuthor(claim: unknown, member: Member) {
  if (claim != null && claim !== member.id) throw new HttpError(403, 'El perfil del formulario no coincide con la sesión. Vuelve a entrar con tu perfil.', { sesion_cambiada: true });
  return member.id;
}
function newPinValue(value: unknown): string {
  if (typeof value !== 'string' || !/^[0-9]{3}$/.test(value)) throw new HttpError(400, 'El nuevo PIN debe tener tres cifras.');
  return value;
}
function personName(value: unknown): string {
  const name = typeof value === 'string' ? cleanName(value) : '';
  if (!name || charLength(name) > 80) throw new HttpError(400, 'Escribe un nombre de entre 1 y 80 caracteres.');
  return name;
}
async function verifyCurrentPin(env: Env, id: string, pin: unknown, fromProfile = false) {
  if (typeof pin !== 'string' || !/^(?:[0-9]{3}|[0-9]{6})$/.test(pin)) throw new HttpError(400, 'Comprueba las cifras de tu PIN.');
  // Reserve an attempt before hashing. Concurrent requests share the same five slots.
  const row = await env.DB.prepare(`UPDATE accesos SET
    intentos = CASE WHEN fin_ventana <= unixepoch() THEN 1 ELSE intentos + 1 END,
    fin_ventana = CASE WHEN fin_ventana <= unixepoch() THEN unixepoch()+900 ELSE fin_ventana END
    WHERE perfil_id = ? AND activo = 1 AND perfil_id IN (SELECT id FROM perfiles WHERE grupo_id = ${group})
    AND (intentos < 5 OR fin_ventana <= unixepoch()) RETURNING verificador`).bind(id, env.RESTAURANT_ID).first<{ verificador: string }>();
  if (!row) {
    const active = await env.DB.prepare(`SELECT 1 FROM accesos a JOIN perfiles p ON p.id = a.perfil_id
      WHERE a.perfil_id = ? AND a.activo = 1 AND p.grupo_id = ${group}`).bind(id, env.RESTAURANT_ID).first();
    if (active) throw new HttpError(429, 'Se han hecho varios intentos. Vuelve a probar en 15 minutos.');
    throw new HttpError(401, 'Perfil o PIN incorrecto.');
  }
  const verifier = await pinVerifier(pin, row.verificador.split(':')[0]);
  if (verifier !== row.verificador) throw new HttpError(fromProfile ? 403 : 401, fromProfile ? 'El PIN actual es incorrecto.' : 'Perfil o PIN incorrecto.');
  return verifier;
}

function replacePin(env: Env, id: string, previous: string, next: string, keepSession: string | null) {
  // Both statements run in one batch. A concurrent reset or expired session cannot authorize a change.
  return [
    env.DB.prepare(`UPDATE accesos SET verificador=?, intentos=0, fin_ventana=0
      WHERE perfil_id=? AND activo=1 AND verificador=? AND (? IS NULL OR EXISTS
        (SELECT 1 FROM sesiones WHERE perfil_id=? AND huella=? AND vence>unixepoch()))`)
      .bind(next, id, previous, keepSession, id, keepSession),
    env.DB.prepare(`DELETE FROM sesiones WHERE perfil_id=? AND (? IS NULL OR huella<>?)
      AND EXISTS (SELECT 1 FROM accesos WHERE perfil_id=? AND verificador=?)`)
      .bind(id, keepSession, keepSession, id, next),
  ];
}
async function login(request: Request, env: Env, body: Record<string, unknown>) {
  const { perfil_id: id, pin, recordar } = body;
  if (typeof id !== 'string') throw new HttpError(400, 'Elige tu perfil.');
  const upgrading = typeof pin === 'string' && pin.length === 6;
  const chosen = upgrading ? newPinValue(body.pin_nuevo) : null;
  const verified = await verifyCurrentPin(env, id, pin);
  const next = chosen === null ? verified : await pinVerifier(chosen);
  const changes = upgrading ? replacePin(env, id, verified, next, null) : [
    env.DB.prepare('UPDATE accesos SET intentos=0, fin_ventana=0 WHERE perfil_id=? AND verificador=?').bind(id, verified),
  ];
  const value = hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
  const oldToken = token(request);
  const cleanup = env.DB.prepare('DELETE FROM sesiones WHERE vence <= unixepoch() OR huella = ?').bind(oldToken ? await fingerprint(oldToken) : '');
  const results = await env.DB.batch([cleanup, ...changes,
    env.DB.prepare(`INSERT INTO sesiones(huella,perfil_id,vence) SELECT ?,perfil_id,unixepoch()+? FROM accesos
      WHERE perfil_id=? AND activo=1 AND verificador=?`).bind(await fingerprint(value), recordar === true ? persistentSeconds : 86400, id, next),
  ]);
  if (!results[results.length - 1].meta.changes) throw new HttpError(401, 'El acceso ha cambiado. Vuelve a entrar.');
  return reply({ ok: true }, cookie(value, recordar === true ? persistentSeconds : undefined));
}
export async function accountRoute(request: Request, env: Env, path: string, readJson: () => Promise<Record<string, unknown>>) {
  if (path === '/api/sesion' && request.method === 'POST') return login(request, env, await readJson());
  if (path === '/api/sesion' && request.method === 'DELETE') {
    const value = token(request);
    if (value) await env.DB.prepare('DELETE FROM sesiones WHERE huella = ?').bind(await fingerprint(value)).run();
    return reply({ ok: true }, cookie('', 0));
  }
  const member = await requireMember(request, env);
  if (path === '/api/mi-perfil/pin' && request.method === 'POST') {
    const body = await readJson();
    const id = checkAuthor(body.perfil_id, member);
    const chosen = newPinValue(body.pin_nuevo);
    const previous = await verifyCurrentPin(env, id, body.pin_actual, true);
    const [updated] = await env.DB.batch(replacePin(env, id, previous, await pinVerifier(chosen), await fingerprint(token(request)!)));
    if (!updated.meta.changes) throw new HttpError(409, 'Tu acceso ha cambiado. Vuelve a abrir tu perfil.', { sesion_cambiada: true });
    return reply({ ok: true });
  }
  if (!member.administrador) throw new HttpError(403, 'Solo la persona administradora puede gestionar el grupo.');
  if (path === '/api/personas' && request.method === 'GET') {
    const { results } = await env.DB.prepare(`SELECT p.id, p.nombre_visible, COALESCE(a.activo,0) activo,
      (SELECT COUNT(*) FROM opiniones WHERE perfil_id=p.id) opiniones FROM perfiles p
      LEFT JOIN accesos a ON a.perfil_id=p.id WHERE p.anonimo=0 AND p.grupo_id=${group}
      ORDER BY p.nombre_visible COLLATE NOCASE`).bind(env.RESTAURANT_ID).all();
    return reply({ personas: results });
  }
  if (path === '/api/personas' && request.method === 'POST') {
    const body = await readJson();
    const nombre = personName(body.nombre);
    const id = crypto.randomUUID(), pin = newPin();
    // A single conditional insert and its dependent insert run in the same transaction.
    const [added] = await env.DB.batch([
      env.DB.prepare(`INSERT INTO perfiles(id,grupo_id,nombre_visible) SELECT ?,grupo_id,? FROM perfiles p WHERE p.id=?
        AND NOT EXISTS (SELECT 1 FROM perfiles q WHERE q.grupo_id=p.grupo_id AND q.anonimo=0 AND q.nombre_visible=? COLLATE NOCASE)`).bind(id,nombre,member.id,nombre),
      env.DB.prepare('INSERT INTO accesos(perfil_id,verificador) SELECT id,? FROM perfiles WHERE id=?').bind(await pinVerifier(pin),id),
    ]);
    if (!added.meta.changes) throw new HttpError(409, 'Ya hay una persona con ese nombre.');
    return reply({ id, pin });
  }
  const match = path.match(/^\/api\/personas\/([\w-]+)(?:\/(pin|desactivar|archivar|restaurar|nombre))?$/);
  if (!match || (match[2] ? request.method !== 'POST' : request.method !== 'DELETE')) {
    throw new HttpError(404, 'No encontramos esa acción.');
  }
  const [, id, action = 'eliminar'] = match;
  if (id === member.id && ['desactivar', 'archivar', 'eliminar'].includes(action)) {
    throw new HttpError(400, 'Tu perfil administra el grupo y debe seguir activo.');
  }
  const scope = `id=? AND anonimo=0 AND grupo_id=${group}`;
  const target = await env.DB.prepare(`SELECT id FROM perfiles WHERE ${scope}`).bind(id, env.RESTAURANT_ID).first();
  if (!target) throw new HttpError(404, 'No encontramos esa persona.');
  if (action === 'eliminar') {
    const { nombre_confirmado } = await readJson();
    if (typeof nombre_confirmado !== 'string') throw new HttpError(400, 'Confirma el nombre de la persona que quieres eliminar.');
    const removed = await env.DB.prepare(`DELETE FROM perfiles WHERE ${scope} AND nombre_visible=? RETURNING id`)
      .bind(id, env.RESTAURANT_ID, nombre_confirmado).first();
    if (!removed) throw new HttpError(409, 'Ha cambiado la persona seleccionada. Vuelve a revisar su nombre.');
    return reply({ ok: true });
  }
  if (action === 'nombre') {
    const name = personName((await readJson()).nombre);
    const updated = await env.DB.prepare(`UPDATE perfiles AS p SET nombre_visible=? WHERE ${scope}
      AND NOT EXISTS (SELECT 1 FROM perfiles q WHERE q.id<>p.id AND q.grupo_id=p.grupo_id
        AND q.anonimo=0 AND q.nombre_visible=? COLLATE NOCASE) RETURNING id`)
      .bind(name, id, env.RESTAURANT_ID, name).first();
    if (!updated) throw new HttpError(409, 'Revisa si ya hay otra persona con ese nombre o si se ha eliminado el perfil.');
    return reply({ ok: true });
  }
  if (action === 'archivar' || action === 'desactivar') {
    await env.DB.batch([
      env.DB.prepare('UPDATE accesos SET activo=0 WHERE perfil_id=?').bind(id),
      env.DB.prepare('DELETE FROM sesiones WHERE perfil_id=?').bind(id),
    ]);
    return reply({ ok: true });
  }
  const pin = newPin();
  const verifier = await pinVerifier(pin);
  const [changed] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO accesos(perfil_id,verificador) SELECT id,? FROM perfiles WHERE ${scope}
      ON CONFLICT(perfil_id) DO UPDATE SET verificador=excluded.verificador, activo=1, intentos=0, fin_ventana=0
      WHERE ?='pin' OR accesos.activo=0`).bind(verifier, id, env.RESTAURANT_ID, action),
    env.DB.prepare(`DELETE FROM sesiones WHERE perfil_id=? AND EXISTS
      (SELECT 1 FROM accesos WHERE perfil_id=? AND verificador=?)`).bind(id, id, verifier),
  ]);
  if (!changed.meta.changes) throw new HttpError(409, 'El estado del perfil ha cambiado. Revisa la lista de personas.');
  return reply({ pin });
}
