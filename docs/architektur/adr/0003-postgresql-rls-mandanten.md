# ADR-0003: Eine Datenbank, Mandantenspalte, Row-Level Security

**Status:** vorgeschlagen (19.12.2026)

**Kontext:** Die Plattform soll mit einer Firma starten und später viele aufnehmen. Daten verschiedener Firmen müssen strikt getrennt sein.

**Entscheid:** Gemeinsame PostgreSQL-Datenbank und gemeinsames Schema. Jede mandantenbezogene Tabelle hat `tenant_id NOT NULL`. Mehrfache Absicherung:
1. Mandant nur aus der Sitzung, nie aus Eingaben.
2. Datenzugriff nur über eine Schicht, die einen Mandantenkontext verlangt.
3. Row-Level Security mit `SET LOCAL app.tenant_id` je Transaktion; die Anwendungsrolle hat kein `BYPASSRLS`.
4. Zusammengesetzte Fremdschlüssel `(tenant_id, x_id)` verhindern Verweise über Mandantengrenzen.
5. Automatisierte Isolationstests für jede Route.

**Alternativen:** Schema pro Mandant (Migrationen × Mandanten, schwer zu betreiben); Datenbank pro Mandant (teuer, aufwendige Auswertungen). Beide bleiben als Option für Grosskunden möglich, weil `tenant_id` überall vorhanden ist.

**Folgen:** Günstiger Betrieb, eine Migration für alle. Wiederherstellung eines einzelnen Mandanten braucht ein dokumentiertes Verfahren.
