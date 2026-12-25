// Rapport CRM als Desktop-Programm (Demo): eigenes Fenster, eingebaute Datenbank, alles auf diesem Computer.
// Ablauf beim Start: Datenbank starten → Tabellen nachführen → Testdaten (nur wenn leer) → Server → Fenster.
import { BrowserWindow, Menu, app, clipboard, dialog, safeStorage, shell } from 'electron';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const hier = dirname(fileURLToPath(import.meta.url));
const daten = app.getPath('userData'); // Windows: %APPDATA%\Rapport CRM
const dbOrdner = join(daten, 'datenbank');
const protokollDatei = join(daten, 'protokoll.log');
const WUNSCH_PORT = 47311; // fester Port, damit Einstellungen im Fenster (z. B. Test-Notizen) erhalten bleiben

let fenster = null;
let api = null;
let geheim = null;
let adresse = '';
let pgLaeuft = false;
let schluss = false;

const protokoll = (text) => {
  try { appendFileSync(protokollDatei, `${new Date().toISOString()} ${String(text).trimEnd()}\n`); } catch { /* Protokoll ist nicht wichtig */ }
};

/** Programm ausführen und auf das Ende warten. Fehler tragen die letzten Zeilen der Ausgabe. */
function lauf(datei, args, env = {}, still = false) {
  return new Promise((ok, fehler) => {
    const p = spawn(datei, args, { env: { ...process.env, ...env }, windowsHide: true, stdio: still ? 'ignore' : ['ignore', 'pipe', 'pipe'] });
    let text = '';
    p.stdout?.on('data', (d) => { text += d; });
    p.stderr?.on('data', (d) => { text += d; });
    p.on('error', fehler);
    p.on('exit', (code) => {
      if (text.trim()) protokoll(`${basename(datei)} ${args[0]}: ${text}`);
      if (code === 0) ok(text);
      else fehler(new Error(`${basename(datei)} ${args[0]}: ${text.trim().slice(-600) || `Code ${code}`}`));
    });
  });
}

const pgProgramm = (name) => join(hier, 'pg', 'bin', process.platform === 'win32' ? `${name}.exe` : name);
const pgCtl = (args, env) => lauf(pgProgramm('pg_ctl'), [...args, '-D', dbOrdner], env, true);
const knoten = (skript, env) => lauf(process.execPath, [join(hier, 'api/src', skript)], { ELECTRON_RUN_AS_NODE: '1', NODE_ENV: 'development', ...env });

/** Freien Port suchen, wenn möglich den gewünschten */
const freierPort = (wunsch = 0) => new Promise((ok, fehler) => {
  const s = createServer();
  s.once('error', () => (wunsch ? freierPort(0).then(ok, fehler) : fehler(new Error('Kein freier Port'))));
  s.listen(wunsch, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); });
});

/** Passwörter und Schlüssel: beim ersten Start zufällig erzeugt, nur im Benutzerordner, nie im Code */
function geheimnisse() {
  const datei = join(daten, 'schluessel');
  if (existsSync(datei)) {
    const roh = readFileSync(datei);
    return JSON.parse(roh[0] === 0x7b ? roh.toString('utf8') : safeStorage.decryptString(roh));
  }
  const hex = (n) => randomBytes(n).toString('hex');
  const g = { pgSuper: hex(16), pgOwner: hex(16), pgApp: hex(16), dataKey: randomBytes(32).toString('base64'), seedPasswort: `Test-${hex(4)}` };
  const text = JSON.stringify(g);
  // Windows schützt die Datei mit dem Benutzerkonto (DPAPI)
  writeFileSync(datei, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text) : text, { mode: 0o600 });
  return g;
}

