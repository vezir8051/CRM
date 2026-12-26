/* Datenbankschema Schritt 1. Fachtabellen tragen tenant_id (RLS) und Erfassung/Mutation mit Visum. */
import { sql } from 'drizzle-orm';
import { type AnyPgColumn, bigserial, boolean, customType, date, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import type { Honorarzeile, Kalkulation, Kontaktangabe, Spesenzeile, StatusZeitraum, Zusatzadresse } from '@crm/shared';

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });
const d = (name: string) => date(name, { mode: 'string' });
const t = (name: string) => text(name).notNull().default('');
const b = (name: string) => boolean(name).notNull().default(false);

const id = () => uuid('id').primaryKey().default(sql`gen_random_uuid()`);
const tenantId = () => uuid('tenant_id').notNull().references(() => tenant.id);
const now = (name: string) => timestamp(name, { withTimezone: true }).notNull().defaultNow();

/** Erfassungsdatum/Visum und Mutationsdatum/Visum */
const audit = {
  erfasstAm: now('erfasst_am'),
  erfasstVisum: text('erfasst_visum').notNull(),
  mutiertAm: now('mutiert_am'),
  mutiertVisum: text('mutiert_visum').notNull(),
};

/* ---------- Mandant, Filialen, Benutzer (Anmeldung) ---------- */

export const tenant = pgTable('tenant', {
  id: id(),
  name: text('name').notNull(),
  hotline: text('hotline').notNull().default(''),
  supportMail: text('support_mail').notNull().default(''),
  /** Löschkonzept: Standardfrist für neue Kandidaten in Monaten ab Erfassung (leer = Frist pro Datensatz von Hand) */
  loeschfristMonate: integer('loeschfrist_monate'),
  isTest: boolean('is_test').notNull().default(false),
  erstelltAm: now('erstellt_am'),
});

export const branch = pgTable('branch', {
  id: id(),
  tenantId: tenantId(),
  name: text('name').notNull(),
  kuerzel: text('kuerzel').notNull(),
});

export const appUser = pgTable('app_user', {
  id: id(),
  email: text('email').notNull(),
  name: text('name').notNull(),
  /** Kürzel, z. B. «VHA» */
  visum: text('visum').notNull(),
  passwordHash: text('password_hash').notNull(),
  aktiv: boolean('aktiv').notNull().default(true),
  erstelltAm: now('erstellt_am'),
  /** Wer das Konto angelegt und zuletzt geändert hat (leer = von der Einrichtung oder aus der Zeit davor) */
  erfasstVisum: text('erfasst_visum').notNull().default(''),
  mutiertAm: now('mutiert_am'),
  mutiertVisum: text('mutiert_visum').notNull().default(''),
}, (t) => [uniqueIndex('app_user_email_uq').on(sql`lower(${t.email})`)]);

/** Mitgliedschaft eines Benutzers in einem Mandanten mit Rollen und Filialbereich */
export const membership = pgTable('membership', {
  tenantId: tenantId(),
  userId: uuid('user_id').notNull().references(() => appUser.id),
  roles: text('roles').array().notNull(),
  /** Stammfiliale (für neue Datensätze) */
  homeBranchId: uuid('home_branch_id').notNull().references(() => branch.id),
  /** leer = alle Filialen des Mandanten */
  branchIds: uuid('branch_ids').array().notNull().default(sql`'{}'::uuid[]`),
}, (t) => [primaryKey({ columns: [t.tenantId, t.userId] })]);

export const session = pgTable('session', {
  /** SHA-256 des Cookie-Werts; der Klartext liegt nur im Browser */
  idHash: text('id_hash').primaryKey(),
  userId: uuid('user_id').notNull().references(() => appUser.id),
  tenantId: uuid('tenant_id').notNull().references(() => tenant.id),
  erstelltAm: now('erstellt_am'),
  letzteAktivitaet: now('letzte_aktivitaet'),
  laeuftAbAm: timestamp('laeuft_ab_am', { withTimezone: true }).notNull(),
});

export const loginAttempt = pgTable('login_attempt', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  userId: uuid('user_id').references(() => appUser.id),
  ok: boolean('ok').notNull(),
  am: now('am'),
  /** Nur bei Fehlversuchen und nur solange sie für die Sperre zählen: «lokal» (der Server-PC selbst) oder die Netzadresse des PCs */
  quelle: text('quelle'),
}, (t) => [index('login_attempt_user_idx').on(t.userId, t.am), index('login_attempt_quelle_idx').on(t.am).where(sql`quelle IS NOT NULL`)]);

