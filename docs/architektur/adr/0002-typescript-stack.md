# ADR-0002: TypeScript durchgehend

**Status:** vorgeschlagen (19.12.2026)

**Kontext:** Bestehender Code (Demo) ist TypeScript/React. Ein kleines Team soll Frontend, Backend und Lohn-Engine pflegen.

**Entscheid:** TypeScript (strict) für alle Teile. Validierungsschemas (Zod) werden zwischen Client und Server geteilt. Geldlogik mit Dezimalbibliothek (siehe ADR-0008).

**Alternativen:** Java/Kotlin oder .NET für das Backend (stark typisiert, aber zweite Sprache und doppelte Modelle); Python (weniger Typsicherheit).

**Folgen:** Ein Werkzeugkasten, geteilte Typen, schnellere Entwicklung mit KI-Unterstützung. Rechenintensive Teile (Lohnlauf für viele Mitarbeitende) laufen im Worker, nicht in der HTTP-Anfrage.
