# Architekturentscheide (ADR)

Jeder Grundsatzentscheid wird hier mit Kontext, Entscheid, Alternativen und Folgen festgehalten. Status «vorgeschlagen» wird mit der Freigabe zu «angenommen». Spätere Änderungen erzeugen ein neues ADR, das das alte ablöst.

| ADR | Titel | Status |
|---|---|---|
| [0001](0001-modularer-monolith.md) | Modularer Monolith statt Microservices | vorgeschlagen |
| [0002](0002-typescript-stack.md) | TypeScript durchgehend | vorgeschlagen |
| [0003](0003-postgresql-rls-mandanten.md) | Eine Datenbank, Mandantenspalte, Row-Level Security | vorgeschlagen |
| [0004](0004-externer-identity-provider.md) | Externer OIDC-Identity-Provider, Rechte in eigener Datenbank | vorgeschlagen |
| [0005](0005-regelwerk-als-daten.md) | Regelwerk als versionierte Daten, getrennt von der Engine | vorgeschlagen |
| [0006](0006-hosting-schweiz.md) | Hosting in der Schweiz, anbieterneutral | vorgeschlagen |
| [0007](0007-outbox-und-pg-boss.md) | Transaktionale Outbox und Job-Queue in PostgreSQL | vorgeschlagen |
| [0008](0008-geldbetraege-dezimal.md) | Geldbeträge dezimal, Rundung als Regel | vorgeschlagen |
| [0009](0009-rest-openapi.md) | REST mit OpenAPI aus Zod-Schemas | vorgeschlagen |
| [0010](0010-bff-sitzung.md) | BFF-Sitzung mit httpOnly-Cookie statt Tokens im Browser | vorgeschlagen |
