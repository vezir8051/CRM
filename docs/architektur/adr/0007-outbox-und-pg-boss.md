# ADR-0007: Transaktionale Outbox und Job-Queue in PostgreSQL

**Status:** vorgeschlagen (19.12.2026)

**Kontext:** Viele Folgeaktionen (PDF, Benachrichtigungen, Verrechnungspositionen, Fristen) dürfen weder verloren gehen noch ohne die auslösende Änderung passieren.

**Entscheid:** Ereignisse werden in derselben Transaktion in `outbox_events` geschrieben. Der Worker verarbeitet sie über pg-boss (Warteschlange in PostgreSQL), mit Wiederholungen und idempotenten Handlern. Geplante Jobs (Fristen, Löschläufe) ebenfalls über pg-boss.

**Alternativen:** Redis/BullMQ oder Message-Broker (zusätzlicher Dienst, keine gemeinsame Transaktion).

**Folgen:** Ein Dienst weniger. Bei sehr hoher Last kann später ein Broker ergänzt werden; die Outbox bleibt.
