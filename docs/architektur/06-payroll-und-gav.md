# 6. Konzept Schweizer Lohnberechnung und GAV-Regelwerk

> **Wichtig:** Dieses Kapitel enthält **keine** Beitragssätze, Grenzbeträge, Mindestlöhne oder Zuschläge. Es beschreibt, *wie* die Software mit solchen Werten umgeht. Alle Werte werden später von einer Fachperson mit Quelle und Gültigkeit im Regelwerk erfasst und von einer zweiten Person freigegeben ([ADR-0005](adr/0005-regelwerk-als-daten.md)).
> Eine separate, quellenbelegte Recherche zu BVG und Spesen liegt in [`../regelwerk/bvg-und-spesen-recherche.md`](../regelwerk/bvg-und-spesen-recherche.md). Sie ist Arbeitsmaterial und ersetzt die Freigabe im Regelwerk nicht.

## 6.1 Grundsätze

| Nr. | Grundsatz | Folge im System |
|---|---|---|
| L1 | Logik und Werte sind getrennt | Der Code kennt nur Parameter-Schlüssel (`ahv_iv_eo.rate_employee`), nie Zahlen |
| L2 | Jeder Wert hat Quelle und Gültigkeit | `rule_sources` + `rule_set_versions.valid_during`; ohne Quelle keine Freigabe |
| L3 | Vier Augen | Erfassen und Freigeben durch zwei verschiedene Personen |
| L4 | Stichtagsprinzip | Für jede Lohnperiode wird die am Stichtag gültige, freigegebene Version gewählt |
| L5 | Fehlender Wert = Blocker | Kein Rechnen mit Standardwert oder 0; Lohnabrechnung wird blockiert und erklärt |
| L6 | Nachvollziehbarkeit | Jede Lohnzeile speichert Regelversion, eingesetzte Werte und eine lesbare Herleitung |
| L7 | Unveränderlichkeit | Freigegebene Regelversionen und abgeschlossene Abrechnungen werden nie geändert; Korrektur über neue Version bzw. Korrekturabrechnung |
| L8 | Dezimal rechnen | Keine Gleitkommazahlen ([ADR-0008](adr/0008-geldbetraege-dezimal.md)); Rundung nur an definierten Stellen nach Regel |
| L9 | Mensch entscheidet | Die Software schlägt vor (GAV-Unterstellung, Kategorie), die verantwortliche Person bestätigt |
| L10 | Reproduzierbar | Eine Abrechnung kann jederzeit mit denselben Eingaben und Regeln identisch nachgerechnet werden (Engine-Version wird gespeichert) |

## 6.2 Zuständigkeit für Regelwerte

| Ebene | Wer pflegt | Beispiele (nur Art, keine Werte) |
|---|---|---|
| Plattform-Regelwerk | Regelpflege des Betreibers, Freigabe Regelprüfung | Bundesweite Sozialversicherungsparameter, Quellensteuertarife (Import), Feiertagskalender, GAV Personalverleih, AVE-Branchen-GAV |
| Mandanten-Regelwerk | Lohnbuchhaltung des Mandanten, Freigabe zweite Person | Ausgleichskasse und deren Verwaltungskosten, UVG-/KTG-Verträge (Prämiensätze des eigenen Vertrags), Vorsorgeplan der eigenen Pensionskasse, Familienausgleichskasse, Spesenreglement, Rundungs- und Auszahlungsregeln |
| Einsatz | Disposition / Lohnbuchhaltung | GAV-Unterstellung, Kategorie, Erfahrungsstufe, vereinbarter Lohn ≥ Mindestlohn |
| Mitarbeitende/r | Lohnbuchhaltung | Quellensteuerpflicht und Tarifcode, Kinder, Konfession, Vorsorgeplan-Zuordnung, Pfändung |

Die Plattform liefert für Mandanten-Regelwerke **Vorlagen ohne Werte** (Struktur und Pflichtfelder). Der Mandant trägt die Werte aus seinen eigenen Verträgen ein.