async function datenbankStarten(g) {
  if (!existsSync(join(dbOrdner, 'PG_VERSION'))) {
    status('Datenbank wird eingerichtet (nur beim ersten Start) …');
    const pw = join(daten, 'pw.tmp');
    writeFileSync(pw, g.pgSuper, { mode: 0o600 });
    const basis = ['-D', dbOrdner, '-U', 'postgres', '-A', 'scram-sha-256', '--pwfile', pw, '-E', 'UTF8', '--locale=C'];
    try {
      // Deutsche Sortierung (ä bei a). Geht das auf einem Computer nicht, dann ohne.
      await lauf(pgProgramm('initdb'), [...basis, '--locale-provider=icu', '--icu-locale=de-CH']).catch(() => {
        rmSync(dbOrdner, { recursive: true, force: true });
        return lauf(pgProgramm('initdb'), basis);
      });
    } finally {
      rmSync(pw, { force: true });
    }
  }
  // Läuft sie noch von einem Absturz her? Dann sauber stoppen.
  if (await pgCtl(['status']).then(() => true, () => false)) await pgCtl(['stop', '-m', 'fast', '-w']);
  const port = await freierPort();
  await pgCtl(['start', '-w', '-l', join(daten, 'datenbank.log')], { PGPORT: String(port) });
  pgLaeuft = true;

  // Rollen wie auf dem Server: crm_owner (Tabellen), crm_app (Programm, ohne BYPASSRLS)
  const c = new pg.Client({ host: '127.0.0.1', port, user: 'postgres', password: g.pgSuper, database: 'postgres' });
  await c.connect();
  try {
    const fehlt = async (sql, wert) => (await c.query(sql, [wert])).rowCount === 0;
    if (await fehlt('SELECT 1 FROM pg_roles WHERE rolname = $1', 'crm_owner')) await c.query(`CREATE ROLE crm_owner LOGIN PASSWORD '${g.pgOwner}'`);
    if (await fehlt('SELECT 1 FROM pg_roles WHERE rolname = $1', 'crm_app')) await c.query(`CREATE ROLE crm_app LOGIN PASSWORD '${g.pgApp}' NOBYPASSRLS`);
    if (await fehlt('SELECT 1 FROM pg_database WHERE datname = $1', 'crm')) await c.query('CREATE DATABASE crm OWNER crm_owner');
  } finally {
    await c.end();
  }
  return { owner: `postgres://crm_owner:${g.pgOwner}@127.0.0.1:${port}/crm`, app: `postgres://crm_app:${g.pgApp}@127.0.0.1:${port}/crm` };
}

async function serverStarten(g, dbUrl) {
  const port = await freierPort(WUNSCH_PORT);
  api = spawn(process.execPath, [join(hier, 'api/src/server.mjs')], {
    env: {
      ...process.env, ELECTRON_RUN_AS_NODE: '1', NODE_ENV: 'development',
      DATABASE_URL: dbUrl, DATA_KEY: g.dataKey, HOST: '127.0.0.1', PORT: String(port), WEB_DIST: join(hier, 'web'),
    },
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let ausgabe = '';
  for (const kanal of [api.stdout, api.stderr]) kanal.on('data', (d) => { ausgabe = (ausgabe + d).slice(-600); protokoll(d); });
  api.on('exit', () => { if (!schluss) fehlerEnde(new Error(`Der Server des Programms wurde beendet.\n${ausgabe.trim()}`)); });
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 150; i++) {
    if (await fetch(`${url}/api/health`).then((r) => r.ok, () => false)) return url;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Der Server des Programms antwortet nicht.');
}

async function aufraeumen() {
  schluss = true;
  api?.kill();
  if (pgLaeuft) await pgCtl(['stop', '-m', 'fast', '-w']).catch((e) => protokoll(e.message));
}

function fehlerEnde(e) {
  if (schluss) return;
  protokoll(e.stack ?? e.message);
  dialog.showErrorBox('Rapport CRM konnte nicht starten', `${e.message}\n\nProtokoll: ${protokollDatei}`);
  app.quit();
}

// ---------- Fenster ----------

const startSeite = `<!doctype html><meta charset="utf-8"><title>Rapport CRM</title>
<body style="margin:0;height:100vh;display:grid;place-items:center;font-family:Segoe UI,system-ui,sans-serif;background:#fff;color:#1f2937">
<div style="text-align:center"><div style="font-size:26px;font-weight:600;color:#176b6b">Rapport CRM</div>
<p id="s" style="margin-top:12px;color:#4b5563">Startet …</p></div></body>`;

function status(text) {
  fenster?.webContents.executeJavaScript(`document.getElementById('s') && (document.getElementById('s').textContent = ${JSON.stringify(text)})`).catch(() => {});
}

async function anmeldungZeigen() {
  if (!geheim || !fenster) return;
  const { response } = await dialog.showMessageBox(fenster, {
    type: 'info', title: 'Demo-Anmeldung', message: 'Demo mit erfundenen Testdaten',
    detail: `E-Mail: adm@example.com (Administration)\nAndere Rollen: sme@example.com (Backoffice), vha@example.com (Berater Zürich), lbr@example.com (Berater Bern)\n\nPasswort: ${geheim.seedPasswort}`,
    buttons: ['Passwort kopieren', 'Schliessen'], defaultId: 0, cancelId: 1,
  });
  if (response === 0) clipboard.writeText(geheim.seedPasswort);
}

function menue() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Datei', submenu: [{ label: 'Beenden', role: 'quit' }] },
    { label: 'Bearbeiten', submenu: [
      { label: 'Rückgängig', role: 'undo' }, { label: 'Wiederholen', role: 'redo' }, { type: 'separator' },
      { label: 'Ausschneiden', role: 'cut' }, { label: 'Kopieren', role: 'copy' }, { label: 'Einfügen', role: 'paste' }, { label: 'Alles markieren', role: 'selectAll' },
    ] },
    { label: 'Ansicht', submenu: [
      { label: 'Neu laden', role: 'reload', accelerator: 'F5' }, { type: 'separator' },
      { label: 'Grösser', role: 'zoomIn' }, { label: 'Kleiner', role: 'zoomOut' }, { label: 'Normale Grösse', role: 'resetZoom' }, { type: 'separator' },
      { label: 'Vollbild', role: 'togglefullscreen' },
    ] },
    { label: 'Hilfe', submenu: [
      { label: 'Demo-Anmeldung zeigen', click: anmeldungZeigen },
      { label: `Version ${app.getVersion()} (Demo)`, enabled: false },
    ] },
  ]));
}

