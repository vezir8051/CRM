/* Grunddaten, die jede Firma braucht. Von den Testdaten (seed) und der ersten Einrichtung (einrichten) genutzt. */

/** Leert alle Tabellen mit Daten der Firma. Nachschlagedaten (PLZ) bleiben. */
export const LEEREN = 'TRUNCATE mahnung, faktura, fakturaposition, lohnposition, freigabe, dokument, vorlage, rapport, vorschuss, festvermittlung, einsatz, regelwert, application_verlauf, application, vacancy_beruf, vacancy, tenant, branch, app_user, membership, session, login_attempt, user_pref, counter, candidate, candidate_foto, candidate_beruf, customer, contact, activity, saved_search, audit_log, candidate_teil, customer_teil, kostenstelle, lohndaten CASCADE';

const FEDLEX = 'Fedlex, konsolidierte Fassung 1.1.2026';
const P27 = 'Für 1.1.2027 sind auf Fedlex Änderungen angekündigt: vor diesem Datum prüfen und neuen Eintrag mit «gültig ab» erfassen.';
const LEER = 'Noch nicht erfasst. Satz aus Versicherungsvertrag, Ausgleichskasse oder GAV eintragen.';

/** Regelwerk: nur amtliche Bundessätze mit Quelle (Fedlex, Fassung 1.1.2026). Alles andere bleibt leer, bis es erfasst ist. */
export function regelwerkBasis<A extends { erfasstVisum: string; mutiertVisum: string }>(tenantId: string, audit: A) {
  const regel = (schluessel: string, wert: number | null, quelle: string, bemerkung: string) => ({ tenantId, schluessel, gav: '', wert, quelle, gueltigAb: '2026-01-01', bemerkung, ...audit });
  return [
    regel('ahv', 5.3, `AHVG Art. 5 und 13 (4.35 %), IVG Art. 3 (0.7 %), EOG Art. 27 / EOV Art. 36 (0.25 %); ${FEDLEX}`, `Arbeitgeberanteil AHV/IV/EO (Arbeitnehmer gleich viel). ${P27}`),
    regel('alv', 1.1, `AVIG Art. 3 (2.2 %, je zur Hälfte); ${FEDLEX}`, `Arbeitgeberanteil bis zum Höchstbetrag des versicherten Verdienstes nach UVG. ${P27}`),
    regel('ferien', 8.33, `OR Art. 329a (mind. 4 Wochen = 4/48); ${FEDLEX}`, 'Gesetzliches Minimum. Bis zum 20. Altersjahr 5 Wochen = 10.64 %. Ein GAV kann mehr vorsehen.'),
    ...['feiertag', 'dreizehnter', 'suva', 'ktg', 'bvg', 'fak', 'gemeinkosten'].map((k) => regel(k, null, '', LEER)),
  ];
}
