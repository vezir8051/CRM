/* Startseite (Abschnitt 4): Reiter, Filter und Zeilen */
import { z } from 'zod';
import { AKTIVITAETS_ARTEN } from './api';

export const START_REITER = ['news', 'aktivitaeten', 'homepage', 'suche', 'vakanzen', 'bewerbungen', 'verleih', 'vermittlung', 'todo'] as const;
export type StartReiter = (typeof START_REITER)[number];

const tag = z.union([z.literal(''), z.iso.date()]).default('');

/** Aktivitäten: Umschalter Kandidaten/Kunden und Filter */
export const AktivitaetenFilter = z.object({
  typ: z.enum(['kandidaten', 'kunden']).default('kandidaten'),
  von: tag,
  bis: tag,
  art: z.union([z.literal(''), z.enum(AKTIVITAETS_ARTEN)]).default(''),
  visum: z.string().trim().max(10).default(''),
});
export type AktivitaetenFilter = z.infer<typeof AktivitaetenFilter>;

/** To Do: 2 Ansichten */
export const TODO_ANSICHTEN = ['meine', 'filiale'] as const;
export const TodoFilter = z.object({ ansicht: z.enum(TODO_ANSICHTEN).default('meine') });

export interface Bezug {
  id: string;
  name: string;
}

/** Eine Zeile der Startseite (Aktivität oder To Do) */
export interface StartZeile {
  id: string;
  nr: number;
  datum: string;
  art: string;
  kurzinfo: string;
  text: string;
  visum: string;
  kandidat: Bezug | null;
  kunde: Bezug | null;
  kontakt: string | null;
  faelligAm: string | null;
  erledigt: boolean;
}

/** Höchstzahl Zeilen pro Liste (Filter verwenden, wenn erreicht) */
export const START_MAX = 2000;
