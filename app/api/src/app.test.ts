import { execSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { type AktuelleSaetze, type Einsatz, EinsatzFelder, ahvEingabe, isAhvNr, isUid, type Kontakt, type Kostenstelle, type Lohndaten, type Teil, type HistoryZeile, type StartZeile, type Vakanz, type VakanzZeile, type BewerbungZeile, type VerlaufZeile, type Kandidat, type KandidatVorschau, type Kunde, type ListEntry, type Me, type FreigabeZeile, type FreigabeErgebnis, type FreigabeHistoryZeile, type StatistikDef, type StatistikErgebnis, type MahnungZeile, type DatenschutzEinstellungen, type LoeschZeile, type ProtokollZeile, KandidatFelder, LohnparameterFelder, LOHN_TEILE } from '@crm/shared';

let app: FastifyInstance;
const PW = () => process.env.SEED_PASSWORD!;
const H = { 'x-requested-with': 'crm' };

async function login(email: string, passwort = PW()) {
  const r = await app.inject({ method: 'POST', url: '/api/login', headers: H, payload: { email, passwort } });
  const c = r.cookies.find((x) => x.name === 'sid');
  return { status: r.statusCode, cookie: c ? `sid=${c.value}` : '' };
}
const get = (cookie: string, url: string) => app.inject({ method: 'GET', url, headers: { cookie } });

beforeAll(async () => {
  execSync('npm run seed', { cwd: new URL('..', import.meta.url).pathname, stdio: 'ignore' });
  const { buildApp } = await import('./app');
  app = await buildApp();
});
afterAll(async () => {
  await app.close();
  const { pool } = await import('./db/client');
  await pool.end();
});

describe('Anmeldung', () => {
  it('falsches Passwort: 401, kein Cookie', async () => {
    const r = await login('vha@example.com', 'falsch-falsch');
    expect(r.status).toBe(401);
    expect(r.cookie).toBe('');
  });
  it('ohne Schutz-Header abgelehnt', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/login', payload: { email: 'vha@example.com', passwort: PW() } });
    expect(r.statusCode).toBe(403);
  });
  it('ohne Sitzung: 401', async () => {
    expect((await get('', '/api/me')).statusCode).toBe(401);
  });
  it('Login, Me mit Fehlversuchen und Rechten', async () => {
    const { cookie } = await login('vha@example.com');
    const me = (await get(cookie, '/api/me')).json() as Me;
    expect(me.user.visum).toBe('VHA');
    expect(me.rechte).not.toContain('lohn.lesen');
    expect(me.login.fehlversuche).toBe(1);
  });
  it('Sperre nach 5 Fehlversuchen: auch das richtige Passwort gilt nicht, die Antwort ist dieselbe wie bei «falsch»', async () => {
    for (let i = 0; i < 5; i++) await login('lbr@example.com', 'falsch-falsch');
    const r = await login('lbr@example.com');
    expect(r.status).toBe(401);
    expect(r.cookie).toBe('');
  });
  it('Logout macht Sitzung ungültig', async () => {
    const { cookie } = await login('sme@example.com');
    await app.inject({ method: 'POST', url: '/api/logout', headers: { ...H, cookie } });
    expect((await get(cookie, '/api/me')).statusCode).toBe(401);
  });
});

describe('Sperre pro Konto und PC', () => {
  // Konto adm kommt in dieser Datei sonst nicht vor. Andere PCs: remoteAddress (ohne Angabe 127.0.0.1 = der Server-PC selbst).
  const ADM = 'adm@example.com';
  const von = (ip: string, email: string, passwort = PW()) => app.inject({ method: 'POST', url: '/api/login', headers: H, payload: { email, passwort }, remoteAddress: ip });
  const eigentuemer = async <T>(fn: (c: pg.Client) => Promise<T>) => {
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL_OWNER });
    await c.connect();
    try { return await fn(c); } finally { await c.end(); }
  };
  const zeilen = (email = ADM) => eigentuemer(async (c) => (await c.query('SELECT ok, quelle FROM login_attempt WHERE user_id = (SELECT id FROM app_user WHERE email = $1) ORDER BY id', [email])).rows as { ok: boolean; quelle: string | null }[]);
  const leeren = () => eigentuemer((c) => c.query('DELETE FROM login_attempt WHERE user_id = (SELECT id FROM app_user WHERE email = $1)', [ADM]));

  it('ein PC sperrt nur sich selbst: andere PCs und der Server-PC melden sich weiter an', async () => {
    await leeren();
    for (let i = 0; i < 5; i++) expect((await von('192.168.1.10', ADM, 'falsch-falsch')).statusCode).toBe(401);
    expect((await von('192.168.1.10', ADM)).statusCode).toBe(401);
    expect((await von('192.168.1.11', ADM)).statusCode).toBe(200);
    expect((await von('127.0.0.1', ADM)).statusCode).toBe(200);
    expect((await von('::ffff:192.168.1.10', ADM)).statusCode).toBe(401); // dieselbe Adresse in anderer Schreibweise
  });

  it('verrät kein Konto: unbekannt, falsch und gesperrt antworten gleich, für unbekannte E-Mails wird nichts gespeichert', async () => {
    await leeren();
    const vorher = await eigentuemer(async (c) => (await c.query('SELECT count(*)::int AS n FROM login_attempt')).rows[0].n as number);
    const unbekannt = [];
    for (let i = 0; i < 6; i++) unbekannt.push(await von('192.168.1.12', 'gibt-es-nicht@example.com', 'falsch-falsch'));
    expect(unbekannt.map((r) => r.statusCode)).toEqual([401, 401, 401, 401, 401, 401]);
    expect(await eigentuemer(async (c) => (await c.query('SELECT count(*)::int AS n FROM login_attempt')).rows[0].n as number)).toBe(vorher);
    const falsch = await von('192.168.1.12', ADM, 'falsch-falsch');
    for (let i = 0; i < 4; i++) await von('192.168.1.12', ADM, 'falsch-falsch');
    const gesperrt = await von('192.168.1.12', ADM);
    expect(gesperrt.statusCode).toBe(401);
    expect(gesperrt.json()).toEqual(falsch.json());
    expect(gesperrt.json()).toEqual(unbekannt[5]!.json());
    for (const r of [falsch, gesperrt, ...unbekannt]) expect(r.cookies).toEqual([]);
  });

  it('viele gleichzeitige Versuche kommen nicht an der Grenze vorbei', async () => {
    await leeren();
    await Promise.all(Array.from({ length: 40 }, (_, i) => von('192.168.1.66', ADM, `falsch-falsch-${i}`)));
    const z = await zeilen();
    expect(z.filter((x) => !x.ok && x.quelle === '192.168.1.66').length).toBe(5);
    expect(z.length).toBe(5);
    expect((await von('192.168.1.66', ADM)).statusCode).toBe(401);
  }, 60000);

  it('Obergrenze pro Konto über alle fremden PCs (Adresse wechseln hilft nicht); der Server-PC bleibt benutzbar', async () => {
    await leeren();
    // Tippfehler am Server-PC zählen nicht in die Obergrenze der anderen PCs
    for (let i = 0; i < 4; i++) await von('127.0.0.1', ADM, 'falsch-falsch');
    for (const ip of ['192.168.1.21', '192.168.1.22', '192.168.1.23', '192.168.1.24']) for (let i = 0; i < 5; i++) await von(ip, ADM, 'falsch-falsch');
    expect((await zeilen()).length).toBe(24);
    expect((await von('192.168.1.25', ADM)).statusCode).toBe(401);
    expect((await von('127.0.0.1', ADM)).statusCode).toBe(200);
    expect((await von('192.168.1.25', 'sme@example.com')).statusCode).toBe(200); // andere Konten sind nicht betroffen
  });

  it('die Sperre dauert 15 Minuten: nach 14 Minuten noch gesperrt, nach 16 Minuten wieder frei', async () => {
    await leeren();
    const alter = (minuten: number) => eigentuemer((c) => c.query("UPDATE login_attempt SET am = now() - make_interval(mins => $2) WHERE user_id = (SELECT id FROM app_user WHERE email = $1)", [ADM, minuten]));
    // Es zählt nur, was nach der letzten Änderung am Konto liegt: Im Test ist das Konto eben erst angelegt worden
    await eigentuemer((c) => c.query("UPDATE app_user SET mutiert_am = now() - interval '1 hour' WHERE email = $1", [ADM]));
    for (let i = 0; i < 5; i++) await von('192.168.1.70', ADM, 'falsch-falsch');
    await alter(14);
    expect((await von('192.168.1.70', ADM)).statusCode).toBe(401);
    await alter(16);
    expect((await von('192.168.1.70', ADM)).statusCode).toBe(200);
  });

  it('Anmeldung und neues Passwort gleichzeitig: Keine Sitzung mit dem alten Passwort überlebt', async () => {
    // Die Administration setzt über die Verwaltung ein neues Passwort für sme, während viele Anmeldungen von sme laufen
    const SME = 'sme@example.com';
    const adm = (await von('127.0.0.1', ADM)).cookies.find((x) => x.name === 'sid')!;
    const sme = await eigentuemer(async (c) => (await c.query('SELECT id, password_hash AS h, mutiert_am AS m FROM app_user WHERE email = $1', [SME])).rows[0] as { id: string; h: string; m: Date });
    try {
      for (let runde = 0; runde < 3; runde++) {
        await eigentuemer((c) => c.query('UPDATE app_user SET password_hash = $2 WHERE id = $1', [sme.id, sme.h]));
        const laeufe = Array.from({ length: 10 }, (_, i) => von(`192.168.${3 + runde}.${i + 1}`, SME));
        await new Promise((r) => setTimeout(r, 20 * runde));
        const neu = await app.inject({ method: 'POST', url: `/api/system/benutzer/${sme.id}/passwort`, headers: { ...H, cookie: `sid=${adm.value}` }, payload: { passwort: `Neues-Passwort-Runde-${runde}` } });
        expect(neu.statusCode).toBe(200);
        const antworten = await Promise.all(laeufe);
        const cookies = antworten.flatMap((r) => r.cookies.filter((x) => x.name === 'sid').map((x) => `sid=${x.value}`));
        for (const cookie of cookies) expect((await get(cookie, '/api/me')).statusCode).toBe(401);
        expect(await eigentuemer(async (c) => (await c.query('SELECT count(*)::int AS n FROM session WHERE user_id = $1', [sme.id])).rows[0].n as number)).toBe(0);
      }
    } finally {
      await eigentuemer(async (c) => {
        await c.query('UPDATE app_user SET password_hash = $2, mutiert_am = $3 WHERE id = $1', [sme.id, sme.h, sme.m]);
        await c.query('DELETE FROM login_attempt WHERE user_id = $1', [sme.id]);
      });
      await leeren();
    }
    expect((await von('127.0.0.1', SME)).statusCode).toBe(200);
  }, 90000);

  it('gesperrtes Konto (nicht aktiv): gleiche Antwort, keine Buchung', async () => {
    await leeren();
    await eigentuemer((c) => c.query('UPDATE app_user SET aktiv = false WHERE email = $1', [ADM]));
    try {
      for (let i = 0; i < 6; i++) expect((await von('192.168.1.30', ADM)).statusCode).toBe(401);
      expect((await zeilen()).length).toBe(0);
    } finally {
      await eigentuemer((c) => c.query('UPDATE app_user SET aktiv = true WHERE email = $1', [ADM]));
    }
    expect((await von('192.168.1.30', ADM)).statusCode).toBe(200);
  });

  it('Adresse: nur beim Fehlversuch gespeichert, nach Erfolg und nach 15 Minuten gelöscht', async () => {
    const { adressenLoeschen, quelleVon, versuchBuchen } = await import('./auth/sperre');
    await leeren();
    await von('192.168.1.40', ADM, 'falsch-falsch');
    await von('127.0.0.1', ADM, 'falsch-falsch');
    await von('192.168.1.40', ADM);
    expect(await zeilen()).toEqual([{ ok: false, quelle: '192.168.1.40' }, { ok: false, quelle: 'lokal' }, { ok: true, quelle: null }]);
    await eigentuemer((c) => c.query("UPDATE login_attempt SET am = now() - interval '16 minutes' WHERE user_id = (SELECT id FROM app_user WHERE email = $1) AND quelle = 'lokal'", [ADM]));
    await adressenLoeschen();
    expect(await zeilen()).toEqual([{ ok: false, quelle: '192.168.1.40' }, { ok: false, quelle: null }, { ok: true, quelle: null }]);
    // Quelle: der Server-PC selbst ist «lokal», auch über seine eigene Netzadresse; ohne Adresse wird abgelehnt und nichts gebucht
    const eigene = Object.values((await import('node:os')).networkInterfaces()).flatMap((n) => n ?? []).find((n) => !n.internal)?.address;
    expect([quelleVon('127.0.0.2'), quelleVon('::1'), quelleVon('::ffff:127.0.0.1'), quelleVon('::ffff:192.168.1.5'), quelleVon(undefined), quelleVon('')]).toEqual(['lokal', 'lokal', 'lokal', '192.168.1.5', null, null]);
    if (eigene) expect(quelleVon(eigene)).toBe('lokal');
    const id = await eigentuemer(async (c) => (await c.query('SELECT id FROM app_user WHERE email = $1', [ADM])).rows[0].id as string);
    expect(await versuchBuchen(id, quelleVon(undefined))).toBeNull();
    expect((await zeilen()).length).toBe(3);
  });

  it('Datenbank: Die App-Rolle kann an einer Buchung nur «ok» und die Adresse ändern, nicht Konto und Zeit', async () => {
    const { pool } = await import('./db/client');
    await expect(pool.query('UPDATE login_attempt SET user_id = NULL')).rejects.toThrow(/permission denied/);
    await expect(pool.query('UPDATE login_attempt SET am = now()')).rejects.toThrow(/permission denied/);
    await leeren();
  });
});

