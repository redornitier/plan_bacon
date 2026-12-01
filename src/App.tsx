import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { api, ApiError } from './api';
import { CoverPicker, FrontReviews, readCover, saveCover } from './FrontReviews';
import type { CoverMode } from './FrontReviews';
import { Login, MyProfile, People } from './Accounts';
import { Avatar } from './Avatar';
import { AdminCatalog } from './AdminCatalog';
import { catalogUrl, changeFilters, currentRoute, entry, followDishLink, go, openDish, readCatalog, subscribeRoute } from './catalogNavigation';
import type { CatalogFilters } from './catalogNavigation';
import { PublicProfilePage } from './SocialProfile';
import { DailyMenu } from './DailyMenu';
import { RatingSlider } from './RatingSlider';
import { useReviewDraft } from './useReviewDraft';
import { prepareReviewPhoto } from './reviewPhoto';
import { watchReviewViewport } from './reviewViewport';
import { listDrafts, removeDraft } from './reviewDrafts';
import type { DraftListing } from './reviewDrafts';
import { charLength, cleanName, filterAndSort, hasExactDishName, MAX_PHOTO_BYTES, normalizeName, PHOTO_TYPES, photoUrl, sortOpinions } from '../shared/domain';
import type { Config, Detail, Dish, FrontReview, Opinion, Profile, Restaurant } from '../shared/domain';
import { serviceDate } from '../shared/menu';

function Icon({ name, size = 20 }: { name: 'arrow' | 'plus' | 'search' | 'camera' | 'image' | 'sort' | 'back' | 'check' | 'star'; size?: number }) {
  const paths = {
    arrow: <path d="m9 5 7 7-7 7M4 12h12" />,
    plus: <path d="M12 5v14M5 12h14" />,
    search: <><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></>,
    camera: <><path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/></>,
    image: <><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1"/><path d="m3 17 5-5 4 4 4-7 5 8"/></>,
    sort: <path d="M4 6h16M4 12h11M4 18h6"/>,
    back: <path d="m10 5-7 7 7 7M3 12h17"/>,
    check: <path d="m5 12 4 4L19 6"/>,
    star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z"/>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
function Plate({ small = false }: { small?: boolean }) {
  return <svg className={small ? 'plate small' : 'plate'} viewBox="0 0 120 100" fill="none" aria-hidden="true"><ellipse cx="60" cy="55" rx="36" ry="30"/><ellipse cx="60" cy="55" rx="26" ry="21"/><path d="M12 25v50M6 25v18q6 8 12 0V25M108 25q-12 15 0 25v25M48 15q-6-7 0-12M62 15q-6-7 0-12M76 15q-6-7 0-12"/></svg>;
}
function Empty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <div className="empty"><img src="/brand/loncha.svg" alt="" width="54" height="54"/><h2>{title}</h2><p>{children}</p>{action}</div>;
}
function ErrorBox({ message, retry }: { message: string; retry?: () => void }) {
  return <div className="error" role="alert"><p>{message}</p>{retry && <button className="text-button" onClick={retry}>Volver a intentar</button>}</div>;
}
const message = (e: unknown) => e instanceof Error ? e.message : 'Algo no ha ido bien. Vuelve a intentarlo.';
const score = (value: number) => new Intl.NumberFormat('es', { maximumFractionDigits: 1 }).format(value);
const date = (value: string) => new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
const restaurantPath = (id: string) => `/restaurantes/${encodeURIComponent(id)}`;
const catalogApi = (id: string) => `/api${restaurantPath(id)}/platos`;
const restaurantName = (name: string) => name.replace(/^Restaurante /i, '');
function catalogPath(restaurantId: string) {
  return restaurantId ? restaurantPath(restaurantId) : '/';
}

function useLoad<T>(url: string | null, refreshKey = '') {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ url: string; attempt: number; data: T | null; error: string } | null>(null);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    api<T>(url, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setResult({ url, attempt, data, error: '' });
    }).catch(e => {
      if (!controller.signal.aborted) setResult({ url, attempt, data: null, error: message(e) });
    });
    return () => controller.abort();
  }, [url, attempt, refreshKey]);
  const retry = useCallback(() => setAttempt(n => n + 1), []);
  function updateData(update: (data: T) => T) {
    setResult(previous => previous?.data == null ? previous : { ...previous, data: update(previous.data) });
  }
  const current = result && result.url === url && result.attempt === attempt ? result : null;
  return { data: current?.data ?? null, error: current?.error ?? '', loading: !!url && !current, retry, updateData };
}

