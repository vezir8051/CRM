/* Schritt 2: Kandidat und Kunde lesen, erfassen, ändern; Foto; Vorschau; History. Jeder Zugriff wird protokolliert. */
import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, getTableName, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import {
  KandidatAendern, KandidatNeu, KundeAendern, KundeNeu,
  type Benutzer, type HistoryZeile, type Kandidat, type KandidatBeruf, type KandidatVorschau, type KontaktZeile, type Kunde, type KundeVorschau,
} from '@crm/shared';
import { authDb, withCtx, type Tx } from '../db/client';
import { activity, appUser, auditLog, branch, candidate, candidateBeruf, candidateFoto, candidateTeil, contact, counter, customer, customerTeil, membership, tenant } from '../db/schema';
import type { Auth } from '../auth/session';
import { auditNew, ctxOf, heute, IdParam, need, Problem } from '../http';
import { entschluesseln, verschluesseln } from '../krypto';

const FOTO_MAX = 2 * 1024 * 1024;
const FOTO_TYPEN = ['image/jpeg', 'image/png', 'image/webp'];

/** Nächste laufende Nummer (Kandidat, Kunde, Kontakt) */
export async function nextNr(tx: Tx, tenantId: string, art: string) {
  const [r] = await tx
    .insert(counter)
    .values({ tenantId, art, wert: 1 })
    .onConflictDoUpdate({ target: [counter.tenantId, counter.art], set: { wert: sql`${counter.wert} + 1` } })
    .returning({ wert: counter.wert });
  return r!.wert;
}

/** Protokoll (nur Feldnamen, keine Werte) */
export function protokoll(tx: Tx, a: Auth, aktion: 'lesen' | 'erfassen' | 'aendern' | 'loeschen' | 'exportieren', tabelle: string, datensatzId: string, felder: string[] = []) {
  return tx.insert(auditLog).values({ tenantId: a.tenantId, userId: a.userId, visum: a.visum, aktion, tabelle, datensatzId, felder });
}

/** Zeile löschen und protokollieren; 404, wenn es sie nicht gibt oder sie nicht sichtbar ist */
export async function loeschen(tx: Tx, a: Auth, tabelle: PgTable & { id: PgColumn }, id: string, name: string) {
  const r = await tx.delete(tabelle).where(eq(tabelle.id, id)).returning({ id: tabelle.id });
  if (!r.length) throw new Problem(404, `${name} nicht gefunden`);
  await protokoll(tx, a, 'loeschen', getTableName(tabelle), id);
  return { ok: true };
}

/** Sperre aus einer Unteransicht lesen: Kunde › Konditionen (Verleih, Vermittlung), Kandidat › Lohnparameter (Lohn, Vorschuss) */
export async function gesperrt(tx: Tx, art: 'kunde' | 'kandidat', id: string, feld: 'verleihGesperrt' | 'vermittlungGesperrt' | 'lohnsperre' | 'vorschusssperre') {
  const [t] = art === 'kunde'
    ? await tx.select({ d: customerTeil.daten }).from(customerTeil).where(and(eq(customerTeil.customerId, id), eq(customerTeil.teil, 'konditionen')))
    : await tx.select({ d: candidateTeil.daten }).from(candidateTeil).where(and(eq(candidateTeil.candidateId, id), eq(candidateTeil.teil, 'lohnparameter')));
  return t?.d[feld] === true;
}

