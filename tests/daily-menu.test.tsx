import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { DailyMenuSnapshot } from '../shared/menu';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator });
const { render, fireEvent, cleanup, waitFor } = await import('@testing-library/react');
const { DailyMenu } = await import('../src/DailyMenu');
const originalFetch = globalThis.fetch;
afterEach(() => { cleanup(); window.localStorage.clear(); globalThis.fetch = originalFetch; });
const props = { restaurant: { id: 'local', nombre: 'Local de prueba' }, profile: { id: 'manoel', nombre_visible: 'Manoel' }, onSaved() {}, onCancel() {} };
const initial: DailyMenuSnapshot = {
  fecha: '2026-11-24', revision: null, platos: [],
  catalogo: [{ id: 'tortilla', nombre: 'Tortilla de patatas', aliases: [] }, { id: 'lentejas', nombre: 'Lentejas', aliases: ['Guiso de lentejas'] }],
};
async function enterDishes(view: ReturnType<typeof render>, names: string[]) {
  await view.findByLabelText('Plato 1');
  names.forEach((name, index) => {
    if (index) fireEvent.click(view.getByRole('button', { name: 'Añadir al menú' }));
    fireEvent.change(view.getByLabelText(`Plato ${index + 1}`), { target: { value: name } });
  });
}

test('El menú manual permite escribir, corregir y quitar platos, resolver coincidencias y confirmar las altas', async () => {
  const writes: unknown[] = [];
  let saved = 0;
  globalThis.fetch = async (url, init) => {
    assert.equal(url, '/api/restaurantes/local/menu');
    if (init?.method !== 'PUT') return Response.json(initial);
    writes.push(JSON.parse(init.body as string));
    return Response.json({ ok: true });
  };
  const view = render(<DailyMenu {...props} onSaved={() => saved++}/>);
  await view.findByLabelText('Plato 1');
  assert.equal(view.container.querySelector('input[type=file]'), null);
  assert.equal(view.queryByText('Foto del menú'), null);
  assert.ok((view.getByRole('button', { name: 'Publicar menú de hoy' }) as HTMLButtonElement).disabled);
  assert.equal(view.queryByText('Borrador guardado en este dispositivo.'), null);
  await enterDishes(view, ['Tortilla española', 'guiso de LÉNTEJAS', 'Merluzo', 'Plato descartado']);
  fireEvent.click(view.getByRole('button', { name: 'Quitar plato 4' }));
  fireEvent.change(view.getByLabelText('Plato 3'), { target: { value: 'Merluza' } });
  fireEvent.click(view.getByRole('button', { name: 'Publicar menú de hoy' }));
  assert.ok(view.getByRole('alert').textContent?.includes('plato 1'));
  fireEvent.click(view.getByRole('button', { name: 'Tortilla de patatas' }));
  assert.equal(writes.length, 0);
  assert.ok(view.getByText('Se añadirá al catálogo'));
  assert.ok(view.getByText('Ficha del catálogo · Lentejas'));
  fireEvent.click(view.getByRole('button', { name: 'Publicar menú de hoy' }));
  await waitFor(() => assert.equal(saved, 1));
  assert.deepEqual(writes, [{ fecha: initial.fecha, revision: null, perfil_id: 'manoel', platos: [
    { nombre: 'Tortilla española', plato_id: 'tortilla' }, { nombre: 'guiso de LÉNTEJAS', plato_id: 'lentejas' }, { nombre: 'Merluza', plato_id: null },
  ] }]);
});

test('Se puede elegir una ficha desde un campo vacío y añadir otro plato con foco en su nombre', async () => {
  let body: { platos: unknown[] } | undefined;
  globalThis.fetch = async (_url, init) => {
    if (init?.method !== 'PUT') return Response.json(initial);
    body = JSON.parse(init.body as string); return Response.json({ ok: true });
  };
  const view = render(<DailyMenu {...props}/>);
  fireEvent.click(await view.findByRole('button', { name: 'Buscar una ficha' }));
  fireEvent.change(view.getByLabelText('Buscar en el catálogo del restaurante'), { target: { value: 'Lent' } });
  fireEvent.change(view.getByLabelText('Usar ficha para el plato 1'), { target: { value: 'lentejas' } });
  assert.equal((view.getByLabelText('Plato 1') as HTMLInputElement).value, 'Lentejas');
  assert.ok(view.getByText('Ya está en el catálogo'));
  fireEvent.click(view.getByRole('button', { name: 'Añadir al menú' }));
  assert.equal(document.activeElement, view.getByLabelText('Plato 2'));
  fireEvent.change(view.getByLabelText('Plato 2'), { target: { value: 'Rapante frito' } });
  assert.equal(body, undefined);
  fireEvent.click(view.getByRole('button', { name: 'Publicar menú de hoy' }));
  await waitFor(() => assert.deepEqual(body?.platos, [
    { nombre: 'Lentejas', plato_id: 'lentejas' }, { nombre: 'Rapante frito', plato_id: null },
  ]));
});

