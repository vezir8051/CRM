// Rauchtest für das Desktop-Programm: starten, anmelden, Daten lesen, beenden, neu starten.
// Aufruf: node rauch.cjs <Programm> [App-Ordner] [weitere Startoptionen]     (braucht npm ci in app/desktop)
//   Windows, installiert:  node rauch.cjs "%LOCALAPPDATA%\Programs\rapport-crm-desktop\Rapport CRM.exe"
//   Aus dem Quellcode:     node rauch.cjs node_modules/electron/dist/electron . --no-sandbox
const { _electron } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const [programm, ...optionen] = process.argv.slice(2);
if (!programm || !fs.existsSync(programm)) { console.error(`Programm nicht gefunden: ${programm}`); process.exit(2); }

let ok = 0;
const fehler = [];
let datenOrdner = '';
const pruef = (name, gut, info = '') => {
  if (gut) ok++; else fehler.push(`${name} ${info}`);
  console.log(`${gut ? 'PASS' : 'FAIL'} ${name} ${info}`);
};
const ende = (datei, zeilen) => { try { return fs.readFileSync(path.join(datenOrdner, datei), 'utf8').trim().split('\n').slice(-zeilen).join('\n'); } catch { return '(keine Datei)'; } };

async function starten() {
  const e = await _electron.launch({ executablePath: programm, args: optionen, timeout: 120000 });
  // Dialoge würden den Test anhalten: Aufrufe nur merken
  await e.evaluate(({ dialog }) => {
    global.__dialoge = [];
    dialog.showMessageBox = async (_f, o) => { global.__dialoge.push(o); return { response: 1 }; };
    dialog.showErrorBox = (titel, text) => { global.__dialoge.push({ fehler: `${titel}: ${text}` }); };
  });
  datenOrdner = await e.evaluate(({ app }) => app.getPath('userData'));
  const w = await e.firstWindow();
  return { e, w };
}
const dialoge = (e) => e.evaluate(() => global.__dialoge);
const beenden = async (e) => { await e.evaluate(({ app }) => app.quit()).catch(() => {}); await e.waitForEvent('close', { timeout: 60000 }).catch(() => {}); };

(async () => {
  const t0 = Date.now();
  let { e, w } = await starten();
  await w.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\//, { timeout: 240000 }).catch(() => {});
  const startFehler = (await dialoge(e)).find((d) => d.fehler);
  pruef('Erster Start: Datenbank eingerichtet, Programm offen', /^http:\/\/127\.0\.0\.1/.test(w.url()) && !startFehler, startFehler ? startFehler.fehler : `${Math.round((Date.now() - t0) / 1000)} s`);
  if (fehler.length) throw new Error('Start fehlgeschlagen');

  await w.waitForSelector('input[type=password]', { timeout: 30000 });
  await w.waitForTimeout(1500);
  const zugang = (await dialoge(e)).find((d) => /Passwort: \S+/.test(d.detail ?? ''));
  pruef('Demo-Anmeldung wird gezeigt', !!zugang);
  const passwort = zugang.detail.match(/Passwort: (\S+)/)[1];
  await w.locator('input').first().fill('adm@example.com');
  await w.fill('input[type=password]', passwort);
  await w.keyboard.press('Enter');
  await w.waitForSelector('text=Startseite', { timeout: 20000 }).catch(() => {});
  const ich = await w.evaluate(() => fetch('/api/me').then((r) => r.json()));
  pruef('Anmeldung', ich?.user?.visum === 'ADM', JSON.stringify(ich).slice(0, 60));
  const kandidaten = await w.evaluate(() => fetch('/api/liste/kandidaten').then((r) => r.json()));
  pruef('Testdaten aus der eingebauten Datenbank', Array.isArray(kandidaten) && kandidaten.length === 5, `${kandidaten.length} Kandidaten`);
  const umlaut = await w.evaluate(() => fetch('/api/liste/kunden').then((r) => r.status));
  pruef('Kundenliste', umlaut === 200);
  pruef('Fenstertitel', (await w.title()) === 'Rapport CRM');

  await beenden(e);
  await new Promise((r) => setTimeout(r, 2000));
  pruef('Datenbank beim Beenden gestoppt', !fs.existsSync(path.join(datenOrdner, 'datenbank', 'postmaster.pid')));

  ({ e, w } = await starten());
  await w.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\//, { timeout: 120000 }).catch(() => {});
  await w.waitForTimeout(2500);
  const nochDa = await w.evaluate(() => fetch('/api/me').then((r) => r.status)).catch((x) => String(x));
  pruef('Zweiter Start: Daten und Anmeldung bleiben', nochDa === 200, `Status ${nochDa}`);
  await beenden(e);
})().catch((x) => { fehler.push(`Abbruch: ${x.message}`); }).finally(() => {
  const sortierung = /provider:\s+icu/.test(ende('protokoll.log', 400)) ? 'deutsch (ICU)' : 'einfach (C)';
  console.log(`\n${ok} PASS, ${fehler.length} FAIL. Sortierung der Datenbank: ${sortierung}`);
  if (fehler.length) {
    const bericht = `${fehler.join('\n')}\n--- protokoll.log ---\n${ende('protokoll.log', 40)}\n--- datenbank.log ---\n${ende('datenbank.log', 25)}`;
    console.log(bericht);
    // GitHub zeigt diese Zeile als Fehlermeldung beim Lauf an
    if (process.env.GITHUB_ACTIONS) console.log(`::error title=Rauchtest Desktop::${bericht.replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A')}`);
  } else if (process.env.GITHUB_ACTIONS) {
    console.log(`::notice title=Rauchtest Desktop::${ok} Prüfungen bestanden. Sortierung der Datenbank: ${sortierung}`);
  }
  process.exit(fehler.length ? 1 : 0);
});
