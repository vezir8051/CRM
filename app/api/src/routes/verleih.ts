/* Schritt 5: Regelwerk (Sätze), Verleih (Einsatz, Rapport, Vorschuss), Festvermittlung.
   Sätze kommen nur aus dem Regelwerk; fehlende Sätze bleiben leer. Ein Einsatz schreibt automatisch eine Aktivität. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import {
  EinsaetzeFilter, EinsatzAendern, EinsatzNeu, FestAendern, FestNeu, honorarRechnen, kalkulieren, KALK_SAETZE, RapportFelder, RegelwertAendern,
  RegelwertFelder, VorschussFelder,
  type AktuelleSaetze, type Einsatz, type EinsatzFelder, type EinsatzZeile, type FestFelder, type Festvermittlung, type FestZeile, type KalkSatz, type Rapport, type Regelwert,
  type Vorschuss,
} from '@crm/shared';
import { withCtx, type Tx } from '../db/client';
import { appUser, branch, candidate, contact, customer, einsatz, festvermittlung, kostenstelle, rapport, regelwert, vorlage, vorschuss } from '../db/schema';
import { auditNew, ctxOf, IdParam, need, Problem } from '../http';
import { aktivitaet, dokumentAusVorlage } from './dokumente';
import { audit, nextNr, protokoll, pruefeBerater } from './stammdaten';

type Auth = FastifyRequest['auth'];
const veraltet = () => new Problem(409, 'Datensatz wurde inzwischen geändert', 'Bitte neu laden und die Änderung wiederholen.');
const heute = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich' }).format(new Date());
const name = (n: string | null, v: string | null) => `${n ?? ''} ${v ?? ''}`.trim();

function needEines(req: FastifyRequest, ...rechte: Parameters<typeof need>[1][]) {
  if (!rechte.some((r) => req.auth.rechte.includes(r))) throw new Problem(403, 'Keine Berechtigung', `Dafür fehlt eines der Rechte ${rechte.map((r) => `«${r}»`).join(', ')}.`);
}

/* ---------- Regelwerk ---------- */

const toRegelwert = (r: typeof regelwert.$inferSelect): Regelwert => ({
  id: r.id, schluessel: r.schluessel as Regelwert['schluessel'], gav: r.gav, stufe: r.stufe, alterVon: r.alterVon, alterBis: r.alterBis, wert: r.wert, quelle: r.quelle, gueltigAb: r.gueltigAb,
  gueltigBis: r.gueltigBis ?? '', bemerkung: r.bemerkung, ...audit(r),
});

const VOM_GAV: readonly string[] = ['ferien', 'feiertag', 'dreizehnter'];

/** Gültige Sätze an einem Tag; ein GAV-Eintrag geht dem allgemeinen vor */
export async function saetzeFuer(tx: Tx, gav: string, tag: string, alter: number | null = null): Promise<AktuelleSaetze> {
  const rows = await tx
    .select()
    .from(regelwert)
    .where(and(lte(regelwert.gueltigAb, tag), or(isNull(regelwert.gueltigBis), gte(regelwert.gueltigBis, tag)), gav ? inArray(regelwert.gav, ['', gav]) : eq(regelwert.gav, '')))
    .orderBy(desc(regelwert.gueltigAb));
  const saetze: AktuelleSaetze['saetze'] = {};
  const quellen: AktuelleSaetze['quellen'] = {};
  const loehne = new Map<string, AktuelleSaetze['mindestloehne'][number]>();
  const mitAlter = (r: (typeof rows)[number]) => r.alterVon !== null || r.alterBis !== null;
  const passt = (r: (typeof rows)[number]) => !mitAlter(r) || (alter !== null && alter >= (r.alterVon ?? 0) && alter <= (r.alterBis ?? 999));
  // Reihenfolge: GAV vor allgemein, Altersregel vor Standard, neueste zuerst
  for (const spez of [true, false]) {
    for (const r of rows.filter((x) => (x.gav !== '') === spez && passt(x)).sort((x, y) => Number(mitAlter(y)) - Number(mitAlter(x)))) {
      if (r.wert === null) continue;
      if (r.schluessel === 'mindestlohn') {
        if (spez && !loehne.has(r.stufe)) loehne.set(r.stufe, { stufe: r.stufe, wert: r.wert, quelle: r.quelle });
        continue;
      }
      const k = r.schluessel as KalkSatz;
      if (!(KALK_SAETZE as readonly string[]).includes(k) || k in saetze) continue;
      // Fehlt der Satz im GAV, nicht auf das gesetzliche Minimum ausweichen: es könnte zu tief sein
      if (gav && !spez && VOM_GAV.includes(k)) continue;
      saetze[k] = r.wert;
      quellen[k] = r.quelle ? `${r.quelle}${spez ? ` (GAV ${r.gav})` : ''}` : spez ? `GAV ${r.gav}` : 'Regelwerk';
    }
  }
  return { saetze, quellen, kumuliert: gav !== '', mindestloehne: [...loehne.values()].sort((x, y) => x.stufe.localeCompare(y.stufe, 'de', { numeric: true })) };
}

