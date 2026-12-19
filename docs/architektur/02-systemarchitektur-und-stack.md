# 2. Systemarchitektur und Technologie

## 2.1 Architekturstil: modularer Monolith

Eine API-Anwendung und ein Worker, beide aus derselben Codebasis, aufgeteilt in **Fachmodule mit festen Grenzen**. Ein Modul greift nie direkt auf die Tabellen eines anderen zu, sondern nur über dessen öffentliche Funktionen oder über Ereignisse.

**Warum kein Microservice-System:** Ein kleines Team kann viele Dienste nicht sicher betreiben. Transaktionen über Rapport, Lohn und Rechnung wären verteilt und fehleranfällig. Ein modularer Monolith lässt sich später entlang der Modulgrenzen aufteilen, falls nötig (z. B. Lohn-Engine als eigener Dienst). Details: [ADR-0001](adr/0001-modularer-monolith.md).

```mermaid
flowchart TB
  subgraph Clients
    WEB["Web-App Büro<br/>React SPA"]
    PORT["Portale<br/>PWA, mobil"]
    ADM["Plattform-Admin"]
  end
  subgraph API["API-Anwendung (Node.js)"]
    direction TB
    GW["HTTP-Schicht: BFF-Sitzung, Validierung,<br/>Rechteprüfung, Mandantenkontext"]
    subgraph Module
      direction LR
      MIAM[Zugriff] --- MCRM[Kandidaten / Kunden / Stellen]
      MCRM --- MVER[Vermittlung]
      MVER --- MEIN[Einsätze / Verträge]
      MEIN --- MZEIT[Zeit / Spesen]
      MZEIT --- MREG[Regelwerk]
      MREG --- MLOHN[Lohn]
      MLOHN --- MFAK[Fakturierung]
      MFAK --- MDOK[Dokumente]
      MDOK --- MDS[Datenschutz]
    end
    GW --> Module
  end
  subgraph Worker["Worker (Node.js)"]
    JOBS["Job-Verarbeitung: Outbox-Ereignisse,<br/>PDF, Virenscan, Importe, KI, E-Mail,<br/>Fristen, Löschläufe"]
  end
  PG[("PostgreSQL")]
  S3[("Objektspeicher")]
  IDP["Identity Provider (OIDC)"]
  WEB & PORT & ADM --> GW
  GW --> IDP
  Module --> PG
  Module --> S3
  PG -- "Outbox + Job-Queue" --> JOBS
  JOBS --> PG
  JOBS --> S3
```

## 2.2 Technologie-Stack

Bewertet nach Sicherheit, Wartbarkeit, Skalierbarkeit, Kosten und Erweiterbarkeit, nicht nach Beliebtheit.

