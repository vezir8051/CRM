/* Testdaten (nur erfunden, als Test markiert). Läuft als Eigentümer-Rolle. Leert vorher alle Tabellen. */
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { hashPassword } from '../auth/password';
import { ausduennen } from './demoKlein';
import { gavAbgleichen } from './gav';
import * as s from './schema';

// Seed leert alle Tabellen und legt erfundene Personen an. Mit NODE_ENV=production nur, wenn SEED_ERLAUBT=ja (nur Staging).
if (process.env.NODE_ENV === 'production' && process.env.SEED_ERLAUBT !== 'ja') throw new Error('Seed ist in Produktion gesperrt (nur Staging mit SEED_ERLAUBT=ja).');

const url = process.env.DATABASE_URL_OWNER;
const pw = process.env.SEED_PASSWORD;
if (!url) throw new Error('DATABASE_URL_OWNER fehlt (.env)');
if (!pw || pw.length < 10) throw new Error('SEED_PASSWORD (mind. 10 Zeichen) fehlt in .env');

const pool = new pg.Pool({ connectionString: url });
const db = drizzle(pool, { schema: s });

// Live-Demo: vorhandene Testdaten behalten
if (process.env.SEED_NUR_LEER === 'ja' && (await pool.query('SELECT 1 FROM tenant LIMIT 1')).rowCount) {
  if (process.env.DEMO_KLEIN === 'ja') await ausduennen(pool);
  console.log('Testdaten sind schon da');
  process.exit(0);
}

// Deterministischer Zufall, damit die Testdaten bei jedem Lauf gleich sind
let seed = 42;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;

const NACHNAMEN = ['Ammann', 'Bachmann', 'Baumann', 'Berger', 'Bieri', 'Bühler', 'Egli', 'Fischer', 'Frei', 'Gerber', 'Graf', 'Hofer', 'Huber', 'Kaufmann', 'Keller', 'Koch', 'Kunz', 'Lüthi', 'Marti', 'Meier', 'Moser', 'Müller', 'Roth', 'Schmid', 'Schneider', 'Steiner', 'Suter', 'Weber', 'Widmer', 'Wyss', 'Zbinden', 'Zürcher', 'Bernasconi', 'Rossi', 'Ferrari', 'Rochat', 'Favre', 'Kovačević', 'Krasniqi', 'Silva', 'Pereira', 'Yilmaz', 'Muster'];
const VORNAMEN_M = ['Adrian', 'Beat', 'Daniel', 'David', 'Fabian', 'Lukas', 'Luca', 'Marco', 'Max', 'Nico', 'Pascal', 'Reto', 'Simon', 'Stefan', 'Thomas', 'Urs', 'Arben', 'João'];
const VORNAMEN_F = ['Andrea', 'Anna', 'Corinne', 'Elena', 'Jasmin', 'Julia', 'Laura', 'Lea', 'Melanie', 'Nina', 'Sandra', 'Sarah', 'Selina', 'Vanessa', 'Leonora', 'Ana'];
const ORTE_ZH: [string, string][] = [['8001', 'Zürich'], ['8400', 'Winterthur'], ['8600', 'Dübendorf'], ['8800', 'Thalwil'], ['8640', 'Rapperswil'], ['8302', 'Kloten'], ['8953', 'Dietikon']];
const ORTE_BE: [string, string][] = [['3001', 'Bern'], ['3600', 'Thun'], ['2502', 'Biel/Bienne'], ['3400', 'Burgdorf'], ['3027', 'Bern'], ['4900', 'Langenthal']];
const FIRMA_A = ['Aare', 'Alpen', 'Emme', 'Jura', 'Limmat', 'Linth', 'Reuss', 'Rhein', 'Seeland', 'Thur'];
const FIRMA_B = ['Bau', 'Elektro', 'Gastro', 'Holz', 'Logistik', 'Montage', 'Technik', 'Reinigung'];
const FUNKTIONEN = [['HR-Leiter/in', 'HR'], ['Rekrutierung', 'HR'], ['Geschäftsführer/in', 'Geschäftsleitung'], ['Bauführer/in', 'Bau'], ['Werkstattchef/in', 'Produktion'], ['Lohnbuchhaltung', 'Finanzen']] as const;

const STRASSEN = ['Bahnhofstrasse', 'Dorfstrasse', 'Hauptstrasse', 'Kirchweg', 'Industriestrasse', 'Seestrasse', 'Gartenweg', 'Schulstrasse'];
const NATIONEN = ['Schweiz', 'Schweiz', 'Schweiz', 'Deutschland', 'Italien', 'Portugal', 'Kosovo', 'Spanien'];
const BERUFE = ['Maurer/in', 'Elektroinstallateur/in', 'Logistiker/in', 'Koch/Köchin', 'Schreiner/in', 'Montage-Elektriker/in', 'Bauarbeiter/in', 'Reinigungsfachkraft', 'Kaufmann/Kauffrau', 'Polymechaniker/in', 'Lagermitarbeiter/in', 'Servicefachkraft'];
const iso = (dt: Date) => dt.toISOString().slice(0, 10);
const tel = (i: number) => `000 000 ${String(10 + (i % 90)).padStart(2, '0')} ${String(i % 100).padStart(2, '0')}`;
const mail = (v: string, n: string) => `${v}.${n}`.toLowerCase().normalize('NFD').replace(/[^a-z.]/g, '') + '@example.com';

