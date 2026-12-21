/* Datenbankzugriff als App-Rolle. Jede Fachabfrage läuft in withCtx: Mandant, Benutzer und Filialen werden per SET LOCAL gesetzt; RLS filtert. */
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL fehlt (.env)');
export const pool = new pg.Pool({ connectionString: url, max: 10 });

/** Für Anmelde-Tabellen ohne Mandantenkontext (app_user, session, membership, login_attempt) */
export const authDb = drizzle(pool, { schema });

export type Tx = NodePgDatabase<typeof schema>;
export interface Ctx {
  tenantId: string;
  userId: string;
  /** leer = alle Filialen */
  branchIds: string[];
  /** Recht lohn.lesen: Lohn- und Bankdaten sichtbar (RLS app_lohn) */
  lohn?: boolean;
}

export async function withCtx<T>(ctx: Ctx, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true), set_config('app.branch_ids', $3, true), set_config('app.lohn', $4, true), set_config('TimeZone', 'Europe/Zurich', true)", [
      ctx.tenantId,
      ctx.userId,
      ctx.branchIds.length ? ctx.branchIds.join(',') : '*',
      ctx.lohn ? '1' : '0',
    ]);
    const result = await fn(drizzle(client, { schema }));
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
