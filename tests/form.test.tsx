import 'fake-indexeddb/auto';
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { Dish, Opinion } from '../shared/domain';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, sessionStorage: dom.window.sessionStorage });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator });
const { act, render, fireEvent, waitFor, cleanup } = await import('@testing-library/react');
const { default: App, ReviewForm } = await import('../src/App');
const { RatingSlider } = await import('../src/RatingSlider');
const { ratingRepertoires } = await import('../src/ratingCopy');
const originalFetch = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; sessionStorage.clear(); dom.window.history.replaceState(null, '', '/'); });
const dish: Dish = { id: 'dish', nombre: 'Croquetas', nombre_normalizado: 'croquetas', restaurante_id: 'el-volante', restaurante_nombre: 'El Volante', ultima_publicacion: null, ultima_opinion_id: null, media: null, total: 0, foto_clave: null };
const profile = { id: 'alexandre', nombre_visible: 'Alexandre' };
const file = new File([new Uint8Array([1, 2, 3])], 'fixture.jpg', { type: 'image/jpeg' });

test('CA-08 UI: a new review needs a photo, a comment and an explicitly chosen score', async () => {
  let calls = 0;
  let saved = false;
  globalThis.fetch = async () => { calls++; return Response.json({ opinion: { id: 1 } }); };
  const view = render(<ReviewForm dish={dish} profile={profile} onCancel={() => {}} onSaved={() => { saved = true; }}/>);
  // The form mounts after IndexedDB resolves the local draft.
  await waitFor(() => assert.ok(view.container.querySelector('form.review-form')), { timeout: 5000 });
  fireEvent.click(view.getByRole('button', { name: 'Publicar valoración' }));
  assert.ok(view.getByText('Añade una foto de tu ración.'));
  assert.ok(view.getByText('Elige una puntuación entre 1 y 100.'));
  assert.ok(view.getByText('Escribe un comentario.'));
  assert.equal(calls, 0);
  fireEvent.change(view.getByRole('textbox', { name: /Comentario/i }), { target: { value: 'Bien doradas.' } });
  fireEvent.change(view.getByLabelText('Galería'), { target: { files: [file] } });
  fireEvent.click(view.getByRole('button', { name: 'Publicar valoración' }));
  assert.equal(calls, 0);
  assert.equal(view.getByRole('slider').getAttribute('aria-invalid'), 'true');
  assert.equal(view.queryByText('Añade una foto de tu ración.'), null);
  // Explicit selection of the initial midpoint is valid too.
  fireEvent.pointerUp(view.getByRole('slider'));
  fireEvent.click(view.getByRole('button', { name: 'Publicar valoración' }));
  await waitFor(() => assert.equal(saved, true));
  assert.equal(calls, 1);
});

test('Precise score controls only appear after a choice and respect both limits', () => {
  const chosen: number[] = [];
  const props = { dishName: dish.nombre, onChange: (value: number) => chosen.push(value), invalid: false, disabled: false };
  const view = render(<RatingSlider {...props} dedicated value={null}/>);
  assert.equal(view.queryByRole('button', { name: 'Sumar un punto' }), null);
  for (const value of [1, 99, 100]) {
    view.rerender(<RatingSlider {...props} dedicated value={value}/>);
    fireEvent.click(view.getByRole('button', { name: 'Restar un punto' }));
    fireEvent.click(view.getByRole('button', { name: 'Sumar un punto' }));
  }
  assert.deepEqual(chosen, [2, 98, 100, 99]);
});

