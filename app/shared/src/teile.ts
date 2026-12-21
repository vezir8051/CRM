/* Teil 2b: weitere Unteransichten von Kandidat und Kunde (Abschnitte 5 und 6).
   Jede Unteransicht («Teil») wird als eigener Block gespeichert, mit eigenem Stand und Erfassung/Mutation.
   Lohnparameter und Quellensteuer nur mit Recht lohn.* (Abschnitt 9). Keine erfundenen Sätze oder Tarife: Werte erfasst der Mensch. */
import { z } from 'zod';
import { auswahl, datum, teilweise, txt, type Audit } from './stammdaten';
import { isIban, isUid, KANTONE } from './pruefen';

/* ---------- Bausteine ---------- */

/** Zahl als Text in Tabellenzeilen (leer erlaubt) */
const zahlText = (msg: string) => z.union([z.string().trim().regex(/^-?\d{1,9}([.,]\d{1,4})?$/, msg), z.literal('')]).default('');
const zahl = (min: number, max: number) => z.number().min(min).max(max).nullable().default(null);
const jaNeinText = auswahl(['Ja', 'Nein'] as const);
const text = (max = 5000) => txt(max);

/* ---------- Kandidat › Qualifikationen ---------- */

/** Gemeinsamer Europäischer Referenzrahmen (GER) plus Muttersprache */
export const SPRACHNIVEAUS = ['Muttersprache', 'C2', 'C1', 'B2', 'B1', 'A2', 'A1'] as const;

export const Beruf = z.strictObject({
  id: z.uuid().optional(),
  beruf: z.string().trim().min(1, 'Beruf fehlt').max(120),
  erlernt: z.boolean().default(false),
  faehigkeitsausweis: z.boolean().default(false),
  erwuenscht: z.boolean().default(false),
  bemerkung: txt(300),
});
export const Kenntnis = z.strictObject({ bezeichnung: txt(120), von: datum, bis: datum, jahre: zahlText('Anzahl Jahre ist keine Zahl'), bemerkung: txt(300) });
export const Sprache = z.strictObject({ sprache: txt(60), muendlich: auswahl(SPRACHNIVEAUS), schriftlich: auswahl(SPRACHNIVEAUS) });
export type Beruf = z.infer<typeof Beruf>;
export type Kenntnis = z.infer<typeof Kenntnis>;
export type Sprache = z.infer<typeof Sprache>;

export const QualifikationenFelder = z.strictObject({
  /** werden in einer eigenen Tabelle gespeichert (Suche nach Vakanzen über den Beruf) */
  berufe: z.array(Beruf).max(30).default([]),
  kenntnisse: z.array(Kenntnis).max(50).default([]),
  sprachen: z.array(Sprache).max(20).default([]),
  // Block Statistik
  vertragTyp: txt(80),
  monatsloehne: zahl(0, 14),
  ausbildung: txt(120),
  stellung: txt(120),
  rhythmus: txt(80),
});

/* ---------- Kandidat › Werdegang ---------- */

export const GEHALTSARTEN = ['Stundenlohn', 'Monatslohn', 'Jahreslohn'] as const;
export const Station = z.strictObject({ von: datum, bis: datum, firma: txt(150), taetigkeit: txt(150), referenz: txt(300), beschrieb: txt(1000) });
export type Station = z.infer<typeof Station>;

export const WerdegangFelder = z.strictObject({
  stationen: z.array(Station).max(50).default([]),
  gehaltWunsch: zahl(0, 10_000_000),
  gehaltArt: auswahl(GEHALTSARTEN),
  gehaltLetztes: zahl(0, 10_000_000),
  gehaltAngaben: text(1000),
  referenzen: text(),
  grundBewerbung: text(),
  wuensche: text(),
  beurteilung: text(),
  bemerkungen: text(),
  perspektiven: text(),
  interneVermerke: text(),
  pensumVon: zahl(0, 100),
  pensumBis: zahl(0, 100),
  kuendigungsfrist: txt(80),
  vorstellungszeiten: txt(200),
  kennengelernt: txt(200),
});