| Schicht | Empfehlung | Begründung | Geprüfte Alternativen |
|---|---|---|---|
| Sprache | **TypeScript** (strict) in Frontend, Backend und Engine | Eine Sprache für ein kleines Team; geteilte Typen und Validierungsschemas; bestehender Code ist TypeScript | Kotlin/Java (stark, aber zwei Sprachen), Python (schwächere Typsicherheit für Geldlogik) |
| Frontend | **React 19, Vite, React Router 7**, TanStack Query für Serverdaten | Bewährt, im Demo bereits eingesetzt; kein SEO nötig, daher SPA statt Server-Rendering | Next.js (Server-Komponenten bringen hier Komplexität ohne Nutzen) |
| UI-Bausteine | **Tailwind CSS 4** mit eigenen Tokens, Radix-Primitives nach shadcn-Muster | Barrierefreie Grundbausteine, volle Kontrolle über das Design (siehe Kapitel 7) | Fertige Admin-Themes (generisch, schwer anpassbar) |
| Formulare | React Hook Form + **Zod** | Zod-Schemas werden mit dem Backend geteilt: eine Validierung, zwei Orte | – |
| Backend | **Node.js 22 LTS + Fastify 5** | Schnell, schlank, gutes Plugin-System für Sitzung, Mandantenkontext und Rechte; Modulgrenzen per Lint-Regeln erzwungen | NestJS (mehr Struktur, mehr Ballast), Express (veraltet in Typisierung und Leistung) |
| API | **REST/JSON mit OpenAPI 3.1**, aus den Zod-Schemas erzeugt; typisierter Client | Standard für spätere Kunden-Schnittstellen und Integrationen | GraphQL (schwerer abzusichern und zu cachen), tRPC (nur für TypeScript-Clients) |
| Datenbank | **PostgreSQL 17**, verwaltet, mit Point-in-Time-Recovery | Row-Level Security, Zeitraumtypen mit Überlappungsverbot, JSONB für Regelparameter, exakte `numeric`-Typen | MySQL (keine RLS, keine Exclusion Constraints), Dokumentdatenbanken (keine relationalen Garantien) |
| Datenzugriff | **Drizzle ORM** + versionierte SQL-Migrationen | SQL-nah, typisiert, `SET LOCAL` für RLS pro Transaktion einfach | Prisma (RLS umständlich), reines SQL (mehr Handarbeit) |
| Hintergrundjobs | **pg-boss** (Warteschlange in PostgreSQL) + transaktionale Outbox | Kein zusätzlicher Dienst (Redis/Broker); Jobs und Daten in derselben Transaktion | Redis/BullMQ, RabbitMQ (mehr Betrieb) |
| Dateien | **S3-kompatibler Objektspeicher** in der Schweiz, privat, verschlüsselt | Standard-Schnittstelle, anbieterunabhängig | Dateien in der Datenbank (Backups werden riesig) |
| Virenscan | **ClamAV** im Worker | Open Source, lokal, keine Weitergabe von Dokumenten | Externe Scan-Dienste (Datenabfluss) |
| PDF/Dokumente | HTML-Vorlagen → PDF über **Gotenberg** (Chromium/LibreOffice als Container) | Gleiche Vorlage für Vorschau und PDF; DOCX-Konvertierung möglich | PDF-Bibliotheken mit Koordinaten-Layout (aufwendig zu pflegen) |
| Identität | **OIDC-Identity-Provider**, Empfehlung **ZITADEL** (Open Source, aus der Schweiz, Organisationen/Mandanten, MFA, Passkeys), selbst betrieben im gleichen Rechenzentrum | Login-Sicherheit ist Spezialgebiet; eigener Code für Passwörter wäre ein Risiko. Rollen und Rechte bleiben in unserer Datenbank. **[Entscheid E-2]** | Keycloak (bewährt, schwerer zu betreiben), Auth0/Clerk (US-Anbieter) |
| E-Mail | Versanddienst mit Verarbeitung in CH/EU und Auftragsbearbeitungsvertrag | Zustellbarkeit, Bounce-Handling | Eigener Mailserver (Zustellbarkeit schwierig) |
| KI | **Anthropic Claude API** über ein KI-Gateway-Modul im Backend; Standardmodell Claude Opus 5.5, pro Aufgabe konfigurierbar | Strukturierte Ausgaben, bereits im Demo integriert. Nur mit Auftragsbearbeitungsvertrag, Datenminimierung und Zustimmung des Mandanten. **[Entscheid E-7]**, **[Rechtlich prüfen R-6]** (Auslandbekanntgabe) | Andere Anbieter austauschbar hinter dem Gateway |
| Monitoring | **OpenTelemetry**, strukturierte Logs ohne Personendaten, Fehlertracking (selbst betrieben oder CH/EU-Region) | Herstellerneutral | – |
| Infrastruktur | Container (Docker), Infrastruktur als Code (OpenTofu), CI mit GitHub Actions | Reproduzierbare Umgebungen dev / staging / prod | – |

### Hosting in der Schweiz **[Entscheid E-1]**

Anforderungen: verwaltetes PostgreSQL mit Point-in-Time-Recovery, S3-kompatibler Objektspeicher, Container-Betrieb, Schlüsselverwaltung, Auftragsbearbeitungsvertrag, Rechenzentrum in der Schweiz, zweiter Standort für Backups.

| Kandidat | Vorteil | Zu beachten |
|---|---|---|
| Schweizer Anbieter (z. B. Exoscale, Infomaniak) | Schweizer Firma, Daten und Vertrag in der Schweiz – starkes Verkaufsargument | Dienstumfang je Anbieter prüfen (verwaltete DB, Container, KMS) |
| Hyperscaler mit Schweizer Region (Google Cloud Zürich, AWS Zürich, Azure Switzerland North) | Grosses Dienstangebot, wenig Betriebsaufwand | US-Muttergesellschaft (CLOUD Act) als Verkaufs- und Rechtsthema **[Rechtlich prüfen R-7]**; Verfügbarkeit der Dienste in der Schweizer Region einzeln prüfen |