test('El menú vacío no se publica y los nombres demasiado largos se conservan para corregirlos', async () => {
  globalThis.fetch = async (_url, init) => {
    assert.equal(init?.method, undefined);
    return Response.json(initial);
  };
  const view = render(<DailyMenu {...props}/>);
  await enterDishes(view, ['   ']);
  assert.ok((view.getByRole('button', { name: 'Publicar menú de hoy' }) as HTMLButtonElement).disabled);
  const longName = 'a'.repeat(81);
  fireEvent.change(view.getByLabelText('Plato 1'), { target: { value: longName } });
  fireEvent.click(view.getByRole('button', { name: 'Publicar menú de hoy' }));
  assert.ok(view.getByRole('alert').textContent?.includes('entre 1 y 80'));
  assert.equal((view.getByLabelText('Plato 1') as HTMLInputElement).value, longName);
  fireEvent.click(view.getByRole('button', { name: 'Quitar plato 1' }));
  assert.ok((view.getByRole('button', { name: 'Publicar menú de hoy' }) as HTMLButtonElement).disabled);
  fireEvent.click(view.getByRole('button', { name: 'Añadir al menú' }));
  assert.equal((view.getByLabelText('Plato 1') as HTMLInputElement).value, '');
});

test('La revisión recupera el menú guardado, permite crear una ficha distinta o buscar una sin palabras en común', async () => {
  let body: { platos: unknown[] } | undefined;
  globalThis.fetch = async (_url, init) => {
    if (init?.method !== 'PUT') return Response.json({ ...initial, revision: 'r1', platos: [{ nombre: 'Lentejas', plato_id: 'lentejas' }] });
    body = JSON.parse(init.body as string); return Response.json({ ok: true });
  };
  const view = render(<DailyMenu {...props}/>);
  await view.findByDisplayValue('Lentejas');
  fireEvent.click(view.getByRole('button', { name: 'Añadir al menú' }));
  fireEvent.change(view.getByLabelText('Plato 2'), { target: { value: 'Tortilla de camarones' } });
  fireEvent.click(view.getByRole('button', { name: 'Crear ficha nueva' }));
  fireEvent.click(view.getByRole('button', { name: 'Añadir al menú' }));
  fireEvent.change(view.getByLabelText('Plato 3'), { target: { value: 'Potaje de la casa' } });
  fireEvent.click(view.getAllByRole('button', { name: 'Buscar una ficha' })[1]);
  fireEvent.change(view.getByLabelText('Buscar en el catálogo del restaurante'), { target: { value: 'Lent' } });
  fireEvent.change(view.getByLabelText('Usar ficha para el plato 3'), { target: { value: 'lentejas' } });
  fireEvent.click(view.getByRole('button', { name: 'Publicar menú de hoy' }));
  await waitFor(() => assert.deepEqual(body?.platos, [
    { nombre: 'Lentejas', plato_id: 'lentejas' }, { nombre: 'Tortilla de camarones', plato_id: null }, { nombre: 'Potaje de la casa', plato_id: 'lentejas' },
  ]));
});

test('Una edición simultánea permite comparar y revisar de nuevo sin perder los platos escritos', async () => {
  let saves = 0;
  let saved = false;
  globalThis.fetch = async (_url, init) => {
    if (init?.method !== 'PUT') return Response.json(saves ? { ...initial, revision: 'r2', platos: [{ nombre: 'Lentejas', plato_id: 'lentejas' }] } : initial);
    saves++;
    const body = JSON.parse(init.body as string);
    if (saves === 1) return Response.json({ error: 'El menú ha cambiado.', codigo: 'menu_cambiado' }, { status: 409 });
    assert.equal(body.revision, 'r2'); assert.equal(body.platos[0].nombre, 'Merluza al horno');
    return Response.json({ ok: true });
  };
  const view = render(<DailyMenu {...props} onSaved={() => { saved = true; }}/>);
  await enterDishes(view, ['Merluza']);
  fireEvent.change(view.getByLabelText('Plato 1'), { target: { value: 'Merluza al horno' } });
  fireEvent.click(view.getByRole('button', { name: 'Publicar menú de hoy' }));
  fireEvent.click(await view.findByRole('button', { name: 'Comparar con el menú actual' }));
  await view.findByText('Lentejas');
  assert.ok(view.getByDisplayValue('Merluza al horno'));
  fireEvent.click(view.getByRole('button', { name: 'Continuar con mi borrador' }));
  fireEvent.click(view.getByRole('button', { name: 'Publicar menú de hoy' }));
  await waitFor(() => assert.equal(saved, true));
  assert.equal(saves, 2);
});

