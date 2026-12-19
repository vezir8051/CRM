# 1. Anforderungen und Module

**Quelle der Anforderungen:** Phase-0-Auftrag (Module, Prozesse, Integrationen, Phasen) und das bestehende PersoCRM-Demo (CV-Import, Webseiten-Import, Matching, Pipeline, Einsätze, Rapporte, QR-Rechnung, Tarifrechner, Einsatzvertrag).
Der Master-Prompt fehlt noch. **Nach Erhalt wird dieses Kapitel Punkt für Punkt abgeglichen.** Neue Funktionen werden einem Modul zugeordnet; passt eine nicht, ist das ein Hinweis auf eine Lücke in der Architektur.

## 1.1 Modulübersicht

| ID | Modul | Zweck | Kernfunktionen | Kritisch |
|---|---|---|---|---|
| M01 | Plattform und Mandanten | Betrieb als SaaS für mehrere Firmen | Mandanten anlegen, Module freischalten, Abos, Plattform-Admin, Support-Zugriff | hoch |
| M02 | Identität und Zugriff | Wer darf was | Login (OIDC), MFA, Sitzungen, Mitgliedschaften, Rollen, Rechte, Feldschutz | hoch |
| M03 | Firma und Stammdaten | Angaben der Personalfirma | Firmendaten, Niederlassungen, AVG-Bewilligungen, Nummernkreise, Kataloge, Vorlagen | mittel |
| M04 | Kandidaten | Stellensuchende verwalten | Dossier, CV, Skills, Sprachen, Arbeitsbewilligung, Verfügbarkeit, Zustimmungen, Dubletten | hoch |
| M05 | Kunden und Kontakte | Einsatzbetriebe und Auftraggeber | Firmen, Standorte (Einsatzorte), Ansprechpartner, GAV-Unterstellung je Standort, Konditionen | hoch |
| M06 | Stellen | Aufträge und Vakanzen | Temporär, Fest, Try & Hire; Anforderungen, Lohn-/Tarifrahmen, Status | mittel |
| M07 | Vermittlung | Vom Vorschlag zur Anstellung | Pipeline, Matching, Kurzprofile, Weitergabeprotokoll, Feststellen-Honorar | hoch |
| M08 | Mitarbeitende | Temporärpersonal als Arbeitnehmer | Personaldossier, Eintritt/Austritt, Lohnprofil (gültigkeitsbezogen), Bankverbindung, Kinder, Versicherungszuordnung | hoch |
| M09 | Verträge | Rechtsgültige Verträge | Rahmenarbeitsvertrag, Einsatzvertrag (AVG 19), Verleihvertrag (AVG 22), Vermittlungsvertrag (AVG 8), Vorlagen mit Versionen, Unterschrift | hoch |
| M10 | Einsätze und Planung | Wer arbeitet wo zu welchen Bedingungen | Einsatz, Konditionen mit Gültigkeit, GAV-Zuordnung, Verlängerung, Beendigung, Planungsansicht | hoch |
| M11 | Zeiterfassung | Geleistete Arbeit | Rapporte, Zeiteinträge (Stunden, Zuschlagsarten), Absenzen, Freigaben (intern/Kunde), Korrekturen | hoch |
| M12 | Spesen | Auslagen | Spesenbelege, Spesenarten mit Behandlung, Freigabe, Weiterverrechnung | mittel |
| M13 | Regelwerk | Grundlage für Lohn und Rechnung | Sozialversicherungen, GAV mit Versionen, Versicherungsverträge, BVG-Pläne, Quellensteuertarife, Feiertage, MWST-Sätze, Quellen, Freigabe | **sehr hoch** |
| M14 | Lohn | Lohnabrechnung | Lohnläufe, Berechnung mit Protokoll, Warnungen, Kontrolle, Freigabe (4 Augen), Korrekturen, Zahlungsdatei, Lohnausweis-Daten, Exporte | **sehr hoch** |
| M15 | Fakturierung | Geld vom Kunden | Verrechnungspositionen, Rechnungen mit QR-Teil, MWST, Gutschriften, Zahlungseingang, Mahnwesen, Buchhaltungsexport | hoch |
| M16 | Dokumente | Ablage | Upload, Virenscan, Versionen, Verknüpfung, Aufbewahrungsfrist, Vorschau, Erzeugung (PDF) | hoch |
| M17 | Kommunikation und Aufgaben | Zusammenarbeit | Aufgaben, Notizen, Aktivitäten, E-Mail, später WhatsApp, Benachrichtigungen | mittel |
| M18 | KI und Automatisierung | Routinearbeit abnehmen | CV-Auswertung, Matching-Begründung, Texte, Suche in Alltagssprache, Regeln für Erinnerungen und Folgeaktionen | mittel |
| M19 | Portale | Selbstbedienung | Mitarbeiterportal (Rapporte, Lohnabrechnungen, Dokumente), Kundenportal (Freigaben, Rechnungen, Vorschläge) | mittel |
| M20 | Datenschutz und Compliance | Gesetzliche Pflichten | Zustimmungen (AVV 19/47), Löschfristen, Auskunft und Löschung, Verzeichnis der Bearbeitungstätigkeiten, Weitergabeprotokoll | **sehr hoch** |
| M21 | Berichte | Steuerung | Umsatz, Marge, Stunden, Pipeline, Rekrutierungskanäle, GAV-Kontrolle | mittel |
| M22 | Integrationen | Anbindung | M365/Google, Bank (ISO 20022), Signatur, Buchhaltung, Jobplattformen, KI | mittel |
| M23 | Audit und Betrieb | Nachvollziehbarkeit | Änderungsprotokoll, Zugriffsprotokoll sensibler Daten, Monitoring, Backups | hoch |

