import { execSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import type { ListEntry, Me } from '@crm/shared';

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
