/* Prüfungen und Masken für AHV-Nr. und IBAN (Format und Prüfziffer, keine Inhalte) */

/** AHV-Nummer: 756.XXXX.XXXX.XX, Prüfziffer nach EAN-13 */
export function isAhvNr(v: string): boolean {
  const d = v.replace(/[\s.]/g, '');
  if (!/^756\d{10}$/.test(d)) return false;
  const sum = [...d.slice(0, 12)].reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === Number(d[12]);
}

export function formatAhvNr(v: string): string {
  const d = v.replace(/\D/g, '');
  return d.length === 13 ? `${d.slice(0, 3)}.${d.slice(3, 7)}.${d.slice(7, 11)}.${d.slice(11)}` : v;
}

/** Während der Eingabe: nur Ziffern, Punkte automatisch nach 3, 7 und 11 Ziffern */
export function ahvEingabe(neu: string, alt: string): string {
  const d = neu.replace(/\D/g, '').slice(0, 13);
  const teile = [d.slice(0, 3), d.slice(3, 7), d.slice(7, 11), d.slice(11)].filter(Boolean).join('.');
  // Beim Löschen keinen Punkt am Ende ergänzen, sonst kommt man nicht daran vorbei
  return [3, 7, 11].includes(d.length) && neu.length > alt.length ? `${teile}.` : teile;
}

/** Maskiert: 756.****.****.97 */
export function maskAhvNr(v: string): string {
  const d = v.replace(/\D/g, '');
  return d.length === 13 ? `${d.slice(0, 3)}.****.****.${d.slice(11)}` : v ? '****' : '';
}

/** IBAN: Prüfsumme Modulo 97 (ISO 13616); CH/LI mit 21 Stellen */
export function isIban(v: string): boolean {
  const s = v.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  if (/^(CH|LI)/.test(s) && s.length !== 21) return false;
  const num = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let r = 0;
  for (const ch of num) r = (r * 10 + Number(ch)) % 97;
  return r === 1;
}

export function maskIban(v: string): string {
  const s = v.replace(/\s/g, '');
  return s.length > 8 ? `${s.slice(0, 4)} **** **** ${s.slice(-4)}` : s ? '****' : '';
}

export const KANTONE = ['AG', 'AI', 'AR', 'BE', 'BL', 'BS', 'FR', 'GE', 'GL', 'GR', 'JU', 'LU', 'NE', 'NW', 'OW', 'SG', 'SH', 'SO', 'SZ', 'TG', 'TI', 'UR', 'VD', 'VS', 'ZG', 'ZH'] as const;

/** Alter in ganzen Jahren an einem Stichtag */
export function alter(geburtsdatum: string, stichtag = new Date()): number | null {
  const g = new Date(geburtsdatum);
  if (Number.isNaN(g.getTime())) return null;
  let a = stichtag.getFullYear() - g.getFullYear();
  const m = stichtag.getMonth() - g.getMonth();
  if (m < 0 || (m === 0 && stichtag.getDate() < g.getDate())) a--;
  return a;
}

/** UID (Unternehmens-Identifikationsnummer) CHE-123.456.789 mit Prüfziffer nach eCH-0097 (Modulo 11) */
export function isUid(v: string): boolean {
  const m = /^CHE-?(\d{3})\.?(\d{3})\.?(\d{3})$/.exec(v.trim().toUpperCase());
  if (!m) return false;
  const z = (m[1]! + m[2]! + m[3]!).split('').map(Number);
  const gewichte = [5, 4, 3, 2, 7, 6, 5, 4];
  const summe = gewichte.reduce((s, g, i) => s + g * z[i]!, 0);
  const p = 11 - (summe % 11);
  if (p === 10) return false;
  return (p === 11 ? 0 : p) === z[8];
}
