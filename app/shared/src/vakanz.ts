/* Schritt 4: Vakanz, Bewerbung, Suche (Abschnitte 4, 4.1, 6, 7) */
import { z } from 'zod';
import { auswahl, datum, teilweise, txt, type Audit } from './stammdaten';
import { SPRACHNIVEAUS } from './teile';

/* ---------- Vakanz ---------- */

export const VAKANZ_ARTEN = ['Temporär', 'Temporär mit Übernahme (T+H)', 'Festanstellung'] as const;
export const VAKANZ_STATUS = ['Offen', 'Besetzt', 'Abgesagt', 'Archiviert'] as const;
export const VAKANZ_HERKUNFT = ['Kundenanfrage', 'Akquisition', 'Inserat', 'Sonstiges'] as const;
/** Geschlecht nur angeben, wenn sachlich begründet (Gleichstellungsgesetz) */
export const VAKANZ_GESCHLECHT = ['Keine Vorgabe', 'weiblich', 'männlich'] as const;
export const VAKANZ_PRIO = ['1', '2', '3'] as const;

export const VakanzBeruf = z.strictObject({
  id: z.uuid().optional(),
  beruf: z.string().trim().min(1, 'Beruf fehlt').max(120),
  prio: auswahl(VAKANZ_PRIO),
  temp: z.boolean().default(false),
  th: z.boolean().default(false),
  fest: z.boolean().default(false),
});
export type VakanzBeruf = z.infer<typeof VakanzBeruf>;

export const VakanzFelder = z.strictObject({
  datum: z.iso.date({ error: 'Datum fehlt' }),
  bezeichnung: z.string().trim().min(1, 'Bezeichnung fehlt').max(200),
  kostenstelleId: z.uuid().nullable().default(null),
  stellenantritt: datum,
  stellenbeschrieb: txt(5000),
  anforderungsprofil: txt(5000),
  herkunft: auswahl(VAKANZ_HERKUNFT),
  art: auswahl(VAKANZ_ARTEN),
  status: z.enum(VAKANZ_STATUS).default('Offen'),
  internetExport: z.boolean().default(false),
  beraterId: z.uuid().nullable().default(null),
  geschlecht: z.enum(VAKANZ_GESCHLECHT).default('Keine Vorgabe'),
  kontaktId: z.uuid().nullable().default(null),
  bemerkungIntern: txt(1000),
  stellenprofil: txt(10000),
  bewerberprofil: txt(10000),
  berufe: z.array(VakanzBeruf).max(20).default([]),
});
export type VakanzFelder = z.infer<typeof VakanzFelder>;
export const VakanzAendern = z.strictObject({ stand: z.iso.datetime({ offset: true }), felder: teilweise(VakanzFelder) });

export interface Vakanz extends VakanzFelder, Audit {
  id: string;
  nr: number;
  kundeId: string;
  kunde: string;
  /** gesetzt, sobald eine Schnittstelle exportiert (nicht Teil des Auftrags) */
  exportAm: string | null;
  berater: string;
}

/** Zeile in Vakanzlisten (Kunde, Startseite, Suche entsprechende Vakanzen) */
export interface VakanzZeile {
  id: string;
  nr: number;
  datum: string;
  bezeichnung: string;
  kundeId: string;
  firma: string;
  art: string;
  status: string;
  bemerkungIntern: string;
  exportAm: string | null;
  berater: string;
}

export const VAKANZ_ANSICHTEN = ['offen', 'meine', 'alle'] as const;
export const VakanzenFilter = z.object({
  ansicht: z.enum(VAKANZ_ANSICHTEN).default('offen'),
  beruf: z.string().trim().max(120).default(''),
});

/* ---------- Bewerbung ---------- */

export const BEWERBUNG_STATUS_LISTE = ['Entscheid noch offen', 'positiver Entscheid', 'negativer Entscheid', 'anderes Ergebnis', 'Absage Kunde', 'Absage Kandidat'] as const;
export const BEWERBUNG_ART = ['Bewerbung', 'Vorstellung'] as const;
export const BEWERBUNG_QUELLEN = ['Homepage', 'E-Mail', 'Telefon', 'Persönlich', 'Stellenportal', 'Sonstiges'] as const;

export const BewerbungInput = z.strictObject({
  kandidatId: z.uuid(),
  vakanzId: z.uuid(),
  kontaktId: z.uuid().nullable().default(null),
  art: z.enum(BEWERBUNG_ART).default('Bewerbung'),
  datum: z.iso.date(),
  status: z.enum(BEWERBUNG_STATUS_LISTE).default('Entscheid noch offen'),
  quelle: auswahl(BEWERBUNG_QUELLEN),
  bemerkung: txt(1000),
});
export type BewerbungInput = z.infer<typeof BewerbungInput>;

