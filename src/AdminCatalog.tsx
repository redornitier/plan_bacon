import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { cleanName, normalizeName } from '../shared/domain';
import { api, ApiError } from './api';

type Section = 'platos' | 'restaurantes';
type CatalogItem = { id: string; nombre: string; archivado: 0 | 1; total_opiniones: number };
type Restaurant = CatalogItem & { total_platos: number };
type Dish = CatalogItem & { restaurante_id: string };
type Inventory = { restaurantes: Restaurant[]; platos: Dish[] };
type Action = 'nombre' | 'unir' | 'archivar' | 'restaurar' | 'eliminar';
type Props = { section: Section; onChanged: () => void };
type Submit = (path: string, body: Record<string, unknown>, notice: string) => Promise<void>;

const opinions = (n: number) => n === 1 ? '1 opinión' : `${n} opiniones`;
const dishes = (n: number) => n === 1 ? '1 plato' : `${n} platos`;
const byName = (a: CatalogItem, b: CatalogItem) => a.nombre.localeCompare(b.nombre, 'es');
const errorText = (reason: unknown) => reason instanceof Error ? reason.message : 'No se ha podido completar la operación.';

function ItemActions({ item, inventory, section, busy, submit, refresh }: {
  item: Dish | Restaurant; inventory: Inventory; section: Section; busy: boolean; submit: Submit; refresh: () => void;
}) {
  const isDish = 'restaurante_id' in item;
  const [action, setAction] = useState<Action | null>(null);
  const [name, setName] = useState(item.nombre);
  const [targetId, setTargetId] = useState('');
  const [failure, setFailure] = useState<unknown>();
  const heading = useRef<HTMLHeadingElement>(null);
  const lastButton = useRef<HTMLButtonElement | null>(null);
  const targetOptions = action === 'unir' && isDish
    ? inventory.platos.filter(d => d.id !== item.id && d.restaurante_id === item.restaurante_id && !d.archivado).sort(byName) : [];
  const target = targetOptions.find(d => d.id === targetId);
  const kind = isDish ? 'plato' : 'restaurante';
  const parentArchived = isDish && inventory.restaurantes.some(r => r.id === item.restaurante_id && r.archivado);
  const title = {
    nombre: isDish ? 'Corregir nombre' : 'Cambiar nombre', unir: 'Unir duplicados',
    archivar: `Archivar ${kind}`, restaurar: `Restaurar ${kind}`, eliminar: `Eliminar ${kind}`,
  };

  useEffect(() => {
    if (action) heading.current?.focus();
    else lastButton.current?.focus();
  }, [action]);

  function select(next: Action, button: HTMLButtonElement) {
    lastButton.current = button;
    setFailure(undefined);
    setName(item.nombre);
    setTargetId('');
    setAction(next);
  }

  async function confirm(e: FormEvent) {
    e.preventDefault();
    if (!action || busy) return;
    let body: Record<string, unknown> = {};
    let notice: string;
    switch (action) {
      case 'nombre':
        if (!cleanName(name) || cleanName(name) === item.nombre) return;
        body = { nombre: cleanName(name) };
        notice = `Has guardado el nombre «${cleanName(name)}».`;
        break;
      case 'unir':
        if (!target) return;
        body = { destino_id: target.id };
        notice = `Fichas unidas en «${target.nombre}».`;
        break;
      case 'eliminar':
        body = { nombre_esperado: item.nombre, total_opiniones: item.total_opiniones };
        if ('total_platos' in item) body.total_platos = item.total_platos;
        notice = `Has eliminado «${item.nombre}».`;
        break;
      case 'archivar': notice = `Has archivado «${item.nombre}».`; break;
      case 'restaurar': notice = `Has restaurado «${item.nombre}».`; break;
    }
    setFailure(undefined);
    try { await submit(`/api/admin/${section}/${encodeURIComponent(item.id)}/${action}`, body, notice); }
    catch (error) { setFailure(error); }
  }

  const available: Action[] = ['nombre'];
  if (isDish) available.push('unir');
  available.push(item.archivado ? 'restaurar' : 'archivar', 'eliminar');
  return <>
    <div className="admin-action-buttons" hidden={!!action}>
      {available.map(a => <button key={a} type="button" className={a === 'eliminar' ? 'text-button' : 'secondary'}
        disabled={busy} onClick={e => select(a, e.currentTarget)}>{title[a]}</button>)}
    </div>
    {action && <form className="admin-confirm" onSubmit={confirm}>
      <h3 tabIndex={-1} ref={heading}>{title[action]} · {item.nombre}</h3>
      {action === 'nombre' && <>
        <label htmlFor="admin-new-name">Nuevo nombre</label>
        <input id="admin-new-name" value={name} maxLength={isDish ? 80 : 120} required disabled={busy}
          onChange={e => setName(e.target.value)}/>
      </>}
      {action === 'unir' && <>
        {targetOptions.length > 0 ? <><label htmlFor="admin-merge-target">Ficha que se conservará</label>
          <select id="admin-merge-target" value={targetId} onChange={e => setTargetId(e.target.value)} required disabled={busy}>
            <option value="">Elige otro plato del mismo restaurante</option>
            {targetOptions.map(d => <option value={d.id} key={d.id}>{d.nombre} · {opinions(d.total_opiniones)}</option>)}
          </select></> : <p>Este restaurante necesita otra ficha activa para poder unir los platos.</p>}
        {target && <p>«{item.nombre}» pasará a ser un nombre alternativo de <strong>«{target.nombre}»</strong>.
          La ficha reunirá {opinions(item.total_opiniones + target.total_opiniones)} y conservará las fotos y los menús de ambas.</p>}
      </>}
      {action === 'eliminar' && <p>Vas a eliminar definitivamente <strong>«{item.nombre}»</strong>
        {'total_platos' in item ? `, sus menús y todas sus fichas (${dishes(item.total_platos)} y ${opinions(item.total_opiniones)}).`
          : `, sus apariciones en los menús y todas sus valoraciones (${opinions(item.total_opiniones)}).`}</p>}
      {action === 'archivar' && <p>«{item.nombre}» dejará de estar disponible para nuevas {isDish ? 'valoraciones' : 'altas de platos y menús'}.
        {' '}Su historial se conservará y podrás restaurarlo.</p>}
      {action === 'restaurar' && <p>{isDish ? 'El plato volverá a estar activo en su restaurante.' : 'El restaurante volverá al selector de locales. Los platos archivados individualmente seguirán archivados.'}
        {parentArchived && ' El restaurante seguirá archivado.'}</p>}
      {failure != null && <div role="alert"><p className="field-error">{errorText(failure)}</p>
        {failure instanceof ApiError && (failure.status === 404 || failure.status === 409) &&
          <button type="button" className="text-button" onClick={refresh}>Actualizar la lista</button>}</div>}
      <div className="admin-action-buttons">
        <button type="submit" className="primary" disabled={busy || (action === 'unir' && !target) ||
          (action === 'nombre' && (!cleanName(name) || cleanName(name) === item.nombre))}>
          {busy ? 'Guardando…' : action === 'nombre' ? 'Guardar nombre' : action === 'eliminar' ? 'Eliminar definitivamente' :
            action === 'unir' ? 'Confirmar unión' : title[action]}
        </button>
        <button type="button" className="secondary" disabled={busy} onClick={() => setAction(null)}>Cancelar</button>
      </div>
    </form>}
  </>;
}

