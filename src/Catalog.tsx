import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { charLength, filterAndSort, type Dish, type FrontReview, type Restaurant } from '../shared/domain';
import { catalogUrl, changeFilters, entry, openDish } from './catalogNavigation';
import { catalogPath, restaurantName, restaurantPath, useServiceDay } from './catalogDisplay';
import { CatalogScore, isOutstanding } from './CatalogScore';
import { useLoad } from './useLoad';
import { useDismiss } from './useDismiss';
import { PageHeading } from './PageHeading';
import { FoodPhoto } from './FoodPhoto';
import { FrontReviews } from './FrontReviews';
import { Icon } from './Icon';
import { Empty, ErrorBox } from './Feedback';

const catalogOrders = [
  { value: 'recent', label: 'Última valoración' },
  { value: 'rating', label: 'Mejor valorados' },
  { value: 'name', label: 'De la A a la Z' },
  { value: 'reviews', label: 'Más valoraciones' },
];

const layoutKey = 'plan-bacon:catalog-layout';
const wideQuery = '(min-width: 67rem)';
function watchToolbar(update: () => void) {
  const media = window.matchMedia?.(wideQuery);
  media?.addEventListener('change', update);
  return () => media?.removeEventListener('change', update);
}
const isWide = () => window.matchMedia?.(wideQuery).matches ?? false;

