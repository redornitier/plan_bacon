import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<body></body>', { url: 'http://localhost', pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement });
dom.window.scrollTo = () => {};
const { render, fireEvent, cleanup } = await import('@testing-library/react');
const { BaconLab } = await import('../src/BaconLab');
const { Login } = await import('../src/Accounts');
const { PublicProfilePage } = await import('../src/SocialProfile');
const { Notifications } = await import('../src/Notifications');
const { TitulosPrivados } = await import('../src/Titulos');
const originalFetch = globalThis.fetch;
afterEach(() => { cleanup(); globalThis.fetch = originalFetch; });

const member = { id: 'm', nombre_visible: 'Mar', administrador: false, lab_nivel: 3, pin_antiguo: false } as const;

test('El acceso fallido conserva el perfil y devuelve al campo de PIN vacío sin revelar el valor anterior', async () => {
  globalThis.fetch = async () => Response.json({ error: 'Comprueba el PIN.' }, { status: 401 });
  const view = render(<Login profiles={[member]} onCancel={() => {}} onSuccess={() => assert.fail()}/>);
  const profile = view.getByLabelText('Tu nombre');
  const pin = view.getByLabelText('PIN de 3 cifras');
  assert.ok(profile instanceof dom.window.HTMLSelectElement);
  assert.ok(pin instanceof dom.window.HTMLInputElement);
  fireEvent.change(profile, { target: { value: member.id } });
  fireEvent.change(pin, { target: { value: '003' } });
  fireEvent.click(view.getByRole('button', { name: 'Entrar' }));
  await view.findByRole('alert');
  assert.equal(document.activeElement, pin);
  assert.equal(pin.value, '');
  assert.equal(profile.value, member.id);
});

test('El perfil público amplía y recoge la imagen de mayor resolución en el mismo botón', async () => {
  globalThis.fetch = async () => Response.json({ perfil: { ...member, avatar_url: '/miniatura', foto_url: '/foto' }, me_gusta: false });
  const view = render(<PublicProfilePage id={member.id} viewer={null} dishOrigin={null} onLogin={() => {}}/>);
  const portrait = await view.findByRole('button', { name: 'Ampliar foto de perfil de Mar', expanded: false });
  fireEvent.click(portrait);
  assert.equal(view.getByRole('button', { name: 'Reducir foto de perfil de Mar', expanded: true }), portrait);
  assert.equal(portrait.querySelector('img')?.getAttribute('src'), '/foto');
  fireEvent.click(portrait);
  assert.equal(portrait.getAttribute('aria-expanded'), 'false');
});

test('Bacon Lab filtra los temas y devuelve el foco al hilo al volver', async () => {
  const idea = { autor: 'Sol', autor_id: 's', tipo: 'idea', contenido: 'Propuesta', creada_en: '2026-12-01', actualizada_en: '2026-12-01', comentarios: [] };
  globalThis.fetch = async () => Response.json({ publicaciones: [
    { ...idea, id: 'a', titulo: 'Mesa de otoño' }, { ...idea, id: 'b', titulo: 'Sopa del día' },
  ] });
  const view = render(<BaconLab member={member} onPermissionsChanged={() => {}}/>);
  const input = await view.findByRole('searchbox');
  fireEvent.change(input, { target: { value: 'dia' } });
  assert.equal(view.queryByText('Mesa de otoño'), null);
  fireEvent.click(view.getByRole('button', { name: /Sopa del día/ }));
  fireEvent.click(view.getByRole('button', { name: /Volver a ideas/ }));
  assert.equal(document.activeElement, view.getByRole('button', { name: /Sopa del día/ }));
  assert.equal((view.getByRole('searchbox') as HTMLInputElement).value, 'dia');
});

