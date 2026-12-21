/* Teil 2b: Unteransichten als Teile, Kontakte (Detail), Kostenstellen, Lohndaten. Jeder Zugriff wird protokolliert. */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  KontaktAendern, KontaktFelder, KostenstelleFelder, LOHN_TEILE, LohndatenFelder, teilAendern, teilSchema, teilweise,
  type Beruf, type Kontakt, type Kostenstelle, type Lohndaten, type Teil,
} from '@crm/shared';
import { withCtx, type Tx } from '../db/client';
import { branch, candidate, candidateBeruf, candidateTeil, contact, customer, customerTeil, kostenstelle, lohndaten } from '../db/schema';
import { auditNew, ctxOf, IdParam, need, Problem, veraltet } from '../http';
import { audit, datumNull, nextNr, protokoll } from './stammdaten';
import { bankEntschluesseln, bankVerschluesseln } from '../krypto';

const TeilParam = z.object({ art: z.enum(['kandidat', 'kunde']), id: z.uuid(), teil: z.string().max(40) });
const gleicherStand = (a: Date, stand: string) => a.toISOString() === new Date(stand).toISOString();

function rechtePruefen(req: FastifyRequest, art: 'kandidat' | 'kunde', teil: string, schreiben: boolean) {
  need(req, `${art}.${schreiben ? 'schreiben' : 'lesen'}`);
  if (art === 'kandidat' && LOHN_TEILE.includes(teil)) need(req, schreiben ? 'lohn.schreiben' : 'lohn.lesen');
}

const BERUF_SPALTEN = { id: candidateBeruf.id, beruf: candidateBeruf.beruf, erlernt: candidateBeruf.erlernt, faehigkeitsausweis: candidateBeruf.faehigkeitsausweis, erwuenscht: candidateBeruf.erwuenscht, bemerkung: candidateBeruf.bemerkung };

