const madridCalendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function serviceDate(now = new Date()): string {
  return madridCalendar.format(now);
}

export interface MenuDish { id: string; nombre: string; aliases: string[] }
export interface MenuLine { nombre: string; plato_id: string }
export interface DailyMenuSnapshot {
  fecha: string;
  revision: string | null;
  publicado?: boolean;
  catalogo: MenuDish[];
  platos: MenuLine[];
}