/* ---------- Einsatz ---------- */

async function einsatzLaden(tx: Tx, id: string): Promise<Einsatz> {
  const [r] = await tx
    .select({ e: einsatz, filiale: branch.name, firma: customer.firma, ort: customer.ort, cn: candidate.nachname, cv: candidate.vorname, berater: appUser.visum })
    .from(einsatz)
    .innerJoin(branch, eq(branch.id, einsatz.branchId))
    .innerJoin(customer, eq(customer.id, einsatz.customerId))
    .innerJoin(candidate, eq(candidate.id, einsatz.candidateId))
    .leftJoin(appUser, eq(appUser.id, einsatz.beraterId))
    .where(eq(einsatz.id, id));
  if (!r) throw new Problem(404, 'Einsatz nicht gefunden', 'Er existiert nicht oder gehört zu einer anderen Filiale.');
  const e = r.e;
  const [s] = await tx.select({ s: sql<number>`coalesce(sum(${rapport.stundenMa}), 0)::float8` }).from(rapport).where(eq(rapport.einsatzId, id));
  return {
    id: e.id, nr: e.nr, branchId: e.branchId, filiale: r.filiale, kundeId: e.customerId, kunde: r.ort ? `${r.firma}, ${r.ort}` : r.firma,
    kandidatId: e.candidateId, kandidat: name(r.cn, r.cv), ab: e.ab, abZeit: e.abZeit, endeVoraussichtlich: e.endeVoraussichtlich ?? '',
    kuendigungAm: e.kuendigungAm ?? '', austrittsgrund: e.austrittsgrund, einsatzAls: e.einsatzAls, uvg: e.uvg, ktg: e.ktg,
    einsatzdauer: e.einsatzdauer as Einsatz['einsatzdauer'], kontaktId: e.contactId, meldenBei: e.meldenBei, kostenstelleId: e.kostenstelleId, plz: e.plz,
    arbeitsort: e.arbeitsort, kanton: e.kanton as Einsatz['kanton'], arbeitszeit: e.arbeitszeit, beschaeftigungsgrad: e.beschaeftigungsgrad, gav: e.gav, lohnklasse: e.lohnklasse,
    kalkulation: { ...e.kalkulation, kumuliert: e.kalkulation.kumuliert ?? false }, spesen: e.spesen, beraterId: e.beraterId, berater: r.berater ?? '', beraterAnteil: e.beraterAnteil,
    signatur: e.signatur as Einsatz['signatur'], stunden: s?.s ?? 0, ...audit(e),
  };
}

async function einsatzZeilen(tx: Tx, wo: SQL | undefined): Promise<EinsatzZeile[]> {
  const rows = await tx
    .select({
      e: einsatz, firma: customer.firma, cn: candidate.nachname, cv: candidate.vorname, bw: candidate.bewilligung, bwBis: candidate.bewilligungBis,
      visum: appUser.visum,
      sMa: sql<number>`(SELECT coalesce(sum(r.stunden_ma), 0)::float8 FROM rapport r WHERE r.einsatz_id = ${einsatz.id})`,
      sKu: sql<number>`(SELECT coalesce(sum(r.stunden_ku), 0)::float8 FROM rapport r WHERE r.einsatz_id = ${einsatz.id})`,
      vertraege: sql<number>`(SELECT count(*)::int FROM dokument d WHERE d.einsatz_id = ${einsatz.id} AND d.typ <> 'Zusatzdokument')`,
    })
    .from(einsatz)
    .innerJoin(customer, eq(customer.id, einsatz.customerId))
    .innerJoin(candidate, eq(candidate.id, einsatz.candidateId))
    .leftJoin(appUser, eq(appUser.id, einsatz.beraterId))
    .where(wo)
    .orderBy(desc(einsatz.ab), desc(einsatz.nr))
    .limit(2000);
  return rows.map(({ e, ...r }) => {
    const k = kalkulieren(e.kalkulation);
    return {
      id: e.id, nr: e.nr, von: e.ab, bis: e.kuendigungAm ?? e.endeVoraussichtlich ?? '', kundeId: e.customerId, firma: r.firma, kandidatId: e.candidateId,
      name: name(r.cn, r.cv), einsatzAls: e.einsatzAls, gav: e.gav, lohn: e.kalkulation.basislohn, tarif: k.tarif, marge: k.marge, faktor: k.faktor,
      stundenMa: r.sMa, stundenKu: r.sKu, bewilligung: r.bw, bewilligungBis: r.bwBis ?? '', visum: r.visum ?? e.erfasstVisum, signatur: e.signatur,
      vertraege: r.vertraege,
    };
  });
}

