/* Treffer der Suche (Startseite «Suche», «Suche entsprechende Mitarbeiter») ersetzen die Liste in der linken Spalte (4.1) */
import { useSyncExternalStore } from 'react';
import type { ListEntry } from '@crm/shared';
import { api } from './api';

export interface Treffer {
  liste: 'kandidaten' | 'kunden';
  titel: string;
  eintraege: ListEntry[];
}

let wert: Treffer | null = null;
const hoerer = new Set<() => void>();

export function setTreffer(t: Treffer | null) {
  wert = t;
  hoerer.forEach((f) => f());
}
export const getTreffer = () => wert;
export function useTreffer() {
  return useSyncExternalStore(
    (f) => {
      hoerer.add(f);
      return () => hoerer.delete(f);
    },
    () => wert,
  );
}

/** Berufssuche (Symbol «Suche entsprechende Mitarbeiter»): Treffer in die linke Spalte */
export async function berufSuchen(beruf: string, fuer: 'kandidat' | 'kunde' = 'kandidat') {
  const eintraege = await api<ListEntry[]>('/suche', { method: 'POST', body: { fuer, kriterien: { art: 'beruf', beruf } } });
  setTreffer({ liste: fuer === 'kandidat' ? 'kandidaten' : 'kunden', titel: `Beruf «${beruf}» (${eintraege.length})`, eintraege });
  return eintraege.length;
}
