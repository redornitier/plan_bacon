import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { Detail } from '../shared/domain';
import type { ReviewReply } from '../shared/reviewThread';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost' });
// JSDOM exposes the dialog element but does not implement its modal methods.
Object.assign(dom.window.HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) { this.open = true; },
  close(this: HTMLDialogElement) { this.open = false; },
});
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator });
const { render, fireEvent, cleanup, within, waitFor } = await import('@testing-library/react');
const { DishDetail } = await import('../src/App');
const originalFetch = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; dom.window.history.replaceState(null, '', '/'); dom.window.localStorage.clear(); });

const detail: Detail = {
  restaurante: { id: 'el-volante', nombre: 'El Volante' },
  plato: { id: 'plato', nombre: 'Croquetas', nombre_normalizado: 'croquetas', restaurante_id: 'el-volante', restaurante_nombre: 'El Volante', media: 80, total: 3, foto_clave: 'foto-3', ultima_publicacion: null, ultima_opinion_id: 3 },
  opiniones: [
    { id: 1, nombre_visible: 'Alexandre', perfil_id: 'alexandre', valoracion: 90, creada_en: '2026-11-10T12:00:00Z', actualizada_en: '2026-11-14T12:00:00Z' },
    { id: 2, nombre_visible: 'Alexandre', perfil_id: 'alexandre', valoracion: 90, creada_en: '2026-11-11T12:00:00Z', actualizada_en: '2026-11-11T12:00:00Z' },
    { id: 3, nombre_visible: 'Persona eliminada', perfil_id: 'eliminado', perfil_disponible: false, valoracion: 60, creada_en: '2026-11-12T12:00:00Z', actualizada_en: '2026-11-12T12:00:00Z' },
  ].map(o => ({ ...o, plato_id: 'plato', foto_clave: `foto-${o.id}`, comentario: `Comentario completo ${o.id}.\nSegunda línea.` })),
};

test('Atrás cierra solo la foto y conserva la ficha, su orden y su origen en ambas vistas', async () => {
  const { history, location } = dom.window;
  const origin = { catalog: '/?q=croquetas', dishId: 'plato', distance: 1 };
  history.replaceState(null, '', '#' + origin.catalog);
  history.pushState({ planBacon: { origin } }, '', '#/platos/plato');
  globalThis.fetch = async () => Response.json(detail);
  const view = render(<DishDetail id="plato" profile={null} notice="" onSaved={() => {}}/>);
  const sort = await view.findByRole('combobox', { name: 'Ordenar valoraciones' });
  assert.ok(sort instanceof dom.window.HTMLSelectElement);
  fireEvent.change(sort, { target: { value: 'rating' } });
  for (const mode of ['Fotos y lista', 'Tarjetas']) {
    fireEvent.click(view.getByRole('button', { name: mode }));
    const photo = view.getAllByRole('link', { name: /Ampliar la foto/ })[0];
    assert.equal(photo.getAttribute('target'), null);
    assert.equal(fireEvent.click(within(photo).getByRole('img')), false);
    const viewer = view.getByRole('dialog', { name: 'Foto ampliada' });
    assert.equal(within(viewer).getByRole('img').getAttribute('src'), '/media/foto-2/full.jpg');
    assert.equal(location.hash, '#/platos/plato');
    history.back();
    await waitFor(() => assert.equal(viewer.isConnected, false));
    assert.equal(location.hash, '#/platos/plato');
    assert.deepEqual(history.state.planBacon, { origin });
    assert.ok(view.getByRole('button', { name: mode, pressed: true }));
    assert.equal(sort.value, 'rating');
    history.forward();
    const reopened = await view.findByRole('dialog');
    fireEvent.click(within(reopened).getByRole('button', { name: 'Cerrar foto' }));
    await waitFor(() => assert.equal(reopened.isConnected, false));
    assert.equal(location.hash, '#/platos/plato');
  }
  history.back();
  await waitFor(() => assert.equal(location.hash, '#' + origin.catalog));
});