## 6.3 Datenmodell des Regelwerks (Kurzfassung)

Siehe [Kapitel 3](03-datenbankmodell.md) und Tabellengruppe `regelwerk` in [`schema.dbml`](datenbank/schema.dbml).

```mermaid
flowchart LR
  RS[rule_sets<br/>Domäne + Schlüssel] --> RV[rule_set_versions<br/>Gültigkeit, Status, Freigabe]
  RV --> RP[rule_parameters<br/>Schlüssel → Wert]
  RV --> RT[rule_tables / rows<br/>z. B. Altersstaffeln, Mindestlohntabellen]
  RV --> SRC[rule_version_sources<br/>Fundstelle] --> S[rule_sources<br/>Gesetz, Weisung, GAV, Police]
  GAV[gavs] --> GV[gav_versions<br/>Gültigkeit, AVE-Zeitraum] --> RV
  GV --> GC[gav_categories]
  IC[insurance_contracts<br/>Mandant] --> RS
```

### Domänen und Parameter-Schlüssel (Auswahl, ohne Werte)

| Domäne | Parameter / Tabellen (Schlüssel) | Typische Quelle |
|---|---|---|
| `ahv_iv_eo` | `rate_employee`, `rate_employer`, `exempt_amount_retiree_monthly`, `minor_earnings_threshold_annual`, `contribution_start_age_rule` | AHVG/AHVV, BSV-Wegleitungen |
| `ahv_admin_cost` | `rate_on_contributions` | Verfügung der Ausgleichskasse (Mandant) |
| `alv` | `rate_employee`, `rate_employer`, `ceiling_annual`, `solidarity_rate_employee`, `solidarity_rate_employer`, `solidarity_threshold_annual` | AVIG/AVIV |
| `uvg` | `max_insured_salary_annual`, Tabelle `bu_rates_by_class`, Tabelle `nbu_rates_by_class`, `nbu_min_weekly_hours` | UVG/UVV; Police (Mandant) |
| `uvg_supplement` | Tabelle `rates_by_class` | Police (Mandant) |
| `ktg` | Tabelle `rates_by_class_and_gender`, `waiting_days`, `employer_share` | Police (Mandant) bzw. GAV |
| `bvg` | `entry_threshold_annual`, `coordination_deduction_annual`, `min_coordinated_salary_annual`, `max_salary_annual`, Tabelle `age_credit_rates`, `entry_age_rule`, Regeln für befristete Anstellungen | BVG/BVV 2; **Vorsorgeplan** (Mandant) kann abweichen |
| `fak` | `rate_employer`, `rate_employee` (falls Kanton vorsieht), Tabelle `allowance_amounts_by_type` | FamZG + kantonales Recht, FAK (Mandant) |
| `qst` | Import `withholding_tax_tariffs`, `commission_rate`, Regeln für Tarifbestimmung und Satzbestimmung | ESTV, kantonale Steuerverwaltungen |
| `vacation` | Tabelle `vacation_entitlement_by_age`, `payout_method` | OR Art. 329a ff.; GAV |
| `holidays` | `public_holidays` + Tabelle `holiday_compensation_rule` | Kantonales Recht, GAV |
| `gav` (je GAV-Version) | Tabelle `minimum_wages` (Kategorie × Region × Erfahrung), Tabelle `surcharges` (Nacht, Sonntag, Überstunden …), `vacation_rate`, `holiday_rate`, `thirteenth_salary_rule`, `training_contribution_rate`, `enforcement_contribution_rate`, `early_retirement_contribution`, Tabelle `expense_rules`, `ktg_rule`, `working_hours_weekly` | GAV-Text, AVE-Beschluss (BBl), paritätische Kommission |
| `expenses` | Tabelle `expense_types_rules` (Pauschale/effektiv, Belegpflicht, Sozialversicherungs- und Steuerbehandlung) | Spesenreglement (Mandant), ggf. kantonale Genehmigung, GAV |
| `rounding` | `payslip_rounding_increment`, `contribution_rounding_rule` | Mandant, Vorgaben der Versicherer |
| `garnishment` | Regeln für Existenzminimum aus Verfügung, Reihenfolge | Verfügung Betreibungsamt (je Fall erfasst) |

