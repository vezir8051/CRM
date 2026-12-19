# 8. Geschäftsprozesse und Workflows

Legende in den Diagrammen: Rauten = Entscheidung durch einen Menschen (ausser ausdrücklich «System»). «Ereignis» = Outbox-Ereignis, das andere Module auslöst ([Kapitel 2](02-systemarchitektur-und-stack.md)). Kein Prozess lehnt Personen automatisch ab (DSG Art. 21).

## 8.0 Datenfluss zwischen den Modulen (Überblick)

```mermaid
flowchart LR
  CV[CV / Kandidat] --> M[Matching] --> B[Bewerbung] --> PL{Platzierung}
  PL -->|temporär| EM[Mitarbeitende/r<br/>+ Anstellung] --> EI[Einsatz<br/>+ Konditionen + GAV] --> RA[Rapport]
  PL -->|fest| HO[Honorar] --> RE
  EI --> SH[Schichten]
  RA -->|freigegeben| LO[Lohnberechnung] --> LK[Lohnkontrolle] --> LF[Lohnfreigabe] --> ZA[Zahlung<br/>pain.001]
  RA -->|freigegeben| KA[Kundenabrechnung] --> RK[Rechnungskontrolle] --> RF[Rechnungsfreigabe] --> RE[Rechnung<br/>QR] --> DE[Debitor / Mahnung]
  SP[Spesen] -->|freigegeben| LO
  SP -->|verrechenbar| KA
  LF --> BU[Buchhaltungsexport]
  RF --> BU
```

| Übergabe | Auslöser (Ereignis) | Übergebene Daten | Empfänger |
|---|---|---|---|
| CV → Kandidat | `cv.extracted` | Erkannte Felder als Vorschlag (nicht automatisch gespeichert) | Kandidatenformular |
| Bewerbung → Platzierung | `application.placed` | Kandidat, Stelle, Kunde, Startdatum, Konditionen | Einsatz (temporär) oder Honorar (fest) |
| Kandidat → Mitarbeitende/r | `employee.created_from_candidate` | Personendaten (gleiche `person_id`), keine Bewerbungsnotizen | Mitarbeitende |
| Einsatz → Rapport | `assignment.activated` | Einsatz-ID, Zeitraum, Arbeitszeitmodell, Kundenkontakt für Freigabe | Zeiterfassung, Portal |
| Rapport → Lohn | `timesheet.approved` | Zeiteinträge mit Zeitart, Einsatzkonditionen-Version, GAV-Version | Lohn (nächster Lauf) |
| Rapport → Rechnung | `timesheet.approved` | Zeiteinträge, Verrechnungstarif, Zuschlagsregeln des Kunden | `billing_items` |
| Spesen → Lohn / Rechnung | `expense.approved` | Betrag, Art, Regel, verrechenbar ja/nein | Lohn bzw. `billing_items` |
| Lohnlauf → Zahlung | `payroll_run.approved` | Nettobeträge, IBAN | `payment_batches` |
| Rechnung → Debitor | `invoice.issued` | Betrag, Fälligkeit, QR-Referenz | Offene Posten |
| Zahlungseingang → Rechnung | `bank_import.matched` | Referenz, Betrag, Datum | Rechnung als bezahlt (nach Bestätigung) |

## 8.1 Kandidatenerfassung

```mermaid
flowchart TB
  A[Quelle: Bewerbung per E-Mail, Portal,<br/>Telefon, Empfehlung, Inserat] --> B[Dublettenprüfung<br/>Name, Geburtsdatum, E-Mail, Telefon]
  B --> C{Dublette?}
  C -->|ja| D[Bestehende Person öffnen<br/>und ergänzen]
  C -->|nein| E[Kandidat erfassen<br/>nur nötige Felder]
  E --> F[Datenschutzhinweis senden<br/>DSG Art. 19 – automatisch per Vorlage]
  F --> G{Beschaffung nicht<br/>bei der Person?}
  G -->|ja| H[Information spätestens<br/>innert 1 Monat – Frist als Aufgabe]
  G -->|nein| I
  H --> I[Löschdatum nach Löschfrist setzen]
  D --> I
  I --> J[Skills, Sprachen, Verfügbarkeit,<br/>Bewilligung erfassen]
  J --> K[Status: aktiv]
```