/* ---------- Kandidat › Diverses ---------- */

export const BEWERBUNG_STATUS = ['offen', 'in Prüfung', 'abgeschlossen'] as const;
export const BEWERBUNG_ARTEN = ['Spontanbewerbung', 'Auf Inserat', 'Empfehlung', 'Sonstige'] as const;

export const DiversesFelder = z.strictObject({
  bewerbungStatus: auswahl(BEWERBUNG_STATUS),
  bewerbungArt: auswahl(BEWERBUNG_ARTEN),
  bewerbungspool: txt(80),
  bewerbungDatum: datum,
  /** Einschätzung durch den Menschen (1 bis 5), keine automatische Bewertung */
  bewertung: zahl(1, 5),
  bewertungKommentar: text(1000),
  erfahrungJahre: zahl(0, 70),
  bemerkungen: text(),
});

/* ---------- Kandidat › Lohnparameter (nur Backoffice) ---------- */

export const LOHNZAHLUNG = ['Bank', 'Post', 'Bar'] as const;
export const Bankverbindung = z.strictObject({
  lohnart: txt(80),
  bank: txt(120),
  iban: z.union([z.string().trim().refine(isIban, 'IBAN ist ungültig (Prüfziffer)'), z.literal('')]).default(''),
  /** Ja = erhält den Restbetrag */
  lohnsaldo: jaNeinText,
});
export const Kind = z.strictObject({ vorname: txt(100), nachname: txt(100), geburtsdatum: datum, bemerkung: txt(300) });
export type Bankverbindung = z.infer<typeof Bankverbindung>;
export type Kind = z.infer<typeof Kind>;

export const LohnparameterFelder = z.strictObject({
  bank: z.array(Bankverbindung).max(5).default([]),
  kinder: z.array(Kind).max(20).default([]),
  kinderzulagenBezug: z.boolean().default(false),
  kinderzulagenKasse: txt(150),
  kinderzulagenBemerkung: txt(500),
  rueckbehaltFerien: z.boolean().default(false),
  rueckbehalt13: z.boolean().default(false),
  lohnsperre: z.boolean().default(false),
  vorschusssperre: z.boolean().default(false),
  lohnzahlungPer: auswahl(LOHNZAHLUNG),
  /** Freitext, bis die BVG-Regeln aus einer geprüften Quelle konfiguriert sind */
  bvgModus: txt(80),
  /** Nur Lohn-Modul, nur Backoffice (Abschnitt 9) */
  konfession: txt(60),
  // Block Betreibungen/Lohnpfändung (nur Backoffice)
  lohnpfaendung: z.boolean().default(false),
  betreibungsamt: txt(150),
  pfaendungVom: datum,
  pfaendungBetrag: zahl(0, 10_000_000),
  pfaendungBemerkung: txt(1000),
});

/* ---------- Kandidat › Quellensteuer (nur Backoffice) ---------- */

export const QST_MODUS = ['Monatsmodell', 'Jahresmodell'] as const;
export const ERWERBSORT = ['Schweiz', 'Ausland'] as const;
export const Korrektur = z.strictObject({ datum: datum, periode: txt(20), grund: txt(200), bemerkung: txt(300) });
export type Korrektur = z.infer<typeof Korrektur>;

export const QuellensteuerFelder = z.strictObject({
  pflichtig: z.boolean().default(false),
  /** Tarifcode gemäss kantonaler Steuerverwaltung, z. B. Buchstabe + Kinderzahl + Kirchensteuer; wird erfasst, nicht berechnet */
  tarif: z.union([z.string().trim().toUpperCase().regex(/^[A-Z][0-9]{0,2}[A-Z]?$/, 'Tarifcode ist ungültig'), z.literal('')]).default(''),
  kinder: zahl(0, 20),
  modus: auswahl(QST_MODUS),
  satz: zahl(0, 100),
  adresse: txt(300),
  kanton: auswahl(KANTONE),
  gemeindeNr: z.union([z.string().regex(/^\d{1,4}$/, 'Gemeinde-Nr. hat 1 bis 4 Ziffern'), z.literal('')]).default(''),
  weitereBeschaeftigung: z.boolean().default(false),
  // Ehepartner
  epNachname: txt(100),
  epVorname: txt(100),
  epGeburtsdatum: datum,
  epErwerbstaetig: z.boolean().default(false),
  epErwerbsort: auswahl(ERWERBSORT),
  epBeginn: datum,
  // Grenzgänger
  grenzgaenger: z.boolean().default(false),
  ggWohnland: txt(60),
  ggWochenaufenthalter: z.boolean().default(false),
  ggWochenadresse: txt(300),
  korrekturen: z.array(Korrektur).max(100).default([]),
});