describe('Mandant und Filiale (RLS)', () => {
  it('Berater Zürich sieht nur Zürich, Backoffice alles', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const sme = (await login('sme@example.com')).cookie;
    const a = (await get(vha, '/api/liste/kandidaten')).json() as ListEntry[];
    const b = (await get(sme, '/api/liste/kandidaten')).json() as ListEntry[];
    expect(b.length).toBe(160);
    expect(a.length).toBeGreaterThan(0);
    expect(a.length).toBeLessThan(160);
    const fremd = b.find((x) => !a.some((y) => y.id === x.id))!;
    expect((await get(vha, `/api/kandidat/${fremd.id}/kopf`)).statusCode).toBe(404);
    expect((await get(sme, `/api/kandidat/${fremd.id}/kopf`)).statusCode).toBe(200);
  });
  it('Kontakte nur von sichtbaren Kunden', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const sme = (await login('sme@example.com')).cookie;
    const a = (await get(vha, '/api/liste/kontakte')).json() as ListEntry[];
    const b = (await get(sme, '/api/liste/kontakte')).json() as ListEntry[];
    expect(a.length).toBeLessThan(b.length);
  });
  it('App-Rolle ohne Kontext sieht nichts', async () => {
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    const r = await c.query('select count(*)::int n from candidate');
    await c.end();
    expect(r.rows[0].n).toBe(0);
  });
});

describe('Gespeicherte Suchen und Aktivität', () => {
  it('Suche anlegen, anwenden, nur für eigenen Benutzer, löschen', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const sme = (await login('sme@example.com')).cookie;
    const r = await app.inject({ method: 'POST', url: '/api/suchen', headers: { ...H, cookie: vha }, payload: { liste: 'kandidaten', name: 'Winterthur', kriterien: { ort: 'Winterthur' } } });
    expect(r.statusCode).toBe(200);
    const id = r.json().id as string;
    const l = (await get(vha, `/api/liste/kandidaten?suche=${id}`)).json() as ListEntry[];
    expect(l.length).toBeGreaterThan(0);
    expect((await get(sme, `/api/liste/kandidaten?suche=${id}`)).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `/api/suchen/${id}`, headers: { ...H, cookie: vha } })).statusCode).toBe(200);
  });
  it('Aktivität: speichert mit Visum, Kontakt muss zum Kunden passen', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const kunden = (await get(vha, '/api/liste/kunden')).json() as ListEntry[];
    const alle = (await get((await login('sme@example.com')).cookie, '/api/liste/kontakte')).json() as ListEntry[];
    const fremderKontakt = alle.find((k) => k.customerId !== kunden[0]!.id)!;
    const base = { art: 'Telefon', datum: new Date().toISOString(), kurzinfo: 'Test', customerId: kunden[0]!.id };
    const ok = await app.inject({ method: 'POST', url: '/api/aktivitaet', headers: { ...H, cookie: vha }, payload: base });
    expect(ok.statusCode).toBe(200);
    const bad = await app.inject({ method: 'POST', url: '/api/aktivitaet', headers: { ...H, cookie: vha }, payload: { ...base, contactId: fremderKontakt.id } });
    expect(bad.statusCode).toBe(400);
    const leer = await app.inject({ method: 'POST', url: '/api/aktivitaet', headers: { ...H, cookie: vha }, payload: { art: 'Telefon', datum: base.datum, kurzinfo: 'x' } });
    expect(leer.statusCode).toBe(400);
  });
});

describe('Schritt 2: Kandidat und Kunde', () => {
  const send = (cookie: string, method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, payload?: unknown, extra: Record<string, string> = {}) =>
    app.inject({ method, url, headers: { ...H, cookie, ...extra }, payload: payload as never });
  // Testnummer mit gültiger Prüfziffer (keine reale Person)
  const ahv = Array.from({ length: 10 }, (_, i) => `756.0000.0000.0${i}`).find(isAhvNr)!;

  it('Kandidat erfassen, ändern, Konflikt, ungültige AHV', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const neu = await send(vha, 'POST', '/api/kandidat', { nachname: 'Muster', vorname: 'Erika', geburtsdatum: '1990-05-01', dsgEinwilligung: true });
    expect(neu.statusCode).toBe(200);
    const k = neu.json() as Kandidat;
    expect(k.nr).toBe(7161);
    expect(k.erfasstVisum).toBe('VHA');
    expect(k.dsgVisum).toBe('VHA');
    expect(k.filiale).toBe('Zürich');

    const bad = await send(vha, 'PATCH', `/api/kandidat/${k.id}`, { stand: k.mutiertAm, felder: { ahvNr: '756.1111.1111.10' === ahv ? '756.1' : '756.1111.1111.10' } });
    expect(bad.statusCode).toBe(400);
    const ok = await send(vha, 'PATCH', `/api/kandidat/${k.id}`, { stand: k.mutiertAm, felder: { ahvNr: ahv, ort: 'Winterthur', statusZeitraeume: [{ status: 'Verfügbar', von: '2026-12-01', bis: '' }] } });
    expect(ok.statusCode).toBe(200);
    const k2 = ok.json() as Kandidat;
    expect(k2.ort).toBe('Winterthur');
    expect(k2.geburtsdatum).toBe('1990-05-01');
    // alter Stand → Konflikt
    expect((await send(vha, 'PATCH', `/api/kandidat/${k.id}`, { stand: k.mutiertAm, felder: { ort: 'Bern' } })).statusCode).toBe(409);
    // fremde Filiale nicht änderbar (Sperre aus dem Test oben zuerst aufheben)
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL_OWNER });
    await c.connect();
    await c.query("delete from login_attempt where user_id = (select id from app_user where email = 'lbr@example.com')");
    await c.end();
    const lbr = (await login('lbr@example.com')).cookie;
    expect((await send(lbr, 'PATCH', `/api/kandidat/${k.id}`, { stand: k2.mutiertAm, felder: { ort: 'Bern' } })).statusCode).toBe(404);
  });

  it('Protokoll schreibt Lesen und Ändern ohne Werte', async () => {
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL_OWNER });
    await c.connect();
    const r = await c.query("select aktion, felder from audit_log where tabelle = 'candidate' order by id");
    await c.end();
    const aktionen = r.rows.map((x) => x.aktion);
    expect(aktionen).toContain('erfassen');
    expect(aktionen).toContain('aendern');
    expect(r.rows.find((x) => x.aktion === 'aendern')!.felder).toContain('ahvNr');
    expect(JSON.stringify(r.rows)).not.toContain('756.');
  });

  it('Foto: nur echte Bilder, max. Grösse', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const [k] = (await get(vha, '/api/liste/kandidaten')).json() as ListEntry[];
    const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
    expect((await send(vha, 'PUT', `/api/kandidat/${k!.id}/foto`, png, { 'content-type': 'image/png' })).statusCode).toBe(200);
    expect((await get(vha, `/api/kandidat/${k!.id}/foto`)).headers['content-type']).toBe('image/png');
    expect((await send(vha, 'PUT', `/api/kandidat/${k!.id}/foto`, Buffer.from('<svg/>'), { 'content-type': 'image/png' })).statusCode).toBe(415);
    expect((await send(vha, 'PUT', `/api/kandidat/${k!.id}/foto`, Buffer.from('x'), { 'content-type': 'image/svg+xml' })).statusCode).toBe(415);
    const vs = (await get(vha, `/api/kandidat/${k!.id}/vorschau`)).json() as KandidatVorschau;
    expect(vs.kandidat.hatFoto).toBe(true);
    expect(vs.berufe.length).toBeGreaterThan(0);
  });

  it('History: To Do erledigen, Aktivität löschen', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const [k] = (await get(vha, '/api/liste/kandidaten')).json() as ListEntry[];
    const neu = await send(vha, 'POST', '/api/aktivitaet', { art: 'Sonstiges', datum: new Date().toISOString(), kurzinfo: 'To Do Test', candidateId: k!.id, faelligAm: new Date(Date.now() + 86400000).toISOString() });
    const id = neu.json().id as string;
    let h = (await get(vha, `/api/kandidat/${k!.id}/history`)).json() as HistoryZeile[];
    expect(h.find((x) => x.id === id)!.faelligAm).not.toBeNull();
    expect((await send(vha, 'PATCH', `/api/aktivitaet/${id}`, { erledigt: true })).statusCode).toBe(200);
    expect((await send(vha, 'DELETE', `/api/aktivitaet/${id}`)).statusCode).toBe(200);
    h = (await get(vha, `/api/kandidat/${k!.id}/history`)).json() as HistoryZeile[];
    expect(h.some((x) => x.id === id)).toBe(false);
  });

  it('Kunde erfassen und ändern, Berater muss zum Mandanten gehören', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const r = await send(vha, 'POST', '/api/kunde', { firma: 'Test Muster GmbH', noga: '412000', dienstleistungen: ['Temporär'] });
    expect(r.statusCode).toBe(200);
    const k = r.json() as Kunde;
    expect((await send(vha, 'PATCH', `/api/kunde/${k.id}`, { stand: k.mutiertAm, felder: { noga: 'abc' } })).statusCode).toBe(400);
    expect((await send(vha, 'PATCH', `/api/kunde/${k.id}`, { stand: k.mutiertAm, felder: { beraterId: '00000000-0000-4000-8000-000000000000' } })).statusCode).toBe(400);
    const ok = await send(vha, 'PATCH', `/api/kunde/${k.id}`, { stand: k.mutiertAm, felder: { ort: 'Zürich', zusammenarbeitsvertrag: '2026-01-15' } });
    expect((ok.json() as Kunde).zusammenarbeitsvertrag).toBe('2026-01-15');
  });
});

