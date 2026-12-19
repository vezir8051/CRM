# 13. Offene Fragen und Risiken

Sammelstelle aller Markierungen aus den Kapiteln 1–12. Jede Zeile nennt, **bis wann** sie geklärt sein muss (Phase) und **wer** sie klären kann.

## 13.1 Was ich von dir brauche (vor Phase 1)

| Nr. | Frage | Warum |
|---|---|---|
| Q-1 | **Dein vollständiger Master-Prompt mit allen Funktionen** | Diese Architektur beruht auf dem Phase-0-Prompt und dem bestehenden PersoCRM. Der Master-Prompt kann Module, Tabellen oder Phasen verändern. Ich gleiche ihn danach Punkt für Punkt mit Kapitel 1 ab und liefere eine Änderungsliste |
| Q-2 | Bestätigung oder Korrektur der Annahmen A-1 bis A-8 | Sie bestimmen Stack, Umfang und Reihenfolge |
| Q-3 | Entscheide E-1, E-2, E-10 | Ohne sie kann Phase 1 nicht starten |
| Q-4 | Gibt es eine Lohnfachperson (intern, Treuhand) für Phase 8–10? | Ohne sie können keine Regelwerte freigegeben werden |
| Q-5 | Gibt es eine Rechtsberatung für die R-Punkte? | Mehrere R-Punkte blockieren Phase 6, 8, 10 und Go-live |

## 13.2 Annahmen

