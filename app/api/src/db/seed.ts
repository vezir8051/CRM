/* Testdaten (nur erfunden, als Test markiert). Läuft als Eigentümer-Rolle. Leert vorher alle Tabellen. */
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { hashPassword } from '../auth/password';
import * as s from './schema';

const url = process.env.DATABASE_URL_OWNER;
const pw = process.env.SEED_PASSWORD;
if (!url) throw new Error('DATABASE_URL_OWNER fehlt (.env)');
if (!pw || pw.length < 10) throw new Error('SEED_PASSWORD (mind. 10 Zeichen) fehlt in .env');

const pool = new pg.Pool({ connectionString: url });
const db = drizzle(pool, { schema: s });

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

await pool.query('TRUNCATE application_verlauf, application, vacancy_beruf, vacancy, tenant, branch, app_user, membership, session, login_attempt, user_pref, counter, candidate, candidate_foto, candidate_beruf, customer, contact, activity, saved_search, audit_log, candidate_teil, customer_teil, kostenstelle, lohndaten CASCADE');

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

await db.insert(s.counter).values([
  { tenantId, art: 'vakanz', wert: 5000 + vaks.length },
  { tenantId, art: 'bewerbung', wert: bewNr - 1 },
  { tenantId, art: 'kandidat', wert: 7000 + kandidaten.length },
  { tenantId, art: 'kunde', wert: 70000100 + firmen.length },
  { tenantId, art: 'kontakt', wert: kontaktNr - 1 },
  { tenantId, art: 'aktivitaet', wert: aktivitaeten.length },
]);

console.log(`Testdaten: ${kandidaten.length} Kandidaten, ${firmen.length} Kunden, ${kontakte.length} Kontakte, 4 Benutzer (vha, lbr, sme, adm @example.com)`);
await pool.end();
