/* Benutzer verwalten (nur Administration) und das eigene Passwort ändern */
import type { FastifyInstance } from 'fastify';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import { BenutzerAendernInput, BenutzerNeuInput, PasswortAendernInput, PasswortSetzenInput, type BenutzerZeile } from '@crm/shared';
import { authDb, withCtx, type Tx } from '../db/client';
import { appUser, branch, membership } from '../db/schema';
import { hashPassword, verifyPassword } from '../auth/password';
import { COOKIE, destroySessionsOf, sessionDa, type Auth } from '../auth/session';
import { kontoSperre, quelleDer, SPERRE_MIN, versuchBuchen, versuchWeg } from '../auth/sperre';
import { ctxOf, IdParam, need, Problem, veraltet } from '../http';
import { protokoll } from './stammdaten';

/** Benutzer des eigenen Mandanten (alle oder einer) */
async function zeilen(tx: Tx, a: Auth, id?: string): Promise<BenutzerZeile[]> {
  const rows = await tx
    .select({ u: appUser, m: membership, filiale: branch.name })
    .from(appUser)
    .innerJoin(membership, and(eq(membership.userId, appUser.id), eq(membership.tenantId, a.tenantId)))
    .innerJoin(branch, eq(branch.id, membership.homeBranchId))
    .where(id ? eq(appUser.id, id) : undefined)
    .orderBy(asc(appUser.name));
  return rows.map(({ u, m, filiale }) => ({
    id: u.id, name: u.name, visum: u.visum, email: u.email, aktiv: u.aktiv, rollen: m.roles,
    filialeId: m.homeBranchId, filiale, nurEigeneFiliale: m.branchIds.length > 0,
    erfasstAm: u.erstelltAm.toISOString(), erfasstVisum: u.erfasstVisum, mutiertAm: u.mutiertAm.toISOString(), mutiertVisum: u.mutiertVisum,
  }));
}

/** Immer nur eine Änderung an den Benutzern eines Mandanten gleichzeitig: Die Prüfungen unten gelten dann sicher.
 *  Danach nochmals prüfen, ob die handelnde Person noch aktiv ist und verwalten darf: Die Sitzung wurde vor dem
 *  Warten geprüft, und inzwischen kann jemand anderes ihr die Rolle genommen haben. So bleibt immer eine Administration. */
