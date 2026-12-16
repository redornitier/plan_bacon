import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { useState } from 'react';
import { filterAndSort, normalizeName } from '../shared/domain';
import type { Dish } from '../shared/domain';
import { serviceDate } from '../shared/menu';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator });
const { render, fireEvent, waitFor, cleanup, within } = await import('@testing-library/react');
const { Catalog } = await import('../src/App');
const originalFetch = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; });

const dish = (nombre: string, media: number | null, total = 1): Dish => ({
  id: nombre, nombre, nombre_normalizado: normalizeName(nombre), restaurante_id: 'el-volante',
  restaurante_nombre: 'Restaurante El Volante', ultima_publicacion: null, ultima_opinion_id: null,
  media, total: media === null ? 0 : total, foto_clave: media === null ? null : `photo-${nombre}`,
});

function CatalogHarness() {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('name');
  const [onlyMenu, setOnlyMenu] = useState(false);
  return <Catalog restaurants={[{ id: 'el-volante', nombre: 'Restaurante El Volante' }]} restaurantId="el-volante" {...{ query, setQuery, sort, setSort, onlyMenu, setOnlyMenu }}/>;
}

test('The daily menu filter and marks use the service day in Madrid, including unrated dishes', async () => {
  assert.equal(serviceDate(new Date('2026-07-13T22:00:00Z')), '2026-07-14');
  assert.equal(serviceDate(new Date('2026-12-13T22:59:59Z')), '2026-12-13');
  assert.equal(serviceDate(new Date('2026-12-13T23:00:00Z')), '2026-12-14');
  const platos = [
    { ...dish('Merluza', null), menu_fecha: serviceDate() },
    { ...dish('Lentejas', 95), menu_fecha: '2020-01-01' },
    { ...dish('Pulpo', 90), menu_fecha: null },
  ];
  globalThis.fetch = async () => Response.json({ platos });
  const view = render(<CatalogHarness/>);
  const badge = await view.findByText('En el menú de hoy');
  assert.ok(within(badge.closest('a')!).getByText('Sin valorar'));
  const add = view.getByRole('button', { name: 'Añadir', expanded: false });
  assert.equal(view.queryByRole('link', { name: 'Añadir menú de hoy' }), null);
  fireEvent.click(add);
  const menu = view.getByRole('link', { name: 'Editar menú de hoy' });
  assert.equal(menu.getAttribute('href'), '#/restaurantes/el-volante/menu');
  menu.focus();
  fireEvent.keyDown(menu, { key: 'Escape' });
  assert.ok(document.activeElement === add);
  assert.equal(add.getAttribute('aria-expanded'), 'false');
  fireEvent.click(view.getByRole('checkbox', {name:'Solo menú de hoy'}));
  assert.ok(view.getByText('1 plato'));
  assert.equal(view.queryByText('Lentejas'), null);
  fireEvent.change(view.getByLabelText('Buscar por nombre de plato'), {target:{value:'lentejas'}});
  fireEvent.click(view.getByRole('button', {name:'Buscar en todo el catálogo'}));
  assert.ok(view.getByText('Lentejas'));
  assert.equal(view.queryByText('En el menú de hoy'), null);
});

test('Catalog: the distinction starts at exactly 90 and unreviewed dishes keep a useful placeholder', async () => {
  const dishes = [dish('Justo debajo', 89.99), dish('Exactamente noventa', 90), dish('Sobresaliente', 90.5), dish('Perfecto', 100), dish('Nuevo', null)];
  globalThis.fetch = async () => Response.json({ platos: dishes });
  const view = render(<CatalogHarness/>);
  await waitFor(() => assert.equal(view.getAllByText('De lo mejor').length, 3));
  for (const d of dishes) {
    const card = view.getByRole('heading', { name: d.nombre }).closest('a')!;
    const score = card.querySelector('.catalog-score');
    assert.equal(!!within(card).queryByText('De lo mejor'), d.media !== null && d.media >= 90);
    assert.equal(card.getAttribute('href'), `#/platos/${d.id}`);
    if (d.media === null) {
      assert.equal(score, null);
      assert.ok(within(card).getByText('Foto pendiente'));
      assert.ok(within(card).getByText('Sin valorar'));
    } else {
      assert.ok(score);
      assert.equal(score.classList.contains('outstanding'), d.media >= 90);
      assert.equal(score.closest('.catalog-photo'), null);
      assert.equal(within(card).getByRole('img').getAttribute('src'), `/media/${d.foto_clave}/thumb.jpg`);
    }
  }
  fireEvent.click(view.getByRole('button', { name: 'Añadir' }));
  assert.equal(view.getByRole('link', { name: 'Añadir plato' }).getAttribute('href'), '#/restaurantes/el-volante/nuevo');
});

