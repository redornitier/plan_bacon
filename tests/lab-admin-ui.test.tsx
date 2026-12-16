import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { JSDOM } from 'jsdom';
import type { Member } from '../shared/domain';

const dom = new JSDOM('<body></body>', { url: 'http://localhost', pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement });
dom.window.scrollTo = () => {};
const { render, fireEvent, cleanup, within } = await import('@testing-library/react');
const { default: App } = await import('../src/App');
const originalFetch = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; });

const path = '/administracion/permisos-laboratorio';
function open(route: string, administrador: boolean, lab_nivel?: Member['lab_nivel']) {
  const member = { id: 'm', nombre_visible: 'Mar', administrador, lab_nivel, pin_antiguo: false };
  let nivel = 0;
  let peopleRequests = 0;
  globalThis.fetch = async (url, options) => {
    if (url === '/api/config') return Response.json({ sesion: member, restaurantes: [], perfiles: [] });
    if (url === '/api/bacon-lab/personas') {
      peopleRequests++;
      return Response.json({ personas: [member, { id: 's', nombre_visible: 'Sol', lab_nivel: nivel }] });
    }
    if (url === '/api/bacon-lab/personas/s') {
      assert.equal(options?.method, 'PUT');
      assert.equal(new Headers(options?.headers).get('X-Plan-Bacon-Profile'), 'm');
      nivel = JSON.parse(String(options?.body)).nivel;
      return Response.json({ ok: true });
    }
    if (url === '/api/bacon-lab') return Response.json({ publicaciones: [] });
    return Response.json({ nuevas: 0 });
  };
  dom.window.history.replaceState(null, '', '#' + route);
  return { view: render(<App/>), peopleRequests: () => peopleRequests };
}

test('El administrador del laboratorio puede asignar niveles desde el panel con su propio rol', async () => {
  const { view } = open('/administracion', false, 1);
  const nav = await view.findByRole('navigation', { name: 'Secciones de administración' });
  assert.equal(within(nav).getAllByRole('link').length, 1);
  fireEvent.click(within(nav).getByRole('link', { name: 'Permisos de Bacon Lab' }));
  const other = await view.findByRole('combobox', { name: 'Nivel de Sol' });
  assert.equal(view.getByRole('combobox', { name: 'Nivel de Mar' }).hasAttribute('disabled'), true);
  fireEvent.change(other, { target: { value: '2' } });
  await view.findByText('Permiso actualizado para Sol.');
  assert.equal(await view.findByDisplayValue('2 · Experimentador'), other);
});

test('El administrador de la mesa sin nivel de desarrollo no obtiene acceso por URL directa', async () => {
  const { view, peopleRequests } = open(path, true, 2);
  await view.findByText('No encontramos esta página.');
  assert.equal(peopleRequests(), 0);
});

test('El rol del laboratorio por sí solo no permite gestionar las personas de la mesa', async () => {
  const { view } = open('/administracion/personas', false, 1);
  await view.findByText('Solo la persona administradora puede gestionar el grupo.');
});

test('El laboratorio añade Agentes a Ideas y Prompts y deja los permisos fuera de Herramientas', async () => {
  const { view, peopleRequests } = open('/bacon-lab', true, 1);
  await view.findByRole('button', { name: '+ Nueva idea' });
  assert.equal(document.title, 'Ideas · Bacon Lab · Plan Bacon');
  const nav = within(view.getByRole('navigation', { name: 'Laboratorios' }));
  assert.deepEqual(nav.getAllByRole('button').map(button => button.textContent), ['Ideas', 'Prompts', 'Agentes']);
  fireEvent.click(view.getByText('Herramientas'));
  assert.ok(view.getByRole('button', { name: 'Exportar Markdown' }));
  assert.equal(view.queryByRole('button', { name: /Permisos/ }), null);
  assert.equal(peopleRequests(), 0);
});

test('Los tres perfiles preparan texto revisable para Codex y reservan el modo ejecutivo al nivel 1', async () => {
  for (const level of [1, 2, 3] as const) {
    const { view } = open('/bacon-lab', false, level);
    const original = globalThis.fetch;
    globalThis.fetch = async (url, opts) => {
      if (url !== '/api/bacon-lab/agentes') return original(url, opts);
      assert.equal(new Headers(opts?.headers).get('X-Plan-Bacon-Profile'), 'm');
      return Response.json({ informes: [], hallazgos: [] });
    };
    fireEvent.click(await view.findByText('Agentes'));
    await view.findByRole('group', {name:'Elegir agente'});
    for (const title of ['El Destructor', 'El Inventor', 'El Perfeccionista']) {
      fireEvent.click(within(view.getByRole('group', {name:'Elegir agente'})).getByText(title));
      fireEvent.click(view.getByText('Preparar prompt'));
      const mode = view.getByLabelText('Modo');
      assert.equal(mode.querySelectorAll('option').length, level === 1 ? 3 : 2);
      fireEvent.change(mode, { target: { value: 'experimental' } });
      assert.match((view.getByLabelText('Prompt para Codex') as HTMLTextAreaElement).value, /copia aislada/);
      assert.ok(view.getByText('Copiar para Codex'));
      assert.equal(view.queryByRole('button', { name: /Ejecutar/ }), null);
    }
    cleanup();
  }
});