## 8.2 CV-Analyse

```mermaid
flowchart TB
  A[CV hochladen<br/>PDF, DOCX, Bild] --> B[Virenprüfung + Dateityp prüfen]
  B --> C{KI für Mandant<br/>aktiviert + AVV mit Anbieter?}
  C -->|nein| M[Manuelle Erfassung]
  C -->|ja| D[Text extrahieren<br/>ohne Foto, ohne Metadaten]
  D --> E[KI-Extraktion über AI-Gateway<br/>Protokoll in ai_processing_log]
  E --> F[Vorschlag: Felder mit Konfidenz,<br/>fehlende Pflichtfelder rot]
  F --> G[Berater/in prüft und übernimmt<br/>Feld für Feld oder alle]
  G --> H[Gespeichert: nur bestätigte Felder,<br/>Quelle = CV + bestätigt durch]
  M --> H
  E -.->|Text im CV enthält Anweisungen| W[Warnung anzeigen,<br/>Anweisungen ignorieren]
```

Keine besonders schützenswerten Daten werden extrahiert (Gesundheit, Religion usw.); die Extraktion hat eine feste Feldliste.

## 8.3 Kundenakquise

```mermaid
flowchart TB
  A[Interessent erfassen<br/>Firma, UID, Kontakt] --> B[Quelle und Rechtsgrundlage<br/>für Kontaktdaten erfassen]
  B --> C[Aktivitäten: Anruf, Besuch, E-Mail]
  C --> D{Interesse?}
  D -->|nein| E[Status inaktiv, Wiedervorlage<br/>oder Löschung nach Frist]
  D -->|ja| F[Offerte / Konditionen<br/>Tarifvereinbarung Entwurf]
  F --> G{Angenommen?}
  G -->|nein| E
  G -->|ja| H[Kunde aktiv]
  H --> I[Standorte + GAV-Unterstellung<br/>bestätigen]
  I --> J[Verleih-Rahmenvertrag<br/>bzw. Vermittlungsbedingungen]
```

Marketing-E-Mails an Kontakte nur mit Rechtsgrundlage; UWG-Vorgaben **[Rechtlich prüfen R-13]**.

## 8.4 Stellenerfassung

```mermaid
flowchart TB
  A[Auftrag vom Kunden] --> B[Stelle erfassen<br/>Titel, Standort, Art, Pensum, Start]
  B --> C[Anforderungen: Skills mit Gewichtung,<br/>Sprachen, Bewilligung]
  C --> D{Temporär?}
  D -->|ja| E[GAV-Hinweis aus Standort,<br/>Lohnrahmen ≥ Mindestlohn prüfen]
  D -->|nein| F[Lohnrahmen, Honorarvereinbarung]
  E --> G{Stellenmeldepflicht?<br/>System zeigt Hinweis}
  F --> G
  G -->|möglicherweise| H[Prüfung durch Berater/in,<br/>ggf. Meldung RAV – R-5]
  G -->|nein| I
  H --> I[Stelle offen]
  I --> J[Matching / Inserat]
```

## 8.5 Kandidatenmatching

```mermaid
flowchart TB
  A[Stelle offen] --> B[Harte Kriterien filtern:<br/>Verfügbarkeit, Ort/Umkreis, Bewilligung]
  B --> C[Bewertung: Skills, Erfahrung,<br/>Sprachen – erklärbar je Kriterium]
  C --> D[Vorschlagsliste mit Begründung]
  D --> E{Berater/in prüft}
  E -->|passt| F[Bewerbung anlegen:<br/>vorgeschlagen]
  E -->|passt nicht| G[Verwerfen mit Grund<br/>nur intern, keine Mitteilung]
  F --> H[Kandidat kontaktieren,<br/>Interesse klären]
```

