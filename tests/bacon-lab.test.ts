import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { build } from 'esbuild';
import { Log, LogLevel, Miniflare } from 'miniflare';
import type { LabPerson, LabPost } from '../shared/baconLab';
import { pinVerifier } from '../shared/pin';

const root = '/api/bacon-lab';
const sessions = new Map<string, string>();
let mf: Miniflare;
let db: Awaited<ReturnType<Miniflare['getD1Database']>>;

function api(actor: string, method: string, path: string, body?: object) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const cookie = sessions.get(actor);
  if (cookie) headers.Cookie = cookie;
  return mf.dispatchFetch('http://localhost' + path, { method, headers, body: body && JSON.stringify(body) });
}

async function applyFile(path: string) {
  const sql = await readFile(path, 'utf8');
  await db.exec(sql.replace(/--[^\n]*/g, '').replaceAll('\n', ' '));
}

async function list(actor = 'alexandre') {
  const response = await api(actor, 'GET', root);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('Cache-Control') ?? '', /no-store/);
  return ((await response.json()) as { publicaciones: LabPost[] }).publicaciones;
}

async function create(actor: string, path: string, body: object) {
  const response = await api(actor, 'POST', path, body);
  assert.equal(response.status, 201);
  return ((await response.json()) as { id: string }).id;
}

before(async () => {
  const bundle = await build({ entryPoints: ['worker/index.ts'], bundle: true, write: false, format: 'esm', platform: 'browser' });
  mf = new Miniflare({ modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2026-07-30',
    bindings: { RESTAURANT_ID: 'el-volante' }, d1Databases: ['DB'], r2Buckets: ['PHOTOS'], log: new Log(LogLevel.ERROR) });
  db = await mf.getD1Database('DB');
  const migrations = (await readdir('migrations')).filter(file => file.endsWith('.sql')).sort();
  const labMigration = '0014_bacon_lab.sql';
  for (const file of migrations.filter(file => file < labMigration)) await applyFile('migrations/' + file);
  await applyFile('scripts/seed.sql');
  const levels = { alexandre: 1, manoel: 2, jorge: 3, gabriel: 0 };
  for (const id of Object.keys(levels)) {
    await db.prepare('INSERT INTO accesos(perfil_id,verificador,administrador) VALUES(?,?,?)')
      .bind(id, await pinVerifier('123'), Number(id === 'gabriel')).run();
    const response = await api('', 'POST', '/api/sesion', { perfil_id: id, pin: '123' });
    assert.equal(response.status, 200);
    sessions.set(id, response.headers.get('Set-Cookie')!.split(';')[0]);
  }
  for (const file of migrations.filter(file => file >= labMigration)) await applyFile('migrations/' + file);
  assert.equal(await db.prepare('SELECT COUNT(*) FROM accesos WHERE lab_nivel=0').first('COUNT(*)'), 4);
  await applyFile('scripts/seed.sql');
  for (const [id, nivel] of Object.entries(levels)) {
    await db.prepare('UPDATE accesos SET lab_nivel=? WHERE perfil_id=?').bind(nivel, id).run();
  }
});
after(async () => { await mf?.dispose(); });

test('Los cinco temas iniciales pertenecen al sistema y el laboratorio es privado incluso para un administrador de la mesa', async () => {
  const initial = await list();
  assert.equal(initial.length, 5);
  assert.equal(new Set(initial.map(post => post.id)).size, 5);
  assert.ok(initial.every(post => post.tipo === 'idea' && post.autor === 'Sistema' && !post.autor_id));
  const postPath = root + '/publicaciones/' + encodeURIComponent(initial[0].id);
  for (const actor of ['', 'gabriel']) {
    const config = await (await api(actor, 'GET', '/api/config')).json() as { sesion: null | { id: string; administrador: boolean; lab_nivel?: number } };
    if (actor) assert.deepEqual([config.sesion?.id, config.sesion?.administrador], ['gabriel', true]);
    assert.equal(config.sesion?.lab_nivel, undefined);
    const missingPage = await (await api(actor, 'GET', '/api/ruta-inexistente')).text();
    for (const path of [root, root + '/exportar', root + '/personas']) {
      const denied = await api(actor, 'GET', path);
      assert.equal(denied.status, 404);
      assert.equal(await denied.text(), missingPage);
    }
    assert.equal((await api(actor, 'POST', root, { tipo: 'idea', titulo: 'x', contenido: 'y' })).status, 404);
    assert.equal((await api(actor, 'POST', postPath + '/comentarios', { contenido: 'x' })).status, 404);
    assert.equal((await api(actor, 'PUT', postPath, { titulo: 'x', contenido: 'y' })).status, 404);
    assert.equal((await api(actor, 'DELETE', postPath)).status, 404);
  }
  assert.equal((await list('jorge')).length, 5);
  const seedComment = { contenido: 'Comentario en una idea inicial', solicitud_id: crypto.randomUUID() };
  const commentPath = postPath + '/comentarios';
  const id = await create('jorge', commentPath, seedComment);
  assert.equal(await create('jorge', commentPath, seedComment), id);
  const updated = (await list()).find(post => post.id === initial[0].id);
  assert.deepEqual(updated?.comentarios.map(comment => comment.id), [id]);
  const staleProfile = await mf.dispatchFetch('http://localhost' + commentPath, { method: 'POST',
    headers: { Cookie: sessions.get('jorge')!, 'Content-Type': 'application/json', 'X-Plan-Bacon-Profile': 'manoel' },
    body: JSON.stringify({ contenido: 'Cuenta distinta' }) });
  assert.equal(staleProfile.status, 409);
  assert.equal((await staleProfile.json() as { sesion_cambiada: boolean }).sesion_cambiada, true);
});

