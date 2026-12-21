/* Feldverschlüsselung für AHV-Nr. und IBAN (AES-256-GCM). Schlüssel nur aus der Umgebung (DATA_KEY, 32 Byte Base64), nie im Code. */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const PREFIX = 'v1:';
let schluessel: Buffer | null = null;

function key(): Buffer {
  if (schluessel) return schluessel;
  const roh = process.env.DATA_KEY ?? '';
  const k = Buffer.from(roh, 'base64');
  if (k.length !== 32) throw new Error('DATA_KEY fehlt oder ist nicht 32 Byte (Base64) – siehe .env.example');
  schluessel = k;
  return k;
}

/** Beim Start prüfen, damit ein fehlender Schlüssel sofort auffällt */
export const schluesselPruefen = () => void key();

export function verschluesseln(klartext: string): string {
  if (!klartext) return '';
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([c.update(klartext, 'utf8'), c.final()]);
  return PREFIX + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}

/** Leer bleibt leer. Werte ohne Präfix stammen aus der Zeit vor der Verschlüsselung und werden unverändert geliefert. */
export function entschluesseln(wert: string | null | undefined): string {
  if (!wert) return '';
  if (!wert.startsWith(PREFIX)) return wert;
  const b = Buffer.from(wert.slice(PREFIX.length), 'base64');
  const d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}

/** IBAN in den Bankverbindungen der Lohnparameter */
type MitBank = { bank?: { iban?: string }[] };
export const bankVerschluesseln = <T extends MitBank>(d: T): T => (Array.isArray(d.bank) ? { ...d, bank: d.bank.map((b) => ({ ...b, iban: verschluesseln(b.iban ?? '') })) } : d);
export const bankEntschluesseln = <T extends MitBank>(d: T): T => (Array.isArray(d.bank) ? { ...d, bank: d.bank.map((b) => ({ ...b, iban: entschluesseln(b.iban) })) } : d);
