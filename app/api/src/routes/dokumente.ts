/* Schritt 5: Korrespondenz. Vorlagen (Platzhalter), Dokumente erstellen (PDF), Dokumentablage, Zusatzdokumente.
   Jedes erstellte Dokument schreibt eine Aktivität (Abschnitt 8). */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, desc, eq, getTableColumns, inArray, type SQL } from 'drizzle-orm';
import {
  DokumentErstellen, DokumenteFilter, kalkulieren, honorarRechnen, UPLOAD_MAX, UPLOAD_TYPEN, VorlageAendern, vorlageErraten, VorlageFelder,
  type DokumentZeile, type Vorlage, type VorlageFuer,
} from '@crm/shared';
import { withCtx, type Tx } from '../db/client';
import { activity, appUser, branch, candidate, contact, customer, dokument, einsatz, festvermittlung, vorlage } from '../db/schema';
import { auditNew, ctxOf, IdParam, need, Problem } from '../http';
import { chf, datumCh, fuellen, textPdf } from '../pdf';
import { DOCX, docxFuellen, docxText } from '../word';
import { audit, nextNr, protokoll } from './stammdaten';

type Auth = FastifyRequest['auth'];
const veraltet = () => new Problem(409, 'Datensatz wurde inzwischen geändert', 'Bitte neu laden und die Änderung wiederholen.');
const heute = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich' }).format(new Date());

// Ohne die Word-Datei selbst: die Liste bleibt klein
const { datei: _datei, ...VORLAGE_SPALTEN } = getTableColumns(vorlage);

const toVorlage = (r: Omit<typeof vorlage.$inferSelect, 'datei'>): Vorlage => ({
  id: r.id, name: r.name, typ: r.typ as Vorlage['typ'], fuer: r.fuer as Vorlage['fuer'], sprache: r.sprache as Vorlage['sprache'], inhalt: r.inhalt,
  isTest: r.isTest, dateiname: r.dateiname, ...audit(r),
});

/* ---------- Platzhalter-Werte ---------- */

const anrede = (g: string) => (g === 'weiblich' ? 'Frau' : g === 'männlich' ? 'Herr' : '');

async function beraterName(tx: Tx, id: string | null) {
  if (!id) return '';
  const [u] = await tx.select({ n: appUser.name }).from(appUser).where(eq(appUser.id, id));
  return u?.n ?? '';
}

async function filialName(tx: Tx, id: string) {
  const [b] = await tx.select({ n: branch.name }).from(branch).where(eq(branch.id, id));
  return b?.n ?? '';
}

function kandidatWerte(c: typeof candidate.$inferSelect) {
  return {
    'kandidat.anrede': anrede(c.geschlecht),
    'kandidat.vorname': c.vorname,
    'kandidat.nachname': c.nachname,
    'kandidat.adresse': [c.strasse, c.hausnr + c.hausnrZusatz].filter(Boolean).join(' '),
    'kandidat.plzort': [c.plz, c.ort].filter(Boolean).join(' '),
  };
}

function kundeWerte(k: typeof customer.$inferSelect) {
  return {
    'kunde.firma': k.firma,
    'kunde.adresse': [k.strasse, k.hausnr].filter(Boolean).join(' '),
    'kunde.plzort': [k.plz, k.ort].filter(Boolean).join(' '),
  };
}

interface Bezug {
  branchId: string;
  candidateId: string | null;
  customerId: string | null;
  contactId: string | null;
  einsatzId: string | null;
  festvermittlungId: string | null;
  werte: Record<string, string>;
  name: string;
  test: boolean;
}

