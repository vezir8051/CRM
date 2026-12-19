# 7. UI/UX-Konzept und Seitenstruktur

Dieses Kapitel ist **Phase 1 des 4-Phasen-UI-Systems** (Design-DNA) in Konzeptform. Umsetzung in Entwicklungsphase 3 (Designsystem) mit `docs/DESIGN.md`, Token, Styleguide-Seite, Slop-Check und Browser-Polish-Loop.

## 7.1 Nutzer und Nutzungssituationen

| Nutzergruppe | Gerät | Situation | Wichtigstes Bedürfnis |
|---|---|---|---|
| Personalberater/in | Desktop, zwei Bildschirme | Telefoniert, sucht, schreibt viel | Schnell finden, wenig Klicks, Tastatur |
| Disponent/in | Desktop, unterwegs Tablet | Viele Einsätze gleichzeitig, kurzfristige Änderungen | Überblick über Woche, Lücken sehen |
| Lohnbuchhaltung | Desktop | Monatsende unter Zeitdruck | Vollständigkeit, Nachvollziehbarkeit, keine Überraschungen |
| Geschäftsleitung | Desktop, Handy | Kurz reinschauen | Zahlen, die stimmen; offene Freigaben |
| Temporärmitarbeitende | Handy | Auf der Baustelle, Handschuhe, schlechtes Netz | Rapport in unter einer Minute, Lohnabrechnung finden |
| Kundenkontakt | Desktop, Handy | Nebenbei | Rapport freigeben, Profile ansehen |

## 7.2 Design-DNA

**Leitidee: «Rapportblock statt Cockpit».** Die Software soll sich anfühlen wie ein gut geführter Rapportblock und eine saubere Lohnbuchhaltung: ruhig, dicht, genau, vertrauenswürdig. Keine Show, keine Effekte. Zahlen und Namen stehen im Mittelpunkt.

| Element | Vorgabe |
|---|---|
| Typografie | Eine Sans-Familie für UI (gut lesbare Ziffern, `tabular-nums`, z. B. Inter oder IBM Plex Sans **[Entscheid in Phase 3]**), eine Mono-Familie für Nummern (AHV-Nr. maskiert, IBAN, Referenzen). Feste Skala: 12 / 13 / 14 / 16 / 20 / 24 px. Basis 14 px im Büro, 16 px im Portal |
| Farbe | Neutrale, leicht warme Grauskala als Basis; **ein** Akzent (gedecktes Blau oder Petrol) nur für primäre Aktion und Fokus; Statusfarben (Erfolg, Warnung, Fehler, Info) gedämpft und nie allein bedeutungstragend (immer mit Text/Icon). Alle Werte als OKLCH-Token, Hell- und Dunkelmodus |
| Form | Radius-Basis 4 px, konzentrisch (äusserer Radius = innerer + Abstand); Linien statt Schatten zur Trennung; Schatten nur für schwebende Ebenen (Menü, Dialog, Toast) |
| Dichte | Zwei Stufen: «kompakt» (Tabellen im Büro, Zeilenhöhe 32 px) und «komfortabel» (Formulare, Portal, Trefferflächen 44 px) |
| Bewegung | 120–180 ms, nur Opacity und Transform, keine dekorative Animation; `prefers-reduced-motion` wird respektiert |
| Ikonografie | Lucide, sparsam: Icons nur, wo sie schneller erkannt werden als Text; nie mehr als nötig |
| Beträge | Rechtsbündig, `tabular-nums`, `whitespace-nowrap`, Schweizer Format `CHF 1'234.50`; negative Beträge mit Minus, nicht nur rot |
| Sprache | Kurze, konkrete Beschriftungen in Schweizer Hochdeutsch («ss» statt «ß»); Fehlermeldungen sagen, was zu tun ist |

### Anti-Slop-Regeln (verbindlich, später als `lint:slop` automatisiert)