## 1.2 Abhängigkeiten

Pfeil = «braucht». Die Reihenfolge der Entwicklungsphasen folgt diesem Graphen.

```mermaid
flowchart TB
  M01[M01 Plattform] --> M02[M02 Zugriff]
  M02 --> M03[M03 Firma]
  M03 --> M04[M04 Kandidaten]
  M03 --> M05[M05 Kunden]
  M20[M20 Datenschutz] --> M04
  M05 --> M06[M06 Stellen]
  M04 & M06 --> M07[M07 Vermittlung]
  M04 --> M08[M08 Mitarbeitende]
  M07 --> M10[M10 Einsätze]
  M08 & M05 --> M10
  M16[M16 Dokumente] --> M09[M09 Verträge]
  M10 --> M09
  M10 --> M11[M11 Zeiterfassung]
  M10 --> M12[M12 Spesen]
  M13[M13 Regelwerk] --> M10
  M13 --> M14[M14 Lohn]
  M11 & M12 --> M14
  M11 & M12 --> M15[M15 Fakturierung]
  M07 --> M15
  M14 & M15 --> M21[M21 Berichte]
  M10 & M11 & M14 & M15 --> M19[M19 Portale]
  M23[M23 Audit] -.-> M02
```

**Wichtigste Folgerungen**

1. **Regelwerk (M13) vor Einsätzen:** Ein Einsatz braucht die GAV-Zuordnung, sonst kann der Mindestlohn nicht geprüft werden. Die Struktur des Regelwerks entsteht deshalb in Phase 1 (Tabellen), die Verwaltung in Phase 8; bis dahin werden GAV-Angaben am Einsatz als «ungeprüft» markiert.
2. **Datenschutz (M20) vor Kandidaten:** Zustimmungen und Löschfristen müssen existieren, bevor echte Kandidatendaten erfasst werden.
3. **Lohn (M14) und Rechnung (M15) hängen beide an freigegebenen Rapporten:** Beide lesen dieselben Zeiteinträge, verändern sie aber nie.
4. **Audit (M23) ist Querschnitt:** Jede Schreiboperation in jedem Modul erzeugt einen Protokolleintrag. Das gehört in Phase 1, nicht ans Ende.

