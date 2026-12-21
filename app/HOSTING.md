# Hosting-Plan Rapport CRM

Stand 21.12.2026. Entwurf zur Entscheidung (Entscheid E-1, ADR-0006).
Preise und Dienstumfang sind **nicht verbindlich geprüft**: vor dem Entscheid Offerte und Vertrag beim Anbieter einholen.

## 1. Vorgaben

| Vorgabe | Quelle |
|---|---|
| Daten in der Schweiz (Produktion, Backups, Schlüssel) | Master-Prompt §9, ADR-0006 |
| Auftragsbearbeitungsvertrag (DPA) vor der ersten echten Person | DSG Art. 9, Art. 61 lit. b |
| Unterauftragsbearbeiter des Anbieters bekannt und genehmigt | DSG Art. 9 Abs. 3 |
| Daten verschlüsselt (Speicher, Backups, Verbindung), Schlüssel nicht im Code | §9, DSG Art. 8 |
| PostgreSQL 16 oder neuer, verwaltet, mit Point-in-Time-Recovery | Architektur 02, 09 |
| Eigene DB-Rollen anlegen können (`crm_owner`, `crm_app` ohne BYPASSRLS) | RLS ist die Filial- und Mandantentrennung |
| Backups an zweitem Standort, Wiederherstellung getestet | Architektur 09 |
| Wenig Betriebsaufwand (kleines Team, kein eigener Ops) | Annahme, bitte bestätigen |

EU-Hosting wäre rechtlich möglich (Bundesrat anerkennt die EU-Staaten), ist aber nicht der Plan: Schweiz ist
einfacher zu erklären und gegenüber Kunden ein Argument. US-Konzerne mit Schweizer Region (AWS, Azure, Google)
bleiben wegen CLOUD Act (R-7) zweite Wahl.

## 2. Anbieter in der engeren Wahl

| | A: deplo.io (Nine, Zürich) | B: Exoscale (Lausanne) | C: cloudscale.ch + VSHN |
|---|---|---|---|
| Art | Plattform (Git-Push, Container), DB verwaltet | Cloud mit verwaltetem PostgreSQL (DBaaS), Container oder VM | VMs und Objektspeicher; PostgreSQL verwaltet durch VSHN |
| Standort | Zürich | Zonen Genf und Zürich | Schweiz (2 Standorte) |
| Betrieb für uns | am wenigsten | mittel | am meisten (VM-Pflege) |
| DPA | anfragen | Vorlage öffentlich (exoscale.com/dpa) | Wissensartikel zum DPA vorhanden |
| Eigentum | Schweizer Firmen | Teil der A1-Gruppe (Österreich), laut Drittquelle | Schweizer Firma |
| Zu prüfen | PostgreSQL-Version, PITR, Rollen anlegen, Backup an 2. Standort, Zertifikat | Rollen anlegen, Zone für Backups, Container-Angebot | Preis der verwalteten DB, Aufwand VM |
| Preis-Hinweis | DB klein ca. 80 USD/Mt. (Drittquelle, ungeprüft) | Rechner auf calculator.exoscale.com | Offerte |

Infomaniak: Seiten widersprechen sich, ob verwaltetes PostgreSQL schon verfügbar ist. Nur bei Bestätigung prüfen.

**Empfehlung:** A (deplo.io) zuerst prüfen, weil am wenigsten Betrieb. B (Exoscale) als Rückfall.
Je einen halben Tag Prototyp mit Testdaten (Abschnitt 4). Wer die Checkliste besteht und das bessere Angebot hat, gewinnt.
Die App bleibt anbieterneutral (Container + PostgreSQL), ein Wechsel ist später möglich.

## 3. Was die App vor dem ersten Deploy braucht

Heute läuft alles nur lokal. Diese Punkte fehlen noch (kleiner Umbau, kein neues Feature):