describe('Teil 2b: Unteransichten', () => {
  const send = (cookie: string, method: 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
    app.inject({ method, url, headers: { ...H, cookie }, payload: payload as never });
  const ersterKandidat = async (cookie: string) => ((await get(cookie, '/api/liste/kandidaten')).json() as ListEntry[])[0]!.id;
  const ersterKunde = async (cookie: string) => ((await get(cookie, '/api/liste/kunden')).json() as ListEntry[])[0]!.id;

  it('UID-Prüfziffer', () => {
    expect(isUid('CHE-123.456.788')).toBe(true);
    expect(isUid('CHE-123.456.789')).toBe(false);
    expect(isUid('123.456.788')).toBe(false);
  });

  it('Qualifikationen mit Berufen speichern, Konflikt, Teil nur über Filiale', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const id = await ersterKandidat(vha);
    const t0 = (await get(vha, `/api/kandidat/${id}/teil/qualifikationen`)).json() as Teil<{ berufe: { id: string; beruf: string }[]; sprachen: unknown[] }>;
    const r = await send(vha, 'PATCH', `/api/kandidat/${id}/teil/qualifikationen`, {
      stand: t0.audit?.mutiertAm ?? null,
      felder: { berufe: [...t0.daten.berufe, { beruf: 'Testberuf', erlernt: true }], sprachen: [{ sprache: 'Deutsch', muendlich: 'C1', schriftlich: 'B2' }] },
    });
    expect(r.statusCode).toBe(200);
    const t1 = r.json() as Teil<{ berufe: { id: string; beruf: string }[]; sprachen: unknown[] }>;
    expect(t1.daten.berufe.length).toBe(t0.daten.berufe.length + 1);
    expect(t1.daten.sprachen).toHaveLength(1);
    expect(t1.audit!.mutiertVisum).toBe('VHA');
    // Beruf entfernen
    const ohne = t1.daten.berufe.filter((b) => b.beruf !== 'Testberuf');
    const r2 = await send(vha, 'PATCH', `/api/kandidat/${id}/teil/qualifikationen`, { stand: t1.audit!.mutiertAm, felder: { berufe: ohne } });
    expect((r2.json() as typeof t1).daten.berufe.map((b) => b.id)).toEqual(ohne.map((b) => b.id));
    // alter Stand oder «nie gespeichert» → Konflikt
    expect((await send(vha, 'PATCH', `/api/kandidat/${id}/teil/qualifikationen`, { stand: t1.audit!.mutiertAm, felder: { ausbildung: 'x' } })).statusCode).toBe(409);
    expect((await send(vha, 'PATCH', `/api/kandidat/${id}/teil/qualifikationen`, { stand: null, felder: { ausbildung: 'x' } })).statusCode).toBe(409);
    // ungültiges Sprachniveau, unbekannter Teil
    expect((await send(vha, 'PATCH', `/api/kandidat/${id}/teil/werdegang`, { stand: null, felder: { pensumVon: 140 } })).statusCode).toBe(400);
    expect((await get(vha, `/api/kandidat/${id}/teil/geheim`)).statusCode).toBe(404);
    // Berater anderer Filiale sieht den Teil nicht
    await new pg.Client({ connectionString: process.env.DATABASE_URL_OWNER }).connect().then(async (c) => {
      await c.query("DELETE FROM login_attempt WHERE user_id = (SELECT id FROM app_user WHERE email = 'lbr@example.com')");
      await c.end();
    });
    const lbr = (await login('lbr@example.com')).cookie;
    expect((await get(lbr, `/api/kandidat/${id}/teil/qualifikationen`)).statusCode).toBe(404);
  });

  it('Lohnparameter, Quellensteuer und Lohndaten nur für Backoffice (API und RLS)', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const sme = (await login('sme@example.com')).cookie;
    const id = await ersterKandidat(vha);
    expect((await get(vha, `/api/kandidat/${id}/teil/lohnparameter`)).statusCode).toBe(403);
    expect((await get(vha, `/api/kandidat/${id}/teil/quellensteuer`)).statusCode).toBe(403);
    expect((await get(vha, `/api/kandidat/${id}/lohndaten`)).statusCode).toBe(403);
    expect((await send(sme, 'PATCH', `/api/kandidat/${id}/teil/lohnparameter`, { stand: null, felder: { bank: [{ lohnart: 'Lohn', bank: 'Testbank', iban: 'CH00 0000 0000 0000 0000 0', lohnsaldo: 'Ja' }] } })).statusCode).toBe(400);
    const ok = await send(sme, 'PATCH', `/api/kandidat/${id}/teil/lohnparameter`, { stand: null, felder: { konfession: 'Testwert', lohnsperre: true } });
    expect(ok.statusCode).toBe(200);
    expect((await send(sme, 'PATCH', `/api/kandidat/${id}/teil/quellensteuer`, { stand: null, felder: { tarif: 'a0n', satz: 4.5 } })).json().daten.tarif).toBe('A0N');

    // RLS: auch mit direktem DB-Zugriff ohne app.lohn keine Lohnzeilen
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    const tenant = (await new pg.Client({ connectionString: process.env.DATABASE_URL_OWNER }).connect().then(async (o) => {
      const r = await o.query('SELECT tenant_id FROM candidate WHERE id = $1', [id]);
      await o.end();
      return r.rows[0].tenant_id as string;
    }));
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.tenant_id', $1, true), set_config('app.user_id', '00000000-0000-4000-8000-000000000000', true), set_config('app.branch_ids', '*', true), set_config('app.lohn', '0', true)", [tenant]);
    const ohne = await c.query("SELECT teil FROM candidate_teil WHERE candidate_id = $1 AND teil IN ('lohnparameter','quellensteuer')", [id]);
    await c.query("SELECT set_config('app.lohn', '1', true)");
    const mit = await c.query("SELECT teil FROM candidate_teil WHERE candidate_id = $1 AND teil IN ('lohnparameter','quellensteuer')", [id]);
    await c.query('ROLLBACK');
    await c.end();
    expect(ohne.rowCount).toBe(0);
    expect(mit.rowCount).toBe(2);

    // Lohndaten: Betrag = Anzahl × Ansatz
    const l = await send(sme, 'POST', `/api/kandidat/${id}/lohndaten`, { lohnart: 'Testlohnart', anzahl: 8.5, ansatz: 32.4, lohnperiode: '2026-12', leistungsjahr: 2026 });
    expect(l.statusCode).toBe(200);
    const ld = l.json() as Lohndaten;
    expect(ld.betrag).toBe(275.4);
    expect(ld.erfasstVisum).toBe('SME');
    const l2 = await send(sme, 'PATCH', `/api/lohndaten/${ld.id}`, { stand: ld.mutiertAm, felder: { anzahl: 10, betrag: null } });
    expect((l2.json() as Lohndaten).betrag).toBe(324);
    // Nur die Anzahl ändert (so sendet es das Web): Betrag rechnet mit, solange er das Produkt war
    const l3 = (await send(sme, 'PATCH', `/api/lohndaten/${ld.id}`, { stand: (l2.json() as Lohndaten).mutiertAm, felder: { anzahl: 20 } })).json() as Lohndaten;
    expect(l3.betrag).toBe(648);
    const l4 = (await send(sme, 'PATCH', `/api/lohndaten/${ld.id}`, { stand: l3.mutiertAm, felder: { betrag: 700 } })).json() as Lohndaten;
    expect((await send(sme, 'PATCH', `/api/lohndaten/${ld.id}`, { stand: l4.mutiertAm, felder: { anzahl: 5 } })).json().betrag).toBe(700);
    expect((await send(sme, 'POST', `/api/kandidat/${id}/lohndaten`, { lohnart: 'x', lohnperiode: '2026-13' })).statusCode).toBe(400);
    expect((await send(sme, 'DELETE', `/api/lohndaten/${ld.id}`)).statusCode).toBe(200);
  });

  it('Kunde: Konditionen mit UID, AGB-Visum, Kontakt erfassen und ändern, Kostenstellen', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const id = await ersterKunde(vha);
    expect((await send(vha, 'PATCH', `/api/kunde/${id}/teil/konditionen`, { stand: null, felder: { uid: 'CHE-123.456.789' } })).statusCode).toBe(400);
    expect((await send(vha, 'PATCH', `/api/kunde/${id}/teil/konditionen`, { stand: null, felder: { uid: 'CHE-123.456.788', zahlungszielTemp: 30 } })).statusCode).toBe(200);
    const so = (await send(vha, 'PATCH', `/api/kunde/${id}/teil/sonstiges`, { stand: null, felder: { agbDatum: '2026-11-30' } })).json() as Teil<{ agbVisum: string }>;
    expect(so.daten.agbVisum).toBe('VHA');

    const k = await send(vha, 'POST', `/api/kunde/${id}/kontakte`, { nachname: 'Testkontakt', anrede: 'Frau', adressatFuer: ['Rechnungen'], linkedin: 'https://www.linkedin.com/in/test' });
    expect(k.statusCode).toBe(200);
    const kt = k.json() as Kontakt;
    expect(kt.nr).toBeGreaterThan(0);
    expect((await send(vha, 'POST', `/api/kunde/${id}/kontakte`, { nachname: 'X', linkedin: 'javascript:alert(1)' })).statusCode).toBe(400);
    const k2 = await send(vha, 'PATCH', `/api/kontakt/${kt.id}`, { stand: kt.mutiertAm, felder: { geburtstag: '1980-02-29', funktion: 'Test' } });
    expect((k2.json() as Kontakt).geburtstag).toBe('1980-02-29');
    expect((await send(vha, 'PATCH', `/api/kontakt/${kt.id}`, { stand: kt.mutiertAm, felder: { funktion: 'Y' } })).statusCode).toBe(409);

    const ks = (await send(vha, 'POST', `/api/kunde/${id}/kostenstellen`, { bezeichnung: 'KST Test', adresse: 'Testweg 1' })).json() as Kostenstelle;
    const ks2 = (await send(vha, 'PATCH', `/api/kostenstelle/${ks.id}`, { stand: ks.mutiertAm, felder: { adresse: 'Testweg 2' } })).json() as Kostenstelle;
    expect(ks2.adresse).toBe('Testweg 2');
    expect(((await get(vha, `/api/kunde/${id}/kostenstellen`)).json() as Kostenstelle[]).some((x) => x.id === ks.id)).toBe(true);
    expect((await send(vha, 'DELETE', `/api/kostenstelle/${ks.id}`)).statusCode).toBe(200);
  });
});