## 1.3 Kritische Geschäftsprozesse

| Rang | Prozess | Warum kritisch | Absicherung |
|---|---|---|---|
| 1 | Lohnberechnung und -freigabe | Falsche Abzüge haben finanzielle und rechtliche Folgen für Mitarbeitende und Firma | Regelwerk mit Quellen, Warnungen statt Annahmen, Vier-Augen-Freigabe, Testkatalog von Fachperson, Parallelbetrieb |
| 2 | GAV-Einhaltung je Einsatz | AVG Art. 20: Lohn- und Arbeitszeitbestimmungen eines AVE-GAV des Einsatzbetriebs sind einzuhalten; Kontrolle durch paritätische Organe, Konventionalstrafen möglich | GAV-Zuordnung mit Begründung, Mindestlohnprüfung, Protokoll |
| 3 | Rapport → Lohn und Rechnung | Doppelte oder fehlende Verrechnung, Stunden ohne Lohn | Unveränderliche freigegebene Zeiteinträge, eindeutige Verrechnungspositionen, Abgleichbericht |
| 4 | Verträge | AVG 19 und 22 schreiben Inhalte und Schriftform vor; ohne Bewilligung sind Verträge ungültig bzw. nichtig (AVG 19 Abs. 6, 22 Abs. 5) | Pflichtfeld-Prüfung vor Vertragserstellung, Bewilligung im System, Signaturstufe |
| 5 | Datenschutz und Mandantentrennung | DSG-Strafbestimmungen treffen Personen; Vertrauensverlust beendet ein SaaS-Geschäft | RLS, Tests, Verschlüsselung, Zweckbindung, Löschkonzept |
| 6 | Quellensteuer | Kantonal unterschiedlich, Tarifwechsel, Haftung des Arbeitgebers | Offizielle Tarifdateien, Warnungen bei fehlenden Angaben, Korrekturläufe |

## 1.4 Technische Herausforderungen

| Herausforderung | Ansatz |
|---|---|
| Daten mit Gültigkeitszeiträumen (Löhne, Tarife, Wohnkanton, Versicherungen) | Zeitraum-Spalten (`daterange`) mit Überlappungsverbot in der Datenbank |
| Reproduzierbarkeit früherer Lohnperioden | Regelversionen sind nach Freigabe unveränderlich; jede Lohnzeile speichert Version und verwendete Werte |
| Genaues Rechnen mit Geld | Dezimalarithmetik statt Gleitkomma, Rundungsregeln als Regelwerte ([ADR-0008](adr/0008-geldbetraege-dezimal.md)) |
| Mandantentrennung | Mandantenspalte, zusammengesetzte Fremdschlüssel, Row-Level Security, automatisierte Isolationstests |
| Konsistenz über Module (Rapport → Lohn → Rechnung) | Transaktionale Outbox, idempotente Verarbeitung |
| Dokumentenerzeugung (Verträge, Abrechnungen, Rechnungen) | HTML-Vorlagen mit Versionen, PDF-Erzeugung im Worker |
| Mobile Zeiterfassung, auch bei schlechtem Netz | Portal als PWA mit Entwurfsspeicher; Server bleibt führend |
| KI ohne Datenschutzverstoss | KI-Zugang nur über ein Backend-Modul mit Minimierung, Protokoll und menschlicher Bestätigung |
| Regeländerungen ohne neuen Code | Regelwerk als Daten, Engine liest Parameter nach Stichtag |

## 1.5 Rechtliche Anforderungen

Geprüfte Artikel sind im Wortlaut gegen Fedlex abgeglichen (Stand der Fassungen in Kapitel 9). Die Liste ist nicht abschliessend. **[Rechtlich prüfen R-1]**: Vollständigkeit durch Fachperson bestätigen lassen.

