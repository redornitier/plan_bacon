import { useSyncExternalStore } from 'react';
import { serviceDate } from '../shared/menu';

const format = new Intl.NumberFormat('es', { maximumFractionDigits: 1 });
export const score = (value: number) => format.format(value);
export const restaurantPath = (id: string) => `/restaurantes/${encodeURIComponent(id)}`;
export const catalogApi = (id: string) => `/api${restaurantPath(id)}/platos`;
export const restaurantName = (name: string) => name.replace(/^Restaurante /i, '');
export function catalogPath(restaurantId: string) {
  return restaurantId ? restaurantPath(restaurantId) : '/';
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

export function useServiceDay() {
  return useSyncExternalStore(subscribeToCalendar, serviceDate);
}
