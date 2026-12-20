/* ============================================================
   GAV-Hinweise für Temporäreinsätze (Personalverleih).

   Quelle aller Werte: docs/regelwerk/bvg-und-spesen-recherche.md
   (Recherche vom 19.12.2026, nur Einträge mit Status «geprüft»).
   Die Werte sind ARBEITSMATERIAL und nicht durch eine Lohnfach-
   person freigegeben. Massgebend ist der GAV des Einsatzbetriebs,
   nicht der Beruf: die Zuordnung Beruf → Branche ist nur ein
   Vorschlag. Keine Werte ergänzen, die dort nicht belegt sind.
   ============================================================ */

export interface GavRegel {
  text: string;
  /** Gültig ab/bis (YYYY-MM-DD), leer = ohne Grenze */
  ab?: string;
  bis?: string;
  quelle: string;
  /** Anwendung auf Temporäre ungeklärt */
  offen?: boolean;
}

export interface GavInfo {
  key: GavKey;
  /** Kurzbezeichnung der Branche */
  kurz: string;
  name: string;
  gebiet: string;
  aveBis: string;
  spesen: GavRegel[];
  /** Zusätzliche Abzüge Arbeitnehmende (z. B. FAR/VRM). Vollzugs-/WB-Beiträge ersetzt der GAV PV. */
  abzuege: GavRegel[];
  hinweis?: string;
}

export type GavKey =
  | 'bau' | 'gastro' | 'gebaeudetechnik' | 'elektro' | 'maler' | 'reinigung' | 'sicherheit'
  | 'geruest' | 'holzbau' | 'schreiner' | 'metall' | 'plattenleger' | 'gebaeudehuelle';

