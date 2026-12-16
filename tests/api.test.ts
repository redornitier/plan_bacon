import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { Miniflare, Log, LogLevel } from 'miniflare';
import sharp from 'sharp';
import { addProfileSql, addRestaurantSql, renameDishSql } from '../scripts/maintenance-sql';
import { newPin, pinVerifier } from '../shared/pin';
import { normalizeName, MAX_PHOTO_BYTES } from '../shared/domain';
import type { CuentaPringue } from '../shared/pringue';
import type { ReviewInteraction, ReviewReply, ReviewThreadData, SavedReply } from '../shared/reviewThread';
import { leerPringue, progreso } from '../worker/pringue';

let mf: Miniflare;
let db: Awaited<ReturnType<Miniflare['getD1Database']>>;
let jpeg: Buffer;
let png: Buffer;
let webp: Buffer;
let dish: string;
const cookies = new Map<string,string>();
const pins = new Map<string,string>();
async function request(path: string, init?: RequestInit, actor: string | null = init?.method && init.method !== 'GET' ? 'alexandre' : null) {
  // Serialize native Node FormData before crossing Miniflare's Fetch classes.
  const input = new Request(`http://localhost${path}`, init);
  if (actor && cookies.has(actor)) input.headers.set('Cookie', cookies.get(actor)!);
  return mf.dispatchFetch(input.url, { method: input.method, headers: Object.fromEntries(input.headers),
    body: input.body ? await input.arrayBuffer() : undefined });
}
function jsonPost(body: unknown): RequestInit {
  return {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)};
}
function signIn(id: string, pin: string, recordar = false) {
  return request('/api/sesion',jsonPost({perfil_id:id,pin,recordar}),null);
}
async function create(name: string, profile = 'alexandre') {
  return request('/api/platos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nombre: name, perfil_id: profile }) }, profile);
}
async function detail(id = dish): Promise<any> { return (await request(`/api/platos/${id}`)).json(); }
function form(profile: string, rating: string | null, bytes?: Buffer, type = 'image/jpeg', comment = 'Buen sabor.') {
  const data = new FormData(); data.set('perfil_id', profile); data.set('solicitud_id', crypto.randomUUID());
  if (rating !== null) data.set('valoracion', rating);
  data.set('comentario', comment);
  if (bytes) data.set('foto', new File([new Uint8Array(bytes)], 'photo', { type }));
  return data;
}
async function save(profile: string, rating: string | null, bytes?: Buffer, fault?: string, type = 'image/jpeg', comment?: string, id = dish) {
  const own = (await detail(id)).opiniones.find((o: any) => o.perfil_id === profile);
  return request(`/api/platos/${id}/opiniones${own ? `/${own.id}` : ''}`, { method: own ? 'PUT' : 'POST', body: form(profile, rating, bytes, type, comment), headers: fault ? { 'x-test-fault': fault } : {} }, profile);
}
async function photo(key: string, thumb = false) {
  const response = await request(`/media/${key}/${thumb ? 'thumb' : 'full'}.jpg`);
  assert.equal(response.status, 200);
  return Buffer.from(await response.arrayBuffer());
}

before(async () => {
  const bundle = await build({ entryPoints: ['tests/test-worker.ts'], bundle: true, write: false, format: 'esm', platform: 'browser', target: 'es2022' });
  mf = new Miniflare({ modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-07-30',
    d1Databases: ['DB'], r2Buckets: ['PHOTOS'], images: { binding: 'IMAGES' }, bindings: { RESTAURANT_ID: 'el-volante' }, log: new Log(LogLevel.ERROR) });
  db = await mf.getD1Database('DB');
  // Use prepared multi-statement exec through the same SQLite engine as D1.
  const migrations = (await readdir('migrations')).filter(f => f.endsWith('.sql')).sort();
  const seed = await readFile('scripts/seed.sql', 'utf8');
  for (const file of migrations) await db.exec((await readFile(`migrations/${file}`, 'utf8')).replace(/--[^\n]*/g, '').replaceAll('\n', ' '));
  await db.exec(seed.replace(/--[^\n]*/g, '').replaceAll('\n', ' '));
  for (const id of ['alexandre','manoel','jorge','gabriel']) {
    const pin = newPin();
    pins.set(id,pin);
    await db.prepare('INSERT INTO accesos(perfil_id,verificador,administrador) VALUES (?,?,?)').bind(id,await pinVerifier(pin),Number(id==='alexandre')).run();
    const login = await signIn(id,pin,true);
    assert.equal(login.status,200);
    cookies.set(id,login.headers.get('set-cookie')!.split(';')[0]);
  }
  // The legacy scoring scenarios below exercise the explicitly enabled feature.
  const baseline = await (await request('/api/config')).json() as {pringue_activo:boolean};
  assert.equal(baseline.pringue_activo,false);
  await db.prepare("INSERT INTO ajustes_grupo(grupo_id,pringue_activo) VALUES('plan-bacon',1)").run();
  jpeg = await sharp({ create: { width: 1800, height: 1200, channels: 3, background: '#bb7744' } }).withExif({ IFD0: { Artist: 'PRIVATE METADATA', ImageDescription: 'GPS should not survive' } }).jpeg().toBuffer();
  png = await sharp({ create: { width: 600, height: 900, channels: 4, background: '#668844' } }).png().toBuffer();
  webp = await sharp(png).resize({ height: 210 }).webp().toBuffer();
});
after(async () => { await mf?.dispose(); });

test('CA-01 / CA-06: seed, empty catalog and unrated dish', async () => {
  const config: any = await (await request('/api/config')).json();
  assert.deepEqual(config.perfiles.map((p: any) => p.nombre_visible), ['Alexandre', 'Manoel', 'Jorge', 'Gabriel']);
  assert.equal(config.restaurante.nombre, 'Restaurante El Volante');
  assert.deepEqual(config.restaurantes, [config.restaurante]);
  assert.deepEqual(await (await request('/api/restaurantes')).json(), { restaurantes: [{ ...config.restaurante, total_platos: 0, foto_clave: null }] });
  assert.deepEqual(await (await request('/api/platos')).json(), { platos: [] });
  const response = await create('Croquetas de jamón'); assert.equal(response.status, 201);
  dish = (await response.json() as any).plato.id;
  const empty = await detail(); assert.equal(empty.plato.media, null); assert.equal(empty.plato.total, 0); assert.deepEqual(empty.opiniones, []);
});

test('First milestone / CA-04: two profiles, two photos persist and summary is 70', async () => {
  const first = await save('alexandre', '60', jpeg, undefined, 'image/jpeg', 'Buen punto.'); assert.equal(first.status, 200, await first.text());
  const second = await save('manoel', '80', png, undefined, 'image/png', '  Crujientes.  '); assert.equal(second.status, 200, await second.text());
  const reopened = await detail();
  assert.equal(reopened.plato.media, 70); assert.equal(reopened.plato.total, 2);
  assert.deepEqual(reopened.opiniones.map((o: any) => o.nombre_visible), ['Manoel', 'Alexandre']);
  assert.equal(reopened.opiniones[0].comentario, 'Crujientes.');
  assert.notEqual(reopened.opiniones[0].foto_clave, reopened.opiniones[1].foto_clave);
  assert.equal(reopened.plato.foto_clave, reopened.opiniones[0].foto_clave);
  for (const opinion of reopened.opiniones) {
    const bytes = await photo(opinion.foto_clave);
    const metadata = await sharp(bytes).metadata();
    assert.equal(metadata.format, 'jpeg'); assert.equal(metadata.exif, undefined); assert.equal(metadata.xmp, undefined); assert.equal(metadata.icc, undefined);
    const landscape = opinion.perfil_id === 'alexandre';
    assert.deepEqual([metadata.width, metadata.height], landscape ? [1600, 1067] : [600, 900]);
    const thumb = await sharp(await photo(opinion.foto_clave, true)).metadata();
    assert.deepEqual([thumb.width, thumb.height], landscape ? [400, 267] : [267, 400]);
  }
});

test('CA-05: edit retains author, photo, original publication order and thumbnail', async () => {
  const old = await detail();
  const response = await save('alexandre', '90'); assert.equal(response.status, 200);
  const updated = await detail();
  assert.equal(updated.plato.total, 2); assert.equal(updated.plato.media, 85);
  assert.equal(updated.plato.foto_clave, old.plato.foto_clave);
  assert.deepEqual(updated.opiniones.map((o: any) => [o.id, o.perfil_id, o.foto_clave, o.creada_en]), old.opiniones.map((o: any) => [o.id, o.perfil_id, o.foto_clave, o.creada_en]));
  assert.equal(updated.opiniones[1].valoracion, 90);
  assert.ok(updated.opiniones[1].actualizada_en >= old.opiniones[1].actualizada_en);
  assert.equal((await save('manoel', '80')).status, 200);
});

test('CA-02 / CA-03: same normalization, suggestions, unique race and ñ retained', async () => {
  const duplicate = await create(' CROQUETAS  DE JAMON '); assert.equal(duplicate.status, 409); assert.equal((await duplicate.json() as any).plato.id, dish);
  const search: any = await (await request('/api/platos?q=jamon')).json(); assert.equal(search.platos[0].id, dish);
  assert.equal((await (await request('/api/platos?q=CROQUETAS')).json() as any).platos.length, 1);
  const races = await Promise.all([create('Croquetas de boletus'), create(' CROQUETAS DE BÓLETUS ')]);
  assert.deepEqual(races.map(r => r.status).sort(), [201, 409]);
  const bodies: any[] = await Promise.all(races.map(r => r.json())); assert.equal(bodies[0].plato.id, bodies[1].plato.id);
  assert.equal(normalizeName('  PIÑA  con  limón '), 'piña con limon');
  assert.notEqual(normalizeName('pina'), normalizeName('piña'));
  assert.equal(normalizeName('pin\u0303a'), 'piña');
  assert.equal((await create('   ')).status, 400); assert.equal((await create('x'.repeat(81))).status, 400);
});

test('CA-08: required score/photo, ranges, real image validation, body limits and group membership', async () => {
  for (const rating of [null, '0', '101', '60.1', 'NaN', '-1', '1e2', '']) assert.equal((await save('jorge', rating, jpeg)).status, 400);
  assert.equal((await save('jorge', '75')).status, 400);
  assert.equal((await save('jorge', '75', Buffer.from('<svg/>'))).status, 400);
  assert.equal((await save('jorge', '75', jpeg, undefined, 'image/png')).status, 400);
  const corrupt = Buffer.from([0xff, 0xd8, 0xff, 0, 0, 0]);
  assert.equal((await save('jorge', '75', corrupt)).status, 422);
  assert.equal((await save('jorge', '75', Buffer.alloc(MAX_PHOTO_BYTES + 1))).status, 400);
  assert.equal((await save('jorge', '75', Buffer.alloc(MAX_PHOTO_BYTES + 70000))).status, 413);
  assert.equal((await save('jorge', '75', jpeg, undefined, 'image/jpeg', 'x'.repeat(501))).status, 400);
  await db.exec("INSERT INTO grupos VALUES ('other', 'Otro'); INSERT INTO perfiles(id,grupo_id,nombre_visible) VALUES ('other', 'other', 'Otra persona');");
  assert.equal((await save('other', '75', jpeg)).status, 401); assert.equal((await create('Otro plato', 'other')).status, 401);
  await assert.rejects(db.prepare('INSERT INTO opiniones(plato_id, perfil_id, foto_clave, valoracion) VALUES (?, ?, ?, ?)').bind(dish, 'gabriel', 'fake', 101).run());

  const webpDish = (await (await create('Prueba WebP')).json() as any).plato.id;
  assert.equal((await save('jorge', '1', webp, undefined, 'image/webp', undefined, webpDish)).status, 200);
  const smallPhoto = (await detail(webpDish)).plato.foto_clave;
  for (const thumb of [false, true]) {
    const { width, height } = await sharp(await photo(smallPhoto, thumb)).metadata();
    assert.deepEqual([width, height], [140, 210]);
  }
  assert.equal((await save('jorge', '100', undefined, undefined, 'image/jpeg', undefined, webpDish)).status, 200);
});

test('Comments are mandatory for publishing and editing, including changes to older opinions', async () => {
  const id = (await (await create('Opinión histórica')).json() as any).plato.id;
  const path = `/api/platos/${id}/opiniones`;
  const photoKey = (await detail()).opiniones[0].foto_clave;
  const token = crypto.randomUUID();
  await db.prepare('INSERT INTO opiniones(plato_id,perfil_id,foto_clave,valoracion,solicitud_id) VALUES(?,?,?,?,?)')
    .bind(id, 'alexandre', photoKey, 70, token).run();
  const legacy = await detail(id);
  const original = legacy.opiniones[0];
  assert.equal(original.comentario, null);

  // A response lost before this rule took effect can still be recovered by its request ID.
  const retry = form('alexandre', '70', jpeg, 'image/jpeg', '');
  retry.set('solicitud_id', token);
  const recovered = await request(path, { method: 'POST', body: retry });
  assert.equal(recovered.status, 200);
  assert.equal((await recovered.json() as any).opinion.id, original.id);

  const photos = await mf.getR2Bucket('PHOTOS');
  const storedKeys = async () => (await photos.list()).objects.map(object => object.key);
  const beforeKeys = await storedKeys();
  const editPath = `${path}/${original.id}`;
  for (const text of [null, '', ' \t\n ', 'x'.repeat(501)]) {
    const data = form('alexandre', '90', jpeg);
    if (text === null) data.delete('comentario');
    else data.set('comentario', text);
    for (const [method, target] of [['POST', path], ['PUT', editPath]]) {
      const rejected = await request(target, { method, body: data });
      assert.equal(rejected.status, 400);
      assert.match((await rejected.json() as any).error, /comentario/i);
    }
  }
  assert.deepEqual(await detail(id), legacy);
  assert.deepEqual(await storedKeys(), beforeKeys);

  const edit = await request(editPath, { method: 'PUT', body: form('alexandre', '80', undefined, 'image/jpeg', '  Repetiría.  ') });
  assert.equal(edit.status, 200);
  const updated = (await detail(id)).opiniones[0];
  assert.equal(updated.comentario, 'Repetiría.');
  assert.equal(updated.foto_clave, original.foto_clave);
});

test('CA-07: R2 and D1 failures leave old image and opinion; retry is one row', async () => {
  for (const fault of ['upload', 'upload-second', 'db-before']) {
    const old = await detail();
    const response = await save('alexandre', '42', png, fault, 'image/png', 'Se conserva al reintentar');
    assert.equal(response.status, 503);
    const failed = await detail();
    assert.deepEqual(failed, old);
    for (const opinion of old.opiniones) await photo(opinion.foto_clave);
    assert.equal((await save('alexandre', '42', png, undefined, 'image/png', 'Se conserva al reintentar')).status, 200);
    const retried = await detail(); assert.equal(retried.plato.total, 2); assert.equal(retried.plato.media, 61);
    assert.equal(retried.opiniones.find((o: any) => o.perfil_id === 'alexandre').comentario, 'Se conserva al reintentar');
  }
  const fresh = (await (await create('Fallo de primera opinión')).json() as any).plato.id;
  for (const fault of ['upload', 'db-before']) {
    assert.equal((await save('gabriel', '55', jpeg, fault, 'image/jpeg', undefined, fresh)).status, 503);
    assert.equal((await detail(fresh)).plato.total, 0);
  }
  assert.equal((await save('gabriel', '55', jpeg, undefined, 'image/jpeg', undefined, fresh)).status, 200);
  // A lost response after commit is safe as well; retry cannot duplicate rows.
  assert.equal((await save('alexandre', '44', jpeg, 'db-after')).status, 503);
  const ambiguous = await detail(); await photo(ambiguous.opiniones[1].foto_clave);
  assert.equal((await save('alexandre', '44', jpeg)).status, 200);
  assert.equal((await detail()).plato.total, 2);
});

test('CA-09: alphabetical/rating ordering, ties and unreviewed last, including active filter', async () => {
  for (const [name, rating] of [['Orden Zeta', '80'], ['Orden Alfa', '80'], ['Orden Beta', '90'], ['Orden Cero', '']]) {
    const id = (await (await create(name)).json() as any).plato.id;
    if (rating) assert.equal((await save('gabriel', rating, jpeg, undefined, 'image/jpeg', undefined, id)).status, 200);
  }
  const alphabetical: any = await (await request('/api/platos?q=orden')).json();
  assert.deepEqual(alphabetical.platos.map((d: any) => d.nombre), ['Orden Alfa', 'Orden Beta', 'Orden Cero', 'Orden Zeta']);
  const ratings: any = await (await request('/api/platos?q=orden&sort=rating')).json();
  assert.deepEqual(ratings.platos.map((d: any) => d.nombre), ['Orden Beta', 'Orden Alfa', 'Orden Zeta', 'Orden Cero']);
  const all: any = await (await request('/api/platos?sort=rating')).json();
  const firstNull = all.platos.findIndex((d: any) => d.media === null);
  assert.ok(all.platos.slice(firstNull).every((d: any) => d.media === null));
  assert.deepEqual(await (await request('/api/platos?q=inexistente')).json(), { platos: [] });
});

test('CA-10: maintenance adds profile and renames rated dish without losing reviews', async () => {
  const old = await detail();
  await db.exec(addProfileSql("Ana O'Connor", 'ana').replaceAll('\n', ' '));
  const config: any = await (await request('/api/config')).json(); assert.ok(config.perfiles.every((p: any) => p.id !== 'ana'));
  await db.exec(renameDishSql(dish, ' Croquetas   caseras de jamón ').replaceAll('\n', ' '));
  const updated = await detail(); assert.equal(updated.plato.nombre, 'Croquetas caseras de jamón'); assert.deepEqual(updated.opiniones, old.opiniones);
  assert.equal(updated.plato.nombre_normalizado, 'croquetas caseras de jamon');
  assert.equal((await (await request('/api/platos?q=CASERAS')).json() as any).platos[0].id, dish);
  await assert.rejects(db.exec(renameDishSql(dish, 'Croquetas de boletus').replaceAll('\n', ' ')));
});

test('Route boundaries and cross-origin writes', async () => {
  assert.equal((await request('/api/platos/missing')).status, 404);
  assert.equal((await request('/api/nothing')).status, 404);
  assert.equal((await request('/media/no')).status, 404);
  assert.equal((await request('/api/platos', { method: 'POST', headers: { origin: 'https://another.example' } })).status, 403);
  assert.equal((await request('/api/platos', { method: 'POST', body: '{wrong' })).status, 400);
});


test('Multiple opinions: same profile can publish many; retries and simultaneous identical requests stay unique', async () => {
  const id = (await (await create('Varias visitas')).json() as any).plato.id;
  const publish = async (rating: string, token: string, fault?: string) => {
    const data = form('alexandre', rating, jpeg); data.set('solicitud_id', token);
    return request(`/api/platos/${id}/opiniones`, { method: 'POST', body: data, headers: fault ? { 'x-test-fault': fault } : {} });
  };
  const firstToken = crypto.randomUUID();
  const first = await publish('60', firstToken); assert.equal(first.status, 200);
  const firstOpinion: any = (await first.json() as any).opinion;
  assert.equal((await publish('60', firstToken)).status, 200);
  const secondToken = crypto.randomUUID();
  assert.equal((await publish('80', secondToken, 'db-after')).status, 503);
  assert.equal((await publish('80', secondToken)).status, 200);
  let current = await detail(id); assert.equal(current.plato.total, 2); assert.equal(current.plato.media, 70);
  assert.ok(current.opiniones.every((o: any) => o.perfil_id === 'alexandre'));
  assert.notEqual(current.opiniones[0].foto_clave, current.opiniones[1].foto_clave);
  const latestPhoto = current.plato.foto_clave;
  const edit = form('alexandre', '95');
  assert.equal((await request(`/api/platos/${id}/opiniones/${firstOpinion.id}`, { method: 'PUT', body: edit })).status, 200);
  current = await detail(id); assert.equal(current.plato.total, 2); assert.equal(current.plato.media, 87.5);
  assert.equal(current.plato.foto_clave, latestPhoto);
  assert.equal(current.opiniones[1].foto_clave, firstOpinion.foto_clave);
  const otherProfile = form('manoel', '1', jpeg);
  assert.equal((await request(`/api/platos/${id}/opiniones/${firstOpinion.id}`, { method: 'PUT', body: otherProfile }, 'manoel')).status, 404);
  const otherDish = (await (await create('Otro plato de visitas')).json() as any).plato.id;
  assert.equal((await request(`/api/platos/${otherDish}/opiniones/${firstOpinion.id}`, { method: 'PUT', body: form('alexandre', '1', jpeg) })).status, 404);
  const token = crypto.randomUUID();
  const concurrent = await Promise.all([publish('95', token), publish('95', token)]);
  assert.ok(concurrent.every(r => r.status === 200));
  current = await detail(id); assert.equal(current.plato.total, 3);
  const byScore: any = await (await request(`/api/platos/${id}?sort=rating`)).json();
  assert.deepEqual(byScore.opiniones.map((o: any) => o.valoracion), [95, 95, 80]);
  assert.ok(byScore.opiniones[0].id > byScore.opiniones[1].id);
  assert.deepEqual(current.opiniones.map((o: any) => o.valoracion), [95, 80, 95]);
  assert.equal(byScore.plato.foto_clave, current.plato.foto_clave);
  assert.equal((await publish('60', firstToken)).status, 200);
  assert.equal((await detail(id)).opiniones.find((o: any) => o.id === firstOpinion.id).valoracion, 95);
});

test('Migration preserves existing IDs, photos, dates and scores while removing the per-profile uniqueness', async () => {
  const isolated = new Miniflare({ modules: true, script: 'export default { fetch(){ return new Response("ok"); } }', compatibilityDate: '2026-07-30', d1Databases: ['DB'] });
  try {
    const oldDB = await isolated.getD1Database('DB');
    const execFile = async (path: string) => oldDB.exec((await readFile(path, 'utf8')).replace(/--[^\n]*/g, '').replaceAll('\n', ' '));
    await execFile('migrations/0001_initial.sql'); await execFile('scripts/seed.sql');
    await oldDB.exec("INSERT INTO platos(id, restaurante_id, nombre, nombre_normalizado, creado_por) VALUES ('legacy', 'el-volante', 'Anterior', 'anterior', 'alexandre'); INSERT INTO opiniones(plato_id,perfil_id,foto_clave,valoracion,comentario) VALUES ('legacy','alexandre','foto-anterior',60,'Comentario anterior');");
    const old: any = await oldDB.prepare('SELECT * FROM opiniones').first();
    await execFile('migrations/0002_multiple_opinions.sql');
    const migrated: any = await oldDB.prepare('SELECT * FROM opiniones').first();
    for (const key of Object.keys(old)) assert.equal(migrated[key], old[key]);
    await oldDB.exec("INSERT INTO opiniones(plato_id,perfil_id,foto_clave,valoracion,solicitud_id) VALUES ('legacy','alexandre','otra-foto',80,'segunda');");
    assert.equal((await oldDB.prepare('SELECT COUNT(*) total FROM opiniones').first() as any).total, 2);
    await assert.rejects(oldDB.exec("INSERT INTO opiniones(plato_id,perfil_id,foto_clave,valoracion,solicitud_id) VALUES ('legacy','alexandre','foto',80,'segunda');"));
    await assert.rejects(oldDB.exec("INSERT INTO opiniones(plato_id,perfil_id,foto_clave,valoracion,solicitud_id) VALUES ('legacy','alexandre','foto',101,'invalida');"));
  } finally { await isolated.dispose(); }
});

test('Multiple restaurants: scoped catalogs, duplicates, opinions and retries preserve every existing El Volante row', async () => {
  const beforeDishes = await db.prepare("SELECT * FROM platos WHERE restaurante_id = 'el-volante' ORDER BY id").all();
  const beforeOpinions = await db.prepare("SELECT o.* FROM opiniones o JOIN platos d ON d.id = o.plato_id WHERE d.restaurante_id = 'el-volante' ORDER BY o.id").all();
  const beforeCatalog = await (await request('/api/platos')).json();
  await db.exec(addRestaurantSql("Local de prueba O'Connor", 'second-test').replaceAll('\n', ' '));
  assert.deepEqual(await (await request('/api/restaurantes/second-test/platos')).json(), { platos: [] });
  const createSecond = () => request('/api/restaurantes/second-test/platos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nombre: 'Croquetas caseras de jamón', perfil_id: 'alexandre' }) });
  const added = await createSecond(); assert.equal(added.status, 201);
  const secondDish = (await added.json() as any).plato;
  assert.equal(secondDish.restaurante_id, 'second-test'); assert.notEqual(secondDish.id, dish);
  const duplicate = await createSecond(); assert.equal(duplicate.status, 409); assert.equal((await duplicate.json() as any).plato.id, secondDish.id);
  const firstForm = form('alexandre', '90', jpeg);
  const first = await request(`/api/platos/${secondDish.id}/opiniones`, { method: 'POST', body: firstForm }); assert.equal(first.status, 200);
  const firstOpinion = (await first.json() as any).opinion;
  assert.equal((await request(`/api/platos/${secondDish.id}/opiniones`, { method: 'POST', body: firstForm })).status, 200);
  assert.equal((await request(`/api/platos/${dish}/opiniones`, { method: 'POST', body: firstForm })).status, 409);
  assert.equal((await request(`/api/platos/${secondDish.id}/opiniones`, { method: 'POST', body: form('alexandre', '100', png, 'image/png') })).status, 200);
  const current = await detail(secondDish.id);
  assert.equal(current.restaurante.id, 'second-test'); assert.equal(current.plato.total, 2); assert.equal(current.plato.media, 95);
  const latestPhoto = current.plato.foto_clave;
  assert.equal((await request(`/api/platos/${secondDish.id}/opiniones/${firstOpinion.id}`, { method: 'PUT', body: form('alexandre', '80') })).status, 200);
  assert.equal((await detail(secondDish.id)).plato.foto_clave, latestPhoto);
  assert.equal((await request(`/api/platos/${dish}/opiniones/${firstOpinion.id}`, { method: 'PUT', body: form('alexandre', '80') })).status, 404);
  const summaries: any = await (await request('/api/restaurantes')).json();
  const second = summaries.restaurantes.find((r: any) => r.id === 'second-test');
  assert.equal(second.total_platos, 1); assert.equal(second.foto_clave, latestPhoto);
  const feed: any = await (await request('/api/catalogo?q=croquetas%20caseras%20de%20jamon')).json();
  assert.deepEqual(feed.platos.map((d: any) => d.id), [secondDish.id, dish]);
  assert.equal(feed.platos[0].restaurante_nombre, second.nombre);
  assert.equal(feed.platos[0].ultima_publicacion, current.opiniones[0].creada_en);
  assert.equal(feed.platos[0].foto_clave, latestPhoto);
  assert.equal(feed.ultimas_opiniones.length, 3);
  assert.deepEqual(feed.ultimas_opiniones.slice(0, 2).map((o: any) => [o.id, o.plato_id, o.foto_clave]),
    current.opiniones.slice(0, 2).map((o: any) => [o.id, secondDish.id, o.foto_clave]));

  assert.deepEqual((await (await request('/api/restaurantes/second-test/platos')).json() as any).platos.map((d: any) => d.id), [secondDish.id]);
  assert.deepEqual(await (await request('/api/restaurantes/el-volante/platos')).json(), beforeCatalog);
  assert.deepEqual(await (await request('/api/platos')).json(), beforeCatalog);
  assert.deepEqual((await db.prepare("SELECT * FROM platos WHERE restaurante_id = 'el-volante' ORDER BY id").all()).results, beforeDishes.results);
  assert.deepEqual((await db.prepare("SELECT o.* FROM opiniones o JOIN platos d ON d.id = o.plato_id WHERE d.restaurante_id = 'el-volante' ORDER BY o.id").all()).results, beforeOpinions.results);
  for (const o of beforeOpinions.results) await photo(o.foto_clave as string);
  await db.exec(renameDishSql(secondDish.id, 'Otro nombre del segundo local').replaceAll('\n', ' '));
  assert.equal((await detail(secondDish.id)).plato.nombre, 'Otro nombre del segundo local');
});

test('Restaurant boundaries: unknown IDs and restaurants outside the configured group cannot be read or written', async () => {
  await db.exec("INSERT INTO restaurantes(id, grupo_id, nombre) VALUES ('other-restaurant', 'other', 'Otro grupo'); INSERT INTO platos(id, restaurante_id, nombre, nombre_normalizado, creado_por) VALUES ('other-dish', 'other-restaurant', 'Ajeno', 'ajeno', 'other');");
  const config: any = await (await request('/api/config')).json();
  assert.ok(config.restaurantes.some((r: any) => r.id === 'second-test'));
  assert.ok(config.restaurantes.every((r: any) => r.id !== 'other-restaurant'));
  const restaurants: any = await (await request('/api/restaurantes')).json();
  assert.ok(restaurants.restaurantes.every((r: any) => r.id !== 'other-restaurant'));
  const feed: any = await (await request('/api/catalogo')).json();
  assert.ok(feed.platos.some((d: any) => d.restaurante_id === 'second-test'));
  assert.ok(feed.platos.every((d: any) => d.restaurante_id !== 'other-restaurant'));
  for (const id of ['missing', 'other-restaurant']) {
    assert.equal((await request(`/api/restaurantes/${id}`)).status, 404);
    assert.equal((await request(`/api/restaurantes/${id}/platos`)).status, 404);
    assert.equal((await request(`/api/restaurantes/${id}/platos`, { method: 'POST', body: JSON.stringify({ nombre: 'No crear', perfil_id: 'alexandre' }) })).status, 404);
  }
  assert.equal((await request('/api/platos/other-dish')).status, 404);
  assert.equal((await request('/api/platos/other-dish/opiniones', { method: 'POST', body: form('other', '90', jpeg) })).status, 404);
  assert.equal((await request('/api/platos/other-dish/opiniones/1', { method: 'PUT', body: form('other', '90') })).status, 404);
  assert.equal((await request('/api/restaurantes/second-test/platos', { method: 'POST', body: JSON.stringify({ nombre: 'No crear', perfil_id: 'other' }) })).status, 403);
});

test('Public reading and member-only writes, including previously issued clients and both dish endpoints', async () => {
  for (const path of ['/api/catalogo','/api/restaurantes', `/api/platos/${dish}`]) assert.equal((await request(path)).status,200);
  const config: any = await (await request('/api/config')).json();
  assert.equal(config.sesion,null);
  assert.deepEqual(Object.keys(config.perfiles[0]).sort(), ['id','nombre_visible']);
  const existing = (await detail()).opiniones[0];
  assert.equal(existing.solicitud_id, undefined);
  for (const path of ['/api/platos','/api/restaurantes/el-volante/platos',`/api/platos/${dish}/opiniones`]) {
    assert.equal((await request(path,{method:'POST'},null)).status,401);
  }
  assert.equal((await request(`/api/platos/${dish}/opiniones/${existing.id}`,{method:'PUT'},null)).status,401);
  assert.equal((await request('/api/platos',jsonPost({nombre:'Ajeno',perfil_id:'manoel'}),'alexandre')).status,403);
  for (const id of [null,'manoel']) assert.equal((await request('/api/personas',undefined,id)).status,id ? 403 : 401);
});

test('Members can change their own profile photo on existing reviews and remove it from public view', async () => {
  const owner = 'manoel';
  const path = '/api/mi-perfil/foto';
  const upload = (bytes: Buffer, type: string, actor: string | null = owner) => {
    const body = new FormData();
    body.set('perfil_id', owner);
    body.set('foto', new File([new Uint8Array(bytes)], 'retrato', { type }));
    return request(path, { method: 'PUT', body }, actor);
  };
  const remove = (actor: string | null = owner) =>
    request(path, { ...jsonPost({ perfil_id: owner }), method: 'DELETE' }, actor);
  const currentAvatar = async (actor: string) =>
    ((await (await request('/api/config', undefined, actor)).json()) as { sesion: { avatar_url: string | null } }).sesion.avatar_url;

  const created = await create('Plato con retrato');
  const id = (await created.json() as { plato: { id: string } }).plato.id;
  assert.equal((await save(owner, '87', png, undefined, 'image/png', 'Comentario anterior', id)).status, 200);
  const [original] = (await detail(id)).opiniones;
  assert.equal(original.avatar_url, null);
  assert.equal(await currentAvatar(owner), null);

  assert.equal((await upload(jpeg, 'image/jpeg', null)).status, 401);
  assert.equal((await remove(null)).status, 401);
  const first = await upload(jpeg, 'image/jpeg');
  assert.equal(first.status, 200);
  const { avatar_url: firstUrl } = await first.json() as { avatar_url: string };
  assert.equal(await currentAvatar(owner), firstUrl);
  assert.deepEqual((await detail(id)).opiniones, [{ ...original, avatar_url: firstUrl }]);
  const image = await request(firstUrl);
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('Content-Type'), 'image/jpeg');
  const metadata = await sharp(Buffer.from(await image.arrayBuffer())).metadata();
  assert.equal(metadata.format, 'jpeg');
  assert.ok(metadata.width <= 192 && metadata.height <= 192);
  assert.equal(metadata.exif, undefined);

  assert.equal((await upload(png, 'image/png', 'alexandre')).status, 403);
  assert.equal((await remove('alexandre')).status, 403);
  assert.equal(await currentAvatar('alexandre'), null);
  assert.equal((await upload(Buffer.from('foto inválida'), 'image/jpeg')).status, 400);
  assert.equal((await upload(Buffer.alloc(MAX_PHOTO_BYTES + 1), 'image/jpeg')).status, 400);
  assert.equal(await currentAvatar(owner), firstUrl);
  assert.equal((await request(firstUrl)).status, 200);

  const replacement = await upload(webp, 'image/webp');
  assert.equal(replacement.status, 200);
  const { avatar_url: secondUrl } = await replacement.json() as { avatar_url: string };
  assert.notEqual(secondUrl, firstUrl);
  assert.deepEqual((await detail(id)).opiniones, [{ ...original, avatar_url: secondUrl }]);
  assert.equal((await request(firstUrl)).status, 404);
  assert.equal((await request(secondUrl)).status, 200);

  const deleted = await remove();
  assert.equal(deleted.status, 200);
  assert.equal((await deleted.json() as { avatar_url: null }).avatar_url, null);
  assert.equal((await remove()).status, 200);
  assert.equal(await currentAvatar(owner), null);
  assert.deepEqual((await detail(id)).opiniones, [original]);
  assert.equal((await request(secondUrl)).status, 404);
});

test('Public portraits use older avatars or a larger version of the current photo', async () => {
  const owner = 'manoel';
  const publicPhoto = async () => {
    const response = await request('/api/perfiles/' + owner);
    assert.equal(response.status, 200);
    const { perfil } = await response.json() as { perfil: { avatar_url: string | null; foto_url?: string | null } };
    return perfil;
  };
  const upload = async (bytes: Buffer, type: string) => {
    const form = new FormData();
    form.set('perfil_id', owner);
    form.set('foto', new File([new Uint8Array(bytes)], 'retrato', { type }));
    const response = await request('/api/mi-perfil/foto', { method: 'PUT', body: form }, owner);
    assert.equal(response.status, 200);
    return (await response.json() as { avatar_url: string }).avatar_url;
  };

  const priorVersion = crypto.randomUUID();
  const legacyJpeg = await sharp(jpeg).resize(192, 192).jpeg().toBuffer();
  await db.prepare('INSERT INTO fotos_perfil(perfil_id, version, jpeg) VALUES (?, ?, ?)')
    .bind(owner, priorVersion, new Uint8Array(legacyJpeg)).run();
  const previous = '/media/perfiles/' + priorVersion + '.jpg';
  const legacy = await publicPhoto();
  assert.equal(legacy.avatar_url, previous);
  assert.equal(legacy.foto_url ?? legacy.avatar_url, previous);
  assert.deepEqual(Buffer.from(await (await request(previous)).arrayBuffer()), legacyJpeg);

  const thumbnail = await upload(jpeg, 'image/jpeg');
  const current = await publicPhoto();
  assert.equal(current.avatar_url, thumbnail);
  assert.ok(current.foto_url && current.foto_url !== thumbnail);
  const portrait = await request(current.foto_url);
  assert.equal(portrait.status, 200);
  assert.equal(portrait.headers.get('Content-Type'), 'image/jpeg');
  assert.match(portrait.headers.get('Cache-Control') ?? '', /no-store/i);
  const metadata = await sharp(Buffer.from(await portrait.arrayBuffer())).metadata();
  assert.equal(metadata.width, metadata.height);
  assert.ok(metadata.width > 192);
  assert.equal(metadata.exif, undefined);
  const small = await sharp(Buffer.from(await (await request(thumbnail)).arrayBuffer())).metadata();
  assert.deepEqual([small.width, small.height], [192, 192]);
  assert.equal((await request(previous)).status, 404);

  const newThumbnail = await upload(png, 'image/png');
  const fresh = await publicPhoto();
  assert.equal(fresh.avatar_url, newThumbnail);
  assert.ok(fresh.foto_url && fresh.foto_url !== newThumbnail);
  assert.equal((await request(thumbnail)).status, 404);
  assert.equal((await request(current.foto_url)).status, 404);
  assert.equal((await request(fresh.foto_url)).status, 200);
  const removed = await request('/api/mi-perfil/foto', { ...jsonPost({ perfil_id: owner }), method: 'DELETE' }, owner);
  assert.equal(removed.status, 200);
  const absent = await publicPhoto();
  assert.equal(absent.avatar_url, null);
  assert.equal(absent.foto_url ?? absent.avatar_url, null);
  assert.equal((await request(fresh.foto_url)).status, 404);
  assert.equal((await request(newThumbnail)).status, 404);
});

test('Profile likes are idempotent, tied to the signed-in sender, and visible only to their recipient', async () => {
  const owner = 'manoel', sender = 'jorge', other = 'gabriel', admin = 'alexandre';
  const profilePath = '/api/perfiles/' + owner;
  const privatePath = '/api/mi-perfil/me-gusta';
  const recipient = { id: owner, nombre_visible: 'Manoel', avatar_url: null };
  const toggle = (method: 'PUT' | 'DELETE', actor: string | null, claim = actor, path = profilePath) =>
    request(path + '/me-gusta', { ...jsonPost({ perfil_id: claim }), method }, actor);
  const publicProfile = async (actor: string | null, liked: boolean) => {
    const response = await request(profilePath, undefined, actor);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control') ?? '', /no-store/i);
    const { nivel_pringue, titulos, ...body } = await response.json() as import('../shared/domain').PublicProfile;
    assert.ok(nivel_pringue);
    assert.ok(Array.isArray(titulos));
    assert.deepEqual(body, { perfil: recipient, me_gusta: liked });
  };
  const inbox = async (actor: string, query = '') => {
    const response = await request(privatePath + query, undefined, actor);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control') ?? '', /no-store/i);
    const body = await response.json() as { perfil_id: string; personas: { id: string; nombre_visible: string }[] };
    assert.equal(body.perfil_id, actor);
    return body.personas.sort((a, b) => a.id.localeCompare(b.id));
  };

  await publicProfile(null, false);
  assert.equal((await request(privatePath, undefined, null)).status, 401);
  for (const method of ['PUT', 'DELETE'] as const) {
    assert.equal((await toggle(method, null)).status, 401);
    assert.equal((await toggle(method, sender, other)).status, 403);
    assert.equal((await toggle(method, sender, sender, '/api/perfiles/desconocido')).status, 404);
  }
  const self = await toggle('PUT', owner);
  assert.ok(self.status >= 400 && self.status < 500);
  const crossOrigin = await request(profilePath + '/me-gusta', {
    ...jsonPost({ perfil_id: sender }), method: 'PUT',
    headers: { 'Content-Type': 'application/json', Origin: 'https://otro.example' },
  }, sender);
  assert.equal(crossOrigin.status, 403);
  assert.deepEqual(await inbox(owner), []);

  const simultaneous = await Promise.all([toggle('PUT', sender), toggle('PUT', sender), toggle('PUT', other)]);
  for (const response of simultaneous) {
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { me_gusta: true });
  }
  await publicProfile(sender, true);
  await publicProfile(other, true);
  await publicProfile(owner, false);
  await publicProfile(admin, false);
  await publicProfile(null, false);
  const senders = [{ id: other, nombre_visible: 'Gabriel' }, { id: sender, nombre_visible: 'Jorge' }];
  assert.deepEqual(await inbox(owner), senders);
  assert.deepEqual(await inbox(sender), []);
  assert.deepEqual(await inbox(admin, '?perfil_id=manoel'), []);
  assert.equal((await toggle('DELETE', admin, sender)).status, 403);
  assert.deepEqual(await inbox(owner), senders);
  for (let i = 0; i < 2; i++) {
    const removed = await toggle('DELETE', sender);
    assert.equal(removed.status, 200);
    assert.deepEqual(await removed.json(), { me_gusta: false });
  }
  await publicProfile(sender, false);
  await publicProfile(other, true);
  assert.deepEqual(await inbox(owner), [senders[0]]);
  assert.equal((await toggle('DELETE', other)).status, 200);

  await db.exec("INSERT INTO grupos VALUES ('grupo-social-ajeno','Otro grupo social'); INSERT INTO perfiles(id, grupo_id, nombre_visible) VALUES ('fuera-social','grupo-social-ajeno','Otra persona');");
  await db.prepare('INSERT INTO accesos(perfil_id, verificador) VALUES (?, ?)').bind('fuera-social', 'sin acceso de prueba').run();
  const outside = '/api/perfiles/fuera-social';
  assert.equal((await request(outside, undefined, admin)).status, 404);
  for (const method of ['PUT', 'DELETE'] as const)
    assert.equal((await toggle(method, admin, admin, outside)).status, 404);
});