describe('Schritt 3: Startseite', () => {
  const post = (cookie: string, payload: object) => app.inject({ method: 'POST', url: '/api/aktivitaet', headers: { ...H, cookie }, payload });
  const heute = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich' }).format(new Date());
  const tag = (iso: string) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich' }).format(new Date(iso));

  it('Daily News: nur heute, nur eigene Filiale; neue Aktivität erhält die nächste Nr.', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const lbr = (await login('lbr@example.com')).cookie;
    const kunden = (await get(vha, '/api/liste/kunden')).json() as ListEntry[];
    const vorher = (await get(vha, '/api/start/aktivitaeten?typ=kunden')).json() as StartZeile[];
    const r = await post(vha, { art: 'Telefon', datum: new Date().toISOString(), kurzinfo: 'Testeintrag Startseite', customerId: kunden[0]!.id });
    expect(r.statusCode).toBe(200);
    const news = (await get(vha, '/api/start/news')).json() as StartZeile[];
    expect(news.length).toBeGreaterThan(0);
    for (const z of news) expect(z.faelligAm ? tag(z.faelligAm) : tag(z.datum)).toBe(heute());
    const neu = news.find((z) => z.id === r.json().id)!;
    expect(neu.nr).toBeGreaterThan(Math.max(...vorher.map((z) => z.nr)));
    expect(neu.kunde?.id).toBe(kunden[0]!.id);
    expect(((await get(lbr, '/api/start/news')).json() as StartZeile[]).some((z) => z.id === neu.id)).toBe(false);
  });

  it('Aktivitäten: Umschalter, Filter, Excel-Export mit Protokoll und ohne Formel-Injektion', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const kand = (await get(vha, '/api/start/aktivitaeten?typ=kandidaten')).json() as StartZeile[];
    expect(kand.length).toBeGreaterThan(0);
    expect(kand.every((z) => z.kandidat && !z.faelligAm && z.visum === 'VHA')).toBe(true);
    const tel = (await get(vha, '/api/start/aktivitaeten?typ=kunden&art=Telefon')).json() as StartZeile[];
    expect(tel.every((z) => z.kunde && z.art === 'Telefon')).toBe(true);
    expect(((await get(vha, '/api/start/aktivitaeten?von=2099-01-01')).json() as StartZeile[]).length).toBe(0);
    expect((await get(vha, '/api/start/aktivitaeten?von=gestern')).statusCode).toBe(400);
    expect((await get(vha, '/api/start/aktivitaeten?typ=alle')).statusCode).toBe(400);

    const kunden = (await get(vha, '/api/liste/kunden')).json() as ListEntry[];
    await post(vha, { art: 'E-Mail', datum: new Date().toISOString(), kurzinfo: '=HYPERLINK("http://x")', customerId: kunden[1]!.id });
    const ex = await get(vha, '/api/start/aktivitaeten.csv?typ=kunden');
    expect(ex.statusCode).toBe(200);
    expect(ex.headers['content-type']).toContain('text/csv');
    expect(ex.body.startsWith('\uFEFFNr.;Datum;Name;Kontakt;Aktivität;Kurzinfo;Visum')).toBe(true);
    expect(ex.body).toContain(`"'=HYPERLINK(""http://x"")"`);
    const db = new pg.Client({ connectionString: process.env.DATABASE_URL_OWNER });
    await db.connect();
    const p = await db.query("SELECT felder FROM audit_log WHERE aktion = 'exportieren' AND visum = 'VHA' ORDER BY am DESC LIMIT 1");
    await db.end();
    expect(p.rows[0].felder[0]).toBe('typ:kunden');
  });

  it('To Do: meine und Filiale, offene zuerst', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const sme = (await login('sme@example.com')).cookie;
    const meine = (await get(vha, '/api/start/todo?ansicht=meine')).json() as StartZeile[];
    expect(meine.length).toBeGreaterThan(0);
    expect(meine.every((z) => z.faelligAm && z.visum === 'VHA')).toBe(true);
    const ersteErledigt = meine.findIndex((z) => z.erledigt);
    if (ersteErledigt >= 0) expect(meine.slice(ersteErledigt).every((z) => z.erledigt)).toBe(true);
    expect(((await get(sme, '/api/start/todo?ansicht=meine')).json() as StartZeile[]).length).toBe(0);
    const filiale = (await get(sme, '/api/start/todo?ansicht=filiale')).json() as StartZeile[];
    expect(new Set(filiale.map((z) => z.visum))).toEqual(new Set(['VHA', 'LBR']));
    expect(filiale.some((z) => z.kandidat && z.kunde)).toBe(true);
  });
});

