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

## 3. Vorbereitung der App (Phase 1, erledigt 21.12.2026)

| Punkt | Stand |
|---|---|
| Ein Container für Web und API (`Dockerfile`, `docker-start.sh`) | erledigt; API liefert `web/dist` aus, gleiche Adresse |
| Konfiguration über Umgebung (`HOST`, `PORT`, `WEB_DIST`, `NODE_ENV`) | erledigt; in Produktion Cookie mit `Secure`, HSTS |
| Sicherheits-Header (nosniff, DENY, Referrer, `no-store` für /api) | erledigt |
| Seed gesperrt in Produktion (nur Staging mit `SEED_ERLAUBT=ja`) | erledigt, getestet |
| Migration als eigener Befehl (`migrate`, mit `DATABASE_URL_OWNER`) | erledigt |
| Fehler-Logs ohne DB-Detailwerte (nur Stack) | erledigt; Request-Logs sind aus |
| Health-Check `/api/health` im Container | erledigt |
| Laufzeit | `tsx` bleibt (übersetzt TypeScript beim Start); Umbau auf vorkompiliertes JS erst bei Bedarf |
| `trustProxy` | heute aus. Die Login-Sperre zählt pro Konto und Adresse (`req.ip`). Hinter einem Proxy sehen alle gleich aus: vor dem Hosting entscheiden (`trustProxy` nur für die Adresse des eigenen Proxys) |
| Image-Grösse ca. 520 MB | ok für den Start; verkleinern optional |
| Secrets im Secret-Speicher des Anbieters | offen (Phase 3/4) |
| `DATA_KEY` offline an zwei Orten sichern | offen, vor echten Daten |
| Dokumente in der Datenbank (bytea) | für den Start ok |

Geprüft: Build, Migration in leere DB, Seed-Sperre, Seed mit Erlaubnis, Server mit Web-App,
Browser-Test Schritt 7 gegen den Container (17/17), API-Tests 38/38, `npm audit --omit=dev` ohne Befund.

## 4. Ablauf

| Phase | Inhalt | Ergebnis |
|---|---|---|
| 1 | App vorbereiten (Abschnitt 3), lokal mit Docker testen | erledigt |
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

## 7. Variante D: eigener Server im Betrieb (Wunsch vom 25.12.2026)

Wunsch: das CRM für die eigene Personalvermittlung intern betreiben, ohne Vertrag mit einem Hosting-Anbieter,
und jederzeit auch am Handy öffnen.

| Punkt | Lösung ohne Drittfirma |
|---|---|
| Gerät | Ein Rechner, der immer läuft (Mini-PC oder kleiner Server), im eigenen Büro in der Schweiz |
| Software | Der vorhandene Container (`Dockerfile`) und PostgreSQL, gestartet mit Docker; startet nach Stromausfall von selbst |
| Zugriff im Büro | Über das eigene Netz (WLAN/LAN) |
| Zugriff von unterwegs (Handy) | Eigenes VPN (WireGuard auf dem Router oder dem Server). Das CRM selbst ist nicht offen im Internet |
| Ohne Internet am Handy | Nicht vorgesehen. Das Handy braucht die Verbindung zum Server (WLAN oder VPN) |
| Datenschutz | Kein Auftragsbearbeiter, Daten bleiben im Haus. Dafür liegt die Datensicherheit ganz beim Betrieb (DSG Art. 8) |

Pflichten, die damit beim Betrieb liegen (vor echten Daten): verschlüsselte Festplatte, tägliches verschlüsseltes
Backup an einen zweiten Ort mit getesteter Wiederherstellung, Updates, Zugriffsschutz zum Gerät, `DATA_KEY` an zwei Orten gesichert.

Backup (Angabe vom 25.12.2026): tägliche Sicherung auf einen eigenen Datenträger im Wechsel, pro Wochentag ein eigener.
Dazu nötig: Sicherung verschlüsselt, mindestens ein Datenträger ausser Haus, Wiederherstellung einmal getestet.

Offen: welches Gerät, welcher Router (WireGuard möglich?), wer wechselt die Datenträger und macht Updates.

**Gepinnt:** E-Mail und Passwort der Anmeldung sind vorläufig (Testbenutzer `@example.com`, erzeugtes Passwort).
Sie werden am Schluss nochmals geändert: eigene Benutzer mit echter E-Mail und eigenem Passwort, Testbenutzer weg.

## Quellen (21.12.2026, nicht vollständig geprüft)

- Exoscale PostgreSQL: https://exoscale.com/dbaas/postgresql, DPA: https://www.exoscale.com/dpa/
- deplo.io: https://getdeploying.com/deploio (Drittquelle)
- cloudscale.ch: https://cloudscale.ch/en/marketplace, DPA: https://www.cloudscale.ch/en/knowledge-base/data-processing-agreement-dpa
- Infomaniak: https://www.infomaniak.com/en/hosting/public-cloud/database
