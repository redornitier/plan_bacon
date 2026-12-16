export const MAX_REPLY_LENGTH = 500;

export type ReviewVote = -1 | 0 | 1;
export interface ReviewVotes {
  positivos: number;
  negativos: number;
  mi_voto: ReviewVote;
}
export interface SavedReviewVote extends ReviewVotes {
  nivel_autor?: import('./pringue').TituloPringue;
}
export interface ReviewInteraction extends ReviewVotes {
  total_respuestas: number;
}
export interface ReviewReply {
  id: number;
  nombre_visible: string;
  texto: string;
  creada_en: string;
}
export interface ReviewThreadData {
  respuestas: ReviewReply[];
  total_respuestas: number;
}
export interface SavedReply {
  respuesta: ReviewReply;
  total_respuestas: number;
}
