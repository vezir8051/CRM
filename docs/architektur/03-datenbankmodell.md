# 3. Datenbankmodell

Das vollständige Modell mit allen Tabellen, Feldern, Datentypen, Schlüsseln und Indizes steht in **[datenbank/schema.dbml](datenbank/schema.dbml)** (125 Tabellen in 16 Bereichen). Die Datei lässt sich in [dbdiagram.io](https://dbdiagram.io) einfügen und als Diagramm anzeigen. Geprüft am 19.12.2026: Umwandlung mit `@dbml/cli` in PostgreSQL-SQL und Ausführung in PostgreSQL ohne Fehler (alle Tabellen, Indizes und Fremdschlüssel); die SQL-Beispiele in den Abschnitten 3.4 und 3.5 laufen gegen dieses Schema. Dieses Kapitel erklärt die Regeln dahinter und die wichtigsten Beziehungen.

## 3.1 Grundregeln

| Regel | Umsetzung | Warum |
|---|---|---|
| Primärschlüssel | `id uuid`, UUIDv7 (zeitlich sortiert), in der Anwendung erzeugt | Keine erratbaren Nummern in URLs; gut indexierbar |
| Fachliche Nummern | Eigene Spalte (`number`, `personnel_number`) aus `number_sequences`, eindeutig je Mandant | Lesbare Nummern (z. B. Rechnungsnummer) ohne technische ID preiszugeben |
| Mandant | `tenant_id uuid NOT NULL` in jeder Mandantentabelle, `UNIQUE (tenant_id, id)` | Jeder Datensatz gehört genau einer Firma |
| Fremdschlüssel | **Zusammengesetzt** `(tenant_id, x_id) → x (tenant_id, id)` | Die Datenbank verhindert Verweise auf Daten einer anderen Firma |
| Standardspalten | `created_at`, `created_by`, `updated_at`, `updated_by`, `version` | Nachvollziehbarkeit, optimistisches Sperren |
| Geld | `numeric(14,2)`; Sätze `numeric(9,6)`; Stunden `numeric(7,2)` | Exakte Werte ([ADR-0008](adr/0008-geldbetraege-dezimal.md)) |
| Statuswerte | `text` mit `CHECK`-Constraint (feste Werte im Code) | Lesbar, Migration einfacher als PostgreSQL-Enums |
| Konfigurierbare Listen | Tabelle `catalog_values` mit mehrsprachigem Label | Mandanten passen Listen an, ohne Codeänderung |
| Löschen | Kein «Soft Delete» als Dauerzustand. Personendaten werden nach Löschkonzept gelöscht oder anonymisiert; Finanzbelege sind nach Freigabe unveränderlich | Datenschutz (Daten nicht endlos behalten) und Buchführungspflicht |
| Sensible Felder | `*_enc` (verschlüsselt), `*_hash` (Blind Index) | Schutz auch bei Datenbankzugriff durch Dritte (Kapitel 9) |

## 3.2 Bereiche

| Bereich | Tabellen (Auswahl) | Mandant |
|---|---|---|
| Plattform | tenants, plans, subscriptions, platform_users, support_access_grants, subprocessors | global |
| Zugriff | users, tenant_memberships, roles, permissions, membership_roles, user_sessions | gemischt: `users` und `permissions` global, Rest je Mandant |
| Firma | tenant_profiles, branches, avg_permits, number_sequences, catalog_values, skills | je Mandant |
| Kandidaten | persons, person_addresses, person_work_permits, candidates, candidate_skills, candidate_cv_extractions | je Mandant |
| Kunden | customers, customer_sites, site_gav_subordinations, contacts, customer_rate_agreements | je Mandant |
| Vermittlung | jobs, applications, application_events, profile_shares, placements | je Mandant |
| Mitarbeitende | employees, employments, employee_payroll_profiles, employee_bank_accounts, absences, wage_garnishments | je Mandant |
| Dokumente/Verträge | documents, document_links, document_templates, contracts, signature_requests | je Mandant (Vorlagen auch global) |
| Einsätze | assignments, assignment_terms, assignment_extensions, planned_shifts | je Mandant |
| Zeit/Spesen | timesheets, time_entries, timesheet_approvals, expense_types, expense_claims | je Mandant |
| Regelwerk | rule_sources, rule_sets, rule_set_versions, rule_parameters, rule_tables, withholding_tax_tariffs, public_holidays, gavs, gav_versions, insurers, insurance_contracts | gemischt: Plattform-Regeln global, Verträge je Mandant |
| Lohn | wage_types, payroll_periods, payroll_runs, payslips, payslip_lines, calculation_issues, payment_batches, annual_statements | je Mandant |
| Fakturierung | billing_items, invoices, invoice_lines, payments_received, dunning_notices | je Mandant |
| Kommunikation | tasks, notes, activities, messages, notifications, automation_rules | je Mandant |
| Datenschutz | consents, data_subject_requests, retention_policies, legal_holds, deletion_runs, processing_activities, ai_processing_log | je Mandant |
| Technik | audit_events, outbox_events, integration_connections, import_batches | je Mandant oder global |

## 3.3 Zentrale Beziehungen

### Person, Kandidat, Mitarbeitende/r

Eine **Person** ist der Mensch. **Kandidat** und **Mitarbeitende/r** sind zwei Rollen mit eigener Rechtsgrundlage und eigener Löschfrist. So kann nach einer Vermittlung das Kandidatendossier (CV, Notizen, Skills) gelöscht werden, während die Lohnbelege des Mitarbeitenden 10 Jahre bleiben (OR Art. 958f).

```mermaid
erDiagram
  persons ||--o| candidates : "Rolle Kandidat"
  persons ||--o| employees : "Rolle Mitarbeitende/r"
  persons ||--o{ person_addresses : "Wohnadresse mit Gültigkeit"
  persons ||--o{ person_work_permits : "Arbeitsbewilligung"
  persons ||--o{ consents : "Zustimmungen"
  candidates ||--o{ candidate_skills : ""
  candidates ||--o{ applications : "Vermittlungsprozesse"
  candidates ||--o{ profile_shares : "Weitergabeprotokoll"
  employees ||--o{ employments : "Anstellungsverhältnis"
  employees ||--o{ employee_payroll_profiles : "Lohnprofil mit Gültigkeit"
  employees ||--o{ employee_insurance_assignments : "Versicherungszuordnung"
  employees ||--o{ assignments : "Einsätze"
```

### Kunde, Stelle, Vermittlung

```mermaid
erDiagram
  customers ||--o{ customer_sites : "Einsatzbetriebe"
  customers ||--o{ contacts : "Ansprechpartner"
  customer_sites ||--o{ site_gav_subordinations : "GAV-Unterstellung"
  gavs ||--o{ site_gav_subordinations : ""
  customers ||--o{ jobs : "Aufträge"
  jobs ||--o{ applications : "Kandidaten im Prozess"
  applications ||--o{ application_events : "Phasenverlauf"
  applications ||--o| placements : "Festanstellung"
  applications ||--o| assignments : "Temporäreinsatz"
  customers ||--o{ customer_rate_agreements : "Konditionen"
```

### Einsatz, Rapport, Lohn, Rechnung

Freigegebene Zeiteinträge sind die gemeinsame Quelle für Lohn und Rechnung. Beide lesen sie, keiner verändert sie.

```mermaid
erDiagram
  assignments ||--o{ assignment_terms : "Konditionen mit Gültigkeit"
  gav_versions ||--o{ assignment_terms : ""
  assignments ||--o{ timesheets : ""
  timesheets ||--o{ time_entries : ""
  timesheets ||--o{ timesheet_approvals : ""
  assignments ||--o{ expense_claims : ""
  time_entries ||--o{ billing_items : "Verrechnung"
  expense_claims ||--o{ billing_items : ""
  billing_items }o--|| invoice_lines : ""
  invoices ||--o{ invoice_lines : ""
  payroll_runs ||--o{ payslips : ""
  payslips ||--o{ payslip_lines : "Herkunft in source_refs"
  rule_set_versions ||--o{ payslip_lines : "verwendete Regelversion"
  assignments ||--o{ contracts : "Einsatz- und Verleihvertrag"
```

### Regelwerk

```mermaid
erDiagram
  rule_sets ||--o{ rule_set_versions : "Versionen mit Gültigkeit"
  rule_set_versions ||--o{ rule_parameters : "Einzelwerte"
  rule_set_versions ||--o{ rule_tables : "Tabellenwerte"
  rule_tables ||--o{ rule_table_rows : ""
  rule_set_versions ||--o{ rule_version_sources : ""
  rule_sources ||--o{ rule_version_sources : "Quelle mit Fundstelle"
  gavs ||--o{ gav_versions : ""
  gav_versions ||--|| rule_set_versions : "Werte des GAV"
  gav_versions ||--o{ gav_categories : "Lohnkategorien"
  insurers ||--o{ insurance_contracts : ""
  insurance_contracts }o--|| rule_sets : "Vertragswerte"
```

## 3.4 Historisierung und Gültigkeitszeiträume

Zwei verschiedene Mechanismen, nicht verwechseln:

| Mechanismus | Wofür | Beispiel |
|---|---|---|
| **Gültigkeitszeitraum** (`valid_during daterange`) | Fachliche Werte, die zu einem Datum gelten und Berechnungen beeinflussen | Stundenlohn ab 1.3., Wohnkanton ab Umzug, Versicherungsvertrag, GAV-Version, Regelwerte |
| **Audit-Protokoll** (`audit_events`) | Wer hat wann was geändert | Tippfehler im Namen korrigiert |

Tabellen mit Gültigkeitszeitraum und Überlappungsverbot:

| Tabelle | Eindeutig je | Inhalt |
|---|---|---|
| person_addresses | Person, Adressart | Wohnadresse (Wohnkanton für Quellensteuer) |
| employments | Mitarbeitende/r | Anstellungsverhältnis |
| employee_payroll_profiles | Mitarbeitende/r | Quellensteuer, Kinder, Zahlungsart |
| employee_bank_accounts | Mitarbeitende/r | Bankverbindung |
| employee_insurance_assignments | Mitarbeitende/r, Vertragsart | Versicherungszuordnung |
| assignment_terms | Einsatz | Lohn, Tarif, GAV-Kategorie, Zuschlagsregeln |
| rule_set_versions (freigegeben) | Regelwerk | Regelwerte |
| plan_prices | Plan, Einheit | Abo-Preise |

Beispiel für das Überlappungsverbot:

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE assignment_terms
  ADD CONSTRAINT assignment_terms_no_overlap
  EXCLUDE USING gist (tenant_id WITH =, assignment_id WITH =, valid_during WITH &&);

-- Nur freigegebene Regelversionen dürfen sich nicht überlappen
ALTER TABLE rule_set_versions
  ADD CONSTRAINT rule_versions_no_overlap
  EXCLUDE USING gist (rule_set_id WITH =, valid_during WITH &&)
  WHERE (status = 'approved');
```

**Abfrage am Stichtag:** `WHERE valid_during @> DATE '2027-03-15'`. Die Lohn-Engine fragt jeden Wert so ab; ein fehlender Treffer ist eine Warnung, nie ein Standardwert.

**Unveränderlichkeit:** Freigegebene Zeiteinträge, Regelversionen, Lohnabrechnungen und Rechnungen werden per Trigger gegen `UPDATE`/`DELETE` geschützt. Korrekturen sind neue Datensätze mit Verweis auf das Original (`corrects_entry_id`, `supersedes_version_id`, `corrects_payslip_id`, `credit_for_invoice_id`).

## 3.5 Mandantentrennung in der Datenbank

```sql
-- Jede Mandantentabelle
ALTER TABLE candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE candidates FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON candidates
  USING (tenant_id = current_setting('app.tenant_id')::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);

-- Globale Regelwerk-Tabellen: Plattformdaten lesbar, eigene Daten lesbar und schreibbar
CREATE POLICY rules_read ON rule_sets FOR SELECT
  USING (tenant_id IS NULL OR tenant_id = current_setting('app.tenant_id')::uuid);
CREATE POLICY rules_write ON rule_sets FOR ALL
  USING (tenant_id = current_setting('app.tenant_id')::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
```

- Die Anwendung setzt `SET LOCAL app.tenant_id = '…'` zu Beginn jeder Transaktion. Fehlt die Einstellung, schlägt `current_setting` fehl: **kein Zugriff statt alles sichtbar**.
- Rollen: `app_user` (ohne `BYPASSRLS`, keine Schemaänderungen), `app_migrator` (nur für Migrationen), `app_platform` (Plattform-Regelwerk pflegen, eigene Policies), `app_audit_writer` (nur `INSERT` auf `audit_events`).
- Ausführlich in [Kapitel 4](04-multi-tenant-und-saas.md).

## 3.6 Indizes

| Art | Regel |
|---|---|
| Fremdschlüssel | Jeder Fremdschlüssel hat einen Index mit `tenant_id` an erster Stelle |
| Listen | Häufige Filter als zusammengesetzter Index, z. B. `(tenant_id, status)`, `(tenant_id, customer_id, status)` |
| Offene Arbeit | Teilindizes, z. B. `timesheets (tenant_id) WHERE status = 'submitted'` |
| Suche | Generierte Spalte `search_text` + GIN-Index (`pg_trgm`, `unaccent`) auf Kandidaten, Kunden, Kontakten, Stellen, Mitarbeitenden |
| Gültigkeit | GiST-Index auf `valid_during` (entsteht mit dem Exclusion Constraint) |
| Regeltabellen | GIN-Index auf `rule_table_rows.dims` |
| Fristen | `(tenant_id, retention_until)`, `(tenant_id, planned_end_date)`, `person_work_permits (tenant_id, valid_to)` |
| Eindeutigkeit | Nummern je Mandant; ein offener Vermittlungsprozess je Kandidat und Stelle (Teilindex); eine Verrechnungsposition je Quelle (verhindert Doppelverrechnung) |

## 3.7 Zugriffsrechte nach Tabellengruppe

Rechte werden in der Anwendung geprüft (Kapitel 5); diese Tabelle zeigt, welche Daten welchen Schutz brauchen.

| Gruppe | Lesen | Schreiben | Besonderer Schutz |
|---|---|---|---|
| Kandidaten | Beratung, Disposition, Leitung | Beratung | CV und Notizen nur Mandant; Weitergabe nur mit Protokoll |
| Mitarbeitende (Stamm) | Disposition, Lohn | Disposition, Lohn | AHV-Nr., IBAN, Kirchensteuerangabe verschlüsselt, Feldrecht nötig, Lesezugriff protokolliert |
| Lohnprofile, Lohnabrechnungen | Lohn, Leitung | Lohn | Lohnbeträge feldgeschützt; Freigabe nur mit Vier-Augen-Prinzip |
| Absenzen | Disposition, Lohn | Disposition, Lohn | Keine Diagnosen; Arztzeugnis als Dokument mit Schutzstufe «besonders» |
| Regelwerk (Plattform) | alle (lesen) | nur Plattform-Regelpflege | Vier-Augen-Freigabe |
| Regelwerk (Mandant) | Lohn, Admin | Lohn | Vier-Augen-Freigabe |
| Rechnungen | Fakturierung, Leitung | Fakturierung | Nach Freigabe unveränderlich |
| Audit | Admin, Datenschutz | niemand (nur System) | Nur anfügbar |

## 3.8 Datenmengen und Partitionierung

Annahme A-8 (einige Dutzend Mandanten mit je bis zu einigen Tausend Mitarbeitenden). Die grössten Tabellen:

| Tabelle | Wachstum | Massnahme |
|---|---|---|
| audit_events | sehr hoch | Monatliche Partitionen; alte Partitionen nach Aufbewahrungsfrist abhängen |
| time_entries | hoch (Einträge je Tag und Mitarbeitende/r) | Zunächst ohne Partition; Partition nach Jahr, wenn nötig |
| payslip_lines | mittel–hoch | Index auf `payslip_id` genügt anfangs |
| withholding_tax_tariffs | gross (alle Kantone, Tarife, Stufen), aber selten geändert | Ein Import je Jahr und Kanton, Index auf Suchkriterien |
| documents (Metadaten) | mittel | Dateien im Objektspeicher, nicht in der DB |

## 3.9 Was sich später ändern darf, ohne Umbau

- Neue Module: neue Tabellen mit `tenant_id`, gleiche Konventionen.
- Neue Regelarten (z. B. neue Sozialversicherung): neue `rule_sets`-Domäne, keine Schemaänderung.
- Neue Sprachen: Labels in JSONB, Vorlagen je Sprache.
- Grosskunde mit eigener Datenbank: gleiches Schema, Routing über `tenant_id`.
- Swissdec-Meldungen: `social_insurance_declarations` mit Kanal `elm`; Daten sind bereits strukturiert vorhanden.