test('Catalog: search stays active when changing sort, including most opinions and empty results', async () => {
  const dishes = [dish('Pollo asado', 90, 1), dish('Pollo al curry', 80, 3), dish('Pollo con fideos', 85, 3), dish('Ensalada', 100, 5)];
  globalThis.fetch = async () => Response.json({ platos: dishes });
  const view = render(<CatalogHarness/>);
  await waitFor(() => assert.ok(view.getByText('4 platos')));
  fireEvent.change(view.getByLabelText('Buscar por nombre de plato'), { target: { value: 'pollo' } });
  const names = () => Array.from(view.container.querySelectorAll('.catalog-card h3')).map(h => h.textContent);
  assert.deepEqual(names(), ['Pollo al curry', 'Pollo asado', 'Pollo con fideos']);
  assert.equal(view.queryByRole('combobox', { name: 'Ordenar por' }), null);
  fireEvent.click(view.getByRole('button', { name: /^Filtros/, expanded: false }));
  fireEvent.change(view.getByLabelText('Ordenar por'), { target: { value: 'rating' } });
  assert.deepEqual(names(), ['Pollo asado', 'Pollo con fideos', 'Pollo al curry']);
  fireEvent.change(view.getByLabelText('Ordenar por'), { target: { value: 'reviews' } });
  assert.deepEqual(names(), ['Pollo con fideos', 'Pollo al curry', 'Pollo asado']);
  assert.equal((view.getByLabelText('Buscar por nombre de plato') as HTMLInputElement).value, 'pollo');
  fireEvent.change(view.getByLabelText('Buscar por nombre de plato'), { target: { value: 'no existe' } });
  assert.ok(view.getByRole('heading', { name: 'No hay platos que coincidan con «no existe»' }));
  assert.ok(view.getByText('0 platos'));
});

test('Most opinions: break ties by average, then Spanish name; unreviewed dishes stay last', () => {
  const dishes = [dish('Zeta', 80, 2), dish('Nuevo', null), dish('Alfa', 80, 2), dish('Beta', 95, 2), dish('Frecuente', 70, 3)];
  assert.deepEqual(filterAndSort(dishes, '', 'reviews').map(d => d.nombre), ['Frecuente', 'Beta', 'Alfa', 'Zeta', 'Nuevo']);
  assert.equal(dishes[0].nombre, 'Zeta');
});

test('Search matches every term in the same name or alias, in either order, and ranks exact matches first', () => {
  const peas = dish('Salteado de guisantes con jamón', 80);
  const beans = dish('Judías a la gallega', 90);
  const tortilla = { ...dish('Tortilla de patatas', 70), aliases: ['Tortilla española'] };
  const extra = dish('Tortilla española con cebolla', 98);
  const dishes = [extra, peas, tortilla, beans];
  for (const query of ['guisantes jamon', 'JAMÓN GUIS', 'guisantes, jamón']) {
    assert.deepEqual(filterAndSort(dishes, query, 'name'), [peas]);
  }
  assert.deepEqual(filterAndSort(dishes, 'judias gallega', 'name'), [beans]);
  assert.deepEqual(filterAndSort(dishes, 'TORTILLA  ESPAÑOLA', 'rating'), [tortilla, extra]);
  assert.deepEqual(filterAndSort(dishes, 'españ tortilla', 'rating'), [extra, tortilla]);
  assert.deepEqual(filterAndSort(dishes, 'patatas española', 'name'), []);
  assert.deepEqual(filterAndSort([tortilla], 'tortilla', 'name'), [tortilla]);
});


test('An open catalog fetches the current menu when a filter or tab is reopened without fetching for every search', async () => {
  let published = 'Ayer';
  let reads = 0;
  globalThis.fetch = async () => {
    reads++;
    return Response.json({ platos: [{ ...dish(published, 80), menu_fecha: serviceDate() }] });
  };
  const view = render(<CatalogHarness/>);
  await view.findByText('Ayer');
  published = 'Merluza';
  fireEvent.click(view.getByRole('checkbox', {name:'Solo menú de hoy'}));
  await view.findByText('Merluza');
  assert.equal(reads, 2);
  const search = view.getByLabelText('Buscar por nombre de plato');
  fireEvent.change(search, {target:{value:'mer'}});
  fireEvent.change(search, {target:{value:''}});
  assert.equal(reads, 2);
  published = 'Caldo';
  const doc = dom.window.document;
  Object.defineProperty(doc, 'hidden', {configurable:true, value:true});
  try {
    fireEvent(doc, new dom.window.Event('visibilitychange'));
    assert.equal(reads, 2);
    Object.defineProperty(doc, 'hidden', {configurable:true, value:false});
    fireEvent(doc, new dom.window.Event('visibilitychange'));
    await view.findByText('Caldo');
    assert.equal(reads, 3);
  } finally { Reflect.deleteProperty(doc, 'hidden'); }
});

test('Una búsqueda larga se conserva en el campo sin repetirse en el estado vacío', async () => {
  globalThis.fetch = async () => Response.json({ platos: [dish('Sopa', 78)] });
  const view = render(<CatalogHarness/>);
  await view.findByText('Sopa');
  const input = view.getByRole('searchbox') as HTMLInputElement;
  fireEvent.change(input, { target: { value: 'x'.repeat(160) } });
  assert.equal(input.value.length, 160);
  assert.ok(view.getByRole('heading', { name: 'No hay platos con ese nombre' }));
});