**[Fachlich prüfen F-4]:** Vollständigkeit und Benennung der Parameter-Schlüssel mit einer Lohnfachperson abstimmen, bevor Phase 8 beginnt.

## 6.4 Berechnungsablauf (Lohn-Engine)

Die Engine ist eine **Abfolge kleiner, einzeln testbarer Bausteine**. Jeder Baustein liest Eingaben und Regelwerte, erzeugt Lohnzeilen und Meldungen. Reihenfolge ist fest und versioniert.

```mermaid
flowchart TB
  IN[Eingaben sammeln:<br/>freigegebene Rapporte, Spesen, manuelle Eingaben,<br/>Abwesenheiten, Stammdaten am Stichtag] --> RULES
  RULES[Regelversionen am Stichtag laden<br/>→ fehlend = Blocker] --> B1
  B1[1 Grundlohn je Einsatz<br/>Stunden × Satz bzw. Monatslohn anteilig] --> B2
  B2[2 Zuschläge<br/>Überstunden, Nacht, Sonntag, Feiertag lt. GAV/Vertrag] --> B3
  B3[3 Ferien-, Feiertags- und 13.-Monatslohn-Anteile<br/>laufend oder angespart lt. Regel] --> B4
  B4[4 Weitere Bezüge<br/>Prämien, Zulagen, Lohnfortzahlung, Taggeldkorrektur] --> B5
  B5[5 Familienzulagen<br/>lt. FAK-Regel und Anspruch] --> B6
  B6[6 Bruttolohn und Bemessungsgrundlagen je Versicherung<br/>gemäss Lohnart-Regel am Stichtag] --> B7
  B7[7 AHV/IV/EO] --> B8[8 ALV] --> B9[9 UVG BU/NBU, UVG-Zusatz]
  B9 --> B10[10 KTG] --> B11[11 BVG<br/>Eintrittsschwelle, Koordinierter Lohn, Plan] --> B12
  B12[12 GAV-Beiträge<br/>Weiterbildung, Vollzug, Frühpension – AVG Art. 20] --> B13
  B13[13 Quellensteuer<br/>Tarif, satzbestimmender Lohn] --> B14
  B14[14 Spesen<br/>nicht lohnrelevant, separat ausgewiesen] --> B15
  B15[15 Verrechnungen<br/>Vorschüsse, Pfändung bis Existenzminimum] --> B16
  B16[16 Rundung und Nettolohn / Auszahlung] --> B17
  B17[17 Arbeitgeberkosten<br/>AG-Anteile, Verwaltungskosten, FAK] --> CHK
  CHK[Plausibilitätsprüfungen<br/>→ Warnungen / Blocker] --> OUT[Abrechnungsentwurf]
```

### Bausteine im Detail

