# ADR-0004: Externer OIDC-Identity-Provider, Rechte in eigener Datenbank

**Status:** vorgeschlagen (19.12.2026)

**Kontext:** Login, MFA, Passkeys, Passwort-Reset und Schutz vor Brute-Force sind sicherheitskritisch und aufwendig.

**Entscheid:** Authentifizierung über einen OIDC-Identity-Provider. Empfehlung ZITADEL, selbst betrieben im gleichen Schweizer Rechenzentrum (Entscheid E-2). Der IdP beantwortet nur «wer ist das»; Mitgliedschaften, Rollen und Rechte verwaltet die Anwendung selbst.

**Alternativen:** Eigene Implementierung (Risiko); Keycloak (bewährt, schwerer); US-SaaS-Anbieter (Datenstandort, Abhängigkeit).

**Folgen:** MFA und Passkeys ohne eigenen Sicherheitscode. Ein Mensch kann mit einem Konto mehreren Mandanten angehören (z. B. Treuhänder).
