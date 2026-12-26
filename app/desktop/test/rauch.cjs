// Rauchtest für das Desktop-Programm, mit Server und Clients auf einem Computer:
// Server einrichten, anmelden, Daten lesen · Client findet den Server, sieht dieselben Daten, schreibt, der Server
// sieht es · Sicherung erstellen, einspielen, Speicherort der Daten ändern · Server läuft ohne Fenster weiter ·
// Server weg und wieder da · neue Adresse · Absturz · Datenordner fehlt · beenden.
// Aufruf: node rauch.cjs <Programm> [App-Ordner] [weitere Startoptionen]     (braucht npm ci in app/desktop)
//   Windows, installiert:  node rauch.cjs "%LOCALAPPDATA%\Programs\rapport-crm-desktop\Rapport CRM.exe"
//   Aus dem Quellcode:     node rauch.cjs node_modules/electron/dist/electron . --no-sandbox
// Der Test arbeitet in eigenen Ordnern (nicht in den Daten des Benutzers) und räumt sie am Schluss weg.
// Unter Windows legt er die Firewall-Freigabe «Rapport CRM Server» für das Programm an (Administrator-Abfrage).
const { _electron } = require('playwright-core');
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const [programm, ...optionen] = process.argv.slice(2);
if (!programm || !fs.existsSync(programm)) { console.error(`Programm nicht gefunden: ${programm}`); process.exit(2); }

// Ordnername mit Leerzeichen: wie der echte Datenordner «Rapport CRM»
// Windows ohne RUNNER_TEMP: im Benutzerordner (im Temp-Ordner von Windows darf die Datenbank nicht liegen)
const basis = fs.mkdtempSync(path.join(process.env.RUNNER_TEMP || (process.platform === 'win32' ? os.homedir() : os.tmpdir()), 'rapport test-'));
const serverOrdner = path.join(basis, 'server');
const clientOrdner = path.join(basis, 'client');
const handOrdner = path.join(basis, 'hand');
const sicherungOrdner = path.join(basis, 'sicherung');
const umzugOrdner = path.join(basis, 'umzug');
const neuerPc = path.join(basis, 'neuer pc');
let dbPfad = path.join(serverOrdner, 'datenbank'); // ändert sich mit dem Umzug der Daten

let ok = 0;
const fehler = [];
const laufend = []; // { e, pid, ordner, zu }
const pruef = (name, gut, info = '') => {
  if (gut) ok++; else fehler.push(`${name} ${info}`);
  console.log(`${gut ? 'PASS' : 'FAIL'} ${name} ${info}`);
};
const ende = (datei, zeilen, ordner = serverOrdner) => { try { return fs.readFileSync(path.join(ordner, datei), 'utf8').trim().split('\n').slice(-zeilen).map((z) => z.slice(0, 200)).join('\n'); } catch { return '(keine Datei)'; } };
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const APP = /^http:\/\/127\.0\.0\.1:\d+\//;
const ps = (befehl) => `${spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', befehl], { encoding: 'utf8', timeout: 60000 }).stdout ?? ''}`.trim().replace(/\s+/g, ' ');
/** Windows: alle Firewall-Regeln für das Programm, z. B. «Rapport CRM Server/Allow/Inbound,…» (sprachunabhängig) */
const firewallRegeln = () => ps(`(Get-NetFirewallApplicationFilter -Program '${programm.replace(/'/g, "''")}' -ErrorAction SilentlyContinue | Get-NetFirewallRule | ForEach-Object { $_.DisplayName + '/' + $_.Action + '/' + $_.Direction }) -join ','`);

const startOptionen = (ordner) => [...optionen, `--user-data-dir=${ordner}`];
/** Programm mit eigenem Datenordner starten */
async function starten(ordner, firewall = 0) {
  fs.mkdirSync(ordner, { recursive: true });
  const e = await _electron.launch({ executablePath: programm, args: startOptionen(ordner), timeout: 120000 });
  const eintrag = { e, pid: 0, ordner, zu: false };
  laufend.push(eintrag);
  e.on('close', () => { eintrag.zu = true; });
  // Die echte Nummer des Hauptprogramms (unter Windows startet Playwright es über eine Hülle)
  eintrag.pid = await e.evaluate(() => process.pid);
  // Dialoge würden den Test anhalten: Aufrufe nur merken. Antwort: der letzte Knopf (Schliessen, Abbrechen, Beenden),
  // ausser bei der Firewall-Frage (steuerbar, Vorgabe «Freigeben») und bei «Server unter neuer Adresse» (verbinden).
  await e.evaluate(({ dialog }, antwortFirewall) => {
    global.__dialoge = [];
    global.__firewall = antwortFirewall;
    global.__antwort = {}; // Titel der Rückfrage → Nummer des Knopfs
    global.__vorAntwort = {}; // Titel der Rückfrage → was geschieht, während sie offen ist
    global.__auswahl = []; // Antworten auf «Ordner wählen» und «Datei wählen», der Reihe nach
    dialog.showMessageBox = async (...a) => {
      const o = a[a.length - 1];
      global.__dialoge.push(o);
      // Zeit, damit der Test die Meldung lesen kann (danach beendet sich das Programm)
      if (o.type === 'error' || /Wirklich ohne|Testdaten der Demo|wird verschlüsselt/.test(o.message ?? '')) await new Promise((r) => setTimeout(r, 3000));
      if (/Firewall/.test(o.title ?? '')) return { response: global.__firewall };
      if (/neuer Adresse/.test(o.title ?? '')) return { response: 0 };
      const vorher = [o.message, o.title].map((x) => global.__vorAntwort[x]).find(Boolean);
      if (vorher) await vorher();
      const bekannt = [o.message, o.title].find((x) => x in global.__antwort);
      if (bekannt !== undefined) return { response: global.__antwort[bekannt] };
      return { response: (o.buttons?.length ?? 1) - 1 };
    };
    dialog.showOpenDialog = async () => {
      const pfad = global.__auswahl.shift();
      return pfad ? { canceled: false, filePaths: [pfad] } : { canceled: true, filePaths: [] };
    };
    dialog.showErrorBox = (titel, text) => { global.__dialoge.push({ fehler: `${titel}: ${text}` }); };
  }, firewall);
  const echt = await e.evaluate(({ app }) => app.getPath('userData'));
  if (fs.realpathSync.native(echt) !== fs.realpathSync.native(ordner)) throw new Error(`Datenordner ist ${echt}, erwartet ${ordner}`);
  return e;
}
const dialoge = (e) => e.evaluate(() => global.__dialoge);
const beenden = async (e) => { await e.evaluate(({ app }) => app.quit()).catch(() => {}); await e.waitForEvent('close', { timeout: 60000 }).catch(() => {}); };
/** Auf einen Dialog warten (statt fest zu schlafen) */
async function warteDialog(e, treffer, ms = 20000) {
  for (const bis = Date.now() + ms; ;) {
    const d = (await dialoge(e).catch(() => [])).find(treffer);
    if (d || Date.now() > bis) return d;
    await warte(200);
  }
}
/** Warten, bis eine Prüfung stimmt (statt fest zu schlafen) */
async function bis(pruefung, ms = 20000) {
  for (const schluss = Date.now() + ms; ;) {
    const wert = await pruefung().catch(() => undefined);
    if (wert || Date.now() > schluss) return wert;
    await warte(300);
  }
}

// Erfundene Konten (nur für diesen Test): das eigene Konto der ersten Einrichtung, ein zweiter Benutzer, das Konto eines Ersatz-PCs
const KONTO = { firma: 'Rauchtest Personal AG (Test)', name: 'Rita Chef (Test)', visum: 'RCH', email: 'chef@example.com', passwort: 'Rauchtest-Passwort-1' };
const ZWEI = { name: 'Zora Zweite (Test)', visum: 'ZZW', email: 'zweite@example.com', passwort: 'Zweites-Passwort-22' };
const ERSATZ = { firma: 'Ersatz AG (Test)', name: 'Erik Ersatz (Test)', visum: 'EER', email: 'ersatz@example.com', passwort: 'Ersatz-Passwort-333' };
let kontoGeprueft = false;
const angelegt = new WeakSet(); // Fenster «Firma und eigenes Konto», die schon ausgefüllt sind

/** Erste Einrichtung auf leerer Datenbank: Fenster «Firma und eigenes Konto» ausfüllen. Beim ersten Mal mit Prüfungen. */
async function kontoAnlegen(w, k) {
  await w.waitForSelector('#firma', { timeout: 20000 });
  const fehlerText = () => w.locator('#fehler').innerText();
  if (!kontoGeprueft) {
    kontoGeprueft = true;
    pruef('Erste Einrichtung: Fenster «Firma und eigenes Konto» erscheint, Filiale ist vorbelegt', (await w.inputValue('#filiale')) === 'Hauptsitz' && (await w.inputValue('#firma')) === '');
    await w.click('#anlegen');
    pruef('Erste Einrichtung: ohne Angaben wird nichts angelegt', /Namen der Firma/.test(await fehlerText()), await fehlerText());
    await w.fill('#firma', k.firma);
    await w.fill('#name', 'Vera Hartmann');
    pruef('Erste Einrichtung: Kürzel wird aus dem Namen vorgeschlagen', (await w.inputValue('#visum')) === 'VHA', await w.inputValue('#visum'));
    await w.fill('#email', k.email);
    await w.fill('#passwort', 'zu-kurz');
    await w.fill('#nochmal', 'zu-kurz');
    await w.click('#anlegen');
    pruef('Erste Einrichtung: kurzes Passwort wird abgelehnt', /mindestens 12 Zeichen/.test(await fehlerText()), await fehlerText());
    await w.fill('#passwort', k.passwort);
    await w.fill('#nochmal', `${k.passwort}x`);
    await w.click('#anlegen');
    pruef('Erste Einrichtung: ungleiche Passwörter werden abgelehnt', /nicht gleich/.test(await fehlerText()), await fehlerText());
    // Am Fenster vorbei: Das Hauptprogramm prüft selbst (ungültige E-Mail), die Meldung nennt das Passwort nicht
    const direktFehler = await w.evaluate((x) => window.rapport.anlegen(x), { firma: k.firma, filiale: 'Hauptsitz', name: k.name, visum: k.visum, email: 'keine-adresse', passwort: k.passwort });
    pruef('Erste Einrichtung: das Programm prüft die Angaben selbst nochmals', /E-Mail ist ungültig/.test(direktFehler) && !direktFehler.includes(k.passwort), direktFehler);
  }
  await w.fill('#firma', k.firma);
  await w.fill('#name', k.name);
  await w.fill('#visum', k.visum);
  await w.fill('#email', k.email);
  await w.fill('#passwort', k.passwort);
  await w.fill('#nochmal', k.passwort);
  await w.click('#anlegen');
}

/** Fenster mit dem CRM (nicht das Einrichtungsfenster). Ein Fehler-Dialog des Programms bricht ab.
 *  Ist die Datenbank leer, füllt der Test unterwegs das Fenster «Firma und eigenes Konto» aus. */
async function hauptFenster(e, ms, konto = KONTO) {
  for (const schluss = Date.now() + ms; ;) {
    const w = e.windows().find((x) => APP.test(x.url()));
    if (w) return w;
    const kw = e.windows().find((x) => /konto\.html/.test(x.url()));
    if (kw && !angelegt.has(kw)) { angelegt.add(kw); await kontoAnlegen(kw, konto); }
    const f = (await dialoge(e).catch(() => [])).find((d) => d.fehler || d.type === 'error');
    if (f) throw new Error(f.fehler ?? `${f.message}: ${f.detail}`);
    if (Date.now() > schluss) throw new Error(`Das Fenster mit dem CRM ist nicht erschienen. Offen: ${e.windows().map((x) => x.url().slice(0, 60)).join(', ') || 'nichts'}`);
    await warte(300);
  }
}
/** Einrichtungsfenster (erster Start) */
async function einrichtung(e) {
  const w = await bis(async () => e.windows().find((x) => /einrichtung\.html/.test(x.url())), 60000);
  if (!w) throw new Error('Das Einrichtungsfenster ist nicht erschienen.');
  return w;
}
/** Einen schon eingerichteten Server neu starten, aber über das Einrichtungsfenster: Dort wartet das Programm, bis der
 *  Test «Dieser PC ist der Server» anklickt (wahl). So stehen die Antworten des Tests auf Rückfragen sicher bereit,
 *  bevor das Programm beim Start etwas fragt (Firewall ohne Freigabe, Testdaten der Demo). Ohne diesen Umweg zeigt das
 *  Programm die Frage manchmal, bevor der Test antworten kann, und wartet dann für immer. */
