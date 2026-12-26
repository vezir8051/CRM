/* Netz-Zugang des Desktop-Servers: Hier kommen die anderen PCs im Büro an, verschlüsselt und nur, wenn sie verbunden
   (gekoppelt) sind. Fastify selbst hört daneben nur auf 127.0.0.1 (das Fenster des Server-PCs).
   Ablauf pro Verbindung: Erstes Byte ansehen. TLS → Aufbau mit dem Schlüssel des PCs, danach geht die Verbindung als
   gewöhnliche HTTP-Verbindung an Fastify; die Quelle «pc:<Nummer>» hängt am Socket (für die Sperre nach Fehlversuchen).
   Klartext → nie zur API, nur eine feste Antwort («neue Version nötig»).
   Die Liste der PCs gehört dem Hauptprogramm (Datei «schluessel»). Dieser Teil bekommt sie beim Start und hört auf
   Meldungen: neuer Code, PC entfernt. Er meldet zurück: neuer PC verbunden. */
import { constants, randomUUID } from 'node:crypto';
import { createServer as netServer, type Socket } from 'node:net';
import { createServer as tlsServer, type TLSSocket } from 'node:tls';
import type { FastifyInstance } from 'fastify';
import { KENNUNG, MAX_PCS, TLS_WAHL, pcSchluessel } from './kopplung';

/** Am Socket einer Verbindung über den Netz-Zugang: woher sie kommt («pc:<Nummer>») */
export const QUELLE = Symbol.for('rapport.quelle');
const PC = Symbol('pc');
const KOPPLUNG = Symbol('kopplung');
/** Verbindungen einer Adresse, die sich noch nicht ausgewiesen haben (ein Gerät soll den Zugang nicht verstopfen) */
const MAX_OFFEN_PRO_ADRESSE = 32;

interface OffenerCode { psk: Buffer; bis: number; vor: { id: string; name: string } | null }
type Markiert = TLSSocket & { [PC]?: string; [KOPPLUNG]?: OffenerCode; [QUELLE]?: string };
export type TorMeldung = { art: 'pc-neu'; id: string; name: string };

export interface NetzWahl {
  port: number;
  host?: string;
  /** Nummern der verbundenen PCs */
  pcs: string[];
  /** Geheimnis, aus dem die Schlüssel der PCs entstehen */
  pcGeheim: Buffer;
  serverId: string;
  serverName: string;
  melden?: (m: TorMeldung) => void;
  /** Frist für das erste Byte einer Verbindung */
  ersteMs?: number;
}