await pool.query('TRUNCATE mahnung, faktura, fakturaposition, lohnposition, freigabe, dokument, vorlage, rapport, vorschuss, festvermittlung, einsatz, regelwert, application_verlauf, application, vacancy_beruf, vacancy, tenant, branch, app_user, membership, session, login_attempt, user_pref, counter, candidate, candidate_foto, candidate_beruf, customer, contact, activity, saved_search, audit_log, candidate_teil, customer_teil, kostenstelle, lohndaten CASCADE');

const [t] = await db.insert(s.tenant).values({ name: 'Muster Personal AG (Test)', hotline: '000 000 00 00', supportMail: 'support@example.com', isTest: true }).returning();
const tenantId = t!.id;
const [zh, be] = await db.insert(s.branch).values([{ tenantId, name: 'Zürich', kuerzel: 'ZH' }, { tenantId, name: 'Bern', kuerzel: 'BE' }]).returning();

const hash = await hashPassword(pw);
const users = await db.insert(s.appUser).values([
  { email: 'vha@example.com', name: 'Vera Hartmann (Test)', visum: 'VHA', passwordHash: hash },
  { email: 'lbr@example.com', name: 'Luca Brunner (Test)', visum: 'LBR', passwordHash: hash },
  { email: 'sme@example.com', name: 'Sandra Meier (Test)', visum: 'SME', passwordHash: hash },
  { email: 'adm@example.com', name: 'Admin (Test)', visum: 'ADM', passwordHash: hash },
]).returning();
const [vha, lbr, sme, adm] = users as [typeof users[0], typeof users[0], typeof users[0], typeof users[0]];
await db.insert(s.membership).values([
  { tenantId, userId: vha.id, roles: ['berater'], homeBranchId: zh!.id, branchIds: [zh!.id] },
  { tenantId, userId: lbr.id, roles: ['berater'], homeBranchId: be!.id, branchIds: [be!.id] },
  { tenantId, userId: sme.id, roles: ['backoffice'], homeBranchId: zh!.id, branchIds: [] },
  { tenantId, userId: adm.id, roles: ['admin', 'backoffice'], homeBranchId: zh!.id, branchIds: [] },
]);

const auditBy = (visum: string, tage: number) => {
  const d = new Date(Date.now() - tage * 86400000);
  return { erfasstAm: d, erfasstVisum: visum, mutiertAm: d, mutiertVisum: visum };
};

const kandidaten = Array.from({ length: 160 }, (_, i) => {
  const zuerich = i % 3 !== 0;
  const w = rnd() < 0.45;
  const vorname = i === 0 ? 'Max' : pick(w ? VORNAMEN_F : VORNAMEN_M);
  const nachname = i === 0 ? 'Muster' : pick(NACHNAMEN);
  const ausland = i % 25 === 7;
  const [plz, ort] = ausland ? (zuerich ? ['78462', 'Konstanz'] : ['68300', 'Saint-Louis']) : pick(zuerich ? ORTE_ZH : ORTE_BE);
  const berater = zuerich ? vha : lbr;
  const nation = i === 0 ? 'Schweiz' : pick(NATIONEN);
  const geb = new Date(1965 + Math.floor(rnd() * 40), Math.floor(rnd() * 12), 1 + Math.floor(rnd() * 28));
  const verf = pick(['Verfügbar', 'Verfügbar', 'Im Einsatz', 'Nicht verfügbar'] as const);
  return {
    tenantId, branchId: (zuerich ? zh : be)!.id, nr: 7001 + i, geschlecht: w ? 'weiblich' : 'männlich', nachname, vorname,
    strasse: pick(STRASSEN), hausnr: String(1 + Math.floor(rnd() * 80)), land: ausland ? (zuerich ? 'Deutschland' : 'Frankreich') : 'Schweiz', plz, ort, kanton: ausland ? '' : zuerich ? 'ZH' : 'BE',
    geburtsdatum: iso(geb), nationalitaet: nation, bewilligung: nation === 'Schweiz' ? 'CH' : pick(['B', 'C', 'C', 'L'] as const),
    zivilstand: pick(['ledig', 'verheiratet', 'ledig', 'geschieden'] as const), spracheDok: 'Deutsch', lohnabrechnungPer: 'E-Mail',
    kontaktangaben: [{ art: 'Mobile' as const, kontakt: tel(i), bemerkung: '' }, { art: 'E-Mail' as const, kontakt: mail(vorname, nachname), bemerkung: '' }],
    fuehrerausweise: rnd() < 0.7 ? ['B' as const] : [],
    statusZeitraeume: [{ status: verf, von: iso(new Date(Date.now() - Math.floor(rnd() * 60) * 86400000)), bis: '' }],
    mitarbeiterinfo: 'Testdaten: erfundene Person.',
    dsgEinwilligung: rnd() < 0.6, dsgAm: null as Date | null, dsgVisum: null as string | null,
    status: rnd() < 0.85 ? 'aktiv' : 'inaktiv', beraterId: berater.id, isTest: true,
    ...auditBy(berater.visum, Math.floor(rnd() * 400)),
  };
}).map((k) => (k.dsgEinwilligung ? { ...k, dsgAm: k.erfasstAm, dsgVisum: k.erfasstVisum } : k));
const cands = await db.insert(s.candidate).values(kandidaten).returning({ id: s.candidate.id, branchId: s.candidate.branchId });
await db.insert(s.candidateBeruf).values(
  cands.flatMap((c, i) =>
    Array.from({ length: 1 + (i % 2) }, (_, j) => ({
      tenantId, candidateId: c.id, beruf: BERUFE[(i + j * 5) % BERUFE.length]!, erlernt: j === 0, faehigkeitsausweis: j === 0 && i % 3 === 0, erwuenscht: true, ...auditBy('VHA', 30),
    })),
  ),
);

