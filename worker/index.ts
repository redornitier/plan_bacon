import { catalogoTitulos, ganados, firmas, misTitulos, elegirFirma } from './titulos';
import { deliverPending, pushRoute } from './push';
import { charLength, cleanName, filterAndSort, MAX_PHOTO_BYTES, normalizeName, sortOpinions } from '../shared/domain';
import type { Config, Dish, FrontReview, Opinion, Profile, ProfileLikes, PublicProfile, Restaurant, RestaurantSummary } from '../shared/domain';
import { serviceDate } from '../shared/menu';
import type { Env } from './env';
import { HttpError } from './errors';
import { accountRoute, checkAuthor, currentMember, requireMember } from './accounts';
import { avatarUrlColumn, portraitUrlColumn, readAvatar, saveAvatar } from './avatars';
import { processPhoto } from './photos';
import { readMenu, writeMenu } from './menu';
import { groupScope, pringueActivo } from './group';
import { adminRoute } from './admin';
import { baconLabRoute } from './baconLab';
import { notificationRoute } from './notifications';
import { leerPringue, pedirRevision, titulosPublicos } from './pringue';
import { replyCountColumn, reviewThreadRoute, voteColumns } from './reviewThread';
import type { ReviewInteraction } from '../shared/reviewThread';

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: {
  'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
} });

const summary = `SELECT d.id,d.restaurante_id,d.nombre,d.nombre_normalizado,d.creado_por,d.creado_en,d.archivado,
  r.nombre restaurante_nombre, r.archivado restaurante_archivado,
  (SELECT m.fecha FROM menu_platos m WHERE m.plato_id=d.id AND m.fecha=? LIMIT 1) menu_fecha,
  (SELECT AVG(o.valoracion) FROM opiniones o WHERE o.plato_id = d.id) media,
  (SELECT COUNT(*) FROM opiniones o WHERE o.plato_id = d.id) total,
  latest.foto_clave, latest.creada_en ultima_publicacion, latest.id ultima_opinion_id
  FROM platos d JOIN restaurantes r ON r.id = d.restaurante_id
  LEFT JOIN opiniones latest ON latest.id = (SELECT o.id FROM opiniones o
    WHERE o.plato_id = d.id ORDER BY o.creada_en DESC, o.id DESC LIMIT 1)`;

async function catalogDishes(env: Env, url: URL, scope: string, id: string, defaultSort: string) {
  const { results } = await env.DB.prepare(`SELECT dish.*,
    (SELECT json_group_array(a.nombre) FROM platos_alias a
      WHERE a.restaurante_id=dish.restaurante_id AND a.plato_id=dish.id) AS alias_json
    FROM (${summary} WHERE ${scope}) dish`).bind(serviceDate(), id).all<Dish & { alias_json: string }>();
  const dishes = results.map(({ alias_json, ...dish }) => ({ ...dish, aliases: JSON.parse(alias_json) as string[] }));
  return filterAndSort(dishes, url.searchParams.get('q') ?? '', url.searchParams.get('sort') ?? defaultSort);
}

async function getRestaurant(env: Env, id: string) {
  const restaurant = await env.DB.prepare(`SELECT id, nombre, archivado FROM restaurantes WHERE id = ? AND grupo_id = ${groupScope}`)
    .bind(id, env.RESTAURANT_ID).first<Restaurant>();
  if (!restaurant) throw new HttpError(404, 'No encontramos este restaurante. Vuelve a la lista.');
  return restaurant;
}
async function getDish(env: Env, id: string) {
  const dish = await env.DB.prepare(`${summary} WHERE d.id = ? AND r.grupo_id = ${groupScope}`).bind(serviceDate(), id, env.RESTAURANT_ID).first<Dish>();
  if (!dish) throw new HttpError(404, 'No encontramos este plato. Vuelve a la lista.');
  return dish;
}