function fensterOeffnen() {
  fenster = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1024, minHeight: 680, title: 'Rapport CRM', icon: join(hier, 'icon.png'), backgroundColor: '#ffffff',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  const inhalt = fenster.webContents;
  const fremd = (url) => !!adresse && !url.startsWith(adresse) && !url.startsWith('data:') && !url.startsWith('blob:');
  const aussen = (url) => { if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url); };
  // Fremde Adressen (E-Mail, Telefon, Webseiten) öffnet das Standardprogramm des Computers
  inhalt.setWindowOpenHandler(({ url }) => { if (!fremd(url)) return { action: 'allow' }; aussen(url); return { action: 'deny' }; });
  inhalt.on('will-navigate', (e, url) => { if (fremd(url)) { e.preventDefault(); aussen(url); } });
  // Die Web-App warnt vor ungespeicherten Änderungen: hier als Rückfrage
  inhalt.on('will-prevent-unload', (e) => {
    const wahl = dialog.showMessageBoxSync(fenster, {
      type: 'question', buttons: ['Bleiben', 'Verlassen'], defaultId: 0, cancelId: 0,
      message: 'Es gibt ungespeicherte Änderungen.', detail: 'Wirklich verlassen? Die Änderungen gehen verloren.',
    });
    if (wahl === 1) e.preventDefault();
  });
  // Rechtsklick wie im Browser
  inhalt.on('context-menu', (_e, p) => {
    const punkte = [];
    if (p.isEditable) punkte.push({ label: 'Ausschneiden', role: 'cut', enabled: p.editFlags.canCut });
    if (p.isEditable || p.selectionText) punkte.push({ label: 'Kopieren', role: 'copy', enabled: p.editFlags.canCopy });
    if (p.isEditable) punkte.push({ label: 'Einfügen', role: 'paste', enabled: p.editFlags.canPaste }, { label: 'Alles markieren', role: 'selectAll' });
    if (punkte.length) Menu.buildFromTemplate(punkte).popup({ window: fenster });
  });
  fenster.on('closed', () => { fenster = null; });
  return fenster.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(startSeite)}`);
}

async function start() {
  mkdirSync(daten, { recursive: true });
  if (existsSync(protokollDatei) && statSync(protokollDatei).size > 2_000_000) rmSync(protokollDatei);
  menue();
  await fensterOeffnen();
  geheim = geheimnisse();
  status('Datenbank startet …');
  const db = await datenbankStarten(geheim);
  status('Tabellen werden geprüft …');
  await knoten('db/migrate.mjs', { DATABASE_URL_OWNER: db.owner });
  await knoten('db/seed.mjs', { DATABASE_URL_OWNER: db.owner, SEED_PASSWORD: geheim.seedPasswort, SEED_NUR_LEER: 'ja', DEMO_KLEIN: 'ja' });
  status('Programm startet …');
  adresse = await serverStarten(geheim, db.app);
  if (!fenster) return;
  await fenster.loadURL(adresse);
  // Nicht angemeldet: Demo-Zugang zeigen
  const angemeldet = await fenster.webContents.executeJavaScript("fetch('/api/me').then((r) => r.ok, () => false)").catch(() => true);
  if (!angemeldet) await anmeldungZeigen();
}

app.setAppUserModelId('ch.rapport-crm.desktop');
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (fenster) { if (fenster.isMinimized()) fenster.restore(); fenster.focus(); } });
  app.on('window-all-closed', () => app.quit());
  let fertig = false;
  app.on('before-quit', (e) => {
    if (fertig) return;
    e.preventDefault();
    aufraeumen().finally(() => { fertig = true; app.quit(); });
  });
  app.whenReady().then(start).catch(fehlerEnde);
}
