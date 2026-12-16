interface NotificationItem {
  id: number;
  fecha: string;
  nueva: boolean;
  autor: string;
  imagen: string | null;
}

export type InboxItem =
  | (NotificationItem & { tipo: 'me_gusta' })
  | (NotificationItem & {
      tipo: 'respuesta'; plato_id: string; plato: string; restaurante: string; opinion_id: number; respuesta_id: number;
    })
  | (NotificationItem & {
      tipo: 'valoracion'; plato_id: string; plato: string; restaurante: string; total: number;
    });

export interface MutedDish { id: string; plato: string; restaurante: string }

export interface Inbox {
  perfil_id: string;
  nuevas: number;
  hasta: number;
  avisos: InboxItem[];
  silenciados: MutedDish[];
  siguiente: number | null;
}

export interface InboxCount { titulo_nuevo?: import('./titulos').TituloGanado; perfil_id: string; nuevas: number }

export interface PushPreferences { respuestas: boolean; valoraciones: boolean; gustos: boolean }
export interface PushStatus { clave: string; preferencias: PushPreferences | null }