const firmen = Array.from({ length: 36 }, (_, i) => {
  const zuerich = i % 3 !== 0;
  const [plz, ort] = pick(zuerich ? ORTE_ZH : ORTE_BE);
  const berater = zuerich ? vha : lbr;
  return {
    tenantId, branchId: (zuerich ? zh : be)!.id, nr: 70000101 + i, firma: `${FIRMA_A[i % FIRMA_A.length]} ${FIRMA_B[(i * 3) % FIRMA_B.length]} Muster AG`,
    strasse: pick(STRASSEN), hausnr: String(1 + Math.floor(rnd() * 120)), land: 'Schweiz', plz, ort, kanton: zuerich ? 'ZH' : 'BE',
    branchen: [FIRMA_B[(i * 3) % FIRMA_B.length]!], dienstleistungen: i % 2 ? ['Temporär' as const] : ['Temporär' as const, 'Festanstellung' as const],
    kategorie: pick(['A', 'B', 'C'] as const), fakturaPer: 'E-Mail', mahnungPer: 'Post',
    telefon: tel(200 + i), email: `info${i + 1}@example.com`, status: rnd() < 0.9 ? 'aktiv' : 'inaktiv', beraterId: berater.id, isTest: true,
    ...auditBy(berater.visum, Math.floor(rnd() * 800)),
  };
});
const custs = await db.insert(s.customer).values(firmen).returning({ id: s.customer.id, branchId: s.customer.branchId });

let kontaktNr = 1;
const kontakte = custs.flatMap((c, i) =>
  Array.from({ length: 1 + (i % 4) }, () => {
    const w = rnd() < 0.5;
    const vorname = pick(w ? VORNAMEN_F : VORNAMEN_M);
    const nachname = pick(NACHNAMEN);
    const [funktion, abteilung] = pick(FUNKTIONEN);
    return { tenantId, customerId: c.id, nr: kontaktNr++, anrede: w ? 'Frau' : 'Herr', nachname, vorname, funktion, abteilung, zustaendigkeit: abteilung, adressatFuer: abteilung === 'Finanzen' ? ['Rechnungen'] : abteilung === 'HR' ? ['Rapporte'] : [], telefon: tel(500 + kontaktNr), handy: tel(700 + kontaktNr), email: mail(vorname, nachname), isTest: true, ...auditBy('VHA', 100) };
  }),
);
const kons = await db.insert(s.contact).values(kontakte).returning({ id: s.contact.id, customerId: s.contact.customerId });

const HEUTE = new Date();
HEUTE.setHours(10, 0, 0, 0);
const vis = (b: string) => (b === zh!.id ? 'VHA' : 'LBR');
const aktivitaeten = [
  ...cands.slice(0, 20).map((c, i) => ({
    branchId: c.branchId, candidateId: c.id, art: pick(['Telefon', 'E-Mail', 'Sonstiges'] as const), datum: new Date(Date.now() - i * 3600000 * 7),
    kurzinfo: 'Testeintrag: Verfügbarkeit besprochen', ...auditBy(vis(c.branchId), 0),
  })),
  ...cands.slice(0, 8).map((c, i) => ({
    branchId: c.branchId, candidateId: c.id, art: 'Sonstiges', datum: new Date(Date.now() - i * 86400000),
    kurzinfo: 'Testeintrag: Zeugnisse nachfordern', faelligAm: new Date(HEUTE.getTime() + (i - 2) * 86400000), erledigt: i % 4 === 3,
    ...auditBy(vis(c.branchId), 0),
  })),
  ...custs.slice(0, 12).map((c, i) => ({
    branchId: c.branchId, customerId: c.id, art: pick(['Telefon', 'E-Mail'] as const), datum: new Date(Date.now() - i * 3600000 * 11),
    kurzinfo: 'Testeintrag: Bedarf für nächsten Monat', ...auditBy(vis(c.branchId), 0),
  })),
  // Kandidat und Kunde zusammen (gleiche Filiale), teils als To Do
  ...custs.slice(0, 6).flatMap((k, i) => {
    const c = cands.find((x, n) => n >= 20 + i * 3 && x.branchId === k.branchId);
    return c ? [{
      branchId: k.branchId, candidateId: c.id, customerId: k.id, art: i % 2 ? 'Telefon' : 'Einsatz', datum: new Date(Date.now() - i * 3600000 * 5),
      kurzinfo: i % 2 ? 'Testeintrag: Rückmeldung Vorstellung' : 'Testeintrag: Einsatz besprochen',
      ...(i < 3 ? { faelligAm: new Date(HEUTE.getTime() + i * 86400000) } : {}), ...auditBy(vis(k.branchId), 0),
    }] : [];
  }),
];
await db.insert(s.activity).values(aktivitaeten.map((a, i) => ({ tenantId, nr: i + 1, ...a })));

