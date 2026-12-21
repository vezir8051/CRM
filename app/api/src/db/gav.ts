/* GAV-Werte (gavWerte.json) ins Regelwerk jedes Mandanten übernehmen. Läuft bei Migration und Seed.
   Zeilen mit Visum SYSTEM gehören dem Abgleich. Von Hand geänderte Zeilen tragen das Visum der Person und bleiben unberührt. */
import { readFileSync } from 'node:fs';
import type pg from 'pg';

const VISUM = 'SYSTEM';

export async function gavAbgleichen(pool: pg.Pool) {
  const werte = readFileSync(new URL('./gavWerte.json', import.meta.url), 'utf8');
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query(`CREATE TEMP TABLE gav_neu (gav text, schluessel text, stufe text, alter_von int, alter_bis int, wert numeric, quelle text, gueltig_ab date, gueltig_bis date, bemerkung text) ON COMMIT DROP`);
    await c.query('INSERT INTO gav_neu SELECT * FROM jsonb_populate_recordset(NULL::gav_neu, $1::jsonb)', [werte]);
    const gleich = `r.gav = n.gav AND r.schluessel = n.schluessel AND r.stufe = n.stufe AND r.gueltig_ab = n.gueltig_ab
      AND r.alter_von IS NOT DISTINCT FROM n.alter_von AND r.alter_bis IS NOT DISTINCT FROM n.alter_bis`;
    const weg = await c.query(`DELETE FROM regelwert r WHERE r.mutiert_visum = '${VISUM}' AND NOT EXISTS (SELECT 1 FROM gav_neu n WHERE ${gleich})`);
    const neu = await c.query(
      `INSERT INTO regelwert (tenant_id, gav, schluessel, stufe, alter_von, alter_bis, wert, quelle, gueltig_ab, gueltig_bis, bemerkung, erfasst_visum, mutiert_visum)
       SELECT t.id, n.gav, n.schluessel, n.stufe, n.alter_von, n.alter_bis, n.wert, n.quelle, n.gueltig_ab, n.gueltig_bis, n.bemerkung, '${VISUM}', '${VISUM}'
       FROM tenant t CROSS JOIN gav_neu n WHERE NOT EXISTS (SELECT 1 FROM regelwert r WHERE r.tenant_id = t.id AND ${gleich})`,
    );
    const geaendert = await c.query(
      `UPDATE regelwert r SET wert = n.wert, quelle = n.quelle, gueltig_bis = n.gueltig_bis, bemerkung = n.bemerkung, mutiert_am = now()
       FROM gav_neu n WHERE r.mutiert_visum = '${VISUM}' AND ${gleich}
         AND (r.wert, r.quelle, r.gueltig_bis, r.bemerkung) IS DISTINCT FROM (n.wert, n.quelle, n.gueltig_bis, n.bemerkung)`,
    );
    await c.query('COMMIT');
    if (neu.rowCount || geaendert.rowCount || weg.rowCount) console.log(`GAV-Werte: ${neu.rowCount} neu, ${geaendert.rowCount} geändert, ${weg.rowCount} entfernt`);
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
