/* Schritt 6: Datenfreigabe (Rapporte → Lohn- und Fakturapositionen), Statistik mit Export, Mahnwesen History.
   Alle Abfragen laufen unter RLS (Mandant, Filiale, Lohnrecht). Exporte und Freigaben werden protokolliert. */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import {
  EXPORT_FORMATE, FreigabeFilter, FreigabeInput, honorarRechnen, kalkulieren, MahnFilter, STATISTIK_BEREICHE, StatistikParams,
  type FreigabeErgebnis, type FreigabeHistoryZeile, type FreigabeZeile, type Honorarzeile, type Kalkulation, type MahnungZeile, type StatistikDef,
  type StatistikErgebnis, type StatistikSpalte,
} from '@crm/shared';
import type { Auth } from '../auth/session';
import { withCtx, type Tx } from '../db/client';
import { branch, candidate, customer, einsatz, fakturaposition, freigabe, lohnposition, mahnung, rapport } from '../db/schema';
import { auditNew, ctxOf, heute, IdParam, need, Problem } from '../http';
import { datumCh } from '../pdf';
import { tabelleDocx, tabellePdf, tabelleXlsx } from '../export';
import { nextNr, protokoll } from './stammdaten';

const r2 = (x: number) => Math.round(x * 100) / 100;

/* ---------- Datenfreigabe ---------- */

async function freigabeZeilen(tx: Tx, wo: SQL | undefined) {
  const rows = await tx
    .select({
      rapportId: rapport.id, nr: einsatz.nr, datum: rapport.datum, branchId: einsatz.branchId, filiale: branch.name, kandidatId: candidate.id,
      nachname: candidate.nachname, vorname: candidate.vorname, stundenMa: rapport.stundenMa, kundeId: customer.id, kunde: customer.firma,
      stundenKu: rapport.stundenKu, kalkulation: einsatz.kalkulation, einsatzId: einsatz.id, einsatzAls: einsatz.einsatzAls,
      test: sql<boolean>`${candidate.isTest} OR ${customer.isTest}`,
      lohnsperre: sql<boolean>`coalesce((SELECT (t.daten->>'lohnsperre')::boolean FROM candidate_teil t WHERE t.candidate_id = ${candidate.id} AND t.teil = 'lohnparameter'), false)`,
    })
    .from(rapport)
    .innerJoin(einsatz, eq(einsatz.id, rapport.einsatzId))
    .innerJoin(candidate, eq(candidate.id, einsatz.candidateId))
    .innerJoin(customer, eq(customer.id, einsatz.customerId))
    .innerJoin(branch, eq(branch.id, einsatz.branchId))
    .where(and(isNull(rapport.freigabeId), wo))
    .orderBy(asc(rapport.datum), asc(einsatz.nr));
  return rows.map((r) => {
    const tarif = r.kalkulation.tarif;
    const zeile: FreigabeZeile = {
      rapportId: r.rapportId, nr: r.nr, datum: r.datum, branchId: r.branchId, filiale: r.filiale, kandidatId: r.kandidatId,
      mitarbeiter: `${r.nachname} ${r.vorname}`.trim(), stundenMa: r.stundenMa, kundeId: r.kundeId, kunde: r.kunde, stundenKu: r.stundenKu,
      diff: r2(r.stundenMa - r.stundenKu), netto: tarif === null ? null : r2(r.stundenKu * tarif), lohnsperre: r.lohnsperre,
    };
    return { zeile, kalkulation: r.kalkulation as Kalkulation, einsatzId: r.einsatzId, einsatzAls: r.einsatzAls, test: r.test };
  });
}

const FREIGABE_SPALTEN: StatistikSpalte[] = [
  { label: 'Nummer', art: 'zahl' }, { label: 'Datum' }, { label: 'Mitarbeiter' }, { label: 'Stunden', art: 'chf' }, { label: 'Kunde' },
  { label: 'Stunden', art: 'chf' }, { label: 'Diff.', art: 'chf' }, { label: 'Netto', art: 'chf' },
];
const freigabeTabelle = (z: FreigabeZeile) => [z.nr, datumCh(z.datum), z.mitarbeiter, z.stundenMa, z.kunde, z.stundenKu, z.diff, z.netto];