test('El visor respeta el orden, omite fotos ausentes y vuelve a la última imagen con Adelante', async () => {
  const { history } = dom.window;
  history.replaceState(null, '', '#/platos/plato');
  const opiniones = detail.opiniones.map(review => review.id === 1 ? { ...review, foto_clave: '' } : review);
  globalThis.fetch = async () => Response.json({ ...detail, opiniones });
  const page = render(<DishDetail id="plato" profile={null} notice="" onSaved={() => {}}/>);
  fireEvent.change(await page.findByLabelText('Ordenar valoraciones'), { target: { value: 'rating' } });
  fireEvent.click(page.getAllByRole('link', { name: /Ampliar la foto/ })[0]);
  const dialog = page.getByRole('dialog');
  const viewer = within(dialog);
  const src = () => viewer.getByRole('img').getAttribute('src');
  const length = history.length;
  assert.equal(src(), '/media/foto-2/full.jpg');
  fireEvent.keyDown(dialog, { key: 'ArrowRight' });
  assert.equal(src(), '/media/foto-3/full.jpg');
  fireEvent.click(viewer.getByRole('button', { name: 'Foto siguiente' }));
  assert.equal(src(), '/media/foto-2/full.jpg');
  fireEvent.error(viewer.getByRole('img'));
  fireEvent.click(viewer.getByRole('button', { name: 'Reintentar' }));
  assert.equal(src(), '/media/foto-2/full.jpg');
  fireEvent.click(viewer.getByRole('button', { name: 'Foto anterior' }));
  assert.equal(src(), '/media/foto-3/full.jpg');
  assert.equal(history.length, length);
  history.back();
  await waitFor(() => assert.equal(dialog.isConnected, false));
  history.forward();
  const reopened = await page.findByRole('dialog');
  assert.equal(within(reopened).getByRole('img').getAttribute('src'), '/media/foto-3/full.jpg');
});

test('La ficha abre fotos agrupadas y lista; ambas vistas conservan las opiniones, las fotos, las firmas y el orden', async () => {
  globalThis.fetch = async () => Response.json(detail);
  const view = render(<DishDetail id="plato" profile={null} notice="" onSaved={() => {}}/>);
  await view.findByRole('heading', { name: 'Croquetas' });
  const separate = view.getByRole('button', { name: 'Fotos y lista', pressed: true });
  const cards = view.getByRole('button', { name: 'Tarjetas', pressed: false });
  const reviews = view.getByRole('region', { name: 'Valoraciones' });
  const scores = () => within(reviews).getAllByRole('article').map(article => article.querySelector('.rating-number')?.textContent);
  assert.deepEqual(scores(), ['60/100', '90/100', '90/100']);
  assert.equal(within(reviews).queryAllByRole('img').length, 0);
  const gallery = view.getByRole('region', { name: 'Fotos 3' });
  assert.deepEqual(within(gallery).getAllByRole('link').map(a => a.getAttribute('href')), ['/media/foto-3/full.jpg', '/media/foto-2/full.jpg', '/media/foto-1/full.jpg']);
  assert.ok(within(gallery).getAllByRole('img').every(img => img.getAttribute('src')?.endsWith('/thumb.jpg')));
  assert.equal(within(reviews).getAllByRole('link', { name: 'Ver perfil de Alexandre' }).length, 2);
  assert.equal(within(reviews).queryByRole('link', { name: 'Ver perfil de Persona eliminada' }), null);
  assert.equal(within(reviews).getAllByText(/Última edición/).length, 1);
  fireEvent.change(view.getByLabelText('Ordenar valoraciones'), { target: { value: 'rating' } });
  assert.deepEqual(within(gallery).getAllByRole('link').map(a => a.getAttribute('href')), ['/media/foto-2/full.jpg', '/media/foto-1/full.jpg', '/media/foto-3/full.jpg']);
  fireEvent.click(cards);
  assert.equal(cards.getAttribute('aria-pressed'), 'true');
  assert.equal(separate.getAttribute('aria-pressed'), 'false');
  assert.equal(view.queryByRole('region', { name: 'Fotos 3' }), null);
  assert.deepEqual(scores(), ['90/100', '90/100', '60/100']);
  assert.deepEqual(within(reviews).getAllByRole('img').map(img => img.getAttribute('src')), ['/media/foto-2/thumb.jpg', '/media/foto-1/thumb.jpg', '/media/foto-3/thumb.jpg']);
  assert.deepEqual(within(reviews).getAllByRole('link', {name: /Ampliar la foto/}).map(a => a.getAttribute('href')), ['/media/foto-2/full.jpg', '/media/foto-1/full.jpg', '/media/foto-3/full.jpg']);
  for (const opinion of detail.opiniones) assert.ok(reviews.textContent?.includes(opinion.comentario!));
  fireEvent.click(separate);
  assert.equal(within(reviews).queryAllByRole('img').length, 0);
  assert.deepEqual(scores(), ['90/100', '90/100', '60/100']);
  view.unmount();
  const reopened = render(<DishDetail id="plato" profile={null} notice="" onSaved={() => {}}/>);
  await reopened.findByRole('button', { name: 'Fotos y lista', pressed: true });
});

