/* Sprache: Deutsch (Schweiz) ist fertig, Französisch und Italienisch sind vorbereitet.
   Schlüssel ist der deutsche Text. Fehlt eine Übersetzung, erscheint Deutsch. */
import { createContext, useContext } from 'react';

export type Sprache = 'de' | 'fr' | 'it';
export const SPRACH_LABEL: Record<Sprache, string> = { de: 'Deutsch', fr: 'Français', it: 'Italiano' };

// Übersetzungen folgen; nur geprüfte Texte eintragen
const DICT: Record<Exclude<Sprache, 'de'>, Record<string, string>> = { fr: {}, it: {} };

export const SpracheContext = createContext<Sprache>('de');

export function useT() {
  const s = useContext(SpracheContext);
  return (text: string) => (s === 'de' ? text : (DICT[s][text] ?? text));
}

export function uebersetzt(s: Sprache): number {
  return s === 'de' ? 1 : Object.keys(DICT[s]).length;
}