/** Rapporte freigeben: pro Filiale eine Freigabe mit Freigabeliste (PDF), Lohn- und Fakturapositionen */
async function freigeben(tx: Tx, a: Auth, ids: string[]): Promise<FreigabeErgebnis> {
  const eindeutig = [...new Set(ids)];
  const rows = await freigabeZeilen(tx, inArray(rapport.id, eindeutig));
  if (rows.length !== eindeutig.length)
    throw new Problem(409, 'Rapporte nicht mehr offen', 'Einige Rapporte sind schon freigegeben oder nicht sichtbar. Bitte die Liste neu laden.');
  const sperre = [...new Set(rows.filter((r) => r.zeile.lohnsperre).map((r) => r.zeile.mitarbeiter))];
  if (sperre.length) throw new Problem(409, 'Lohnsperre', `Keine Freigabe an den Lohn für: ${sperre.join(', ')}. Bitte diese Rapporte abwählen oder die Sperre unter Kandidat › Lohnparameter aufheben.`);
  const ergebnis: FreigabeErgebnis = { freigaben: [], rapporte: 0, lohnpositionen: 0, fakturapositionen: 0 };
  const proFiliale = new Map<string, typeof rows>();
  for (const r of rows) proFiliale.set(r.zeile.branchId, [...(proFiliale.get(r.zeile.branchId) ?? []), r]);
  for (const [branchId, gruppe] of proFiliale) {
    const nr = await nextNr(tx, a.tenantId, 'freigabe');
    const name = `Datenfreigabe ${nr} ${gruppe[0]!.zeile.filiale}`;
    const test = gruppe.some((g) => g.test);
    const summe = (f: (z: FreigabeZeile) => number | null) => r2(gruppe.reduce((s, g) => s + (f(g.zeile) ?? 0), 0));
    const pdf = await tabellePdf(
      {
        id: 'freigabe', name, untertitel: `Freigabe an Lohn und Faktura, ${datumCh(heute())}, Visum ${a.visum}, ${gruppe.length} Rapport(e)`,
        spalten: FREIGABE_SPALTEN,
        zeilen: [...gruppe.map((g) => freigabeTabelle(g.zeile)), [null, '', 'Total', summe((z) => z.stundenMa), '', summe((z) => z.stundenKu), summe((z) => z.diff), summe((z) => z.netto)]],
      },
      `${gruppe[0]!.zeile.filiale} · ${datumCh(heute())}`,
      test,
    );
    const [f] = await tx
      .insert(freigabe)
      .values({ tenantId: a.tenantId, branchId, nr, name, typ: 'Freigabeliste Lohn und Faktura', anzahl: gruppe.length, daten: pdf, isTest: test, ...auditNew(a) })
      .returning({ id: freigabe.id });
    const fid = f!.id;
    await tx.update(rapport).set({ freigabeId: fid, mutiertAm: new Date(), mutiertVisum: a.visum }).where(inArray(rapport.id, gruppe.map((g) => g.zeile.rapportId)));
    await tx.insert(lohnposition).values(
      gruppe.map((g) => {
        const brutto = kalkulieren(g.kalkulation).brutto;
        return {
          tenantId: a.tenantId, branchId, freigabeId: fid, rapportId: g.zeile.rapportId, einsatzId: g.einsatzId, candidateId: g.zeile.kandidatId,
          datum: g.zeile.datum, lohnart: 'Stundenlohn brutto', anzahl: g.zeile.stundenMa, ansatz: brutto || null, betrag: brutto ? r2(brutto * g.zeile.stundenMa) : null, ...auditNew(a),
        };
      }),
    );
    await tx.insert(fakturaposition).values(
      gruppe.map((g) => ({
        tenantId: a.tenantId, branchId, freigabeId: fid, rapportId: g.zeile.rapportId, einsatzId: g.einsatzId, customerId: g.zeile.kundeId, datum: g.zeile.datum,
        bezeichnung: `Einsatz ${g.zeile.nr} ${g.einsatzAls}, ${g.zeile.mitarbeiter}`, anzahl: g.zeile.stundenKu, ansatz: g.kalkulation.tarif, betrag: g.zeile.netto, ...auditNew(a),
      })),
    );
    await protokoll(tx, a, 'erfassen', 'freigabe', fid, ['rapport', 'lohnposition', 'fakturaposition']);
    ergebnis.freigaben.push({ id: fid, nr, name });
    ergebnis.rapporte += gruppe.length;
    ergebnis.lohnpositionen += gruppe.length;
    ergebnis.fakturapositionen += gruppe.length;
  }
  return ergebnis;
}