/** Löschkonzept: Standardfrist ab heute, wenn der Mandant eine Frist in Monaten festgelegt hat (sonst leer) */
export async function standardFrist(tx: Tx, tenantId: string): Promise<string | null> {
  const [t] = await tx.select({ m: tenant.loeschfristMonate }).from(tenant).where(eq(tenant.id, tenantId));
  if (!t?.m) return null;
  // Monatsende halten: 31.8. + 6 Monate = 28.2., nicht 3.3.
  const [j, m, tag] = heute().split('-').map(Number) as [number, number, number];
  const ziel = new Date(Date.UTC(j, m - 1 + t.m, 1));
  const letzter = new Date(Date.UTC(ziel.getUTCFullYear(), ziel.getUTCMonth() + 1, 0)).getUTCDate();
  ziel.setUTCDate(Math.min(tag, letzter));
  return ziel.toISOString().slice(0, 10);
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);
export const audit = (r: { erfasstAm: Date; erfasstVisum: string; mutiertAm: Date; mutiertVisum: string }) => ({
  erfasstAm: r.erfasstAm.toISOString(), erfasstVisum: r.erfasstVisum, mutiertAm: r.mutiertAm.toISOString(), mutiertVisum: r.mutiertVisum,
});

type CandRow = typeof candidate.$inferSelect;
function toKandidat(r: CandRow, filiale: string, hatFoto: boolean): Kandidat {
  return {
    id: r.id, nr: r.nr, filiale, hatFoto, isTest: r.isTest,
    geschlecht: r.geschlecht as Kandidat['geschlecht'], nachname: r.nachname, vorname: r.vorname, zusatz: r.zusatz, strasse: r.strasse, hausnr: r.hausnr,
    hausnrZusatz: r.hausnrZusatz, land: r.land, plz: r.plz, ort: r.ort, kanton: r.kanton as Kandidat['kanton'], gemeindeNr: r.gemeindeNr, zusatzadressen: r.zusatzadressen,
    geburtsdatum: r.geburtsdatum ?? '', ahvNr: entschluesseln(r.ahvNr), ahvKarte: r.ahvKarte, nationalitaet: r.nationalitaet, bewilligung: r.bewilligung as Kandidat['bewilligung'],
    quellensteuer: r.quellensteuer, bewilligungBis: r.bewilligungBis ?? '', einreise: r.einreise ?? '', zwischenverdienst: r.zwischenverdienst, kinder: r.kinder,
    kinderAnzahl: r.kinderAnzahl, alleinerziehend: r.alleinerziehend, zivilstand: r.zivilstand as Kandidat['zivilstand'], zivilstandAb: r.zivilstandAb ?? '',
    heimatort: r.heimatort, spracheDok: r.spracheDok as Kandidat['spracheDok'], internetExport: r.internetExport, exportNr: r.exportNr, mailing: r.mailing,
    signaturmethode: r.signaturmethode as Kandidat['signaturmethode'], personalTyp: r.personalTyp, lohnSelektion: r.lohnSelektion,
    lohnabrechnungPer: r.lohnabrechnungPer as Kandidat['lohnabrechnungPer'], kontaktangaben: r.kontaktangaben, mobilitaet: r.mobilitaet,
    fuehrerausweise: r.fuehrerausweise as Kandidat['fuehrerausweise'], status: r.status as Kandidat['status'], beraterId: r.beraterId,
    dsgEinwilligung: r.dsgEinwilligung, dsgAm: iso(r.dsgAm), dsgVisum: r.dsgVisum, loeschenAb: r.loeschenAb ?? '', anonymisiertAm: iso(r.anonymisiertAm), externeNr: r.externeNr,
    mitarbeiterinfo: r.mitarbeiterinfo, mitarbeiterprofil: r.mitarbeiterprofil, statusZeitraeume: r.statusZeitraeume,
    ...audit(r),
  };
}

type CustRow = typeof customer.$inferSelect;
function toKunde(r: CustRow, filiale: string): Kunde {
  return {
    id: r.id, nr: r.nr, filiale, isTest: r.isTest,
    firma: r.firma, zusatz: r.zusatz, strasse: r.strasse, hausnr: r.hausnr, land: r.land, plz: r.plz, ort: r.ort, kanton: r.kanton as Kunde['kanton'],
    telefon: r.telefon, email: r.email, duns: r.duns, zusatzadressen: r.zusatzadressen, branchen: r.branchen, dienstleistungen: r.dienstleistungen as Kunde['dienstleistungen'],
    gav: r.gav, kategorie: r.kategorie as Kunde['kategorie'], status: r.status as Kunde['status'], fakturaPer: r.fakturaPer as Kunde['fakturaPer'],
    mahnungPer: r.mahnungPer as Kunde['mahnungPer'], zusammenarbeitsvertrag: r.zusammenarbeitsvertrag ?? '', noga: r.noga, beraterId: r.beraterId,
    ...audit(r),
  };
}