test('El autor edita su contenido, otros miembros comentan, la actividad reordena los hilos y el Markdown conserva el texto', async () => {
  const prompt = 'Primera línea\n' + 'a'.repeat(6000) + '\nÚltima línea';
  const id = await create('manoel', root, { tipo: 'prompt', titulo: 'Mi prompt', contenido: prompt, autor_id: 'jorge' });
  const path = root + '/publicaciones/' + id;
  assert.equal((await list()).find(post => post.id === id)?.autor_id, 'manoel');
  assert.equal((await api('jorge', 'PUT', path, { titulo: 'Ajeno', contenido: 'No' })).status, 404);
  assert.equal((await api('manoel', 'PUT', path, { titulo: 'Prompt editado', contenido: prompt })).status, 200);
  const recent = await create('jorge', root, { tipo: 'idea', titulo: 'Otra conversación', contenido: 'Contenido' });
  assert.equal((await list())[0].id, recent);
  const comment = await create('jorge', path + '/comentarios', { contenido: 'Primera respuesta', autor_id: 'manoel' });
  const commentPath = path + '/comentarios/' + comment;
  assert.equal((await api('manoel', 'PUT', commentPath, { contenido: 'Ajeno' })).status, 404);
  assert.equal((await api('jorge', 'PUT', commentPath, { contenido: 'Respuesta editada' })).status, 200);
  const [active] = await list('jorge');
  assert.equal(active.id, id);
  assert.equal(active.titulo, 'Prompt editado');
  assert.equal(active.contenido, prompt);
  assert.equal(active.comentarios.length, 1);
  assert.deepEqual([active.comentarios[0].autor_id, active.comentarios[0].contenido], ['jorge', 'Respuesta editada']);
  const response = await api('manoel', 'GET', root + '/exportar');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('Content-Type') ?? '', /text\/markdown/);
  assert.match(response.headers.get('Cache-Control') ?? '', /no-store/);
  const markdown = await response.text();
  for (const value of [active.titulo, active.autor, active.id, active.creada_en, active.actualizada_en,
    active.comentarios[0].autor, comment, 'Respuesta editada', ...prompt.split('\n'), 'Perfiles de restaurantes']) {
    assert.ok(markdown.includes(value), 'Falta contenido en la exportación');
  }
  const wrongThread = root + '/publicaciones/' + recent + '/comentarios/' + comment;
  assert.equal((await api('alexandre', 'DELETE', wrongThread)).status, 404);
  assert.equal((await api('jorge', 'DELETE', commentPath)).status, 404);
  assert.equal((await api('manoel', 'DELETE', path)).status, 404);
  assert.equal((await api('alexandre', 'DELETE', commentPath)).status, 200);
  const further = await create('jorge', path + '/comentarios', { contenido: 'Otra respuesta' });
  assert.equal((await api('alexandre', 'DELETE', path)).status, 200);
  assert.equal(await db.prepare('SELECT id FROM lab_comentarios WHERE id=?').bind(further).first(), null);
});