/* ---------- Statistik ---------- */

type Zeitraum = { von: string; bis: string };
type Def = StatistikDef & { spalten: StatistikSpalte[]; daten: (tx: Tx, z: Zeitraum) => Promise<(string | number | null)[][]> };

async function q<T>(tx: Tx, abfrage: SQL): Promise<T[]> {
  const r = await tx.execute(abfrage);
  return r.rows as T[];
}
const zahl = (x: unknown) => (x === null || x === undefined ? null : Number(x));
const datumSql = (spalte: SQL) => sql`to_char(${spalte}, 'DD.MM.YYYY')`;

/** Einsatz läuft an einem Tag: wie in der Verleih-Liste (Kündigung geht dem voraussichtlichen Ende vor) */
const laeuftAm = (tag: SQL) => sql`e.ab <= ${tag} AND coalesce(e.kuendigung_am, e.ende_voraussichtlich, 'infinity'::date) >= ${tag}`;

const DEFS: Def[] = [
  {
    id: 'kandidatenliste', bereich: 'mitarbeiter', name: 'Kandidatenliste', beschreibung: 'Alle sichtbaren Kandidaten mit Wohnort und Filiale', zeitraum: false,
    spalten: [{ label: 'Nr.', art: 'zahl' }, { label: 'Name' }, { label: 'PLZ' }, { label: 'Ort' }, { label: 'Filiale' }, { label: 'Erfasst' }],
    daten: async (tx) =>
      (await q<Record<string, string>>(tx, sql`SELECT c.nr, trim(c.nachname || ' ' || c.vorname) AS name, c.plz, c.ort, b.name AS filiale, ${datumSql(sql`c.erfasst_am`)} AS erfasst
        FROM candidate c JOIN branch b ON b.id = c.branch_id ORDER BY c.nachname, c.vorname`)).map((r) => [zahl(r.nr), r.name!, r.plz!, r.ort!, r.filiale!, r.erfasst!]),
  },
  {
    id: 'im-einsatz', bereich: 'mitarbeiter', name: 'Mitarbeiter im Einsatz', beschreibung: 'Einsätze, die am Bis-Datum laufen', zeitraum: true,
    spalten: [{ label: 'Einsatz', art: 'zahl' }, { label: 'Mitarbeiter' }, { label: 'Einsatzbetrieb' }, { label: 'Einsatz als' }, { label: 'Von' }, { label: 'Bis' }],
    daten: async (tx, z) =>
      (await q<Record<string, string>>(tx, sql`SELECT e.nr, trim(c.nachname || ' ' || c.vorname) AS name, k.firma, e.einsatz_als, ${datumSql(sql`e.ab`)} AS von, ${datumSql(sql`e.ende_voraussichtlich`)} AS bis
        FROM einsatz e JOIN candidate c ON c.id = e.candidate_id JOIN customer k ON k.id = e.customer_id
        WHERE ${laeuftAm(sql`${z.bis}::date`)}
        ORDER BY c.nachname, c.vorname`)).map((r) => [zahl(r.nr), r.name!, r.firma!, r.einsatz_als!, r.von!, r.bis ?? '']),
  },
  {
    id: 'bewilligungen', bereich: 'mitarbeiter', name: 'Ablaufende Bewilligungen', beschreibung: 'Bewilligungen, die im Zeitraum ablaufen', zeitraum: true,
    spalten: [{ label: 'Nr.', art: 'zahl' }, { label: 'Name' }, { label: 'Bewilligung' }, { label: 'Gültig bis' }, { label: 'Im Einsatz' }],
    daten: async (tx, z) =>
      (await q<Record<string, string | boolean>>(tx, sql`SELECT c.nr, trim(c.nachname || ' ' || c.vorname) AS name, c.bewilligung, ${datumSql(sql`c.bewilligung_bis`)} AS bis,
          EXISTS (SELECT 1 FROM einsatz e WHERE e.candidate_id = c.id AND ${laeuftAm(sql`current_date`)}) AS im_einsatz
        FROM candidate c WHERE c.bewilligung_bis BETWEEN ${z.von}::date AND ${z.bis}::date ORDER BY c.bewilligung_bis`)).map((r) => [
        zahl(r.nr), r.name as string, r.bewilligung as string, r.bis as string, r.im_einsatz ? 'Ja' : 'Nein',
      ]),
  },
  {
    id: 'stunden', bereich: 'mitarbeiter', name: 'Stunden pro Mitarbeiter', beschreibung: 'Rapportierte Stunden im Zeitraum', zeitraum: true,
    spalten: [{ label: 'Mitarbeiter' }, { label: 'Rapporte', art: 'zahl' }, { label: 'Std. MA', art: 'chf' }, { label: 'Std. KU', art: 'chf' }],
    daten: async (tx, z) =>
      (await q<Record<string, string>>(tx, sql`SELECT trim(c.nachname || ' ' || c.vorname) AS name, count(*)::int AS n, sum(r.stunden_ma)::float8 AS ma, sum(r.stunden_ku)::float8 AS ku
        FROM rapport r JOIN einsatz e ON e.id = r.einsatz_id JOIN candidate c ON c.id = e.candidate_id
        WHERE r.datum BETWEEN ${z.von}::date AND ${z.bis}::date GROUP BY c.id, c.nachname, c.vorname ORDER BY ma DESC`)).map((r) => [r.name!, zahl(r.n), zahl(r.ma), zahl(r.ku)]),
  },
  {
    id: 'kundenliste', bereich: 'kunden', name: 'Kundenliste', beschreibung: 'Alle sichtbaren Kunden mit Ort, Kanton und Status', zeitraum: false,
    spalten: [{ label: 'Nr.', art: 'zahl' }, { label: 'Firma' }, { label: 'PLZ' }, { label: 'Ort' }, { label: 'Kanton' }, { label: 'Status' }, { label: 'Filiale' }],
    daten: async (tx) =>
      (await q<Record<string, string>>(tx, sql`SELECT k.nr, k.firma, k.plz, k.ort, k.kanton, k.status, b.name AS filiale FROM customer k JOIN branch b ON b.id = k.branch_id ORDER BY k.firma`)).map(
        (r) => [zahl(r.nr), r.firma!, r.plz!, r.ort!, r.kanton!, r.status!, r.filiale!],
      ),
  },
  {
    id: 'verleih-kunde', bereich: 'kunden', name: 'Verleih pro Kunde', beschreibung: 'Einsätze, Stunden und Umsatz netto (Std. KU × Tarif) im Zeitraum', zeitraum: true,
    spalten: [{ label: 'Kundennr.', art: 'zahl' }, { label: 'Firma' }, { label: 'Einsätze', art: 'zahl' }, { label: 'Std. KU', art: 'chf' }, { label: 'Umsatz netto CHF', art: 'chf' }],
    daten: async (tx, z) =>
      (await q<Record<string, string>>(tx, sql`SELECT k.nr, k.firma, count(DISTINCT e.id)::int AS einsaetze, sum(r.stunden_ku)::float8 AS std,
          round(sum(r.stunden_ku * coalesce((e.kalkulation->>'tarif')::numeric, 0)), 2)::float8 AS umsatz
        FROM rapport r JOIN einsatz e ON e.id = r.einsatz_id JOIN customer k ON k.id = e.customer_id
        WHERE r.datum BETWEEN ${z.von}::date AND ${z.bis}::date GROUP BY k.id, k.nr, k.firma ORDER BY umsatz DESC`)).map((r) => [zahl(r.nr), r.firma!, zahl(r.einsaetze), zahl(r.std), zahl(r.umsatz)]),
  },
  {
    id: 'fest-kunde', bereich: 'kunden', name: 'Festvermittlungen pro Kunde', beschreibung: 'Anzahl und Total (exkl. MwSt.) nach Datum im Zeitraum', zeitraum: true,
    spalten: [{ label: 'Kundennr.', art: 'zahl' }, { label: 'Firma' }, { label: 'Anzahl', art: 'zahl' }, { label: 'Total CHF', art: 'chf' }],
    daten: async (tx, z) => {
      const rows = await q<{ id: string; nr: number; firma: string; honorar: Honorarzeile[]; zusatzkosten: string | null }>(tx, sql`SELECT k.id, k.nr, k.firma, f.honorar, f.zusatzkosten
        FROM festvermittlung f JOIN customer k ON k.id = f.customer_id WHERE f.datum BETWEEN ${z.von}::date AND ${z.bis}::date`);
      const m = new Map<string, [number, string, number, number]>();
      for (const r of rows) {
        const x = m.get(r.id) ?? [r.nr, r.firma, 0, 0];
        x[2]++;
        x[3] = r2(x[3] + honorarRechnen(r.honorar, zahl(r.zusatzkosten)).total);
        m.set(r.id, x);
      }
      return [...m.values()].sort((a, b) => b[3] - a[3]);
    },
  },
  {
    id: 'vakanzen-kunde', bereich: 'kunden', name: 'Offene Vakanzen pro Kunde', beschreibung: 'Anzahl offener Vakanzen und älteste Vakanz', zeitraum: false,
    spalten: [{ label: 'Kundennr.', art: 'zahl' }, { label: 'Firma' }, { label: 'Offene Vakanzen', art: 'zahl' }, { label: 'Älteste seit' }],
    daten: async (tx) =>
      (await q<Record<string, string>>(tx, sql`SELECT k.nr, k.firma, count(*)::int AS n, ${datumSql(sql`min(v.datum)`)} AS seit
        FROM vacancy v JOIN customer k ON k.id = v.customer_id WHERE v.status = 'Offen' GROUP BY k.id, k.nr, k.firma ORDER BY n DESC, k.firma`)).map((r) => [zahl(r.nr), r.firma!, zahl(r.n), r.seit!]),
  },
  {
    id: 'aktivitaeten', bereich: 'allgemein', name: 'Aktivitäten pro Visum und Art', beschreibung: 'Anzahl Aktivitäten im Zeitraum', zeitraum: true,
    spalten: [{ label: 'Visum' }, { label: 'Art' }, { label: 'Anzahl', art: 'zahl' }],
    daten: async (tx, z) =>
      (await q<Record<string, string>>(tx, sql`SELECT a.erfasst_visum AS visum, a.art, count(*)::int AS n FROM activity a
        WHERE a.datum >= ${z.von}::date AND a.datum < ${z.bis}::date + 1 GROUP BY 1, 2 ORDER BY 1, 3 DESC`)).map((r) => [r.visum!, r.art!, zahl(r.n)]),
  },
  {
    id: 'bewerbungen', bereich: 'allgemein', name: 'Bewerbungen nach Status und Art', beschreibung: 'Anzahl Bewerbungen im Zeitraum', zeitraum: true,
    spalten: [{ label: 'Status' }, { label: 'Art' }, { label: 'Anzahl', art: 'zahl' }],
    daten: async (tx, z) =>
      (await q<Record<string, string>>(tx, sql`SELECT a.status, a.art, count(*)::int AS n FROM application a
        WHERE a.datum BETWEEN ${z.von}::date AND ${z.bis}::date GROUP BY 1, 2 ORDER BY 1, 2`)).map((r) => [r.status!, r.art!, zahl(r.n)]),
  },
  {
    id: 'marge-berater', bereich: 'allgemein', name: 'Verleih-Marge pro BeraterIn', beschreibung: 'Std. KU, Umsatz netto und Marge laut Einsatz-Kalkulation im Zeitraum', zeitraum: true,
    spalten: [{ label: 'BeraterIn' }, { label: 'Std. KU', art: 'chf' }, { label: 'Umsatz netto CHF', art: 'chf' }, { label: 'Marge CHF', art: 'chf' }, { label: 'Marge %', art: 'chf' }],
    daten: async (tx, z) => {
      const rows = await q<{ berater: string | null; kalkulation: Kalkulation; std: number }>(tx, sql`SELECT u.name AS berater, e.kalkulation, sum(r.stunden_ku)::float8 AS std
        FROM rapport r JOIN einsatz e ON e.id = r.einsatz_id LEFT JOIN app_user u ON u.id = e.berater_id
        WHERE r.datum BETWEEN ${z.von}::date AND ${z.bis}::date GROUP BY e.id, u.name, e.kalkulation`);
      const m = new Map<string, [number, number, number]>();
      for (const r of rows) {
        const k = kalkulieren(r.kalkulation);
        const x = m.get(r.berater ?? 'ohne BeraterIn') ?? [0, 0, 0];
        x[0] += r.std;
        x[1] += r.std * (k.tarif ?? 0);
        x[2] += r.std * (k.marge ?? 0);
        m.set(r.berater ?? 'ohne BeraterIn', x);
      }
      return [...m.entries()].sort().map(([b, [s, u, mg]]) => [b, r2(s), r2(u), r2(mg), u ? r2((mg / u) * 100) : null]);
    },
  },
  {
    id: 'dokumente', bereich: 'allgemein', name: 'Dokumente pro Typ', beschreibung: 'Anzahl erstellter oder hochgeladener Dokumente im Zeitraum', zeitraum: true,
    spalten: [{ label: 'Dokumenttyp' }, { label: 'Anzahl', art: 'zahl' }],
    daten: async (tx, z) =>
      (await q<Record<string, string>>(tx, sql`SELECT d.typ, count(*)::int AS n FROM dokument d WHERE d.erfasst_am >= ${z.von}::date AND d.erfasst_am < ${z.bis}::date + 1
        GROUP BY 1 ORDER BY 2 DESC`)).map((r) => [r.typ!, zahl(r.n)]),
  },
];

