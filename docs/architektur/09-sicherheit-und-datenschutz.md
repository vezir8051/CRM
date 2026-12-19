# 9. Sicherheits- und Datenschutzkonzept

Dieses Kapitel trennt **technische Massnahmen** (was die Software tut) von **rechtlich zu prüfenden Anforderungen** (was eine Fachperson bestätigen muss). Geprüfte Gesetzesstellen sind mit *Geprüft (Fedlex)* markiert; Stand der geprüften Fassungen: DSG 7.7.2025, AVG 1.1.2026, AVV 1.8.2024, OR 1.10.2026, ArGV 1 1.9.2024. Die DSV ist nicht im Detail geprüft **[Rechtlich prüfen R-15]**.

## 9.1 Rechtlicher Rahmen

| Erlass | Relevante Punkte | Status |
|---|---|---|
| DSG Art. 5, 6 | Begriffe, besonders schützenswerte Daten; Grundsätze (Zweckbindung, Verhältnismässigkeit, Löschung, Richtigkeit, Einwilligung) | Geprüft (Fedlex) |
| DSG Art. 7, 8 | Datenschutz durch Technik und Voreinstellungen; Datensicherheit | Geprüft (Fedlex) |
| DSG Art. 9 | Auftragsbearbeitung (Plattform ↔ Mandant, Plattform ↔ Unterauftragsbearbeiter) | Geprüft (Fedlex) |
| DSG Art. 12 | Verzeichnis der Bearbeitungstätigkeiten | Geprüft (Fedlex) |
| DSG Art. 16, 17 | Bekanntgabe ins Ausland | Geprüft (Fedlex) |
| DSG Art. 19, 21 | Informationspflicht; automatisierte Einzelentscheidung | Geprüft (Fedlex) |
| DSG Art. 22, 24 | Folgenabschätzung; Meldung von Datensicherheitsverletzungen | Geprüft (Fedlex) |
| DSG Art. 25, 28 | Auskunft (in der Regel 30 Tage); Datenherausgabe | Geprüft (Fedlex) |
| DSG Art. 32 | Berichtigung; Bestreitungsvermerk, wenn Richtigkeit nicht feststellbar | Geprüft (Fedlex) |
| DSV | Mindestanforderungen Datensicherheit, Protokollierung, Bearbeitungsreglement | **R-15** |
| AVG Art. 7 Abs. 3, Art. 18 Abs. 3 | Datenbearbeitung nur soweit und solange für Vermittlung/Verleih nötig, Geheimhaltung | Geprüft (Fedlex) |
| AVV Art. 19, 47 | Zustimmung für Weitergaben; Bearbeitung nach Ende nur mit Zustimmung | Geprüft (Fedlex) |
| OR Art. 328b | Daten über Arbeitnehmende nur soweit Eignung oder Vertragsdurchführung | Geprüft (Fedlex) |
| OR Art. 958f | 10 Jahre Aufbewahrung Geschäftsbücher, Buchungsbelege | Geprüft (Fedlex) |
| OR Art. 128 Ziff. 3 | 5 Jahre Verjährung für Forderungen aus dem Arbeitsverhältnis | Geprüft (Fedlex) |
| ArGV 1 Art. 73 | Verzeichnisse/Unterlagen Arbeitszeit; mindestens 5 Jahre nach Ablauf ihrer Gültigkeit aufbewahren | Geprüft (Fedlex) |
| Sozialversicherungs- und Steuerrecht | Eigene Aufbewahrungs- und Auskunftspflichten (AHV, UVG, BVG, QST) | **R-2** |

## 9.2 Datenkategorien und Schutzbedarf