Das Matching ist eine Empfehlung. Wer nicht vorgeschlagen wird, wird nicht «abgelehnt»; jede Entscheidung trifft ein Mensch. Kriterien, die diskriminieren könnten (Alter, Geschlecht, Herkunft), fliessen nicht in die Bewertung ein.

## 8.6 Temporärvermittlung (Personalverleih)

```mermaid
flowchart TB
  A[Bewerbung: Interesse bestätigt] --> B[Kurzprofil an Kunde<br/>nur nötige Daten – AVG 18 Abs. 3]
  B --> C{Kunde will Person?}
  C -->|nein| D[Bewerbung abgeschlossen]
  C -->|ja| E{Bereits Mitarbeitende/r?}
  E -->|nein| F[Mitarbeitende/r anlegen:<br/>AHV-Nr., Bank, Bewilligung, QST-Status]
  E -->|ja| G
  F --> G[Anstellung prüfen/erstellen]
  G --> H[Einsatz anlegen → 8.9]
  H --> I[Verleihvertrag mit Kunde<br/>AVG Art. 22]
  H --> J[Einsatzvertrag mit Mitarbeitende/r<br/>AVG Art. 19]
  I --> K[Signatur]
  J --> K
  K --> L[Einsatz aktiv]
```

## 8.7 Feststellenvermittlung

```mermaid
flowchart TB
  A[Vermittlungsauftrag<br/>Stellensuchende/r] --> B[Vermittlungsvertrag schriftlich<br/>AVG Art. 8 – falls Gebühr von Stellensuchenden]
  B --> C[Profil an Kunde<br/>AVV Art. 19 Abs. 2 lit. b]
  C --> D[Interviews]
  D --> E{Vertragsabschluss<br/>Kunde ↔ Kandidat?}
  E -->|nein| F[Abschluss ohne Honorar<br/>AVG Art. 9: nur bei Erfolg]
  E -->|ja| G[Platzierung erfassen:<br/>Startdatum, Jahreslohn]
  G --> H[Honorar berechnen<br/>nach Vereinbarung mit Kunde]
  H --> I[Rechnung an Kunde → 8.16]
  G --> J[Garantiefrist überwachen<br/>falls vereinbart]
  G --> K[Nach Vermittlung: Daten nur mit<br/>Zustimmung weiter bearbeiten – AVV 19 Abs. 3]
```

## 8.8 Vertragserstellung

```mermaid
flowchart TB
  A[Vertragsbedarf:<br/>Rahmen, Einsatz, Verleih, Vermittlung] --> B[Vorlage wählen<br/>Typ, Sprache, gültige Version]
  B --> C[Daten einsetzen<br/>Snapshot der Werte]
  C --> D{Pflichtfelder vollständig?<br/>System prüft AVG 19 / 22 Inhalte}
  D -->|nein| E[Fehlende Angaben markiert,<br/>Erstellung blockiert]
  E --> C
  D -->|ja| F[Vorschau + Prüfung]
  F --> G{Freigabe nötig?}
  G -->|ja| H[Freigabe Filialleitung]
  G -->|nein| I
  H --> I[Zur Signatur senden<br/>Niveau lt. Vertragstyp – E-4]
  I --> J{Unterzeichnet?}
  J -->|ja| K[PDF + Signaturnachweis ablegen,<br/>Aufbewahrungsfrist setzen]
  J -->|abgelehnt / abgelaufen| L[Aufgabe an Ersteller/in]
```

## 8.9 Einsatzplanung

```mermaid
flowchart TB
  A[Einsatz anlegen] --> B[Person, Kunde, Standort, Funktion]
  B --> C[GAV bestimmen → 8.13]
  C --> D[Lohn und Verrechnungstarif<br/>Marge anzeigen]
  D --> E{Lohn ≥ Mindestlohn?<br/>System}
  E -->|nein| F[Blocker]
  F --> D
  E -->|ja| G[Zeitraum, Arbeitszeitmodell]
  G --> H{Bewilligung gültig für<br/>ganzen Zeitraum? System}
  H -->|nein| I[Warnung / Blocker je Fall]
  H -->|ja| J[Verträge → 8.8]
  I --> J
  J --> K[Schichten planen optional]
  K --> L[Mitarbeitende/r informieren<br/>Portal / Nachricht]
```

