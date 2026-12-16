import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readdir, readFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { Log, LogLevel, Miniflare } from 'miniflare';
import { pinVerifier } from '../shared/pin';
import { serviceDate, type DailyMenuSnapshot } from '../shared/menu';

let mf: Miniflare;
let db: Awaited<ReturnType<Miniflare['getD1Database']>>;
const cookies = new Map<string,string>();
async function api(path: string, body?: object, actor = 'alexandre', method = body ? 'POST' : 'GET') {
  const cookie = cookies.get(actor);
  return mf.dispatchFetch('http://localhost' + path, {
    method, headers: { ...(cookie ? { Cookie: cookie } : {}), 'Content-Type':'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
}
interface AdminDish { id: string; nombre: string; restaurante_id: string; archivado: number; total_opiniones: number }
interface AdminRestaurant { id: string; nombre: string; archivado: number; total_platos: number; total_opiniones: number }
async function catalog() {
  const response = await api('/api/admin/catalogo');
  assert.equal(response.status, 200);
  return (await response.json()) as { restaurantes: AdminRestaurant[]; platos: AdminDish[] };
}
async function newRestaurant(name: string) {
  const response = await api('/api/admin/restaurantes', { nombre: name });
  assert.equal(response.status, 201);
  return ((await response.json()) as {id: string}).id;
}
async function addDish(id: string, restaurant: string, name: string) {
  await db.prepare('INSERT INTO platos(id,restaurante_id,nombre,nombre_normalizado,creado_por) VALUES(?,?,?,?,?)')
    .bind(id, restaurant, name, name.toLowerCase(), 'manoel').run();
}
async function addReview(dish: string, request: string) {
  await db.prepare('INSERT INTO opiniones(plato_id,perfil_id,foto_clave,valoracion,solicitud_id) VALUES(?,?,?,?,?)')
    .bind(dish, 'manoel', crypto.randomUUID(), 90, request).run();
}
before(async () => {
  const bundle = await build({ entryPoints:['worker/index.ts'], bundle:true, write:false, format:'esm', platform:'browser' });
  mf = new Miniflare({ modules:true, script:bundle.outputFiles[0].text, compatibilityDate:'2026-07-30',
    bindings:{ RESTAURANT_ID:'el-volante' }, d1Databases:['DB'], r2Buckets:['PHOTOS'], log:new Log(LogLevel.ERROR) });
  db = await mf.getD1Database('DB');
  const migrations = (await readdir('migrations')).filter(f => f.endsWith('.sql')).sort();
  for (const file of [...migrations.map(f => 'migrations/' + f), 'scripts/seed.sql']) {
    await db.exec((await readFile(file, 'utf8')).replace(/--[^\n]*/g, '').replaceAll('\n',' '));
  }
  for (const id of ['alexandre','manoel']) {
    await db.prepare('INSERT INTO accesos(perfil_id,verificador,administrador) VALUES(?,?,?)')
      .bind(id, await pinVerifier('123'), Number(id === 'alexandre')).run();
    const response = await api('/api/sesion', { perfil_id:id, pin:'123' }, '');
    assert.equal(response.status,200);
    cookies.set(id,response.headers.get('set-cookie')!.split(';')[0]);
  }
});
after(async () => { await mf?.dispose(); });

test('Solo la administración consulta y modifica su catálogo', async () => {
  for (const [actor, status] of [['',401], ['manoel',403]] as const) {
    assert.equal((await api('/api/admin/catalogo', undefined, actor)).status, status);
    assert.equal((await api('/api/admin/restaurantes', {nombre:'Local'}, actor)).status, status);
  }
  await db.exec("INSERT INTO grupos(id,nombre) VALUES('ajeno','Otro grupo'); INSERT INTO restaurantes(id,nombre,grupo_id) VALUES('fuera','Fuera','ajeno');");
  assert.equal((await api('/api/admin/restaurantes/fuera/nombre', {nombre:'Cambiar'})).status, 404);
  assert.equal((await api('/api/admin/restaurantes/fuera/eliminar', {nombre_esperado:'Fuera',total_opiniones:0,total_platos:0})).status,409);
  assert.ok(!(await catalog()).restaurantes.some(r => r.id === 'fuera'));
});

test('El restaurante se crea, cambia de nombre y se recupera con sus platos archivados individualmente', async () => {
  const id = await newRestaurant('  Venta de   arriba  ');
  const path = '/api/admin/restaurantes/' + id;
  assert.equal((await api('/api/admin/restaurantes', {nombre:'Venta de arriba'})).status,409);
  assert.equal((await api(path + '/nombre', {nombre:'Restaurante El Volante'})).status,409);
  assert.equal((await api(path + '/nombre', {nombre:'Venta nueva'})).status,200);
  await addDish('ensalada', id, 'Ensalada');
  const dish = '/api/admin/platos/ensalada';
  assert.equal((await api(dish + '/archivar', {})).status,200);
  assert.equal((await api(path + '/archivar', {})).status,200);
  assert.equal((await catalog()).restaurantes.find(r => r.id===id)?.archivado,1);
  assert.equal((await api(path + '/restaurar', {})).status,200);
  assert.equal((await catalog()).platos.find(p => p.id==='ensalada')?.archivado,1);
  assert.equal((await api(dish + '/restaurar', {})).status,200);
  assert.equal((await api(dish + '/nombre', {nombre:' Ensalada   mixta '})).status,200);
  assert.deepEqual((await catalog()).platos.find(p => p.id==='ensalada'),{
    id:'ensalada', nombre:'Ensalada mixta', restaurante_id:id, archivado:0, total_opiniones:0,
  });
});

test('La fusión conserva cada opinión, foto, alias y aparición del menú, y rechaza destinos ajenos o archivados', async () => {
  const restaurant = await newRestaurant('Casa de la tortilla');
  await addDish('origen', restaurant, 'Tortilla');
  await addDish('destino', restaurant, 'Tortilla de patatas');
  await addDish('otro-destino', 'el-volante', 'Otro');
  await addReview('origen','visita-1');
  await addReview('destino','visita-2');
  const snapshot = () => db.prepare("SELECT id,perfil_id,foto_clave,valoracion,creada_en,solicitud_id FROM opiniones WHERE plato_id IN ('origen','destino') ORDER BY id").all();
  const original = (await snapshot()).results;
  await db.prepare('INSERT INTO platos_alias VALUES(?,?,?,?)').bind(restaurant,'de patata','De patata','origen').run();
  await db.prepare('INSERT INTO menus_dia(restaurante_id,fecha,revision) VALUES(?,?,?)').bind(restaurant,serviceDate(),'a'.repeat(64)).run();
  await db.prepare('INSERT INTO menu_platos VALUES(?,?,?,?,?)').bind(restaurant,serviceDate(),0,'De patata','origen').run();
  const path = '/api/admin/platos/origen/unir';
  assert.equal((await api(path,{destino_id:'origen'})).status,400);
  assert.equal((await api(path,{destino_id:'otro-destino'})).status,409);
  assert.equal((await api('/api/admin/platos/destino/archivar',{})).status,200);
  assert.equal((await api(path,{destino_id:'destino'})).status,409);
  assert.equal((await api('/api/admin/platos/destino/restaurar',{})).status,200);
  assert.equal((await api('/api/admin/platos/destino/nombre',{nombre:'De patata'})).status,409);
  assert.equal((await api(path,{destino_id:'destino'})).status,200);
  assert.deepEqual((await snapshot()).results,original);
  assert.equal((await catalog()).platos.find(p=>p.id==='destino')?.total_opiniones,2);
  assert.equal((await catalog()).platos.some(p=>p.id==='origen'),false);
  assert.deepEqual((await db.prepare("SELECT nombre FROM platos_alias WHERE plato_id='destino' ORDER BY nombre").all()).results,
    [{nombre:'De patata'},{nombre:'Tortilla'}]);
  assert.equal(await db.prepare('SELECT plato_id FROM menu_platos WHERE restaurante_id=?').bind(restaurant).first('plato_id'),'destino');
  assert.notEqual(await db.prepare('SELECT revision FROM menus_dia WHERE restaurante_id=?').bind(restaurant).first('revision'),'a'.repeat(64));
});

test('El borrado se detiene ante un cambio del resumen y luego elimina solo el contenido confirmado', async () => {
  const restaurant = await newRestaurant('Venta histórica');
  const local = '/api/admin/restaurantes/' + restaurant + '/eliminar';
  await addDish('sopa',restaurant,'Sopa');
  await addDish('caldo',restaurant,'Caldo');
  await addReview('sopa','sopa-1');
  await addReview('caldo','caldo-1');
  const dish = '/api/admin/platos/sopa/eliminar';
  const expected = {nombre_esperado:'Sopa',total_opiniones:1};
  await addReview('sopa','sopa-2');
  assert.equal((await api(dish,{})).status,400);
  assert.equal((await api(dish,expected)).status,409);
  assert.equal((await api(local,{nombre_esperado:'Venta histórica',total_opiniones:3,total_platos:1})).status,409);
  assert.equal((await catalog()).restaurantes.find(r=>r.id===restaurant)?.total_opiniones,3);
  assert.equal((await api(dish,{...expected,total_opiniones:2})).status,200);
  assert.equal((await catalog()).platos.some(p=>p.id==='sopa'),false);
  assert.equal((await api(local,{nombre_esperado:'Venta histórica',total_opiniones:1,total_platos:1})).status,200);
  assert.equal((await catalog()).restaurantes.some(r=>r.id===restaurant),false);
  assert.equal(await db.prepare("SELECT COUNT(*) n FROM opiniones WHERE solicitud_id IN ('sopa-1','sopa-2','caldo-1')").first('n'),0);
  const base = (await catalog()).restaurantes.find(r=>r.id==='el-volante')!;
  assert.equal((await api('/api/admin/restaurantes/el-volante/eliminar',{
    nombre_esperado:base.nombre,total_opiniones:base.total_opiniones,total_platos:base.total_platos,
  })).status,200);
  assert.ok((await catalog()).restaurantes.length > 0);
  assert.ok(await newRestaurant('Otra venta'));
});

test('El catálogo, el menú, el historial y las fotos reflejan los cambios administrativos', async () => {
  const local = await newRestaurant('Local de prueba de historial');
  const dish = 'plato-de-historial';
  await addDish(dish, local, 'Lentejas');
  await addReview(dish, 'historial-1');
  const photo = await db.prepare('SELECT foto_clave FROM opiniones WHERE plato_id=?').bind(dish).first<string>('foto_clave');
  assert.ok(photo);
  const photos = await mf.getR2Bucket('PHOTOS');
  await photos.put(photo + '/thumb.jpg', new Uint8Array([255,216,255,217]));
  const photoUrl = '/media/' + photo + '/thumb.jpg';
  const localUrl = '/api/restaurantes/' + local;
  const detailUrl = '/api/platos/' + dish;
  const menuUrl = localUrl + '/menu';
  const dishAdminUrl = '/api/admin/platos/' + dish;
  const localAdminUrl = '/api/admin/restaurantes/' + local;
  const lines = [{ nombre: 'Lentejas caseras', plato_id: dish }];
  const putMenu = (revision: string | null) => api(menuUrl, { fecha: serviceDate(), revision, platos: lines }, 'manoel', 'PUT');
  const readMenu = async () => (await api(menuUrl, undefined, '')).json() as Promise<DailyMenuSnapshot>;
  const withdraw = (revision: string | null) => api(menuUrl, { fecha: serviceDate(), revision }, 'manoel', 'DELETE');
  const aliasQuery = new URLSearchParams({ q: 'caseras lentej' }).toString();
  async function containsDish(url: string) {
    const response = await api(url, undefined, '');
    assert.equal(response.status, 200);
    const { platos } = await response.json() as { platos: { id: string }[] };
    return platos.some(p => p.id === dish);
  }
  assert.equal((await putMenu(null)).status, 200);
  const originalMenu = await readMenu();
  assert.deepEqual(originalMenu.platos, lines);
  assert.ok(await containsDish('/api/catalogo?' + aliasQuery));
  assert.ok(await containsDish(localUrl + '/platos?' + aliasQuery));
  assert.equal((await api(photoUrl, undefined, '')).status, 200);

  assert.equal((await api(dishAdminUrl + '/archivar', {})).status, 200);
  const archivedMenu = await readMenu();
  assert.notEqual(archivedMenu.revision, originalMenu.revision);
  assert.deepEqual(archivedMenu.platos, []);
  assert.equal(archivedMenu.publicado, true);
  assert.ok(!archivedMenu.catalogo.some(p => p.id === dish));
  assert.equal((await api(dishAdminUrl + '/archivar', {})).status, 200);
  assert.equal((await readMenu()).revision, archivedMenu.revision);
  const staleWithdrawal = await withdraw(originalMenu.revision);
  assert.equal(staleWithdrawal.status, 409);
  assert.equal((await staleWithdrawal.json() as { codigo?: string }).codigo, 'menu_cambiado');
  assert.equal((await putMenu(originalMenu.revision)).status, 409);
  assert.equal((await putMenu(archivedMenu.revision)).status, 409);
  assert.deepEqual(await readMenu(), archivedMenu);
  assert.ok(!await containsDish('/api/catalogo?' + aliasQuery));
  assert.ok(!await containsDish(localUrl + '/platos?' + aliasQuery));
  assert.ok(await containsDish(localUrl + '/platos?historial=1&' + aliasQuery));
  assert.equal((await api(detailUrl, undefined, '')).status, 200);
  assert.equal((await api(detailUrl + '/opiniones', {}, 'manoel')).status, 409);
  assert.equal((await api(photoUrl, undefined, '')).status, 200);

  assert.equal((await api(localAdminUrl + '/archivar', {})).status, 200);
  // The venue can no longer be edited, including from a menu left open before archiving it.
  assert.equal((await withdraw(archivedMenu.revision)).status, 409);
  assert.equal((await api(dishAdminUrl + '/restaurar', {})).status, 200);
  assert.equal((await api(menuUrl, undefined, '')).status, 409);
  assert.equal((await api(localUrl + '/platos', {nombre: 'Pan'}, 'manoel')).status, 409);
  assert.equal((await api(detailUrl + '/opiniones', {}, 'manoel')).status, 409);
  assert.ok(!await containsDish('/api/catalogo?' + aliasQuery));
  assert.equal((await api(localAdminUrl + '/restaurar', {})).status, 200);
  const beforeMerge = await readMenu();
  assert.deepEqual(beforeMerge.platos, lines);
  assert.ok(await containsDish('/api/catalogo?' + aliasQuery));

  await addDish('ficha-conservada', local, 'Lentejas con chorizo');
  assert.equal((await api(dishAdminUrl + '/unir', {destino_id: 'ficha-conservada'})).status, 200);
  const merged = await readMenu();
  assert.deepEqual(merged.platos, [{...lines[0], plato_id: 'ficha-conservada'}]);
  assert.notEqual(merged.revision, beforeMerge.revision);
  // Submitting the recovered draft or withdrawing from the old editor cannot undo a merge.
  assert.equal((await putMenu(beforeMerge.revision)).status, 409);
  assert.equal((await withdraw(beforeMerge.revision)).status, 409);
  assert.deepEqual(await readMenu(), merged);

  const searchMerged = async () => {
    const response = await api(localUrl + '/platos?' + aliasQuery, undefined, '');
    assert.equal(response.status, 200);
    const { platos } = await response.json() as { platos: { id: string; total: number; aliases: string[]; menu_fecha: string | null }[] };
    assert.deepEqual(platos.map(p => p.id), ['ficha-conservada']);
    assert.deepEqual([...platos[0].aliases].sort(), ['Lentejas', 'Lentejas caseras']);
    assert.equal(platos[0].total, 1);
    return platos[0];
  };
  assert.equal((await searchMerged()).menu_fecha, merged.fecha);
  // A menu with only archived dishes is still published and can be withdrawn.
  const destinationAdmin = '/api/admin/platos/ficha-conservada';
  assert.equal((await api(destinationAdmin + '/archivar', {})).status, 200);
  const hidden = await readMenu();
  assert.equal(hidden.publicado, true);
  assert.deepEqual(hidden.platos, []);
  const twoWithdrawals = await Promise.all([withdraw(hidden.revision), withdraw(hidden.revision)]);
  assert.deepEqual(twoWithdrawals.map(r => r.status), [200, 200]);
  const withdrawn = await readMenu();
  assert.notEqual(withdrawn.revision, merged.revision);
  assert.deepEqual(withdrawn.platos, []);
  assert.equal(withdrawn.publicado, false);
  assert.equal((await api(destinationAdmin + '/restaurar', {})).status, 200);
  assert.equal((await searchMerged()).menu_fecha, null);
  assert.deepEqual((await readMenu()).platos, []);
  assert.equal((await api(photoUrl, undefined, '')).status, 200);
  assert.equal((await api('/api/admin/platos/ficha-conservada/eliminar', {
    nombre_esperado: 'Lentejas con chorizo', total_opiniones: 1,
  })).status, 200);
  assert.equal((await api('/api/platos/ficha-conservada', undefined, '')).status, 404);
  assert.equal((await api(photoUrl, undefined, '')).status, 404);
  assert.deepEqual((await readMenu()).platos, []);
});

test('Solo el admin de la mesa puede borrar la visita confirmada y su hilo, incluso con Pringue apagado', async () => {
  const local = await newRestaurant('La mesa de prueba');
  const dish = 'visitas';
  await addDish(dish, local, 'Croquetas');
  const publish = async (value: number) => {
    const row = await db.prepare(`INSERT INTO opiniones(plato_id,perfil_id,foto_clave,valoracion,comentario,solicitud_id)
      VALUES(?,'manoel',?,?,'Muy buenas',?) RETURNING id,actualizada_en,foto_clave`)
      .bind(dish, crypto.randomUUID(), value, crypto.randomUUID()).first<{id:number; actualizada_en:string; foto_clave:string}>();
    return row!;
  };
  const first = await publish(60);
  const last = await publish(90);
  const photos = await mf.getR2Bucket('PHOTOS');
  for (const review of [first, last]) {
    await photos.put(review.foto_clave + '/thumb.jpg', new Uint8Array([255,216,255,217]));
  }
  const thread = '/api/platos/visitas/opiniones/' + last.id;
  assert.equal((await api(thread + '/respuestas', { perfil_id:'alexandre', texto:'¿Caseras?', solicitud_id:crypto.randomUUID() })).status,200);
  assert.equal((await api(thread + '/voto', { perfil_id:'alexandre', voto:1 }, 'alexandre', 'PUT')).status,200);
  const related = async (id: number) => {
    const counts = await db.batch<{n:number}>([
      ...['respuestas_opinion','votos_opinion','notificaciones'].map(table =>
        db.prepare(`SELECT count(*) n FROM ${table} WHERE opinion_id=?`).bind(id)),
      db.prepare("SELECT count(*) n FROM pringue WHERE tipo='valoracion' AND origen=?").bind(String(id)),
    ]);
    return counts.map(result => result.results[0].n);
  };
  const url = '/api/admin/opiniones/' + last.id + '/eliminar';
  const expected = { plato_id:dish, autor_id:'manoel', actualizada_en:last.actualizada_en };
  assert.equal((await api(url, expected, '')).status,401);
  assert.equal((await api(url, expected, 'manoel')).status,403);
  assert.equal((await api(url, {})).status,400);
  for (const change of [{ plato_id:'otro' }, { autor_id:'alexandre' }, { actualizada_en:'anterior' }]) {
    assert.equal((await api(url, { ...expected, ...change })).status,409);
  }
  assert.deepEqual(await related(last.id),[1,1,1,1]);
  const detail = async () => (await api('/api/platos/visitas')).json() as Promise<import('../shared/domain').Detail>;
  const photo = (key: string) => api('/media/' + key + '/thumb.jpg', undefined, '');
  assert.equal((await detail()).plato.media,75);
  assert.equal((await photo(last.foto_clave)).status,200);
  assert.equal((await api(url, expected)).status,200);
  assert.equal((await api(url, expected)).status,409);
  assert.deepEqual(await related(last.id),[0,0,0,0]);
  assert.deepEqual(await related(first.id),[0,0,0,1]);
  assert.equal((await api(thread + '/respuestas')).status,404);
  assert.equal((await photo(last.foto_clave)).status,404);
  assert.equal((await photo(first.foto_clave)).status,200);
  const after = await detail();
  assert.deepEqual(after.opiniones.map(o => o.id),[first.id]);
  assert.equal(after.plato.media,60);
  const home = await (await api('/api/catalogo')).json() as {platos: import('../shared/domain').Dish[]; ultimas_opiniones: {id:number}[]};
  const item = home.platos.find(p => p.id===dish)!;
  assert.equal(item.total,1);
  assert.equal(item.foto_clave,first.foto_clave);
  assert.equal(item.ultima_opinion_id,first.id);
  assert.ok(!home.ultimas_opiniones.some(o => o.id===last.id));
  assert.equal((await api('/api/admin/platos/visitas/archivar', {})).status,200);
  assert.equal((await api('/api/admin/opiniones/' + first.id + '/eliminar', { ...expected, actualizada_en:first.actualizada_en })).status,200);
  const empty = await detail();
  assert.equal(empty.plato.archivado,1);
  assert.equal(empty.plato.total,0);
  assert.equal(empty.plato.media,null);
  assert.equal(empty.plato.foto_clave,null);
  assert.deepEqual(empty.opiniones,[]);
});

test('El borrado no alcanza otra mesa aunque coincidan todos los datos de la valoración', async () => {
  await db.exec(`INSERT INTO grupos VALUES('vecinos','Vecinos'); INSERT INTO restaurantes(id,grupo_id,nombre) VALUES('bar','vecinos','Bar');
    INSERT INTO perfiles(id,grupo_id,nombre_visible) VALUES('vecina','vecinos','Vecina');
    INSERT INTO platos(id,restaurante_id,nombre,nombre_normalizado,creado_por) VALUES('pan','bar','Pan','pan','vecina');`.replaceAll('\n',' '));
  const other = await db.prepare(`INSERT INTO opiniones(plato_id,perfil_id,foto_clave,valoracion,comentario,solicitud_id)
    VALUES('pan','vecina','foto',90,'Crujiente','otra-mesa') RETURNING id,actualizada_en`).first<{id:number; actualizada_en:string}>();
  const response = await api('/api/admin/opiniones/' + other!.id + '/eliminar', {
    plato_id:'pan', autor_id:'vecina', actualizada_en:other!.actualizada_en,
  });
  assert.equal(response.status,409);
  assert.ok(await db.prepare("SELECT 1 FROM opiniones WHERE plato_id='pan'").first());
  assert.ok(await db.prepare("SELECT 1 FROM pringue WHERE perfil_id='vecina' AND tipo='valoracion'").first());
});
