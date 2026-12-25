// Suche im Büronetz: Der Server antwortet auf eine Rundfrage (UDP). So finden ihn die anderen PCs ohne Tippen.
// Die Antwort ist kein Echtheitsnachweis: Vor echten Daten braucht es die verschlüsselte Verbindung (späterer Schritt).
import { createSocket } from 'node:dgram';
import { networkInterfaces } from 'node:os';

export const SUCH_PORT = 47312;
const FRAGE = 'rapport-crm?';

/** Server: auf Rundfragen antworten. angaben() liefert { id, name, port, version }. Rückgabe: stoppen() */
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

/** Client: Server suchen. nur = nur diesen Rechner fragen. Ergebnis: [{ id, name, adresse, version }], je Server ein Eintrag */
export function suchen(ms = 1500, nur = null) {
  return new Promise((ok) => {
    const gefunden = new Map();
    // Port 0 (beliebig): so fragt Windows auf dem Client nicht nach einer Firewall-Freigabe
    const s = createSocket({ type: 'udp4' });
    let zu = false;
    const fertig = () => { if (zu) return; zu = true; try { s.close(); } catch { /* schon zu */ } ok([...gefunden.values()]); };
    s.on('error', fertig);
    s.on('message', (text, von) => {
      try {
        const a = JSON.parse(text.toString());
        if (a.rapport !== 1 || typeof a.id !== 'string' || !Number.isInteger(a.port) || a.port < 1 || a.port > 65535) return;
        if (gefunden.has(a.id) && von.address.startsWith('127.')) return; // die Netzadresse ist besser als 127.0.0.1
        gefunden.set(a.id, { id: a.id.slice(0, 64), name: String(a.name ?? von.address).slice(0, 60), version: String(a.version ?? '').slice(0, 20), adresse: `http://${von.address}:${a.port}` });
      } catch { /* fremdes Paket */ }
    });
    s.bind(0, '0.0.0.0', () => {
      try { s.setBroadcast(true); } catch { /* dann nur direkte Anfragen */ }
      for (const ziel of nur ? [nur] : ziele()) s.send(FRAGE, SUCH_PORT, ziel, () => {});
      setTimeout(fertig, ms);
    });
  });
}
