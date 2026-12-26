// Bausteine für die kalte Kopie des Datenbank-Ordners (PostgreSQL 16): Die Datenbank ist dabei gestoppt.
// Eine Kopie bei laufender Datenbank startet zwar, ist aber still beschädigt. Darum wird der saubere Stopp hier
// hart geprüft (Zustandsfeld in global/pg_control), nicht angenommen.
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { mkdir, open } from 'node:fs/promises';
import { join } from 'node:path';

// CRC-32C (Castagnoli), wie PostgreSQL es für pg_control verwendet
const TABELLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0x82f63b78 : c >>> 1;
  TABELLE[i] = c >>> 0;
}
export function crc32c(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = TABELLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const KONTROLL_VERSION = 1300; // PostgreSQL 13 bis 16
const CRC_STELLE = 288; // Prüfsumme über die Bytes davor
const ZUSTAND = ['startet', 'sauber gestoppt', 'gestoppt (Wiederherstellung)', 'wird gestoppt', 'Wiederherstellung nach Absturz', 'Wiederherstellung', 'in Betrieb'];

/** Liest global/pg_control. Wirft, wenn Grösse, Version oder Prüfsumme nicht stimmen. */
export function kontrolle(ordner) {
  const b = readFileSync(join(ordner, 'global', 'pg_control'));
  if (b.length !== 8192) throw new Error(`pg_control: Grösse ${b.length}`);
  const version = b.readUInt32LE(8);
  if (version !== KONTROLL_VERSION) throw new Error(`pg_control: Version ${version} (erwartet ${KONTROLL_VERSION})`);
  if (crc32c(b.subarray(0, CRC_STELLE)) !== b.readUInt32LE(CRC_STELLE)) throw new Error('pg_control: Prüfsumme falsch');
  const zustand = b.readUInt32LE(16);
  return {
    systemId: b.readBigUInt64LE(0).toString(), kontrollVersion: version, katalogVersion: b.readUInt32LE(12),
    zustand: ZUSTAND[zustand] ?? `unbekannt (${zustand})`, sauberGestoppt: zustand === 1,
  };
}

/** Darf dieser Ordner kalt kopiert werden? Liefert '' oder den Grund, warum nicht. */
export function kaltBereit(ordner) {
  try {
    if (!existsSync(join(ordner, 'PG_VERSION'))) return 'kein Datenbank-Ordner (PG_VERSION fehlt)';
    if (existsSync(join(ordner, 'postmaster.pid'))) return 'die Datenbank läuft noch oder ist abgestürzt (postmaster.pid)';
    const k = kontrolle(ordner);
    return k.sauberGestoppt ? '' : `die Datenbank ist nicht sauber gestoppt (${k.zustand})`;
  } catch (e) {
    return e.message;
  }
}

/** Hauptversion der Datenbank im Ordner, z. B. «16» */
export const pgVersion = (ordner) => readFileSync(join(ordner, 'PG_VERSION'), 'utf8').trim();

// Diese zwei Dateien gehören zum laufenden Programm, nicht zu den Daten: nie kopieren, nie sichern
export const nurLaufzeit = (pfad) => pfad === 'postmaster.pid' || pfad === 'postmaster.opts';

/** Alle Einträge unter einem Ordner (relativ, mit «/»), Ordner vor ihrem Inhalt, feste Reihenfolge.
 *  Leere Ordner zählen mit: Ohne sie startet PostgreSQL nicht. Alles andere als Datei oder Ordner bricht ab. */
export function baum(ordner, rel = '', liste = []) {
  const namen = readdirSync(join(ordner, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const e of namen) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (nurLaufzeit(r)) continue;
    if (e.isDirectory()) { liste.push({ pfad: r, art: 'ordner', groesse: 0 }); baum(ordner, r, liste); }
    else if (e.isFile()) liste.push({ pfad: r, art: 'datei', groesse: lstatSync(join(ordner, r)).size });
    else throw new Error(`Unerwarteter Eintrag im Datenbank-Ordner (Verknüpfung?): ${r}`);
  }
  return liste;
}

export const summe = (liste) => liste.reduce((s, e) => s + e.groesse, 0);

/** Windows gibt Dateien manchmal spät frei (Virenscanner, Suchindex): bei «belegt» kurz warten und nochmals */
export async function mitGeduld(tun, versuche = 40, pause = 250) {
  for (let i = 0; ; i++) {
    try { return await tun(); } catch (e) {
      if (i >= versuche || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      await new Promise((r) => setTimeout(r, pause));
    }
  }
}

/** Ordner auf den Datenträger zwingen. Unter Windows geht das für Ordner nicht: dann ohne. */
export async function ordnerSichern(pfad) {
  let h;
  try { h = await open(pfad, 'r'); } catch { return; }
  try { await h.sync(); } catch { /* Windows */ } finally { await h.close(); }
}

/** Datenbank-Ordner (sauber gestoppt) an einen NEUEN Ort kopieren. Jede Datei wird auf den Datenträger gezwungen,
 *  danach zurückgelesen und mit der Quelle verglichen. Das Ziel darf es noch nicht geben. */
export async function kopieren(quelle, ziel, melden = () => {}) {
  const grund = kaltBereit(quelle);
  if (grund) throw new Error(`Kopieren nicht möglich: ${grund}`);
  const liste = baum(quelle);
  const alles = summe(liste) || 1;
  await mkdir(ziel, { mode: 0o700 }); // wirft, wenn es das Ziel schon gibt
  const puffer = Buffer.allocUnsafe(1 << 20);
  let fertig = 0;
  for (const e of liste) {
    const nach = join(ziel, e.pfad);
    if (e.art === 'ordner') { await mkdir(nach, { mode: 0o700 }); continue; }
    const von = await mitGeduld(() => open(join(quelle, e.pfad), 'r'));
    const hash = createHash('sha256');
    try {
      const aus = await open(nach, 'wx', 0o600);
      try {
        for (let rest = e.groesse; rest > 0;) {
          const { bytesRead } = await von.read(puffer, 0, Math.min(rest, puffer.length), null);
          if (bytesRead <= 0) throw new Error(`Datei ist kürzer als erwartet: ${e.pfad}`);
          hash.update(puffer.subarray(0, bytesRead));
          await aus.write(puffer, 0, bytesRead);
          rest -= bytesRead;
          fertig += bytesRead;
        }
        if ((await von.read(puffer, 0, 1, null)).bytesRead !== 0) throw new Error(`Datei hat sich verändert: ${e.pfad}`);
        await aus.sync();
      } finally { await aus.close(); }
    } finally { await von.close(); }
    // Zurücklesen: stimmt die Kopie?
    const kopie = createHash('sha256');
    const wieder = await open(nach, 'r');
    try {
      for (;;) {
        const { bytesRead } = await wieder.read(puffer, 0, puffer.length, null);
        if (bytesRead <= 0) break;
        kopie.update(puffer.subarray(0, bytesRead));
      }
    } finally { await wieder.close(); }
    if (hash.digest('hex') !== kopie.digest('hex')) throw new Error(`Die Kopie stimmt nicht mit der Quelle überein: ${e.pfad}`);
    melden(fertig / alles);
  }
  for (const e of [...liste].reverse()) if (e.art === 'ordner') await ordnerSichern(join(ziel, e.pfad));
  await ordnerSichern(ziel);
  const nachher = kaltBereit(ziel);
  if (nachher) throw new Error(`Die Kopie ist nicht in Ordnung: ${nachher}`);
  return { eintraege: liste.length, bytes: summe(liste) };
}