async function startenMitWahl(ordner, firewall = 0) {
  const datei = path.join(ordner, 'einstellung.json');
  const e0 = JSON.parse(fs.readFileSync(datei, 'utf8'));
  delete e0.art;
  fs.writeFileSync(datei, JSON.stringify(e0));
  const e = await starten(ordner, firewall);
  const fenster = await einrichtung(e);
  return { e, wahl: () => fenster.click('#server') };
}
/** Aufruf der API aus dem Fenster heraus, wie es die Web-App macht */
const api = (w, methode, pfad, daten) => w.evaluate(async ([m, p, d]) => {
  const r = await fetch(p, { method: m, headers: { 'x-requested-with': 'crm', ...(d ? { 'content-type': 'application/json' } : {}) }, body: d ? JSON.stringify(d) : undefined });
  return { status: r.status, daten: await r.json().catch(() => null) };
}, [methode, pfad, daten]).catch((x) => ({ status: 0, daten: null, fehler: x.message }));
const holen = (w, pfad) => api(w, 'GET', pfad);
const direkt = (url) => fetch(url, { signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false);
const dbGestoppt = () => bis(async () => !fs.existsSync(path.join(dbPfad, 'postmaster.pid')), 15000);

/** Fenster «Daten und Sicherung» über das Menü öffnen */
async function datenFenster(e) {
  await e.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('daten').click());
  const w = await bis(async () => e.windows().find((x) => /daten\.html/.test(x.url())), 20000);
  if (!w) throw new Error('Das Fenster «Daten und Sicherung» ist nicht erschienen.');
  await w.waitForFunction(() => document.getElementById('datenOrdner').textContent !== '', null, { timeout: 20000 });
  return w;
}
/** Fenster «Verbundene PCs» über das Menü öffnen (nur als Administration) */
async function pcsFenster(e) {
  await e.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('pcs').click());
  const w = await bis(async () => e.windows().find((x) => /pcs\.html/.test(x.url())), 20000);
  if (!w) throw new Error('Das Fenster «Verbundene PCs» ist nicht erschienen.');
  await w.waitForSelector('#neu', { timeout: 20000 });
  return w;
}
/** Am Server einen Code für einen neuen PC holen (Fenster «Verbundene PCs») */
async function codeHolen(pw) {
  await pw.click('#neu');
  await pw.waitForSelector('#mitCode:not([hidden])', { timeout: 30000 });
  return pw.locator('#code').innerText();
}
/** Im Einrichtungsfenster einen Code eintippen. Antwort: Fehlertext, oder '' wenn das Fenster sich schliesst (verbunden) */
async function codeTippen(w, code) {
  await w.fill('#codeFeld', code);
  await w.evaluate(() => { document.getElementById('codeFehler').textContent = ''; });
  await w.click('#codeKnopf');
  for (const ende = Date.now() + 40000; Date.now() < ende;) {
    if (w.isClosed()) return '';
    const text = await w.locator('#codeFehler').innerText().catch(() => null);
    if (text === null) return '';
    if (text) return text;
    await warte(200);
  }
  return '(keine Antwort)';
}
/** Im Fenster «Daten und Sicherung» etwas auslösen und auf die Meldung warten. auswahl: Antwort auf den Auswahldialog. */
async function imFenster(e, w, aktion, { auswahl, ms = 30000 } = {}) {
  await w.evaluate(() => { const m = document.getElementById('meldung'); m.textContent = ''; m.className = ''; });
  if (auswahl) await e.evaluate((_, p) => { global.__auswahl = [p]; }, auswahl);
  await aktion();
  const fertig = await w.waitForFunction(() => document.getElementById('meldung').className !== '', null, { timeout: ms }).then(() => true, () => false);
  return w.evaluate((f) => { const m = document.getElementById('meldung'); return { text: m.textContent, gut: m.className === 'gut', fertig: f }; }, fertig);
}
/** Umbenennen mit Geduld: Windows gibt Dateien nach dem Stopp der Datenbank manchmal spät frei */
async function umbenennen(von, nach) {
  for (let i = 0; ; i++) {
    try { return fs.renameSync(von, nach); } catch (x) {
      if (i >= 40 || !['EPERM', 'EACCES', 'EBUSY'].includes(x.code)) throw x;
      await warte(250);
    }
  }
}
const antwort = (e, titel, knopf) => e.evaluate((_, [t, k]) => { if (k === null) delete global.__antwort[t]; else global.__antwort[t] = k; }, [titel, knopf]);

/** Auch nach einem Fehler bleibt nichts zurück: Programme, dann die Datenbank (sie läuft als eigener Prozess) */
async function aufraeumen() {
  for (const x of [...laufend].reverse()) {
    if (!x.zu) await Promise.race([beenden(x.e), warte(70000)]);
    // Nur beenden, was noch läuft: Alte Nummern vergibt das System neu
    if (!x.zu && x.pid) { try { if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(x.pid), '/T', '/F'], { stdio: 'ignore' }); else process.kill(x.pid, 'SIGKILL'); } catch { /* schon beendet */ } }
  }
  for (const ort of new Set([path.join(serverOrdner, 'datenbank'), path.join(umzugOrdner, 'Rapport CRM Daten', 'datenbank'), path.join(neuerPc, 'datenbank'), dbPfad])) {
    try {
      const db = Number(fs.readFileSync(path.join(ort, 'postmaster.pid'), 'utf8').split('\n')[0]);
      if (db) { process.kill(db, 'SIGINT'); console.log(`Datenbank ${db} nachträglich gestoppt`); await warte(3000); }
    } catch { /* keine Datenbank mehr */ }
  }
}

