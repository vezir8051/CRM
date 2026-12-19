# ADR-0001: Modularer Monolith statt Microservices

**Status:** vorgeschlagen (19.12.2026)

**Kontext:** Kleines Team (Annahme A-3), viele eng verzahnte Abläufe (Rapport → Lohn → Rechnung), hohe Anforderungen an Konsistenz und Nachvollziehbarkeit.

**Entscheid:** Eine API-Anwendung und ein Worker aus einer Codebasis. Fachmodule mit festen Grenzen: eigene Tabellen, öffentliche Service-Funktionen, Ereignisse über die Outbox. Grenzen werden per Lint-Regel (Abhängigkeitsprüfung) im CI erzwungen.

**Alternativen:** Microservices (verteilte Transaktionen, hoher Betriebsaufwand); ungeordneter Monolith (schwer wartbar, später nicht teilbar).

**Folgen:** Einfacher Betrieb und Deployment. Ein Modul (z. B. Lohn-Engine, PDF-Erzeugung) kann später als eigener Dienst herausgelöst werden, ohne das Datenmodell zu ändern.