Details und Begründung in der [Übersicht](README.md#getroffene-annahmen).

| Nr. | Annahme | Wirkung, falls falsch |
|---|---|---|
| A-1 | Eigene Lohn-Engine; Swissdec ELM später | Bei reinem Export an zertifizierte Lohnsoftware wird Phase 10 deutlich kleiner |
| A-2 | Hosting in der Schweiz | EU-Hosting: Anbieterwahl grösser, Auslandbekanntgabe prüfen |
| A-3 | Eine Person + KI, später 1–2 Entwickler | Aufwandschätzungen in Kapitel 11 ändern sich |
| A-4 | Erste Firma = eigene; bis Go-live nur erfundene Testdaten | — |
| A-5 | Erstes Regelwerk: GAV Personalverleih + AVE-Branchen-GAV der eigenen Einsätze | Mehr GAV = mehr Erfassungsaufwand in Phase 8 |
| A-6 | Deutsch zuerst, Mehrsprachigkeit vorbereitet | Bei sofortigem FR/IT: Übersetzung und Vorlagen ab Phase 3/6 |
| A-7 | Demo bleibt, SaaS als Neubau im selben Repository | — |
| A-8 | Einige Dutzend Mandanten mit je bis zu einigen Tausend Mitarbeitenden | Bei deutlich mehr: frühere Partitionierung |

## 13.3 Offene Entscheide

| Nr. | Entscheid | Optionen / Empfehlung | Bis Phase | Wer |
|---|---|---|---|---|
| E-1 | Hosting-Anbieter | Schweizer Anbieter (z. B. Exoscale, Infomaniak) vs. Hyperscaler mit CH-Region; Empfehlung: Schweizer Anbieter mit verwaltetem PostgreSQL, Objektspeicher, KMS; Angebote einholen | 1 | Du |
| E-2 | Identity Provider | ZITADEL (Empfehlung) vs. Keycloak; selbst betrieben in CH | 2 | Du + Entwicklung |
| E-3 | Payroll-Umfang | Eigene Engine (A-1) mit späterer Swissdec-Zertifizierung vs. nur Lohnvorbereitung + Export | 8 | Du |
| E-4 | E-Signatur | Anbieter und Signaturniveau je Vertragstyp (einfach, fortgeschritten, qualifiziert); Formvorschriften AVG Art. 19, 22 prüfen | 6 | Du + Recht |
| E-5 | Lizenzmodell | Empfehlung: Grundgebühr je Modulpaket + Preis je aktive/r Temporärmitarbeitende/r mit Lohnabrechnung | 12 | Du |
| E-6 | Abo-Abrechnung | Eigene QR-Rechnungen (Empfehlung für Start) vs. Zahlungsdienst | 12 | Du |
| E-7 | KI-Anbieter und Datenfluss | Anthropic API mit Auftragsbearbeitungsbedingungen, Minimierung, Opt-in; Datenstandort klären | 11 (oder 4/5 für CV) | Du + Recht |
| E-8 | Standard-Löschfristen | Vorschläge in Kapitel 9.5 (z. B. Kandidat ohne Vermittlung 6 Monate) bestätigen | 4 | Du + Recht |
| E-9 | Sprachen zum Start | Nur Deutsch (Empfehlung) oder sofort FR/IT für Oberfläche und Dokumente | 3 | Du |
| E-10 | Repository-Struktur | Neubau als Monorepo im bestehenden Repository, Demo nach `legacy/demo` (Empfehlung) vs. neues Repository | 1 | Du |
| E-11 | Archivierung nach Kündigung eines Mandanten | Export + Löschung (Standard) vs. kostenpflichtiges Archiv für Aufbewahrungsfristen | 12 | Du |
| E-12 | Zwingende Vier-Augen-Vorgänge | Vorschlag Kapitel 5.6; abschaltbar für Kleinstfirmen? | 2 | Du |
| E-13 | Niederlassungsbereich zusätzlich als RLS | Nur App-Filter vs. zusätzlich RLS-Policy | 2 | Entwicklung |
| E-14 | MFA im Mitarbeiterportal | Optional vs. Pflicht für Lohnabrechnungen | 12 | Du |
| E-15 | Früher Teil-Go-live Vermittlung nach Phase 5 | Ja/Nein | 5 | Du |

## 13.4 Rechtlich zu prüfende Punkte

| Nr. | Punkt | Bis Phase |
|---|---|---|
| R-1 | Vollständigkeit der rechtlichen Anforderungen (Kapitel 1), insbesondere Vertragsinhalte nach AVG Art. 8, 19, 22 für Vorlagen | 6 |
| R-2 | Sozialversicherungs-, BVG-, QST-, MWST-, FamZG- und AIG-Vorgaben im Detail; Aufbewahrungs- und Meldepflichten daraus | 8 |
| R-3 | Lohnvorschüsse im Verhältnis zu nichtigen Lohnrückbehalten (AVG Art. 19 Abs. 5) | 10 |
| R-4 | Kaution und Statistikpflichten nach AVG/AVV für Verleihbetriebe | 4 |
| R-5 | Stellenmeldepflicht (betroffene Berufsarten, Verfahren für private Vermittler) | 5 |
| R-6 | KI-Anbieter: Auslandbekanntgabe (DSG Art. 16/17), Information der Betroffenen, Zustimmung nach AVV Art. 19 Abs. 1 lit. c | 11 |
| R-7 | Hyperscaler mit US-Muttergesellschaft (CLOUD Act) bzw. EU-Hosting | 1 |
| R-8 | Auftragsbearbeitungsvertrag (DPA) und AGB der Plattform | 12 (vor erstem externen Mandanten) |
| R-9 | Zulässigkeit laufender Ferienentschädigung (Lohnprozente) im Temporärbereich und Ausweis auf der Abrechnung | 10 |
| R-10 | Verhältnis GAV Personalverleih ↔ AVE-Branchen-GAV des Einsatzbetriebs je Bestimmung (AVG Art. 20) | 8 |
| R-11 | Quellensteuer: Tarifdateien, Format, Bezugsweg, Abrechnungsverfahren je Kanton | 8 |
| R-12 | Korrekturverfahren nach Jahresmeldung (AHV, UVG, QST) | 10 |
| R-13 | Werbe-E-Mails an Kundenkontakte (UWG) | 4 |
| R-14 | Kündigungsfristen und Übertrittsentschädigung je Konstellation (AVG Art. 19, 22; GAV) | 6 |
| R-15 | DSV: Mindestanforderungen Datensicherheit, Protokollierung, Bearbeitungsreglement | 1 |
| R-16 | Aufbewahrungsfristen je Datenart (Personaldossier, Verträge, Arztzeugnisse, Bewilligungskopien, Audit) | 4 |
| R-17 | Datenschutz-Folgenabschätzung für Lohn und Kandidatendaten | 13 |
| R-18 | AVV Art. 48c Abs. 2: Gelten die drei Ausnahmen von der FAR-Beitragspflicht einzeln oder nur zusammen? Gelten Vorruhestandsmodelle (Maler/Gipser, Gebäudehülle, FAR Gerüstbau) als «flexibler Altersrücktritt» nach AVG Art. 20 Abs. 3? | 8 |
| R-19 | Wann ist die BVG-Lösung des GAV Personalverleih «gleichwertig» zur Branchenlösung (GAV PV Art. 3 Abs. 2), z. B. gegenüber dem L-GAV? Behandlung von GAV-Zulagen als Spese oder Lohn bei Temporären | 8 |

## 13.5 Fachlich zu prüfende Punkte

| Nr. | Punkt | Bis Phase | Wer |
|---|---|---|---|
| F-1 | Katalog der Aufenthalts- und Arbeitsbewilligungen mit Regeln (Meldepflicht, Quellensteuerpflicht, Ablaufprüfung) | 4 | Lohn/Recht |
| F-2 | Katalog der Zulagenarten (Familienzulagen je Kanton, GAV-Zulagen) | 8 | Lohn |
| F-3 | Standard-Rollen und Berechtigungsmatrix (Kapitel 5.4) | 2 | Du |
| F-4 | Vollständigkeit und Benennung der Regel-Parameter (Kapitel 6.3) | 8 | Lohnfachperson |
| F-5 | GAV Personalverleih Art. 31 Abs. 4: minimaler versicherter Stundenlohn – AVE-Text CHF 1.70, Textausgabe des Verbands CHF 1.75; Stundenwerte 2027 noch nicht publiziert | 8 | Lohnfachperson / Stiftung 2. Säule swissstaffing |
| F-6 | AVE-Ablauf GAV Sicherheit und Plattenleger per 31.12.2026 – Verlängerung prüfen (SECO-Liste im Januar 2027) | 8 | Regelpflege |

Die separate **BVG- und Spesen-Recherche** ([`../regelwerk/bvg-und-spesen-recherche.md`](../regelwerk/bvg-und-spesen-recherche.md)) enthält eine eigene Liste offener Punkte. Sie wird in Phase 8 mit F-2 und F-4 zusammengeführt.

## 13.6 Risiken

| Nr. | Risiko | Wahrscheinlichkeit | Auswirkung | Gegenmassnahme |
|---|---|---|---|---|
| K-1 | Falsche Lohnberechnung durch fehlerhafte Regelwerte oder Engine-Fehler | mittel | sehr hoch (Nachzahlungen, Haftung, Vertrauen) | Regelwerk mit Quelle + Vier Augen, Golden Cases, Parallellauf, Reproduktion, Blocker statt Annahmen |
| K-2 | Datenleck zwischen Mandanten | niedrig | sehr hoch | Sieben Isolationsschichten, automatische Isolationstests für jede Route, Penetrationstest |
| K-3 | Datenschutzverstoss (Weitergabe ohne Grundlage, keine Löschung) | mittel | hoch (Bussen gegen Personen, DSG Art. 60–62) | Datenschutz-Grundbau in Phase 4, Weitergabeprotokoll, Löschläufe, Schulung |
| K-4 | Aufwand unterschätzt (Ein-Personen-Entwicklung) | hoch | hoch | Phasen strikt nacheinander, Neuschätzung nach Phase 2, früher Teil-Go-live (E-15) |
| K-5 | Fachpersonen (Lohn, Recht) nicht verfügbar | mittel | hoch (Blockade Phase 8–10) | Früh anfragen (Q-4, Q-5), Treuhand-Partnerschaft |
| K-6 | Regelpflege-Aufwand im Betrieb unterschätzt | hoch | mittel | Wartungskalender, Mandanten pflegen eigene Verträge, eventuell Regelpflege als bezahlter Dienst |
| K-7 | Abhängigkeit von Drittanbietern (IdP, Signatur, KI, Hosting) | mittel | mittel | Adapter-Muster, Open-Source-IdP, Export-Fähigkeit |
| K-8 | Swissdec-Zertifizierung aufwendiger als erwartet | mittel | mittel | Export als Übergang, Zertifizierung als eigenes Projekt (A-1) |
| K-9 | Akzeptanz bei Temporärmitarbeitenden (Portal) gering | mittel | mittel | Mobile-first, Papier-Rapport bleibt möglich, kurze Wege |
| K-10 | Rechtsänderungen während der Entwicklung | hoch | niedrig bis mittel | Regelwerk als Daten, Versionierung, jährlicher Wartungsplan |
| K-11 | KI-Fehler werden ungeprüft übernommen | mittel | mittel | Nur Vorschläge, Bestätigung Pflicht, Protokoll, keine automatische Entscheidung |
| K-12 | Sicherheitsvorfall (Kontoübernahme, Bankdatenänderung) | mittel | hoch | MFA, Vier Augen bei Bankänderung, Alarme, Vorfallprozess |
| K-13 | Abweichung zwischen Master-Prompt und dieser Architektur | mittel | mittel | Abgleich nach Erhalt (Q-1) vor Phase 1 |
