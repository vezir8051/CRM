# ADR-0010: BFF-Sitzung mit httpOnly-Cookie statt Tokens im Browser

**Status:** vorgeschlagen (19.12.2026)

**Kontext:** Tokens im Browser-Speicher (localStorage) sind bei XSS abgreifbar. Das heutige Demo speichert Daten und Anmeldung im Browser; das ist für Produktion nicht zulässig.

**Entscheid:** Die API arbeitet als Backend-for-Frontend: OIDC-Login mit Authorization Code + PKCE serverseitig, danach eine Sitzung über ein httpOnly-, Secure-, SameSite-Cookie. Kurze Leerlauf- und Maximaldauer, Sitzungsliste mit Abmelden pro Gerät, CSRF-Schutz.

**Alternativen:** Access-Token im Speicher der SPA (komplizierter Refresh, XSS-Risiko bleibt).

**Folgen:** Keine Tokens im JavaScript erreichbar. API und Web-App laufen unter derselben Site.