// Teil 2b: einige Unteransichten mit Testinhalten (keine Lohn- und Bankdaten)
await db.insert(s.candidateTeil).values(
  cands.slice(0, 40).flatMap((c, i) => [
    { tenantId, candidateId: c.id, teil: 'qualifikationen', daten: { sprachen: [{ sprache: 'Deutsch', muendlich: pick(['Muttersprache', 'C1', 'B2']), schriftlich: pick(['C1', 'B2', 'B1']) }, ...(i % 3 ? [] : [{ sprache: 'Englisch', muendlich: 'B1', schriftlich: 'A2' }])] }, ...auditBy('VHA', 20) },
    { tenantId, candidateId: c.id, teil: 'werdegang', daten: { stationen: [{ von: '2019-03-01', bis: '2024-06-30', firma: `${pick(FIRMA_A)} ${pick(FIRMA_B)} Muster AG`, taetigkeit: BERUFE[i % BERUFE.length], referenz: '', beschrieb: 'Testdaten' }], pensumVon: 80, pensumBis: 100 }, ...auditBy('VHA', 20) },
  ]),
);
await db.insert(s.kostenstelle).values(custs.slice(0, 12).map((c, i) => ({ tenantId, customerId: c.id, bezeichnung: `KST ${100 + i}`, adresse: 'Testadresse', ...auditBy('VHA', 50) })));

// Schritt 4: Vakanzen, Berufe, Bewerbungen (mit Verlauf)
const kst = await db.select({ id: s.kostenstelle.id, customerId: s.kostenstelle.customerId }).from(s.kostenstelle);
const vakDaten = custs.slice(0, 24).flatMap((c, i) =>
  Array.from({ length: 1 + (i % 2) }, (_, j) => {
    const beruf = BERUFE[(i * 2 + j) % BERUFE.length]!;
    const art = pick(['Temporär', 'Temporär', 'Temporär mit Übernahme (T+H)', 'Festanstellung'] as const);
    const status = i % 8 === 5 ? 'Archiviert' : i % 7 === 3 ? 'Besetzt' : 'Offen';
    return {
      c, beruf, art,
      werte: {
        tenantId, branchId: c.branchId, customerId: c.id, datum: iso(new Date(Date.now() - (i * 3 + j) * 86400000)), bezeichnung: `${beruf} (Test)`,
        kostenstelleId: kst.find((k) => k.customerId === c.id)?.id ?? null, stellenantritt: iso(new Date(Date.now() + (14 + i) * 86400000)),
        stellenbeschrieb: 'Testdaten: erfundene Stelle.', anforderungsprofil: 'Testdaten: Berufserfahrung, Deutsch B1.', herkunft: pick(['Kundenanfrage', 'Akquisition'] as const), art, status,
        beraterId: c.branchId === zh!.id ? vha.id : lbr.id, contactId: kons.find((k) => k.customerId === c.id)?.id ?? null,
        bemerkungIntern: i % 3 === 0 ? 'Testeintrag: Kunde wünscht Rückruf' : '', isTest: true, ...auditBy(c.branchId === zh!.id ? 'VHA' : 'LBR', i * 3 + j),
      },
    };
  }),
);
const vaks = await db.insert(s.vacancy).values(vakDaten.map((v, i) => ({ ...v.werte, nr: 5001 + i }))).returning({ id: s.vacancy.id });
await db.insert(s.vacancyBeruf).values(vakDaten.map((v, i) => ({
  tenantId, vacancyId: vaks[i]!.id, beruf: v.beruf, prio: '1', temp: v.art !== 'Festanstellung', th: v.art.includes('T+H'), fest: v.art !== 'Temporär', ...auditBy('VHA', 0),
})));
const STATI = ['Entscheid noch offen', 'Entscheid noch offen', 'positiver Entscheid', 'negativer Entscheid', 'Absage Kunde', 'Absage Kandidat', 'anderes Ergebnis'] as const;
let bewNr = 1;
const bewerbungen = vakDaten.flatMap((v, i) => {
  if (v.werte.status !== 'Offen' && v.werte.status !== 'Besetzt') return [];
  const passend = kandidaten.map((k, n) => ({ k, n })).filter(({ k, n }) => k.dsgEinwilligung && cands[n]!.branchId === v.c.branchId).slice(i * 2, i * 2 + 1 + (i % 3));
  return passend.map(({ k, n }, j) => ({
    tenantId, branchId: v.c.branchId, nr: bewNr++, datum: iso(new Date(Date.now() - (i + j) * 86400000)), candidateId: cands[n]!.id, vacancyId: vaks[i]!.id,
    customerId: v.c.id, contactId: v.werte.contactId, art: j === 2 ? 'Vorstellung' : 'Bewerbung', status: STATI[(i + j) % STATI.length]!,
    quelle: (i + j) % 3 === 0 ? 'Homepage' : pick(['E-Mail', 'Telefon', 'Persönlich'] as const), bemerkung: (i + j) % 3 === 0 ? 'Testeintrag: über Formular' : '',
    isTest: true, ...auditBy(k.erfasstVisum, i + j),
  }));
});
const bews = await db.insert(s.application).values(bewerbungen).returning({ id: s.application.id, status: s.application.status, v: s.application.erfasstVisum });
await db.insert(s.applicationVerlauf).values(bews.map((b) => ({ tenantId, applicationId: b.id, status: b.status, bemerkung: 'erfasst', visum: b.v })));

