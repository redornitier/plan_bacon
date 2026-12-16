import 'fake-indexeddb/auto';
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { Dish, FrontReview, Restaurant } from '../shared/domain';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, sessionStorage: dom.window.sessionStorage });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator });
dom.window.scrollTo = () => {};
const { render, fireEvent, waitFor, cleanup, within } = await import('@testing-library/react');
const { default: App, NewDish } = await import('../src/App');
const originalFetch = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; sessionStorage.clear(); dom.window.localStorage.clear(); dom.window.history.replaceState(null, '', '/'); });
const restaurants: Restaurant[] = [{ id: 'el-volante', nombre: 'Restaurante El Volante' }, { id: 'second-test', nombre: 'Otro local de prueba' }];
const profiles = [{ id: 'alexandre', nombre_visible: 'Alexandre' }, { id: 'manoel', nombre_visible: 'Manoel' }];
const dishes: Dish[] = restaurants.map((r, i) => ({ id: `dish-${i}`, nombre: 'Croquetas', nombre_normalizado: 'croquetas', restaurante_id: r.id, restaurante_nombre: r.nombre, ultima_publicacion: '2026-11-15', ultima_opinion_id: i+1, total: 1, media: 90 - i * 10, foto_clave: `photo-${i}` }));
function mockApp(frontReviews: FrontReview[] = []) {
  let signedIn = false;
  globalThis.fetch = async (url) => {
    if (url === '/api/sesion') { signedIn = true; return Response.json({ok:true}); }
    if (url === '/api/config') return Response.json({ restaurante: restaurants[0], restaurantes: restaurants, perfiles: profiles, sesion: signedIn ? { ...profiles[1], administrador:false } : null });
    if (url === '/api/catalogo') return Response.json({ platos: dishes, ultimas_opiniones: frontReviews });
    for (const [i, r] of restaurants.entries()) {
      if (url === `/api/restaurantes/${r.id}`) return Response.json({ restaurante: r });
      if (url === `/api/restaurantes/${r.id}/platos`) return Response.json({ platos: [dishes[i]] });
      if (url === `/api/platos/${dishes[i].id}`) return Response.json({ restaurante: r, plato: dishes[i], opiniones: [] });
    }
    return Response.json({ error: 'No encontramos este restaurante.' }, { status: 404 });
  };
}