/** Leere Datumswerte als NULL speichern */
export const datumNull = <T extends Record<string, unknown>>(o: T, felder: string[]) => {
  const x: Record<string, unknown> = { ...o };
  for (const f of felder) if (f in x && x[f] === '') x[f] = null;
  return x as T;
};
const KAND_DATUM = ['geburtsdatum', 'bewilligungBis', 'einreise', 'zivilstandAb', 'loeschenAb'];
const KUNDE_DATUM = ['zusammenarbeitsvertrag'];

export async function pruefeBerater(a: Auth, beraterId: string | null | undefined) {
  if (!beraterId) return;
  const [m] = await authDb.select({ u: membership.userId }).from(membership).where(and(eq(membership.tenantId, a.tenantId), eq(membership.userId, beraterId)));
  if (!m) throw new Problem(400, 'Ungültige Eingabe', 'Berater/in gehört nicht zu diesem Mandanten.');
}

export async function history(tx: Tx, wo: SQL | undefined, limit?: number): Promise<HistoryZeile[]> {
  const q = tx
    .select({
      id: activity.id, datum: activity.datum, art: activity.art, kurzinfo: activity.kurzinfo, text: activity.text, berater: activity.erfasstVisum,
      kn: contact.nachname, kv: contact.vorname, faelligAm: activity.faelligAm, erledigt: activity.erledigt,
    })
    .from(activity)
    .leftJoin(contact, eq(contact.id, activity.contactId))
    .where(wo)
    .orderBy(desc(activity.datum));
  const rows = limit ? await q.limit(limit) : await q;
  return rows.map((r) => ({
    id: r.id, datum: r.datum.toISOString(), art: r.art, kurzinfo: r.kurzinfo, text: r.text, berater: r.berater,
    kontakt: r.kn ? `${r.kn} ${r.kv}`.trim() : null, faelligAm: iso(r.faelligAm), erledigt: r.erledigt,
  }));
}

