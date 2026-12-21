/* Datenbankschema Schritt 1. Fachtabellen tragen tenant_id (RLS) und Erfassung/Mutation mit Visum. */
import { sql } from 'drizzle-orm';
import { bigserial, boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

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
}, (t) => [index('login_attempt_user_idx').on(t.userId, t.am)]);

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
  anrede: text('anrede').notNull().default(''),
  nachname: text('nachname').notNull(),
  vorname: text('vorname').notNull().default(''),
  plz: text('plz').notNull().default(''),
  ort: text('ort').notNull().default(''),
  telefon: text('telefon').notNull().default(''),
  email: text('email').notNull().default(''),
  status: text('status').notNull().default('aktiv'),
  beraterId: uuid('berater_id').references(() => appUser.id),
  isTest: boolean('is_test').notNull().default(false),
  ...audit,
}, (t) => [uniqueIndex('candidate_nr_uq').on(t.tenantId, t.nr), index('candidate_name_idx').on(t.tenantId, t.nachname, t.vorname)]);

export const customer = pgTable('customer', {
  id: id(),
  tenantId: tenantId(),
  branchId: uuid('branch_id').notNull().references(() => branch.id),
  nr: integer('nr').notNull(),
  firma: text('firma').notNull(),
  plz: text('plz').notNull().default(''),
  ort: text('ort').notNull().default(''),
  telefon: text('telefon').notNull().default(''),
  email: text('email').notNull().default(''),
  status: text('status').notNull().default('aktiv'),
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
  email: text('email').notNull().default(''),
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
  /** Telefon, E-Mail, SMS, Sonstiges, Einsatz */
  art: text('art').notNull(),
  datum: timestamp('datum', { withTimezone: true }).notNull(),
  kurzinfo: text('kurzinfo').notNull(),
  text: text('text').notNull().default(''),
  ...audit,
}, (t) => [index('activity_candidate_idx').on(t.candidateId, t.datum), index('activity_customer_idx').on(t.customerId, t.datum)]);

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
