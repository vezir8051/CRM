/* Sperre nach Fehlversuchen mit dem Passwort (Anmeldung und «Passwort ändern») */
import { and, count, eq, gt } from 'drizzle-orm';
import { authDb } from '../db/client';
import { appUser, loginAttempt } from '../db/schema';
import { Problem } from '../http';

const MAX_FEHLVERSUCHE = 5;
const SPERRE_MIN = 15;

/** 429, wenn das Konto wegen zu vieler Fehlversuche im Moment gesperrt ist.
 *  Es zählen nur Fehlversuche seit der letzten Änderung am Konto: Setzt die Administration ein neues Passwort oder
 *  entsperrt sie das Konto, kann sich die Person sofort wieder anmelden. */
export async function sperrePruefen(userId: string) {
  const [u] = await authDb.select({ m: appUser.mutiertAm }).from(appUser).where(eq(appUser.id, userId));
  const seit = new Date(Math.max(Date.now() - SPERRE_MIN * 60_000, u?.m.getTime() ?? 0));
  const [{ n }] = (await authDb
    .select({ n: count() })
    .from(loginAttempt)
    .where(and(eq(loginAttempt.userId, userId), eq(loginAttempt.ok, false), gt(loginAttempt.am, seit)))) as [{ n: number }];
  if (n >= MAX_FEHLVERSUCHE) throw new Problem(429, 'Zu viele Fehlversuche', `Bitte in ${SPERRE_MIN} Minuten erneut versuchen.`);
}

export const versuchMerken = (userId: string, ok: boolean) => authDb.insert(loginAttempt).values({ userId, ok });
