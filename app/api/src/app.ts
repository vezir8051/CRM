/* HTTP-Schicht: Sitzung prüfen, Rechte prüfen, Eingaben validieren, dann Fachlogik im Mandantenkontext. */
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import { and, asc, count, desc, eq, gt, ilike, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { ActivityInput, Kriterien, LISTEN, LoginInput, PrefsInput, SavedSearchInput, type Kopf, type ListEntry, type Me, type Recht, type SavedSearch } from '@crm/shared';
import { authDb, pool, withCtx, type Ctx } from './db/client';
import { activity, appUser, branch, candidate, contact, counter, customer, loginAttempt, membership, savedSearch, tenant, userPref } from './db/schema';
import { DUMMY_HASH, verifyPassword } from './auth/password';
import { COOKIE, createSession, destroySession, loadSession, type Auth } from './auth/session';

declare module 'fastify' {
  interface FastifyRequest {
    auth: Auth;
  }
}

/** Fehler nach RFC 9457 (Problem Details) */
class Problem extends Error {
  constructor(public status: number, public title: string, public detail?: string) {
    super(title);
  }
}

const ctxOf = (a: Auth): Ctx => ({ tenantId: a.tenantId, userId: a.userId, branchIds: a.branchIds });
const auditNew = (a: Auth) => ({ erfasstVisum: a.visum, mutiertVisum: a.visum });

function need(req: FastifyRequest, recht: Recht) {
  if (!req.auth.rechte.includes(recht)) throw new Problem(403, 'Keine Berechtigung', `Dafür fehlt das Recht «${recht}».`);
}

const IdParam = z.object({ id: z.uuid() });
const MAX_FEHLVERSUCHE = 5;
const SPERRE_MIN = 15;

export async function buildApp(opts: { secureCookie?: boolean } = {}) {
  const app = Fastify({ logger: false, bodyLimit: 256 * 1024 });
  await app.register(cookie);

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof Problem) return reply.status(err.status).type('application/problem+json').send({ status: err.status, title: err.title, detail: err.detail });
    if (err instanceof z.ZodError) {
      return reply.status(400).type('application/problem+json').send({ status: 400, title: 'Ungültige Eingabe', detail: err.issues.map((i) => i.message).join('; ') });
    }
    const status = (err as { statusCode?: number }).statusCode ?? 500;
    if (status >= 500) console.error(err);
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
    const { email, passwort } = LoginInput.parse(req.body);
    const [u] = await authDb.select().from(appUser).where(sql`lower(${appUser.email}) = lower(${email})`);
    const fehler = new Problem(401, 'Anmeldung fehlgeschlagen', 'E-Mail oder Passwort stimmt nicht.');
    if (!u || !u.aktiv) {
      await verifyPassword(passwort, DUMMY_HASH);
      throw fehler;
    }
    const seit = new Date(Date.now() - SPERRE_MIN * 60_000);
    const [{ n }] = (await authDb
      .select({ n: count() })
      .from(loginAttempt)
      .where(and(eq(loginAttempt.userId, u.id), eq(loginAttempt.ok, false), gt(loginAttempt.am, seit)))) as [{ n: number }];
    if (n >= MAX_FEHLVERSUCHE) throw new Problem(429, 'Zu viele Fehlversuche', `Bitte in ${SPERRE_MIN} Minuten erneut versuchen.`);
    const ok = await verifyPassword(passwort, u.passwordHash);
    await authDb.insert(loginAttempt).values({ userId: u.id, ok });
    if (!ok) throw fehler;
    const [m] = await authDb.select().from(membership).where(eq(membership.userId, u.id)).limit(1);
    if (!m) throw new Problem(403, 'Kein Zugang', 'Der Benutzer ist keinem Mandanten zugeordnet.');
    setCookie(reply, await createSession(u.id, m.tenantId));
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
      return {
        user: { id: a.userId, name: a.name, visum: a.visum, email: a.email },
        tenant: { name: t!.name, hotline: t!.hotline, supportMail: t!.supportMail, isTest: t!.isTest },
        filiale: { id: b!.id, name: b!.name },
        rollen: a.rollen,
        rechte: a.rechte,
        login: { letztesLogin: vorher?.toISOString() ?? null, fehlversuche: n },
        prefs: {
          aktiverKandidatId: p?.aktiverKandidatId ?? null,
          aktiverKundeId: p?.aktiverKundeId ?? null,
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
      const like = (v: string) => `%${v.replace(/[\\%_]/g, '\\$&')}%`;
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

  app.get('/api/kunde/:id/kontakte', async (req) => {
    need(req, 'kunde.lesen');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), (tx) =>
      tx.select({ id: contact.id, nachname: contact.nachname, vorname: contact.vorname, funktion: contact.funktion }).from(contact).where(eq(contact.customerId, id)).orderBy(asc(contact.nachname)),
    );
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
      const [r] = await tx
        .insert(activity)
        .values({ tenantId: a.tenantId, branchId: (c ?? k)!.b, ...input, datum: new Date(input.datum), ...auditNew(a) })
        .returning({ id: activity.id });
      return r;
    });
  });

  return app;
}

/** Nächste laufende Nummer (Kandidat, Kunde, Kontakt) – für spätere Schritte */
export async function nextNr(tx: Parameters<Parameters<typeof withCtx>[1]>[0], tenantId: string, art: string) {
  const [r] = await tx
    .insert(counter)
    .values({ tenantId, art, wert: 1 })
    .onConflictDoUpdate({ target: [counter.tenantId, counter.art], set: { wert: sql`${counter.wert} + 1` } })
    .returning({ wert: counter.wert });
  return r!.wert;
}
