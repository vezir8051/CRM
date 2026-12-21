/* Hauptmenü oben mit Unterpunkten (Abschnitt 3.2). schritt = Bauschritt, in dem die Ansicht kommt. */
export interface Unterpunkt {
  key: string;
  label: string;
  /** Bauschritt; «2b» = Unteransichten nach Schritt 2 */
  schritt: number | string;
  /** nur mit diesem Recht sichtbar (Lohn- und Bankdaten: Backoffice) */
  recht?: string;
}
export interface Hauptpunkt {
  key: string;
  label: string;
  /** arbeitet mit dem aktiven Kandidaten bzw. Kunden */
  bezug?: 'kandidat' | 'kunde';
  start: string;
  unter: Unterpunkt[];
}

const u = (key: string, label: string, schritt: number | string, recht?: string): Unterpunkt => ({ key, label, schritt, recht });

export const MENU: Hauptpunkt[] = [
  {
    key: 'kandidat', label: 'Kandidat', bezug: 'kandidat', start: 'profil',
    unter: [u('vorschau', 'Vorschau', 2), u('profil', 'Profil', 2), u('stammdaten', 'Stammdaten', 2), u('qualifikationen', 'Qualifikationen', '2b'), u('werdegang', 'Werdegang', '2b'), u('lohnparameter', 'Lohnparameter', '2b', 'lohn.lesen'), u('quellensteuer', 'Quellensteuer', '2b', 'lohn.lesen'), u('diverses', 'Diverses', '2b'), u('history', 'Kandidat History', 2), u('lohndaten', 'Lohndaten', '2b', 'lohn.lesen')],
  },
  {
    key: 'kunde', label: 'Kunde', bezug: 'kunde', start: 'profil',
    unter: [u('vorschau', 'Vorschau', 2), u('profil', 'Profil', 2), u('stammdaten', 'Stammdaten', 2), u('kontakte', 'Kontakte', 2), u('konditionen', 'Konditionen', '2b'), u('sonstiges', 'Sonstiges', '2b'), u('vakanzen', 'Vakanzen', 4), u('history', 'Kunden History', 2), u('faktorzuteilung', 'Faktorzuteilung', '2b'), u('kostenstellen', 'Kostenstellen', '2b')],
  },
  { key: 'bewerbung', label: 'Bewerbung', start: 'bewerbung', unter: [u('bewerbung', 'Bewerbung', 4), u('history', 'Bewerbungen History/Dokumente', 4)] },
  { key: 'verleih', label: 'Verleih', start: 'history', unter: [u('history', 'Verleih History', 5), u('neu', 'Verleih - Neu', 5), u('vorschuss', 'Vorschuss', 5)] },
  { key: 'vermittlung', label: 'Vermittlung', start: 'history', unter: [u('history', 'Vermittlung History', 5), u('neu', 'Festvermittlung neu', 5)] },
  { key: 'korrespondenz', label: 'Korrespondenz', start: 'dokument', unter: [u('dokument', 'Dokument erstellen', 5), u('vorlagen', 'Vorlagen erstellen / anpassen', 5)] },
  { key: 'statistik', label: 'Statistik', start: 'mitarbeiter', unter: [u('mitarbeiter', 'Mitarbeiter', 6), u('kunden', 'Kunden', 6), u('listen', 'Listen Allgemein', 6)] },
  {
    key: 'sonstiges', label: 'Sonstiges', start: 'freigabe',
    unter: [u('freigabe', 'Datenfreigabe Backoffice', 6), u('freigabe-history', 'Datenfreigabe History', 6), u('zahlungsauftraege', 'Zahlungsaufträge', 6), u('zahlungsauftraege-history', 'Zahlungsaufträge History', 6)],
  },
  { key: 'faktura', label: 'Faktura', start: 'mahnwesen', unter: [u('mahnwesen', 'Mahnwesen History', 6)] },
  { key: 'lohn', label: 'Lohn', start: 'listen', unter: [u('listen', 'Listen Lohn', 6), u('guthaben', 'Guthaben auslösen', 6), u('lohnchecks', 'Lohnchecks', 6)] },
];

export const findMenu = (bereich?: string, unter?: string) => {
  const h = MENU.find((m) => m.key === bereich);
  return { haupt: h, unter: h?.unter.find((x) => x.key === unter) };
};
