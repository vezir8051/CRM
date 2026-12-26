/* Sitzung: zufälliger Wert im httpOnly-Cookie, in der DB nur als SHA-256 */
import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, ne, sql } from 'drizzle-orm';
import { rechteFuer, type Recht } from '@crm/shared';
import { authDb } from '../db/client';
import { appUser, membership, session } from '../db/schema';

export const COOKIE = 'sid';
const IDLE_MS = 2 * 3600_000; // 2 h ohne Aktivität
const MAX_MS = 12 * 3600_000; // höchstens 12 h

const sha = (v: string) => createHash('sha256').update(v).digest('hex');

export interface Auth {
  userId: string;
  tenantId: string;
  name: string;
  visum: string;
  email: string;
  rollen: string[];
  rechte: Recht[];
  branchIds: string[];
  homeBranchId: string;
  sessionStart: Date;
}

export async function createSession(userId: string, tenantId: string, db: Pick<typeof authDb, 'insert'> = authDb) {
  const token = randomBytes(32).toString('base64url');
  await db.insert(session).values({ idHash: sha(token), userId, tenantId, laeuftAbAm: new Date(Date.now() + MAX_MS) });
  return token;
}

export async function destroySession(token: string) {
  await authDb.delete(session).where(eq(session.idHash, sha(token)));
}

/** Gibt es die Sitzung zu diesem Cookie noch? (ohne Prüfung von Ablauf und Leerlauf) */
export async function sessionDa(db: Pick<typeof authDb, 'select'>, token: string | undefined) {
  return !!token && (await db.select({ id: session.idHash }).from(session).where(eq(session.idHash, sha(token)))).length > 0;
}

/** Alle Sitzungen eines Benutzers beenden, ausser der genannten (nach Sperre oder neuem Passwort).
 *  Mit der Transaktion der Änderung aufrufen: Dann gilt beides zusammen oder gar nicht. */
export async function destroySessionsOf(db: Pick<typeof authDb, 'delete'>, userId: string, ausserToken?: string) {
  await db.delete(session).where(and(eq(session.userId, userId), ausserToken ? ne(session.idHash, sha(ausserToken)) : undefined));
}

export async function loadSession(token: string | undefined): Promise<Auth | null> {
  if (!token) return null;
  const idle = new Date(Date.now() - IDLE_MS);
  const [row] = await authDb
    .select({ s: session, u: appUser, m: membership })
    .from(session)
    .innerJoin(appUser, eq(appUser.id, session.userId))
    .innerJoin(membership, and(eq(membership.userId, session.userId), eq(membership.tenantId, session.tenantId)))
    .where(and(eq(session.idHash, sha(token)), gt(session.laeuftAbAm, sql`now()`), gt(session.letzteAktivitaet, idle), eq(appUser.aktiv, true)));
  if (!row) return null;
  await authDb.update(session).set({ letzteAktivitaet: new Date() }).where(eq(session.idHash, row.s.idHash));
  return {
    userId: row.u.id, tenantId: row.s.tenantId, name: row.u.name, visum: row.u.visum, email: row.u.email,
    rollen: row.m.roles, rechte: rechteFuer(row.m.roles), branchIds: row.m.branchIds, homeBranchId: row.m.homeBranchId, sessionStart: row.s.erstelltAm,
  };
}