describe('Schritt 4: Vakanzen, Bewerbung, Suche', () => {
  const send = (cookie: string, method: 'POST' | 'PATCH', url: string, payload: object) => app.inject({ method, url, headers: { ...H, cookie }, payload });
  const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich' }).format(new Date());
  const suche = async (cookie: string, body: object) => (await send(cookie, 'POST', '/api/suche', body)).json() as ListEntry[];

  it('Vakanz: erfassen, Bezüge prüfen, ändern mit Stand, kopieren, Filiale', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const lbr = (await login('lbr@example.com')).cookie;
    const kunden = (await get(vha, '/api/liste/kunden')).json() as ListEntry[];
    const [k1, k2] = kunden;
    const ks2 = ((await get(vha, `/api/kunde/${k2!.id}/kostenstellen`)).json() as Kostenstelle[])[0];
    const basis = { datum: heute, bezeichnung: 'Testvakanz Polymechaniker', art: 'Temporär', berufe: [{ beruf: 'Polymechaniker/in', prio: '1', temp: true }] };
    if (ks2) expect((await send(vha, 'POST', `/api/kunde/${k1!.id}/vakanzen`, { ...basis, kostenstelleId: ks2.id })).statusCode).toBe(400);
    expect((await send(vha, 'POST', `/api/kunde/${k1!.id}/vakanzen`, { ...basis, bezeichnung: '' })).statusCode).toBe(400);
    const r = await send(vha, 'POST', `/api/kunde/${k1!.id}/vakanzen`, basis);
    expect(r.statusCode).toBe(200);
    const v = r.json() as Vakanz;
    expect(v.status).toBe('Offen');
    expect(v.erfasstVisum).toBe('VHA');
    expect(v.berufe).toHaveLength(1);
    const p = await send(vha, 'PATCH', `/api/vakanz/${v.id}`, { stand: v.mutiertAm, felder: { stellenprofil: 'Testprofil', berufe: [...v.berufe, { beruf: 'Logistiker/in', prio: '2', fest: true }] } });
    expect(p.statusCode).toBe(200);
    const v2 = p.json() as Vakanz;
    expect(v2.stellenprofil).toBe('Testprofil');
    expect(v2.berufe.map((b) => b.beruf)).toEqual(['Polymechaniker/in', 'Logistiker/in']);
    expect(v2.berufe[0]!.id).toBe(v.berufe[0]!.id);
    expect(v2.art).toBe('Temporär');
    expect((await send(vha, 'PATCH', `/api/vakanz/${v.id}`, { stand: v.mutiertAm, felder: { bezeichnung: 'x' } })).statusCode).toBe(409);
    const kopie = (await send(vha, 'POST', `/api/vakanz/${v.id}/kopieren`, {})).json() as Vakanz;
    expect(kopie.nr).toBeGreaterThan(v.nr);
    expect(kopie.berufe).toHaveLength(2);
    expect(kopie.stellenprofil).toBe('Testprofil');
    expect((await get(lbr, `/api/vakanz/${v.id}`)).statusCode).toBe(404);
    const offen = (await get(vha, '/api/vakanzen?ansicht=offen')).json() as VakanzZeile[];
    expect(offen.length).toBeGreaterThan(0);
    expect(offen.every((z) => z.status === 'Offen')).toBe(true);
    const poly = (await get(vha, `/api/vakanzen?beruf=${encodeURIComponent('polymechaniker/in')}`)).json() as VakanzZeile[];
    expect(poly.some((z) => z.id === v.id)).toBe(true);
    // Aktivität zur Vakanz
    const akt = await send(vha, 'POST', '/api/aktivitaet', { art: 'Telefon', datum: new Date().toISOString(), kurzinfo: 'Testeintrag Vakanz', customerId: k1!.id, vakanzId: v.id });
    expect(akt.statusCode).toBe(200);
    expect(((await get(vha, `/api/vakanz/${v.id}/aktivitaeten`)).json() as HistoryZeile[]).map((z) => z.kurzinfo)).toEqual(['Testeintrag Vakanz']);
    expect((await send(vha, 'POST', '/api/aktivitaet', { art: 'Telefon', datum: new Date().toISOString(), kurzinfo: 'x', customerId: k2!.id, vakanzId: v.id })).statusCode).toBe(400);
  });

  it('Bewerbung: DSG-Einwilligung Pflicht, doppelt verboten, Status mit Verlauf', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const lbr = (await login('lbr@example.com')).cookie;
    const kand = (await get(vha, '/api/liste/kandidaten')).json() as ListEntry[];
    const details = await Promise.all(kand.slice(0, 30).map(async (k) => (await get(vha, `/api/kandidat/${k.id}`)).json() as Kandidat));
    const ohne = details.find((k) => !k.dsgEinwilligung)!;
    const mit = details.find((k) => k.dsgEinwilligung)!;
    const offen = ((await get(vha, '/api/vakanzen?ansicht=offen')).json() as VakanzZeile[])[0]!;
    const basis = { vakanzId: offen.id, datum: heute, quelle: 'Homepage' };
    const r1 = await send(vha, 'POST', '/api/bewerbungen', { ...basis, kandidatId: ohne.id });
    expect(r1.statusCode).toBe(400);
    expect(r1.json().title).toBe('DSG-Einwilligung fehlt');
    const r2 = await send(vha, 'POST', '/api/bewerbungen', { ...basis, kandidatId: mit.id, art: 'Vorstellung' });
    expect(r2.statusCode).toBe(200);
    const b = r2.json() as BewerbungZeile;
    expect(b.status).toBe('Entscheid noch offen');
    expect(b.berater).toBe('VHA');
    expect((await send(vha, 'POST', '/api/bewerbungen', { ...basis, kandidatId: mit.id, art: 'Vorstellung' })).statusCode).toBe(409);
    const archiv = ((await get(vha, '/api/vakanzen?ansicht=alle')).json() as VakanzZeile[]).find((z) => z.status === 'Archiviert');
    if (archiv) expect((await send(vha, 'POST', '/api/bewerbungen', { ...basis, vakanzId: archiv.id, kandidatId: mit.id })).statusCode).toBe(400);
    const st = await send(vha, 'POST', '/api/bewerbungen/status', { ids: [b.id], status: 'positiver Entscheid', bemerkung: 'Test' });
    expect(st.json().geaendert).toBe(1);
    const verlauf = (await get(vha, `/api/bewerbung/${b.id}/verlauf`)).json() as VerlaufZeile[];
    expect(verlauf.map((z) => z.status)).toEqual(['positiver Entscheid', 'Entscheid noch offen']);
    expect((await get(lbr, `/api/bewerbung/${b.id}/verlauf`)).statusCode).toBe(404);
    expect(((await send(lbr, 'POST', '/api/bewerbungen/status', { ids: [b.id], status: 'Absage Kunde' })).json()).geaendert).toBe(0);
    const homepage = (await get(vha, '/api/bewerbungen?quelle=Homepage')).json() as BewerbungZeile[];
    expect(homepage.some((z) => z.id === b.id)).toBe(true);
    expect(homepage.every((z) => z.quelle === 'Homepage')).toBe(true);
    const proKandidat = (await get(vha, `/api/bewerbungen?kandidat=${mit.id}&art=Vorstellung`)).json() as BewerbungZeile[];
    expect(proKandidat.map((z) => z.id)).toContain(b.id);
  });

  it('PLZ-Verzeichnis: Orte und Kanton, nur angemeldet', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const liste = (await get(vha, '/api/plz')).json() as { plz: string; kanton: string; orte: string[] }[];
    expect(liste.length).toBeGreaterThan(3000);
    expect(liste.find((z) => z.plz === '8400')).toEqual({ plz: '8400', kanton: 'ZH', orte: ['Winterthur'] });
    expect(liste.find((z) => z.plz === '3000')).toEqual({ plz: '3000', kanton: 'BE', orte: ['Bern'] });
    expect(liste.find((z) => z.plz === '8640')!.orte).toEqual(['Hurden', 'Rapperswil SG']);
    expect((await app.inject({ method: 'GET', url: '/api/plz' })).statusCode).toBe(401);
  });

  it('AHV-Nr. bei der Eingabe: Punkte automatisch, löschbar', () => {
    let v = '';
    for (const z of '7560000000001') v = ahvEingabe(v + z, v);
    expect(v).toBe('756.0000.0000.01');
    expect(ahvEingabe('756', '75')).toBe('756.');
    expect(ahvEingabe('756', '756.')).toBe('756');
    expect(ahvEingabe('756 0000 0000 01', '')).toBe('756.0000.0000.01');
  });

  it('Suche: Umkreis (swisstopo), weiterführend, PLZ, EU/EWR, Sprachen, Verfügbar, Debitor', async () => {
    const sme = (await login('sme@example.com')).cookie;
    const umkreis = await suche(sme, { fuer: 'kandidat', kriterien: { art: 'umkreis', plz: '8400', km: 8 } });
    expect(umkreis.length).toBeGreaterThan(0);
    const db = new pg.Client({ connectionString: process.env.DATABASE_URL_OWNER });
    await db.connect();
    const orte = await db.query('SELECT DISTINCT plz FROM candidate WHERE id = ANY($1)', [umkreis.map((x) => x.id)]);
    expect(orte.rows.map((r) => r.plz)).toEqual(['8400']);
    const weiter = await suche(sme, { fuer: 'kandidat', kriterien: { art: 'umkreis', ort: 'Zürich', km: 25 } });
    const plzWeiter = await db.query('SELECT DISTINCT plz FROM candidate WHERE id = ANY($1) ORDER BY 1', [weiter.map((x) => x.id)]);
    expect(plzWeiter.rows.map((r) => r.plz)).toContain('8400');
    expect(plzWeiter.rows.map((r) => r.plz)).not.toContain('3001');
    const innerhalb = await suche(sme, { fuer: 'kandidat', kriterien: { art: 'plz', von: '8000', bis: '8099' }, innerhalb: weiter.map((x) => x.id) });
    expect(innerhalb.length).toBeGreaterThan(0);
    expect(innerhalb.every((x) => weiter.some((w) => w.id === x.id))).toBe(true);
    const eu = await suche(sme, { fuer: 'kandidat', kriterien: { art: 'eu' } });
    const laender = await db.query('SELECT DISTINCT land FROM candidate WHERE id = ANY($1)', [eu.map((x) => x.id)]);
    await db.end();
    expect(eu.length).toBe(7);
    expect(laender.rows.map((r) => r.land).sort()).toEqual(['Deutschland', 'Frankreich']);
    expect((await suche(sme, { fuer: 'kandidat', kriterien: { art: 'sprache', sprache: 'Englisch', mindestens: 'B1' } })).length).toBeGreaterThan(0);
    expect((await suche(sme, { fuer: 'kandidat', kriterien: { art: 'sprache', sprache: 'Englisch', mindestens: 'C2' } })).length).toBe(0);
    expect((await suche(sme, { fuer: 'kandidat', kriterien: { art: 'verfuegbar', am: heute } })).length).toBeGreaterThan(0);
    expect((await suche(sme, { fuer: 'kandidat', kriterien: { art: 'beruf', beruf: 'Koch' } })).length).toBeGreaterThan(0);
    expect((await suche(sme, { fuer: 'kunde', kriterien: { art: 'debitor', text: '70000101' } })).map((x) => x.nr)).toEqual([70000101]);
    expect((await send(sme, 'POST', '/api/suche', { fuer: 'kandidat', kriterien: { art: 'debitor', text: 'x' } })).statusCode).toBe(400);
    expect((await send(sme, 'POST', '/api/suche', { fuer: 'kandidat', kriterien: { art: 'umkreis', plz: '0000', km: 5 } })).statusCode).toBe(400);
    const vha = (await login('vha@example.com')).cookie;
    const vhaUmkreis = await suche(vha, { fuer: 'kandidat', kriterien: { art: 'umkreis', ort: 'Bern', km: 20 } });
    expect(vhaUmkreis).toHaveLength(0);
  });
});

