import { execSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { isAhvNr, type HistoryZeile, type Kandidat, type KandidatVorschau, type Kunde, type ListEntry, type Me } from '@crm/shared';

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
  it('Sperre nach 5 Fehlversuchen', async () => {
    for (let i = 0; i < 5; i++) await login('lbr@example.com', 'falsch-falsch');
    expect((await login('lbr@example.com')).status).toBe(429);
  });
  it('Logout macht Sitzung ungültig', async () => {
    const { cookie } = await login('sme@example.com');
    await app.inject({ method: 'POST', url: '/api/logout', headers: { ...H, cookie } });
    expect((await get(cookie, '/api/me')).statusCode).toBe(401);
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
