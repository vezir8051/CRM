/* Schritt 4c: Netz-Zugang des Desktop-Servers mit der echten API. Verschlüsselt, nur verbundene PCs, Kopplung mit Code. */
import { execSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { connect } from 'node:net';
import type { Duplex } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { codeNeu, codeNormal, codeSchluessel, codeZeigen, handschlag, koppeln, pcSchluessel, standVon, tunnel } from './kopplung';
import { netzStarten, type TorMeldung } from './tor';

let app: FastifyInstance;
let tor: Awaited<ReturnType<typeof netzStarten>>;
let lokal = 0;
const pcGeheim = randomBytes(32);
const ALT = randomUUID(); // ein PC, der beim Start schon verbunden ist
const meldungen: TorMeldung[] = [];
const PW = () => process.env.SEED_PASSWORD!;
const ordner = new URL('../..', import.meta.url).pathname;

/** Eine HTTP-Anfrage über eine fertige Verbindung (roh oder verschlüsselt) */
function anfrage(s: Duplex, methode: string, pfad: string, body?: object, kopf: Record<string, string> = {}): Promise<{ status: number; text: string; json: () => unknown }> {
  return new Promise((ok, fehler) => {
    const daten = body ? JSON.stringify(body) : '';
    let roh = '';
    s.on('data', (d: Buffer) => { roh += d.toString('utf8'); });
    s.on('error', fehler);
    s.on('close', () => {
      const text = roh.slice(roh.indexOf('\r\n\r\n') + 4);
      ok({ status: Number(roh.slice(9, 12)), text, json: () => JSON.parse(text) });
    });
    s.write(`${methode} ${pfad} HTTP/1.1\r\nhost: server\r\nconnection: close\r\nx-requested-with: crm\r\n${Object.entries(kopf).map(([k, v]) => `${k}: ${v}\r\n`).join('')}${daten ? `content-type: application/json\r\ncontent-length: ${Buffer.byteLength(daten)}\r\n` : ''}\r\n${daten}`);
  });
}
const klartext = () => new Promise<Duplex>((ok, fehler) => { const s = connect(tor.port, '127.0.0.1', () => ok(s)); s.on('error', fehler); });
const alsPc = (pc: string) => new Promise<Duplex>((ok, fehler) => { const s = tunnel({ host: '127.0.0.1', port: tor.port, pc, schluessel: pcSchluessel(pcGeheim, pc) }); s.once('secureConnect', () => ok(s)); s.once('error', fehler); });
const pruefen = (pc: string, schluessel = pcSchluessel(pcGeheim, pc)) => handschlag({ host: '127.0.0.1', port: tor.port, pc, schluessel });
const codeOeffnen = async (minuten = 10) => { const code = codeNeu(); tor.codeSetzen(await codeSchluessel(code), Date.now() + minuten * 60_000); return code; };
const koppelnMit = (code: string, name = 'TEST-PC (anna)') => koppeln({ host: '127.0.0.1', port: tor.port, code, name });
const eigentuemer = async <T>(fn: (c: pg.Client) => Promise<T>) => {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL_OWNER });
  await c.connect();
  try { return await fn(c); } finally { await c.end(); }
};

beforeAll(async () => {
  execSync('npm run seed', { cwd: ordner, stdio: 'ignore' });
  const { buildApp } = await import('../app');
  app = await buildApp();
  await app.listen({ port: 0, host: '127.0.0.1' });
  lokal = (app.server.address() as { port: number }).port;
  tor = await netzStarten(app, { port: 0, host: '127.0.0.1', pcs: [ALT], pcGeheim, serverId: randomUUID(), serverName: 'TEST-SERVER', melden: (m) => meldungen.push(m), ersteMs: 1500 });
});
afterAll(async () => {
  await tor.schliessen();
  await app.close();
  const { pool } = await import('../db/client');
  await pool.end();
});

describe('Code', () => {
  it('Form: 10 Zeichen, Anzeige mit Strich, Eingabe verzeiht Kleinschreibung und verwechselte Zeichen', async () => {
    const c = codeNeu();
    expect(c).toMatch(/^[0-9A-HJKMNP-TV-Z]{10}$/);
    expect(codeZeigen('K7QM3XTD9P')).toBe('K7QM3-XTD9P');
    expect(codeNormal(' k7qm3-xtd9p ')).toBe('K7QM3XTD9P');
    expect(codeNormal('O1IL0-AAAAA')).toBe('01110AAAAA');
    expect([codeNormal('K7QM3-XTD9'), codeNormal('K7QM3-XTD9PP'), codeNormal('K7QM3-XTD9U'), codeNormal(''), codeNormal(null)]).toEqual([null, null, null, null, null]);
    // fester Prüfwert: Client und Server (auch verschiedene Versionen von Node) müssen denselben Schlüssel ableiten
    expect((await codeSchluessel('0123456789')).toString('hex')).toBe('88b50e7418590c930f17a7ea1b88afe571620737c863d5450658d4733d0ad7ec');
    // ebenso der Schlüssel eines PCs: Ändert sich die Ableitung, erkennt der Server nach einem Update keinen PC mehr
    expect(pcSchluessel(Buffer.alloc(32, 7), '00000000-0000-4000-8000-000000000001').toString('hex')).toBe('996a09446427a963b7d6f0067cb44b7054d4031a4cecdcc5b0fcb00bf1d429c8');
    expect([standVon({ code: 'ERR_SSL_TLSV1_ALERT_UNKNOWN_PSK_IDENTITY' }), standVon({ code: 'ERR_SSL_WRONG_VERSION_NUMBER' }), standVon({ code: 'ECONNREFUSED' }), standVon(null)]).toEqual(['unbekannt', 'fremd', 'weg', 'weg']);
  });
});