export const BewerbungStatusInput = z.strictObject({
  ids: z.array(z.uuid()).min(1).max(500),
  status: z.enum(BEWERBUNG_STATUS_LISTE),
  bemerkung: txt(500),
});

export const BewerbungenFilter = z.object({
  kandidat: z.uuid().optional(),
  kunde: z.uuid().optional(),
  vakanz: z.uuid().optional(),
  quelle: z.enum(BEWERBUNG_QUELLEN).optional(),
  status: z.union([z.literal(''), z.enum(BEWERBUNG_STATUS_LISTE)]).default(''),
  art: z.union([z.literal(''), z.enum(BEWERBUNG_ART)]).default(''),
});

export interface BewerbungZeile {
  id: string;
  nr: number;
  datum: string;
  vakanzId: string;
  bezeichnung: string;
  kundeId: string;
  kunde: string;
  kontakt: string | null;
  kandidatId: string;
  kandidat: string;
  berater: string;
  art: string;
  status: string;
  quelle: string;
  bemerkung: string;
}

export interface VerlaufZeile {
  id: string;
  am: string;
  status: string;
  bemerkung: string;
  visum: string;
}

/* ---------- Suche (4.1) ---------- */

/** Länder der EU und des EWR (Geltungsbereich der DSGVO), Bezeichnungen wie in der Länderliste */
export const EU_EWR = [
  'Belgien', 'Bulgarien', 'Dänemark', 'Deutschland', 'Estland', 'Finnland', 'Frankreich', 'Griechenland', 'Irland', 'Italien',
  'Kroatien', 'Lettland', 'Litauen', 'Luxemburg', 'Malta', 'Niederlande', 'Österreich', 'Polen', 'Portugal', 'Rumänien',
  'Schweden', 'Slowakei', 'Slowenien', 'Spanien', 'Tschechien', 'Ungarn', 'Zypern', 'Island', 'Liechtenstein', 'Norwegen',
] as const;

/** Amtliches Ortschaftenverzeichnis: PLZ mit Kanton und Ortschaften */
export interface PlzZeile {
  plz: string;
  kanton: string;
  orte: string[];
}

export const SUCH_ARTEN = ['umkreis', 'beruf', 'sprache', 'debitor', 'verfuegbar', 'eu', 'plz'] as const;
export type SuchArt = (typeof SUCH_ARTEN)[number];
/** Welche Suche für Kandidat bzw. Kunde gilt */
export const SUCHE_FUER: Record<SuchArt, ('kandidat' | 'kunde')[]> = {
  umkreis: ['kandidat', 'kunde'],
  beruf: ['kandidat', 'kunde'],
  sprache: ['kandidat'],
  debitor: ['kunde'],
  verfuegbar: ['kandidat'],
  eu: ['kandidat'],
  plz: ['kandidat', 'kunde'],
};

const plz = z.string().trim().regex(/^\d{4}$/, 'PLZ hat 4 Ziffern');
export const SucheInput = z.discriminatedUnion('art', [
  z.strictObject({ art: z.literal('umkreis'), plz: z.union([plz, z.literal('')]).default(''), ort: txt(100), km: z.number().int().min(1).max(200) }),
  z.strictObject({ art: z.literal('beruf'), beruf: z.string().trim().min(2, 'Mindestens 2 Zeichen').max(120) }),
  z.strictObject({ art: z.literal('sprache'), sprache: z.string().trim().min(2).max(60), mindestens: auswahl(SPRACHNIVEAUS) }),
  z.strictObject({ art: z.literal('debitor'), text: z.string().trim().min(1).max(100) }),
  z.strictObject({ art: z.literal('verfuegbar'), am: z.iso.date() }),
  z.strictObject({ art: z.literal('eu') }),
  z.strictObject({ art: z.literal('plz'), von: plz, bis: plz }),
]);
export type SucheKriterien = z.infer<typeof SucheInput>;

export const SucheAnfrage = z.strictObject({
  fuer: z.enum(['kandidat', 'kunde']),
  kriterien: SucheInput,
  /** Weiterführende Suche: nur innerhalb dieser Treffer */
  innerhalb: z.array(z.uuid()).max(5000).optional(),
});
export type SucheAnfrage = z.infer<typeof SucheAnfrage>;