/** Werte und Bezüge für einen Datensatz; RLS stellt sicher, dass er sichtbar ist */
async function bezugLaden(tx: Tx, a: Auth, fuer: VorlageFuer, id: string): Promise<Bezug> {
  const basis = { heute: datumCh(heute()), 'berater.name': a.name };
  const nf = () => new Problem(404, 'Datensatz nicht gefunden', 'Er existiert nicht oder gehört zu einer anderen Filiale.');
  if (fuer === 'kandidat') {
    const [c] = await tx.select().from(candidate).where(eq(candidate.id, id));
    if (!c) throw nf();
    return {
      branchId: c.branchId, candidateId: c.id, customerId: null, contactId: null, einsatzId: null, festvermittlungId: null, test: c.isTest,
      name: `${c.nachname} ${c.vorname}`.trim(), werte: { ...basis, ...kandidatWerte(c), 'filiale.name': await filialName(tx, c.branchId) },
    };
  }
  if (fuer === 'kunde') {
    const [k] = await tx.select().from(customer).where(eq(customer.id, id));
    if (!k) throw nf();
    return {
      branchId: k.branchId, candidateId: null, customerId: k.id, contactId: null, einsatzId: null, festvermittlungId: null, test: k.isTest,
      name: k.firma, werte: { ...basis, ...kundeWerte(k), 'filiale.name': await filialName(tx, k.branchId) },
    };
  }
  if (fuer === 'kontakt') {
    const [r] = await tx.select({ p: contact, k: customer }).from(contact).innerJoin(customer, eq(customer.id, contact.customerId)).where(eq(contact.id, id));
    if (!r) throw nf();
    return {
      branchId: r.k.branchId, candidateId: null, customerId: r.k.id, contactId: r.p.id, einsatzId: null, festvermittlungId: null, test: r.p.isTest || r.k.isTest,
      name: `${r.p.nachname} ${r.p.vorname}`.trim(),
      werte: {
        ...basis, ...kundeWerte(r.k), 'kontakt.anrede': r.p.anrede, 'kontakt.vorname': r.p.vorname, 'kontakt.nachname': r.p.nachname,
        'filiale.name': await filialName(tx, r.k.branchId),
      },
    };
  }
  if (fuer === 'einsatz') {
    const [r] = await tx
      .select({ e: einsatz, c: candidate, k: customer, kn: contact.nachname, kv: contact.vorname })
      .from(einsatz)
      .innerJoin(candidate, eq(candidate.id, einsatz.candidateId))
      .innerJoin(customer, eq(customer.id, einsatz.customerId))
      .leftJoin(contact, eq(contact.id, einsatz.contactId))
      .where(eq(einsatz.id, id));
    if (!r) throw nf();
    const e = r.e;
    const k = kalkulieren(e.kalkulation);
    const ma = (key: string) => chf(k.zeilen.find((z) => z.key === key)?.ma);
    return {
      branchId: e.branchId, candidateId: e.candidateId, customerId: e.customerId, contactId: e.contactId, einsatzId: e.id, festvermittlungId: null,
      test: e.isTest, name: `${r.c.nachname} ${r.c.vorname}`.trim(),
      werte: {
        ...basis, ...kandidatWerte(r.c), ...kundeWerte(r.k),
        'einsatz.nr': String(e.nr), 'einsatz.ab': datumCh(e.ab), 'einsatz.ende': datumCh(e.endeVoraussichtlich) || 'offen', 'einsatz.als': e.einsatzAls,
        'einsatz.arbeitsort': [e.plz, e.arbeitsort, e.kanton].filter(Boolean).join(' '), 'einsatz.arbeitszeit': e.arbeitszeit, 'einsatz.gav': e.gav || 'kein GAV',
        'einsatz.basislohn': ma('basislohn'), 'einsatz.ferien': ma('ferien'), 'einsatz.feiertag': ma('feiertag'), 'einsatz.dreizehnter': ma('dreizehnter'),
        'einsatz.bruttolohn': chf(k.brutto), 'einsatz.tarif': chf(k.tarif), 'einsatz.meldenBei': e.meldenBei,
        'kontakt.name': r.kn ? `${r.kv} ${r.kn}`.trim() : '', 'berater.name': (await beraterName(tx, e.beraterId)) || a.name,
        'filiale.name': await filialName(tx, e.branchId),
      },
    };
  }
  const [r] = await tx
    .select({ f: festvermittlung, c: candidate, k: customer })
    .from(festvermittlung)
    .innerJoin(candidate, eq(candidate.id, festvermittlung.candidateId))
    .innerJoin(customer, eq(customer.id, festvermittlung.customerId))
    .where(eq(festvermittlung.id, id));
  if (!r) throw nf();
  const f = r.f;
  const h = honorarRechnen(f.honorar, f.zusatzkosten);
  return {
    branchId: f.branchId, candidateId: f.candidateId, customerId: f.customerId, contactId: f.contactId, einsatzId: null, festvermittlungId: f.id,
    test: f.isTest, name: `${r.c.nachname} ${r.c.vorname}`.trim(),
    werte: {
      ...basis, ...kandidatWerte(r.c), ...kundeWerte(r.k), 'kunde.firma': f.firma || r.k.firma, 'kunde.adresse': f.adresse || kundeWerte(r.k)['kunde.adresse'],
      'fest.fakturaadresse': f.fakturaadresse || f.adresse, 'fest.nr': String(f.nr), 'fest.stellenantritt': datumCh(f.stellenantritt), 'fest.als': f.stellenantrittAls,
      'fest.jahresgehalt': chf(h.jahresgehalt), 'fest.honorar': chf(h.honorar), 'fest.zusatzkosten': chf(h.zusatzkosten), 'fest.total': chf(h.total),
      'fest.garantie': f.garantie, 'berater.name': (await beraterName(tx, f.beraterId)) || a.name, 'filiale.name': await filialName(tx, f.branchId),
    },
  };
}