test('La edición manual conserva el menú existente y rechaza nombres repetidos sin escribir en el catálogo', async () => {
  globalThis.fetch = async (_url, init) => {
    assert.equal(init?.method, undefined);
    return Response.json({ ...initial, revision: 'r1', platos: [{ nombre: 'Lentejas', plato_id: 'lentejas' }] });
  };
  const view = render(<DailyMenu {...props}/>);
  await view.findByDisplayValue('Lentejas');
  assert.ok(view.getByDisplayValue('Lentejas'));
  fireEvent.click(view.getByRole('button', { name: 'Añadir al menú' }));
  fireEvent.change(view.getByLabelText('Plato 2'), { target: { value: ' LÉNTEJAS ' } });
  fireEvent.click(view.getByRole('button', { name: 'Publicar menú de hoy' }));
  assert.ok(view.getByRole('alert').textContent?.includes('repetido'));
});

test('El borrador conserva líneas, orden y ficha por perfil, fecha y restaurante hasta confirmar', async () => {
  let day = initial.fecha;
  let writes = 0;
  globalThis.fetch = async (_url, init) => {
    if (init?.method === 'PUT') {
      const body = JSON.parse(init.body as string);
      assert.deepEqual(body.platos, [{ nombre: 'Tortilla española', plato_id: 'tortilla' }, { nombre: 'Bacalao', plato_id: null }]);
      writes++;
      return Response.json({ ok: true });
    }
    return Response.json({ ...initial, fecha: day });
  };
  let editor = render(<DailyMenu {...props}/>);
  await enterDishes(editor, ['Tortilla española', 'Merluza']);
  fireEvent.click(await editor.findByRole('button', { name: 'Tortilla de patatas' }));
  fireEvent.change(editor.getByLabelText('Plato 2'), { target: { value: 'Bacalao' } });
  editor.unmount();

  for (const variant of [{ ...props, profile: { id: 'otro', nombre_visible: 'Otra persona' } },
    { ...props, restaurant: { id: 'otro', nombre: 'Otro local' } }, props]) {
    if (variant === props) day = '2026-11-25';
    const other = render(<DailyMenu {...variant}/>);
    await other.findByRole('button', { name: 'Añadir al menú' });
    assert.equal(other.queryByDisplayValue('Bacalao'), null);
    other.unmount();
  }

  day = initial.fecha;
  editor = render(<DailyMenu {...props}/>);
  await editor.findByText('Borrador recuperado en este dispositivo.');
  assert.ok(editor.getByText('Ficha del catálogo · Tortilla de patatas'));
  assert.equal((editor.getByLabelText('Plato 2') as HTMLInputElement).value, 'Bacalao');
  fireEvent.click(editor.getByRole('button', { name: 'Publicar menú de hoy' }));
  await waitFor(() => assert.equal(writes, 1));
  editor.unmount();
  const clean = render(<DailyMenu {...props}/>);
  await clean.findByRole('button', { name: 'Añadir al menú' });
  assert.equal(clean.queryByDisplayValue('Bacalao'), null);
});

