import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { build } from 'esbuild';
import { Miniflare, Response as WorkerResponse } from 'miniflare';
import { pinVerifier } from '../shared/pin';
import type { Inbox } from '../shared/notifications';

test('Avisos móviles: alta, envío cifrado, agrupación, reintento, lectura y cierre de sesión', async () => {
  const bundle = await build({ stdin: { contents: `
    import worker from './worker/index';
    export default { fetch(r,e) {
      if (new URL(r.url).pathname === '/ensayo') return worker.scheduled({},e).then(()=>new Response('ok'));
      return worker.fetch(r,e);
    }};
  `, resolveDir: process.cwd() }, bundle: true, write: false, format: 'esm', platform: 'browser' });
  const server = createECDH('prime256v1'), device = createECDH('prime256v1');
  server.generateKeys(); device.generateKeys();
  const auth = randomBytes(16);
  const endpoint = 'https://web.push.apple.com/prueba-local';
  const received: { aviso: number; texto: string }[] = [];
  let status = 201;
  const mf = new Miniflare({ modules: true, script: bundle.outputFiles[0].text, d1Databases: ['DB'],
    compatibilityDate: '2026-07-30', bindings: { RESTAURANT_ID: 'el-volante', PUSH_VAPID: JSON.stringify({
      publicKey: server.getPublicKey().toString('base64url'), privateKey: server.getPrivateKey().toString('base64url'),
      subject: 'https://example.org',
    }) }, outboundService: async (request: import('miniflare').Request) => {
      assert.equal(request.url, endpoint);
      assert.match(request.headers.get('authorization')!, /^vapid t=/);
      const payload = Buffer.from(await request.arrayBuffer());
      const peer = payload.subarray(21, 21 + payload[20]);
      const info = Buffer.concat([Buffer.from('WebPush: info\0'), device.getPublicKey(), peer]);
      const ikm = hkdfSync('sha256', device.computeSecret(peer), auth, info, 32);
      const derive = (name: string, size: number) => hkdfSync('sha256', ikm, payload.subarray(0, 16), 'Content-Encoding: ' + name + '\0', size);
      const decipher = createDecipheriv('aes-128-gcm', Buffer.from(derive('aes128gcm', 16)), Buffer.from(derive('nonce', 12)));
      decipher.setAuthTag(payload.subarray(-16));
      const plain = Buffer.concat([decipher.update(payload.subarray(21 + peer.length, -16)), decipher.final()]);
      received.push(JSON.parse(plain.subarray(0, plain.lastIndexOf(2)).toString()));
      return new WorkerResponse(null, { status });
    } });
  try {
    const db = await mf.getD1Database('DB');
    for (const file of [...(await readdir('migrations')).sort().map(f => 'migrations/' + f), 'scripts/seed.sql']) {
      await db.exec((await readFile(file, 'utf8')).replace(/--[^\n]*/g, '').replaceAll('\n', ' '));
    }
    const verifier = await pinVerifier('123');
    for (const id of ['alexandre', 'manoel']) await db.prepare('INSERT INTO accesos(perfil_id,verificador) VALUES(?,?)').bind(id, verifier).run();
    const base = '/api/mi-perfil/notificaciones';
    let cookie = '';
    function request(path: string, method = 'GET', body?: object) {
      return mf.dispatchFetch('https://example.org' + path, { method, headers: { cookie, 'Content-Type': 'application/json' },
        body: body && JSON.stringify({ perfil_id: 'alexandre', ...body }) });
    }
    const login = await request('/api/sesion', 'POST', { pin: '123' });
    cookie = login.headers.get('Set-Cookie')!.split(';')[0];
    const push = (path: string, method: string, data = {}) => request(base + '/push' + path, method, { endpoint, ...data });
    const registration = { p256dh: device.getPublicKey().toString('base64url'), auth: auth.toString('base64url') };
    assert.equal((await push('', 'PUT', registration)).status, 200);
    assert.deepEqual((await (await push('/estado', 'POST')).json() as any).preferencias, { respuestas: true, valoraciones: false, gustos: false });
    assert.equal((await push('/prueba', 'POST')).status, 200);
    assert.equal(received[0].aviso, 0);
    assert.equal((await push('/prueba', 'POST')).status, 429);
    await db.exec("INSERT INTO platos(id,restaurante_id,nombre,nombre_normalizado,creado_por) VALUES('tortilla','el-volante','Tortilla','tortilla','alexandre')");
    const review = (author: string) => db.prepare("INSERT INTO opiniones(plato_id,perfil_id,foto_clave,valoracion,solicitud_id) VALUES('tortilla',?,'foto',75,?)").bind(author, crypto.randomUUID()).run();
    const reply = () => db.prepare("INSERT INTO respuestas_opinion(opinion_id,perfil_id,texto,solicitud_id) VALUES(1,'manoel','Respuesta',?)").bind(crypto.randomUUID()).run();
    await review('alexandre'); await review('manoel');
    const pending = () => db.prepare('SELECT COUNT(*) n FROM push_envios').first('n');
    assert.equal(await pending(), 0);
    await push('/preferencias', 'PUT', { respuestas: true, valoraciones: true, gustos: false });
    await review('manoel'); await review('manoel');
    const snapshot = await (await request(base)).json() as Inbox;
    assert.equal(snapshot.nuevas, 1);
    assert.equal(await pending(), 2);
    status = 503;
    await request('/ensayo');
    assert.equal(received.at(-1)?.aviso, snapshot.hasta);
    assert.equal(await pending(), 2);
    status = 201;
    await db.exec('UPDATE push_envios SET siguiente=0');
    await Promise.all([request('/ensayo'), request('/ensayo')]);
    assert.equal(received.length, 3);
    assert.equal(await pending(), 0);
    await reply();
    assert.equal((await request(base + '/leer-todas', 'POST', { hasta: snapshot.hasta })).status, 200);
    const unread = await (await request(base + '?estado=sin-leer')).json() as Inbox;
    assert.deepEqual(unread.avisos.map(i => i.tipo), ['respuesta']);
    await request('/ensayo');
    assert.equal(received.at(-1)?.aviso, unread.hasta);
    const opened = await (await request(base + '/' + unread.hasta + '/abrir', 'POST', {})).json();
    assert.deepEqual(opened, { destino: '/platos/tortilla/opiniones/1/hilo/respuestas/1' });
    await reply();
    await request(base + '/silencios/tortilla', 'PUT', {});
    await reply();
    assert.equal(await pending(), 0);
    await request(base + '/silencios/tortilla', 'DELETE', {});
    await reply();
    status = 410; await request('/ensayo');
    assert.equal((await (await push('/estado', 'POST')).json() as any).preferencias, null);
    await push('', 'PUT', registration);
    await reply();
    assert.equal(await pending(), 1);
    await request('/api/sesion', 'DELETE', {});
    assert.equal(await pending(), 0);
    assert.equal(await db.prepare('SELECT COUNT(*) n FROM push_dispositivos').first('n'), 0);
  } finally { await mf.dispose(); }
});
