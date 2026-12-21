/* Schritt 5: Verleih (Einsatz, Rapport, Vorschuss), Festvermittlung, Regelwerk, Dokumente, Vorlagen.
   Die Berechnung ist hier als reine Funktion; die Sätze kommen aus dem Regelwerk (konfigurierbar), nie aus dem Code. */
import { z } from 'zod';
import { auswahl, datum, teilweise, txt, type Audit } from './stammdaten';
import { KANTONE } from './pruefen';

const betrag = z.number().min(0).max(10_000_000).nullable().default(null);
const prozent = z.number().min(0).max(100).nullable().default(null);

/* ---------- Regelwerk ---------- */

/** Schlüssel der Kalkulationssätze. Ohne Eintrag im Regelwerk bleibt ein Satz leer («Satz fehlt»). */
export const REGEL_SCHLUESSEL = [
  ['ferien', 'Ferien', 'Zuschlag auf Basislohn'],
  ['feiertag', 'Feiertag', 'Zuschlag auf Basislohn'],
  ['dreizehnter', '13. Monat', 'Zuschlag auf Basislohn'],
  ['suva', 'SUVA (BU/NBU)', 'Arbeitgeber auf Bruttolohn'],
  ['ktg', 'KTG', 'Arbeitgeber auf Bruttolohn'],
  ['bvg', 'BVG', 'Arbeitgeber auf Bruttolohn'],
  ['ahv', 'AHV/IV/EO', 'Arbeitgeber auf Bruttolohn'],
  ['alv', 'ALV', 'Arbeitgeber auf Bruttolohn'],
  ['fak', 'FAK', 'Arbeitgeber auf Bruttolohn'],
  ['gemeinkosten', 'Gemeinkosten', 'auf Bruttolohn'],
  ['mindestlohn', 'Mindestlohn CHF/Std.', 'nur mit GAV'],
] as const;
export type RegelSchluessel = (typeof REGEL_SCHLUESSEL)[number][0];
export const REGEL_KEYS = REGEL_SCHLUESSEL.map((r) => r[0]) as [RegelSchluessel, ...RegelSchluessel[]];
export const regelLabel = (k: string) => REGEL_SCHLUESSEL.find((r) => r[0] === k)?.[1] ?? k;

export const RegelwertFelder = z.strictObject({
  schluessel: z.enum(REGEL_KEYS),
  /** leer = gilt allgemein; sonst nur für diesen GAV (geht vor) */
  gav: txt(120),
  /** Lohnklasse beim Mindestlohn */
  stufe: txt(150),
  /** Nur für dieses Alter (Ferien), beide Grenzen inbegriffen */
  alterVon: z.number().int().min(0).max(120).nullable().default(null),
  alterBis: z.number().int().min(0).max(120).nullable().default(null),
  /** Prozent (bei «mindestlohn» CHF pro Std.); leer = noch nicht erfasst */
  wert: z.number().min(0).max(100_000).nullable().default(null),
  quelle: txt(300),
  gueltigAb: z.iso.date({ error: 'Gültig ab fehlt' }),
  gueltigBis: datum,
  bemerkung: txt(500),
});
export type RegelwertFelder = z.infer<typeof RegelwertFelder>;
export const RegelwertAendern = z.strictObject({ stand: z.iso.datetime({ offset: true }), felder: teilweise(RegelwertFelder) });
export interface Regelwert extends RegelwertFelder, Audit {
  id: string;
}

/* ---------- Kalkulation (reine Funktion) ---------- */

export const KALK_SAETZE = ['ferien', 'feiertag', 'dreizehnter', 'suva', 'ktg', 'bvg', 'ahv', 'alv', 'fak', 'gemeinkosten'] as const;
export type KalkSatz = (typeof KALK_SAETZE)[number];

/** Antwort «gültige Sätze» für einen GAV an einem Tag */
export interface AktuelleSaetze {
  saetze: Partial<Record<KalkSatz, number>>;
  quellen: Partial<Record<KalkSatz, string>>;
  kumuliert: boolean;
  mindestloehne: { stufe: string; wert: number; quelle: string }[];
}

