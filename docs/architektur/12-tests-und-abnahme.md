# 12. Teststrategie und Abnahmekriterien

## 12.1 Grundsatz

Eine Funktion ist erst **fertig**, wenn sie tatsächlich funktioniert, Daten korrekt speichert, Berechtigungen und Mandantentrennung berücksichtigt, getestet und dokumentiert ist. «Läuft auf meinem Rechner» oder «sieht richtig aus» ist kein Abnahmekriterium.

## 12.2 Testpyramide und Werkzeuge

```mermaid
flowchart TB
  E2E["End-to-End (Playwright)<br/>wenige, kritische Abläufe"] --- INT
  INT["Integration (API + echte PostgreSQL in Container)<br/>Rechte, Isolation, Abläufe je Modul"] --- UNIT
  UNIT["Unit (Vitest)<br/>Domänenlogik, Lohn-Bausteine, Validierung"]
  GOLD["Golden Cases Lohn/Rechnung<br/>von Fachperson bestätigt"] -.-> INT
  PROP["Eigenschaftsbasierte Tests<br/>Invarianten"] -.-> UNIT
```

| Ebene | Werkzeug | Läuft | Ziel |
|---|---|---|---|
| Unit | Vitest | Bei jedem Commit | Schnell, deterministisch; Lohn-Bausteine mit Grenzfällen |
| Eigenschaftsbasiert | fast-check | Bei jedem Commit | Invarianten über zufällige Eingaben |
| Integration | Vitest + Testcontainers (PostgreSQL 17) | Bei jedem Pull Request | Echte DB mit RLS, Migrationen, Constraints |
| Vertrag | OpenAPI-Schema-Prüfung | Bei jedem Pull Request | API entspricht Spezifikation |
| End-to-End | Playwright | Bei jedem Pull Request (Kernpfade), nachts (alle) | Abläufe aus Benutzersicht |
| Visuell/UX | Playwright-Screenshots, Slop-Check, Kontrast-Check, axe | Bei jedem Pull Request | Design-Regeln, Barrierefreiheit |
| Sicherheit | SAST, Dependency-Scan, Geheimnis-Scan, DAST (nachts), Penetrationstest (Phase 13) | Laufend | Schwachstellen früh finden |
| Last | k6 | Vor Go-live, dann quartalsweise | Lohnlauf und Rechnungslauf mit realistischen Mengen |
| Wiederherstellung | Skript | Monatlich | RPO/RTO nachweisen |

**Testdaten:** ausschliesslich erfunden (Generator mit glaubwürdigen Schweizer Namen, Orten, AHV-Nummern mit gültiger Prüfziffer aus dem Testbereich, IBAN-Testnummern), immer mindestens zwei Mandanten.

## 12.3 Testkatalog nach Bereich

| Bereich | Testfälle (Auswahl) |
|---|---|
| **Datenbankbeziehungen** | Jede Fremdbeziehung ist mandantengleich (zusammengesetzte FKs); Löschen eines Elternobjekts verhält sich wie definiert (verhindert oder anonymisiert, nie verwaiste Daten); Exclusion Constraints verhindern überlappende Gültigkeiten (Konditionen, Regelversionen, Versicherungszuordnungen); Eindeutigkeiten (Nummernkreise, AHV-Hash je Mandant); Migrationen vorwärts auf Kopie der Testdaten |
| **Datenisolation** | Für **jede** API-Route automatisch: Zugriff mit ID aus Mandant B als Benutzer aus A → 404; Liste enthält nie fremde Datensätze; Suche, Exporte, Berichte, Dateien, Jobs, Caches mandantenrein; RLS blockiert ohne Kontext; manipulierte `tenant_id` im Body wird ignoriert; Plattform-Support ohne Freigabe sieht nichts |
| **Rollen und Berechtigungen** | Generierte Matrix Rolle × Route × erwartetes Ergebnis; Niederlassungsbereich; Feldrechte (Felder fehlen in Antwort und Export); Vier-Augen (gleiche Person kann nicht freigeben); befristete Mitgliedschaft läuft ab; Rechteänderung beendet Sitzungen |
| **Kandidatenprozesse** | Erfassung mit Pflichtfeldern; Dubletten; CV-Import nur mit Bestätigung; Informationspflicht ausgelöst; Weitergabe mit/ohne Einwilligung; Widerruf sperrt Weitergaben; Löschlauf inkl. Dateien; Auskunftsexport vollständig |
| **Kundenprozesse** | Kunde mit Standorten und Kontakten; GAV-Unterstellung mit Begründung; Tarifvereinbarung mit Gültigkeit; Portal-Kontakt sieht nur eigene Firma |
| **GAV-Zuordnungen** | Standort mit/ohne Unterstellung; Wechsel der GAV-Version während Einsatz → neue Konditionsversion vorgeschlagen; Lohn unter Mindestlohn → Blocker; Kategorie/Erfahrungsstufe/Region korrekt aufgelöst; fehlende Tabelle → Warnung im Einsatz, Blocker im Lohn |
| **Rapportfreigaben** | Kunde gibt frei/weist zurück; Link läuft ab; Disposition prüft Abweichungen; freigegebene Einträge gesperrt; Korrektur nach Freigabe erzeugt Korrektureintrag und Folgeaufgaben in Lohn und Rechnung |
| **Spesen** | Pauschale vs. effektiv; Belegpflicht; Maximalbetrag; Regel fehlt → Warnung; verrechenbare Spesen erscheinen auf Rechnung; Spesen nicht in Sozialversicherungsbasis, sofern Regel das vorsieht |
| **Rechnungsberechnungen** | Siehe 12.5 |
| **Lohn** | Siehe 12.4 |

