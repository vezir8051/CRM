# ADR-0009: REST mit OpenAPI aus Zod-Schemas

**Status:** vorgeschlagen (19.12.2026)

**Kontext:** Büro-App, Portale, Plattform-Admin und später Kunden-Integrationen nutzen dieselben Daten.

**Entscheid:** REST/JSON, beschrieben mit OpenAPI 3.1, erzeugt aus denselben Zod-Schemas, die das Backend zur Validierung nutzt. Clients verwenden einen generierten, typisierten Client.

**Alternativen:** GraphQL (feingranulare Rechteprüfung und Caching schwieriger), tRPC (nur TypeScript-Clients).

**Folgen:** Dokumentierte, stabile Schnittstelle; Grundlage für eine spätere öffentliche API.