/* ---------- Benutzer-Einstellungen und Nummernkreise ---------- */

export const userPref = pgTable('user_pref', {
  tenantId: tenantId(),
  userId: uuid('user_id').notNull().references(() => appUser.id),
  aktiverKandidatId: uuid('aktiver_kandidat_id'),
  aktiverKundeId: uuid('aktiver_kunde_id'),
  design: text('design').notNull().default('modern'),
  darstellung: text('darstellung').notNull().default('auto'),
  sprache: text('sprache').notNull().default('de'),
}, (t) => [primaryKey({ columns: [t.tenantId, t.userId] })]);

export const counter = pgTable('counter', {
  tenantId: tenantId(),
  art: text('art').notNull(),
  wert: integer('wert').notNull(),
}, (t) => [primaryKey({ columns: [t.tenantId, t.art] })]);

/* ---------- Fachdaten ---------- */

export const candidate = pgTable('candidate', {
  id: id(),
  tenantId: tenantId(),
  branchId: uuid('branch_id').notNull().references(() => branch.id),
  nr: integer('nr').notNull(),
  geschlecht: t('geschlecht'),
  nachname: text('nachname').notNull(),
  vorname: t('vorname'),
  zusatz: t('zusatz'),
  strasse: t('strasse'),
  hausnr: t('hausnr'),
  hausnrZusatz: t('hausnr_zusatz'),
  land: t('land'),
  plz: t('plz'),
  ort: t('ort'),
  kanton: t('kanton'),
  gemeindeNr: t('gemeinde_nr'),
  zusatzadressen: jsonb('zusatzadressen').$type<Zusatzadresse[]>().notNull().default([]),
  geburtsdatum: d('geburtsdatum'),
  ahvNr: t('ahv_nr'),
  ahvKarte: b('ahv_karte'),
  nationalitaet: t('nationalitaet'),
  bewilligung: t('bewilligung'),
  quellensteuer: b('quellensteuer'),
  bewilligungBis: d('bewilligung_bis'),
  einreise: d('einreise'),
  zwischenverdienst: b('zwischenverdienst'),
  kinder: b('kinder'),
  kinderAnzahl: integer('kinder_anzahl'),
  alleinerziehend: b('alleinerziehend'),
  zivilstand: t('zivilstand'),
  zivilstandAb: d('zivilstand_ab'),
  heimatort: t('heimatort'),
  spracheDok: t('sprache_dok'),
  internetExport: b('internet_export'),
  exportNr: t('export_nr'),
  mailing: b('mailing'),
  signaturmethode: t('signaturmethode'),
  personalTyp: t('personal_typ'),
  lohnSelektion: t('lohn_selektion'),
  lohnabrechnungPer: t('lohnabrechnung_per'),
  kontaktangaben: jsonb('kontaktangaben').$type<Kontaktangabe[]>().notNull().default([]),
  mobilitaet: t('mobilitaet'),
  fuehrerausweise: text('fuehrerausweise').array().notNull().default(sql`'{}'::text[]`),
  status: text('status').notNull().default('aktiv'),
  beraterId: uuid('berater_id').references(() => appUser.id),
  dsgEinwilligung: b('dsg_einwilligung'),
  dsgAm: timestamp('dsg_am', { withTimezone: true }),
  dsgVisum: text('dsg_visum'),
  externeNr: t('externe_nr'),
  mitarbeiterinfo: t('mitarbeiterinfo'),
  mitarbeiterprofil: t('mitarbeiterprofil'),
  statusZeitraeume: jsonb('status_zeitraeume').$type<StatusZeitraum[]>().notNull().default([]),
  /** Löschkonzept: ab diesem Datum zur Löschung fällig */
  loeschenAb: d('loeschen_ab'),
  anonymisiertAm: timestamp('anonymisiert_am', { withTimezone: true }),
  anonymisiertVisum: text('anonymisiert_visum'),
  isTest: boolean('is_test').notNull().default(false),
  ...audit,
}, (t) => [uniqueIndex('candidate_nr_uq').on(t.tenantId, t.nr), index('candidate_name_idx').on(t.tenantId, t.nachname, t.vorname)]);

/** Foto zum Kandidaten (max. 2 MB, nur JPEG/PNG/WebP) */
export const candidateFoto = pgTable('candidate_foto', {
  candidateId: uuid('candidate_id').primaryKey().references(() => candidate.id, { onDelete: 'cascade' }),
  tenantId: tenantId(),
  mime: text('mime').notNull(),
  daten: bytea('daten').notNull(),
  ...audit,
});