## 8.10 Zeiterfassung

```mermaid
flowchart TB
  A{Erfassungsweg} -->|Portal| B[Mitarbeitende/r erfasst Tage:<br/>Beginn, Ende, Pause, Zeitart]
  A -->|Papier| C[Büro erfasst im Auftrag,<br/>Scan wird angehängt]
  A -->|Kunde| D[Kunde erfasst / liefert Liste]
  B --> E[Plausibilität: Ruhezeiten, Höchstarbeitszeit,<br/>Überschneidung, ausserhalb Einsatz]
  C --> E
  D --> E
  E --> F[Rapport einreichen]
  F --> G[Ereignis: timesheet.submitted → 8.11]
```

## 8.11 Rapportfreigabe

```mermaid
flowchart TB
  A[Rapport eingereicht] --> B{Freigabe durch Kunde<br/>vorgesehen?}
  B -->|ja| C[Kundenkontakt: Portal oder Link]
  C --> D{Kunde gibt frei?}
  D -->|zurückgewiesen| E[Mitarbeitende/r korrigiert]
  E --> A
  D -->|ja| F
  B -->|nein| F[Disposition prüft:<br/>Abweichungen zu Planung und Regeln]
  F --> G{OK?}
  G -->|nein| E
  G -->|ja| H[Rapport freigegeben,<br/>Einträge gesperrt]
  H --> I[Ereignis: timesheet.approved]
  I --> J[Lohn: in nächsten Lauf]
  I --> K[Fakturierung: billing_items]
```

## 8.12 Spesenfreigabe

```mermaid
flowchart TB
  A[Spese einreichen<br/>Art, Betrag, Datum, Beleg] --> B[System prüft Regel:<br/>Pauschale/effektiv, Belegpflicht, Maximum]
  B --> C{Regel vorhanden?}
  C -->|nein| D[Warnung: Regel fehlt]
  C -->|ja| E[Disposition / Lohn prüft]
  D --> E
  E --> F{Freigabe?}
  F -->|nein| G[Zurück mit Grund]
  F -->|ja| H[Freigegeben]
  H --> I[Lohn: Auszahlung als Spese]
  H --> J{An Kunde verrechenbar?}
  J -->|ja| K[billing_items]
```

## 8.13 GAV-Prüfung

```mermaid
flowchart TB
  A[Einsatz / Konditionsänderung] --> B{Standort hat bestätigte<br/>Unterstellung?}
  B -->|nein| C[Hinweise NOGA/Stichworte]
  C --> D[Disposition entscheidet mit Begründung]
  D --> E[Unterstellung speichern]
  B -->|ja| F
  E --> F[GAV-Version am Datum laden]
  F --> G{Version freigegeben<br/>und vollständig? System}
  G -->|nein| H[Warnung Einsatz / Blocker Lohn,<br/>Aufgabe an Regelpflege]
  G -->|ja| I[Kategorie + Erfahrung wählen]
  I --> J[Mindestlohn, Zuschläge, Ferien,<br/>13., Beiträge, Spesen anzeigen]
  J --> K{Konditionen erfüllen GAV?}
  K -->|nein| L[Blocker mit Erklärung]
  K -->|ja| M[gav_check_status = ok,<br/>Version gespeichert]
```

## 8.14 Lohnberechnung

```mermaid
flowchart TB
  A[Lohnlauf für Periode starten] --> B[Personen mit freigegebenen<br/>Rapporten, Spesen, Eingaben, Monatslöhnen]
  B --> C[Fehlende Rapporte anzeigen]
  C --> D[Regelversionen am Stichtag laden]
  D --> E[Engine-Bausteine 1–17<br/>Kapitel 6.4]
  E --> F[Abrechnungsentwürfe<br/>mit Herleitung je Zeile]
  F --> G[Meldungen: Blocker, Warnungen]
  G --> H[→ 8.15 Lohnfreigabe]
```

## 8.15 Lohnfreigabe

