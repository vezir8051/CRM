# Datenschutz-Prüfung (Schritt 7, Master-Prompt Abschnitt 9)

Stand: 21.12.2026. Geprüft gegen den Code in `app/`. Keine Rechtsberatung: Fristen und offene Punkte
mit einer Fachperson (Datenschutz, Arbeitsrecht) klären.

| # | Vorgabe (§9) | Stand | Umsetzung | Nachweis (automatischer Test) |
|---|---|---|---|---|
| 1 | Berater sehen nur ihre Filiale | erfüllt | Row Level Security in Postgres (`app_branch_ok`) auf allen Personentabellen; App-Rolle ohne Kontext sieht nichts | «Berater Zürich sieht nur Zürich», «App-Rolle ohne Kontext sieht nichts», «Teil nur über Filiale» |
| 2 | Lohn- und Bankdaten nur Backoffice | erfüllt | Recht `lohn.lesen`/`lohn.schreiben` in der API und `app_lohn()` in RLS | «Lohnparameter, Quellensteuer und Lohndaten nur für Backoffice (API und RLS)», «Vorschuss nur Backoffice», Datenfreigabe 403 für Berater |
| 3 | Keine Standardfelder Gesundheit, Religion, Vorstrafen, Betreibungen; Konfession und Betreibungen/Lohnpfändung nur im Lohn-Modul, nur Backoffice | erfüllt | Felder nur in `LohnparameterFelder` (Lohn-Teil, Recht `lohn.*`) | «Keine Standard-Felder …; Konfession nur im Lohn-Modul» (prüft das Kandidatenschema) |
| 4 | DSG-Einwilligung mit Datum und Visum; ohne Einwilligung kein Profilversand | erfüllt | Datum und Visum setzt der Server; Bewerbung/Vorschlag an Kunden nur mit Einwilligung | «Kandidat erfassen …» (Visum), «Bewerbung: DSG-Einwilligung Pflicht» |
| 5 | Löschkonzept: Frist pro Datensatz, Liste «zur Löschung fällig», Löschen und Anonymisieren | **neu** | Feld «Löschfrist» pro Kandidat; Standardfrist pro Mandant (System › Datenschutz › Löschfrist); Liste fällig; Löschen und Anonymisieren, gesperrt solange Einsätze, Festvermittlungen, Vorschüsse oder Lohnunterlagen bestehen (Aufbewahrung) | «Löschkonzept: Frist bei Erfassung, Liste fällig, Aufbewahrung sperrt, Löschen und Anonymisieren» |
| 6 | Auskunft: alle Daten einer Person als PDF mit 1 Klick | **neu** | Kandidat › Vorschau › «Auskunft (PDF)»: Stammdaten, alle Teile, Bewerbungen mit Verlauf, Einsätze, Rapporte, Festvermittlungen, Vorschüsse, Lohndaten, Lohnpositionen, Aktivitäten, Dokumentliste, Empfänger, Zweck, Frist | «Auskunft als PDF mit 1 Klick …» |
| 7 | Protokoll: wer hat welchen Datensatz wann geöffnet und geändert | **neu (Ansicht)** | Protokoll wurde seit Schritt 2 geschrieben (nur Feldnamen, keine Werte); neu: System › Datenschutz › Zugriffsprotokoll und «Zugriffsprotokoll» pro Kandidat | «Protokoll schreibt Lesen und Ändern ohne Werte», «… Protokoll: wer hat wann geöffnet und geändert» |
| 8 | Hosting Schweiz oder EU | **offen** | Entscheid des Betreibers; Anforderungen siehe unten | – |
| 9 | Daten verschlüsselt, keine Schlüssel im Code | **teilweise neu** | AHV-Nr. und IBAN mit AES-256-GCM verschlüsselt in der Datenbank; Schlüssel `DATA_KEY` nur in `.env` (nicht im Repository); Server startet ohne Schlüssel nicht. Verschlüsselung der ganzen Datenbank und der Übertragung (TLS) macht das Hosting | «AHV-Nr. und IBAN liegen verschlüsselt in der Datenbank»; Scan nach Schlüsseln im Repository ohne Treffer |
| 10 | AHV-Nr. und IBAN in Listen nur maskiert | erfüllt | Keine Liste zeigt AHV-Nr. oder IBAN; im Formular AHV-Nr. maskiert mit «anzeigen» | Sichtprüfung |

## Entscheide in Schritt 7

- **Wer darf:** Recht `datenschutz.verwalten`, nur Rolle Backoffice. Grund: Eine vollständige Auskunft braucht auch Lohndaten.
- **Löschfrist:** Das System erfindet keine Dauer. Der Mandant legt die Standardfrist in Monaten fest. Leer heisst keine Standardfrist.
  Die Testdaten nutzen 24 Monate als **Testwert**.