async function nacheinander(tx: Tx, a: Auth) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`benutzer:${a.tenantId}`}))`);
  const [ich] = await zeilen(tx, a, a.userId);
  if (!ich?.aktiv || !ich.rollen.includes('admin')) throw new Problem(403, 'Keine Berechtigung', 'Das Konto darf keine Benutzer mehr verwalten.');
}

/** Kürzel im Mandanten und E-Mail überhaupt nur einmal; die Filiale gehört zum Mandanten */
async function pruefen(tx: Tx, a: Auth, input: { visum: string; email: string; filialeId: string }, ausser?: string) {
  const andere = ausser ? ne(appUser.id, ausser) : undefined;
  const [v] = await tx
    .select({ id: appUser.id })
    .from(appUser)
    .innerJoin(membership, and(eq(membership.userId, appUser.id), eq(membership.tenantId, a.tenantId)))
    .where(and(sql`upper(${appUser.visum}) = ${input.visum}`, andere));
  if (v) throw new Problem(409, 'Kürzel schon vergeben', `Das Kürzel «${input.visum}» hat schon jemand.`);
  const [e] = await tx.select({ id: appUser.id }).from(appUser).where(and(sql`lower(${appUser.email}) = ${input.email}`, andere));
  if (e) throw new Problem(409, 'E-Mail schon vergeben', 'Mit dieser E-Mail gibt es schon ein Konto.');
  const [b] = await tx.select({ id: branch.id }).from(branch).where(eq(branch.id, input.filialeId));
  if (!b) throw new Problem(400, 'Filiale nicht gefunden');
}

const mitglied = (input: { rollen: string[]; filialeId: string; nurEigeneFiliale: boolean }) =>
  ({ roles: input.rollen, homeBranchId: input.filialeId, branchIds: input.nurEigeneFiliale ? [input.filialeId] : [] });

export async function benutzerRoutes(app: FastifyInstance) {
  app.get('/api/system/benutzer', async (req): Promise<BenutzerZeile[]> => {
    need(req, 'einstellungen.verwalten');
    return withCtx(ctxOf(req.auth), (tx) => zeilen(tx, req.auth));
  });

  /** Alle Filialen der Firma (für die Auswahl in der Maske; /api/filialen zeigt nur die eigenen) */
  app.get('/api/system/filialen', async (req) => {
    need(req, 'einstellungen.verwalten');
    return withCtx(ctxOf(req.auth), (tx) => tx.select({ id: branch.id, name: branch.name }).from(branch).orderBy(asc(branch.name)));
  });

  app.post('/api/system/benutzer', async (req): Promise<BenutzerZeile> => {
    need(req, 'einstellungen.verwalten');
    const input = BenutzerNeuInput.parse(req.body);
    const a = req.auth;
    const passwordHash = await hashPassword(input.passwort);
    return withCtx(ctxOf(a), async (tx) => {
      await nacheinander(tx, a);
      await pruefen(tx, a, input);
      const [u] = await tx
        .insert(appUser)
        .values({ email: input.email, name: input.name, visum: input.visum, passwordHash, erfasstVisum: a.visum, mutiertVisum: a.visum })
        .returning({ id: appUser.id });
      await tx.insert(membership).values({ tenantId: a.tenantId, userId: u!.id, ...mitglied(input) });
      await protokoll(tx, a, 'erfassen', 'app_user', u!.id);
      return (await zeilen(tx, a, u!.id))[0]!;
    });
  });

  app.put('/api/system/benutzer/:id', async (req): Promise<BenutzerZeile> => {
    need(req, 'einstellungen.verwalten');
    const { id } = IdParam.parse(req.params);
    const input = BenutzerAendernInput.parse(req.body);
    const a = req.auth;
    const neu = await withCtx(ctxOf(a), async (tx) => {
      await nacheinander(tx, a);
      const [alt] = await zeilen(tx, a, id);
      if (!alt) throw new Problem(404, 'Benutzer nicht gefunden');
      if (alt.mutiertAm !== new Date(input.stand).toISOString()) throw veraltet();
      // So bleibt immer jemand, der Benutzer verwalten kann
      if (id === a.userId && (!input.aktiv || !input.rollen.includes('admin'))) {
        throw new Problem(409, 'Das geht beim eigenen Konto nicht', 'Das eigene Konto lässt sich nicht sperren, und die Rolle «Administration» bleibt.');
      }
      await pruefen(tx, a, input, id);
      const gleich = (x: string[], y: string[]) => [...x].sort().join() === [...y].sort().join();
      const felder = [
        input.name !== alt.name && 'name', input.visum !== alt.visum && 'visum', input.email !== alt.email.toLowerCase() && 'email', input.aktiv !== alt.aktiv && 'aktiv',
        !gleich(input.rollen, alt.rollen) && 'rollen', (input.filialeId !== alt.filialeId || input.nurEigeneFiliale !== alt.nurEigeneFiliale) && 'filiale',
      ].filter((f): f is string => !!f);
      if (!felder.length) return alt;
      await kontoSperre(tx, id);
      await tx.update(appUser).set({ name: input.name, visum: input.visum, email: input.email, aktiv: input.aktiv, mutiertAm: new Date(), mutiertVisum: a.visum }).where(eq(appUser.id, id));
      await tx.update(membership).set(mitglied(input)).where(and(eq(membership.userId, id), eq(membership.tenantId, a.tenantId)));
      await protokoll(tx, a, 'aendern', 'app_user', id, felder);
      if (!input.aktiv) await destroySessionsOf(tx, id); // gesperrt: sofort abgemeldet
      return (await zeilen(tx, a, id))[0]!;
    });
    return neu;
  });

  /** Die Administration setzt ein neues Passwort für jemand anderen. Die Person ist danach überall abgemeldet. */
  app.post('/api/system/benutzer/:id/passwort', async (req) => {
    need(req, 'einstellungen.verwalten');
    const { id } = IdParam.parse(req.params);
    const { passwort } = PasswortSetzenInput.parse(req.body);
    const a = req.auth;
    if (id === a.userId) throw new Problem(409, 'Das geht beim eigenen Konto nicht', 'Das eigene Passwort unter «Passwort ändern» ändern.');
    const passwordHash = await hashPassword(passwort);
    await withCtx(ctxOf(a), async (tx) => {
      await nacheinander(tx, a);
      if (!(await zeilen(tx, a, id)).length) throw new Problem(404, 'Benutzer nicht gefunden');
      await kontoSperre(tx, id);
      await tx.update(appUser).set({ passwordHash, mutiertAm: new Date(), mutiertVisum: a.visum }).where(eq(appUser.id, id));
      await protokoll(tx, a, 'aendern', 'app_user', id, ['passwort']);
      await destroySessionsOf(tx, id);
    });
    return { ok: true };
  });

  /** Eigenes Passwort ändern: nur mit dem bisherigen. Andere Sitzungen des Kontos enden. */
  app.post('/api/me/passwort', async (req) => {
    const quelle = quelleDer(req);
    const { alt, neu } = PasswortAendernInput.parse(req.body);
    const a = req.auth;
    const [u] = await authDb.select({ h: appUser.passwordHash }).from(appUser).where(eq(appUser.id, a.userId));
    // Gleicher Topf wie die Anmeldung: 5 Versuche pro Konto und PC, nicht 5 hier und 5 dort
    const versuch = await versuchBuchen(a.userId, quelle);
    if (versuch === null) throw new Problem(429, 'Zu viele Fehlversuche', `Bitte in ${SPERRE_MIN} Minuten erneut versuchen.`);
    if (!u || !(await verifyPassword(alt, u.h))) throw new Problem(403, 'Das bisherige Passwort stimmt nicht'); // die Buchung bleibt als Fehlversuch
    await versuchWeg(versuch);
    if (alt === neu) throw new Problem(400, 'Das neue Passwort ist gleich wie das bisherige');
    const passwordHash = await hashPassword(neu);
    await withCtx(ctxOf(a), async (tx) => {
      await kontoSperre(tx, a.userId);
      // Unter der Sperre nachprüfen: Hat inzwischen jemand das Passwort neu gesetzt, das Konto gesperrt oder diese
      // Sitzung beendet, darf dieser Aufruf nichts mehr überschreiben.
      const [jetzt] = await tx.select({ h: appUser.passwordHash, aktiv: appUser.aktiv }).from(appUser).where(eq(appUser.id, a.userId));
      if (!jetzt?.aktiv || jetzt.h !== u.h || !(await sessionDa(tx, req.cookies[COOKIE]))) throw new Problem(409, 'Das Konto wurde inzwischen geändert', 'Bitte neu anmelden und nochmals versuchen.');
      await tx.update(appUser).set({ passwordHash, mutiertAm: new Date(), mutiertVisum: a.visum }).where(eq(appUser.id, a.userId));
      await protokoll(tx, a, 'aendern', 'app_user', a.userId, ['passwort']);
      await destroySessionsOf(tx, a.userId, req.cookies[COOKIE]);
    });
    return { ok: true };
  });
}
