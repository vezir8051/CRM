# 5. Rollen- und Berechtigungskonzept

## 5.1 Grundsätze

1. **Minimalprinzip:** Jede Rolle erhält nur die Rechte, die sie für ihre Arbeit braucht (DSG Art. 6 Abs. 2, Art. 8; AVG Art. 7 Abs. 3 und Art. 18 Abs. 3).
2. **Rechte statt Rollen im Code:** Der Code prüft nur Rechte (`candidate.read`), nie Rollennamen. Rollen sind Bündel von Rechten und vom Mandanten anpassbar.
3. **Drei Dimensionen:** *Was* (Recht) × *Wo* (Niederlassungsbereich) × *Welche Felder* (sensible Felder separat).
4. **Vier-Augen-Prinzip** für Freigaben mit finanziellen oder rechtlichen Folgen.
5. **Prüfung im Backend**, die Oberfläche blendet nur aus. Jede Ablehnung wird protokolliert (Sicherheitsmonitoring).
6. **Kein Selbst-Erhöhen:** Niemand kann sich selbst Rechte geben oder eigene Lohnänderungen freigeben.

## 5.2 Rechtemodell

```mermaid
flowchart LR
  U[Benutzer] --> M[Mitgliedschaft<br/>im Mandanten]
  M --> MR[Rollenzuweisung<br/>+ Niederlassungsbereich]
  MR --> R[Rolle]
  R --> P[Rechte<br/>resource.action]
  M --> X[Ausnahmen:<br/>befristete Zusatzrechte]
  P --> C{Prüfung}
  X --> C
  C -->|Recht + Bereich + Feldstufe| OK[erlaubt]
  C -->|sonst| NO[abgelehnt + protokolliert]
```

**Recht** = `ressource.aktion`, z. B. `candidate.read`, `payroll_run.approve`.
**Bereich** (`scope`): `own` (nur eigene Datensätze bzw. zugewiesene), `branch` (zugewiesene Niederlassungen), `tenant` (ganze Firma).
**Feldstufe:** sensible Felder haben eigene Rechte (Abschnitt 5.5).

Ein Benutzer kann mehrere Rollen haben; die Rechte werden vereinigt, der Bereich gilt je Rollenzuweisung.

## 5.3 Rollen

### Plattform (Betreiber)

| Rolle | Zweck | Mandantendaten |
|---|---|---|
| Plattform-Admin | Mandanten, Pläne, Betrieb | Nein (nur Metadaten: Name, Status, Nutzung) |
| Plattform-Support | Hilfe bei Problemen | Nur mit befristeter Freigabe durch Mandanten-Admin, standardmässig lesend |
| Regelpflege | Globale Regelwerte erfassen (Quellensteuertarife, Feiertage, Vorlagen für Regelwerte) | Nein |
| Regelprüfung | Zweite Person für die Freigabe von Regelversionen | Nein |

### Mandant (Personalfirma)

| Rolle | Kurzbeschreibung | Bereich (Standard) |
|---|---|---|
| Mandanten-Admin | Benutzer, Rollen, Einstellungen, Integrationen, Datenschutzfunktionen | tenant |
| Geschäftsleitung | Alles lesen, Berichte, Freigaben mit hohem Betrag | tenant |
| Filialleitung | Wie Personalberatung + Freigaben + Berichte der Filiale | branch |
| Personalberater/in | Kandidaten, Kunden, Stellen, Vermittlung, Verträge vorbereiten | branch |
| Disponent/in | Einsätze, Schichten, Rapporte prüfen, Mitarbeitende einsetzen | branch |
| Lohnbuchhaltung | Lohnprofile, Lohnläufe, Zahlungen, Jahresabschluss, Lohndaten sehen | tenant |
| Fakturierung | Rechnungen, Debitoren, Mahnungen | tenant oder branch |
| Buchhaltung (lesend) | Exporte, Rechnungen und Zahlungen lesen | tenant |
| Datenschutzverantwortliche/r | Auskunftsbegehren, Löschläufe, Verzeichnis, Protokolle | tenant |
| Externer Treuhänder | Lohn- und Buchhaltungsdaten lesen/exportieren, befristet | tenant |