## 12.4 Lohn-Testkatalog

**Struktur eines Golden Case:** Eingaben (Person, Alter, Wohn-/Arbeitskanton, QST-Status, Einsätze, Rapporte, Spesen, Verträge, Vorsorgeplan) + Regelversionen (Referenz) + erwartete Lohnzeilen und Summen + Quelle/Begründung + **bestätigt durch Lohnfachperson (Name, Datum)**. Erwartete Werte werden **nicht** von der Entwicklung festgelegt.

| Kategorie | Fälle (je mit erwarteten Ergebnissen der Fachperson) |
|---|---|
| Grundfälle | Stundenlohn ein Einsatz; Monatslohn; zwei Einsätze verschiedener GAV im selben Monat |
| **BVG-Altersgruppen** | Je Altersgruppe der Altersgutschriften-Staffel ein Fall; Person wechselt Altersgruppe im Abrechnungsjahr; Person unter Eintrittsalter; Person über Referenzalter; Lohn knapp unter/auf/über Eintrittsschwelle; befristeter Einsatz unter/über der massgebenden Dauer; Verlängerung über die Dauer hinaus; Vorsorgeplan des Mandanten abweichend vom gesetzlichen Minimum |
| AHV/IV/EO, ALV | Jugendliche vor Beitragspflicht; Rentner/in mit Freibetrag; geringfügiger Lohn; ALV-Höchstgrenze im Jahr überschritten (kumuliert über Monate) |
| UVG/KTG | NBU-Pflicht abhängig von Wochenstunden; Lohn über Höchstbetrag; Klassenwechsel; Unfall mit Taggeld (Lohnkorrektur) |
| **Quellensteuer** | Verschiedene Tarifcodes; Kinder; Kirchensteuer; Wechsel des Tarifs im Monat; Wohnkantonwechsel; satzbestimmender Lohn bei mehreren Einsätzen; Ein-/Austritt im Monat; fehlender Tarif → Blocker; Rückwirkende Tarifkorrektur |
| **Versicherungswechsel** | Wechsel UVG-/KTG-Vertrag per Jahresbeginn; Wechsel Vorsorgeplan unterjährig; Person wechselt Versicherungsklasse |
| **Eintritt/Austritt im Monat** | Eintritt am 15.; Austritt am 10.; Eintritt und Austritt im selben Monat; Wiedereintritt im selben Jahr; Schlussabrechnung mit Ferien- und 13.-Guthaben |
| **Überstunden und Zuschläge** | Überstunden nach Vertrag/GAV; Nachtarbeit; Sonntagsarbeit; Feiertag; Kombination (Nacht + Sonntag); Zuschlag auf Basis inkl./exkl. Ferienanteil gemäss Regel |
| Ferien/Feiertage/13. | Laufende Auszahlung vs. Guthaben; Altersabhängiger Ferienanspruch; GAV-spezifische Sätze |
| **Nachzahlungen** | Lohnerhöhung rückwirkend; Nachzahlung im Folgejahr (Zuordnung Beitragsjahr gemäss Regel); Prämie |
| **Lohnkorrekturen** | Korrektur nach Abschluss (Differenzabrechnung); Rapportkorrektur nach Lohnlauf; Rückzug einer Regelversion → betroffene Abrechnungen ermittelt |
| Abzüge Dritter | Vorschuss mit Rückzahlung; Lohnpfändung mit Existenzminimum; Kombination |
| Familienzulagen | Anspruch mit Kindern verschiedener Art; Teilzeit/mehrere Arbeitgeber (Hinweis) |
| Rundung | Rundung Netto; Rundung Beiträge nach Regel |
| GAV-Beiträge | Weiterbildungs-/Vollzugsbeitrag, Frühpensionierungsbeitrag je GAV |

