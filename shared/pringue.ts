export const primerosNiveles = [
  { numero: 1, minimo: 0, titulo: 'Delantal prestado' },
  { numero: 2, minimo: 2, titulo: 'Pinche del pan' },
  { numero: 3, minimo: 6, titulo: 'Pinche de barra' },
  { numero: 4, minimo: 10, titulo: 'Pinche de confianza' },
];
export type NivelPringue = typeof primerosNiveles[number];
export type TituloPringue = Pick<NivelPringue, 'numero' | 'titulo'>;
export interface Incidencia {
  id: number;
  version: number;
  detalle: string;
  motivo: string;
  tipo: 'nombre' | 'valoracion';
  revision: '' | 'solicitada' | 'confirmada';
}
export interface CuentaPringue {
  perfil_id: string;
  saldo: number;
  nivel: NivelPringue;
  siguiente: number | null;
  incidencias: Incidencia[];
}