test('Home always shows the carousel, search and dishes in order, even with an old layout preference', async () => {
  const reviews = profiles.map((profile, i) => ({
    id: i + 1, plato_id: dishes[0].id, plato_nombre: dishes[0].nombre, restaurante_nombre: restaurants[0].nombre,
    nombre_visible: profile.nombre_visible, titulo: 'Cronista de la Casa', foto_clave: 'photo-0', valoracion: 90 - i, comentario: 'Muy ricas',
  }));
  mockApp(reviews);
  dom.window.localStorage.setItem('plan-bacon.vista-inicio', 'explorar');
  const view = render(<App/>);
  // Wait for the second asynchronous load (configuration, then catalog) before
  // querying accessible names across the whole page in JSDOM.
  await waitFor(() => assert.ok(view.container.querySelector('.front-rail')), { timeout: 5000 });
  const cover = view.getByRole('region', { name: 'La mesa opina' });
  const input = view.getByRole('searchbox', { name: 'Buscar por nombre de plato' });
  assert.equal(view.getByRole('heading', { level: 1 }).textContent, 'Plan Bacon');
  assert.deepEqual(view.getAllByRole('heading', { level: 2 }).map(h => h.textContent), ['La mesa opina', 'Platos']);
  assert.equal(document.title, 'Plan Bacon · Nuestra mesa');
  const cards = () => view.queryAllByRole('heading', { name: 'Croquetas', level: 3 }).filter(h => h.closest('.catalog-card'));

  assert.equal(view.queryByLabelText('Vista de inicio'), null);
  assert.equal(within(cover).queryByText('Explorar platos'), null);
  assert.equal(cards().length, 2);
  assert.ok(cover.compareDocumentPosition(input) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.ok(input.compareDocumentPosition(cards()[0]) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.equal(within(cover).queryByRole('button', { name: /opinión/i }), null);
  assert.equal(within(cover).queryByText(/Opinión \d+ de \d+|Ver conversación/), null);

  input.focus();
  fireEvent.change(input, { target: { value: 'caldo' } });
  assert.equal(cards().length, 0);
  assert.ok(view.getByText('0 platos'));
  assert.equal(dom.window.document.activeElement, input);
  fireEvent.change(input, { target: { value: '' } });
  assert.equal(cards().length, 2);

  const links = within(cover).getAllByRole('link');
  assert.equal(links.length, reviews.length);
  const dish = view.container.querySelector<HTMLElement>(`.catalog-card[href="#/platos/${reviews[1].plato_id}"]`);
  assert.ok(dish);
  assert.ok(dish.querySelector('.catalog-score.outstanding'));
  assert.ok(within(dish).getByText('De lo mejor'));
  assert.equal(within(cover).queryByText('De lo mejor'), null);
  assert.doesNotMatch(cover.textContent ?? '', /Alexandre|Manoel|Cronista de la Casa/);
  for (const [i, link] of links.entries()) {
    const { valoracion } = reviews[i];
    assert.equal(link.getAttribute('aria-label'), `Conversación ${i + 1} de 2 sobre Croquetas, Restaurante El Volante, ${valoracion} de 100`);
    assert.ok(within(link).getByText('El Volante'));
    const score = within(link).getByLabelText(`Nota: ${valoracion} de 100`);
    assert.ok(score.matches('.catalog-score'));
    assert.equal(score.textContent?.replace(/\s/g, ''), `${valoracion}/100`);
    assert.equal(score.classList.contains('outstanding'), valoracion >= 90);
    assert.equal(score.closest('.front-photo'), null);
  }
  const second = links[1];
  assert.ok(within(second).getByText('Muy ricas', { exact: false }));
  fireEvent.click(within(second).getByRole('img'));
  assert.equal(dom.window.location.hash, '#/platos/dish-0/opiniones/2/hilo');
  dom.window.history.back();
  await waitFor(() => assert.equal(dom.window.document.activeElement?.getAttribute('data-review-id'), '2'));
});

test('Group catalog: profile opens all dishes, same names remain distinct, and filters survive a round trip', async () => {
  mockApp();
  const view = render(<App/>);
  const cards = () => Array.from(view.container.querySelectorAll('.catalog-card'));
  await waitFor(() => assert.equal(cards().length, 2));
  assert.deepEqual(cards().map(a => a.getAttribute('href')), ['#/platos/dish-1','#/platos/dish-0']);
  assert.deepEqual(cards().map(a => a.querySelector('.catalog-restaurant')?.textContent), ['Otro local de prueba','El Volante']);
  fireEvent.click(view.getByRole('button', { name: 'Añadir' }));
  assert.equal(view.getByRole('link', { name: 'Añadir plato' }).getAttribute('href'), '#/anadir-plato');
  assert.equal(view.getByRole('link', { name: 'Añadir menú de hoy' }).getAttribute('href'), '#/anadir-menu');
  fireEvent.click(view.getByRole('button', { name: 'Añadir' }));
  fireEvent.change(view.getByLabelText('Buscar por nombre de plato'), { target: { value: 'cróq' } });
  fireEvent.click(cards()[0]);
  await waitFor(() => assert.ok(view.getByRole('button', { name: 'Valorar plato' })));
  assert.equal(document.title, 'Croquetas · Plan Bacon');
  assert.equal(view.getByRole('link', { name: 'Volver a los platos' }).getAttribute('href'), '#/?q=cr%C3%B3q');
  fireEvent.click(view.getByRole('link', { name: 'Volver a los platos' }));
  await waitFor(() => assert.equal(cards().length, 2));
  fireEvent.click(view.getByRole('button', { name: /^Filtros/ }));
  fireEvent.change(view.getByLabelText('Restaurante'), { target: { value: 'second-test' } });
  await waitFor(() => assert.equal(cards().length, 1));
  assert.equal(cards()[0].getAttribute('href'), '#/platos/dish-1');
  fireEvent.change(view.getByRole('combobox', { name: 'Ordenar por' }), { target: { value: 'rating' } });
  fireEvent.click(cards()[0]);
  await waitFor(() => assert.ok(view.getByRole('button', { name: 'Valorar plato' })));
  fireEvent.click(view.getByRole('link', { name: 'Volver a los platos' }));
  await waitFor(() => assert.equal(cards().length, 1));
  assert.equal((view.getByLabelText('Buscar por nombre de plato') as HTMLInputElement).value, 'cróq');
  fireEvent.click(view.getByRole('button', { name: /^Filtros/ }));
  assert.equal((view.getByLabelText('Ordenar por') as unknown as HTMLSelectElement).value, 'rating');
  fireEvent.click(view.getByRole('button', { name: 'Añadir' }));
  assert.equal(view.getByRole('button', { name: /^Filtros/ }).getAttribute('aria-expanded'), 'false');
  const add = view.getByRole('link', { name: 'Añadir plato' });
  assert.equal(add.getAttribute('href'), '#/restaurantes/second-test/nuevo');
  fireEvent.click(add);
  await waitFor(() => assert.ok(view.getByLabelText('PIN de 3 cifras')));
  fireEvent.change(view.getByLabelText('Tu nombre'), {target:{value:'manoel'}});
  fireEvent.change(view.getByLabelText('PIN de 3 cifras'), {target:{value:'007'}});
  fireEvent.click(view.getByRole('button',{name:'Entrar'}));
  await waitFor(() => assert.equal((view.getByLabelText('¿Dónde lo comiste?') as unknown as HTMLSelectElement).value, 'second-test'));
  assert.ok(view.getByText('Lo añade Manoel'));
});

test('New dish: suggestions and writes use the selected restaurant, including duplicate resolution', async () => {
  const calls: Array<{ url: string; method: string }> = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method ?? 'GET' });
    if (init?.method === 'POST') {
      assert.equal(JSON.parse(init.body as string).perfil_id, 'alexandre');
      return Response.json({ error: 'Este plato ya existe.', plato: { id: 'concurrent-dish', nombre: 'Arroz' } }, { status: 409 });
    }
    return Response.json({ platos: [] });
  };
  const view = render(<NewDish restaurants={restaurants} initialRestaurant={restaurants[1].id} profile={profiles[0]} initialName="" onCreated={() => assert.fail('A duplicate must not be created')}/>);
  await waitFor(() => assert.equal(calls.length, 1));
  assert.ok(view.getByText('Otro local de prueba'));
  fireEvent.change(view.getByLabelText('Nombre del plato'), { target: { value: 'Arroz' } });
  fireEvent.click(view.getByRole('button', { name: 'Crear plato y valorar' }));
  await waitFor(() => assert.ok(view.getByRole('link', { name: 'Abrir plato' })));
  assert.deepEqual(calls, [{ url: '/api/restaurantes/second-test/platos', method: 'GET' }, { url: '/api/restaurantes/second-test/platos', method: 'POST' }]);
  assert.equal(view.getByRole('link', { name: 'Abrir plato' }).getAttribute('href'), '#/platos/concurrent-dish');
  assert.equal(view.getByRole('link', { name: 'Volver a los platos' }).getAttribute('href'), '#/restaurantes/second-test');
});

