/* Schritt 4a: Benutzer verwalten, eigenes Passwort, erste Einrichtung auf leerer Datenbank */
import { execFileSync, execSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import type { BenutzerZeile, Me } from '@crm/shared';

let app: FastifyInstance;
const PW = () => process.env.SEED_PASSWORD!;
const H = { 'x-requested-with': 'crm' };
const ordner = new URL('..', import.meta.url).pathname;

async function login(email: string, passwort = PW()) {
  const r = await app.inject({ method: 'POST', url: '/api/login', headers: H, payload: { email, passwort } });
  const c = r.cookies.find((x) => x.name === 'sid');
  return { status: r.statusCode, cookie: c ? `sid=${c.value}` : '' };
}
const get = (cookie: string, url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
const senden = (cookie: string, method: 'POST' | 'PUT', url: string, payload: unknown) => app.inject({ method, url, headers: { ...H, cookie }, payload: payload as object });
const liste = async (cookie: string) => (await get(cookie, '/api/system/benutzer')).json() as BenutzerZeile[];
const aendern = (z: BenutzerZeile, mehr: Partial<BenutzerZeile> = {}) => {
  const n = { ...z, ...mehr };
  return { name: n.name, visum: n.visum, email: n.email, rollen: n.rollen, filialeId: n.filialeId, nurEigeneFiliale: n.nurEigeneFiliale, aktiv: n.aktiv, stand: z.mutiertAm };
};
/** Skript der ersten Einrichtung starten; Antwort ist die Zeile ERGEBNIS oder FEHLER */
function einrichten(auftrag: object) {
  let aus = '';
  try {
    aus = execFileSync('npx', ['tsx', '--env-file=../.env', 'src/db/einrichten.ts'], { cwd: ordner, input: JSON.stringify(auftrag), encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (e) {
    aus = String((e as { stdout?: string }).stdout ?? '');
  }
  const zeile = aus.split('\n').find((l) => l.startsWith('ERGEBNIS ') || l.startsWith('FEHLER ')) ?? '';
  return { art: zeile.split(' ')[0], ...(JSON.parse(zeile.slice(zeile.indexOf(' ') + 1) || '{}') as { stand?: string; meldung?: string }), aus };
}
const owner = async <T>(fn: (c: pg.Client) => Promise<T>) => {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL_OWNER });
  await c.connect();
  try { return await fn(c); } finally { await c.end(); }
};

beforeAll(async () => {
  execSync('npm run seed', { cwd: ordner, stdio: 'ignore' });
  const { buildApp } = await import('./app');
  app = await buildApp();
});
afterAll(async () => {
  await app.close();
  const { pool } = await import('./db/client');
  await pool.end();
  execSync('npm run seed', { cwd: ordner, stdio: 'ignore' }); // die Einrichtung unten hat die Testdaten ersetzt
});

describe('Benutzer verwalten', () => {
  const NEU = { name: 'Nora Keller (Test)', visum: 'nke', email: 'Nora.Keller@example.com', rollen: ['berater'], passwort: 'Ein-langes-Passwort-1' };

  it('nur mit dem Recht der Administration', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const sme = (await login('sme@example.com')).cookie;
    expect((await get(vha, '/api/system/benutzer')).statusCode).toBe(403);
    expect((await get(sme, '/api/system/benutzer')).statusCode).toBe(403);
    expect((await senden(sme, 'POST', '/api/system/benutzer', {})).statusCode).toBe(403);
    expect((await get('', '/api/system/benutzer')).statusCode).toBe(401);
  });

  it('Liste zeigt alle Benutzer mit Rolle, Filiale und Zugriff', async () => {
    const adm = (await login('adm@example.com')).cookie;
    const alle = await liste(adm);
    expect(alle.map((b) => b.visum).sort()).toEqual(['ADM', 'LBR', 'SME', 'VHA']);
    const vha = alle.find((b) => b.visum === 'VHA')!;
    expect(vha).toMatchObject({ email: 'vha@example.com', aktiv: true, rollen: ['berater'], filiale: 'Zürich', nurEigeneFiliale: true });
    expect(alle.find((b) => b.visum === 'SME')!.nurEigeneFiliale).toBe(false);
    expect(JSON.stringify(alle)).not.toMatch(/scrypt|password/i);
  });

  it('anlegen: Prüfungen, dann Anmeldung mit den gewählten Rechten', async () => {
    const adm = (await login('adm@example.com')).cookie;
    const bern = (await liste(adm)).find((b) => b.visum === 'LBR')!.filialeId;
    const neu = { ...NEU, filialeId: bern, nurEigeneFiliale: true };
    expect((await senden(adm, 'POST', '/api/system/benutzer', { ...neu, passwort: 'zu-kurz' })).statusCode).toBe(400);
    expect((await senden(adm, 'POST', '/api/system/benutzer', { ...neu, rollen: [] })).statusCode).toBe(400);
    expect((await senden(adm, 'POST', '/api/system/benutzer', { ...neu, rollen: ['chef'] })).statusCode).toBe(400);
    expect((await senden(adm, 'POST', '/api/system/benutzer', { ...neu, visum: 'vha' })).statusCode).toBe(409);
    expect((await senden(adm, 'POST', '/api/system/benutzer', { ...neu, email: 'VHA@example.com' })).statusCode).toBe(409);
    expect((await senden(adm, 'POST', '/api/system/benutzer', { ...neu, filialeId: '00000000-0000-4000-8000-000000000000' })).statusCode).toBe(400);
    const r = await senden(adm, 'POST', '/api/system/benutzer', neu);
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ name: NEU.name, visum: 'NKE', email: 'nora.keller@example.com', filiale: 'Bern', erfasstVisum: 'ADM', aktiv: true });
    const nke = await login('NORA.keller@example.com', NEU.passwort);
    expect(nke.status).toBe(200);
    const me = (await get(nke.cookie, '/api/me')).json() as Me;
    expect(me.filiale.name).toBe('Bern');
    expect(me.rechte).toContain('kandidat.schreiben');
    expect(me.rechte).not.toContain('einstellungen.verwalten');
    // sieht nur Kandidaten der eigenen Filiale
    const eigene = await owner(async (c) => (await c.query('SELECT count(*)::int AS n FROM candidate WHERE branch_id = $1', [bern])).rows[0].n as number);
    expect(((await get(nke.cookie, '/api/liste/kandidaten')).json() as unknown[]).length).toBe(eigene);
    const p = await owner(async (c) => (await c.query("SELECT aktion, visum FROM audit_log WHERE tabelle = 'app_user' AND datensatz_id = $1", [(r.json() as BenutzerZeile).id])).rows);
    expect(p).toEqual([{ aktion: 'erfassen', visum: 'ADM' }]);
  });

  it('ändern: Rolle und Filiale gelten sofort, veralteter Stand wird abgelehnt', async () => {
    const adm = (await login('adm@example.com')).cookie;
    const nke = await login('nora.keller@example.com', NEU.passwort);
    const z = (await liste(adm)).find((b) => b.visum === 'NKE')!;
    const r = await senden(adm, 'PUT', `/api/system/benutzer/${z.id}`, aendern(z, { rollen: ['backoffice'], nurEigeneFiliale: false }));
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ rollen: ['backoffice'], nurEigeneFiliale: false, mutiertVisum: 'ADM' });
    expect(((await get(nke.cookie, '/api/me')).json() as Me).rechte).toContain('lohn.lesen');
    expect((await senden(adm, 'PUT', `/api/system/benutzer/${z.id}`, aendern(z, { name: 'Anders (Test)' }))).statusCode).toBe(409);
    expect((await senden(adm, 'PUT', `/api/system/benutzer/${z.id}`, aendern(r.json() as BenutzerZeile, { visum: 'SME' }))).statusCode).toBe(409);
    expect((await senden(adm, 'PUT', '/api/system/benutzer/00000000-0000-4000-8000-000000000000', aendern(z))).statusCode).toBe(404);
  });

  it('sperren: sofort abgemeldet, keine Anmeldung mehr; entsperren geht', async () => {
    const adm = (await login('adm@example.com')).cookie;
    const nke = await login('nora.keller@example.com', NEU.passwort);
    let z = (await liste(adm)).find((b) => b.visum === 'NKE')!;
    z = (await senden(adm, 'PUT', `/api/system/benutzer/${z.id}`, aendern(z, { aktiv: false }))).json() as BenutzerZeile;
    expect(z.aktiv).toBe(false);
    expect((await get(nke.cookie, '/api/me')).statusCode).toBe(401);
    expect((await login('nora.keller@example.com', NEU.passwort)).status).toBe(401);
    z = (await senden(adm, 'PUT', `/api/system/benutzer/${z.id}`, aendern(z, { aktiv: true }))).json() as BenutzerZeile;
    expect((await login('nora.keller@example.com', NEU.passwort)).status).toBe(200);
  });

  it('eigenes Konto: nicht sperren, Administration bleibt, Passwort nicht über die Verwaltung', async () => {
    const adm = (await login('adm@example.com')).cookie;
    const ich = (await liste(adm)).find((b) => b.visum === 'ADM')!;
    expect((await senden(adm, 'PUT', `/api/system/benutzer/${ich.id}`, aendern(ich, { aktiv: false }))).statusCode).toBe(409);
    expect((await senden(adm, 'PUT', `/api/system/benutzer/${ich.id}`, aendern(ich, { rollen: ['backoffice'] }))).statusCode).toBe(409);
    expect((await senden(adm, 'POST', `/api/system/benutzer/${ich.id}/passwort`, { passwort: 'Ein-anderes-Passwort-9' })).statusCode).toBe(409);
    expect((await senden(adm, 'PUT', `/api/system/benutzer/${ich.id}`, aendern(ich, { name: 'Admin Neu (Test)' }))).statusCode).toBe(200);
  });

  it('Passwort zurücksetzen: altes gilt nicht mehr, Sitzungen enden', async () => {
    const adm = (await login('adm@example.com')).cookie;
    const nke = await login('nora.keller@example.com', NEU.passwort);
    const z = (await liste(adm)).find((b) => b.visum === 'NKE')!;
    expect((await senden(adm, 'POST', `/api/system/benutzer/${z.id}/passwort`, { passwort: 'kurz' })).statusCode).toBe(400);
    expect((await senden(adm, 'POST', `/api/system/benutzer/${z.id}/passwort`, { passwort: 'Zurueckgesetzt-2026' })).statusCode).toBe(200);
    expect((await get(nke.cookie, '/api/me')).statusCode).toBe(401);
    expect((await login('nora.keller@example.com', NEU.passwort)).status).toBe(401);
    expect((await login('nora.keller@example.com', 'Zurueckgesetzt-2026')).status).toBe(200);
  });

  it('Passwort zurücksetzen hebt die Sperre nach Fehlversuchen auf', async () => {
    const adm = (await login('adm@example.com')).cookie;
    const z = (await liste(adm)).find((b) => b.visum === 'NKE')!;
    for (let i = 0; i < 5; i++) await login('nora.keller@example.com', `falsch-falsch-${i}`);
    expect((await login('nora.keller@example.com', 'Zurueckgesetzt-2026')).status).toBe(401); // gesperrt: gleiche Antwort wie «falsch»
    expect((await senden(adm, 'POST', `/api/system/benutzer/${z.id}/passwort`, { passwort: 'Zurueckgesetzt-2026' })).statusCode).toBe(200);
    expect((await login('nora.keller@example.com', 'Zurueckgesetzt-2026')).status).toBe(200);
  });

  it('Auswahl der Filialen für die Verwaltung: alle Filialen, nur für die Administration', async () => {
    const adm = (await login('adm@example.com')).cookie;
    const vha = (await login('vha@example.com')).cookie;
    expect(((await get(adm, '/api/system/filialen')).json() as { name: string }[]).map((f) => f.name)).toEqual(['Bern', 'Zürich']);
    expect((await get(vha, '/api/system/filialen')).statusCode).toBe(403);
  });

  it('Protokoll des Servers: Datenbankfehler ohne die Werte der Abfrage', async () => {
    const { ohneWerte } = await import('./app');
    const fehler = Object.assign(new Error('Failed query: insert into app_user\nparams: geheim@example.com,scrypt$hash'), { query: 'insert into app_user', params: ['geheim@example.com'], cause: new Error('duplicate key value') });
    expect(ohneWerte(fehler)).toContain('insert into app_user');
    expect(ohneWerte(fehler)).toContain('duplicate key value');
    expect(ohneWerte(fehler)).not.toMatch(/geheim@example\.com|scrypt/);
  });

  it('eigenes Passwort ändern: nur mit dem bisherigen, andere Sitzungen enden', async () => {
    const eins = await login('nora.keller@example.com', 'Zurueckgesetzt-2026');
    const zwei = await login('nora.keller@example.com', 'Zurueckgesetzt-2026');
    expect((await senden(eins.cookie, 'POST', '/api/me/passwort', { alt: 'falsch-falsch', neu: 'Mein-eigenes-Passwort' })).statusCode).toBe(403);
    expect((await senden(eins.cookie, 'POST', '/api/me/passwort', { alt: 'Zurueckgesetzt-2026', neu: 'kurz' })).statusCode).toBe(400);
    expect((await senden(eins.cookie, 'POST', '/api/me/passwort', { alt: 'Zurueckgesetzt-2026', neu: 'Zurueckgesetzt-2026' })).statusCode).toBe(400);
    expect((await senden(eins.cookie, 'POST', '/api/me/passwort', { alt: 'Zurueckgesetzt-2026', neu: 'Mein-eigenes-Passwort' })).statusCode).toBe(200);
    expect((await get(eins.cookie, '/api/me')).statusCode).toBe(200);
    expect((await get(zwei.cookie, '/api/me')).statusCode).toBe(401);
    expect((await login('nora.keller@example.com', 'Zurueckgesetzt-2026')).status).toBe(401);
    expect((await login('nora.keller@example.com', 'Mein-eigenes-Passwort')).status).toBe(200);
  });

  it('eigenes Passwort ändern: nach 5 falschen Versuchen gesperrt, gleicher Topf wie die Anmeldung an diesem PC', async () => {
    const lbr = (await login('lbr@example.com')).cookie;
    for (let i = 0; i < 5; i++) expect((await senden(lbr, 'POST', '/api/me/passwort', { alt: `falsch-${i}`, neu: 'Mein-eigenes-Passwort' })).statusCode).toBe(403);
    expect((await senden(lbr, 'POST', '/api/me/passwort', { alt: PW(), neu: 'Mein-eigenes-Passwort' })).statusCode).toBe(429);
    expect((await login('lbr@example.com')).status).toBe(401); // am selben PC ist auch die Anmeldung gesperrt
    const anderswo = await app.inject({ method: 'POST', url: '/api/login', headers: H, payload: { email: 'lbr@example.com', passwort: PW() }, remoteAddress: '192.168.1.20' });
    expect(anderswo.statusCode).toBe(200); // an einem anderen PC nicht
  });

  it('eigenes Passwort ändern: viele gleichzeitige falsche Versuche, höchstens 5 werden geprüft', async () => {
    const sme = (await login('sme@example.com')).cookie;
    const r = await Promise.all(Array.from({ length: 20 }, (_, i) => senden(sme, 'POST', '/api/me/passwort', { alt: `falsch-falsch-${i}`, neu: 'Mein-eigenes-Passwort' })));
    expect(r.filter((x) => x.statusCode === 403).length).toBe(5);
    expect(r.filter((x) => x.statusCode === 429).length).toBe(15);
  }, 60000);

  it('eigenes Passwort ändern mit richtigem Passwort: zählt weder als Anmeldung noch als Fehlversuch', async () => {
    const vha = (await login('vha@example.com')).cookie;
    const zaehlen = () => owner(async (c) => (await c.query("SELECT count(*)::int AS n FROM login_attempt WHERE user_id = (SELECT id FROM app_user WHERE email = 'vha@example.com')")).rows[0].n as number);
    const vorher = await zaehlen();
    const meVorher = ((await get(vha, '/api/me')).json() as Me).login;
    expect((await senden(vha, 'POST', '/api/me/passwort', { alt: PW(), neu: 'Veras-neues-Passwort' })).statusCode).toBe(200);
    expect(await zaehlen()).toBe(vorher);
    expect(((await get(vha, '/api/me')).json() as Me).login).toEqual(meVorher);
    expect((await login('vha@example.com', 'Veras-neues-Passwort')).status).toBe(200);
  });

  it('Sperre von einem anderen PC: Wer sein Passwort selbst ändert, hebt sie auf', async () => {
    const von = (ip: string, passwort: string) => app.inject({ method: 'POST', url: '/api/login', headers: H, payload: { email: 'vha@example.com', passwort }, remoteAddress: ip });
    const vha = (await login('vha@example.com', 'Veras-neues-Passwort')).cookie;
    for (let i = 0; i < 5; i++) await von('192.168.1.50', 'falsch-falsch');
    expect((await von('192.168.1.50', 'Veras-neues-Passwort')).statusCode).toBe(401);
    expect((await senden(vha, 'POST', '/api/me/passwort', { alt: 'Veras-neues-Passwort', neu: 'Veras-drittes-Passwort' })).statusCode).toBe(200);
    expect((await von('192.168.1.50', 'Veras-drittes-Passwort')).statusCode).toBe(200);
  });

  it('Datenbank: Die App-Rolle kann ausserhalb des eigenen Mandanten nichts an Benutzern ändern', async () => {
    const { pool } = await import('./db/client');
    const fremd = await owner(async (c) => {
      const t = (await c.query("INSERT INTO tenant (name, is_test) VALUES ('Fremd AG (Test)', true) RETURNING id")).rows[0].id as string;
      const b = (await c.query("INSERT INTO branch (tenant_id, name, kuerzel) VALUES ($1, 'Basel', 'BS') RETURNING id", [t])).rows[0].id as string;
      const u = (await c.query("INSERT INTO app_user (email, name, visum, password_hash) VALUES ('fremd@example.com', 'Fremd (Test)', 'FRE', 'x') RETURNING id")).rows[0].id as string;
      await c.query("INSERT INTO membership (tenant_id, user_id, roles, home_branch_id) VALUES ($1, $2, '{admin}', $3)", [t, u, b]);
      return { t, b, u };
    });
    const eigener = await owner(async (c) => (await c.query("SELECT tenant_id AS t, user_id AS u FROM membership m JOIN app_user a ON a.id = m.user_id WHERE a.visum = 'VHA'")).rows[0] as { t: string; u: string });
    const c = await pool.connect();
    try {
      // ohne Mandant: gar nichts
      expect((await c.query("UPDATE app_user SET name = 'x' WHERE id = $1", [fremd.u])).rowCount).toBe(0);
      expect((await c.query("UPDATE membership SET roles = '{admin}' WHERE user_id = $1", [eigener.u])).rowCount).toBe(0);
      await c.query('BEGIN');
      await c.query("SELECT set_config('app.tenant_id', $1, true)", [eigener.t]);
      expect((await c.query("UPDATE app_user SET name = 'x' WHERE id = $1", [fremd.u])).rowCount).toBe(0);
      expect((await c.query("UPDATE membership SET roles = '{}' WHERE user_id = $1", [fremd.u])).rowCount).toBe(0);
      await expect(c.query("INSERT INTO membership (tenant_id, user_id, roles, home_branch_id) VALUES ($1, $2, '{admin}', $3)", [fremd.t, eigener.u, fremd.b])).rejects.toThrow(/row-level security/);
      await c.query('ROLLBACK');
      await expect(c.query('DELETE FROM membership WHERE user_id = $1', [eigener.u])).rejects.toThrow(/permission denied/);
      await expect(c.query("INSERT INTO tenant (name) VALUES ('Eigene AG')")).rejects.toThrow(/permission denied/);
    } finally {
      await c.query('ROLLBACK').catch(() => {});
      c.release();
    }
    // der Verwalter eines Mandanten sieht und ändert keine Benutzer eines anderen
    const adm = (await login('adm@example.com')).cookie;
    expect((await liste(adm)).some((b) => b.visum === 'FRE')).toBe(false);
    expect((await senden(adm, 'POST', `/api/system/benutzer/${fremd.u}/passwort`, { passwort: 'Ein-anderes-Passwort-9' })).statusCode).toBe(404);
    await owner((c2) => c2.query("DELETE FROM membership WHERE tenant_id = $1; ", [fremd.t]).then(() => c2.query('DELETE FROM app_user WHERE id = $1', [fremd.u])).then(() => c2.query('DELETE FROM branch WHERE tenant_id = $1', [fremd.t])).then(() => c2.query('DELETE FROM tenant WHERE id = $1', [fremd.t])));
  });
});