export async function netzStarten(app: FastifyInstance, { port, host = '0.0.0.0', pcs, pcGeheim, serverId, serverName, melden = () => {}, ersteMs = 5000 }: NetzWahl) {
  const bekannt = new Map<string, Set<TLSSocket>>(pcs.map((id) => [id, new Set<TLSSocket>()])); // Nummer → offene Verbindungen
  let offen: OffenerCode | null = null;
  const wartend = new Map<string, Set<number>>(); // Adresse → Ports der Verbindungen, die sich noch nicht ausgewiesen haben
  let abgelehnt = 0;
  const gilt = (c: OffenerCode | null): c is OffenerCode => !!c && c === offen && Date.now() <= c.bis;

  const tlsTeil = tlsServer({
    ...TLS_WAHL,
    secureOptions: constants.SSL_OP_NO_TICKET, // keine Wiederaufnahme: Jeder Aufbau beweist den Schlüssel neu
    handshakeTimeout: 10000,
    pskCallback: (s, kennung) => {
      const m = s as Markiert;
      if (kennung === 'neu') {
        if (!gilt(offen)) return null;
        m[KOPPLUNG] = offen;
        return offen.psk;
      }
      if (!KENNUNG.test(kennung)) return null;
      // bekannt, oder die vorläufige Nummer des PCs, der gerade mit dem offenen Code koppelt
      if (!bekannt.has(kennung) && !(gilt(offen) && offen.vor?.id === kennung)) return null;
      m[PC] = kennung;
      return pcSchluessel(pcGeheim, kennung);
    },
  });
  tlsTeil.on('tlsClientError', (_e, s) => { abgelehnt++; s.destroy(); }); // sonst bleibt ein halber Aufbau offen
  tlsTeil.on('secureConnection', (s: Markiert) => {
    s.on('error', () => {});
    if (s.isSessionReused()) return s.destroy(); // nie eine Verbindung ohne frischen Beweis des Schlüssels
    const code = s[KOPPLUNG];
    if (code) return gilt(code) ? koppeln(s, code) : s.destroy(); // nur das Kopplungs-Gespräch, nie zur API
    const id = s[PC];
    if (!id) return s.destroy();
    if (gilt(offen) && offen.vor?.id === id) {
      // Der neue PC hat seinen Schlüssel bewiesen: Erst jetzt gilt er, und der Code ist verbraucht
      const { name } = offen.vor;
      offen = null;
      bekannt.set(id, new Set());
      melden({ art: 'pc-neu', id, name });
    }
    const sockets = bekannt.get(id);
    if (!sockets) return s.destroy(); // zwischen Herausgabe des Schlüssels und Abschluss entfernt
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
    s[QUELLE] = `pc:${id}`;
    ausgewiesen(s.remoteAddress, s.remotePort);
    return app.server.emit('connection', s);
  });

  function koppeln(s: TLSSocket, code: OffenerCode) {
    let text = '';
    const zeit = setTimeout(() => s.destroy(), 5000);
    // Die 5 Sekunden gelten bis zum Schluss: Wer nach der Antwort nicht schliesst, wird getrennt
    const antwort = (a: object) => { s.removeAllListeners('data'); s.end(`${JSON.stringify({ v: 1, ...a })}\n`); };
    s.on('close', () => clearTimeout(zeit));
    s.on('data', (d: Buffer) => {
      text += d.toString('utf8');
      if (text.length > 1024) return s.destroy();
      if (!text.includes('\n')) return undefined;
      let a: { v?: unknown; name?: unknown } | null;
      try { a = JSON.parse(text.slice(0, text.indexOf('\n'))) as { v?: unknown; name?: unknown } | null; } catch { return s.destroy(); }
      if (a?.v !== 1) return antwort({ ok: false, grund: 'version' });
      if (!gilt(code)) return antwort({ ok: false, grund: 'kein-code' });
      if (bekannt.size >= MAX_PCS) return antwort({ ok: false, grund: 'voll' });
      const name = String(a.name ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 60) || 'PC';
      const id = randomUUID();
      code.vor = { id, name }; // ein früherer, nicht abgeschlossener Anlauf mit diesem Code gilt damit nicht mehr
      return antwort({ ok: true, pc: id, schluessel: pcSchluessel(pcGeheim, id).toString('base64'), server: { id: serverId, name: serverName } });
    });
  }

  // Zählen ohne Interna von Node: Schlüssel sind Adresse und Port der Gegenstelle (gleich am rohen und am TLS-Socket)
  const ausgewiesen = (adresse = '?', hafen = 0) => {
    const menge = wartend.get(adresse);
    if (!menge) return;
    menge.delete(hafen);
    if (!menge.size) wartend.delete(adresse);
  };
  const fest = (status: string, typ: string, inhalt: string) => `HTTP/1.1 ${status}\r\ncontent-type: ${typ}\r\ncontent-length: ${Buffer.byteLength(inhalt)}\r\ncache-control: no-store\r\nconnection: close\r\n\r\n${inhalt}`;
  const TITEL = 'Dieser PC braucht die neue Version von Rapport CRM';
  const SEITE = `<!doctype html><meta charset="utf-8"><title>Rapport CRM</title><body style="font-family:Segoe UI,system-ui,sans-serif;padding:40px;color:#1f2937"><h2 style="color:#176b6b">${TITEL}</h2><p>Der Server arbeitet nur noch über eine verschlüsselte Verbindung. Bitte auf diesem PC die neue Version von Rapport CRM installieren. Danach fragt das Programm einmal nach einem Code vom Server-PC.</p></body>`;

  const tor = netServer((roh: Socket) => {
    const adresse = roh.remoteAddress ?? '?';
    const hafen = roh.remotePort ?? 0;
    const menge = wartend.get(adresse) ?? new Set<number>();
    if (menge.size >= MAX_OFFEN_PRO_ADRESSE) { abgelehnt++; roh.destroy(); return; }
    wartend.set(adresse, menge.add(hafen));
    roh.on('error', () => {});
    let frist = setTimeout(() => roh.destroy(), ersteMs);
    roh.on('close', () => { clearTimeout(frist); ausgewiesen(adresse, hafen); });
    roh.once('readable', () => {
      const b = roh.read(1) as Buffer | null;
      if (!b) { roh.destroy(); return; }
      roh.unshift(b);
      if (b[0] === 0x16) { clearTimeout(frist); tlsTeil.emit('connection', roh); return; } // ab hier gilt handshakeTimeout
      // Klartext auf dem Netz-Zugang: nie zur API. Feste Antwort, damit ein PC mit alter Version weiss, was los ist.
      let kopf = '';
      roh.on('data', (d: Buffer) => {
        kopf += d.toString('latin1');
        if (!kopf.includes('\r\n\r\n') && kopf.length < 8192) return;
        roh.removeAllListeners('data');
        // Nach der festen Antwort ist Schluss, auch wenn die Gegenstelle die Verbindung offen lässt (sonst zählt sie für immer)
        clearTimeout(frist);
        frist = setTimeout(() => roh.destroy(), 2000);
        const zeile = kopf.slice(0, Math.max(0, kopf.indexOf('\r\n')));
        if (/^GET \/api\/health HTTP\/1\.[01]$/.test(zeile)) { roh.end(fest('200 OK', 'application/json', JSON.stringify({ ok: true, kopplung: 1 }))); return; }
        roh.end(/\r\naccept:[^\r\n]*text\/html/i.test(kopf)
          ? fest('426 Upgrade Required', 'text/html; charset=utf-8', SEITE)
          : fest('426 Upgrade Required', 'application/problem+json', JSON.stringify({ status: 426, title: TITEL })));
      });
    });
  });
  tor.maxConnections = 1000;
  await new Promise<void>((ok, fehler) => { tor.once('error', fehler); tor.listen(port, host, () => ok()); });
  // Abgelehnte Aufbauten nicht einzeln protokollieren (ein Störer füllte sonst das Protokoll): alle 10 Minuten eine Zeile, ohne Adresse
  const zaehlen = setInterval(() => { if (abgelehnt) { console.log(`Netz: ${abgelehnt} abgelehnte Verbindungen`); abgelehnt = 0; } }, 10 * 60_000);
  zaehlen.unref();
  const adr = tor.address();
  return {
    port: typeof adr === 'object' && adr ? adr.port : port,
    /** Offenen Code setzen (nur der abgeleitete Schlüssel, nie der Code selbst) oder verwerfen (null) */
    codeSetzen: (psk: Buffer | null, bis: number) => { offen = psk ? { psk, bis, vor: null } : null; },
    /** PC entfernen: Seine offenen Verbindungen enden sofort, neue Aufbauten werden abgewiesen */
    pcWeg: (id: string) => { const s = bekannt.get(id); bekannt.delete(id); for (const x of s ?? []) x.destroy(); },
    schliessen: () => new Promise<void>((ok) => { clearInterval(zaehlen); tor.close(() => ok()); for (const s of bekannt.values()) for (const x of s) x.destroy(); }),
  };
}