export const GAV: Record<GavKey, GavInfo> = {
  bau: {
    key: 'bau', kurz: 'Bau', name: 'LMV Bauhauptgewerbe', gebiet: 'ganze Schweiz (Ausnahmen GE, VD)', aveBis: '2031-12-31',
    spesen: [
      { text: 'Mittagessen mind. CHF 16.– pro Tag, wenn keine betriebliche Verpflegung und keine Rückkehr nach Hause möglich', ab: '2025-12-01', quelle: 'LMV Art. 55 Abs. 2' },
      { text: 'Privatwagen auf Anordnung mind. CHF 0.70 pro km', ab: '2025-12-01', quelle: 'LMV Art. 55 Abs. 3' },
      { text: 'Baustellenzulage CHF 4.– pro Arbeitstag (ab 5½ Std.)', ab: '2026-04-01', bis: '2026-12-31', quelle: 'LMV Art. 55 Abs. 4bis' },
      { text: 'Baustellenzulage CHF 6.50 pro Arbeitstag (ab 5½ Std.), im Lohnausweis Lohnbestandteil', ab: '2027-01-01', bis: '2027-12-31', quelle: 'LMV Art. 55 Abs. 4bis; Wegleitung Lohnausweis 2027 Rz 15' },
      { text: 'Baustellenzulage CHF 9.– pro Arbeitstag (ab 5½ Std.)', ab: '2028-01-01', quelle: 'LMV Art. 55 Abs. 4' },
    ],
    abzuege: [
      { text: 'FAR Bauhauptgewerbe: 2,25 % (1,5 % + 0,75 % Sanierungsbeitrag) bis UVG-Maximum, ab dem 1. Einsatztag', ab: '2020-01-01', quelle: 'GAV FAR Art. 8 Abs. 1; AVV Art. 48c' },
    ],
    hinweis: 'FAR-Ausnahmen nach AVV Art. 48c Abs. 2 prüfen (unter 28 Jahren, Ausbildung ausserhalb des Berufs, Einsatz bis 3 Monate).',
  },
  gastro: {
    key: 'gastro', kurz: 'Gastro', name: 'L-GAV Gastgewerbe', gebiet: 'ganze Schweiz', aveBis: '2027-12-31',
    spesen: [
      { text: 'Unterkunft und Verpflegung ohne schriftliche Vereinbarung: Mindestansätze der ESTV für tatsächlich bezogene Leistungen', ab: '1999-01-01', quelle: 'L-GAV Art. 29 Ziff. 1' },
    ],
    abzuege: [],
    hinweis: 'Zu Mittagsentschädigung, Reisezeit und Fahrzeug wurde keine AVE-Bestimmung gefunden. BVG: Lösung des GAV Personalverleih, sofern mindestens gleichwertig (Prüfung offen).',
  },
  gebaeudetechnik: {
    key: 'gebaeudetechnik', kurz: 'Gebäudetechnik', name: 'GAV Gebäudetechnikbranche', gebiet: 'ganze Schweiz ohne GE, VD, VS', aveBis: '2029-12-31',
    spesen: [
      { text: 'Auslagenersatz bei auswärtiger Arbeit CHF 17.– pro Tag', ab: '2025-06-01', quelle: 'GAV Anhang 8 Ziff. 4' },
      { text: 'Privatfahrzeug CHF 0.70 pro km', ab: '2019-02-01', quelle: 'GAV Anhang 8 Ziff. 5' },
      { text: 'Reisezeit vom Einstellungsort zum Einsatzort und zwischen Einsatzorten ist bezahlte Arbeitszeit', ab: '2025-06-01', quelle: 'GAV Art. 25.5–25.8' },
    ],
    abzuege: [],
  },
  elektro: {
    key: 'elektro', kurz: 'Elektro', name: 'GAV Elektro- und Telekommunikations-Installationsgewerbe', gebiet: 'ganze Schweiz ohne GE, VS', aveBis: '2029-12-31',
    spesen: [
      { text: 'Verpflegung mind. CHF 18.– pro Tag bei täglicher Rückkehr, wenn der Weg zum Firmendomizil mehr als 15 Min. beträgt', ab: '2026-01-01', quelle: 'GAV Art. 33.1' },
      { text: 'Ohne tägliche Rückkehr: Verpflegung und Unterkunft gegen Quittung oder laut Absprache', ab: '2020-10-01', quelle: 'GAV Art. 33.2' },
      { text: 'Privatauto CHF 0.60 pro km', ab: '2020-10-01', quelle: 'GAV Art. 34.1' },
    ],
    abzuege: [],
  },
  maler: {
    key: 'maler', kurz: 'Maler/Gipser', name: 'GAV Maler- und Gipsergewerbe', gebiet: 'Deutschschweiz, JU, Malergewerbe TI', aveBis: '2029-03-31',
    spesen: [
      { text: 'Mittagsentschädigung pauschal CHF 275.– pro Monat (Teilzeit anteilig) oder max. CHF 23.– pro Mahlzeit gegen Quittung bei auswärtiger Arbeit', ab: '2026-09-01', quelle: 'GAV Art. 10.1' },
      { text: 'Kilometerentschädigung Auto mind. CHF 0.70, Motorrad CHF 0.45 pro km', ab: '2026-09-01', quelle: 'GAV Art. 10.2' },
    ],
    abzuege: [
      { text: 'Vorruhestand (VRM): 0,85 % bis UVG-Maximum', ab: '2017-01-01', quelle: 'GAV VRM Art. 8.1', offen: true },
    ],
    hinweis: 'Ob das VRM für Temporäre wie ein FAR gilt (AVG Art. 20 Abs. 3), ist offen.',
  },
  reinigung: {
    key: 'reinigung', kurz: 'Reinigung', name: 'GAV Reinigungsbranche Deutschschweiz', gebiet: 'Deutschschweizer Kantone', aveBis: '2029-12-31',
    spesen: [
      { text: 'Mittagessen CHF 16.– pro Tag für mobile Equipen und auswärts Essende mit mind. 6 Std. Arbeit (entfällt, wenn der Betrieb das Essen bezahlt)', ab: '2022-01-01', quelle: 'GAV Art. 14.2' },
      { text: 'ÖV-Kosten bei wechselnden Arbeitsorten; Reisezeit von Kunde zu Kunde ist Arbeitszeit', ab: '2022-01-01', quelle: 'GAV Art. 14.1' },
    ],
    abzuege: [],
  },
  sicherheit: {
    key: 'sicherheit', kurz: 'Sicherheit', name: 'GAV private Sicherheitsdienstleistungen', gebiet: 'ganze Schweiz', aveBis: '2026-12-31',
    spesen: [
      { text: 'Privatfahrzeug im Einsatz mind. CHF 0.70 pro km (entfällt bei Dienstfahrzeug)', ab: '2020-06-01', bis: '2026-12-31', quelle: 'GAV Art. 18 Ziff. 5' },
    ],
    abzuege: [],
    hinweis: 'Die Allgemeinverbindlicherklärung endet am 31.12.2026. Ab 2027 vor jedem Einsatz prüfen.',
  },
  geruest: {
    key: 'geruest', kurz: 'Gerüstbau', name: 'GAV Gerüstbau', gebiet: 'ganze Schweiz', aveBis: '2029-03-31',
    spesen: [
      { text: 'Verpflegungsentschädigung pauschal CHF 18.– pro Tag (bei Mittagspause oder über 5½ Std. Arbeit)', ab: '2023-05-01', quelle: 'GAV Art. 15 Abs. 1' },
      { text: 'Fahrzeug auf Anordnung: Auto CHF 0.70 pro km', ab: '2020-06-01', quelle: 'GAV Art. 15 Abs. 2' },
    ],
    abzuege: [
      { text: 'FAR Gerüstbau: 1 % bis UVG-Maximum', ab: '2009-08-01', quelle: 'GAV FAR Gerüstbau Ziff. 3.2 Abs. 1' },
    ],
  },
  holzbau: {
    key: 'holzbau', kurz: 'Holzbau', name: 'GAV Holzbaugewerbe', gebiet: 'Deutschschweiz und TI (ohne FR, VD, VS, NE, GE, JU)', aveBis: '2027-12-31',
    spesen: [
      { text: 'Auswärts: Morgenessen CHF 10.–, Mittagessen 18.–, Nachtessen 18.–, Übernachtung 75.–, Tagespauschale 121.–', ab: '2013-06-01', quelle: 'GAV Art. 34, Anhang 4' },
      { text: 'Privatfahrzeug CHF 0.60 pro km', ab: '2013-06-01', quelle: 'GAV Anhang 4' },
    ],
    abzuege: [],
  },
  schreiner: {
    key: 'schreiner', kurz: 'Schreiner', name: 'GAV Schreinergewerbe', gebiet: 'Deutschschweiz und TI', aveBis: '2027-12-31',
    spesen: [
      { text: 'Auswärts (mehr als 10 Autofahrminuten): Morgenessen CHF 10.–, Mittagessen 18.–, Nachtessen 18.–, Übernachtung 75.–, Tagespauschale 121.–', ab: '2023-01-01', quelle: 'GAV Art. 29' },
      { text: 'Kilometerentschädigung Auto mind. CHF 0.65 pro km', ab: '2023-01-01', quelle: 'GAV Art. 30 Abs. 2' },
    ],
    abzuege: [],
  },
  metall: {
    key: 'metall', kurz: 'Metall', name: 'GAV Metallgewerbe', gebiet: 'ganze Schweiz ohne BL, BS (eigener GAV)', aveBis: '2028-06-30',
    spesen: [
      { text: 'Mittagszulage CHF 18.– bei auswärtiger Arbeit (mehr als 15 Wegkilometer von der Werkstatt)', ab: '2024-03-01', quelle: 'LGAV Art. 42.2 und 42.3' },
      { text: 'Privatauto CHF 0.70 pro km', ab: '2024-03-01', quelle: 'LGAV Art. 43.1' },
    ],
    abzuege: [],
  },
  plattenleger: {
    key: 'plattenleger', kurz: 'Plattenleger', name: 'LGAV Plattenlegergewerbe', gebiet: 'Deutschschweiz ohne BS, BL', aveBis: '2026-12-31',
    spesen: [
      { text: 'Mittagsentschädigung CHF 250.– pauschal pro Monat oder CHF 18.– pro Mahlzeit', ab: '2022-04-01', bis: '2026-12-31', quelle: 'L-GAV Art. 9.2' },
      { text: 'Eigenes Fahrzeug CHF 0.70 pro km ab Firmensitz', ab: '2022-04-01', bis: '2026-12-31', quelle: 'L-GAV Art. 9.6' },
    ],
    abzuege: [],
    hinweis: 'Die Allgemeinverbindlicherklärung endet am 31.12.2026. Ab 2027 vor jedem Einsatz prüfen.',
  },
  gebaeudehuelle: {
    key: 'gebaeudehuelle', kurz: 'Gebäudehülle', name: 'GAV Gebäudehüllengewerbe', gebiet: 'ganze Schweiz ohne BS, BL, GE, VD, VS', aveBis: '2027-12-31',
    spesen: [
      { text: 'Mittagessen auswärts CHF 20.– pro Tag oder Monatspauschale mind. CHF 330.– (Rückweg über ½ Std.)', ab: '2024-01-01', quelle: 'GAV Art. 26.1; Anhang 6 Art. 4.1' },
      { text: 'Frühstück CHF 15.– / Abendessen CHF 20.– bei auswärtigem Einsatz', ab: '2024-01-01', quelle: 'Anhang 6 Art. 4.1' },
      { text: 'Privatauto CHF 0.70 pro km', ab: '2024-01-01', quelle: 'Anhang 6 Art. 5.1' },
    ],
    abzuege: [
      { text: 'Vorruhestand (VRM): 0,50 % bis UVG-Maximum', ab: '2016-01-01', quelle: 'GAV VRM Art. 7.1', offen: true },
    ],
    hinweis: 'Zuordnung «Dach- und Wandgewerbe» zu diesem GAV fachlich bestätigen.',
  },
};

