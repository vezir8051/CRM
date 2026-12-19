# 10. Integrationskonzept

> **Regel:** Für keine Integration werden hier Schnittstellendetails, Preise oder Konditionen behauptet, die nicht vor der Umsetzung beim Anbieter verifiziert werden. Jede Integration hat den Status **«zu verifizieren»**, bis eine Prüfung (aktuelle Dokumentation, Vertrag, Datenstandort, Auftragsbearbeitungsvertrag) dokumentiert ist. Lizenzkosten werden in der Prüfung erfasst, nicht geschätzt.

## 10.1 Architektur für Integrationen

```mermaid
flowchart LR
  subgraph Kern
    D[Domänenmodule] --> O[Outbox-Ereignisse]
  end
  O --> W[Worker: Integrations-Adapter]
  W --> A1[E-Mail-Versand]
  W --> A2[M365 / Google]
  W --> A3[Signatur]
  W --> A4[Buchhaltung]
  W --> A5[Bank-Dateien]
  W --> A6[KI-Gateway]
  W --> A7[Webhooks an Kunden]
  IN[Eingehende Webhooks<br/>Signatur geprüft] --> Q[Warteschlange] --> D
```

| Grundsatz | Umsetzung |
|---|---|
| Adapter-Muster | Jede Integration hinter einer internen Schnittstelle (z. B. `SignatureProvider`), austauschbar ohne Änderung der Fachlogik |
| Asynchron | Ausgehende Aufrufe über Outbox und Jobs, mit Wiederholung, Backoff und Dead-Letter-Warteschlange |
| Zugangsdaten je Mandant | OAuth-Tokens und API-Schlüssel verschlüsselt in `integration_connections`, nie im Code |
| Minimale Rechte | Nur die nötigen OAuth-Scopes; der Mandant sieht, welche Rechte verbunden sind |
| Datenschutz | Jede Integration ist ein Unterauftragsbearbeiter oder ein vom Mandanten beauftragter Dritter: Eintrag in `subprocessors` bzw. Hinweis an Mandanten; Datenstandort dokumentiert |
| Protokoll | Jeder Aufruf mit Mandant, Zweck, Ergebnis (ohne Inhalte sensibler Daten) |
| Abschaltbar | Jede Integration einzeln je Mandant aktivierbar/trennbar; Trennen widerruft Tokens |

## 10.2 Prioritätenliste

Priorität: **P1** = nötig für Go-live mit eigener Firma, **P2** = kurz nach Go-live, **P3** = für SaaS-Verkauf wichtig, **P4** = optional/später.