/** Ein Dokument aus einer Vorlage erzeugen, ablegen und als Aktivität vermerken */
export async function dokumentAusVorlage(tx: Tx, a: Auth, v: typeof vorlage.$inferSelect, id: string) {
  const b = await bezugLaden(tx, a, v.fuer as VorlageFuer, id);
  const test = b.test || v.isTest;
  const daten = v.datei
    ? docxFuellen(v.datei, b.werte)
    : await textPdf({ titel: v.name, text: fuellen(v.inhalt, b.werte), fuss: `${b.werte['filiale.name'] ?? ''} · ${b.werte.heute}`, test });
  // Word-Dokumente haben keinen Test-Vermerk im Text: darum im Dateinamen
  const name = (v.datei ? `${test ? 'TEST ' : ''}${v.name} ${b.name}.docx` : `${v.typ} ${b.name}.pdf`).replace(/[\\/:*?"<>|]/g, '_');
  const [d] = await tx
    .insert(dokument)
    .values({
      tenantId: a.tenantId, branchId: b.branchId, candidateId: b.candidateId, customerId: b.customerId, contactId: b.contactId, einsatzId: b.einsatzId,
      festvermittlungId: b.festvermittlungId, vorlageId: v.id, typ: v.typ, name, mime: v.datei ? DOCX : 'application/pdf', groesse: daten.length, daten, isTest: test, ...auditNew(a),
    })
    .returning({ id: dokument.id });
  await aktivitaet(tx, a, b, 'Dokument', `Dokument erstellt: ${v.typ}`, name);
  await protokoll(tx, a, 'erfassen', 'dokument', d!.id);
  return d!.id;
}

/** Automatische Aktivität (Dokument, Einsatz) */
export async function aktivitaet(
  tx: Tx, a: Auth, b: { branchId: string; candidateId: string | null; customerId: string | null; contactId: string | null }, art: string, kurzinfo: string, text = '',
) {
  const nr = await nextNr(tx, a.tenantId, 'aktivitaet');
  await tx.insert(activity).values({
    tenantId: a.tenantId, branchId: b.branchId, nr, art, datum: new Date(), kurzinfo: kurzinfo.slice(0, 120), text,
    candidateId: b.candidateId, customerId: b.customerId, contactId: b.contactId, ...auditNew(a),
  });
}

export async function dokumentZeilen(tx: Tx, wo: SQL | undefined): Promise<DokumentZeile[]> {
  const rows = await tx
    .select({
      id: dokument.id, am: dokument.erfasstAm, visum: dokument.erfasstVisum, typ: dokument.typ, name: dokument.name, mime: dokument.mime, groesse: dokument.groesse,
      cid: dokument.candidateId, cn: candidate.nachname, cv: candidate.vorname, kid: dokument.customerId, firma: customer.firma,
    })
    .from(dokument)
    .leftJoin(candidate, eq(candidate.id, dokument.candidateId))
    .leftJoin(customer, eq(customer.id, dokument.customerId))
    .where(wo)
    .orderBy(desc(dokument.erfasstAm))
    .limit(2000);
  return rows.map((r) => ({
    id: r.id, datum: r.am.toISOString(), berater: r.visum, typ: r.typ, name: r.name, mime: r.mime, groesse: r.groesse,
    kandidatId: r.cid, kandidat: r.cn !== null ? `${r.cn} ${r.cv ?? ''}`.trim() : null, kundeId: r.kid, kunde: r.firma,
  }));
}

export async function dokumenteRoutes(app: FastifyInstance) {
  // Zusatzdokumente kommen als rohe Daten (PDF, JPEG, PNG)
  app.addContentTypeParser('application/pdf', { parseAs: 'buffer', bodyLimit: UPLOAD_MAX }, (_req, body, done) => done(null, body));
  app.addContentTypeParser(DOCX, { parseAs: 'buffer', bodyLimit: UPLOAD_MAX }, (_req, body, done) => done(null, body));

  /** Word-Datei aus der Anfrage: geprüft, mit ausgelesenem Text */
  const wordDatei = (req: FastifyRequest) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new Problem(415, 'Nur Word-Dateien (.docx)');
    let roh = 'Vorlage.docx';
    try {
      roh = decodeURIComponent(String(req.headers['x-dateiname'] ?? roh));
    } catch {
      // ungültig kodierter Name: Standardname
    }
    return { datei: req.body, dateiname: roh.replace(/[\\/:*?"<>|\x00-\x1F]/g, '_').slice(0, 150), inhalt: docxText(req.body) };
  };

  /* ---------- Vorlagen ---------- */

  app.get('/api/vorlagen', async (req): Promise<Vorlage[]> => {
    need(req, 'kandidat.lesen');
    return withCtx(ctxOf(req.auth), async (tx) => (await tx.select(VORLAGE_SPALTEN).from(vorlage).orderBy(vorlage.name)).map(toVorlage));
  });

  /** Word-Vorlage hochladen: Name, Typ und Bezug werden vorgeschlagen */
  app.post('/api/vorlagen/datei', async (req): Promise<Vorlage> => {
    need(req, 'kunde.schreiben');
    const w = wordDatei(req);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [r] = await tx.insert(vorlage).values({ ...vorlageErraten(w.dateiname, w.inhalt), sprache: 'Deutsch', ...w, tenantId: a.tenantId, ...auditNew(a) }).returning();
      await protokoll(tx, a, 'erfassen', 'vorlage', r!.id);
      return toVorlage(r!);
    });
  });

  app.put('/api/vorlage/:id/datei', async (req): Promise<Vorlage> => {
    need(req, 'kunde.schreiben');
    const { id } = IdParam.parse(req.params);
    const w = wordDatei(req);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [r] = await tx.update(vorlage).set({ ...w, isTest: false, mutiertAm: new Date(), mutiertVisum: a.visum }).where(eq(vorlage.id, id)).returning();
      if (!r) throw new Problem(404, 'Vorlage nicht gefunden');
      await protokoll(tx, a, 'aendern', 'vorlage', id, ['datei']);
      return toVorlage(r);
    });
  });

  app.get('/api/vorlage/:id/datei', async (req, reply) => {
    need(req, 'kandidat.lesen');
    const { id } = IdParam.parse(req.params);
    const v = await withCtx(ctxOf(req.auth), async (tx) => (await tx.select({ n: vorlage.dateiname, d: vorlage.datei }).from(vorlage).where(eq(vorlage.id, id)))[0]);
    if (!v?.d) throw new Problem(404, 'Keine Word-Datei');
    return reply.header('content-type', DOCX).header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(v.n)}`).send(v.d);
  });

  app.post('/api/vorlagen', async (req): Promise<Vorlage> => {
    need(req, 'kunde.schreiben');
    const f = VorlageFelder.parse(req.body);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [r] = await tx.insert(vorlage).values({ ...f, tenantId: a.tenantId, ...auditNew(a) }).returning();
      await protokoll(tx, a, 'erfassen', 'vorlage', r!.id);
      return toVorlage(r!);
    });
  });

  app.patch('/api/vorlage/:id', async (req): Promise<Vorlage> => {
    need(req, 'kunde.schreiben');
    const { id } = IdParam.parse(req.params);
    const { stand, felder } = VorlageAendern.parse(req.body);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [alt] = await tx.select({ m: vorlage.mutiertAm, inhalt: vorlage.inhalt }).from(vorlage).where(eq(vorlage.id, id)).for('update');
      if (!alt) throw new Problem(404, 'Vorlage nicht gefunden');
      if (alt.m.toISOString() !== new Date(stand).toISOString()) throw veraltet();
      // Neuer Text ersetzt eine Word-Datei
      const ohneWord = felder.inhalt !== undefined && felder.inhalt !== alt.inhalt ? { datei: null, dateiname: '' } : {};
      const [r] = await tx.update(vorlage).set({ ...felder, ...ohneWord, mutiertAm: new Date(), mutiertVisum: a.visum }).where(eq(vorlage.id, id)).returning();
      await protokoll(tx, a, 'aendern', 'vorlage', id, Object.keys(felder));
      return toVorlage(r!);
    });
  });

  app.post('/api/vorlage/:id/kopieren', async (req): Promise<Vorlage> => {
    need(req, 'kunde.schreiben');
    const { id } = IdParam.parse(req.params);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [v] = await tx.select().from(vorlage).where(eq(vorlage.id, id));
      if (!v) throw new Problem(404, 'Vorlage nicht gefunden');
      const [r] = await tx
        .insert(vorlage)
        .values({ tenantId: a.tenantId, name: `${v.name} (Kopie)`.slice(0, 120), typ: v.typ, fuer: v.fuer, sprache: v.sprache, inhalt: v.inhalt, datei: v.datei, dateiname: v.dateiname, isTest: v.isTest, ...auditNew(a) })
        .returning();
      await protokoll(tx, a, 'erfassen', 'vorlage', r!.id, ['kopie']);
      return toVorlage(r!);
    });
  });

  app.delete('/api/vorlage/:id', async (req) => {
    need(req, 'kunde.schreiben');
    const { id } = IdParam.parse(req.params);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const r = await tx.delete(vorlage).where(eq(vorlage.id, id)).returning({ id: vorlage.id });
      if (!r.length) throw new Problem(404, 'Vorlage nicht gefunden');
      await protokoll(tx, a, 'loeschen', 'vorlage', id);
      return { ok: true };
    });
  });

  /* ---------- Dokumente ---------- */

  /** Dokument erstellen: ein PDF pro gewähltem Kandidaten, Kunden oder Kontakt */
  app.post('/api/dokumente/erstellen', async (req) => {
    need(req, 'kandidat.lesen');
    need(req, 'kunde.lesen');
    need(req, 'aktivitaet.schreiben');
    const f = DokumentErstellen.parse(req.body);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [v] = await tx.select().from(vorlage).where(eq(vorlage.id, f.vorlageId));
      if (!v) throw new Problem(404, 'Vorlage nicht gefunden');
      if (!['kandidat', 'kunde', 'kontakt'].includes(v.fuer)) throw new Problem(400, 'Falsche Vorlage', 'Diese Vorlage wird beim Einsatz bzw. bei der Festvermittlung erstellt.');
      const ids: string[] = [];
      for (const id of [...new Set(f.ids)]) ids.push(await dokumentAusVorlage(tx, a, v, id));
      return { ids };
    });
  });

  app.get('/api/dokumente', async (req): Promise<DokumentZeile[]> => {
    need(req, 'kandidat.lesen');
    need(req, 'kunde.lesen');
    const f = DokumenteFilter.parse(req.query);
    return withCtx(ctxOf(req.auth), (tx) =>
      dokumentZeilen(
        tx,
        and(
          f.kandidat ? eq(dokument.candidateId, f.kandidat) : undefined,
          f.kunde ? eq(dokument.customerId, f.kunde) : undefined,
          f.einsatz ? eq(dokument.einsatzId, f.einsatz) : undefined,
          f.festvermittlung ? eq(dokument.festvermittlungId, f.festvermittlung) : undefined,
        ),
      ),
    );
  });

  app.get('/api/dokument/:id/datei', async (req, reply) => {
    need(req, 'kandidat.lesen');
    need(req, 'kunde.lesen');
    const { id } = IdParam.parse(req.params);
    const d = await withCtx(ctxOf(req.auth), async (tx) => {
      const [r] = await tx.select({ name: dokument.name, mime: dokument.mime, daten: dokument.daten }).from(dokument).where(eq(dokument.id, id));
      if (!r) throw new Problem(404, 'Dokument nicht gefunden');
      await protokoll(tx, req.auth, 'lesen', 'dokument', id);
      return r;
    });
    return reply
      .header('content-type', d.mime)
      .header('content-disposition', `inline; filename*=UTF-8''${encodeURIComponent(d.name)}`)
      .header('cache-control', 'private, no-store')
      .header('x-content-type-options', 'nosniff')
      .send(d.daten);
  });

  app.delete('/api/dokument/:id', async (req) => {
    need(req, 'kandidat.schreiben');
    const { id } = IdParam.parse(req.params);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const r = await tx.delete(dokument).where(eq(dokument.id, id)).returning({ id: dokument.id });
      if (!r.length) throw new Problem(404, 'Dokument nicht gefunden');
      await protokoll(tx, a, 'loeschen', 'dokument', id);
      return { ok: true };
    });
  });

  /** Zusatzdokument zum Einsatz hochladen (PDF, JPEG, PNG bis 5 MB); Name im Kopf x-dateiname */
  app.post('/api/einsatz/:id/dokumente', async (req): Promise<DokumentZeile> => {
    need(req, 'kandidat.schreiben');
    const { id } = IdParam.parse(req.params);
    const mime = (req.headers['content-type'] ?? '').split(';')[0]!.trim();
    const daten = req.body;
    if (!(UPLOAD_TYPEN as readonly string[]).includes(mime) || !Buffer.isBuffer(daten) || daten.length === 0) throw new Problem(415, 'Nur PDF, JPEG oder PNG');
    if (daten.length > UPLOAD_MAX) throw new Problem(413, 'Datei zu gross', 'Höchstens 5 MB.');
    // Dateikopf prüfen, nicht nur dem Content-Type glauben
    const echt =
      (mime === 'application/pdf' && daten.subarray(0, 5).toString('latin1') === '%PDF-') ||
      (mime === 'image/jpeg' && daten[0] === 0xff && daten[1] === 0xd8) ||
      (mime === 'image/png' && daten.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])));
    if (!echt) throw new Problem(415, 'Dateiinhalt passt nicht zum Typ');
    const roh = decodeURIComponent(String(req.headers['x-dateiname'] ?? 'Zusatzdokument'));
    const name = roh.replace(/[\\/:*?"<>|\x00-\x1F]/g, '_').slice(0, 150) || 'Zusatzdokument';
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const [e] = await tx.select().from(einsatz).where(eq(einsatz.id, id));
      if (!e) throw new Problem(404, 'Einsatz nicht gefunden');
      const [d] = await tx
        .insert(dokument)
        .values({
          tenantId: a.tenantId, branchId: e.branchId, candidateId: e.candidateId, customerId: e.customerId, contactId: e.contactId, einsatzId: e.id,
          typ: 'Zusatzdokument', name, mime, groesse: daten.length, daten, isTest: e.isTest, ...auditNew(a),
        })
        .returning({ id: dokument.id });
      await aktivitaet(tx, a, { branchId: e.branchId, candidateId: e.candidateId, customerId: e.customerId, contactId: e.contactId }, 'Dokument', `Zusatzdokument zu Einsatz ${e.nr}`, name);
      await protokoll(tx, a, 'erfassen', 'dokument', d!.id);
      return (await dokumentZeilen(tx, eq(dokument.id, d!.id)))[0]!;
    });
  });

  /** Für Einsatz-Dokumente: passende Vorlagen nach Typ */
  app.get('/api/vorlagen/typen', async (req) => {
    need(req, 'kandidat.lesen');
    return withCtx(ctxOf(req.auth), async (tx) => {
      const r = await tx.selectDistinct({ typ: vorlage.typ }).from(vorlage).where(inArray(vorlage.fuer, ['einsatz', 'festvermittlung']));
      return r.map((x) => x.typ);
    });
  });
}
