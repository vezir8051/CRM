/* Rechte statt Rollen im Code: Rollen sind Bündel von Rechten (Kapitel 5 der Architektur). */

export const RECHTE = [
  'kandidat.lesen',
  'kandidat.schreiben',
  'kunde.lesen',
  'kunde.schreiben',
  'aktivitaet.schreiben',
  /** Lohn- und Bankdaten (nur Backoffice) */
  'lohn.lesen',
  'lohn.schreiben',
  /** Fakturen und Mahnwesen (Backoffice) */
  'faktura.lesen', 'datenschutz.verwalten',
  'einstellungen.verwalten',
] as const;
export type Recht = (typeof RECHTE)[number];

export const ROLLEN = {
  berater: { label: 'Personalberater/in', rechte: ['kandidat.lesen', 'kandidat.schreiben', 'kunde.lesen', 'kunde.schreiben', 'aktivitaet.schreiben'] },
  backoffice: { label: 'Backoffice', rechte: ['kandidat.lesen', 'kandidat.schreiben', 'kunde.lesen', 'kunde.schreiben', 'aktivitaet.schreiben', 'lohn.lesen', 'lohn.schreiben', 'faktura.lesen', 'datenschutz.verwalten'] },
  admin: { label: 'Administration', rechte: ['einstellungen.verwalten'] },
} as const satisfies Record<string, { label: string; rechte: readonly Recht[] }>;
export type Rolle = keyof typeof ROLLEN;

export function rechteFuer(rollen: readonly string[]): Recht[] {
  const set = new Set<Recht>();
  for (const r of rollen) for (const x of ROLLEN[r as Rolle]?.rechte ?? []) set.add(x);
  return [...set];
}