```mermaid
flowchart TB
  A[Berechneter Lohnlauf] --> B{Blocker vorhanden?}
  B -->|ja| C[Ursachen beheben:<br/>Regel, Stammdaten, Rapport]
  C --> R[Neu berechnen]
  R --> B
  B -->|nein| D[Warnungen quittieren<br/>Kommentar Pflicht]
  D --> E[Lohnkontrolle: Stichproben,<br/>Vormonatsvergleich, Summen]
  E --> F[Prüfung durch Person A]
  F --> G{Freigabe durch Person B ≠ A}
  G -->|zurück| C
  G -->|frei| H[Lohnlauf freigegeben, unveränderlich]
  H --> I[Zahlungsdatei pain.001<br/>Freigabe Zahlung]
  H --> J[Abrechnungen PDF → Portal]
  H --> K[Buchhaltungsexport]
  I --> L[Periode abschliessen]
```

## 8.16 Kundenrechnung

```mermaid
flowchart TB
  A[billing_items aus freigegebenen<br/>Rapporten, Spesen, Honoraren] --> B[Gruppieren je Kunde / Periode /<br/>Standort lt. Kundeneinstellung]
  B --> C[Rechnungsentwurf: Positionen,<br/>MWST lt. Regel, QR-Referenz]
  C --> D[Rechnungskontrolle:<br/>Stunden = Rapporte, Tarif = Vereinbarung]
  D --> E{Freigabe?}
  E -->|nein| F[Korrigieren]
  F --> C
  E -->|ja| G[Rechnung ausgestellt, Nummer fix,<br/>PDF mit QR-Teil]
  G --> H[Versand E-Mail / Portal / Post]
  H --> I[Offener Posten]
  I --> J{Zahlung eingegangen?<br/>camt-Abgleich}
  J -->|ja| K[Bezahlt nach Bestätigung]
  J -->|nein, fällig| L[Mahnstufe lt. Regel]
```

## 8.17 Einsatzverlängerung

```mermaid
flowchart TB
  A[Einsatz endet in X Tagen<br/>Aufgabe an Disposition] --> B{Kunde will verlängern?}
  B -->|nein| C[→ 8.18 Beendigung]
  B -->|ja| D[Neues Enddatum,<br/>Konditionen gleich oder neu]
  D --> E{Konditionen geändert?}
  E -->|ja| F[Neue Konditionsversion<br/>GAV-Prüfung → 8.13]
  E -->|nein| G
  F --> G{Bewilligung gültig?}
  G -->|nein| H[Blocker / Verlängerung der Bewilligung]
  G -->|ja| I[Vertragsnachtrag → 8.8]
  I --> J[Hinweis: BVG- und Kündigungsfrist-<br/>relevante Dauer neu beurteilen]
  J --> K[assignment_extensions speichern]
```

## 8.18 Einsatzbeendigung

```mermaid
flowchart TB
  A{Grund} -->|reguläres Ende| B[Letzter Arbeitstag = Enddatum]
  A -->|Kündigung| C[Kündigungsfrist berechnen<br/>Vertrag / AVG 19 / GAV]
  A -->|Übertritt zum Kunden| D[Prüfung Übertrittsentschädigung<br/>AVG Art. 22 Abs. 2]
  B --> E[Letzter Rapport einfordern]
  C --> E
  D --> E
  E --> F[Rapport freigeben → Lohn + Rechnung]
  F --> G{Weitere Einsätze<br/>der Person?}
  G -->|ja| H[Anstellung bleibt]
  G -->|nein| I[Austritt: Schlussabrechnung,<br/>Ferien-/Gleitzeitsaldo, Arbeitsbestätigung]
  I --> J[Arbeitgeberbescheinigung ALV,<br/>Lohnausweis, Abmeldungen]
  J --> K[Aufbewahrungsfristen starten,<br/>Daten nur noch soweit nötig – AVV 47 Abs. 3]
```

**[Rechtlich prüfen R-14]:** Kündigungsfristen und Übertrittsregeln je Konstellation (Dauer des Einsatzes, GAV Personalverleih, Branchen-GAV).