test('People: create, rate limit, login, revoke on reset, logout, deactivate, preserve published history', async () => {
  const res = await request('/api/personas',jsonPost({nombre:'Persona temporal'}));
  assert.equal(res.status,200);
  const {id,pin}: any = await res.json();
  assert.match(pin,/^\d{3}$/);
  assert.equal((await request('/api/personas',jsonPost({nombre:'Persona temporal'}))).status,409);
  const badPin = pin === '000' ? '001' : '000';
  for (let i=0;i<5;i++) assert.equal((await signIn(id,badPin)).status,401);
  assert.equal((await signIn(id,pin)).status,429);
  await db.prepare('UPDATE accesos SET fin_ventana=0 WHERE perfil_id=?').bind(id).run();
  const login = await signIn(id,pin,true);
  assert.equal(login.status,200);
  const header = login.headers.get('set-cookie')!;
  for (const flag of ['HttpOnly','Secure','SameSite=Lax','Max-Age=7776000']) assert.ok(header.includes(flag));
  cookies.set(id,header.split(';')[0]);
  const config = async () => (await (await request('/api/config',undefined,id)).json() as any).sesion;
  assert.equal((await config()).id,id);
  const reset: any = await (await request(`/api/personas/${id}/pin`,jsonPost({}))).json();
  assert.match(reset.pin,/^\d{3}$/);
  assert.equal(await config(),null);
  const again = await signIn(id,reset.pin);
  assert.equal(again.status,200); assert.ok(!again.headers.get('set-cookie')!.includes('Max-Age'));
  cookies.set(id,again.headers.get('set-cookie')!.split(';')[0]);
  assert.equal((await request('/api/sesion',{method:'DELETE'},id)).status,200);
  assert.equal(await config(),null);
  assert.equal((await request('/api/personas/alexandre/desactivar',jsonPost({}))).status,400);
  assert.equal((await request('/api/personas/manoel/desactivar',jsonPost({}))).status,200);
  assert.equal((await signIn('manoel',pins.get('manoel')!)).status,401);
  assert.equal((await request('/api/platos',jsonPost({nombre:'Temporal'}),'manoel')).status,401);
  assert.ok((await detail()).opiniones.some((o: any) => o.perfil_id === 'manoel'));
});

