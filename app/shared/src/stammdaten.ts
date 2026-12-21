/* Stammdaten Kandidat und Kunde (Abschnitte 5 und 6): Auswahlwerte, Eingabeschemas, Antworttypen.
   Keine Felder für Gesundheit, Religion, Vorstrafen oder Betreibungen (Abschnitt 9). */
import { z } from 'zod';
import { isAhvNr, KANTONE } from './pruefen';

/* ---------- Auswahlwerte ---------- */

export const GESCHLECHTER = ['weiblich', 'männlich', 'divers'] as const;
/** Ausländerausweise nach AIG; «CH» = Schweizer Bürger/in, keine Bewilligung nötig */
export const BEWILLIGUNGEN = [
  ['CH', 'Schweizer/in'],
  ['L', 'L Kurzaufenthalt'],
  ['B', 'B Aufenthalt'],
  ['C', 'C Niederlassung'],
  ['Ci', 'Ci Familienangehörige int. Organisationen'],
  ['G', 'G Grenzgänger'],
  ['F', 'F Vorläufig Aufgenommene'],
  ['N', 'N Asylsuchende'],
  ['S', 'S Schutzbedürftige'],
] as const;
export const BEWILLIGUNG_CODES = ['CH', 'L', 'B', 'C', 'Ci', 'G', 'F', 'N', 'S'] as const;
export const ZIVILSTAENDE = ['ledig', 'verheiratet', 'eingetragene Partnerschaft', 'getrennt', 'geschieden', 'aufgelöste Partnerschaft', 'verwitwet'] as const;
export const DOK_SPRACHEN = ['Deutsch', 'Französisch', 'Italienisch', 'Englisch'] as const;
export const VERSAND = ['Post', 'E-Mail'] as const;
export const SIGNATURMETHODEN = ['Papier', 'Elektronisch'] as const;
export const KONTAKTARTEN = ['Telefon privat', 'Telefon Geschäft', 'Mobile', 'E-Mail', 'Sonstiges'] as const;
export const ADRESSARTEN = ['Postadresse', 'Wochenaufenthalt', 'Rechnungsadresse', 'Sonstige'] as const;
/** Führerausweis-Kategorien (Schweiz) */
export const FUEHRERAUSWEISE = ['A1', 'A', 'B', 'BE', 'C1', 'C1E', 'C', 'CE', 'D1', 'D1E', 'D', 'DE', 'F', 'G', 'M'] as const;
export const VERFUEGBARKEIT = ['Verfügbar', 'Im Einsatz', 'Nicht verfügbar'] as const;
export const KANDIDAT_STATUS = ['aktiv', 'inaktiv'] as const;
export const KUNDEN_STATUS = ['aktiv', 'inaktiv', 'potenziell'] as const;
export const KUNDEN_KATEGORIEN = ['A', 'B', 'C'] as const;
export const DIENSTLEISTUNGEN = ['Temporär', 'Festanstellung'] as const;

/* ---------- Bausteine ---------- */

export const txt = (max = 200) => z.string().trim().max(max).default('');
export const datum = z.union([z.iso.date(), z.literal('')]).default('');
export const auswahl = <T extends readonly [string, ...string[]]>(werte: T) => z.union([z.enum(werte), z.literal('')]).default('');

export const Zusatzadresse = z.strictObject({ art: auswahl(ADRESSARTEN), adresse: txt(300), telefon: txt(40) });
export const Kontaktangabe = z.strictObject({ art: auswahl(KONTAKTARTEN), kontakt: txt(200), bemerkung: txt(200) });
export const StatusZeitraum = z.strictObject({ status: z.enum(VERFUEGBARKEIT), von: datum, bis: datum });
export type Zusatzadresse = z.infer<typeof Zusatzadresse>;
export type Kontaktangabe = z.infer<typeof Kontaktangabe>;
export type StatusZeitraum = z.infer<typeof StatusZeitraum>;

/** Für Änderungen: alle Felder optional und OHNE Standardwerte (fehlende Felder bleiben unverändert) */
export function teilweise<S extends z.ZodRawShape>(o: z.ZodObject<S>) {
  const shape = Object.fromEntries(
    Object.entries(o.shape).map(([k, v]) => [k, (v instanceof z.ZodDefault ? (v.unwrap() as z.ZodType) : (v as z.ZodType)).optional()]),
  ) as { [K in keyof S]: z.ZodOptional<z.ZodType<z.output<S[K]>, z.input<S[K]>>> };
  return z.strictObject(shape);
}

/** Nur die Felder des Schemas, z.B. aus einem geladenen Datensatz für eine Änderung */
export const nurFelder = (schema: z.ZodObject, o: object, ohne: string[] = []) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => k in schema.shape && !ohne.includes(k)));

/* ---------- Kandidat ---------- */

