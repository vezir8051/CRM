/* Schritt 7: Datenschutz (Abschnitt 9). Löschkonzept (Frist, fällige Liste, Löschen, Anonymisieren),
   Auskunft als PDF und Zugriffsprotokoll. Nur mit Recht datenschutz.verwalten (Backoffice). */
import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
import { DatenschutzEinstellungen, LoeschfristInput, ProtokollFilter, type LoeschZeile, type ProtokollZeile } from '@crm/shared';
import type { Auth } from '../auth/session';
import { withCtx, type Tx } from '../db/client';
import {
  activity, application, applicationVerlauf, auditLog, branch, candidate, candidateBeruf, candidateFoto, candidateTeil, contact, customer, dokument, einsatz,
  festvermittlung, lohndaten, lohnposition, rapport, tenant, vacancy, vorschuss,
} from '../db/schema';
import { ctxOf, heute, IdParam, need, Problem } from '../http';
import { bankEntschluesseln, entschluesseln } from '../krypto';
import { datumCh, textPdf } from '../pdf';
import { protokoll } from './stammdaten';


/** Aufbewahrungspflichtige Unterlagen (Lohn, Verträge): solange vorhanden, weder löschen noch anonymisieren */
async function aufbewahrung(tx: Tx, ids: string[]): Promise<Map<string, string[]>> {
  const m = new Map<string, string[]>(ids.map((i) => [i, []]));
  if (!ids.length) return m;
  const quellen = [
    ['Einsatz', einsatz.candidateId, einsatz],
    ['Festvermittlung', festvermittlung.candidateId, festvermittlung],
    ['Vorschuss', vorschuss.candidateId, vorschuss],
    ['Lohndaten', lohndaten.candidateId, lohndaten],
    ['Lohnposition', lohnposition.candidateId, lohnposition],
  ] as const;
  for (const [name, spalte, tabelle] of quellen) {
    const rows = await tx.selectDistinct({ id: spalte }).from(tabelle).where(inArray(spalte, ids));
    for (const r of rows) m.get(r.id)?.push(name);
  }
  return m;
}

/** Unterlagen können in einer anderen Filiale liegen als der Kandidat: für Aufbewahrung und Auskunft alle Filialen des Mandanten sehen */
const filialen = (tx: Tx, a: Auth, alle: boolean) => tx.execute(sql`SELECT set_config('app.branch_ids', ${alle || !a.branchIds.length ? '*' : a.branchIds.join(',')}, true)`);

async function sperreWennAufbewahrung(tx: Tx, a: Auth, id: string) {
  const [k] = await tx.select({ id: candidate.id, anonym: candidate.anonymisiertAm }).from(candidate).where(eq(candidate.id, id)).for('update');
  if (!k) throw new Problem(404, 'Kandidat nicht gefunden');
  await filialen(tx, a, true);
  const grund = (await aufbewahrung(tx, [id])).get(id)!;
  await filialen(tx, a, false);
  if (grund.length)
    throw new Problem(409, 'Aufbewahrungspflicht', `Es gibt noch ${grund.join(', ')}. Diese Unterlagen müssen aufbewahrt werden. Bitte die Löschfrist bis zum Ende der Aufbewahrung verlängern.`);
  return k;
}

/* ---------- Auskunft ---------- */

const OHNE = new Set(['id', 'tenantId', 'branchId', 'candidateId', 'customerId', 'contactId', 'vacancyId', 'einsatzId', 'festvermittlungId', 'vorlageId', 'freigabeId', 'rapportId', 'applicationId', 'beraterId', 'kostenstelleId', 'daten', 'mutiertAm', 'mutiertVisum', 'isTest', 'tenant', 'kalkulation', 'spesen', 'honorar']);
const label = (k: string) => k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

function wertText(v: unknown): string {
  if (v === null || v === undefined || v === '' || v === false) return '';
  if (v === true) return 'Ja';
  if (v instanceof Date) return datumCh(v.toISOString());
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.length > 10 ? `${datumCh(v)} ${v.slice(11, 16)}` : datumCh(v);
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'object' && x ? felderText(x as Record<string, unknown>).join(', ') : wertText(x))).filter(Boolean).join('; ');
  if (typeof v === 'object') return felderText(v as Record<string, unknown>).join(', ');
  return String(v);
}
function felderText(o: Record<string, unknown>): string[] {
  return Object.entries(o)
    .filter(([k]) => !OHNE.has(k))
    .map(([k, v]) => [k, wertText(v)] as const)
    .filter(([, v]) => v)
    .map(([k, v]) => `${label(k)}: ${v}`);
}
const abschnitt = (titel: string, zeilen: Record<string, unknown>[]) =>
  `\n${titel.toUpperCase()} (${zeilen.length})\n` + (zeilen.length ? zeilen.map((z) => felderText(z).join('\n')).join('\n\n') : 'Keine Einträge') + '\n';