test('A member chooses their own three digits and keeps only the current session', async () => {
  const id = 'jorge', old = pins.get(id)!;
  const chosen = old === '007' ? '008' : '007';
  const change = (payload: unknown, actor: string | null = id) => request('/api/mi-perfil/pin', jsonPost(payload), actor);
  const currentSession = async (actor: string) => (await (await request('/api/config', undefined, actor)).json() as any).sesion;
  const otherLogin = await signIn(id, old);
  cookies.set('otro-dispositivo', otherLogin.headers.get('set-cookie')!.split(';')[0]);
  const body = { perfil_id: id, pin_actual: old, pin_nuevo: chosen };
  assert.equal((await change(body, null)).status, 401);
  assert.equal((await change({ ...body, perfil_id: 'alexandre' })).status, 403);
  for (const invalid of [7, '07', '0007', '123456', 'a23', '００７']) {
    assert.equal((await change({ ...body, pin_nuevo: invalid })).status, 400);
  }
  for (let i = 0; i < 5; i++) assert.equal((await change({ ...body, pin_actual: chosen })).status, 403);
  assert.equal((await signIn(id, old)).status, 429);
  await db.prepare('UPDATE accesos SET fin_ventana=0 WHERE perfil_id=?').bind(id).run();
  assert.equal((await change(body)).status, 200);
  assert.equal((await currentSession(id)).administrador, false);
  assert.equal(await currentSession('otro-dispositivo'), null);
  assert.equal((await signIn(id, old)).status, 401);
  assert.equal((await signIn(id, chosen)).status, 200);
  assert.equal((await request('/api/personas', undefined, id)).status, 403);
  assert.equal((await currentSession('alexandre')).administrador, true);
});

