import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { Detail } from '../shared/domain';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator });
const { render, fireEvent, cleanup, within } = await import('@testing-library/react');
const { DishDetail } = await import('../src/App');
const originalFetch = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; });

const detail: Detail = {
  restaurante: { id: 'el-volante', nombre: 'El Volante' },
  plato: { id: 'plato', nombre: 'Croquetas', nombre_normalizado: 'croquetas', restaurante_id: 'el-volante', restaurante_nombre: 'El Volante', media: 80, total: 3, foto_clave: 'foto-3', ultima_publicacion: null, ultima_opinion_id: 3 },
  opiniones: [
    { id: 1, nombre_visible: 'Alexandre', perfil_id: 'alexandre', valoracion: 90, creada_en: '2026-11-10T12:00:00Z', actualizada_en: '2026-11-14T12:00:00Z' },
    { id: 2, nombre_visible: 'Alexandre', perfil_id: 'alexandre', valoracion: 90, creada_en: '2026-11-11T12:00:00Z', actualizada_en: '2026-11-11T12:00:00Z' },
    { id: 3, nombre_visible: 'Persona eliminada', perfil_id: 'eliminado', perfil_disponible: false, valoracion: 60, creada_en: '2026-11-12T12:00:00Z', actualizada_en: '2026-11-12T12:00:00Z' },
  ].map(o => ({ ...o, plato_id: 'plato', foto_clave: `foto-${o.id}`, comentario: `Comentario completo ${o.id}.\nSegunda línea.` })),
};

test('La ficha abre fotos agrupadas y lista; ambas vistas conservan las opiniones, las fotos, las firmas y el orden', async () => {
  globalThis.fetch = async () => Response.json(detail);
  const view = render(<DishDetail id="plato" profile={null} notice="" onSaved={() => {}}/>);
  await view.findByRole('heading', { name: 'Croquetas' });
  const separate = view.getByRole('button', { name: 'Fotos y lista', pressed: true });
  const cards = view.getByRole('button', { name: 'Tarjetas', pressed: false });
  const reviews = view.getByRole('region', { name: 'Las opiniones de la mesa' });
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
  assert.deepEqual(within(reviews).getAllByRole('img').map(img => img.getAttribute('src')), ['/media/foto-2/full.jpg', '/media/foto-1/full.jpg', '/media/foto-3/full.jpg']);
  for (const opinion of detail.opiniones) assert.ok(reviews.textContent?.includes(opinion.comentario!));
  fireEvent.click(separate);
  assert.equal(within(reviews).queryAllByRole('img').length, 0);
  assert.deepEqual(scores(), ['90/100', '90/100', '60/100']);
  view.unmount();
  const reopened = render(<DishDetail id="plato" profile={null} notice="" onSaved={() => {}}/>);
  await reopened.findByRole('button', { name: 'Fotos y lista', pressed: true });
});

test('Un plato vacío conserva su llamada a valorar sin controles ni galerías vacías', async () => {
  globalThis.fetch = async () => Response.json({ ...detail, plato: { ...detail.plato, media: null, total: 0 }, opiniones: [] });
  const view = render(<DishDetail id="plato" profile={null} notice="" onSaved={() => {}}/>);
  await view.findByRole('heading', { name: 'La primera opinión puede ser la tuya' });
  assert.ok(view.getByText('Sin valorar'));
  assert.ok(view.getByRole('button', { name: 'Añadir valoración' }));
  assert.equal(view.queryByRole('group', { name: 'Vista del contenido' }), null);
  assert.equal(view.queryByRole('combobox'), null);
});

test('Un plato archivado permite consultar ambas vistas sin invitar a añadir valoraciones', async () => {
  globalThis.fetch = async () => Response.json({ ...detail, plato: { ...detail.plato, archivado: 1 } });
  const view = render(<DishDetail id="plato" profile={null} notice="" onSaved={() => {}}/>);
  await view.findByRole('button', { name: 'Fotos y lista', pressed: true });
  assert.equal(view.queryByRole('button', { name: 'Añadir valoración' }), null);
  assert.ok(view.getByRole('link', { name: 'Ver historial del restaurante' }));
  fireEvent.click(view.getByRole('button', { name: 'Tarjetas' }));
  assert.equal(view.getAllByRole('article').length, 3);
});