test('Solo el administrador de desarrollo puede conceder y revocar permisos, limitados al grupo y a las cuentas activas', async () => {
  await db.exec("INSERT INTO grupos(id,nombre) VALUES('otro','Otro'); INSERT INTO perfiles(id,grupo_id,nombre_visible) VALUES('fuera','otro','Fuera');");
  await db.prepare("INSERT INTO accesos(perfil_id,verificador,lab_nivel) VALUES('fuera','inactivo',1)").run();
  await db.prepare("INSERT INTO lab_publicaciones(id,grupo_id,tipo,titulo,contenido,autor_id) VALUES('otro-id','otro','idea','Privado en otro grupo','x','fuera')").run();
  assert.ok(!(await list()).some(post => post.id === 'otro-id'));
  assert.ok(!(await (await api('alexandre', 'GET', root + '/exportar')).text()).includes('Privado en otro grupo'));
  assert.equal((await api('alexandre', 'POST', root + '/publicaciones/otro-id/comentarios', { contenido: 'x' })).status, 404);
  assert.equal((await api('alexandre', 'DELETE', root + '/publicaciones/otro-id')).status, 404);
  const people = root + '/personas';
  const response = await api('alexandre', 'GET', people);
  assert.equal(response.status, 200);
  const { personas } = await response.json() as { personas: LabPerson[] };
  assert.ok(!personas.some(person => person.id === 'fuera'));
  for (const actor of ['manoel', 'jorge', 'gabriel']) {
    assert.equal((await api(actor, 'GET', people)).status, 404);
    assert.equal((await api(actor, 'PUT', people + '/gabriel', { nivel: 1 })).status, 404);
  }
  assert.equal((await api('alexandre', 'PUT', people + '/fuera', { nivel: 3 })).status, 404);
  assert.equal((await api('alexandre', 'PUT', people + '/alexandre', { nivel: 0 })).status, 400);
  assert.equal((await api('alexandre', 'PUT', people + '/gabriel', { nivel: 4 })).status, 400);
  assert.equal((await api('alexandre', 'PUT', people + '/gabriel', { nivel: 3 })).status, 200);
  assert.ok((await list('gabriel')).length > 0);
  assert.equal((await api('alexandre', 'PUT', people + '/gabriel', { nivel: 0 })).status, 200);
  assert.equal((await api('gabriel', 'GET', root)).status, 404);
  await db.prepare("UPDATE accesos SET activo=0 WHERE perfil_id='jorge'").run();
  assert.equal((await api('jorge', 'GET', root)).status, 404);
  assert.equal((await api('alexandre', 'PUT', people + '/jorge', { nivel: 1 })).status, 404);
});

test('Eliminar una cuenta conserva sus publicaciones y sus comentarios y distingue su autoría de la del sistema', async () => {
  const id = await create('manoel', root, { tipo: 'idea', titulo: 'Una idea propia', contenido: 'Historia de la idea' });
  const comment = await create('manoel', root + '/publicaciones/' + id + '/comentarios', { contenido: 'Mi respuesta' });
  await db.prepare("DELETE FROM perfiles WHERE id='manoel'").run();
  const saved = (await list()).find(post => post.id === id);
  assert.equal(saved?.autor, 'Persona eliminada');
  assert.equal(saved?.comentarios.find(entry => entry.id === comment)?.autor, 'Persona eliminada');
  assert.equal((await api('manoel', 'GET', root)).status, 404);
});

test('Dos pestañas no pueden sobrescribir en silencio la misma versión de un prompt ni de una respuesta', async () => {
  const title = 'Prueba de edición';
  const id = await create('alexandre', root, { tipo: 'prompt', titulo: title, contenido: 'Inicio' });
  const path = root + '/publicaciones/' + id;
  const comment = await create('alexandre', path + '/comentarios', { contenido: 'Inicio' });
  const post = (await list()).find(item => item.id === id)!;
  for (const [url, version] of [[path, post.actualizada_en], [path + '/comentarios/' + comment, post.comentarios[0].actualizada_en]]) {
    const responses = await Promise.all(['Primero', 'Segundo'].map(contenido =>
      api('alexandre', 'PUT', url, { titulo: title, contenido, version })));
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
    const conflict = responses.find(r => r.status === 409)!;
    assert.equal((await conflict.json() as { revision_cambiada: boolean }).revision_cambiada, true);
    assert.equal((await api('gabriel', 'PUT', url, { titulo: title, contenido: 'Otro', version })).status, 404);
  }
});

const agentsRoot = root + '/agentes';
const finding = {
  agente: 'inventor', titulo: 'Menú del día', descripcion: 'Descripción', prioridad: 'alta', impacto: 'alto',
  complejidad: 'media', evidencias: 'Dos visitas', propuesta: 'Probar', categoria: 'Carta', idea_id: 'plan-bacon:showroom',
};
const report = { agente: 'destructor', modo: 'auditoria', fecha: '2026-01-03', contenido: 'Prueba manual', tokens: 22 };