// Schritt 5: Regelwerk. Nur amtliche Bundessätze mit Quelle (Fedlex, Fassung 1.1.2026). Alles andere bleibt leer, bis es erfasst ist.
const FEDLEX = 'Fedlex, konsolidierte Fassung 1.1.2026';
const P27 = 'Für 1.1.2027 sind auf Fedlex Änderungen angekündigt: vor diesem Datum prüfen und neuen Eintrag mit «gültig ab» erfassen.';
const regel = (schluessel: string, wert: number | null, quelle: string, bemerkung: string) => ({
  tenantId, schluessel, gav: '', wert, quelle, gueltigAb: '2026-01-01', bemerkung, ...auditBy('ADM', 30),
});
const LEER = 'Noch nicht erfasst. Satz aus Versicherungsvertrag, Ausgleichskasse oder GAV eintragen.';
await db.insert(s.regelwert).values([
  regel('ahv', 5.3, `AHVG Art. 5 und 13 (4.35 %), IVG Art. 3 (0.7 %), EOG Art. 27 / EOV Art. 36 (0.25 %); ${FEDLEX}`, `Arbeitgeberanteil AHV/IV/EO (Arbeitnehmer gleich viel). ${P27}`),
  regel('alv', 1.1, `AVIG Art. 3 (2.2 %, je zur Hälfte); ${FEDLEX}`, `Arbeitgeberanteil bis zum Höchstbetrag des versicherten Verdienstes nach UVG. ${P27}`),
  regel('ferien', 8.33, `OR Art. 329a (mind. 4 Wochen = 4/48); ${FEDLEX}`, 'Gesetzliches Minimum. Bis zum 20. Altersjahr 5 Wochen = 10.64 %. Ein GAV kann mehr vorsehen.'),
  ...['feiertag', 'dreizehnter', 'suva', 'ktg', 'bvg', 'fak', 'gemeinkosten'].map((k) => regel(k, null, '', LEER)),
]);

