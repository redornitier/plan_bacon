import { PageHeading } from './PageHeading';
import { Icon } from './Icon';
import { useEffect, useRef, useState } from 'react';
import { serviceDate } from '../shared/menu';
import type { Inbox, InboxItem } from '../shared/notifications';
import { api, ApiError } from './api';
import { MobileNotifications } from './MobileNotifications';
import { go } from './catalogNavigation';

export const inboxApi = '/api/mi-perfil/notificaciones';
const dateLabel = new Intl.DateTimeFormat('es', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', year: 'numeric' });

const hourLabel = new Intl.DateTimeFormat('es', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' });

function when(iso: string) {
  const date = new Date(iso);
  const day = serviceDate(date);
  const today = serviceDate();
  if (day === today) return 'Hoy, ' + hourLabel.format(date);
  const yesterday = new Date(today + 'T12:00:00Z');
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  return day === serviceDate(yesterday) ? 'Ayer' : dateLabel.format(date);
}

function description(item: InboxItem) {
  if (item.tipo === 'me_gusta') return <>A <strong>{item.autor}</strong> le gusta tu perfil.</>;
  const where = item.restaurante.replace(/^Restaurante /i, '');
  if (item.tipo === 'respuesta') return <><strong>{item.autor}</strong> ha respondido en la conversación de <strong>{item.plato}</strong> en {where}.</>;
  return item.total === 1
    ? <><strong>{item.autor}</strong> también ha valorado <strong>{item.plato}</strong> en {where}.</>
    : <>{item.total} valoraciones de <strong>{item.plato}</strong> en {where}.</>;
}

type Action = { path: string; method: 'PUT' | 'DELETE' | 'POST'; hasta?: number };

export function Notifications({ ownerId, revision, refresh }: { ownerId: string; revision: number; refresh: () => void }) {
  const [cursors, setCursors] = useState<number[]>([]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const before = cursors.at(-1);
  const [page, setPage] = useState<Inbox | null>(null);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const filters = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    let controller: AbortController;
    function hide() { controller?.abort(); setPage(null); }
    function load() {
      controller?.abort();
      if (document.visibilityState === 'hidden') { hide(); return; }
      controller = new AbortController();
      const { signal } = controller;
      const params = new URLSearchParams({ perfil: ownerId });
      if (unreadOnly) params.set('estado', 'sin-leer');
      if (before) params.set('antes', String(before));
      api<Inbox>(`${inboxApi}?${params}`, { signal }).then(result => {
        if (signal.aborted) return;
        if (result.perfil_id !== ownerId) {
          hide(); window.dispatchEvent(new window.Event('plan-bacon-session')); return;
        }
        setLoadError(''); setPage(result);
      }).catch(e => {
        if (!signal.aborted) { setPage(null); setLoadError(e.message); }
      });
    }
    load();
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', load);
    document.addEventListener('visibilitychange', load);
    return () => {
      controller?.abort();
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', load);
      document.removeEventListener('visibilitychange', load);
    };
  }, [ownerId, before, unreadOnly, revision]);

  async function act({ path, method, hasta }: Action) {
    if (busy) return;
    setBusy(true); setActionError(''); setNotice('');
    try {
      const result = await api<{ destino?: string }>(inboxApi + path, {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ perfil_id: ownerId, hasta }),
      });
      if (!mounted.current) return;
      if (hasta) setCursors([]);
      if (!result.destino) {
        setNotice(hasta ? 'Se han marcado como leídas las notificaciones que tenías pendientes.'
          : method === 'PUT' ? 'Plato silenciado. Sus avisos pendientes se han marcado como leídos.'
          : 'Volverás a recibir notificaciones de este plato.');
      }
      refresh();
      if (result.destino && document.visibilityState !== 'hidden') go(result.destino);
    } catch (e) {
      if (mounted.current) {
        setActionError(e instanceof Error ? e.message : 'No pudimos actualizar el aviso.');
        if (e instanceof ApiError && e.status === 404) refresh();
      }
    } finally { if (mounted.current) setBusy(false); }
  }
  function changePage(next: number[], filter = unreadOnly) {
    setPage(null); setActionError(''); setNotice(''); setCursors(next);
    if (filter !== unreadOnly) setUnreadOnly(filter);
    else filters.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
    window.scrollTo(0, 0);
  }
  return <section className="narrow inbox" aria-labelledby="inbox-title">
    <a className="back-link" href="#/"><Icon name="back"/>Volver a los platos</a>
    <div className="inbox-heading">
      <PageHeading id="inbox-title">Notificaciones</PageHeading>
      {page && <p className="inbox-total" role="status">{page.nuevas} sin leer</p>}
    </div>
    <MobileNotifications owner={ownerId}/>
    <div className="inbox-tools"><div className="tabs inbox-filters" ref={filters} role="group" aria-label="Mostrar notificaciones">
      {[false, true].map(filter => <button key={String(filter)} type="button" aria-pressed={unreadOnly === filter}
        onClick={() => { if (filter !== unreadOnly) changePage([], filter); }}>{filter ? 'Sin leer' : 'Todas'}</button>)}
    </div>{page && page.nuevas > 0 && <button className="text-button inbox-read" disabled={busy}
      onClick={() => act({ path: '/leer-todas', method: 'POST', hasta: page.hasta })}><Icon name="check" size={18}/>Marcar todas como leídas</button>}</div>
    {notice && page && <p className="notice" role="status">{notice}</p>}
    {actionError && <p className="field-error" role="alert">{actionError}</p>}
    {loadError ? <div className="error" role="alert"><p>{loadError}</p><button className="text-button" onClick={refresh}>Reintentar</button></div>
      : !page ? <p className="loading" role="status">Cargando notificaciones…</p> : <>
        {page.avisos.length ? <ul className="inbox-list">{page.avisos.map(item => <li key={item.id} className={item.nueva ? 'inbox-new' : undefined}>
          <button type="button" className="inbox-item" disabled={busy} onClick={() => act({ path: `/${item.id}/abrir`, method: 'POST' })}>
            <span className={`inbox-picture ${item.tipo}`} aria-hidden="true">
              {item.imagen ? <img src={item.imagen} alt="" width="50" height="50" loading="lazy"/> :
                <Icon name={item.tipo === 'me_gusta' ? 'heart' : 'message'}/>}
            </span>
            <span><span>{description(item)}</span><span className="inbox-date">{item.nueva && <b className="unread-label">Sin leer</b>}<time dateTime={item.fecha}>{when(item.fecha)}</time></span></span><Icon name="arrow"/>
          </button>
          {item.tipo !== 'me_gusta' && !page.silenciados.some(s => s.id === item.plato_id) &&
            <button type="button" className="text-button inbox-mute" disabled={busy} aria-label={`Silenciar este plato: ${item.plato} en ${item.restaurante}`}
              onClick={() => act({ path: '/silencios/' + encodeURIComponent(item.plato_id), method: 'PUT' })}>Silenciar este plato</button>}
        </li>)}</ul> : <div className="empty inbox-empty" role="status"><img src="/brand/loncha.svg" alt="" width="54" height="54"/><h2>{before ? 'Has llegado al final' : unreadOnly ? 'Estás al día' : 'Todavía no tienes notificaciones'}</h2>
          {!before && !unreadOnly && <p>Aquí verás a quién le gusta tu perfil, quién valora un plato que ya has valorado y quién responde en tus conversaciones.</p>}</div>}
        {(before || page.siguiente) && <nav aria-label="Páginas de notificaciones" className="inbox-pages">
          {before && <button className="secondary" onClick={() => changePage(cursors.slice(0, -1))}>Más recientes</button>}
          {page.siguiente && <button className="secondary" onClick={() => changePage([...cursors, page.siguiente!])}>Más antiguas</button>}
        </nav>}
        {page.silenciados.length > 0 && <details className="inbox-muted"><summary>Platos silenciados ({page.silenciados.length})</summary>
          <ul>{page.silenciados.map(dish => <li key={dish.id}><span><strong>{dish.plato}</strong><small>{dish.restaurante}</small></span>
            <button className="text-button" disabled={busy} onClick={() => act({ path: '/silencios/' + encodeURIComponent(dish.id), method: 'DELETE' })}>Reactivar notificaciones</button></li>)}</ul>
        </details>}
      </>}
  </section>;
}

export function PushDestination({ owner, id, refresh }: { owner: string; id: string; refresh: () => void }) {
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    api<{ destino: string }>(inboxApi + '/' + id + '/abrir', {
      method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ perfil_id: owner }),
    }).then(({ destino }) => {
      if (controller.signal.aborted) return;
      refresh();
      window.location.replace('#' + destino);
    }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [owner, id, refresh, attempt]);
  return <section className="narrow"><a className="back-link" href="#/notificaciones"><Icon name="back"/>Volver a notificaciones</a>
    <PageHeading className="sr-only">Abrir notificación</PageHeading>
    {error ? <div role="alert"><p>{error}</p><button className="text-button" onClick={() => retry(n => n + 1)}>Reintentar</button></div>
      : <p role="status">Abriendo notificación…</p>}</section>;
}