export async function teileRoutes(app: FastifyInstance) {
  /* ---------- Teile (Formular-Blöcke) ---------- */

  /** Datensatz muss sichtbar sein (RLS filtert nach Filiale) */
  const pruefeDatensatz = async (tx: Tx, art: 'kandidat' | 'kunde', id: string) => {
    const t = art === 'kandidat' ? candidate : customer;
    const [r] = await tx.select({ id: t.id }).from(t).where(eq(t.id, id));
    if (!r) throw new Problem(404, `${art === 'kandidat' ? 'Kandidat' : 'Kunde'} nicht gefunden`, 'Er existiert nicht oder gehört zu einer anderen Filiale.');
  };

  const ladeTeil = async (tx: Tx, art: 'kandidat' | 'kunde', id: string, teil: string): Promise<Teil> => {
    const s = teilSchema(art, teil)!;
    const [r] =
      art === 'kandidat'
        ? await tx.select().from(candidateTeil).where(and(eq(candidateTeil.candidateId, id), eq(candidateTeil.teil, teil)))
        : await tx.select().from(customerTeil).where(and(eq(customerTeil.customerId, id), eq(customerTeil.teil, teil)));
    // Gespeicherte Daten mit Standardwerten ergänzen (neue Felder); Unbekanntes fällt weg
    const roh = art === 'kandidat' && teil === 'lohnparameter' ? bankEntschluesseln(r?.daten ?? {}) : (r?.daten ?? {});
    const ergebnis = defaults(s);
    for (const k of Object.keys(s.shape)) if (k in roh) ergebnis[k] = roh[k];
    if ('agbVisum' in roh) ergebnis.agbVisum = roh.agbVisum;
    if (art === 'kandidat' && teil === 'qualifikationen') {
      ergebnis.berufe = await tx.select(BERUF_SPALTEN).from(candidateBeruf).where(eq(candidateBeruf.candidateId, id)).orderBy(asc(candidateBeruf.erfasstAm), asc(candidateBeruf.beruf));
    }
    return { daten: ergebnis, audit: r ? audit(r) : null };
  };

  app.get('/api/:art/:id/teil/:teil', async (req): Promise<Teil> => {
    const { art, id, teil } = TeilParam.parse(req.params);
    if (!teilSchema(art, teil)) throw new Problem(404, 'Unbekannte Ansicht');
    rechtePruefen(req, art, teil, false);
    return withCtx(ctxOf(req.auth), async (tx) => {
      await pruefeDatensatz(tx, art, id);
      const t = await ladeTeil(tx, art, id, teil);
      await protokoll(tx, req.auth, 'lesen', `${art === 'kandidat' ? 'candidate' : 'customer'}.${teil}`, id);
      return t;
    });
  });

  app.patch('/api/:art/:id/teil/:teil', async (req): Promise<Teil> => {
    const { art, id, teil } = TeilParam.parse(req.params);
    const s = teilSchema(art, teil);
    if (!s) throw new Problem(404, 'Unbekannte Ansicht');
    rechtePruefen(req, art, teil, true);
    const { stand, felder } = teilAendern(s).parse(req.body);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      await pruefeDatensatz(tx, art, id);
      const tabelle = art === 'kandidat' ? candidateTeil : customerTeil;
      const fk = art === 'kandidat' ? candidateTeil.candidateId : customerTeil.customerId;
      const [alt] = await tx.select().from(tabelle).where(and(eq(fk, id), eq(tabelle.teil, teil))).for('update');
      // Stand: null = noch nie gespeichert
      if (alt ? !stand || !gleicherStand(alt.mutiertAm, stand) : stand !== null) throw veraltet();

      const { berufe, ...rest } = felder as Record<string, unknown> & { berufe?: Beruf[] };
      let daten: Record<string, unknown> = { ...(alt?.daten ?? defaults(s)), ...rest };
      if (art === 'kandidat' && teil === 'lohnparameter' && 'bank' in rest) daten = bankVerschluesseln(daten);
      delete daten.berufe;
      // AGB erhalten: Visum gehört zum Datum
      if (art === 'kunde' && teil === 'sonstiges' && 'agbDatum' in rest && rest.agbDatum !== alt?.daten.agbDatum) daten.agbVisum = rest.agbDatum ? a.visum : '';

      if (alt) await tx.update(tabelle).set({ daten, mutiertAm: new Date(), mutiertVisum: a.visum }).where(and(eq(fk, id), eq(tabelle.teil, teil)));
      else if (art === 'kandidat') await tx.insert(candidateTeil).values({ tenantId: a.tenantId, candidateId: id, teil, daten, ...auditNew(a) });
      else await tx.insert(customerTeil).values({ tenantId: a.tenantId, customerId: id, teil, daten, ...auditNew(a) });

      if (berufe) await berufeSpeichern(tx, a, id, berufe);
      await protokoll(tx, a, 'aendern', `${art === 'kandidat' ? 'candidate' : 'customer'}.${teil}`, id, Object.keys(felder));
      return ladeTeil(tx, art, id, teil);
    });
  });

  /** Berufe ersetzen: bestehende behalten ihre id und Erfassung, neue werden erfasst, fehlende gelöscht */
  async function berufeSpeichern(tx: Tx, a: FastifyRequest['auth'], kandidatId: string, berufe: Beruf[]) {
    const bisher = await tx.select({ id: candidateBeruf.id }).from(candidateBeruf).where(eq(candidateBeruf.candidateId, kandidatId));
    const ids = new Set(bisher.map((b) => b.id));
    const behalten = new Set<string>();
    for (const b of berufe) {
      const werte = { beruf: b.beruf, erlernt: b.erlernt, faehigkeitsausweis: b.faehigkeitsausweis, erwuenscht: b.erwuenscht, bemerkung: b.bemerkung };
      if (b.id && ids.has(b.id)) {
        behalten.add(b.id);
        await tx.update(candidateBeruf).set({ ...werte, mutiertAm: new Date(), mutiertVisum: a.visum }).where(eq(candidateBeruf.id, b.id));
      } else await tx.insert(candidateBeruf).values({ ...werte, tenantId: a.tenantId, candidateId: kandidatId, ...auditNew(a) });
    }
    for (const id of ids) if (!behalten.has(id)) await tx.delete(candidateBeruf).where(eq(candidateBeruf.id, id));
  }

  /* ---------- Kontakte (Detail) ---------- */

  type ContactRow = typeof contact.$inferSelect;
  const toKontakt = (r: ContactRow): Kontakt => ({
    id: r.id, nr: r.nr, kundeId: r.customerId, zustaendigkeit: r.zustaendigkeit, anrede: r.anrede as Kontakt['anrede'], titel: r.titel, nachname: r.nachname,
    vorname: r.vorname, geburtstag: r.geburtstag ?? '', funktion: r.funktion, abteilung: r.abteilung, adressatFuer: r.adressatFuer as Kontakt['adressatFuer'],
    mailing: r.mailing, bulletin: r.bulletin, newsletter: r.newsletter, telefon: r.telefon, fax: r.fax, handy: r.handy, email: r.email, linkedin: r.linkedin,
    gesuchteBerufe: r.gesuchteBerufe, bemerkungen: r.bemerkungen, ...audit(r),
  });
  const ladeKontakt = async (tx: Tx, id: string) => {
    // Kontakt ist sichtbar, wenn sein Kunde sichtbar ist
    const [r] = await tx.select({ c: contact }).from(contact).innerJoin(customer, eq(customer.id, contact.customerId)).where(eq(contact.id, id));
    if (!r) throw new Problem(404, 'Kontakt nicht gefunden');
    return toKontakt(r.c);
  };

  app.get('/api/kontakt/:id', async (req): Promise<Kontakt> => {
    need(req, 'kunde.lesen');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), async (tx) => {
      const k = await ladeKontakt(tx, id);
      await protokoll(tx, req.auth, 'lesen', 'contact', id);
      return k;
    });
  });

  app.post('/api/kunde/:id/kontakte', async (req): Promise<Kontakt> => {
    need(req, 'kunde.schreiben');
    const { id } = IdParam.parse(req.params);
    const input = KontaktFelder.parse(req.body);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      await pruefeDatensatz(tx, 'kunde', id);
      const nr = await nextNr(tx, a.tenantId, 'kontakt');
      const [r] = await tx
        .insert(contact)
        .values({ ...datumNull(input, ['geburtstag']), tenantId: a.tenantId, customerId: id, nr, ...auditNew(a) } as typeof contact.$inferInsert)
        .returning({ id: contact.id });
      await protokoll(tx, a, 'erfassen', 'contact', r!.id);
      return ladeKontakt(tx, r!.id);
    });
  });

  app.patch('/api/kontakt/:id', async (req): Promise<Kontakt> => {
    need(req, 'kunde.schreiben');
    const { id } = IdParam.parse(req.params);
    const { stand, felder } = KontaktAendern.parse(req.body);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      await tx.select({ id: contact.id }).from(contact).where(eq(contact.id, id)).for('update');
      const alt = await ladeKontakt(tx, id);
      if (!gleicherStand(new Date(alt.mutiertAm), stand)) throw veraltet();
      await tx
        .update(contact)
        .set({ ...datumNull(felder, ['geburtstag']), mutiertAm: new Date(), mutiertVisum: a.visum } as Partial<typeof contact.$inferInsert>)
        .where(eq(contact.id, id));
      await protokoll(tx, a, 'aendern', 'contact', id, Object.keys(felder));
      return ladeKontakt(tx, id);
    });
  });

  /* ---------- Kostenstellen ---------- */

  const toKostenstelle = (r: typeof kostenstelle.$inferSelect): Kostenstelle => ({ id: r.id, bezeichnung: r.bezeichnung, adresse: r.adresse, ...audit(r) });

  app.get('/api/kunde/:id/kostenstellen', async (req): Promise<Kostenstelle[]> => {
    need(req, 'kunde.lesen');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), async (tx) => {
      await pruefeDatensatz(tx, 'kunde', id);
      const rows = await tx.select().from(kostenstelle).where(eq(kostenstelle.customerId, id)).orderBy(asc(kostenstelle.bezeichnung));
      return rows.map(toKostenstelle);
    });
  });

  app.post('/api/kunde/:id/kostenstellen', async (req): Promise<Kostenstelle> => {
    need(req, 'kunde.schreiben');
    const { id } = IdParam.parse(req.params);
    const input = KostenstelleFelder.parse(req.body);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      await pruefeDatensatz(tx, 'kunde', id);
      const [r] = await tx.insert(kostenstelle).values({ ...input, tenantId: a.tenantId, customerId: id, ...auditNew(a) }).returning();
      await protokoll(tx, a, 'erfassen', 'kostenstelle', r!.id);
      return toKostenstelle(r!);
    });
  });

  /** Ändern: nur gesendete Felder (ohne Standardwerte) plus Stand */
  const StandFelder = <S extends z.ZodObject>(s: S) => z.strictObject({ stand: z.iso.datetime({ offset: true }), felder: teilweise(s) });

  app.patch('/api/kostenstelle/:id', async (req): Promise<Kostenstelle> => {
    need(req, 'kunde.schreiben');
    const { id } = IdParam.parse(req.params);
    const { stand, felder } = StandFelder(KostenstelleFelder).parse(req.body);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [alt] = await tx.select().from(kostenstelle).where(eq(kostenstelle.id, id)).for('update');
      if (!alt) throw new Problem(404, 'Kostenstelle nicht gefunden');
      if (!gleicherStand(alt.mutiertAm, stand)) throw veraltet();
      const [r] = await tx.update(kostenstelle).set({ ...felder, mutiertAm: new Date(), mutiertVisum: a.visum }).where(eq(kostenstelle.id, id)).returning();
      await protokoll(tx, a, 'aendern', 'kostenstelle', id, Object.keys(felder));
      return toKostenstelle(r!);
    });
  });

  app.delete('/api/kostenstelle/:id', async (req) => {
    need(req, 'kunde.schreiben');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), async (tx) => {
      const r = await tx.delete(kostenstelle).where(eq(kostenstelle.id, id)).returning({ id: kostenstelle.id });
      if (!r.length) throw new Problem(404, 'Kostenstelle nicht gefunden');
      await protokoll(tx, req.auth, 'loeschen', 'kostenstelle', id);
      return { ok: true };
    });
  });

  /* ---------- Lohndaten (nur Backoffice) ---------- */

  type LohnRow = typeof lohndaten.$inferSelect;
  const toLohndaten = (r: LohnRow, filiale: string): Lohndaten => ({
    id: r.id, nr: r.nr, filiale, lohnart: r.lohnart, anzahl: r.anzahl, ansatz: r.ansatz, betrag: r.betrag, wiederkehrend: r.wiederkehrend,
    einheit: r.einheit as Lohndaten['einheit'], lohnperiode: r.lohnperiode, leistungsjahr: r.leistungsjahr, vertrag: r.vertrag, ...audit(r),
  });
  /** Betrag leer: Anzahl × Ansatz, auf Rappen gerundet (keine weiteren Regeln) */
  const mitBetrag = <T extends { anzahl?: number | null; ansatz?: number | null; betrag?: number | null }>(f: T, alt?: { anzahl: number | null; ansatz: number | null; betrag: number | null }) => {
    const anzahl = f.anzahl !== undefined ? f.anzahl : alt?.anzahl ?? null;
    const ansatz = f.ansatz !== undefined ? f.ansatz : alt?.ansatz ?? null;
    const mal = (x: number, y: number) => Math.round(x * y * 100) / 100;
    // Auch neu rechnen, wenn nur Anzahl oder Ansatz ändert und der Betrag bisher das Produkt war
    const warProdukt = !!alt && !('betrag' in f) && alt.anzahl !== null && alt.ansatz !== null && alt.betrag === mal(alt.anzahl, alt.ansatz);
    if ((f.betrag === null || f.betrag === undefined) && anzahl !== null && ansatz !== null && ('betrag' in f || !alt || warProdukt)) return { ...f, betrag: mal(anzahl, ansatz) };
    return f;
  };
  const ladeLohndaten = async (tx: Tx, id: string) => {
    const [r] = await tx.select({ l: lohndaten, filiale: branch.name }).from(lohndaten).innerJoin(branch, eq(branch.id, lohndaten.branchId)).where(eq(lohndaten.id, id));
    if (!r) throw new Problem(404, 'Lohndaten nicht gefunden');
    return toLohndaten(r.l, r.filiale);
  };

  app.get('/api/kandidat/:id/lohndaten', async (req): Promise<Lohndaten[]> => {
    need(req, 'lohn.lesen');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), async (tx) => {
      await pruefeDatensatz(tx, 'kandidat', id);
      const rows = await tx
        .select({ l: lohndaten, filiale: branch.name })
        .from(lohndaten)
        .innerJoin(branch, eq(branch.id, lohndaten.branchId))
        .where(eq(lohndaten.candidateId, id))
        .orderBy(asc(lohndaten.nr));
      await protokoll(tx, req.auth, 'lesen', 'lohndaten', id);
      return rows.map((r) => toLohndaten(r.l, r.filiale));
    });
  });

  app.post('/api/kandidat/:id/lohndaten', async (req): Promise<Lohndaten> => {
    need(req, 'lohn.schreiben');
    const { id } = IdParam.parse(req.params);
    const input = mitBetrag(LohndatenFelder.parse(req.body));
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [k] = await tx.select({ branchId: candidate.branchId }).from(candidate).where(eq(candidate.id, id));
      if (!k) throw new Problem(404, 'Kandidat nicht gefunden');
      const nr = await nextNr(tx, a.tenantId, 'lohndaten');
      const [r] = await tx.insert(lohndaten).values({ ...input, tenantId: a.tenantId, candidateId: id, branchId: k.branchId, nr, ...auditNew(a) }).returning({ id: lohndaten.id });
      await protokoll(tx, a, 'erfassen', 'lohndaten', r!.id);
      return ladeLohndaten(tx, r!.id);
    });
  });

  app.patch('/api/lohndaten/:id', async (req): Promise<Lohndaten> => {
    need(req, 'lohn.schreiben');
    const { id } = IdParam.parse(req.params);
    const { stand, felder } = StandFelder(LohndatenFelder).parse(req.body);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [alt] = await tx.select().from(lohndaten).where(eq(lohndaten.id, id)).for('update');
      if (!alt) throw new Problem(404, 'Lohndaten nicht gefunden');
      if (!gleicherStand(alt.mutiertAm, stand)) throw veraltet();
      await tx.update(lohndaten).set({ ...mitBetrag(felder, alt), mutiertAm: new Date(), mutiertVisum: a.visum }).where(eq(lohndaten.id, id));
      await protokoll(tx, a, 'aendern', 'lohndaten', id, Object.keys(felder));
      return ladeLohndaten(tx, id);
    });
  });

  app.delete('/api/lohndaten/:id', async (req) => {
    need(req, 'lohn.schreiben');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), async (tx) => {
      const r = await tx.delete(lohndaten).where(eq(lohndaten.id, id)).returning({ id: lohndaten.id });
      if (!r.length) throw new Problem(404, 'Lohndaten nicht gefunden');
      await protokoll(tx, req.auth, 'loeschen', 'lohndaten', id);
      return { ok: true };
    });
  });
}

/** Standardwerte eines Teils (alle Felder haben einen Standardwert) */
function defaults(s: z.ZodObject): Record<string, unknown> {
  return z.object(s.shape).parse({}) as Record<string, unknown>;
}