export default function App() {
  const [coverMode, setCoverMode] = useState(readCover);
  const [configRevision, setConfigRevision] = useState(0);
  const config = useLoad<Config>('/api/config', String(configRevision));
  const refreshAdministration = useCallback(() => setConfigRevision(n => n + 1), []);
  const [manualLogin, setManualLogin] = useState(false);
  const [pinSaved, setPinSaved] = useState(false);
  const [accountError, setAccountError] = useState('');
  const [menuNotice, setMenuNotice] = useState<{ restaurant: string; text: string } | null>(null);
  const [notice, setNotice] = useState('');
  const fullRoute = useSyncExternalStore(subscribeRoute, currentRoute);
  const catalog = readCatalog(fullRoute);
  const route = catalog?.path ?? fullRoute;
  const lastCatalog = useRef('/');
  useLayoutEffect(() => { if (readCatalog(fullRoute)) lastCatalog.current = fullRoute; }, [fullRoute]);
  const filters = catalog ?? readCatalog(lastCatalog.current)!;
  const { query, sort, onlyMenu } = filters;
  function updateFilters(change: Partial<CatalogFilters>) {
    changeFilters(route, { ...filters, ...change });
  }
  const heading = useRef<HTMLElement>(null);
  const profile = config.data?.sesion ?? null;
  const focusRoute = catalog ? 'catalog' : route;
  useEffect(() => {
    const history = window.history;
    const previous = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    return () => { history.scrollRestoration = previous; };
  }, []);
  useEffect(() => {
    if (!manualLogin && focusRoute === 'catalog' && entry().position) return;
    heading.current?.focus({ preventScroll: true }); window.scrollTo(0, 0);
  }, [focusRoute, manualLogin]);
  useEffect(() => { setManualLogin(false); setPinSaved(false); setAccountError(''); if (!route.startsWith('/platos/')) setNotice(''); }, [route]);
  useEffect(() => {
    window.addEventListener('plan-bacon-session', config.retry);
    return () => window.removeEventListener('plan-bacon-session', config.retry);
  }, [config.retry]);
  async function logout() {
    try { await api('/api/sesion', { method: 'DELETE' }); config.retry(); go('/'); }
    catch (e) { setAccountError(message(e)); }
  }
  const dishRoute = route.match(/^\/platos\/([\w-]+)(?:\/(valorar)|\/opiniones\/(\d+)\/editar)?$/);
  const dishId = dishRoute?.[1];
  const editor = dishRoute?.[2] ? 'new' : dishRoute?.[3] ? Number(dishRoute[3]) : undefined;
  const reviewing = editor !== undefined && !!profile && !config.loading && !config.error;
  const restaurantRoute = route.match(/^\/restaurantes\/([\w-]+)(\/nuevo|\/menu|\/historial)?$/);
  // Keep the original /nuevo shortcut scoped to El Volante.
  const restaurantId = restaurantRoute?.[1] ?? (route === '/nuevo' ? config.data?.restaurante?.id : '') ?? '';
  const addingDish = restaurantRoute?.[2] === '/nuevo' || route === '/nuevo' || route === '/anadir-plato';
  const editingMenu = restaurantRoute?.[2] === '/menu' || route === '/anadir-menu';
  const restaurants = config.data?.restaurantes ?? [];
  const activeRestaurant = restaurants.find(r => r.id === restaurantId);
  const otherRestaurant = useLoad<{ restaurante: Restaurant }>(config.data && restaurantId && !activeRestaurant ? '/api' + restaurantPath(restaurantId) : null);
  const restaurant = activeRestaurant ?? otherRestaurant.data?.restaurante;
  const managingPeople = route === '/personas' || route === '/administracion/personas';
  const catalogSection = route === '/administracion/platos' ? 'platos' : route === '/administracion/restaurantes' ? 'restaurantes' : null;
  const managing = managingPeople || !!catalogSection || route === '/administracion';
  const publicRoute = route.match(/^\/perfiles\/([\w-]+)(?:\?(.*))?$/);
  const publicProfileId = publicRoute?.[1];
  const dishOrigin = new URLSearchParams(publicRoute?.[2]).get('plato');
  const personal = route === '/mi-perfil';
  const accountPage = managing || personal;
  const showLogin = !profile && (manualLogin || addingDish || editingMenu || editor !== undefined || accountPage);
  function cancelLogin() {
    setManualLogin(false);
    if (editor !== undefined) go(`/platos/${dishId}`);
    else if (addingDish || editingMenu || accountPage) go(catalogUrl(catalogPath(restaurantId), filters));
  }
  const showCatalog = !config.loading && !config.error && !showLogin && !addingDish && !editingMenu && !dishId && !accountPage && !publicProfileId;
  const showDish = !!dishId && editor === undefined && !showLogin;
  useEffect(() => {
    if (menuNotice && route !== restaurantPath(menuNotice.restaurant)) setMenuNotice(null);
  }, [route, menuNotice]);
  function finishMenu(id: string, text: string) {
    go(catalogUrl(restaurantPath(id), { ...filters, query: '' }));
    setMenuNotice({ restaurant: id, text });
  }
  const page = <>
    <a className="skip-link" href="#main">Saltar al contenido</a>
    {!reviewing && <header className={`site-header${showCatalog ? ' catalog-header' : showDish ? ' dish-header' : ''}`}><a href="#/" className="brand" aria-label="Plan Bacon, inicio"><img className="brand-logo" src="/brand/plan-bacon.svg" alt="Plan Bacon" width="1529" height="748"/></a>
      {showCatalog && catalog?.path === '/' && <CoverPicker mode={coverMode} onChange={mode => { setCoverMode(mode); saveCover(mode); }}/>}
      {profile ? <details className="account-menu" key={route}><summary aria-label={`Menú de ${profile.nombre_visible}`}><Avatar person={profile}/></summary><div>
        <strong>{profile.nombre_visible}</strong>
        <a href="#/mi-perfil">Mi perfil</a>{profile.administrador && <a href="#/administracion">Administrar la mesa</a>}<button className="text-button" onClick={logout}>Cerrar sesión</button></div></details>
        : !showLogin && <button className="text-button" onClick={() => setManualLogin(true)}>Entrar</button>}
    </header>}
    <main id="main" className={reviewing ? 'review-main' : showCatalog ? 'catalog-main' : showDish ? 'dish-main' : undefined} tabIndex={-1} ref={heading} onClick={followDishLink}>
      {accountError && <ErrorBox message={accountError}/>}
      {config.loading ? <p className="loading" role="status">Preparando la mesa…</p> : config.error ? <ErrorBox message={config.error} retry={config.retry}/> : config.data && (showLogin ?
        <Login profiles={config.data.perfiles} onSuccess={() => { setManualLogin(false); config.retry(); }} onCancel={cancelLogin}/> :
        publicProfileId ? <PublicProfilePage key={`${publicProfileId}:${profile?.id ?? 'visitante'}`} id={publicProfileId} viewer={profile}
          dishOrigin={dishOrigin && /^[\w-]+$/.test(dishOrigin) ? dishOrigin : null} onLogin={() => setManualLogin(true)}/> :
        personal && profile ? <MyProfile key={profile.id} member={profile} saved={pinSaved} onSaved={() => { setPinSaved(true); config.retry(); }}
          onPhotoSaved={url => config.updateData(data => data.sesion?.id === profile.id
            ? { ...data, sesion: { ...data.sesion, avatar_url: url } } : data)}/> :
        managing && !profile?.administrador ? <><a className="back-link" href="#/">Volver a los platos</a><ErrorBox message="Solo la persona administradora puede gestionar el grupo."/></> :
        managingPeople && profile ? <People member={profile} onChanged={refreshAdministration} onSelfReset={() => { config.retry(); go('/'); }}/> :
        catalogSection ? <AdminCatalog key={catalogSection} section={catalogSection} onChanged={refreshAdministration}/> :
        managing ? <AdminHome/> :
        dishId ? <DishDetail key={`${route}:${profile?.id ?? 'publico'}`} id={dishId} editor={editor} catalogOrigin={entry().origin?.catalog} profile={profile} notice={notice} onSaved={() => setNotice('Tu valoración está guardada. ¡Gracias por compartirla!')}/> :
        restaurantId && otherRestaurant.loading ? <p className="loading" role="status">Cargando restaurante…</p> :
        restaurantId && !restaurant ? <><a className="back-link" href="#/">Volver a los platos</a><ErrorBox message={otherRestaurant.error || 'No encontramos este restaurante.'}/></> :
        restaurant && (restaurant.archivado || restaurantRoute?.[2] === '/historial') ? <RestaurantHistory restaurant={restaurant}/> :
        (addingDish || editingMenu) && !restaurants.length ? <section className="narrow"><a className="back-link" href="#/">Volver a los platos</a><h1>No hay restaurantes activos</h1>{profile?.administrador && <a className="primary" href="#/administracion/restaurantes">Gestionar restaurantes</a>}</section> :
        editingMenu && restaurant && profile ? <DailyMenu key={`${restaurant.id}:${profile.id}`} restaurant={restaurant} profile={profile}
          onCancel={() => go(catalogUrl(restaurantPath(restaurant.id), filters))}
          onSaved={() => finishMenu(restaurant.id, 'Menú confirmado. Los platos de hoy ya están marcados.')}
          onWithdrawn={() => finishMenu(restaurant.id, 'Menú de hoy retirado.')}/> :
        editingMenu ? <section className="narrow"><a className="back-link" href="#/"><Icon name="back"/>Volver a los platos</a>
          <h1>Añadir menú de hoy</h1><div className="menu-restaurant-picker"><label htmlFor="menu-restaurant">¿De qué restaurante es el menú?</label>
          <select id="menu-restaurant" value="" onChange={e => go(`${restaurantPath(e.target.value)}/menu`)}><option value="" disabled>Elige un restaurante</option>
          {restaurants.map(r => <option key={r.id} value={r.id}>{r.nombre}</option>)}</select></div></section> :
        addingDish ? <NewDish key={restaurantId} restaurants={restaurants} initialRestaurant={restaurantId} profile={profile!} initialName={query} onCreated={() => setNotice('Plato añadido. Ya puedes valorar tu ración.')}/> :
        <Catalog coverMode={coverMode} restaurants={restaurants} restaurantId={restaurantId} query={query} setQuery={query => updateFilters({ query })} sort={sort} setSort={sort => updateFilters({ sort })}
          onlyMenu={onlyMenu} setOnlyMenu={onlyMenu => updateFilters({ onlyMenu })} menuNotice={menuNotice?.restaurant === restaurantId ? menuNotice.text : undefined}/>
      )}
    </main>
    {!reviewing && <footer><span>Buen criterio. Mejor compañía.</span><span>Plan Bacon · Nuestra mesa</span></footer>}
  </>;
  return reviewing ? page : <div className="macarra">{page}</div>;
}

