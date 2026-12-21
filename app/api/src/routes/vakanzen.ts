/* Schritt 4: Vakanzen, Bewerbungen (mit Verlauf), Suche (4.1), Berufsliste. Filiale über RLS, jeder Zugriff protokolliert. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, asc, desc, eq, ilike, inArray, ne, or, sql, type SQL } from 'drizzle-orm';
import {
  BewerbungenFilter, BewerbungInput, BewerbungStatusInput, EU_EWR, SPRACHNIVEAUS, SucheAnfrage, SUCHE_FUER, VakanzAendern, VakanzenFilter, VakanzFelder,
  type BewerbungZeile, type HistoryZeile, type ListEntry, type PlzZeile, type Vakanz, type VakanzBeruf, type VakanzZeile, type VerlaufZeile,
} from '@crm/shared';
import { withCtx, type Tx } from '../db/client';
import { activity, appUser, application, applicationVerlauf, candidate, candidateBeruf, contact, customer, kostenstelle, plzKoordinate, vacancy, vacancyBeruf } from '../db/schema';
import { auditNew, ctxOf, IdParam, need, Problem } from '../http';
import { audit, history, nextNr, protokoll, pruefeBerater } from './stammdaten';

type Auth = FastifyRequest['auth'];
const like = (v: string) => `%${v.replace(/[\\%_]/g, '\\$&')}%`;
const veraltet = () => new Problem(409, 'Datensatz wurde inzwischen geändert', 'Bitte neu laden und die Änderung wiederholen.');

/* ---------- Vakanz ---------- */

async function vakanzLaden(tx: Tx, id: string): Promise<Vakanz> {
  const [r] = await tx
    .select({ v: vacancy, firma: customer.firma, ort: customer.ort, berater: appUser.visum })
    .from(vacancy)
    .innerJoin(customer, eq(customer.id, vacancy.customerId))
    .leftJoin(appUser, eq(appUser.id, vacancy.beraterId))
    .where(eq(vacancy.id, id));
  if (!r) throw new Problem(404, 'Vakanz nicht gefunden', 'Sie existiert nicht oder gehört zu einer anderen Filiale.');
  const berufe = await tx.select().from(vacancyBeruf).where(eq(vacancyBeruf.vacancyId, id)).orderBy(asc(vacancyBeruf.prio), asc(vacancyBeruf.erfasstAm));
  const v = r.v;
  return {
    id: v.id, nr: v.nr, kundeId: v.customerId, kunde: r.ort ? `${r.firma}, ${r.ort}` : r.firma,
    datum: v.datum, bezeichnung: v.bezeichnung, kostenstelleId: v.kostenstelleId, stellenantritt: v.stellenantritt ?? '', stellenbeschrieb: v.stellenbeschrieb,
    anforderungsprofil: v.anforderungsprofil, herkunft: v.herkunft as Vakanz['herkunft'], art: v.art as Vakanz['art'], status: v.status as Vakanz['status'],
    internetExport: v.internetExport, exportAm: v.exportAm ? v.exportAm.toISOString() : null, beraterId: v.beraterId, berater: r.berater ?? '',
    geschlecht: v.geschlecht as Vakanz['geschlecht'], kontaktId: v.contactId, bemerkungIntern: v.bemerkungIntern, stellenprofil: v.stellenprofil,
    bewerberprofil: v.bewerberprofil,
    berufe: berufe.map((b) => ({ id: b.id, beruf: b.beruf, prio: b.prio as VakanzBeruf['prio'], temp: b.temp, th: b.th, fest: b.fest })),
    ...audit(v),
  };
}

async function vakanzZeilen(tx: Tx, wo: SQL | undefined): Promise<VakanzZeile[]> {
  const rows = await tx
    .select({ v: vacancy, firma: customer.firma, berater: appUser.visum })
    .from(vacancy)
    .innerJoin(customer, eq(customer.id, vacancy.customerId))
    .leftJoin(appUser, eq(appUser.id, vacancy.beraterId))
    .where(wo)
    .orderBy(desc(vacancy.datum), desc(vacancy.nr))
    .limit(2000);
  return rows.map(({ v, firma, berater }) => ({
    id: v.id, nr: v.nr, datum: v.datum, bezeichnung: v.bezeichnung, kundeId: v.customerId, firma, art: v.art, status: v.status,
    bemerkungIntern: v.bemerkungIntern, exportAm: v.exportAm ? v.exportAm.toISOString() : null, berater: berater ?? '',
  }));
}

