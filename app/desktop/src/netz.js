// Suche im Büronetz: Der Server antwortet auf eine Rundfrage (UDP). So finden ihn die anderen PCs ohne Tippen.
// Die Antwort ist kein Echtheitsnachweis, nur ein Wegweiser: Geglaubt wird erst dem verschlüsselten Aufbau mit dem Schlüssel des PCs.
import { createSocket } from 'node:dgram';
import { networkInterfaces } from 'node:os';

export const SUCH_PORT = 47312;
const FRAGE = 'rapport-crm?';

/** Server: auf Rundfragen antworten. angaben() liefert { id, name, port }. Rückgabe: stoppen() */
export function antworter(angaben, melden = () => {}) {
  let s = null;
  let neu = null;
  let aus = false;
  const starten = () => {
    s = createSocket({ type: 'udp4', reuseAddr: false });
    // Fehler (z. B. Port belegt) dürfen das Programm nie beenden: später nochmals versuchen
    s.on('error', (e) => { melden(`Netzsuche: ${e.message}`); try { s.close(); } catch { /* schon zu */ } if (!aus) neu = setTimeout(starten, 5000); });
    s.on('message', (text, von) => {
      if (text.toString() !== FRAGE) return;
      try { s.send(JSON.stringify({ rapport: 1, ...angaben() }), von.port, von.address, () => {}); } catch { /* Socket gerade zu */ }
    });
    s.bind(SUCH_PORT, '0.0.0.0');
  };
  starten();
  return () => { aus = true; clearTimeout(neu); try { s.close(); } catch { /* schon zu */ } };
}

/** Alle Adressen, an die die Rundfrage geht: jedes Netz dieses PCs einzeln (wichtig bei Docker, WSL, VPN) */
function ziele() {
  const z = new Set(['255.255.255.255', '127.0.0.1']);
  for (const liste of Object.values(networkInterfaces())) {
    for (const n of liste ?? []) {
      if (n.family !== 'IPv4' || n.internal || n.address.startsWith('169.254.') || n.netmask === '255.255.255.255') continue;
      const a = n.address.split('.').map(Number);
      const m = n.netmask.split('.').map(Number);
      z.add(a.map((x, i) => x | (~m[i] & 255)).join('.'));
    }
  }
  return [...z];
}

/** Client: Server suchen. nur = nur diesen Rechner fragen.
 *  Ergebnis: [{ id, name, adresse, adressen, version, mehrdeutig }], je Server ein Eintrag. mehrdeutig = dieselbe Kennung
 *  meldet sich von verschiedenen Adressen: dann darf niemand von selbst wählen. adressen = alle Adressen, die sich mit
 *  dieser Kennung gemeldet haben (höchstens 8): Der Aufrufer prüft sie mit dem Schlüssel des PCs. */
export function suchen(ms = 1500, nur = null) {
  return new Promise((ok) => {
    const gefunden = new Map();
    // Eigene Adressen: Antwortet der Server von diesem PC selbst (mehrere Netzkarten), ist das kein Widerspruch
    const eigene = new Set(Object.values(networkInterfaces()).flat().filter((n) => n?.family === 'IPv4').map((n) => n.address));
    // Port 0 (beliebig): so fragt Windows auf dem Client nicht nach einer Firewall-Freigabe
    const s = createSocket({ type: 'udp4' });
    let zu = false;
    const fertig = () => { if (zu) return; zu = true; try { s.close(); } catch { /* schon zu */ } ok([...gefunden.values()]); };
    s.on('error', fertig);
    s.on('message', (text, von) => {
      try {
        const a = JSON.parse(text.toString());
        if (a.rapport !== 1 || typeof a.id !== 'string' || !Number.isInteger(a.port) || a.port < 1 || a.port > 65535) return;
        const id = a.id.slice(0, 64);
        const eintrag = { id, name: String(a.name ?? von.address).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 60) || von.address, version: String(a.version ?? '').slice(0, 20), adresse: `http://${von.address}:${a.port}`, mehrdeutig: false };
        const alt = gefunden.get(id);
        if (!alt) { eintrag.adressen = [eintrag.adresse]; gefunden.set(id, eintrag); return; }
        if (alt.adresse === eintrag.adresse || von.address.startsWith('127.')) return; // gleiche Antwort nochmals, oder derselbe PC über 127.0.0.1
        if (alt.adresse.startsWith('http://127.')) { eintrag.adressen = [eintrag.adresse]; gefunden.set(id, eintrag); return; } // die Netzadresse ist besser als 127.0.0.1
        if (eigene.has(von.address) && eigene.has(new URL(alt.adresse).hostname)) return; // beide Antworten kommen von diesem PC
        alt.mehrdeutig = true; // die erste Antwort bleibt stehen, eine spätere überschreibt sie nie
        if (!alt.adressen.includes(eintrag.adresse) && alt.adressen.length < 8) alt.adressen.push(eintrag.adresse); // ein anderes Gerät mit derselben Kennung
      } catch { /* fremdes Paket */ }
    });
    s.bind(0, '0.0.0.0', () => {
      try { s.setBroadcast(true); } catch { /* dann nur direkte Anfragen */ }
      for (const ziel of nur ? [nur] : ziele()) s.send(FRAGE, SUCH_PORT, ziel, () => {});
      setTimeout(fertig, ms);
    });
  });
}