/** Kontakt und Kostenstelle müssen zum Einsatzbetrieb gehören; Filiale muss erlaubt sein (RLS) */
async function bezuegePruefen(tx: Tx, kundeId: string, f: { kontaktId?: string | null; kostenstelleId?: string | null; branchId?: string }) {
  if (f.kontaktId) {
    const [k] = await tx.select({ c: contact.customerId }).from(contact).where(eq(contact.id, f.kontaktId));
    if (k?.c !== kundeId) throw new Problem(400, 'Ungültige Eingabe', 'Die zuständige Person gehört nicht zum Einsatzbetrieb.');
  }
  if (f.kostenstelleId) {
    const [k] = await tx.select({ c: kostenstelle.customerId }).from(kostenstelle).where(eq(kostenstelle.id, f.kostenstelleId));
    if (k?.c !== kundeId) throw new Problem(400, 'Ungültige Eingabe', 'Die Kostenstelle gehört nicht zum Einsatzbetrieb.');
  }
  if (f.branchId) {
    const [b] = await tx.select({ id: branch.id }).from(branch).where(eq(branch.id, f.branchId));
    if (!b) throw new Problem(400, 'Ungültige Eingabe', 'Diese Filiale ist für Sie nicht freigegeben.');
  }
}

const einsatzSpalten = (f: Partial<EinsatzFelder>): Partial<typeof einsatz.$inferInsert> => {
  const { kandidatId: _c, kundeId: _k, kontaktId, endeVoraussichtlich, kuendigungAm, ...rest } = f;
  return {
    ...rest,
    ...(kontaktId !== undefined ? { contactId: kontaktId } : {}),
    ...(endeVoraussichtlich !== undefined ? { endeVoraussichtlich: endeVoraussichtlich || null } : {}),
    ...(kuendigungAm !== undefined ? { kuendigungAm: kuendigungAm || null } : {}),
  };
};

/** Dokumente zum Einsatz bzw. zur Festvermittlung aus Vorlagen; fehlende Vorlage = Hinweis */
async function vertragsDokumente(tx: Tx, a: Auth, fuer: 'einsatz' | 'festvermittlung', id: string, typen: string[]) {
  const hinweise: string[] = [];
  let n = 0;
  for (const typ of typen) {
    const [v] = await tx.select().from(vorlage).where(and(eq(vorlage.fuer, fuer), eq(vorlage.typ, typ))).orderBy(asc(vorlage.isTest), desc(vorlage.erfasstAm)).limit(1);
    if (!v) {
      hinweise.push(`Keine Vorlage «${typ}» vorhanden. Bitte unter Korrespondenz → Vorlagen erfassen.`);
      continue;
    }
    await dokumentAusVorlage(tx, a, v, id);
    n++;
  }
  return { dokumente: n, hinweise };
}

/* ---------- Festvermittlung ---------- */