/** Berufe des Kandidaten (Qualifikationen) */
export const candidateBeruf = pgTable('candidate_beruf', {
  id: id(),
  tenantId: tenantId(),
  candidateId: uuid('candidate_id').notNull().references(() => candidate.id, { onDelete: 'cascade' }),
  beruf: text('beruf').notNull(),
  erlernt: b('erlernt'),
  faehigkeitsausweis: b('faehigkeitsausweis'),
  erwuenscht: b('erwuenscht'),
  bemerkung: t('bemerkung'),
  ...audit,
}, (t) => [index('candidate_beruf_idx').on(t.candidateId)]);

export const customer = pgTable('customer', {
  id: id(),
  tenantId: tenantId(),
  branchId: uuid('branch_id').notNull().references(() => branch.id),
  nr: integer('nr').notNull(),
  firma: text('firma').notNull(),
  zusatz: t('zusatz'),
  strasse: t('strasse'),
  hausnr: t('hausnr'),
  land: t('land'),
  plz: t('plz'),
  ort: t('ort'),
  kanton: t('kanton'),
  telefon: t('telefon'),
  email: t('email'),
  duns: t('duns'),
  zusatzadressen: jsonb('zusatzadressen').$type<Zusatzadresse[]>().notNull().default([]),
  branchen: text('branchen').array().notNull().default(sql`'{}'::text[]`),
  dienstleistungen: text('dienstleistungen').array().notNull().default(sql`'{}'::text[]`),
  gav: t('gav'),
  kategorie: t('kategorie'),
  status: text('status').notNull().default('aktiv'),
  fakturaPer: t('faktura_per'),
  mahnungPer: t('mahnung_per'),
  zusammenarbeitsvertrag: d('zusammenarbeitsvertrag'),
  noga: t('noga'),
  beraterId: uuid('berater_id').references(() => appUser.id),
  isTest: boolean('is_test').notNull().default(false),
  ...audit,
}, (t) => [uniqueIndex('customer_nr_uq').on(t.tenantId, t.nr), index('customer_firma_idx').on(t.tenantId, t.firma)]);

export const contact = pgTable('contact', {
  id: id(),
  tenantId: tenantId(),
  customerId: uuid('customer_id').notNull().references(() => customer.id, { onDelete: 'cascade' }),
  nr: integer('nr').notNull(),
  anrede: text('anrede').notNull().default(''),
  nachname: text('nachname').notNull(),
  vorname: text('vorname').notNull().default(''),
  funktion: text('funktion').notNull().default(''),
  abteilung: text('abteilung').notNull().default(''),
  telefon: text('telefon').notNull().default(''),
  handy: t('handy'),
  email: text('email').notNull().default(''),
  zustaendigkeit: t('zustaendigkeit'),
  titel: t('titel'),
  geburtstag: d('geburtstag'),
  adressatFuer: text('adressat_fuer').array().notNull().default(sql`'{}'::text[]`),
  mailing: b('mailing'),
  bulletin: b('bulletin'),
  newsletter: b('newsletter'),
  fax: t('fax'),
  linkedin: t('linkedin'),
  gesuchteBerufe: t('gesuchte_berufe'),
  bemerkungen: t('bemerkungen'),
  isTest: boolean('is_test').notNull().default(false),
  ...audit,
}, (t) => [uniqueIndex('contact_nr_uq').on(t.tenantId, t.nr), index('contact_customer_idx').on(t.customerId)]);