test('An invalid replacement photo never publishes the previous one without an explicit decision', async () => {
  const target = { ...dish, id: 'keep-photo' };
  const previous: Opinion = { id: 8, plato_id: target.id, perfil_id: profile.id, nombre_visible: profile.nombre_visible, valoracion: 76, foto_clave: 'published-photo', comentario: 'Muy cremosas', creada_en: '2026-11-10T10:00:00Z', actualizada_en: '2026-11-10T10:00:00Z' };
  const updates: FormData[] = [];
  globalThis.fetch = async (_url, init) => {
    updates.push(init!.body as FormData);
    return Response.json({ opinion: previous });
  };
  let saved = false;
  const view = render(<ReviewForm dish={target} profile={profile} previous={previous} onCancel={() => {}} onSaved={() => { saved = true; }}/>);
  const gallery = await view.findByLabelText('Galería');
  fireEvent.change(gallery, { target: { files: [new File(['texto'], 'documento.txt', { type: 'text/plain' })] } });
  const save = view.getByRole('button', { name: 'Guardar cambios' });
  fireEvent.click(save);
  assert.match(view.getByRole('alert').textContent!, /JPEG/);
  assert.equal(document.activeElement, gallery);
  assert.equal(updates.length, 0);
  fireEvent.click(view.getByRole('button', { name: /Continuar con la foto/ }));
  fireEvent.click(save);
  await waitFor(() => assert.equal(saved, true));
  assert.equal(updates.length, 1);
  assert.equal(updates[0].has('foto'), false);
});

test('A visible required comment rejects empty and whitespace-only text and shows the counter near the limit', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({ opinion: { id: 2 } }); };
  const view = render(<ReviewForm dish={{ ...dish, id: 'required-comment' }} profile={profile} onCancel={() => {}} onSaved={() => {}}/>);
  const field = await view.findByRole('textbox', { name: /Comentario/i }) as HTMLTextAreaElement;
  const save = view.getByRole('button', { name: 'Publicar valoración' });
  assert.ok(field.required);
  assert.match(field.labels![0].textContent!, /Comentario\s*\*/);
  assert.equal(view.queryByText('Borrador guardado en este dispositivo'), null);
  fireEvent.change(view.getByRole('slider'), { target: { value: '82' } });
  fireEvent.change(view.getByLabelText('Galería'), { target: { files: [file] } });
  for (const blank of ['', '  \n  ']) {
    fireEvent.change(field, { target: { value: blank } });
    save.focus();
    fireEvent.click(save);
    const error = view.getByText('Escribe un comentario.');
    assert.ok(error.id);
    assert.ok(field.getAttribute('aria-describedby')?.split(' ').includes(error.id));
    assert.equal(field.getAttribute('aria-invalid'), 'true');
    assert.equal(document.activeElement, field);
    assert.equal(calls, 0);
  }
  fireEvent.change(field, { target: { value: 'x'.repeat(449) } });
  assert.equal(view.queryByText('Escribe un comentario.'), null);
  assert.equal(view.queryByText('449 / 500'), null);
  fireEvent.change(field, { target: { value: 'x'.repeat(450) } });
  assert.ok(view.getByText('450 / 500'));
  await view.findByText('Borrador guardado en este dispositivo');
});

test('Editing a published opinion without a comment requires text and keeps the existing score and photo', async () => {
  const target = { ...dish, id: 'legacy-opinion' };
  const previous: Opinion = { id: 7, plato_id: target.id, perfil_id: profile.id, nombre_visible: profile.nombre_visible, valoracion: 76, foto_clave: 'published-photo', comentario: null, creada_en: '2026-11-10T10:00:00Z', actualizada_en: '2026-11-10T10:00:00Z' };
  const updates: FormData[] = [];
  globalThis.fetch = async (url, init) => {
    assert.equal(url, '/api/platos/legacy-opinion/opiniones/7');
    assert.equal(init?.method, 'PUT');
    updates.push(init!.body as FormData);
    return Response.json({ opinion: { id: previous.id } });
  };
  let saved = false;
  const view = render(<ReviewForm dish={target} profile={profile} previous={previous} onCancel={() => {}} onSaved={() => { saved = true; }}/>);
  const field = await view.findByRole('textbox', { name: /Comentario/i }) as HTMLTextAreaElement;
  const save = view.getByRole('button', { name: 'Guardar cambios' });
  assert.equal(field.value, '');
  fireEvent.click(save);
  assert.ok(view.getByText('Escribe un comentario.'));
  assert.equal(document.activeElement, field);
  assert.equal(updates.length, 0);
  fireEvent.change(field, { target: { value: 'El rebozado estaba crujiente.' } });
  fireEvent.click(save);
  await waitFor(() => assert.equal(saved, true));
  assert.equal(updates.length, 1);
  assert.equal(updates[0].get('comentario'), 'El rebozado estaba crujiente.');
  assert.equal(updates[0].get('valoracion'), '76');
  assert.equal(updates[0].has('foto'), false);
});

