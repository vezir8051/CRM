#!/bin/bash
# Wartet, bis die Demo läuft, und zeigt Adresse und Passwort.
cd "$(dirname "$0")/../app" || exit 0
echo "Rapport CRM startet (erster Start 3 bis 6 Minuten) ..."
for i in $(seq 1 120); do
  curl -sf http://127.0.0.1:8080/api/health >/dev/null && break
  sleep 5
done
docker compose logs geheimnisse 2>/dev/null | grep -E "Demo|Anmelden|Passwort" | tail -3 | sed 's/^[^|]*| //'
echo "Öffnen: Reiter «Ports» unten, Zeile 8080, Globus-Symbol. Nur erfundene Testdaten."