test('La foto o inicial de cada valoración lleva el marco de su autor en ambas vistas', async () => {
  const [first, second, deleted] = detail.opiniones;
  const opiniones = [
    { ...first, avatar_url: '/foto-alexandre.webp', nivel_pringue: { numero: 16, titulo: 'Mandamás de fogones' } },
    { ...second, perfil_id: 'jorge', nombre_visible: 'Jorge', nivel_pringue: { numero: 6, titulo: 'Voltealonchas' } },
    deleted,
  ];
  globalThis.fetch = async () => Response.json({ ...detail, opiniones });
  const view = render(<DishDetail id="plato" profile={null} notice="" onSaved={() => {}}/>);
  const reviews = await view.findByRole('region', { name: 'Valoraciones' });
  for (const mode of ['Fotos y lista', 'Tarjetas']) {
    fireEvent.click(view.getByRole('button', { name: mode }));
    const author = (name: string) => within(reviews).getByRole('link', { name: 'Ver perfil de ' + name });
    const alexandre = author('Alexandre');
    assert.equal(alexandre.querySelector('.avatar img')?.getAttribute('src'), '/foto-alexandre.webp');
    assert.equal(alexandre.querySelector('.pringue-avatar-frame')?.getAttribute('src'), '/pringue/marcos/16.webp');
    const jorge = author('Jorge');
    assert.equal(jorge.querySelector('.avatar')?.textContent, 'J');
    assert.equal(jorge.querySelector('.pringue-avatar-frame')?.getAttribute('src'), '/pringue/marcos/6.webp');
    assert.equal(reviews.querySelectorAll('.pringue-avatar-frame').length, 2);
  }
});

test('Un plato vacío conserva su llamada a valorar sin controles ni galerías vacías', async () => {
  globalThis.fetch = async () => Response.json({ ...detail, plato: { ...detail.plato, media: null, total: 0 }, opiniones: [] });
  const view = render(<DishDetail id="plato" profile={null} notice="" onSaved={() => {}}/>);
  await view.findByRole('heading', { name: 'Todavía no hay valoraciones' });
  assert.ok(view.getByText('Sin valorar'));
  assert.ok(view.getByRole('button', { name: 'Valorar plato' }));
  assert.equal(view.queryByRole('group', { name: 'Vista del contenido' }), null);
  assert.equal(view.queryByRole('combobox'), null);
});

