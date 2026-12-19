# Architektur und Entwicklungsplan – Schweizer Recruiting- und Temporärsoftware (SaaS)

| | |
|---|---|
| Dokumentstand | Entwurf 0.1 vom 19.12.2026 – **zur Prüfung, nicht freigegeben** |
| Phase | 0 – Analyse, Architektur, Planung (noch kein Code) |
| Grundlage | Phase-0-Auftrag; bestehendes PersoCRM (Demo) als fachliche Vorlage |
| Fehlt noch | Der vollständige Master-Prompt mit allen Funktionen. Kapitel 1 wird nach Erhalt abgeglichen. |

Diese Dokumentation beschreibt die Grundlage, auf der die Software in Phasen gebaut wird.
Sie soll verhindern, dass Datenbank, Geschäftslogik oder Architektur später neu gebaut werden müssen.

## Markierungen

| Markierung | Bedeutung |
|---|---|
| **[Annahme A-n]** | Ich habe eine fehlende Angabe mit einer begründeten Annahme ersetzt. Bitte bestätigen oder korrigieren. |
| **[Entscheid E-n]** | Offene Entscheidung. Empfehlung steht dabei; entscheiden musst du. |
| **[Rechtlich prüfen R-n]** | Rechtlicher Punkt, der vor der Umsetzung von einer Fachperson geprüft werden muss. |
| **[Fachlich prüfen F-n]** | Fachfrage für Lohn-/Treuhandfachperson oder Praxis im Büro. |
| *Geprüft (Fedlex)* | Gesetzesartikel im Wortlaut gegen Fedlex geprüft (Stand siehe Kapitel 9). |

Alle Markierungen sind in [Kapitel 13](13-offene-fragen-und-risiken.md) gesammelt.

## Kapitel

| Nr. | Kapitel | Inhalt |
|---|---|---|
| 1 | [Anforderungen und Module](01-anforderungen-und-module.md) | Module, Abhängigkeiten, kritische Prozesse, rechtliche Anforderungen, fehlende Funktionen |
| 2 | [Systemarchitektur und Technologie](02-systemarchitektur-und-stack.md) | Komponenten, Stack mit Begründung, API, Automatisierung, Betrieb, Backups |
| 3 | [Datenbankmodell](03-datenbankmodell.md) · [schema.dbml](datenbank/schema.dbml) | Alle Tabellen, Felder, Schlüssel, Indizes, Historisierung, Gültigkeit |
| 4 | [Multi-Tenant und SaaS](04-multi-tenant-und-saas.md) | Datenisolation, Mandanten-Lebenszyklus, Module, Lizenzen, Plattform-Administration |
| 5 | [Rollen und Berechtigungen](05-rollen-und-berechtigungen.md) | Rollen, Rechtekatalog, Feldschutz, Vier-Augen-Prinzip |
| 6 | [Lohn- und GAV-System](06-payroll-und-gav.md) | Berechnungsengine, Regelwerk mit Versionen und Quellen, Korrekturen |
| 7 | [UI/UX-Konzept](07-ui-ux-konzept.md) | Design-DNA, Navigation, Seitenaufbau je Modul |
| 8 | [Geschäftsprozesse](08-prozesse.md) | 18 Prozessdiagramme, Datenübergaben zwischen Modulen |
| 9 | [Sicherheit und Datenschutz](09-sicherheit-und-datenschutz.md) | DSG, AVG/AVV, Verschlüsselung, Löschkonzept, Aufbewahrung |
| 10 | [Integrationen](10-integrationen.md) | Schnittstellen mit Priorität, Voraussetzungen, Datenschutz |
| 11 | [Entwicklungsphasen](11-entwicklungsphasen.md) | 13 Phasen mit Zielen, Tabellen, Risiken, Tests, Abnahme |
| 12 | [Tests und Abnahme](12-tests-und-abnahme.md) | Teststrategie, Lohn-Testkatalog, Definition of Done |
| 13 | [Offene Fragen und Risiken](13-offene-fragen-und-risiken.md) | Alle Annahmen, Entscheide, Prüfpunkte, Risiken |
| – | [Architekturentscheide (ADR)](adr/) | Begründete Grundsatzentscheide |
| – | [Recherche BVG und Spesen](../regelwerk/bvg-und-spesen-recherche.md) | Separate Sammlung mit Quellen (Ausgangslage für das Regelwerk) |

## Gesamtarchitektur auf einen Blick

```mermaid
flowchart LR
  subgraph Nutzer
    BO["Büro: Web-App"]
    MP["Mitarbeiterportal (mobil)"]
    KP["Kundenportal"]
    PA["Plattform-Admin"]
  end
  subgraph CH["Hosting in der Schweiz"]
    BFF["API / BFF<br/>(modularer Monolith)"]
    WK["Worker<br/>Jobs, PDF, Import, KI"]
    DB[("PostgreSQL<br/>Mandanten-Trennung per RLS")]
    OS[("Objektspeicher<br/>Dokumente, verschlüsselt")]
    IDP["Identity Provider<br/>OIDC, MFA"]
  end
  subgraph Extern
    MAIL["E-Mail-Versand"]
    KI["KI-Dienst (mit DPA)"]
    INT["Integrationen<br/>M365, Bank, Signatur"]
  end
  BO & MP & KP & PA --> BFF
  BFF --> DB
  BFF --> OS
  BFF --> IDP
  BFF -- Outbox --> WK
  WK --> DB
  WK --> OS
  WK --> MAIL
  WK --> KI
  WK --> INT
```

