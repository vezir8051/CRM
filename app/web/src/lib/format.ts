/* Anzeigeformate Schweiz */
const D = new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' });
const DZ = new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** «2026-05-01» oder ISO-Zeitpunkt → 01.05.2026 */
export const fmtDatum = (v: string | null | undefined) => (v ? D.format(new Date(v.length === 10 ? `${v}T12:00:00` : v)) : '');
export const fmtDatumZeit = (v: string | null | undefined) => (v ? DZ.format(new Date(v)).replace(',', '') : '');
/** Für die Suche: ohne Akzente, klein geschrieben */
export const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const jaNein = (b: boolean) => (b ? 'Ja' : 'Nein');

const TAG = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich' });
/** Kalendertag in der Schweiz als «2026-05-01» */
export const tagVon = (d: Date) => TAG.format(d);
export const heute = () => tagVon(new Date());