export const activity = pgTable('activity', {
  id: id(),
  tenantId: tenantId(),
  branchId: uuid('branch_id').notNull().references(() => branch.id),
  candidateId: uuid('candidate_id').references(() => candidate.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id').references(() => customer.id, { onDelete: 'cascade' }),
  contactId: uuid('contact_id').references(() => contact.id, { onDelete: 'set null' }),
  vacancyId: uuid('vacancy_id').references((): AnyPgColumn => vacancy.id, { onDelete: 'set null' }),
  /** fortlaufende Nummer pro Mandant (Spalte «Nr.» bei To Do) */
  nr: integer('nr').notNull(),
  /** Telefon, E-Mail, SMS, Sonstiges, Einsatz */
  art: text('art').notNull(),
  datum: timestamp('datum', { withTimezone: true }).notNull(),
  kurzinfo: text('kurzinfo').notNull(),
  text: text('text').notNull().default(''),
  /** To Do: Fälligkeit und Status */
  faelligAm: timestamp('faellig_am', { withTimezone: true }),
  erledigt: b('erledigt'),
  ...audit,
}, (t) => [uniqueIndex('activity_nr_uq').on(t.tenantId, t.nr), index('activity_candidate_idx').on(t.candidateId, t.datum), index('activity_customer_idx').on(t.customerId, t.datum)]);

/** Gespeicherte Suchen der linken Spalte (pro Benutzer) */
export const savedSearch = pgTable('saved_search', {
  id: id(),
  tenantId: tenantId(),
  userId: uuid('user_id').notNull().references(() => appUser.id),
  /** kandidaten | kunden | kontakte */
  liste: text('liste').notNull(),
  name: text('name').notNull(),
  kriterien: jsonb('kriterien').notNull(),
  ...audit,
});

/** Protokoll: wer hat welchen Datensatz wann geöffnet oder geändert (Abschnitt 9) */
export const auditLog = pgTable('audit_log', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  tenantId: tenantId(),
  userId: uuid('user_id').notNull().references(() => appUser.id),
  visum: text('visum').notNull(),
  am: now('am'),
  /** lesen | erfassen | aendern | loeschen */
  aktion: text('aktion').notNull(),
  tabelle: text('tabelle').notNull(),
  datensatzId: uuid('datensatz_id').notNull(),
  /** geänderte Feldnamen (keine Werte) */
  felder: text('felder').array().notNull().default(sql`'{}'::text[]`),
}, (t) => [index('audit_log_datensatz_idx').on(t.tenantId, t.datensatzId, t.am)]);

/* ---------- Teil 2b ---------- */

/** Weitere Unteransichten (Qualifikationen, Werdegang, Diverses, Lohnparameter, Quellensteuer) als Block pro Kandidat */
export const candidateTeil = pgTable('candidate_teil', {
  tenantId: tenantId(),
  candidateId: uuid('candidate_id').notNull().references(() => candidate.id, { onDelete: 'cascade' }),
  teil: text('teil').notNull(),
  daten: jsonb('daten').$type<Record<string, unknown>>().notNull(),
  ...audit,
}, (t) => [primaryKey({ columns: [t.candidateId, t.teil] })]);

/** Konditionen, Sonstiges, Faktorzuteilung als Block pro Kunde */
export const customerTeil = pgTable('customer_teil', {
  tenantId: tenantId(),
  customerId: uuid('customer_id').notNull().references(() => customer.id, { onDelete: 'cascade' }),
  teil: text('teil').notNull(),
  daten: jsonb('daten').$type<Record<string, unknown>>().notNull(),
  ...audit,
}, (t) => [primaryKey({ columns: [t.customerId, t.teil] })]);

export const kostenstelle = pgTable('kostenstelle', {
  id: id(),
  tenantId: tenantId(),
  customerId: uuid('customer_id').notNull().references(() => customer.id, { onDelete: 'cascade' }),
  bezeichnung: text('bezeichnung').notNull(),
  adresse: t('adresse'),
  ...audit,
}, (t) => [index('kostenstelle_customer_idx').on(t.customerId)]);

/** Individuelle Lohndaten (nur Backoffice) */
export const lohndaten = pgTable('lohndaten', {
  id: id(),
  tenantId: tenantId(),
  candidateId: uuid('candidate_id').notNull().references(() => candidate.id, { onDelete: 'cascade' }),
  branchId: uuid('branch_id').notNull().references(() => branch.id),
  nr: integer('nr').notNull(),
  lohnart: text('lohnart').notNull(),
  anzahl: numeric('anzahl', { precision: 12, scale: 4, mode: 'number' }),
  ansatz: numeric('ansatz', { precision: 14, scale: 4, mode: 'number' }),
  betrag: numeric('betrag', { precision: 14, scale: 2, mode: 'number' }),
  wiederkehrend: b('wiederkehrend'),
  einheit: t('einheit'),
  lohnperiode: t('lohnperiode'),
  leistungsjahr: integer('leistungsjahr'),
  vertrag: t('vertrag'),
  ...audit,
}, (t) => [uniqueIndex('lohndaten_nr_uq').on(t.tenantId, t.nr), index('lohndaten_candidate_idx').on(t.candidateId)]);

/* ---------- Schritt 4 ---------- */

