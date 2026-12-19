# 4. Multi-Tenant- und SaaS-Konzept

## 4.1 Begriffe und Rollen

| Begriff | Bedeutung |
|---|---|
| Plattform | Die SaaS als Ganzes, betrieben von dir (Plattformbetreiber) |
| Mandant (Tenant) | Eine Personalvermittlungsfirma mit eigenem, abgeschlossenem Datenbereich |
| Niederlassung | Filiale eines Mandanten; dient der Rechte-Eingrenzung und den AVG-Bewilligungen |
| Plattform-Benutzer | Mitarbeitende des Betreibers (Admin, Support, Regelpflege) – ohne automatischen Zugriff auf Mandantendaten |
| Mandanten-Benutzer | Mitarbeitende einer Personalfirma |
| Portal-Benutzer | Temporärmitarbeitende und Kundenkontakte mit eingeschränktem Zugang |

**Datenschutzrechtliche Rollen:** Der Mandant ist für seine Daten **Verantwortlicher**, der Plattformbetreiber ist **Auftragsbearbeiter** (DSG Art. 9). Daraus folgt: Auftragsbearbeitungsvertrag mit jedem Mandanten, Liste der Unterauftragsbearbeiter (Tabelle `subprocessors`), Zugriff des Betreibers nur auf Weisung bzw. mit Freigabe. **[Rechtlich prüfen R-8]**: Vertragsvorlage (AVV/DPA) und AGB.

## 4.2 Isolationsmodell

Gemeinsame Datenbank, gemeinsames Schema, Mandantenspalte ([ADR-0003](adr/0003-postgresql-rls-mandanten.md)). Die Trennung ist **mehrschichtig**, damit ein einzelner Programmierfehler nicht genügt, um Daten einer anderen Firma zu sehen:

```mermaid
flowchart TB
  A["1 · Sitzung: Mandant aus geprüfter Mitgliedschaft,<br/>nie aus URL, Body oder Header"] --> B
  B["2 · Datenzugriffsschicht: Abfragen nur mit Mandantenkontext<br/>(Lint-Regel verbietet direkten DB-Zugriff)"] --> C
  C["3 · Row-Level Security: SET LOCAL app.tenant_id je Transaktion,<br/>App-Rolle ohne BYPASSRLS"] --> D
  D["4 · Zusammengesetzte Fremdschlüssel (tenant_id, id):<br/>keine Verweise über Firmengrenzen"] --> E
  E["5 · Dateien: Speicherpfad mit tenant_id, Download nur über<br/>kurzlebige signierte Links nach Rechteprüfung"] --> F
  F["6 · Verschlüsselung sensibler Felder mit Schlüssel je Mandant"] --> G
  G["7 · Automatisierte Isolationstests in CI + Audit + Alarme"]
```

| Schicht | Was sie verhindert |
|---|---|
| 1 Sitzung | Manipulierte Anfragen («tenant_id austauschen») |
| 2 Datenzugriffsschicht | Vergessene `WHERE tenant_id = …`-Bedingung |
| 3 RLS | Fehler in Schicht 2, rohe SQL-Abfragen, Berichte |
| 4 Fremdschlüssel | Verknüpfung eines Kandidaten mit der Stelle einer fremden Firma |
| 5 Dateien | Erratbare oder weitergegebene Download-Links |
| 6 Verschlüsselung | Lesbarkeit bei Datenbank- oder Backup-Diebstahl, Zugriff ohne Schlüssel |
| 7 Tests/Audit | Rückschritte bei Änderungen; unbemerkte Abflüsse |

**Hintergrundjobs** laufen ebenfalls mit Mandantenkontext: Jeder Job trägt die `tenant_id`, der Worker setzt sie vor der Verarbeitung. Plattformweite Jobs (z. B. Import der Quellensteuertarife) nutzen eine eigene Rolle, die nur globale Tabellen schreibt.

**Caches und Suche** sind je Mandant geschlüsselt; es gibt keinen mandantenübergreifenden Index.

**Lastverteilung:** Abfrage-Zeitlimits, Rate-Limits je Mandant, faire Job-Warteschlangen (ein grosser Lohnlauf blockiert andere Mandanten nicht).

## 4.3 Lebenszyklus eines Mandanten

```mermaid
stateDiagram-v2
  [*] --> trial: Registrierung / Anlage durch Plattform-Admin
  trial --> active: Vertrag und Abo aktiv
  trial --> cancelled: nicht verlängert
  active --> suspended: Zahlungsverzug / Missbrauch
  suspended --> active: bereinigt
  active --> cancelled: Kündigung
  cancelled --> deleted: nach Exportfrist und Löschung
  deleted --> [*]
```

| Schritt | Inhalt |
|---|---|
| Registrierung | Anfangs legt der Plattform-Admin Mandanten an (kontrollierter Start). Selbstregistrierung erst in Phase 12. |
| Einrichtung (Assistent) | Firmendaten, UID, MWST-Nr., Niederlassungen, AVG-Bewilligungen, Ausgleichskasse, Versicherer und Verträge, Bankverbindung, Nummernkreise, Vorlagen, Löschfristen bestätigen, erste Benutzer einladen |
| Probephase | Volle Funktion mit Testdaten-Hinweis; echte Personendaten erst nach unterzeichnetem Auftragsbearbeitungsvertrag |
| Gesperrt | Nur lesen und exportieren; keine neuen Daten |
| Kündigung | Vollständiger Export (strukturiert und als Dokumente), danach Löschung nach vereinbarter Frist. Aufbewahrungspflichten (z. B. 10 Jahre Buchungsbelege) liegen beim Mandanten; die Plattform bietet optional eine kostenpflichtige Archivierung an **[Entscheid E-11]** |