const defOeffentlich = ({ id, bereich, name, beschreibung, zeitraum }: Def): StatistikDef => ({ id, bereich, name, beschreibung, zeitraum });

async function auswerten(req: FastifyRequest, a: Auth, id: string): Promise<StatistikErgebnis> {
  const def = DEFS.find((d) => d.id === id);
  if (!def) throw new Problem(404, 'Auswertung nicht gefunden');
  const p = StatistikParams.parse(req.query);
  const z = { von: p.von ?? `${heute().slice(0, 4)}-01-01`, bis: p.bis ?? heute() };
  if (z.von > z.bis) throw new Problem(400, 'Zeitraum ungültig', '«Von» liegt nach «Bis».');
  const zeilen = await withCtx(ctxOf(a), (tx) => def.daten(tx, z));
  const untertitel = def.zeitraum ? (def.id === 'im-einsatz' ? `Stichtag ${datumCh(z.bis)}` : `${datumCh(z.von)} - ${datumCh(z.bis)}`) : `Stand ${datumCh(heute())}`;
  return { id: def.id, name: def.name, untertitel, spalten: def.spalten, zeilen };
}

const MIME = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
} as const;

function dateiSenden(reply: FastifyReply, daten: Buffer, mime: string, name: string, art: 'inline' | 'attachment') {
  return reply
    .header('content-type', mime)
    .header('content-disposition', `${art}; filename*=UTF-8''${encodeURIComponent(name)}`)
    .header('cache-control', 'private, no-store')
    .header('x-content-type-options', 'nosniff')
    .send(daten);
}