/* ---------- Kunde › Konditionen ---------- */

export const RECHNUNG_RHYTHMUS = ['wöchentlich', 'zweiwöchentlich', 'monatlich', 'pro Einsatz'] as const;
export const VERSANDARTEN = ['Post', 'E-Mail'] as const;

export const KonditionenFelder = z.strictObject({
  verleihGesperrt: z.boolean().default(false),
  vermittlungGesperrt: z.boolean().default(false),
  auskunft: txt(300),
  kredit: txt(300),
  rechnungRhythmus: auswahl(RECHNUNG_RHYTHMUS),
  rechnungArt: txt(80),
  rechnungModell: txt(80),
  versandart: auswahl(VERSANDARTEN),
  beilagen: txt(200),
  kopien: zahl(0, 10),
  zahlungszielTemp: zahl(0, 365),
  zahlungskondTemp: txt(200),
  zahlungszielFest: zahl(0, 365),
  zahlungskondFest: txt(200),
  kreditlimite: zahl(0, 100_000_000),
  keineMahnung: z.boolean().default(false),
  mwstBefreit: z.boolean().default(false),
  uid: z.union([z.string().trim().refine(isUid, 'UID ist ungültig (Format CHE-123.456.789, Prüfziffer)'), z.literal('')]).default(''),
  sollarbeitszeit: zahl(0, 80),
  hoechstProTag: zahl(0, 24),
});

/* ---------- Kunde › Sonstiges ---------- */

/** Betriebsgrössen nach Anzahl Beschäftigten (Einteilung des BFS) */
export const BETRIEBSGROESSEN = [
  ['Mikro', 'Mikro (1 bis 9)'],
  ['Klein', 'Klein (10 bis 49)'],
  ['Mittel', 'Mittel (50 bis 249)'],
  ['Gross', 'Gross (ab 250)'],
] as const;

export const SonstigesFelder = z.strictObject({
  arbeitszeiten: txt(300),
  erreichbarkeit: txt(300),
  angestellte: zahl(0, 1_000_000),
  betriebsgroesse: auswahl(['Mikro', 'Klein', 'Mittel', 'Gross'] as const),
  /** Visum setzt der Server, wenn das Datum ändert */
  agbDatum: datum,
  kantine: z.boolean().default(false),
  transport: z.boolean().default(false),
});

/* ---------- Kunde › Faktorzuteilung ---------- */

export const Faktorgruppe = z.strictObject({
  benutzt: jaNeinText,
  nameDe: txt(80),
  nameFr: txt(80),
  nameIt: txt(80),
  lohnart: txt(80),
  gegenkonto: txt(40),
  faktor: zahlText('Faktor ist keine Zahl'),
  fix: zahlText('Fix Betrag ist keine Zahl'),
  total: zahlText('Total Betrag ist keine Zahl'),
});
export type Faktorgruppe = z.infer<typeof Faktorgruppe>;
export const FaktorzuteilungFelder = z.strictObject({ gruppen: z.array(Faktorgruppe).max(50).default([]) });

/* ---------- Register der Teile ---------- */