/** Im Desktop-Programm: Einstellungen aus der Umgebung (wie DATA_KEY), Meldungen über den Kanal zum Hauptprogramm */
export async function netzFuerDesktop(app: FastifyInstance) {
  const pcs = (JSON.parse(Buffer.from(process.env.PCS ?? '', 'base64').toString('utf8') || '[]') as unknown[]).filter((x): x is string => typeof x === 'string' && KENNUNG.test(x));
  const pcGeheim = Buffer.from(process.env.PC_GEHEIM ?? '', 'base64');
  if (pcGeheim.length !== 32) throw new Error('PC_GEHEIM fehlt oder hat die falsche Länge');
  if (!KENNUNG.test(process.env.SERVER_ID ?? '')) throw new Error('SERVER_ID fehlt');
  const tor = await netzStarten(app, {
    port: Number(process.env.NETZ_PORT), pcs, pcGeheim, serverId: process.env.SERVER_ID!, serverName: (process.env.SERVER_NAME ?? '').slice(0, 60),
    melden: (m) => { process.send?.(m); },
  });
  process.on('message', (m: unknown) => {
    const x = m as { art?: unknown; psk?: unknown; bis?: unknown; id?: unknown } | null;
    if (x?.art === 'code') tor.codeSetzen(typeof x.psk === 'string' ? Buffer.from(x.psk, 'base64') : null, Number(x.bis) || 0);
    if (x?.art === 'pc-weg' && typeof x.id === 'string') tor.pcWeg(x.id);
  });
  console.log(`Netz-Zugang für verbundene PCs auf Port ${tor.port} (verschlüsselt), ${pcs.length} verbundene PCs`);
  return tor;
}