test('Un plato archivado permite consultar ambas vistas sin invitar a añadir valoraciones', async () => {
  globalThis.fetch = async () => Response.json({ ...detail, plato: { ...detail.plato, archivado: 1 } });
  const view = render(<DishDetail id="plato" profile={null} notice="" onSaved={() => {}}/>);
  await view.findByRole('button', { name: 'Fotos y lista', pressed: true });
  assert.equal(view.queryByRole('button', { name: 'Valorar plato' }), null);
  assert.ok(view.getByRole('link', { name: 'Ver historial del restaurante' }));
  fireEvent.click(view.getByRole('button', { name: 'Tarjetas' }));
  assert.equal(view.getAllByRole('article').length, 3);
});

test('Reintentar una respuesta tras perder la confirmación reutiliza la clave y la muestra una sola vez', async () => {
  const member = { id: 'jorge', nombre_visible: 'Jorge' };
  const endpoint = '/api/platos/plato/opiniones/1/respuestas';
  const stored = new Map<string, ReviewReply>();
  const attempts: string[] = [];
  globalThis.fetch = async (url, init) => {
    if (url === '/api/platos/plato') return Response.json(detail);
    assert.equal(url, endpoint);
    if (!init?.method) return Response.json({ respuestas: [...stored.values()], total_respuestas: stored.size });
    assert.equal(init.method, 'POST');
    const body = JSON.parse(String(init.body));
    assert.equal(body.perfil_id, member.id);
    assert.equal(body.texto, '¿Quedaban más croquetas?');
    assert.match(body.solicitud_id, /^[0-9a-f-]{36}$/i);
    attempts.push(body.solicitud_id);
    if (!stored.has(body.solicitud_id)) stored.set(body.solicitud_id, {
      id: stored.size + 1, nombre_visible: member.nombre_visible, texto: body.texto, creada_en: '2026-12-03T08:30:00Z',
    });
    if (attempts.length === 1) throw new TypeError('Se perdió la conexión tras guardar.');
    return Response.json({ respuesta: stored.get(body.solicitud_id), total_respuestas: stored.size });
  };
  const view = render(<DishDetail id="plato" profile={member} notice="" onSaved={() => {}}/>);
  const original = (await view.findByText(/Comentario completo 1/)).closest('article')!;
  const thread = within(original);
  fireEvent.click(thread.getByRole('button', { name: 'Responder' }));
  await thread.findByText('Todavía no hay respuestas.');
  const field = thread.getByRole('textbox', { name: 'Tu respuesta' }) as HTMLTextAreaElement;
  fireEvent.change(field, { target: { value: 'x'.repeat(501) } });
  assert.equal(thread.getByRole('alert').textContent, 'Acorta tu respuesta en 1 carácter.');
  assert.equal(thread.getByRole('button', { name: 'Publicar respuesta' }).hasAttribute('disabled'), true);
  fireEvent.change(field, { target: { value: '¿Quedaban más croquetas?' } });
  fireEvent.click(thread.getByRole('button', { name: 'Publicar respuesta' }));
  assert.match((await thread.findByRole('alert')).textContent ?? '', /conexión/);
  assert.equal(field.value, '¿Quedaban más croquetas?');
  fireEvent.click(thread.getByRole('button', { name: 'Publicar respuesta' }));
  await thread.findByText('Respuesta publicada.');
  assert.equal(attempts.length, 2);
  assert.equal(attempts[1], attempts[0]);
  assert.equal(stored.size, 1);
  assert.equal(thread.getAllByRole('listitem').length, 1);
  assert.equal(thread.getAllByText('¿Quedaban más croquetas?').length, 1);
  assert.equal(field.value, '');
  fireEvent.click(thread.getByRole('button', { name: 'Cerrar conversación' }));
  assert.ok(thread.getByRole('button', { name: 'Ver 1 respuesta' }));
});