function InventoryView({ section, onChanged }: Props) {
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [restaurantId, setRestaurantId] = useState('');
  const [opened, setOpened] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [createError, setCreateError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const showDishes = section === 'platos';

  useEffect(() => {
    const controller = new AbortController();
    api<Inventory>('/api/admin/catalogo', { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setInventory(data);
    }).catch(reason => {
      if (!controller.signal.aborted) setLoadError(errorText(reason));
    });
    return () => controller.abort();
  }, [revision]);

  function reload() {
    setInventory(null);
    setLoadError('');
    setOpened(null);
    setRevision(r => r + 1);
  }

  const submit: Submit = async (path, body, message) => {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    try {
      await api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      setNotice(message);
      setCreating(false);
      setName('');
      reload();
      onChanged();
    } finally {
      writing.current = false;
      setBusy(false);
    }
  };

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!cleanName(name)) return;
    setCreateError('');
    try { await submit('/api/admin/restaurantes', { nombre: cleanName(name) }, `Has añadido «${cleanName(name)}».`); }
    catch (reason) { setCreateError(errorText(reason)); }
  }

  const restaurants = [...(inventory?.restaurantes ?? [])].sort(byName);
  const restaurantById = new Map(restaurants.map(r => [r.id, r]));
  const items: (Restaurant | Dish)[] = showDishes ? inventory?.platos ?? [] : restaurants;
  const needle = normalizeName(query);
  const visible = items.filter(item => (filter === '' || item.archivado === Number(filter)) &&
    (!showDishes || !restaurantId || ('restaurante_id' in item && item.restaurante_id === restaurantId)) &&
    normalizeName(item.nombre).includes(needle)).sort(byName);

  return <section className="admin-catalog">
    <a className="back-link" href="#/administracion">← Administrar la mesa</a>
    <div className="admin-title"><h1>{showDishes ? 'Platos' : 'Restaurantes'}</h1>
      {!showDishes && !creating && <button type="button" className="primary" disabled={busy} onClick={() => {
        setNotice(''); setCreateError(''); setOpened(null); setCreating(true);
      }}>Añadir restaurante</button>}
    </div>
    {notice && <p className="notice" role="status">{notice}</p>}
    {creating && <form onSubmit={add} className="admin-confirm">
      <label htmlFor="admin-restaurant-name">Nombre del nuevo restaurante</label>
      <input id="admin-restaurant-name" maxLength={120} required autoFocus value={name} disabled={busy} onChange={e => setName(e.target.value)}/>
      {createError && <p role="alert" className="field-error">{createError}</p>}
      <div className="admin-action-buttons"><button type="submit" className="primary" disabled={busy || !cleanName(name)}>{busy ? 'Guardando…' : 'Guardar restaurante'}</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => { setCreating(false); setName(''); }}>Cancelar</button></div>
    </form>}
    {loadError ? <div role="alert"><p className="field-error">{loadError}</p><button className="secondary" onClick={reload}>Reintentar</button></div>
      : !inventory ? <p role="status">Cargando {section}…</p> : <>
        <fieldset className="admin-filters" disabled={busy}>
          <legend className="sr-only">Filtrar {section}</legend>
          <label>Buscar {showDishes ? 'plato' : 'restaurante'}<input type="search" value={query} onChange={e => setQuery(e.target.value)}/></label>
          {showDishes && <label>Restaurante<select value={restaurantId} onChange={e => setRestaurantId(e.target.value)}>
            <option value="">Todos los restaurantes</option>
            {restaurants.map(r => <option key={r.id} value={r.id}>{r.nombre}{r.archivado ? ' · Archivado' : ''}</option>)}
          </select></label>}
          <label>Estado<select value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="">Todos</option><option value="0">Activos</option><option value="1">Archivados</option>
          </select></label>
        </fieldset>
        {visible.length === 0 ? <p className="admin-no-results">No hay {section} {items.length > 0 ? 'con estos filtros.' : 'en el grupo.'}</p> :
          <ul className="admin-list">{visible.map(item => <li key={item.id}>
            <div className="admin-item">
              <div><h2>{item.nombre}</h2>
                <p>{'restaurante_id' in item ? restaurantById.get(item.restaurante_id)?.nombre : dishes(item.total_platos)} · {opinions(item.total_opiniones)}
                  {item.archivado === 1 && <strong> · Archivado</strong>}
                  {'restaurante_id' in item && !!restaurantById.get(item.restaurante_id)?.archivado && <strong> · Restaurante archivado</strong>}</p>
                {!!item.archivado && <a className="text-button" href={'restaurante_id' in item
                  ? `#/platos/${encodeURIComponent(item.id)}` : `#/restaurantes/${encodeURIComponent(item.id)}/historial`}>
                  {'restaurante_id' in item ? 'Ver ficha archivada' : 'Ver historial del restaurante'}
                </a>}
              </div>
              <button type="button" aria-label={`${opened === item.id ? 'Cerrar' : 'Gestionar'} ${item.nombre}`} aria-expanded={opened === item.id}
                aria-controls={opened === item.id ? 'admin-open-actions' : undefined} className="secondary" disabled={busy} onClick={() => {
                  setCreating(false); setName(''); setNotice(''); setOpened(opened === item.id ? null : item.id);
                }}>{opened === item.id ? 'Cerrar' : 'Gestionar'}</button>
            </div>
            {opened === item.id && <div id="admin-open-actions">
              <ItemActions section={section} item={item} inventory={inventory} busy={busy} submit={submit} refresh={reload}/>
            </div>}
          </li>)}</ul>}
      </>}
  </section>;
}

export function AdminCatalog(props: Props) {
  return <InventoryView key={props.section} {...props}/>;
}