describe('Schritt 5: Verleih, Festvermittlung, Korrespondenz', () => {
  const send = (cookie: string, method: 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown, extra: Record<string, string> = {}) =>
    app.inject({ method, url, headers: { ...H, cookie, ...extra }, ...(payload === undefined ? {} : Buffer.isBuffer(payload) ? { body: payload } : { payload: payload as object }) });

  it('Kalkulation: fehlende Sätze zählen 0 und werden gemeldet', async () => {
    const { kalkulieren } = await import('@crm/shared');
    const k = kalkulieren({ basislohn: 30, tarif: 50, saetze: { ferien: 8.33, ahv: 5.3, alv: 1.1 }, quellen: {}, kumuliert: false });
    expect(k.brutto).toBe(32.5);
    expect(k.selbstkosten).toBe(34.58);
    expect(k.marge).toBe(15.42);
    expect(k.faktor).toBeCloseTo(1.667, 3);
    expect(k.fehlend).toEqual(expect.arrayContaining(['feiertag', 'dreizehnter', 'suva', 'ktg', 'bvg', 'fak', 'gemeinkosten']));
    expect(k.zeilen.find((z) => z.key === 'ahv')?.fehlt).toBe(true);
  });

  it('Regelwerk: nur amtliche Sätze gesetzt, Rest leer; ändern nur Backoffice/Admin; GAV geht vor', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const sme = (await login('sme@example.com')).cookie;
    const r = (await get(vha, '/api/regelwerte')).json() as { schluessel: string; gav: string; wert: number | null; quelle: string; id: string; mutiertAm: string }[];
    const allgemein = r.filter((x) => !x.gav && x.wert !== null);
    const gesetzt = allgemein.map((x) => x.schluessel).sort();
    expect(gesetzt).toEqual(['ahv', 'alv', 'ferien']);
    expect(allgemein.every((x) => x.quelle.includes('Fedlex'))).toBe(true);
    expect(r.filter((x) => x.gav && x.wert !== null).every((x) => /BRB|BBl/.test(x.quelle))).toBe(true);
    expect((await send(vha, 'POST', '/api/regelwerte', { schluessel: 'suva', wert: 2, gueltigAb: '2026-01-01' })).statusCode).toBe(403);
    const neu = await send(sme, 'POST', '/api/regelwerte', { schluessel: 'feiertag', gav: 'Test-GAV', wert: 3.2, quelle: 'Test', gueltigAb: '2026-01-01' });
    expect(neu.statusCode).toBe(200);
    expect((await send(sme, 'POST', '/api/regelwerte', { schluessel: 'mindestlohn', gav: 'Test-GAV', wert: 25, quelle: 'Test', gueltigAb: '2026-01-01' })).statusCode).toBe(200);
    const mitGav = (await get(vha, '/api/regelwerte/aktuell?gav=Test-GAV')).json();
    expect(mitGav.saetze.feiertag).toBe(3.2);
    expect(mitGav.saetze.ahv).toBe(5.3);
    expect(mitGav.mindestloehne).toEqual([{ stufe: '', wert: 25, quelle: 'Test' }]);
    // Fehlt der Feriensatz im GAV, nicht auf das gesetzliche Minimum ausweichen
    expect(mitGav.saetze.ferien).toBeUndefined();
    const ohne = (await get(vha, '/api/regelwerte/aktuell')).json();
    expect(ohne.saetze.feiertag).toBeUndefined();
    expect(ohne.mindestloehne).toEqual([]);
    expect((await get(vha, '/api/gavs')).json()).toContain('Test-GAV');
    const id = neu.json().id;
    expect((await send(sme, 'DELETE', `/api/regelwert/${id}`)).statusCode).toBe(200);
  });

  it('GAV: Sätze nach GAV und Alter, Rechenweg wie amtliche Tabelle', async () => {
    const { kalkulieren } = await import('@crm/shared');
    const vha = (await login('vha@example.com')).cookie;
    const saetze = async (gav: string, alter?: number, tag = '2026-12-21') =>
      (await get(vha, `/api/regelwerte/aktuell?${new URLSearchParams({ gav, tag, ...(alter === undefined ? {} : { alter: String(alter) }) })}`)).json() as AktuelleSaetze;
    const gavs = (await get(vha, '/api/gavs')).json() as string[];
    expect(gavs[0]).toBe('GAV Personalverleih');
    expect(gavs.length).toBeGreaterThanOrEqual(17);
    // GAV Personalverleih, Anhang 2, Tabelle 2026 (BBl 2025 3547): Basislohn, Alter, Bruttolohn pro Std.
    for (const [stufe, alter, brutto] of [['Ungelernte', 30, 25.7], ['Ungelernte, Genf', 30, 27.49], ['Ungelernte', 19, 26.24], ['Gelernte', 30, 31.32], ['Gelernte, Tessin', 50, 29.71], ['Angelernte, Hochlohngebiet', 55, 30.05]] as const) {
      const a = await saetze('GAV Personalverleih', alter);
      const basislohn = a.mindestloehne.find((x) => x.stufe === stufe)!.wert;
      expect(Math.abs(kalkulieren({ basislohn, tarif: null, saetze: a.saetze, quellen: {}, kumuliert: a.kumuliert }).brutto - brutto)).toBeLessThanOrEqual(0.0101);
    }
    expect((await saetze('Bauhauptgewerbe (LMV)', 30)).saetze).toMatchObject({ ferien: 10.6, dreizehnter: 8.3 });
    expect((await saetze('Bauhauptgewerbe (LMV)', 50)).saetze.ferien).toBe(13);
    expect((await saetze('Bauhauptgewerbe (LMV)', 30)).saetze.feiertag).toBeUndefined();
    expect((await saetze('Gebäudetechnikbranche', 56)).saetze.ferien).toBe(12.07);
    // Elektro: neue Löhne ab 2027
    const stufe = 'Montage-Elektriker EFZ, nach Abschluss EFZ';
    expect((await saetze('Elektrobranche', 30)).mindestloehne.find((x) => x.stufe === stufe)!.wert).toBe(24.72);
    expect((await saetze('Elektrobranche', 30, '2027-01-01')).mindestloehne.find((x) => x.stufe === stufe)!.wert).toBe(25.29);
  });

  it('Prüfung: Filialen nach Recht, Namen im PDF, Einsatz ändern mit allen Formularfeldern', async () => {
    const { winAnsi } = await import('./pdf');
    expect(winAnsi('Kovačević Łukasz Şahin Žan «ä» €')).toBe('Kovacevic Lukasz Sahin Žan «ä» €');
    expect(winAnsi('中')).toBe('?');
    const vha = (await login('vha@example.com')).cookie;
    const sme = (await login('sme@example.com')).cookie;
    expect(((await get(vha, '/api/filialen')).json() as { name: string }[]).map((f) => f.name)).toEqual(['Zürich']);
    const filialen = (await get(sme, '/api/filialen')).json() as { id: string; name: string }[];
    expect(filialen.map((f) => f.name)).toEqual(['Bern', 'Zürich']);
    const zeile = ((await get(vha, '/api/einsaetze')).json() as { id: string }[])[0]!;
    const e = (await get(vha, `/api/einsatz/${zeile.id}`)).json() as Einsatz;
    const bern = filialen.find((f) => f.name === 'Bern')!.id;
    expect((await send(vha, 'PATCH', `/api/einsatz/${e.id}`, { stand: e.mutiertAm, felder: { branchId: bern } })).statusCode).toBe(400);
    // Das Formular sendet alle Felder des Schemas, keine Anzeigefelder
    const felder = Object.fromEntries(Object.keys(EinsatzFelder.shape).filter((k) => k !== 'kandidatId' && k !== 'kundeId').map((k) => [k, e[k as keyof Einsatz]]));
    const ok = await send(vha, 'PATCH', `/api/einsatz/${e.id}`, { stand: e.mutiertAm, felder: { ...felder, meldenBei: 'Empfang Nord' } });
    expect(ok.statusCode).toBe(200);
    expect((ok.json() as Einsatz).meldenBei).toBe('Empfang Nord');
  });

  it('Einsatz: erfassen mit Aktivität und Verträgen (PDF), Rapporte, Filiale, Löschen nur ohne Rapporte', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const lbr = (await login('lbr@example.com')).cookie;
    const me = (await get(vha, '/api/me')).json() as Me;
    const kand = ((await get(vha, '/api/liste/kandidaten')).json() as ListEntry[])[0]!;
    const kunde = ((await get(vha, '/api/liste/kunden')).json() as ListEntry[])[0]!;
    const fremdKunde = ((await get(lbr, '/api/liste/kunden')).json() as ListEntry[])[0]!;
    const basis = {
      branchId: me.filiale.id, kandidatId: kand.id, kundeId: kunde.id, ab: '2026-12-01', einsatzAls: 'Maurer/in (Test)',
      kalkulation: { basislohn: 30, tarif: 52, saetze: { ferien: 8.33, ahv: 5.3, alv: 1.1 }, quellen: {} },
    };
    expect((await send(vha, 'POST', '/api/einsaetze', { ...basis, kundeId: fremdKunde.id })).statusCode).toBe(404);
    const r = await send(vha, 'POST', '/api/einsaetze', { ...basis, dokumente: ['Einsatzvertrag', 'Leihvertrag'] });
    expect(r.statusCode).toBe(200);
    const { einsatz, dokumente, hinweise } = r.json();
    expect(dokumente).toBe(2);
    expect(hinweise).toEqual([]);
    const docs = (await get(vha, `/api/dokumente?einsatz=${einsatz.id}`)).json() as { id: string; typ: string; mime: string }[];
    expect(docs.map((d) => d.typ).sort()).toEqual(['Einsatzvertrag', 'Leihvertrag']);
    const pdf = await get(vha, `/api/dokument/${docs[0]!.id}/datei`);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    expect((await get(lbr, `/api/dokument/${docs[0]!.id}/datei`)).statusCode).toBe(404);
    const hist = (await get(vha, `/api/kandidat/${kand.id}/history`)).json() as HistoryZeile[];
    expect(hist.some((h) => h.art === 'Einsatz' && h.kurzinfo.includes(String(einsatz.nr)))).toBe(true);
    expect(hist.filter((h) => h.art === 'Dokument').length).toBeGreaterThanOrEqual(2);
    expect((await get(lbr, `/api/einsatz/${einsatz.id}`)).statusCode).toBe(404);
    // Rapporte
    expect((await send(vha, 'POST', `/api/einsatz/${einsatz.id}/rapporte`, { datum: '2026-12-07', stundenMa: 41.5 })).statusCode).toBe(200);
    const zeilen = (await get(vha, `/api/einsaetze?kandidat=${kand.id}`)).json() as { id: string; stundenMa: number; stundenKu: number; marge: number }[];
    const z = zeilen.find((x) => x.id === einsatz.id)!;
    expect(z.stundenMa).toBe(41.5);
    expect(z.stundenKu).toBe(41.5);
    expect(z.marge).toBeCloseTo(52 - 34.58, 2);
    expect((await send(vha, 'DELETE', `/api/einsatz/${einsatz.id}`)).statusCode).toBe(409);
    // Ändern mit Stand
    const alt = einsatz.mutiertAm;
    const p = await send(vha, 'PATCH', `/api/einsatz/${einsatz.id}`, { stand: alt, felder: { signatur: 'unterschrieben' } });
    expect(p.json().signatur).toBe('unterschrieben');
    expect((await send(vha, 'PATCH', `/api/einsatz/${einsatz.id}`, { stand: alt, felder: { signatur: 'offen' } })).statusCode).toBe(409);
  });

  it('Word-Vorlage: hochladen, Platzhalter über mehrere Textstücke füllen, Layout bleibt', async () => {
    const { strToU8, strFromU8, unzipSync, zipSync } = await import('fflate');
    const { DOCX, docxText } = await import('./word');
    const sme = (await login('sme@example.com')).cookie;
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const logo = Buffer.from([1, 2, 3, 4]);
    const bauen = (extra: Record<string, Uint8Array> = {}) =>
      Buffer.from(
        zipSync({
          'word/document.xml': strToU8(
            `<w:document ${W}><w:body><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Guten Tag {{kandi</w:t></w:r><w:proofErr w:type="x"/><w:r><w:t>dat.vor</w:t></w:r><w:r><w:t xml:space="preserve">name}} {{ Kandidat.Nachname }}!</w:t></w:r></w:p><w:p><w:r><w:t>{{gibt.esnicht}} A &amp; B</w:t></w:r></w:p></w:body></w:document>`,
          ),
          'word/header1.xml': strToU8(`<w:hdr ${W}><w:p><w:r><w:t>{{filiale.name}} | {{firma.name}}</w:t></w:r></w:p></w:hdr>`),
          'word/media/logo.png': logo,
          ...extra,
        }),
      );
    const laden = (cookie: string, body: Buffer, method: 'POST' | 'PUT' = 'POST', url = '/api/vorlagen/datei') =>
      app.inject({ method, url, headers: { ...H, cookie, 'content-type': DOCX, 'x-dateiname': encodeURIComponent('Bestätigung Anstellung.docx') }, body });
    const r = await laden(sme, bauen());
    expect(r.statusCode).toBe(200);
    const v = r.json() as { id: string; name: string; typ: string; fuer: string; dateiname: string; inhalt: string; mutiertAm: string };
    expect(v).toMatchObject({ name: 'Bestätigung Anstellung', typ: 'Bestätigung', fuer: 'kandidat', dateiname: 'Bestätigung Anstellung.docx' });
    expect(v.inhalt).toContain('{{kandidat.vorname}}');
    expect((await laden(sme, Buffer.from('kein word'))).statusCode).toBe(415);
    expect((await laden(sme, bauen({ 'word/vbaProject.bin': logo }))).statusCode).toBe(415);

    const id = ((await get(sme, '/api/liste/kandidaten')).json() as ListEntry[])[0]!.id;
    const db = new pg.Client({ connectionString: process.env.DATABASE_URL_OWNER });
    await db.connect();
    await db.query("UPDATE candidate SET vorname = 'Eva <&>' WHERE id = $1", [id]);
    await db.end();
    const { ids } = (await send(sme, 'POST', '/api/dokumente/erstellen', { vorlageId: v.id, ids: [id] })).json() as { ids: string[] };
    const datei = await get(sme, `/api/dokument/${ids[0]}/datei`);
    expect(datei.headers['content-type']).toContain('wordprocessingml');
    const text = docxText(datei.rawPayload);
    expect(text).toMatch(/Guten Tag Eva <&> \S+!/);
    expect(text).toContain('{{gibt.esnicht}} A & B');
    expect(text).toMatch(/^(Zürich|Bern) \| Muster Personal AG \(Test\)/);
    const teile = unzipSync(datei.rawPayload);
    expect(Buffer.from(teile['word/media/logo.png']!)).toEqual(logo);
    expect(strFromU8(teile['word/document.xml']!)).toContain('<w:b/>');

    // Text ändern macht wieder eine Textvorlage, Datei ersetzen eine Word-Vorlage
    const t = (await send(sme, 'PATCH', `/api/vorlage/${v.id}`, { stand: v.mutiertAm, felder: { inhalt: 'Nur Text' } })).json();
    expect(t.dateiname).toBe('');
    expect((await get(sme, `/api/vorlage/${v.id}/datei`)).statusCode).toBe(404);
    expect((await laden(sme, bauen(), 'PUT', `/api/vorlage/${v.id}/datei`)).json().dateiname).toContain('.docx');
    expect((await send(sme, 'DELETE', `/api/vorlage/${v.id}`)).statusCode).toBe(200);
  });

  it('Zusatzdokument: Dateikopf geprüft; Dokument erstellen aus Vorlage für mehrere Kandidaten', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const einsaetze = (await get(vha, '/api/einsaetze')).json() as { id: string }[];
    const e = einsaetze[0]!.id;
    const falsch = await send(vha, 'POST', `/api/einsatz/${e}/dokumente`, Buffer.from('kein pdf'), { 'content-type': 'application/pdf', 'x-dateiname': 'x.pdf' });
    expect(falsch.statusCode).toBe(415);
    const ok = await send(vha, 'POST', `/api/einsatz/${e}/dokumente`, Buffer.from('%PDF-1.4\n%%EOF'), { 'content-type': 'application/pdf', 'x-dateiname': encodeURIComponent('Rapport Woche 49.pdf') });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().name).toBe('Rapport Woche 49.pdf');
    const vorlagen = (await get(vha, '/api/vorlagen')).json() as { id: string; fuer: string; isTest: boolean; inhalt: string }[];
    expect(vorlagen.every((v) => v.isTest && v.inhalt.startsWith('MUSTERTEXT FÜR TESTS'))).toBe(true);
    const brief = vorlagen.find((v) => v.fuer === 'kandidat')!;
    const ks = ((await get(vha, '/api/liste/kandidaten')).json() as ListEntry[]).slice(0, 2);
    const r = await send(vha, 'POST', '/api/dokumente/erstellen', { vorlageId: brief.id, ids: ks.map((k) => k.id) });
    expect(r.json().ids).toHaveLength(2);
    const einsatzVorlage = vorlagen.find((v) => v.fuer === 'einsatz')!;
    expect((await send(vha, 'POST', '/api/dokumente/erstellen', { vorlageId: einsatzVorlage.id, ids: [ks[0]!.id] })).statusCode).toBe(400);
    expect(((await get(vha, `/api/dokumente?kandidat=${ks[1]!.id}`)).json() as unknown[]).length).toBeGreaterThan(0);
  });

  it('Vorschuss nur Backoffice (API und RLS); Festvermittlung mit Honorar', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const sme = (await login('sme@example.com')).cookie;
    expect((await get(vha, '/api/vorschuesse')).statusCode).toBe(403);
    expect(((await get(sme, '/api/vorschuesse')).json() as unknown[]).length).toBe(3);
    const fest = (await get(vha, '/api/festvermittlungen')).json() as { id: string; total: number }[];
    expect(fest.length).toBeGreaterThan(0);
    const me = (await get(vha, '/api/me')).json() as Me;
    const kand = ((await get(vha, '/api/liste/kandidaten')).json() as ListEntry[])[2]!;
    const kunde = ((await get(vha, '/api/liste/kunden')).json() as ListEntry[])[1]!;
    const r = await send(vha, 'POST', '/api/festvermittlungen', {
      branchId: me.filiale.id, datum: '2026-12-20', kundeId: kunde.id, kandidatId: kand.id, stellenantrittAls: 'Polymechaniker/in (Test)',
      honorar: [{ anzahl: 13, ansatz: 6000, prozent: 15 }], zusatzkosten: 200, dokumente: ['Vermittlungsbestätigung Kunde'],
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().festvermittlung.total).toBe(11900);
    expect(r.json().dokumente).toBe(1);
  });
});

