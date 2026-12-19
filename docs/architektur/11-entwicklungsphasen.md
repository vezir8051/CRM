# 11. Entwicklungsphasen

## 11.1 Vorgehen

- **Eine Phase nach der anderen.** Jede Phase endet mit Abnahme durch dich (Demo in der Testumgebung, Testbericht, offene Punkte). Erst danach beginnt die nächste.
- **Jede Phase liefert lauffähige Software** in einer Testumgebung mit erfundenen Testdaten (mindestens zwei Test-Mandanten).
- **Definition of Done** gilt für jede Funktion ([Kapitel 12](12-tests-und-abnahme.md)): funktioniert, speichert korrekt, respektiert Rechte und Mandantentrennung, ist getestet, ist dokumentiert.
- **Aufwand** ist als grober Richtwert in Wochen für eine Person mit KI-Unterstützung angegeben ([Annahme A-3](README.md#getroffene-annahmen)). Die Werte sind Schätzungen mit hoher Unsicherheit und werden nach Phase 2 anhand der tatsächlichen Geschwindigkeit neu geschätzt.

## 11.2 Anpassungen gegenüber der vorgeschlagenen Reihenfolge

| Änderung | Begründung |
|---|---|
| Datenschutz-Grundbau (Einwilligungen, Löschfristen, Auskunft, Verzeichnis) **in Phase 4** statt am Ende | Ab Phase 4 werden Personendaten gespeichert. Löschkonzept und Informationspflicht müssen vorher existieren (DSG Art. 6 Abs. 4, Art. 7, Art. 19); nachträglicher Einbau würde Datenmodell und Abläufe ändern |
| **Regelwerk (8) vor Fakturierung (9) und Lohn (10)** | Rechnungen brauchen MWST-Regeln, Lohn braucht alle Sozialversicherungs- und GAV-Regeln. Beide lesen aus demselben Regelwerk |
| **Fakturierung (9) vor Lohn (10)** | Fakturierung ist fachlich einfacher, prüft die Kette Rapport → Abrechnung früh und erzeugt Umsatz. Lohn ist das grösste Risiko und braucht die längste Validierung (Golden Cases, Parallellauf) |
| Audit, Outbox, Mandantenkontext **in Phase 1** | Querschnittsfunktionen, die jede spätere Phase voraussetzt |
| CV-Extraktion mit KI optional schon in Phase 4/5 | Nur wenn Auftragsbearbeitungsvertrag mit KI-Anbieter vorliegt (E-7); sonst Phase 11 |
| Minimales Rapport-Erfassen für Mitarbeitende optional in Phase 7 | Für Go-live reicht Büro-Erfassung (Papier); das vollständige Portal folgt in Phase 12 |

## 11.3 Abhängigkeiten

```mermaid
flowchart LR
  P1[1 Fundament] --> P2[2 Identität & Rechte]
  P2 --> P3[3 Designsystem & Suche]
  P3 --> P4[4 Kandidaten, Kunden, Stellen<br/>+ Datenschutz-Grundbau]
  P4 --> P5[5 Vermittlung]
  P5 --> P6[6 Verträge, Dokumente, Einsätze]
  P6 --> P7[7 Zeit & Spesen]
  P4 --> P8[8 Regelwerk GAV & Versicherungen]
  P6 --> P8
  P7 --> P9[9 Fakturierung]
  P8 --> P9
  P7 --> P10[10 Lohn]
  P8 --> P10
  P9 --> P10
  P5 --> P11[11 KI & Automatisierung]
  P7 --> P11
  P10 --> P12[12 Portale & SaaS-Abos]
  P9 --> P12
  P12 --> P13[13 Gesamttests, Sicherheit, Go-live]
  P11 --> P13
```

## 11.4 Phasen im Detail

### Phase 1 – Fundament: Architektur, Datenbank, Mandantenfähigkeit

| Aspekt | Inhalt |
|---|---|
| Ziel | Technische Grundlage, auf der alle Module mandantensicher aufbauen |
| Funktionen | Monorepo, CI/CD, Testumgebung in CH, PostgreSQL mit Migrationen, Mandantenkontext und RLS, Datenzugriffsschicht, Audit-Protokoll, Outbox + Worker, Fehlerformat, Logging/Tracing, Health-Checks, Backup mit Wiederherstellungstest, Seed für Test-Mandanten |
| Technische Voraussetzungen | Entscheide E-1 (Hosting), E-10 (Repo-Struktur); Zugang zur Hosting-Umgebung; Secret-Manager |
| Tabellen | `tenants`, `tenant_profiles`, `tenant_settings`, `number_sequences`, `audit_events`, `outbox_events`, `import_batches` |
| Abhängigkeiten | Keine |
| Risiken | RLS-Fehlkonfiguration; zu viel Infrastruktur zu früh (Gegenmassnahme: nur das Nötige) |
| Testfälle | Isolationstests (Mandant A sieht/ändert nie Daten von B, auch mit manipulierten IDs); RLS greift ohne gesetzten Kontext (keine Zeilen); Audit-Einträge unveränderlich; Outbox-Ereignis wird genau einmal verarbeitet; Backup-Wiederherstellung |
| Abnahmekriterien | CI grün inkl. Isolationstests; Deployment in Testumgebung per Knopfdruck; Wiederherstellung aus Backup dokumentiert erfolgreich |
| Richtwert | 2–3 Wochen |

### Phase 2 – Identität, Benutzer, Rollen, Berechtigungen

| Aspekt | Inhalt |
|---|---|
| Ziel | Sichere Anmeldung und feingranulare Rechte |
| Funktionen | IdP-Anbindung (OIDC), BFF-Sitzung, MFA, Einladungen, Mitgliedschaften, Niederlassungen, Rollen und Rechtekatalog, Rollen-Editor, Feldrechte, Sitzungsverwaltung, Plattform-Admin (Mandanten anlegen), Support-Freigaben, E-Mail-Versand |
| Technische Voraussetzungen | E-2 (IdP), E-Mail-Versanddienst (P1-Integration) |
| Tabellen | `users`, `tenant_memberships`, `permissions`, `roles`, `role_permissions`, `membership_roles`, `user_sessions`, `api_clients`, `branches`, `platform_users`, `support_access_grants` |
| Abhängigkeiten | Phase 1 |
| Risiken | Komplexität der Rechte; Sitzungssicherheit |
| Testfälle | Rechte-Matrix (jede Rolle × jede Route); Niederlassungsbereich; Feldrechte entfernen Felder aus Antworten; MFA erzwungen; Sitzung nach Rollenänderung ungültig; Selbst-Erhöhung unmöglich; Support-Zugriff nur mit gültiger Freigabe |
| Abnahmekriterien | Matrix-Tests grün; Login mit MFA; Mandanten-Admin lädt Benutzer ein und vergibt Rollen; jede Ablehnung im Audit |
| Richtwert | 3–4 Wochen |

### Phase 3 – Designsystem, Navigation, globale Suche

| Aspekt | Inhalt |
|---|---|
| Ziel | Einheitliche, schnelle und zugängliche Oberfläche |
| Funktionen | `DESIGN.md`, Token (OKLCH, hell/dunkel), Komponenten (Tabelle, Formular, Dialog, Filter, Statusanzeige, Betragsfeld, Datumsfeld de-CH), App-Shell mit Navigation nach Rechten, globale Suche (Grundgerüst), Leer-/Fehler-/Ladezustände, Styleguide-Seite, Slop-Check, Kontrast-Check, Browser-Polish-Loop |
| Technische Voraussetzungen | Phase 2 (Rechte steuern Navigation) |
| Tabellen | `catalog_values`, `notifications`, `notification_preferences` |
| Abhängigkeiten | Phase 2 |
| Risiken | Generisches Aussehen («AI-Slop»); zu frühe Detailarbeit |
| Testfälle | Slop-Check und Kontrast-Check in CI; Tastaturbedienung; Screenshots 1440/390 px ohne horizontalen Überlauf; Suche liefert nur Treffer mit Leserecht |
| Abnahmekriterien | Styleguide abgenommen; WCAG-Prüfung der Komponenten ohne kritische Befunde |
| Richtwert | 2–3 Wochen |

### Phase 4 – Kandidaten, Kunden, Stellen + Datenschutz-Grundbau

| Aspekt | Inhalt |
|---|---|
| Ziel | Stammdaten der Vermittlung erfassen – datenschutzkonform von Anfang an |
| Funktionen | Personen/Kandidaten (Skills, Sprachen, Erfahrung, Ausbildung, Bewilligung), Dubletten, Kunden mit Standorten und Kontakten, Stellen mit Anforderungen, Dokumentablage mit sicherem Upload, Notizen, Aufgaben, Aktivitäten; **Datenschutz:** Informationsvorlage und Versand, Einwilligungen, Löschfristen je Datenart, Löschlauf mit Vorschau, Auskunftsbegehren mit Export, Verzeichnis der Bearbeitungstätigkeiten; Firmenstammdaten und AVG-Bewilligungen |
| Technische Voraussetzungen | Objektspeicher + Virenprüfung; Entscheid E-8 (Standard-Löschfristen) |
| Tabellen | `persons`, `person_addresses`, `person_work_permits`, `person_languages`, `candidates`, `candidate_skills`, `candidate_experiences`, `candidate_educations`, `skills`, `customers`, `customer_sites`, `contacts`, `jobs`, `job_skills`, `documents`, `document_links`, `notes`, `tasks`, `activities`, `avg_permits`, `consents`, `data_subject_requests`, `retention_policies`, `legal_holds`, `deletion_runs`, `processing_activities` |
| Abhängigkeiten | Phase 3 |
| Risiken | Felder mit besonders schützenswerten Daten schleichen sich ein; Löschung bricht Verknüpfungen |
| Testfälle | Kandidat erfassen/ändern/suchen; Dublettenerkennung; Upload mit Virus-Testdatei wird abgewiesen; Löschlauf löscht fällige Kandidaten inkl. Dokumente, verschont Legal Hold; Auskunftsexport vollständig; Rechte je Rolle |
| Abnahmekriterien | Vollständiger Lebenszyklus eines Test-Kandidaten von Erfassung bis Löschung nachgewiesen; keine Formularfelder für Gesundheit/Religion/Vorstrafen |
| Richtwert | 4–5 Wochen |

### Phase 5 – Temporär- und Feststellenvermittlung

| Aspekt | Inhalt |
|---|---|
| Ziel | Vermittlungsprozess vom Vorschlag bis zur Platzierung |
| Funktionen | Matching mit erklärbarer Bewertung, Bewerbungen und Pipeline, Profil-Weitergabe (anonymisiert/voll, Feldauswahl, Ablauf, Rechtsgrundlage), Interviews, Platzierung, Feststellen-Honorar, Kandidat → Mitarbeitende/r (gleiche Person), Mitarbeitenden-Stammdaten |
| Technische Voraussetzungen | Phase 4 |
| Tabellen | `applications`, `application_events`, `match_suggestions`, `profile_shares`, `placements`, `employees`, `employments`, `employee_bank_accounts`, `employee_children` |
| Abhängigkeiten | Phase 4 |
| Risiken | Matching wirkt wie automatische Ablehnung; Weitergaben ohne Grundlage |
| Testfälle | Weitergabe ohne Einwilligung an andere Niederlassung blockiert; anonymisiertes Profil enthält keine identifizierenden Daten; Pipeline-Übergänge mit Pflichtangaben; Umwandlung Kandidat → Mitarbeitende/r ohne Datenverlust und ohne Bewerbungsnotizen |
| Abnahmekriterien | Testfall Feststelle und Testfall Temporär durchgängig bis Platzierung |
| Richtwert | 3–4 Wochen |

### Phase 6 – Verträge, Dokumente, Einsatzplanung

| Aspekt | Inhalt |
|---|---|
| Ziel | Einsätze rechtssicher anlegen und vertraglich abbilden |
| Funktionen | Dokumentvorlagen (versioniert, mehrsprachig, Pflichtfelder), Vertragserzeugung (Rahmen, Einsatz, Verleih, Vermittlung) mit Pflichtinhalts-Prüfung, Signatur-Integration (E-4), Einsätze mit versionierten Konditionen, GAV-Unterstellung je Standort (Katalog, noch ohne Werte), Schichten, Verlängerung, Beendigung, Bewilligungsprüfung, Tarifvereinbarungen |
| Technische Voraussetzungen | Signaturanbieter verifiziert (Kapitel 10); PDF-Erzeugung |
| Tabellen | `document_templates`, `contracts`, `signature_requests`, `assignments`, `assignment_terms`, `assignment_extensions`, `planned_shifts`, `site_gav_subordinations`, `customer_rate_agreements`, `gavs`, `gav_versions`, `gav_categories`, `gav_scope_hints` |
| Abhängigkeiten | Phase 5 |
| Risiken | Vertragsinhalte unvollständig (AVG Art. 19, 22) **R-1**; GAV-Prüfung ohne Werte noch nicht möglich (Status «ungeprüft» bis Phase 8) |
| Testfälle | Vertrag ohne Pflichtfeld nicht erzeugbar; Konditionsversionen überschneiden sich nicht (Constraint); Verlängerung erzeugt neue Version und Nachtrag; abgelaufene Bewilligung blockiert |
| Abnahmekriterien | Einsatz mit Einsatz- und Verleihvertrag als PDF erzeugt und (Test-)signiert; Vorlagen von Fachperson auf Pflichtinhalte geprüft |
| Richtwert | 4–5 Wochen |

### Phase 7 – Zeiterfassung und Spesen

| Aspekt | Inhalt |
|---|---|
| Ziel | Saubere, freigegebene Rapporte und Spesen als Grundlage für Lohn und Rechnung |
| Funktionen | Rapporte im Wochenraster (Büro-Erfassung, Scan), Zeitarten, Plausibilitätsprüfungen, Freigabe durch Kunde (signierter Link) und Disposition, Korrekturen, Spesenarten und -reglement, Spesenerfassung mit Beleg, Freigabe, Abwesenheiten (ohne Diagnosen); optional einfache mobile Rapporterfassung |
| Technische Voraussetzungen | Phase 6 |
| Tabellen | `timesheets`, `time_entries`, `timesheet_approvals`, `expense_types`, `expense_claims`, `absences`, `public_holidays` |
| Abhängigkeiten | Phase 6 |
| Risiken | Arbeitszeitregeln je GAV unterschiedlich; Freigabe durch Kunden ohne Konto |
| Testfälle | Überschneidende Einträge abgewiesen; Eintrag ausserhalb Einsatzzeitraum markiert; Freigabe sperrt Einträge; Korrektur nach Freigabe als Korrektureintrag; Kundenlink läuft ab; Ereignis `timesheet.approved` genau einmal |
| Abnahmekriterien | Monat mit Test-Rapporten mehrerer Einsätze vollständig freigegeben; Auswertung Stunden je Einsatz stimmt |
| Richtwert | 3–4 Wochen |

### Phase 8 – GAV- und Versicherungsregelverwaltung

| Aspekt | Inhalt |
|---|---|
| Ziel | Alle Regelwerte versioniert, belegt und freigegeben verfügbar |
| Funktionen | Regelwerk-Datenmodell, Editor für Parameter und Tabellen, Quellenverwaltung, Vier-Augen-Freigabe, Gültigkeitsprüfung, Vorlagen für Mandanten-Regeln, Versicherer und Versicherungsverträge, Vorsorgepläne, QST-Tarifimport, Feiertagskalender, GAV-Versionen mit Mindestlöhnen, Zuschlägen, Beiträgen; GAV-Prüfung der Einsätze aktivieren (inkl. Nachprüfung bestehender Einsätze); Wartungskalender |
| Technische Voraussetzungen | **Lohnfachperson** für Erfassung und Prüfung der Werte (F-4); Bezugsquellen verifiziert (R-11) |
| Tabellen | `rule_sources`, `rule_sets`, `rule_set_versions`, `rule_version_sources`, `rule_parameters`, `rule_tables`, `rule_table_rows`, `withholding_tax_tariffs`, `insurers`, `insurance_contracts`, `employee_insurance_assignments`, `employee_payroll_profiles` |
| Abhängigkeiten | Phase 4 (Firma), Phase 6 (Einsätze/GAV-Katalog) |
| Risiken | Fehlende oder falsch erfasste Werte; Aufwand der Pflege unterschätzt |
| Testfälle | Freigabe durch dieselbe Person verhindert; überlappende freigegebene Versionen verhindert; Änderung freigegebener Version verhindert; Stichtagsabfrage liefert korrekte Version; fehlender Wert ergibt Blocker; QST-Import mit Prüfsumme |
| Abnahmekriterien | Regelwerk für das erste Abrechnungsjahr von Fachperson erfasst und von zweiter Person freigegeben, jeder Wert mit Quelle |
| Richtwert | 4–6 Wochen (ohne Erfassungsaufwand der Fachperson) |

### Phase 9 – Rechnungen und Finanzen

| Aspekt | Inhalt |
|---|---|
| Ziel | Korrekte Kundenrechnungen und Debitorenverwaltung |
| Funktionen | Verrechnungspositionen aus Rapporten, Spesen, Honoraren; Rechnungsläufe; MWST nach Regelwerk; QR-Rechnung; Gutschriften/Storno; Versand; offene Posten; camt-Import und Abgleich; Mahnwesen; Buchhaltungsexport Debitoren; Berichte Umsatz/Marge |
| Technische Voraussetzungen | Phase 7, Phase 8 (MWST-Regeln) |
| Tabellen | `billing_items`, `invoices`, `invoice_lines`, `payments_received`, `bank_imports`, `dunning_notices`, `accounting_exports` |
| Abhängigkeiten | Phasen 7, 8 |
| Risiken | Rundung und MWST; Zuschlagsregeln je Kunde |
| Testfälle | Stunden auf Rechnung = freigegebene Stunden; Tarif aus gültiger Vereinbarung; MWST-Rundung; QR-Code nach Richtlinie validiert; Storno erzeugt Gutschrift; camt-Abgleich mit Teilzahlung; Korrektur-Rapport erzeugt Nachbelastung/Gutschrift |
| Abnahmekriterien | Testmonat: alle freigegebenen Rapporte fakturiert, Summen stimmen mit Rapportauswertung; QR-Rechnungen von Testbank-Validator akzeptiert |
| Richtwert | 3–4 Wochen |

### Phase 10 – Lohnberechnung und Payroll

| Aspekt | Inhalt |
|---|---|
| Ziel | Nachvollziehbare, korrekte Lohnabrechnung nach Schweizer Recht |
| Funktionen | Lohnarten, Lohnperioden, Lohnlauf-Assistent, Engine-Bausteine 1–17, Meldungen, Vier-Augen-Freigabe, Abrechnungs-PDF, pain.001, Korrekturabrechnungen, Vorschüsse, Pfändungen, Guthaben (Ferien/13.), Buchhaltungsexport Lohn, Lohnausweis, Jahresmeldungen (Export), Arbeitgeberbescheinigung ALV, Schlussabrechnung |
| Technische Voraussetzungen | Phase 8 vollständig; Golden Cases von Lohnfachperson; Entscheid E-3 |
| Tabellen | `wage_types`, `payroll_periods`, `payroll_runs`, `payroll_inputs`, `payslips`, `payslip_lines`, `calculation_issues`, `employee_balances`, `payment_batches`, `payment_batch_items`, `annual_statements`, `social_insurance_declarations`, `wage_garnishments`, `advances` |
| Abhängigkeiten | Phasen 7, 8, 9 |
| Risiken | **Höchstes Fachrisiko:** falsche Abzüge, Sonderfälle (Ein-/Austritt, Altersgrenzen, QST-Wechsel), rückwirkende Änderungen |
| Testfälle | Siehe [Kapitel 12.4](12-tests-und-abnahme.md#124-lohn-testkatalog) – alle Kategorien; Reproduktion abgeschlossener Abrechnungen; Invarianten |
| Abnahmekriterien | Alle Golden Cases grün; Parallellauf mindestens 3 Monate ohne unerklärte Abweichung; Fachperson bestätigt schriftlich |
| Richtwert | 6–10 Wochen + Parallellauf |

### Phase 11 – KI und Automatisierungen

| Aspekt | Inhalt |
|---|---|
| Ziel | Routinearbeit reduzieren, ohne Kontrolle abzugeben |
| Funktionen | AI-Gateway (Anbieter-Abstraktion, Minimierung, Protokoll, Opt-in), CV-Extraktion, Inseratentwürfe, Zusammenfassungen, Matching-Begründungen; Automationsregeln (z. B. Erinnerung Rapport, Einsatzende, Bewilligungsablauf); M365-Integration; SMS |
| Technische Voraussetzungen | Entscheid E-7, Vertrag mit KI-Anbieter, R-6 |
| Tabellen | `ai_processing_log`, `candidate_cv_extractions`, `automation_rules`, `message_threads`, `messages`, `message_links`, `message_templates`, `integration_connections` |
| Abhängigkeiten | Phasen 5, 7 |
| Risiken | Falsche Extraktion wird ungeprüft übernommen; Prompt-Injection; Datenabfluss |
| Testfälle | Extraktion speichert nichts ohne Bestätigung; Anweisungen im CV werden ignoriert und gemeldet; Opt-out verhindert jeden KI-Aufruf; Protokoll vollständig; Automationen respektieren Rechte und Löschfristen |
| Abnahmekriterien | KI-Funktionen nur mit Opt-in aktiv; Messung Übernahmequote/Korrekturen auf Testdaten dokumentiert |
| Richtwert | 3–4 Wochen |

### Phase 12 – Kundenportal, Mitarbeiterportal, SaaS-Abonnements

| Aspekt | Inhalt |
|---|---|
| Ziel | Selbstbedienung für Mitarbeitende und Kunden; Plattform verkaufsbereit |
| Funktionen | Mitarbeiterportal (PWA): Rapporte, Spesen, Dokumente, Lohnabrechnungen, Abwesenheiten, Profiländerungen mit Bestätigung, Datenschutz-Selbstauskunft; Kundenportal: Rapportfreigabe, Einsätze, geteilte Profile, Rechnungen; Pläne, Module, Abos, Nutzungszählung, Abo-Rechnungen (E-6), Selbstregistrierung mit Prüfung, Einrichtungsassistent, Mandanten-Export, Webhooks/API |
| Technische Voraussetzungen | Phasen 9, 10; E-5, E-6 |
| Tabellen | `plans`, `plan_prices`, `plan_features`, `subscriptions`, `tenant_feature_overrides`, `usage_records`, `subprocessors`, `webhook_endpoints` |
| Abhängigkeiten | Phasen 9, 10 |
| Risiken | Portalzugang als Angriffsfläche; Bankänderung als Betrugsvektor |
| Testfälle | Portal-Benutzer sieht nur eigene Daten (manipulierte IDs); Bankänderung erfordert Bestätigung und Vier Augen; gesperrtes Modul in API abgewiesen; Nutzungszählung korrekt; Mandanten-Export vollständig |
| Abnahmekriterien | Test-Mitarbeitende/r erfasst Rapport auf dem Handy, Kunde gibt frei, Lohnabrechnung erscheint im Portal; zweiter Test-Mandant per Assistent eingerichtet |
| Richtwert | 4–6 Wochen |

### Phase 13 – Gesamttests, Sicherheit, Produktivsetzung

| Aspekt | Inhalt |
|---|---|
| Ziel | Sicherer, rechtlich geprüfter Produktivbetrieb mit der eigenen Firma |
| Funktionen | End-to-End-Regression, Last- und Performancetest, externer Penetrationstest, Datenschutz-Folgenabschätzung, Auftragsbearbeitungsvertrag und Unterauftragsbearbeiter-Liste, Datenschutzerklärung, Betriebsdokumentation, Notfallübung, Datenübernahme aus Altsystem (falls nötig), Schulung, Go-live-Checkliste |
| Technische Voraussetzungen | Alle Phasen abgenommen; Fachpersonen (Recht, Lohn) verfügbar |
| Tabellen | keine neuen |
| Abhängigkeiten | Alle |
| Risiken | Befunde aus Penetrationstest verzögern Go-live; Datenübernahme fehlerhaft |
| Testfälle | Vollständiger Monatszyklus (Kandidat → Einsatz → Rapport → Lohn + Rechnung → Zahlung → Buchhaltung) mit zwei Mandanten parallel; Wiederherstellung unter Zeitmessung (RTO/RPO); Isolationstests unter Last |
| Abnahmekriterien | Keine offenen kritischen/hohen Sicherheitsbefunde; R-Punkte für Go-live erledigt; Parallellauf Lohn bestanden; deine schriftliche Freigabe |
| Richtwert | 3–4 Wochen |

## 11.5 Gesamtbild

| Block | Phasen | Richtwert (Summe) |
|---|---|---|
| Grundlage | 1–3 | 7–10 Wochen |
| Vermittlung | 4–5 | 7–9 Wochen |
| Verleih-Betrieb | 6–7 | 7–9 Wochen |
| Regelwerk und Finanzen | 8–10 | 13–20 Wochen + Parallellauf |
| Erweiterung und Go-live | 11–13 | 10–14 Wochen |
| **Total** | | **ca. 44–62 Wochen** reine Entwicklung, ohne Wartezeiten auf Fachpersonen und Entscheide |

Ein **früherer Nutzen** ist möglich: Nach Phase 5 kann die Vermittlung (ohne Verleih-Lohn) intern genutzt werden, sobald Datenschutz-Grundbau, Sicherheitsprüfung light und Auftragsbearbeitungsverträge stehen. Das wäre ein eigener kleiner Go-live **[Entscheid E-15]**.
