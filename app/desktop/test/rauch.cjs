// Rauchtest für das Desktop-Programm, mit Server und Client auf einem Computer:
// Server einrichten, anmelden, Daten lesen · Client findet den Server, verbindet sich, sieht dieselben Daten,
// schreibt etwas, der Server sieht es · Server läuft ohne Fenster weiter · beenden, neu starten.
// Aufruf: node rauch.cjs <Programm> [App-Ordner] [weitere Startoptionen]     (braucht npm ci in app/desktop)
//   Windows, installiert:  node rauch.cjs "%LOCALAPPDATA%\Programs\rapport-crm-desktop\Rapport CRM.exe"
//   Aus dem Quellcode:     node rauch.cjs node_modules/electron/dist/electron . --no-sandbox
const { _electron } = require('playwright-core');
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const [programm, ...optionen] = process.argv.slice(2);
if (!programm || !fs.existsSync(programm)) { console.error(`Programm nicht gefunden: ${programm}`); process.exit(2); }

let ok = 0;
const fehler = [];
const laufend = []; // { e, pid, ordner, zu }: die PID gleich merken, nach dem Ende gibt Playwright sie nicht mehr her
let serverDaten = '';
const pruef = (name, gut, info = '') => {
  if (gut) ok++; else fehler.push(`${name} ${info}`);
  console.log(`${gut ? 'PASS' : 'FAIL'} ${name} ${info}`);
};
const ende = (datei, zeilen) => { try { return fs.readFileSync(path.join(serverDaten, datei), 'utf8').trim().split('\n').slice(-zeilen).join('\n'); } catch { return '(keine Datei)'; } };
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const APP = /^http:\/\/127\.0\.0\.1:\d+\//;

const startOptionen = (datenOrdner) => [...optionen, ...(datenOrdner ? [`--user-data-dir=${datenOrdner}`] : [])];
/** Programm starten. datenOrdner leer = normaler Ordner des Benutzers (Server), sonst eigener Ordner (Client). */
async function starten(datenOrdner = '') {
  const e = await _electron.launch({ executablePath: programm, args: startOptionen(datenOrdner), timeout: 120000 });
  const eintrag = { e, pid: e.process().pid, ordner: datenOrdner, zu: false };
  laufend.push(eintrag);
  e.on('close', () => { eintrag.zu = true; });
  // Dialoge würden den Test anhalten: Aufrufe nur merken. Die Firewall-Frage wird mit «Freigeben» beantwortet.
  await e.evaluate(({ dialog }) => {
    global.__dialoge = [];
    dialog.showMessageBox = async (...a) => { const o = a[a.length - 1]; global.__dialoge.push(o); return { response: /Firewall/.test(o.title ?? '') ? 0 : (o.buttons?.length ?? 1) - 1 }; };
    dialog.showErrorBox = (titel, text) => { global.__dialoge.push({ fehler: `${titel}: ${text}` }); };
  });
  eintrag.ordner = await e.evaluate(({ app }) => app.getPath('userData'));
  return e;
}
const dialoge = (e) => e.evaluate(() => global.__dialoge);
const ordner = (e) => e.evaluate(({ app }) => app.getPath('userData'));
const beenden = async (e) => { await e.evaluate(({ app }) => app.quit()).catch(() => {}); await e.waitForEvent('close', { timeout: 60000 }).catch(() => {}); };

/** Fenster mit dem CRM (nicht das Einrichtungsfenster) */
async function hauptFenster(e, ms) {
  const bis = Date.now() + ms;
  while (Date.now() < bis) {
    for (const w of e.windows()) if (APP.test(w.url())) return w;
    const hat = (await dialoge(e).catch(() => [])).find((d) => d.fehler);
    if (hat) throw new Error(hat.fehler);
    await warte(300);
  }
  throw new Error('Das Fenster mit dem CRM ist nicht erschienen.');
}
/** Einrichtungsfenster (erster Start) */
async function einrichtung(e) {
  const bis = Date.now() + 60000;
  while (Date.now() < bis) {
    for (const w of e.windows()) if (/einrichtung\.html/.test(w.url())) return w;
    await warte(200);
  }
  throw new Error('Das Einrichtungsfenster ist nicht erschienen.');
}
/** Aufruf der API aus dem Fenster heraus, wie es die Web-App macht */
const api = (w, methode, pfad, daten) => w.evaluate(async ([m, p, d]) => {
  const r = await fetch(p, { method: m, headers: { 'x-requested-with': 'crm', ...(d ? { 'content-type': 'application/json' } : {}) }, body: d ? JSON.stringify(d) : undefined });
  return { status: r.status, daten: await r.json().catch(() => null) };
}, [methode, pfad, daten]);
const holen = (w, pfad) => api(w, 'GET', pfad);