test('El aviso enfoca su respuesta al cargar el hilo aunque haya mensajes posteriores', async () => {
  let finishLoad!: (response: Response) => void;
  const pending = new Promise<Response>(resolve => { finishLoad = resolve; });
  globalThis.fetch = async url => String(url).endsWith('/opiniones/2/respuestas') ? pending : Response.json(detail);
  const view = render(<DishDetail id="plato" profile={{ id: 'lector', nombre_visible: 'Lector' }} notice=""
    onSaved={() => {}} targetOpinion={2} fromThread targetReply={4}/>);
  await view.findByRole('heading', { name: 'Conversación' });
  fireEvent.click(view.getByRole('button', { name: 'Fotos y lista' }));
  const respuestas = [3, 4, 5].map(id => ({
    id, nombre_visible: 'Jorge', texto: 'Mensaje ' + id, creada_en: '2026-12-03T08:30:00Z',
  }));
  finishLoad(Response.json({ respuestas, total_respuestas: respuestas.length }));
  const mark = await view.findByText('Respuesta de la notificación');
  const targeted = mark.closest('li');
  assert.ok(targeted?.textContent?.includes('Mensaje 4'));
  // The effect focuses the reply after it has appeared in the document.
  await waitFor(() => assert.equal(document.activeElement?.id, targeted?.id));
  assert.equal(view.getByRole('link', { name: /Volver a notificaciones/i }).getAttribute('href'), '#/notificaciones');
});

test('Sin sesión se lee el hilo de cada valoración al pasar de la lista a las tarjetas', async () => {
  const reads: string[] = [];
  const opiniones = detail.opiniones.map(review => ({ ...review,
    interaccion: { positivos: 0, negativos: 0, mi_voto: 0, total_respuestas: 1 },
  }));
  globalThis.fetch = async (url, init) => {
    assert.equal(init?.method ?? 'GET', 'GET');
    if (url === '/api/platos/plato') return Response.json({ ...detail, opiniones });
    const id = String(url).match(/^\/api\/platos\/plato\/opiniones\/([12])\/respuestas$/)?.[1];
    assert.ok(id);
    reads.push(id);
    return Response.json({ respuestas: [{ id: Number(id), nombre_visible: 'Jorge',
      texto: 'Respuesta del hilo ' + id, creada_en: '2026-12-03T08:30:00Z' }], total_respuestas: 1 });
  };
  const view = render(<DishDetail id="plato" profile={null} notice="" onSaved={() => {}}/>);
  await view.findByRole('heading', { name: 'Croquetas' });
  const scope = (id: number) => within(view.getByText(new RegExp('Comentario completo ' + id)).closest('article')!);
  fireEvent.click(scope(1).getByRole('button', { name: 'Ver 1 respuesta' }));
  await scope(1).findByText('Respuesta del hilo 1');
  fireEvent.click(view.getByRole('button', { name: 'Tarjetas' }));
  fireEvent.click(scope(2).getByRole('button', { name: 'Ver 1 respuesta' }));
  await scope(2).findByText('Respuesta del hilo 2');
  assert.ok(scope(2).getByRole('button', { name: 'Entrar para responder' }));
  assert.equal(scope(2).queryByRole('textbox'), null);
  assert.equal(scope(2).queryByText('Respuesta del hilo 1'), null);
  assert.equal(scope(1).queryByText('Respuesta del hilo 2'), null);
  assert.deepEqual(reads, ['1', '2']);
  assert.ok(view.getByText('3 valoraciones'));
});

const analysisName = 'Radiografía del plato';
const author = { id: 'alexandre', nombre_visible: 'Alexandre' };

