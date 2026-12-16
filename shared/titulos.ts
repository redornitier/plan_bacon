export interface TituloGanado {
  id: number;
  titulo: string;
  regla: string;
  lugar: string;
  clave: string;
  concedido_en: string;
}
export interface TituloPublico {
  clave: string;
  nombre: string;
  regla: string;
}
export interface ReglaTitulo extends TituloPublico {
  lugar: string;
  progreso: { unidad: string; actual: number; meta: number }[];
}
export type FirmaElegida = 'pringue' | 'nombre' | number;
export interface MisTitulos {
  pringue_activo?: boolean;
  perfil_id: string;
  firma: FirmaElegida;
  ganados: TituloGanado[];
  catalogo: ReglaTitulo[];
}

// Existing dish names are free text. Preserve them when they have no known article.
export function nombreTitulo(plantilla: string, lugar: string) {
  if (plantilla.includes('[restaurante]')) return plantilla.replace('[restaurante]', () => lugar.replace(/^Restaurante +/i, ''));
  if (!plantilla.includes('[plato]')) return plantilla;
  const nombre = lugar.trim();
  const base = nombre.charAt(0).toLocaleUpperCase('es') + nombre.slice(1);
  if (/^el /i.test(nombre)) return 'La Cátedra del ' + nombre.slice(3);
  if (/^(la|las|los) /i.test(nombre)) return 'La Cátedra de ' + nombre.charAt(0).toLowerCase() + nombre.slice(1);
  if (/^(cachopo|pulpo|arroz|cocido|bacalao|solomillo)\b/i.test(nombre)) return 'La Cátedra del ' + base;
  if (/^(tortilla|ensalada|merluza|paella)\b/i.test(nombre)) return 'La Cátedra de la ' + base;
  return 'La Cátedra de «' + nombre + '»';
}
