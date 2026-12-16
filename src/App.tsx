import { SiteHeader } from './SiteHeader';
import { Catalog } from './Catalog';
import { Empty, ErrorBox } from './Feedback';
import { catalogPath, restaurantName, restaurantPath, catalogApi, score } from './catalogDisplay';
import { RestaurantDirectory } from './RestaurantDirectory';
import { PageHeading } from './PageHeading';
import { PringueActivo, usePringueActivo } from './PringueActivo';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { FormEvent } from 'react';
import { api, ApiError } from './api';
import { Login, MyProfile, People } from './Accounts';
import { Avatar } from './Avatar';
import { Icon } from './Icon';
import { AdminCatalog } from './AdminCatalog';
import { BaconLab } from './BaconLab';
import { catalogUrl, changeFilters, currentRoute, entry, followDishLink, go, readCatalog, subscribeRoute } from './catalogNavigation';
import type { CatalogFilters } from './catalogNavigation';
import { PublicProfilePage } from './SocialProfile';
import { Notifications, PushDestination, inboxApi } from './Notifications';
import { DishReviews } from './DishReviews';
import { useLoad } from './useLoad';
import { AvisoTitulo, GuiaTitulos, TitulosPrivados } from './Titulos';
import { Pringue } from './Pringue';
import { IncidenciasPringue } from './PringueModeracion';
import type { InboxCount } from '../shared/notifications';
import { DailyMenu } from './DailyMenu';
import { RatingSlider } from './RatingSlider';
import { useReviewDraft } from './useReviewDraft';
import { prepareReviewPhoto } from './reviewPhoto';
import { watchReviewViewport } from './reviewViewport';
import { listDrafts, removeDraft } from './reviewDrafts';
import type { DraftListing } from './reviewDrafts';
import { charLength, cleanName, filterAndSort, hasExactDishName, MAX_PHOTO_BYTES, normalizeName, PHOTO_TYPES, photoUrl } from '../shared/domain';
import type { Config, Detail, Dish, Member, Opinion, Profile, Restaurant } from '../shared/domain';

export { Catalog };