| Thema | Grundlage | Folge für die Software | Status |
|---|---|---|---|
| Bewilligung Personalverleih | AVG Art. 12 | Bewilligungen je Firma/Niederlassung erfassen; Verträge nur mit gültiger Bewilligung erzeugen | geprüft |
| Vermittlungsvertrag mit Stellensuchenden | AVG Art. 8, 9 | Vorlage mit Leistungen und Vergütung; nichtige Klauseln vermeiden; Provision erst bei Abschluss | geprüft |
| Arbeitsvertrag Temporär | AVG Art. 19 | Pflichtinhalte (Art der Arbeit, Ort, Beginn, Dauer/Kündigungsfrist, Arbeitszeiten, Lohn, Spesen, Zulagen, Abzüge, Leistungen bei Überstunden/Krankheit/Unfall/Ferien usw., Zahltermine) als Pflichtfelder; Kündigungsfristen der ersten 6 Monate | geprüft |
| AVE-GAV des Einsatzbetriebs | AVG Art. 20 | GAV-Zuordnung je Einsatz, Mindestlohn- und Arbeitszeitprüfung, Weiterbildungs-/Vollzugsbeiträge anteilig, Regelungen zum flexiblen Altersrücktritt | geprüft |
| Verleihvertrag mit Einsatzbetrieb | AVG Art. 22 | Pflichtangaben (Adresse Verleiher und Bewilligungsbehörde, Qualifikationen, Art der Arbeit, Ort, Beginn, Dauer, Arbeitszeiten, Kosten inkl. Sozialleistungen); Übertrittsentschädigung nur in den Grenzen von Abs. 3–4 | geprüft |
| Schriftform elektronisch | OR Art. 14 Abs. 2bis | Für Schriftform genügt elektronisch nur die qualifizierte elektronische Signatur mit qualifiziertem Zeitstempel | geprüft |
| Datenschutz Vermittlung/Verleih | AVG Art. 7 Abs. 3, Art. 18 Abs. 3; AVV Art. 19, 47 | Zweckbindung, Geheimhaltung, Zustimmungen für Weitergabe/Aufbewahrung, Weitergabeprotokoll | aus Datenschutz-Regeln, geprüft 15.12.2026 |
| Datenschutz allgemein | DSG Art. 5–9, 12, 16, 19, 21, 22, 24, 25, 28 | Siehe Kapitel 9 | dito |
| Daten über Arbeitnehmende | OR Art. 328b | Nur eignungs- oder vertragsrelevante Daten | dito |
| Aufbewahrung Geschäftsbücher/Belege | OR Art. 958f | 10 Jahre ab Ende des Geschäftsjahres; elektronisch zulässig, wenn jederzeit lesbar | geprüft |
| Arbeitszeitunterlagen | ArGV 1 Art. 73 | Inhalte (u. a. Arbeitszeit, Pausen, Zuschläge); Aufbewahrung mindestens 5 Jahre nach Ablauf der Gültigkeit | geprüft |
| Sozialversicherungen, BVG, Quellensteuer, MWST, Familienzulagen, Stellenmeldepflicht | AHVG/AHVV, AVIG, UVG, BVG/BVV 2, DBG/QStV, MWSTG, FamZG, AIG | Regelwerk, Meldungen, Rechnungsangaben | **[Rechtlich prüfen R-2]** einzeln vor Phase 8–10 |

## 1.6 Risiken (Übersicht)

Ausführlich in [Kapitel 13](13-offene-fragen-und-risiken.md). Die fünf grössten:

1. **Lohnfehler** durch unvollständige oder falsch erfasste Regeln.
2. **Umfang**: Recruiting, Verleih, Lohn, Finanzen und Portale sind zusammen ein grosses Produkt. Ohne strikte Phasen droht ein halbfertiges Ganzes.
3. **GAV-Vielfalt**: Jeder AVE-GAV hat eigene Lohnklassen, Zuschläge und Beiträge. Pflegeaufwand und Fachwissen sind nötig.
4. **Datenschutzverletzung** durch Fehler in der Mandantentrennung oder bei Dokumenten.
5. **Abhängigkeit von einer Person** (du als Entwickler mit KI): Dokumentation, Tests und einfache Architektur sind die Gegenmassnahme.

