/* Migrationen als Eigentümer-Rolle ausführen (nicht als App-Rolle), danach Referenzdaten laden */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { gavAbgleichen } from './gav';

const url = process.env.DATABASE_URL_OWNER;
if (!url) throw new Error('DATABASE_URL_OWNER fehlt (.env)');
const pool = new pg.Pool({ connectionString: url });
await migrate(drizzle(pool), { migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)) });

// PLZ-Koordinaten (swisstopo) für die Umkreissuche: PLZ, die in der Datenbank fehlen, aus der Datei nachladen
const zeilen = readFileSync(new URL('../../data/plz_koordinaten.csv', import.meta.url), 'utf8')
  .split(/\r?\n/) // unter Windows hat die Datei CRLF
  .filter((l) => l && !l.startsWith('#') && !l.startsWith('plz;'))
  .map((l) => l.split(';'));
const plzNeu = await pool.query(
  `INSERT INTO plz_koordinate (plz, kanton, e, n, orte)
   SELECT plz, kanton, e, n, string_to_array(orte, '|') FROM unnest($1::text[], $2::text[], $3::int[], $4::int[], $5::text[]) AS x(plz, kanton, e, n, orte)
   ON CONFLICT (plz) DO NOTHING`,
  [zeilen.map((z) => z[0]), zeilen.map((z) => z[1]), zeilen.map((z) => Number(z[2])), zeilen.map((z) => Number(z[3])), zeilen.map((z) => z[4])],
);
if (plzNeu.rowCount) console.log(`PLZ-Koordinaten geladen: ${plzNeu.rowCount}`);
await gavAbgleichen(pool);
await pool.end();
console.log('Migrationen ausgeführt');
