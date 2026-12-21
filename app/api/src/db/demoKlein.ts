/* Demo mit wenig Daten: von den Testdaten nur 5 Kandidaten und 5 Kunden behalten. Selbst Erfasstes (is_test = false) bleibt. */
import type pg from 'pg';

const ANZAHL = 5;

export async function ausduennen(pool: pg.Pool) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    for (const [tabelle, spalte, andere, andereSpalte] of [['candidate', 'candidate_id', 'customer', 'customer_id'], ['customer', 'customer_id', 'candidate', 'candidate_id']] as const) {
      // Zuerst die mit Einsatz, dann nach Nummer. Nie löschen: verknüpft mit selbst Erfasstem.
      await c.query(`CREATE TEMP TABLE weg_${tabelle} ON COMMIT DROP AS
        SELECT id FROM ${tabelle} t WHERE is_test
          AND id NOT IN (SELECT t2.id FROM ${tabelle} t2 WHERE t2.is_test ORDER BY (SELECT min(e.nr) FROM einsatz e WHERE e.${spalte} = t2.id) NULLS LAST, t2.nr LIMIT ${ANZAHL})
          AND NOT EXISTS (SELECT 1 FROM (SELECT ${spalte} AS a, ${andereSpalte} AS b FROM einsatz UNION ALL SELECT ${spalte}, ${andereSpalte} FROM festvermittlung UNION ALL SELECT ${spalte}, ${andereSpalte} FROM application) v
            JOIN ${andere} x ON x.id = v.b WHERE v.a = t.id AND NOT x.is_test)`);
    }
    const kand = 'candidate_id IN (SELECT id FROM weg_candidate)';
    const kunde = 'customer_id IN (SELECT id FROM weg_customer)';
    const einsatz = `einsatz_id IN (SELECT id FROM einsatz WHERE ${kand} OR ${kunde})`;
    const { rowCount } = await c.query('SELECT 1 FROM weg_candidate UNION ALL SELECT 1 FROM weg_customer');
    if (rowCount) {
      await c.query(`DELETE FROM lohnposition WHERE ${einsatz}`);
      await c.query(`DELETE FROM fakturaposition WHERE ${einsatz}`);
      for (const t of ['mahnung', 'faktura']) await c.query(`DELETE FROM ${t} WHERE ${kunde}`);
      for (const t of ['festvermittlung', 'einsatz']) await c.query(`DELETE FROM ${t} WHERE ${kand} OR ${kunde}`);
      await c.query('DELETE FROM candidate WHERE id IN (SELECT id FROM weg_candidate)');
      await c.query('DELETE FROM customer WHERE id IN (SELECT id FROM weg_customer)');
      await c.query('UPDATE user_pref SET aktiver_kandidat_id = NULL WHERE aktiver_kandidat_id IN (SELECT id FROM weg_candidate)');
      await c.query('UPDATE user_pref SET aktiver_kunde_id = NULL WHERE aktiver_kunde_id IN (SELECT id FROM weg_customer)');
      console.log(`Kleine Demo: ${rowCount} Testdatensätze entfernt`);
    }
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