| Nr. | Baustein | Eingaben | Regel-Domänen | Typische Meldungen |
|---|---|---|---|---|
| 1 | Grundlohn | Zeiteinträge, `assignment_terms.pay_rate`, Monatslohn | `gav.minimum_wages` | `BELOW_GAV_MINIMUM` (Blocker), `NO_APPROVED_TIMESHEET` |
| 2 | Zuschläge | Zeiteinträge mit Zeitart (Nacht/Sonntag/Feiertag/Überzeit), Arbeitszeitmodell | `gav.surcharges`, Vertrag | `SURCHARGE_RULE_MISSING` |
| 3 | Ferien/Feiertage/13. | Grundlohn, Alter, Auszahlungsmodus | `vacation`, `holidays`, `gav.*` | `VACATION_RATE_MISSING`; Hinweis, dass laufende Ferienauszahlung nur unter Voraussetzungen zulässig ist **[Rechtlich prüfen R-9]** |
| 4 | Weitere Bezüge | `payroll_inputs`, Abwesenheiten | Lohnart-Regeln | `INPUT_NOT_APPROVED` |
| 5 | Familienzulagen | `employee_children`, Anspruchsprüfung | `fak` | `FAK_CLAIM_UNCLEAR` (Warnung) |
| 6 | Bemessungsgrundlagen | alle Lohnzeilen | Lohnart → Beitragspflicht je Versicherung | `WAGE_TYPE_TREATMENT_MISSING` |
| 7 | AHV/IV/EO | AHV-Lohn, Alter, Rentnerstatus | `ahv_iv_eo` | `AGE_RULE_APPLIED` (Info) |
| 8 | ALV | ALV-Lohn, kumulierter Jahreslohn | `alv` | — |
| 9 | UVG | UVG-Lohn, Klasse, Wochenstunden (NBU-Pflicht) | `uvg`, `uvg_supplement`, Police | `UVG_CLASS_MISSING` |
| 10 | KTG | KTG-Lohn, Klasse | `ktg`, Police, GAV | `KTG_CONTRACT_MISSING` |
| 11 | BVG | Jahreslohn-Hochrechnung, Alter, Anstellungsdauer, Plan | `bvg`, Vorsorgeplan | `BVG_ENTRY_CHECK` (Warnung bei befristeten Einsätzen), `PENSION_PLAN_MISSING` |
| 12 | GAV-Beiträge | GAV-pflichtiger Lohn | `gav.*_contribution*` | `GAV_CONTRIBUTION_MISSING` |
| 13 | Quellensteuer | QST-Lohn, Kanton, Tarifcode, Kinder, Kirche | `qst`, Tarifimport | `QST_TARIFF_MISSING` (Blocker), `QST_CODE_UNCERTAIN` |
| 14 | Spesen | freigegebene Spesen | `expenses`, `gav.expense_rules` | `EXPENSE_RULE_MISSING` |
| 15 | Verrechnungen | Vorschüsse, Pfändungsverfügung | `garnishment` | `GARNISHMENT_EXCEEDS_LIMIT` (Blocker) |
| 16 | Rundung/Netto | alle Zeilen | `rounding` | `NEGATIVE_NET` (Blocker) |
| 17 | AG-Kosten | AG-Anteile | alle | — |

**Vorrangregeln** (in dieser Reihenfolge, je Wert):
1. Zwingendes Recht (Gesetz/Verordnung) als Mindeststandard
2. Allgemeinverbindlich erklärter GAV des Einsatzbetriebs (AVG Art. 20) bzw. GAV Personalverleih
3. Einzelarbeitsvertrag / Einsatzvertrag, **nur wenn für Mitarbeitende günstiger**
4. Mandanten-Einstellungen

Die Engine wendet keine Vorrangregel stillschweigend an, die eine Abweichung erzeugt: Wenn Vertrag und GAV unterschiedliche Werte haben, wird der günstigere angewendet **und** ein Hinweis angezeigt. **[Rechtlich prüfen R-10]:** Verhältnis GAV Personalverleih ↔ Branchen-GAV des Einsatzbetriebs im Detail (welcher gilt für welche Bestimmung).

**Was für Temporäre aus dem Branchen-GAV gilt** (*Geprüft (Fedlex)*, AVV Art. 48a): Als «Lohnbestimmungen» gelten Mindestlohn (Spesen werden nicht hinzugerechnet), Spesen, Zuschläge (Überstunden, Schicht, Akkord, Nacht, Sonntag, Feiertag), anteilsmässiger Ferienlohn und 13. Monatslohn, bezahlte Feier- und Ruhetage, Lohnfortzahlung nach OR Art. 324a und KTG-Prämienanteil. Als «Arbeitszeitbestimmungen» gelten ordentliche Arbeitszeit, 5-Tage-Woche, Überstunden/Nacht/Sonntag/Schicht, Ferien und Feiertage, Absenzen, Ruhezeiten und Pausen sowie Reise- und Wartezeiten. Die Engine bildet genau diese Bereiche als GAV-Parameter ab (`gav.*`); was nicht darunter fällt, kommt aus dem GAV Personalverleih bzw. dem Vertrag.