## 4.4 Modulfreischaltung und Lizenzen

Module werden pro Plan freigeschaltet (`plan_features`), Ausnahmen pro Mandant (`tenant_feature_overrides`). Prüfung an zwei Stellen: die API lehnt Aufrufe gesperrter Module ab, die Oberfläche blendet sie aus.

| Modul-Schlüssel | Umfang |
|---|---|
| `recruiting` | Kandidaten, Kunden, Stellen, Vermittlung, Feststellen-Honorar |
| `staffing` | Mitarbeitende, Verträge, Einsätze, Rapporte, Spesen |
| `billing` | Fakturierung, Debitoren, Mahnwesen |
| `payroll` | Regelwerk, Lohn, Zahlungen, Jahresabschluss |
| `portals` | Mitarbeiter- und Kundenportal |
| `ai` | KI-Funktionen (zusätzlich Opt-in und Auftragsbearbeitungsvertrag) |
| `integrations` | M365/Google, Signatur, Buchhaltung, Webhooks |

**Lizenzmodell [Entscheid E-5]:**

| Variante | Vorteil | Nachteil |
|---|---|---|
| Pro Benutzer (Büro) | Einfach, planbar | Passt schlecht zu Lohn mit vielen Mitarbeitenden |
| Pro aktive/n Temporärmitarbeitende/n und Monat | Wächst mit dem Geschäft des Kunden | Schwankende Rechnungen |
| Grundgebühr + Module + Mengenstaffel | Flexibel, branchenüblich | Erklärungsbedürftig |

Empfehlung: **Grundgebühr je Modulpaket plus Preis je aktive/r Temporärmitarbeitende/r mit Lohnabrechnung im Monat.** Die Zählung erfolgt automatisch (`usage_records`).

**Abo-Abrechnung [Entscheid E-6]:** Anfangs über die eigene Fakturierung der Plattform (QR-Rechnung, Banküberweisung) – bei Schweizer Firmenkunden üblich. Ein Zahlungsdienst für Kreditkarten ist später möglich (Datenstandort prüfen).

## 4.5 Plattform-Administration

| Funktion | Regel |
|---|---|
| Mandanten verwalten | Anlegen, Status, Plan, Module, Limiten |
| Regelwerk (Plattform) | Pflege der globalen Regeln mit Quelle und Vier-Augen-Freigabe (Rollen `rule_maintainer`, `rule_reviewer`) |
| Support-Zugriff | **Nur** mit zeitlich befristeter Freigabe durch den Mandanten-Admin (`support_access_grants`), standardmässig nur lesend, jede Aktion im Audit mit Verweis auf die Freigabe, Mandant sieht die Protokolle |
| Notfallzugriff | Dokumentiertes Verfahren mit zwei Personen, sofortige Benachrichtigung des Mandanten |
| Betrieb | Monitoring, Job-Warteschlangen, Backups, Unterauftragsbearbeiter-Liste |
| Getrennte Oberfläche | `apps/admin`, eigene Domain, MFA zwingend |

Plattform-Benutzer haben **keine** Rolle im Mandanten. Ihr Konto ist technisch von Mandanten-Konten getrennt (`platform_users`).

## 4.6 Mandanten-Administration

| Bereich | Funktionen |
|---|---|
| Benutzer | Einladen, sperren, Rollen und Niederlassungsbereich zuweisen, Sitzungen beenden |
| Rollen | Systemrollen verwenden oder eigene Rollen aus dem Rechtekatalog zusammenstellen |
| Firma | Stammdaten, Niederlassungen, Bewilligungen, Nummernkreise, Logo |
| Vorlagen | Verträge, Briefe, E-Mails (versioniert) |
| Datenschutz | Löschfristen bestätigen/anpassen, Verzeichnis der Bearbeitungstätigkeiten, Auskunftsbegehren, Support-Freigaben |
| Integrationen | Verbindungen herstellen und trennen |
| Abo | Plan, Module, Rechnungen, Datenexport |

## 4.7 Start mit einer Firma, später viele

Die Plattform startet mit **einem Mandanten** (deine Firma). Trotzdem ist ab Phase 1 alles mandantenfähig: Isolationstests laufen mit mindestens zwei Test-Mandanten, damit kein Code entsteht, der stillschweigend von «nur einer Firma» ausgeht. Ein zweiter Mandant braucht dann keinen Umbau, nur Einrichtung.

## 4.8 Grosskunden-Option

Für Kunden mit besonderen Anforderungen (eigene Datenbank, eigene Schlüssel) kann derselbe Code mit einer dedizierten Datenbank betrieben werden. Weil `tenant_id` überall vorhanden ist, ist die Migration eines Mandanten in eine eigene Datenbank ein Export/Import ohne Schemaänderung.