**Empfehlung:** In Phase 1 je einen halben Tag Prototyp mit zwei Kandidaten (je ein Schweizer Anbieter und ein Hyperscaler), dann entscheiden. Die Architektur ist anbieterneutral (Container, PostgreSQL, S3-Schnittstelle), ein späterer Wechsel bleibt möglich. Das heutige Demo auf Vercel bleibt davon unberührt. Details: [ADR-0006](adr/0006-hosting-schweiz.md).

## 2.3 Code-Struktur (Monorepo)

```
apps/
  web/        Büro-Anwendung (React SPA)
  portal/     Mitarbeiter- und Kundenportal (PWA)
  admin/      Plattform-Administration
  api/        Fastify-Anwendung (HTTP, Module)
  worker/     Hintergrundjobs
packages/
  db/         Drizzle-Schema, Migrationen, RLS-Policies, Seed (nur Testdaten)
  domain/     Reine Fachlogik ohne I/O: Lohn-Engine, Fakturierung, QR-Rechnung, Matching
  contracts/  Zod-Schemas und OpenAPI-Definitionen (geteilt von API und Clients)
  ui/         Designsystem (Tokens, Komponenten)
  config/     Lint-, TypeScript- und Test-Konfiguration
legacy/demo/  Bisheriges PersoCRM (bleibt lauffähig, bis die SaaS es ersetzt)
```

`packages/domain` hat **keine Abhängigkeit** auf Datenbank, HTTP oder Zeit (`today` wird übergeben). Dadurch ist die Lohn-Engine vollständig mit Unit-Tests prüfbar und deterministisch.

## 2.4 API-Struktur

| Regel | Umsetzung |
|---|---|
| Pfade | `/api/v1/{modul}/{ressource}`; z. B. `/api/v1/assignments/{id}/extensions` |
| Mandant | Kommt **nur** aus der Sitzung (geprüfte Mitgliedschaft), nie aus URL oder Body |
| Validierung | Jede Ein- und Ausgabe über Zod-Schemas; unbekannte Felder werden abgelehnt |
| Rechte | Jede Route deklariert benötigte Rechte; Prüfung in der HTTP-Schicht vor dem Handler |
| Listen | Cursor-Paginierung, Filter und Sortierung über definierte Parameter, Maximalgrösse |
| Gleichzeitige Änderungen | Optimistisches Sperren über Versionsnummer (`If-Match`), Konflikt = 409 |
| Doppelte Ausführung | Idempotenzschlüssel bei Aktionen mit Geldwirkung (Rechnung erstellen, Lohnlauf freigeben, Zahlungsdatei) |
| Fehler | Einheitliches Format nach RFC 9457 (Problem Details), deutsche Meldungen, Fehlercode |
| Protokoll | Jede schreibende Anfrage erzeugt in derselben Transaktion einen Audit-Eintrag |
| Versionierung | Neue Pflichtfelder nur in neuer API-Version; Portale und Integrationen nutzen dieselbe API |

### Ablauf einer Anfrage

```mermaid
sequenceDiagram
  participant C as Client
  participant H as HTTP-Schicht
  participant DB as PostgreSQL
  C->>H: Anfrage mit Sitzungs-Cookie
  H->>H: Sitzung prüfen (Ablauf, Gerät)
  H->>DB: Mitgliedschaft und Rechte laden (gecacht)
  H->>H: Recht für Route prüfen, Eingabe validieren
  H->>DB: BEGIN, dann SET LOCAL app.tenant_id und app.user_id
  H->>DB: Fachlogik (RLS filtert jede Abfrage)
  H->>DB: Audit-Eintrag, Outbox-Ereignis
  H->>DB: COMMIT
  H-->>C: Antwort (gefilterte Felder je Recht)
```

## 2.5 Automatisierungen und Ereignisse

Fachliche Ereignisse werden in derselben Transaktion wie die Änderung in eine **Outbox-Tabelle** geschrieben. Der Worker verarbeitet sie mindestens einmal; Handler sind idempotent. So geht kein Ereignis verloren und keines wird ohne die Änderung verschickt ([ADR-0007](adr/0007-outbox-und-pg-boss.md)).

