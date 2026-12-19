# ADR-0008: Geldbeträge dezimal, Rundung als Regel

**Status:** vorgeschlagen (19.12.2026)

**Kontext:** Gleitkommazahlen erzeugen Rundungsfehler. Lohn und Rechnung brauchen exakte Beträge und definierte Rundung (z. B. auf 5 Rappen bei Rechnungen).

**Entscheid:** Datenbank: `numeric(14,2)` für Beträge, `numeric(9,6)` für Sätze, `numeric(7,2)` für Stunden. Code: Dezimalbibliothek, keine JavaScript-Zahlen für Geld. Rundungsart und -stelle sind Regelwerte je Lohnart bzw. Dokumenttyp. Zwischenergebnisse werden mit Protokoll gespeichert.

**Alternativen:** Ganzzahlige Rappen (gut für Beträge, unpraktisch für Sätze und Stunden).

**Folgen:** Etwas mehr Schreibaufwand im Code, dafür prüfbare Ergebnisse.