describe('Netz-Zugang', () => {
  it('Klartext kommt nie zur API: feste Antworten, keine Anmeldung, keine Daten', async () => {
    const health = await anfrage(await klartext(), 'GET', '/api/health');
    expect(health.status).toBe(200);
    expect(health.json()).toEqual({ ok: true, kopplung: 1 });
    const login = await anfrage(await klartext(), 'POST', '/api/login', { email: 'adm@example.com', passwort: PW() });
    expect(login.status).toBe(426);
    expect(login.text).toContain('neue Version');
    expect(login.text).not.toContain('sid');
    const seite = await anfrage(await klartext(), 'GET', '/', undefined, { accept: 'text/html' });
    expect(seite.status).toBe(426);
    expect(seite.text).toContain('<h2');
  });

  it('verbundener PC: verschlüsselt zur API, Anmeldung geht, die Quelle ist der PC', async () => {
    expect((await pruefen(ALT)).stand).toBe('ok');
    const me = await anfrage(await alsPc(ALT), 'GET', '/api/me');
    expect(me.status).toBe(401); // die API antwortet (nicht angemeldet)
    const falsch = await anfrage(await alsPc(ALT), 'POST', '/api/login', { email: 'vha@example.com', passwort: 'falsch-falsch' });
    expect(falsch.status).toBe(401);
    const quelle = await eigentuemer(async (c) => (await c.query("SELECT quelle FROM login_attempt WHERE user_id = (SELECT id FROM app_user WHERE email = 'vha@example.com') ORDER BY id DESC LIMIT 1")).rows[0]?.quelle as string);
    expect(quelle).toBe(`pc:${ALT}`);
    const gut = await anfrage(await alsPc(ALT), 'POST', '/api/login', { email: 'vha@example.com', passwort: PW() });
    expect(gut.status).toBe(200);
  });

  it('Sperre zählt pro verbundenem PC; der Server-PC selbst bleibt «lokal» und benutzbar', async () => {
    for (let i = 0; i < 5; i++) await anfrage(await alsPc(ALT), 'POST', '/api/login', { email: 'lbr@example.com', passwort: `falsch-falsch-${i}` });
    expect((await anfrage(await alsPc(ALT), 'POST', '/api/login', { email: 'lbr@example.com', passwort: PW() })).status).toBe(401);
    const eigenes = await fetch(`http://127.0.0.1:${lokal}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'crm' }, body: JSON.stringify({ email: 'lbr@example.com', passwort: PW() }) });
    expect(eigenes.status).toBe(200);
    const quellen = await eigentuemer(async (c) => (await c.query("SELECT DISTINCT quelle FROM login_attempt WHERE NOT ok AND user_id = (SELECT id FROM app_user WHERE email = 'lbr@example.com')")).rows.map((r) => r.quelle as string));
    expect(quellen).toEqual([`pc:${ALT}`]);
  });

  it('unbekannter PC und falscher Schlüssel werden abgewiesen, die API sieht nichts davon', async () => {
    const fremd = randomUUID();
    expect((await pruefen(fremd)).stand).toBe('unbekannt');
    expect((await pruefen(ALT, randomBytes(32))).stand).toBe('fremd');
    expect((await pruefen('neu', randomBytes(32))).stand).toBe('unbekannt'); // kein Code offen
    await expect(alsPc(fremd)).rejects.toThrow();
  });

  it('stumme und halbe Verbindungen werden getrennt, der Zugang bleibt benutzbar', async () => {
    const stumm = await klartext();
    const zu = new Promise((ok) => stumm.on('close', ok));
    await zu; // nach der Frist für das erste Byte
    expect((await pruefen(ALT)).stand).toBe('ok');
  }, 10000);

  it('Klartext: Wer nach der festen Antwort nicht schliesst, wird getrennt (zählt nicht für immer zur Grenze pro Adresse)', async () => {
    // allowHalfOpen: Diese Gegenstelle schliesst von sich aus nie, auch nicht nach dem Ende vom Server
    const halter = await Promise.all(Array.from({ length: 32 }, () => new Promise<Duplex>((ok, fehler) => { const s = connect({ port: tor.port, host: '127.0.0.1', allowHalfOpen: true }, () => ok(s)); s.on('error', fehler); })));
    const antworten = Promise.all(halter.map((s) => new Promise<number>((ok) => { let text = ''; s.on('data', (d: Buffer) => { text += d.toString('latin1'); if (text.includes('\r\n\r\n')) ok(Number(text.slice(9, 12))); }); })));
    for (const s of halter) s.write('GET / HTTP/1.1\r\nhost: server\r\n\r\n');
    expect(new Set(await antworten)).toEqual(new Set([426]));
    expect((await pruefen(ALT)).stand).toBe('weg'); // die Grenze pro Adresse ist erreicht
    await new Promise((ok) => setTimeout(ok, 2600));
    expect((await pruefen(ALT)).stand).toBe('ok'); // der Server hat die gehaltenen Verbindungen selbst getrennt
    for (const s of halter) s.destroy();
  }, 10000);
});

describe('Kopplung mit Code', () => {
  it('ohne offenen Code und mit falschem Code: keine Kopplung, der richtige Code gilt danach noch', async () => {
    tor.codeSetzen(null, 0);
    expect(await koppelnMit(codeNeu())).toMatchObject({ fehler: 'kein-code' });
    const code = await codeOeffnen();
    for (let i = 0; i < 5; i++) expect(await koppelnMit(codeNeu())).toMatchObject({ fehler: 'code' });
    const antwort = await koppelnMit(code);
    expect('pc' in antwort).toBe(true);
    tor.codeSetzen(null, 0);
  }, 30000);

  it('ganzer Ablauf: Der PC gilt erst nach dem Kontroll-Aufbau, der Code ist dann verbraucht', async () => {
    meldungen.length = 0;
    const code = await codeOeffnen();
    const a = await koppelnMit(code, 'BUERO-2 (anna)\u0007');
    if (!('pc' in a)) throw new Error(`Kopplung gescheitert: ${a.fehler}`);
    expect(a.schluessel.equals(pcSchluessel(pcGeheim, a.pc))).toBe(true);
    expect(a.server.name).toBe('TEST-SERVER');
    expect(meldungen).toEqual([]); // noch nichts gemeldet
    // zweiter Anlauf mit demselben Code (z. B. Verbindung unterbrochen): Der erste gilt dann nicht mehr
    const b = await koppelnMit(code, 'BUERO-2 (anna)');
    if (!('pc' in b)) throw new Error(`Kopplung gescheitert: ${b.fehler}`);
    expect((await pruefen(a.pc, a.schluessel)).stand).toBe('unbekannt');
    expect((await pruefen(b.pc, b.schluessel)).stand).toBe('ok'); // Kontroll-Aufbau
    expect(meldungen).toEqual([{ art: 'pc-neu', id: b.pc, name: 'BUERO-2 (anna)' }]);
    expect(await koppelnMit(code)).toMatchObject({ fehler: 'kein-code' }); // verbraucht
    expect((await anfrage(await alsPc(b.pc), 'GET', '/api/me')).status).toBe(401); // arbeitet
  }, 30000);

  it('abgelaufener Code gilt nicht', async () => {
    const code = codeNeu();
    tor.codeSetzen(await codeSchluessel(code), Date.now() - 1000);
    expect(await koppelnMit(code)).toMatchObject({ fehler: 'kein-code' });
  });

  it('auf der Kopplungs-Verbindung gibt es keine API', async () => {
    const code = await codeOeffnen();
    const s = tunnel({ host: '127.0.0.1', port: tor.port, pc: 'neu', schluessel: await codeSchluessel(code) });
    await new Promise((ok, fehler) => { s.once('secureConnect', ok); s.once('error', fehler); });
    const antwort = await anfrage(s, 'GET', '/api/health').catch(() => ({ status: 0, text: '' }));
    expect(antwort.text).not.toContain('"ok":true}');
    expect(antwort.status).not.toBe(200);
    tor.codeSetzen(null, 0);
  });

  it('entfernen: offene Verbindungen enden sofort, neue Aufbauten werden abgewiesen, andere PCs arbeiten weiter', async () => {
    const code = await codeOeffnen();
    const a = await koppelnMit(code, 'WEG-PC');
    if (!('pc' in a)) throw new Error(`Kopplung gescheitert: ${a.fehler}`);
    expect((await pruefen(a.pc, a.schluessel)).stand).toBe('ok');
    const offen = await alsPc(a.pc);
    const getrennt = new Promise((ok) => offen.on('close', ok));
    tor.pcWeg(a.pc);
    await getrennt;
    expect((await pruefen(a.pc, a.schluessel)).stand).toBe('unbekannt');
    expect((await pruefen(ALT)).stand).toBe('ok');
  }, 30000);
});