test('El catálogo de títulos separa méritos conseguidos de objetivos en curso y detalla cada criterio', async () => {
  globalThis.fetch = async () => Response.json({
    perfil_id: 'm', firma: 'nombre',
    ganados: [{ id: 2, titulo: 'Gran Tenedor', regla: 'Regla', clave: 'tenedor', lugar: '' }],
    catalogo: [
      { clave: 'tenedor', nombre: 'Gran Tenedor', regla: 'Regla', lugar: '', progreso: [] },
      { clave: 'voz', nombre: 'La Voz de [restaurante]', regla: 'Regla 2', lugar: 'El Volante',
        progreso: [{ actual: 3, meta: 5, unidad: 'platos' }, { actual: 0, meta: 2, unidad: 'votos' }] },
    ],
  });
  const view = render(<TitulosPrivados perfil="m" onChange={() => {}}/>);
  const filtro = await view.findByLabelText('Mostrar títulos');
  fireEvent.change(filtro, { target: { value: 'pendientes' } });
  assert.equal(view.queryByText('Conseguido'), null);
  assert.deepEqual(view.getAllByRole('progressbar').map(p => (p as HTMLProgressElement).value), [3,0]);
  fireEvent.change(filtro, { target: { value: 'ganados' } });
  assert.ok(view.getByText('Conseguido'));
  assert.equal(view.queryByRole('progressbar'), null);
});

test('Cambiar el filtro de notificaciones conserva el foco y limita la carga a las pendientes', async () => {
  const calls: string[] = [];
  let markRead: unknown;
  globalThis.fetch = async (url, options) => {
    calls.push(String(url));
    if (options?.method === 'POST') {
      markRead = JSON.parse(String(options.body));
      return Response.json({ ok: true });
    }
    return Response.json({
      perfil_id: 'm', nuevas: 1, hasta: 4, siguiente: null, silenciados: [],
      avisos: [{ id: 4, tipo: 'me_gusta', fecha: '2026-12-01', nueva: true, autor: 'Sol', imagen: null }],
    });
  };
  const view = render(<Notifications ownerId="m" revision={0} refresh={()=>{}}/>);
  const unread = await view.findByRole('button', { name: 'Sin leer' });
  unread.focus(); fireEvent.click(unread);
  await view.findByText('Sol');
  assert.equal(document.activeElement, unread);
  assert.ok(calls.some(url => url.includes('estado=sin-leer')));
  fireEvent.click(view.getByRole('button', { name: 'Marcar todas como leídas' }));
  await view.findByText(/Se han marcado como leídas/);
  assert.ok(calls.some(url => url.endsWith('/leer-todas')));
  assert.deepEqual(markRead, { perfil_id: 'm', hasta: 4 });
});

test('El editor mantiene su borrador y la revisión inicial al volver de otra pestaña', async () => {
  let version = '2026-12-01', sent;
  globalThis.fetch = async (_, options) => {
    if (options?.method === 'PUT') {
      sent = JSON.parse(String(options.body));
      return Response.json({ error: 'Revisa la nueva versión.', revision_cambiada: true }, { status: 409 });
    }
    const entry = { autor: 'Mar', autor_id: 'm', contenido: 'Inicio', creada_en: '2026-12-01', actualizada_en: version };
    return Response.json({ publicaciones: [{ ...entry, id: 'a', titulo: 'Mesa', tipo: 'idea', comentarios: [{ ...entry, id: 'b' }] }] });
  };
  const view = render(<BaconLab member={member} onPermissionsChanged={() => {}}/>);
  fireEvent.click(await view.findByText('Mesa'));
  fireEvent.click(view.getByText('Editar publicación'));
  assert.ok(view.getByText('Editar comentario').hasAttribute('disabled'));
  fireEvent.change(view.getByLabelText('Descripción de la idea'), { target: { value: 'Borrador' } });
  version = '2026-12-02';
  fireEvent(window, new dom.window.Event('focus'));
  fireEvent.click(await view.findByRole('button', { name: 'Guardar cambios' }));
  await view.findByText('Revisa la nueva versión.');
  assert.deepEqual(sent, { titulo: 'Mesa', contenido: 'Borrador', version: '2026-12-01' });
  assert.ok(view.getByDisplayValue('Borrador'));
});