test('A member upgrades at sign-in, opens Mi perfil and confirms a new PIN', async () => {
  mockApp();
  const read = globalThis.fetch;
  let changed = 0;
  globalThis.fetch = async (url, init) => {
    if (url === '/api/sesion') {
      assert.deepEqual(JSON.parse(init?.body as string), {perfil_id:'manoel', pin:'012345', recordar:true, pin_nuevo:'007'});
    }
    if (url === '/api/mi-perfil/pin') {
      assert.deepEqual(JSON.parse(init?.body as string), {perfil_id:'manoel', pin_actual:'007', pin_nuevo:'000'});
      changed++;
      return Response.json({ok:true});
    }
    return read(url, init);
  };
  const view = render(<App/>);
  const fill = (label: string, value: string) => fireEvent.change(view.getByLabelText(label), {target:{value}});
  fireEvent.click(await view.findByRole('button', {name:'Entrar'}));
  fill('Tu nombre', 'manoel');
  fireEvent.click(view.getByRole('button', {name:'Tengo un PIN de 6 cifras'}));
  fill('PIN anterior de 6 cifras', '012345');
  fill('Nuevo PIN de 3 cifras', '007');
  fill('Repite el nuevo PIN', '008');
  assert.ok((view.getByRole('button', {name:'Guardar PIN y entrar'}) as HTMLButtonElement).disabled);
  assert.equal(view.getByRole('alert').textContent, 'Los dos PIN deben coincidir.');
  fill('Repite el nuevo PIN', '007');
  fireEvent.click(view.getByRole('button', {name:'Guardar PIN y entrar'}));
  fireEvent.click(await view.findByLabelText('Menú de Manoel'));
  fireEvent.click(view.getByRole('link', {name:'Mi perfil'}));
  await view.findByRole('heading', {name:'Cambiar mi PIN'});
  assert.equal(view.queryByRole('link', {name:'Personas'}), null);
  fill('PIN actual', '007');
  fill('Nuevo PIN de 3 cifras', '000');
  fill('Repite el nuevo PIN', '000');
  fireEvent.click(view.getByRole('button', {name:'Guardar PIN'}));
  await view.findByText('PIN actualizado. Usa el nuevo PIN la próxima vez que entres.');
  assert.equal(changed, 1);
  assert.equal((view.getByLabelText('PIN actual') as HTMLInputElement).value, '');
});