| Kategorie | Beispiele | Schutzbedarf | Massnahmen über Standard hinaus |
|---|---|---|---|
| Kontaktdaten | Name, Adresse, Telefon, E-Mail | normal | — |
| Bewerbungsdaten | CV, Zeugnisse, Skills, Lohnvorstellung | hoch | Feldrecht Lohnvorstellung, Weitergabeprotokoll, Löschfrist |
| Identifikatoren | AHV-Nummer, Ausweisnummer | hoch | Feldverschlüsselung + Hash für Suche, Maskierung |
| Finanzdaten | IBAN, Lohn, Pfändung, Vorschüsse | hoch | Feldverschlüsselung (IBAN), Feldrechte, Vier Augen bei Änderung |
| Aufenthaltsstatus | Bewilligungsart, Ablaufdatum | hoch | Feldrecht |
| Steuerdaten | QST-Tarif, Konfession (Kirchensteuer) | besonders schützenswert (Religion, DSG Art. 5 lit. c) | Feldverschlüsselung, nur Lohnbuchhaltung, nur Zweck QST |
| Gesundheit | Arztzeugnisse, Unfallmeldungen | besonders schützenswert | **Keine Diagnosen im System**, nur Datei mit Zugriff Lohnbuchhaltung, eigene Aufbewahrungsregel |
| Strafregister/Betreibungen | — | besonders schützenswert | **Kein Standardfeld.** Nur Dokument, wenn für eine konkrete Stelle unbedingt nötig, mit Begründung und kurzer Frist |
| Protokolle | Audit, Login | normal bis hoch | Unveränderlich, getrennt gespeichert |

## 9.3 Technische Sicherheitsmassnahmen

### Authentifizierung und Sitzungen

| Massnahme | Umsetzung |
|---|---|
| Anmeldung | OIDC über externen IdP ([ADR-0004](adr/0004-externer-identity-provider.md)), Passwortrichtlinie und Sperre nach Fehlversuchen im IdP |
| MFA | Pflicht für alle Büro- und Plattform-Benutzer (TOTP oder Passkey/WebAuthn); Portal: E-Mail-Link oder Passkey, MFA optional, Pflicht für Lohnabrechnungen **[Entscheid E-14]** |
| Sitzung | BFF mit `httpOnly`, `Secure`, `SameSite=Lax` Cookie; kein Token im Browser-Speicher ([ADR-0010](adr/0010-bff-sitzung.md)) |
| Laufzeit | Inaktivität 30 min (Büro), absolute Laufzeit 12 h; Plattform kürzer |
| Abmelden | Sitzungen serverseitig widerrufbar (Admin, Benutzer, bei Rollenänderung) |
| CSRF | SameSite + CSRF-Token für ändernde Anfragen |
| Rate-Limits | Login, Passwort-Reset, Einladungen, API je Benutzer und Mandant |

### Zugriffskontrolle und Isolation

Siehe [Kapitel 4](04-multi-tenant-und-saas.md) (sieben Isolationsschichten) und [Kapitel 5](05-rollen-und-berechtigungen.md) (Rechte, Bereiche, Feldrechte, Vier Augen).

### Verschlüsselung

| Ebene | Umsetzung |
|---|---|
| Übertragung | TLS 1.2+ (bevorzugt 1.3), HSTS, keine unverschlüsselten Endpunkte |
| Speicher | Datenträgerverschlüsselung der Datenbank, des Objektspeichers und der Backups beim Hosting-Anbieter |
| Feldverschlüsselung | `*_enc`-Spalten (AHV-Nr., IBAN, Konfession, Ausweisnummer) mit Envelope-Verschlüsselung: Datenschlüssel je Mandant, verschlüsselt mit Hauptschlüssel im KMS des Hosting-Anbieters oder HSM **[Entscheid E-1]** |
| Suche auf verschlüsselten Feldern | Zusätzliche `*_hash`-Spalte (HMAC mit Mandantenschlüssel) für exakte Suche/Dublettenprüfung |
| Schlüsselrotation | Jährlich und bei Verdacht; Neuverschlüsselung als Hintergrundjob |
| Geheimnisse | In Secret-Manager, nie im Code oder Repository; Zugriff nur für Dienste, die sie brauchen |

### Datei-Uploads