(async () => {
  const netz = Object.values(os.networkInterfaces()).flat().find((n) => n && n.family === 'IPv4' && !n.internal)?.address;
  let server;
  let sw;

  // ---------- Port besetzt: klare Meldung mit Weg zurück zur Auswahl, noch bevor etwas eingerichtet wird ----------
  const besetzt = require('net').createServer((c) => c.destroy());
  await new Promise((r) => besetzt.listen(47311, '127.0.0.1', r));
  server = await starten(path.join(basis, 'besetzt'));
  await server.evaluate(() => { global.__firewall = 1; });
  await (await einrichtung(server)).click('#server');
  const meldung = await warteDialog(server, (d) => d.type === 'error', 30000);
  pruef('Port besetzt: verständliche Meldung mit «Verbindung ändern»', !!meldung && /schon belegt/.test(meldung.detail) && meldung.buttons.includes('Verbindung ändern'), meldung?.detail?.slice(0, 60));
  pruef('Port besetzt: nichts eingerichtet', !fs.existsSync(path.join(basis, 'besetzt', 'datenbank')) && !fs.existsSync(path.join(basis, 'besetzt', 'schluessel')));
  await server.waitForEvent('close', { timeout: 30000 }).catch(() => {});
  await new Promise((r) => besetzt.close(r));

  // ---------- Beenden mitten in der Einrichtung: nichts Halbes bleibt zurück ----------
  server = await starten(serverOrdner);
  await server.evaluate(() => { global.__firewall = 1; });
  await (await einrichtung(server)).click('#server');
  await bis(async () => fs.existsSync(`${path.join(serverOrdner, 'datenbank')}.neu`) || fs.existsSync(path.join(serverOrdner, 'datenbank')), 60000);
  await beenden(server);
  pruef('Abbruch beim Einrichten: keine laufende Datenbank, kein Passwort in einer Datei',
    !fs.existsSync(path.join(serverOrdner, 'datenbank', 'postmaster.pid')) && !fs.existsSync(path.join(serverOrdner, 'pw.tmp')));
  fs.rmSync(path.join(serverOrdner, 'einstellung.json'), { force: true }); // der nächste Start fragt wieder

  // ---------- Windows: Firewall-Freigabe auf «Später» ----------
  if (process.platform === 'win32') {
    server = await starten(serverOrdner);
    const ew0 = await einrichtung(server);
    await server.evaluate(() => { global.__firewall = 1; });
    await ew0.click('#server');
    sw = await hauptFenster(server, 240000);
    pruef('Ohne Freigabe: Hinweis, dass sich die anderen PCs noch nicht verbinden können', !!(await warteDialog(server, (d) => /noch nicht verbinden/.test(d.message ?? ''))));
    pruef('Ohne Freigabe: Programm läuft auf diesem PC', await direkt(`${new URL(sw.url()).origin}/api/health`));
    pruef('Ohne Freigabe: im Netz nicht erreichbar', !!netz && !(await direkt(`http://${netz}:47311/api/health`)), `${netz}`);
    pruef('Ohne Freigabe: Windows hat keine Regel angelegt', firewallRegeln() === '', firewallRegeln());
    const zu = server.waitForEvent('close', { timeout: 60000 }).then(() => true, () => false);
    await sw.close();
    pruef('Ohne Freigabe: Fenster zu beendet das Programm (kein Server im Hintergrund)', await zu);
    await dbGestoppt();
    // Auswahl löschen: Der nächste Start fragt wieder. Die Datenbank bleibt (wie nach einem Update von Version 0.1.0).
    fs.rmSync(path.join(serverOrdner, 'einstellung.json'));
  }

  // ---------- Server ----------
  const t0 = Date.now();
  server = await starten(serverOrdner);
  await (await einrichtung(server)).click('#server');
  sw = await hauptFenster(server, 240000);
  pruef('Server: eingerichtet, Datenbank läuft, Fenster offen', true, `${Math.round((Date.now() - t0) / 1000)} s`);
  await sw.waitForSelector('input[type=password]', { timeout: 30000 });
  // «Daten und Sicherung» ist nur für die Administration: Ohne Anmeldung öffnet sich das Fenster nicht
  const datenKlick = (e) => e.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('daten').click());
  const datenOffen = (e) => e.windows().some((x) => /daten\.html/.test(x.url()));
  const nurAdmin = (e, treffer = () => true) => warteDialog(e, (d) => d.message === 'Nur für die Administration' && treffer(d), 15000);
  await bis(async () => server.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('daten').enabled), 30000);
  await datenKlick(server);
  const ohneAnmeldung = await nurAdmin(server);
  await warte(1500);
  pruef('Daten und Sicherung: ohne Anmeldung öffnet sich das Fenster nicht, die Meldung sagt warum', !!ohneAnmeldung && /Administration.*anmelden/.test(ohneAnmeldung.detail) && !datenOffen(server), ohneAnmeldung?.detail?.slice(0, 80));
  pruef('Server: Adresse für andere PCs wird gezeigt', !!(await warteDialog(server, (d) => /Adresse für andere PCs/.test(d.title ?? '') && d.type === 'info')));
  pruef('Server: keine Demo-Anmeldung mehr, kein Dialog zeigt ein Passwort', !(await dialoge(server)).some((d) => /Demo-Anmeldung|Passwort:/.test(`${d.title} ${d.detail}`))
    && !(await server.evaluate(({ Menu }) => JSON.stringify(Menu.getApplicationMenu().items.map((m) => m.submenu?.items.map((i) => i.label))))).includes('Demo-Anmeldung'));
  const passwort = KONTO.passwort;
  const anmelden = async (w, k = KONTO) => {
    await w.locator('input').first().fill(k.email);
    await w.fill('input[type=password]', k.passwort);
    await w.keyboard.press('Enter');
    await w.waitForSelector('text=Startseite', { timeout: 20000 }).catch(() => {});
    return holen(w, '/api/me');
  };
  const ich = (await anmelden(sw)).daten;
  pruef('Server: Anmeldung mit dem eigenen Konto, Firma ohne Test-Kennzeichen', ich?.user?.visum === KONTO.visum && ich?.tenant?.name === KONTO.firma && ich?.tenant?.isTest === false && ich?.filiale?.name === 'Hauptsitz', JSON.stringify(ich?.tenant));
  pruef('Server: das eigene Konto darf alles (Benutzer, Kandidaten, Lohn, Datenschutz)', ['einstellungen.verwalten', 'kandidat.schreiben', 'lohn.lesen', 'datenschutz.verwalten'].every((r) => ich?.rechte?.includes(r)));
  const benutzerAmAnfang = (await holen(sw, '/api/system/benutzer')).daten;
  pruef('Server: leere Datenbank (keine Kandidaten, keine Kunden, nur das eigene Konto)',
    (await holen(sw, '/api/liste/kandidaten')).daten?.length === 0 && (await holen(sw, '/api/liste/kunden')).daten?.length === 0 && benutzerAmAnfang?.length === 1 && benutzerAmAnfang[0].email === KONTO.email);
  pruef('Server: Grunddaten sind da (Regelwerk mit amtlichen Sätzen und GAV-Werten)', ((await holen(sw, '/api/regelwerte')).daten?.length ?? 0) > 50);
  // Erfundener Kandidat für die weiteren Prüfungen
  const neuerKandidat = await api(sw, 'POST', '/api/kandidat', { nachname: 'Muster (Test)', vorname: 'Max' });
  const kandidaten = (await holen(sw, '/api/liste/kandidaten')).daten;
  pruef('Server: Kandidat erfasst', neuerKandidat.status === 200 && Array.isArray(kandidaten) && kandidaten.length === 1, `Status ${neuerKandidat.status}`);
  // Zweiter Benutzer: Mit ihm arbeitet nachher der Client
  const zweiter = await api(sw, 'POST', '/api/system/benutzer', { name: ZWEI.name, visum: ZWEI.visum, email: ZWEI.email, rollen: ['backoffice'], filialeId: ich?.filiale?.id, nurEigeneFiliale: false, passwort: ZWEI.passwort });
  pruef('Server: Administration legt einen zweiten Benutzer an', zweiter.status === 200 && zweiter.daten?.erfasstVisum === KONTO.visum, `Status ${zweiter.status} ${JSON.stringify(zweiter.daten).slice(0, 120)}`);
  /** Im Fenster abmelden und mit einem anderen Konto anmelden */
  const wechseln = async (w, k) => { await api(w, 'POST', '/api/logout'); await w.reload(); await w.waitForSelector('input[type=password]', { timeout: 30000 }); return anmelden(w, k); };
  await wechseln(sw, ZWEI);
  await datenKlick(server);
  const ohneRecht = await nurAdmin(server, (d) => d.detail.includes(ZWEI.name));
  await warte(1500);
  pruef('Daten und Sicherung: mit einem Konto ohne Rolle «Administration» öffnet sich das Fenster nicht', !!ohneRecht && /hat die Rolle «Administration» nicht/.test(ohneRecht.detail) && !datenOffen(server), ohneRecht?.detail?.slice(0, 80));
  await server.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById('pcs').click());
  const pcsOhneRecht = await warteDialog(server, (d) => d.title === 'Verbundene PCs' && d.message === 'Nur für die Administration', 15000);
  await warte(1500);
  pruef('Verbundene PCs: mit einem Konto ohne Rolle «Administration» öffnet sich das Fenster nicht', !!pcsOhneRecht && pcsOhneRecht.detail.includes(ZWEI.name) && !server.windows().some((x) => /pcs\.html/.test(x.url())), pcsOhneRecht?.detail?.slice(0, 80));
  pruef('Server: wieder als Administration angemeldet', (await wechseln(sw, KONTO)).daten?.user?.visum === KONTO.visum);
  pruef('Server: Fenstertitel', (await sw.title()) === 'Rapport CRM');
  pruef('Server: Fenster auf dem festen Port 47310 (nur dieser PC)', new URL(sw.url()).port === '47310', sw.url());
  // Vom selben Rechner aus: zeigt, dass der Server ins Netz hört. Ob ein anderer PC durch die Firewall kommt, zeigt nur ein zweiter PC.
  pruef('Server: hört im Netz (nicht nur auf diesem PC)', !!netz && await direkt(`http://${netz}:47311/api/health`), `${netz}:47311`);
  if (process.platform === 'win32') {
    const regeln = firewallRegeln();
    pruef('Server: Firewall-Freigabe für das Programm, keine Sperre von Windows', regeln.split(',').filter((r) => r === 'Rapport CRM Server/Allow/Inbound').length === 2 && !/\/Block\//i.test(regeln), regeln);
    const netsh = `${spawnSync('netsh', ['advfirewall', 'firewall', 'show', 'rule', 'name=Rapport CRM Server', 'verbose'], { encoding: 'utf8' }).stdout}`;
    pruef('Server: Freigabe nur für Port 47311/47312 und das gleiche Netz', netsh.includes('47311') && netsh.includes('47312') && /LocalSubnet/i.test(netsh), netsh.replace(/\s+/g, ' ').slice(0, 300));
  }

  // ---------- Client 1: will auch Server sein, das Programm merkt, dass schon einer läuft ----------
  let client = await starten(clientOrdner);
  const ew = await einrichtung(client);
  await ew.click('#server');
  await ew.waitForSelector('#doppelt:not([hidden])', { timeout: 20000 }).catch(() => {});
  pruef('Client: «Server» gewählt, obwohl schon einer läuft: das Programm fragt nach', /läuft schon ein Server/.test(await ew.locator('#doppeltText').innerText()), (await ew.locator('#doppeltText').innerText()).slice(0, 80));
  await ew.click('#doppeltZeigen');
  await ew.waitForSelector('[data-server]:not([disabled])', { timeout: 20000 });
  pruef('Client: Liste zeigt den Server mit Name und Adresse', /:47311/.test(await ew.locator('[data-server]').first().innerText()), await ew.locator('[data-server]').first().innerText().then((t) => t.replace(/\s+/g, ' ')));
  await ew.locator('[data-server]').first().click();
  // ---------- Kopplung: Der neue PC wird einmal mit einem Code vom Server-PC verbunden ----------
  await ew.waitForSelector('#code:not([hidden])', { timeout: 30000 });
  pruef('Kopplung: Der neue PC fragt nach dem Code vom Server-PC', /Code vom Server-PC/.test(await ew.locator('#code').innerText()) && /Mit dem Server «/.test(await ew.locator('#codeTitel').innerText()));
  const klar = async (url, init) => fetch(url, { signal: AbortSignal.timeout(5000), ...init }).then(async (r) => ({ status: r.status, text: await r.text() }), (x) => ({ status: 0, text: x.message }));
  const klarMe = await klar('http://127.0.0.1:47311/api/me');
  const klarLogin = await klar(`http://${netz ?? '127.0.0.1'}:47311/api/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'crm' }, body: JSON.stringify({ email: KONTO.email, passwort: KONTO.passwort }) });
  pruef('Verschlüsselung: Über das Netz antwortet der Server im Klartext nur noch «neue Version nötig» (keine Anmeldung, keine Daten)',
    klarMe.status === 426 && klarLogin.status === 426 && /neue Version/.test(klarLogin.text) && !/sid=|"ok":true/.test(klarLogin.text), `${klarMe.status} ${klarLogin.status}`);
  pruef('Kopplung: ohne offenen Code am Server geht nichts', /kein Code offen/.test(await codeTippen(ew, 'K7QM3-XTD9P')));
  pruef('Kopplung: zu kurzer Code wird ohne Netz abgelehnt', /10 Zeichen/.test(await codeTippen(ew, 'ABC')));
  const pw = await pcsFenster(server);
  pruef('Verbundene PCs: am Anfang ist kein PC verbunden', (await pw.locator('#liste tr').count()) === 0 && await pw.locator('#leer').isVisible());
  const code1 = await codeHolen(pw);
  pruef('Verbundene PCs: Der Code hat die Form XXXXX-XXXXX und eine Frist', /^[0-9A-Z]{5}-[0-9A-Z]{5}$/.test(code1) && /Gültig bis \d\d:\d\d Uhr/.test(await pw.locator('#bis').innerText()), code1.replace(/[0-9A-Z]/g, 'X'));
  const falscherCode = code1.slice(0, -1) + (code1.endsWith('7') ? '8' : '7');
  pruef('Kopplung: falscher Code wird abgelehnt', /stimmt nicht/.test(await codeTippen(ew, falscherCode)));
  pruef('Kopplung: Nach falschen Versuchen gilt der richtige Code noch (klein geschrieben, ohne Strich)', (await codeTippen(ew, code1.toLowerCase().replace('-', ' '))) === '');
  let cw = await hauptFenster(client, 60000);
  await pw.waitForFunction(() => document.querySelectorAll('#liste tr').length === 1, null, { timeout: 20000 }).catch(() => {});
  pruef('Verbundene PCs: Der neue PC steht in der Liste, der Code ist verbraucht', (await pw.locator('#liste tr').count()) === 1 && await pw.locator('#ohneCode').isVisible() && /ist verbunden/.test(await pw.locator('#meldung').innerText()), (await pw.locator('#liste tr').first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 60));
  const zeile1 = (await pw.locator('#liste tr').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
  const zellen1 = await pw.locator('#liste tr').first().locator('td').allInnerTexts();
  pruef('Verbundene PCs: Die Zeile zeigt Datum und Kürzel der Administration', /^\d\d\.\d\d\.\d{4}/.test((zellen1[1] ?? '').trim()) && (zellen1[2] ?? '').trim() === KONTO.visum, zeile1.slice(0, 60));
  // Geheimnisse: der Code, der Schlüssel dieses PCs und das Geheimnis des Servers stehen in keiner lesbaren Datei (Werte nie ausgeben)
  const geschuetzt = (e, d) => e.evaluate(({ safeStorage }, datei) => { const r = process.getBuiltinModule('node:fs').readFileSync(datei); return JSON.parse(r[0] === 0x7b ? r.toString('utf8') : safeStorage.decryptString(r)); }, d);
  const pcSchluesselText = (await geschuetzt(client, path.join(clientOrdner, 'verbindung'))).schluessel;
  // Jedes Programm kann nur die geschützten Dateien des eigenen Ordners lesen (Windows): Stand des Servers hier merken
  const gAlt = await geschuetzt(server, path.join(serverOrdner, 'schluessel'));
  const serverGeheim = gAlt.pcGeheim;
  const lesbar = [serverOrdner, clientOrdner].flatMap((o) => ['einstellung.json', 'protokoll.log'].map((d) => path.join(o, d))).filter((d) => fs.existsSync(d)).map((d) => fs.readFileSync(d, 'utf8'));
  pruef('Verbundene PCs: Code, PC-Schlüssel und Geheimnis des Servers stehen in keiner lesbaren Datei (Server und Client)',
    typeof pcSchluesselText === 'string' && pcSchluesselText.length > 40 && typeof serverGeheim === 'string' && serverGeheim.length > 40
    && !lesbar.some((t) => [code1, code1.replace('-', ''), pcSchluesselText, serverGeheim].some((g) => t.includes(g))), `${lesbar.length} Dateien`);
  pruef('Client: eigener Schlüssel liegt in der Datei «verbindung»', fs.existsSync(path.join(clientOrdner, 'verbindung')) && !fs.existsSync(path.join(clientOrdner, 'verbindung.neu'))
    && (process.platform !== 'win32' || fs.readFileSync(path.join(clientOrdner, 'verbindung'))[0] !== 0x7b));
  await pw.close();
  pruef('Client: Fenster arbeitet über diesen PC (sichere Adresse)', new URL(cw.url()).origin !== new URL(sw.url()).origin, cw.url());
  pruef('Client: keine eigene Datenbank', !fs.existsSync(path.join(clientOrdner, 'datenbank')));
  await cw.waitForSelector('input[type=password]', { timeout: 30000 });
  pruef('Client: keine Demo-Anmeldung, kein Fenster für die erste Einrichtung', !(await dialoge(client)).some((d) => /Demo-Anmeldung|Passwort:/.test(`${d.title} ${d.detail}`)) && !client.windows().some((x) => /konto\.html/.test(x.url())));
  const amClient = (await anmelden(cw, ZWEI)).daten;
  pruef('Client: Anmeldung mit dem Benutzer, den die Administration am Server angelegt hat', amClient?.user?.visum === ZWEI.visum && !amClient?.rechte?.includes('einstellungen.verwalten'), JSON.stringify(amClient?.user));
  pruef('Client: ohne Recht der Administration keine Benutzer-Verwaltung', (await holen(cw, '/api/system/benutzer')).status === 403);
  const beimClient = (await holen(cw, '/api/liste/kandidaten')).daten;
  pruef('Client: sieht dieselben Kandidaten', JSON.stringify(beimClient) === JSON.stringify(kandidaten));
  pruef('Client: Zwischenablage geht (sichere Adresse)', await cw.evaluate(() => window.isSecureContext && !!navigator.clipboard));

  // Schreiben am Client, lesen am Server: eine Datenbank
  const marke = `Rauchtest ${Date.now()}`;
  const id = kandidaten[0].id;
  const geschrieben = await api(cw, 'POST', '/api/aktivitaet', { art: 'Sonstiges', datum: new Date().toISOString(), kurzinfo: marke, candidateId: id });
  pruef('Client: schreibt in die Datenbank des Servers', geschrieben.status === 200 && !!geschrieben.daten?.id, `Status ${geschrieben.status}`);
  pruef('Server: sieht den Eintrag des Clients', JSON.stringify((await holen(sw, `/api/kandidat/${id}/history`)).daten).includes(marke));
  const weg = await api(sw, 'DELETE', `/api/aktivitaet/${geschrieben.daten?.id}`);
  const danach = await holen(cw, `/api/kandidat/${id}/history`);
  pruef('Client: Eintrag ist nach dem Löschen am Server weg', weg.status === 200 && danach.status === 200 && !JSON.stringify(danach.daten).includes(marke), `Löschen ${weg.status}, Abruf ${danach.status}`);

  // ---------- Daten und Sicherung: Sicherung erstellen, einspielen, Speicherort ändern ----------
  const hat = async (w, text) => {
    const r = await bis(async () => { const x = await holen(w, `/api/kandidat/${id}/history`); return x.status === 200 ? x : null; }, 40000);
    return !!r && JSON.stringify(r.daten).includes(text);
  };
  const eintrag = async (w, text) => (await api(w, 'POST', '/api/aktivitaet', { art: 'Sonstiges', datum: new Date().toISOString(), kurzinfo: text, candidateId: id })).daten?.id;
  const sicherungen = () => (fs.existsSync(sicherungOrdner) ? fs.readdirSync(sicherungOrdner) : []);
  /** Die zuletzt geschriebene Sicherung (nach Zeit: Der Name sortiert bei zwei Sicherungen in einer Minute falsch) */
  const neueste = () => path.join(sicherungOrdner, sicherungen().filter((d) => d.endsWith('.rcs')).map((d) => [fs.statSync(path.join(sicherungOrdner, d)).mtimeMs, d]).sort((a, b) => a[0] - b[0]).pop()[1]);
  fs.mkdirSync(sicherungOrdner);
  fs.mkdirSync(umzugOrdner);
  const dw = await datenFenster(server);
  pruef('Daten und Sicherung: Fenster zeigt den Speicherort', fs.realpathSync.native(await dw.locator('#datenOrdner').innerText()) === fs.realpathSync.native(serverOrdner), await dw.locator('#datenOrdner').innerText());
  pruef('Sicherung: ohne Ordner und Passwort ist der Knopf gesperrt', await dw.locator('#sichern').isDisabled());
  // Abgemeldet bei offenem Fenster: Das Hauptprogramm lehnt jeden Aufruf ab (direkt über die Brücke, nicht nur die Knöpfe)
  await api(sw, 'POST', '/api/logout');
  const gesperrtStand = await dw.evaluate(() => window.rapport.stand());
  const gesperrtSichern = await dw.evaluate(() => window.rapport.sichern());
  const gesperrtPw = await dw.evaluate(() => window.rapport.passwortSetzen('Ein ganz langes Passwort 1'));
  pruef('Daten und Sicherung: nach dem Abmelden lehnt das Programm jeden Aufruf aus dem offenen Fenster ab',
    gesperrtStand.ok === false && !gesperrtStand.datenOrdner && gesperrtSichern.ok === false && gesperrtSichern.gesperrt === true && !gesperrtSichern.stand && gesperrtPw.gesperrt === true
    && /Administration/.test(gesperrtSichern.meldung) && sicherungen().length === 0 && fs.existsSync(path.join(dbPfad, 'postmaster.pid')), `${gesperrtSichern.meldung}`.slice(0, 80));
  // Das Programm lädt das Hauptfenster nach der Ablehnung selbst neu: Dort steht dann die Anmeldung
  await sw.waitForSelector('input[type=password]', { timeout: 30000 });
  await anmelden(sw);
  const wiederStand = await dw.evaluate(() => window.rapport.stand());
  pruef('Daten und Sicherung: nach dem Anmelden als Administration geht es wieder, das Passwort von vorhin wurde nicht gesetzt', wiederStand.ok === true && wiederStand.passwortGesetzt === false);
  let m = await imFenster(server, dw, () => dw.click('#ziel'), { auswahl: path.join(dbPfad, 'base') });
  pruef('Sicherung: Ordner in der Datenbank wird abgelehnt', !m.gut && /nicht im Ordner der Datenbank/.test(m.text), m.text.slice(0, 80));
  m = await imFenster(server, dw, () => dw.click('#ziel'), { auswahl: sicherungOrdner });
  pruef('Sicherung: Ordner gewählt', m.gut, m.text.slice(0, 80));
  const sicherungsPasswort = 'Rauchtest Passwort 7!';
  await dw.fill('#pw1', 'zu kurz');
  await dw.fill('#pw2', 'zu kurz');
  m = await imFenster(server, dw, () => dw.click('#passwortNeu button[type=submit]'), { ms: 5000 });
  pruef('Sicherung: zu kurzes Passwort wird abgelehnt', !m.gut && /mindestens/.test(m.text), m.text);
  await dw.fill('#pw1', sicherungsPasswort);
  await dw.fill('#pw2', `${sicherungsPasswort}x`);
  m = await imFenster(server, dw, () => dw.click('#passwortNeu button[type=submit]'), { ms: 5000 });
  pruef('Sicherung: ungleiche Passwörter werden abgelehnt', !m.gut && /nicht gleich/.test(m.text), m.text);
  await dw.fill('#pw1', sicherungsPasswort);
  await dw.fill('#pw2', sicherungsPasswort);
  m = await imFenster(server, dw, () => dw.click('#passwortNeu button[type=submit]'));
  pruef('Sicherung: Passwort festgelegt', m.gut && !(await dw.locator('#sichern').isDisabled()), m.text.slice(0, 60));
  // Unter Windows schützt das Benutzerkonto die Schlüssel-Datei (DPAPI). Unter Linux ohne Schlüsselbund ist sie Klartext (nur im Test).
  const lesbarIn = ['einstellung.json', 'protokoll.log', ...(process.platform === 'win32' ? ['schluessel'] : [])].filter((d) => fs.readFileSync(path.join(serverOrdner, d)).includes(sicherungsPasswort));
  pruef('Sicherung: Passwort steht nirgends lesbar (Einstellungen, Protokoll, Schlüssel-Datei)', lesbarIn.length === 0 && (process.platform !== 'win32' || fs.readFileSync(path.join(serverOrdner, 'schluessel'))[0] !== 0x7b), lesbarIn.join(', '));
  pruef('Sicherung: Fenster zeigt, seit wann das Passwort gilt', /seit \d/.test(await dw.locator('#passwortText').innerText()), await dw.locator('#passwortText').innerText());

  const vorher = `Vor der Sicherung ${Date.now()}`;
  const nachher = `Nach der Sicherung ${Date.now()}`;
  await eintrag(cw, vorher);
  // Ein verschlüsselt gespeichertes Feld (AHV-Nummer, erfundene Test-Nummer): zeigt später, dass der Schlüssel dazu in der Sicherung steckt
  const testAhv = '756.0000.0000.02';
  const k0 = (await holen(cw, `/api/kandidat/${id}`)).daten;
  const geaendert = await api(cw, 'PATCH', `/api/kandidat/${id}`, { stand: k0?.mutiertAm, felder: { ahvNr: testAhv } });
  pruef('Sicherung: Vorbereitung (verschlüsseltes Feld gespeichert)', geaendert.status === 200 && geaendert.daten?.ahvNr === testAhv, `Status ${geaendert.status}`);
  const t1 = Date.now();
  m = await imFenster(server, dw, () => dw.click('#sichern'), { ms: 240000 });
  pruef('Sicherung: erstellt und geprüft', m.gut && /fertig und geprüft/.test(m.text), `${Math.round((Date.now() - t1) / 1000)} s · ${m.text.slice(0, 110)}`);
  const dateien = sicherungen();
  const sicherung = path.join(sicherungOrdner, dateien.find((d) => d.endsWith('.rcs')) ?? 'fehlt');
  pruef('Sicherung: genau eine Datei, kein Rest', dateien.length === 1 && dateien[0].endsWith('.rcs'), dateien.join(', '));
  const roh = fs.existsSync(sicherung) ? fs.readFileSync(sicherung) : Buffer.alloc(0);
  // Die Blöcke sind gepackt UND verschlüsselt. Nur gepackt wäre auch kein Klartext zu sehen: darum zusätzlich prüfen,
  // dass sich der erste Block ohne Schlüssel nicht entpacken lässt.
  const ab = roh.indexOf(0x0a, 22) + 33; // nach «Rapport CRM Sicherung», der Kopfzeile und ihrem Siegel
  const block = roh.length > ab + 20 ? roh.subarray(ab + 4, ab + 4 + roh.readUInt32BE(ab) - 16) : Buffer.alloc(0);
  // Zufällige Bytes lassen sich manchmal «entpacken»: Es zählt, ob dabei der bekannte Anfang (die Schlüssel als Text) herauskommt
  const entpackbar = block.length === 0 || [block, block.subarray(1)].some((x) => { try { return require('zlib').inflateRawSync(x).includes('pgSuper'); } catch { return false; } });
  pruef('Sicherung: Datei ist verschlüsselt (kein Klartext, erster Block ohne Schlüssel nicht entpackbar)',
    roh.length > 100000 && roh.subarray(0, 22).toString() === 'Rapport CRM Sicherung\n' && !entpackbar && !roh.includes(vorher) && !roh.includes(passwort) && !roh.includes('crm_owner') && !roh.includes('PG_VERSION'), `${Math.round(roh.length / 1e6)} MB, erster Block ${block.length} Bytes`);
  pruef('Sicherung: Server läuft danach wieder, Anmeldung bleibt', (await bis(async () => (await holen(sw, '/api/me')).status === 200, 60000)) === true);
  pruef('Sicherung: Client arbeitet ohne Neustart weiter', (await bis(async () => (await holen(cw, '/api/me')).status === 200, 60000)) === true);
  pruef('Sicherung: Daten nach der Sicherung unverändert', await hat(cw, vorher));

  // Nach der Sicherung: einen Eintrag dazu. Das Einspielen muss ihn entfernen.
  await eintrag(cw, nachher);
  pruef('Einspielen: Vorbereitung (Eintrag nach der Sicherung ist da)', await hat(sw, nachher));
  const waehlen = async (datei) => {
    const r = await imFenster(server, dw, () => dw.click('#waehlen'), { auswahl: datei, ms: 8000 });
    return { ...r, offen: !(await dw.locator('#einspielForm').isHidden()), beschreibung: await dw.locator('#gewaehlt').innerText().catch(() => '') };
  };
  const einspielen = async (pw, ms = 20000) => { await dw.fill('#pwE', pw); return imFenster(server, dw, () => dw.click('#einspielForm button[type=submit]'), { ms }); };
  const keineDatei = path.join(sicherungOrdner, 'falsch.rcs');
  fs.writeFileSync(keineDatei, 'Das ist keine Sicherung.');
  m = await waehlen(keineDatei);
  pruef('Einspielen: fremde Datei wird abgelehnt', !m.gut && /keine Sicherung/.test(m.text) && !m.offen, m.text);
  m = await waehlen(sicherung);
  pruef('Einspielen: Sicherung gewählt, Angaben werden gezeigt', m.offen && /Server «/.test(m.beschreibung) && /Version/.test(m.beschreibung), m.beschreibung);
  m = await einspielen('ein ganz falsches Passwort');
  pruef('Einspielen: falsches Passwort wird abgelehnt', !m.gut && /Passwort stimmt nicht/.test(m.text), m.text);
  m = await einspielen(sicherungsPasswort, 8000); // Rückfrage: Vorgabe ist «Abbrechen»
  const rueck = (await dialoge(server)).find((d) => d.title === 'Sicherung einspielen');
  pruef('Einspielen: Rückfrage mit Vorgabe «Abbrechen», danach ist nichts verändert', m.fertig && !!rueck && rueck.buttons[rueck.defaultId] === 'Abbrechen' && rueck.buttons[rueck.cancelId] === 'Abbrechen' && await hat(sw, nachher) && !fs.existsSync(`${dbPfad}.einspielen`));
  // Beschädigte Sicherung: ein Byte in der Mitte verändert
  const kaputt = path.join(sicherungOrdner, 'beschaedigt.rcs');
  const b = Buffer.from(roh);
  b[Math.floor(b.length / 2)] ^= 0x01;
  fs.writeFileSync(kaputt, b);
  await antwort(server, 'Sicherung einspielen', 0);
  await waehlen(kaputt);
  m = await einspielen(sicherungsPasswort, 120000);
  pruef('Einspielen: beschädigte Sicherung wird abgelehnt, nichts verändert', !m.gut && /beschädigt/.test(m.text) && !fs.existsSync(`${dbPfad}.einspielen`) && await hat(sw, nachher), m.text.slice(0, 90));
  fs.rmSync(kaputt);
  fs.rmSync(keineDatei);

  // Eine echte, richtig verschlüsselte Sicherung, deren Datenbank aber nicht startet: Der bisherige Stand muss zurückkommen
  const { pathToFileURL } = require('url');
  const baustein = (name) => import(pathToFileURL(path.join(__dirname, '..', 'src', name)).href);
  const { sichern } = await baustein('sicherung.js');
  const { crc32c } = await baustein('kalt.js');
  const schein = path.join(basis, 'schein');
  fs.mkdirSync(path.join(schein, 'global'), { recursive: true });
  fs.writeFileSync(path.join(schein, 'PG_VERSION'), '16\n');
  const kontrolle = Buffer.alloc(8192);
  kontrolle.writeUInt32LE(1300, 8);
  kontrolle.writeUInt32LE(1, 16); // «sauber gestoppt»
  kontrolle.writeUInt32LE(crc32c(kontrolle.subarray(0, 288)), 288);
  fs.writeFileSync(path.join(schein, 'global', 'pg_control'), kontrolle);
  const scheinDatei = path.join(sicherungOrdner, 'startet-nicht.rcs');
  await sichern({
    ordner: schein, datei: scheinDatei, passwort: sicherungsPasswort,
    geheim: { pgSuper: 'ab'.repeat(16), pgOwner: 'cd'.repeat(16), pgApp: 'ef'.repeat(16), dataKey: Buffer.alloc(32, 1).toString('base64') },
    meta: { erstellt: new Date().toISOString(), version: '0.0.1', server: 'schein', plattform: `${process.platform}-${process.arch}`, pg: '16' },
  });
  await waehlen(scheinDatei);
  const schluesselVorher = fs.readFileSync(path.join(serverOrdner, 'schluessel'));
  const t4 = Date.now();
  m = await einspielen(sicherungsPasswort, 300000);
  const reste = [...fs.readdirSync(serverOrdner), ...fs.readdirSync(path.dirname(dbPfad))].filter((d) => /einspielen|misslungen|schluessel\.neu|wartung\.json/.test(d));
  pruef('Einspielen: startet die Datenbank aus der Sicherung nicht, kommt der bisherige Stand zurück', !m.gut && /bisherigen Daten laufen wieder/.test(m.text) && await hat(sw, nachher) && await hat(cw, nachher), `${Math.round((Date.now() - t4) / 1000)} s · ${m.text.slice(0, 70)}`);
  pruef('Einspielen: nach dem Zurückstellen bleibt nichts Halbes liegen, die Schlüssel-Datei ist die bisherige', reste.length === 0 && fs.readFileSync(path.join(serverOrdner, 'schluessel')).equals(schluesselVorher), reste.join(', '));
  fs.rmSync(scheinDatei);
  await waehlen(sicherung);
  const t2 = Date.now();
  m = await einspielen(sicherungsPasswort, 300000);
  pruef('Einspielen: Sicherung eingespielt', m.gut && /eingespielt/.test(m.text), `${Math.round((Date.now() - t2) / 1000)} s · ${m.text.slice(0, 60)}`);
  await antwort(server, 'Sicherung einspielen', null);
  if ((await bis(async () => (await holen(sw, '/api/health')).status === 200, 60000)) && (await holen(sw, '/api/me')).status !== 200) { await sw.waitForSelector('input[type=password]', { timeout: 30000 }).catch(() => {}); await anmelden(sw); }
  pruef('Einspielen: Stand der Sicherung ist da (Eintrag von vorher ja, Eintrag von nachher nein)', await hat(sw, vorher) && !(await hat(sw, nachher)));
  const kopien = fs.readdirSync(serverOrdner).filter((d) => /vor-einspielen/.test(d));
  pruef('Einspielen: bisherige Daten und ihre Schlüssel bleiben als Kopie liegen', kopien.some((d) => d.startsWith('datenbank.')) && kopien.some((d) => d.startsWith('schluessel.')), kopien.join(', '));
  if ((await holen(cw, '/api/me')).status === 401) { await cw.reload(); await cw.waitForSelector('input[type=password]', { timeout: 30000 }).catch(() => {}); await anmelden(cw, ZWEI); }
  pruef('Einspielen: Client arbeitet ohne Neustart weiter und sieht den Stand der Sicherung', await hat(cw, vorher) && !(await hat(cw, nachher)));
  // In der Kopie dürfen weder die Daten noch die Sicherungen liegen: «Kopie löschen» würde sie sonst mitlöschen
  const kopieOrdner = path.join(serverOrdner, kopien.find((d) => d.startsWith('datenbank.')) ?? 'fehlt');
  m = await imFenster(server, dw, () => dw.click('#speicherort'), { auswahl: kopieOrdner });
  const m2 = await imFenster(server, dw, () => dw.click('#ziel'), { auswahl: kopieOrdner });
  pruef('Einspielen: Speicherort und Sicherungsordner in der Kopie werden abgelehnt', !m.gut && /Kopie der Daten/.test(m.text) && !m2.gut && /Kopie der Daten/.test(m2.text) && !fs.existsSync(path.join(kopieOrdner, 'Rapport CRM Daten')), `${m.text.slice(0, 50)} · ${m2.text.slice(0, 50)}`);
  // Die Anmeldung endet, während die Rückfrage offen ist: Danach wird nichts gelöscht
  await server.evaluate(({ session }, url) => { global.__vorAntwort['Kopie löschen'] = () => session.defaultSession.cookies.remove(url, 'sid'); }, new URL(sw.url()).origin);
  await antwort(server, 'Kopie löschen', 0);
  m = await imFenster(server, dw, () => dw.click('#kopieLoeschen'));
  await server.evaluate(() => { delete global.__vorAntwort['Kopie löschen']; });
  pruef('Daten und Sicherung: endet die Anmeldung während einer Rückfrage, wird danach nichts gelöscht', !m.gut && /Administration/.test(m.text) && fs.readdirSync(serverOrdner).some((d) => /vor-einspielen/.test(d)), m.text.slice(0, 80));
  // Das Programm lädt das Hauptfenster nach der Ablehnung selbst neu: Dort steht dann die Anmeldung
  await sw.waitForSelector('input[type=password]', { timeout: 30000 });
  await anmelden(sw);
  m = await imFenster(server, dw, () => dw.click('#kopieLoeschen'));
  await antwort(server, 'Kopie löschen', null);
  pruef('Einspielen: Kopie lässt sich löschen', m.gut && !fs.readdirSync(serverOrdner).some((d) => /vor-einspielen/.test(d)), m.text);

  // Speicherort ändern
  m = await imFenster(server, dw, () => dw.click('#speicherort'), { auswahl: path.dirname(programm) });
  pruef('Speicherort: Ordner des Programms wird abgelehnt', !m.gut && /Ordner des Programms/.test(m.text), m.text.slice(0, 80));
  if (process.platform === 'win32') {
    m = await imFenster(server, dw, () => dw.click('#speicherort'), { auswahl: '\\\\localhost\\c$\\Users\\Public' });
    pruef('Speicherort: Netzlaufwerk wird abgelehnt', !m.gut && /Netzlaufwerk/.test(m.text), m.text.slice(0, 80));
    m = await imFenster(server, dw, () => dw.click('#speicherort'), { auswahl: process.env.SystemRoot });
    pruef('Speicherort: Windows-Ordner wird abgelehnt', !m.gut && /gehört Windows/.test(m.text), m.text.slice(0, 80));
  }
  // Die Anmeldung endet, während die Rückfrage «Speicherort ändern» offen ist: Danach wird nichts verschoben
  await server.evaluate(({ session }, url) => { global.__vorAntwort['Speicherort ändern'] = () => session.defaultSession.cookies.remove(url, 'sid'); }, new URL(sw.url()).origin);
  await antwort(server, 'Speicherort ändern', 0);
  m = await imFenster(server, dw, () => dw.click('#speicherort'), { auswahl: umzugOrdner, ms: 60000 });
  await server.evaluate(() => { delete global.__vorAntwort['Speicherort ändern']; });
  await antwort(server, 'Speicherort ändern', null);
  pruef('Daten und Sicherung: endet die Anmeldung während der Rückfrage «Speicherort ändern», wird nichts verschoben',
    !m.gut && /Administration/.test(m.text) && fs.existsSync(path.join(serverOrdner, 'datenbank', 'PG_VERSION')) && !fs.existsSync(path.join(umzugOrdner, 'Rapport CRM Daten', 'datenbank')), m.text.slice(0, 80));
  await sw.waitForSelector('input[type=password]', { timeout: 30000 }).catch(() => {});
  pruef('Daten und Sicherung: ohne Anmeldung zeigt das Hauptfenster von selbst die Anmeldeseite', await sw.locator('input[type=password]').isVisible().catch(() => false));
  await anmelden(sw);
  const rueckfragen = async () => (await dialoge(server)).filter((d) => d.title === 'Speicherort ändern');
  const vorRu = (await rueckfragen()).length;
  m = await imFenster(server, dw, () => dw.click('#speicherort'), { auswahl: umzugOrdner, ms: 60000 }); // Rückfrage: Vorgabe «Abbrechen»
  const ru = (await rueckfragen()).length === vorRu + 1 ? (await rueckfragen()).pop() : null; // genau die Rückfrage aus diesem Schritt
  pruef('Speicherort: Rückfrage mit Vorgabe «Abbrechen», danach ist nichts verändert', m.fertig && !/Administration/.test(m.text) && !!ru && ru.buttons[ru.defaultId] === 'Abbrechen' && ru.buttons[ru.cancelId] === 'Abbrechen' && fs.existsSync(path.join(dbPfad, 'PG_VERSION')) && fs.readdirSync(umzugOrdner).length === 0, fs.readdirSync(umzugOrdner).join(', '));

  // Die Datenbank startet am neuen Ort nicht (hier erzwungen: der erste Start dort schlägt fehl): Alles bleibt am bisherigen Ort
  await server.evaluate((_, ort) => {
    const cp = process.getBuiltinModule('node:child_process');
    const echtesSpawn = cp.spawn;
    let offen = 1;
    cp.spawn = (datei, args, ...rest) => {
      if (offen > 0 && /pg_ctl/.test(datei) && args[0] === 'start' && args.some((a) => String(a).toLowerCase().startsWith(ort.toLowerCase()))) {
        offen--;
        return echtesSpawn(process.execPath, ['-e', 'process.exit(1)'], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: 'ignore', windowsHide: true });
      }
      return echtesSpawn(datei, args, ...rest);
    };
    process.getBuiltinModule('node:module').syncBuiltinESMExports();
  }, fs.realpathSync.native(umzugOrdner));
  await antwort(server, 'Speicherort ändern', 0);
  m = await imFenster(server, dw, () => dw.click('#speicherort'), { auswahl: umzugOrdner, ms: 300000 });
  await bis(async () => fs.readdirSync(umzugOrdner).length === 0, 10000);
  pruef('Speicherort: startet die Datenbank am neuen Ort nicht, bleibt alles am bisherigen Ort', !m.gut && /Daten liegen weiter am bisherigen Ort/.test(m.text) && fs.existsSync(path.join(dbPfad, 'postmaster.pid')) && fs.readdirSync(umzugOrdner).length === 0
    && !('datenOrdner' in JSON.parse(fs.readFileSync(path.join(serverOrdner, 'einstellung.json'), 'utf8'))) && await hat(sw, vorher) && await hat(cw, vorher), `${m.text.slice(0, 70)} · ${fs.readdirSync(umzugOrdner).join(', ')}`);
  await antwort(server, 'Speicherort ändern', null);
  await antwort(server, 'Speicherort ändern', 0);
  const t3 = Date.now();
  m = await imFenster(server, dw, () => dw.click('#speicherort'), { auswahl: umzugOrdner, ms: 300000 });
  await antwort(server, 'Speicherort ändern', null);
  const neuerOrt = path.join(umzugOrdner, 'Rapport CRM Daten', 'datenbank');
  pruef('Speicherort: Daten verschoben', m.gut && fs.existsSync(path.join(neuerOrt, 'PG_VERSION')), `${Math.round((Date.now() - t3) / 1000)} s · ${m.text.slice(0, 100)}`);
  if (fs.existsSync(path.join(neuerOrt, 'PG_VERSION'))) dbPfad = neuerOrt;
  pruef('Speicherort: alter Ordner ist weg, kein Rest', await bis(async () => !fs.existsSync(path.join(serverOrdner, 'datenbank')) && !fs.existsSync(`${neuerOrt}.teil`), 30000));
  pruef('Speicherort: Server läuft am neuen Ort mit denselben Daten', await hat(sw, vorher) && fs.existsSync(path.join(neuerOrt, 'postmaster.pid')));
  pruef('Speicherort: Client arbeitet ohne Neustart weiter', await hat(cw, vorher));
  if (process.platform === 'win32') {
    // Rechte sprachunabhängig lesen: icacls schreibt sie in der Kurzschrift von Windows (SDDL) in eine Datei.
    // «P» = keine geerbten Rechte, SY = System, BA = Administratoren, LA = eingebautes Administrator-Konto.
    const aclDatei = path.join(basis, 'rechte.txt');
    const icacls = spawnSync('icacls', [path.dirname(neuerOrt), '/save', aclDatei], { encoding: 'utf8' });
    const sddl = fs.existsSync(aclDatei) ? fs.readFileSync(aclDatei, 'utf16le').split(/\r?\n/).find((z) => z.includes('D:')) ?? '' : '';
    const ich = `${spawnSync('whoami', ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8' }).stdout}`.match(/S-1-[\d-]+/)?.[0] ?? '';
    const dacl = sddl.slice(sddl.indexOf('D:')).split('S:')[0];
    const eintraege = dacl.match(/\([^)]*\)/g) ?? [];
    const traeger = eintraege.map((x) => (x.match(/^\(A;[^;]*;[^;]*;;;([^)]+)\)$/) ?? [])[1]);
    const meine = [ich, ...(ich.endsWith('-500') ? ['LA'] : [])];
    const erlaubt = new Set(['SY', 'BA', ...meine]);
    pruef('Speicherort: Ordner nur für den eigenen Benutzer, System und Administratoren (keine geerbten Rechte)',
      /^D:[A-Z]*P/.test(dacl) && !!ich && traeger.some((t) => meine.includes(t)) && traeger.every((t) => erlaubt.has(t)), `${sddl || `icacls: ${icacls.stdout} ${icacls.stderr}`} · ich: ${ich}`.replace(/\s+/g, ' ').slice(0, 300));
    const laufwerk = ende('protokoll.log', 400).split('\n').filter((z) => /Laufwerk für/.test(z)).pop() ?? '';
    pruef('Speicherort: Laufwerk wurde geprüft (fest eingebaut, NTFS)', /"DriveType":"Fixed"/.test(laufwerk) && /"DriveFormat":"NTFS"/.test(laufwerk), laufwerk.slice(-200));
  }
  m = await imFenster(server, dw, () => dw.click('#sichern'), { ms: 240000 });
  pruef('Speicherort: Sicherung vom neuen Ort aus geht', m.gut && sicherungen().filter((d) => d.endsWith('.rcs')).length === 2, sicherungen().join(', '));
  await bis(async () => (await holen(sw, '/api/me')).status === 200, 60000);
  const zweite = neueste();
  await eintrag(cw, nachher);
  await antwort(server, 'Sicherung einspielen', 0);
  await waehlen(zweite);
  m = await einspielen(sicherungsPasswort, 300000);
  await antwort(server, 'Sicherung einspielen', null);
  if ((await bis(async () => (await holen(sw, '/api/health')).status === 200, 60000)) && (await holen(sw, '/api/me')).status !== 200) { await sw.waitForSelector('input[type=password]', { timeout: 30000 }).catch(() => {}); await anmelden(sw); }
  const kopienNeu = fs.readdirSync(path.dirname(dbPfad)).filter((d) => /vor-einspielen/.test(d));
  pruef('Einspielen am neuen Speicherort: Stand der Sicherung ist da, die Kopie liegt am neuen Ort', m.gut && await hat(sw, vorher) && !(await hat(sw, nachher)) && kopienNeu.length === 1, `${m.text.slice(0, 50)} · ${kopienNeu.join(', ')}`);
  if ((await holen(cw, '/api/me')).status === 401) { await cw.reload(); await cw.waitForSelector('input[type=password]', { timeout: 30000 }).catch(() => {}); await anmelden(cw, ZWEI); }
  const loeschFrage = async () => (await dialoge(server)).filter((d) => d.title === 'Kopie löschen').pop();
  m = await imFenster(server, dw, () => dw.click('#kopieLoeschen'), { ms: 8000 });
  const lf = await loeschFrage();
  pruef('Kopie löschen: Rückfrage mit Vorgabe «Abbrechen», die Kopie bleibt', m.fertig && !!lf && lf.buttons[lf.defaultId] === 'Abbrechen' && fs.readdirSync(path.dirname(dbPfad)).some((d) => /vor-einspielen/.test(d)));
  await antwort(server, 'Kopie löschen', 0);
  m = await imFenster(server, dw, () => dw.click('#kopieLoeschen'));
  await antwort(server, 'Kopie löschen', null);
  pruef('Kopie löschen am neuen Speicherort: Ordner und Schlüssel dazu sind weg', m.gut && ![...fs.readdirSync(path.dirname(dbPfad)), ...fs.readdirSync(serverOrdner)].some((d) => /vor-einspielen/.test(d)));
  await dw.close();

  // ---------- Server ohne Fenster ----------
  await sw.close();
  await warte(1500);
  pruef('Server: läuft weiter, wenn das Fenster zu ist', (await holen(cw, '/api/me')).status === 200);
  // Programm nochmals starten: das laufende zeigt sein Fenster wieder
  const wieder = server.waitForEvent('window', { timeout: 30000 });
  spawnSync(programm, startOptionen(serverOrdner), { timeout: 30000, stdio: 'ignore' });
  pruef('Server: erneuter Start zeigt das Fenster wieder', !!(await wieder.catch(() => null)));

  // ---------- Server weg, während der Client läuft, und wieder da ----------
  // Dabei gleich: Beenden mitten in einer Sicherung. Das Programm wartet, bis die Sicherung fertig ist, und endet dann.
  const dw2 = await datenFenster(server);
  const vorBeenden = sicherungen().filter((d) => d.endsWith('.rcs')).length;
  await dw2.click('#sichern');
  await dw2.waitForFunction(() => /hält kurz an|gepackt|Kontrolle/.test(document.getElementById('meldung').textContent), null, { timeout: 30000 }).catch(() => {});
  await beenden(server);
  const nachBeenden = sicherungen();
  const { kaltBereit } = await baustein('kalt.js');
  pruef('Beenden mitten in der Sicherung: Programm endet, Datenbank sauber gestoppt, kein halber Rest', laufend.find((x) => x.e === server)?.zu === true && await dbGestoppt() && kaltBereit(dbPfad) === '' && !nachBeenden.some((d) => d.endsWith('.teil')), `${kaltBereit(dbPfad)} ${nachBeenden.join(', ')}`);
  pruef('Beenden mitten in der Sicherung: Die Sicherung wurde noch fertig geschrieben', nachBeenden.filter((d) => d.endsWith('.rcs')).length === vorBeenden + 1, `${vorBeenden} → ${nachBeenden.filter((d) => d.endsWith('.rcs')).length}`);
  const ohne = await holen(cw, '/api/me');
  pruef('Client: Server weg gibt eine klare Meldung (502)', ohne.status === 502 && /nicht erreichbar/.test(ohne.daten?.title ?? ''), `Status ${ohne.status} ${ohne.fehler ?? ''}`);
  server = await starten(serverOrdner);
  sw = await hauptFenster(server, 120000);
  pruef('Server, zweiter Start: keine Einrichtung mehr, Daten und Anmeldung bleiben', (await bis(async () => (await holen(sw, '/api/me')).status === 200)) === true);
  pruef('Server, zweiter Start: arbeitet am neuen Speicherort mit denselben Daten', await hat(sw, vorher) && fs.existsSync(path.join(dbPfad, 'postmaster.pid')) && !fs.existsSync(path.join(serverOrdner, 'datenbank')));
  pruef('Client: arbeitet ohne Neustart weiter, sobald der Server wieder läuft', (await bis(async () => (await holen(cw, '/api/me')).status === 200)) === true);
  await beenden(client);

  // ---------- Der Server hat eine neue Adresse bekommen ----------
  // Der Client hat noch die alte Adresse. Er findet den Server über die Kennung und fragt nach, bevor er wechselt.
  const datei = path.join(clientOrdner, 'einstellung.json');
  const gemerkt = JSON.parse(fs.readFileSync(datei, 'utf8'));
  fs.writeFileSync(datei, JSON.stringify({ ...gemerkt, adresse: 'http://127.0.0.1:9' }));
  client = await starten(clientOrdner);
  cw = await hauptFenster(client, 60000);
  const rueckfrage = (await dialoge(client)).find((d) => /neuer Adresse/.test(d.title ?? ''));
  pruef('Client: neue Adresse des Servers nur nach Rückfrage, Vorgabe «Nicht verbinden»', !!rueckfrage && rueckfrage.buttons[rueckfrage.defaultId] === 'Nicht verbinden');
  pruef('Client: verbindet sich unter der neuen Adresse, Anmeldung bleibt', (await bis(async () => (await holen(cw, '/api/me')).status === 200)) === true, JSON.parse(fs.readFileSync(datei, 'utf8')).adresse);
  await beenden(client);

  // ---------- Client 2: Server aus der Liste sehen, Adresse von Hand eingeben ----------
  client = await starten(handOrdner);
  const hw = await einrichtung(client);
  await hw.click('#client');
  await hw.waitForSelector('[data-server]', { timeout: 20000 }).catch(() => {});
  pruef('Client: findet den Server im Netz (genau 1 Eintrag)', (await hw.locator('[data-server]').count()) === 1, await hw.locator('[data-server]').first().innerText().then((t) => t.replace(/\s+/g, ' '), () => ''));
  await hw.fill('#adresse', 'kein-solcher-rechner.invalid');
  await hw.click('#hand button');
  await hw.waitForFunction(() => document.getElementById('fehler').textContent !== '', null, { timeout: 30000 }).catch(() => {});
  pruef('Client: falsche Adresse gibt eine verständliche Meldung', /antwortet kein Rapport CRM/.test(await hw.locator('#fehler').innerText()));
  await hw.fill('#adresse', '127.0.0.1');
  await hw.click('#hand button');
  await hw.waitForSelector('#code:not([hidden])', { timeout: 30000 });
  if ((await holen(sw, '/api/me')).status !== 200) { await sw.waitForSelector('input[type=password]', { timeout: 30000 }).catch(() => {}); await anmelden(sw); }
  const pw2 = await pcsFenster(server);
  pruef('Verbundene PCs: Der erste PC ist nach Neustart, Sicherung und Einspielen noch verbunden', (await pw2.locator('#liste tr').count()) === 1);
  const code2 = await codeHolen(pw2);
  pruef('Client: Adresse von Hand, dann Code: verbunden', (await codeTippen(hw, code2)) === '');
  cw = await hauptFenster(client, 60000);
  pruef('Client: Adresse von Hand verbindet', (await holen(cw, '/api/health')).daten?.ok === true);
  await pw2.waitForFunction(() => document.querySelectorAll('#liste tr').length === 2, null, { timeout: 20000 }).catch(() => {});
  pruef('Verbundene PCs: jetzt zwei PCs, jeder Code galt für genau einen', (await pw2.locator('#liste tr').count()) === 2 && code2 !== code1);
  const ersteNummer = () => pw2.locator('#liste tr button[data-pc]').first().getAttribute('data-pc');
  await pw2.fill('#filter', 'gibt-es-nicht');
  const gefiltert = await pw2.locator('#liste tr').count();
  await pw2.fill('#filter', '');
  await pw2.click('button[data-sort="am"]');
  const zuerstAlt = await ersteNummer();
  await pw2.click('button[data-sort="am"]');
  const zuerstNeu = await ersteNummer();
  pruef('Verbundene PCs: Liste lässt sich filtern und sortieren', gefiltert === 0 && (await pw2.locator('#liste tr').count()) === 2 && !!zuerstAlt && !!zuerstNeu && zuerstAlt !== zuerstNeu && /2 von 2/.test(await pw2.locator('#bereich').innerText()));
  // Entfernen: Der zweite PC kann sofort nicht mehr arbeiten, das Programm dort sagt warum
  const zweiterPc = JSON.parse(await client.evaluate(({ safeStorage }, d) => { const r = process.getBuiltinModule('node:fs').readFileSync(d); return r[0] === 0x7b ? r.toString('utf8') : safeStorage.decryptString(r); }, path.join(handOrdner, 'verbindung'))).pc;
  await antwort(server, 'PC entfernen', 0);
  await pw2.click(`button[data-pc="${zweiterPc}"]`);
  await pw2.waitForFunction(() => document.querySelectorAll('#liste tr').length === 1, null, { timeout: 20000 }).catch(() => {});
  await antwort(server, 'PC entfernen', null);
  const entfernt = await bis(async () => { const r = await holen(cw, '/api/me'); return r.status === 502 ? r : null; }, 20000);
  const erkenntNicht = await warteDialog(client, (d) => /erkennt diesen PC nicht/.test(d.message ?? ''), 15000);
  pruef('Verbundene PCs: Ein entfernter PC kann sofort nicht mehr arbeiten und erfährt den Grund',
    (await pw2.locator('#liste tr').count()) === 1 && /erkennt diesen PC nicht/.test(entfernt?.daten?.title ?? '') && !!erkenntNicht && /keine Daten und keine Passwörter gesendet/.test(erkenntNicht.detail), `${entfernt?.status} ${entfernt?.daten?.title ?? ''}`);
  await pw2.close();
  await beenden(client);
  // Der erste PC ist davon nicht betroffen
  client = await starten(clientOrdner);
  cw = await hauptFenster(client, 60000);
  pruef('Verbundene PCs: Der andere PC arbeitet weiter', (await bis(async () => (await holen(cw, '/api/health')).daten?.ok === true, 20000)) === true);
  await beenden(client);

  // ---------- Update von 0.5 am Client: Adresse und Einstellungen sind da, aber noch kein Schlüssel ----------
  await umbenennen(path.join(clientOrdner, 'verbindung'), path.join(clientOrdner, 'verbindung.weg'));
  client = await starten(clientOrdner);
  const uw = await einrichtung(client);
  await uw.waitForSelector('#code:not([hidden])', { timeout: 30000 }).catch(() => {});
  pruef('Update am Client: Das Programm kennt den Server noch und fragt nur nach dem Code',
    await uw.locator('#code').isVisible() && /Neu in dieser Version/.test(await uw.locator('#meldung').innerText()) && /Mit dem Server «/.test(await uw.locator('#codeTitel').innerText()), (await uw.locator('#meldung').innerText()).slice(0, 60));
  const pw3 = await pcsFenster(server);
  const code3 = await codeHolen(pw3);
  pruef('Update am Client: mit dem Code verbunden, Adresse und Einstellungen bleiben', (await codeTippen(uw, code3)) === '' && JSON.parse(fs.readFileSync(path.join(clientOrdner, 'einstellung.json'), 'utf8')).art === 'client');
  cw = await hauptFenster(client, 60000);
  pruef('Update am Client: arbeitet wieder (verschlüsselt)', (await bis(async () => (await holen(cw, '/api/health')).daten?.ok === true, 20000)) === true && fs.existsSync(path.join(clientOrdner, 'verbindung')));
  await beenden(client);
  // Offener Code, dann meldet sich die Administration ab: Der Code verschwindet und gilt nicht mehr, die Anmeldeseite bleibt ruhig
  const code4 = await codeHolen(pw3);
  await sw.evaluate(() => { window.__marke = 1; });
  await api(sw, 'POST', '/api/logout');
  await pw3.waitForSelector('#mitCode', { state: 'hidden', timeout: 15000 }).catch(() => {});
  await warte(7000); // zwei weitere Takte der stillen Abfrage
  pruef('Verbundene PCs: Nach dem Abmelden ist der offene Code weg, und das Hauptfenster wird nicht immer wieder neu geladen',
    await pw3.locator('#ohneCode').isVisible() && (await pw3.locator('#code').innerText()) === '' && /Administration/.test(await pw3.locator('#meldung').innerText())
    && (await sw.evaluate(() => window.__marke).catch(() => null)) === 1, (await pw3.locator('#meldung').innerText()).slice(0, 60));
  // Nicht nur die Anzeige: Der Code gilt auch am Netz-Zugang nicht mehr (den Code nie ausgeben)
  if (process.features.typescript) {
    const { pathToFileURL: alsUrl } = require('url');
    const { koppeln, codeNormal } = await import(alsUrl(path.join(__dirname, '..', '..', 'api', 'src', 'netz', 'kopplung.ts')).href);
    const nachAbmelden = await koppeln({ host: '127.0.0.1', port: 47311, code: codeNormal(code4), name: 'Probe' });
    pruef('Verbundene PCs: Nach dem Abmelden gilt der Code auch am Netz-Zugang nicht mehr', nachAbmelden.fehler === 'kein-code', nachAbmelden.fehler ?? 'verbunden');
  }
  await pw3.click('#neu');
  await warte(1500);
  pruef('Verbundene PCs: Ohne Anmeldung gibt es keinen neuen Code', !(await pw3.locator('#mitCode').isVisible()));
  await pw3.close();
  await sw.waitForSelector('input[type=password]', { timeout: 30000 }).catch(() => {});
  pruef('Server: wieder als Administration angemeldet (nach der Probe mit dem Code)', (await anmelden(sw, KONTO)).daten?.user?.visum === KONTO.visum);
  // Chromium schreibt Cookies sonst erst nach bis zu 30 s auf die Platte: Die Anmeldung soll das harte Ende gleich danach überstehen
  await server.evaluate(({ session }) => session.defaultSession.cookies.flushStore());

  // ---------- Absturz: Das Hauptprogramm endet hart. Der nächste Start muss trotzdem gehen. ----------
  const hart = server.waitForEvent('close', { timeout: 30000 }).catch(() => {});
  await server.evaluate(() => process.kill(process.pid, 'SIGKILL')).catch(() => {});
  await hart;
  // Der Programm-Server beendet sich von selbst, wenn das Hauptprogramm weg ist: Der Port wird frei
  pruef('Absturz: Programm-Server beendet sich von selbst', (await bis(async () => !(await direkt('http://127.0.0.1:47311/api/health')), 15000)) === true);
  server = await starten(serverOrdner);
  sw = await hauptFenster(server, 120000);
  pruef('Absturz: Server startet danach wieder', (await bis(async () => (await holen(sw, '/api/me')).status === 200)) === true);
  await beenden(server);
  await dbGestoppt();
  // ---------- Update von 0.5 am Server: einmal sagen, dass die anderen PCs jetzt einen Code brauchen ----------
  const einstS = path.join(serverOrdner, 'einstellung.json');
  const ohneMerker = () => { const { kopplungGezeigt: _k, ...rest } = JSON.parse(fs.readFileSync(einstS, 'utf8')); fs.writeFileSync(einstS, JSON.stringify(rest)); };
  ohneMerker();
  let um = await startenMitWahl(serverOrdner);
  server = um.e;
  const umZu = server.waitForEvent('close', { timeout: 120000 }).then(() => true, () => false);
  await um.wahl();
  const umFrage = await warteDialog(server, (d) => /wird verschlüsselt/.test(d.message ?? ''), 60000);
  pruef('Update am Server: Das Programm erklärt die Umstellung, «Beenden» ändert noch nichts',
    !!umFrage && /Verbundene PCs/.test(umFrage.detail) && umFrage.buttons.length === 2 && await umZu && !JSON.parse(fs.readFileSync(einstS, 'utf8')).kopplungGezeigt && !fs.existsSync(path.join(dbPfad, 'postmaster.pid')));
  um = await startenMitWahl(serverOrdner);
  server = um.e;
  await antwort(server, 'Neu: Die Verbindung zu den anderen PCs wird verschlüsselt', 0);
  await um.wahl();
  sw = await hauptFenster(server, 120000);
  pruef('Update am Server: nach «Jetzt umstellen» läuft der Server, die Frage kommt nicht wieder', (await bis(async () => (await holen(sw, '/api/health')).status === 200)) === true && JSON.parse(fs.readFileSync(einstS, 'utf8')).kopplungGezeigt === true);
  await beenden(server);
  pruef('Server: Datenbank am Schluss gestoppt', await dbGestoppt());

  // ---------- Der Ordner mit den Daten fehlt (Laufwerk nicht angeschlossen): nie still eine leere Datenbank ----------
  const versteckt = `${dbPfad}.weg`;
  await umbenennen(dbPfad, versteckt);
  // Über die Einrichtung starten: So ist der Test sicher bereit, bevor die Meldung kommt (wie bei «Port besetzt»)
  const einst = path.join(serverOrdner, 'einstellung.json');
  const { art: _art, ...ohneArt } = JSON.parse(fs.readFileSync(einst, 'utf8'));
  fs.writeFileSync(einst, JSON.stringify(ohneArt));
  server = await starten(serverOrdner);
  await (await einrichtung(server)).click('#server');
  const fehlt = await warteDialog(server, (d) => /nicht gefunden/.test(d.message ?? ''), 60000);
  pruef('Datenordner fehlt: klare Meldung mit «Erneut versuchen» und «Ohne diese Daten starten»', !!fehlt && fehlt.buttons.includes('Erneut versuchen') && fehlt.buttons.includes('Ohne diese Daten starten') && fehlt.detail.includes(dbPfad), fehlt?.detail?.slice(0, 80));
  await server.waitForEvent('close', { timeout: 30000 }).catch(() => {});
  pruef('Datenordner fehlt: keine neue leere Datenbank angelegt', !fs.existsSync(dbPfad) && !fs.existsSync(path.join(serverOrdner, 'datenbank')));
  // «Ohne diese Daten starten»: zweite Rückfrage, dann vergisst das Programm den Speicherort. Gelöscht wird nichts.
  const einstVorher = fs.readFileSync(einst, 'utf8');
  fs.writeFileSync(einst, JSON.stringify(ohneArt));
  server = await starten(serverOrdner);
  const neustartMarke = path.join(basis, 'neustart verlangt');
  await server.evaluate(({ app }, marke) => {
    app.relaunch = () => { process.getBuiltinModule('node:fs').writeFileSync(marke, '1'); }; // den Neustart macht der Test selbst
    global.__antwort['Der Ordner mit den Daten wurde nicht gefunden'] = 1;
    global.__antwort['Wirklich ohne die bisherigen Daten starten?'] = 0;
  }, neustartMarke);
  await (await einrichtung(server)).click('#server');
  const zweiteFrage = await warteDialog(server, (d) => /Wirklich ohne/.test(d.message ?? ''), 60000);
  await server.waitForEvent('close', { timeout: 30000 }).catch(() => {});
  const einstNach = JSON.parse(fs.readFileSync(einst, 'utf8'));
  pruef('Ohne diese Daten starten: zweite Rückfrage mit Vorgabe «Abbrechen», Speicherort vergessen, nichts gelöscht, Neustart verlangt',
    fs.existsSync(neustartMarke) && !!zweiteFrage && zweiteFrage.buttons[zweiteFrage.defaultId] === 'Abbrechen' && !('datenOrdner' in einstNach) && !('datenbankDa' in einstNach) && einstNach.art === 'server'
    && fs.existsSync(path.join(versteckt, 'PG_VERSION')) && fs.existsSync(path.join(serverOrdner, 'schluessel')), JSON.stringify(Object.keys(einstNach)));
  fs.writeFileSync(einst, einstVorher); // zurück zum Stand mit dem gewählten Speicherort
  await umbenennen(versteckt, dbPfad);
  server = await starten(serverOrdner);
  sw = await hauptFenster(server, 120000);
  pruef('Datenordner wieder da: Server startet mit den Daten', await hat(sw, vorher));
  await beenden(server);
  await dbGestoppt();

  // ---------- Einspielen wurde mittendrin unterbrochen (Strom weg): Der nächste Start bringt Ordner und Schlüssel wieder zusammen ----------
  const notiz = path.join(serverOrdner, 'wartung.json');
  const schl = path.join(serverOrdner, 'schluessel');
  const alt = `${dbPfad}.vor-einspielen-2000-01-01-0000`;
  const neu = `${dbPfad}.einspielen`;
  const stand = { art: 'einspielen', ordner: dbPfad, neu, alt, schlAlt: `${schl}.vor-einspielen-2000-01-01-0000`, am: new Date().toISOString() };
  // Fall 1: Der bisherige Ordner ist schon weggeschoben, der neue noch nicht eingesetzt
  await umbenennen(dbPfad, alt);
  fs.mkdirSync(neu);
  fs.writeFileSync(path.join(neu, 'PG_VERSION'), '16\n');
  fs.writeFileSync(`${schl}.neu`, 'unfertig');
  fs.copyFileSync(schl, stand.schlAlt);
  fs.writeFileSync(notiz, JSON.stringify({ ...stand, id: null }));
  server = await starten(serverOrdner);
  sw = await hauptFenster(server, 120000);
  const neuVerschluesselt = await server.evaluate(({ safeStorage }, d) => {
    const r = process.getBuiltinModule('node:fs').readFileSync(d);
    return r[0] === 0x7b ? null : safeStorage.encryptString(safeStorage.decryptString(r)).toString('base64');
  }, schl).catch(() => null);
  pruef('Unterbrochenes Einspielen (vor dem Tausch): Der bisherige Stand ist wieder da, nichts Halbes bleibt',
    await hat(sw, vorher) && ![neu, alt, `${schl}.neu`, stand.schlAlt, notiz].some((d) => fs.existsSync(d)), [neu, alt, `${schl}.neu`, stand.schlAlt, notiz].filter((d) => fs.existsSync(d)).join(', '));
  await beenden(server);
  await dbGestoppt();
  // Fall 2: Die Ordner sind getauscht, die Schlüssel-Datei und die Kennung noch nicht
  const kennung = '11111111-2222-4333-8444-555555555555';
  fs.mkdirSync(alt); // steht für die weggeschobenen bisherigen Daten
  fs.copyFileSync(schl, stand.schlAlt);
  // Die neue Schlüssel-Datei soll sich von der bisherigen unterscheiden. Unter Linux ist sie Text: gleicher Inhalt, ein
  // Zeilenende mehr. Unter Windows hat das Programm sie vorhin selbst neu verschlüsselt: gleicher Inhalt, andere Bytes.
  const schlBisher = fs.readFileSync(schl);
  const schlNeu = schlBisher[0] === 0x7b ? Buffer.concat([schlBisher, Buffer.from('\n')]) : (neuVerschluesselt ? Buffer.from(neuVerschluesselt, 'base64') : schlBisher);
  fs.writeFileSync(`${schl}.neu`, schlNeu);
  fs.writeFileSync(notiz, JSON.stringify({ ...stand, id: kennung }));
  server = await starten(serverOrdner);
  sw = await hauptFenster(server, 120000);
  pruef('Unterbrochenes Einspielen (nach dem Tausch): Schlüssel und Kennung werden nachgezogen',
    await hat(sw, vorher) && !fs.existsSync(`${schl}.neu`) && !fs.existsSync(notiz) && JSON.parse(fs.readFileSync(einst, 'utf8')).id === kennung
    && JSON.parse(fs.readFileSync(einst, 'utf8')).vorEinspielen?.ordner === alt && fs.existsSync(stand.schlAlt) && fs.readFileSync(schl).equals(schlNeu) && !schlNeu.equals(schlBisher));
  await beenden(server);
  await dbGestoppt();

  // ---------- Ernstfall: Der Server-PC ist ersetzt. Neu einrichten und die Sicherung einspielen (andere Schlüssel) ----------
  server = await starten(neuerPc, 1); // ohne Freigabe in der Firewall: Dieser Teil braucht das Netz nicht
  await (await einrichtung(server)).click('#server');
  // Erste Einrichtung abbrechen: Fenster schliessen beendet das Programm, nichts ist angelegt
  const kontoWarten = (e) => bis(async () => e.windows().find((x) => /konto\.html/.test(x.url())), 240000);
  let kw = await kontoWarten(server);
  let kontoZu = server.waitForEvent('close', { timeout: 60000 }).then(() => true, () => false);
  await kw?.close();
  pruef('Erste Einrichtung: Fenster schliessen beendet das Programm', !!kw && await kontoZu);
  dbPfad = path.join(neuerPc, 'datenbank');
  await dbGestoppt();
  let anlauf = await startenMitWahl(neuerPc, 1);
  server = anlauf.e;
  await anlauf.wahl();
  kw = await kontoWarten(server);
  pruef('Erste Einrichtung: nach dem Abbruch fragt der nächste Start wieder nach Firma und Konto', !!kw);
  // «Zurück zur Auswahl» gibt es als Ausweg (nicht angeklickt: Das Programm würde sich selbst neu starten)
  pruef('Erste Einrichtung: Ausweg «Zurück zur Auswahl» ist da', await kw?.locator('#zurueck').isVisible().catch(() => false) === true);
  sw = await hauptFenster(server, 240000, ERSATZ);
  dbPfad = path.join(neuerPc, 'datenbank');
  await sw.waitForSelector('input[type=password]', { timeout: 30000 }).catch(() => {});
  pruef('Neuer PC: leere Datenbank mit einem eigenen Konto, das Konto des bisherigen Servers gibt es hier noch nicht',
    (await api(sw, 'POST', '/api/login', { email: KONTO.email, passwort: KONTO.passwort })).status === 401 && (await anmelden(sw, ERSATZ)).daten?.user?.visum === ERSATZ.visum);
  const schlNeuerPc = fs.readFileSync(path.join(neuerPc, 'schluessel'));
  const idNeuerPc = JSON.parse(fs.readFileSync(path.join(neuerPc, 'einstellung.json'), 'utf8')).id;
  const dw3 = await datenFenster(server);
  const letzteSicherung = neueste(); // die Sicherung, die beim Beenden noch fertig geschrieben wurde
  await imFenster(server, dw3, () => dw3.click('#waehlen'), { auswahl: letzteSicherung, ms: 30000 });
  await antwort(server, 'Sicherung einspielen', 0);
  await dw3.fill('#pwE', sicherungsPasswort);
  m = await imFenster(server, dw3, () => dw3.click('#einspielForm button[type=submit]'), { ms: 300000 });
  const frageNeu = (await dialoge(server)).filter((d) => d.title === 'Sicherung einspielen').pop();
  pruef('Neuer PC: Sicherung eingespielt, Rückfrage bietet an, den bisherigen Server zu ersetzen (nicht angekreuzt)', m.gut && !!frageNeu?.checkboxLabel && frageNeu.checkboxChecked === false, `${m.text.slice(0, 60)} · ${String(frageNeu?.checkboxLabel).slice(0, 40)}`);
  await bis(async () => (await holen(sw, '/api/health')).status === 200, 60000);
  await sw.waitForSelector('input[type=password]', { timeout: 30000 }).catch(() => {});
  // Jetzt ist niemand angemeldet (es gelten die Konten der Sicherung). Im noch offenen Fenster bleibt nur «Sicherung
  // wählen» und «Einspielen» möglich (falls es die falsche Sicherung war), alles andere ist gesperrt.
  const nachZiel = await imFenster(server, dw3, () => dw3.click('#ziel'), { auswahl: sicherungOrdner, ms: 15000 });
  const nachWahl = await imFenster(server, dw3, () => dw3.click('#waehlen'), { auswahl: letzteSicherung, ms: 30000 });
  pruef('Daten und Sicherung nach dem Einspielen: ohne Anmeldung gesperrt, nur «Sicherung wählen» bleibt im offenen Fenster möglich',
    !nachZiel.gut && /Administration/.test(nachZiel.text) && nachWahl.gut && await dw3.locator('#einspielForm').isVisible(), `${nachZiel.text.slice(0, 60)} · ${nachWahl.text.slice(0, 40)}`);
  await dw3.fill('#pwE', sicherungsPasswort);
  const nochmal = await imFenster(server, dw3, () => dw3.click('#einspielForm button[type=submit]'), { ms: 300000 });
  pruef('Daten und Sicherung nach dem Einspielen: eine weitere Sicherung lässt sich im offenen Fenster ohne Anmeldung einspielen', nochmal.gut && /eingespielt/.test(nochmal.text), nochmal.text.slice(0, 60));
  await bis(async () => (await holen(sw, '/api/health')).status === 200, 60000);
  await sw.reload().catch(() => {});
  await sw.waitForSelector('input[type=password]', { timeout: 30000 }).catch(() => {});
  // Sobald sich wieder jemand anmeldet, endet die Ausnahme. Auch wenn die Person sich gleich wieder abmeldet,
  // ohne dass dazwischen ein Aufruf aus dem Fenster kam: Danach geht «Sicherung wählen» nicht mehr ohne Anmeldung.
  await anmelden(sw, ZWEI);
  await api(sw, 'POST', '/api/logout');
  const nachAbmeldung = await dw3.evaluate(() => window.rapport.sicherungWaehlen());
  pruef('Daten und Sicherung nach dem Einspielen: Mit der nächsten Anmeldung endet die Ausnahme (auch nach dem Abmelden)',
    nachAbmeldung.ok === false && nachAbmeldung.gesperrt === true && /anmelden/.test(nachAbmeldung.meldung), `${nachAbmeldung.meldung}`.slice(0, 70));
  await sw.waitForSelector('input[type=password]', { timeout: 30000 }).catch(() => {});
  await anmelden(sw, ZWEI);
  const ohneRolle = await dw3.evaluate(() => window.rapport.sicherungWaehlen());
  pruef('Daten und Sicherung: angemeldet ohne Rolle «Administration» geht auch «Sicherung wählen» nicht', ohneRolle.ok === false && ohneRolle.gesperrt === true && /Rolle «Administration» nicht/.test(ohneRolle.meldung), `${ohneRolle.meldung}`.slice(0, 70));
  await api(sw, 'POST', '/api/logout');
  await sw.reload();
  await sw.waitForSelector('input[type=password]', { timeout: 30000 }).catch(() => {});
  pruef('Neuer PC: nach dem Einspielen gelten die Konten der Sicherung (das Konto von vorhin nicht mehr)', (await api(sw, 'POST', '/api/login', { email: ERSATZ.email, passwort: ERSATZ.passwort })).status === 401);
  pruef('Neuer PC: Anmeldung mit dem Konto des bisherigen Servers, seine Daten sind da', (await anmelden(sw)).daten?.user?.visum === KONTO.visum && await hat(sw, vorher));
  pruef('Neuer PC: verschlüsseltes Feld ist lesbar (der Schlüssel dazu kam aus der Sicherung)', (await holen(sw, `/api/kandidat/${id}`)).daten?.ahvNr === testAhv);
  pruef('Neuer PC: Schlüssel kommen aus der Sicherung, die eigene Kennung bleibt (ohne Häkchen)',
    !fs.readFileSync(path.join(neuerPc, 'schluessel')).equals(schlNeuerPc) && JSON.parse(fs.readFileSync(path.join(neuerPc, 'einstellung.json'), 'utf8')).id === idNeuerPc);
  const gNeu = await geschuetzt(server, path.join(neuerPc, 'schluessel'));
  pruef('Neuer PC ohne Häkchen: Die verbundenen PCs des bisherigen Servers werden nicht übernommen (eigenes Geheimnis, leere Liste)',
    gNeu.pgOwner === gAlt.pgOwner && gAlt.pcs.length >= 1 && Array.isArray(gNeu.pcs) && gNeu.pcs.length === 0 && typeof gNeu.pcGeheim === 'string' && gNeu.pcGeheim !== gAlt.pcGeheim, `${gAlt.pcs.length} / ${gNeu.pcs?.length}`);
  await beenden(server);
  await dbGestoppt();
  anlauf = await startenMitWahl(neuerPc, 1);
  server = anlauf.e;
  await anlauf.wahl();
  sw = await hauptFenster(server, 120000);
  pruef('Neuer PC: nach einem Neustart laufen die eingespielten Daten weiter', await hat(sw, vorher));

  // ---------- Update von Version 0.3: In der Datenbank liegen noch die Testdaten der Demo ----------
  // Nachgestellt: Die Firma bekommt das Kennzeichen «Test», wie es die Testdaten der früheren Demo trugen.
  const schluesselText = await server.evaluate(({ safeStorage }, d) => {
    const r = process.getBuiltinModule('node:fs').readFileSync(d);
    return r[0] === 0x7b ? r.toString('utf8') : safeStorage.decryptString(r);
  }, path.join(neuerPc, 'schluessel'));
  const alsEigentuemer = async (sql) => {
    const db = new (require('pg').Client)({ host: '127.0.0.1', port: Number(fs.readFileSync(path.join(dbPfad, 'postmaster.pid'), 'utf8').split('\n')[3]), user: 'crm_owner', password: JSON.parse(schluesselText).pgOwner, database: 'crm' });
    await db.connect();
    try { return (await db.query(sql)).rows; } finally { await db.end(); }
  };
  await alsEigentuemer('UPDATE tenant SET is_test = true');
  // Eine Sicherung dieser «Demo» erstellen und wieder einspielen: Die Meldung sagt klar, dass damit keine Anmeldung mehr geht
  const demoOrdner = path.join(basis, 'demo sicherung');
  fs.mkdirSync(demoOrdner);
  if ((await holen(sw, '/api/me')).status !== 200) { await sw.waitForSelector('input[type=password]', { timeout: 30000 }).catch(() => {}); await anmelden(sw); }
  const dw4 = await datenFenster(server);
  await imFenster(server, dw4, () => dw4.click('#ziel'), { auswahl: demoOrdner });
  await dw4.fill('#pw1', sicherungsPasswort);
  await dw4.fill('#pw2', sicherungsPasswort);
  await imFenster(server, dw4, () => dw4.click('#passwortNeu button[type=submit]'));
  m = await imFenster(server, dw4, () => dw4.click('#sichern'), { ms: 240000 });
  const demoDatei = path.join(demoOrdner, fs.readdirSync(demoOrdner).find((d) => d.endsWith('.rcs')) ?? 'fehlt');
  await imFenster(server, dw4, () => dw4.click('#waehlen'), { auswahl: demoDatei, ms: 30000 });
  await antwort(server, 'Sicherung einspielen', 0);
  await dw4.fill('#pwE', sicherungsPasswort);
  const demoSicherung = m.gut;
  m = await imFenster(server, dw4, () => dw4.click('#einspielForm button[type=submit]'), { ms: 300000 });
  pruef('Sicherung mit Testdaten der Demo eingespielt: Die Meldung sagt, dass keine Anmeldung mehr geht und was der nächste Start fragt',
    demoSicherung && m.gut && /Testdaten der Demo/.test(m.text) && /keine Anmeldung/.test(m.text) && /nächsten Start/.test(m.text), m.text.slice(0, 120));
  await beenden(server);
  await dbGestoppt();
  anlauf = await startenMitWahl(neuerPc, 1);
  server = anlauf.e;
  const demoZu = server.waitForEvent('close', { timeout: 180000 }).then(() => true, () => false);
  await anlauf.wahl();
  const demoFrage = await warteDialog(server, (d) => /Testdaten der Demo/.test(d.message ?? ''), 120000);
  pruef('Update mit Demo-Daten: Das Programm fragt, bevor es etwas löscht (Vorgabe «Beenden»)',
    !!demoFrage && demoFrage.defaultId === 2 && demoFrage.cancelId === 2 && demoFrage.buttons[2] === 'Beenden' && /nicht rückgängig/.test(demoFrage.detail) && demoFrage.buttons[0] === 'Testdaten löschen und leer beginnen');
  pruef('Update mit Demo-Daten: «Beenden» beendet das Programm', await demoZu);
  await dbGestoppt();
  anlauf = await startenMitWahl(neuerPc, 1);
  server = anlauf.e;
  await antwort(server, 'In der Datenbank liegen noch die Testdaten der Demo', 0);
  await anlauf.wahl();
  sw = await hauptFenster(server, 240000, ERSATZ);
  pruef('Update mit Demo-Daten: ohne Zustimmung war nichts gelöscht (das Programm fragt wieder)', (await dialoge(server)).some((d) => /Testdaten der Demo/.test(d.message ?? '')));
  await sw.waitForSelector('input[type=password]', { timeout: 30000 }).catch(() => {});
  const nachLeeren = (await anmelden(sw, ERSATZ)).daten;
  pruef('Update mit Demo-Daten: nach «Testdaten löschen» folgt die erste Einrichtung, die Datenbank ist leer',
    (await api(sw, 'POST', '/api/logout')).status === 200 && (await api(sw, 'POST', '/api/login', { email: KONTO.email, passwort: KONTO.passwort })).status === 401
    && nachLeeren?.user?.visum === ERSATZ.visum && nachLeeren?.tenant?.name === ERSATZ.firma && nachLeeren?.tenant?.isTest === false
    && (await alsEigentuemer('SELECT (SELECT count(*) FROM candidate)::int AS k, (SELECT count(*) FROM app_user)::int AS b, (SELECT count(*) FROM activity)::int AS a'))[0].k === 0, JSON.stringify(nachLeeren?.tenant));
  const geheimes = [KONTO.passwort, ZWEI.passwort, ERSATZ.passwort, 'scrypt$'];
  const verraten = [serverOrdner, neuerPc, clientOrdner].flatMap((o) => ['protokoll.log', 'einstellung.json', 'datenbank.log'].map((d) => path.join(o, d)))
    .filter((d) => fs.existsSync(d) && geheimes.some((g) => fs.readFileSync(d).includes(g)));
  pruef('Passwörter der Konten (auch als Hash) stehen in keinem Protokoll und in keiner Einstellung', verraten.length === 0, verraten.join(', '));
  await beenden(server);
  await dbGestoppt();
})().catch((x) => { fehler.push(`Abbruch: ${x.message.split('\n')[0]}`); }).finally(async () => {
  await aufraeumen();
  const sortierung = /provider:\s+icu/.test(ende('protokoll.log', 400)) ? 'deutsch (ICU)' : 'einfach (C)';
  const firewall = process.platform === 'win32' ? ` Firewall an: ${ps("(Get-NetFirewallProfile | ForEach-Object { $_.Name + '=' + $_.Enabled }) -join ','")}. Regeln: ${firewallRegeln()}.` : '';
  console.log(`\n${ok} PASS, ${fehler.length} FAIL. Sortierung der Datenbank: ${sortierung}.${firewall}`);
  // GitHub zeigt diese Zeilen als Meldung beim Lauf an (je Meldung nur wenige Tausend Zeichen: darum einzeln)
  const melden = (art, titel, text) => { if (process.env.GITHUB_ACTIONS) console.log(`::${art} title=${titel}::${text.slice(0, 3500).replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A')}`); };
  if (fehler.length) {
    const zuletzt = laufend.at(-1)?.ordner ?? serverOrdner; // die Protokolle des Programms, das zuletzt lief
    const protokoll = ende('protokoll.log', 30, zuletzt);
    const datenbank = ende('datenbank.log', 20, zuletzt);
    console.log(`${fehler.join('\n')}\n--- protokoll.log ---\n${protokoll}\n--- datenbank.log ---\n${datenbank}`);
    melden('error', 'Rauchtest Desktop', `${ok} bestanden, ${fehler.length} Fehler:\n${fehler.join('\n')}\n${firewall}`);
    melden('error', 'Rauchtest Desktop: protokoll.log', protokoll);
    melden('error', 'Rauchtest Desktop: datenbank.log', datenbank);
  } else {
    melden('notice', 'Rauchtest Desktop', `${ok} Prüfungen bestanden (Server und Clients). Sortierung der Datenbank: ${sortierung}.${firewall}`);
  }
  try { fs.rmSync(basis, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch (x) { console.log(`Nicht gelöscht: ${basis} (${x.code ?? x.message})`); }
  process.exit(fehler.length ? 1 : 0);
});