- **Aufbewahrung geht vor:** Mit Einsatz-, Vertrags- oder Lohnunterlagen ist weder Löschen noch Anonymisieren möglich. Stattdessen die Frist verlängern.
  Die Dauer der Aufbewahrung ist nicht im System hinterlegt (Fachperson).
- **Anonymisieren:** Entfernt alle Personendaten des Kandidaten, das Foto, die Berufe, die Teile, die Aktivitäten und die Dokumente.
  Die Bewerbungen bleiben ohne Bemerkungen für die Statistik.
- **Löschen:** Entfernt den Kandidaten mit allen abhängigen Daten. Das Protokoll behält nur IDs und Feldnamen, keine Werte.
- **Alte Klartextwerte:** AHV-Nr. ohne Verschlüsselungspräfix werden weiter gelesen. Beim nächsten Speichern werden sie verschlüsselt.
  In den Testdaten gibt es keine.

## Anmeldung: Sperre nach Fehlversuchen (Schritt 4b)

- **Am Desktop ab 0.6.0:** Die Quelle eines Fehlversuchs ist «lokal» (Server-PC) oder die Nummer des verbundenen PCs
  («pc:…»), keine Netzadresse mehr. Die Liste der verbundenen PCs (Nummer, Name des PCs mit Windows-Benutzer, Datum, Kürzel
  der Administration) liegt in der geschützten Schlüssel-Datei des Server-PCs und in jeder Sicherung. Name des PCs mit
  Windows-Benutzer und Kürzel der Administration stehen beim Verbinden und Entfernen auch im Protokoll des Server-PCs
  (`protokoll.log`, ungeschützt; das Programm löscht es beim Start, sobald es über 2 MB gross ist: technische Wahl, keine
  gesetzliche Frist). Die Verbindung
  zwischen den PCs ist verschlüsselt (TLS 1.2 mit einem Schlüssel pro PC). Im Klartext sichtbar bleiben im Büronetz: die
  Netzsuche (Kennung, Name, Port des Servers) und die Nummer des PCs beim Aufbau der Verbindung.
- **Was gespeichert wird:** Bei einem Fehlversuch für ein bestehendes, aktives Konto steht in `login_attempt` neben Konto,
  Zeit und Ergebnis neu die Quelle: «lokal» (der Server-PC selbst) oder die Netzadresse des PCs im Büronetz. Für unbekannte
  E-Mails und gesperrte Konten wird nichts gespeichert.
- **Wozu:** nur für die Regel «5 Fehlversuche pro Konto und PC, höchstens 20 pro Konto von anderen PCs, in 15 Minuten».
  Keine Anzeige, keine Auswertung.
- **Wie lange:** Nach einer geglückten Anmeldung wird die Adresse sofort gelöscht. Bei einem Fehlversuch wird sie gelöscht,
  sobald er für die Sperre nicht mehr zählt (älter als 15 Minuten; der Server räumt beim Start und alle 10 Minuten auf).
  Das ist eine technische Wahl, keine gesetzliche Frist.
- **Grenze:** Gelöscht heisst: im Programm nicht mehr abrufbar. In den Dateien der Datenbank können Reste älterer Adressen
  noch eine Weile liegen. Eine Sicherung, die Kopie von vor dem Einspielen und der alte Ordner nach einem Umzug enthalten
  den Stand ihres Zeitpunkts. Dort bleibt eine Adresse so lange wie diese Dateien. Die Zeilen ohne Adresse (Konto, Zeit, Ergebnis)
  bleiben wie bisher liegen: Die Startseite zeigt daraus das letzte Login und die Fehlversuche. Eine Löschfrist dafür ist
  ein offener Entscheid.

## Offen (nicht im System lösbar)

- **Hosting** in der Schweiz oder der EU mit Auftragsbearbeitungsvertrag, verschlüsselten Datenträgern, TLS und Backups (ebenfalls verschlüsselt, im gleichen Rechtsraum).
- **Schlüsselverwaltung:** `DATA_KEY` sicher aufbewahren (Secret-Store des Hosters) und eine Sicherungskopie anlegen. Ohne den Schlüssel sind AHV-Nr. und IBAN nicht mehr lesbar.
- **Löschkonzept für Kontakte** (Personen beim Kunden): noch keine Löschfrist, Auskunft oder Löschung über das System.
- **Aufbewahrungsfristen** für Lohn- und Vertragsunterlagen von einer Fachperson festlegen lassen.
- **Verzeichnis der Bearbeitungstätigkeiten und Datenschutzerklärung:** Sache der Firma.