/** Gilt für jeden Temporäreinsatz (GAV Personalverleih, AVE bis 31.12.2027) */
export const GAV_PV: GavRegel[] = [
  { text: 'Berufsbeitrag GAV Personalverleih 0,4 % Arbeitnehmende (0,4 % Arbeitgeber) auf dem AHV-Lohn; ersetzt Vollzugs- und Weiterbildungsbeiträge der Branchen-GAV', ab: '2024-03-01', bis: '2027-12-31', quelle: 'GAV PV Art. 7 Abs. 4, Art. 8 Abs. 6' },
  { text: 'BVG obligatorisch ab 1. Tag bei Unterhaltspflicht gegenüber Kindern, bei unbefristetem Vertrag oder über 3 Monaten; sonst spätestens ab der 14. Arbeitswoche. Einsätze innerhalb von 12 Monaten werden zusammengezählt', ab: '2012-01-01', quelle: 'GAV PV Art. 31 Abs. 2–3' },
  { text: 'Versicherter Stundenlohn: AHV-Stundenlohn bis CHF 41.50 minus Koordinationsbetrag CHF 12.10, mindestens CHF 1.70', ab: '2025-01-01', bis: '2026-12-31', quelle: 'GAV PV Art. 31 Abs. 4 (Textausgabe tempservice: CHF 1.75)' },
  { text: 'Stundenwerte für BVG 2027 noch nicht publiziert, vor der ersten Lohnabrechnung 2027 prüfen', ab: '2027-01-01', quelle: 'GAV PV Art. 31 Abs. 5' },
  { text: 'Spesen und Reisezeitregeln des Branchen-GAV gelten auch für Temporäre; Spesen zählen nicht zum Mindestlohn', quelle: 'AVV Art. 48a' },
];