test('Legacy PINs can be exchanged once on sign-in or from a remembered profile', async () => {
  const id = 'gabriel', legacy = '012345';
  const legacyHash = () => pinVerifier(legacy, crypto.randomUUID());
  await db.prepare('UPDATE accesos SET verificador=? WHERE perfil_id=?').bind(await legacyHash(), id).run();
  const session = async () => (await (await request('/api/config', undefined, id)).json() as any).sesion;
  assert.equal((await session()).pin_antiguo, true);
  assert.equal((await request('/api/mi-perfil/pin', jsonPost({pin_actual:legacy, pin_nuevo:'000'}), id)).status, 200);
  assert.equal((await session()).pin_antiguo, false);
  assert.equal((await signIn(id, '000')).status, 200);

  await db.prepare('UPDATE accesos SET verificador=? WHERE perfil_id=?').bind(await legacyHash(), id).run();
  assert.equal((await signIn(id, legacy)).status, 400);
  const upgrade = (old: string, pin: string) => request('/api/sesion', jsonPost({perfil_id:id, pin:old, pin_nuevo:pin, recordar:true}), null);
  assert.equal((await upgrade(legacy, '123456')).status, 400);
  assert.equal((await upgrade('111111', '007')).status, 401);
  const raced = await Promise.all([upgrade(legacy, '007'), upgrade(legacy, '008')]);
  assert.deepEqual(raced.map(r => r.status).sort(), [200, 401]);
  const winner = raced.findIndex(r => r.ok);
  const header = raced[winner].headers.get('set-cookie')!;
  assert.ok(header.includes('Max-Age=7776000'));
  assert.equal(await session(), null);
  cookies.set(id, header.split(';')[0]);
  assert.equal((await session()).pin_antiguo, false);
  assert.equal((await upgrade(legacy, '009')).status, 401);
  assert.equal((await signIn(id, winner === 0 ? '007' : '008')).status, 200);
});