1. Upload über kurzlebige, signierte URL direkt in einen **Quarantäne-Bereich**.
2. Prüfung: Grösse, Dateityp anhand des Inhalts (nicht nur Endung), erlaubte Liste (PDF, DOCX, JPG, PNG, HEIC), Virenprüfung (ClamAV).
3. Erst danach Verschiebung in den Mandantenbereich; Metadaten (EXIF) bei Bildern entfernen.
4. Download nur über Backend nach Rechteprüfung, kurzlebiger signierter Link, `Content-Disposition: attachment` für unbekannte Typen.
5. Keine öffentlichen Buckets; Bucket-Richtlinien verbieten öffentliche Freigabe.
6. PDF-Erzeugung (Gotenberg) in isoliertem Container ohne Netzwerkzugang nach aussen.

### Anwendungssicherheit

- Eingabevalidierung mit Zod an jeder Schnittstelle, parametrisierte Abfragen (ORM), Ausgabe-Escaping im Frontend.
- Content-Security-Policy ohne `unsafe-inline` für Skripte, `frame-ancestors 'none'`, weitere Sicherheits-Header.
- Abhängigkeiten: automatische Prüfung (Dependabot/Renovate, `npm audit`), Lockfile, SBOM bei jedem Build.
- Statische Analyse und Geheimnis-Scan in CI; Penetrationstest vor Go-live und jährlich (Phase 13).
- KI-Eingaben: Dokumentinhalte gelten als Daten, nie als Anweisung; Prompt-Injection-Erkennung meldet verdächtige Dokumente.

### Audit-Protokoll

| Was | Inhalt |
|---|---|
| Ereignisse | Anmeldung, fehlgeschlagene Anmeldung, jede Änderung an Geschäftsdaten (alt/neu für relevante Felder), Lesezugriffe auf sensible Felder, Exporte, Weitergaben, Freigaben, Rechteänderungen, Support-Zugriffe |
| Felder | Zeitpunkt, Mandant, Benutzer, Rolle, IP (gekürzt nach Frist), Aktion, Objekt, Änderungen, Korrelations-ID |
| Speicherung | Nur anfügen (eigene DB-Rolle ohne UPDATE/DELETE), monatlich partitioniert, Prüfsummenkette gegen Manipulation |
| Aufbewahrung | Einstellbar je Mandant, Vorschlag 2 Jahre für Lesezugriffe, 10 Jahre für Änderungen an buchhaltungsrelevanten Daten **[Rechtlich prüfen R-16]** |
| Einsicht | Mandanten-Admin, Datenschutzverantwortliche/r; Mandant sieht auch Zugriffe des Plattform-Supports |

### Backup und Wiederherstellung

| Punkt | Vorgabe |
|---|---|
| Datenbank | Kontinuierliche Sicherung mit Point-in-Time-Recovery, Aufbewahrung mindestens 14 Tage; tägliche Vollsicherung, monatliche Sicherung 12 Monate |
| Objektspeicher | Versionierung, Schutz vor Löschung für definierte Frist |
| Ziele (Vorschlag) | RPO ≤ 15 Minuten, RTO ≤ 4 Stunden |
| Standort | Zweiter Standort/zweite Zone in der Schweiz ([ADR-0006](adr/0006-hosting-schweiz.md)) |
| Verschlüsselung | Backups verschlüsselt, Schlüssel getrennt |
| Test | Monatlicher Wiederherstellungstest in eine isolierte Umgebung, Ergebnis protokolliert |
| Gelöschte Daten in Backups | Laufen mit der Backup-Frist aus; bei Wiederherstellung werden Löschläufe erneut angewendet (Löschjournal) |
| Notfallplan | Schriftliches Verfahren, jährliche Übung |

### Monitoring und Vorfälle

- Alarme bei: Isolationsverletzung (RLS-Fehler), ungewöhnlich vielen Lesezugriffen/Exporten, vielen fehlgeschlagenen Anmeldungen, Rechteänderungen, Support-Zugriffen.
- Vorfallprozess: erkennen → eindämmen → beurteilen → **Meldung an betroffene Mandanten so rasch als möglich** (Plattform ist Auftragsbearbeiterin, DSG Art. 24 Abs. 3) → Mandant prüft Meldung an EDÖB und Information Betroffener → Nachbearbeitung.

