import { createContext, useContext } from 'react';

export const PringueActivo = createContext(false);
export const usePringueActivo = () => useContext(PringueActivo);
