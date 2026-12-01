import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { Miniflare, Log, LogLevel } from 'miniflare';
import sharp from 'sharp';
import { addProfileSql, addRestaurantSql, renameDishSql } from '../scripts/maintenance-sql';
import { newPin, pinVerifier } from '../shared/pin';
import { normalizeName, MAX_PHOTO_BYTES } from '../shared/domain';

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
    assert.deepEqual(await response.json(), { perfil: recipient, me_gusta: liked });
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
  assert.deepEqual(after.opiniones, [{ ...before.opiniones[0], perfil_id: author, nombre_visible: 'Persona eliminada',
    avatar_url: null, perfil_disponible: false }]);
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