async function festLaden(tx: Tx, id: string): Promise<Festvermittlung> {
  const [r] = await tx
    .select({ f: festvermittlung, firma: customer.firma, ort: customer.ort, cn: candidate.nachname, cv: candidate.vorname, berater: appUser.visum })
    .from(festvermittlung)
    .innerJoin(customer, eq(customer.id, festvermittlung.customerId))
    .innerJoin(candidate, eq(candidate.id, festvermittlung.candidateId))
    .leftJoin(appUser, eq(appUser.id, festvermittlung.beraterId))
    .where(eq(festvermittlung.id, id));
  if (!r) throw new Problem(404, 'Festvermittlung nicht gefunden', 'Sie existiert nicht oder gehört zu einer anderen Filiale.');
  const f = r.f;
  return {
    id: f.id, nr: f.nr, branchId: f.branchId, datum: f.datum, art: f.art as Festvermittlung['art'], kundeId: f.customerId, kunde: r.ort ? `${r.firma}, ${r.ort}` : r.firma,
    firma: f.firma, adresse: f.adresse, fakturaadresse: f.fakturaadresse, kandidatId: f.candidateId, kandidat: name(r.cn, r.cv), kontaktId: f.contactId,
    stellenantritt: f.stellenantritt ?? '', stellenantrittAls: f.stellenantrittAls, verrechnungPer: f.verrechnungPer ?? '', honorar: f.honorar,
    zusatzkosten: f.zusatzkosten, garantie: f.garantie, beraterId: f.beraterId, berater: r.berater ?? '', beraterAnteil: f.beraterAnteil, retour: f.retour,
    total: honorarRechnen(f.honorar, f.zusatzkosten).total, ...audit(f),
  };
}

async function festZeilen(tx: Tx, wo: SQL | undefined): Promise<FestZeile[]> {
  const rows = await tx
    .select({ f: festvermittlung, firma: customer.firma, cn: candidate.nachname, cv: candidate.vorname, berater: appUser.visum })
    .from(festvermittlung)
    .innerJoin(customer, eq(customer.id, festvermittlung.customerId))
    .innerJoin(candidate, eq(candidate.id, festvermittlung.candidateId))
    .leftJoin(appUser, eq(appUser.id, festvermittlung.beraterId))
    .where(wo)
    .orderBy(desc(festvermittlung.datum), desc(festvermittlung.nr))
    .limit(2000);
  return rows.map(({ f, ...r }) => ({
    id: f.id, nr: f.nr, datum: f.datum, bezeichnung: f.stellenantrittAls, kundeId: f.customerId, kunde: r.firma, kandidatId: f.candidateId,
    kandidat: name(r.cn, r.cv), berater: r.berater ?? f.erfasstVisum, retour: f.retour, total: honorarRechnen(f.honorar, f.zusatzkosten).total,
  }));
}

const festSpalten = (f: Partial<FestFelder>): Partial<typeof festvermittlung.$inferInsert> => {
  const { kandidatId: _c, kundeId: _k, kontaktId, stellenantritt, verrechnungPer, ...rest } = f;
  return {
    ...rest,
    ...(kontaktId !== undefined ? { contactId: kontaktId } : {}),
    ...(stellenantritt !== undefined ? { stellenantritt: stellenantritt || null } : {}),
    ...(verrechnungPer !== undefined ? { verrechnungPer: verrechnungPer || null } : {}),
  };
};

/* ---------- Vorschuss ---------- */

async function vorschussZeilen(tx: Tx, wo: SQL | undefined): Promise<Vorschuss[]> {
  const rows = await tx
    .select({ v: vorschuss, cn: candidate.nachname, cv: candidate.vorname })
    .from(vorschuss)
    .innerJoin(candidate, eq(candidate.id, vorschuss.candidateId))
    .where(wo)
    .orderBy(desc(vorschuss.datum), desc(vorschuss.nr))
    .limit(2000);
  return rows.map(({ v, cn, cv }) => ({
    id: v.id, nr: v.nr, kandidatId: v.candidateId, kandidat: name(cn, cv), einsatzId: v.einsatzId, datum: v.datum, guthaben: v.guthaben, auszahlung: v.auszahlung,
    art: v.art as Vorschuss['art'], spesen: v.spesen, bank: v.bank, bemerkung: v.bemerkung, ...audit(v),
  }));
}