async function auskunftText(tx: Tx, a: Auth, id: string) {
  const [k] = await tx.select({ c: candidate, filiale: branch.name }).from(candidate).innerJoin(branch, eq(branch.id, candidate.branchId)).where(eq(candidate.id, id));
  if (!k) throw new Problem(404, 'Kandidat nicht gefunden');
  await filialen(tx, a, true);
  const [t] = await tx.select({ name: tenant.name, isTest: tenant.isTest }).from(tenant).where(eq(tenant.id, a.tenantId));
  const c = { ...k.c, ahvNr: entschluesseln(k.c.ahvNr) };
  const teile = (await tx.select().from(candidateTeil).where(eq(candidateTeil.candidateId, id)).orderBy(asc(candidateTeil.teil))).map((r) => ({
    teil: r.teil, ...(r.teil === 'lohnparameter' ? bankEntschluesseln(r.daten) : r.daten),
  }));
  const berufe = await tx.select().from(candidateBeruf).where(eq(candidateBeruf.candidateId, id));
  const bew = await tx
    .select({ b: application, vakanz: vacancy.bezeichnung, kunde: customer.firma })
    .from(application).innerJoin(vacancy, eq(vacancy.id, application.vacancyId)).innerJoin(customer, eq(customer.id, application.customerId))
    .where(eq(application.candidateId, id)).orderBy(asc(application.datum));
  const verlauf = bew.length ? await tx.select().from(applicationVerlauf).where(inArray(applicationVerlauf.applicationId, bew.map((b) => b.b.id))).orderBy(asc(applicationVerlauf.am)) : [];
  const eins = await tx.select({ e: einsatz, kunde: customer.firma }).from(einsatz).innerJoin(customer, eq(customer.id, einsatz.customerId)).where(eq(einsatz.candidateId, id));
  const rapp = eins.length ? await tx.select().from(rapport).where(inArray(rapport.einsatzId, eins.map((e) => e.e.id))).orderBy(asc(rapport.datum)) : [];
  const fest = await tx.select({ f: festvermittlung, kunde: customer.firma }).from(festvermittlung).innerJoin(customer, eq(customer.id, festvermittlung.customerId)).where(eq(festvermittlung.candidateId, id));
  const vor = await tx.select().from(vorschuss).where(eq(vorschuss.candidateId, id));
  const lohn = await tx.select().from(lohndaten).where(eq(lohndaten.candidateId, id));
  const lpos = await tx.select().from(lohnposition).where(eq(lohnposition.candidateId, id));
  const akt = await tx.select().from(activity).where(eq(activity.candidateId, id)).orderBy(asc(activity.datum));
  const docs = await tx.select({ name: dokument.name, typ: dokument.typ, erfasstAm: dokument.erfasstAm, erfasstVisum: dokument.erfasstVisum }).from(dokument).where(eq(dokument.candidateId, id));

  const empfaenger = [...new Set([...bew.map((b) => b.kunde), ...eins.map((e) => e.kunde), ...fest.map((f) => f.kunde)])];
  const kopf = [
    `Verantwortlich: ${t?.name ?? ''}, Filiale ${k.filiale}`,
    `Betroffene Person: ${[c.vorname, c.nachname].filter(Boolean).join(' ')}, Kandidat Nr. ${c.nr}`,
    `Erstellt am ${datumCh(heute())} durch ${a.visum}`,
    'Zweck der Bearbeitung: Stellenvermittlung und Personalverleih (AVG); Lohnabrechnung, soweit ein Einsatz besteht.',
    `Löschfrist: ${c.loeschenAb ? datumCh(c.loeschenAb) : 'nicht festgelegt'}`,
    `DSG-Einwilligung: ${c.dsgEinwilligung ? `Ja, ${c.dsgAm ? datumCh(c.dsgAm.toISOString()) : ''} ${c.dsgVisum ?? ''}` : 'Nein'}`,
    `Empfänger (Kunden): ${empfaenger.length ? empfaenger.join(', ') : 'keine'}`,
    'Automatisierte Einzelentscheidungen: keine.',
  ].join('\n');
  const text = [
    kopf,
    abschnitt('Stammdaten', [c]),
    abschnitt('Weitere Angaben', teile),
    abschnitt('Berufe', berufe),
    abschnitt('Bewerbungen', bew.map((b) => ({ ...b.b, vakanz: b.vakanz, kunde: b.kunde }))),
    abschnitt('Bewerbungsverlauf', verlauf),
    abschnitt('Einsätze', eins.map((e) => ({ ...e.e, kunde: e.kunde }))),
    abschnitt('Rapporte', rapp),
    abschnitt('Festvermittlungen', fest.map((f) => ({ ...f.f, kunde: f.kunde }))),
    abschnitt('Vorschüsse', vor),
    abschnitt('Lohndaten', lohn),
    abschnitt('Lohnpositionen', lpos),
    abschnitt('Aktivitäten', akt),
    abschnitt('Dokumente', docs),
  ].join('\n');
  return { text, titel: `Auskunft Kandidat ${c.nr}`, test: !!t?.isTest || c.isTest };
}