test('La radiografía respeta la selección, los grupos, el orden y las valoraciones sin foto', async () => {
  const withMissingPhoto = detail.opiniones.map(review => review.id === 3 ? { ...review, foto_clave: '' } : review);
  let reads = 0;
  globalThis.fetch = async () => { reads++; return Response.json({ ...detail, opiniones: withMissingPhoto }); };
  const page = render(<DishDetail id="plato" profile={null} notice="" onSaved={() => {}}/>);
  await page.findByRole('region', {name:'Fotos 2'});
  const select = page.getByLabelText('Ordenar valoraciones');
  assert.ok(select instanceof dom.window.HTMLSelectElement);
  fireEvent.change(select, {target:{value:'rating'}});
  fireEvent.click(page.getByRole('button', {name:analysisName}));
  const bars = page.getByRole('list', {name:'Distribución de las puntuaciones'});
  assert.equal(within(bars).getAllByRole('listitem').length, 4);
  assert.ok(page.getByText('Aún faltan opiniones para valorar el consenso'));
  const articles = () => page.getAllByRole('article').map(el => el.id);
  assert.deepEqual(articles(), ['opinion-2','opinion-1','opinion-3']);
  const toggle = page.getByRole('button', {name:/Los más entusiastas/});
  fireEvent.click(toggle);
  assert.deepEqual(articles(), ['opinion-3']);
  const deleted = within(page.getByRole('article'));
  fireEvent.click(deleted.getByRole('button', {name:/Leer valoración de Persona eliminada/}));
  assert.ok(deleted.getByText(/Comentario completo 3/));
  assert.equal(deleted.queryByRole('link'), null);
  fireEvent.click(toggle);
  assert.deepEqual(articles(), ['opinion-2','opinion-1','opinion-3']);
  fireEvent.click(page.getByRole('button',{name:'Tarjetas'}));
  assert.equal(select.value,'rating');
  assert.equal(page.getAllByRole('link',{name:/Ampliar la foto/}).length,2);
  assert.equal(page.queryByRole('button',{name:/Editar mi valoración/}),null);
  assert.equal(reads,1);
});

test('Cambiar entre las tres vistas y plegar el grupo conserva el voto, el borrador y la conversación', async () => {
  let loads = 0;
  globalThis.fetch = async (url, init) => {
    if (url === '/api/platos/plato') return Response.json(detail);
    if (init?.method === 'PUT') return Response.json({positivos:1, negativos:0, mi_voto:1});
    loads++;
    return Response.json({respuestas:[],total_respuestas:0});
  };
  const page = render(<DishDetail id="plato" profile={author} notice="" onSaved={() => {}}/>);
  const review = (await page.findByText(/Comentario completo 1/)).closest('article')!;
  const scope = within(review);
  fireEvent.click(scope.getByRole('button',{name:'Voto a favor, 0'}));
  await scope.findByRole('button',{name:'Voto a favor, 1',pressed:true});
  fireEvent.click(scope.getByRole('button',{name:'Responder'}));
  const field = await scope.findByRole('textbox',{name:'Tu respuesta'}) as HTMLTextAreaElement;
  fireEvent.change(field,{target:{value:'¿Repetimos?'}});
  for (const mode of [analysisName,'Tarjetas','Fotos y lista']) {
    fireEvent.click(page.getByRole('button',{name:mode}));
    if (mode === analysisName) {
      const group = page.getByRole('button',{name:/Los más entusiastas/});
      fireEvent.click(group);
      assert.equal(page.queryByRole('textbox'),null);
      fireEvent.click(group);
    }
    assert.equal(page.getByRole('textbox'),field);
    assert.equal(field.value,'¿Repetimos?');
    assert.ok(scope.getByRole('button',{name:'Voto a favor, 1',pressed:true}));
    assert.ok(scope.getByRole('button',{name:/Editar mi valoración de 90 puntos/}));
  }
  assert.equal(loads,1);
});

test('La vista se recuerda por perfil y un enlace directo prioriza su destino sin borrar la elección', async () => {
  globalThis.fetch = async () => Response.json(detail);
  function open(profile: typeof author | null, targetOpinion?: number) {
    return render(<DishDetail id="plato" profile={profile} notice="" onSaved={()=>{}} targetOpinion={targetOpinion}/>);
  }
  let page = open(author);
  fireEvent.click(await page.findByRole('button',{name:analysisName}));
  page.unmount();
  page = open(null);
  await page.findByRole('button',{name:'Fotos y lista',pressed:true});
  page.unmount();
  page = open(author,2);
  await page.findByRole('button',{name:'Tarjetas',pressed:true});
  assert.equal(document.activeElement?.id,'opinion-2');
  page.unmount();
  page = open(author);
  await page.findByRole('button',{name:analysisName,pressed:true});
});