test('Confirming a restaurant menu creates unrated dishes, remembers aliases and preserves the catalog', async () => {
  const local = 'menu-prueba';
  await db.prepare("INSERT INTO restaurantes(id, grupo_id, nombre) VALUES (?, 'plan-bacon', 'Menú de prueba')").bind(local).run();
  const path = `/api/restaurantes/${local}`;
  const menu = async () => (await (await request(path + '/menu')).json()) as {
    fecha: string; revision: string | null; catalogo: { id: string; nombre: string; aliases: string[] }[];
    platos: { nombre: string; plato_id: string }[];
  };
  const put = (payload: unknown, actor: string | null = 'alexandre') =>
    request(path + '/menu', { ...jsonPost(payload), method: 'PUT' }, actor);
  const catalog = async (url = path + '/platos') =>
    (await (await request(url)).json() as { platos: { id: string; nombre: string; aliases: string[]; menu_fecha: string | null; total: number }[] }).platos;
  const existing = await request(path + '/platos', jsonPost({ nombre: 'Tortilla de patatas' }));
  const tortilla = (await existing.json() as any).plato.id;
  const foreign = (await (await create('Plato de otro menú')).json() as any).plato.id;
  const initial = await menu();
  assert.equal(initial.revision, null);
  assert.deepEqual(initial.platos, []);
  const payload = { fecha: initial.fecha, revision: null, platos: [
    { nombre: 'Tortilla española', plato_id: tortilla }, { nombre: '  Merluza  en salsa verde  ' },
  ] };
  assert.equal((await put(payload, null)).status, 401);
  assert.equal((await put({ ...payload, perfil_id: 'gabriel' })).status, 403);
  assert.equal((await put({ ...payload, fecha: '2001-01-01' })).status, 409);
  assert.equal((await put({ ...payload, platos: [{ nombre: 'Piña' }, { nombre: '  PIÑA ' }] })).status, 400);
  assert.equal((await put({ ...payload, platos: [{ nombre: 'Inventado' }, { nombre: 'Ajeno', plato_id: foreign }] })).status, 409);
  assert.deepEqual(await menu(), initial);

  const saves = await Promise.all([put(payload), put(payload)]);
  assert.deepEqual(saves.map(r => r.status), [200, 200]);
  const first = await menu();
  const merluza = first.catalogo.find(d => d.nombre === 'Merluza en salsa verde')!;
  assert.deepEqual(first.catalogo.find(d => d.id === tortilla)?.aliases, ['Tortilla española']);
  assert.deepEqual(first.platos, [{ nombre: 'Tortilla española', plato_id: tortilla }, { nombre: 'Merluza en salsa verde', plato_id: merluza.id }]);
  assert.ok((await catalog()).every(d => d.menu_fecha === first.fecha && d.total === 0));
  assert.equal((await catalog('/api/catalogo')).find(d => d.id === merluza.id)?.menu_fecha, first.fecha);
  assert.equal((await detail(tortilla)).plato.menu_fecha, first.fecha);
  const aliasQuery = '?q=' + encodeURIComponent('españ tortilla');
  for (const list of ['/api/catalogo', path + '/platos']) {
    const hits = await catalog(list + aliasQuery);
    assert.deepEqual(hits.map(d => d.id), [tortilla]);
    assert.deepEqual(hits[0].aliases, ['Tortilla española']);
  }
  assert.deepEqual(await catalog('/api/restaurantes/el-volante/platos' + aliasQuery), []);
  const duplicateAlias = await request(path + '/platos', jsonPost({ nombre: 'TORTILLA  ESPAÑOLA' }));
  assert.equal(duplicateAlias.status, 409);
  assert.equal((await duplicateAlias.json() as any).plato.id, tortilla);

  const contenders = ['Crema de verduras', 'Crema de setas'].map(nombre => ({
    fecha: first.fecha, revision: first.revision, platos: [{ nombre }, { nombre: 'TORTILLA ESPAÑOLA' }],
  }));
  const race = await Promise.all(contenders.map(candidate => put(candidate)));
  assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
  const refreshed = await menu();
  const winner = race.findIndex(r => r.ok);
  assert.equal(refreshed.platos[0].nombre, contenders[winner].platos[0].nombre);
  assert.equal(refreshed.platos[1].plato_id, tortilla);
  assert.equal(refreshed.catalogo.length, 3);
  assert.equal((await catalog()).find(d => d.id === merluza.id)?.menu_fecha, null);
  assert.equal((await put(payload)).status, 409);
  assert.deepEqual(await menu(), refreshed);

  // Simulate a previously published service date in the same database.
  await db.batch([
    db.prepare("INSERT INTO menus_dia(restaurante_id,fecha,revision) VALUES(?,'2001-01-01','historica')").bind(local),
    db.prepare("UPDATE menu_platos SET fecha='2001-01-01' WHERE restaurante_id=? AND fecha=?").bind(local, refreshed.fecha),
    db.prepare("DELETE FROM menus_dia WHERE restaurante_id=? AND fecha=?").bind(local, refreshed.fecha),
  ]);
  const anotherDay = await menu();
  assert.equal(anotherDay.revision, null);
  assert.deepEqual(anotherDay.platos, []);
  assert.deepEqual(anotherDay.catalogo, refreshed.catalogo);
  assert.ok((await catalog()).every(d => d.menu_fecha === null));
  const again = await put({ fecha: anotherDay.fecha, revision: null, platos: [{ nombre: 'Tortilla española' }, { nombre: 'MERLUZA EN SALSA VERDE' }] });
  assert.equal(again.status, 200);
  assert.deepEqual((await menu()).platos.map(d => d.plato_id), [tortilla, merluza.id]);
  // Maintenance can delete an unrated dish, including its menu references.
  await db.prepare('DELETE FROM platos WHERE id=?').bind(tortilla).run();
  assert.deepEqual((await menu()).platos.map(d => d.plato_id), [merluza.id]);
});

test('Administration: people can be renamed, archived, restored, and removed while contributions survive anonymously', async () => {
  const make = async (nombre: string) => {
    const result = await request('/api/personas', jsonPost({ nombre }));
    assert.equal(result.status, 200);
    return await result.json() as { id: string; pin: string };
  };
  const person = await make('Firma de prueba');
  const path = '/api/personas/' + person.id;
  const remove = (path: string, name: string, actor = 'alexandre') =>
    request(path, { ...jsonPost({ nombre_confirmado: name }), method: 'DELETE' }, actor);
  const session = await signIn(person.id, person.pin);
  cookies.set(person.id, session.headers.get('set-cookie')!.split(';')[0]);
  const created = await create('Plato de la antigua firma', person.id);
  const id = (await created.json() as { plato: { id: string } }).plato.id;
  assert.equal((await save(person.id, '80', jpeg, undefined, 'image/jpeg', 'Volvería a pedirlo.', id)).status, 200);
  const before = await detail(id);
  assert.equal((await remove(path, 'Firma de prueba', person.id)).status, 403);
  assert.equal((await request(path + '/nombre', jsonPost({ nombre: 'Alexandre' }))).status, 409);
  assert.equal((await request(path + '/nombre', jsonPost({ nombre: 'Firma corregida' }))).status, 200);
  assert.equal((await detail(id)).opiniones[0].nombre_visible, 'Firma corregida');
  assert.equal((await request(path + '/archivar', jsonPost({}))).status, 200);
  assert.equal((await request('/api/personas', undefined, person.id)).status, 401);
  assert.equal((await signIn(person.id, person.pin)).status, 401);
  assert.equal((await detail(id)).opiniones[0].nombre_visible, 'Firma corregida');
  assert.equal((await request('/api/perfiles/' + person.id)).status, 200);

  const restored = await request(path + '/restaurar', jsonPost({}));
  assert.equal(restored.status, 200);
  const { pin } = await restored.json() as { pin: string };
  const newLogin = await signIn(person.id, pin);
  assert.equal(newLogin.status, 200);
  cookies.set(person.id, newLogin.headers.get('set-cookie')!.split(';')[0]);
  assert.equal((await request(path + '/restaurar', jsonPost({}))).status, 409);
  const avatarVersion = crypto.randomUUID();
  await db.prepare('INSERT INTO fotos_perfil(perfil_id,version,jpeg) VALUES(?,?,?)')
    .bind(person.id, avatarVersion, new Uint8Array([1])).run();
  assert.equal((await remove(path, 'Firma anterior')).status, 409);
  assert.equal((await remove('/api/personas/alexandre', 'Alexandre')).status, 400);
  assert.equal((await remove(path, 'Firma corregida')).status, 200);
  assert.equal((await request('/media/perfiles/' + avatarVersion + '.jpg')).status, 404);
  assert.equal((await request('/api/personas', undefined, person.id)).status, 401);
  assert.equal((await request(path + '/pin', jsonPost({}))).status, 404);
  const after = await detail(id);
  const author = after.opiniones[0].perfil_id;
  assert.notEqual(author, person.id);
  const { nivel_pringue, ...opinionBeforeDeletion } = before.opiniones[0];
  assert.ok(nivel_pringue);
  assert.deepEqual(after.opiniones, [{ ...opinionBeforeDeletion, perfil_id: author, nombre_visible: 'Persona eliminada',
    avatar_url: null, perfil_disponible: false }]);
  assert.equal(await db.prepare('SELECT COUNT(*) total FROM pringue WHERE perfil_id=?').bind(person.id).first('total'),0);
  assert.equal((await request('/api/perfiles/' + person.id)).status, 404);
  assert.equal((await request('/api/perfiles/' + author)).status, 404);
  assert.equal(after.plato.creado_por, author);
  assert.equal((await request('/api/personas/' + author + '/pin', jsonPost({}))).status, 404);
  const { personas } = await (await request('/api/personas', undefined, 'alexandre')).json() as { personas: { id: string }[] };
  assert.ok(personas.every(p => p.id !== person.id && p.id !== author));
  await db.prepare('INSERT OR IGNORE INTO perfiles(id,grupo_id,nombre_visible) VALUES(?,?,?)').bind(person.id, 'plan-bacon', 'Antigua firma').run();
  assert.equal(await db.prepare('SELECT id FROM perfiles WHERE id=?').bind(person.id).first(), null);
  assert.notEqual((await make('Firma corregida')).id, person.id);
});

test('Withdrawing a daily menu preserves the catalog and rejects stale edits and late retries', async () => {
  const restaurant = 'retirada-menu';
  await db.prepare("INSERT INTO restaurantes(id, grupo_id, nombre) VALUES (?, 'plan-bacon', 'Prueba de retirada')").bind(restaurant).run();
  const endpoint = '/api/restaurantes/' + restaurant + '/menu';
  const menu = async () => (await (await request(endpoint)).json()) as import('../shared/menu').DailyMenuSnapshot;
  const change = (method: 'PUT' | 'DELETE', body: Record<string, unknown>, actor: string | null = 'alexandre') =>
    request(endpoint, { ...jsonPost(body), method }, actor);
  const { fecha } = await menu();
  const initial = { fecha, revision: null, platos: [{ nombre: 'Patatas asadas' }] };
  assert.equal((await change('PUT', initial)).status, 200);
  const first = await menu();
  const alias = { nombre: 'Cachelos asados', plato_id: first.platos[0].plato_id };
  assert.equal((await change('PUT', { fecha, revision: first.revision, platos: [alias] })).status, 200);
  const published = await menu();
  const receipt = { fecha, revision: published.revision, perfil_id: 'alexandre' };
  assert.equal((await change('DELETE', receipt, null)).status, 401);
  assert.equal((await change('DELETE', { ...receipt, fecha: '2000-01-01' })).status, 409);
  const withdrawn = await change('DELETE', receipt);
  assert.equal(withdrawn.status, 200);
  const after = await menu();
  assert.notEqual(after.revision, published.revision);
  assert.deepEqual(after.platos, []);
  assert.deepEqual(after.catalogo, published.catalogo);
  assert.equal((await detail(alias.plato_id)).plato.menu_fecha, null);
  const retry = await change('DELETE', receipt);
  assert.equal(retry.status, 200);
  assert.deepEqual(await retry.json(), await withdrawn.json());
  for (const revision of [null, published.revision]) {
    const stale = await change('PUT', { fecha, revision, platos: [alias] });
    assert.equal(stale.status, 409);
    assert.equal((await stale.json() as { codigo: string }).codigo, 'menu_cambiado');
  }
  assert.equal((await change('PUT', { fecha, revision: after.revision, platos: [alias] })).status, 200);
  assert.equal((await change('DELETE', receipt)).status, 409);
  assert.deepEqual((await menu()).platos, [alias]);
});

const inboxPath = '/api/mi-perfil/notificaciones';
async function newMember(id: string) {
  await db.exec(addProfileSql(id, id).replaceAll('\n', ' '));
  const pin = newPin();
  await db.prepare('INSERT INTO accesos(perfil_id,verificador) VALUES(?,?)').bind(id, await pinVerifier(pin)).run();
  const response = await signIn(id, pin);
  assert.equal(response.status, 200);
  cookies.set(id, response.headers.get('set-cookie')!.split(';')[0]);
  return id;
}
async function inboxFor(owner: string) {
  const response = await request(inboxPath, undefined, owner);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control') ?? '', /private, no-store/);
  const inbox = await response.json() as import('../shared/notifications').Inbox;
  assert.equal(inbox.perfil_id, owner);
  const summary = await (await request(inboxPath + '/resumen', undefined, owner)).json() as { nuevas: number };
  assert.equal(summary.nuevas, inbox.avisos.filter(item => item.nueva).length);
  return inbox;
}
const openNotice = (owner: string, id: number, claim = owner) =>
  request(inboxPath + '/' + id + '/abrir', jsonPost({ perfil_id: claim }), owner);