for (const editing of [false, true]) test(`CA-07 UI: ${editing ? 'replacement' : 'new opinion'} retains file, score and comment across upload/save failures`, async () => {
  let attempts = 0;
  let saved = 0;
  const payloads: FormData[] = [];
  const urls: string[] = [];
  const methods: string[] = [];
  globalThis.fetch = async (_url, init) => {
    payloads.push(init!.body as FormData); urls.push(String(_url)); methods.push(init!.method!);
    attempts++;
    if (attempts < 3) return Response.json({ error: attempts === 1 ? 'No se pudo subir la foto.' : 'No se pudo confirmar el guardado.' }, { status: 503 });
    return Response.json({ opinion: { id: 1 } });
  };
  const previous: Opinion | undefined = editing ? { id: 1, plato_id: 'dish', perfil_id: 'alexandre', nombre_visible: 'Alexandre', foto_clave: 'old-photo', valoracion: 60, comentario: 'Anterior', creada_en: '2026-11-10T10:00:00Z', actualizada_en: '2026-11-10T10:00:00Z' } : undefined;
  const view = render(<ReviewForm dish={dish} profile={profile} previous={previous} onCancel={() => {}} onSaved={() => { saved++; }}/>);
  await waitFor(() => assert.ok(view.getByRole('slider')));
  if (editing) assert.ok(view.getByText('Conservamos tu foto actual'));
  fireEvent.change(view.getByLabelText('Galería'), { target: { files: [file] } });
  fireEvent.change(view.getByRole('slider'), { target: { value: '73' } });
  fireEvent.change(view.getByRole('textbox'), { target: { value: 'Comentario que no debe perderse.' } });
  const firstAction = editing ? 'Guardar cambios' : 'Publicar valoración';
  const retryAction = editing ? 'Reintentar edición' : 'Reintentar publicación';
  for (let attempt = 0; attempt < 2; attempt++) {
    fireEvent.click(view.getByRole('button', { name: attempt ? retryAction : firstAction }));
    await waitFor(() => assert.ok(view.getByRole('alert')));
    assert.equal((view.getByRole('slider') as HTMLInputElement).value, '73');
    assert.equal((view.getByRole('textbox') as HTMLTextAreaElement).value, 'Comentario que no debe perderse.');
    assert.match(view.getByAltText('Foto de tu ración').getAttribute('src')!, /^blob:/);
    assert.equal(saved, 0);
  }
  fireEvent.click(view.getByRole('button', { name: retryAction }));
  await waitFor(() => assert.equal(saved, 1));
  assert.equal(attempts, 3);
  assert.ok(urls.every(u => u === `/api/platos/dish/opiniones${editing ? '/1' : ''}`));
  assert.ok(methods.every(m => m === (editing ? 'PUT' : 'POST')));
  if (!editing) assert.equal(new Set(payloads.map(p => p.get('solicitud_id'))).size, 1);
  for (const payload of payloads) {
    assert.equal(payload.get('valoracion'), '73'); assert.equal(payload.get('comentario'), 'Comentario que no debe perderse.');
    assert.equal(payload.get('perfil_id'), 'alexandre'); assert.equal((payload.get('foto') as File).name, 'fixture.jpg');
  }
});

async function fillReview(dishId: string, onSaved: () => void) {
  const view = render(<ReviewForm dish={{ ...dish, id: dishId }} profile={profile} onCancel={() => {}} onSaved={onSaved}/>);
  const slider = await view.findByRole('slider');
  fireEvent.change(slider, { target: { value: '84' } });
  fireEvent.change(view.getByLabelText('Galería'), { target: { files: [file] } });
  fireEvent.change(view.getByRole('textbox'), { target: { value: 'Crujientes.' } });
  await view.findByText('Borrador guardado en este dispositivo');
  return view;
}