export const KandidatFelder = z.strictObject({
  // Adresse
  geschlecht: auswahl(GESCHLECHTER),
  nachname: z.string().trim().min(1, 'Name fehlt').max(100),
  vorname: txt(100),
  zusatz: txt(),
  strasse: txt(),
  hausnr: txt(10),
  hausnrZusatz: txt(10),
  land: txt(60),
  plz: txt(10),
  ort: txt(100),
  kanton: auswahl(KANTONE),
  gemeindeNr: z.union([z.string().regex(/^\d{1,4}$/, 'Gemeinde-Nr. hat 1 bis 4 Ziffern'), z.literal('')]).default(''),
  zusatzadressen: z.array(Zusatzadresse).max(20).default([]),
  // Person
  geburtsdatum: datum,
  ahvNr: z.union([z.string().refine(isAhvNr, 'AHV-Nr. ist ungültig (Format 756.XXXX.XXXX.XX, Prüfziffer)'), z.literal('')]).default(''),
  ahvKarte: z.boolean().default(false),
  nationalitaet: txt(60),
  bewilligung: auswahl(BEWILLIGUNG_CODES),
  quellensteuer: z.boolean().default(false),
  bewilligungBis: datum,
  einreise: datum,
  zwischenverdienst: z.boolean().default(false),
  kinder: z.boolean().default(false),
  kinderAnzahl: z.number().int().min(0).max(20).nullable().default(null),
  alleinerziehend: z.boolean().default(false),
  zivilstand: auswahl(ZIVILSTAENDE),
  zivilstandAb: datum,
  heimatort: txt(100),
  // Einstellungen
  spracheDok: auswahl(DOK_SPRACHEN),
  internetExport: z.boolean().default(false),
  exportNr: txt(40),
  mailing: z.boolean().default(false),
  signaturmethode: auswahl(SIGNATURMETHODEN),
  personalTyp: txt(60),
  lohnSelektion: txt(60),
  lohnabrechnungPer: auswahl(VERSAND),
  kontaktangaben: z.array(Kontaktangabe).max(20).default([]),
  mobilitaet: txt(200),
  fuehrerausweise: z.array(z.enum(FUEHRERAUSWEISE)).max(FUEHRERAUSWEISE.length).default([]),
  // Verwaltung
  status: z.enum(KANDIDAT_STATUS).default('aktiv'),
  beraterId: z.uuid().nullable().default(null),
  dsgEinwilligung: z.boolean().default(false),
  /** Löschkonzept: Frist pro Datensatz */
  loeschenAb: datum,
  externeNr: txt(40),
  // Profil
  mitarbeiterinfo: txt(5000),
  mitarbeiterprofil: txt(5000),
  statusZeitraeume: z.array(StatusZeitraum).max(50).default([]),
});
export type KandidatFelder = z.infer<typeof KandidatFelder>;

/** Neu: alle Felder; Ändern: nur geänderte Felder plus Stand für Konfliktprüfung */
export const KandidatNeu = KandidatFelder;
export const KandidatAendern = z.strictObject({ stand: z.iso.datetime({ offset: true }), felder: teilweise(KandidatFelder) });

export interface Audit {
  erfasstAm: string;
  erfasstVisum: string;
  mutiertAm: string;
  mutiertVisum: string;
}

export interface Kandidat extends KandidatFelder, Audit {
  id: string;
  nr: number;
  filiale: string;
  dsgAm: string | null;
  dsgVisum: string | null;
  anonymisiertAm: string | null;
  hatFoto: boolean;
  isTest: boolean;
}

export interface KandidatBeruf {
  id: string;
  beruf: string;
  erlernt: boolean;
  faehigkeitsausweis: boolean;
  erwuenscht: boolean;
  bemerkung: string;
}

/* ---------- Kunde ---------- */

export const KundeFelder = z.strictObject({
  firma: z.string().trim().min(1, 'Firma fehlt').max(150),
  zusatz: txt(),
  strasse: txt(),
  hausnr: txt(10),
  land: txt(60),
  plz: txt(10),
  ort: txt(100),
  kanton: auswahl(KANTONE),
  telefon: txt(40),
  email: z.union([z.email('E-Mail ist ungültig'), z.literal('')]).default(''),
  duns: z.union([z.string().regex(/^\d{9}$/, 'DUNS-Nummer hat 9 Ziffern'), z.literal('')]).default(''),
  zusatzadressen: z.array(Zusatzadresse).max(20).default([]),
  branchen: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
  dienstleistungen: z.array(z.enum(DIENSTLEISTUNGEN)).max(2).default([]),
  /** Freitext, bis die GAV-Liste aus einer geprüften Quelle kommt */
  gav: txt(150),
  kategorie: auswahl(KUNDEN_KATEGORIEN),
  status: z.enum(KUNDEN_STATUS).default('aktiv'),
  fakturaPer: auswahl(VERSAND),
  mahnungPer: auswahl(VERSAND),
  zusammenarbeitsvertrag: datum,
  /** NOGA 2008: 2 bis 6 Ziffern */
  noga: z.union([z.string().regex(/^\d{2,6}$/, 'NOGA-Code hat 2 bis 6 Ziffern'), z.literal('')]).default(''),
  beraterId: z.uuid().nullable().default(null),
});
export type KundeFelder = z.infer<typeof KundeFelder>;
export const KundeNeu = KundeFelder;
export const KundeAendern = z.strictObject({ stand: z.iso.datetime({ offset: true }), felder: teilweise(KundeFelder) });

export interface Kunde extends KundeFelder, Audit {
  id: string;
  nr: number;
  filiale: string;
  isTest: boolean;
}

export interface KontaktZeile {
  id: string;
  nr: number;
  zustaendigkeit: string;
  anrede: string;
  nachname: string;
  vorname: string;
  abteilung: string;
  funktion: string;
  telefon: string;
  handy: string;
  email: string;
}

/* ---------- History ---------- */

export interface HistoryZeile {
  id: string;
  datum: string;
  art: string;
  kurzinfo: string;
  text: string;
  berater: string;
  kontakt: string | null;
  faelligAm: string | null;
  erledigt: boolean;
}

export interface Benutzer {
  id: string;
  name: string;
  visum: string;
}

export interface KandidatVorschau {
  kandidat: Kandidat;
  berufe: KandidatBeruf[];
  history: HistoryZeile[];
}

export interface KundeVorschau {
  kunde: Kunde;
  kontakte: KontaktZeile[];
  history: HistoryZeile[];
}