/* ---------- Routen ---------- */

/** Anzeigename der Tabelle im Protokoll. */
const BEREICH: Record<string, string> = { candidate: 'Kandidat', customer: 'Kunde', contact: 'Kontakt' };

export async function datenschutzRoutes(app: FastifyInstance) {
  app.get('/api/datenschutz/einstellungen', async (req): Promise<DatenschutzEinstellungen> => {
    need(req, 'datenschutz.verwalten');
    return withCtx(ctxOf(req.auth), async (tx) => {
      const [t] = await tx.select({ m: tenant.loeschfristMonate }).from(tenant).where(eq(tenant.id, req.auth.tenantId));
      return { loeschfristMonate: t?.m ?? null };
    });
  });

  app.patch('/api/datenschutz/einstellungen', async (req): Promise<DatenschutzEinstellungen> => {
    need(req, 'datenschutz.verwalten');
    const e = DatenschutzEinstellungen.parse(req.body);
    return withCtx(ctxOf(req.auth), async (tx) => {
      await tx.update(tenant).set({ loeschfristMonate: e.loeschfristMonate }).where(sql`${tenant.id} = app_tenant()`);
      await protokoll(tx, req.auth, 'aendern', 'tenant', req.auth.tenantId, ['loeschfristMonate']);
      return e;
    });
  });

  app.get('/api/datenschutz/faellig', async (req): Promise<LoeschZeile[]> => {
    need(req, 'datenschutz.verwalten');
    return withCtx(ctxOf(req.auth), async (tx) => {
      const rows = await tx
        .select({
          id: candidate.id, nr: candidate.nr, nachname: candidate.nachname, vorname: candidate.vorname, filiale: branch.name, loeschenAb: candidate.loeschenAb,
          letzte: sql<string | null>`(SELECT max(${activity.datum})::text FROM ${activity} WHERE ${activity.candidateId} = ${candidate.id})`,
        })
        .from(candidate).innerJoin(branch, eq(branch.id, candidate.branchId))
        .where(and(lte(candidate.loeschenAb, heute()), isNull(candidate.anonymisiertAm)))
        .orderBy(asc(candidate.loeschenAb));
      await filialen(tx, req.auth, true);
      const auf = await aufbewahrung(tx, rows.map((r) => r.id));
      return rows.map((r) => ({
        id: r.id, nr: r.nr, name: `${r.nachname} ${r.vorname}`.trim(), filiale: r.filiale, loeschenAb: r.loeschenAb!,
        letzteAktivitaet: r.letzte ? new Date(r.letzte).toISOString() : null, aufbewahrung: auf.get(r.id) ?? [],
      }));
    });
  });

  app.post('/api/kandidat/:id/loeschfrist', async (req) => {
    need(req, 'datenschutz.verwalten');
    const { id } = IdParam.parse(req.params);
    const { loeschenAb } = LoeschfristInput.parse(req.body);
    return withCtx(ctxOf(req.auth), async (tx) => {
      const r = await tx.update(candidate).set({ loeschenAb, mutiertAm: new Date(), mutiertVisum: req.auth.visum }).where(eq(candidate.id, id)).returning({ id: candidate.id });
      if (!r.length) throw new Problem(404, 'Kandidat nicht gefunden');
      await protokoll(tx, req.auth, 'aendern', 'candidate', id, ['loeschenAb']);
      return { ok: true };
    });
  });

  app.delete('/api/kandidat/:id', async (req) => {
    need(req, 'datenschutz.verwalten');
    const { id } = IdParam.parse(req.params);
    return withCtx(ctxOf(req.auth), async (tx) => {
      await sperreWennAufbewahrung(tx, req.auth, id);
      await tx.delete(candidate).where(eq(candidate.id, id));
      await protokoll(tx, req.auth, 'loeschen', 'candidate', id);
      return { ok: true };
    });
  });

  /** Personendaten entfernen; anonyme Bewerbungen bleiben für die Statistik */
  app.post('/api/kandidat/:id/anonymisieren', async (req) => {
    need(req, 'datenschutz.verwalten');
    const { id } = IdParam.parse(req.params);
    const a = req.auth;
    return withCtx(ctxOf(a), async (tx) => {
      const k = await sperreWennAufbewahrung(tx, a, id);
      if (k.anonym) throw new Problem(409, 'Bereits anonymisiert');
      await tx.update(candidate).set({
        geschlecht: '', nachname: 'Anonymisiert', vorname: '', zusatz: '', strasse: '', hausnr: '', hausnrZusatz: '', land: '', plz: '', ort: '', kanton: '', gemeindeNr: '',
        zusatzadressen: [], geburtsdatum: null, ahvNr: '', ahvKarte: false, nationalitaet: '', bewilligung: '', quellensteuer: false, bewilligungBis: null, einreise: null,
        zwischenverdienst: false, kinder: false, kinderAnzahl: null, alleinerziehend: false, zivilstand: '', zivilstandAb: null, heimatort: '', exportNr: '', internetExport: false,
        mailing: false, kontaktangaben: [], mobilitaet: '', fuehrerausweise: [], status: 'inaktiv', dsgEinwilligung: false, dsgAm: null, dsgVisum: null, externeNr: '',
        mitarbeiterinfo: '', mitarbeiterprofil: '', statusZeitraeume: [], loeschenAb: null, anonymisiertAm: new Date(), anonymisiertVisum: a.visum,
        mutiertAm: new Date(), mutiertVisum: a.visum,
      }).where(eq(candidate.id, id));
      await tx.delete(candidateFoto).where(eq(candidateFoto.candidateId, id));
      await tx.delete(candidateBeruf).where(eq(candidateBeruf.candidateId, id));
      await tx.delete(candidateTeil).where(eq(candidateTeil.candidateId, id));
      await tx.delete(activity).where(eq(activity.candidateId, id));
      await tx.delete(dokument).where(eq(dokument.candidateId, id));
      await tx.update(application).set({ bemerkung: '', quelle: '' }).where(eq(application.candidateId, id));
      const apps = await tx.select({ id: application.id }).from(application).where(eq(application.candidateId, id));
      if (apps.length) await tx.update(applicationVerlauf).set({ bemerkung: '' }).where(inArray(applicationVerlauf.applicationId, apps.map((x) => x.id)));
      await protokoll(tx, a, 'loeschen', 'candidate', id, ['anonymisiert']);
      return { ok: true };
    });
  });

  app.get('/api/kandidat/:id/auskunft', async (req, reply) => {
    need(req, 'datenschutz.verwalten');
    const { id } = IdParam.parse(req.params);
    const a = req.auth;
    const r = await withCtx(ctxOf(a), async (tx) => {
      const x = await auskunftText(tx, a, id);
      await protokoll(tx, a, 'exportieren', 'candidate', id, ['auskunft']);
      return x;
    });
    const pdf = await textPdf({ titel: r.titel, text: r.text, fuss: `${r.titel} · ${datumCh(heute())} · vertraulich`, test: r.test });
    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(`${r.titel} ${heute()}.pdf`)}`)
      .header('cache-control', 'private, no-store')
      .header('x-content-type-options', 'nosniff')
      .send(pdf);
  });

  app.get('/api/protokoll', async (req): Promise<ProtokollZeile[]> => {
    need(req, 'datenschutz.verwalten');
    const f = ProtokollFilter.parse(req.query);
    return withCtx(ctxOf(req.auth), async (tx) => {
      const rows = await tx
        .select({
          id: auditLog.id, am: auditLog.am, visum: auditLog.visum, aktion: auditLog.aktion, tabelle: auditLog.tabelle, datensatzId: auditLog.datensatzId, felder: auditLog.felder,
          kNr: candidate.nr, kName: sql<string | null>`trim(${candidate.nachname} || ' ' || ${candidate.vorname})`, kunde: customer.firma,
          kontakt: sql<string | null>`trim(${contact.nachname} || ' ' || ${contact.vorname})`,
        })
        .from(auditLog)
        .leftJoin(candidate, eq(candidate.id, auditLog.datensatzId))
        .leftJoin(customer, eq(customer.id, auditLog.datensatzId))
        .leftJoin(contact, eq(contact.id, auditLog.datensatzId))
        .where(and(sql`${auditLog.am} >= now() - make_interval(days => ${Number(f.tage)})`, f.datensatz ? eq(auditLog.datensatzId, f.datensatz) : undefined))
        .orderBy(desc(auditLog.am))
        .limit(5000);
      return rows.map((r) => ({
        id: String(r.id), am: r.am.toISOString(), visum: r.visum, aktion: r.aktion, bereich: BEREICH[r.tabelle] ?? r.tabelle, datensatzId: r.datensatzId, felder: r.felder,
        datensatz: r.kNr ? `Kandidat ${r.kNr} ${r.kName}` : r.kunde ? `Kunde ${r.kunde}` : r.kontakt ? `Kontakt ${r.kontakt}` : r.tabelle in BEREICH || r.tabelle.startsWith('candidate.') || r.tabelle.startsWith('customer.') ? 'Gelöschter Datensatz' : '',
      }));
    });
  });
}
