/* Erste Einrichtung der Desktop-Software: Firma, erste Filiale und das eigene Konto (Administration) anlegen.
   Läuft als Eigentümer-Rolle. Der Auftrag kommt als JSON über die Standardeingabe: So steht das Passwort nie in der
   Umgebung oder der Befehlszeile. Antwort: eine Zeile «ERGEBNIS {…}». Fehlertexte enthalten nie die Eingabe. */
import { text } from 'node:stream/consumers';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { z } from 'zod';
import { ErsteinrichtungInput } from '@crm/shared';
import { hashPassword } from '../auth/password';
import { gavAbgleichen } from './gav';
import { LEEREN, regelwerkBasis } from './grunddaten';
import * as s from './schema';

const Auftrag = z.discriminatedUnion('auftrag', [
  /** leer = noch keine Firma · test = nur Testdaten einer Demo · bereit = eingerichtet */
  z.strictObject({ auftrag: z.literal('stand') }),
  /** Testdaten einer Demo löschen (nur wenn nichts anderes da ist) */
  z.strictObject({ auftrag: z.literal('leeren') }),
  z.strictObject({ auftrag: z.literal('anlegen'), daten: ErsteinrichtungInput }),
]);

class Meldung extends Error {}

const url = process.env.DATABASE_URL_OWNER;
const pool = new pg.Pool({ connectionString: url });

async function stand(q: { query: pg.Pool['query'] }): Promise<'leer' | 'test' | 'bereit'> {
  const { rows } = await q.query('SELECT count(*)::int AS n, (count(*) FILTER (WHERE is_test))::int AS test FROM tenant');
  const { n, test } = rows[0] as { n: number; test: number };
  return n === 0 ? 'leer' : test === n ? 'test' : 'bereit';
}

async function arbeit() {
  if (!url) throw new Meldung('DATABASE_URL_OWNER fehlt');
  let roh: unknown;
  try {
    roh = JSON.parse(await text(process.stdin));
  } catch {
    throw new Meldung('Der Auftrag ist nicht lesbar.'); // der Fehlertext von JSON.parse enthielte ein Stück der Eingabe
  }
  const gelesen = Auftrag.safeParse(roh);
  if (!gelesen.success) throw new Meldung(gelesen.error.issues.map((i) => i.message).join(' '));
  const a = gelesen.data;
  if (a.auftrag === 'stand') return { stand: await stand(pool) };

  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('LOCK TABLE tenant IN ACCESS EXCLUSIVE MODE'); // nie zwei Einrichtungen gleichzeitig
    const vorher = await stand(c);
    if (a.auftrag === 'leeren') {
      if (vorher === 'bereit') throw new Meldung('In der Datenbank liegen nicht nur Testdaten. Es wird nichts gelöscht.');
      if (vorher === 'test') await c.query(LEEREN);
    } else {
      if (vorher !== 'leer') throw new Meldung('Die Datenbank ist schon eingerichtet.');
      const d = a.daten;
      const db = drizzle(c, { schema: s });
      const [t] = await db.insert(s.tenant).values({ name: d.firma }).returning({ id: s.tenant.id });
      const kuerzel = d.filiale.replace(/[^\p{L}]/gu, '').slice(0, 2).toUpperCase() || 'F1';
      const [b] = await db.insert(s.branch).values({ tenantId: t!.id, name: d.filiale, kuerzel }).returning({ id: s.branch.id });
      const [u] = await db
        .insert(s.appUser)
        .values({ email: d.email, name: d.name, visum: d.visum, passwordHash: await hashPassword(d.passwort), erfasstVisum: d.visum, mutiertVisum: d.visum })
        .returning({ id: s.appUser.id });
      // Das erste Konto verwaltet die Benutzer und sieht alles (auch Lohn und Datenschutz)
      await db.insert(s.membership).values({ tenantId: t!.id, userId: u!.id, roles: ['admin', 'backoffice'], homeBranchId: b!.id, branchIds: [] });
      await db.insert(s.regelwert).values(regelwerkBasis(t!.id, { erfasstVisum: d.visum, mutiertVisum: d.visum }));
    }
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
  if (a.auftrag === 'anlegen') await gavAbgleichen(pool); // GAV-Werte aus den Bundesratsbeschlüssen für die neue Firma
  return { stand: await stand(pool) };
}

let code = 0;
try {
  console.log(`ERGEBNIS ${JSON.stringify(await arbeit())}`);
} catch (e) {
  code = 1;
  // Fehler der Datenbank: nur der Text ohne Einzelheiten (dort könnten Werte stehen)
  console.log(`FEHLER ${JSON.stringify({ meldung: e instanceof Meldung ? e.message : `Die Einrichtung ist gescheitert (${(e as { code?: string }).code ?? (e as Error).name}).` })}`);
  if (!(e instanceof Meldung)) console.error((e as Error).message);
}
await pool.end().catch(() => {});
process.exit(code);