## 9.4 Datenschutzfunktionen in der Software

| Funktion | Umsetzung | Grundlage |
|---|---|---|
| Nur nötige Felder | Formulare ohne Felder für besonders schützenswerte Daten; Pflichtfelder minimal | DSG Art. 6 Abs. 2, Art. 7; AVG Art. 7 Abs. 3 |
| Informationspflicht | Datenschutzhinweis-Vorlage je Mandant, automatischer Versand bei Erfassung, Frist 1 Monat bei Drittquelle | DSG Art. 19 |
| Einwilligungen | `consents` mit Zweck, Umfang, Dokument, Datum, Widerruf; Widerruf wirkt sofort (Weitergaben gesperrt) | AVV Art. 19 Abs. 1, 4; Art. 47 |
| Weitergabeprotokoll | Jede Profilweitergabe mit Empfänger, Feldern, Rechtsgrundlage | AVV Art. 19; DSG Art. 25 |
| Auskunft | Auskunftsbegehren erfassen, Frist 30 Tage überwachen, Export aller Daten einer Person (strukturiert + lesbar) inkl. Empfänger und Herkunft | DSG Art. 25 |
| Datenherausgabe | Maschinenlesbarer Export | DSG Art. 28 |
| Berichtigung | Änderung mit Audit; Bestreitungsvermerk möglich | DSG Art. 6 Abs. 5, Art. 32 |
| Löschung | Löschkonzept (unten), Löschläufe mit Vorschau und Freigabe, Legal Hold | DSG Art. 6 Abs. 4 |
| Verzeichnis | `processing_activities` mit Vorlage, je Mandant anpassbar | DSG Art. 12 |
| Automatisierte Entscheidungen | Keine; Matching und KI nur als Vorschlag, Mensch entscheidet | DSG Art. 21 |
| Folgenabschätzung | Vorlage und Pflicht-Checkliste vor Go-live (Lohn = umfangreiche Bearbeitung sensibler Daten) | DSG Art. 22 **[Rechtlich prüfen R-17]** |
| KI | Opt-in je Mandant, nur Anbieter mit Auftragsbearbeitungsvertrag (API/Enterprise), Minimierung (ohne Foto, Adresse, Geburtsdatum wo möglich), Protokoll `ai_processing_log`, Information der Betroffenen | DSG Art. 9, 16, 19 **[Rechtlich prüfen R-6]** |

## 9.5 Aufbewahrung und Löschkonzept

Löschfristen sind **Regeln im System** (`retention_policies`), je Mandant bestätigt. Ein täglicher Job ermittelt fällige Datensätze; die Datenschutzverantwortliche Person sieht eine Vorschau und gibt den Löschlauf frei. Danach werden Daten gelöscht oder anonymisiert (Statistik ohne Personenbezug bleibt). Legal Holds (z. B. laufendes Verfahren) sperren die Löschung.