// Schritt 5: Vorlagen (Mustertexte nur für Tests)
const HINWEIS = 'MUSTERTEXT FÜR TESTS - kein rechtsgültiger Vertrag. Die Vorlage muss durch eine Fachperson erstellt werden (Inhalt nach AVG Art. 19 und 22).';
const vl = (name: string, typ: string, fuer: string, inhalt: string) => ({ tenantId, name, typ, fuer, sprache: 'Deutsch', inhalt: `${HINWEIS}\n\n${inhalt}`, isTest: true, ...auditBy('ADM', 30) });
await db.insert(s.vorlage).values([
  vl('Einsatzvertrag (Test)', 'Einsatzvertrag', 'einsatz', 'Einsatzvertrag Nr. {{einsatz.nr}}\n\nZwischen {{firma.name}}, Filiale {{filiale.name}}, und {{kandidat.anrede}} {{kandidat.vorname}} {{kandidat.nachname}}, {{kandidat.adresse}}, {{kandidat.plzort}}\n\nEinsatzbetrieb: {{kunde.firma}}, {{kunde.adresse}}, {{kunde.plzort}}\nEinsatz als: {{einsatz.als}}\nBeginn: {{einsatz.ab}}   Voraussichtliches Ende: {{einsatz.ende}}\nArbeitsort: {{einsatz.arbeitsort}}\nArbeitszeit: {{einsatz.arbeitszeit}}\nGAV: {{einsatz.gav}}\n\nLohn pro Stunde (CHF)\nBasislohn: {{einsatz.basislohn}}\nFerien: {{einsatz.ferien}}\nFeiertag: {{einsatz.feiertag}}\n13. Monat: {{einsatz.dreizehnter}}\nBruttolohn: {{einsatz.bruttolohn}}\n\nMelden bei: {{einsatz.meldenBei}}\n\nOrt, Datum: {{heute}}\n\n\nUnterschrift Verleiher                Unterschrift Arbeitnehmer/in'),
  vl('Beibrief Einsatzvertrag (Test)', 'Beibrief Einsatzvertrag', 'einsatz', '{{kandidat.anrede}} {{kandidat.vorname}} {{kandidat.nachname}}\n{{kandidat.adresse}}\n{{kandidat.plzort}}\n\n{{heute}}\n\nIhr Einsatz bei {{kunde.firma}}\n\nGuten Tag\n\nBeiliegend erhalten Sie den Einsatzvertrag Nr. {{einsatz.nr}}. Bitte melden Sie sich am {{einsatz.ab}} bei {{einsatz.meldenBei}}.\n\nFreundliche Grüsse\n{{berater.name}}'),
  vl('Leihvertrag (Test)', 'Leihvertrag', 'einsatz', 'Verleihvertrag zum Einsatz Nr. {{einsatz.nr}}\n\nVerleiher: {{firma.name}}, Filiale {{filiale.name}}\nEinsatzbetrieb: {{kunde.firma}}, {{kunde.adresse}}, {{kunde.plzort}}\n\nArbeitnehmer/in: {{kandidat.vorname}} {{kandidat.nachname}}\nEinsatz als: {{einsatz.als}}\nBeginn: {{einsatz.ab}}   Voraussichtliches Ende: {{einsatz.ende}}\nArbeitsort: {{einsatz.arbeitsort}}\nArbeitszeit: {{einsatz.arbeitszeit}}\nTarif pro Stunde (CHF, exkl. MwSt.): {{einsatz.tarif}}\nZuständige Person: {{kontakt.name}}\n\nOrt, Datum: {{heute}}\n\n\nUnterschrift Verleiher                Unterschrift Einsatzbetrieb'),
  vl('Beibrief Leihvertrag (Test)', 'Beibrief Leihvertrag', 'einsatz', '{{kunde.firma}}\n{{kunde.adresse}}\n{{kunde.plzort}}\n\n{{heute}}\n\nVerleihvertrag {{kandidat.vorname}} {{kandidat.nachname}}\n\nGuten Tag\n\nBeiliegend erhalten Sie den Verleihvertrag zum Einsatz Nr. {{einsatz.nr}}. Bitte senden Sie uns ein unterschriebenes Exemplar zurück.\n\nFreundliche Grüsse\n{{berater.name}}'),
  vl('Vermittlungsbestätigung Kunde (Test)', 'Vermittlungsbestätigung Kunde', 'festvermittlung', '{{kunde.firma}}\n{{fest.fakturaadresse}}\n\n{{heute}}\n\nVermittlung Nr. {{fest.nr}}: {{kandidat.vorname}} {{kandidat.nachname}}\n\nStellenantritt: {{fest.stellenantritt}} als {{fest.als}}\nJahresgehalt: CHF {{fest.jahresgehalt}}\nHonorar: CHF {{fest.honorar}}\nZusatzkosten: CHF {{fest.zusatzkosten}}\nTotal exkl. MwSt.: CHF {{fest.total}}\n\nGarantie: {{fest.garantie}}\n\nFreundliche Grüsse\n{{berater.name}}'),
  vl('Vermittlungsbestätigung Kandidat (Test)', 'Vermittlungsbestätigung Kandidat', 'festvermittlung', '{{kandidat.vorname}} {{kandidat.nachname}}\n\n{{heute}}\n\nIhre neue Stelle\n\nGuten Tag\n\nWir bestätigen Ihren Stellenantritt bei {{kunde.firma}} am {{fest.stellenantritt}} als {{fest.als}}. Für die Vermittlung entstehen Ihnen keine Kosten.\n\nFreundliche Grüsse\n{{berater.name}}'),
  vl('Brief Kandidat (Test)', 'Brief', 'kandidat', '{{kandidat.anrede}} {{kandidat.vorname}} {{kandidat.nachname}}\n{{kandidat.adresse}}\n{{kandidat.plzort}}\n\n{{heute}}\n\nGuten Tag\n\n[Text]\n\nFreundliche Grüsse\n{{berater.name}}\n{{filiale.name}}'),
  vl('Brief Kunde (Test)', 'Brief', 'kunde', '{{kunde.firma}}\n{{kunde.adresse}}\n{{kunde.plzort}}\n\n{{heute}}\n\nGuten Tag\n\n[Text]\n\nFreundliche Grüsse\n{{berater.name}}\n{{filiale.name}}'),
  vl('Brief zuständige Person (Test)', 'Brief', 'kontakt', '{{kunde.firma}}\n{{kontakt.anrede}} {{kontakt.vorname}} {{kontakt.nachname}}\n{{kunde.adresse}}\n{{kunde.plzort}}\n\n{{heute}}\n\nGuten Tag {{kontakt.anrede}} {{kontakt.nachname}}\n\n[Text]\n\nFreundliche Grüsse\n{{berater.name}}'),
]);