/** Vakanz eines Kunden (Abschnitt 6) */
export const vacancy = pgTable('vacancy', {
  id: id(),
  tenantId: tenantId(),
  branchId: uuid('branch_id').notNull().references(() => branch.id),
  customerId: uuid('customer_id').notNull().references(() => customer.id, { onDelete: 'cascade' }),
  nr: integer('nr').notNull(),
  datum: d('datum').notNull(),
  bezeichnung: text('bezeichnung').notNull(),
  kostenstelleId: uuid('kostenstelle_id').references(() => kostenstelle.id, { onDelete: 'set null' }),
  stellenantritt: d('stellenantritt'),
  stellenbeschrieb: t('stellenbeschrieb'),
  anforderungsprofil: t('anforderungsprofil'),
  herkunft: t('herkunft'),
  art: t('art'),
  status: text('status').notNull().default('Offen'),
  internetExport: b('internet_export'),
  exportAm: timestamp('export_am', { withTimezone: true }),
  beraterId: uuid('berater_id').references(() => appUser.id),
  geschlecht: text('geschlecht').notNull().default('Keine Vorgabe'),
  contactId: uuid('contact_id').references(() => contact.id, { onDelete: 'set null' }),
  bemerkungIntern: t('bemerkung_intern'),
  stellenprofil: t('stellenprofil'),
  bewerberprofil: t('bewerberprofil'),
  isTest: boolean('is_test').notNull().default(false),
  ...audit,
}, (t) => [uniqueIndex('vacancy_nr_uq').on(t.tenantId, t.nr), index('vacancy_customer_idx').on(t.customerId)]);

export const vacancyBeruf = pgTable('vacancy_beruf', {
  id: id(),
  tenantId: tenantId(),
  vacancyId: uuid('vacancy_id').notNull().references(() => vacancy.id, { onDelete: 'cascade' }),
  beruf: text('beruf').notNull(),
  prio: t('prio'),
  temp: b('temp'),
  th: b('th'),
  fest: b('fest'),
  ...audit,
}, (t) => [index('vacancy_beruf_idx').on(t.vacancyId)]);