1. **Ein Container für Web und API:** API liefert die gebauten Web-Dateien selbst aus (gleiche Adresse, das
   Cookie `sameSite=strict` und der CSRF-Header bleiben gültig). `Dockerfile` mit Build und `node` statt `tsx`.
2. **Konfiguration über Umgebung:** `HOST`/`PORT`, `secureCookie=true` in Produktion, `trustProxy` für die
   richtige IP bei der Login-Sperre.
3. **Seed sperren:** `db:seed` bricht in Produktion ab (Seed löscht Daten und legt Testpersonen an).
4. **Migration als eigener Schritt** mit `crm_owner` vor dem Start; die App selbst nur mit `crm_app`.
5. **Secrets** (`DATABASE_URL*`, `SESSION_SECRET`, `DATA_KEY`) im Secret-Speicher des Anbieters, nie im Repo.
6. **Schlüssel sichern:** `DATA_KEY` zusätzlich offline an zwei Orten (z. B. Passwort-Manager der Firma +
   versiegelter Umschlag). Ohne Schlüssel sind AHV-Nr. und IBAN verloren, auch im Backup.
7. **Logs ohne Personendaten** prüfen (Fastify loggt URLs; keine Namen in URLs).
8. **Dokumente** liegen heute in der Datenbank (bytea). Für den Start ok; Objektspeicher erst bei Bedarf.

## 4. Ablauf

| Phase | Inhalt | Ergebnis |
|---|---|---|
| 1 | App vorbereiten (Abschnitt 3), lokal mit Docker testen | Container läuft lokal |
| 2 | Offerten und DPA von A und B einholen, Unterauftragsbearbeiter lesen | Vertragslage klar |
| 3 | Prototyp je Anbieter: Staging mit **nur Testdaten**, Checkliste unten | Entscheid E-1 |
| 4 | Produktion einrichten: Domain, TLS, Backups, Monitoring, Restore-Test | Betriebsbereit |
| 5 | Freigabe für echte Daten (Abschnitt 5) | Start |

Checkliste Prototyp: Migration mit eigenen Rollen läuft, RLS-Test (Berater Bern sieht Zürich nicht) grün,
`npm test` gegen Staging-DB grün, Point-in-Time-Restore in neue DB klappt, Backup liegt am zweiten Standort,
Login über HTTPS mit sicherem Cookie, Antwortzeit Kandidatenliste unter 1 s.

## 5. Bevor echte Personendaten hineinkommen

- DPA unterschrieben, Unterauftragsbearbeiter genehmigt
- Verzeichnis der Bearbeitungstätigkeiten (DSG Art. 12) und Datenschutzerklärung angepasst
- Aufbewahrungsfristen von einer Fachperson festgelegt (Löschfrist in der App einstellen)
- Restore-Test bestanden und protokolliert, Schlüssel-Backup vorhanden
- Testdaten nicht in Produktion (Seed gesperrt)
- Login: Entscheid Passwort-Login oder OIDC/ZITADEL (E-2) mit MFA

## 6. Offene Entscheide (bitte beantworten)

1. Wer betreibt die App: wir selbst (Plattform A) oder ein Partner mit Betrieb?
2. Budget pro Monat für Hosting?
3. Domain (z. B. eigene Firmen-Domain)?
4. Reicht ein Rechenzentrum mit Backup am zweiten Ort, oder braucht es Betrieb an zwei Orten?

## Quellen (21.12.2026, nicht vollständig geprüft)

- Exoscale PostgreSQL: https://exoscale.com/dbaas/postgresql, DPA: https://www.exoscale.com/dpa/
- deplo.io: https://getdeploying.com/deploio (Drittquelle)
- cloudscale.ch: https://cloudscale.ch/en/marketplace, DPA: https://www.cloudscale.ch/en/knowledge-base/data-processing-agreement-dpa
- Infomaniak: https://www.infomaniak.com/en/hosting/public-cloud/database
