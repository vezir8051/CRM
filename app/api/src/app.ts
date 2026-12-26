/* HTTP-Schicht: Sitzung prüfen, Rechte prüfen, Eingaben validieren, dann Fachlogik im Mandantenkontext. */
import Fastify, { type FastifyReply } from 'fastify';
import cookie from '@fastify/cookie';
import { and, asc, count, desc, eq, gt, ilike, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { ActivityInput, Kriterien, LISTEN, LoginInput, PrefsInput, SavedSearchInput, type Kopf, type ListEntry, type Me, type SavedSearch } from '@crm/shared';
import { authDb, pool, withCtx } from './db/client';
import { activity, appUser, branch, candidate, contact, customer, loginAttempt, membership, savedSearch, tenant, userPref, vacancy } from './db/schema';
import { DUMMY_HASH, verifyPassword } from './auth/password';
import { COOKIE, createSession, destroySession, loadSession, type Auth } from './auth/session';
import { kontoSperre, quelleDer, versuchBuchen, versuchGut } from './auth/sperre';
import { auditNew, ctxOf, IdParam, like, need, Problem } from './http';
import { nextNr, protokoll, stammdatenRoutes } from './routes/stammdaten';
import { startRoutes } from './routes/start';
import { vakanzenRoutes } from './routes/vakanzen';
import { teileRoutes } from './routes/teile';
import { verleihRoutes } from './routes/verleih';
import { dokumenteRoutes } from './routes/dokumente';
import { schritt6Routes } from './routes/schritt6';
import { datenschutzRoutes } from './routes/datenschutz';
import { benutzerRoutes } from './routes/benutzer';
import { schluesselPruefen } from './krypto';

declare module 'fastify' {
  interface FastifyRequest {
    auth: Auth;
  }
}

/** Text eines Fehlers fürs Protokoll. Fehler der Datenbank kommen von drizzle als «Failed query: … params: …» mit allen
 *  Werten der Abfrage (Personendaten, Passwort-Hash): dann nur die Abfrage und die Ursache ohne Werte. */
export function ohneWerte(err: unknown): string {
  const e = err as Error & { query?: string; cause?: Error };
  if (typeof e?.query === 'string' && e.cause) return `Datenbankfehler bei: ${e.query}\n${e.cause.stack ?? e.cause.message}`;
  return e?.stack ?? String(err);
}

export async function buildApp(opts: { secureCookie?: boolean } = {}) {
  schluesselPruefen();
  const app = Fastify({ logger: false, bodyLimit: 256 * 1024 });
  await app.register(cookie);

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof Problem) return reply.status(err.status).type('application/problem+json').send({ status: err.status, title: err.title, detail: err.detail });
    if (err instanceof z.ZodError) {
      return reply.status(400).type('application/problem+json').send({ status: 400, title: 'Ungültige Eingabe', detail: err.issues.map((i) => i.message).join('; ') });
    }
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    // Nur Stack loggen: DB-Fehler enthalten in 'detail' sonst Feldwerte (Personendaten)
    if (status >= 500) console.error(ohneWerte(err));
    return reply.status(status).type('application/problem+json').send({ status, title: status >= 500 ? 'Interner Fehler' : (err as Error).message });
  });

  // Sitzung und CSRF-Schutz für alle /api-Routen ausser Login und Health
  app.addHook('preHandler', async (req) => {
    const path = req.routeOptions.url ?? '';
    if (!path.startsWith('/api/') || path === '/api/login' || path === '/api/health') return;
    if (req.method !== 'GET' && req.headers['x-requested-with'] !== 'crm') throw new Problem(403, 'Anfrage abgelehnt', 'Fehlender Schutz-Header.');
    const auth = await loadSession(req.cookies[COOKIE]);
    if (!auth) throw new Problem(401, 'Nicht angemeldet');
    req.auth = auth;
  });

  const setCookie = (reply: FastifyReply, token: string) =>
    reply.setCookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: opts.secureCookie ?? false, path: '/', maxAge: 12 * 3600 });

  /* ---------- Anmeldung ---------- */

  app.get('/api/health', async () => {
    await pool.query('SELECT 1');
    return { ok: true };
  });

  app.post('/api/login', async (req, reply) => {
    if (req.headers['x-requested-with'] !== 'crm') throw new Problem(403, 'Anfrage abgelehnt');
    const quelle = quelleDer(req); // zuerst lesen: Nach einem Abbruch der Verbindung ist die Adresse weg
    const { email, passwort } = LoginInput.parse(req.body);
    const [u] = await authDb.select().from(appUser).where(sql`lower(${appUser.email}) = lower(${email})`);
    // Immer dieselbe Antwort und dieselben Schritte: unbekannte E-Mail, gesperrtes Konto, falsches Passwort und
    // «zu viele Fehlversuche» lassen sich von aussen nicht unterscheiden.
    const fehler = new Problem(401, 'Anmeldung fehlgeschlagen', 'E-Mail oder Passwort stimmt nicht.');
    const konto = u?.aktiv ? u : null;
    const versuch = await versuchBuchen(konto?.id ?? null, quelle, email.toLowerCase());
    // Immer genau eine Prüfung. Bei einer Sperre wird das echte Passwort gar nicht geprüft.
    const ok = await verifyPassword(passwort, konto && versuch !== null ? konto.passwordHash : DUMMY_HASH);
    if (!konto || versuch === null || !ok) throw fehler;
    const [m] = await authDb.select().from(membership).where(eq(membership.userId, konto.id)).limit(1);
    if (!m) throw new Problem(403, 'Kein Zugang', 'Der Benutzer ist keinem Mandanten zugeordnet.');
    // Die Sitzung nur anlegen, wenn Passwort und «aktiv» noch dieselben sind wie eben geprüft (unter der Sperre des
    // Kontos): Setzt jemand in diesem Augenblick ein neues Passwort, gilt die Anmeldung mit dem alten nicht mehr.
    const token = await authDb.transaction(async (tx) => {
      await kontoSperre(tx, konto.id);
      const [jetzt] = await tx.select({ h: appUser.passwordHash, aktiv: appUser.aktiv }).from(appUser).where(eq(appUser.id, konto.id));
      if (!jetzt?.aktiv || jetzt.h !== konto.passwordHash) return null; // die Buchung bleibt ein Fehlversuch
      await versuchGut(tx, versuch);
      return createSession(konto.id, m.tenantId, tx);
    });
    if (!token) throw fehler;
    setCookie(reply, token);
    return { ok: true };
  });

  app.post('/api/logout', async (req, reply) => {
    const token = req.cookies[COOKIE];
    if (token) await destroySession(token);
    reply.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/api/me', async (req): Promise<Me> => {
    const a = req.auth;
    // Letztes Login = das erfolgreiche Login vor der aktuellen Sitzung; Fehlversuche seither
    const oks = await authDb
      .select({ am: loginAttempt.am })
      .from(loginAttempt)
      .where(and(eq(loginAttempt.userId, a.userId), eq(loginAttempt.ok, true)))
      .orderBy(desc(loginAttempt.am))
      .limit(2);
    const vorher = oks[1]?.am ?? null;
    const [{ n }] = (await authDb
      .select({ n: count() })
      .from(loginAttempt)
      .where(and(eq(loginAttempt.userId, a.userId), eq(loginAttempt.ok, false), vorher ? gt(loginAttempt.am, vorher) : undefined))) as [{ n: number }];
    const [t] = await authDb.select().from(tenant).where(eq(tenant.id, a.tenantId));
    return withCtx(ctxOf(a), async (tx) => {
      const [b] = await tx.select().from(branch).where(eq(branch.id, a.homeBranchId));
      const [p] = await tx.select().from(userPref);
      // Gelöschte oder nicht mehr sichtbare Datensätze nicht als aktiv melden
      const gibt = async (t: typeof candidate | typeof customer, id: string | null | undefined) => (id && (await tx.select({ id: t.id }).from(t).where(eq(t.id, id))).length ? id : null);
      return {
        user: { id: a.userId, name: a.name, visum: a.visum, email: a.email },
        tenant: { name: t!.name, hotline: t!.hotline, supportMail: t!.supportMail, isTest: t!.isTest },
        filiale: { id: b!.id, name: b!.name },
        rollen: a.rollen,
        rechte: a.rechte,
        login: { letztesLogin: vorher?.toISOString() ?? null, fehlversuche: n },
        prefs: {
          aktiverKandidatId: await gibt(candidate, p?.aktiverKandidatId),
          aktiverKundeId: await gibt(customer, p?.aktiverKundeId),
          design: p?.design ?? 'modern',
          darstellung: p?.darstellung ?? 'auto',
          sprache: p?.sprache ?? 'de',
        },
      };
    });
  });

  app.patch('/api/prefs', async (req) => {
    const input = PrefsInput.parse(req.body);
    const a = req.auth;
    await withCtx(ctxOf(a), (tx) =>
      tx.insert(userPref).values({ tenantId: a.tenantId, userId: a.userId, ...input }).onConflictDoUpdate({ target: [userPref.tenantId, userPref.userId], set: input }),
    );
    return { ok: true };
  });

  /* ---------- Linke Spalte ---------- */

  app.get('/api/liste/:liste', async (req): Promise<ListEntry[]> => {
    const { liste } = z.object({ liste: z.enum(LISTEN) }).parse(req.params);
    const { suche } = z.object({ suche: z.uuid().optional() }).parse(req.query);
    const a = req.auth;
    need(req, liste === 'kandidaten' ? 'kandidat.lesen' : 'kunde.lesen');
    return withCtx(ctxOf(a), async (tx) => {
      let k = Kriterien.parse({});
      if (suche) {
        const [s] = await tx.select().from(savedSearch).where(eq(savedSearch.id, suche));
        if (!s) throw new Problem(404, 'Suche nicht gefunden');
        k = Kriterien.parse(s.kriterien);
      }
      if (liste === 'kandidaten') {
        const w: (SQL | undefined)[] = [];
        if (k.text) w.push(or(ilike(candidate.nachname, like(k.text)), ilike(candidate.vorname, like(k.text)), sql`${candidate.nr}::text = ${k.text}`));
        if (k.ort) w.push(or(ilike(candidate.ort, like(k.ort)), ilike(candidate.plz, `${k.ort.replace(/[\\%_]/g, '')}%`)));
        if (k.status) w.push(eq(candidate.status, k.status));
        if (k.nurMeine) w.push(eq(candidate.beraterId, a.userId));
        const rows = await tx.select({ id: candidate.id, nr: candidate.nr, n: candidate.nachname, v: candidate.vorname }).from(candidate).where(and(...w)).orderBy(asc(candidate.nachname));
        return rows.map((r) => ({ id: r.id, nr: r.nr, label: `${r.n} ${r.v}`.trim() }));
      }
      const w: (SQL | undefined)[] = [];
      if (k.text) w.push(liste === 'kunden' ? or(ilike(customer.firma, like(k.text)), sql`${customer.nr}::text = ${k.text}`) : or(ilike(contact.nachname, like(k.text)), ilike(contact.vorname, like(k.text)), ilike(customer.firma, like(k.text))));
      if (k.ort) w.push(or(ilike(customer.ort, like(k.ort)), ilike(customer.plz, `${k.ort.replace(/[\\%_]/g, '')}%`)));
      if (k.status) w.push(eq(customer.status, k.status));
      if (k.nurMeine) w.push(eq(customer.beraterId, a.userId));
      if (liste === 'kunden') {
        const rows = await tx.select({ id: customer.id, nr: customer.nr, f: customer.firma, o: customer.ort }).from(customer).where(and(...w)).orderBy(asc(customer.firma));
        return rows.map((r) => ({ id: r.id, nr: r.nr, label: r.o ? `${r.f}, ${r.o}` : r.f }));
      }
      const rows = await tx
        .select({ id: contact.id, nr: contact.nr, n: contact.nachname, v: contact.vorname, f: customer.firma, cid: customer.id })
        .from(contact)
        .innerJoin(customer, eq(customer.id, contact.customerId))
        .where(and(...w))
        .orderBy(asc(contact.nachname));
      return rows.map((r) => ({ id: r.id, nr: r.nr, label: `${r.n} ${r.v}, ${r.f}`, customerId: r.cid }));
    });
  });

  /* ---------- Gespeicherte Suchen ---------- */

  app.get('/api/suchen', async (req): Promise<SavedSearch[]> =>
    withCtx(ctxOf(req.auth), async (tx) => {
      const rows = await tx.select().from(savedSearch).orderBy(asc(savedSearch.name));
      return rows.map((r) => ({ id: r.id, liste: r.liste as SavedSearch['liste'], name: r.name, kriterien: Kriterien.parse(r.kriterien) }));
    }),
  );

  app.post('/api/suchen', async (req) => {
    const input = SavedSearchInput.parse(req.body);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [r] = await tx.insert(savedSearch).values({ tenantId: a.tenantId, userId: a.userId, ...input, ...auditNew(a) }).returning({ id: savedSearch.id });
      return r;
    });
  });

  app.delete('/api/suchen/:id', async (req) => {
    const { id } = IdParam.parse(req.params);
    const n = await withCtx(ctxOf(req.auth), (tx) => tx.delete(savedSearch).where(eq(savedSearch.id, id)).returning({ id: savedSearch.id }));
    if (!n.length) throw new Problem(404, 'Suche nicht gefunden');
    return { ok: true };
  });

  /* ---------- Kopfzeile des aktiven Datensatzes ---------- */

  app.get('/api/kandidat/:id/kopf', async (req): Promise<Kopf> => {
    need(req, 'kandidat.lesen');
    const { id } = IdParam.parse(req.params);
    const [r] = await withCtx(ctxOf(req.auth), (tx) => tx.select().from(candidate).where(eq(candidate.id, id)));
    if (!r) throw new Problem(404, 'Kandidat nicht gefunden', 'Er existiert nicht oder gehört zu einer anderen Filiale.');
    return { id: r.id, nr: r.nr, name: `${r.nachname} ${r.vorname}`.trim(), ort: r.ort };
  });

  app.get('/api/kunde/:id/kopf', async (req): Promise<Kopf> => {
    need(req, 'kunde.lesen');
    const { id } = IdParam.parse(req.params);
    const [r] = await withCtx(ctxOf(req.auth), (tx) => tx.select().from(customer).where(eq(customer.id, id)));
    if (!r) throw new Problem(404, 'Kunde nicht gefunden', 'Er existiert nicht oder gehört zu einer anderen Filiale.');
    return { id: r.id, nr: r.nr, name: r.firma, ort: r.ort };
  });

  /* ---------- Aktivität ---------- */

  app.post('/api/aktivitaet', async (req) => {
    need(req, 'aktivitaet.schreiben');
    const input = ActivityInput.parse(req.body);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      // Filiale vom Bezug übernehmen; RLS stellt sicher, dass der Bezug sichtbar ist
      const [c] = input.candidateId ? await tx.select({ b: candidate.branchId }).from(candidate).where(eq(candidate.id, input.candidateId)) : [];
      const [k] = input.customerId ? await tx.select({ b: customer.branchId }).from(customer).where(eq(customer.id, input.customerId)) : [];
      if ((input.candidateId && !c) || (input.customerId && !k)) throw new Problem(404, 'Datensatz nicht gefunden');
      if (input.contactId) {
        const [ct] = await tx.select({ cid: contact.customerId }).from(contact).where(eq(contact.id, input.contactId));
        if (!ct || ct.cid !== input.customerId) throw new Problem(400, 'Kontakt gehört nicht zu diesem Kunden');
      }
      if (input.vakanzId) {
        const [v] = await tx.select({ cid: vacancy.customerId }).from(vacancy).where(eq(vacancy.id, input.vakanzId));
        if (!v || v.cid !== input.customerId) throw new Problem(400, 'Vakanz gehört nicht zu diesem Kunden');
      }
      const nr = await nextNr(tx, a.tenantId, 'aktivitaet');
      const { vakanzId, ...rest } = input;
      const [r] = await tx
        .insert(activity)
        .values({ tenantId: a.tenantId, branchId: (c ?? k)!.b, nr, ...rest, vacancyId: vakanzId, datum: new Date(input.datum), faelligAm: input.faelligAm ? new Date(input.faelligAm) : null, ...auditNew(a) })
        .returning({ id: activity.id });
      await protokoll(tx, a, 'erfassen', 'activity', r!.id);
      return r;
    });
  });

  await stammdatenRoutes(app);
  await teileRoutes(app);
  await startRoutes(app);
  await vakanzenRoutes(app);
  await verleihRoutes(app);
  await dokumenteRoutes(app);
  await schritt6Routes(app);
  await datenschutzRoutes(app);
  await benutzerRoutes(app);

  return app;
}