function AdminHome() {
  return <section className="narrow account-page"><a className="back-link" href="#/mi-perfil">← Mi perfil</a>
    <h1>Administrar la mesa</h1>
    <nav className="admin-home-links" aria-label="Secciones de administración">
      <a className="secondary" href="#/administracion/personas">Personas <Icon name="arrow"/></a>
      <a className="secondary" href="#/administracion/platos">Platos <Icon name="arrow"/></a>
      <a className="secondary" href="#/administracion/restaurantes">Restaurantes <Icon name="arrow"/></a>
    </nav></section>;
}

function RestaurantHistory({ restaurant }: { restaurant: Restaurant }) {
  const history = useLoad<{ platos: Dish[] }>(catalogApi(restaurant.id) + '?historial=1');
  return <section className="narrow account-page"><a className="back-link" href="#/">← Volver al catálogo</a>
    <h1>{restaurant.nombre}</h1><h2>{restaurant.archivado ? 'Restaurante archivado' : 'Historial de platos'}</h2>
    {history.loading ? <p role="status">Cargando platos…</p> : history.error ? <ErrorBox message={history.error} retry={history.retry}/> :
      history.data?.platos.length ? <ul className="people-list">{history.data.platos.map(dish =>
        <li key={dish.id}><a href={`#/platos/${dish.id}`}>{dish.nombre}</a><small>{dish.total} {dish.total === 1 ? 'opinión' : 'opiniones'}</small></li>)}</ul> :
      <p>Este restaurante todavía no tiene platos.</p>}</section>;
}

// Madrid changes calendar day on a UTC hour boundary, including across DST.
function subscribeToCalendar(update: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  function schedule() {
    timer = setTimeout(() => { update(); schedule(); }, 3_600_000 - Date.now() % 3_600_000);
  }
  schedule();
  document.addEventListener('visibilitychange', update);
  return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', update); };
}

const catalogOrders = [
  { value: 'recent', label: 'Última opinión' },
  { value: 'rating', label: 'Mejor valorados' },
  { value: 'name', label: 'De la A a la Z' },
  { value: 'reviews', label: 'Más opiniones' },
];