test('La firma dirige a la guía general y una opinión archivada solo permite lectura', async () => {
  const firma = {id:1, titulo:'Cronista de la Casa', clave:'cronista', regla:'Regla pública', lugar:'', concedido_en:''};
  const opiniones = [{...detail.opiniones[0],firma}];
  globalThis.fetch = async () => Response.json({...detail,plato:{...detail.plato,total:1,media:90,restaurante_archivado:1},opiniones});
  const page = render(<DishDetail id="plato" profile={author} notice="" onSaved={()=>{}}/>);
  const title = await page.findByRole('link',{name:/Cronista de la Casa/});
  assert.equal(title.getAttribute('href'),'#/titulos?titulo=cronista&plato=plato');
  assert.ok(page.getByRole('link',{name:'Ver perfil de Alexandre'}));
  fireEvent.click(page.getByRole('button',{name:analysisName}));
  fireEvent.click(page.getByRole('button',{name:/Leer valoración/}));
  assert.equal(page.queryByRole('button',{name:/Editar mi valoración|Valorar plato/}),null);
  assert.equal(page.getByRole('button',{name:'Voto a favor, 0'}).hasAttribute('disabled'),true);
  assert.equal(page.getByRole('link',{name:/Cronista de la Casa/}),title);
});

test('Atrás y Adelante en una foto de Radiografía conservan el mosaico y el grupo plegado', async () => {
  globalThis.fetch = async () => Response.json(detail);
  const page = render(<DishDetail id="plato" profile={null} notice="" onSaved={()=>{}}/>);
  fireEvent.click(await page.findByRole('button',{name:analysisName}));
  const group = page.getByRole('button',{name:/Los indiferentes/});
  fireEvent.click(group);
  const photo = page.getAllByRole('link',{name:/Ampliar la foto/})[0];
  fireEvent.click(photo);
  assert.equal(within(page.getByRole('dialog')).getByRole('img').getAttribute('src'),'/media/foto-2/full.jpg');
  dom.window.history.back();
  await waitFor(()=>assert.equal(page.queryAllByRole('dialog').length,0));
  assert.equal(group.getAttribute('aria-expanded'),'false');
  dom.window.history.forward();
  await page.findByRole('dialog');
  dom.window.history.back();
  await waitFor(()=>assert.equal(page.queryAllByRole('dialog').length,0));
  assert.ok(page.getByRole('button',{name:analysisName,pressed:true}));
});

test('El selector tolera datos antiguos y mantiene la vista en memoria si se bloquea el almacenamiento', async () => {
  const guest = {id:'sin-almacenamiento', nombre_visible:'Lector'};
  globalThis.fetch = async () => Response.json(detail);
  const local = dom.window.localStorage;
  local.setItem('plan-bacon:detail-view:1:profile:'+guest.id,'vista-antigua');
  const open = () => render(<DishDetail id="plato" profile={guest} notice="" onSaved={()=>{}}/>);
  const first = open();
  await first.findByRole('button',{name:'Fotos y lista',pressed:true});
  const descriptor = Object.getOwnPropertyDescriptor(dom.window,'localStorage')!;
  try {
    Object.defineProperty(dom.window,'localStorage',{configurable:true,get(){throw new Error('Bloqueado');}});
    fireEvent.click(first.getByRole('button',{name:'Tarjetas'}));
    first.unmount();
    const next = open();
    await next.findByRole('button',{name:'Tarjetas',pressed:true});
  } finally {
    Object.defineProperty(dom.window,'localStorage',descriptor);
  }
});