### Portale

| Rolle | Zugang |
|---|---|
| Portal Mitarbeitende | Eigene Daten, eigene Einsätze, Rapporte erfassen, Spesen einreichen, eigene Lohnabrechnungen und Dokumente, Abwesenheiten melden, Änderungen beantragen |
| Portal Kundenkontakt | Stellen der eigenen Firma, freigegebene Kurzprofile, Einsätze an eigenen Standorten, Rapporte freigeben, Rechnungen der eigenen Firma |

## 5.4 Berechtigungsmatrix (Standardrollen)

Legende: **V** = voll (lesen, erstellen, ändern, löschen nach Regeln) · **B** = bearbeiten (ohne löschen) · **L** = lesen · **F** = freigeben · **–** = kein Zugriff · ¹ = nur Niederlassungsbereich · ² = nur eigene/zugewiesene · ³ = nur mit Feldrecht für sensible Felder

| Bereich | Admin | GL | Filiale | Berater | Dispo | Lohn | Faktura | Buchh. | DS | Treuh. |
|---|---|---|---|---|---|---|---|---|---|---|
| Benutzer & Rollen | V | L | L¹ | – | – | – | – | – | L | – |
| Firmeneinstellungen | V | L | L | – | – | L | L | L | L | – |
| Kandidaten | L | L | V¹ | V¹ | L¹ | – | – | – | L | – |
| Kandidaten-Dokumente (CV) | – | L | V¹ | V¹ | L¹ | – | – | – | L | – |
| Kunden & Kontakte | L | L | V¹ | V¹ | B¹ | L | B | L | L | – |
| Stellen | L | L | V¹ | V¹ | L¹ | – | – | – | – | – |
| Bewerbungen / Vermittlung | – | L | V¹ | V¹ | L¹ | – | – | – | L | – |
| Profil an Kunde senden | – | – | F¹ | B¹ | – | – | – | – | L | – |
| Mitarbeitende (Stammdaten) | L | L | V¹ | B¹ | B¹ | B | – | – | L | L |
| Lohnprofil, Bank, AHV-Nr. | – | L³ | – | – | – | V³ | – | – | L³ | L³ |
| Verträge | – | L | F¹ | B¹ | B¹ | L | – | – | L | L |
| Einsätze | – | L | V¹ | B¹ | V¹ | L | L | – | – | – |
| Einsatzkonditionen (Tarif) | – | L | F¹ | B¹ | B¹ | L | L | – | – | – |
| Rapporte & Zeiten | – | L | F¹ | L¹ | V¹ | L | L | – | – | L |
| Spesen | – | L | F¹ | L¹ | B¹ | V | L | – | – | L |
| Regelwerk (Mandant) | – | L | – | – | – | V | – | – | – | L |
| Lohnläufe | – | F | – | – | – | V | – | L | – | L |
| Lohnabrechnungen | – | L³ | – | – | – | V³ | – | – | – | L³ |
| Zahlungen (Lohn) | – | F | – | – | – | B | – | L | – | L |
| Rechnungen | – | L | L¹ | L¹ | L¹ | – | V | L | – | L |
| Mahnungen | – | F | – | – | – | – | V | L | – | – |
| Berichte Umsatz/Marge | – | L | L¹ | L² | L¹ | – | L | L | – | L |
| Aufgaben & Notizen | – | L | V¹ | V² | V² | V² | V² | – | – | – |
| Kommunikation | – | L | V¹ | V² | V² | V² | V² | – | – | – |
| Einwilligungen | – | L | B¹ | B¹ | L¹ | – | – | – | V | – |
| Auskunft/Löschung (DSR) | – | L | – | – | – | – | – | – | V | – |
| Audit-Protokoll | L | L | – | – | – | – | – | – | L | – |
| Integrationen | V | – | – | – | – | – | – | – | L | – |
| Support-Freigabe erteilen | V | – | – | – | – | – | – | – | – | – |