**Designfolgen aus der BVG-/Spesen-Recherche** (Werte dort, nicht hier):
- **Beiträge:** Die Berufsbeiträge des GAV Personalverleih ersetzen nach dessen Art. 8 Abs. 6 die Vollzugs- und Weiterbildungsbeiträge der in Art. 3 erfassten Branchen-GAV. Beiträge für den flexiblen Altersrücktritt (z. B. FAR) des Branchen-GAV bleiben geschuldet (AVG Art. 20 Abs. 3; AVV Art. 48c, *Geprüft (Fedlex)*). Baustein 12 braucht darum je GAV-Version eine Kennzeichnung, welche Beiträge für Verleihbetriebe gelten.
- **BVG im Personalverleih:** Der GAV Personalverleih rechnet den versicherten Lohn auf Stundenbasis mit eigenen Stundenwerten; die Versicherungspflicht hängt u. a. von Unterstützungspflichten gegenüber Kindern und von der Einsatzdauer ab. Baustein 11 unterstützt darum zwei Methoden: Jahreslohn-Methode (BVG/BVV 2) und Stunden-Methode (GAV PV), Auswahl über den Vorsorgeplan.
- **Spesen vs. Lohn:** Ob eine GAV-Zulage (z. B. Mittags- oder Baustellenzulage) Spese oder Lohn ist, entscheidet die Lohnart-Regel je Stichtag, nicht der Code. Pauschalspesen für das ganze Personal eines Verleihers sind nach BSV-Praxis nicht zulässig (Recherche Abschnitt E) – das Spesenreglement des Mandanten wird darauf geprüft.

## 6.5 GAV-Bestimmung je Einsatz

```mermaid
flowchart TB
  A[Einsatz anlegen] --> B[Einsatzbetrieb / Standort]
  B --> C{Standort hat bestätigte<br/>GAV-Unterstellung?<br/>site_gav_subordinations}
  C -->|ja| D[GAV-Version am Einsatzbeginn vorschlagen]
  C -->|nein| E[Hinweise aus NOGA-Code / Stichworten<br/>gav_scope_hints anzeigen]
  E --> F[Disponent/in wählt GAV oder 'kein AVE-GAV'<br/>mit Begründung]
  F --> G[Unterstellung am Standort speichern<br/>mit Quelle/Begründung]
  G --> D
  D --> H[Kategorie / Erfahrungsstufe wählen]
  H --> I{Lohn ≥ Mindestlohn<br/>lt. gav_categories + Tabelle?}
  I -->|nein| J[Blocker: Einsatzkonditionen<br/>nicht speicherbar]
  I -->|ja| K[assignment_terms mit gav_version_id,<br/>gav_category_id, gav_check_status = ok]
  K --> L{Neue GAV-Version<br/>während Einsatz?}
  L -->|ja| M[Neue Konditionsversion vorschlagen,<br/>Aufgabe an Disposition]
```

- **Keine automatische Unterstellung.** Ob ein Betrieb einem AVE-GAV untersteht, hängt vom Geltungsbereich ab (Branche, Tätigkeit, Region, Betriebsgrösse) und ist eine fachliche Beurteilung. Das System dokumentiert die Entscheidung und wer sie getroffen hat.
- **Unterstellung des Standorts**, nicht des Kunden: Ein Kunde kann Standorte mit unterschiedlicher Tätigkeit haben.
- **Fehlende GAV-Werte** (z. B. Mindestlohntabelle für eine Region noch nicht erfasst) sind ein Blocker für die Lohnabrechnung, aber nicht für die Einsatzplanung (dort Warnung).