test('Mi perfil previews a selected photo, saves it in the header and restores the initial after removal', async () => {
  const member = profiles[1];
  const avatar = '/media/perfiles/fixture.jpg';
  const writes: string[] = [];
  globalThis.fetch = async (url, init) => {
    if (url === '/api/config') return Response.json({
      restaurante: restaurants[0], restaurantes: restaurants, perfiles: profiles,
      sesion: { ...member, administrador: false, avatar_url: null },
    });
    assert.equal(url, '/api/mi-perfil/foto');
    if (init?.method === 'PUT') {
      const data = init.body as FormData;
      assert.equal(data.get('perfil_id'), member.id);
      assert.equal((data.get('foto') as File).name, 'retrato.jpg');
      writes.push('PUT');
      return Response.json({ avatar_url: avatar });
    }
    assert.equal(init?.method, 'DELETE');
    assert.deepEqual(JSON.parse(init.body as string), { perfil_id: member.id });
    writes.push('DELETE');
    return Response.json({ avatar_url: null });
  };
  dom.window.history.replaceState(null, '', '/#/mi-perfil');
  const view = render(<App/>);
  const menu = await view.findByLabelText('Menú de Manoel');
  assert.equal(menu.textContent, 'M');
  const file = new File(['foto de prueba'], 'retrato.jpg', { type: 'image/jpeg' });
  fireEvent.change(view.getByLabelText('Subir foto'), { target: { files: [file] } });
  fireEvent.click(await view.findByRole('button', { name: 'Cancelar' }));
  assert.deepEqual(writes, []);
  fireEvent.change(view.getByLabelText('Subir foto'), { target: { files: [file] } });
  fireEvent.click(await view.findByRole('button', { name: 'Guardar foto' }));
  await waitFor(() => assert.equal(menu.querySelector('img')?.getAttribute('src'), avatar));
  assert.ok(view.getByLabelText('Cambiar foto'));
  fireEvent.click(view.getByRole('button', { name: 'Quitar foto' }));
  await waitFor(() => assert.equal(menu.textContent, 'M'));
  assert.equal(menu.querySelectorAll('img').length, 0);
  assert.deepEqual(writes, ['PUT', 'DELETE']);
});