/** Kostenstelle und Kontakt müssen zum Kunden der Vakanz gehören */
async function bezuegePruefen(tx: Tx, kundeId: string, f: { kostenstelleId?: string | null; kontaktId?: string | null }) {
  if (f.kostenstelleId) {
    const [k] = await tx.select({ c: kostenstelle.customerId }).from(kostenstelle).where(eq(kostenstelle.id, f.kostenstelleId));
    if (k?.c !== kundeId) throw new Problem(400, 'Ungültige Eingabe', 'Die Kostenstelle gehört nicht zu diesem Kunden.');
  }
  if (f.kontaktId) {
    const [k] = await tx.select({ c: contact.customerId }).from(contact).where(eq(contact.id, f.kontaktId));
    if (k?.c !== kundeId) throw new Problem(400, 'Ungültige Eingabe', 'Die zuständige Person gehört nicht zu diesem Kunden.');
  }
}

async function berufeSpeichern(tx: Tx, a: Auth, vakanzId: string, berufe: VakanzBeruf[]) {
  const bisher = await tx.select({ id: vacancyBeruf.id }).from(vacancyBeruf).where(eq(vacancyBeruf.vacancyId, vakanzId));
  const ids = new Set(bisher.map((b) => b.id));
  const behalten = new Set<string>();
  for (const b of berufe) {
    const werte = { beruf: b.beruf, prio: b.prio, temp: b.temp, th: b.th, fest: b.fest };
    if (b.id && ids.has(b.id)) {
      behalten.add(b.id);
      await tx.update(vacancyBeruf).set({ ...werte, mutiertAm: new Date(), mutiertVisum: a.visum }).where(eq(vacancyBeruf.id, b.id));
    } else await tx.insert(vacancyBeruf).values({ ...werte, tenantId: a.tenantId, vacancyId: vakanzId, ...auditNew(a) });
  }
  for (const id of ids) if (!behalten.has(id)) await tx.delete(vacancyBeruf).where(eq(vacancyBeruf.id, id));
}

const spalten = (f: Partial<VakanzFelder>) => {
  const { berufe: _b, kontaktId, stellenantritt, ...rest } = f;
  return {
    ...rest,
    ...(kontaktId !== undefined ? { contactId: kontaktId } : {}),
    ...(stellenantritt !== undefined ? { stellenantritt: stellenantritt || null } : {}),
  };
};

/* ---------- Bewerbung ---------- */

async function bewerbungZeilen(tx: Tx, wo: SQL | undefined): Promise<BewerbungZeile[]> {
  const rows = await tx
    .select({
      b: application, bez: vacancy.bezeichnung, firma: customer.firma, ort: customer.ort,
      kn: contact.nachname, kv: contact.vorname, cn: candidate.nachname, cv: candidate.vorname,
    })
    .from(application)
    .innerJoin(vacancy, eq(vacancy.id, application.vacancyId))
    .innerJoin(customer, eq(customer.id, application.customerId))
    .innerJoin(candidate, eq(candidate.id, application.candidateId))
    .leftJoin(contact, eq(contact.id, application.contactId))
    .where(wo)
    .orderBy(desc(application.datum), desc(application.nr))
    .limit(2000);
  return rows.map(({ b, ...r }) => ({
    id: b.id, nr: b.nr, datum: b.datum, vakanzId: b.vacancyId, bezeichnung: r.bez, kundeId: b.customerId, kunde: r.ort ? `${r.firma}, ${r.ort}` : r.firma,
    kontakt: r.kn ? `${r.kn} ${r.kv}`.trim() : null, kandidatId: b.candidateId, kandidat: `${r.cn} ${r.cv}`.trim(),
    berater: b.erfasstVisum, art: b.art, status: b.status, quelle: b.quelle, bemerkung: b.bemerkung,
  }));
}

const pgCode = (e: unknown) => (e as { code?: string; cause?: { code?: string } }).code ?? (e as { cause?: { code?: string } }).cause?.code;