Keine dekorativen Verläufe, kein Lila. Kein Raster aus drei Feature-Karten. Kein Eyebrow-Text (kleiner Grossbuchstaben-Text über Titeln). Keine pulsierenden oder hüpfenden Icons. Kein Glow, kein Glassmorphism, kein `backdrop-blur`. Keine Emojis in der Oberfläche. Kein Icon-Spam. Keine Fake-Dashboards mit Fantasiezahlen. Keine Textwände (max. ~70 Zeichen pro Zeile). Keine Platzhalter-Namen (John Doe, Acme) – Testdaten mit glaubwürdigen Schweizer Namen, Orten und Beträgen mit Rappen, klar als Test markiert. Keine rohen Farbwerte oder Ad-hoc-Grössen im Code – nur Token.

**Hinweis zur bestehenden Demo:** Die aktuelle Demo-App (`StatsCard` mit Glas- und Verlaufseffekten) widerspricht diesen Regeln. Sie bleibt als Demo bestehen, wird aber nicht in die SaaS übernommen ([Annahme A-7](README.md#getroffene-annahmen)).

## 7.3 Navigationsstruktur (Büro-App)

```mermaid
flowchart LR
  subgraph Arbeit
    H[Übersicht<br/>meine Aufgaben, Freigaben, Fristen]
    K[Kandidaten]
    KU[Kunden]
    S[Stellen]
    V[Vermittlung<br/>Pipeline]
  end
  subgraph Verleih
    MA[Mitarbeitende]
    E[Einsätze]
    P[Planung<br/>Wochenansicht]
    R[Rapporte]
    SP[Spesen]
  end
  subgraph Finanzen
    L[Lohn]
    F[Rechnungen]
    D[Debitoren / Mahnungen]
  end
  subgraph Verwaltung
    DOK[Dokumente & Vorlagen]
    KOM[Kommunikation]
    BER[Berichte]
    DS[Datenschutz]
    EIN[Einstellungen]
  end
```

**Layout:** Linke Seitenleiste mit Gruppen (einklappbar), oben globale Suche (`/` oder `Ctrl+K`) über alle Objekte, Niederlassungsauswahl (wenn mehrere), Benachrichtigungen, Benutzermenü. Sichtbar sind nur Bereiche, für die der Benutzer Rechte hat und deren Modul freigeschaltet ist.

**Muster für Objekte:** Liste (filterbare Tabelle) → Detailseite mit Kopfbereich (Name, Status, Hauptaktionen) und Reitern → Seitenleiste rechts für Aktivitäten/Notizen/Aufgaben.

## 7.4 Seitenstruktur je Modul

| Modul | Seiten | Kernelemente |
|---|---|---|
| Übersicht | Startseite | Meine Aufgaben (fällig, überfällig), offene Freigaben (Rapporte, Spesen, Lohnlauf), ablaufende Bewilligungen und Einsätze, Kennzahlen nur mit echter Aussage (z. B. «Rapporte dieser Woche: 41 von 47 eingereicht») |
| Kandidaten | Liste, Detail (Profil, Erfahrung, Dokumente, Bewerbungen, Einwilligungen, Aktivitäten), CV-Import | Filter nach Skills, Ort, Verfügbarkeit, Bewilligung; CV-Import mit Gegenüberstellung «erkannt ↔ übernommen», fehlende Pflichtfelder markiert |
| Kunden | Liste, Detail (Standorte mit GAV-Unterstellung, Kontakte, Tarifvereinbarungen, Stellen, Einsätze, Rechnungen) | Standortbezogene GAV-Bestätigung |
| Stellen | Liste, Detail (Anforderungen, Kandidatenvorschläge, Bewerbungen) | Matching-Vorschläge mit Begründung, nie automatische Ablehnung |
| Vermittlung | Pipeline (Spalten je Status), Liste | Profil-Weitergabe mit Feldauswahl und Rechtsgrundlage, Vermittlungsvertrag und Honorar |
| Mitarbeitende | Liste, Detail (Stammdaten, Lohnprofil, Bank, Kinder, Versicherungen, Bewilligungen, Einsätze, Abwesenheiten, Dokumente, Abrechnungen) | Sensible Reiter nur mit Feldrecht |
| Einsätze | Liste, Detail (Konditionen mit Versionen, GAV-Prüfung, Verträge, Schichten, Rapporte) | GAV-Ampel mit Erklärung |
| Planung | Wochen-/Monatsansicht je Kunde oder Mitarbeitende/r | Lücken und Überschneidungen sichtbar, Ziehen-und-Ablegen optional |
| Rapporte | Eingang (zu prüfen), Liste, Detail | Abweichungen zu Planung hervorgehoben, Sammelfreigabe |
| Spesen | Eingang, Liste, Detail mit Beleg | Belegvorschau, Regelhinweis |
| Lohn | Perioden, Lohnlauf (Assistent: Eingaben prüfen → berechnen → Meldungen → Freigabe → Zahlung), Abrechnung, Regelwerk, Lohnarten, Jahresabschluss | Meldungen gruppiert nach Blocker/Warnung, jede Zeile mit «Wie berechnet?» |
| Rechnungen | Zu verrechnen (aus freigegebenen Rapporten), Entwürfe, Liste, Detail | QR-Rechnung-Vorschau, Sammelrechnung je Kunde/Periode |
| Debitoren | Offene Posten, Zahlungseingänge (camt-Import), Mahnungen | Automatischer Abgleich mit manueller Bestätigung |
| Dokumente | Ablage, Vorlagen (versioniert), Signaturen | Pflichtfelder je Vorlage |
| Kommunikation | Posteingang (verknüpft mit Objekten), Vorlagen | E-Mail-Verknüpfung über Integration |
| Berichte | Vordefinierte Berichte (Umsatz, Marge, Stunden, Pipeline, Fluktuation) | Export CSV/XLSX mit Rechteprüfung |
| Datenschutz | Einwilligungen, Auskunftsbegehren (mit Frist), Löschläufe (Vorschau), Verzeichnis, Weitergabeprotokoll | Fristen-Ampel |
| Einstellungen | Firma, Niederlassungen, Bewilligungen, Benutzer & Rollen, Nummernkreise, Versicherungen, Vorlagen, Integrationen, Abo | Einrichtungsassistent für neue Mandanten |

### Seitenaufbau im Detail

Für jedes Hauptmodul: was sichtbar sein muss, welche Aktionen es gibt, welche Tabellen und Filter, welche Dialoge und Formulare, und was verknüpft ist.

#### Dashboard (Übersicht)

| Aspekt | Inhalt |
|---|---|
| Sichtbar | Meine Aufgaben (heute, überfällig); offene Freigaben nach Typ mit Anzahl; Fristen (Bewilligungen laufen ab, Einsätze enden in 14 Tagen, Auskunftsbegehren fällig); Rapportstand der Woche; je Rolle andere Blöcke (Lohn: Periodenstatus; Fakturierung: zu verrechnende Rapporte; GL: Umsatz/Marge Monat) |
| Aktionen | Aufgabe erledigen/verschieben, direkt zur Freigabe springen, Schnellerfassung (Kandidat, Notiz, Aufgabe) |
| Tabellen/Filter | Kompakte Listen (max. 7 Einträge, «alle anzeigen»), Filter Niederlassung |
| Dialoge | Schnellerfassung Aufgabe/Notiz |
| Verknüpfungen | Jeder Eintrag öffnet das Objekt (Einsatz, Rapport, Person) |

#### Kandidatenverwaltung

| Aspekt | Inhalt |
|---|---|
| Sichtbar | Liste: Name, Ort, Beruf/Skills, Verfügbarkeit, Bewilligung (Art, nur mit Recht), Status, zuständige Person, letzte Aktivität. Detail-Kopf: Name, Kontakt, Status, Verfügbarkeit, Einwilligungsstatus, Löschdatum |
| Aktionen | Erfassen, CV importieren, Status ändern, zu Stelle vorschlagen, Kurzprofil erzeugen, an Kunde senden (mit Rechtsgrundlage), in Mitarbeitende/n umwandeln, Einwilligung erfassen, Löschung vormerken |
| Tabellen/Filter | Volltextsuche (Name, Skills, Text aus CV), Filter Ort/Umkreis, Skills, Sprache, Verfügbarkeit, Bewilligung, Status, Berater/in, Niederlassung; gespeicherte Filter |
| Dialoge/Formulare | Kandidat erfassen (nur nötige Felder, keine Felder für Gesundheit, Religion, Vorstrafen); CV-Import mit Gegenüberstellung; Profil teilen (Empfänger, Stelle, Felder, anonymisiert ja/nein, Ablaufdatum); Einwilligung (Zweck, Umfang, Dokument) |
| Verknüpfungen | Bewerbungen, Stellen, Profil-Weitergaben, Dokumente, Nachrichten, Aufgaben, später Mitarbeitende/r |

#### Kundenverwaltung

| Aspekt | Inhalt |
|---|---|
| Sichtbar | Liste: Firma, Ort, Branche, offene Stellen, aktive Einsätze, offener Saldo, Betreuer/in. Detail: Stammdaten, UID, Standorte mit GAV-Unterstellung, Kontakte, Tarifvereinbarungen, Zahlungsbedingungen |
| Aktionen | Erfassen, Standort hinzufügen, GAV-Unterstellung bestätigen, Kontakt hinzufügen, Tarifvereinbarung erfassen, Stelle erfassen, Verleihrahmenvertrag erstellen, Portalzugang einladen |
| Tabellen/Filter | Suche Name/UID/Ort, Filter Branche, Status (Interessent/aktiv/inaktiv), Betreuer/in, Niederlassung, mit offenen Posten |
| Dialoge/Formulare | Kunde erfassen, Standort mit GAV-Entscheid (Vorschläge + Begründung), Kontakt, Tarifvereinbarung mit Gültigkeit |
| Verknüpfungen | Stellen, Einsätze, Rechnungen, offene Posten, Kontakte, Aktivitäten, Verträge |

#### Stellenverwaltung

| Aspekt | Inhalt |
|---|---|
| Sichtbar | Liste: Titel, Kunde, Ort, Art (temporär/fest), Pensum, Start, Status, Anzahl Kandidaten je Phase. Detail: Anforderungen (Skills mit Gewichtung), Konditionen, GAV-Hinweis, Pipeline |
| Aktionen | Erfassen, Matching starten, Kandidat vorschlagen, Inserat erzeugen (KI-Entwurf zur Bearbeitung), veröffentlichen (später Integration), schliessen |
| Tabellen/Filter | Filter Kunde, Art, Status, Berater/in, Ort, Startdatum |
| Dialoge/Formulare | Stelle erfassen; Matching-Ergebnis mit Begründung je Kandidat; Inserat-Editor |
| Verknüpfungen | Kunde, Standort, Bewerbungen, Vermittlung/Einsatz |

#### Vermittlungsprozesse

| Aspekt | Inhalt |
|---|---|
| Sichtbar | Pipeline-Spalten (vorgeschlagen, Profil gesendet, Interview, Angebot, platziert, abgesagt) mit Karten Kandidat × Stelle; Liste mit denselben Daten |
| Aktionen | Status wechseln (mit Pflichtangaben je Übergang), Interview planen, Profil senden, Absage mit Grund (immer durch Menschen), Platzierung abschliessen → Einsatz (temporär) oder Honorar (fest) |
| Tabellen/Filter | Filter Stelle, Kunde, Berater/in, Art, Zeitraum |
| Dialoge/Formulare | Interview (Termin, Teilnehmende), Platzierung (Startdatum, Lohn, Honorar nach Vereinbarung), Absage |
| Verknüpfungen | Kandidat, Stelle, Kunde, Vermittlungsvertrag, Rechnung (Honorar), Einsatz |

#### Einsatzplanung

| Aspekt | Inhalt |
|---|---|
| Sichtbar | Liste der Einsätze (Mitarbeitende/r, Kunde, Standort, Funktion, Zeitraum, GAV-Status, Rapportstand); Planungsansicht Woche/Monat mit Schichten, Lücken, Überschneidungen, Abwesenheiten |
| Aktionen | Einsatz anlegen (aus Vermittlung oder direkt), Konditionen versionieren, Verlängern, Beenden, Schicht planen, Einsatzvertrag erzeugen |
| Tabellen/Filter | Filter Kunde, Standort, Mitarbeitende/r, Status, endet in X Tagen, GAV-Status |
| Dialoge/Formulare | Einsatz-Assistent (Person → Kunde/Standort → GAV/Kategorie → Lohn/Tarif mit Mindestlohnprüfung und Marge → Zeitraum → Vertrag), Verlängerung, Beendigung (Grund, letzter Tag, Kündigungsfrist-Hinweis) |
| Verknüpfungen | Verträge, Rapporte, Spesen, Lohnzeilen, Rechnungspositionen |

#### Zeiterfassung (Rapporte)

| Aspekt | Inhalt |
|---|---|
| Sichtbar | Eingang mit Status (offen, eingereicht, vom Kunden freigegeben, geprüft, abgerechnet); je Rapport Tage mit Beginn/Ende/Pause/Zeitart, Summen, Abweichungen zur Planung und zu Arbeitszeitgrenzen |
| Aktionen | Im Auftrag erfassen (Papierrapport), prüfen, freigeben, zurückweisen mit Grund, korrigieren (Korrektureintrag), Sammelfreigabe |
| Tabellen/Filter | Filter Woche, Kunde, Status, mit Abweichung, nicht eingereicht |
| Dialoge/Formulare | Rapport-Erfassung im Wochenraster, Korrektur mit Begründung, Scan-Upload Papierrapport |
| Verknüpfungen | Einsatz, Lohnlauf, Rechnungsposition |

#### Lohnabrechnung

| Aspekt | Inhalt |
|---|---|
| Sichtbar | Periodenübersicht (Status, Anzahl, Summen), Lohnlauf-Assistent mit Meldungen, Abrechnung mit Zeilen und Herleitung, Vergleich zum Vormonat |
| Aktionen | Lohnlauf starten, Eingaben erfassen, berechnen, Meldungen bearbeiten, prüfen, freigeben (Vier Augen), Zahlungsdatei erzeugen, Abrechnungen ins Portal stellen, Korrekturabrechnung, Jahresabschluss |
| Tabellen/Filter | Filter Status, Meldungsart, Kanton (QST), Niederlassung |
| Dialoge/Formulare | Manuelle Eingabe (Lohnart, Menge, Satz, Begründung), Warnung quittieren (Kommentar Pflicht), Freigabe mit Zusammenfassung |
| Verknüpfungen | Rapporte, Spesen, Regelversionen, Zahlungen, Buchhaltungsexport, Lohnausweis |

#### GAV-Verwaltung (Regelwerk)

| Aspekt | Inhalt |
|---|---|
| Sichtbar | GAV-Liste mit gültiger Version, AVE-Zeitraum, Ablaufwarnung; Version mit Kategorien, Mindestlohntabellen, Zuschlägen, Beiträgen, Spesen, Quelle; Status (Entwurf, in Prüfung, freigegeben) |
| Aktionen | Neue Version entwerfen (Kopie der letzten), Werte erfassen, Quelle anhängen, zur Prüfung senden, freigeben/zurückweisen, Testrechnung |
| Tabellen/Filter | Filter Branche, Status, gültig am Datum |
| Dialoge/Formulare | Tabelleneditor für Mindestlöhne (Kategorie × Region × Erfahrung), Quellen-Dialog (Dokument, Fundstelle), Prüfdialog mit Gegenüberstellung alt/neu |
| Verknüpfungen | Standorte mit Unterstellung, Einsätze, Lohnzeilen |

#### Spesen

| Aspekt | Inhalt |
|---|---|
| Sichtbar | Eingang (eingereicht, geprüft, freigegeben, abgerechnet), Beleg-Vorschau, Spesenart, Regel (Pauschale/effektiv), Verrechenbarkeit an Kunde |
| Aktionen | Prüfen, freigeben, zurückweisen, Betrag korrigieren mit Begründung |
| Tabellen/Filter | Filter Person, Einsatz, Art, Status, Zeitraum |
| Dialoge/Formulare | Spese erfassen (im Auftrag), Freigabe |
| Verknüpfungen | Einsatz, Lohnzeile, Rechnungsposition |

#### Dokumente

| Aspekt | Inhalt |
|---|---|
| Sichtbar | Ablage je Objekt, Vorlagenliste mit Version und Sprache, Signaturstatus |
| Aktionen | Hochladen (Virenprüfung), aus Vorlage erzeugen, zur Signatur senden, archivieren, Aufbewahrungsfrist sehen |
| Tabellen/Filter | Filter Typ, Objekt, Status, Datum |
| Dialoge/Formulare | Dokument erzeugen (Vorschau, fehlende Pflichtfelder markiert), Signatur (Unterzeichnende, Niveau) |
| Verknüpfungen | Person, Kunde, Einsatz, Vertrag |

#### Kommunikation

| Aspekt | Inhalt |
|---|---|
| Sichtbar | Nachrichten verknüpft mit Objekt, Verlauf je Person/Kunde, Vorlagen |
| Aktionen | E-Mail senden (Vorlage), Nachricht mit Objekt verknüpfen, Aufgabe aus Nachricht erstellen |
| Tabellen/Filter | Filter Kanal, Objekt, ungelesen, zugewiesen |
| Dialoge/Formulare | Nachricht verfassen mit Vorlage und Platzhaltern |
| Verknüpfungen | Kandidaten, Kunden, Mitarbeitende, Einsätze |

#### Einstellungen

| Aspekt | Inhalt |
|---|---|
| Sichtbar | Gruppen: Firma, Niederlassungen, AVG-Bewilligungen, Benutzer & Rollen, Nummernkreise, Versicherungen & Verträge, Lohnarten, Spesenreglement, Vorlagen, Löschfristen, Integrationen, Abo |
| Aktionen | Bearbeiten (mit Audit), Benutzer einladen, Rolle zusammenstellen, Support-Zugriff freigeben, Datenexport |
| Dialoge/Formulare | Einrichtungsassistent; Rollen-Editor (Rechte nach Modul gruppiert) |
| Verknüpfungen | Wirkt auf alle Module |

## 7.5 Wireframes (Skizzen)

**Liste (z. B. Kandidaten)**

```
┌────────────┬──────────────────────────────────────────────────────────────┐
│ Übersicht  │ Kandidaten                                   [+ Kandidat]    │
│ Kandidaten │ [Suche…            ] [Ort ▾] [Skills ▾] [Verfügbar ▾] [⋯]    │
│ Kunden     ├──────────────────────────────────────────────────────────────┤
│ Stellen    │ Name              Ort         Beruf          Verfügbar  Status│
│ Vermittlung│ Brunner, Lea      Winterthur  Elektroinst.   sofort     aktiv │
│ ─ Verleih  │ Gashi, Arben      Wil SG      Maurer         03.02.     aktiv │
│ …          │ …                                                            │
│            │ 1–50 von 1'284                              [‹] [›]          │
└────────────┴──────────────────────────────────────────────────────────────┘
```

**Lohnlauf (Assistent)**

```
┌───────────────────────────────────────────────────────────────────────────┐
│ Lohnlauf Januar 2027        ① Eingaben  ② Berechnen  ③ Prüfen  ④ Freigabe │
├───────────────────────────────────────────────────────────────────────────┤
│ 3 Blocker · 5 Warnungen · 212 Abrechnungen                                 │
│ ■ Blocker  QST-Tarif fehlt (Kanton SG, Code C1) – 2 Personen   [Anzeigen] │
│ ■ Blocker  Lohn unter GAV-Minimum – Einsatz E-2027-0113          [Öffnen] │
│ ▲ Warnung  BVG-Eintritt prüfen (Einsatzdauer) – 4 Personen     [Anzeigen] │
├───────────────────────────────────────────────────────────────────────────┤
│ Person            Brutto        Abzüge       Netto      Status            │
│ Keller, Jonas   CHF 5'812.40  CHF 812.15  CHF 5'000.25  geprüft           │
└───────────────────────────────────────────────────────────────────────────┘
```

**Portal Mitarbeitende – Rapport (Handy)**

```
┌──────────────────────────┐
│ Woche 5 · Baustelle Muster│
│ Mo 27.01.  07:00–16:30   │
│            Pause 0:45  ✎ │
│ Di 28.01.  07:00–16:00   │
│ Mi 29.01.  [ + Tag ]     │
│ ─────────────────────────│
│ Total       16:45 h      │
│ [  Rapport einreichen  ] │
└──────────────────────────┘
```

(Namen und Werte sind fiktiv und dienen nur der Darstellung.)

## 7.6 Portale (mobil zuerst)

| Portal | Seiten |
|---|---|
| Mitarbeitende | Start (nächster Einsatz, offener Rapport), Rapporte (Woche erfassen, einreichen, Status), Spesen (Foto des Belegs, Betrag, Art), Dokumente (Verträge, Lohnabrechnungen, Lohnausweis), Abwesenheit melden (ohne Diagnose), Profil (Adresse, Bank – Änderung mit Bestätigung), Datenschutz (eigene Einwilligungen, Auskunft anfordern) |
| Kundenkontakt | Start (offene Freigaben), Rapporte freigeben/zurückweisen mit Kommentar, Einsätze an eigenen Standorten, Stellen und geteilte Kurzprofile (mit Ablaufdatum), Rechnungen |

Portale funktionieren als installierbare Web-App (PWA). Rapporterfassung speichert Entwürfe lokal und sendet bei Verbindung (**keine** Personendaten anderer Personen im lokalen Speicher).

## 7.7 Zustände und Rückmeldungen

Jede Ansicht definiert: **Laden** (Skelett in finaler Grösse, kein Springen), **Leer** (erklärt, was hierhin gehört, und bietet die nächste Aktion), **Keine Treffer** (Filter zurücksetzen), **Fehler** (verständlich, mit Wiederholen und Fehler-ID für den Support), **Keine Berechtigung** (sagt, wer Zugriff geben kann), **Gesperrt/abgeschlossen** (z. B. abgeschlossene Lohnperiode, sichtbar schreibgeschützt).

Speichern: optimistisch nur bei unkritischen Aktionen; bei Lohn, Rechnung, Vertrag immer mit Bestätigung durch den Server. Gleichzeitige Bearbeitung: Hinweis bei Versionskonflikt mit Anzeige der Änderungen.

## 7.8 Barrierefreiheit und Formate

- **WCAG 2.2 AA:** Kontrast ≥ 4.5:1 für Text (automatisch geprüft), vollständige Tastaturbedienung, sichtbarer Fokus, Skip-Link, Beschriftungen für alle Felder, Fehlermeldungen mit Feld verknüpft, Trefferflächen ≥ 24 px (Büro ≥ 32 px, Touch 44 px).
- **Formate de-CH:** Datum `TT.MM.JJJJ`, Zeit 24 h, Tausendertrennzeichen `'`, Dezimalpunkt, Währung `CHF`, Telefonnummern international formatiert, AHV-Nummer `756.XXXX.XXXX.XX` (maskiert nach Recht), IBAN in Vierergruppen.
- **Mehrsprachigkeit:** Texte von Anfang an über Übersetzungsschlüssel ([Annahme A-6](README.md#getroffene-annahmen)); Dokumentvorlagen je Sprache.