/** Auch nach einem Fehler bleibt nichts zurück: Programme, dann die Datenbank (sie läuft als eigener Prozess) */
async function aufraeumen() {
  for (const { e, pid, ordner, zu } of [...laufend].reverse()) {
    if (!zu) await Promise.race([beenden(e), warte(70000)]);
    try { if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); else process.kill(pid, 'SIGKILL'); } catch { /* schon beendet */ }
    try {
      const db = Number(fs.readFileSync(path.join(ordner, 'datenbank', 'postmaster.pid'), 'utf8').split('\n')[0]);
      if (db) { process.kill(db, 'SIGINT'); console.log(`Datenbank ${db} nachträglich gestoppt`); await warte(3000); }
    } catch { /* keine Datenbank mehr */ }
  }
}

(async () => {
  // ---------- Server ----------
  const t0 = Date.now();
  let server = await starten();
  serverDaten = await ordner(server);
  await (await einrichtung(server)).click('#server');
  let sw = await hauptFenster(server, 240000);
  pruef('Server: eingerichtet, Datenbank läuft, Fenster offen', true, `${Math.round((Date.now() - t0) / 1000)} s`);
  await sw.waitForSelector('input[type=password]', { timeout: 30000 });
  await warte(1500);
  const zugang = (await dialoge(server)).find((d) => /Passwort: \S+/.test(d.detail ?? ''));
  pruef('Server: Demo-Anmeldung wird gezeigt', !!zugang);
  pruef('Server: Adresse für andere PCs wird gezeigt', (await dialoge(server)).some((d) => /Adresse für andere PCs/.test(d.title ?? '')));
  const passwort = zugang.detail.match(/Passwort: (\S+)/)[1];
  const anmelden = async (w) => {
    await w.locator('input').first().fill('adm@example.com');
    await w.fill('input[type=password]', passwort);
    await w.keyboard.press('Enter');
    await w.waitForSelector('text=Startseite', { timeout: 20000 }).catch(() => {});
    return holen(w, '/api/me');
  };
  pruef('Server: Anmeldung', (await anmelden(sw)).daten?.user?.visum === 'ADM');
  const kandidaten = (await holen(sw, '/api/liste/kandidaten')).daten;
  pruef('Server: Testdaten aus der eingebauten Datenbank', Array.isArray(kandidaten) && kandidaten.length === 5, `${kandidaten?.length} Kandidaten`);
  pruef('Server: Fenstertitel', (await sw.title()) === 'Rapport CRM');
  const netz = Object.values(os.networkInterfaces()).flat().find((n) => n && n.family === 'IPv4' && !n.internal)?.address;
  const port = new URL(sw.url()).port;
  pruef('Server: im Netz erreichbar (nicht nur auf diesem PC)', !!netz && await fetch(`http://${netz}:${port}/api/health`, { signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false), `${netz}:${port}`);
  if (process.platform === 'win32') {
    const regel = spawnSync('netsh', ['advfirewall', 'firewall', 'show', 'rule', 'name=Rapport CRM Server', 'verbose'], { encoding: 'utf8' });
    const text = `${regel.stdout}`;
    pruef('Server: Firewall-Freigabe eingetragen (nur eigenes Netz)', regel.status === 0 && text.includes('47311') && text.includes('47312') && /LocalSubnet/i.test(text), text.replace(/\s+/g, ' ').slice(0, 300));
    pruef('Server: Firewall-Frage wurde gezeigt', (await dialoge(server)).some((d) => /Firewall/.test(d.title ?? '')));
  }

  // ---------- Client (zweites Programm mit eigenem Datenordner) ----------
  const clientOrdner = fs.mkdtempSync(path.join(os.tmpdir(), 'rapport-client-'));
  let client = await starten(clientOrdner);
  pruef('Client: eigener Datenordner', (await ordner(client)) !== serverDaten);
  const ew = await einrichtung(client);
  await ew.click('#client');
  await ew.waitForSelector('[data-server]', { timeout: 20000 });
  pruef('Client: findet den Server im Netz (genau 1 Eintrag)', (await ew.locator('[data-server]').count()) === 1, await ew.locator('[data-server]').first().innerText().then((t) => t.replace(/\s+/g, ' ')));
  await ew.locator('[data-server]').first().click();
  let cw = await hauptFenster(client, 60000);
  pruef('Client: Fenster arbeitet über diesen PC (sichere Adresse)', APP.test(cw.url()) && cw.url() !== sw.url(), cw.url());
  pruef('Client: keine eigene Datenbank', !fs.existsSync(path.join(clientOrdner, 'datenbank')));
  await cw.waitForSelector('input[type=password]', { timeout: 30000 });
  pruef('Client: Anmeldung mit dem Passwort des Servers', (await anmelden(cw)).daten?.user?.visum === 'ADM');
  const beimClient = (await holen(cw, '/api/liste/kandidaten')).daten;
  pruef('Client: sieht dieselben Kandidaten', JSON.stringify(beimClient) === JSON.stringify(kandidaten));
  pruef('Client: Zwischenablage geht (sichere Adresse)', await cw.evaluate(() => window.isSecureContext));

  // Schreiben am Client, lesen am Server: eine Datenbank
  const marke = `Rauchtest ${Date.now()}`;
  const id = kandidaten[0].id;
  const geschrieben = await api(cw, 'POST', '/api/aktivitaet', { art: 'Sonstiges', datum: new Date().toISOString(), kurzinfo: marke, candidateId: id });
  pruef('Client: schreibt in die Datenbank des Servers', geschrieben.status === 200 && !!geschrieben.daten?.id, `Status ${geschrieben.status}`);
  pruef('Server: sieht den Eintrag des Clients', JSON.stringify((await holen(sw, `/api/kandidat/${id}/history`)).daten).includes(marke));
  await api(sw, 'DELETE', `/api/aktivitaet/${geschrieben.daten?.id}`);
  pruef('Client: Eintrag ist nach dem Löschen am Server weg', !JSON.stringify((await holen(cw, `/api/kandidat/${id}/history`)).daten).includes(marke));

  // ---------- Server ohne Fenster ----------
  await sw.close();
  await warte(1500);
  pruef('Server: läuft weiter, wenn das Fenster zu ist', (await holen(cw, '/api/me')).status === 200);
  // Programm nochmals starten: das laufende zeigt sein Fenster wieder
  const wieder = server.waitForEvent('window', { timeout: 30000 });
  spawnSync(programm, startOptionen(''), { timeout: 30000, stdio: 'ignore' });
  pruef('Server: erneuter Start zeigt das Fenster wieder', !!(await wieder.catch(() => null)));
  await beenden(client);

  // ---------- Beenden und neu starten ----------
  await beenden(server);
  await warte(2000);
  pruef('Server: Datenbank beim Beenden gestoppt', !fs.existsSync(path.join(serverDaten, 'datenbank', 'postmaster.pid')));
  server = await starten();
  sw = await hauptFenster(server, 120000);
  await warte(2500);
  pruef('Server, zweiter Start: keine Einrichtung mehr, Daten und Anmeldung bleiben', (await holen(sw, '/api/me')).status === 200);
  // Der Server hat eine neue Adresse bekommen: Der Client hat noch die alte und findet ihn über die Kennung wieder
  const datei = path.join(clientOrdner, 'einstellung.json');
  const gemerkt = JSON.parse(fs.readFileSync(datei, 'utf8'));
  fs.writeFileSync(datei, JSON.stringify({ ...gemerkt, adresse: 'http://127.0.0.1:9' }));
  client = await starten(clientOrdner);
  cw = await hauptFenster(client, 60000);
  await warte(2000);
  pruef('Client, zweiter Start: findet den Server unter neuer Adresse, Anmeldung bleibt', (await holen(cw, '/api/me')).status === 200, JSON.parse(fs.readFileSync(datei, 'utf8')).adresse);
  await beenden(client);

  // Zweiter Client: Adresse von Hand eingeben
  const handOrdner = fs.mkdtempSync(path.join(os.tmpdir(), 'rapport-hand-'));
  client = await starten(handOrdner);
  const hw = await einrichtung(client);
  await hw.click('#client');
  await hw.fill('#adresse', 'kein-solcher-rechner.invalid');
  await hw.click('#hand button');
  await hw.waitForFunction(() => document.getElementById('fehler').textContent !== '', null, { timeout: 30000 }).catch(() => {});
  pruef('Client: falsche Adresse gibt eine verständliche Meldung', /antwortet kein Rapport CRM/.test(await hw.locator('#fehler').innerText()));
  await hw.fill('#adresse', '127.0.0.1');
  await hw.click('#hand button');
  cw = await hauptFenster(client, 60000);
  await cw.waitForSelector('input[type=password]', { timeout: 30000 });
  pruef('Client: Adresse von Hand verbindet', (await holen(cw, '/api/health')).daten?.ok === true);
  await beenden(client);

  // Absturz: Das Hauptprogramm wird hart beendet. Der nächste Start muss trotzdem gehen.
  const hart = laufend.find((x) => x.e === server);
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(hart.pid), '/F'], { stdio: 'ignore' }); else process.kill(hart.pid, 'SIGKILL');
  await warte(4000);
  server = await starten();
  sw = await hauptFenster(server, 120000);
  await warte(2000);
  pruef('Server: startet nach einem Absturz wieder', (await holen(sw, '/api/me')).status === 200);
  await beenden(server);
  await warte(2000);
  pruef('Server: Datenbank am Schluss gestoppt', !fs.existsSync(path.join(serverDaten, 'datenbank', 'postmaster.pid')));
})().catch((x) => { fehler.push(`Abbruch: ${x.message}`); }).finally(async () => {
  await aufraeumen();
  const sortierung = /provider:\s+icu/.test(ende('protokoll.log', 400)) ? 'deutsch (ICU)' : 'einfach (C)';
  // Windows: Zustand der Firewall und alle Regeln für das Programm (zeigt, ob Windows selbst Sperren angelegt hat)
  let firewall = '';
  if (process.platform === 'win32') {
    const ps = (befehl) => `${spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', befehl], { encoding: 'utf8', timeout: 60000 }).stdout ?? ''}`.trim().replace(/\s+/g, ' ');
    firewall = ` Firewall an: ${ps("(Get-NetFirewallProfile | ForEach-Object { $_.Name + '=' + $_.Enabled }) -join ','")}. Regeln: ${ps(`(Get-NetFirewallApplicationFilter -Program '${programm.replace(/'/g, "''")}' -ErrorAction SilentlyContinue | Get-NetFirewallRule | ForEach-Object { $_.DisplayName + '/' + $_.Action + '/' + $_.Direction }) -join ','`)}.`;
  }
  console.log(`\n${ok} PASS, ${fehler.length} FAIL. Sortierung der Datenbank: ${sortierung}.${firewall}`);
  if (fehler.length) {
    const bericht = `${fehler.join('\n')}\n${firewall}\n--- protokoll.log ---\n${ende('protokoll.log', 40)}\n--- datenbank.log ---\n${ende('datenbank.log', 25)}`;
    console.log(bericht);
    // GitHub zeigt diese Zeile als Fehlermeldung beim Lauf an
    if (process.env.GITHUB_ACTIONS) console.log(`::error title=Rauchtest Desktop::${bericht.replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A')}`);
  } else if (process.env.GITHUB_ACTIONS) {
    console.log(`::notice title=Rauchtest Desktop::${ok} Prüfungen bestanden (Server und Client). Sortierung der Datenbank: ${sortierung}.${firewall}`);
  }
  process.exit(fehler.length ? 1 : 0);
});