describe('Erste Einrichtung (Desktop): leere Datenbank mit eigenem Konto', () => {
  const ICH = { firma: 'Eigene Personal AG (Test)', filiale: 'Hauptsitz', name: 'Erika Eigen (Test)', visum: 'ee', email: 'Erika@example.com', passwort: 'Mein-erstes-Passwort' };

  it('Testdaten einer Demo: Stand «test», anlegen wird abgelehnt', () => {
    expect(einrichten({ auftrag: 'stand' })).toMatchObject({ art: 'ERGEBNIS', stand: 'test' });
    expect(einrichten({ auftrag: 'anlegen', daten: ICH })).toMatchObject({ art: 'FEHLER', meldung: 'Die Datenbank ist schon eingerichtet.' });
  });

  it('Fehlertexte enthalten nie das Passwort', () => {
    const kaputt = einrichten({ auftrag: 'anlegen', daten: { ...ICH, email: 'keine-adresse', passwort: 'Geheim-Geheim-Geheim' } });
    expect(kaputt.art).toBe('FEHLER');
    expect(kaputt.aus).not.toContain('Geheim-Geheim-Geheim');
    expect(einrichten({ auftrag: 'anlegen', daten: { ...ICH, passwort: 'kurz' } }).meldung).toContain('mindestens 12 Zeichen');
  });

  it('leeren, anlegen, anmelden: Firma ohne Testdaten, Konto mit allen Rechten', async () => {
    expect(einrichten({ auftrag: 'leeren' })).toMatchObject({ art: 'ERGEBNIS', stand: 'leer' });
    expect(einrichten({ auftrag: 'anlegen', daten: ICH })).toMatchObject({ art: 'ERGEBNIS', stand: 'bereit' });
    expect(einrichten({ auftrag: 'anlegen', daten: ICH }).art).toBe('FEHLER');
    expect(einrichten({ auftrag: 'leeren' })).toMatchObject({ art: 'FEHLER' }); // echte Firma: nie löschen
    expect((await login('adm@example.com')).status).toBe(401);
    const ich = await login('erika@example.com', ICH.passwort);
    expect(ich.status).toBe(200);
    const me = (await get(ich.cookie, '/api/me')).json() as Me;
    expect(me).toMatchObject({ user: { name: ICH.name, visum: 'EE' }, tenant: { name: ICH.firma, isTest: false }, filiale: { name: 'Hauptsitz' } });
    for (const r of ['einstellungen.verwalten', 'kandidat.schreiben', 'lohn.lesen', 'datenschutz.verwalten']) expect(me.rechte).toContain(r);
    expect((await get(ich.cookie, '/api/liste/kandidaten')).json()).toEqual([]);
    expect((await get(ich.cookie, '/api/liste/kunden')).json()).toEqual([]);
    expect((await liste(ich.cookie)).map((b) => b.visum)).toEqual(['EE']);
    const zahlen = await owner(async (c) => (await c.query("SELECT (SELECT count(*) FROM regelwert WHERE gav = '')::int AS basis, (SELECT count(*) FROM regelwert WHERE mutiert_visum = 'SYSTEM')::int AS gav, (SELECT count(*) FROM vorlage)::int AS vorlagen, (SELECT count(*) FROM plz_koordinate)::int AS plz")).rows[0]);
    expect(zahlen.basis).toBe(10);
    expect(zahlen.gav).toBeGreaterThan(0);
    expect(zahlen.vorlagen).toBe(0);
    expect(zahlen.plz).toBeGreaterThan(3000);
  });

  it('auf der leeren Firma arbeiten: Kandidat erfassen und weiteren Benutzer anlegen', async () => {
    const ich = (await login('erika@example.com', ICH.passwort)).cookie;
    const me = (await get(ich, '/api/me')).json() as Me;
    const k = await senden(ich, 'POST', '/api/kandidat', { nachname: 'Muster (Test)', vorname: 'Max', ahvNr: '756.0000.0000.02' });
    expect(k.statusCode).toBe(200);
    expect(((await get(ich, '/api/liste/kandidaten')).json() as unknown[]).length).toBe(1);
    const r = await senden(ich, 'POST', '/api/system/benutzer', { name: 'Zweite Person (Test)', visum: 'ZP', email: 'zweite@example.com', rollen: ['berater'], filialeId: me.filiale.id, nurEigeneFiliale: false, passwort: 'Zweites-Passwort-12' });
    expect(r.statusCode).toBe(200);
    expect((await login('zweite@example.com', 'Zweites-Passwort-12')).status).toBe(200);
  });
});