const message = (e: unknown) => e instanceof Error ? e.message : 'Algo no ha ido bien. Vuelve a intentarlo.';
export default function App() {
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
  const [inboxRevision, setInboxRevision] = useState(0);
  const refreshInbox = useCallback(() => setInboxRevision(n => n + 1), []);
  const inboxCount = useLoad<InboxCount>(profile ? `${inboxApi}/resumen?perfil=${encodeURIComponent(profile.id)}` : null, String(inboxRevision));
  const unread = profile && inboxCount.data?.perfil_id === profile.id ? inboxCount.data.nuevas : 0;
  useEffect(() => {
    if (!profile?.id) return;
    const whenVisible = () => { if (document.visibilityState !== 'hidden') refreshInbox(); };
    const timer = window.setInterval(whenVisible, 60_000);
    document.addEventListener('visibilitychange', whenVisible);
    window.addEventListener('focus', whenVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', whenVisible);
      window.removeEventListener('focus', whenVisible);
    };
  }, [profile?.id, refreshInbox]);
  const focusRoute = catalog ? 'catalog' : route;
  useEffect(() => {
    const history = window.history;
    const previous = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    return () => { history.scrollRestoration = previous; };
  }, []);
  useEffect(() => {
    if (!manualLogin && (focusRoute === '/mi-perfil/me-gusta' || (focusRoute === 'catalog' && entry().position))) return;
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
  const pringueActivo = config.data?.pringue_activo === true;
  const fromIncidents = pringueActivo && route.endsWith('?desde=pringue');
  const dishRoute = route.replace(/\?desde=pringue$/, '').match(/^\/platos\/([\w-]+)(?:\/(valorar)|\/opiniones\/(\d+)(\/editar|\/hilo(?:\/respuestas\/([1-9]\d*))?(?:\/entrar)?)?)?$/);
  const dishId = dishRoute?.[1];
  const editor = dishRoute?.[2] ? 'new' : dishRoute?.[4] === '/editar' ? Number(dishRoute[3]) : undefined;
  const targetOpinion = dishRoute?.[3] && editor === undefined ? Number(dishRoute[3]) : undefined;
  const targetReply = dishRoute?.[5] ? Number(dishRoute[5]) : undefined;
  const fromThread = !!dishRoute?.[4]?.startsWith('/hilo');
  const threadLogin = fromThread && route.endsWith('/entrar');
  const reviewing = editor !== undefined && !!profile && !config.loading && !config.error;
  const directory = route === '/restaurantes';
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
  const managingIncidents = route === '/administracion/incidencias';
  const managingLab = route === '/administracion/permisos-laboratorio';
  const adminHome = route === '/administracion';
  const managing = managingPeople || managingIncidents || !!catalogSection || managingLab || adminHome;
  const labAdmin = profile?.lab_nivel === 1;
  const pringue = route === '/pringue';
  const publicRoute = route.match(/^\/perfiles\/([\w-]+)(?:\?(.*))?$/);
  const publicProfileId = publicRoute?.[1];
  const dishOrigin = new URLSearchParams(publicRoute?.[2]).get('plato');
  const showLikes = route === '/mi-perfil/me-gusta';
  const titleGuide = route.match(/^\/titulos(?:\?(.*))?$/);
  const titlesPage = route === '/mi-perfil/titulos';
  const [signatureRevision, setSignatureRevision] = useState(0);
  const titleNotice = inboxCount.data?.perfil_id === profile?.id ? inboxCount.data?.titulo_nuevo : undefined;
  function refreshSignature() { setSignatureRevision(n=>n+1); refreshInbox(); }
  const personal = route === '/mi-perfil' || showLikes;
  const pushNotice = /^\/notificaciones\/([1-9]\d*)$/.exec(route)?.[1];
  const inbox = route === '/notificaciones' || !!pushNotice;
  const labRoute = route === '/bacon-lab' || route.startsWith('/bacon-lab/');
  const accountPage = managing || personal || titlesPage || inbox;
  const showLogin = !profile && (manualLogin || addingDish || editingMenu || editor !== undefined || accountPage || threadLogin);
  function returnToThread() { go(route.replace(/\/entrar$/, '')); }
  function cancelLogin() {
    setManualLogin(false);
    if (threadLogin) returnToThread();
    else if (editor !== undefined) go(`/platos/${dishId}`);
    else if (addingDish || editingMenu || accountPage) go(catalogUrl(catalogPath(restaurantId), filters));
  }
  const showCatalog = !directory && !config.loading && !config.error && !showLogin && !addingDish && !editingMenu && !dishId && !accountPage && !titleGuide && !publicProfileId && !pringue && !labRoute;
  const showDish = !!dishId && editor === undefined && !showLogin;
  useEffect(() => {
    if (menuNotice && route !== restaurantPath(menuNotice.restaurant)) setMenuNotice(null);
  }, [route, menuNotice]);
  function finishMenu(id: string, text: string) {
    refreshInbox();
    go(catalogUrl(restaurantPath(id), { ...filters, query: '' }));
    setMenuNotice({ restaurant: id, text });
  }
  useEffect(() => {
    if (!config.data || pringueActivo) return;
    if (pringue) window.location.replace(profile ? '#/mi-perfil/titulos' : '#/');
    if (managingIncidents) window.location.replace(profile?.administrador ? '#/administracion' : '#/');
  }, [config.data, pringueActivo, pringue, managingIncidents, profile]);

  const page = <>
    <a className="skip-link" href="#main" onClick={event => { event.preventDefault(); heading.current?.focus(); }}>Saltar al contenido</a>
    {!reviewing && <SiteHeader key={route} route={route} profile={profile} unread={unread} login={showLogin}
      onLogin={() => setManualLogin(true)} onLogout={logout} onRefresh={refreshInbox} onNavigate={() => setManualLogin(false)}/>}
    <main id="main" className={reviewing ? 'review-main' : showCatalog ? 'catalog-main' : showDish ? 'dish-main' : undefined} tabIndex={-1} ref={heading} onClick={followDishLink}>
      {profile && titleNotice && !reviewing && !showLogin && <AvisoTitulo key={profile.id+':'+titleNotice.id}
        perfil={profile.id} titulo={titleNotice} onChange={refreshSignature}/>}
      {accountError && <ErrorBox message={accountError}/>}
      {config.loading ? <p className="loading" role="status">Preparando la mesa…</p> : config.error ? <><PageHeading>Plan Bacon</PageHeading><ErrorBox message={config.error} retry={config.retry}/></> : config.data && (showLogin ?
        <Login profiles={config.data.perfiles} onSuccess={() => { setManualLogin(false); if (threadLogin) returnToThread(); config.retry(); }} onCancel={cancelLogin}/> :
        (pringue || managingIncidents) && !pringueActivo ? null :
        pringue ? <Pringue perfil={profile?.id} entrar={() => setManualLogin(true)}/> :
        labRoute ? (profile?.lab_nivel && route === '/bacon-lab'
          ? <BaconLab key={profile.id + ':' + profile.lab_nivel} member={profile} onPermissionsChanged={config.retry}/>
          : <><a className="back-link" href="#/">Volver a los platos</a><PageHeading className="sr-only">Página no disponible</PageHeading><ErrorBox message="No encontramos esta página."/></>) :
        directory ? <RestaurantDirectory restaurants={restaurants} back={lastCatalog.current}/> :
        publicProfileId ? <PublicProfilePage key={`${publicProfileId}:${profile?.id ?? 'visitante'}:${signatureRevision}`} id={publicProfileId} viewer={profile}
          dishOrigin={dishOrigin && /^[\w-]+$/.test(dishOrigin) ? dishOrigin : null} onLogin={() => setManualLogin(true)}/> :
        pushNotice && profile ? <PushDestination owner={profile.id} id={pushNotice} refresh={refreshInbox}/> :
        inbox && profile ? <Notifications key={profile.id} ownerId={profile.id} revision={inboxRevision} refresh={refreshInbox}/> :
        titleGuide ? <GuiaTitulos params={new URLSearchParams(titleGuide[1])}/> :
        titlesPage && profile ? <TitulosPrivados key={profile.id+':'+signatureRevision} perfil={profile.id} onChange={refreshInbox}/> :
        personal && profile ? <MyProfile key={`${profile.id}:${showLikes}`} openLikes={showLikes} member={profile} saved={pinSaved} onSaved={() => { setPinSaved(true); config.retry(); }}
          onPhotoSaved={url => config.updateData(data => data.sesion?.id === profile.id
            ? { ...data, sesion: { ...data.sesion, avatar_url: url } } : data)}/> :
        adminHome && profile && (profile.administrador || labAdmin) ? <AdminHome member={profile} onPringueChange={activo => config.updateData(data => ({ ...data, pringue_activo: activo }))}/> :
        managingLab && profile && labAdmin ? <BaconLab key={'permisos:' + profile.id} member={profile} managePermissions onPermissionsChanged={config.retry}/> :
        managing && (!profile?.administrador || managingLab) ? <><a className="back-link" href="#/">Volver a los platos</a><PageHeading className="sr-only">Página no disponible</PageHeading><ErrorBox message={managingLab ? 'No encontramos esta página.' : 'Solo la persona administradora puede gestionar el grupo.'}/></> :
        managingIncidents ? <IncidenciasPringue/> :
        managingPeople && profile ? <People member={profile} onChanged={refreshAdministration} onSelfReset={() => { config.retry(); go('/'); }}/> :
        catalogSection ? <AdminCatalog key={catalogSection} section={catalogSection} onChanged={refreshAdministration}/> :
        dishId ? <DishDetail key={`${route}:${profile?.id ?? 'publico'}:${signatureRevision}`} id={dishId} editor={editor} targetOpinion={targetOpinion} targetReply={targetReply} fromThread={fromThread} fromIncidents={fromIncidents} catalogOrigin={entry().origin?.catalog} profile={profile} notice={notice} onDeleted={() => { setNotice(''); refreshInbox(); }} onSaved={() => {setNotice(editor === 'new' ? 'Valoración publicada.' : 'Cambios guardados.');refreshInbox();}}/> :
        restaurantId && otherRestaurant.loading ? <p className="loading" role="status">Cargando restaurante…</p> :
        restaurantId && !restaurant ? <><a className="back-link" href="#/">Volver a los platos</a><PageHeading>Restaurante no disponible</PageHeading><ErrorBox message={otherRestaurant.error || 'No encontramos este restaurante.'}/></> :
        restaurant && (restaurant.archivado || restaurantRoute?.[2] === '/historial') ? <RestaurantHistory restaurant={restaurant}/> :
        (addingDish || editingMenu) && !restaurants.length ? <section className="narrow"><a className="back-link" href="#/">Volver a los platos</a><PageHeading>No hay restaurantes activos</PageHeading>{profile?.administrador && <a className="primary" href="#/administracion/restaurantes">Gestionar restaurantes</a>}</section> :
        editingMenu && restaurant && profile ? <DailyMenu key={`${restaurant.id}:${profile.id}`} restaurant={restaurant} profile={profile}
          onCancel={() => go(catalogUrl(restaurantPath(restaurant.id), filters))}
          onSaved={() => finishMenu(restaurant.id, 'Menú publicado. Los platos ya aparecen en el menú de hoy.')}
          onWithdrawn={() => finishMenu(restaurant.id, 'Menú de hoy retirado.')}/> :
        editingMenu ? <section className="narrow"><a className="back-link" href="#/"><Icon name="back"/>Volver a los platos</a>
          <PageHeading>Añadir menú de hoy</PageHeading><div className="menu-restaurant-picker"><label htmlFor="menu-restaurant">¿De qué restaurante es el menú?</label>
          <select id="menu-restaurant" value="" onChange={e => go(`${restaurantPath(e.target.value)}/menu`)}><option value="" disabled>Elige un restaurante</option>
          {restaurants.map(r => <option key={r.id} value={r.id}>{r.nombre}</option>)}</select></div></section> :
        addingDish ? <NewDish key={restaurantId} back={catalogUrl(catalogPath(restaurantId), filters)} restaurants={restaurants} initialRestaurant={restaurantId} profile={profile!} initialName={query} onCreated={() => setNotice('Plato añadido. Ya puedes valorar tu ración.')}/> :
        <Catalog key={signatureRevision} restaurants={restaurants} restaurantId={restaurantId} query={query} setQuery={query => updateFilters({ query })} sort={sort} setSort={sort => updateFilters({ sort })}
          onlyMenu={onlyMenu} setOnlyMenu={onlyMenu => updateFilters({ onlyMenu })} menuNotice={menuNotice?.restaurant === restaurantId ? menuNotice.text : undefined}/>
      )}
    </main>
  </>;
  return <PringueActivo.Provider value={pringueActivo}>{reviewing ? page : <div className="macarra">
    <div className="page-body">{page}</div>
    <footer><span>Buen criterio. Mejor compañía.</span>{pringueActivo && !pringue && <a className="text-button" href="#/pringue">Cómo funciona el pringue</a>}<span>Plan Bacon · Nuestra mesa</span></footer>
  </div>}</PringueActivo.Provider>;
}

function AdminHome({ member, onPringueChange }: { member: Member; onPringueChange: (activo: boolean) => void }) {
  const activo = usePringueActivo();
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  async function cambiarPringue() {
    setSaving(true);
    setError('');
    try {
      const result = await api<{pringue_activo:boolean}>('/api/admin/ajustes/pringue',{
        method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify({activo:!activo}),
      });
      onPringueChange(result.pringue_activo);
    } catch (e) { setError(message(e)); }
    finally { setSaving(false); }
  }
  return <section className="narrow account-page admin-home"><a className="back-link" href="#/mi-perfil"><Icon name="back"/>Mi perfil</a>
    <PageHeading>Administrar la mesa</PageHeading>
    <nav className="admin-home-links" aria-label="Secciones de administración">
      {member.administrador && <>
        <a className="secondary" href="#/administracion/personas">Personas <Icon name="arrow"/></a>
        <a className="secondary" href="#/administracion/platos">Platos <Icon name="arrow"/></a>
        <a className="secondary" href="#/administracion/restaurantes">Restaurantes <Icon name="arrow"/></a>
        {activo && <a className="secondary" href="#/administracion/incidencias">Incidencias de pringue <Icon name="arrow"/></a>}
      </>}
      {member.lab_nivel === 1 && <a className="secondary" href="#/administracion/permisos-laboratorio">Permisos de Bacon Lab <Icon name="arrow"/></a>}
    </nav>
    {member.administrador && <section aria-labelledby="gestion-pringue">
      <h2 id="gestion-pringue">Pringue</h2>
      <p className="hint" id="ayuda-pringue">Muestra los puntos, los niveles y los marcos en la web. Los puntos se siguen calculando cuando está desactivado.</p>
      <button className="secondary" type="button" role="switch" aria-label="Mostrar Pringue"
        aria-describedby="ayuda-pringue" aria-checked={activo} disabled={saving} onClick={cambiarPringue}>
        {saving ? 'Guardando…' : activo ? 'Pringue activado' : 'Pringue desactivado'}
      </button>
      {error && <p role="alert" className="field-error">{error}</p>}
    </section>}</section>;
}

function RestaurantHistory({ restaurant }: { restaurant: Restaurant }) {
  const history = useLoad<{ platos: Dish[] }>(catalogApi(restaurant.id) + '?historial=1');
  return <section className="narrow restaurant-history"><a className="back-link" href="#/"><Icon name="back"/>Volver a los platos</a>
    <PageHeading tabTitle={`Historial · ${restaurant.nombre}`}>{restaurant.nombre}</PageHeading><h2>{restaurant.archivado ? 'Restaurante archivado' : 'Historial de platos'}</h2>
    {history.loading ? <p role="status">Cargando platos…</p> : history.error ? <ErrorBox message={history.error} retry={history.retry}/> :
      history.data?.platos.length ? <ul className="people-list">{history.data.platos.map(dish =>
        <li key={dish.id}><a href={`#/platos/${dish.id}`}>{dish.nombre}</a><small>{dish.total} {dish.total === 1 ? 'valoración' : 'valoraciones'}</small></li>)}</ul> :
      <p>Este restaurante todavía no tiene platos.</p>}</section>;
}

export function NewDish({ restaurants, initialRestaurant, profile, initialName, onCreated, back }: {
  back?: string;
  restaurants: Restaurant[]; initialRestaurant: string; profile: Profile; initialName: string; onCreated: () => void;
}) {
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const [restaurantId, setRestaurantId] = useState(initialRestaurant);
  const catalog = useLoad<{ platos: Dish[] }>(restaurantId ? catalogApi(restaurantId) : null);
  const [name, setName] = useState(initialName);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState<{ id: string; nombre: string } | null>(null);
  const normalized = normalizeName(name);
  const length = charLength(cleanName(name));
  const tooLong = length > 80;
  const matches = normalized ? filterAndSort(catalog.data?.platos ?? [], name, 'name') : [];
  const exact = conflict ?? matches.find(d => hasExactDishName(d, normalized));
  async function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    if (pending.current || busy || exact) return;
    if (!cleanName(name) || charLength(cleanName(name)) > 80) { setError('Escribe un nombre de entre 1 y 80 caracteres.'); return; }
    if (!restaurantId) { setError('Elige el restaurante donde lo comiste.'); return; }
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    try {
      const { plato } = await api<{ plato: Dish }>(catalogApi(restaurantId), { signal: controller.signal, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nombre: name, perfil_id: profile.id }) });
      if (controller.signal.aborted) return;
      onCreated(); go(`/platos/${plato.id}/valorar`);
    } catch (e) {
      if (controller.signal.aborted) return;
      if (e instanceof ApiError && e.status === 409 && e.data.plato) setConflict(e.data.plato);
      else setError(message(e));
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return <section className="narrow new-dish"><a className="back-link" href={`#${back ?? catalogPath(initialRestaurant)}`}><Icon name="back"/>Volver a los platos</a><PageHeading>Añadir plato</PageHeading><p className="intro">Usa el nombre de la carta. En el siguiente paso podrás añadir la foto y tu valoración.</p>
    <form onSubmit={submit}><label htmlFor="dish-name">Nombre del plato</label><input id="dish-name" autoFocus aria-invalid={tooLong} aria-describedby={tooLong ? 'dish-limit' : 'dish-count'} value={name} disabled={busy} onChange={e => { setName(e.target.value); setConflict(null); setError(''); }} placeholder="Por ejemplo, Croquetas de jamón" required/><div className="field-bottom"><span>Lo añade {profile.nombre_visible}</span><span id="dish-count">{length}/80</span></div>
      {tooLong && <p className="field-error" id="dish-limit" role="alert">Acorta el nombre en {length - 80} {length === 81 ? 'carácter' : 'caracteres'}.</p>}
      <label htmlFor="dish-restaurant">¿Dónde lo comiste?</label>
      <select id="dish-restaurant" required value={restaurantId} disabled={busy} onChange={e => { setRestaurantId(e.target.value); setConflict(null); setError(''); }}>
        <option value="" disabled>Elige un restaurante</option>{restaurants.map(r => <option key={r.id} value={r.id}>{restaurantName(r.nombre)}</option>)}
      </select>
      {catalog.loading && <p className="hint" role="status">Comprobando la carta…</p>}
      {exact ? <div className="suggestion exact" role="status">
        <strong>Este plato ya está en nuestra mesa</strong><p>{exact.nombre}</p>
        <div><a className="primary" href={`#/platos/${exact.id}/valorar`}>Valorar plato <Icon name="pencil"/></a>
          <a className="secondary" href={`#/platos/${exact.id}`}>Abrir plato <Icon name="arrow"/></a></div></div> : matches.length > 0 && <div className="suggestion"><span className="eyebrow">¿Te refieres a uno de estos platos?</span>{matches.slice(0, 5).map(d => <a key={d.id} href={`#/platos/${d.id}`}>{d.nombre}<Icon name="arrow"/></a>)}<p className="hint">Si es otro plato, puedes crearlo igualmente.</p></div>}
      {catalog.error && <ErrorBox message="No se pudieron cargar las sugerencias. Al guardar comprobaremos si el plato ya existe." retry={catalog.retry}/>}
      {error && <ErrorBox message={error}/>}
      <button className="primary wide" disabled={busy || !restaurantId || !normalized || tooLong || !!exact}>{busy ? 'Creando plato…' : 'Crear plato y valorar'}<Icon name="arrow"/></button>
    </form>
  </section>;
}

export function DishDetail({ id, profile, notice, onSaved, onDeleted, editor, catalogOrigin, targetOpinion, targetReply, fromIncidents, fromThread }: { targetOpinion?: number; targetReply?: number; fromIncidents?: boolean; fromThread?: boolean; catalogOrigin?: string | null; id: string; profile: (Profile & { administrador?: boolean }) | null; notice: string; onSaved: () => void; onDeleted?: () => void; editor?: 'new' | number }) {
  const [reviews, setReviews] = useState({ revision: 0, deleted: false });
  // Refresh in place so sorting, expanded threads and unsent replies on other reviews survive.
  const detail = useLoad<Detail>(`/api/platos/${id}`, String(reviews.revision));
  const result = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (reviews.deleted) result.current?.focus();
  }, [reviews]);
  function refreshReviews(deleted: boolean) {
    setReviews(previous => ({ revision: previous.revision + 1, deleted }));
    if (deleted) onDeleted?.();
  }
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
  const detailReady = !!detail.data;
  useEffect(() => {
    if (!targetOpinion || !detailReady) return;
    const review = document.getElementById(`opinion-${targetOpinion}`);
    review?.focus({ preventScroll: true });
    review?.scrollIntoView?.({ block: fromThread ? 'start' : 'center' });
  }, [targetOpinion, detailReady, fromThread]);
  if (detail.loading) return <p className="loading" role="status">Preparando el plato…</p>;
  if (detail.error || !detail.data) return <><a className="back-link" href={targetReply ? '#/notificaciones' : `#${catalogOrigin ?? '/'}`}>{targetReply ? 'Volver a notificaciones' : 'Volver a los platos'}</a><PageHeading>Plato no disponible</PageHeading><ErrorBox message={detail.error} retry={detail.retry}/></>;
  const { plato, opiniones, restaurante } = detail.data;
  const archived = !!(plato.archivado || plato.restaurante_archivado);
  if (editor !== undefined && profile) {
    if (archived) return <><a className="back-link" href={`#/platos/${id}`}>Volver al plato</a><PageHeading>{plato.nombre}</PageHeading><p>Este plato está archivado. Puedes consultar sus valoraciones.</p></>;
    const previous = editor === 'new' ? undefined : opiniones.find(o => o.id === editor && o.perfil_id === profileId);
    if (editor !== 'new' && !previous) return <><a className="back-link" href={`#/platos/${id}`}>Volver al plato</a><PageHeading>Editar valoración</PageHeading><ErrorBox message="No encontramos esa valoración para este perfil."/></>;
    return <ReviewForm dish={plato} restaurant={restaurante.nombre} profile={profile} previous={previous} onCancel={() => go(`/platos/${id}`)} onSaved={() => { onSaved(); go(`/platos/${id}`); }}/>
  }
  const newDraft = drafts.find(d => d.opinionId === null);
  const openReview = (opinionId?: number) => go(`/platos/${id}/${opinionId ? `opiniones/${opinionId}/editar` : 'valorar'}`);
  const draftCard = (draft: DraftListing) => <DraftCard key={draft.requestId} draft={draft} onResume={() => openReview(draft.opinionId ?? undefined)} onDiscarded={() => setDraftRevision(n => n + 1)}/>;
  return <div className="dish-detail">
    {targetOpinion && fromIncidents && profile?.administrador ? <a className="back-link" href="#/administracion/incidencias"><Icon name="back"/>Volver a las incidencias</a> :
      targetReply || (targetOpinion && !fromThread && profile) ? <a className="back-link" href="#/notificaciones"><Icon name="back"/>Volver a notificaciones</a> :
      <a className="back-link" href={`#${catalogOrigin ?? restaurantPath(plato.restaurante_id)}`}><Icon name="back"/>Volver a los platos</a>}
    <section className="detail-heading">
      <div className="detail-description">
        <span className="detail-restaurant">{restaurantName(restaurante.nombre)}</span>
        <PageHeading tabTitle={targetOpinion ? `Conversación · ${plato.nombre}` : plato.nombre}>{plato.nombre}</PageHeading>
      </div>
      <div className="detail-summary">
        <div className="detail-meta">
          {plato.media === null ? <span className="unrated">Sin valorar</span> : <details className="average-help">
            <summary>
              <span className="rating-number"><span className="sr-only">Nota media </span>{score(plato.media)}<small>/100</small></span>
              <span>{plato.total} {plato.total === 1 ? 'valoración' : 'valoraciones'}</span>
              <Icon name="info" size={16}/><span className="sr-only">Cómo se calcula la media</span>
            </summary>
            <p>Cada valoración cuenta una vez en la nota media, aunque repitas plato. Los votos y las respuestas no cambian la nota.</p>
          </details>}
        </div>
        {!archived && !newDraft && <button className="primary" onClick={() => openReview()}><Icon name="plus" size={17}/>Valorar plato</button>}
      </div>
    </section>
    {reviews.deleted ? <p className="notice" role="status" tabIndex={-1} ref={result} key={reviews.revision}><Icon name="check"/>Valoración borrada.</p> :
      notice && <p className="notice" role="status"><Icon name="check"/>{notice}</p>}
    {targetOpinion && !reviews.deleted && !opiniones.some(review => review.id === targetOpinion) &&
      <p className="notice" role="status">La valoración de este enlace ya no está disponible.</p>}
    {draftError && <ErrorBox message={draftError} retry={() => setDraftRevision(n => n + 1)}/>}
    {archived ? <p className="notice">Archivado · <a href={`#${restaurantPath(restaurante.id)}/historial`}>Ver historial del restaurante</a></p> :
      newDraft ? draftCard(newDraft) : null}
    {!opiniones.length ? <Empty title="Todavía no hay valoraciones">{archived ? 'El plato está archivado.' : 'Cuéntale a la mesa qué tal estaba.'}</Empty> :
      <DishReviews dish={plato} reviews={opiniones} profile={profile} archived={archived}
        targetOpinion={targetOpinion} targetReply={targetReply} fromThread={fromThread}
        onRefresh={refreshReviews} onEdit={openReview} draftFor={reviewId => drafts.filter(d => d.opinionId === reviewId).map(draftCard)}
        onAuthorLevel={(author, level) => detail.updateData(data => ({ ...data, opiniones: data.opiniones.map(review =>
          review.perfil_id === author ? { ...review, nivel_pringue: level } : review) }))}/>}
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
    <h2>{draft.opinionId ? 'Tienes una edición a medias' : 'Tienes una valoración a medias'}</h2>
    <p>{draft.rating === null ? 'Sin nota todavía' : `Tu nota: ${draft.rating}`} · {draft.photo ? 'Foto guardada' : draft.opinionId ? 'Conserva la foto publicada' : 'Falta la foto'}</p>
    <p className="hint">{draft.persisted ? 'Guardado en este dispositivo. Solo se publica cuando tú lo confirmas.' : 'El guardado local ha fallado. Continúa el borrador antes de cerrar esta página.'}</p>
    <div className="draft-actions">
      <button className="primary" onClick={onResume} disabled={busy}>{draft.opinionId ? 'Continuar mi edición' : 'Continuar mi valoración'}<Icon name="arrow"/></button>
      {!confirming && <button className="text-button draft-discard" onClick={() => setConfirming(true)}>Descartar borrador</button>}
    </div>
    {confirming && <div className="draft-confirm">
      <p>¿Descartar la nota, la foto y el comentario del borrador?{draft.opinionId && ' La valoración publicada se conserva.'}</p>
      <div className="draft-actions">
        <button className="secondary" autoFocus onClick={() => setConfirming(false)} disabled={busy}>Conservar</button>
        <button className="text-button" onClick={discard} disabled={busy}>{busy ? 'Descartando…' : 'Sí, descartar'}</button>
      </div>
    </div>}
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
  const [modified, setModified] = useState(false);
  const change: typeof local.change = patch => {
    setModified(true);
    local.change(patch);
  };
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
    change({ photo: next.slice(0, next.size, next.type), photoId: crypto.randomUUID(), photoName: next.name, photoLastModified: next.lastModified });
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
    if (!submitted) {
      const firstMissing = rating === null ? '#rating' : needsPhoto || invalidFile ? '#gallery' : !trimmedComment ? '#comment' : null;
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
      if (!opinion?.id) throw new ApiError('Falta la confirmación del envío. Reinténtalo desde aquí.');
      setSubmitted(true);
      await finish();
    } catch (e) {
      if (request.current?.signal.aborted) setError('No hemos recibido la confirmación. Reintenta el envío de esta misma valoración.');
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
  const restored = local.restored && !modified && !busy && !submitted;
  let statusText = restored && status === 'saved' ? '' : draftStatusText[status];
  if (submitted) statusText = previous ? 'Cambios guardados.' : 'Valoración publicada.';
  else if (saveStep === 'preparing') statusText = 'Preparando tu valoración…';
  else if (saveStep === 'sending') statusText = photo ? 'Enviando la foto y esperando confirmación…' : 'Esperando confirmación…';
  let saveLabel = previous ? 'Guardar cambios' : 'Publicar valoración';
  if (error) saveLabel = previous ? 'Reintentar edición' : 'Reintentar publicación';
  if (saveStep === 'cleanup') saveLabel = 'Retirando borrador…';
  else if (busy) saveLabel = previous ? 'Guardando cambios…' : 'Publicando valoración…';
  else if (submitted) saveLabel = 'Retirar copia del borrador';
  return <section className="review-page">
    <header className="review-nav"><button className="text-button" onClick={leave} disabled={busy || leaving || status === 'loading'}><Icon name="back"/>{leaving ? 'Guardando borrador…' : 'Volver al plato'}</button><span className="review-profile"><Avatar person={profile}/>{profile.nombre_visible}</span></header>
    <div className="review-page-heading"><span className="eyebrow">{restaurant ? `${restaurantName(restaurant)} · ` : ''}{previous ? 'Editar valoración' : 'Valorar plato'}</span><PageHeading tabTitle={`${previous ? 'Editar valoración' : 'Valorar plato'} · ${dish.nombre}`}>{dish.nombre}</PageHeading></div>
    {status === 'loading' ? <p className="loading" role="status">Buscando tu borrador…</p> : local.loadError ? <div className="review-storage-error"><ErrorBox message="No podemos acceder al borrador de este dispositivo. No hemos sustituido nada." retry={local.retryLoad}/><button className="text-button" onClick={local.continueWithoutStorage}>Continuar sin recuperar el borrador</button></div> : <form ref={formRef} className="review-form dedicated-review" onSubmit={submit} noValidate>
      {restored && <p className="draft-restored" role="status"><Icon name="check"/>Borrador recuperado en este dispositivo.</p>}
      <fieldset disabled={locked} className="review-fields"><legend className="sr-only">Valoración de {dish.nombre}</legend>
        <RatingSlider dishName={dish.nombre} dedicated value={rating} onChange={value => change({ rating: value })} invalid={invalidAttempt !== null && rating === null} disabled={locked}/>
        <section className="review-photo-section" role="group" aria-labelledby="photo-title">
          <p id="photo-title" className="review-field-title">Foto de tu ración <sup className="review-required" aria-hidden="true">*</sup><span className="sr-only"> (obligatoria)</span></p>
          {image && <div className="photo-preview">
            <img src={image} alt="Foto de tu ración"/>
            {photo ? <button type="button" className="text-button" onClick={() => {
              setInvalidFile(false);
              change({ photo: null, photoId: null, photoName: '', photoLastModified: 0 });
            }}>{previous ? 'Usar la foto publicada' : 'Quitar foto'}</button> : <span>Conservamos tu foto actual</span>}
          </div>}
          <div className="photo-actions">
            <label className="secondary file-button" htmlFor="camera"><Icon name="camera"/>Hacer foto<input id="camera" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" aria-invalid={!!photoError} aria-describedby={photoError ? 'photo-error' : undefined} onChange={e => { selectFile(e.target.files?.[0]); e.target.value = ''; }}/></label>
            <label className="secondary file-button" htmlFor="gallery"><Icon name="image"/>Galería<input id="gallery" type="file" accept="image/jpeg,image/png,image/webp" aria-invalid={!!photoError} aria-describedby={photoError ? 'photo-error' : undefined} onChange={e => { selectFile(e.target.files?.[0]); e.target.value = ''; }}/></label>
          </div>
          {photoError && <p id="photo-error" className="field-error" role="alert">{photoError}</p>}
          {invalidFile && image && <button type="button" className="text-button" onClick={() => setInvalidFile(false)}>Continuar con la foto que se ve arriba</button>}
        </section>
        <section className="review-comment-section">
          <label className="review-field-title" htmlFor="comment">Comentario<sup className="review-required" aria-hidden="true">*</sup></label>
          <textarea id="comment" rows={2} maxLength={500} required value={comment} placeholder="¿Qué destacarías del plato?" onChange={e => change({ comment: e.target.value })}
            aria-invalid={missingComment} aria-describedby={missingComment ? 'comment-error' : showCount ? 'comment-count' : undefined}/>
          {missingComment && <p id="comment-error" className="field-error" role="alert">Escribe un comentario.</p>}
          {showCount && <div id="comment-count" className="review-comment-count">{commentLength} / 500</div>}
        </section>
      </fieldset>
      {statusText && <div className="draft-status" role="status" data-error={status === 'error' && !submitted}>{statusText}</div>}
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