async function publicProfile(env: Env, id: string, viewerId: string | null): Promise<PublicProfile> {
  // Historical reviews can keep an author signature after its account is removed.
  // Only real accounts have a social page, including deactivated accounts.
  const row = await env.DB.prepare(`SELECT p.id, p.nombre_visible, ${avatarUrlColumn}, ${portraitUrlColumn},
    EXISTS (SELECT 1 FROM me_gusta_perfil m WHERE m.destinatario_id=p.id AND m.autor_id=?) AS me_gusta
    FROM perfiles p JOIN accesos a ON a.perfil_id=p.id LEFT JOIN fotos_perfil f ON f.perfil_id=p.id
    LEFT JOIN fotos_perfil_grandes g ON g.version=f.version
    WHERE p.id=? AND p.grupo_id=${groupScope}`)
    .bind(viewerId, id, env.RESTAURANT_ID).first<Profile & { foto_url: string | null; me_gusta: number }>();
  if (!row) throw new HttpError(404, 'No encontramos ese perfil.');
  const { me_gusta, foto_url, ...perfil } = row;
  return { perfil: foto_url ? { ...perfil, foto_url } : perfil, me_gusta: Boolean(me_gusta) };
}
/** Limit the actual stream too, including when Content-Length is absent or false. */
async function boundedBody(request: Request, max: number, tooLarge = 'El archivo es demasiado grande. El máximo es 10 MB.') {
  if (Number(request.headers.get('content-length')) > max) throw new HttpError(413, tooLarge);
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) { await reader.cancel(); throw new HttpError(413, tooLarge); }
      chunks.push(value);
    }
  }
  return new Response(new Blob(chunks.map(chunk => new Uint8Array(chunk))), { headers: request.headers });
}

async function readAccountJson(request: Request, maxBytes = 4096) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') throw new HttpError(415, 'Se esperaba JSON.');
  const small = await boundedBody(request, maxBytes, 'Los datos enviados son demasiado extensos.');
  const data = await small.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new HttpError(400, 'Datos no válidos.');
  return data as Record<string, unknown>;
}