/* ---------- Routen ---------- */

export async function schritt6Routes(app: FastifyInstance) {
  app.get('/api/datenfreigabe', async (req): Promise<FreigabeZeile[]> => {
    need(req, 'lohn.lesen');
    const f = FreigabeFilter.parse(req.query);
    return withCtx(ctxOf(req.auth), async (tx) =>
      (await freigabeZeilen(tx, and(f.filiale ? eq(einsatz.branchId, f.filiale) : undefined, f.kandidat ? eq(einsatz.candidateId, f.kandidat) : undefined, f.kunde ? eq(einsatz.customerId, f.kunde) : undefined))).map((r) => r.zeile),
    );
  });

  app.post('/api/datenfreigabe', async (req): Promise<FreigabeErgebnis> => {
    need(req, 'lohn.schreiben');
    const { rapportIds } = FreigabeInput.parse(req.body);
    return withCtx(ctxOf(req.auth), (tx) => freigeben(tx, req.auth, rapportIds));
  });

  app.get('/api/datenfreigaben', async (req): Promise<FreigabeHistoryZeile[]> => {
    need(req, 'lohn.lesen');
    return withCtx(ctxOf(req.auth), async (tx) =>
      (await tx
        .select({ id: freigabe.id, nr: freigabe.nr, name: freigabe.name, typ: freigabe.typ, erstelltAm: freigabe.erfasstAm, erstelltVisum: freigabe.erfasstVisum, anzahl: freigabe.anzahl })
        .from(freigabe)
        .orderBy(desc(freigabe.erfasstAm))).map((r) => ({ ...r, erstelltAm: r.erstelltAm.toISOString() })),
    );
  });

  app.get('/api/datenfreigabe/:id/datei', async (req, reply) => {
    need(req, 'lohn.lesen');
    const { id } = IdParam.parse(req.params);
    const a = req.auth;
    const f = await withCtx(ctxOf(a), async (tx) => {
      const [r] = await tx.select({ name: freigabe.name, daten: freigabe.daten }).from(freigabe).where(eq(freigabe.id, id));
      if (!r) throw new Problem(404, 'Freigabe nicht gefunden');
      await protokoll(tx, a, 'lesen', 'freigabe', id);
      return r;
    });
    return dateiSenden(reply, f.daten, 'application/pdf', `${f.name}.pdf`, 'inline');
  });

  app.get('/api/statistik', async (req): Promise<StatistikDef[]> => {
    need(req, 'kandidat.lesen', 'kunde.lesen');
    const { bereich } = z.object({ bereich: z.enum(STATISTIK_BEREICHE) }).parse(req.query);
    return DEFS.filter((d) => d.bereich === bereich).map(defOeffentlich);
  });

  app.get('/api/statistik/:id', async (req): Promise<StatistikErgebnis> => {
    need(req, 'kandidat.lesen', 'kunde.lesen');
    const { id } = z.object({ id: z.string().max(40) }).parse(req.params);
    return auswerten(req, req.auth, id);
  });

  app.get('/api/statistik/:id/export', async (req, reply) => {
    need(req, 'kandidat.lesen', 'kunde.lesen');
    const { id } = z.object({ id: z.string().max(40) }).parse(req.params);
    const { format } = z.object({ format: z.enum(EXPORT_FORMATE) }).parse(req.query);
    const a = req.auth;
    const e = await auswerten(req, a, id);
    const test = await withCtx(ctxOf(a), async (tx) => {
      await protokoll(tx, a, 'exportieren', 'statistik', '00000000-0000-0000-0000-000000000000', [id, format]);
      const [t] = await tx.execute(sql`SELECT is_test FROM tenant WHERE id = ${a.tenantId}`).then((r) => r.rows as { is_test: boolean }[]);
      return !!t?.is_test;
    });
    const fuss = `${e.name} · ${e.untertitel} · erstellt ${datumCh(heute())} ${a.visum}${test ? ' · Testdaten' : ''}`;
    const daten = format === 'pdf' ? await tabellePdf(e, fuss, test) : format === 'xlsx' ? tabelleXlsx(e) : tabelleDocx(e, fuss);
    return dateiSenden(reply, daten, MIME[format], `${e.name} ${heute()}.${format}`, 'attachment');
  });

  app.get('/api/mahnungen', async (req): Promise<MahnungZeile[]> => {
    need(req, 'faktura.lesen');
    const f = MahnFilter.parse(req.query);
    return withCtx(ctxOf(req.auth), async (tx) => {
      const such = f.suche
        ? /^\d+$/.test(f.suche)
          ? sql`EXISTS (SELECT 1 FROM jsonb_array_elements(${mahnung.fakturen}) x WHERE x->>'nr' = ${f.suche})`
          : sql`${customer.firma} ILIKE ${`%${f.suche.replace(/[\\%_]/g, (c) => `\\${c}`)}%`}`
        : undefined;
      const rows = await tx
        .select({ m: mahnung, kundenNr: customer.nr, kunde: customer.firma })
        .from(mahnung)
        .innerJoin(customer, eq(customer.id, mahnung.customerId))
        .where(and(f.tage === 'alle' ? undefined : sql`${mahnung.datum} >= current_date - ${Number(f.tage)}::int`, such))
        .orderBy(desc(mahnung.datum), asc(customer.firma))
        .limit(5000);
      return rows.map(({ m, kundenNr, kunde }) => ({
        id: m.id, kundeId: m.customerId, kundenNr, kunde, fakturen: m.fakturen, datum: m.datum, stufe: m.stufe, versandart: m.versandart,
        empfaenger: m.empfaenger, details: m.details, visum: m.erfasstVisum,
      }));
    });
  });
}
