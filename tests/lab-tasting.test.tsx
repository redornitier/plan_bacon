import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { serviceDate } from '../shared/menu';
import type { Detail, Opinion } from '../shared/domain';

const dom = new JSDOM('<body></body>', { url: 'http://localhost' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement });
const { render, fireEvent, cleanup } = await import('@testing-library/react');
const { LabTasting, tastingPair } = await import('../src/LabTasting');

const opinion = (id: number, perfil_id: string, creada_en: string) => ({
  id, perfil_id, creada_en, nombre_visible: perfil_id, plato_id: 'p', comentario: 'Con cebolla', valoracion: 70 + id, foto_clave: 'foto',
} as Opinion);
const older = opinion(1, 'Sol', '2026-03-03T11:00:00Z');
const last = opinion(4, 'Sol', '2026-04-04T11:00:00Z');
const second = opinion(2, 'Mar', '2026-03-08T11:00:00Z');
const detail = { plato: { id: 'p', nombre: 'Tortilla', total: 4, restaurante_nombre: 'La mesa' },
  opiniones: [older, last, second, opinion(3, 'Sol', '2026-04-03T23:00:00Z')] } as Detail;

test('La cata distingue dos días de Madrid, dos autores y fichas de otros restaurantes', () => {
  assert.deepEqual(tastingPair(detail), [older, last]);
  assert.deepEqual(tastingPair({ ...detail, opiniones: detail.opiniones.slice(1) }), [second, last]);
  assert.deepEqual(tastingPair({ ...detail, opiniones: [last, { ...second, plato_id: 'otro' }] }), []);
  assert.deepEqual(tastingPair({ ...detail, plato: { ...detail.plato, archivado: 1 } }), []);
});

test('El experimento oculta las notas hasta elegir y destaca solo estrenos de hoy sin escribir votos', async t => {
  const original = globalThis.fetch;
  t.after(() => { cleanup(); globalThis.fetch = original; });
  const calls: string[] = [];
  globalThis.fetch = async (url, opts) => {
    calls.push((opts?.method ?? 'GET') + ' ' + url);
    const dish = { ...detail.plato, total: 0, id: 's', nombre: 'Sopa', menu_fecha: serviceDate() };
    return Response.json(url === '/api/catalogo' ? { platos: [detail.plato, dish, { ...dish, id: 'a', menu_fecha: null }] } : detail);
  };
  const view = render(<LabTasting/>);
  const select = await view.findByRole('combobox');
  assert.equal(view.getAllByRole('link').length, 1);
  fireEvent.change(select, { target: { value: 'p' } });
  const pick = await view.findByRole('button', { name: 'Ración B' });
  assert.equal(view.queryByText('Sol'), null);
  fireEvent.click(pick);
  assert.ok(view.getByText(/subió 3 puntos/));
  assert.equal(view.getByText('Ver conversación B').getAttribute('href'), '#/platos/p/opiniones/4/hilo');
  assert.deepEqual(calls, ['GET /api/catalogo', 'GET /api/platos/p']);
});