/** Bewerbung = Kandidat + Vakanz + Kontakt + Status + Art (Abschnitt 8) */
export const application = pgTable('application', {
  id: id(),
  tenantId: tenantId(),
  /** Filiale der Vakanz */
  branchId: uuid('branch_id').notNull().references(() => branch.id),
  nr: integer('nr').notNull(),
  datum: d('datum').notNull(),
  candidateId: uuid('candidate_id').notNull().references(() => candidate.id, { onDelete: 'cascade' }),
  vacancyId: uuid('vacancy_id').notNull().references(() => vacancy.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id').notNull().references(() => customer.id, { onDelete: 'cascade' }),
  contactId: uuid('contact_id').references(() => contact.id, { onDelete: 'set null' }),
  art: text('art').notNull(),
  status: text('status').notNull(),
  quelle: t('quelle'),
  bemerkung: t('bemerkung'),
  isTest: boolean('is_test').notNull().default(false),
  ...audit,
}, (t) => [
  uniqueIndex('application_nr_uq').on(t.tenantId, t.nr),
  uniqueIndex('application_einmal_uq').on(t.candidateId, t.vacancyId, t.art),
  index('application_vacancy_idx').on(t.vacancyId),
  index('application_customer_idx').on(t.customerId),
]);

/** Verlauf der Bewerbung (Status-Änderungen) */
export const applicationVerlauf = pgTable('application_verlauf', {
  id: id(),
  tenantId: tenantId(),
  applicationId: uuid('application_id').notNull().references(() => application.id, { onDelete: 'cascade' }),
  am: now('am'),
  status: text('status').notNull(),
  bemerkung: t('bemerkung'),
  visum: text('visum').notNull(),
}, (t) => [index('application_verlauf_idx').on(t.applicationId, t.am)]);

/** Koordinaten pro PLZ für die Umkreissuche (Quelle: swisstopo, Amtliches Ortschaftenverzeichnis, LV95). Keine Personendaten. */
export const plzKoordinate = pgTable('plz_koordinate', {
  plz: text('plz').primaryKey(),
  orte: text('orte').array().notNull(),
  kanton: text('kanton').notNull(),
  e: integer('e').notNull(),
  n: integer('n').notNull(),
});

/* ---------- Schritt 5 ---------- */

/** Konfigurierbare Kalkulationssätze pro Mandant (nie im Code). gav = '' gilt allgemein. */
export const regelwert = pgTable('regelwert', {
  id: id(),
  tenantId: tenantId(),
  schluessel: text('schluessel').notNull(),
  gav: t('gav'),
  /** Lohnklasse beim Mindestlohn, z. B. «Gelernte, Hochlohngebiet» */
  stufe: t('stufe'),
  /** Nur für dieses Alter (Ferien); leer = alle */
  alterVon: integer('alter_von'),
  alterBis: integer('alter_bis'),
  wert: numeric('wert', { precision: 12, scale: 4, mode: 'number' }),
  quelle: t('quelle'),
  gueltigAb: d('gueltig_ab').notNull(),
  gueltigBis: d('gueltig_bis'),
  bemerkung: t('bemerkung'),
  ...audit,
}, (t) => [index('regelwert_idx').on(t.tenantId, t.schluessel, t.gav, t.gueltigAb)]);

/** Einsatz = Kandidat + Kunde + Kontakt + Lohn/Tarif + Zeitraum (Abschnitt 8) */
export const einsatz = pgTable('einsatz', {
  id: id(),
  tenantId: tenantId(),
  /** Vertrag auf Filiale */
  branchId: uuid('branch_id').notNull().references(() => branch.id),
  nr: integer('nr').notNull(),
  customerId: uuid('customer_id').notNull().references(() => customer.id),
  candidateId: uuid('candidate_id').notNull().references(() => candidate.id),
  ab: d('ab').notNull(),
  abZeit: t('ab_zeit'),
  endeVoraussichtlich: d('ende_voraussichtlich'),
  kuendigungAm: d('kuendigung_am'),
  austrittsgrund: t('austrittsgrund'),
  einsatzAls: text('einsatz_als').notNull(),
  uvg: t('uvg'),
  ktg: t('ktg'),
  einsatzdauer: t('einsatzdauer'),
  contactId: uuid('contact_id').references(() => contact.id, { onDelete: 'set null' }),
  meldenBei: t('melden_bei'),
  kostenstelleId: uuid('kostenstelle_id').references(() => kostenstelle.id, { onDelete: 'set null' }),
  plz: t('plz'),
  arbeitsort: t('arbeitsort'),
  kanton: t('kanton'),
  arbeitszeit: t('arbeitszeit'),
  beschaeftigungsgrad: integer('beschaeftigungsgrad'),
  gav: t('gav'),
  lohnklasse: t('lohnklasse'),
  kalkulation: jsonb('kalkulation').$type<Kalkulation>().notNull(),
  spesen: jsonb('spesen').$type<Spesenzeile[]>().notNull().default([]),
  beraterId: uuid('berater_id').references(() => appUser.id),
  beraterAnteil: numeric('berater_anteil', { precision: 5, scale: 2, mode: 'number' }),
  signatur: text('signatur').notNull().default('offen'),
  isTest: boolean('is_test').notNull().default(false),
  ...audit,
}, (t) => [uniqueIndex('einsatz_nr_uq').on(t.tenantId, t.nr), index('einsatz_candidate_idx').on(t.candidateId), index('einsatz_customer_idx').on(t.customerId)]);

/** Rapport: Stunden pro Woche eines Einsatzes */
export const rapport = pgTable('rapport', {
  id: id(),
  tenantId: tenantId(),
  einsatzId: uuid('einsatz_id').notNull().references(() => einsatz.id, { onDelete: 'cascade' }),
  datum: d('datum').notNull(),
  kommission: t('kommission'),
  stundenMa: numeric('stunden_ma', { precision: 6, scale: 2, mode: 'number' }).notNull(),
  stundenKu: numeric('stunden_ku', { precision: 6, scale: 2, mode: 'number' }).notNull(),
  /** gesetzt = an Lohn und Faktura freigegeben (danach nicht mehr änderbar) */
  freigabeId: uuid('freigabe_id').references((): AnyPgColumn => freigabe.id),
  ...audit,
}, (t) => [index('rapport_einsatz_idx').on(t.einsatzId, t.datum), index('rapport_freigabe_idx').on(t.freigabeId)]);

/** Vorschuss (Lohn, nur Backoffice) */
export const vorschuss = pgTable('vorschuss', {
  id: id(),
  tenantId: tenantId(),
  branchId: uuid('branch_id').notNull().references(() => branch.id),
  nr: integer('nr').notNull(),
  candidateId: uuid('candidate_id').notNull().references(() => candidate.id, { onDelete: 'cascade' }),
  einsatzId: uuid('einsatz_id').references(() => einsatz.id, { onDelete: 'set null' }),
  datum: d('datum').notNull(),
  guthaben: numeric('guthaben', { precision: 12, scale: 2, mode: 'number' }),
  auszahlung: numeric('auszahlung', { precision: 12, scale: 2, mode: 'number' }).notNull(),
  art: text('art').notNull(),
  spesen: numeric('spesen', { precision: 12, scale: 2, mode: 'number' }),
  bank: b('bank'),
  bemerkung: t('bemerkung'),
  ...audit,
}, (t) => [uniqueIndex('vorschuss_nr_uq').on(t.tenantId, t.nr), index('vorschuss_candidate_idx').on(t.candidateId)]);

/** Festvermittlung = Kandidat + Kunde + Honorar (Abschnitt 8) */
export const festvermittlung = pgTable('festvermittlung', {
  id: id(),
  tenantId: tenantId(),
  branchId: uuid('branch_id').notNull().references(() => branch.id),
  nr: integer('nr').notNull(),
  datum: d('datum').notNull(),
  art: text('art').notNull(),
  customerId: uuid('customer_id').notNull().references(() => customer.id),
  firma: t('firma'),
  adresse: t('adresse'),
  fakturaadresse: t('fakturaadresse'),
  candidateId: uuid('candidate_id').notNull().references(() => candidate.id),
  contactId: uuid('contact_id').references(() => contact.id, { onDelete: 'set null' }),
  stellenantritt: d('stellenantritt'),
  stellenantrittAls: text('stellenantritt_als').notNull(),
  verrechnungPer: d('verrechnung_per'),
  honorar: jsonb('honorar').$type<Honorarzeile[]>().notNull().default([]),
  zusatzkosten: numeric('zusatzkosten', { precision: 12, scale: 2, mode: 'number' }),
  garantie: t('garantie'),
  beraterId: uuid('berater_id').references(() => appUser.id),
  beraterAnteil: numeric('berater_anteil', { precision: 5, scale: 2, mode: 'number' }),
  retour: b('retour'),
  isTest: boolean('is_test').notNull().default(false),
  ...audit,
}, (t) => [uniqueIndex('festvermittlung_nr_uq').on(t.tenantId, t.nr), index('festvermittlung_customer_idx').on(t.customerId), index('festvermittlung_candidate_idx').on(t.candidateId)]);

/** Dokumentvorlage mit {{platzhaltern}} */
export const vorlage = pgTable('vorlage', {
  id: id(),
  tenantId: tenantId(),
  name: text('name').notNull(),
  typ: text('typ').notNull(),
  fuer: text('fuer').notNull(),
  sprache: text('sprache').notNull(),
  /** Text der Vorlage; bei einer Word-Vorlage der ausgelesene Text (nur Vorschau) */
  inhalt: t('inhalt'),
  /** Word-Vorlage (.docx); leer = Textvorlage, ergibt ein PDF */
  datei: bytea('datei'),
  dateiname: t('dateiname'),
  isTest: boolean('is_test').notNull().default(false),
  ...audit,
});

/** Erstellte oder hochgeladene Dokumente (PDF/Bild) */
export const dokument = pgTable('dokument', {
  id: id(),
  tenantId: tenantId(),
  branchId: uuid('branch_id').notNull().references(() => branch.id),
  candidateId: uuid('candidate_id').references(() => candidate.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id').references(() => customer.id, { onDelete: 'cascade' }),
  contactId: uuid('contact_id').references(() => contact.id, { onDelete: 'set null' }),
  einsatzId: uuid('einsatz_id').references(() => einsatz.id, { onDelete: 'cascade' }),
  festvermittlungId: uuid('festvermittlung_id').references(() => festvermittlung.id, { onDelete: 'cascade' }),
  vorlageId: uuid('vorlage_id').references(() => vorlage.id, { onDelete: 'set null' }),
  typ: text('typ').notNull(),
  name: text('name').notNull(),
  mime: text('mime').notNull(),
  groesse: integer('groesse').notNull(),
  daten: bytea('daten').notNull(),
  isTest: boolean('is_test').notNull().default(false),
  ...audit,
}, (t) => [index('dokument_candidate_idx').on(t.candidateId), index('dokument_customer_idx').on(t.customerId), index('dokument_einsatz_idx').on(t.einsatzId)]);

/* ---------- Schritt 6: Datenfreigabe, Faktura, Mahnwesen ---------- */

const chfSpalte = (name: string) => numeric(name, { precision: 12, scale: 2, mode: 'number' });

/** Datenfreigabe: freigegebene Rapporte einer Filiale, mit Freigabeliste als PDF */
export const freigabe = pgTable('freigabe', {
  id: id(),
  tenantId: tenantId(),
  branchId: uuid('branch_id').notNull().references(() => branch.id),
  nr: integer('nr').notNull(),
  name: text('name').notNull(),
  typ: text('typ').notNull(),
  anzahl: integer('anzahl').notNull(),
  daten: bytea('daten').notNull(),
  isTest: boolean('is_test').notNull().default(false),
  ...audit,
}, (t) => [uniqueIndex('freigabe_nr_uq').on(t.tenantId, t.nr)]);

/** Lohnposition aus einem freigegebenen Rapport (nur Backoffice) */
export const lohnposition = pgTable('lohnposition', {
  id: id(),
  tenantId: tenantId(),
  branchId: uuid('branch_id').notNull().references(() => branch.id),
  freigabeId: uuid('freigabe_id').notNull().references(() => freigabe.id),
  rapportId: uuid('rapport_id').notNull().references(() => rapport.id),
  einsatzId: uuid('einsatz_id').notNull().references(() => einsatz.id),
  candidateId: uuid('candidate_id').notNull().references(() => candidate.id),
  datum: d('datum').notNull(),
  lohnart: text('lohnart').notNull(),
  anzahl: numeric('anzahl', { precision: 8, scale: 2, mode: 'number' }).notNull(),
  ansatz: chfSpalte('ansatz'),
  betrag: chfSpalte('betrag'),
  ...audit,
}, (t) => [uniqueIndex('lohnposition_rapport_uq').on(t.rapportId), index('lohnposition_candidate_idx').on(t.candidateId)]);

/** Fakturaposition aus einem freigegebenen Rapport */
export const fakturaposition = pgTable('fakturaposition', {
  id: id(),
  tenantId: tenantId(),
  branchId: uuid('branch_id').notNull().references(() => branch.id),
  freigabeId: uuid('freigabe_id').notNull().references(() => freigabe.id),
  rapportId: uuid('rapport_id').notNull().references(() => rapport.id),
  einsatzId: uuid('einsatz_id').notNull().references(() => einsatz.id),
  customerId: uuid('customer_id').notNull().references(() => customer.id),
  datum: d('datum').notNull(),
  bezeichnung: text('bezeichnung').notNull(),
  anzahl: numeric('anzahl', { precision: 8, scale: 2, mode: 'number' }).notNull(),
  ansatz: chfSpalte('ansatz'),
  betrag: chfSpalte('betrag'),
  ...audit,
}, (t) => [uniqueIndex('fakturaposition_rapport_uq').on(t.rapportId), index('fakturaposition_customer_idx').on(t.customerId)]);

/** Faktura (Rechnung an den Kunden, Betrag exkl. MwSt.) */
export const faktura = pgTable('faktura', {
  id: id(),
  tenantId: tenantId(),
  branchId: uuid('branch_id').notNull().references(() => branch.id),
  nr: integer('nr').notNull(),
  customerId: uuid('customer_id').notNull().references(() => customer.id),
  datum: d('datum').notNull(),
  faelligAm: d('faellig_am').notNull(),
  betrag: chfSpalte('betrag').notNull(),
  status: text('status').notNull().default('offen'),
  isTest: boolean('is_test').notNull().default(false),
  ...audit,
}, (t) => [uniqueIndex('faktura_nr_uq').on(t.tenantId, t.nr), index('faktura_customer_idx').on(t.customerId)]);

/** Mahnung: eine Aktion des Mahnwesens für eine oder mehrere Fakturen eines Kunden */
export const mahnung = pgTable('mahnung', {
  id: id(),
  tenantId: tenantId(),
  branchId: uuid('branch_id').notNull().references(() => branch.id),
  customerId: uuid('customer_id').notNull().references(() => customer.id),
  datum: d('datum').notNull(),
  stufe: integer('stufe').notNull(),
  versandart: text('versandart').notNull(),
  empfaenger: text('empfaenger').notNull(),
  /** Fakturen dieser Aktion mit offenem Betrag zum Zeitpunkt der Mahnung */
  fakturen: jsonb('fakturen').$type<{ id: string; nr: number; datum: string; faelligAm: string; offen: number }[]>().notNull(),
  details: t('details'),
  isTest: boolean('is_test').notNull().default(false),
  ...audit,
}, (t) => [index('mahnung_customer_idx').on(t.customerId, t.datum)]);