| Prio | Integration | Zweck | Voraussetzungen | Datenschutz | Phase |
|---|---|---|---|---|---|
| P1 | E-Mail-Versand (SMTP/API eines Versanddienstes) | Einladungen, Benachrichtigungen, Dokumentversand | Anbieter mit Standort CH/EU, SPF/DKIM/DMARC je Absenderdomain | Unterauftragsbearbeiter; Inhalte minimal (Link statt Anhang bei sensiblen Dokumenten) | 2 |
| P1 | Swiss QR-Rechnung | Kundenrechnungen mit QR-Teil | Aktuelle Implementierungsrichtlinien (SIX) prüfen, QR-IBAN/Referenz der Bank | Keine externe Übertragung (lokal erzeugt) | 9 |
| P1 | ISO 20022 camt.053/054 Import | Zahlungseingänge abgleichen | Swiss Payment Standards (SIX), Datei-Download aus E-Banking | Lokal verarbeitet | 9 |
| P1 | ISO 20022 pain.001 Export | Lohnzahlungen | Swiss Payment Standards, Upload ins E-Banking durch Mandant | Lokal erzeugt; Datei enthält IBAN und Beträge – Download nur mit Recht, Audit | 10 |
| P1 | Quellensteuertarife (Import) | Tarifdateien der ESTV/Kantone | Format und Bezugsweg verifizieren (R-11) | Öffentliche Daten | 8 |
| P2 | Microsoft 365 (Microsoft Graph) | E-Mails zu Objekten verknüpfen, Kalender für Interviews | App-Registrierung im Entra ID des Mandanten, Admin-Zustimmung, minimale Scopes | Mandant ist Verantwortlicher seiner M365-Daten; Plattform liest nur verknüpfte Nachrichten | 11 |
| P2 | Digitale Signatur (Schweizer Anbieter, z. B. Skribble oder Swisscom Trust Services – zu verifizieren) | Verträge elektronisch unterschreiben; QES gleichgestellt mit Handschrift (OR Art. 14 Abs. 2bis) | API-Zugang, Vertrag, Signaturniveau je Vertragstyp (E-4) | Datenstandort CH/EU prüfen; Dokumente verlassen die Plattform | 6 |
| P2 | Buchhaltungsexport (Datei) | Lohn- und Debitorenbuchungen | Kontenplan-Zuordnung je Mandant; Formate für verbreitete Systeme (z. B. CSV, Abacus, bexio – zu verifizieren) | Datei-Export, keine Verbindung nötig | 9/10 |
| P2 | SMS-Versand (Schweizer Anbieter – zu verifizieren) | Erinnerung Rapport, Einsatzinfo | Anbieter, Absenderkennung | Telefonnummer + Kurztext; keine sensiblen Inhalte | 11 |
| P2 | KI-Dienst (Anthropic Claude API über AI-Gateway) | CV-Extraktion, Inseratentwurf, Zusammenfassungen | API-Vertrag mit Auftragsbearbeitungsbedingungen, Datenstandort/Garantien (R-6), Opt-in je Mandant | Minimierung, kein Training mit Kundendaten lt. Vertrag (zu verifizieren), Protokoll `ai_processing_log` | 11 (CV-Extraktion ggf. 5) |
| P3 | Google Workspace (Gmail/Calendar API) | Wie M365 für Google-Kunden | OAuth-App-Verifizierung; für Gmail-Inhalte gelten eingeschränkte Scopes mit Sicherheitsprüfung durch Google (Aufwand und Kosten verifizieren) | Wie M365 | 12 |
| P3 | Buchhaltung per API (z. B. bexio, Abacus – zu verifizieren) | Automatische Übergabe statt Datei | API-Dokumentation, Partnerprogramm, OAuth | Mandant beauftragt; Daten an seinen Buchhaltungsanbieter | 12 |
| P3 | Swissdec ELM | Elektronische Lohnmeldungen an AHV, UVG, KTG, BVG, QST, BFS | Zertifizierung der Lohnsoftware durch Swissdec (Aufwand, Kosten und Testfälle verifizieren), Anbindung an Distributor | Gesetzliche Meldungen | Nach Phase 10 (E-3) |
| P3 | Jobplattformen / Multiposting | Inserate veröffentlichen | Für jede Plattform prüfen, ob eine Schnittstelle für Personaldienstleister existiert und zu welchen Bedingungen; Alternative: Multiposting-Anbieter oder XML-Feed | Inserate ohne Personendaten | 12 |
| P3 | Job-Room (arbeit.swiss) | Stellenmeldepflicht (R-5) | Schnittstelle für private Vermittler verifizieren; sonst manuelle Meldung mit Aufgabe | Stelleninhalte; Rückmeldung RAV-Kandidaten | 12 |
| P3 | UID-Register / Zefix | Firmendaten prüfen und übernehmen | Webservice-Zugang und Nutzungsbedingungen verifizieren | Öffentliche Firmendaten | 4 (optional) |
| P3 | Webhooks und API für Kunden | Mandanten binden eigene Systeme an | Eigene OpenAPI, signierte Webhooks, API-Clients mit Scopes | Mandant steuert Empfänger | 12 |
| P4 | WhatsApp Business Platform (Meta) | Nachrichten an Temporärmitarbeitende | Meta-Geschäftskonto, verifizierte Nummer, genehmigte Vorlagen, Opt-in der Empfänger; Kosten je Konversation verifizieren | Datenverarbeitung durch Meta, Auslandbekanntgabe (R-6, R-7); nur mit Opt-in und ohne sensible Inhalte | 12+ |
| P4 | EBICS / Bank-API | Zahlungen direkt übermitteln, Kontoauszüge abholen | Bankvertrag, Unterstützung je Bank verifizieren | Direkte Bankverbindung, hohe Sicherheitsanforderungen | später |
| P4 | Adressprüfung (z. B. Post-Dienste – zu verifizieren) | Adressen validieren | Vertrag, Kosten | Adressdaten an Dritte | später |
| P4 | Externe Lohnsysteme (Export) | Falls ein Mandant eigenes Lohnsystem behält | Exportformat abstimmen | Datei-Export | nach Bedarf |

## 10.3 Prüfschritte vor jeder Integration

| Schritt | Inhalt | Ergebnis |
|---|---|---|
| 1 Bedarf | Welcher Prozess, welcher Nutzen, welche Phase | Kurzbeschreibung |
| 2 Verfügbarkeit | Aktuelle offizielle Dokumentation, Versionsstand, Testumgebung | Link + Datum |
| 3 Konditionen | Lizenz/Preise, Partnerprogramm, Vertragslaufzeit | Kostenblatt |
| 4 Datenschutz | Welche Daten, Datenstandort, Auftragsbearbeitungsvertrag, Unterauftragsbearbeiter, Auslandbekanntgabe | Eintrag `subprocessors` + Prüfnotiz |
| 5 Sicherheit | Authentifizierung, Scopes, Webhook-Signatur, Rate-Limits | Technisches Konzept |
| 6 Ausfall | Verhalten bei Ausfall, manuelle Alternative | Fallback beschrieben |
| 7 Freigabe | Entscheid Produktverantwortliche/r | Status «verifiziert» |

## 10.4 Datenschutzhinweis zu Kommunikationsintegrationen

E-Mail-, Kalender- und Messenger-Integrationen können Inhalte mit Personendaten Dritter enthalten. Darum:
- Es werden nur Nachrichten verknüpft, die ein/e Benutzer/in ausdrücklich zuordnet oder die eine eindeutige Zuordnungsregel erfüllen (z. B. bekannte Absenderadresse eines Kandidaten). Kein Massenimport ganzer Postfächer.
- Verknüpfte Nachrichten unterliegen denselben Löschfristen wie das verknüpfte Objekt.
- Profile von Kandidaten werden nie automatisch aus Webquellen zusammengetragen (kein Scraping von Personenprofilen; DSG Art. 19).