## 6.6 Lebenszyklus einer Regelversion

```mermaid
stateDiagram-v2
  [*] --> draft: Regelpflege erfasst Werte + Quelle
  draft --> in_review: zur Prüfung senden (Pflicht: Quelle, Gültigkeit, alle Pflichtparameter)
  in_review --> draft: zurückgewiesen mit Kommentar
  in_review --> approved: zweite Person gibt frei
  approved --> superseded: Nachfolgeversion freigegeben
  approved --> withdrawn: Fehler entdeckt, Rückzug mit Begründung
  superseded --> [*]
  withdrawn --> [*]
```

| Regel | Umsetzung |
|---|---|
| Keine Überschneidung | Exclusion Constraint auf `valid_during` je `rule_set_id` für freigegebene Versionen |
| Keine Änderung nach Freigabe | Trigger verbietet UPDATE auf Parameter/Tabellen freigegebener Versionen |
| Rückzug | Nur mit Begründung; das System listet alle Abrechnungen, die die Version verwendet haben, und erzeugt Aufgaben für Korrekturen |
| Rückwirkende Änderung | Neue Version mit rückwirkender Gültigkeit → Engine zeigt betroffene, bereits abgeschlossene Perioden und schlägt Korrekturabrechnungen vor (nie automatische Änderung) |
| Prüfsumme | Jede Version hat eine Prüfsumme; der Lohnlauf speichert die Prüfsummen aller verwendeten Versionen (`rule_snapshot_hash`) |

## 6.7 Aktualisierungsprozess (jährlich und laufend)

```mermaid
flowchart LR
  W[Beobachten:<br/>BSV, SECO, ESTV, Kantone,<br/>paritätische Kommissionen,<br/>Versicherer, Pensionskasse] --> D[Änderung erkannt]
  D --> E[Entwurf neue Version<br/>Werte + Quelle + Gültigkeit]
  E --> R[Prüfung durch zweite Person<br/>Vergleich mit Quelle]
  R --> T[Testrechnung mit Golden Cases<br/>alt vs. neu]
  T --> A[Freigabe]
  A --> N[Benachrichtigung an Mandanten<br/>mit Änderungsübersicht]
```

- **Kalender:** Ein Wartungsplan erinnert jährlich (typischerweise im 4. Quartal) an die Prüfung aller Domänen für das Folgejahr und laufend an Ablaufdaten von AVE-Beschlüssen (`gav_versions.ave_valid_during`).
- **Mandanten-Regelwerk:** Das System erinnert die Lohnbuchhaltung, wenn eine Mandanten-Regel (z. B. UVG-Vertrag) für das Folgejahr noch keine freigegebene Version hat.
- **Quellensteuer:** Tarifdateien werden über einen kontrollierten Import eingelesen (Format, Prüfsumme, Stichproben), nicht von Hand abgetippt. **[Rechtlich prüfen R-11]:** Aktuelles Format, Bezugsquelle und Abrechnungsverfahren je Kanton verifizieren.

## 6.8 Warnungen, Blocker und Freigabe

| Schweregrad | Wirkung | Beispiel |
|---|---|---|
| Blocker | Abrechnung kann nicht freigegeben werden | Fehlende Regelversion, Lohn unter GAV-Minimum, fehlender QST-Tarif, negativer Nettolohn |
| Warnung | Freigabe nur mit Kommentar (Pflichtfeld) | Unklare FAK-Berechtigung, BVG-Eintritt bei befristetem Einsatz prüfen, ungewöhnliche Abweichung zum Vormonat |
| Info | Nur Anzeige | Altersregel angewendet, Rundung |

**Plausibilitätsprüfungen** (Beispiele): Abweichung Nettolohn > einstellbare Schwelle zum Vormonat; Stunden pro Woche über Arbeitszeitgrenzen; Einsatz ohne Rapport; Rapport ohne Einsatz; Mitarbeitende/r mit abgelaufener Arbeitsbewilligung; doppelte Zeiteinträge.