test('Avisos privados: un me gusta genera un aviso, solo su dueño puede abrirlo y retirarlo elimina el aviso', async () => {
  const owner = await newMember('avisos-corazones');
  const like = (method: 'PUT' | 'DELETE') => request('/api/perfiles/' + owner + '/me-gusta',
    { ...jsonPost({ perfil_id: 'alexandre' }), method }, 'alexandre');
  assert.equal((await request(inboxPath)).status, 401);
  assert.equal((await request(inboxPath + '/resumen')).status, 401);
  assert.equal((await request(inboxPath + '?perfil=' + owner, undefined, 'alexandre')).status, 403);
  await Promise.all([like('PUT'), like('PUT')]);
  const { avisos } = await inboxFor(owner);
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].tipo, 'me_gusta');
  assert.equal(avisos[0].nueva, true);
  assert.equal(avisos[0].autor, 'Alexandre');
  const id = avisos[0].id;
  assert.equal((await openNotice('alexandre', id)).status, 404);
  assert.equal((await openNotice('alexandre', id, owner)).status, 403);
  assert.equal((await inboxFor(owner)).avisos[0].nueva, true);
  assert.deepEqual(await (await openNotice(owner, id)).json(), { destino: '/mi-perfil/me-gusta' });
  assert.equal((await inboxFor(owner)).avisos[0].nueva, false);
  assert.equal((await like('PUT')).status, 200);
  assert.equal((await inboxFor(owner)).avisos[0].nueva, false);
  assert.equal((await like('DELETE')).status, 200);
  assert.deepEqual((await inboxFor(owner)).avisos, []);
  assert.equal((await openNotice(owner, id)).status, 404);
  await like('PUT');
  assert.ok((await inboxFor(owner)).avisos[0].id > id);
});

test('Avisos de valoraciones: ficha exacta, agrupación, lecturas concurrentes, ediciones, reintentos y silencio', async () => {
  const owner = await newMember('avisos-platos');
  const dishName = 'Plato de avisos';
  const dishId = (await (await create(dishName)).json() as any).plato.id as string;
  const otherDishId = 'otra-ficha-avisos';
  await db.exec(addRestaurantSql('Otro local de avisos', 'avisos-segundo-local').replaceAll('\n', ' '));
  await db.prepare(`INSERT INTO platos(id,restaurante_id,nombre,nombre_normalizado,creado_por)
    VALUES(?,'avisos-segundo-local',?,?,?)`).bind(otherDishId, dishName, normalizeName(dishName), owner).run();
  const postReview = async (actor: string, id = dishId, body = form(actor, '80', jpeg)) => {
    const response = await request(`/api/platos/${id}/opiniones`, { method: 'POST', body }, actor);
    assert.equal(response.status, 200);
    return (await response.json() as { opinion: { id: number } }).opinion.id;
  };
  await postReview(owner, otherDishId);
  await postReview('alexandre');
  assert.deepEqual((await inboxFor(owner)).avisos, []);
  await postReview(owner);
  await postReview(owner);
  assert.deepEqual((await inboxFor(owner)).avisos, []);
  const body = form('alexandre', '76', jpeg);
  const firstOpinion = await postReview('alexandre', dishId, body);
  assert.equal(await postReview('alexandre', dishId, body), firstOpinion);
  const first = (await inboxFor(owner)).avisos[0];
  assert.ok(first.tipo === 'valoracion' && first.total === 1 && first.nueva && first.plato_id === dishId);
  const edit = await request(`/api/platos/${dishId}/opiniones/${firstOpinion}`, { method: 'PUT', body: form('alexandre', '90') }, 'alexandre');
  assert.equal(edit.status, 200);
  assert.deepEqual((await inboxFor(owner)).avisos, [first]);

  const nextOpinion = await postReview('jorge');
  const grouped = (await inboxFor(owner)).avisos;
  assert.ok(grouped.length === 1 && grouped[0].tipo === 'valoracion' && grouped[0].total === 2);
  assert.deepEqual(await (await openNotice(owner, first.id)).json(), { destino: `/platos/${dishId}/opiniones/${firstOpinion}` });
  const after = (await inboxFor(owner)).avisos;
  assert.equal(after.length, 2);
  assert.ok(after[0].tipo === 'valoracion' && after[0].nueva && after[0].total === 1);
  assert.equal(after[1].nueva, false);
  assert.deepEqual(await (await openNotice(owner, after[0].id)).json(), { destino: `/platos/${dishId}/opiniones/${nextOpinion}` });

  await postReview('jorge');
  const mute = (method: 'PUT' | 'DELETE') => request(inboxPath + '/silencios/' + dishId,
    { ...jsonPost({ perfil_id: owner }), method }, owner);
  assert.equal((await mute('PUT')).status, 200);
  const silenced = await inboxFor(owner);
  assert.equal(silenced.silenciados[0].id, dishId);
  assert.ok(silenced.avisos.every(item => !item.nueva));
  await postReview('jorge');
  assert.deepEqual(await inboxFor(owner), silenced);
  assert.equal((await mute('DELETE')).status, 200);
  await postReview('jorge');
  assert.ok((await inboxFor(owner)).avisos[0].nueva);
  await db.prepare('DELETE FROM opiniones WHERE plato_id=?').bind(dishId).run();
  assert.deepEqual((await inboxFor(owner)).avisos, []);
});

const pringuePath = '/api/mi-perfil/pringue';
async function cuentaPringue(id: string): Promise<CuentaPringue> {
  const response = await request(pringuePath+'?perfil='+id, undefined, id);
  assert.equal(response.status, 200);
  return response.json() as Promise<CuentaPringue>;
}

test('Pringue de platos y menús: autoría, alta única, ediciones, retirada y corrección de nombres', async () => {
  const autor = await newMember('pringue-menu');
  const editor = await newMember('pringue-editor');
  const local = '/api/restaurantes/pringue-cocina';
  await db.prepare("INSERT INTO restaurantes(id,grupo_id,nombre) VALUES('pringue-cocina','plan-bacon','Cocina de prueba')").run();
  const crear = (nombre: string) => request(local+'/platos', jsonPost({nombre}), autor);
  const menu = async () => (await (await request(local+'/menu')).json()) as import('../shared/menu').DailyMenuSnapshot;
  const guardar = (actor: string, method: 'PUT' | 'DELETE', body: object) =>
    request(local+'/menu', { ...jsonPost(body), method }, actor);
  assert.equal((await cuentaPringue(autor)).saldo, 0);
  const alta = await crear('Pisto de la huerta');
  assert.equal(alta.status, 201);
  const { plato } = await alta.json() as { plato: { id: string } };
  assert.equal((await crear('PISTO DE LA HUERTA')).status, 409);
  assert.equal((await cuentaPringue(autor)).saldo, 1);
  const { fecha } = await menu();
  const primero = { fecha, revision: null, platos: [{ nombre: 'Pisto de la huerta' }, { nombre: 'Potaje' }, { nombre: 'Pancetta' }] };
  const altas = await Promise.all([guardar(autor,'PUT',primero), guardar(autor,'PUT',primero)]);
  assert.deepEqual(altas.map(r => r.status), [200,200]);
  assert.equal((await cuentaPringue(autor)).saldo, 5);
  const publicado = await menu();
  const nuevos = [...primero.platos, { nombre: 'Huevo con puntilla' }];
  const editar = { fecha, revision: publicado.revision, platos: nuevos };
  assert.equal((await guardar(editor,'PUT',editar)).status, 200);
  assert.equal((await guardar(editor,'PUT',editar)).status, 200);
  assert.equal((await guardar(editor,'DELETE',{fecha,revision:(await menu()).revision})).status, 200);
  assert.equal((await guardar(editor,'PUT',{fecha,revision:(await menu()).revision,platos:nuevos})).status, 200);
  assert.equal((await cuentaPringue(editor)).saldo, 1);
  assert.equal((await cuentaPringue(autor)).saldo, 5);

  const rename = (id: string, from: string, to: string, cause: string) =>
    request('/api/admin/platos/'+id+'/nombre', jsonPost({nombre:to,nombre_esperado:from,causa:cause}));
  assert.equal((await rename(plato.id,'Pisto de la huerta','Pisto de temporada','carta')).status,200);
  assert.equal((await cuentaPringue(autor)).saldo,5);
  const panceta = publicado.catalogo.find(d => d.nombre==='Pancetta')!;
  const correcciones = await Promise.all([rename(panceta.id,'Pancetta','Panceta','error'),rename(panceta.id,'Pancetta','Panceta','error')]);
  assert.deepEqual(correcciones.map(r => r.status),[200,200]);
  assert.equal((await rename(panceta.id,'Pancetta','Jamón','error')).status,409);
  const trasCambio = await cuentaPringue(autor);
  assert.equal(trasCambio.saldo,4);
  assert.equal(trasCambio.incidencias.length,1);
  assert.match(trasCambio.incidencias[0].motivo,/Pancetta.*Panceta/);
  const adminAntes = (await cuentaPringue('alexandre')).saldo;
  assert.equal((await rename(panceta.id,'Panceta','Panceta ahumada','error')).status,200);
  assert.equal((await cuentaPringue(autor)).saldo,4);
  assert.equal((await cuentaPringue('alexandre')).saldo,Math.max(0,adminAntes-1));
});

test('Instalar el pringue conserva el histórico, arranca en cero y mantiene la autoría de los platos', async () => {
  const aislada = new Miniflare({ modules:true,script:'export default { fetch(){return new Response();} }',
    compatibilityDate:'2026-07-30',d1Databases:['DB'] });
  try {
    const previa = await aislada.getD1Database('DB');
    const ejecutar = async (path: string) => previa.exec((await readFile(path,'utf8')).replace(/--[^\n]*/g,'').replaceAll('\n',' '));
    const archivos = (await readdir('migrations')).filter(f => f.endsWith('.sql') && f<'0010').sort();
    for (const file of archivos) await ejecutar('migrations/'+file);
    await ejecutar('scripts/seed.sql');
    await previa.exec("INSERT INTO platos(id,restaurante_id,nombre,nombre_normalizado,creado_por) VALUES('anterior','el-volante','Ración','racion','manoel'); INSERT INTO opiniones(plato_id,perfil_id,foto_clave,valoracion,comentario,solicitud_id) VALUES('anterior','manoel','foto',90,'Buena','antigua');");
    const original = await previa.prepare('SELECT * FROM opiniones').first();
    await ejecutar('migrations/0010_pringue.sql');
    assert.deepEqual(await previa.prepare('SELECT * FROM opiniones').first(),original);
    assert.equal(await previa.prepare("SELECT autor_nombre FROM platos WHERE id='anterior'").first('autor_nombre'),'manoel');
    assert.equal(await previa.prepare('SELECT COUNT(*) total FROM pringue').first('total'),0);
    await previa.exec("UPDATE opiniones SET comentario='Editada después';");
    assert.equal(await previa.prepare('SELECT COUNT(*) total FROM pringue').first('total'),0);
    assert.deepEqual((await previa.prepare('PRAGMA foreign_key_check').all()).results,[]);
  } finally { await aislada.dispose(); }
});