export async function verleihRoutes(app: FastifyInstance) {
  /** Filialen, auf die der Benutzer Zugriff hat (Vertrag auf Filiale) */
  app.get('/api/filialen', async (req) =>
    withCtx(ctxOf(req.auth), (tx) => tx.select({ id: branch.id, name: branch.name }).from(branch).orderBy(branch.name)),
  );

  /* ---------- Regelwerk ---------- */

  app.get('/api/regelwerte', async (req): Promise<Regelwert[]> =>
    withCtx(ctxOf(req.auth), async (tx) => (await tx.select().from(regelwert).orderBy(asc(regelwert.gav), asc(regelwert.schluessel), desc(regelwert.gueltigAb))).map(toRegelwert)),
  );

  app.get('/api/regelwerte/aktuell', async (req) => {
    const q = z.object({ gav: z.string().trim().max(120).default(''), tag: z.iso.date().optional(), alter: z.coerce.number().int().min(0).max(120).optional() }).parse(req.query);
    return withCtx(ctxOf(req.auth), (tx) => saetzeFuer(tx, q.gav, q.tag ?? heute(), q.alter ?? null));
  });

  app.get('/api/gavs', async (req): Promise<string[]> =>
    withCtx(ctxOf(req.auth), async (tx) => {
      const r = await tx.selectDistinct({ gav: regelwert.gav }).from(regelwert).where(sql`${regelwert.gav} <> ''`);
      // GAV Personalverleih zuerst: er gilt, wenn kein Branchen-GAV gilt
      return r.map((x) => x.gav).sort((x, y) => Number(y === 'GAV Personalverleih') - Number(x === 'GAV Personalverleih') || x.localeCompare(y, 'de'));
    }),
  );

  app.post('/api/regelwerte', async (req): Promise<Regelwert> => {
    needEines(req, 'einstellungen.verwalten', 'lohn.schreiben');
    const f = RegelwertFelder.parse(req.body);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [r] = await tx.insert(regelwert).values({ ...f, gueltigBis: f.gueltigBis || null, tenantId: a.tenantId, ...auditNew(a) }).returning();
      await protokoll(tx, a, 'erfassen', 'regelwert', r!.id);
      return toRegelwert(r!);
    });
  });

  app.patch('/api/regelwert/:id', async (req): Promise<Regelwert> => {
    needEines(req, 'einstellungen.verwalten', 'lohn.schreiben');
    const { id } = IdParam.parse(req.params);
    const { stand, felder } = RegelwertAendern.parse(req.body);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [alt] = await tx.select({ m: regelwert.mutiertAm }).from(regelwert).where(eq(regelwert.id, id)).for('update');
      if (!alt) throw new Problem(404, 'Regelwert nicht gefunden');
      if (alt.m.toISOString() !== new Date(stand).toISOString()) throw veraltet();
      const { gueltigBis, ...rest } = felder;
      const [r] = await tx
        .update(regelwert)
        .set({ ...rest, ...(gueltigBis !== undefined ? { gueltigBis: gueltigBis || null } : {}), mutiertAm: new Date(), mutiertVisum: a.visum })
        .where(eq(regelwert.id, id))
        .returning();
      await protokoll(tx, a, 'aendern', 'regelwert', id, Object.keys(felder));
      return toRegelwert(r!);
    });
  });

  app.delete('/api/regelwert/:id', async (req) => {
    needEines(req, 'einstellungen.verwalten', 'lohn.schreiben');
    const { id } = IdParam.parse(req.params);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const r = await tx.delete(regelwert).where(eq(regelwert.id, id)).returning({ id: regelwert.id });
      if (!r.length) throw new Problem(404, 'Regelwert nicht gefunden');
      await protokoll(tx, a, 'loeschen', 'regelwert', id);
      return { ok: true };
    });
  });

  /* ---------- Einsatz ---------- */

  app.get('/api/einsaetze', async (req): Promise<EinsatzZeile[]> => {
    need(req, 'kandidat.lesen');
    need(req, 'kunde.lesen');
    const f = EinsaetzeFilter.parse(req.query);
    return withCtx(ctxOf(req.auth), (tx) =>
      einsatzZeilen(
        tx,
        and(
          f.kandidat ? eq(einsatz.candidateId, f.kandidat) : undefined,
          f.kunde ? eq(einsatz.customerId, f.kunde) : undefined,
          f.laufend === '1'
            ? sql`${einsatz.ab} <= ${heute()}::date AND coalesce(${einsatz.kuendigungAm}, ${einsatz.endeVoraussichtlich}, 'infinity'::date) >= ${heute()}::date`
            : undefined,
        ),
      ),
    );
  });

  app.get('/api/einsatz/:id', async (req): Promise<Einsatz> => {
    need(req, 'kandidat.lesen');
    need(req, 'kunde.lesen');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), async (tx) => {
      const e = await einsatzLaden(tx, id);
      await protokoll(tx, req.auth, 'lesen', 'einsatz', id);
      return e;
    });
  });

  app.post('/api/einsaetze', async (req) => {
    need(req, 'kandidat.schreiben');
    need(req, 'kunde.schreiben');
    const { dokumente, ...f } = EinsatzNeu.parse(req.body);
    const a = req.auth;
    await pruefeBerater(a, f.beraterId);
    return withCtx(ctxOf(a), async (tx) => {
      const [c] = await tx.select({ id: candidate.id, test: candidate.isTest }).from(candidate).where(eq(candidate.id, f.kandidatId));
      const [k] = await tx.select({ id: customer.id, test: customer.isTest }).from(customer).where(eq(customer.id, f.kundeId));
      if (!c) throw new Problem(404, 'MitarbeiterIn nicht gefunden');
      if (!k) throw new Problem(404, 'Einsatzbetrieb nicht gefunden');
      await bezuegePruefen(tx, f.kundeId, f);
      const nr = await nextNr(tx, a.tenantId, 'einsatz');
      const werte: typeof einsatz.$inferInsert = {
        ...einsatzSpalten(f), ab: f.ab, einsatzAls: f.einsatzAls, kalkulation: f.kalkulation, branchId: f.branchId, tenantId: a.tenantId, customerId: f.kundeId, candidateId: f.kandidatId, nr,
        isTest: c.test || k.test, ...auditNew(a),
      };
      const [r] = await tx
        .insert(einsatz)
        .values(werte)
        .returning({ id: einsatz.id });
      const id = r!.id;
      await aktivitaet(tx, a, { branchId: f.branchId, candidateId: f.kandidatId, customerId: f.kundeId, contactId: f.kontaktId }, 'Einsatz',
        `Einsatz ${nr} als ${f.einsatzAls} ab ${f.ab.split('-').reverse().join('.')}`);
      await protokoll(tx, a, 'erfassen', 'einsatz', id);
      const d = await vertragsDokumente(tx, a, 'einsatz', id, dokumente);
      return { einsatz: await einsatzLaden(tx, id), ...d };
    });
  });

  app.patch('/api/einsatz/:id', async (req): Promise<Einsatz> => {
    need(req, 'kandidat.schreiben');
    need(req, 'kunde.schreiben');
    const { id } = IdParam.parse(req.params);
    const { stand, felder } = EinsatzAendern.parse(req.body);
    const a = req.auth;
    await pruefeBerater(a, felder.beraterId);
    return withCtx(ctxOf(a), async (tx) => {
      const [alt] = await tx.select({ m: einsatz.mutiertAm, k: einsatz.customerId }).from(einsatz).where(eq(einsatz.id, id)).for('update');
      if (!alt) throw new Problem(404, 'Einsatz nicht gefunden');
      if (alt.m.toISOString() !== new Date(stand).toISOString()) throw veraltet();
      await bezuegePruefen(tx, alt.k, felder);
      await tx.update(einsatz).set({ ...einsatzSpalten(felder), mutiertAm: new Date(), mutiertVisum: a.visum }).where(eq(einsatz.id, id));
      await protokoll(tx, a, 'aendern', 'einsatz', id, Object.keys(felder));
      return einsatzLaden(tx, id);
    });
  });

  app.delete('/api/einsatz/:id', async (req) => {
    need(req, 'kandidat.schreiben');
    need(req, 'kunde.schreiben');
    const { id } = IdParam.parse(req.params);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(rapport).where(eq(rapport.einsatzId, id));
      if (n && n.n > 0) throw new Problem(409, 'Einsatz hat Rapporte', 'Ein Einsatz mit erfassten Stunden kann nicht gelöscht werden. Bitte zuerst die Rapporte löschen.');
      const r = await tx.delete(einsatz).where(eq(einsatz.id, id)).returning({ id: einsatz.id });
      if (!r.length) throw new Problem(404, 'Einsatz nicht gefunden');
      await protokoll(tx, a, 'loeschen', 'einsatz', id);
      return { ok: true };
    });
  });

  /** Dokumente zu einem bestehenden Einsatz neu erstellen (Drucken) */
  app.post('/api/einsatz/:id/vertraege', async (req) => {
    need(req, 'kandidat.schreiben');
    const { id } = IdParam.parse(req.params);
    const { dokumente } = EinsatzNeu.pick({ dokumente: true }).parse(req.body);
    return withCtx(ctxOf(req.auth), async (tx) => {
      await einsatzLaden(tx, id);
      return vertragsDokumente(tx, req.auth, 'einsatz', id, dokumente);
    });
  });

  /* ---------- Rapporte ---------- */

  app.get('/api/einsatz/:id/rapporte', async (req): Promise<Rapport[]> => {
    need(req, 'kandidat.lesen');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), async (tx) => {
      const rows = await tx.select().from(rapport).where(eq(rapport.einsatzId, id)).orderBy(desc(rapport.datum));
      return rows.map((r) => ({ id: r.id, datum: r.datum, kommission: r.kommission, stundenMa: r.stundenMa, stundenKu: r.stundenKu, freigegeben: !!r.freigabeId, ...audit(r) }));
    });
  });

  app.post('/api/einsatz/:id/rapporte', async (req) => {
    need(req, 'kandidat.schreiben');
    const { id } = IdParam.parse(req.params);
    const f = RapportFelder.parse(req.body);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [e] = await tx.select({ ab: einsatz.ab }).from(einsatz).where(eq(einsatz.id, id));
      if (!e) throw new Problem(404, 'Einsatz nicht gefunden');
      const [r] = await tx
        .insert(rapport)
        .values({ tenantId: a.tenantId, einsatzId: id, datum: f.datum, kommission: f.kommission, stundenMa: f.stundenMa, stundenKu: f.stundenKu ?? f.stundenMa, ...auditNew(a) })
        .returning({ id: rapport.id });
      await protokoll(tx, a, 'erfassen', 'rapport', r!.id);
      return r;
    });
  });

  app.delete('/api/rapport/:id', async (req) => {
    need(req, 'kandidat.schreiben');
    const { id } = IdParam.parse(req.params);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [vorher] = await tx.select({ freigabeId: rapport.freigabeId }).from(rapport).where(eq(rapport.id, id));
      if (!vorher) throw new Problem(404, 'Rapport nicht gefunden');
      if (vorher.freigabeId) throw new Problem(409, 'Rapport ist freigegeben', 'Freigegebene Rapporte sind an Lohn und Faktura übergeben und können nicht gelöscht werden.');
      await tx.delete(rapport).where(eq(rapport.id, id));
      await protokoll(tx, a, 'loeschen', 'rapport', id);
      return { ok: true };
    });
  });

  /* ---------- Vorschuss (nur Backoffice) ---------- */

  app.get('/api/vorschuesse', async (req): Promise<Vorschuss[]> => {
    need(req, 'lohn.lesen');
    const q = z.object({ kandidat: z.uuid().optional() }).parse(req.query);
    return withCtx(ctxOf(req.auth), (tx) => vorschussZeilen(tx, q.kandidat ? eq(vorschuss.candidateId, q.kandidat) : undefined));
  });

  app.post('/api/vorschuesse', async (req): Promise<Vorschuss> => {
    need(req, 'lohn.schreiben');
    const f = VorschussFelder.parse(req.body);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [c] = await tx.select({ b: candidate.branchId }).from(candidate).where(eq(candidate.id, f.kandidatId));
      if (!c) throw new Problem(404, 'Kandidat nicht gefunden');
      if (f.einsatzId) {
        const [e] = await tx.select({ c: einsatz.candidateId }).from(einsatz).where(eq(einsatz.id, f.einsatzId));
        if (e?.c !== f.kandidatId) throw new Problem(400, 'Ungültige Eingabe', 'Der Einsatz gehört nicht zu diesem Kandidaten.');
      }
      const nr = await nextNr(tx, a.tenantId, 'vorschuss');
      const { kandidatId, ...rest } = f;
      const [r] = await tx.insert(vorschuss).values({ ...rest, tenantId: a.tenantId, branchId: c.b, candidateId: kandidatId, nr, ...auditNew(a) }).returning({ id: vorschuss.id });
      await protokoll(tx, a, 'erfassen', 'vorschuss', r!.id);
      return (await vorschussZeilen(tx, eq(vorschuss.id, r!.id)))[0]!;
    });
  });

  app.delete('/api/vorschuss/:id', async (req) => {
    need(req, 'lohn.schreiben');
    const { id } = IdParam.parse(req.params);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const r = await tx.delete(vorschuss).where(eq(vorschuss.id, id)).returning({ id: vorschuss.id });
      if (!r.length) throw new Problem(404, 'Vorschuss nicht gefunden');
      await protokoll(tx, a, 'loeschen', 'vorschuss', id);
      return { ok: true };
    });
  });

  /* ---------- Festvermittlung ---------- */

  app.get('/api/festvermittlungen', async (req): Promise<FestZeile[]> => {
    need(req, 'kandidat.lesen');
    need(req, 'kunde.lesen');
    const q = z.object({ kandidat: z.uuid().optional(), kunde: z.uuid().optional() }).parse(req.query);
    return withCtx(ctxOf(req.auth), (tx) =>
      festZeilen(tx, and(q.kandidat ? eq(festvermittlung.candidateId, q.kandidat) : undefined, q.kunde ? eq(festvermittlung.customerId, q.kunde) : undefined)),
    );
  });

  app.get('/api/festvermittlung/:id', async (req): Promise<Festvermittlung> => {
    need(req, 'kandidat.lesen');
    need(req, 'kunde.lesen');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), async (tx) => {
      const f = await festLaden(tx, id);
      await protokoll(tx, req.auth, 'lesen', 'festvermittlung', id);
      return f;
    });
  });

  app.post('/api/festvermittlungen', async (req) => {
    need(req, 'kandidat.schreiben');
    need(req, 'kunde.schreiben');
    const { dokumente, ...f } = FestNeu.parse(req.body);
    const a = req.auth;
    await pruefeBerater(a, f.beraterId);
    return withCtx(ctxOf(a), async (tx) => {
      const [c] = await tx.select({ test: candidate.isTest }).from(candidate).where(eq(candidate.id, f.kandidatId));
      const [k] = await tx.select({ test: customer.isTest }).from(customer).where(eq(customer.id, f.kundeId));
      if (!c) throw new Problem(404, 'Kandidat nicht gefunden');
      if (!k) throw new Problem(404, 'Kunde nicht gefunden');
      await bezuegePruefen(tx, f.kundeId, f);
      const nr = await nextNr(tx, a.tenantId, 'festvermittlung');
      const [r] = await tx
        .insert(festvermittlung)
        .values({ ...festSpalten(f), datum: f.datum, art: f.art, stellenantrittAls: f.stellenantrittAls, branchId: f.branchId, tenantId: a.tenantId, customerId: f.kundeId, candidateId: f.kandidatId, nr, isTest: c.test || k.test, ...auditNew(a) })
        .returning({ id: festvermittlung.id });
      const id = r!.id;
      await aktivitaet(tx, a, { branchId: f.branchId, candidateId: f.kandidatId, customerId: f.kundeId, contactId: f.kontaktId }, 'Sonstiges',
        `Festvermittlung ${nr}: ${f.stellenantrittAls}`);
      await protokoll(tx, a, 'erfassen', 'festvermittlung', id);
      const d = await vertragsDokumente(tx, a, 'festvermittlung', id, dokumente);
      return { festvermittlung: await festLaden(tx, id), ...d };
    });
  });

  app.patch('/api/festvermittlung/:id', async (req): Promise<Festvermittlung> => {
    need(req, 'kandidat.schreiben');
    need(req, 'kunde.schreiben');
    const { id } = IdParam.parse(req.params);
    const { stand, felder } = FestAendern.parse(req.body);
    const a = req.auth;
    await pruefeBerater(a, felder.beraterId);
    return withCtx(ctxOf(a), async (tx) => {
      const [alt] = await tx.select({ m: festvermittlung.mutiertAm, k: festvermittlung.customerId }).from(festvermittlung).where(eq(festvermittlung.id, id)).for('update');
      if (!alt) throw new Problem(404, 'Festvermittlung nicht gefunden');
      if (alt.m.toISOString() !== new Date(stand).toISOString()) throw veraltet();
      await bezuegePruefen(tx, alt.k, felder);
      await tx.update(festvermittlung).set({ ...festSpalten(felder), mutiertAm: new Date(), mutiertVisum: a.visum }).where(eq(festvermittlung.id, id));
      await protokoll(tx, a, 'aendern', 'festvermittlung', id, Object.keys(felder));
      return festLaden(tx, id);
    });
  });

  app.delete('/api/festvermittlung/:id', async (req) => {
    need(req, 'kandidat.schreiben');
    need(req, 'kunde.schreiben');
    const { id } = IdParam.parse(req.params);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const r = await tx.delete(festvermittlung).where(eq(festvermittlung.id, id)).returning({ id: festvermittlung.id });
      if (!r.length) throw new Problem(404, 'Festvermittlung nicht gefunden');
      await protokoll(tx, a, 'loeschen', 'festvermittlung', id);
      return { ok: true };
    });
  });
}