| Datenart | Frist (Vorschlag) | Auslöser | Grundlage | Status |
|---|---|---|---|---|
| Kandidat ohne Vermittlung, ohne Einwilligung zur Weiterbearbeitung | 6 Monate | Letzte Aktivität bzw. Abschluss des Verfahrens | DSG Art. 6 Abs. 4; AVV Art. 19 Abs. 3 | **[Entscheid E-8]** |
| Kandidat mit Einwilligung für Pool | Bis Widerruf, max. 2 Jahre ohne Bestätigung, dann Erneuerungsanfrage | Einwilligungsdatum | AVV Art. 19 Abs. 4 | **[Entscheid E-8]** |
| Bewerbungsunterlagen nach Absage | wie Kandidat | Absage | DSG Art. 6 Abs. 4 | E-8 |
| Profil-Weitergaben (Protokoll) | wie Kandidat, mind. bis Auskunftsfrist | Weitergabe | DSG Art. 25 | E-8 |
| Personaldossier nach Austritt (ohne Lohn) | 5 Jahre | Austritt | OR Art. 128 Ziff. 3 (Verjährung) | **[Rechtlich prüfen R-16]** |
| Lohnabrechnungen, Lohnjournale, Buchungsbelege | 10 Jahre | Ende Geschäftsjahr | OR Art. 958f | Geprüft (Fedlex) |
| Rechnungen, Zahlungen | 10 Jahre | Ende Geschäftsjahr | OR Art. 958f | Geprüft (Fedlex) |
| Arbeitszeitunterlagen (Rapporte) | mindestens 5 Jahre nach Ablauf der Gültigkeit; als Buchungsbeleg für Lohn/Rechnung 10 Jahre | Ende Gültigkeit bzw. Geschäftsjahr | ArGV 1 Art. 73; OR Art. 958f | Geprüft (Fedlex); Einordnung **R-16** |
| Verträge (Einsatz, Verleih, Vermittlung) | 10 Jahre nach Vertragsende | Vertragsende | OR Art. 958f (als Geschäftskorrespondenz/Beleg) | **R-16** |
| Arztzeugnisse | Bis Abschluss des Falls, max. 5 Jahre | Fallabschluss | OR Art. 328b; DSG Art. 6 | **R-16** |
| Kopien Ausweis/Bewilligung | Dauer der Anstellung + Frist lt. Ausländerrecht | Austritt | AIG/VZAE | **R-16** |
| Kundenkontakte (Interessenten ohne Geschäft) | 2 Jahre nach letzter Aktivität | Letzte Aktivität | DSG Art. 6 Abs. 4 | **[Entscheid E-8]** |
| Audit-Protokolle | siehe oben | Ereignis | DSG Art. 8, DSV | R-16 |
| Login-Protokolle | 1 Jahr **[Annahme]** | Ereignis | DSV | R-15 |
| Backups | 12 Monate (Monatssicherung) | Sicherung | — | Annahme |

Die Fristen in der Spalte «Vorschlag» sind **Annahmen** für die Konfiguration. Der Mandant ist als Verantwortlicher für die Festlegung zuständig; die Software erzwingt, dass jede Datenart eine bestätigte Frist hat.

## 9.6 Pflichten der Plattform als Auftragsbearbeiterin

| Pflicht | Umsetzung |
|---|---|
| Vertrag mit jedem Mandanten | Auftragsbearbeitungsvertrag (AVV/DPA) **R-8** |
| Unterauftragsbearbeiter nur mit Genehmigung | Liste `subprocessors` im Admin-Bereich und für Mandanten sichtbar; Änderungen mit Vorankündigung | DSG Art. 9 Abs. 3 |
| Datensicherheit nachweisen | Sicherheitskonzept, Penetrationstest-Bericht, Zertifizierung optional (ISO 27001 später) |
| Datenstandort | Schweiz ([ADR-0006](adr/0006-hosting-schweiz.md)); Ausnahmen (z. B. KI-Anbieter) nur mit Garantien und Mandanten-Opt-in **R-6, R-7** |
| Meldung von Verletzungen | An betroffene Mandanten so rasch als möglich | DSG Art. 24 Abs. 3 |
| Rückgabe/Löschung bei Vertragsende | Export, dann Löschung inkl. Backups nach Frist |

## 9.7 Rote Linien für die Entwicklung

Bis zum Go-live werden **ausschliesslich erfundene oder anonymisierte Testdaten** verwendet ([Annahme A-4](README.md#getroffene-annahmen)). Echte Kandidaten-, Kunden- oder Mitarbeiterdaten gelangen weder in Entwicklungs- und Testumgebungen noch in KI-Werkzeuge ohne Auftragsbearbeitungsvertrag. Keine Geheimnisse im Code. Jede neue Funktion mit Personendaten durchläuft vor dem Bau die Prüfung: Zweck, nötige Felder, Zugriff und Ort, Dritte mit Vertrag, Löschung.