/* ---------- Suche ---------- */

const NIVEAU = sql.raw(`ARRAY[${SPRACHNIVEAUS.map((n) => `'${n}'`).join(',')}]::text[]`);

async function suchen(tx: Tx, q: SucheAnfrage): Promise<ListEntry[]> {
  const k = q.kriterien;
  if (!SUCHE_FUER[k.art].includes(q.fuer)) throw new Problem(400, 'Ungültige Eingabe', 'Diese Suche gibt es nur für ' + SUCHE_FUER[k.art].join(' und ') + '.');
  const kand = q.fuer === 'kandidat';
  const idSpalte = kand ? candidate.id : customer.id;
  const plzSpalte = kand ? candidate.plz : customer.plz;
  const w: (SQL | undefined)[] = [q.innerhalb ? (q.innerhalb.length ? inArray(idSpalte, q.innerhalb) : sql`false`) : undefined];

  switch (k.art) {
    case 'umkreis': {
      const [z] = k.plz
        ? await tx.select({ e: plzKoordinate.e, n: plzKoordinate.n }).from(plzKoordinate).where(eq(plzKoordinate.plz, k.plz))
        : k.ort
          ? await tx
              .select({ e: sql<number>`avg(${plzKoordinate.e})::int`, n: sql<number>`avg(${plzKoordinate.n})::int` })
              .from(plzKoordinate)
              .where(sql`lower(${k.ort}) = ANY (SELECT lower(o) FROM unnest(${plzKoordinate.orte}) o)`)
          : [];
      if (!z || z.e === null) throw new Problem(400, 'Ungültige Eingabe', k.plz || k.ort ? 'PLZ oder Ort nicht gefunden.' : 'Bitte PLZ oder Ort angeben.');
      w.push(sql`EXISTS (SELECT 1 FROM plz_koordinate p WHERE p.plz = ${plzSpalte}
        AND (p.e - ${z.e})::float8 * (p.e - ${z.e}) + (p.n - ${z.n})::float8 * (p.n - ${z.n}) <= ${(k.km * 1000) ** 2}::float8)`);
      w.push(sql`${kand ? candidate.land : customer.land} IN ('', 'Schweiz', 'Liechtenstein')`);
      break;
    }
    case 'beruf':
      w.push(
        kand
          ? sql`EXISTS (SELECT 1 FROM candidate_beruf b WHERE b.candidate_id = ${candidate.id} AND b.beruf ILIKE ${like(k.beruf)})`
          : or(
              sql`EXISTS (SELECT 1 FROM vacancy v JOIN vacancy_beruf b ON b.vacancy_id = v.id WHERE v.customer_id = ${customer.id} AND v.status <> 'Archiviert' AND b.beruf ILIKE ${like(k.beruf)})`,
              sql`EXISTS (SELECT 1 FROM contact c WHERE c.customer_id = ${customer.id} AND c.gesuchte_berufe ILIKE ${like(k.beruf)})`,
            ),
      );
      break;
    case 'sprache':
      w.push(sql`EXISTS (SELECT 1 FROM candidate_teil t, jsonb_array_elements(t.daten->'sprachen') s
        WHERE t.candidate_id = ${candidate.id} AND t.teil = 'qualifikationen' AND s->>'sprache' ILIKE ${like(k.sprache)}
        ${k.mindestens ? sql`AND array_position(${NIVEAU}, s->>'muendlich') <= array_position(${NIVEAU}, ${k.mindestens}::text)` : sql``})`);
      break;
    case 'debitor':
      w.push(or(sql`${customer.nr}::text = ${k.text}`, ilike(customer.firma, like(k.text))));
      break;
    case 'verfuegbar':
      w.push(eq(candidate.status, 'aktiv'));
      w.push(sql`EXISTS (SELECT 1 FROM jsonb_array_elements(${candidate.statusZeitraeume}) z
        WHERE z->>'status' = 'Verfügbar' AND (coalesce(z->>'von', '') = '' OR (z->>'von')::date <= ${k.am}::date)
        AND (coalesce(z->>'bis', '') = '' OR (z->>'bis')::date >= ${k.am}::date))`);
      break;
    case 'eu':
      w.push(inArray(candidate.land, [...EU_EWR]));
      break;
    case 'plz':
      w.push(sql`${plzSpalte} ~ '^[0-9]{4}$' AND ${plzSpalte} BETWEEN ${k.von} AND ${k.bis}`);
      break;
  }
  if (kand) {
    const rows = await tx.select({ id: candidate.id, nr: candidate.nr, n: candidate.nachname, v: candidate.vorname }).from(candidate).where(and(...w)).orderBy(asc(candidate.nachname), asc(candidate.vorname));
    return rows.map((r) => ({ id: r.id, nr: r.nr, label: `${r.n} ${r.v}`.trim() }));
  }
  const rows = await tx.select({ id: customer.id, nr: customer.nr, f: customer.firma, o: customer.ort }).from(customer).where(and(...w)).orderBy(asc(customer.firma));
  return rows.map((r) => ({ id: r.id, nr: r.nr, label: r.o ? `${r.f}, ${r.o}` : r.f }));
}