**Anmerkungen**
- Mandanten-Admin hat bewusst **keinen** Zugriff auf Lohn- und Kandidateninhalte, wenn er nicht zusätzlich eine Fachrolle hat (Trennung Administration und Inhalt). In kleinen Firmen hat dieselbe Person oft beide Rollen.
- Externe Treuhänder erhalten eine **befristete** Mitgliedschaft (`valid_until`) und nur lesende Rechte.
- **[Fachlich prüfen F-3]:** Die Matrix ist ein Vorschlag; jede Firma kann eigene Rollen ableiten.

## 5.5 Sensible Felder (Feldstufe)

| Feldrecht | Felder | Standard |
|---|---|---|
| `employee.sensitive.read` | AHV-Nummer, Geburtsdatum vollständig, Zivilstand, Konfession (Kirchensteuer), Kinder | Lohn, DS, Treuhand |
| `employee.bank.read` / `.update` | IBAN, Kontoinhaber | Lohn |
| `payroll.salary.read` | Lohnsätze, Lohnabrechnungen, Jahreslohn | Lohn, GL, Treuhand |
| `person.permit.read` | Aufenthaltsbewilligung, Ablaufdatum | Berater, Dispo, Lohn |
| `absence.medical.read` | Arztzeugnis-Dokumente (nur Datei, **keine Diagnose im System**) | Lohn |
| `garnishment.read` | Lohnpfändungen | Lohn |
| `candidate.salary_expectation.read` | Lohnvorstellung | Berater, Filiale |

Felder ohne Recht werden in API-Antworten **entfernt** (nicht nur verdeckt), Exporte respektieren dieselben Regeln. Maskierte Anzeige (`756.••••.••••.12`) für Rollen, die nur die Existenz sehen müssen.

## 5.6 Vier-Augen-Freigaben

| Vorgang | Ersteller | Freigabe durch | Regel |
|---|---|---|---|
| Regelversion (Plattform) | Regelpflege | Regelprüfung | Zwei verschiedene Personen |
| Regelversion (Mandant, z. B. eigener Vorsorgeplan) | Lohnbuchhaltung | GL oder zweite Person Lohn | Zwei verschiedene Personen |
| Lohnlauf abschliessen | Lohnbuchhaltung | GL oder zweite Person Lohn (einstellbar) | Ersteller ≠ Freigeber |
| Zahlungsdatei freigeben | Lohnbuchhaltung | GL | Ersteller ≠ Freigeber, Betragsschwelle einstellbar |
| Bankverbindung ändern (Büro) | Lohnbuchhaltung | zweite Person | Schutz vor Betrug; Änderung durch Mitarbeitende im Portal immer mit Bestätigung |
| Korrekturabrechnung | Lohnbuchhaltung | zweite Person | — |
| Rechnungsstorno / Gutschrift | Fakturierung | Filialleitung / GL | über Betragsschwelle |
| Einsatzkonditionen unter GAV-Mindestlohn | — | **nicht möglich** (Blocker) | Keine Übersteuerung |
| Löschlauf | System / DS | Datenschutzverantwortliche/r | Vorschau, dann Freigabe |

In Kleinstfirmen ohne zweite Person kann der Mandant die Vier-Augen-Regel für einzelne Vorgänge abschalten; das wird im Audit sichtbar vermerkt und in der Oberfläche als Warnung angezeigt. **[Entscheid E-12]**: Welche Vorgänge zwingend vier Augen brauchen.

## 5.7 Portalberechtigungen und Weitergabe von Profilen

| Regel | Umsetzung | Grundlage |
|---|---|---|
| Kunde sieht Kandidatenprofil nur im Rahmen einer Vermittlung | Profil wird über `profile_shares` an einen bestimmten Kontakt für eine bestimmte Stelle geteilt, mit Ablaufdatum; Standard: anonymisiertes Kurzprofil | AVV Art. 19 Abs. 2 lit. b; Abs. 1 für mehr |
| Weitergabe an andere Niederlassung oder Partner | Nur mit dokumentierter schriftlicher Zustimmung (`consents`) | AVV Art. 19 Abs. 1 lit. a |
| Verleih: Daten an Einsatzbetrieb | Nur nötige Felder (Name, Qualifikation, Einsatzdaten); mehr nur mit ausdrücklicher Zustimmung | AVG Art. 18 Abs. 3; AVV Art. 47 |
| Mitarbeitende sehen nur eigene Daten | Portal-Mitgliedschaft ist an genau eine `employee_id` gebunden | DSG Art. 8 |
| Kundenkontakt sieht nur eigene Firma | Portal-Mitgliedschaft ist an `customer_id` und optional Standorte gebunden | DSG Art. 8 |
| Jede Weitergabe protokolliert | `profile_shares` + `audit_events` (wer, wem, wann, welche Felder) | AVV Art. 19; DSG Art. 25 (Auskunft über Empfänger) |

