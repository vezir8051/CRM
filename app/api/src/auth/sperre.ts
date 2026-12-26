/* Sperre nach Fehlversuchen mit dem Passwort (Anmeldung und «Passwort ändern»).
   Regel: 5 Fehlversuche in 15 Minuten sperren ein Konto nur an dem PC, von dem sie kamen. Dazu höchstens 20 Fehlversuche
   pro Konto von allen anderen PCs zusammen. Der Server-PC selbst («lokal») ist von den 20 ausgenommen: Aus dem Netz kann
   ihn niemand aussperren. Es zählt nur, was nach der letzten Änderung am Konto liegt (neues Passwort, entsperren).
   Jeder Versuch wird VOR der Passwortprüfung als Fehlversuch gebucht und bei Erfolg umgestellt: Viele gleichzeitige
   Anfragen kommen so nie an der Grenze vorbei. */
import { networkInterfaces } from 'node:os';
import { sql } from 'drizzle-orm';
import { authDb, type Tx } from '../db/client';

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

/** Sperre pro Konto bis zum Ende der Transaktion. Dieselbe Sperre nehmen: die Buchung eines Versuchs, das Anlegen der
 *  Sitzung nach der Anmeldung und jede Änderung von Passwort oder «aktiv». So kann eine Anmeldung, die gerade läuft,
 *  ein neues Passwort oder eine Sperre des Kontos nicht überleben. */
export const kontoSperre = (tx: Pick<Tx, 'execute'>, schluessel: string) => tx.execute(sql`SELECT pg_advisory_xact_lock(4711, hashtext(${schluessel}))`);

/** Im Programm-Server pro Konto einreihen, BEVOR eine Verbindung zur Datenbank belegt wird: Viele gleichzeitige Versuche
 *  auf ein Konto warten so hier und nicht im gemeinsamen Vorrat der Verbindungen (sonst stünde die ganze API). */
const schlange = new Map<string, Promise<unknown>>();
function eingereiht<T>(schluessel: string, tun: () => Promise<T>): Promise<T> {
  const lauf = (schlange.get(schluessel) ?? Promise.resolve()).then(tun, tun);
  const ende = lauf.then(() => {}, () => {});
  schlange.set(schluessel, ende);
  void ende.then(() => { if (schlange.get(schluessel) === ende) schlange.delete(schluessel); });
  return lauf;
}

/** Quelle einer Anfrage. Im Desktop-Programm hängt bei Verbindungen über den Netz-Zugang die Nummer des verbundenen PCs
 *  am Socket («pc:<Nummer>», siehe netz/tor.ts): Die Adresse wechseln nützt dann nichts mehr. Sonst wie bisher nach Adresse. */
const QUELLE = Symbol.for('rapport.quelle');
export const quelleDer = (req: { ip?: string; raw: { socket: object } }): string | null => (req.raw.socket as { [QUELLE]?: string })[QUELLE] ?? quelleVon(req.ip);

/** Versuch als Fehlversuch buchen, wenn noch einer frei ist. Antwort: Nummer der Buchung, oder null = gesperrt
 *  (oder kein solches Konto: userId null). Unbekannte E-Mails durchlaufen dieselben Schritte, gespeichert wird für sie nichts;
 *  sperrText (die getippte E-Mail) dient dann nur als Schlüssel für das Warten. */
export async function versuchBuchen(userId: string | null, quelle: string | null, sperrText = ''): Promise<number | null> {
  if (!quelle) return null;
  const schluessel = userId ?? sperrText;
  return eingereiht(schluessel, () => authDb.transaction(async (tx) => {
    // Nicht auf die Platte warten: Sonst wäre ein Versuch auf ein echtes Konto messbar langsamer als einer auf eine
    // erfundene E-Mail (dort wird nichts geschrieben). Die nächste Anfrage sieht die Buchung trotzdem sofort.
    await tx.execute(sql`SET LOCAL synchronous_commit = off`);
    // Pro Konto immer nur eine Buchung gleichzeitig (auch über mehrere Programm-Server): Die nächste sieht, was die vorige gebucht hat
    await kontoSperre(tx, schluessel);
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
  }));
}

/** Das Passwort stimmte und die Sitzung steht: Aus der Buchung wird eine geglückte Anmeldung, die Adresse wird nicht
 *  mehr gebraucht. In der Transaktion aufrufen, die die Sitzung anlegt: Wird die Anmeldung doch noch abgewiesen,
 *  bleibt die Buchung ein Fehlversuch. */
export const versuchGut = (tx: Pick<Tx, 'execute'>, id: number) => tx.execute(sql`UPDATE login_attempt SET ok = true, quelle = NULL WHERE id = ${id}`);

/** Buchung entfernen («Passwort ändern» mit richtigem Passwort: weder Anmeldung noch Fehlversuch) */
export const versuchWeg = (id: number) => authDb.execute(sql`DELETE FROM login_attempt WHERE id = ${id}`);

/** Adressen löschen, sobald der Fehlversuch für die Sperre nicht mehr zählt (technische Wahl, keine gesetzliche Frist) */
export const adressenLoeschen = () => authDb.execute(sql`UPDATE login_attempt SET quelle = NULL WHERE quelle IS NOT NULL AND am < now() - make_interval(mins => ${SPERRE_MIN})`);
