/* Startseite (Abschnitt 4): Daily News, Aktivitäten (mit Excel-Export), To Do.
   Die Filiale filtert RLS; Berater/Visum filtert die Ansicht. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, desc, eq, gte, isNotNull, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { AktivitaetenFilter, START_MAX, TodoFilter, type StartZeile } from '@crm/shared';
import { withCtx, type Tx } from '../db/client';
import { activity, candidate, contact, customer } from '../db/schema';
import { ctxOf, need } from '../http';
import { protokoll } from './stammdaten';

const ZONE = 'Europe/Zurich';
/** Kalendertag in der Schweiz (Mitternacht als Zeitstempel) */
const tagBeginn = (tag: string) => sql`(${tag}::date)::timestamp AT TIME ZONE ${ZONE}`;
const heute = sql`(now() AT TIME ZONE ${ZONE})::date`;
const amTag = (spalte: typeof activity.datum | typeof activity.faelligAm, tag: SQL) => sql`(${spalte} AT TIME ZONE ${ZONE})::date = ${tag}`;

async function zeilen(tx: Tx, wo: SQL | undefined, sortierung: SQL = desc(activity.datum)): Promise<StartZeile[]> {
  const rows = await tx
    .select({
      a: activity,
      kandNach: candidate.nachname, kandVor: candidate.vorname,
      firma: customer.firma, ort: customer.ort,
      kn: contact.nachname, kv: contact.vorname,
    })
    .from(activity)
    .leftJoin(candidate, eq(candidate.id, activity.candidateId))
    .leftJoin(customer, eq(customer.id, activity.customerId))
    .leftJoin(contact, eq(contact.id, activity.contactId))
    .where(wo)
    .orderBy(sortierung)
    .limit(START_MAX);
  return rows.map(({ a, ...r }) => ({
    id: a.id, nr: a.nr, datum: a.datum.toISOString(), art: a.art, kurzinfo: a.kurzinfo, text: a.text, visum: a.erfasstVisum,
    // Bezug nur, wenn er unter RLS sichtbar ist
    kandidat: a.candidateId && r.kandNach !== null ? { id: a.candidateId, name: `${r.kandNach} ${r.kandVor}`.trim() } : null,
    kunde: a.customerId && r.firma !== null ? { id: a.customerId, name: r.ort ? `${r.firma}, ${r.ort}` : r.firma } : null,
    kontakt: r.kn ? `${r.kn} ${r.kv}`.trim() : null,
    faelligAm: a.faelligAm ? a.faelligAm.toISOString() : null, erledigt: a.erledigt,
  }));
}

function aktivitaetenWo(f: AktivitaetenFilter): SQL | undefined {
  return and(
    isNull(activity.faelligAm),
    f.typ === 'kandidaten' ? isNotNull(activity.candidateId) : isNotNull(activity.customerId),
    f.von ? gte(activity.datum, tagBeginn(f.von)) : undefined,
    f.bis ? lt(activity.datum, sql`${tagBeginn(f.bis)} + interval '1 day'`) : undefined,
    f.art ? eq(activity.art, f.art) : undefined,
    f.visum ? eq(activity.erfasstVisum, f.visum.toUpperCase()) : undefined,
  );
}

const lesen = (req: FastifyRequest) => {
  need(req, 'kandidat.lesen');
  need(req, 'kunde.lesen');
};

/** CSV für Excel: Semikolon, UTF-8 mit BOM. Werte, die mit = + - @ beginnen, werden entschärft (Formel-Injektion). */
export function csv(kopf: string[], daten: string[][]) {
  const zelle = (v: string) => {
    const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '\uFEFF' + [kopf, ...daten].map((z) => z.map(zelle).join(';')).join('\r\n') + '\r\n';
}

const D = new Intl.DateTimeFormat('de-CH', { timeZone: ZONE, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export async function startRoutes(app: FastifyInstance) {
  /** Daily News: Meldungen von heute (Aktivitäten mit Datum heute und offene To Do, die heute fällig sind) */
  app.get('/api/start/news', async (req): Promise<StartZeile[]> => {
    lesen(req);
    return withCtx(ctxOf(req.auth), (tx) =>
      zeilen(tx, or(and(isNull(activity.faelligAm), amTag(activity.datum, heute)), and(eq(activity.erledigt, false), amTag(activity.faelligAm, heute)))),
    );
  });

  app.get('/api/start/aktivitaeten', async (req): Promise<StartZeile[]> => {
    lesen(req);
    const f = AktivitaetenFilter.parse(req.query);
    return withCtx(ctxOf(req.auth), (tx) => zeilen(tx, aktivitaetenWo(f)));
  });

  /** Excel-Export der Aktivitäten (gleiche Filter). Der Export wird protokolliert. */
  app.get('/api/start/aktivitaeten.csv', async (req, reply) => {
    lesen(req);
    const f = AktivitaetenFilter.parse(req.query);
    const a = req.auth;
    const text = await withCtx(ctxOf(a), async (tx) => {
      const z = await zeilen(tx, aktivitaetenWo(f));
      await protokoll(tx, a, 'exportieren', 'activity', a.tenantId, [`typ:${f.typ}`, `zeilen:${z.length}`]);
      return csv(
        ['Nr.', 'Datum', 'Name', 'Kontakt', 'Aktivität', 'Kurzinfo', 'Visum'],
        z.map((r) => [String(r.nr), D.format(new Date(r.datum)).replace(',', ''), (f.typ === 'kandidaten' ? r.kandidat : r.kunde)?.name ?? '', r.kontakt ?? '', r.art, r.kurzinfo, r.visum]),
      );
    });
    const name = `aktivitaeten-${f.typ}-${new Date().toISOString().slice(0, 10)}.csv`;
    return reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="${name}"`).header('cache-control', 'no-store').send(text);
  });

  /** To Do: «meine» = von mir erfasst, «filiale» = alle sichtbaren. Offene zuerst, dann nach Fälligkeit. */
  app.get('/api/start/todo', async (req): Promise<StartZeile[]> => {
    lesen(req);
    const { ansicht } = TodoFilter.parse(req.query);
    return withCtx(ctxOf(req.auth), (tx) =>
      zeilen(tx, and(isNotNull(activity.faelligAm), ansicht === 'meine' ? eq(activity.erfasstVisum, req.auth.visum) : undefined), sql`${activity.erledigt}, ${activity.faelligAm}`),
    );
  });
}
