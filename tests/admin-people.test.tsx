import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { JSDOM } from 'jsdom';
import type { Member } from '../shared/domain';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: dom.window.navigator });
const { render, fireEvent, waitFor, cleanup, within } = await import('@testing-library/react');
const { People } = await import('../src/Accounts');
const originalFetch = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; });

test('People: renaming and confirmed deletion refresh the list, cancelling deletion keeps the profile', async () => {
  const admin: Member = { id: 'admin', nombre_visible: 'Alexandre', administrador: true, pin_antiguo: false };
  let people = [
    { ...admin, activo: 1, opiniones: 3 },
    { id: 'other', nombre_visible: 'Alicia', activo: 0, opiniones: 2 },
  ];
  let deletes = 0;
  globalThis.fetch = async (url, options) => {
    if (url === '/api/personas' && !options?.method) return Response.json({ personas: people });
    if (url === '/api/personas/other/nombre') {
      const { nombre } = JSON.parse(String(options?.body));
      people = people.map(p => p.id === 'other' ? { ...p, nombre_visible: nombre } : p);
      return Response.json({ ok: true });
    }
    assert.equal(url, '/api/personas/other'); assert.equal(options?.method, 'DELETE');
    assert.deepEqual(JSON.parse(String(options?.body)), { nombre_confirmado: 'Alicia García' });
    deletes++; people = people.filter(p => p.id !== 'other');
    return Response.json({ ok: true });
  };
  const view = render(<People member={admin} onSelfReset={() => { throw Error(); }}/>);
  await view.findByText('Alicia');
  const row = (name: string) => within(view.getByText(name, { selector: 'strong' }).closest('li')!);
  const manage = (name: string, action: string) => {
    const item = row(name);
    fireEvent.click(item.getByText('Gestionar', { exact: false, selector: 'summary' }));
    fireEvent.click(item.getByRole('button', { name: action }));
  };
  manage('Alicia', 'Cambiar nombre');
  fireEvent.change(view.getByLabelText('Nombre visible'), { target: { value: 'Alicia García' } });
  fireEvent.click(view.getByRole('button', { name: 'Guardar nombre' }));
  await view.findByText('Alicia García');
  manage('Alicia García', 'Eliminar persona');
  fireEvent.click(view.getByRole('button', { name: 'Cancelar' }));
  assert.equal(deletes, 0);
  manage('Alicia García', 'Eliminar persona');
  fireEvent.click(view.getByRole('button', { name: 'Eliminar definitivamente' }));
  await waitFor(() => assert.equal(view.queryAllByText('Alicia García', { selector: 'strong' }).length, 0));
  assert.equal(deletes, 1);
  assert.equal(row('Alexandre').queryByText('Eliminar persona'), null);
});