export const TEILE = {
  kandidat: {
    qualifikationen: QualifikationenFelder,
    werdegang: WerdegangFelder,
    diverses: DiversesFelder,
    lohnparameter: LohnparameterFelder,
    quellensteuer: QuellensteuerFelder,
  },
  kunde: {
    konditionen: KonditionenFelder,
    sonstiges: SonstigesFelder,
    faktorzuteilung: FaktorzuteilungFelder,
  },
} as const;
export type TeilArt = keyof typeof TEILE;
export type TeilName<A extends TeilArt = TeilArt> = keyof (typeof TEILE)[A] & string;
/** Teile mit Lohn- und Bankdaten: lesen nur mit lohn.lesen, ändern nur mit lohn.schreiben */
export const LOHN_TEILE: readonly string[] = ['lohnparameter', 'quellensteuer'];

export const teilSchema = (art: string, name: string): z.ZodObject | undefined => (TEILE as Record<string, Record<string, z.ZodObject>>)[art]?.[name];
export const teilAendern = (s: z.ZodObject) => z.strictObject({ stand: z.iso.datetime({ offset: true }).nullable(), felder: teilweise(s) });

export interface Teil<T = Record<string, unknown>> {
  daten: T;
  /** null = noch nie gespeichert */
  audit: Audit | null;
}

/* ---------- Kontakt (Detail) ---------- */

export const ANREDEN = ['Frau', 'Herr', 'Divers'] as const;
export const ADRESSAT_FUER = ['Rapporte', 'Rechnungen', 'Mahnungen', 'Verträge', 'Korrespondenz'] as const;

export const KontaktFelder = z.strictObject({
  zustaendigkeit: txt(80),
  anrede: auswahl(ANREDEN),
  titel: txt(40),
  nachname: z.string().trim().min(1, 'Name fehlt').max(100),
  vorname: txt(100),
  geburtstag: datum,
  funktion: txt(100),
  abteilung: txt(100),
  adressatFuer: z.array(z.enum(ADRESSAT_FUER)).max(ADRESSAT_FUER.length).default([]),
  mailing: z.boolean().default(false),
  bulletin: z.boolean().default(false),
  newsletter: z.boolean().default(false),
  telefon: txt(40),
  fax: txt(40),
  handy: txt(40),
  email: z.union([z.email('E-Mail ist ungültig'), z.literal('')]).default(''),
  linkedin: z.union([z.url({ protocol: /^https$/, hostname: /(^|\.)linkedin\.com$/, error: 'Nur https-Adressen von linkedin.com' }), z.literal('')]).default(''),
  gesuchteBerufe: txt(500),
  bemerkungen: txt(2000),
});
export type KontaktFelder = z.infer<typeof KontaktFelder>;
export const KontaktAendern = z.strictObject({ stand: z.iso.datetime({ offset: true }), felder: teilweise(KontaktFelder) });
export interface Kontakt extends KontaktFelder, Audit {
  id: string;
  nr: number;
  kundeId: string;
}

/* ---------- Kostenstellen ---------- */

export const KostenstelleFelder = z.strictObject({ bezeichnung: z.string().trim().min(1, 'Kostenstelle fehlt').max(80), adresse: txt(300) });
export interface Kostenstelle extends z.infer<typeof KostenstelleFelder>, Audit {
  id: string;
}

/* ---------- Lohndaten (individuell, nur Backoffice) ---------- */

export const EINHEITEN = ['Stunden', 'Tage', 'Monate', 'Stück', 'Pauschal'] as const;
export const LohndatenFelder = z.strictObject({
  /** Freitext, bis der Lohnartenkatalog konfiguriert ist (keine erfundenen Lohnarten) */
  lohnart: z.string().trim().min(1, 'Lohnart fehlt').max(80),
  anzahl: zahl(-100_000, 100_000),
  ansatz: zahl(-10_000_000, 10_000_000),
  /** leer = Anzahl × Ansatz */
  betrag: zahl(-10_000_000, 10_000_000),
  wiederkehrend: z.boolean().default(false),
  einheit: auswahl(EINHEITEN),
  lohnperiode: z.union([z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Lohnperiode im Format JJJJ-MM'), z.literal('')]).default(''),
  leistungsjahr: z.number().int().min(2000).max(2100).nullable().default(null),
  vertrag: txt(40),
});
export interface Lohndaten extends z.infer<typeof LohndatenFelder>, Audit {
  id: string;
  nr: number;
  filiale: string;
}