export async function stammdatenRoutes(app: FastifyInstance) {
  // Fotos und Bild-Zusatzdokumente kommen als rohe Bilddaten (Grösse prüft die Route)
  app.addContentTypeParser(FOTO_TYPEN, { parseAs: 'buffer', bodyLimit: 5 * 1024 * 1024 }, (_req, body, done) => done(null, body));

  app.get('/api/benutzer', async (req): Promise<Benutzer[]> => {
    const rows = await authDb
      .select({ id: appUser.id, name: appUser.name, visum: appUser.visum })
      .from(appUser)
      .innerJoin(membership, eq(membership.userId, appUser.id))
      .where(and(eq(membership.tenantId, req.auth.tenantId), eq(appUser.aktiv, true)))
      .orderBy(asc(appUser.name));
    return rows;
  });

  /* ---------- Kandidat ---------- */

  const ladeKandidat = async (tx: Tx, id: string) => {
    const [r] = await tx
      .select({ c: candidate, filiale: branch.name, foto: candidateFoto.candidateId })
      .from(candidate)
      .innerJoin(branch, eq(branch.id, candidate.branchId))
      .leftJoin(candidateFoto, eq(candidateFoto.candidateId, candidate.id))
      .where(eq(candidate.id, id));
    if (!r) throw new Problem(404, 'Kandidat nicht gefunden', 'Er existiert nicht oder gehört zu einer anderen Filiale.');
    return toKandidat(r.c, r.filiale, !!r.foto);
  };

  app.get('/api/kandidat/:id', async (req): Promise<Kandidat> => {
    need(req, 'kandidat.lesen');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), async (tx) => {
      const k = await ladeKandidat(tx, id);
      await protokoll(tx, req.auth, 'lesen', 'candidate', id);
      return k;
    });
  });

  app.post('/api/kandidat', async (req): Promise<Kandidat> => {
    need(req, 'kandidat.schreiben');
    const input = KandidatNeu.parse(req.body);
    const a = req.auth;
    await pruefeBerater(a, input.beraterId);
    return withCtx(ctxOf(a), async (tx) => {
      const nr = await nextNr(tx, a.tenantId, 'kandidat');
      const dsg = input.dsgEinwilligung ? { dsgAm: new Date(), dsgVisum: a.visum } : {};
      const [r] = await tx
        .insert(candidate)
        .values({ ...datumNull({ ...input, ahvNr: verschluesseln(input.ahvNr) }, KAND_DATUM), loeschenAb: input.loeschenAb || (await standardFrist(tx, a.tenantId)), tenantId: a.tenantId, branchId: a.homeBranchId, nr, ...dsg, ...auditNew(a) } as typeof candidate.$inferInsert)
        .returning({ id: candidate.id });
      await protokoll(tx, a, 'erfassen', 'candidate', r!.id);
      return ladeKandidat(tx, r!.id);
    });
  });

  app.patch('/api/kandidat/:id', async (req): Promise<Kandidat> => {
    need(req, 'kandidat.schreiben');
    const { id } = IdParam.parse(req.params);
    const { stand, felder } = KandidatAendern.parse(req.body);
    const a = req.auth;
    await pruefeBerater(a, felder.beraterId);
    return withCtx(ctxOf(a), async (tx) => {
      const [alt] = await tx.select({ m: candidate.mutiertAm, dsg: candidate.dsgEinwilligung }).from(candidate).where(eq(candidate.id, id)).for('update');
      if (!alt) throw new Problem(404, 'Kandidat nicht gefunden');
      if (alt.m.toISOString() !== new Date(stand).toISOString()) throw new Problem(409, 'Datensatz wurde inzwischen geändert', 'Bitte neu laden und die Änderung wiederholen.');
      const dsg = felder.dsgEinwilligung !== undefined && felder.dsgEinwilligung !== alt.dsg ? { dsgAm: new Date(), dsgVisum: a.visum } : {};
      await tx
        .update(candidate)
        .set({ ...datumNull(felder.ahvNr === undefined ? felder : { ...felder, ahvNr: verschluesseln(felder.ahvNr) }, KAND_DATUM), ...dsg, mutiertAm: new Date(), mutiertVisum: a.visum } as Partial<typeof candidate.$inferInsert>)
        .where(eq(candidate.id, id));
      await protokoll(tx, a, 'aendern', 'candidate', id, Object.keys(felder));
      return ladeKandidat(tx, id);
    });
  });

  app.get('/api/kandidat/:id/foto', async (req, reply) => {
    need(req, 'kandidat.lesen');
    const { id } = IdParam.parse(req.params);
    const [f] = await withCtx(ctxOf(req.auth), (tx) => tx.select().from(candidateFoto).where(eq(candidateFoto.candidateId, id)));
    if (!f) throw new Problem(404, 'Kein Foto');
    return reply.header('cache-control', 'private, no-store').header('x-content-type-options', 'nosniff').type(f.mime).send(f.daten);
  });

  app.put('/api/kandidat/:id/foto', async (req) => {
    need(req, 'kandidat.schreiben');
    const { id } = IdParam.parse(req.params);
    const mime = (req.headers['content-type'] ?? '').split(';')[0]!.trim();
    const daten = req.body;
    if (!FOTO_TYPEN.includes(mime) || !Buffer.isBuffer(daten) || daten.length === 0) throw new Problem(415, 'Nur JPEG, PNG oder WebP');
    if (daten.length > FOTO_MAX) throw new Problem(413, 'Foto zu gross', 'Höchstens 2 MB.');
    // Bildkopf prüfen, nicht nur dem Content-Type glauben
    const kopf = daten.subarray(0, 12);
    const echt =
      (mime === 'image/jpeg' && kopf[0] === 0xff && kopf[1] === 0xd8) ||
      (mime === 'image/png' && kopf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) ||
      (mime === 'image/webp' && kopf.subarray(0, 4).toString() === 'RIFF' && kopf.subarray(8, 12).toString() === 'WEBP');
    if (!echt) throw new Problem(415, 'Datei ist kein gültiges Bild');
    const a = req.auth;
    await withCtx(ctxOf(a), async (tx) => {
      const [c] = await tx.select({ id: candidate.id }).from(candidate).where(eq(candidate.id, id));
      if (!c) throw new Problem(404, 'Kandidat nicht gefunden');
      await tx
        .insert(candidateFoto)
        .values({ candidateId: id, tenantId: a.tenantId, mime, daten, ...auditNew(a) })
        .onConflictDoUpdate({ target: candidateFoto.candidateId, set: { mime, daten, mutiertAm: new Date(), mutiertVisum: a.visum } });
      await protokoll(tx, a, 'aendern', 'candidate', id, ['foto']);
    });
    return { ok: true };
  });

  app.delete('/api/kandidat/:id/foto', async (req) => {
    need(req, 'kandidat.schreiben');
    const { id } = IdParam.parse(req.params);
    await withCtx(ctxOf(req.auth), async (tx) => {
      const weg = await tx.delete(candidateFoto).where(eq(candidateFoto.candidateId, id)).returning({ id: candidateFoto.candidateId });
      if (weg.length) await protokoll(tx, req.auth, 'aendern', 'candidate', id, ['foto']);
    });
    return { ok: true };
  });

  app.get('/api/kandidat/:id/vorschau', async (req): Promise<KandidatVorschau> => {
    need(req, 'kandidat.lesen');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), async (tx) => {
      const kandidat = await ladeKandidat(tx, id);
      const berufe: KandidatBeruf[] = await tx
        .select({ id: candidateBeruf.id, beruf: candidateBeruf.beruf, erlernt: candidateBeruf.erlernt, faehigkeitsausweis: candidateBeruf.faehigkeitsausweis, erwuenscht: candidateBeruf.erwuenscht, bemerkung: candidateBeruf.bemerkung })
        .from(candidateBeruf)
        .where(eq(candidateBeruf.candidateId, id))
        .orderBy(asc(candidateBeruf.erfasstAm));
      await protokoll(tx, req.auth, 'lesen', 'candidate', id);
      return { kandidat, berufe, history: await history(tx, and(eq(activity.candidateId, id), isNull(activity.faelligAm)), 10) };
    });
  });

  app.get('/api/kandidat/:id/history', async (req): Promise<HistoryZeile[]> => {
    need(req, 'kandidat.lesen');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), (tx) => history(tx, eq(activity.candidateId, id)));
  });

  /* ---------- Kunde ---------- */

  const ladeKunde = async (tx: Tx, id: string) => {
    const [r] = await tx.select({ c: customer, filiale: branch.name }).from(customer).innerJoin(branch, eq(branch.id, customer.branchId)).where(eq(customer.id, id));
    if (!r) throw new Problem(404, 'Kunde nicht gefunden', 'Er existiert nicht oder gehört zu einer anderen Filiale.');
    return toKunde(r.c, r.filiale);
  };

  app.get('/api/kunde/:id', async (req): Promise<Kunde> => {
    need(req, 'kunde.lesen');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), async (tx) => {
      const k = await ladeKunde(tx, id);
      await protokoll(tx, req.auth, 'lesen', 'customer', id);
      return k;
    });
  });

  app.post('/api/kunde', async (req): Promise<Kunde> => {
    need(req, 'kunde.schreiben');
    const input = KundeNeu.parse(req.body);
    const a = req.auth;
    await pruefeBerater(a, input.beraterId);
    return withCtx(ctxOf(a), async (tx) => {
      const nr = await nextNr(tx, a.tenantId, 'kunde');
      const [r] = await tx
        .insert(customer)
        .values({ ...datumNull(input, KUNDE_DATUM), tenantId: a.tenantId, branchId: a.homeBranchId, nr, ...auditNew(a) } as typeof customer.$inferInsert)
        .returning({ id: customer.id });
      await protokoll(tx, a, 'erfassen', 'customer', r!.id);
      return ladeKunde(tx, r!.id);
    });
  });

  app.patch('/api/kunde/:id', async (req): Promise<Kunde> => {
    need(req, 'kunde.schreiben');
    const { id } = IdParam.parse(req.params);
    const { stand, felder } = KundeAendern.parse(req.body);
    const a = req.auth;
    await pruefeBerater(a, felder.beraterId);
    return withCtx(ctxOf(a), async (tx) => {
      const [alt] = await tx.select({ m: customer.mutiertAm }).from(customer).where(eq(customer.id, id)).for('update');
      if (!alt) throw new Problem(404, 'Kunde nicht gefunden');
      if (alt.m.toISOString() !== new Date(stand).toISOString()) throw new Problem(409, 'Datensatz wurde inzwischen geändert', 'Bitte neu laden und die Änderung wiederholen.');
      await tx
        .update(customer)
        .set({ ...datumNull(felder, KUNDE_DATUM), mutiertAm: new Date(), mutiertVisum: a.visum } as Partial<typeof customer.$inferInsert>)
        .where(eq(customer.id, id));
      await protokoll(tx, a, 'aendern', 'customer', id, Object.keys(felder));
      return ladeKunde(tx, id);
    });
  });

  const kontakte = (tx: Tx, kundeId: string): Promise<KontaktZeile[]> =>
    tx
      .select({ id: contact.id, nr: contact.nr, zustaendigkeit: contact.zustaendigkeit, anrede: contact.anrede, nachname: contact.nachname, vorname: contact.vorname, abteilung: contact.abteilung, funktion: contact.funktion, telefon: contact.telefon, handy: contact.handy, email: contact.email })
      .from(contact)
      .where(eq(contact.customerId, kundeId))
      .orderBy(asc(contact.nachname), asc(contact.vorname));

  app.get('/api/kunde/:id/kontakte', async (req): Promise<KontaktZeile[]> => {
    need(req, 'kunde.lesen');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), (tx) => kontakte(tx, id));
  });

  app.get('/api/kunde/:id/vorschau', async (req): Promise<KundeVorschau> => {
    need(req, 'kunde.lesen');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), async (tx) => {
      const kunde = await ladeKunde(tx, id);
      await protokoll(tx, req.auth, 'lesen', 'customer', id);
      return { kunde, kontakte: await kontakte(tx, id), history: await history(tx, and(eq(activity.customerId, id), isNull(activity.faelligAm)), 10) };
    });
  });

  app.get('/api/kunde/:id/history', async (req): Promise<HistoryZeile[]> => {
    need(req, 'kunde.lesen');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), (tx) => history(tx, eq(activity.customerId, id)));
  });

  /* ---------- Aktivität: To Do erledigen, löschen ---------- */

  app.patch('/api/aktivitaet/:id', async (req) => {
    need(req, 'aktivitaet.schreiben');
    const { id } = IdParam.parse(req.params);
    const { erledigt } = z.strictObject({ erledigt: z.boolean() }).parse(req.body);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const r = await tx
        .update(activity)
        .set({ erledigt, mutiertAm: new Date(), mutiertVisum: a.visum })
        .where(and(eq(activity.id, id), isNotNull(activity.faelligAm)))
        .returning({ id: activity.id });
      if (!r.length) throw new Problem(404, 'To Do nicht gefunden');
      await protokoll(tx, a, 'aendern', 'activity', id, ['erledigt']);
      return { ok: true };
    });
  });

  app.delete('/api/aktivitaet/:id', async (req) => {
    need(req, 'aktivitaet.schreiben');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), (tx) => loeschen(tx, req.auth, activity, id, 'Aktivität'));
  });

}