test('Una ficha archivada en un borrador exige elegir de nuevo aunque no haya coincidencias', async () => {
  let data = initial;
  const submitted: { revision: string; platos: unknown[] }[] = [];
  globalThis.fetch = async (_url, init) => {
    if (init?.method !== 'PUT') return Response.json(data);
    submitted.push(JSON.parse(init.body as string));
    return Response.json({ ok: true });
  };
  let editor = render(<DailyMenu {...props}/>);
  await enterDishes(editor, ['Tortilla española']);
  fireEvent.click(await editor.findByRole('button', { name: 'Tortilla de patatas' }));
  editor.unmount();
  data = { ...initial, revision: 'publicacion-nueva', catalogo: [] };
  editor = render(<DailyMenu {...props}/>);
  assert.ok(await editor.findByDisplayValue('Tortilla española'));
  assert.ok((editor.getByRole('button', { name: 'Publicar menú de hoy' }) as HTMLButtonElement).disabled);
  fireEvent.click(editor.getByRole('button', { name: 'Continuar con mi borrador' }));
  fireEvent.click(editor.getByRole('button', { name: 'Publicar menú de hoy' }));
  assert.equal(submitted.length, 0);
  assert.ok(editor.getByText('La ficha elegida ha cambiado. Revisa el vínculo.'));
  fireEvent.click(editor.getByRole('button', { name: 'Crear ficha nueva' }));
  fireEvent.click(editor.getByRole('button', { name: 'Publicar menú de hoy' }));
  await waitFor(() => assert.equal(submitted[0]?.revision, 'publicacion-nueva'));
  assert.deepEqual(submitted[0].platos, [{ nombre: 'Tortilla española', plato_id: null }]);
});

test('Retirar opera sobre la publicación, permite cancelar y conserva un borrador incluso vacío', async () => {
  const published = { ...initial, revision: 'publicada', platos: [{ nombre: 'Lentejas', plato_id: 'lentejas' }] };
  let removed = 0, saved = 0;
  let deletes = 0;
  globalThis.fetch = async (_url, init) => {
    if (init?.method !== 'DELETE') return Response.json(published);
    assert.deepEqual(JSON.parse(init.body as string), { fecha: initial.fecha, revision: 'publicada', perfil_id: 'manoel' });
    deletes++; return Response.json({ fecha: initial.fecha, revision: 'retirada' });
  };
  let editor = render(<DailyMenu {...props}/>);
  await editor.findByDisplayValue('Lentejas');
  fireEvent.click(editor.getByRole('button', { name: 'Quitar plato 1' }));
  editor.unmount();
  editor = render(<DailyMenu {...props} onSaved={() => saved++} onWithdrawn={() => removed++}/>);
  await editor.findByText('Borrador recuperado en este dispositivo.');
  assert.equal(editor.queryByDisplayValue('Lentejas'), null);
  fireEvent.click(editor.getByRole('button', { name: 'Retirar menú de hoy' }));
  assert.ok(editor.getByText(/Retirar el menú de Local de prueba del 24 de noviembre/));
  fireEvent.click(editor.getByRole('button', { name: 'Cancelar retirada' }));
  assert.equal(deletes, 0);
  fireEvent.click(editor.getByRole('button', { name: 'Retirar menú de hoy' }));
  fireEvent.click(editor.getByRole('button', { name: 'Sí, retirar este menú' }));
  await waitFor(() => assert.equal(removed, 1));
  assert.equal(deletes, 1); assert.equal(saved, 0);
  editor.unmount();
  globalThis.fetch = async () => Response.json({ ...initial, revision: 'retirada' });
  editor = render(<DailyMenu {...props}/>);
  await editor.findByText('Borrador recuperado en este dispositivo.');
  assert.equal(editor.queryByRole('button', { name: 'Retirar menú de hoy' }), null);
  fireEvent.click(editor.getByRole('button', { name: 'Descartar borrador' }));
  fireEvent.click(editor.getByRole('button', { name: 'Sí, descartar borrador' }));
  assert.equal(editor.queryByRole('button', { name: 'Descartar borrador' }), null);
});

test('Un cambio externo durante la retirada exige comparar antes de operar con la nueva revisión', async () => {
  let deletes = 0;
  globalThis.fetch = async (_url, init) => {
    if (init?.method !== 'DELETE') return Response.json({ ...initial, revision: deletes ? 'r2' : 'r1',
      platos: [{ nombre: deletes ? 'Tortilla' : 'Lentejas', plato_id: deletes ? 'tortilla' : 'lentejas' }] });
    deletes++;
    return Response.json({ error: 'Ha cambiado el menú.', codigo: 'menu_cambiado' }, { status: 409 });
  };
  const editor = render(<DailyMenu {...props}/>);
  fireEvent.click(await editor.findByRole('button', { name: 'Retirar menú de hoy' }));
  fireEvent.click(editor.getByRole('button', { name: 'Sí, retirar este menú' }));
  fireEvent.click(await editor.findByRole('button', { name: 'Comparar con el menú actual' }));
  await editor.findByText('Tortilla');
  fireEvent.click(editor.getByRole('button', { name: 'Usar la lista publicada' }));
  assert.ok(editor.getByDisplayValue('Tortilla'));
  assert.equal(deletes, 1);
});