test('Solo la administración puede confirmar el borrado de una valoración, incluso de una persona eliminada', async () => {
  const writes: unknown[] = [];
  let deleted = 0;
  globalThis.fetch = async (url, options) => {
    if (options?.method === 'POST') {
      writes.push([url, JSON.parse(String(options.body))]);
      return Response.json({ ok: true });
    }
    return Response.json(writes.length ? { ...detail, plato: { ...detail.plato, total: 2, media: 90 },
      opiniones: detail.opiniones.slice(0, 2) } : detail);
  };
  const props = { id: 'plato', notice: '', onSaved: () => assert.fail(), onDeleted: () => deleted++ };
  const page = render(<DishDetail {...props} profile={null}/>);
  await page.findByLabelText('Ordenar valoraciones');
  assert.equal(page.queryByTitle('Borrar valoración'), null);
  page.rerender(<DishDetail {...props} profile={author}/>);
  assert.equal(page.queryByTitle('Borrar valoración'), null);
  page.rerender(<DishDetail {...props} profile={{...author, administrador:true}}/>);
  assert.equal(page.getAllByTitle('Borrar valoración').length, 3);
  assert.equal(page.getAllByTitle('Editar mi valoración').length, 2);
  const target = page.getByRole('button', { name: /Borrar valoración de Persona eliminada/ });
  fireEvent.click(target);
  const dialog = within(page.getByRole('dialog', { name: '¿Borrar esta valoración?' }));
  assert.ok(dialog.getByText('Croquetas · 60/100'));
  assert.ok(dialog.getByText(/Comentario completo 3/));
  fireEvent.click(dialog.getByText('Cancelar'));
  assert.equal(writes.length, 0);
  fireEvent.click(page.getByRole('button', { name: 'Tarjetas' }));
  fireEvent.change(page.getByLabelText('Ordenar valoraciones'), { target: { value:'rating' } });
  fireEvent.click(target);
  fireEvent.click(page.getByText('Sí, borrar'));
  await page.findByText('2 valoraciones');
  assert.deepEqual(writes, [['/api/admin/opiniones/3/eliminar', {
    plato_id:'plato', autor_id:'eliminado', actualizada_en:detail.opiniones[2].actualizada_en,
  }]]);
  assert.equal(deleted, 1);
  assert.equal(document.activeElement, page.getByText('Valoración borrada.'));
  assert.equal(page.queryByText(/Comentario completo 3/), null);
  assert.equal(page.getAllByTitle('Borrar valoración').length, 2);
  assert.ok(page.getByRole('button', { name:'Tarjetas', pressed:true }));
  const sort = page.getByLabelText('Ordenar valoraciones');
  assert.ok(sort instanceof dom.window.HTMLSelectElement);
  assert.equal(sort.value, 'rating');
});

test('Si la valoración ha cambiado se exige revisarla antes de volver a borrar', async () => {
  let writes = 0;
  globalThis.fetch = async (_, options) => {
    if (options?.method === 'POST') {
      writes++;
      return Response.json({error:'La valoración ha cambiado.'}, { status:409 });
    }
    return Response.json({ ...detail, opiniones:[{ ...detail.opiniones[0], comentario:writes ? 'Corregida' : 'Original' }] });
  };
  const page = render(<DishDetail id="plato" profile={{...author, administrador:true}} notice="" onSaved={()=>{}} onDeleted={()=>assert.fail()}/>);
  fireEvent.click(await page.findByTitle('Borrar valoración'));
  fireEvent.click(page.getByText('Sí, borrar'));
  await page.findByText('La valoración ha cambiado.');
  assert.equal(page.queryByText('Sí, borrar'),null);
  fireEvent.click(page.getByText('Actualizar ficha'));
  await page.findByText('Corregida');
  assert.equal(page.queryByRole('dialog'), null);
  assert.equal(page.queryByText('Valoración borrada.'), null);
  assert.equal(writes, 1);
});
