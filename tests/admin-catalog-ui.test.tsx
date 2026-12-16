import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator });
const { render, fireEvent, cleanup, waitFor, within } = await import('@testing-library/react');
const { AdminCatalog } = await import('../src/AdminCatalog');
const originalFetch = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; });

const inventory = {
  restaurantes: [
    { id: 'uno', nombre: 'Local uno', archivado: 0, total_opiniones: 5, total_platos: 3 },
    { id: 'dos', nombre: 'Local dos', archivado: 1, total_opiniones: 4, total_platos: 1 },
  ],
  platos: [
    { id: 'a', nombre: 'Tortilla casera', restaurante_id: 'uno', archivado: 0, total_opiniones: 2 },
    { id: 'b', nombre: 'Tortilla de patatas', restaurante_id: 'uno', archivado: 0, total_opiniones: 3 },
    { id: 'c', nombre: 'Pimientos', restaurante_id: 'dos', archivado: 0, total_opiniones: 4 },
    { id: 'd', nombre: 'Bocadillo', restaurante_id: 'uno', archivado: 1, total_opiniones: 0 },
  ],
};

function mockApi(onPost: (url: string, body: Record<string, unknown>) => Response = () => Response.json({ ok: true })) {
  const writes: { url: string; body: Record<string, unknown> }[] = [];
  globalThis.fetch = async (url, options) => {
    if (options?.method !== 'POST') {
      assert.equal(url, '/api/admin/catalogo');
      return Response.json(inventory);
    }
    const body = JSON.parse(options.body as string);
    writes.push({ url: String(url), body });
    return onPost(String(url), body);
  };
  return writes;
}

test('Unir muestra solo fichas activas del mismo local y conserva el destino elegido', async () => {
  const writes = mockApi();
  let changes = 0;
  const view = render(<AdminCatalog section="platos" onChanged={() => changes++}/>);
  fireEvent.click(await view.findByRole('button', { name: 'Gestionar Tortilla casera' }));
  assert.equal(view.getByRole('link', { name:'Ver valoraciones' }).getAttribute('href'), '#/platos/a');
  fireEvent.click(view.getByRole('button', { name: 'Unir platos' }));
  const target = view.getByRole('combobox', { name: 'Ficha que se conservará' });
  assert.equal(within(target).getAllByRole('option').length, 2);
  assert.equal((view.getByRole('button', { name: 'Unir platos' }) as HTMLButtonElement).disabled, true);
  fireEvent.change(target, { target: { value: 'b' } });
  assert.ok(view.getByText(/La ficha reunirá 5 valoraciones/));
  assert.equal(writes.length, 0);
  fireEvent.click(view.getByRole('button', { name: 'Unir platos' }));
  await waitFor(() => assert.equal(changes, 1));
  assert.deepEqual(writes, [{ url: '/api/admin/platos/a/unir', body: { destino_id: 'b' } }]);
});

test('La eliminación del restaurante identifica todas sus fichas y valoraciones, permite cancelar y comprueba el estado confirmado', async () => {
  const writes = mockApi(() => Response.json({ error: 'El catálogo ha cambiado.' }, { status: 409 }));
  const view = render(<AdminCatalog section="restaurantes" onChanged={() => assert.fail('No se ha guardado')}/>);
  fireEvent.click(await view.findByRole('button', { name: 'Gestionar Local uno' }));
  fireEvent.click(view.getByRole('button', { name: 'Eliminar restaurante' }));
  assert.ok(view.getByText(/3 platos y 5 valoraciones/));
  fireEvent.click(view.getByRole('button', { name: 'Cancelar' }));
  assert.equal(writes.length, 0);
  fireEvent.click(view.getByRole('button', { name: 'Eliminar restaurante' }));
  fireEvent.click(view.getByRole('button', { name: 'Eliminar definitivamente' }));
  assert.ok(await view.findByText('El catálogo ha cambiado.'));
  assert.deepEqual(writes, [{ url: '/api/admin/restaurantes/uno/eliminar', body: { nombre_esperado: 'Local uno', total_opiniones: 5, total_platos: 3 } }]);
  fireEvent.click(view.getByRole('button', { name: 'Actualizar la lista' }));
  await view.findByRole('button', { name: 'Gestionar Local uno' });
  assert.equal(view.queryByRole('button', { name: 'Eliminar definitivamente' }), null);
});