describe('Schritt 6: Datenfreigabe, Statistik, Mahnwesen', () => {
  const post = (cookie: string, url: string, payload: unknown) => app.inject({ method: 'POST', url, headers: { ...H, cookie }, payload: payload as object });

  it('Datenfreigabe: nur Backoffice; erzeugt Lohn- und Fakturapositionen; freigegebener Rapport bleibt', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const sme = (await login('sme@example.com')).cookie;
    expect((await get(vha, '/api/datenfreigabe')).statusCode).toBe(403);
    const offen = (await get(sme, '/api/datenfreigabe')).json() as FreigabeZeile[];
    expect(offen.length).toBeGreaterThan(2);
    const z = offen[0]!;
    expect(z.diff).toBeCloseTo(z.stundenMa - z.stundenKu, 2);
    const filter = (await get(sme, `/api/datenfreigabe?filiale=${z.branchId}`)).json() as FreigabeZeile[];
    expect(filter.every((x) => x.branchId === z.branchId)).toBe(true);
    const ids = [offen[0]!.rapportId, offen[offen.length - 1]!.rapportId];
    expect((await post(vha, '/api/datenfreigabe', { rapportIds: ids })).statusCode).toBe(403);
    const r = await post(sme, '/api/datenfreigabe', { rapportIds: ids });
    expect(r.statusCode).toBe(200);
    const e = r.json() as FreigabeErgebnis;
    expect(e.rapporte).toBe(2);
    expect(e.lohnpositionen).toBe(2);
    expect(e.fakturapositionen).toBe(2);
    expect((await post(sme, '/api/datenfreigabe', { rapportIds: [ids[0]] })).statusCode).toBe(409);
    expect(((await get(sme, '/api/datenfreigabe')).json() as FreigabeZeile[]).length).toBe(offen.length - 2);
    const hist = (await get(sme, '/api/datenfreigaben')).json() as FreigabeHistoryZeile[];
    expect(hist.length).toBe(e.freigaben.length);
    expect(hist[0]!.erstelltVisum).toBe('SME');
    const pdf = await get(sme, `/api/datenfreigabe/${hist[0]!.id}/datei`);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
    const del = await app.inject({ method: 'DELETE', url: `/api/rapport/${ids[0]}`, headers: { ...H, cookie: sme } });
    expect(del.statusCode).toBe(409);
    const db = new pg.Client({ connectionString: process.env.DATABASE_URL_OWNER });
    await db.connect();
    const lp = await db.query('SELECT count(*)::int AS n FROM lohnposition WHERE rapport_id = ANY($1)', [ids]);
    const fp = await db.query('SELECT count(*)::int AS n, sum(betrag)::float8 AS s FROM fakturaposition WHERE rapport_id = ANY($1)', [ids]);
    await db.end();
    expect(lp.rows[0].n).toBe(2);
    expect(fp.rows[0].n).toBe(2);
  });

  it('Sperren blockieren: Verleih und Vermittlung (Kunde), Vorschuss und Lohn (Kandidat)', async () => {
    const sme = (await login('sme@example.com')).cookie;
    const z = ((await get(sme, '/api/datenfreigabe')).json() as FreigabeZeile[]).find((x) => !x.lohnsperre)!;
    const setze = async (art: 'kunde' | 'kandidat', id: string, teil: string, felder: Record<string, boolean>) => {
      const t = (await get(sme, `/api/${art}/${id}/teil/${teil}`)).json() as { audit: { mutiertAm: string } | null };
      expect((await app.inject({ method: 'PATCH', url: `/api/${art}/${id}/teil/${teil}`, headers: { ...H, cookie: sme }, payload: { stand: t.audit?.mutiertAm ?? null, felder } })).statusCode).toBe(200);
    };
    const einsatz = { branchId: z.branchId, kandidatId: z.kandidatId, kundeId: z.kundeId, ab: '2027-01-04', einsatzAls: 'Sperre (Test)', kalkulation: { basislohn: 30, tarif: 52, saetze: {}, quellen: {} } };
    const fest = { branchId: z.branchId, datum: '2027-01-04', kundeId: z.kundeId, kandidatId: z.kandidatId, stellenantrittAls: 'Sperre (Test)', honorar: [{ anzahl: 12, ansatz: 5000, prozent: 10 }] };
    const vorschuss = { kandidatId: z.kandidatId, datum: '2027-01-04', auszahlung: 100, art: 'Lohnvorschuss' };

    await setze('kunde', z.kundeId, 'konditionen', { verleihGesperrt: true, vermittlungGesperrt: true });
    const e = await post(sme, '/api/einsaetze', einsatz);
    expect(e.statusCode).toBe(409);
    expect(e.json().title).toContain('Verleih gesperrt');
    expect((await post(sme, '/api/festvermittlungen', fest)).statusCode).toBe(409);
    await setze('kunde', z.kundeId, 'konditionen', { verleihGesperrt: false, vermittlungGesperrt: false });
    expect((await post(sme, '/api/einsaetze', einsatz)).statusCode).toBe(200);
    expect((await post(sme, '/api/festvermittlungen', fest)).statusCode).toBe(200);

    await setze('kandidat', z.kandidatId, 'lohnparameter', { vorschusssperre: true, lohnsperre: true });
    expect((await post(sme, '/api/vorschuesse', vorschuss)).statusCode).toBe(409);
    const offen = (await get(sme, '/api/datenfreigabe')).json() as FreigabeZeile[];
    expect(offen.filter((x) => x.kandidatId === z.kandidatId).every((x) => x.lohnsperre)).toBe(true);
    const f = await post(sme, '/api/datenfreigabe', { rapportIds: [z.rapportId] });
    expect(f.statusCode).toBe(409);
    expect(f.json().title).toBe('Lohnsperre');
    await setze('kandidat', z.kandidatId, 'lohnparameter', { vorschusssperre: false, lohnsperre: false });
    expect((await post(sme, '/api/vorschuesse', vorschuss)).statusCode).toBe(200);
    expect((await post(sme, '/api/datenfreigabe', { rapportIds: [z.rapportId] })).statusCode).toBe(200);
  });

  it('Statistik: Liste pro Bereich, Auswertung, Export PDF/Excel/Word mit Protokoll', async () => {
    const vha = (await login('vha@example.com')).cookie;
    for (const b of ['mitarbeiter', 'kunden', 'allgemein']) {
      const defs = (await get(vha, `/api/statistik?bereich=${b}`)).json() as StatistikDef[];
      expect(defs.length).toBe(4);
      for (const d of defs) expect((await get(vha, `/api/statistik/${d.id}`)).statusCode).toBe(200);
    }
    const kl = (await get(vha, '/api/statistik/kandidatenliste')).json() as StatistikErgebnis;
    expect(kl.zeilen.length).toBeGreaterThan(0);
    expect((await get(vha, '/api/statistik/gibtsnicht')).statusCode).toBe(404);
    expect((await get(vha, '/api/statistik/stunden?von=2026-12-31&bis=2026-01-01')).statusCode).toBe(400);
    const pdf = await get(vha, '/api/statistik/kandidatenliste/export?format=pdf');
    expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
    for (const f of ['xlsx', 'docx']) {
      const x = await get(vha, `/api/statistik/kundenliste/export?format=${f}`);
      expect(x.statusCode).toBe(200);
      expect(x.headers['content-disposition']).toContain('attachment');
      expect(x.rawPayload.subarray(0, 2).toString()).toBe('PK');
    }
    const db = new pg.Client({ connectionString: process.env.DATABASE_URL_OWNER });
    await db.connect();
    const p = await db.query("SELECT count(*)::int AS n FROM audit_log WHERE tabelle = 'statistik'");
    await db.end();
    expect(p.rows[0].n).toBeGreaterThanOrEqual(3);
  });

  it('Mahnwesen History: nur mit Faktura-Recht; Suche nach Fakturanummer und Kunde; Zeitraum', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const sme = (await login('sme@example.com')).cookie;
    expect((await get(vha, '/api/mahnungen')).statusCode).toBe(403);
    const alle = (await get(sme, '/api/mahnungen?tage=alle')).json() as MahnungZeile[];
    const t90 = (await get(sme, '/api/mahnungen?tage=90')).json() as MahnungZeile[];
    expect(alle.length).toBeGreaterThan(t90.length);
    const m = alle[0]!;
    const nr = (await get(sme, `/api/mahnungen?tage=alle&suche=${m.fakturen[0]!.nr}`)).json() as MahnungZeile[];
    expect(nr.length).toBeGreaterThan(0);
    expect(nr.every((x) => x.fakturen.some((f) => f.nr === m.fakturen[0]!.nr))).toBe(true);
    const kunde = (await get(sme, `/api/mahnungen?tage=alle&suche=${encodeURIComponent(m.kunde.slice(0, 6))}`)).json() as MahnungZeile[];
    expect(kunde.some((x) => x.id === m.id)).toBe(true);
  });
});