test('Mi perfil never shows private likes for a previous account or a different cookie session', async () => {
  let member = profiles[1];
  let configReads = 0;
  let inboxReads = 0;
  let finishFirst: (response: Response) => void;
  const lateFirst = new Promise<Response>(resolve => { finishFirst = resolve; });
  globalThis.fetch = async url => {
    if (url === '/api/config') {
      configReads++;
      return Response.json({ restaurante: restaurants[0], restaurantes: restaurants, perfiles: profiles, sesion: member });
    }
    assert.equal(url, '/api/mi-perfil/me-gusta');
    inboxReads++;
    if (inboxReads === 1) return lateFirst;
    const otherSession = inboxReads === 2;
    return Response.json({
      perfil_id: otherSession ? profiles[1].id : member.id,
      personas: [{ id: 'visitante', nombre_visible: otherSession ? 'Nombre privado anterior' : 'Visitante de mi perfil' }],
    });
  };
  dom.window.history.replaceState(null, '', '/#/mi-perfil');
  const view = render(<App/>);
  const reveal = () => view.findByRole('button', { name: 'Ver quién ha dado me gusta' });
  fireEvent.click(await reveal());
  await waitFor(() => assert.equal(inboxReads, 1));
  member = profiles[0];
  fireEvent(window, new dom.window.Event('plan-bacon-session'));
  await view.findByLabelText('Menú de Alexandre');
  finishFirst!(Response.json({ perfil_id: profiles[1].id, personas: [{ id: 'privado', nombre_visible: 'Nombre privado anterior' }] }));
  const readsBeforeMismatch = configReads;
  fireEvent.click(await reveal());
  await waitFor(() => assert.ok(configReads > readsBeforeMismatch));
  assert.equal(view.queryAllByText('Nombre privado anterior').length, 0);
  fireEvent.click(await reveal());
  await view.findByText('Visitante de mi perfil');
  assert.equal(view.queryAllByText('Nombre privado anterior').length, 0);
});

test('Direct links: a saved dish URL resolves its restaurant, and an invalid restaurant never falls back to El Volante', async () => {
  mockApp(); sessionStorage.setItem('plan-bacon-profile', 'alexandre');
  dom.window.history.replaceState(null, '', '/#/platos/dish-1');
  const view = render(<App/>);
  await waitFor(() => assert.ok(view.getByRole('button', { name: 'Valorar plato' })));
  assert.ok(view.getByText('Otro local de prueba'));
  assert.equal(view.getByRole('link', { name: 'Volver a los platos' }).getAttribute('href'), '#/restaurantes/second-test');
  cleanup(); dom.window.history.replaceState(null, '', '/#/restaurantes/missing');
  const missing = render(<App/>);
  await waitFor(() => assert.ok(missing.getByRole('alert')));
  assert.equal(missing.queryByLabelText('Buscar por nombre de plato'), null);
  assert.ok(missing.getByRole('link', { name: 'Volver a los platos' }));
});

test('New dish: successful creation opens its dedicated first-review screen', async () => {
  globalThis.fetch = async (_url, init) => init?.method === 'POST'
    ? Response.json({ plato: { ...dishes[1], id: 'new-dish' } }, { status: 201 })
    : Response.json({ platos: [] });
  let created = false;
  const view = render(<NewDish restaurants={restaurants} initialRestaurant={restaurants[1].id} profile={profiles[0]} initialName="Arroz" onCreated={() => { created = true; }}/>);
  fireEvent.click(view.getByRole('button', { name: 'Crear plato y valorar' }));
  await waitFor(() => assert.equal(dom.window.location.hash, '#/platos/new-dish/valorar'));
  assert.equal(created, true);
});

