/* Ein- und Ausgaben der API (von API und Web geteilt) */
import { z } from 'zod';

export const AKTIVITAETS_ARTEN = ['Telefon', 'E-Mail', 'SMS', 'Sonstiges', 'Einsatz', 'Dokument'] as const;
export const LISTEN = ['kandidaten', 'kunden', 'kontakte'] as const;
export type Liste = (typeof LISTEN)[number];
export const DESIGNS = ['klassisch', 'modern'] as const;
export const DARSTELLUNGEN = ['hell', 'dunkel', 'auto'] as const;
export const SPRACHEN = ['de', 'fr', 'it'] as const;

export const LoginInput = z.strictObject({ email: z.string().trim().min(3).max(200), passwort: z.string().min(1).max(200) });

export const Kriterien = z.strictObject({
  text: z.string().trim().max(100).default(''),
  ort: z.string().trim().max(100).default(''),
  status: z.enum(['', 'aktiv', 'inaktiv', 'potenziell']).default(''),
  nurMeine: z.boolean().default(false),
});
export type Kriterien = z.infer<typeof Kriterien>;

export const SavedSearchInput = z.strictObject({ liste: z.enum(LISTEN), name: z.string().trim().min(1).max(60), kriterien: Kriterien });

export const PrefsInput = z.strictObject({
  aktiverKandidatId: z.uuid().nullable().optional(),
  aktiverKundeId: z.uuid().nullable().optional(),
  design: z.enum(DESIGNS).optional(),
  darstellung: z.enum(DARSTELLUNGEN).optional(),
  sprache: z.enum(SPRACHEN).optional(),
});

export const ActivityInput = z
  .strictObject({
    art: z.enum(AKTIVITAETS_ARTEN),
    datum: z.iso.datetime({ offset: true }),
    kurzinfo: z.string().trim().min(1).max(120),
    text: z.string().trim().max(5000).default(''),
    candidateId: z.uuid().nullable().default(null),
    customerId: z.uuid().nullable().default(null),
    contactId: z.uuid().nullable().default(null),
    vakanzId: z.uuid().nullable().default(null),
    /** gesetzt = To Do mit Fälligkeit */
    faelligAm: z.iso.datetime({ offset: true }).nullable().default(null),
  })
  .refine((a) => a.candidateId || a.customerId, { message: 'Kandidat oder Kunde wählen' })
  .refine((a) => !a.contactId || a.customerId, { message: 'Kontakt nur zusammen mit Kunde' });

/* ---------- Antworten ---------- */

export interface Me {
  user: { id: string; name: string; visum: string; email: string };
  tenant: { name: string; hotline: string; supportMail: string; isTest: boolean };
  filiale: { id: string; name: string };
  rollen: string[];
  rechte: string[];
  login: { letztesLogin: string | null; fehlversuche: number };
  prefs: { aktiverKandidatId: string | null; aktiverKundeId: string | null; design: string; darstellung: string; sprache: string };
}

export interface ListEntry {
  id: string;
  nr: number;
  label: string;
  /** bei Kontakten: Kunde */
  customerId?: string;
}

export interface SavedSearch {
  id: string;
  liste: Liste;
  name: string;
  kriterien: Kriterien;
}

export interface Kopf {
  id: string;
  nr: number;
  name: string;
  ort: string;
}
