// Liste der verbundenen PCs (liegt beim Server-PC in der Datei «schluessel»): Form prüfen, Regel beim Einspielen.
// Ohne Abhängigkeiten: so lässt es sich schnell testen.
const NUMMER = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const MAX_PCS = 50;

/** Geheimnis, aus dem die Schlüssel der PCs entstehen: 32 Bytes als Base64 */
export const geheimGut = (text) => typeof text === 'string' && /^[A-Za-z0-9+/]{43}=$/.test(text);

/** Liste aufräumen: nur gültige Einträge, keine Doppelten, höchstens 50. Nie Fehler werfen (die Datei kann alt sein). */
export function pcsAus(roh) {
  const gesehen = new Set();
  const liste = [];
  for (const e of Array.isArray(roh) ? roh : []) {
    if (!e || typeof e.id !== 'string' || !NUMMER.test(e.id) || gesehen.has(e.id)) continue;
    gesehen.add(e.id);
    liste.push({
      id: e.id,
      name: String(e.name ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 60) || 'PC',
      am: typeof e.am === 'string' && !Number.isNaN(Date.parse(e.am)) ? e.am : null,
      visum: String(e.visum ?? '').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 10),
    });
    if (liste.length >= MAX_PCS) break;
  }
  return liste;
}

/** Welche Liste gilt nach dem Einspielen einer Sicherung? Geheimnis und Liste gehören immer zusammen.
 *  - «Dieser PC ersetzt den Server» (ersetzt): aus der Sicherung, damit die verbundenen PCs den Ersatz erkennen.
 *  - Sicherung des eigenen Servers, hier ist kein PC verbunden UND das Geheimnis ist hier ein anderes (die Schlüssel gingen
 *    verloren, z. B. nach «Ohne diese Daten starten»): aus der Sicherung. Bei gleichem Geheimnis hat die Administration die
 *    PCs entfernt: Dann bleibt die Liste leer.
 *  - Sonst bleibt die heutige Liste: Ein entfernter PC kommt mit einer alten Sicherung nicht zurück.
 *  Sicherungen vor Version 0.6.0 haben keine Liste: Dann bleibt immer die heutige. */
export function pcsNachEinspielen({ aktuell, sicherung, ersetzt, eigeneKennung }) {
  const heute = { pcGeheim: aktuell?.pcGeheim, pcs: pcsAus(aktuell?.pcs), ausSicherung: false };
  if (!geheimGut(sicherung?.pcGeheim)) return heute;
  const ausSicherung = { pcGeheim: sicherung.pcGeheim, pcs: pcsAus(sicherung.pcs), ausSicherung: true };
  if (ersetzt) return ausSicherung;
  if (eigeneKennung && heute.pcs.length === 0 && ausSicherung.pcs.length > 0 && heute.pcGeheim !== ausSicherung.pcGeheim) return ausSicherung;
  return heute;
}