async function readPhotoForm(request: Request) {
  const body = await boundedBody(request, MAX_PHOTO_BYTES + 64 * 1024);
  try { return await body.formData(); }
  catch { throw new HttpError(400, 'No se pudo leer el formulario.'); }
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!['GET', 'HEAD'].includes(request.method)) {
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) throw new HttpError(403, 'Abre Plan Bacon para guardar cambios.');
  }
  if (path === '/api/sesion' || path === '/api/mi-perfil/pin' || path === '/api/personas' || path.startsWith('/api/personas/')) {
    return accountRoute(request, env, path, () => readAccountJson(request));
  }
  if (path.startsWith('/api/admin/')) return adminRoute(request, env, path, () => readAccountJson(request));
  if (path === '/api/bacon-lab' || path.startsWith('/api/bacon-lab/')) {
    return baconLabRoute(request, env, path, () => readAccountJson(request, 512 * 1024));
  }
  if (path === '/api/titulos' && request.method === 'GET') {
    return json({ catalogo: await catalogoTitulos(env.DB) });
  }
  if (path === '/api/mi-perfil/titulos' || path === '/api/mi-perfil/titulos/visto') {
    const owner = await requireMember(request, env);
    if (path.endsWith('/titulos') && request.method === 'GET') {
      checkAuthor(url.searchParams.get('perfil'), owner);
      const [collection, activo] = await Promise.all([misTitulos(env.DB, owner.id), pringueActivo(env)]);
      return json({ ...collection, pringue_activo: activo,
        firma: collection.firma === 'pringue' && !activo ? 'nombre' : collection.firma });
    }
    if (request.method === 'PUT') {
      const body = await readAccountJson(request);
      checkAuthor(body.perfil_id, owner);
      if (path.endsWith('/visto')) {
        if (typeof body.id !== 'number' || !Number.isSafeInteger(body.id)) throw new HttpError(400, 'Título no válido.');
        await env.DB.prepare('UPDATE titulos_ganados SET visto=1 WHERE perfil_id=? AND id=?').bind(owner.id,body.id).run();
        return json({ok:true});
      }
      if (body.firma === 'pringue' && !await pringueActivo(env)) throw new HttpError(409, 'Elige un título disponible.');
      return json({firma:await elegirFirma(env.DB,owner.id,body.firma)});
    }
    throw new HttpError(405, 'Método no permitido.');
  }
  if (path === '/api/mi-perfil/pringue' && request.method === 'GET') {
    const owner = await requireMember(request, env);
    checkAuthor(url.searchParams.get('perfil'), owner);
    if (!await pringueActivo(env)) throw new HttpError(404, 'Esta función está desactivada.');
    return json(await leerPringue(env.DB, owner.id));
  }
  const appeal = path.match(/^\/api\/mi-perfil\/pringue\/(\d+)\/revision$/);
  if (appeal && request.method === 'POST') {
    const owner = await requireMember(request, env);
    const body = await readAccountJson(request);
    checkAuthor(body.perfil_id, owner);
    if (!await pringueActivo(env)) throw new HttpError(404, 'Esta función está desactivada.');
    await pedirRevision(env.DB, owner.id, Number(appeal[1]), body.version);
    return json({ ok: true });
  }
  const pushPath = '/api/mi-perfil/notificaciones/push';
  if (path === pushPath || path.startsWith(pushPath + '/')) return pushRoute(request, env, path.slice(pushPath.length), () => readAccountJson(request));
  if (path === '/api/mi-perfil/notificaciones' || path.startsWith('/api/mi-perfil/notificaciones/')) {
    return notificationRoute(request, env, url, () => readAccountJson(request));
  }
  if (path === '/api/mi-perfil/me-gusta' && request.method === 'GET') {
    const owner = await requireMember(request, env);
    const { results: personas } = await env.DB.prepare(`SELECT p.id, p.nombre_visible
      FROM me_gusta_perfil m JOIN perfiles p ON p.id=m.autor_id
      WHERE m.destinatario_id=? AND p.grupo_id=${groupScope}
      ORDER BY p.nombre_visible COLLATE NOCASE, p.id`)
      .bind(owner.id, env.RESTAURANT_ID).all<Pick<Profile, 'id' | 'nombre_visible'>>();
    return json({ perfil_id: owner.id, personas } satisfies ProfileLikes);
  }
  const profileRoute = path.match(/^\/api\/perfiles\/([\w-]+)(\/me-gusta)?$/);
  if (profileRoute && !profileRoute[2] && request.method === 'GET') {
    const viewer = await currentMember(request, env);
    const profile = await publicProfile(env, profileRoute[1], viewer?.id ?? null);
    const id = profile.perfil.id;
    const [titles, selected, collection] = await Promise.all([titulosPublicos(env,[id]), firmas(env.DB,[id]), ganados(env.DB,id)]);
    return json({ ...profile, nivel_pringue: titles.get(id), firma: selected.get(id), titulos: collection });
  }
  if (profileRoute?.[2] && (request.method === 'PUT' || request.method === 'DELETE')) {
    const viewer = await requireMember(request, env);
    const body = await readAccountJson(request);
    if (typeof body.perfil_id !== 'string') throw new HttpError(400, 'Falta el perfil de la sesión.');
    const actor = checkAuthor(body.perfil_id, viewer);
    const recipient = profileRoute[1];
    if (recipient === actor) throw new HttpError(400, 'Elige el perfil de otra persona.');
    await publicProfile(env, recipient, actor);
    const liked = request.method === 'PUT';
    const statement = liked
      ? 'INSERT INTO me_gusta_perfil(destinatario_id,autor_id) VALUES (?,?) ON CONFLICT(destinatario_id,autor_id) DO NOTHING'
      : 'DELETE FROM me_gusta_perfil WHERE destinatario_id=? AND autor_id=?';
    await env.DB.prepare(statement).bind(recipient, actor).run();
    return json({ me_gusta: liked });
  }
  if (path === '/api/mi-perfil/foto' && (request.method === 'PUT' || request.method === 'DELETE')) {
    const member = await requireMember(request, env);
    if (request.method === 'DELETE') {
      const body = await readAccountJson(request);
      const id = checkAuthor(body.perfil_id, member);
      await env.DB.prepare('DELETE FROM fotos_perfil WHERE perfil_id = ?').bind(id).run();
      return json({ avatar_url: null });
    }
    const form = await readPhotoForm(request);
    const id = checkAuthor(form.get('perfil_id'), member);
    const file = form.get('foto');
    if (!(file instanceof File)) throw new HttpError(400, 'Elige una foto para tu perfil.');
    return json({ avatar_url: await saveAvatar(env, id, file) });
  }
  if (path === '/api/config' && request.method === 'GET') {
    const { results: perfiles } = await env.DB.prepare(`SELECT p.id, p.nombre_visible FROM perfiles p
      JOIN accesos a ON a.perfil_id=p.id AND a.activo=1 WHERE p.grupo_id = ${groupScope} ORDER BY p.rowid`).bind(env.RESTAURANT_ID).all<Profile>();
    const { results: restaurantes } = await env.DB.prepare(`SELECT id, nombre FROM restaurantes WHERE archivado=0 AND grupo_id = ${groupScope}`)
      .bind(env.RESTAURANT_ID).all<Restaurant>();
    restaurantes.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    const restaurante = restaurantes.find(r => r.id === env.RESTAURANT_ID) ?? null;
    const [sesion, pringue_activo] = await Promise.all([currentMember(request, env), pringueActivo(env)]);
    return json({ restaurante, restaurantes, perfiles, sesion, pringue_activo } satisfies Config);
  }
  if (path === '/api/catalogo' && request.method === 'GET') {
    const [platos, latest] = await Promise.all([
      catalogDishes(env, url, `d.archivado=0 AND r.archivado=0 AND r.grupo_id = ${groupScope}`, env.RESTAURANT_ID, 'recent'),
      env.DB.prepare(`SELECT o.id, o.plato_id, d.nombre plato_nombre, r.nombre restaurante_nombre,
        p.nombre_visible, o.perfil_id, EXISTS (SELECT 1 FROM accesos a WHERE a.perfil_id=p.id) AS tiene_cuenta, o.foto_clave, o.valoracion, o.comentario
        FROM opiniones o JOIN platos d ON d.id=o.plato_id JOIN restaurantes r ON r.id=d.restaurante_id
        JOIN perfiles p ON p.id=o.perfil_id
        WHERE d.archivado=0 AND r.archivado=0 AND r.grupo_id=${groupScope}
        ORDER BY o.creada_en DESC, o.id DESC LIMIT 3`).bind(env.RESTAURANT_ID).all<FrontReview & {perfil_id:string; tiene_cuenta:number}>(),
    ]);
    const authors = latest.results.filter(o => o.tiene_cuenta).map(o => o.perfil_id);
    const [selected, ranks] = await Promise.all([firmas(env.DB,authors), titulosPublicos(env,authors)]);
    return json({ platos, ultimas_opiniones: latest.results.map(({perfil_id,tiene_cuenta,...o}) => ({
      ...o, titulo: selected.has(perfil_id) ? selected.get(perfil_id)?.titulo : ranks.get(perfil_id)?.titulo,
    })) });
  }
  if (path === '/api/restaurantes' && request.method === 'GET') {
    const { results } = await env.DB.prepare(`SELECT r.id, r.nombre,
      (SELECT COUNT(*) FROM platos d WHERE d.restaurante_id = r.id AND d.archivado=0) total_platos,
      (SELECT o.foto_clave FROM opiniones o JOIN platos d ON d.id = o.plato_id
        WHERE d.restaurante_id = r.id AND d.archivado=0 ORDER BY o.creada_en DESC, o.id DESC LIMIT 1) foto_clave
      FROM restaurantes r WHERE r.archivado=0 AND r.grupo_id = ${groupScope}`).bind(env.RESTAURANT_ID).all<RestaurantSummary>();
    results.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    return json({ restaurantes: results });
  }
  const restaurantMatch = path.match(/^\/api\/restaurantes\/([\w-]+)$/);
  if (restaurantMatch && request.method === 'GET') return json({ restaurante: await getRestaurant(env, restaurantMatch[1]) });
  const menuMatch = path.match(/^\/api\/restaurantes\/([\w-]+)\/menu$/);
  if (menuMatch && ['GET', 'PUT', 'DELETE'].includes(request.method)) {
    const restaurant = await getRestaurant(env, menuMatch[1]);
    if (restaurant.archivado) throw new HttpError(409, 'Este restaurante está archivado.');
    if (request.method === 'GET') return json(await readMenu(env.DB, restaurant.id));
    const member = await requireMember(request, env);
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') throw new HttpError(415, 'Se esperaba JSON.');
    const body = await (await boundedBody(request, 64 * 1024, 'El menú es demasiado largo. Revisa los nombres de los platos.')).json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Datos de menú no válidos.');
    const input = body as Record<string, unknown>;
    const action = request.method === 'DELETE' ? 'withdraw' : 'publish';
    return json(await writeMenu(env.DB, restaurant.id, checkAuthor(input.perfil_id, member), input, action));
  }
  const catalogMatch = path.match(/^\/api\/restaurantes\/([\w-]+)\/platos$/);
  const catalogPath = path === '/api/platos' || !!catalogMatch;
  const restaurantId = catalogMatch?.[1] ?? env.RESTAURANT_ID;
  if (catalogPath && request.method === 'GET') {
    await getRestaurant(env, restaurantId);
    const scope = url.searchParams.get('historial') === '1'
      ? 'd.restaurante_id = ?'
      : 'd.restaurante_id = ? AND d.archivado=0 AND r.archivado=0';
    return json({ platos: await catalogDishes(env, url, scope, restaurantId, 'name') });
  }
  if (catalogPath && request.method === 'POST') {
    if ((await getRestaurant(env, restaurantId)).archivado) throw new HttpError(409, 'Este restaurante está archivado.');
    const member = await requireMember(request, env);
    let body: { nombre?: unknown; perfil_id?: unknown };
    try { body = await (await boundedBody(request, 4096)).json(); }
    catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(400, 'Datos de plato no válidos.'); }
    if (!body || typeof body.nombre !== 'string') throw new HttpError(400, 'Escribe el nombre del plato.');
    const nombre = cleanName(body.nombre);
    if (charLength(nombre) < 1 || charLength(nombre) > 80) throw new HttpError(400, 'El nombre debe tener entre 1 y 80 caracteres.');
    const profile = checkAuthor(body.perfil_id, member);
    const normalized = normalizeName(nombre);
    const id = crypto.randomUUID();
    try {
      await env.DB.prepare('INSERT INTO platos(id, restaurante_id, nombre, nombre_normalizado, creado_por) VALUES (?, ?, ?, ?, ?)')
        .bind(id, restaurantId, nombre, normalized, profile).run();
    } catch (e) {
      const existing = await env.DB.prepare(`SELECT id, nombre FROM platos WHERE restaurante_id=? AND nombre_normalizado=?
        UNION ALL SELECT d.id, d.nombre FROM platos_alias a JOIN platos d ON d.id=a.plato_id
          WHERE a.restaurante_id=? AND a.nombre_normalizado=? LIMIT 1`).bind(restaurantId, normalized, restaurantId, normalized).first();
      if (existing) throw new HttpError(409, 'Este plato ya está en nuestra mesa.', { plato: existing });
      throw e;
    }
    return json({ plato: await getDish(env, id) }, 201);
  }
  const detailMatch = path.match(/^\/api\/platos\/([\w-]+)$/);
  if (detailMatch && request.method === 'GET') {
    const [plato, viewer] = await Promise.all([getDish(env, detailMatch[1]), currentMember(request, env)]);
    const { results } = await env.DB.prepare(`SELECT o.id, o.plato_id, o.perfil_id, o.foto_clave, o.valoracion, o.comentario, o.creada_en, o.actualizada_en, p.nombre_visible, ${avatarUrlColumn},
      ${voteColumns}, ${replyCountColumn}, EXISTS (SELECT 1 FROM accesos a WHERE a.perfil_id=p.id) AS tiene_cuenta FROM opiniones o
      JOIN perfiles p ON p.id = o.perfil_id LEFT JOIN fotos_perfil f ON f.perfil_id = p.id
      WHERE o.plato_id = ? ORDER BY o.creada_en DESC, o.id DESC`)
      .bind(viewer?.id ?? null, plato.id).all<Opinion & ReviewInteraction & { tiene_cuenta: number }>();
    const ids = results.filter(o => o.tiene_cuenta).map(o => o.perfil_id);
    const [titles,selected] = await Promise.all([titulosPublicos(env, ids), firmas(env.DB, ids)]);
    const opiniones = results.map(({ tiene_cuenta, positivos, negativos, mi_voto, total_respuestas, ...opinion }) => ({
      ...opinion, interaccion: { positivos, negativos, mi_voto, total_respuestas },
      ...(tiene_cuenta ? { nivel_pringue: titles.get(opinion.perfil_id), firma: selected.get(opinion.perfil_id) } : { perfil_disponible: false }),
    }));
    return json({ restaurante: await getRestaurant(env, plato.restaurante_id), plato, opiniones: sortOpinions(opiniones, url.searchParams.get('sort') ?? 'date') });
  }
  const threadMatch = path.match(/^\/api\/platos\/([\w-]+)\/opiniones\/([1-9]\d*)\/(respuestas|voto)$/);
  if (threadMatch) return json(await reviewThreadRoute(request, env, threadMatch[1], threadMatch[2], threadMatch[3],
    () => readAccountJson(request, 8192)));
  const reviewMatch = path.match(/^\/api\/platos\/([\w-]+)\/opiniones(?:\/([1-9]\d*))?$/);
  if (reviewMatch && ((request.method === 'POST' && !reviewMatch[2]) || (request.method === 'PUT' && reviewMatch[2]))) {
    const dish = await getDish(env, reviewMatch[1]);
    if (dish.archivado || dish.restaurante_archivado) throw new HttpError(409, 'Este plato está archivado. Puedes consultar sus valoraciones.');
    const member = await requireMember(request, env);
    const form = await readPhotoForm(request);
    const profile = checkAuthor(form.get('perfil_id'), member);
    const rating = form.get('valoracion');
    if (typeof rating !== 'string' || !/^\d{1,3}$/.test(rating) || +rating < 1 || +rating > 100)
      throw new HttpError(400, 'Elige una puntuación entera entre 1 y 100.');
    const opinionId = reviewMatch[2];
    const previous = opinionId ? await env.DB.prepare('SELECT * FROM opiniones WHERE id = ? AND plato_id = ? AND perfil_id = ?')
      .bind(opinionId, dish.id, profile).first<Opinion>() : null;
    if (opinionId && !previous) throw new HttpError(404, 'Esta valoración no pertenece al perfil activo o no existe.');
    const token = form.get('solicitud_id');
    if (!opinionId) {
      if (typeof token !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token))
        throw new HttpError(400, 'Vuelve a abrir el formulario para añadir una valoración.');
      const existing = await env.DB.prepare('SELECT * FROM opiniones WHERE solicitud_id = ?').bind(token).first<Opinion>();
      if (existing) {
        if (existing.plato_id !== dish.id || existing.perfil_id !== profile) throw new HttpError(409, 'Esta solicitud ya corresponde a otra valoración.');
        return json({ opinion: existing });
      }
    }
    const rawComment = form.get('comentario');
    if (typeof rawComment !== 'string') throw new HttpError(400, 'Escribe un comentario.');
    const comment = rawComment.trim();
    if (!comment) throw new HttpError(400, 'Escribe un comentario.');
    if (charLength(rawComment) > 500) throw new HttpError(400, 'El comentario admite hasta 500 caracteres.');
    const file = form.get('foto');
    if (file !== null && !(file instanceof File)) throw new HttpError(400, 'Añade una foto válida de tu ración.');
    if (!file && !previous) throw new HttpError(400, 'Añade una foto de tu ración.');
    const newKey = file instanceof File ? await processPhoto(file, env) : null;
    // No R2 deletes here, even on errors: a D1 write might have committed before
    // a transport failure. Offline GC removes aged, unreferenced objects safely.
    try {
      let saved;
      if (previous) {
        saved = await env.DB.prepare(`UPDATE opiniones SET foto_clave = COALESCE(?, foto_clave),
          valoracion = ?, comentario = ?, actualizada_en = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          WHERE id = ? AND plato_id = ? AND perfil_id = ? RETURNING *`)
          .bind(newKey, +rating, comment, previous.id, dish.id, profile).first();
        if (!saved) throw new HttpError(409, 'La valoración ya no está disponible en este plato.');
      } else {
        saved = await env.DB.prepare(`INSERT INTO opiniones(plato_id, perfil_id, foto_clave, valoracion, comentario, solicitud_id)
          VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(solicitud_id) DO NOTHING RETURNING *`)
          .bind(dish.id, profile, newKey!, +rating, comment, token).first<Opinion>();
        if (!saved) {
          saved = await env.DB.prepare('SELECT * FROM opiniones WHERE solicitud_id = ? AND plato_id = ? AND perfil_id = ?')
            .bind(token, dish.id, profile).first<Opinion>();
          if (!saved) throw new HttpError(409, 'Esta solicitud ya corresponde a otra valoración.');
        }
      }
      return json({ opinion: saved });
    } catch (error) {
      if (error instanceof HttpError || String(error).includes('catalogo_archivado')) throw error;
      console.error('opinion_save_failed', String(error));
      throw new HttpError(503, 'No se pudo confirmar el envío de tu valoración. Conservas la nota y el comentario. Reintenta el envío.');
    }
  }
  const avatar = path.match(/^\/media\/perfiles\/([0-9a-f-]{36})(\/grande)?\.jpg$/);
  if (avatar && ['GET', 'HEAD'].includes(request.method)) return readAvatar(request, env, avatar[1], !!avatar[2]);
  const media = path.match(/^\/media\/([0-9a-f-]{36})\/(full|thumb)\.jpg$/);
  if (media && ['GET', 'HEAD'].includes(request.method)) {
    const linked = await env.DB.prepare(`SELECT 1 FROM opiniones o JOIN platos d ON d.id=o.plato_id
      JOIN restaurantes r ON r.id=d.restaurante_id WHERE o.foto_clave=? AND r.grupo_id=${groupScope} LIMIT 1`)
      .bind(media[1], env.RESTAURANT_ID).first();
    if (!linked) throw new HttpError(404, 'No encontramos la foto.');
    const object = await env.PHOTOS.get(`${media[1]}/${media[2]}.jpg`);
    if (!object) throw new HttpError(404, 'No encontramos la foto.');
    const headers = new Headers({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable',
      'ETag': object.httpEtag, 'X-Content-Type-Options': 'nosniff' });
    if (request.headers.get('if-none-match') === object.httpEtag) return new Response(null, { status: 304, headers });
    return new Response(request.method === 'HEAD' ? null : object.body, { headers });
  }
  if (path.startsWith('/api/') || path.startsWith('/media/')) throw new HttpError(404, 'No encontramos esta página.');
  return env.ASSETS.fetch(request);
}

export default {
  async scheduled(_event, env) { await deliverPending(env); },
  async fetch(request: Request, env: Env): Promise<Response> {
    try { return await route(request, env); }
    catch (error) {
      if (error instanceof HttpError) return json({ error: error.message, ...error.extra }, error.status);
      if (String(error).includes('catalogo_archivado')) return json({ error: 'El plato o el restaurante está archivado. Revisa el catálogo antes de guardar.' }, 409);
      console.error('request_failed', String(error));
      return json({ error: 'No se pudo completar la operación. Vuelve a intentarlo.' }, 503);
    }
  },
} satisfies ExportedHandler<Env>;