test('A synchronous form preparation failure releases the save button for an in-place retry', async t => {
  let saved = false;
  let requests = 0;
  globalThis.fetch = async () => { requests++; return Response.json({ opinion: { id: 2 } }); };
  const view = await fillReview('prepare', () => { saved = true; });
  t.mock.method(FormData.prototype, 'set', () => { throw new Error('Cannot prepare form'); }, { times: 1 });
  fireEvent.click(view.getByRole('button', { name: 'Publicar valoración' }));
  await view.findByText(/No se pudo preparar el envío/);
  assert.equal(requests, 0);
  fireEvent.click(view.getByRole('button', { name: 'Reintentar publicación' }));
  await waitFor(() => assert.equal(saved, true));
  assert.equal(requests, 1);
});

for (const stop of ['cancel', 'timeout']) test(`A stalled upload can recover after ${stop} with the same review and request key`, async t => {
  let saved = false;
  const forms: FormData[] = [];
  let started!: () => void;
  const sending = new Promise<void>(resolve => { started = resolve; });
  globalThis.fetch = async (_url, init) => {
    forms.push(init!.body as FormData);
    if (forms.length > 1) return Response.json({ opinion: { id: 3 } });
    started();
    const signal = init!.signal!;
    return new Promise<Response>((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  };
  const view = await fillReview(stop, () => { saved = true; });
  if (stop === 'timeout') t.mock.timers.enable({ apis: ['setTimeout'] });
  fireEvent.click(view.getByRole('button', { name: 'Publicar valoración' }));
  await act(async () => { await sending; });
  assert.ok(view.getByText(/Enviando la foto y esperando confirmación/));
  if (stop === 'timeout') {
    await act(async () => { t.mock.timers.tick(120_000); });
    t.mock.timers.reset();
  } else {
    fireEvent.click(view.getByRole('button', { name: 'Dejar de esperar' }));
  }
  await view.findByText(/No hemos recibido la confirmación/);
  assert.equal(saved, false);
  fireEvent.click(view.getByRole('button', { name: 'Reintentar publicación' }));
  await waitFor(() => assert.equal(saved, true));
  assert.equal(forms.length, 2);
  assert.ok(forms[0].get('solicitud_id'));
  assert.equal(forms[0].get('solicitud_id'), forms[1].get('solicitud_id'));
  for (const form of forms) {
    assert.equal(form.get('valoracion'), '84');
    assert.equal(form.get('comentario'), 'Crujientes.');
    assert.deepEqual(await (form.get('foto') as File).arrayBuffer(), await file.arrayBuffer());
  }
});

test('A confirmed review with failed draft cleanup can retry cleanup without publishing again', async t => {
  let saved = false;
  let publications = 0;
  const view = await fillReview('cleanup', () => { saved = true; });
  globalThis.fetch = async () => {
    publications++;
    t.mock.method(indexedDB, 'open', () => { throw new Error('Local storage unavailable'); }, { times: 1 });
    return Response.json({ opinion: { id: 4 } });
  };
  fireEvent.click(view.getByRole('button', { name: 'Publicar valoración' }));
  await view.findByText(/Queda una copia del borrador/);
  assert.ok(view.getByText('Valoración publicada.'));
  assert.equal(view.queryByRole('alert'), null);
  assert.equal(saved, false);
  fireEvent.click(view.getByRole('button', { name: 'Retirar copia del borrador' }));
  await waitFor(() => assert.equal(saved, true));
  assert.equal(publications, 1);
});

test('Dish UI: add another opinion, edit either own opinion and order by date or score', async () => {
  const opinions = [
    { id: 3, perfil_id: 'manoel', nombre_visible: 'Manoel', valoracion: 70, creada_en: '2026-11-12T12:00:00Z' },
    { id: 2, perfil_id: 'alexandre', nombre_visible: 'Alexandre', valoracion: 60, creada_en: '2026-11-11T12:00:00Z' },
    { id: 1, perfil_id: 'alexandre', nombre_visible: 'Alexandre', valoracion: 90, creada_en: '2026-11-10T12:00:00Z' },
  ].map(o => ({ ...o, plato_id: dish.id, foto_clave: 'foto', comentario: null, actualizada_en: o.creada_en }));
  globalThis.fetch = async url => url === '/api/config' ? Response.json({ restaurante: { id: 'el-volante', nombre: 'El Volante' }, perfiles: [profile], sesion: {...profile,administrador:false} }) : Response.json({ restaurante: { id: 'el-volante', nombre: 'Restaurante El Volante' }, plato: { ...dish, total: 3, media: 73.333 }, opiniones: opinions });
  dom.window.scrollTo = () => {};
  sessionStorage.setItem('plan-bacon-profile', profile.id);
  dom.window.history.replaceState(null, '', '/#/platos/dish');
  const view = render(<App/>);
  await waitFor(() => assert.ok(view.getByRole('button', { name: 'Valorar plato' })));
  const values = () => Array.from(view.container.querySelectorAll('article .rating-number')).map(n => n.textContent);
  assert.deepEqual(values(), ['70/100', '60/100', '90/100']);
  fireEvent.change(view.getByLabelText('Ordenar valoraciones'), { target: { value: 'rating' } });
  assert.deepEqual(values(), ['90/100', '70/100', '60/100']);
  assert.equal(view.getAllByRole('button', { name: /Editar mi valoración/ }).length, 2);
  fireEvent.click(view.getByRole('button', { name: 'Tarjetas' }));
  assert.deepEqual(values(), ['90/100', '70/100', '60/100']);
  fireEvent.click(view.getByRole('button', { name: /Editar mi valoración de 90 puntos/ }));
  await waitFor(() => assert.equal((view.getByRole('slider') as HTMLInputElement).value, '90'));
  fireEvent.click(view.getByRole('button', { name: 'Volver al plato' }));
  await waitFor(() => assert.ok(view.getByRole('button', { name: 'Valorar plato' })));
  fireEvent.click(view.getByRole('button', { name: /Editar mi valoración de 60 puntos/ }));
  await waitFor(() => assert.equal((view.getByRole('slider') as HTMLInputElement).value, '60'));
  fireEvent.click(view.getByRole('button', { name: 'Volver al plato' }));
  await waitFor(() => assert.ok(view.getByRole('button', { name: 'Valorar plato' })));
  fireEvent.click(view.getByRole('button', { name: 'Valorar plato' }));
  await waitFor(() => assert.equal(view.getByRole('slider').getAttribute('aria-valuetext')?.startsWith('Sin elegir'), true));
  assert.equal(view.queryByText('Conservamos tu foto actual'), null);
});

test('Rating slider: each gesture gets a different coherent repertoire without choosing a score on touch-down', () => {
  const chosen: number[] = [];
  const props = { dishName: 'Croquetas', value: 80, onChange: (value: number) => chosen.push(value), invalid: false, disabled: false };
  const view = render(<RatingSlider {...props}/>);
  const slider = view.getByRole('slider');
  const phrase = () => view.container.querySelector('.bacon-phrase')!.textContent;
  let previous = phrase();
  for (let gesture = 0; gesture < 12; gesture++) {
    fireEvent.pointerDown(slider);
    const current = phrase();
    assert.notEqual(current, previous);
    const repertoire = ratingRepertoires.find(set => set[4] === current)!;
    view.rerender(<RatingSlider {...props} value={95}/>);
    assert.equal(phrase(), repertoire[5]);
    view.rerender(<RatingSlider {...props}/>);
    assert.equal(phrase(), current);
    previous = current;
  }
  assert.deepEqual(chosen, []);
  fireEvent.pointerUp(slider);
  assert.deepEqual(chosen, [80]);
});

test('Rating slider: keyboard can explicitly choose the midpoint and disabled controls do not change it', () => {
  const chosen: number[] = [];
  const props = { dishName: 'Croquetas', value: null, onChange: (value: number) => chosen.push(value), invalid: true, disabled: false };
  const view = render(<RatingSlider {...props}/>);
  const slider = view.getByRole('slider');
  assert.equal(slider.getAttribute('aria-invalid'), 'true');
  assert.match(slider.getAttribute('aria-valuetext')!, /^Sin elegir/);
  assert.equal(view.container.querySelector('output')!.textContent, '—');
  fireEvent.keyDown(slider, { key: 'Enter' });
  assert.deepEqual(chosen, [50]);
  view.rerender(<RatingSlider {...props} disabled/>);
  fireEvent.keyDown(slider, { key: ' ' });
  fireEvent.pointerUp(slider);
  assert.deepEqual(chosen, [50]);
});