| Ereignis | Folgeaktionen |
|---|---|
| `timesheet.approved` | Lohn-Eingaben vormerken; Verrechnungspositionen erzeugen; Benachrichtigung |
| `assignment.ending_soon` (geplanter Job) | Aufgabe für Disponent/in; Hinweis an Kunde (optional) |
| `work_permit.expiring` | Aufgabe und Warnung am Einsatz |
| `document.uploaded` | Virenscan → erst danach freigegeben; bei CV optional KI-Auswertung (mit Zustimmung) |
| `consent.withdrawn` | Weitere Bearbeitung sperren; Löschprüfung einplanen |
| `data_subject_request.created` | Frist (30 Tage) als Aufgabe; Datenauszug vorbereiten |
| `payroll_run.approved` | Lohnabrechnungen erzeugen (PDF), Zahlungsdatei vorbereiten, Portalfreigabe |
| `invoice.overdue` | Mahnvorschlag |
| `retention.due` (nächtlich) | Löschlauf nach Löschkonzept mit Protokoll |

Mandanten können Regeln für Erinnerungen konfigurieren (z. B. Tage vor Einsatzende). Frei programmierbare Automatisierungen sind bewusst **nicht** vorgesehen; Anbindung externer Werkzeuge (z. B. n8n) später über ausgehende Webhooks.

## 2.6 Benachrichtigungen

Ein zentrales Modul nimmt Benachrichtigungen entgegen und stellt sie je nach Einstellung der Person zu: in der App (Glocke), per E-Mail, später Push im Portal oder WhatsApp. Inhalte mit sensiblen Daten werden **nicht** per E-Mail verschickt, nur ein Link in die App.

## 2.7 Protokollierung und Monitoring

Drei getrennte Arten, mit unterschiedlicher Aufbewahrung:

| Art | Inhalt | Personendaten | Speicher |
|---|---|---|---|
| Technische Logs | Anfragen, Fehler, Laufzeiten, Korrelations-ID | Nein (Filter entfernt Namen, E-Mails, AHV-Nr.) | Log-System, kurze Aufbewahrung |
| Audit-Protokoll | Wer hat wann was geändert, angesehen (sensible Daten), freigegeben, exportiert | Ja, minimal (IDs, maskierte Werte) | Datenbank, nur anfügbar, lange Aufbewahrung |
| Fachliche Metriken | Lohnläufe, Rechnungen, Jobs, Warteschlangenlänge | Nein | Monitoring |

Alarme: Fehlerrate, fehlgeschlagene Jobs, Backup-Fehler, ungewöhnlich viele Exporte oder Zugriffe auf sensible Felder (möglicher Datenabfluss).

## 2.8 Backups und Wiederherstellung

| Massnahme | Vorschlag |
|---|---|
| Datenbank | Point-in-Time-Recovery (mindestens 14 Tage), tägliche verschlüsselte Sicherung an einen zweiten Schweizer Standort |
| Objektspeicher | Versionierung und Replikation an zweiten Standort |
| Schlüssel | Schlüsselverwaltung mit eigener Sicherung; ohne Schlüssel sind Backups wertlos |
| Ziele | RPO höchstens 15 Minuten, RTO höchstens 4 Stunden (Vorschlag, mit Abo-Stufen abstimmen) |
| Tests | Monatliche Wiederherstellung in eine Testumgebung mit Prüfskript; Ergebnis protokolliert |
| Einzelmandant | Wiederherstellung eines einzelnen Mandanten aus Backup als dokumentiertes Verfahren (wegen geteilter Datenbank) |

Gelöschte Daten bleiben bis zum Ablauf der Backup-Rotation in den Sicherungen. Das wird im Löschkonzept offen dokumentiert (Kapitel 9).

## 2.9 Architekturentscheide

| ADR | Entscheid |
|---|---|
| [0001](adr/0001-modularer-monolith.md) | Modularer Monolith statt Microservices |
| [0002](adr/0002-typescript-stack.md) | TypeScript durchgehend |
| [0003](adr/0003-postgresql-rls-mandanten.md) | Eine Datenbank, Mandantenspalte, Row-Level Security |
| [0004](adr/0004-externer-identity-provider.md) | Externer OIDC-Identity-Provider, Rechte in eigener Datenbank |
| [0005](adr/0005-regelwerk-als-daten.md) | Regelwerk als versionierte Daten, getrennt von der Engine |
| [0006](adr/0006-hosting-schweiz.md) | Hosting in der Schweiz, anbieterneutral |
| [0007](adr/0007-outbox-und-pg-boss.md) | Transaktionale Outbox und Job-Queue in PostgreSQL |
| [0008](adr/0008-geldbetraege-dezimal.md) | Geldbeträge dezimal, Rundung als Regel |
| [0009](adr/0009-rest-openapi.md) | REST mit OpenAPI aus Zod-Schemas |
| [0010](adr/0010-bff-sitzung.md) | BFF-Sitzung mit httpOnly-Cookie statt Tokens im Browser |