// Schritt 5: Einsätze mit Rapporten, Festvermittlungen, Vorschüsse (alles Test)
const SAETZE = { ahv: 5.3, alv: 1.1, ferien: 8.33 };
const QUELLEN = { ahv: 'Regelwerk (AHVG/IVG/EOG)', alv: 'Regelwerk (AVIG Art. 3)', ferien: 'Regelwerk (OR Art. 329a)' };
const montag = (wochenZurueck: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - wochenZurueck * 7);
  return iso(d);
};
const einsatzDaten = custs.slice(0, 14).map((c, i) => {
  const n = cands.findIndex((k, j) => k.branchId === c.branchId && j >= i * 3);
  const cand = cands[n < 0 ? 0 : n]!;
  const basis = 26 + (i % 6) * 1.5;
  const zh0 = c.branchId === zh!.id;
  const vorbei = i % 5 === 4;
  return {
    tenantId, branchId: c.branchId, nr: 9001 + i, customerId: c.id, candidateId: cand.id, ab: montag(8 + i),
    endeVoraussichtlich: vorbei ? montag(1) : i % 3 === 0 ? '' : iso(new Date(Date.now() + (30 + i * 7) * 86400000)),
    einsatzAls: BERUFE[i % BERUFE.length]!, einsatzdauer: i % 3 === 0 ? 'unbefristet' : 'befristet', contactId: kons.find((k) => k.customerId === c.id)?.id ?? null,
    meldenBei: 'Empfang (Test)', plz: zh0 ? '8001' : '3001', arbeitsort: zh0 ? 'Zürich' : 'Bern', kanton: zh0 ? 'ZH' : 'BE', arbeitszeit: 'Mo-Fr 07:00-16:30',
    beschaeftigungsgrad: 100, kalkulation: { basislohn: basis, tarif: Math.round(basis * (1.55 + (i % 4) * 0.05) * 100) / 100, saetze: SAETZE, quellen: QUELLEN, kumuliert: false },
    spesen: i % 2 ? [{ lohnart: 'Verpflegung', anzahl: 1, ansatzMa: 15, ansatzKu: 15, einheit: 'Tag' }] : [],
    beraterId: zh0 ? vha.id : lbr.id, beraterAnteil: 100, signatur: (['offen', 'angefordert', 'unterschrieben'] as const)[i % 3]!, isTest: true,
    ...auditBy(zh0 ? 'VHA' : 'LBR', 56 + i * 7),
  };
});
const einsaetze = await db.insert(s.einsatz).values(einsatzDaten.map((e) => ({ ...e, endeVoraussichtlich: e.endeVoraussichtlich || null }))).returning({ id: s.einsatz.id });
await db.insert(s.rapport).values(einsatzDaten.flatMap((_e, i) =>
  Array.from({ length: 3 + (i % 4) }, (_, w) => {
    const std = 38 + ((i + w) % 5);
    return { tenantId, einsatzId: einsaetze[i]!.id, datum: montag(w + 1), kommission: w % 2 ? '' : `Baustelle ${i + 1} (Test)`, stundenMa: std, stundenKu: std, ...auditBy('SME', w * 7) };
  }),
));
let aktNr = aktivitaeten.length;
await db.insert(s.activity).values(einsatzDaten.map((e) => ({
  tenantId, branchId: e.branchId, nr: ++aktNr, art: 'Einsatz', datum: e.erfasstAm, kurzinfo: `Einsatz ${e.nr} als ${e.einsatzAls} (Test)`, text: '',
  candidateId: e.candidateId, customerId: e.customerId, contactId: e.contactId, erfasstVisum: e.erfasstVisum, mutiertVisum: e.mutiertVisum, erfasstAm: e.erfasstAm, mutiertAm: e.mutiertAm,
})));
const festDaten = custs.slice(2, 8).map((c, i) => {
  const n = cands.findIndex((k, j) => k.branchId === c.branchId && j >= 60 + i * 2);
  const zh0 = c.branchId === zh!.id;
  const monat = 5800 + i * 400;
  return {
    tenantId, branchId: c.branchId, nr: 3001 + i, datum: iso(new Date(Date.now() - (5 + i * 9) * 86400000)), art: i === 3 ? 'Übernahme aus Temporäreinsatz' : 'Festvermittlung',
    customerId: c.id, firma: '', adresse: '', fakturaadresse: '', candidateId: cands[n < 0 ? 1 : n]!.id, contactId: kons.find((k) => k.customerId === c.id)?.id ?? null,
    stellenantritt: iso(new Date(Date.now() + (20 + i * 10) * 86400000)), stellenantrittAls: `${BERUFE[(i + 3) % BERUFE.length]} (Test)`,
    honorar: [{ bezeichnung: 'Honorar', anzahl: 13, ansatz: monat, prozent: 15 + (i % 3) * 2.5, betrag: null }], zusatzkosten: i % 2 ? 250 : null,
    garantie: 'Testtext: Garantieregelung gemäss Vereinbarung.', beraterId: zh0 ? vha.id : lbr.id, beraterAnteil: 100, retour: i === 4, isTest: true,
    ...auditBy(zh0 ? 'VHA' : 'LBR', 5 + i * 9),
  };
});
await db.insert(s.festvermittlung).values(festDaten);
await db.insert(s.vorschuss).values(einsatzDaten.slice(0, 3).map((e, i) => ({
  tenantId, branchId: e.branchId, nr: 1 + i, candidateId: e.candidateId, einsatzId: einsaetze[i]!.id, datum: montag(i), guthaben: 1200 + i * 150,
  auszahlung: 300 + i * 100, art: i === 2 ? 'Spesenvorschuss' : 'Lohnvorschuss', spesen: i === 2 ? 80 : null, bank: i !== 1, bemerkung: 'Testeintrag', ...auditBy('SME', i * 4),
})));