test('El menú publicado con todos los platos archivados sigue disponible para retirar', async () => {
  let publicado = true;
  globalThis.fetch = async (_url, init) => {
    if (init?.method === 'DELETE') {
      publicado = false;
      return Response.json({ fecha: initial.fecha, revision: 'retirado' });
    }
    return Response.json({ ...initial, revision: publicado ? 'vigente' : 'retirado', platos: [], publicado });
  };
  let editor = render(<DailyMenu {...props}/>);
  fireEvent.click(await editor.findByRole('button', { name: 'Retirar menú de hoy' }));
  fireEvent.click(editor.getByRole('button', { name: 'Sí, retirar este menú' }));
  await waitFor(() => assert.equal(publicado, false));
  editor.unmount();
  editor = render(<DailyMenu {...props}/>);
  await editor.findByRole('button', { name: 'Añadir al menú' });
  assert.equal(editor.queryByRole('button', { name: 'Retirar menú de hoy' }), null);
});

test('Completar un fragmento usa el nombre de la ficha y avanzar con Intro nunca publica el menú', async () => {
  const writes: unknown[] = [];
  globalThis.fetch = async (_, init) => {
    if (init?.method !== 'PUT') return Response.json(initial);
    writes.push(JSON.parse(String(init.body)));
    return Response.json({ ok: true });
  };
  const editor = render(<DailyMenu {...props}/>);
  const first = await editor.findByLabelText('Plato 1') as HTMLTextAreaElement;
  fireEvent.change(first, { target: { value: 'len' } });
  fireEvent.click(editor.getByRole('button', { name: 'Lentejas' }));
  assert.equal(first.value, 'Lentejas');
  assert.equal(document.activeElement, first);
  assert.equal(fireEvent.keyDown(first, { key: 'Enter' }), false);
  const second = editor.getByLabelText('Plato 2');
  assert.equal(document.activeElement, second);
  fireEvent.change(second, { target: { value: ' LÉNTEJAS ' } });
  fireEvent.click(editor.getByRole('button', { name: 'Publicar menú de hoy' }));
  assert.equal(document.activeElement, second);
  assert.equal(second.getAttribute('aria-invalid'), 'true');
  assert.equal(second.getAttribute('aria-describedby'), editor.getByRole('alert').id);
  assert.match(editor.getByRole('alert').textContent!, /repetido.*en el plato 1/);
  fireEvent.change(second, { target: { value: 'Caldo' } });
  assert.equal(editor.queryByRole('alert'), null);
  assert.ok(editor.getByText('Se creará 1 ficha nueva.'));
  fireEvent.keyDown(first, { key: 'Enter' });
  assert.equal(document.activeElement, second);
  assert.equal(editor.queryByLabelText('Plato 3'), null);
  assert.equal(writes.length, 0);
  fireEvent.click(editor.getByRole('button', { name: 'Publicar menú de hoy' }));
  await waitFor(() => assert.deepEqual(writes, [{ fecha: initial.fecha, revision: null, perfil_id: 'manoel',
    platos: [{ nombre: 'Lentejas', plato_id: 'lentejas' }, { nombre: 'Caldo', plato_id: null }] }]));
});

test('El buscador del menú acepta una coincidencia con Intro y devuelve el foco con Escape', async () => {
  globalThis.fetch = async (_, init) => {
    assert.equal(init?.method, undefined);
    return Response.json(initial);
  };
  const editor = render(<DailyMenu {...props}/>);
  const first = await editor.findByLabelText('Plato 1') as HTMLTextAreaElement;
  const search = () => editor.getByLabelText('Buscar en el catálogo del restaurante');
  const open = () => fireEvent.click(editor.getByRole('button', { name: 'Buscar una ficha' }));
  open();
  assert.equal(document.activeElement, search());
  fireEvent.keyDown(search(), { key: 'Escape' });
  assert.equal(document.activeElement, first);
  open();
  fireEvent.change(search(), { target: { value: 'guiso' } });
  assert.equal(fireEvent.keyDown(search(), { key: 'Enter' }), false);
  assert.equal(first.value, 'Lentejas');
  assert.equal(document.activeElement, first);
  fireEvent.click(editor.getByRole('button', { name: 'Quitar plato 1' }));
  assert.equal(document.activeElement, editor.getByRole('button', { name: 'Añadir al menú' }));
});
