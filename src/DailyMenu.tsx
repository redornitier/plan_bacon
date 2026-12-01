import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { charLength, cleanName, normalizeName } from '../shared/domain';
import type { Profile, Restaurant } from '../shared/domain';
import type { DailyMenuSnapshot, MenuDish, MenuLine } from '../shared/menu';
import { api, ApiError } from './api';

import { menuDraftPersisted, menuDraftScope, readMenuDrafts, removeMenuDraft, saveMenuDraft } from './menuDrafts';
import type { DraftLine, MenuDraft } from './menuDrafts';

function savedLines(lines: MenuLine[]): DraftLine[] {
  return lines.map(line => ({ key: crypto.randomUUID(), name: line.nombre, choice: line.plato_id }));
}

function indexDish(dish: MenuDish) {
  const names = [dish.nombre, ...dish.aliases].map(normalizeName);
  return { ...dish, names, words: new Set(names.flatMap(name => name.split(/[^\p{L}\p{N}]+/u))) };
}

type IndexedDish = ReturnType<typeof indexDish>;

function matchLine(line: DraftLine, catalog: IndexedDish[]) {
  const name = normalizeName(line.name);
  const exact = catalog.find(dish => dish.names.includes(name));
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(word => word.length >= 4);
  const chosen = typeof line.choice === 'string' ? catalog.find(dish => dish.id === line.choice) : undefined;
  const choiceChanged = typeof line.choice === 'string' && (!chosen || (exact && exact.id !== chosen.id));
  const suggestions = exact ? (choiceChanged ? [exact] : []) : catalog.map(dish => ({ dish, overlap: words.filter(word => dish.words.has(word)).length }))
    .filter(match => match.overlap > 0).sort((a, b) => b.overlap - a.overlap).slice(0, 3).map(match => match.dish);
  const selected = choiceChanged ? undefined : exact ?? chosen;
  const needsChoice = !!choiceChanged || (!selected && line.choice !== null && suggestions.length > 0);
  return { exact, suggestions, selected, needsChoice, choiceChanged };
}

function MenuRow({ line, position, catalog, match, onEdit, onChoose, onRemove }: {
  line: DraftLine; position: number; catalog: IndexedDish[]; match: ReturnType<typeof matchLine>;
  onEdit: (value: string) => void; onChoose: (value: string | null, name?: string) => void; onRemove: () => void;
}) {
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const { selected, suggestions, exact, needsChoice } = match;
  const search = normalizeName(query);
  const candidates = searching ? catalog.filter(dish => dish.names.some(name => name.includes(search))) : [];
  const named = !!cleanName(line.name);
  function choose(id: string | null) {
    const dish = catalog.find(item => item.id === id);
    onChoose(id, !named && dish ? dish.nombre : undefined);
    setSearching(false); setQuery('');
  }
  return <li className="menu-line">
    <div className="menu-line-name"><label className="sr-only" htmlFor={`name-${line.key}`}>Plato {position}</label>
      <input id={`name-${line.key}`} value={line.name} placeholder="Nombre del plato" required onChange={e => {
        setSearching(false); setQuery(''); onEdit(e.target.value);
      }}/>
      <button type="button" className="text-button menu-remove" aria-label={`Quitar plato ${position}`} onClick={onRemove}>Quitar</button>
    </div>
    <div className="menu-line-match">
      {named && (selected ? <span className="menu-known">{normalizeName(selected.nombre) === normalizeName(line.name) ? 'Ya está en el catálogo' : `Ficha del catálogo · ${selected.nombre}`}</span>
        : needsChoice ? <><p>{match.choiceChanged ? 'La ficha elegida ha cambiado. Revisa el vínculo.' : '¿Es alguno de estos platos del catálogo?'}</p><div className="menu-choices">
          {suggestions.map(dish => <button key={dish.id} type="button" onClick={() => choose(dish.id)}>{dish.nombre}</button>)}
          {!exact && <button type="button" onClick={() => choose(null)}>Crear ficha nueva</button>}
        </div></> : <span>Se añadirá al catálogo</span>)}
      {!exact && catalog.length > 0 && <>
        <button type="button" className="text-button menu-lookup" aria-expanded={searching} onClick={() => setSearching(!searching)}>
          {searching ? 'Cerrar búsqueda' : selected ? 'Cambiar ficha' : 'Buscar una ficha'}
        </button>
        {searching && <div className="menu-search-dish">
          <label htmlFor={`search-${line.key}`}>Buscar en el catálogo del restaurante</label>
          <input id={`search-${line.key}`} type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Nombre de la ficha"/>
          <label className="sr-only" htmlFor={`pick-${line.key}`}>Usar ficha para el plato {position}</label>
          <select id={`pick-${line.key}`} value="" onChange={e => { if (e.target.value) choose(e.target.value); }}>
            <option value="">{candidates.length ? 'Elegir ficha…' : 'Ninguna coincidencia'}</option>
            {candidates.map(dish => <option key={dish.id} value={dish.id}>{dish.nombre}</option>)}
          </select>
          {named && <button type="button" className="text-button" onClick={() => choose(null)}>Crear ficha nueva</button>}
        </div>}
      </>}
    </div>
  </li>;
}

