# ADR-0005: Regelwerk als versionierte Daten, getrennt von der Engine

**Status:** vorgeschlagen (19.12.2026)

**Kontext:** Beitragssätze, Grenzbeträge, GAV-Werte und Tarife ändern sich regelmässig und unterscheiden sich nach Person, Kanton, Vertrag und Datum. Frühere Abrechnungen müssen reproduzierbar bleiben.

**Entscheid:** Die Engine enthält nur Rechenschritte. Alle Werte stehen als **Regelversionen** in der Datenbank: mit Gültigkeitszeitraum, Quelle, Status (Entwurf, in Prüfung, freigegeben, abgelöst) und Vier-Augen-Freigabe. Freigegebene Versionen sind unveränderlich; Korrekturen erzeugen eine neue Version. Jede Lohnzeile speichert die verwendete Version und die eingesetzten Werte. Fehlt ein Wert, bricht die Berechnung mit einer Warnung ab – sie nimmt nie einen Standardwert an.

**Alternativen:** Werte als Konstanten im Code (jede Änderung = Release, keine Nachvollziehbarkeit); freie Formel-Sprache für Mandanten (schwer zu prüfen und zu testen).

**Folgen:** Neue gesetzliche Werte ohne neuen Code. Erfordert Pflegeprozess und Fachprüfung (Kapitel 6).