export function Catalog({ restaurants, restaurantId, query, setQuery, sort, setSort, onlyMenu, setOnlyMenu, menuNotice, coverMode = 'bocados' }: {
  restaurants: Restaurant[]; restaurantId: string; query: string; setQuery: (value: string) => void; sort: string; setSort: (value: string) => void;
  onlyMenu: boolean; setOnlyMenu: (value: boolean) => void; menuNotice?: string; coverMode?: CoverMode;
}) {
  const today = useSyncExternalStore(subscribeToCalendar, serviceDate);
  const [menuRefresh, setMenuRefresh] = useState(0);
  useEffect(() => {
    if (!onlyMenu) return;
    const refreshWhenVisible = () => { if (!document.hidden) setMenuRefresh(value => value + 1); };
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => document.removeEventListener('visibilitychange', refreshWhenVisible);
  }, [onlyMenu]);
  // A menu can change while the catalog stays open, including in another tab.
  const catalogVersion = onlyMenu ? `${today}/menu/${restaurantId}/${menuRefresh}` : today;
  const list = useLoad<{ platos: Dish[]; ultimas_opiniones?: FrontReview[] }>('/api/catalogo', catalogVersion);
  const section = useRef<HTMLElement>(null);
  const [openTools, setOpenTools] = useState<'add' | 'filters' | null>(null);
  const addTools = useRef<HTMLDivElement>(null);
  const filterTools = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const group = openTools === 'add' ? addTools.current : openTools === 'filters' ? filterTools.current : null;
    if (!group) return;
    const dismissOutside = (event: Event) => {
      if (!group.contains(event.target as Node)) setOpenTools(null);
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      setOpenTools(null);
      group.querySelector('button')?.focus();
    };
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('focusin', dismissOutside);
    document.addEventListener('keydown', dismissOnEscape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('focusin', dismissOutside);
      document.removeEventListener('keydown', dismissOnEscape);
    };
  }, [openTools]);
  const restoredList = useRef<string | null>(null);
  const listUrl = catalogUrl(catalogPath(restaurantId), { query, sort, onlyMenu });
  useLayoutEffect(() => {
    const position = entry().position;
    if (!position) { restoredList.current = null; return; }
    if (!list.data || restoredList.current === listUrl) return;
    restoredList.current = listUrl;
    const cards = Array.from(section.current?.querySelectorAll<HTMLAnchorElement>('a.catalog-card') ?? []);
    const storyLink = Array.from(section.current?.querySelectorAll<HTMLAnchorElement>('a[data-review-id]') ?? [])
      .find(link => link.dataset.reviewId === String(position.reviewId));
    const card = storyLink ?? cards.find(item => item.dataset.dishId === position.dishId) ?? cards[Math.min(position.index, cards.length - 1)];
    if (card) {
      card.focus({ preventScroll: true });
      window.scrollTo(0, window.scrollY + card.getBoundingClientRect().top - Math.min(position.top, Math.max(0, window.innerHeight - 64)));
    } else {
      section.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [list.data, listUrl]);
  const newDishLink = restaurantId ? `#${restaurantPath(restaurantId)}/nuevo` : '#/anadir-plato';
  const menuLink = restaurantId ? `#${restaurantPath(restaurantId)}/menu` : '#/anadir-menu';
  const allDishes = list.data?.platos ?? [];
  const scoped = restaurantId ? allDishes.filter(d => d.restaurante_id === restaurantId) : allDishes;
  const todaysDishes = scoped.filter(d => d.menu_fecha === today);
  const editingToday = Boolean(restaurantId && todaysDishes.length);
  const dishes = filterAndSort(onlyMenu ? todaysDishes : scoped, query, sort);
  const selectedRestaurant = restaurants.find(r => r.id === restaurantId);
  const filterSummary = [
    selectedRestaurant && restaurantName(selectedRestaurant.nombre),
    sort !== 'recent' && catalogOrders.find(order => order.value === sort)?.label,
  ].filter(Boolean).join(' · ');
  let emptyState: ReactNode;
  if (!dishes.length) {
    if (onlyMenu && !todaysDishes.length) {
      emptyState = <Empty title="Todavía no hay menú de hoy" action={<a className="primary" href={menuLink}><Icon name="plus"/>Añadir menú</a>}>Añade los platos de hoy por su nombre o elígelos del catálogo.</Empty>;
    } else if (!scoped.length) {
      emptyState = <Empty title="La mesa está por estrenar" action={<a className="primary" href={newDishLink}><Icon name="plus"/>Añadir el primer plato</a>}>{restaurantId ? 'Todavía no hay platos en este restaurante.' : 'Añade el primer plato del grupo.'}</Empty>;
    } else if (onlyMenu) {
      emptyState = <Empty title="Ese plato no aparece en el menú de hoy" action={<button className="secondary" onClick={() => setOnlyMenu(false)}>Buscar en todo el catálogo</button>}>Prueba con otro nombre o amplía la búsqueda.</Empty>;
    } else {
      emptyState = <Empty title="Todavía no encontramos ese plato" action={<a className="primary" href={newDishLink}><Icon name="plus"/>Añadir plato</a>}>Prueba con otro nombre o añade «{query}» a nuestra mesa.</Empty>;
    }
  }
  return <section ref={section} tabIndex={-1} className="catalog" aria-label="Catálogo de platos">
    {!restaurantId && !!list.data?.ultimas_opiniones?.length &&
      <FrontReviews key={coverMode} mode={coverMode} reviews={list.data.ultimas_opiniones}/>}
    <div className="catalog-heading catalog-title-row" id="explorar-platos">
      <h1>Explorar platos<span className="title-dot">.</span></h1>
      <div className="catalog-disclosure" ref={addTools}>
        <button type="button" className="catalog-add" aria-expanded={openTools === 'add'} aria-controls="catalog-add-options" onClick={() => setOpenTools(openTools === 'add' ? null : 'add')}>
          <Icon name="plus" size={17}/>Añadir
        </button>
        <div id="catalog-add-options" className="catalog-popover catalog-add-options" hidden={openTools !== 'add'}>
          <a href={newDishLink}><Icon name="plus" size={17}/>Plato</a>
          <a href={menuLink} aria-label="Menú" aria-describedby={editingToday ? 'catalog-edit-menu' : undefined}>
            <Icon name="plus" size={17}/><span>Menú{editingToday && <small id="catalog-edit-menu">Editar el de hoy</small>}</span>
          </a>
        </div>
      </div>
    </div>
    <div className="catalog-toolbar">
      <div className="catalog-search"><Icon name="search"/><label className="sr-only" htmlFor="search">Buscar plato</label><input id="search" type="search" placeholder="¿Qué te apetece comer?" value={query} onChange={e => setQuery(e.target.value)}/></div>
      <div className="catalog-disclosure" ref={filterTools}>
        <button type="button" className="catalog-filter-button" data-active={!!filterSummary} aria-describedby={filterSummary ? 'catalog-filter-summary' : undefined} aria-expanded={openTools === 'filters'} aria-controls="catalog-filter-options" onClick={() => setOpenTools(openTools === 'filters' ? null : 'filters')}>
          <Icon name="sort" size={17}/>Filtros
        </button>
        <div id="catalog-filter-options" className="catalog-popover catalog-filter-options" hidden={openTools !== 'filters'}>
          <label htmlFor="restaurant-filter">Filtrar por restaurante</label>
          <select id="restaurant-filter" value={restaurantId} onChange={e => changeFilters(catalogPath(e.target.value), { query, sort, onlyMenu }, false)}>
            <option value="">Todos los restaurantes</option>
            {restaurants.map(r => <option key={r.id} value={r.id}>{restaurantName(r.nombre)}</option>)}
          </select>
          <label htmlFor="catalog-sort">Ordenar platos</label>
          <select id="catalog-sort" value={sort} onChange={e => setSort(e.target.value)}>
            {catalogOrders.map(order => <option key={order.value} value={order.value}>{order.label}</option>)}
          </select>
        </div>
      </div>
      <label className="catalog-menu-filter"><input type="checkbox" checked={onlyMenu} onChange={e => setOnlyMenu(e.target.checked)}/>Solo menú de hoy</label>
      {!list.loading && !list.error && <p className="catalog-count" role="status">{dishes.length} {dishes.length === 1 ? 'plato' : 'platos'}</p>}
    </div>
    {filterSummary && <p id="catalog-filter-summary" className="catalog-filter-summary">{filterSummary}</p>}
    {menuNotice && <p className="catalog-menu-notice" role="status">{menuNotice}</p>}
    {list.loading ? <p className="loading" role="status">Buscando los platos de la mesa…</p> : list.error ? <ErrorBox message={list.error} retry={list.retry}/> : emptyState ?? <div className="catalog-grid">{dishes.map((d, index) => {
      const outstanding = d.media !== null && d.media >= 90;
      return <a className={`catalog-card${outstanding ? ' is-outstanding' : ''}`} href={`#/platos/${d.id}`} key={d.id} data-dish-id={d.id} onClick={event => openDish(event, d.id, index)}>
        <div className="catalog-photo">{d.foto_clave ? <img src={photoUrl(d.foto_clave, true)} alt={`Ración de ${d.nombre}`} width={400} height={400} loading="lazy" decoding="async"/> : <div className="catalog-placeholder"><Plate small/><span>Foto pendiente</span></div>}{outstanding && <span className="catalog-badge"><Icon name="star" size={13}/>De lo mejor</span>}</div>
        <div className="catalog-card-copy"><h2>{d.nombre}</h2>{d.menu_fecha === today && <span className="catalog-menu-badge">En el menú de hoy</span>}<span className="catalog-restaurant">{restaurantName(d.restaurante_nombre)}</span>{d.media === null ? <span className="catalog-unrated">Sin valorar</span> : <div className="catalog-rating"><span className="catalog-score"><span className="sr-only">Media: </span>{score(d.media)}<span className="sr-only"> de 100</span></span><span className="catalog-reviews">{d.total} {d.total === 1 ? 'opinión' : 'opiniones'}</span></div>}</div>
      </a>;
    })}</div>}
  </section>;
}

export function NewDish({ restaurants, initialRestaurant, profile, initialName, onCreated }: {
  restaurants: Restaurant[]; initialRestaurant: string; profile: Profile; initialName: string; onCreated: () => void;
}) {
  const [restaurantId, setRestaurantId] = useState(initialRestaurant);
  const catalog = useLoad<{ platos: Dish[] }>(restaurantId ? catalogApi(restaurantId) : null);
  const [name, setName] = useState(initialName);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState<{ id: string; nombre: string } | null>(null);
  const normalized = normalizeName(name);
  const matches = normalized ? filterAndSort(catalog.data?.platos ?? [], name, 'name') : [];
  const exact = conflict ?? matches.find(d => hasExactDishName(d, normalized));
  async function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    if (!cleanName(name) || charLength(cleanName(name)) > 80) { setError('Escribe un nombre de entre 1 y 80 caracteres.'); return; }
    if (!restaurantId) { setError('Elige el restaurante donde lo comiste.'); return; }
    setBusy(true);
    try {
      const { plato } = await api<{ plato: Dish }>(catalogApi(restaurantId), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nombre: name, perfil_id: profile.id }) });
      onCreated(); go(`/platos/${plato.id}/valorar`);
    } catch (e) { if (e instanceof ApiError && e.status === 409 && e.data.plato) setConflict(e.data.plato); else setError(message(e)); }
    finally { setBusy(false); }
  }
  return <section className="narrow"><a className="back-link" href={`#${catalogPath(initialRestaurant)}`}><Icon name="back"/>Volver a los platos</a><h1>Añadir plato</h1><p className="intro">Escríbelo como aparece en la carta.<br/>La foto llegará con tu valoración.</p>
    <form onSubmit={submit}><label htmlFor="dish-name">Nombre del plato</label><input id="dish-name" autoFocus maxLength={80} value={name} disabled={busy} onChange={e => { setName(e.target.value); setConflict(null); setError(''); }} placeholder="Por ejemplo, Croquetas de jamón" required/><div className="field-bottom"><span>Lo añade {profile.nombre_visible}</span><span>{charLength(name)}/80</span></div>
      <label htmlFor="dish-restaurant">¿Dónde lo comiste?</label>
      <select id="dish-restaurant" required value={restaurantId} disabled={busy} onChange={e => { setRestaurantId(e.target.value); setConflict(null); setError(''); }}>
        <option value="" disabled>Elige un restaurante</option>{restaurants.map(r => <option key={r.id} value={r.id}>{restaurantName(r.nombre)}</option>)}
      </select>
      {exact ? <div className="suggestion exact" role="status"><strong>Este plato ya está en nuestra mesa</strong><p>{exact.nombre}</p><a className="secondary" href={`#/platos/${exact.id}`}>Abrir plato <Icon name="arrow"/></a></div> : matches.length > 0 && <div className="suggestion"><span className="eyebrow">¿TE REFIERES A ALGUNO DE ESTOS?</span>{matches.slice(0, 5).map(d => <a key={d.id} href={`#/platos/${d.id}`}>{d.nombre}<Icon name="arrow"/></a>)}<p className="hint">Si es otro plato, puedes crearlo igualmente.</p></div>}
      {catalog.error && <ErrorBox message="No se pudieron cargar las sugerencias. Al guardar comprobaremos si el plato ya existe." retry={catalog.retry}/>}
      {error && <ErrorBox message={error}/>}
      <button className="primary wide" disabled={busy || !restaurantId || !!exact}>{busy ? 'Creando plato…' : 'Crear plato y valorar'}<Icon name="plus"/></button>
    </form>
  </section>;
}

