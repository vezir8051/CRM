#!/bin/sh
# Befehle: (leer) = Server, migrate = Migrationen, seed = Testdaten (nur Staging mit SEED_ERLAUBT=ja), live = Demo mit laufend aktuellem Code
set -e
TSX=/app/node_modules/.bin/tsx
case "${1:-server}" in
  server)  exec $TSX api/src/server.ts ;;
  migrate) exec $TSX api/src/db/migrate.ts ;;
  seed)    exec $TSX api/src/db/seed.ts ;;
  live)
    # Dateien prüfen statt Datei-Ereignisse: die kommen aus Windows-Ordnern nicht im Container an
    trap 'kill 0' TERM INT
    stand() { find api/src api/drizzle shared/src -type f -exec md5sum {} + | sort | md5sum; }
    $TSX api/src/db/migrate.ts
    SEED_NUR_LEER=ja $TSX api/src/db/seed.ts
    (cd web && exec ../node_modules/.bin/vite --host 0.0.0.0 --port 5180 --strictPort) &
    alt=$(stand)
    $TSX api/src/server.ts & api=$!
    while sleep 2; do
      neu=$(stand)
      [ "$neu" = "$alt" ] && continue
      alt=$neu
      echo "Code geändert, API startet neu"
      kill $api 2>/dev/null || true
      wait $api 2>/dev/null || true
      $TSX api/src/db/migrate.ts || echo "Migration fehlgeschlagen"
      $TSX api/src/server.ts & api=$!
    done ;;
  *) echo "Unbekannter Befehl: $1 (server|migrate|seed|live)"; exit 1 ;;
esac