## 5.8 Rechtekatalog (Auszug)

Vollständiger Katalog wird in Phase 2 als Seed-Daten gepflegt (`permissions`).

| Modul | Rechte |
|---|---|
| Zugriff | `user.invite`, `user.read`, `user.update`, `user.disable`, `role.manage`, `session.revoke`, `support_access.grant` |
| Firma | `tenant.settings.read`, `tenant.settings.update`, `branch.manage`, `avg_permit.manage`, `template.manage` |
| Kandidaten | `candidate.read`, `candidate.create`, `candidate.update`, `candidate.delete`, `candidate.export`, `candidate.document.read`, `candidate.salary_expectation.read`, `cv_extraction.run` |
| Kunden | `customer.read`, `customer.create`, `customer.update`, `customer.delete`, `contact.manage`, `rate_agreement.manage` |
| Vermittlung | `job.read`, `job.manage`, `application.read`, `application.manage`, `profile_share.create`, `placement.manage` |
| Mitarbeitende | `employee.read`, `employee.create`, `employee.update`, `employee.sensitive.read`, `employee.sensitive.update`, `employee.bank.read`, `employee.bank.update` |
| Verträge | `contract.read`, `contract.prepare`, `contract.approve`, `contract.send_for_signature`, `contract.void` |
| Einsätze | `assignment.read`, `assignment.manage`, `assignment_terms.manage`, `assignment_terms.approve`, `shift.manage` |
| Zeit | `timesheet.read`, `timesheet.submit_own`, `timesheet.review`, `timesheet.approve`, `timesheet.reopen` |
| Spesen | `expense.submit_own`, `expense.review`, `expense.approve` |
| Regelwerk | `rule.read`, `rule.draft`, `rule.approve`, `gav.manage` |
| Lohn | `payroll_profile.manage`, `payroll_run.create`, `payroll_run.calculate`, `payroll_run.approve`, `payroll_run.close`, `payslip.read`, `payslip.correct`, `payment_batch.create`, `payment_batch.approve`, `annual_statement.manage` |
| Fakturierung | `invoice.read`, `invoice.create`, `invoice.issue`, `invoice.cancel`, `payment_received.manage`, `dunning.manage` |
| Kommunikation | `message.read_own`, `message.read_all`, `message.send`, `template.manage` |
| Datenschutz | `consent.manage`, `dsr.manage`, `retention.manage`, `deletion_run.approve`, `audit.read`, `processing_activity.manage` |
| KI | `ai.use`, `ai.settings.manage` |
| Berichte | `report.operational`, `report.financial` |

## 5.9 Technische Umsetzung (Überblick)

- Rechte des Benutzers werden beim Sitzungsstart berechnet und im Sitzungsobjekt zwischengespeichert; bei Rollenänderung werden betroffene Sitzungen ungültig.
- Jede API-Route deklariert ihr Recht (`requires: 'candidate.update'`); ohne Deklaration startet der Server nicht (Test in CI).
- Der Niederlassungsbereich wird in der Datenzugriffsschicht als Filter angewendet (`branch_id IN (…)`). Optional zusätzlich als RLS-Policy, wenn sich das in Phase 2 als robust erweist **[Entscheid E-13]**.
- Matrix-Tests: Für jede Rolle × jede Route wird erwartetes Ergebnis (erlaubt/verboten) automatisch geprüft ([Kapitel 12](12-tests-und-abnahme.md)).