export function Catalog({ restaurants, restaurantId, query, setQuery, sort, setSort, onlyMenu, setOnlyMenu, menuNotice }: {
  restaurants: Restaurant[]; restaurantId: string; query: string; setQuery: (value: string) => void; sort: string; setSort: (value: string) => void;
  onlyMenu: boolean; setOnlyMenu: (value: boolean) => void; menuNotice?: string;
}) {
  const today = useServiceDay();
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
  const closeTools = useCallback(() => setOpenTools(null), []);
  useDismiss(openTools === 'add' ? addTools : openTools === 'filters' ? filterTools : null, closeTools);
  const title = useRef<HTMLDivElement>(null);
  const wide = useSyncExternalStore(watchToolbar, isWide);
  const [layout, setLayout] = useState<'grid' | 'list'>(() => {
    try { return window.sessionStorage.getItem(layoutKey) === 'list' ? 'list' : 'grid'; }
    catch { return 'grid'; }
  });
  const restoredList = useRef<string | null>(null);
  const listUrl = catalogUrl(catalogPath(restaurantId), { query, sort, onlyMenu });
  // Filtering or changing density while deep in the catalog must show the
  // first results. A history return restores the exact card instead.
  const previousList = useRef({ listUrl, layout });
  useLayoutEffect(() => {
    const changed = previousList.current.listUrl !== listUrl || previousList.current.layout !== layout;
    previousList.current = { listUrl, layout };
    const top = title.current?.getBoundingClientRect().top;
    if (changed && !entry().position && top !== undefined && top < 0 && window.scrollY > 0) {
      window.scrollTo(0, Math.max(0, window.scrollY + top - 8));
    }
  }, [listUrl, layout]);
  useLayoutEffect(() => {
    const position = entry().position;
    if (!position) { restoredList.current = null; return; }
    if (!list.data || restoredList.current === listUrl) return;
    restoredList.current = listUrl;
    const cards = Array.from(section.current?.querySelectorAll<HTMLAnchorElement>('a.catalog-card') ?? []);
    const storyLink = Array.from(section.current?.querySelectorAll<HTMLAnchorElement>('a[data-review-id]') ?? [])
      .find(link => link.dataset.reviewId === String(position.reviewId) && (!position.linkHash || link.hash === position.linkHash));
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
      emptyState = <Empty heading="h3" title="Menú de hoy pendiente" action={<a className="primary" href={menuLink}><Icon name="plus"/>Añadir menú de hoy</a>}>Añade los platos de hoy por su nombre o elígelos del catálogo.</Empty>;
    } else if (!scoped.length) {
      emptyState = <Empty heading="h3" title="Todavía no hay platos" action={<a className="primary" href={newDishLink}><Icon name="plus"/>Añadir el primer plato</a>}>Empieza con un plato que hayas probado.</Empty>;
    } else if (onlyMenu) {
      emptyState = <Empty heading="h3" title="Ese plato no aparece en el menú de hoy" action={<button className="secondary" onClick={() => setOnlyMenu(false)}>Buscar en todo el catálogo</button>}>Prueba con otro nombre o amplía la búsqueda.</Empty>;
    } else {
      emptyState = <Empty heading="h3" title={charLength(query) > 40 ? 'No hay platos con ese nombre' : `No hay platos que coincidan con «${query}»`} action={<a className="primary" href={newDishLink}><Icon name="plus"/>Añadir plato</a>}>Prueba con otro nombre.</Empty>;
    }
  }
  const reviews = list.data?.ultimas_opiniones;
  const filtered = Boolean(restaurantId || onlyMenu || sort !== 'recent');
  const filterPanel = openTools === 'filters' && !wide;
  useLayoutEffect(() => {
    if (!openTools) return;
    const group = openTools === 'add' ? addTools : filterTools;
    const panel = group.current?.querySelector<HTMLElement>('.catalog-popover');
    if (panel && panel.getBoundingClientRect().bottom > window.innerHeight - 12) {
      panel.scrollIntoView({ block: 'nearest' });
    }
  }, [openTools]);
  useEffect(() => {
    if (wide && openTools === 'filters') closeTools();
  }, [wide, openTools, closeTools]);
  function reset() {
    closeTools();
    changeFilters('/', { query: '', sort: 'recent', onlyMenu: false }, false);
    section.current?.querySelector<HTMLInputElement>('input[type=search]')?.focus({ preventScroll: true });
  }
  return <section ref={section} tabIndex={-1} className="catalog" aria-label="Catálogo de platos">
    <PageHeading className="sr-only" tabTitle={selectedRestaurant ? `Platos de ${restaurantName(selectedRestaurant.nombre)}` : undefined}>{selectedRestaurant ? restaurantName(selectedRestaurant.nombre) : 'Plan Bacon'}</PageHeading>
    {!restaurantId && !!reviews?.length && <FrontReviews reviews={reviews} hidden={!!query.trim() || onlyMenu}/>}
    <div className="catalog-title-row" id="explorar-platos" ref={title}>
      <div className="catalog-heading">
        <h2>{selectedRestaurant ? restaurantName(selectedRestaurant.nombre) : 'Platos'}</h2>
        {!list.loading && !list.error && <p className="catalog-count" role="status">
          {!selectedRestaurant && <span aria-hidden="true">({dishes.length})</span>}
          <span className={selectedRestaurant ? undefined : 'sr-only'}>{dishes.length} {dishes.length === 1 ? 'plato' : 'platos'}</span>
        </p>}
      </div>
      <div className="catalog-disclosure" ref={addTools}>
        <button type="button" className="primary catalog-add" aria-expanded={openTools === 'add'} aria-controls="catalog-add-options"
          onClick={() => setOpenTools(openTools === 'add' ? null : 'add')}>
          <Icon name="plus" size={19}/>Añadir<Icon name="down" size={16}/>
        </button>
        <div id="catalog-add-options" className="catalog-popover catalog-add-options" hidden={openTools !== 'add'}>
          <a href={newDishLink}><Icon name="meal"/>Añadir plato</a>
          <a href={menuLink}><Icon name="calendar"/><span>{editingToday ? 'Editar menú de hoy' : 'Añadir menú de hoy'}</span></a>
        </div>
      </div>
    </div>
    <div className="catalog-toolbar">
      <div className="catalog-search">
        <Icon name="search"/><label className="sr-only" htmlFor="search">Buscar por nombre de plato</label>
        <input id="search" type="search" placeholder="Buscar plato" value={query} enterKeyHint="search"
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              section.current?.querySelector<HTMLElement>('.catalog-card, .empty a, .empty button')?.focus();
            }
          }}
          onChange={e => setQuery(e.target.value)}/>
        {query && <button type="button" className="icon-button" aria-label="Borrar búsqueda" onClick={event => {
          setQuery('');
          event.currentTarget.parentElement?.querySelector('input')?.focus();
        }}><Icon name="close"/></button>}
      </div>
      <div className="catalog-disclosure catalog-filters" ref={filterTools}>
        {!wide && <button type="button" className="secondary catalog-filter-button" data-active={!!filterSummary}
          aria-describedby={filterSummary ? 'catalog-filter-summary' : undefined} aria-expanded={filterPanel} aria-controls="catalog-filter-options"
          onClick={() => setOpenTools(filterPanel ? null : 'filters')}>
          <Icon name="filters" size={18}/>Filtros
        </button>}
        <div id="catalog-filter-options" className={wide ? 'catalog-filter-options' : 'catalog-popover catalog-filter-options'} hidden={!wide && !filterPanel}>
          <div>
            <label className={wide ? 'sr-only' : undefined} htmlFor="restaurant-filter">Restaurante</label>
            <select id="restaurant-filter" value={restaurantId} onChange={e => changeFilters(catalogPath(e.target.value), { query, sort, onlyMenu }, false)}>
              <option value="">Todos los restaurantes</option>
              {restaurants.map(r => <option key={r.id} value={r.id}>{restaurantName(r.nombre)}</option>)}
            </select>
          </div>
          <div>
            <label className={wide ? 'sr-only' : undefined} htmlFor="catalog-sort">Ordenar por</label>
            <select id="catalog-sort" value={sort} onChange={e => setSort(e.target.value)}>
              {catalogOrders.map(order => <option key={order.value} value={order.value}>{order.label}</option>)}
            </select>
          </div>
          {!wide && <button type="button" className="primary" onClick={() => {
            closeTools();
            filterTools.current?.querySelector('button')?.focus();
          }}>Ver {dishes.length === 1 ? '1 plato' : dishes.length + ' platos'}</button>}
        </div>
      </div>
      <label className="catalog-menu-filter">
        <input type="checkbox" checked={onlyMenu} onChange={e => setOnlyMenu(e.target.checked)}/>Solo menú de hoy
      </label>
      <div className="catalog-views" role="group" aria-label="Vista de platos">
        {(['grid','list'] as const).map(mode => {
          const label = mode === 'list' ? 'Lista compacta' : 'Cuadrícula';
          return <button type="button" key={mode} title={label} aria-label={label} aria-pressed={layout === mode}
            className="icon-button" onClick={() => {
              setLayout(mode);
              try { window.sessionStorage.setItem(layoutKey, mode); } catch { /* Optional display preference. */ }
            }}><Icon name={mode === 'list' ? 'list' : 'cards'} size={19}/></button>;
        })}
      </div>
    </div>
    {filtered && <div className="catalog-filter-summary">
      <span>
        {filterSummary && <span id="catalog-filter-summary" className="sr-only">{filterSummary}</span>}
        {!wide && sort !== 'recent' && catalogOrders.find(order => order.value === sort)?.label}
      </span>
      <button className="text-button" type="button" onClick={reset}><Icon name="close" size={16}/>Limpiar filtros</button>
    </div>}
    {menuNotice && <p className="notice" role="status">{menuNotice}</p>}
    {list.loading ? <p className="loading" role="status">Buscando los platos de la mesa…</p>
      : list.error ? <ErrorBox message={list.error} retry={list.retry}/>
      : emptyState ?? <div className={'catalog-grid layout-' + layout}>{dishes.map((d, index) => {
        return <a className="catalog-card" href={`#/platos/${d.id}`} key={d.id} data-dish-id={d.id}
          onClick={event => openDish(event, d.id, index)}>
          <div className="catalog-photo">
            <FoodPhoto photo={d.foto_clave} name={d.nombre} eager={index < 2}/>
          </div>
          <div className="catalog-card-copy">
            <h3>{d.nombre}</h3>
            <p className="catalog-details"><span className="catalog-restaurant">{restaurantName(d.restaurante_nombre)}</span>
              <span>{d.media === null ? 'Sin valorar' : d.total === 1 ? '1 valoración' : d.total + ' valoraciones'}</span>
            </p>
            {isOutstanding(d.media) && <span className="catalog-badge"><Icon name="star" size={15}/>De lo mejor</span>}
            {d.menu_fecha === today && <span className="catalog-menu-badge"><Icon name="calendar" size={15}/>En el menú de hoy</span>}
          </div>
          {d.media !== null && <CatalogScore kind="average" value={d.media}/>}
        </a>;
      })}</div>}
  </section>;
}
