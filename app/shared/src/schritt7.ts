/* Schritt 7: Datenschutz (Abschnitt 9): Löschkonzept, Auskunft, Protokoll */
import { z } from 'zod';

export interface LoeschZeile {
  id: string;
  nr: number;
  name: string;
  filiale: string;
  loeschenAb: string;
  letzteAktivitaet: string | null;
  /** Gründe, die eine Löschung oder Anonymisierung sperren (Aufbewahrung von Lohn- und Vertragsunterlagen) */
  aufbewahrung: string[];
}

export const DatenschutzEinstellungen = z.strictObject({
  loeschfristMonate: z.number().int().min(1).max(600).nullable(),
});
export type DatenschutzEinstellungen = z.infer<typeof DatenschutzEinstellungen>;

export const LoeschfristInput = z.strictObject({ loeschenAb: z.iso.date().nullable() });

export const PROTOKOLL_ZEITRAEUME = ['1', '7', '30', '90'] as const;
export const ProtokollFilter = z.object({
  tage: z.enum(PROTOKOLL_ZEITRAEUME).default('7'),
  datensatz: z.uuid().optional(),
});

export interface ProtokollZeile {
  id: string;
  am: string;
  visum: string;
  aktion: string;
  bereich: string;
  datensatzId: string;
  datensatz: string;
  felder: string[];
}