test('Group add: name first, suggestions scoped to selected restaurant, and correct destination on save', async () => {
  mockApp();
  const read = globalThis.fetch;
  let destination = '';
  globalThis.fetch = async (url, init) => {
    if (init?.method === 'POST') {
      destination = String(url);
      return Response.json({ plato: { ...dishes[1], id: 'new-dish' } }, { status: 201 });
    }
    if (String(url) === '/api/restaurantes/second-test/platos') return Response.json({ platos: [] });
    return read(url, init);
  };
  const view = render(<NewDish restaurants={restaurants} initialRestaurant="" profile={profiles[0]} initialName="" onCreated={() => {}}/>);
  const name = view.getByLabelText('Nombre del plato') as HTMLInputElement;
  const pick = view.getByLabelText('¿Dónde lo comiste?');
  const submit = view.getByRole('button', { name: 'Crear plato y valorar' }) as HTMLButtonElement;
  fireEvent.change(name, { target: { value: 'Croquetas' } });
  assert.equal(submit.disabled, true);
  fireEvent.change(pick, { target: { value: 'el-volante' } });
  await waitFor(() => assert.ok(view.getByRole('link', { name: 'Abrir plato' })));
  fireEvent.change(pick, { target: { value: 'second-test' } });
  await waitFor(() => assert.equal(view.queryByRole('link', { name: 'Abrir plato' }), null));
  assert.equal(name.value, 'Croquetas');
  fireEvent.click(submit);
  await waitFor(() => assert.equal(dom.window.location.hash, '#/platos/new-dish/valorar'));
  assert.equal(destination, '/api/restaurantes/second-test/platos');
});

test('Adding a dish recognizes a saved alias in its restaurant before submitting', async () => {
  globalThis.fetch = async (url, init) => {
    assert.notEqual(init?.method, 'POST');
    const local = url === '/api/restaurantes/el-volante/platos';
    return Response.json({ platos: local ? [{ ...dishes[0], aliases: ['Fritos caseros'] }] : [] });
  };
  const view = render(<NewDish restaurants={restaurants} initialRestaurant={restaurants[0].id}
    profile={profiles[0]} initialName="FRITOS  CASEROS" onCreated={() => assert.fail()}/>);
  assert.equal((await view.findByRole('link', { name: 'Abrir plato' })).getAttribute('href'), '#/platos/dish-0');
  const create = view.getByRole('button', { name: 'Crear plato y valorar' }) as HTMLButtonElement;
  assert.ok(create.disabled);
  fireEvent.change(view.getByLabelText('Nombre del plato'), { target: { value: 'caseros frit' } });
  assert.ok(view.getByRole('link', { name: 'Croquetas' }));
  assert.equal(create.disabled, false);
  fireEvent.change(view.getByLabelText('¿Dónde lo comiste?'), { target: { value: restaurants[1].id } });
  await waitFor(() => assert.equal(view.queryByRole('link', { name: 'Croquetas' }), null));
});

test('A shared catalog link restores its controls and typing updates it without moving focus or filling history', async () => {
  mockApp();
  const hash = '#/restaurantes/second-test?q=cr%C3%B3q&orden=rating&menu=hoy';
  dom.window.history.replaceState(null, '', '/' + hash);
  const view = render(<App/>);
  const query = await view.findByLabelText('Buscar por nombre de plato') as HTMLInputElement;
  assert.equal(query.value, 'cróq');
  fireEvent.click(view.getByRole('button', { name: 'Filtros', expanded: false, description: 'Otro local de prueba · Mejor valorados' }));
  assert.equal((view.getByLabelText('Ordenar por') as unknown as HTMLSelectElement).value, 'rating');
  assert.equal((view.getByRole('checkbox', { name: 'Solo menú de hoy' }) as HTMLInputElement).checked, true);
  fireEvent.click(view.getByRole('button', { name: /^Filtros/ }));
  const length = dom.window.history.length;
  query.focus();
  for (const value of ['c', 'cr', 'croquetas + queso']) fireEvent.change(query, { target: { value } });
  assert.equal(dom.window.history.length, length);
  assert.equal(dom.window.document.activeElement, query);
  assert.equal(dom.window.location.hash, '#/restaurantes/second-test?q=croquetas+%2B+queso&orden=rating&menu=hoy');
  cleanup();
  const reopened = render(<App/>);
  assert.equal((await reopened.findByLabelText('Buscar por nombre de plato') as HTMLInputElement).value, 'croquetas + queso');
  fireEvent.click(reopened.getByRole('button', { name: /^Filtros/ }));
  assert.equal((reopened.getByLabelText('Restaurante') as unknown as HTMLSelectElement).value, 'second-test');
});

