import type { MouseEvent } from 'react';

export interface CatalogFilters { query: string; sort: string; onlyMenu: boolean }
export interface CatalogPosition { dishId: string; index: number; top: number; reviewId?: number; linkHash?: string }
interface DishOrigin { catalog: string; dishId: string; distance: number }
interface NavigationState { position?: CatalogPosition; origin?: DishOrigin; photoReviewId?: number }

export const currentRoute = () => window.location.hash.slice(1) || '/';
export function subscribeRoute(update: () => void) {
  window.addEventListener('hashchange', update);
  window.addEventListener('popstate', update);
  window.addEventListener('plan-bacon-route', update);
  return () => {
    window.removeEventListener('hashchange', update);
    window.removeEventListener('popstate', update);
    window.removeEventListener('plan-bacon-route', update);
  };
}

export function readCatalog(route: string) {
  const match = /^(\/(?:restaurantes\/[\w-]+)?)(?:\?(.*))?$/.exec(route);
  if (!match) return null;
  const params = new URLSearchParams(match[2]);
  const sort = params.get('orden') ?? '';
  return { path: match[1], query: params.get('q') ?? '', sort: ['name', 'rating', 'reviews'].includes(sort) ? sort : 'recent', onlyMenu: params.get('menu') === 'hoy' };
}

export function catalogUrl(path: string, filters: CatalogFilters) {
  const params = new URLSearchParams();
  if (filters.query) params.set('q', filters.query);
  if (filters.sort !== 'recent') params.set('orden', filters.sort);
  if (filters.onlyMenu) params.set('menu', 'hoy');
  return params.size ? path + '?' + params.toString() : path;
}

export function entry(): NavigationState {
  return window.history.state?.planBacon ?? {};
}

function writeRoute(path: string, state: NavigationState, replace = false) {
  if (replace) window.history.replaceState({ ...window.history.state, planBacon: state }, '', '#' + path);
  else window.history.pushState({ planBacon: state }, '', '#' + path);
  window.dispatchEvent(new window.Event('plan-bacon-route'));
}

export function changeFilters(path: string, filters: CatalogFilters, replace = true) {
  const next = catalogUrl(path, filters);
  if (next !== currentRoute()) writeRoute(next, {}, replace && !entry().position);
}

function isDishStep(path: string, dishId: string) {
  const base = '/platos/' + dishId;
  if (path === base || path.startsWith(base + '/')) return true;
  const linked = /^\/(?:perfiles\/[\w-]+|titulos)\?(.*)$/.exec(path);
  return !!linked && new URLSearchParams(linked[1]).get('plato') === dishId;
}

export function go(path = '/') {
  if (path === currentRoute()) return;
  const origin = entry().origin;
  if (origin && path === origin.catalog) {
    window.history.go(-origin.distance);
  } else if (origin && isDishStep(path, origin.dishId)) {
    writeRoute(path, { origin: { ...origin, distance: origin.distance + 1 } });
  } else {
    writeRoute(path, {});
  }
}

function ordinaryClick(event: MouseEvent) {
  return !event.defaultPrevented && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}

export function openReviewPhoto(event: MouseEvent<HTMLAnchorElement>, reviewId: number) {
  if (!ordinaryClick(event)) return;
  event.preventDefault();
  if (entry().photoReviewId !== undefined) return;
  event.currentTarget.focus({ preventScroll: true });
  // Keep the dish mounted. Back removes only the viewer's history entry.
  writeRoute(currentRoute(), { ...entry(), photoReviewId: reviewId });
}

// Browsing a gallery is one visit to the viewer. Back always returns to the dish.
export function replaceReviewPhoto(reviewId: number) {
  const state = entry();
  if (state.photoReviewId !== undefined) writeRoute(currentRoute(), { ...state, photoReviewId: reviewId }, true);
}

export function openDish(event: MouseEvent<HTMLAnchorElement>, dishId: string, index: number, reviewId?: number) {
  if (!ordinaryClick(event)) return;
  event.preventDefault();
  const catalog = currentRoute();
  const link = event.currentTarget;
  const position = { dishId, index, reviewId, linkHash: link.hash, top: link.getBoundingClientRect().top };
  window.history.replaceState({ ...window.history.state, planBacon: { position } }, '');
  writeRoute(link.hash.slice(1), { origin: { catalog, dishId, distance: 1 } });
}

// Carry the list entry across a review or public profile, while keeping the links usable in other tabs.
export function followDishLink(event: MouseEvent<HTMLElement>) {
  const origin = entry().origin;
  if (!origin || !ordinaryClick(event)) return;
  const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#/"]');
  if (!link || link.target || link.hasAttribute('download')) return;
  const path = link.hash.slice(1);
  if (path !== origin.catalog && !isDishStep(path, origin.dishId)) return;
  event.preventDefault();
  go(path);
}
