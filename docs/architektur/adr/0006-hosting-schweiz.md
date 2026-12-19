# ADR-0006: Hosting in der Schweiz, anbieterneutral

**Status:** vorgeschlagen (19.12.2026)

**Kontext:** Personaldaten inklusive besonders schützenswerter Daten (Kapitel 9); Zielkunden sind Schweizer Personalfirmen.

**Entscheid:** Produktion, Backups und Schlüsselverwaltung in Schweizer Rechenzentren. Architektur nur mit Standardbausteinen (Container, PostgreSQL, S3-Schnittstelle, OIDC), damit der Anbieter wechselbar bleibt. Anbieterwahl in Phase 1 nach Prototyp (Entscheid E-1).

**Alternativen:** EU-Region (rechtlich voraussichtlich möglich, Rechtliches prüfen R-7); US-Plattformen ohne Schweizer Region (Auslandbekanntgabe, Verkaufsnachteil).

**Folgen:** Eventuell etwas höhere Kosten oder kleineres Dienstangebot. Externe Dienste (E-Mail, KI, WhatsApp) werden einzeln auf Datenstandort geprüft.