async function cycle(actor: string) {
  const response = await api(actor, 'GET', agentsRoot);
  assert.match(response.headers.get('Cache-Control')!, /private, no-store/);
  return await response.json() as import('../shared/labAgents').Cycle;
}

test('El registro de agentes comparte permisos y no admite ejecuciones, fechas falsas ni referencias a otro grupo', async () => {
  for (const actor of ['', 'gabriel', 'jorge']) {
    assert.equal((await api(actor, 'GET', agentsRoot)).status, 404);
    assert.equal((await api(actor, 'POST', agentsRoot + '/informes', report)).status, 404);
  }
  await db.prepare("UPDATE accesos SET activo=1 WHERE perfil_id='jorge'").run();
  const path = agentsRoot + '/informes';
  assert.equal((await api('jorge', 'POST', agentsRoot + '/ejecutar', report)).status, 404);
  assert.equal((await api('jorge', 'POST', path, { ...report, modo: 'ejecutivo' })).status, 404);
  for (const invalid of [{ fecha: '2026-02-31' }, { fecha: '2999-01-01' }, { modo: 'otro' }, { tokens: -1 },
    { contenido: ' ' }, { contenido: 'x'.repeat(20001) }, { agente: 'constructor' }]) {
    assert.equal((await api('jorge', 'POST', path, { ...report, ...invalid })).status, 400);
  }
  const input = { ...report, solicitud_id: crypto.randomUUID() };
  await create('jorge', path, input);
  assert.equal((await api('jorge', 'POST', path, input)).status, 201);
  const data = await cycle('alexandre');
  assert.equal(data.informes.filter(r => r.id === input.solicitud_id).length, 1);
  assert.equal(data.informes.find(r => r.id === input.solicitud_id)?.tokens, 22);
  for (const idea_id of ['otro-id', input.solicitud_id]) {
    assert.equal((await api('jorge', 'POST', agentsRoot + '/hallazgos', { ...finding, idea_id })).status, 404);
  }
});

test('El título normalizado evita duplicados simultáneos y solo el nivel 1 decide sobre la última revisión', async () => {
  const path = agentsRoot + '/hallazgos';
  const results = await Promise.all(['Menú del día', '  menu  DEL DIA! '].map(titulo =>
    api('jorge', 'POST', path, { ...finding, titulo })));
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  const { id } = await results.find(r => r.status === 201)!.json() as { id: string };
  const change = path + '/' + id + '/estado';
  const first = { revision: 0, estado: 'aceptada', nota: 'Probar en local', solicitud_id: crypto.randomUUID() };
  assert.equal((await api('jorge', 'POST', change, first)).status, 404);
  await create('alexandre', change, first);
  assert.equal((await api('alexandre', 'POST', change, first)).status, 200);
  assert.equal((await api('alexandre', 'POST', change, { ...first, estado: 'rechazada' })).status, 409);
  const item = (await cycle('jorge')).hallazgos.find(h => h.id === id)!;
  assert.equal(item.idea_id, finding.idea_id);
  assert.equal(item.historial.length, 1);
  assert.equal(item.historial[0].autor, 'Alexandre');
  const next = await Promise.all(['solicitada', 'aplazada'].map(estado => api('alexandre', 'POST', change,
    { estado, revision: item.historial[0].revision, nota: '' })));
  assert.deepEqual(next.map(r => r.status).sort(), [201, 409]);
  assert.equal((await cycle('jorge')).hallazgos.find(h => h.id === id)?.historial.length, 2);
  assert.match(await (await api('jorge', 'GET', root + '/exportar')).text(), /Probar en local/);
});

test('El primer ciclo se puede importar de nuevo sin duplicar registros ni modificar las decisiones posteriores', async () => {
  const snapshot = await cycle('alexandre');
  assert.equal(snapshot.informes.filter(r => r.id.startsWith('ciclo1:')).length, 3);
  assert.equal(snapshot.hallazgos.filter(h => h.id.startsWith('ciclo1:')).length, 8);
  assert.equal(snapshot.hallazgos.find(h => h.id === 'ciclo1:d3')?.historial[0].estado, 'resuelta');
  await applyFile('migrations/0019_primer_ciclo_lab.sql');
  assert.deepEqual(await cycle('alexandre'), snapshot);
  assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results, []);
});
