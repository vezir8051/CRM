/* Schritt 6: Datenfreigabe (Rapporte an Lohn und Faktura), Statistik, Mahnwesen */
import { z } from 'zod';

/* ---------- Datenfreigabe ---------- */

export const FreigabeFilter = z.object({
  filiale: z.uuid().optional(),
  kandidat: z.uuid().optional(),
  kunde: z.uuid().optional(),
});

/** Noch nicht freigegebener Rapport */
export interface FreigabeZeile {
  rapportId: string;
  /** Einsatznummer */
  nr: number;
  datum: string;
  branchId: string;
  filiale: string;
  kandidatId: string;
  mitarbeiter: string;
  stundenMa: number;
  kundeId: string;
  kunde: string;
  stundenKu: number;
  /** Std. MA − Std. KU */
  diff: number;
  /** Fakturabetrag netto exkl. MwSt. = Std. KU × Tarif (leer, wenn kein Tarif) */
  netto: number | null;
  /** Kandidat › Lohnparameter «Lohnsperre»: der Rapport kann nicht freigegeben werden */
  lohnsperre: boolean;
}

export const FreigabeInput = z.strictObject({ rapportIds: z.array(z.uuid()).min(1, 'Bitte mindestens einen Rapport wählen').max(500) });

export interface FreigabeErgebnis {
  freigaben: { id: string; nr: number; name: string }[];
  rapporte: number;
  lohnpositionen: number;
  fakturapositionen: number;
}

export interface FreigabeHistoryZeile {
  id: string;
  nr: number;
  name: string;
  typ: string;
  erstelltAm: string;
  erstelltVisum: string;
  anzahl: number;
}

/* ---------- Statistik ---------- */

export const STATISTIK_BEREICHE = ['mitarbeiter', 'kunden', 'allgemein'] as const;
export type StatistikBereich = (typeof STATISTIK_BEREICHE)[number];
export const EXPORT_FORMATE = ['pdf', 'xlsx', 'docx'] as const;

export interface StatistikDef {
  id: string;
  bereich: StatistikBereich;
  name: string;
  beschreibung: string;
  /** Auswertung nutzt den Zeitraum von/bis */
  zeitraum: boolean;
}

export const StatistikParams = z.object({
  von: z.iso.date().optional(),
  bis: z.iso.date().optional(),
});
export type StatistikParams = z.infer<typeof StatistikParams>;

export interface StatistikSpalte {
  label: string;
  /** Zahl (rechtsbündig); 'chf' mit 2 Nachkommastellen */
  art?: 'zahl' | 'chf';
}

export interface StatistikErgebnis {
  id: string;
  name: string;
  /** z. B. «01.01.2026 - 31.12.2026» oder «Stand 21.12.2026» */
  untertitel: string;
  spalten: StatistikSpalte[];
  zeilen: (string | number | null)[][];
}

/* ---------- Mahnwesen ---------- */

export const MAHN_ZEITRAEUME = ['30', '90', '180', 'alle'] as const;
export const MahnFilter = z.object({
  suche: z.string().trim().max(100).default(''),
  tage: z.enum(MAHN_ZEITRAEUME).default('90'),
});

export interface MahnFaktura {
  id: string;
  nr: number;
  datum: string;
  faelligAm: string;
  offen: number;
}

export interface MahnungZeile {
  id: string;
  kundeId: string;
  kundenNr: number;
  kunde: string;
  fakturen: MahnFaktura[];
  datum: string;
  stufe: number;
  versandart: string;
  empfaenger: string;
  details: string;
  visum: string;
}