export function DishDetail({ id, profile, notice, onSaved, editor, catalogOrigin }: { catalogOrigin?: string | null; id: string; profile: Profile | null; notice: string; onSaved: () => void; editor?: 'new' | number }) {
  const detail = useLoad<Detail>(`/api/platos/${id}`);
  const profileId = profile?.id;
  const [drafts, setDrafts] = useState<DraftListing[]>([]);
  const [draftError, setDraftError] = useState('');
  const [draftRevision, setDraftRevision] = useState(0);
  useEffect(() => {
    let active = true;
    if (!profileId || editor !== undefined) return;
    listDrafts(id, profileId).then(items => { if (active) { setDrafts(items); setDraftError(''); } }).catch(() => { if (active) setDraftError('No se pudieron consultar los borradores de este dispositivo.'); });
    return () => { active = false; };
  }, [id, profileId, editor, draftRevision]);
  const [opinionSort, setOpinionSort] = useState('date');
  const [contentView, setContentView] = useState<'separate' | 'cards'>('separate');
  if (detail.loading) return <p className="loading" role="status">Preparando el plato…</p>;
  if (detail.error || !detail.data) return <><a className="back-link" href={`#${catalogOrigin ?? '/'}`}>Volver a los platos</a><ErrorBox message={detail.error} retry={detail.retry}/></>;
  const { plato, opiniones, restaurante } = detail.data;
  const archived = !!(plato.archivado || plato.restaurante_archivado);
  const sortedOpinions = sortOpinions(opiniones, opinionSort);
  if (editor !== undefined && profile) {
    if (archived) return <><a className="back-link" href={`#/platos/${id}`}>Volver al plato</a><p>Este plato está archivado. Puedes consultar sus opiniones.</p></>;
    const previous = editor === 'new' ? undefined : opiniones.find(o => o.id === editor && o.perfil_id === profileId);
    if (editor !== 'new' && !previous) return <><a className="back-link" href={`#/platos/${id}`}>Volver al plato</a><ErrorBox message="No encontramos esa opinión para este perfil."/></>;
    return <ReviewForm dish={plato} restaurant={restaurante.nombre} profile={profile} previous={previous} onCancel={() => go(`/platos/${id}`)} onSaved={() => { onSaved(); go(`/platos/${id}`); }}/>
  }
  const newDraft = drafts.find(d => d.opinionId === null);
  const openReview = (opinionId?: number) => go(`/platos/${id}/${opinionId ? `opiniones/${opinionId}/editar` : 'valorar'}`);
  const draftCard = (draft: DraftListing) => <DraftCard key={draft.requestId} draft={draft} onResume={() => openReview(draft.opinionId ?? undefined)} onDiscarded={() => setDraftRevision(n => n + 1)}/>;
  return <div className="dish-detail">
    <a className="back-link" href={`#${catalogOrigin ?? restaurantPath(plato.restaurante_id)}`}><Icon name="back"/>Volver a los platos</a>
    <section className="detail-heading">
      <span className="eyebrow">{restaurante.nombre}</span><h1>{plato.nombre}</h1>
      <div className="detail-summary"><div className="detail-meta">{plato.media === null ? <span className="unrated">Sin valorar</span> : <><span className="rating-number" aria-label={`Nota media: ${score(plato.media)} de 100`}>{score(plato.media)}<small>/100</small></span><span>{plato.total} {plato.total === 1 ? 'valoración' : 'valoraciones'}</span></>}</div>
        {!archived && !newDraft && <button className="primary" onClick={() => openReview()}><Icon name="plus" size={17}/>Añadir valoración</button>}
      </div>
    </section>
    {notice && <p className="notice" role="status"><Icon name="check"/>{notice}</p>}
    {draftError && <ErrorBox message={draftError} retry={() => setDraftRevision(n => n + 1)}/>}
    {archived ? <p className="notice">Archivado · <a href={`#${restaurantPath(restaurante.id)}/historial`}>Ver historial del restaurante</a></p> :
      newDraft ? draftCard(newDraft) : null}
    {!opiniones.length ? <Empty title="La primera opinión puede ser la tuya">Todavía nadie ha valorado este plato. Cuéntanos qué tal estaba.</Empty> : <>
      <div className="detail-tools">
        <div className="detail-view" role="group" aria-label="Vista del contenido">
          <button type="button" aria-pressed={contentView === 'separate'} onClick={() => setContentView('separate')}>Fotos y lista</button>
          <button type="button" aria-pressed={contentView === 'cards'} onClick={() => setContentView('cards')}>Tarjetas</button>
        </div>
        <div className="opinion-sort"><label className="sr-only" htmlFor="opinion-sort">Ordenar valoraciones</label><select id="opinion-sort" value={opinionSort} onChange={e => setOpinionSort(e.target.value)}><option value="date">Recientes</option><option value="rating">Mejor nota</option></select></div>
      </div>
      <div className={`detail-content${contentView === 'separate' ? ' detail-content-separated' : ''}`}>
        {contentView === 'separate' && <section className="dish-gallery" aria-labelledby="dish-photos-title">
          <h2 id="dish-photos-title">Fotos <span>{opiniones.length}</span></h2>
          <div className="dish-photos">{sortedOpinions.map(o => <a key={o.id} href={photoUrl(o.foto_clave)} target="_blank" rel="noreferrer" aria-label={`Ampliar la foto de ${o.nombre_visible}, ${date(o.creada_en)}`}>
            <img src={photoUrl(o.foto_clave, true)} alt={`Ración de ${plato.nombre} de ${o.nombre_visible}`} width={400} height={400} loading="lazy" decoding="async"/>
            <span>{o.nombre_visible}</span>
          </a>)}</div>
        </section>}
        <section className="dish-reviews" aria-labelledby="dish-reviews-title">
          <h2 id="dish-reviews-title">Las opiniones de la mesa</h2>
          <div className={`opinions${contentView === 'separate' ? ' opinions-list' : ''}`}>{sortedOpinions.map(o => <article className="opinion" key={o.id}>
      {contentView === 'cards' && <a className="opinion-photo" href={photoUrl(o.foto_clave)} target="_blank" rel="noreferrer" aria-label={`Ampliar la foto de ${o.nombre_visible}`}><img src={photoUrl(o.foto_clave)} alt={`Ración de ${plato.nombre} de ${o.nombre_visible}`} loading="lazy"/></a>}
      <div className="opinion-body"><div className="opinion-top"><div className="opinion-author">
        {o.perfil_disponible === false ? <><Avatar person={o}/><strong>{o.nombre_visible}</strong></>
          : <a className="review-author-link" href={`#/perfiles/${encodeURIComponent(o.perfil_id)}?plato=${encodeURIComponent(id)}`}
              aria-label={`Ver perfil de ${o.nombre_visible}`}><Avatar person={o}/><strong>{o.nombre_visible}</strong></a>}{o.perfil_id === profileId && <span className="you">Tú</span>}</div><span className="rating-number">{o.valoracion}<small>/100</small></span></div>
        {o.comentario && <p className="comment">{o.comentario}</p>}<p className="date"><span>Publicada · <time dateTime={o.creada_en}>{date(o.creada_en)}</time></span>{o.actualizada_en !== o.creada_en && <span>Última edición · <time dateTime={o.actualizada_en}>{date(o.actualizada_en)}</time></span>}</p>
      </div>
      {o.perfil_id === profileId && !archived && <div className="opinion-edit">{drafts.filter(d => d.opinionId === o.id).map(draftCard)}<button className="text-button" onClick={() => openReview(o.id)} aria-label={`Editar mi valoración de ${o.valoracion} puntos, ${date(o.creada_en)}`}>Editar mi valoración</button></div>}
          </article>)}</div>
        </section>
      </div>
    </>}
  </div>;
}