test('Back, forward and the explicit return restore the card after a review detour and a reload', async () => {
  mockApp();
  const view = render(<App/>);
  const secondCard = () => view.container.querySelector<HTMLAnchorElement>('a[data-dish-id="dish-0"]');
  await waitFor(() => assert.ok(secondCard()));
  fireEvent.click(secondCard()!);
  fireEvent.click(await view.findByRole('button', { name: 'Valorar plato' }));
  fireEvent.click(await view.findByRole('button', { name: '← Volver' }));
  await view.findByRole('button', { name: 'Valorar plato' });
  const lengthBeforeReturn = dom.window.history.length;
  assert.equal(dom.window.history.state.planBacon.origin.distance, 3);
  cleanup();
  const reopened = render(<App/>);
  fireEvent.click(await reopened.findByRole('link', { name: 'Volver a los platos' }));
  const expectRestored = () => assert.equal(dom.window.document.activeElement?.getAttribute('data-dish-id'), 'dish-0');
  await waitFor(expectRestored);
  assert.equal(dom.window.location.hash, '');
  assert.equal(dom.window.history.length, lengthBeforeReturn);
  dom.window.history.forward();
  await reopened.findByRole('button', { name: 'Valorar plato' });
  dom.window.history.back();
  await waitFor(expectRestored);
  // Exploring a different filter from a restored list starts a fresh branch.
  fireEvent.click(reopened.getByRole('button', { name: /^Filtros/ }));
  fireEvent.change(reopened.getByLabelText('Ordenar por'), { target: { value: 'rating' } });
  assert.equal(dom.window.location.hash, '#/?orden=rating');
  dom.window.history.back();
  // Focus can still be on the previous card before JSDOM processes Back.
  // Wait for the navigation itself so it cannot change the next test's URL.
  await waitFor(() => assert.equal(dom.window.location.hash, ''));
  await waitFor(expectRestored);
});

test('El directorio da prioridad al menú publicado, conserva los locales vacíos y vuelve a la búsqueda', async () => {
  const { serviceDate } = await import('../shared/menu');
  mockApp();
  const read = globalThis.fetch;
  globalThis.fetch = async (url, init) => url === '/api/catalogo'
    ? Response.json({ platos: [{ ...dishes[1], menu_fecha: serviceDate() }] }) : read(url, init);
  dom.window.history.replaceState(null, '', '/#/?q=croq');
  const view = render(<App/>);
  const search = await view.findByRole('searchbox');
  await view.findByText('1 plato');
  assert.equal((search as HTMLInputElement).value, 'croq');
  const sections = view.getByRole('button', { name: 'Secciones' });
  fireEvent.click(sections);
  fireEvent.keyDown(document, { key: 'Escape' });
  assert.equal(sections.getAttribute('aria-expanded'), 'false');
  assert.equal(document.activeElement, sections);
  fireEvent.click(sections);
  fireEvent.click(view.getByRole('link', { name: 'Restaurantes' }));
  const places = await view.findAllByRole('listitem');
  assert.equal(places.length, 2);
  assert.equal(within(places[0]).getByRole('link', {name: /Menú de hoy/}).getAttribute('href'), '#/restaurantes/second-test?menu=hoy');
  assert.ok(within(places[1]).getByText('0 platos'));
  assert.equal(within(places[1]).getByRole('link', {name: /Añadir menú/}).getAttribute('href'), '#/restaurantes/el-volante/menu');
  fireEvent.click(view.getByRole('link', { name: 'Volver a los platos' }));
  assert.equal(((await view.findByRole('searchbox')) as HTMLInputElement).value, 'croq');
});