/** Stichwörter Beruf → Branche (Vorschlag, nicht verbindlich) */
const KEYWORDS: [GavKey, RegExp][] = [
  ['bau', /maurer|polier|baupraktiker|bauarbeiter|bauhilf|vorarbeiter bau|strassenbau|grundbau|baumaschinen|kranf|tiefbau|gleisbau/],
  ['gastro', /koch|köchin|kueche|küche|servicefach|serviceangest|servicemitarb|restaurat|hotelfach|barmitarb|gastro|systemgastr/],
  ['gebaeudetechnik', /sanitär|sanitaer|heizung|lüftung|lueftung|spengler|haustechnik/],
  ['elektro', /elektroinstall|montage-elektr|elektriker|telematik/],
  ['maler', /maler|gipser|trockenbau/],
  ['reinigung', /reinig|unterhaltsrein/],
  ['sicherheit', /sicherheitsfach|sicherheitsangest|objektschutz|sicherheitsmitarb/],
  ['geruest', /gerüst|geruest/],
  ['holzbau', /zimmer(mann|in)|holzbau|holzbearbeit/],
  ['schreiner', /schreiner|möbelmonteur|moebelmonteur/],
  ['metall', /metallbau|schlosser|stahlbau/],
  ['plattenleger', /plattenleger/],
  ['gebaeudehuelle', /dachdeck|fassadenbau|abdichter|polybau/],
];

export function gavForBeruf(beruf: string): GavInfo | null {
  const b = beruf.toLowerCase();
  if (!b.trim()) return null;
  const hit = KEYWORDS.find(([, re]) => re.test(b));
  return hit ? GAV[hit[0]] : null;
}

/** Regeln, die heute gelten, plus die nächste angekündigte Änderung */
export function aktuelleRegeln(regeln: GavRegel[], today: string): { regel: GavRegel; kuenftig: boolean }[] {
  const gilt = (r: GavRegel) => (!r.ab || r.ab <= today) && (!r.bis || r.bis >= today);
  const out = regeln.filter(gilt).map((regel) => ({ regel, kuenftig: false }));
  const naechste = regeln.filter((r) => r.ab && r.ab > today).sort((a, b) => a.ab!.localeCompare(b.ab!))[0];
  if (naechste) out.push({ regel: naechste, kuenftig: true });
  return out;
}
