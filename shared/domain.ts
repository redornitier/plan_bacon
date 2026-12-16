export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function cleanName(value: string): string {
  return value.normalize('NFC').trim().replace(/\s+/gu, ' ');
}

/** Same function in search, uniqueness checks, maintenance and UI suggestions. */
export function normalizeName(value: string): string {
  return cleanName(value).toLocaleLowerCase('es').normalize('NFD')
    .replace(/([aeiou])[\u0300-\u036f]+/gu, '$1').normalize('NFC');
}
export const charLength = (value: string) => Array.from(value).length;
export const photoUrl = (key: string, thumb = false) => `/media/${key}/${thumb ? 'thumb' : 'full'}.jpg`;

export interface Profile { id: string; nombre_visible: string; avatar_url?: string | null }
export interface PublicProfile { titulos?: import('./titulos').TituloGanado[]; firma?: import('./titulos').TituloGanado|null; perfil: Profile & { foto_url?: string }; me_gusta: boolean; nivel_pringue?: import('./pringue').TituloPringue }
export interface ProfileLikes { perfil_id: string; personas: Pick<Profile, 'id' | 'nombre_visible'>[] }
export interface Restaurant { id: string; nombre: string; archivado?: number }
export interface RestaurantSummary extends Restaurant { total_platos: number; foto_clave: string | null }
export interface Member extends Profile { administrador: boolean; pin_antiguo: boolean; lab_nivel?: 1 | 2 | 3 }
export interface Config { pringue_activo: boolean; sesion: Member | null; restaurante: Restaurant | null; restaurantes: Restaurant[]; perfiles: Profile[] }
export interface Dish {
  id: string; nombre: string; nombre_normalizado: string; restaurante_id: string;
  archivado?: number; restaurante_archivado?: number;
  menu_fecha?: string | null;
  aliases?: string[];
  restaurante_nombre: string; ultima_publicacion: string | null; ultima_opinion_id: number | null;
  media: number | null; total: number; foto_clave: string | null;
}
export type FrontReview = Pick<Opinion, 'id' | 'plato_id' | 'nombre_visible' | 'foto_clave' | 'valoracion' | 'comentario'> & {
  plato_nombre: string; restaurante_nombre: string; titulo?: string;
};

export interface Opinion {
  id: number; plato_id: string; perfil_id: string; nombre_visible: string; avatar_url?: string | null;
  perfil_disponible?: boolean;
  firma?: import('./titulos').TituloGanado|null;
  nivel_pringue?: import('./pringue').TituloPringue;
  interaccion?: import('./reviewThread').ReviewInteraction;
  foto_clave: string; valoracion: number; comentario: string | null;
  creada_en: string; actualizada_en: string;
}
export interface Detail { restaurante: Restaurant; plato: Dish; opiniones: Opinion[] }

const collator = new Intl.Collator('es', { sensitivity: 'base' });
function searchNames(dish: Dish): string[] {
  return [dish.nombre_normalizado, ...(dish.aliases ?? []).map(normalizeName)];
}

export function hasExactDishName(dish: Dish, normalized: string): boolean {
  return searchNames(dish).includes(normalized);
}

export function filterAndSort(dishes: Dish[], query: string, sort: string): Dish[] {
  const normalized = normalizeName(query);
  const words = normalized.match(/[\p{L}\p{N}]+/gu) ?? [normalized];
  const exact = new Set<string>();
  const matches = dishes.filter(dish => {
    if (!normalized) return true;
    const names = searchNames(dish);
    if (names.includes(normalized)) {
      exact.add(dish.id);
      return true;
    }
    return names.some(name => words.every(word => name.includes(word)));
  });
  return matches.sort((a, b) => {
    const byExactName = Number(exact.has(b.id)) - Number(exact.has(a.id));
    if (byExactName) return byExactName;
    if (sort === 'recent') {
      const byDate = (b.ultima_publicacion ?? '').localeCompare(a.ultima_publicacion ?? '');
      const byPublication = byDate || (b.ultima_opinion_id ?? 0) - (a.ultima_opinion_id ?? 0);
      if (byPublication) return byPublication;
    }
    if (sort === 'reviews' && a.total !== b.total) return b.total - a.total;
    if (sort === 'rating' || sort === 'reviews') {
      if (a.media === null && b.media !== null) return 1;
      if (a.media !== null && b.media === null) return -1;
      if (a.media !== null && b.media !== null && a.media !== b.media) return b.media - a.media;
    }
    return collator.compare(a.nombre, b.nombre) || a.id.localeCompare(b.id);
  });
}

/** Date defaults to newest publication; score ties keep that publication order. */
export function sortOpinions(opinions: Opinion[], sort: string): Opinion[] {
  return [...opinions].sort((a, b) => {
    if (sort === 'rating' && a.valoracion !== b.valoracion) return b.valoracion - a.valoracion;
    return b.creada_en.localeCompare(a.creada_en) || b.id - a.id;
  });
}