test('Buscar aparta el carrusel, Intro enfoca el primer resultado y la vista de lista se conserva en esta pestaña', async () => {
  mockApp([{ id: 2, plato_id: dishes[0].id, plato_nombre: 'Croquetas', restaurante_nombre: restaurants[0].nombre,
    nombre_visible: 'Manoel', foto_clave: 'photo-0', valoracion: 93, comentario: 'Ricas' }]);
  const view = render(<App/>);
  await view.findByRole('region', {name: 'La mesa opina'});
  const input = view.getByRole('searchbox');
  fireEvent.change(input, { target: { value: 'croq' } });
  assert.equal(view.queryByRole('region', {name: 'La mesa opina'}), null);
  fireEvent.click(view.getByRole('button', { name: 'Lista compacta' }));
  fireEvent.keyDown(input, { key: 'Enter' });
  const first = view.container.querySelector('.layout-list a')!;
  assert.equal(first, document.activeElement);
  fireEvent.error(first.querySelector('img')!);
  assert.match(first.textContent!, /Foto no disponible/);
  fireEvent.click(first);
  fireEvent.click(await view.findByRole('link', { name: 'Volver a los platos' }));
  await view.findByRole('button', { name: 'Lista compacta', pressed: true });
  fireEvent.click(view.getByRole('button', {name: 'Borrar búsqueda'}));
  await view.findByRole('region', {name: 'La mesa opina'});
  assert.equal(view.getByRole('searchbox'), document.activeElement);
});

test('El alta ofrece valorar directamente la ficha coincidente y conserva el origen sin enviar una segunda alta', async () => {
  globalThis.fetch = async (_, options) => {
    assert.notEqual(options?.method, 'POST');
    return Response.json({ platos: [dishes[0]] });
  };
  const view = render(<NewDish restaurants={restaurants} initialRestaurant="el-volante" initialName="Croquetas"
    profile={profiles[0]} back="/restaurantes/el-volante?q=Croquetas" onCreated={() => assert.fail()}/>);
  const rate = await view.findByRole('link', { name: 'Valorar plato' });
  assert.equal(rate.getAttribute('href'), '#/platos/dish-0/valorar');
  assert.equal(view.getByRole('link', { name: 'Volver a los platos' }).getAttribute('href'), '#/restaurantes/el-volante?q=Croquetas');
  fireEvent.submit(view.container.querySelector('form')!);
});

test('Salir durante un alta lenta impide que la respuesta vuelva a abrir el formulario de valoración', async () => {
  let finish!: (response: Response) => void;
  let created = 0, requests = 0;
  globalThis.fetch = async (_, options) => {
    if (options?.method !== 'POST') return Response.json({ platos: [] });
    requests++;
    return new Promise<Response>(resolve => { finish = resolve; });
  };
  const view = render(<NewDish restaurants={restaurants} initialRestaurant="el-volante" initialName="Sopa"
    profile={profiles[0]} onCreated={() => created++}/>);
  const form = view.container.querySelector('form')!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  assert.equal(requests, 1);
  view.unmount();
  window.history.replaceState(null, '', '#/restaurantes');
  finish(Response.json({ plato: dishes[0] }));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(created, 0);
  assert.equal(window.location.hash, '#/restaurantes');
});

test('Al pasar una búsqueda larga al alta se indica cuánto sobra y se conserva el texto para corregirlo', async () => {
  globalThis.fetch = async () => Response.json({ platos: [] });
  const view = render(<NewDish restaurants={restaurants} initialRestaurant="el-volante" initialName={'x'.repeat(81)}
    profile={profiles[0]} onCreated={() => assert.fail()}/>);
  const name = view.getByLabelText('Nombre del plato') as HTMLInputElement;
  const submit = view.getByText('Crear plato y valorar') as HTMLButtonElement;
  assert.equal(name.value.length, 81);
  assert.equal(view.getByRole('alert').textContent, 'Acorta el nombre en 1 carácter.');
  assert.ok(submit.disabled);
  fireEvent.change(name, { target: { value: '  Sopa  ' } });
  assert.equal(view.queryByRole('alert'), null);
  assert.equal(submit.disabled, false);
  assert.ok(view.getByText('4/80'));
});
