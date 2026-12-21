#!/bin/sh
# Befehle: (leer) = Server, migrate = Migrationen, seed = Testdaten (nur Staging mit SEED_ERLAUBT=ja)
set -e
TSX=/app/node_modules/.bin/tsx
case "${1:-server}" in
  server)  exec $TSX api/src/server.ts ;;
  migrate) exec $TSX api/src/db/migrate.ts ;;
  seed)    exec $TSX api/src/db/seed.ts ;;
  *) echo "Unbekannter Befehl: $1 (server|migrate|seed)"; exit 1 ;;
esac