**Invarianten (automatisch):** Netto = Brutto − Arbeitnehmerabzüge + Spesen ± Verrechnungen; keine negativen Beiträge ohne Korrekturkennzeichen; jede Zeile hat Regelversion und eingesetzte Werte; identische Eingaben → identisches Ergebnis; Summe Zeilen = Summenfelder.

**Parallellauf:** Mindestens 3 Monate mit dem bisherigen Lohnsystem (oder Treuhand-Abrechnung). Jede Abweichung wird klassifiziert: Fehler der neuen Software, Fehler des Altsystems, Rundungsunterschied, bewusst andere Regelauslegung (mit Fachperson dokumentiert).

## 12.5 Rechnungs-Testkatalog

| Fall | Prüfung |
|---|---|
| Stunden × Tarif | Positionen entsprechen freigegebenen Zeiteinträgen und gültiger Tarifvereinbarung am Leistungsdatum |
| Zuschläge an Kunde | Nacht/Sonntag/Überzeit gemäss Kundenvereinbarung, unabhängig von Lohnzuschlägen |
| Tarifwechsel im Monat | Aufteilung nach Gültigkeit |
| Spesen | Nur verrechenbare Spesen, mit/ohne Aufschlag gemäss Vereinbarung |
| Honorar Feststelle | Berechnung gemäss Vereinbarung; Rückvergütung bei Garantiefall falls vereinbart |
| MWST | Satz aus Regelwerk am Leistungsdatum; Rundung je Rechnung gemäss Regel |
| Gutschrift/Storno | Vollständig und teilweise; Nummernkreis lückenlos |
| QR-Rechnung | QR-Code und Zahlteil validieren gegen aktuelle Richtlinie |
| Zahlungsabgleich | Vollzahlung, Teilzahlung, Überzahlung, falsche Referenz |
| Mahnwesen | Stufen nach Regel, Sperre bei Streitfall |

## 12.6 Definition of Done (je Funktion)

- [ ] Akzeptanzkriterien der User Story erfüllt und vorgeführt
- [ ] Daten werden korrekt gespeichert, Constraints und Validierung greifen (Client **und** Server)
- [ ] Rechte deklariert und in Matrix-Tests abgedeckt; Mandantentrennung getestet
- [ ] Audit-Einträge für Änderungen vorhanden
- [ ] Unit- und Integrationstests vorhanden und grün; E2E für Kernpfade
- [ ] Fehler-, Leer-, Lade- und Berechtigungszustände umgesetzt
- [ ] Barrierefreiheit (Tastatur, Fokus, Beschriftungen) geprüft
- [ ] Datenschutz-Prüfung bei neuen Personendaten (Zweck, Felder, Zugriff, Dritte, Löschung) dokumentiert
- [ ] Keine Geheimnisse im Code; keine echten Personendaten in Tests
- [ ] OpenAPI und Benutzerdokumentation aktualisiert
- [ ] Code-Review durchgeführt

## 12.7 Abnahme je Phase

| Schritt | Inhalt |
|---|---|
| 1 Testbericht | Automatische Testergebnisse, Abdeckung kritischer Module, offene Fehler nach Schweregrad |
| 2 Demo | Vorführung der Abnahmekriterien in der Testumgebung mit Testdaten |
| 3 Fachprüfung | Wo nötig: Lohnfachperson, Rechtsprüfung (R-Punkte der Phase) |
| 4 Entscheid | Abnahme, Abnahme mit Auflagen (Liste), oder Nacharbeit |
| 5 Freigabe | Deine Freigabe für die nächste Phase |

Fehler-Schweregrade: **kritisch** (Datenverlust, Isolationsverletzung, falscher Lohn/Rechnungsbetrag) – Abnahme unmöglich; **hoch** (Funktion unbrauchbar, Sicherheitslücke) – Abnahme unmöglich; **mittel** – Abnahme mit Auflage; **niedrig** – Backlog.