**Kernaussagen**

1. **Modularer Monolith** in TypeScript: eine API und ein Worker, klar getrennte Fachmodule. Einfach zu betreiben, später teilbar. ([ADR-0001](adr/0001-modularer-monolith.md))
2. **PostgreSQL mit Mandantenspalte und Row-Level Security**: Jeder Datensatz gehört genau einer Firma; die Datenbank selbst verhindert Zugriffe über Firmengrenzen. ([ADR-0003](adr/0003-postgresql-rls-mandanten.md))
3. **Regelwerk getrennt von der Berechnung**: Beitragssätze, Grenzbeträge und GAV-Werte sind versionierte Daten mit Quelle und Gültigkeit, keine Konstanten im Code. ([ADR-0005](adr/0005-regelwerk-als-daten.md))
4. **Nachvollziehbarkeit**: Jede Lohnzeile speichert, welche Regelversion und welche Werte verwendet wurden. Frühere Perioden bleiben reproduzierbar.
5. **Datenschutz durch Technik**: Zweckbindung nach AVG/AVV, Zustimmungen, Löschfristen, Feldverschlüsselung für sensible Daten, Zugriffsprotokoll.
6. **Hosting in der Schweiz** ([ADR-0006](adr/0006-hosting-schweiz.md)), Anbieterwahl in Phase 1.

## Getroffene Annahmen

Du hast mir mit «Mach alles» freie Hand gegeben. Diese Annahmen prägen die Architektur am stärksten:

| ID | Annahme | Begründung | Folge, falls falsch |
|---|---|---|---|
| A-1 | Die Software rechnet Löhne selbst (Engine). Eine Swissdec-Zertifizierung (ELM) ist ein **späteres, eigenes Projekt**. Bis dahin: Exporte für Meldungen. | Lohn ist für Temporärfirmen der Kern. Die Engine wird von Anfang an so gebaut, dass eine Zertifizierung möglich bleibt. | Falls nur Export an eine zertifizierte Lohnsoftware: Phase 10 wird deutlich kleiner, Kapitel 6 reduziert sich auf Lohnvorbereitung. |
| A-2 | Alle Daten liegen in einem **Rechenzentrum in der Schweiz**. | Personaldaten, Verkaufsargument bei Schweizer Firmen, einfachere Datenschutzlage. | EU-Hosting wäre rechtlich möglich (prüfen), Anbieterauswahl grösser. |
| A-3 | Entwicklung durch dich mit KI-Unterstützung, später 1–2 Entwickler. | Bestimmt Stack: eine Sprache, wenig Betriebsaufwand, keine Microservices. | Bei grösserem Team könnte früher aufgeteilt werden. |
| A-4 | Erste Firma ist deine eigene Personalvermittlung. Bis zur Produktivsetzung nur **erfundene Testdaten**. | Rote Linien nach DSG/AVG; echte Daten erst mit fertigem Datenschutzkonzept. | – |
| A-5 | Erstes Regelwerk: GAV Personalverleih plus die AVE-Branchen-GAV deiner Einsätze. Werte erfasst eine Fachperson mit Quelle. | Die Software erfindet keine Werte. | – |
| A-6 | Oberfläche zuerst auf Deutsch, Mehrsprachigkeit (FR/IT/EN) technisch vorbereitet. | Schweizer Markt; Verträge und Lohnabrechnungen müssen später mehrsprachig sein. | – |
| A-7 | Das bestehende PersoCRM bleibt als Demo. Die SaaS ist ein **Neubau im selben Repository** (Monorepo). Bewährte Teile werden übernommen (QR-Rechnung, Matching, CV-Erkennung, Komponenten). | Das Demo speichert alles im Browser und ist nicht mandantenfähig; ein Umbau wäre teurer als ein sauberer Neubau. | – |
| A-8 | Dimensionierung: einige Dutzend Firmen mit je bis zu einigen Tausend Mitarbeitenden. | Bestimmt Partitionierung und Lastannahmen. | Bei deutlich mehr: frühere Partitionierung, eigene Datenbank pro Grosskunde. |

## Was du für die Freigabe prüfen solltest

1. Die Annahmen A-1 bis A-8 oben.
2. Die Entscheide E-1 bis E-15 in [Kapitel 13](13-offene-fragen-und-risiken.md), vor allem Hosting-Anbieter (E-1), Lizenzmodell (E-5) und Payroll-Umfang (E-3).
3. Die Reihenfolge der Phasen in [Kapitel 11](11-entwicklungsphasen.md): Ich habe **Fakturierung vor Lohn** gezogen und den **Datenschutz-Grundbau in Phase 4** vorgezogen. Die Begründung steht dort.
4. Den Master-Prompt nachreichen, damit ich Kapitel 1 abgleichen kann.

Erst nach deiner Freigabe beginnt Phase 1.