## 1.7 Fehlende Funktionen

Diese Punkte fehlen im Phase-0-Auftrag, werden in der Praxis aber gebraucht. Ich habe sie im Datenmodell vorgesehen; die Umsetzung erfolgt in der genannten Phase.

| Funktion | Warum nötig | Phase |
|---|---|---|
| Trennung **Kandidat ↔ Mitarbeitende/r** | Unterschiedliche Rechtsgrundlagen und Löschfristen: Kandidatendaten nur solange für die Vermittlung nötig (AVV 19 Abs. 3), Lohnbelege 10 Jahre (OR 958f) | 4, 6 |
| Verwaltung der **AVG-Bewilligungen** | Pflichtangabe im Verleihvertrag; Verträge ohne Bewilligung ungültig/nichtig | 4 |
| **Arbeitsbewilligungen** der Mitarbeitenden mit Ablaufdatum | Einsatz nur mit gültiger Bewilligung; Erinnerung vor Ablauf | 4 |
| **Zustimmungsverwaltung** und **Weitergabeprotokoll** | AVV 19/47: Zustimmung schriftlich, widerrufbar; Nachweis gegenüber Kandidaten | 4, 5 |
| **Auskunfts- und Löschbegehren** mit Frist | DSG Art. 25: in der Regel innerhalb von 30 Tagen | 4 |
| **Absenzen** (Krankheit, Unfall, Ferien, Militär) ohne Diagnosedaten | Lohnfortzahlung, Taggelder, Rapportlücken; Gesundheitsdaten sind besonders schützenswert | 7 |
| **Familienzulagen** und Kinderangaben | Werden über die Lohnabrechnung ausbezahlt; Kinderzahl relevant für Quellensteuer | 10 |
| **Lohnpfändungen** (Betreibungsamt) | Häufig im Temporärbereich; das Existenzminimum verfügt das Betreibungsamt, die Software berechnet es nicht | 10 |
| **Vorschüsse** | Praxis im Temporärbereich; Grenze: nichtige Lohnrückbehalte nach AVG 19 Abs. 5 **[Rechtlich prüfen R-3]** | 10 |
| **Arbeitgeberbescheinigungen** (ALV) und Bescheinigungen über Zwischenverdienst | Häufige Anfrage von Mitarbeitenden und RAV | 10 |
| **Lohnausweis** und Jahresmeldungen (AHV, UVG, BVG, Quellensteuer) | Pflichten zum Jahresende | 10 |
| **Mahnwesen**, Kreditlimite je Kunde | Zahlungsrisiko beim Verleih | 9 |
| **Kaution** nach AVG und Statistikangaben | Bewilligungsauflagen **[Rechtlich prüfen R-4]** | 4 |
| **Stellenmeldepflicht** bei Ausschreibungen | Gilt für bestimmte Berufsarten **[Rechtlich prüfen R-5]** | 5 |
| **Mehrsprachige Vorlagen** | Verträge und Abrechnungen in DE/FR/IT | 6 |
| **Datenexport für Mandanten** beim Kündigen des Abos | Herausgabe (DSG Art. 28), Anbieterwechsel | 12 |

## 1.8 Vor der Entwicklung zu klären

Die vollständige Liste steht in Kapitel 13. Vor Phase 1 müssen nur diese Punkte entschieden sein:

1. Hosting-Anbieter in der Schweiz (**[Entscheid E-1]**).
2. Identity Provider (**[Entscheid E-2]**).
3. Annahmen A-1 bis A-8 bestätigt.

Alles andere kann bis zur jeweiligen Phase entschieden werden, ohne dass die Grundlage geändert werden muss.