// Mahnwesen: erfundene Test-Fakturen (älter, offen) und Mahnaktionen dazu
const tageZurueck = (n: number) => iso(new Date(Date.now() - n * 86400000));
const fakDaten = Array.from({ length: 12 }, (_x, i) => {
  const c = custs[i % 6]!;
  const alter = 40 + i * 17;
  return {
    tenantId, branchId: c.branchId, nr: 60001 + i, customerId: c.id, datum: tageZurueck(alter), faelligAm: tageZurueck(alter - 30),
    betrag: Math.round((1850.4 + i * 733.15) * 100) / 100, status: i % 4 === 3 ? 'bezahlt' : 'offen', isTest: true, ...auditBy('SME', alter),
  };
});
const faks = await db.insert(s.faktura).values(fakDaten).returning();
const offene = faks.filter((f) => f.status === 'offen');
const mahnDaten = offene.flatMap((f, i) => {
  const ueberfaellig = Math.round((Date.now() - new Date(f.faelligAm).getTime()) / 86400000);
  const stufen = Math.min(3, Math.max(1, Math.floor(ueberfaellig / 30)));
  return Array.from({ length: stufen }, (_y, st) => {
    const tage = Math.max(1, ueberfaellig - 10 - st * 30);
    const post = (i + st) % 2 === 0;
    return {
      tenantId, branchId: f.branchId, customerId: f.customerId, datum: tageZurueck(tage), stufe: st + 1, versandart: post ? 'Post' : 'E-Mail',
      empfaenger: post ? 'Buchhaltung, Fakturaadresse (Test)' : 'buchhaltung@example.com',
      fakturen: [{ id: f.id, nr: f.nr, datum: f.datum, faelligAm: f.faelligAm, offen: f.betrag }],
      details: `Testeintrag: ${st + 1}. Mahnung, Zahlungsfrist 10 Tage.${st === 2 ? ' Letzte Mahnung vor Inkasso.' : ''}`, isTest: true, ...auditBy('SME', tage),
    };
  });
});
await db.insert(s.mahnung).values(mahnDaten);

await db.insert(s.counter).values([
  { tenantId, art: 'vakanz', wert: 5000 + vaks.length },
  { tenantId, art: 'bewerbung', wert: bewNr - 1 },
  { tenantId, art: 'kandidat', wert: 7000 + kandidaten.length },
  { tenantId, art: 'kunde', wert: 70000100 + firmen.length },
  { tenantId, art: 'kontakt', wert: kontaktNr - 1 },
  { tenantId, art: 'aktivitaet', wert: aktNr },
  { tenantId, art: 'einsatz', wert: 9000 + einsatzDaten.length },
  { tenantId, art: 'festvermittlung', wert: 3000 + festDaten.length },
  { tenantId, art: 'vorschuss', wert: 3 },
  { tenantId, art: 'faktura', wert: 60000 + fakDaten.length },
  { tenantId, art: 'freigabe', wert: 0 },
]);

// Löschkonzept: Standardfrist 24 Monate ist ein TESTWERT (keine Empfehlung); einige Fristen sind abgelaufen
await pool.query('UPDATE tenant SET loeschfrist_monate = 24 WHERE id = $1', [tenantId]);
await pool.query("UPDATE candidate SET loeschen_ab = (erfasst_am + interval '24 months')::date WHERE tenant_id = $1", [tenantId]);
await pool.query(`UPDATE candidate SET loeschen_ab = current_date - (nr % 40) WHERE id IN (
  (SELECT id FROM candidate c WHERE tenant_id = $1 AND NOT EXISTS (SELECT 1 FROM einsatz e WHERE e.candidate_id = c.id) AND NOT EXISTS (SELECT 1 FROM festvermittlung f WHERE f.candidate_id = c.id) AND NOT EXISTS (SELECT 1 FROM vorschuss v WHERE v.candidate_id = c.id) ORDER BY nr DESC LIMIT 6)
  UNION (SELECT candidate_id FROM einsatz WHERE tenant_id = $1 ORDER BY nr LIMIT 2))`, [tenantId]);

console.log(`Testdaten: ${kandidaten.length} Kandidaten, ${firmen.length} Kunden, ${kontakte.length} Kontakte, 4 Benutzer (vha, lbr, sme, adm @example.com)`);
await gavAbgleichen(pool);
if (process.env.DEMO_KLEIN === 'ja') await ausduennen(pool);
await pool.end();
