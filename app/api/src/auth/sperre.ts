/* Sperre nach Fehlversuchen mit dem Passwort (Anmeldung und «Passwort ändern»).
   Regel: 5 Fehlversuche in 15 Minuten sperren ein Konto nur an dem PC, von dem sie kamen. Dazu höchstens 20 Fehlversuche
   pro Konto von allen anderen PCs zusammen. Der Server-PC selbst («lokal») ist von den 20 ausgenommen: Aus dem Netz kann
   ihn niemand aussperren. Es zählt nur, was nach der letzten Änderung am Konto liegt (neues Passwort, entsperren).
   Jeder Versuch wird VOR der Passwortprüfung als Fehlversuch gebucht und bei Erfolg umgestellt: Viele gleichzeitige
   Anfragen kommen so nie an der Grenze vorbei. */
import { networkInterfaces } from 'node:os';
import { sql } from 'drizzle-orm';
import { authDb } from '../db/client';

export const MAX_PC = 5;
export const MAX_KONTO = 20;
export const SPERRE_MIN = 15;

/** Woher ein Versuch kommt: «lokal» für den Server-PC selbst, sonst die Netzadresse des PCs. Ohne Adresse: null. */
export function quelleVon(adresse: string | undefined): string | null {
  if (!adresse) return null;
  const a = adresse.toLowerCase().replace(/^::ffff:/, '').replace(/%.*$/, '');
  if (!a) return null;
  if (a === '::1' || a.startsWith('127.')) return 'lokal';
  const eigene = Object.values(networkInterfaces()).flatMap((n) => n ?? []).map((n) => n.address.toLowerCase().replace(/%.*$/, ''));
  return eigene.includes(a) ? 'lokal' : a;
}

/** Versuch als Fehlversuch buchen, wenn noch einer frei ist. Antwort: Nummer der Buchung, oder null = gesperrt
 *  (oder kein solches Konto: userId null). Unbekannte E-Mails durchlaufen dieselben Schritte, gespeichert wird für sie nichts;
 *  sperrText (die getippte E-Mail) dient dann nur als Schlüssel für das Warten. */
export async function versuchBuchen(userId: string | null, adresse: string | undefined, sperrText = ''): Promise<number | null> {
  const quelle = quelleVon(adresse);
  if (!quelle) return null;
  return authDb.transaction(async (tx) => {
    // Pro Konto immer nur eine Buchung gleichzeitig: Die nächste sieht, was die vorige gebucht hat
    await tx.execute(sql`SELECT pg_advisory_xact_lock(4711, hashtext(${userId ?? sperrText}))`);
    const r = await tx.execute(sql`
      INSERT INTO login_attempt (user_id, ok, quelle)
      SELECT u.id, false, ${quelle}::text
      FROM app_user u
      WHERE u.id = ${userId}::uuid
        AND (SELECT count(*) FILTER (WHERE a.quelle = ${quelle}::text) < ${MAX_PC}
                AND (${quelle}::text = 'lokal' OR count(*) FILTER (WHERE a.quelle <> 'lokal') < ${MAX_KONTO})
             FROM login_attempt a
             WHERE a.user_id = u.id AND NOT a.ok AND a.quelle IS NOT NULL
               AND a.am > greatest(now() - make_interval(mins => ${SPERRE_MIN}), u.mutiert_am))
      RETURNING id`);
    const id = (r.rows[0] as { id?: string | number } | undefined)?.id;
    return id === undefined ? null : Number(id);
  });
}

/** Das Passwort stimmte: Aus der Buchung wird eine geglückte Anmeldung, die Adresse wird nicht mehr gebraucht */
export async function versuchGut(id: number) {
  const tun = () => authDb.execute(sql`UPDATE login_attempt SET ok = true, quelle = NULL WHERE id = ${id}`);
  await tun().catch(tun);
}

/** Buchung entfernen («Passwort ändern» mit richtigem Passwort: weder Anmeldung noch Fehlversuch) */
export const versuchWeg = (id: number) => authDb.execute(sql`DELETE FROM login_attempt WHERE id = ${id}`);

/** Adressen löschen, sobald der Fehlversuch für die Sperre nicht mehr zählt (technische Wahl, keine gesetzliche Frist) */
export const adressenLoeschen = () => authDb.execute(sql`UPDATE login_attempt SET quelle = NULL WHERE quelle IS NOT NULL AND am < now() - make_interval(mins => ${SPERRE_MIN})`);