/* ---------- Routen ---------- */

export async function vakanzenRoutes(app: FastifyInstance) {
  app.get('/api/kunde/:id/vakanzen', async (req): Promise<VakanzZeile[]> => {
    need(req, 'kunde.lesen');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), (tx) => vakanzZeilen(tx, eq(vacancy.customerId, id)));
  });

  /** Startseite und «Suche entsprechende Vakanzen» */
  app.get('/api/vakanzen', async (req): Promise<VakanzZeile[]> => {
    need(req, 'kunde.lesen');
    const f = VakanzenFilter.parse(req.query);
    return withCtx(ctxOf(req.auth), (tx) =>
      vakanzZeilen(
        tx,
        and(
          f.ansicht === 'offen' ? eq(vacancy.status, 'Offen') : f.ansicht === 'meine' ? and(eq(vacancy.beraterId, req.auth.userId), ne(vacancy.status, 'Archiviert')) : undefined,
          f.beruf ? sql`EXISTS (SELECT 1 FROM vacancy_beruf b WHERE b.vacancy_id = ${vacancy.id} AND lower(b.beruf) = lower(${f.beruf}))` : undefined,
        ),
      ),
    );
  });

  app.get('/api/vakanz/:id', async (req): Promise<Vakanz> => {
    need(req, 'kunde.lesen');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), async (tx) => {
      const v = await vakanzLaden(tx, id);
      await protokoll(tx, req.auth, 'lesen', 'vacancy', id);
      return v;
    });
  });

  app.post('/api/kunde/:id/vakanzen', async (req): Promise<Vakanz> => {
    need(req, 'kunde.schreiben');
    const { id } = IdParam.parse(req.params);
    const f = VakanzFelder.parse(req.body);
    const a = req.auth;
    await pruefeBerater(a, f.beraterId);
    return withCtx(ctxOf(a), async (tx) => {
      const [k] = await tx.select({ b: customer.branchId }).from(customer).where(eq(customer.id, id));
      if (!k) throw new Problem(404, 'Kunde nicht gefunden');
      await bezuegePruefen(tx, id, f);
      const nr = await nextNr(tx, a.tenantId, 'vakanz');
      const [r] = await tx.insert(vacancy).values({ ...spalten(f), tenantId: a.tenantId, branchId: k.b, customerId: id, nr, datum: f.datum, bezeichnung: f.bezeichnung, ...auditNew(a) }).returning({ id: vacancy.id });
      await berufeSpeichern(tx, a, r!.id, f.berufe);
      await protokoll(tx, a, 'erfassen', 'vacancy', r!.id);
      return vakanzLaden(tx, r!.id);
    });
  });

  app.patch('/api/vakanz/:id', async (req): Promise<Vakanz> => {
    need(req, 'kunde.schreiben');
    const { id } = IdParam.parse(req.params);
    const { stand, felder } = VakanzAendern.parse(req.body);
    const a = req.auth;
    await pruefeBerater(a, felder.beraterId);
    return withCtx(ctxOf(a), async (tx) => {
      const [alt] = await tx.select({ m: vacancy.mutiertAm, k: vacancy.customerId }).from(vacancy).where(eq(vacancy.id, id)).for('update');
      if (!alt) throw new Problem(404, 'Vakanz nicht gefunden');
      if (alt.m.toISOString() !== new Date(stand).toISOString()) throw veraltet();
      await bezuegePruefen(tx, alt.k, felder);
      await tx.update(vacancy).set({ ...spalten(felder), mutiertAm: new Date(), mutiertVisum: a.visum }).where(eq(vacancy.id, id));
      if (felder.berufe) await berufeSpeichern(tx, a, id, felder.berufe);
      await protokoll(tx, a, 'aendern', 'vacancy', id, Object.keys(felder));
      return vakanzLaden(tx, id);
    });
  });

  /** Kopieren: neue offene Vakanz mit gleichen Angaben und Berufen, Datum heute */
  app.post('/api/vakanz/:id/kopieren', async (req): Promise<Vakanz> => {
    need(req, 'kunde.schreiben');
    const { id } = IdParam.parse(req.params);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [v] = await tx.select().from(vacancy).where(eq(vacancy.id, id));
      if (!v) throw new Problem(404, 'Vakanz nicht gefunden');
      const { id: _i, nr: _n, erfasstAm: _e, mutiertAm: _m, exportAm: _x, ...rest } = v;
      const nr = await nextNr(tx, a.tenantId, 'vakanz');
      const heute = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich' }).format(new Date());
      const [r] = await tx.insert(vacancy).values({ ...rest, nr, datum: heute, status: 'Offen', internetExport: false, isTest: false, ...auditNew(a) }).returning({ id: vacancy.id });
      const berufe = await tx.select().from(vacancyBeruf).where(eq(vacancyBeruf.vacancyId, id));
      await berufeSpeichern(tx, a, r!.id, berufe.map((b) => ({ beruf: b.beruf, prio: b.prio as VakanzBeruf['prio'], temp: b.temp, th: b.th, fest: b.fest })));
      await protokoll(tx, a, 'erfassen', 'vacancy', r!.id, ['kopie']);
      return vakanzLaden(tx, r!.id);
    });
  });

  app.get('/api/vakanz/:id/aktivitaeten', async (req): Promise<HistoryZeile[]> => {
    need(req, 'kunde.lesen');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), (tx) => history(tx, eq(activity.vacancyId, id)));
  });

  /** Berufe für die Auswahlliste (aus Kandidaten und Vakanzen) */
  // Ganze Liste (gut 3000 Zeilen, keine Personendaten): die Felder PLZ und Ort suchen darin ohne weitere Anfragen
  app.get('/api/plz', async (req): Promise<PlzZeile[]> =>
    withCtx(ctxOf(req.auth), (tx) => tx.select({ plz: plzKoordinate.plz, kanton: plzKoordinate.kanton, orte: plzKoordinate.orte }).from(plzKoordinate).orderBy(asc(plzKoordinate.plz))),
  );

  app.get('/api/berufe', async (req): Promise<string[]> => {
    need(req, 'kandidat.lesen');
    return withCtx(ctxOf(req.auth), async (tx) => {
      const r = await tx.execute<{ beruf: string }>(
        sql`SELECT beruf FROM (SELECT beruf FROM ${candidateBeruf} UNION SELECT beruf FROM ${vacancyBeruf}) x ORDER BY beruf LIMIT 1000`,
      );
      return r.rows.map((x) => x.beruf);
    });
  });

  /* ---------- Bewerbung ---------- */

  app.get('/api/bewerbungen', async (req): Promise<BewerbungZeile[]> => {
    need(req, 'kandidat.lesen');
    need(req, 'kunde.lesen');
    const f = BewerbungenFilter.parse(req.query);
    return withCtx(ctxOf(req.auth), (tx) =>
      bewerbungZeilen(
        tx,
        and(
          f.kandidat ? eq(application.candidateId, f.kandidat) : undefined,
          f.kunde ? eq(application.customerId, f.kunde) : undefined,
          f.vakanz ? eq(application.vacancyId, f.vakanz) : undefined,
          f.quelle ? eq(application.quelle, f.quelle) : undefined,
          f.status ? eq(application.status, f.status) : undefined,
          f.art ? eq(application.art, f.art) : undefined,
        ),
      ),
    );
  });

  app.post('/api/bewerbungen', async (req): Promise<BewerbungZeile> => {
    need(req, 'kandidat.schreiben');
    need(req, 'kunde.lesen');
    const f = BewerbungInput.parse(req.body);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [c] = await tx.select({ dsg: candidate.dsgEinwilligung, dsgAm: candidate.dsgAm }).from(candidate).where(eq(candidate.id, f.kandidatId));
      if (!c) throw new Problem(404, 'Kandidat nicht gefunden');
      // Abschnitt 9: ohne DSG-Einwilligung kein Profil an Kunden
      if (!c.dsg || !c.dsgAm) throw new Problem(400, 'DSG-Einwilligung fehlt', 'Ohne Einwilligung des Kandidaten darf das Profil nicht an Kunden gehen. Bitte zuerst in den Stammdaten erfassen.');
      const [v] = await tx.select({ k: vacancy.customerId, b: vacancy.branchId, s: vacancy.status }).from(vacancy).where(eq(vacancy.id, f.vakanzId));
      if (!v) throw new Problem(404, 'Vakanz nicht gefunden');
      if (v.s !== 'Offen') throw new Problem(400, 'Vakanz ist nicht offen', `Status: ${v.s}.`);
      await bezuegePruefen(tx, v.k, { kontaktId: f.kontaktId });
      const nr = await nextNr(tx, a.tenantId, 'bewerbung');
      let id: string;
      try {
        const [r] = await tx
          .insert(application)
          .values({
            tenantId: a.tenantId, branchId: v.b, nr, datum: f.datum, candidateId: f.kandidatId, vacancyId: f.vakanzId, customerId: v.k, contactId: f.kontaktId,
            art: f.art, status: f.status, quelle: f.quelle, bemerkung: f.bemerkung, ...auditNew(a),
          })
          .returning({ id: application.id });
        id = r!.id;
      } catch (e) {
        if (pgCode(e) === '23505') throw new Problem(409, 'Bewerbung existiert bereits', `Für diesen Kandidaten und diese Vakanz gibt es schon eine ${f.art}.`);
        throw e;
      }
      await tx.insert(applicationVerlauf).values({ tenantId: a.tenantId, applicationId: id, status: f.status, bemerkung: 'erfasst', visum: a.visum });
      await protokoll(tx, a, 'erfassen', 'application', id);
      return (await bewerbungZeilen(tx, eq(application.id, id)))[0]!;
    });
  });

  /** Status setzen (eine oder mehrere Bewerbungen), schreibt den Verlauf */
  app.post('/api/bewerbungen/status', async (req) => {
    need(req, 'kandidat.schreiben');
    const f = BewerbungStatusInput.parse(req.body);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const r = await tx
        .update(application)
        .set({ status: f.status, mutiertAm: new Date(), mutiertVisum: a.visum })
        .where(and(inArray(application.id, f.ids), ne(application.status, f.status)))
        .returning({ id: application.id });
      for (const { id } of r) {
        await tx.insert(applicationVerlauf).values({ tenantId: a.tenantId, applicationId: id, status: f.status, bemerkung: f.bemerkung, visum: a.visum });
        await protokoll(tx, a, 'aendern', 'application', id, ['status']);
      }
      return { geaendert: r.length };
    });
  });

  app.get('/api/bewerbung/:id/verlauf', async (req): Promise<VerlaufZeile[]> => {
    need(req, 'kandidat.lesen');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), async (tx) => {
      const [b] = await tx.select({ id: application.id }).from(application).where(eq(application.id, id));
      if (!b) throw new Problem(404, 'Bewerbung nicht gefunden');
      const rows = await tx.select().from(applicationVerlauf).where(eq(applicationVerlauf.applicationId, id)).orderBy(desc(applicationVerlauf.am));
      return rows.map((r) => ({ id: r.id, am: r.am.toISOString(), status: r.status, bemerkung: r.bemerkung, visum: r.visum }));
    });
  });

  /* ---------- Suche ---------- */

  app.post('/api/suche', async (req): Promise<ListEntry[]> => {
    const q = SucheAnfrage.parse(req.body);
    need(req, q.fuer === 'kandidat' ? 'kandidat.lesen' : 'kunde.lesen');
    return withCtx(ctxOf(req.auth), (tx) => suchen(tx, q));
  });
}

