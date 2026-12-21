import { execSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { isAhvNr, isUid, type Kontakt, type Kostenstelle, type Lohndaten, type Teil, type HistoryZeile, type StartZeile, type Kandidat, type KandidatVorschau, type Kunde, type ListEntry, type Me } from '@crm/shared';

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