test('Pringue de valoraciones: saldo mínimo, visitas, privacidad, revisión y reintentos', async () => {
  const autor = await newMember('pringue-visitas');
  const otro = await newMember('pringue-otra-mesa');
  const ficha = (await (await create('Ración de la plancha',otro)).json() as {plato:{id:string}}).plato.id;
  const endpoint = '/api/platos/'+ficha+'/opiniones';
  assert.equal((await request(pringuePath)).status,401);
  assert.equal((await request(pringuePath+'?perfil='+autor,undefined,otro)).status,403);
  const postReview = (body: FormData) => request(endpoint,{method:'POST',body},autor);
  assert.equal((await postReview(form(autor,'12',jpeg,'image/jpeg',''))).status,400);
  assert.equal((await cuentaPringue(autor)).saldo,0);
  const primera = form(autor,'12',jpeg,'image/jpeg','Me llegó fría.');
  const response = await postReview(primera);
  assert.equal(response.status,200);
  const { opinion } = await response.json() as {opinion:{id:number}};
  assert.equal((await postReview(primera)).status,200);
  assert.equal((await request(endpoint+'/'+opinion.id,{method:'PUT',body:form(autor,'15')},autor)).status,200);
  assert.equal((await cuentaPringue(autor)).saldo,2);
  const publicPerfil = async () => (await (await request('/api/perfiles/'+autor)).json()) as Record<string,unknown>;
  assert.deepEqual((await publicPerfil()).nivel_pringue, {numero:2,titulo:'Pinche del pan'});
  const original = (await detail(ficha)).opiniones[0];
  assert.deepEqual(original.nivel_pringue,{numero:2,titulo:'Pinche del pan'});

  const adminReview = '/api/admin/opiniones/'+opinion.id;
  const motivo = 'La foto corresponde a otro plato.';
  const invalidar = (version: number, actor = 'alexandre', reason = motivo) =>
    request(adminReview+'/invalidar',jsonPost({motivo:reason,version}),actor);
  assert.equal((await invalidar(0,otro)).status,403);
  assert.equal((await invalidar(0,'alexandre',' ')).status,400);
  assert.equal((await request(adminReview+'/pringue',undefined,'alexandre')).status,200);
  assert.equal((await invalidar(0)).status,200);
  assert.equal((await invalidar(0)).status,200);
  const invalidada = await cuentaPringue(autor);
  assert.equal(invalidada.saldo,0);
  assert.equal(invalidada.nivel.numero,1);
  assert.equal(invalidada.incidencias.length,1);
  const [incidencia] = invalidada.incidencias;
  assert.equal(incidencia.motivo,motivo);
  assert.equal(JSON.stringify(await publicPerfil()).includes(motivo),false);
  assert.equal(JSON.stringify(await detail(ficha)).includes(motivo),false);
  assert.equal((await cuentaPringue(otro)).incidencias.length,0);
  const recurso = pringuePath+'/'+incidencia.id+'/revision';
  assert.equal((await request(recurso,jsonPost({perfil_id:otro,version:incidencia.version}),otro)).status,404);
  assert.equal((await request(recurso,jsonPost({perfil_id:autor,version:incidencia.version}),autor)).status,200);
  const bandeja = '/api/admin/pringue/incidencias';
  assert.equal((await request(bandeja,undefined,autor)).status,403);
  const pendientes = await (await request(bandeja,undefined,'alexandre')).json() as {incidencias:CuentaPringue['incidencias']};
  assert.equal(pendientes.incidencias.find(i => i.id===incidencia.id)?.revision,'solicitada');
  assert.equal((await postReview(form(autor,'80',jpeg,'image/jpeg','Volví otro día.'))).status,200);
  assert.equal((await cuentaPringue(autor)).saldo,2);

  const decidir = (version: number, decision: string) => request(bandeja+'/'+incidencia.id,jsonPost({version,decision}));
  assert.equal((await decidir(incidencia.version,'mantener')).status,200);
  assert.equal((await cuentaPringue(autor)).incidencias[0].revision,'confirmada');
  assert.equal((await decidir(incidencia.version,'rectificar')).status,409);
  assert.equal((await decidir(incidencia.version+1,'rectificar')).status,200);
  assert.equal((await decidir(incidencia.version+1,'rectificar')).status,200);
  assert.equal((await invalidar(0)).status,409);
  const final = await cuentaPringue(autor);
  assert.equal(final.saldo,4);
  assert.deepEqual(final.incidencias,[]);
  assert.equal((await invalidar(incidencia.version+2)).status,200);
  assert.equal((await cuentaPringue(autor)).saldo,2);
  const segunda = form(autor,'75',jpeg,'image/jpeg','Nueva ración en la mesa.');
  const otra = await (await postReview(segunda)).json() as {opinion:{id:number}};
  assert.equal((await cuentaPringue(autor)).saldo,4);
  assert.equal((await request('/api/admin/opiniones/'+otra.opinion.id+'/invalidar',jsonPost({version:0,motivo}))).status,200);
  assert.equal((await cuentaPringue(autor)).saldo,1);
  // An old opinion without an award can receive a new incident. Rectification
  // cancels the deduction without granting points for its historical creation.
  const antigua = await db.prepare('INSERT INTO opiniones(plato_id,perfil_id,foto_clave,valoracion,solicitud_id) VALUES(?,?,?,?,?) RETURNING id')
    .bind(ficha,autor,'foto-anterior',80,'pringue-historica').first<{id:number}>();
  const antes = await cuentaPringue(autor);
  assert.equal((await request('/api/admin/opiniones/'+antigua!.id+'/invalidar',jsonPost({version:0,motivo}))).status,200);
  const historica = await cuentaPringue(autor);
  assert.equal(historica.saldo,0);
  const caso = historica.incidencias[0];
  assert.equal((await request(bandeja+'/'+caso.id,jsonPost({version:caso.version,decision:'rectificar'}))).status,200);
  assert.equal((await cuentaPringue(autor)).saldo,antes.saldo);
});

async function threadFixture(nombre: string, author = 'alexandre') {
  const created = await create(nombre);
  assert.equal(created.status, 201);
  const { plato } = await created.json() as { plato: { id: string } };
  const path = `/api/platos/${plato.id}/opiniones`;
  const otherDish = await create(nombre + ' en otra ficha');
  assert.equal(otherDish.status, 201);
  const other = await otherDish.json() as { plato: { id: string } };
  const ids = [];
  for (const score of ['65', '85']) {
    const response = await request(path, { method: 'POST', body: form(author, score, jpeg) }, author);
    assert.equal(response.status, 200);
    ids.push((await response.json() as { opinion: { id: number } }).opinion.id);
  }
  const wrongDish = `/api/platos/${other.plato.id}/opiniones/${ids[0]}`;
  return { dishId: plato.id, original: `${path}/${ids[0]}`, sibling: `${path}/${ids[1]}`, originalId: ids[0], wrongDish };
}

test('Cada respuesta avisa una sola vez al autor y a quienes ya hablaron en ese hilo, con destino exacto', async () => {
  const owner = await newMember('avisos-hilo-autora');
  const first = await newMember('avisos-hilo-primera');
  const next = await newMember('avisos-hilo-siguiente');
  const watcher = await newMember('avisos-hilo-otra-valoracion');
  const created = await create('Plato con avisos de respuestas');
  const { plato } = await created.json() as { plato: { id: string } };
  const path = '/api/platos/' + plato.id + '/opiniones';
  async function review(author: string) {
    const saved = await request(path, { method: 'POST', body: form(author, '78', jpeg) }, author);
    assert.equal(saved.status, 200);
    return (await saved.json() as { opinion: { id: number } }).opinion.id;
  }
  const original = await review(owner);
  const sibling = await review(watcher);
  async function reply(person: string, texto: string, solicitud_id: string = crypto.randomUUID(), opinion = original) {
    const result = await request(path + '/' + opinion + '/respuestas', jsonPost({ texto, solicitud_id, perfil_id: person }), person);
    assert.equal(result.status, 200);
    return (await result.json() as SavedReply).respuesta.id;
  }
  const repliesFor = async (person: string) => (await inboxFor(person)).avisos.filter(n => n.tipo === 'respuesta');
  const mute = (method: 'PUT' | 'DELETE') => request(inboxPath + '/silencios/' + plato.id,
    { ...jsonPost({ perfil_id: first }), method }, first);
  const token = crypto.randomUUID();
  const [one, repeated] = await Promise.all([reply(first, '¿Qué lleva?', token), reply(first, '¿Qué lleva?', token)]);
  assert.equal(one, repeated);
  assert.deepEqual((await repliesFor(owner)).map(n => [n.respuesta_id, n.opinion_id, n.autor]), [[one, original, first]]);
  assert.deepEqual(await repliesFor(first), []);
  assert.deepEqual(await repliesFor(watcher), []);
  await reply(owner, 'Lleva ajo.');
  const two = await reply(next, '¿Se puede pedir sin ajo?');
  const seenByOwner = await repliesFor(owner);
  assert.deepEqual(seenByOwner.map(n => n.respuesta_id), [two, one]);
  const notices = await repliesFor(first);
  assert.equal(notices.length, 2);
  assert.equal(notices[0].respuesta_id, two);
  assert.deepEqual(await repliesFor(next), []);
  assert.deepEqual(await repliesFor(watcher), []);
  assert.equal((await openNotice(watcher, seenByOwner[0].id)).status, 404);
  assert.deepEqual(await (await openNotice(owner, seenByOwner[0].id)).json(),
    { destino: '/platos/' + plato.id + '/opiniones/' + original + '/hilo/respuestas/' + two });
  assert.deepEqual((await repliesFor(owner)).map(n => [n.respuesta_id, n.nueva]), [[two, false], [one, true]]);
  assert.ok((await inboxFor(owner)).avisos.some(n => n.tipo === 'valoracion' && n.nueva));
  assert.ok((await repliesFor(first))[0].nueva);
  assert.equal((await mute('PUT')).status, 200);
  await reply(owner, 'Sí, se puede.');
  assert.deepEqual((await repliesFor(first)).map(n => n.nueva), [false, false]);
  assert.equal((await mute('DELETE')).status, 200);
  const latest = await reply(owner, 'Acabo de confirmarlo.');
  assert.equal((await repliesFor(first))[0].respuesta_id, latest);
  await reply(next, 'Esta es otra conversación.', crypto.randomUUID(), sibling);
  assert.equal((await repliesFor(watcher))[0].opinion_id, sibling);
  assert.equal((await repliesFor(first))[0].respuesta_id, latest);
  assert.deepEqual((await repliesFor(owner)).map(n => n.respuesta_id), [two, one]);
});

test('Hilos de valoraciones: autoría, lectura pública, reintentos y conservación de las notas', async () => {
  const member = await newMember('participante-hilo');
  const { dishId, original, sibling, originalId, wrongDish } = await threadFixture('Plato con conversación');
  const before = await detail(dishId);
  const balances = () => Promise.all(['alexandre', member].map(cuentaPringue));
  const initialBalances = await balances();
  const path = original + '/respuestas';
  const read = async (target: string) => {
    const response = await request(target);
    assert.equal(response.status, 200);
    return await response.json() as ReviewThreadData;
  };
  const send = (text: unknown, token: string = crypto.randomUUID(), actor: string | null = member, claim = member, target = path) =>
    request(target, jsonPost({ texto: text, solicitud_id: token, perfil_id: claim }), actor);
  const empty = await read(path);
  assert.deepEqual(empty.respuestas, []);
  assert.equal(empty.total_respuestas, 0);
  assert.equal((await send('Sin sesión', undefined, null)).status, 401);
  assert.equal((await send('Con otra firma', undefined, member, 'alexandre')).status, 403);
  for (const invalid of ['', ' \t\n ', null, 'x'.repeat(501)]) {
    assert.equal((await send(invalid)).status, 400);
  }
  assert.equal((await send('Sin clave válida', 'una-clave-no-valida')).status, 400);
  const wrongDishPath = wrongDish + '/respuestas';
  assert.equal((await request(wrongDishPath)).status, 404);
  assert.equal((await send('Otra ficha', undefined, member, member, wrongDishPath)).status, 404);

  const token = crypto.randomUUID();
  const text = '¿Lo volverías a pedir?';
  const attempted = await Promise.all([send(text, token), send(text, token)]);
  const replies: ReviewReply[] = [];
  for (const response of attempted) {
    assert.ok(response.ok, String(response.status));
    const body = await response.json() as SavedReply;
    assert.equal(body.total_respuestas, 1);
    replies.push(body.respuesta);
  }
  assert.deepEqual(replies[0], replies[1]);
  assert.equal(replies[0].nombre_visible, member);
  assert.equal(replies[0].texto, text);
  assert.equal(typeof replies[0].id, 'number');
  assert.ok(Number.isFinite(Date.parse(replies[0].creada_en)));
  assert.equal((await send('Cambio accidental', token)).status, 409);
  assert.equal((await send(text, token, 'alexandre', 'alexandre')).status, 409);
  assert.equal((await send(text, token, member, member, sibling + '/respuestas')).status, 409);
  const boundary = '🥓'.repeat(500);
  const replyByAuthor = await send(boundary, undefined, 'alexandre', 'alexandre');
  assert.ok(replyByAuthor.ok, String(replyByAuthor.status));
  const thread = await read(path);
  assert.deepEqual(thread.respuestas.map(r => [r.nombre_visible, r.texto]), [[member, text], ['Alexandre', boundary]]);
  assert.equal(thread.total_respuestas, 2);
  for (const reply of thread.respuestas) {
    assert.deepEqual(Object.keys(reply).sort(), ['creada_en', 'id', 'nombre_visible', 'texto']);
  }
  assert.deepEqual(await read(sibling + '/respuestas'), empty);
  const after = await detail(dishId);
  const originalIndex = before.opiniones.findIndex((opinion: { id: number }) => opinion.id === originalId);
  const expected = structuredClone(before);
  expected.opiniones[originalIndex].interaccion.total_respuestas = 2;
  assert.deepEqual(after, expected);
  assert.equal(after.plato.media, 75);
  assert.equal(after.plato.total, 2);
  assert.deepEqual(await balances(), initialBalances);

  const voting = { ...jsonPost({ perfil_id: member, voto: 1 }), method: 'PUT' };
  assert.equal((await request(original + '/voto', voting, member)).status, 200);
  const remove = { ...jsonPost({ nombre_confirmado: member }), method: 'DELETE' };
  assert.equal((await request('/api/personas/' + member, remove)).status, 200);
  assert.equal((await send('Cuenta eliminada')).status, 401);
  const archived = await read(path);
  assert.deepEqual(archived.respuestas[0], { ...thread.respuestas[0], nombre_visible: 'Persona eliminada' });
  assert.deepEqual(archived.respuestas[1], thread.respuestas[1]);
  assert.deepEqual(await detail(dishId), expected);
});