export const Kalkulation = z.strictObject({
  basislohn: betrag,
  tarif: betrag,
  /** Sätze in Prozent, beim Erfassen aus dem Regelwerk übernommen und pro Einsatz anpassbar */
  saetze: z.partialRecord(z.enum(KALK_SAETZE), z.number().min(0).max(100).nullable()).default({}),
  /** Herkunft der Sätze (Quelle aus dem Regelwerk oder «manuell») */
  quellen: z.partialRecord(z.enum(KALK_SAETZE), z.string().max(500)).default({}),
  /** true = Rechenweg des GAV: Feiertag auf Basislohn, Ferien auf Basislohn + Feiertag, 13. Monat auf alle drei */
  kumuliert: z.boolean().default(false),
});
export type Kalkulation = z.infer<typeof Kalkulation>;

export interface KalkZeile {
  key: string;
  label: string;
  satz: number | null;
  /** CHF pro Std. Mitarbeiter (Kosten) */
  ma: number | null;
  /** CHF pro Std. Kunde (verrechnet) */
  ku: number | null;
  /** Faktor auf Basislohn */
  fkt: number | null;
  fehlt?: boolean;
  summe?: boolean;
}
export interface KalkErgebnis {
  zeilen: KalkZeile[];
  brutto: number;
  selbstkosten: number;
  tarif: number | null;
  marge: number | null;
  margeProzent: number | null;
  faktor: number | null;
  fehlend: KalkSatz[];
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/**
 * Lohn-Kalkulation pro Stunde.
 * Ferien, Feiertag, 13. Monat = Satz × Basislohn. Bruttolohn = Summe.
 * Mit GAV («kumuliert») bauen sie aufeinander auf, wie im Berechnungsmodul GAV Personalverleih, Anhang 2.
 * Sozialabzüge (Arbeitgeberanteil) und Gemeinkosten = Satz × Bruttolohn.
 * Selbstkosten = Bruttolohn + Sozialabzüge + Gemeinkosten. Marge = Tarif − Selbstkosten.
 * Ein fehlender Satz zählt als 0 und wird als «fehlt» gemeldet.
 */
export function kalkulieren(k: Kalkulation): KalkErgebnis {
  const b = k.basislohn ?? 0;
  const fehlend: KalkSatz[] = [];
  const s = (key: KalkSatz) => {
    const v = k.saetze[key];
    if (v === null || v === undefined) {
      fehlend.push(key);
      return null;
    }
    return v;
  };
  const fkt = (x: number) => (b > 0 ? r3(x / b) : null);
  const zeilen: KalkZeile[] = [{ key: 'basislohn', label: 'Basislohn', satz: null, ma: r2(b), ku: null, fkt: fkt(b) }];
  let brutto = b;
  const feiertag = r2((b * (k.saetze.feiertag ?? 0)) / 100);
  const ferien = r2(((b + feiertag) * (k.saetze.ferien ?? 0)) / 100);
  const basis = k.kumuliert ? { feiertag: b, ferien: b + feiertag, dreizehnter: b + feiertag + ferien } : { feiertag: b, ferien: b, dreizehnter: b };
  for (const key of ['ferien', 'feiertag', 'dreizehnter'] as const) {
    const satz = s(key);
    const ma = r2((basis[key] * (satz ?? 0)) / 100);
    brutto += ma;
    zeilen.push({ key, label: regelLabel(key), satz, ma, ku: null, fkt: fkt(ma), fehlt: satz === null });
  }
  brutto = r2(brutto);
  zeilen.push({ key: 'brutto', label: 'Bruttolohn pro Std.', satz: null, ma: brutto, ku: null, fkt: fkt(brutto), summe: true });
  let sozial = 0;
  const sozZeile = (key: string, label: string, keys: KalkSatz[]) => {
    const werte = keys.map(s);
    const satz = werte.every((w) => w === null) ? null : r3(werte.reduce<number>((a, w) => a + (w ?? 0), 0));
    const ma = r2(brutto * (satz ?? 0) / 100);
    sozial += ma;
    zeilen.push({ key, label, satz, ma, ku: null, fkt: fkt(ma), fehlt: werte.some((w) => w === null) });
  };
  sozZeile('suva', 'SUVA', ['suva']);
  sozZeile('ktg', 'KTG', ['ktg']);
  sozZeile('bvg', 'BVG', ['bvg']);
  sozZeile('ahv', 'AHV/ALV/FAK', ['ahv', 'alv', 'fak']);
  const gkSatz = s('gemeinkosten');
  const gk = r2(brutto * (gkSatz ?? 0) / 100);
  zeilen.push({ key: 'gemeinkosten', label: 'Gemeinkosten', satz: gkSatz, ma: gk, ku: null, fkt: fkt(gk), fehlt: gkSatz === null });
  const selbstkosten = r2(brutto + sozial + gk);
  zeilen.push({ key: 'selbstkosten', label: 'Selbstkosten', satz: null, ma: selbstkosten, ku: null, fkt: fkt(selbstkosten), summe: true });
  const tarif = k.tarif;
  const marge = tarif === null ? null : r2(tarif - selbstkosten);
  zeilen.push({ key: 'tarif', label: 'Tarif', satz: null, ma: null, ku: tarif, fkt: tarif === null ? null : fkt(tarif), summe: true });
  zeilen.push({ key: 'marge', label: 'Marge', satz: tarif && marge !== null ? r2((marge / tarif) * 100) : null, ma: null, ku: marge, fkt: marge === null ? null : fkt(marge), summe: true });
  return {
    zeilen, brutto, selbstkosten, tarif, marge,
    margeProzent: tarif && marge !== null ? r2((marge / tarif) * 100) : null,
    faktor: tarif !== null && b > 0 ? r3(tarif / b) : null,
    fehlend,
  };
}

/* ---------- Einsatz ---------- */

export const EINSATZ_DAUER = ['befristet', 'unbefristet'] as const;
export const SIGNATUR_STATUS = ['offen', 'angefordert', 'unterschrieben'] as const;
export const EINSATZ_DOKUMENTE = ['Einsatzvertrag', 'Beibrief Einsatzvertrag', 'Leihvertrag', 'Beibrief Leihvertrag'] as const;
export type EinsatzDokument = (typeof EINSATZ_DOKUMENTE)[number];

export const Spesenzeile = z.strictObject({
  lohnart: z.string().trim().min(1, 'Lohnart fehlt').max(120),
  anzahl: betrag,
  ansatzMa: betrag,
  ansatzKu: betrag,
  einheit: txt(30),
});
export type Spesenzeile = z.infer<typeof Spesenzeile>;

export const EinsatzFelder = z.strictObject({
  branchId: z.uuid({ error: 'Filiale fehlt' }),
  kundeId: z.uuid({ error: 'Einsatzbetrieb fehlt' }),
  kandidatId: z.uuid({ error: 'MitarbeiterIn fehlt' }),
  ab: z.iso.date({ error: 'Einsatz ab fehlt' }),
  abZeit: z.union([z.string().regex(/^\d{2}:\d{2}$/, 'Zeit als HH:MM'), z.literal('')]).default(''),
  endeVoraussichtlich: datum,
  kuendigungAm: datum,
  austrittsgrund: txt(200),
  einsatzAls: z.string().trim().min(1, 'Einsatz als fehlt').max(120),
  uvg: txt(60),
  ktg: txt(60),
  einsatzdauer: auswahl(EINSATZ_DAUER),
  kontaktId: z.uuid().nullable().default(null),
  meldenBei: txt(200),
  kostenstelleId: z.uuid().nullable().default(null),
  plz: txt(10),
  arbeitsort: txt(100),
  kanton: auswahl(KANTONE),
  arbeitszeit: txt(200),
  beschaeftigungsgrad: z.number().int().min(1).max(100).nullable().default(null),
  gav: txt(120),
  /** Lohnklasse im GAV (Stufe des Mindestlohns) */
  lohnklasse: txt(150),
  kalkulation: Kalkulation.default({ basislohn: null, tarif: null, saetze: {}, quellen: {}, kumuliert: false }),
  spesen: z.array(Spesenzeile).max(30).default([]),
  beraterId: z.uuid().nullable().default(null),
  beraterAnteil: prozent,
  signatur: z.enum(SIGNATUR_STATUS).default('offen'),
});
export type EinsatzFelder = z.infer<typeof EinsatzFelder>;
export const EinsatzNeu = EinsatzFelder.extend({ dokumente: z.array(z.enum(EINSATZ_DOKUMENTE)).max(4).default([]) });
export const EinsatzAendern = z.strictObject({ stand: z.iso.datetime({ offset: true }), felder: teilweise(EinsatzFelder).omit({ kandidatId: true, kundeId: true }) });

export interface Einsatz extends EinsatzFelder, Audit {
  id: string;
  nr: number;
  filiale: string;
  kunde: string;
  kandidat: string;
  berater: string;
  stunden: number;
}

/** Zeile «Verleih History» und Startseite «Verleih» */
export interface EinsatzZeile {
  id: string;
  nr: number;
  von: string;
  bis: string;
  kundeId: string;
  firma: string;
  kandidatId: string;
  name: string;
  einsatzAls: string;
  gav: string;
  lohn: number | null;
  tarif: number | null;
  marge: number | null;
  faktor: number | null;
  stundenMa: number;
  stundenKu: number;
  bewilligung: string;
  bewilligungBis: string;
  visum: string;
  signatur: string;
  vertraege: number;
}

export const EinsaetzeFilter = z.object({
  kandidat: z.uuid().optional(),
  kunde: z.uuid().optional(),
  /** laufend = ab <= heute und (kein Ende oder Ende >= heute) */
  laufend: z.enum(['0', '1']).default('0'),
});

/* ---------- Rapport ---------- */

export const RapportFelder = z.strictObject({
  datum: z.iso.date({ error: 'Datum fehlt' }),
  kommission: txt(200),
  stundenMa: z.number().min(0).max(168),
  stundenKu: z.number().min(0).max(168).nullable().default(null),
});
export type RapportFelder = z.infer<typeof RapportFelder>;
export interface Rapport extends Audit {
  id: string;
  datum: string;
  kommission: string;
  stundenMa: number;
  stundenKu: number;
  /** an Lohn und Faktura freigegeben: nicht mehr löschbar */
  freigegeben: boolean;
}

/* ---------- Vorschuss (nur Backoffice) ---------- */

export const VORSCHUSS_ARTEN = ['Lohnvorschuss', 'Spesenvorschuss'] as const;
export const VorschussFelder = z.strictObject({
  kandidatId: z.uuid(),
  einsatzId: z.uuid().nullable().default(null),
  datum: z.iso.date(),
  guthaben: betrag,
  auszahlung: z.number().positive('Betrag fehlt').max(1_000_000),
  art: z.enum(VORSCHUSS_ARTEN).default('Lohnvorschuss'),
  spesen: betrag,
  bank: z.boolean().default(false),
  bemerkung: txt(500),
});
export type VorschussFelder = z.infer<typeof VorschussFelder>;
export interface Vorschuss extends VorschussFelder, Audit {
  id: string;
  nr: number;
  kandidat: string;
}

/* ---------- Festvermittlung ---------- */

export const FEST_ARTEN = ['Festvermittlung', 'Übernahme aus Temporäreinsatz'] as const;
export const Honorarzeile = z.strictObject({
  bezeichnung: txt(120),
  /** Anzahl Monatslöhne */
  anzahl: betrag,
  /** Monatsgehalt CHF */
  ansatz: betrag,
  prozent: prozent,
  /** fester Betrag statt Prozent */
  betrag: betrag,
});
export type Honorarzeile = z.infer<typeof Honorarzeile>;

export function honorarRechnen(zeilen: Honorarzeile[], zusatzkosten: number | null) {
  const z2 = zeilen.map((h) => {
    const jahresgehalt = r2((h.anzahl ?? 0) * (h.ansatz ?? 0));
    const betragZ = h.betrag ?? r2((jahresgehalt * (h.prozent ?? 0)) / 100);
    return { ...h, jahresgehalt, monatsgehalt: h.ansatz ?? 0, betragBerechnet: betragZ };
  });
  const jahresgehalt = r2(z2.reduce((a, h) => a + h.jahresgehalt, 0));
  const honorar = r2(z2.reduce((a, h) => a + h.betragBerechnet, 0));
  const zk = zusatzkosten ?? 0;
  return { zeilen: z2, jahresgehalt, zusatzkosten: zk, honorar, total: r2(honorar + zk) };
}

export const FestFelder = z.strictObject({
  branchId: z.uuid({ error: 'Filiale fehlt' }),
  datum: z.iso.date(),
  art: z.enum(FEST_ARTEN).default('Festvermittlung'),
  kundeId: z.uuid({ error: 'Kunde fehlt' }),
  firma: txt(200),
  adresse: txt(500),
  fakturaadresse: txt(500),
  kandidatId: z.uuid({ error: 'Kandidat fehlt' }),
  kontaktId: z.uuid().nullable().default(null),
  stellenantritt: datum,
  stellenantrittAls: z.string().trim().min(1, 'Stellenantritt als fehlt').max(120),
  verrechnungPer: datum,
  honorar: z.array(Honorarzeile).max(10).default([]),
  zusatzkosten: betrag,
  garantie: txt(500),
  beraterId: z.uuid().nullable().default(null),
  beraterAnteil: prozent,
  retour: z.boolean().default(false),
});
export type FestFelder = z.infer<typeof FestFelder>;
export const FEST_DOKUMENTE = ['Vermittlungsbestätigung Kunde', 'Vermittlungsbestätigung Kandidat'] as const;
export const FestNeu = FestFelder.extend({ dokumente: z.array(z.enum(FEST_DOKUMENTE)).max(2).default([]) });
export const FestAendern = z.strictObject({ stand: z.iso.datetime({ offset: true }), felder: teilweise(FestFelder).omit({ kandidatId: true, kundeId: true }) });
export interface Festvermittlung extends FestFelder, Audit {
  id: string;
  nr: number;
  kunde: string;
  kandidat: string;
  berater: string;
  total: number;
}
export interface FestZeile {
  id: string;
  nr: number;
  datum: string;
  bezeichnung: string;
  kundeId: string;
  kunde: string;
  kandidatId: string;
  kandidat: string;
  berater: string;
  retour: boolean;
  total: number;
}

/* ---------- Dokumente und Vorlagen ---------- */

export const VORLAGE_FUER = ['kandidat', 'kunde', 'kontakt', 'einsatz', 'festvermittlung'] as const;
export type VorlageFuer = (typeof VORLAGE_FUER)[number];
export const VORLAGE_TYPEN = [...EINSATZ_DOKUMENTE, ...FEST_DOKUMENTE, 'Brief', 'Bestätigung', 'Sonstiges'] as const;
export const VORLAGE_SPRACHEN = ['Deutsch', 'Französisch', 'Italienisch', 'Englisch'] as const;

/** Platzhalter pro Bezug: {{schluessel}} im Vorlagentext */
export const PLATZHALTER: Record<VorlageFuer, string[]> = {
  kandidat: ['heute', 'kandidat.anrede', 'kandidat.vorname', 'kandidat.nachname', 'kandidat.adresse', 'kandidat.plzort', 'berater.name', 'filiale.name'],
  kunde: ['heute', 'kunde.firma', 'kunde.adresse', 'kunde.plzort', 'berater.name', 'filiale.name'],
  kontakt: ['heute', 'kontakt.anrede', 'kontakt.vorname', 'kontakt.nachname', 'kunde.firma', 'kunde.adresse', 'kunde.plzort', 'berater.name', 'filiale.name'],
  einsatz: [
    'heute', 'kandidat.anrede', 'kandidat.vorname', 'kandidat.nachname', 'kandidat.adresse', 'kandidat.plzort', 'kunde.firma', 'kunde.adresse', 'kunde.plzort',
    'einsatz.nr', 'einsatz.ab', 'einsatz.ende', 'einsatz.als', 'einsatz.arbeitsort', 'einsatz.arbeitszeit', 'einsatz.gav', 'einsatz.basislohn', 'einsatz.ferien',
    'einsatz.feiertag', 'einsatz.dreizehnter', 'einsatz.bruttolohn', 'einsatz.tarif', 'einsatz.meldenBei', 'kontakt.name', 'berater.name', 'filiale.name',
  ],
  festvermittlung: [
    'heute', 'kandidat.vorname', 'kandidat.nachname', 'kunde.firma', 'kunde.adresse', 'fest.fakturaadresse', 'fest.nr', 'fest.stellenantritt', 'fest.als',
    'fest.jahresgehalt', 'fest.honorar', 'fest.zusatzkosten', 'fest.total', 'fest.garantie', 'berater.name', 'filiale.name',
  ],
};

export const VorlageFelder = z.strictObject({
  name: z.string().trim().min(1, 'Name fehlt').max(120),
  typ: z.enum(VORLAGE_TYPEN),
  fuer: z.enum(VORLAGE_FUER),
  sprache: z.enum(VORLAGE_SPRACHEN).default('Deutsch'),
  inhalt: z.string().max(50_000).default(''),
});
export type VorlageFelder = z.infer<typeof VorlageFelder>;
export const VorlageAendern = z.strictObject({ stand: z.iso.datetime({ offset: true }), felder: teilweise(VorlageFelder) });
export interface Vorlage extends VorlageFelder, Audit {
  id: string;
  /** Word-Vorlage: Dateiname; leer = Textvorlage */
  dateiname: string;
  isTest: boolean;
}

/** Platzhalter in einem Vorlagentext, ohne Wiederholungen */
export const platzhalterIn = (text: string) => [...new Set([...text.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((m) => m[1]!))];

/** Dokumenttyp und Bezug aus Dateiname und Platzhaltern vorschlagen (danach änderbar) */
export function vorlageErraten(dateiname: string, text: string): Pick<VorlageFelder, 'name' | 'typ' | 'fuer'> {
  const name = dateiname.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim().slice(0, 120) || 'Vorlage';
  const typ = [...VORLAGE_TYPEN].sort((a, b) => b.length - a.length).find((t) => name.toLowerCase().includes(t.toLowerCase())) ?? 'Sonstiges';
  const p = platzhalterIn(text);
  const hat = (x: string) => p.some((k) => k.toLowerCase().startsWith(`${x}.`));
  const nachTyp = (EINSATZ_DOKUMENTE as readonly string[]).includes(typ) ? 'einsatz' : (FEST_DOKUMENTE as readonly string[]).includes(typ) ? 'festvermittlung' : null;
  const fuer = nachTyp ?? (hat('einsatz') ? 'einsatz' : hat('fest') ? 'festvermittlung' : hat('kontakt') ? 'kontakt' : hat('kunde') && !hat('kandidat') ? 'kunde' : 'kandidat');
  return { name, typ, fuer };
}

export const DokumentErstellen = z.strictObject({
  vorlageId: z.uuid(),
  /** Bezüge: je nach Vorlage Kandidaten, Kunden oder Kontakte (ein Dokument pro Bezug) */
  ids: z.array(z.uuid()).min(1, 'Bitte mindestens einen Empfänger wählen').max(200),
});

export const DokumenteFilter = z.object({
  kandidat: z.uuid().optional(),
  kunde: z.uuid().optional(),
  einsatz: z.uuid().optional(),
  festvermittlung: z.uuid().optional(),
});

export interface DokumentZeile {
  id: string;
  datum: string;
  berater: string;
  typ: string;
  name: string;
  mime: string;
  groesse: number;
  kandidatId: string | null;
  kandidat: string | null;
  kundeId: string | null;
  kunde: string | null;
}

/** Zusatzdokumente: PDF oder Bild, max. 5 MB */
export const UPLOAD_TYPEN = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export const UPLOAD_MAX = 5 * 1024 * 1024;