**Lohnlauf-Status:** `created → calculating → calculated → in_review → approved` (Vier Augen) → Zahlungsdatei → Periode `closed`. Nach Abschluss sind Abrechnungen unveränderlich.

## 6.9 Korrekturen

- **Vor Abschluss:** Neu berechnen jederzeit möglich; jede Berechnung ersetzt den Entwurf, die Historie bleibt im Audit.
- **Nach Abschluss:** Korrekturabrechnung (`payroll_runs.kind = correction`) mit Verweis auf die Originalabrechnung (`corrects_payslip_id`). Die Engine berechnet die korrigierte Abrechnung vollständig neu und weist nur die **Differenz** zur Auszahlung aus.
- **Rapportkorrektur nach Abschluss:** Neuer Zeiteintrag mit `corrects_entry_id`; fliesst in die nächste Periode oder eine Korrekturabrechnung, und parallel in eine Rechnungskorrektur (Gutschrift/Nachbelastung).
- **Jahresübergreifend:** Korrekturen für abgeschlossene Jahre erzeugen Hinweise für Lohnausweis- und Meldekorrekturen. **[Rechtlich prüfen R-12]:** Verfahren für Korrekturen nach Jahresmeldung (AHV, UVG, QST).

## 6.10 Ergebnisse und Ausgaben

| Ausgabe | Inhalt | Phase |
|---|---|---|
| Lohnabrechnung (PDF, Portal) | Alle Zeilen mit Bezeichnung, Menge, Satz, Betrag; Arbeitgeberanteile optional | 10 |
| Lohnjournal / Lohnartenliste | Je Periode, je Lohnart, je Kostenstelle | 10 |
| Zahlungsdatei | ISO 20022 pain.001 (Schweizer Implementierungsrichtlinien) | 10 |
| Buchhaltungsexport | CSV/Format je Buchhaltungssystem (siehe [Kapitel 10](10-integrationen.md)) | 10 |
| Lohnausweis | Formular 11 nach Wegleitung ESTV | 10 |
| Jahresmeldungen | AHV, UVG, KTG, BVG, FAK; QST-Abrechnungen je Kanton | 10 (manuell/Export), später Swissdec ELM |
| Arbeitgeberbescheinigung ALV | Formular nach Vorgabe | 10 |
| Swissdec ELM | Elektronische Lohnmeldung über Distributor | Später, nach Zertifizierung **[Entscheid E-3]** |

## 6.11 Qualitätssicherung

| Massnahme | Beschreibung |
|---|---|
| Golden Cases | Testfälle mit Eingaben und erwartetem Ergebnis, **von einer Lohnfachperson erstellt oder bestätigt**; laufen bei jeder Code- und Regeländerung |
| Bausteintests | Jeder Baustein einzeln mit Grenzfällen (Grenzbeträge genau erreicht, Monatswechsel, Ein-/Austritt im Monat, Alterswechsel im Monat) |
| Eigenschaftsbasierte Tests | Invarianten: Netto = Brutto − Abzüge + Spesen ± Verrechnungen; keine negativen Beiträge; Rundung nur einmal |
| Parallellauf | Vor Go-live mindestens 3 Monate parallel zum bisherigen Lohnsystem; Abweichungen werden erklärt oder behoben |
| Reproduktion | Abgeschlossene Abrechnungen werden periodisch nachgerechnet; Abweichung = Alarm |
| Swissdec-Testfälle | Falls Zertifizierung angestrebt: offizielle Testfälle als Abnahmekriterium |

**[Rechtlich prüfen R-2]** bleibt bestehen: Die Liste der relevanten Gesetze (AHVG, IVG, EOG, AVIG, UVG, KVG/KTG-Verträge, BVG, FamZG, DBG/StHG und kantonale Quellensteuer, AVG/AVV, ArG/ArGV, OR) ist vor Phase 8 von einer Fachperson zu bestätigen.