test('Votos de valoraciones: un voto por perfil, cambio, retirada y selección privada', async () => {
  const author = await newMember('autor-de-los-votos');
  const first = await newMember('primer-voto');
  const second = await newMember('segundo-voto');
  const { dishId, original, sibling, originalId, wrongDish } = await threadFixture('Plato para votar', author);
  const balances = () => Promise.all([author, first, second].map(cuentaPringue));
  const initialBalances = await balances();
  assert.equal(initialBalances[0].saldo, 4);
  const before = await detail(dishId);
  const vote = (value: unknown, actor: string | null, claim: string, review = original) =>
    request(review + '/voto', { ...jsonPost({ perfil_id: claim, voto: value }), method: 'PUT' }, actor);
  const setVote = async (value: number, actor: string, positivos: number, negativos: number, saldo: number) => {
    const response = await vote(value, actor, actor);
    assert.equal(response.status, 200);
    const { numero, titulo } = progreso(saldo).nivel;
    assert.deepEqual(await response.json(), { positivos, negativos, mi_voto: value, nivel_autor: { numero, titulo } });
    assert.equal((await cuentaPringue(author)).saldo, saldo);
  };
  assert.equal((await vote(1, null, first)).status, 401);
  assert.equal((await vote(1, first, second)).status, 403);
  for (const invalid of [2, -2, 0.5, '1', null]) assert.equal((await vote(invalid, first, first)).status, 400);
  assert.equal((await vote(1, first, first, wrongDish)).status, 404);
  await Promise.all([setVote(1, first, 1, 0, 5), setVote(1, first, 1, 0, 5)]);
  await setVote(1, author, 2, 0, 6);
  const titleAtSix = { numero: 3, titulo: 'Pinche de barra' };
  assert.deepEqual((await detail(dishId)).opiniones.map((o: { nivel_pringue: unknown }) => o.nivel_pringue), [titleAtSix, titleAtSix]);
  const publicProfile = await request('/api/perfiles/' + author);
  assert.deepEqual((await publicProfile.json() as { nivel_pringue: unknown }).nivel_pringue, titleAtSix);
  await setVote(0, author, 1, 0, 5);
  await setVote(-1, second, 1, 1, 4);
  for (const [actor, expected] of [[null, 0], [first, 1], [second, -1]] as const) {
    const response = await request('/api/platos/' + dishId, undefined, actor);
    assert.equal(response.status, 200);
    const { opiniones } = await response.json() as { opiniones: { id: number; interaccion: ReviewInteraction }[] };
    assert.deepEqual(opiniones.find(o => o.id === originalId)?.interaccion,
      { positivos: 1, negativos: 1, mi_voto: expected, total_respuestas: 0 });
    assert.deepEqual(opiniones.find(o => o.id !== originalId)?.interaccion,
      { positivos: 0, negativos: 0, mi_voto: 0, total_respuestas: 0 });
  }
  await setVote(-1, first, 0, 2, 2);
  await setVote(0, first, 0, 1, 3);
  await setVote(0, first, 0, 1, 3);
  assert.equal((await vote(1, first, first, sibling)).status, 200);
  await setVote(0, second, 0, 0, 5);
  assert.equal((await vote(0, first, first, sibling)).status, 200);
  assert.deepEqual(await detail(dishId), before);
  assert.deepEqual(await balances(), initialBalances);
  const removeAuthor = { ...jsonPost({ nombre_confirmado: author }), method: 'DELETE' };
  assert.equal((await request('/api/personas/' + author, removeAuthor)).status, 200);
  const anonymousVote = await vote(1, first, first);
  assert.equal(anonymousVote.status, 200);
  assert.deepEqual(await anonymousVote.json(), { positivos: 1, negativos: 0, mi_voto: 1 });
});

test('Pringue de votos: la migración conserva el histórico, cuenta los votos anteriores y evita deuda a cero', async () => {
  const isolated = new Miniflare({ modules: true, script: 'export default {}',
    compatibilityDate: '2026-07-30', d1Databases: ['DB'] });
  try {
    const previous = await isolated.getD1Database('DB');
    const applyFile = async (path: string) => previous.exec((await readFile(path, 'utf8')).replace(/--[^\n]*/g, '').replaceAll('\n', ' '));
    const previousMigrations = (await readdir('migrations')).filter(f => f.endsWith('.sql') && f < '0013').sort();
    for (const file of previousMigrations) await applyFile('migrations/' + file);
    await applyFile('scripts/seed.sql');
    await previous.exec(`INSERT INTO platos(id,restaurante_id,nombre,nombre_normalizado,creado_por) VALUES('base','el-volante','Ración','racion','alexandre');
      INSERT INTO opiniones(plato_id,perfil_id,foto_clave,valoracion,solicitud_id) VALUES('base','manoel','foto',90,'historica');
      INSERT INTO votos_opinion(opinion_id,perfil_id,voto) VALUES(1,'jorge',1);`.replaceAll('\n', ' '));
    const historical = await previous.prepare('SELECT * FROM pringue ORDER BY id').all();
    await applyFile('migrations/0013_pringue_votos.sql');
    assert.deepEqual((await previous.prepare('SELECT * FROM pringue ORDER BY id').all()).results, historical.results);
    const balance = async () => (await leerPringue(previous, 'manoel')).saldo;
    assert.equal(await balance(), 1);
    await previous.prepare("UPDATE votos_opinion SET voto=-1 WHERE opinion_id=1 AND perfil_id='jorge'").run();
    assert.equal(await balance(), 0);
    await previous.exec("INSERT INTO platos(id,restaurante_id,nombre,nombre_normalizado,creado_por) VALUES('posterior','el-volante','Otro','otro','manoel');");
    assert.equal(await balance(), 1);
    await previous.exec("INSERT INTO votos_opinion(opinion_id,perfil_id,voto) VALUES(1,'gabriel',-1);");
    assert.equal(await balance(), 0);
    await previous.exec("INSERT INTO opiniones(plato_id,perfil_id,foto_clave,valoracion,comentario,solicitud_id) VALUES('base','manoel','otra',80,'Volví','nueva');");
    assert.equal(await balance(), 2);
    await previous.exec("DELETE FROM votos_opinion WHERE perfil_id='gabriel';");
    assert.equal(await balance(), 3);
    assert.deepEqual((await previous.prepare('PRAGMA foreign_key_check').all()).results, []);
  } finally { await isolated.dispose(); }
});

test('Los títulos se seleccionan desde la sesión propia y solo se publican las concesiones',async()=>{
  const owner=await newMember('titular-titulo'),other=await newMember('visitante-titulo');
  const grant=await db.prepare(`INSERT INTO titulos_ganados(perfil_id,clave,contexto,lugar) VALUES(?,'catedra','prueba-firma','Cachopo') RETURNING id`).bind(owner).first<{id:number}>();
  assert.ok(grant);
  const path='/api/mi-perfil/titulos';
  const choose=(actor:string, firma:unknown,claim=actor)=>request(path,{...jsonPost({perfil_id:claim,firma}),method:'PUT'},actor);
  assert.equal((await request(path)).status,401);
  assert.equal((await choose(other,grant.id)).status,400);
  assert.equal((await choose(other,grant.id,owner)).status,403);
  assert.equal((await choose(owner,grant.id)).status,200);
  const mine=await (await request(path,undefined,owner)).json() as import('../shared/titulos').MisTitulos;
  assert.equal(mine.catalogo.length,14);assert.equal(mine.firma,grant.id);
  const perfil=async()=>await (await request('/api/perfiles/'+owner)).json() as import('../shared/domain').PublicProfile;
  const publicView=await perfil();
  assert.equal(publicView.firma?.titulo,'La Cátedra del Cachopo');assert.equal('catalogo' in publicView,false);
  assert.ok(publicView.titulos?.some(g=>g.id===grant.id));
  await choose(owner,'nombre');assert.equal((await perfil()).firma,null);
  await choose(owner,'pringue');assert.equal((await perfil()).firma,undefined);
});

test('La guía pública ofrece todas las reglas sin exponer el progreso ni las firmas privadas', async () => {
  const expected = await db.prepare('SELECT clave,nombre,regla FROM titulos_catalogo ORDER BY rowid').all();
  for (const actor of [null, 'alexandre']) {
    const response = await request('/api/titulos', undefined, actor);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {catalogo: expected.results});
  }
  assert.equal((await request('/api/mi-perfil/titulos')).status, 401);
  assert.notEqual((await request('/api/titulos', jsonPost({}))).status, 200);
});

test('El interruptor del Pringue conserva el saldo, las firmas y los títulos ganados',async()=>{
  const admin = await newMember('admin-interruptor');
  const owner = await newMember('titular-interruptor');
  await db.prepare('UPDATE accesos SET administrador=1 WHERE perfil_id=?').bind(admin).run();
  const toggle = (activo: unknown, actor: string|null=admin) => request('/api/admin/ajustes/pringue',
    {...jsonPost({activo}),method:'PUT'},actor);
  const own = async () => (await (await request('/api/mi-perfil/titulos',undefined,owner)).json()) as import('../shared/titulos').MisTitulos;
  const choose=(firma:unknown)=>request('/api/mi-perfil/titulos',{...jsonPost({perfil_id:owner,firma}),method:'PUT'},owner);
  const config = async () => (await (await request('/api/config')).json()) as import('../shared/domain').Config;
  assert.equal((await toggle(false,null)).status,401);
  assert.equal((await toggle(false,owner)).status,403);
  assert.equal((await toggle('false')).status,400);
  assert.ok((await config()).pringue_activo);
  assert.equal((await toggle(false)).status,200);
  assert.equal((await config()).pringue_activo,false);
  try {
    assert.equal((await request('/api/mi-perfil/pringue',undefined,owner)).status,404);
    assert.equal((await request('/api/admin/pringue/incidencias',undefined,admin)).status,404);
    assert.equal((await choose('pringue')).status,409);
    assert.equal((await own()).firma,'nombre');
    const saved=await create('Plato del interruptor',owner);
    const {plato}=await saved.json() as {plato:{id:string}};
    const review=await save(owner,'80',jpeg,undefined,'image/jpeg','Comentario del titular',plato.id);
    assert.equal(review.status,200);
    const opinion=(await detail(plato.id)).opiniones[0];
    assert.equal(opinion.nivel_pringue,undefined);
    const vote=await request('/api/platos/'+plato.id+'/opiniones/'+opinion.id+'/voto',
      {...jsonPost({perfil_id:admin,voto:1}),method:'PUT'},admin);
    const result=await vote.json() as {positivos:number;nivel_autor?:unknown};
    assert.equal(result.positivos,1);assert.equal(result.nivel_autor,undefined);
    assert.equal((await toggle(true)).status,200);
    assert.equal((await own()).firma,'pringue');
    const balance=await (await request('/api/mi-perfil/pringue',undefined,owner)).json() as CuentaPringue;
    assert.equal(balance.saldo,4);
    assert.ok((await detail(plato.id)).opiniones[0].nivel_pringue);
    const grant=await db.prepare("INSERT INTO titulos_ganados(perfil_id,clave,contexto,lugar) VALUES(?,'catedra','prueba','Cachopo') RETURNING id").bind(owner).first<{id:number}>();
    assert.ok(grant);
    assert.equal((await toggle(false)).status,200);
    assert.equal((await choose(grant.id)).status,200);
    assert.equal((await own()).firma,grant.id);
    assert.equal((await detail(plato.id)).opiniones[0].firma.titulo,'La Cátedra del Cachopo');
    assert.equal((await toggle(true)).status,200);
    assert.equal((await own()).firma,grant.id);
  } finally { await toggle(true); }
});