test('Los filtros permiten encontrar y restaurar una ficha archivada', async () => {
  const writes = mockApi();
  const view = render(<AdminCatalog section="platos" onChanged={() => {}}/>);
  fireEvent.change(await view.findByLabelText('Estado'), { target: { value: '1' } });
  assert.equal(view.queryByText('Tortilla casera'), null);
  fireEvent.click(view.getByRole('button', { name: 'Gestionar Bocadillo' }));
  fireEvent.click(view.getByRole('button', { name: 'Restaurar plato' }));
  fireEvent.click(view.getByRole('button', { name: 'Restaurar plato' }));
  await view.findByText('Has restaurado «Bocadillo».');
  assert.deepEqual(writes, [{ url: '/api/admin/platos/d/restaurar', body: {} }]);
});

test('Se puede añadir un local y corregir el nombre de un plato con caracteres españoles', async () => {
  const writes = mockApi();
  const props = { onChanged: () => {} };
  const view = render(<AdminCatalog section="restaurantes" {...props}/>);
  fireEvent.click(await view.findByRole('button', { name: 'Añadir restaurante' }));
  fireEvent.change(view.getByLabelText('Nombre del nuevo restaurante'), { target: { value: '  La Peña  ' } });
  fireEvent.click(view.getByRole('button', { name: 'Guardar restaurante' }));
  await view.findByText('Has añadido «La Peña».');
  view.rerender(<AdminCatalog section="platos" {...props}/>);
  fireEvent.click(await view.findByRole('button', { name: 'Gestionar Tortilla casera' }));
  fireEvent.click(view.getByRole('button', { name: 'Corregir nombre' }));
  fireEvent.change(view.getByLabelText('Nuevo nombre'), { target: { value: 'Tortilla española' } });
  fireEvent.click(view.getByRole('button', { name: 'Guardar nombre' }));
  await view.findByText(/Has guardado el nombre/);
  assert.deepEqual(writes, [
    { url: '/api/admin/restaurantes', body: { nombre: 'La Peña' } },
    { url: '/api/admin/platos/a/nombre', body: { nombre: 'Tortilla española', causa: 'error', nombre_esperado: 'Tortilla casera' } },
  ]);
});

test('El administrador puede saltar entre listados y limpiar los filtros sin perder el foco', async () => {
  const writes = mockApi();
  const view = render(<AdminCatalog section="platos" onChanged={() => {}}/>);
  const input = await view.findByLabelText('Buscar plato');
  const nav = within(view.getByRole('navigation', { name: 'Gestión de la mesa' }));
  assert.equal(nav.getByRole('link', { name: 'Platos' }).getAttribute('aria-current'), 'page');
  assert.equal(nav.getByRole('link', { name: 'Personas' }).getAttribute('href'), '#/administracion/personas');
  fireEvent.change(view.getByLabelText('Restaurante'), { target: { value: 'uno' } });
  assert.equal(view.getByRole('link', { name: 'Añadir plato' }).getAttribute('href'), '#/restaurantes/uno/nuevo');
  fireEvent.change(input, { target: { value: 'tortilla' } });
  assert.equal(view.getByRole('status').textContent, '2 de 4 resultados · Local uno');
  fireEvent.click(view.getByRole('button', { name: 'Limpiar filtros' }));
  assert.equal(document.activeElement, input);
  assert.equal(view.getByRole('status').textContent, '4 resultados');
  assert.equal(view.getByRole('link', { name: 'Añadir plato' }).getAttribute('href'), '#/anadir-plato');
  assert.equal(writes.length, 0);
});