interface MenuProps {
  restaurant: Restaurant;
  profile: Profile;
  onSaved: () => void;
  onWithdrawn?: () => void;
  onCancel: () => void;
}

const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'No se pudo completar la operación. Vuelve a intentarlo.';
const serviceDate = (value: string) => new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' }).format(new Date(`${value}T12:00:00Z`));

export function DailyMenu({ restaurant, profile, onSaved, onWithdrawn, onCancel }: MenuProps) {
  const url = `/api/restaurantes/${encodeURIComponent(restaurant.id)}/menu`;
  const [menu, setMenu] = useState<DailyMenuSnapshot | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const [latest, setLatest] = useState<DailyMenuSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<MenuDraft | null>(null);
  const [otherDrafts, setOtherDrafts] = useState<MenuDraft[]>([]);
  const [restored, setRestored] = useState(false);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [decision, setDecision] = useState<'discard' | 'withdraw' | 'leave' | null>(null);
  const writer = useRef(crypto.randomUUID());
  const focusNewLine = useRef<string | null>(null);
  const lifetime = useRef<AbortController | null>(null);
  const catalog = useMemo(() => menu?.catalogo.map(indexDish) ?? [], [menu]);
  const matches = useMemo(() => lines.map(line => matchLine(line, catalog)), [lines, catalog]);
  function presentSnapshot(data: DailyMenuSnapshot, drafts: MenuDraft[], available: boolean) {
    const [current, ...others] = drafts;
    const outdated = !!current && current.revision !== data.revision;
    setMenu(data); setLines(current ? current.lines : data.platos.length ? savedLines(data.platos) : [{ key: crypto.randomUUID(), name: '' }]);
    setDraft(current ?? null); setRestored(!!current); setOtherDrafts(others);
    setStorageAvailable(available && (!current || menuDraftPersisted(current)));
    setStale(outdated); setLatest(outdated ? data : null); setDecision(null);
    setError(outdated ? 'El menú publicado ha cambiado desde que empezaste el borrador.' : '');
  }

  function loadSnapshot(data: DailyMenuSnapshot) {
    const stored = readMenuDrafts(menuDraftScope(profile.id, restaurant.id, data.fecha));
    presentSnapshot(data, stored.drafts, stored.available);
  }

  // Save in the input handler so Back, reload and a fast route change all see the same list.
  function editLines(next: DraftLine[], base = menu, revision = draft ? draft.revision : base?.revision) {
    if (!base || revision === undefined) return;
    const record: MenuDraft = {
      key: menuDraftScope(profile.id, restaurant.id, base.fecha) + writer.current,
      token: crypto.randomUUID(), revision, lines: next, updatedAt: Date.now(),
    };
    setStorageAvailable(saveMenuDraft(record, draft));
    setDraft(record); setLines(next); setRestored(false); setDecision(null); setError('');
  }

  useEffect(() => {
    if (!draft || storageAvailable) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [draft, storageAvailable]);

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    writer.current = crypto.randomUUID();
    setDraft(null); setOtherDrafts([]); setDecision(null);
    setMenu(null); setLines([]); setLoadError(''); setError(''); setStale(false); setLatest(null);
    setBusy(false);
    api<DailyMenuSnapshot>(url, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) loadSnapshot(data);
    }).catch(err => { if (!controller.signal.aborted) setLoadError(errorMessage(err)); });
    return () => controller.abort();
  }, [url, loadAttempt, profile.id]);

  useEffect(() => {
    if (focusNewLine.current) {
      document.getElementById(`name-${focusNewLine.current}`)?.focus();
      focusNewLine.current = null;
    }
  }, [lines]);

  function addLine() {
    if (lines.length >= 100) return;
    const key = crypto.randomUUID();
    focusNewLine.current = key;
    editLines([...lines, { key, name: '' }]);
  }

  function updateLine(key: string, change: Partial<DraftLine>) {
    editLines(lines.map(line => line.key === key ? { ...line, ...change } : line));
  }

  async function getLatest() {
    const signal = lifetime.current?.signal;
    setBusy(true);
    try {
      const current = await api<DailyMenuSnapshot>(url, { signal });
      if (!signal?.aborted) { setLatest(current); setError(''); }
    } catch (err) { if (!signal?.aborted) setError(errorMessage(err)); }
    finally { if (!signal?.aborted) setBusy(false); }
  }

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (!menu || !lines.length || busy || stale || decision) return;
    const names = lines.map(line => cleanName(line.name));
    if (names.some(name => !name || charLength(name) > 80)) { setError('Cada plato necesita un nombre de entre 1 y 80 caracteres.'); return; }
    if (new Set(names.map(normalizeName)).size < names.length) { setError('Hay un nombre repetido. Corrígelo o quita una de las líneas.'); return; }
    const unresolved = matches.findIndex(match => match.needsChoice);
    if (unresolved !== -1) { setError(`En el plato ${unresolved + 1}, elige una ficha del catálogo o «Crear ficha nueva».`); return; }
    const signal = lifetime.current?.signal;
    const platos = lines.map((_, i) => ({ nombre: names[i], plato_id: matches[i].selected?.id ?? null }));
    setBusy(true); setError('');
    try {
      await api(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, signal,
        body: JSON.stringify({ fecha: menu.fecha, revision: menu.revision, platos, perfil_id: profile.id }) });
      if (!signal?.aborted) { if (draft) removeMenuDraft(draft); onSaved(); }
    } catch (err) {
      if (signal?.aborted) return;
      setError(errorMessage(err));
      if (err instanceof ApiError && err.data.codigo === 'menu_cambiado') { setStale(true); setDecision(null); }
    } finally { if (!signal?.aborted) setBusy(false); }
  }

  function usePublished(data: DailyMenuSnapshot) {
    if (draft && !removeMenuDraft(draft)) { setError('No se pudo descartar el borrador de este dispositivo.'); return; }
    // Opening the published version is explicit, including when another tab has its own draft.
    const stored = readMenuDrafts(menuDraftScope(profile.id, restaurant.id, data.fecha));
    presentSnapshot(data, [], stored.available);
    setOtherDrafts(stored.drafts);
  }

  async function withdraw() {
    if (!menu?.revision || busy || stale || decision !== 'withdraw') return;
    const signal = lifetime.current?.signal;
    setBusy(true); setError('');
    try {
      await api(url, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, signal,
        body: JSON.stringify({ fecha: menu.fecha, revision: menu.revision, perfil_id: profile.id }) });
      if (!signal?.aborted) (onWithdrawn ?? onCancel)();
    } catch (err) {
      if (signal?.aborted) return;
      setError(errorMessage(err));
      if (err instanceof ApiError && err.data.codigo === 'menu_cambiado') { setStale(true); setDecision(null); }
    } finally { if (!signal?.aborted) setBusy(false); }
  }

  const latestWithdrawn = latest?.revision != null && latest.publicado === false;
  return <section className="narrow daily-menu">
    <button type="button" className="back-link menu-back" disabled={busy} onClick={() => draft && !storageAvailable ? setDecision('leave') : onCancel()}>← Volver a los platos</button>
    <h1>Menú del día</h1><p className="menu-context">{restaurant.nombre}{menu && <> · {serviceDate(menu.fecha)}</>}</p>
    {loadError ? <div className="error" role="alert"><p>{loadError}</p><button type="button" className="text-button" onClick={() => setLoadAttempt(n => n + 1)}>Volver a intentar</button></div>
      : !menu ? <p role="status">Cargando menú…</p> : <form onSubmit={confirm}>
        {draft && <div className="menu-hint">
          <p role="status">{!storageAvailable ? 'No se ha podido guardar este borrador en el dispositivo.' : restored
            ? 'Borrador recuperado en este dispositivo.' : 'Borrador guardado en este dispositivo.'}</p>
          <button className="text-button" type="button" disabled={busy} onClick={() => setDecision('discard')}>Descartar borrador</button>
        </div>}
        {otherDrafts.length > 0 && <div className="menu-conflict"><p>Hay otras correcciones guardadas en este dispositivo.</p>
          {otherDrafts.map(other => <button type="button" key={other.key} disabled={busy} onClick={() => {
            const stored = readMenuDrafts(menuDraftScope(profile.id, restaurant.id, menu.fecha));
            const selected = stored.drafts.find(item => item.key === other.key);
            if (selected) {
              writer.current = crypto.randomUUID();
              presentSnapshot(menu, [selected, ...stored.drafts.filter(item => item.key !== selected.key)], stored.available);
            } else loadSnapshot(menu);
          }}>Abrir borrador de {new Date(other.updatedAt).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}</button>)}</div>}
        {decision === 'leave' && <div className="menu-conflict"><p>Si sales ahora, podrías perder las correcciones.</p>
          <button type="button" onClick={onCancel}>Salir de todos modos</button>
          <button type="button" onClick={() => setDecision(null)}>Seguir editando</button></div>}
        {decision === 'discard' && <div className="menu-conflict"><p>¿Descartar las correcciones de este borrador?</p>
          <button type="button" disabled={busy} onClick={() => usePublished(latest ?? menu)}>Sí, descartar borrador</button>
          <button type="button" onClick={() => setDecision(null)}>Conservar borrador</button></div>}
        <fieldset disabled={busy} className="menu-dishes"><legend>Platos del menú</legend>
          <p className="menu-instructions">Escribe los platos de hoy o búscalos en el catálogo. Revisa la lista antes de confirmar.</p>
          {lines.length > 0 && <ol className="menu-lines">{lines.map((line, i) => <MenuRow key={line.key} line={line} position={i + 1} match={matches[i]} catalog={catalog}
            onEdit={name => updateLine(line.key, { name, choice: undefined })} onChoose={(choice, name) => updateLine(line.key, { choice, ...(name !== undefined ? { name } : {}) })}
            onRemove={() => editLines(lines.filter(row => row.key !== line.key))}/>)}</ol>}
          <button type="button" className="text-button" disabled={lines.length >= 100} onClick={addLine}>+ Añadir plato</button>
        </fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        {stale && <div className="menu-conflict">
          {latest ? <><strong>{latestWithdrawn ? 'Menú retirado' : 'Menú guardado'} · {serviceDate(latest.fecha)}</strong>
            <p>{latestWithdrawn ? 'Las correcciones del editor solo se publicarán si vuelves a confirmarlas.'
              : latest.platos.map(line => line.nombre).join(' · ') || 'No hay platos visibles en la lista.'}</p>
            <button type="button" className="text-button" onClick={() => usePublished(latest)}>Cargar la lista guardada</button>
            {latest.fecha === menu.fecha && <button type="button" className="text-button" onClick={() => { editLines(lines, latest, latest.revision); setMenu(latest); setLatest(null); setStale(false); }}>Seguir con mis cambios</button>}
          </> : <button type="button" disabled={busy} className="text-button" onClick={() => void getLatest()}>Comparar con el menú actual</button>}
        </div>}
        <button type="submit" className="primary wide" disabled={busy || stale || !!decision || !lines.some(line => cleanName(line.name))}>{busy && !stale && decision !== 'withdraw' ? 'Confirmando…' : 'Confirmar menú de hoy'}</button>
        {menu.revision && (menu.publicado ?? menu.platos.length > 0) && <div className="menu-conflict">
          {decision !== 'withdraw' ? <button type="button" className="text-button" disabled={busy || stale}
            onClick={() => setDecision('withdraw')}>Retirar menú de hoy</button> : <>
            <p>¿Retirar el menú de {restaurant.nombre} del {serviceDate(menu.fecha)}? Las fichas y sus opiniones se conservan.{draft && ' Tus correcciones quedarán en el borrador.'}</p>
            <button type="button" disabled={busy} onClick={() => void withdraw()}>{busy ? 'Retirando…' : 'Sí, retirar este menú'}</button>
            <button type="button" disabled={busy} onClick={() => setDecision(null)}>Cancelar retirada</button>
          </>}</div>}
      </form>}
  </section>;
}
