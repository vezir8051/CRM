// Erzeugt beim ersten Start zufällige Passwörter und Schlüssel für die lokale Demo (nur Testdaten).
// Sie liegen nur im Docker-Volume auf diesem Computer, nie im Code.
const fs = require('fs'); const c = require('crypto');
const f = '/s/demo.env';
if (!fs.existsSync(f)) {
  const hex = (n) => c.randomBytes(n).toString('hex');
  fs.writeFileSync(f, [
    `PG_SUPER_PW=${hex(16)}`, `PG_OWNER_PW=${hex(16)}`, `PG_APP_PW=${hex(16)}`,
    `SESSION_SECRET=${hex(32)}`, `DATA_KEY=${c.randomBytes(32).toString('base64')}`, `SEED_PASSWORD=Test-${hex(4)}`,
  ].join('\n') + '\n', { mode: 0o644 });
  fs.writeFileSync('/s/pg_super', fs.readFileSync(f, 'utf8').match(/PG_SUPER_PW=(\w+)/)[1]);
}
// Rollen-Skript für die Datenbank (hier erzeugt, damit Windows-Zeilenenden keine Rolle spielen)
fs.writeFileSync('/s/rollen.sh', [
  '#!/bin/sh', 'set -e', '. /s/demo.env',
  'psql -v ON_ERROR_STOP=1 --username postgres <<SQL',
  "CREATE ROLE crm_owner LOGIN PASSWORD '$PG_OWNER_PW';",
  "CREATE ROLE crm_app LOGIN PASSWORD '$PG_APP_PW' NOBYPASSRLS;",
  'CREATE DATABASE crm OWNER crm_owner;', 'SQL', '',
].join('\n'));
const pw = fs.readFileSync(f, 'utf8').match(/SEED_PASSWORD=(\S+)/)[1];
console.log(`\n  Rapport CRM Demo: http://localhost:8080\n  Anmelden mit sme@example.com (Backoffice) oder vha@example.com (Berater)\n  Passwort: ${pw}\n`);