describe('Schritt 7: Datenschutz (Abschnitt 9)', () => {
  const send = (cookie: string, method: 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) =>
    app.inject({ method, url, headers: { ...H, cookie }, ...(payload === undefined ? {} : { payload: payload as object }) });
  const owner = async <T,>(f: (c: pg.Client) => Promise<T>) => {
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL_OWNER });
    await c.connect();
    try { return await f(c); } finally { await c.end(); }
  };
  /** Offensichtlich erfundene IBAN (Bankteil nur Nullen) mit gültiger Prüfziffer */
  const testIban = () => {
    const bban = '00000000000000001';
    const zahl = (bban + 'CH00').replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
    const rest = [...zahl].reduce((r, d) => (r * 10 + Number(d)) % 97, 0);
    return `CH${String(98 - rest).padStart(2, '0')}${bban}`;
  };

  it('AHV-Nr. und IBAN liegen verschlüsselt in der Datenbank, die API liefert Klartext', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const sme = (await login('sme@example.com')).cookie;
    const ahv = Array.from({ length: 10 }, (_, i) => `756.0000.0000.0${i}`).find(isAhvNr)!;
    const k = (await send(vha, 'POST', '/api/kandidat', { nachname: 'Krypto', vorname: 'Test', ahvNr: ahv })).json() as Kandidat;
    expect(k.ahvNr).toBe(ahv);
    const iban = testIban();
    const t = await send(sme, 'PATCH', `/api/kandidat/${k.id}/teil/lohnparameter`, { stand: null, felder: { bank: [{ lohnart: 'Lohn', bank: 'Testbank', iban, lohnsaldo: 'Ja' }] } });
    expect(t.statusCode).toBe(200);
    expect(t.json().daten.bank[0].iban).toBe(iban);
    const roh = await owner(async (c) => ({
      ahv: (await c.query('SELECT ahv_nr FROM candidate WHERE id = $1', [k.id])).rows[0].ahv_nr as string,
      teil: JSON.stringify((await c.query("SELECT daten FROM candidate_teil WHERE candidate_id = $1 AND teil = 'lohnparameter'", [k.id])).rows[0].daten),
    }));
    expect(roh.ahv.startsWith('v1:')).toBe(true);
    expect(roh.ahv).not.toContain('756');
    expect(roh.teil).not.toContain(iban);
    expect(((await get(vha, `/api/kandidat/${k.id}`)).json() as Kandidat).ahvNr).toBe(ahv);
  });

  it('Löschkonzept: Frist bei Erfassung, Liste fällig, Aufbewahrung sperrt, Löschen und Anonymisieren', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const sme = (await login('sme@example.com')).cookie;
    expect((await get(vha, '/api/datenschutz/faellig')).statusCode).toBe(403);
    expect(((await get(sme, '/api/datenschutz/einstellungen')).json() as DatenschutzEinstellungen).loeschfristMonate).toBe(24);
    const neu = (await send(vha, 'POST', '/api/kandidat', { nachname: 'Frist', vorname: 'Test' })).json() as Kandidat;
    expect(neu.loeschenAb > new Date().toISOString().slice(0, 10)).toBe(true);

    const faellig = (await get(sme, '/api/datenschutz/faellig')).json() as LoeschZeile[];
    expect(faellig.length).toBe(8);
    const gesperrt = faellig.find((z) => z.aufbewahrung.includes('Einsatz'))!;
    const frei = faellig.filter((z) => !z.aufbewahrung.length);
    expect(gesperrt.aufbewahrung).toContain('Einsatz');
    expect((await send(sme, 'DELETE', `/api/kandidat/${gesperrt.id}`)).statusCode).toBe(409);
    expect((await send(sme, 'POST', `/api/kandidat/${gesperrt.id}/anonymisieren`)).statusCode).toBe(409);
    expect((await send(vha, 'DELETE', `/api/kandidat/${frei[0]!.id}`)).statusCode).toBe(403);

    // Frist verlängern
    expect((await send(sme, 'POST', `/api/kandidat/${gesperrt.id}/loeschfrist`, { loeschenAb: '2036-12-31' })).statusCode).toBe(200);
    // Löschen
    expect((await send(sme, 'DELETE', `/api/kandidat/${frei[0]!.id}`)).statusCode).toBe(200);
    expect((await get(sme, `/api/kandidat/${frei[0]!.id}`)).statusCode).toBe(404);
    // Anonymisieren
    const anon = frei[1]!.id;
    // Auch mit Bewerbung und Verlauf (Bemerkungen werden geleert)
    await owner((c) => c.query("UPDATE candidate SET dsg_einwilligung = true, dsg_am = now(), dsg_visum = 'SME' WHERE id = $1", [anon]));
    const offen = ((await get(sme, '/api/vakanzen')).json() as VakanzZeile[]).find((v) => v.status === 'Offen')!;
    const bew = await send(sme, 'POST', '/api/bewerbungen', { kandidatId: anon, vakanzId: offen.id, datum: '2026-12-01', bemerkung: 'geheim' });
    expect(bew.statusCode, bew.body).toBe(200);
    // Aktiver Kandidat eines Benutzers: nach dem Löschen nicht mehr gemeldet
    expect((await send(sme, 'PATCH', '/api/prefs', { aktiverKandidatId: frei[2]!.id })).statusCode).toBe(200);
    expect(((await get(sme, '/api/me')).json() as Me).prefs.aktiverKandidatId).toBe(frei[2]!.id);
    expect((await send(sme, 'DELETE', `/api/kandidat/${frei[2]!.id}`)).statusCode).toBe(200);
    expect(((await get(sme, '/api/me')).json() as Me).prefs.aktiverKandidatId).toBeNull();
    expect((await send(sme, 'POST', `/api/kandidat/${anon}/anonymisieren`)).statusCode).toBe(200);
    expect(await owner(async (c) => (await c.query("SELECT count(*)::int AS n FROM application_verlauf v JOIN application b ON b.id = v.application_id WHERE b.candidate_id = $1 AND v.bemerkung <> ''", [anon])).rows[0].n)).toBe(0);
    const a = (await get(sme, `/api/kandidat/${anon}`)).json() as Kandidat;
    expect(a.nachname).toBe('Anonymisiert');
    expect(a.vorname).toBe('');
    expect(a.anonymisiertAm).not.toBeNull();
    expect((await send(sme, 'POST', `/api/kandidat/${anon}/anonymisieren`)).statusCode).toBe(409);
    expect(((await get(sme, '/api/datenschutz/faellig')).json() as LoeschZeile[]).length).toBe(4);
    const reste = await owner(async (c) => (await c.query('SELECT (SELECT count(*) FROM activity WHERE candidate_id = $1)::int AS akt, (SELECT count(*) FROM candidate_teil WHERE candidate_id = $1)::int AS teile', [anon])).rows[0]);
    expect(reste).toEqual({ akt: 0, teile: 0 });
  });

  it('Auskunft als PDF mit 1 Klick und Protokoll: wer hat wann geöffnet und geändert', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const sme = (await login('sme@example.com')).cookie;
    const kand = ((await get(vha, '/api/liste/kandidaten')).json() as ListEntry[])[0]!;
    await get(vha, `/api/kandidat/${kand.id}`);
    expect((await get(vha, `/api/kandidat/${kand.id}/auskunft`)).statusCode).toBe(403);
    const pdf = await get(sme, `/api/kandidat/${kand.id}/auskunft`);
    expect(pdf.statusCode).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.headers['content-disposition']).toContain('inline');
    expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
    expect((await get(vha, '/api/protokoll')).statusCode).toBe(403);
    const p = (await get(sme, `/api/protokoll?tage=1&datensatz=${kand.id}`)).json() as ProtokollZeile[];
    expect(p.some((z) => z.visum === 'VHA' && z.aktion === 'lesen')).toBe(true);
    expect(p.some((z) => z.visum === 'SME' && z.aktion === 'exportieren' && z.felder.includes('auskunft'))).toBe(true);
    expect(p[0]!.datensatz).toMatch(/^Kandidat \d+ /);
  });

  it('Keine Standard-Felder für Gesundheit, Religion, Vorstrafen, Betreibungen; Konfession nur im Lohn-Modul', () => {
    const verboten = /gesundheit|krankheit|religion|konfession|vorstraf|strafregister|betreibung|pfaendung|schwanger/i;
    expect(Object.keys(KandidatFelder.shape).filter((k) => verboten.test(k))).toEqual([]);
    expect(Object.keys(LohnparameterFelder.shape).filter((k) => verboten.test(k)).length).toBeGreaterThan(0);
    expect(LOHN_TEILE).toContain('lohnparameter');
  });
});