function DraftCard({ draft, onResume, onDiscarded }: { draft: DraftListing; onResume: () => void; onDiscarded: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function discard() {
    setBusy(true); setError('');
    try { await removeDraft(draft.key, draft.requestId); onDiscarded(); }
    catch { setError('No se pudo descartar el borrador. Vuelve a intentarlo.'); }
    finally { setBusy(false); }
  }
  return <section className="draft-card" aria-label={draft.opinionId ? 'Borrador de edición' : 'Borrador de valoración'}>
    <h2>{draft.opinionId ? 'Tienes una edición a medias' : 'Tienes una opinión a medias'}</h2>
    <p>{draft.rating === null ? 'Sin nota todavía' : `Tu nota: ${draft.rating}`} · {draft.photo ? 'Foto guardada' : draft.opinionId ? 'Conserva la foto publicada' : 'Falta la foto'}</p>
    <p className="hint">{draft.persisted ? 'Guardado en este dispositivo. Solo se publica cuando tú lo confirmas.' : 'El guardado local ha fallado. Continúa el borrador antes de cerrar esta página.'}</p>
    <button className="primary" onClick={onResume} disabled={busy}>{draft.opinionId ? 'Continuar mi edición' : 'Continuar mi valoración'}<Icon name="arrow"/></button>
    {confirming ? <div className="draft-confirm"><p>¿Descartar la nota, la foto y el comentario del borrador? La opinión publicada no cambia.</p><div><button className="secondary" onClick={() => setConfirming(false)} disabled={busy}>Conservar</button><button className="text-button" onClick={discard} disabled={busy}>{busy ? 'Descartando…' : 'Sí, descartar'}</button></div></div> : <button className="text-button draft-discard" onClick={() => setConfirming(true)}>Descartar borrador</button>}
    {error && <ErrorBox message={error}/>}
  </section>;
}

const draftStatusText = {
  loading: 'Buscando tu borrador…',
  idle: '',
  saving: 'Guardando borrador…',
  saved: 'Borrador guardado en este dispositivo',
  error: 'No se pudo guardar el borrador en este dispositivo. No cierres la página.',
};

export function ReviewForm({ dish, restaurant, profile, previous, onCancel, onSaved }: { dish: Dish; restaurant?: string; profile: Profile; previous?: Opinion; onCancel: () => void; onSaved: () => void }) {
  const local = useReviewDraft(dish.id, profile.id, previous);
  const { draft, status } = local;
  const { rating, comment, photo } = draft;
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [invalidFile, setInvalidFile] = useState(false);
  const [invalidAttempt, setInvalidAttempt] = useState<{ field: string } | null>(null);
  const needsPhoto = !photo && !previous;
  const trimmedComment = comment.trim();
  const missingComment = invalidAttempt !== null && !trimmedComment;
  const commentLength = charLength(comment);
  const showCount = commentLength >= 450;
  const [saveStep, setSaveStep] = useState<'preparing' | 'sending' | 'cleanup' | null>(null);
  const busy = saveStep !== null;
  const [leaving, setLeaving] = useState(false);
  const [leaveFailed, setLeaveFailed] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const submitting = useRef(false);
  const request = useRef<AbortController | null>(null);
  const uploadPhoto = useRef<{ source: Blob; ready: Promise<Blob> } | null>(null);
  const mounted = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const formReady = status !== 'loading' && !local.loadError;
  useEffect(() => {
    if (formReady && formRef.current) return watchReviewViewport(formRef.current);
  }, [formReady]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (!photo) { setPreview(''); return; }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    uploadPhoto.current = { source: photo, ready: prepareReviewPhoto(photo) };
    return () => { URL.revokeObjectURL(url); uploadPhoto.current = null; };
  }, [photo]);
  useLayoutEffect(() => {
    if (invalidAttempt) formRef.current?.querySelector<HTMLElement>(invalidAttempt.field)?.focus();
  }, [invalidAttempt]);
  function selectFile(next?: File) {
    if (!next) return;
    if (!PHOTO_TYPES.includes(next.type) || !next.size || next.size > MAX_PHOTO_BYTES) { setInvalidFile(true); return; }
    local.change({ photo: next.slice(0, next.size, next.type), photoId: crypto.randomUUID(), photoName: next.name, photoLastModified: next.lastModified });
    setInvalidFile(false); setError('');
  }
  async function leave() {
    if (submitted) { onSaved(); return; }
    setLeaving(true); setLeaveFailed(false);
    try { await local.flush(); onCancel(); }
    catch { setLeaveFailed(true); }
    finally { setLeaving(false); }
  }
  async function finish() {
    setSaveStep('cleanup');
    try { await local.complete(); }
    catch {
      setError('Queda una copia del borrador en este dispositivo. Puedes retirarla ahora o volver al plato.');
      return;
    }
    if (mounted.current) onSaved();
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    setError('');
    setInvalidFile(false);
    if (!submitted) {
      const firstMissing = rating === null ? '#rating' : needsPhoto ? '#gallery' : !trimmedComment ? '#comment' : null;
      if (firstMissing) {
        setInvalidAttempt({ field: firstMissing });
        return;
      }
    }
    submitting.current = true;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      if (submitted) { await finish(); return; }
      setSaveStep('preparing');
      // Persist the original and retry key before the first network attempt when storage is available.
      await local.flush().catch(() => {});
      const form = new FormData();
      form.set('perfil_id', profile.id);
      form.set('valoracion', String(rating));
      form.set('comentario', trimmedComment);
      if (photo) {
        const copy = uploadPhoto.current;
        form.set('foto', copy?.source === photo ? await copy.ready : photo, draft.photoName || 'racion.jpg');
      }
      if (!previous) form.set('solicitud_id', draft.requestId);
      const controller = new AbortController();
      request.current = controller;
      setSaveStep('sending');
      timeout = setTimeout(() => controller.abort(), 120_000);
      const { opinion } = await api<{ opinion: Opinion }>(`/api/platos/${dish.id}/opiniones${previous ? `/${previous.id}` : ''}`, {
        method: previous ? 'PUT' : 'POST', body: form, signal: controller.signal,
      });
      if (!opinion?.id) throw new ApiError('Falta la confirmación del guardado. Puedes volver a intentarlo desde aquí.');
      setSubmitted(true);
      await finish();
    } catch (e) {
      if (request.current?.signal.aborted) setError('No hemos recibido la confirmación. Vuelve a guardar para confirmar esta misma valoración.');
      else if (e instanceof ApiError) setError(e.message);
      else setError('No se pudo preparar el envío. Vuelve a intentarlo o selecciona la foto de nuevo.');
    } finally {
      clearTimeout(timeout);
      request.current = null;
      submitting.current = false;
      setSaveStep(null);
    }
  }
  const image = preview || (previous ? photoUrl(previous.foto_clave) : '');
  const photoError = invalidFile ? 'Elige una foto JPEG, PNG o WebP de hasta 10 MB.' : invalidAttempt && needsPhoto ? 'Añade una foto de tu ración.' : '';
  const locked = busy || leaving || submitted;
  let statusText = draftStatusText[status];
  if (submitted) statusText = 'Tu valoración ya está publicada.';
  else if (saveStep === 'preparing') statusText = 'Preparando tu valoración…';
  else if (saveStep === 'sending') statusText = photo ? 'Enviando la foto y esperando confirmación…' : 'Esperando confirmación…';
  let saveLabel = `${error ? 'Reintentar · ' : ''}Guardar como ${profile.nombre_visible}`;
  if (saveStep === 'cleanup') saveLabel = 'Retirando borrador…';
  else if (busy) saveLabel = 'Guardando tu valoración…';
  else if (submitted) saveLabel = 'Retirar borrador publicado';
  return <section className="review-page">
    <header className="review-nav"><button className="text-button" onClick={leave} disabled={busy || leaving || status === 'loading'}><Icon name="back"/>{leaving ? 'Guardando borrador…' : 'Volver al plato'}</button><span className="review-profile"><Avatar person={profile}/>{profile.nombre_visible}</span></header>
    <div className="review-page-heading"><span className="eyebrow">{restaurant ? `${restaurantName(restaurant)} · ` : ''}{previous ? 'Editar tu opinión' : 'Tu valoración'}</span><h1>{dish.nombre}</h1></div>
    {status === 'loading' ? <p className="loading" role="status">Buscando tu borrador…</p> : local.loadError ? <div className="review-storage-error"><ErrorBox message="No podemos acceder al borrador de este dispositivo. No hemos sustituido nada." retry={local.retryLoad}/><button className="text-button" onClick={local.continueWithoutStorage}>Continuar sin recuperación de borrador</button></div> : <form ref={formRef} className="review-form dedicated-review" onSubmit={submit} noValidate>
      {local.restored && <p className="draft-restored" role="status"><Icon name="check"/>Seguimos donde lo dejaste.</p>}
      <fieldset disabled={locked} className="review-fields"><legend className="sr-only">Valoración de {dish.nombre}</legend>
        <RatingSlider dishName={dish.nombre} dedicated value={rating} onChange={value => local.change({ rating: value })} invalid={invalidAttempt !== null && rating === null} disabled={locked}/>
        <section className="review-photo-section" role="group" aria-labelledby="photo-title">
          <p id="photo-title" className="review-field-title">Foto de tu ración <sup className="review-required" aria-hidden="true">*</sup><span className="sr-only"> (obligatoria)</span></p>
          {image && <div className="photo-preview">
            <img src={image} alt="Foto de tu ración"/>
            {photo ? <button type="button" className="text-button" onClick={() => local.change({ photo: null, photoId: null, photoName: '', photoLastModified: 0 })}>{previous ? 'Usar la foto publicada' : 'Quitar foto'}</button> : <span>Conservamos tu foto actual</span>}
          </div>}
          <div className="photo-actions">
            <label className="secondary file-button" htmlFor="camera"><Icon name="camera"/>Hacer foto<input id="camera" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" aria-invalid={!!photoError} aria-describedby={photoError ? 'photo-error' : undefined} onChange={e => { selectFile(e.target.files?.[0]); e.target.value = ''; }}/></label>
            <label className="secondary file-button" htmlFor="gallery"><Icon name="image"/>Galería<input id="gallery" type="file" accept="image/jpeg,image/png,image/webp" aria-invalid={!!photoError} aria-describedby={photoError ? 'photo-error' : undefined} onChange={e => { selectFile(e.target.files?.[0]); e.target.value = ''; }}/></label>
          </div>
          {photoError && <p id="photo-error" className="field-error" role="alert">{photoError}</p>}
        </section>
        <section className="review-comment-section">
          <label className="review-field-title" htmlFor="comment">Comentario<sup className="review-required" aria-hidden="true">*</sup></label>
          <textarea id="comment" rows={2} maxLength={500} required value={comment} onChange={e => local.change({ comment: e.target.value })}
            aria-invalid={missingComment} aria-describedby={missingComment ? 'comment-error' : showCount ? 'comment-count' : undefined}/>
          {missingComment && <p id="comment-error" className="field-error" role="alert">Escribe un comentario.</p>}
          {showCount && <div id="comment-count" className="review-comment-count">{commentLength} / 500</div>}
        </section>
      </fieldset>
      {statusText && <div className="draft-status" role="status">{statusText}</div>}
      {status === 'error' && !submitted && <button className="text-button" type="button" disabled={busy || leaving} onClick={() => { void local.flush().catch(() => {}); }}>Reintentar guardado del borrador</button>}
      {error && (submitted ? <p className="hint" role="status">{error}</p> : <ErrorBox message={error}/>)}
      <div className="review-save-actions">
        <button className="primary wide" disabled={busy || leaving}>{saveLabel}<Icon name="check"/></button>
        {saveStep === 'sending' && <button type="button" className="text-button" onClick={() => request.current?.abort()}>Dejar de esperar</button>}
      </div>
    </form>}
    {leaveFailed && <div className="review-leave-error"><ErrorBox message="El borrador no está guardado. Si sales o cierras la página, podrías perder la nota, el comentario y la foto."/><button className="text-button" onClick={onCancel}>Salir sin guardar el borrador</button></div>}
  </section>;
}
