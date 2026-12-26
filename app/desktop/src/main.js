// Rapport CRM als Desktop-Programm (Demo): eigenes Fenster, eine Datenbank für alle PCs im Büro.
// Beim ersten Start wählt man: «Dieser PC ist der Server» oder «Mit Server verbinden».
//   Server: eingebaute Datenbank + Programm-Server, erreichbar im Büronetz. Läuft weiter, wenn das Fenster zu ist.
//   Client: keine eigene Datenbank. Das Fenster arbeitet mit dem Server-PC.
import { BrowserWindow, Menu, Tray, app, dialog, ipcMain, nativeImage, safeStorage, screen, session, shell } from 'electron';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, rmdirSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { access, rm } from 'node:fs/promises';
import { createConnection, createServer } from 'node:net';
import { hostname, networkInterfaces, userInfo } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { baum, kaltBereit, kontrolle, kopieren, mitGeduld, pgVersion, summe } from './kalt.js';
import { SUCH_PORT, antworter, suchen } from './netz.js';
import { CODE_MINUTEN, MAX_PCS, codeNeu, codeNormal, codeSchluessel, codeZeigen, handschlag, koppeln, standVon, tunnel } from '../../api/src/netz/kopplung.ts';
import { geheimGut, pcsAus, pcsNachEinspielen } from './pcliste.js';
import { PASSWORT_MIN, einspielen as sicherungAuspacken, kopf as sicherungKopf, passwortStimmt, pruefen as sicherungPruefen, sichern } from './sicherung.js';
import { benutzerSid, cloudWurzeln, freierPlatz, istInnerhalb, laufwerkFragen, laufwerkUrteil, nurFuerMich, pfadPruefen, schreibbar, zugriffGeben } from './ziel.js';

const hier = dirname(fileURLToPath(import.meta.url));
const daten = app.getPath('userData'); // Windows: %APPDATA%\Rapport CRM
const protokollDatei = join(daten, 'protokoll.log');
const einstellungDatei = join(daten, 'einstellung.json');
const symbol = join(hier, 'icon.png');
const PORT = 47311; // fester Port im Büronetz: Hier kommen die verbundenen PCs an (verschlüsselt)
const PORT_LOKAL = 47310; // nur auf diesem PC: Programm-Server für das eigene Fenster (fest, damit Einstellungen im Fenster bleiben)
const FIREWALL_REGEL = 'Rapport CRM Server';

let einstellung = {}; // { id, art: 'server' | 'client', adresse, serverId, name, hinweis, datenOrdner, datenbankDa, sicherungOrdner, letzteSicherung }
/** Ordner, in dem die Datenbank liegt: der Benutzerordner oder der gewählte Speicherort */
const datenOrdner = () => einstellung.datenOrdner || daten;
const dbOrdner = () => join(datenOrdner(), 'datenbank');
let fenster = null;
let einrichtung = null; // { fenster, fertig } solange das Einrichtungsfenster offen ist
let tray = null;
let api = null;
let suchStopp = null; // Server: stoppt die Antwort auf die Netzsuche
let weiterleiter = null; // Client: leitet das Fenster an den Server-PC weiter
let startLauf = null; // der laufende Start: beim Beenden wird er abgewartet, nie mittendrin verlassen
let neuWahl = false; // «Verbindung ändern»: nach dem Beenden neu wählen
let neuStart = false; // nach dem Beenden gleich wieder starten
let ziel = null; // Client: Adresse des Server-PCs (URL)
let netzOffen = true; // Server: dürfen die anderen PCs zugreifen (Windows-Firewall)?
let geheim = null;
let adresse = ''; // was das Fenster lädt (immer dieser PC: http://127.0.0.1:…)
let pgLaeuft = false;
let bereit = false;
let amBeenden = false; // Beenden läuft (kann noch abgebrochen werden)
let schluss = false; // Aufräumen läuft, kein Zurück

const istServer = () => einstellung.art === 'server';
const protokoll = (text) => {
  try { appendFileSync(protokollDatei, `${new Date().toISOString()} ${String(text).trimEnd()}\n`); } catch { /* Protokoll ist nicht wichtig */ }
};
/** Datei ersetzen, ohne dass je eine halbe Datei liegt: daneben schreiben, auf den Datenträger zwingen, umbenennen */
function festSchreiben(datei, inhalt, mode = 0o600) {
  const neu = `${datei}.tmp`;
  const fd = openSync(neu, 'w', mode);
  try { writeSync(fd, inhalt); fsyncSync(fd); } finally { closeSync(fd); }
  geduldig(() => renameSync(neu, datei));
}
/** Windows gibt Dateien manchmal spät frei (Virenscanner, Suchindex): bei «belegt» kurz warten und nochmals.
 *  Ohne await, für kurze Schritte, die nicht unterbrochen werden sollen. */
function geduldig(tun, versuche = 20) {
  for (let i = 0; ; i++) {
    try { return tun(); } catch (e) {
      if (i >= versuche || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150);
    }
  }
}
const speichern = () => festSchreiben(einstellungDatei, JSON.stringify(einstellung, null, 2), 0o644);
/** Rückfrage oder Hinweis, am Fenster wenn eines offen ist */
const frage = (optionen) => (fenster ? dialog.showMessageBox(fenster, optionen) : dialog.showMessageBox(optionen));

/** Programm ausführen und auf das Ende warten. Fehler tragen die letzten Zeilen der Ausgabe. */
function lauf(datei, args, env = {}, still = false, ohneProtokoll = false) {
  return new Promise((ok, fehler) => {
    const p = spawn(datei, args, { env: { ...process.env, ...env }, windowsHide: true, stdio: still ? 'ignore' : ['ignore', 'pipe', 'pipe'] });
    let text = '';
    p.stdout?.on('data', (d) => { text += d; });
    p.stderr?.on('data', (d) => { text += d; });
    p.on('error', fehler);
    p.on('exit', (code) => {
      if (text.trim() && !ohneProtokoll) protokoll(`${basename(datei)} ${args[0]}: ${text}`);
      if (code === 0) ok(text);
      else fehler(new Error(`${basename(datei)} ${args[0]}: ${text.trim().slice(-600) || `Code ${code}`}`));
    });
  });
}

const pgProgramm = (name) => join(hier, 'pg', 'bin', process.platform === 'win32' ? `${name}.exe` : name);
const pgCtl = (args, env) => lauf(pgProgramm('pg_ctl'), [...args, '-D', dbOrdner()], env, true);
const knoten = (skript, env) => lauf(process.execPath, [join(hier, 'api/src', skript)], { ELECTRON_RUN_AS_NODE: '1', NODE_ENV: 'development', ...env });

/** Antwortet auf diesem PC schon etwas auf dem Port? */
const belegt = (port) => new Promise((ok) => {
  const c = createConnection({ port, host: '127.0.0.1' });
  c.once('connect', () => { c.destroy(); ok(true); });
  c.once('error', () => ok(false));
});

/** Freien Port suchen, wenn möglich den gewünschten */
async function freierPort(wunsch = 0) {
  if (wunsch && await belegt(wunsch)) wunsch = 0;
  return new Promise((ok, fehler) => {
    const s = createServer();
    s.once('error', () => (wunsch ? freierPort(0).then(ok, fehler) : fehler(new Error('Kein freier Port'))));
    s.listen(wunsch, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); });
  });
}

/** Antwortet unter der Adresse ein Rapport CRM? */
const erreichbar = (url) => fetch(`${url}/api/health`, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false);

/** Adressen dieses PCs im Büronetz (ohne Docker, WSL und andere virtuelle Netze) */
function netzAdressen() {
  const sammeln = (ohne) => {
    const a = [];
    for (const [name, liste] of Object.entries(networkInterfaces())) {
      if (ohne.test(name)) continue;
      for (const n of liste ?? []) if (n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254.')) a.push(n.address);
    }
    return a;
  };
  const a = sammeln(/vethernet|wsl|docker|virtual|vmware|hyper-v|loopback|bluetooth|tailscale|zerotier/i);
  // Hängt die Netzkarte an einem Hyper-V-Switch, heisst auch das echte Büronetz «vEthernet (…)»: dann nur die sicher internen weglassen
  return a.length ? a : sammeln(/\((wsl|default switch|docker|nat)|loopback|bluetooth/i);
}

/** Passwörter und Schlüssel: beim ersten Start zufällig erzeugt, nur im Benutzerordner, nie im Code */
const schluesselDatei = join(daten, 'schluessel');
/** Schlüssel-Datei schreiben. Windows schützt sie mit dem Benutzerkonto (DPAPI). */
function geheimSchreiben(g, datei = schluesselDatei) {
  const text = JSON.stringify(g);
  festSchreiben(datei, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text) : text);
}
function geheimnisse() {
  if (existsSync(schluesselDatei)) {
    try {
      const roh = readFileSync(schluesselDatei);
      return JSON.parse(roh[0] === 0x7b ? roh.toString('utf8') : safeStorage.decryptString(roh));
    } catch (e) {
      protokoll(`Schlüssel-Datei: ${e.message}`);
      throw new DatenFehlen(schluesselDatei, true);
    }
  }
  // Neue Schlüssel passen zu keiner bestehenden Datenbank: dann lieber klar melden
  if (einstellung.datenbankDa) throw new DatenFehlen(schluesselDatei, true);
  const hex = (n) => randomBytes(n).toString('hex');
  const g = { pgSuper: hex(16), pgOwner: hex(16), pgApp: hex(16), dataKey: randomBytes(32).toString('base64') };
  geheimSchreiben(g);
  return g;
}

// ---------- Server: Datenbank, Programm-Server, Freigabe im Netz ----------

const weg = { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }; // Windows gibt Dateien manchmal spät frei (Virenscanner)
/** Die Datenbank wurde schon eingerichtet, aber ihr Ordner ist nicht da oder die Schlüssel dazu sind nicht lesbar */
class DatenFehlen extends Error {
  constructor(pfad, schluessel = false) {
    super(schluessel ? `Die Schlüssel zu den Daten lassen sich nicht lesen: ${pfad}` : `Der Ordner mit den Daten wurde nicht gefunden: ${pfad}`);
    this.pfad = pfad;
    this.schluessel = schluessel;
  }
}

async function datenbankStarten(g) {
  // Einrichten in einem Zwischenordner, erst nach Erfolg umbenennen: Ein Abbruch mittendrin (Absturz, Strom weg)
  // hinterlässt so nie eine halbe Datenbank, die als fertig gilt.
  const ordner = dbOrdner();
  const neu = `${ordner}.neu`;
  const pw = join(daten, 'pw.tmp');
  rmSync(pw, { force: true });
  if (!existsSync(join(ordner, 'PG_VERSION'))) {
    // Schon einmal eingerichtet, aber der Ordner ist weg (Laufwerk nicht angeschlossen, gesperrt, anderer Buchstabe):
    // nie still eine leere Datenbank anlegen, sonst arbeitet das Büro in einem leeren CRM weiter.
    if (einstellung.datenbankDa) throw new DatenFehlen(ordner);
    status('Datenbank wird eingerichtet (nur beim ersten Start) …');
    rmSync(neu, weg);
    rmSync(ordner, weg);
    writeFileSync(pw, g.pgSuper, { mode: 0o600 });
    const basis = ['-D', neu, '-U', 'postgres', '-A', 'scram-sha-256', '--pwfile', pw, '-E', 'UTF8', '--locale=C'];
    try {
      // Deutsche Sortierung (ä bei a). Geht das auf einem Computer nicht, dann ohne.
      await lauf(pgProgramm('initdb'), [...basis, '--locale-provider=icu', '--icu-locale=de-CH']).catch(() => {
        rmSync(neu, weg);
        return lauf(pgProgramm('initdb'), basis);
      });
    } finally {
      rmSync(pw, { force: true });
    }
    for (let i = 0; ; i++) {
      try { renameSync(neu, ordner); break; } catch (e) {
        if (i >= 40 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
        await new Promise((r) => setTimeout(r, 250));
      }
    }
  }
  if (!einstellung.datenbankDa) { einstellung.datenbankDa = true; speichern(); }
  // Läuft sie noch von einem Absturz her? Dann sauber stoppen.
  if (await pgCtl(['status']).then(() => true, () => false)) await pgCtl(['stop', '-m', 'fast', '-w']);
  const port = await freierPort();
  // Die Datenbank selbst hört nur auf diesen PC. Ins Büronetz geht nur der Programm-Server.
  await pgCtl(['start', '-w', '-l', join(daten, 'datenbank.log')], { PGPORT: String(port) }).catch((e) => { e.dbStart = true; throw e; });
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
  // Verbundene PCs: Geheimnis und Liste liegen in der Schlüssel-Datei dieses PCs. Beim ersten Mal anlegen (auch nach einem Update).
  if (!geheimGut(geheim.pcGeheim)) {
    geheim = { ...geheim, pcGeheim: randomBytes(32).toString('base64'), pcs: [] };
    geheimSchreiben(geheim);
  }
  geheim.pcs = pcsAus(geheim.pcs);
  const kind = spawn(process.execPath, [join(hier, 'api-start.mjs')], {
    env: {
      ...process.env, ELECTRON_RUN_AS_NODE: '1', NODE_ENV: 'development', // development: Cookie ohne «Secure», weil das Fenster http://127.0.0.1 auf dem eigenen PC lädt
      // Der Programm-Server selbst hört nur auf diesem PC. Die anderen PCs kommen über den verschlüsselten Netz-Zugang
      // (NETZ_PORT), und nur, wenn sie verbunden sind. Ohne Firewall-Freigabe gibt es keinen Netz-Zugang.
      DATABASE_URL: dbUrl, DATA_KEY: g.dataKey, HOST: '127.0.0.1', PORT: String(PORT_LOKAL), WEB_DIST: join(hier, 'web'),
      NETZ_PORT: netzOffen ? String(PORT) : '', PC_GEHEIM: geheim.pcGeheim, PCS: Buffer.from(JSON.stringify(geheim.pcs.map((p) => p.id))).toString('base64'),
      SERVER_ID: einstellung.id, SERVER_NAME: hostname().slice(0, 60),
    },
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], // ipc: der Server merkt, wenn dieses Programm weg ist
  });
  api = kind;
  let ausgabe = '';
  for (const kanal of [kind.stdout, kind.stderr]) kanal.on('data', (d) => { ausgabe = (ausgabe + d).slice(-600); protokoll(d); });
  const beendet = () => new Error(`Der Server des Programms wurde beendet.\n${ausgabe.trim()}`);
  // Im Betrieb: melden und beenden. Beim Start meldet es die Schleife unten (eine Meldung, kein Warten).
  // Hält das Programm den Server selbst an (Sicherung), ist «api» schon ein anderer oder leer: dann keine Meldung.
  kind.on('exit', () => { if (api === kind && !schluss && bereit && !inWartung) fehlerEnde(beendet()); });
  // Der eigene Server meldet sich über den eigenen Kanal. Erst dann gilt die Antwort auf dem Port als seine
  // (sonst könnte ein fremdes Programm den Port in der Pause einer Sicherung besetzen und als das CRM gelten).
  let meldet = false;
  kind.on('message', (m) => { if (m === 'bereit') meldet = true; else torMeldung(kind, m); });
  const url = `http://127.0.0.1:${PORT_LOKAL}`;
  for (let i = 0; i < 150; i++) {
    weiter();
    if (kind.exitCode !== null || kind.signalCode) throw beendet();
    if (meldet && await erreichbar(url)) return url;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Der Server des Programms antwortet nicht.');
}

/** Windows-Firewall: Zugriff aus dem eigenen Netz erlauben. Windows fragt einmal nach der Erlaubnis (Administrator).
 *  Die Freigabe muss stehen, BEVOR das Programm ins Netz hört: Sonst fragt Windows selbst, und ein «Abbrechen»
 *  dort legt Sperren an, die jede spätere Freigabe aushebeln. Ohne Freigabe bleibt das Programm darum auf diesem PC. */
async function firewallFreigeben() {
  if (process.platform !== 'win32') return true;
  const exe = process.execPath;
  const system = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');
  const steht = () => einstellung.firewall === exe
    && lauf(join(system, 'netsh.exe'), ['advfirewall', 'firewall', 'show', 'rule', `name=${FIREWALL_REGEL}`], {}, false, true).then(() => true, () => false);
  if (await steht()) return true;
  const { response } = await frage({
    type: 'info', title: 'Freigabe in der Windows-Firewall', message: 'Zugriff für die anderen PCs im Büro erlauben',
    detail: 'Damit sich die anderen PCs verbinden können, braucht es eine Freigabe in der Windows-Firewall. Sie gilt für Geräte im gleichen Netz wie dieser PC, auch in einem fremden Netz: Den Server-PC darum nicht in fremde Netze mitnehmen (zum Beispiel Hotel-WLAN).\n\nWindows fragt gleich nach der Erlaubnis: bitte mit «Ja» bestätigen. Dafür braucht es ein Konto mit Administrator-Rechten.',
    buttons: ['Freigeben', 'Später'], defaultId: 0, cancelId: 1,
  });
  let grund = 'Die Freigabe wurde auf später verschoben.';
  if (response === 0) {
    const powershell = join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const kodiert = (text) => Buffer.from(text, 'utf16le').toString('base64');
    const regel = (art, port) => `netsh advfirewall firewall add rule name="${FIREWALL_REGEL}" dir=in action=allow protocol=${art} localport=${port} remoteip=localsubnet program="$e" | Out-Null`;
    // Zuerst alle eingehenden Regeln für genau dieses Programm weg (auch Sperren von Windows), dann die zwei Freigaben
    const innen = [
      // Pfade kodiert einsetzen: so kann kein Zeichen im Benutzernamen (Apostroph, $ …) das Skript verändern
      `$e = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('${kodiert(exe)}'))`, 'netsh advfirewall firewall delete rule name=all dir=in program="$e" | Out-Null',
      regel('TCP', PORT), 'if ($LASTEXITCODE -ne 0) { exit 2 }', regel('UDP', SUCH_PORT), 'if ($LASTEXITCODE -ne 0) { exit 3 }', 'exit 0',
    ].join('\n');
    const aussen = [
      'try {',
      `  $ps = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('${kodiert(powershell)}'))`,
      `  $p = Start-Process -FilePath $ps -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ErrorAction Stop -ArgumentList '-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-EncodedCommand','${kodiert(innen)}'`,
      '  exit $p.ExitCode',
      '} catch { exit 1223 }', // abgelehnt oder keine Administrator-Rechte
    ].join('\n');
    const code = await new Promise((ok) => {
      const p = spawn(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', kodiert(aussen)], { windowsHide: true, stdio: 'ignore' });
      p.on('error', () => ok(-1));
      p.on('exit', (c) => ok(c ?? -1));
    });
    protokoll(`Firewall-Freigabe: Code ${code}`);
    if (code === 0) {
      einstellung.firewall = exe;
      speichern();
      if (await steht()) return true;
    }
    grund = code === 1223 ? 'Windows hat die Freigabe nicht erlaubt (abgelehnt oder keine Administrator-Rechte).' : `Die Freigabe hat nicht geklappt (Code ${code}).`;
  }
  await frage({
    type: 'warning', title: 'Rapport CRM', message: 'Die anderen PCs können sich noch nicht verbinden',
    detail: `${grund}\n\nDieser PC arbeitet vorerst allein. Rapport CRM beenden und neu starten: dann fragt das Programm wieder.`,
    buttons: ['Verstanden'],
  });
  return false;
}

/** Zwischen den Schritten des Starts: Wird gerade beendet, hier aufhören (der laufende Schritt ist dann sauber fertig) */
class Abbruch extends Error {}
const weiter = () => { if (amBeenden || schluss) throw new Abbruch('Start abgebrochen'); };

// ---------- Server: erste Einrichtung (Firma, erste Filiale, eigenes Konto) ----------

let dbEigentuemer = ''; // Adresse der Datenbank als Eigentümer, vom letzten Start der Dienste (für die Einrichtung)
let konto = null; // { fenster, url, owner, fertig, lauf } solange das Fenster «Firma und eigenes Konto» offen ist

/** Skript der Einrichtung als Eigentümer der Datenbank. Der Auftrag (mit Passwort) geht über die Standardeingabe
 *  und steht nie im Protokoll. Antwort: leer | test | bereit. */
function einrichtenLauf(owner, auftrag) {
  return new Promise((ok, fehler) => {
    const p = spawn(process.execPath, [join(hier, 'api/src', 'db/einrichten.mjs')], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', NODE_ENV: 'development', DATABASE_URL_OWNER: owner }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    });
    let aus = '';
    let nebenbei = '';
    p.stdout.on('data', (d) => { aus += d; });
    p.stderr.on('data', (d) => { nebenbei += d; });
    p.on('error', fehler);
    // «close» statt «exit»: Erst dann ist die Ausgabe ganz gelesen
    p.on('close', () => {
      if (nebenbei.trim()) protokoll(`Einrichtung: ${nebenbei.trim().slice(-600)}`);
      const zeile = aus.split(/\r?\n/).find((l) => l.startsWith('ERGEBNIS ') || l.startsWith('FEHLER ')) ?? '';
      try {
        const wert = JSON.parse(zeile.slice(zeile.indexOf(' ') + 1));
        if (zeile.startsWith('ERGEBNIS ') && ['leer', 'test', 'bereit'].includes(wert.stand)) ok(wert.stand);
        else fehler(new Hinweis(String(wert.meldung || 'Die Einrichtung ist gescheitert.')));
      } catch {
        fehler(new Error('Die Einrichtung der Datenbank hat nicht geantwortet.'));
      }
    });
    p.stdin.on('error', () => {});
    p.stdin.end(JSON.stringify(auftrag));
  });
}

/** Fenster «Firma und eigenes Konto». Antwort true: angelegt. false: Fenster geschlossen, nichts angelegt.
 *  Wird das Fenster geschlossen, während gerade angelegt wird, wartet die Antwort auf das Ergebnis: Die Datenbank
 *  wird nie unter der laufenden Arbeit angehalten. */
function kontoFenster(owner) {
  return new Promise((ok, fehler) => {
    const f = new BrowserWindow({
      // Kleine Bildschirme: nie höher als der Platz, der Inhalt lässt sich dann rollen
      width: 580, height: Math.min(820, screen.getPrimaryDisplay().workAreaSize.height - 20), resizable: false, minimizable: false,
      title: 'Rapport CRM: Firma und eigenes Konto', icon: symbol, backgroundColor: '#ffffff',
      ...(fenster ? { parent: fenster, modal: true } : {}),
      webPreferences: { preload: join(hier, 'konto-preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    f.removeMenu();
    const k = { fenster: f, url: '', owner, arbeit: null, angelegt: false, ladeFehler: null };
    konto = k;
    f.on('closed', async () => {
      await k.arbeit?.catch(() => {});
      if (konto === k) konto = null;
      if (k.ladeFehler) fehler(k.ladeFehler); else ok(k.angelegt);
    });
    f.webContents.on('will-navigate', (e) => e.preventDefault());
    f.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    f.loadFile(join(hier, 'konto.html')).then(() => { k.url = f.webContents.getURL(); }, (e) => {
      k.ladeFehler = new Error(`Das Fenster «Firma und eigenes Konto» liess sich nicht öffnen: ${e.message}`);
      f.destroy();
    });
  });
}

/** Nur das Fenster «Firma und eigenes Konto» darf diese Aufrufe machen */
const vonKonto = (e) => {
  const inhalt = konto?.fenster.webContents;
  if (!inhalt || !konto.url || e.sender !== inhalt || e.senderFrame !== inhalt.mainFrame || e.senderFrame.url !== konto.url) throw new Error('Nicht erlaubt');
  return konto;
};

ipcMain.handle('konto:anlegen', async (e, d) => {
  const k = vonKonto(e);
  if (k.arbeit) return 'Bitte einen Moment warten …';
  if (schluss || amBeenden) return 'Das Programm wird gerade beendet.';
  const feld = (wert) => (typeof wert === 'string' ? wert.slice(0, 300) : '');
  const auftrag = { auftrag: 'anlegen', daten: { firma: feld(d?.firma), filiale: feld(d?.filiale), name: feld(d?.name), visum: feld(d?.visum), email: feld(d?.email), passwort: feld(d?.passwort) } };
  // Meldet das Skript einen Fehler, obwohl die Firma schon steht (z. B. Antwort ging verloren): Das gilt als angelegt
  k.arbeit = einrichtenLauf(k.owner, auftrag)
    .catch(async (x) => { if (x instanceof Hinweis || await einrichtenLauf(k.owner, { auftrag: 'stand' }).catch(() => '') !== 'bereit') throw x; })
    .then(() => { k.angelegt = true; });
  try {
    await k.arbeit;
    protokoll('Erste Einrichtung: Firma und eigenes Konto angelegt');
    if (!k.fenster.isDestroyed()) k.fenster.close();
    return '';
  } catch (x) {
    protokoll(`Erste Einrichtung: ${x.message}`); // der Text nennt nie das Passwort
    return x instanceof Hinweis ? x.message : `Das hat nicht geklappt. Einzelheiten stehen im Protokoll:\n${protokollDatei}`;
  } finally {
    k.arbeit = null;
  }
});
/** Doch kein Server: zurück zur Auswahl «Server oder verbinden» (das Programm startet dafür neu) */
ipcMain.handle('konto:zurueck', (e) => { if (!vonKonto(e).arbeit) neuEinrichten(); });

/** Leere Datenbank: Firma und eigenes Konto anlegen lassen. Testdaten einer älteren Demo: nachfragen, dann leeren. */
async function firmaEinrichten(owner) {
  let stand = await einrichtenLauf(owner, { auftrag: 'stand' });
  weiter();
  if (stand === 'test') {
    const { response } = await frage({
      type: 'warning', title: 'Rapport CRM', message: 'In der Datenbank liegen noch die Testdaten der Demo',
      detail: 'Ab dieser Version arbeitet Rapport CRM mit eigenen Benutzern und beginnt mit einer leeren Datenbank. Die Testbenutzer der Demo gibt es nicht mehr.\n\n«Testdaten löschen» entfernt alles, was in der Demo erfasst wurde: Kandidaten, Kunden, Einsätze, Dokumente und Benutzer. Das lässt sich nicht rückgängig machen. Danach legen Sie Ihre Firma und Ihr eigenes Konto an.',
      buttons: ['Testdaten löschen und leer beginnen', 'Verbindung ändern', 'Beenden'], defaultId: 2, cancelId: 2,
    });
    weiter();
    if (response === 1) { neuEinrichten(); throw new Abbruch('Verbindung ändern'); }
    if (response !== 0) { app.quit(); throw new Abbruch('Testdaten der Demo behalten: beendet'); }
    stand = await einrichtenLauf(owner, { auftrag: 'leeren' });
    protokoll('Die Testdaten der Demo wurden gelöscht');
    weiter();
  }
  if (stand !== 'leer') return;
  status('Firma und eigenes Konto anlegen …');
  const angelegt = await kontoFenster(owner);
  weiter();
  if (!angelegt) { app.quit(); throw new Abbruch('Erste Einrichtung abgebrochen'); }
}

async function alsServer() {
  await fensterOeffnen();
  // Der Port ist fest: Die anderen PCs und die Firewall-Freigabe kennen genau diesen. Darum zuerst prüfen.
  for (const p of [PORT, PORT_LOKAL]) if (await belegt(p)) throw new Error(`Der Port ${p} ist auf diesem PC schon belegt. Läuft Rapport CRM schon, zum Beispiel unter einem anderen Windows-Benutzer?`);
  netzOffen = await firewallFreigeben();
  weiter();
  wartungNachholen(); // vor dem Lesen der Schlüssel: ein unterbrochenes Einspielen setzt sie neu
  // Rest eines abgebrochenen Auspackens (unverschlüsselte Daten aus einer Sicherung): weg damit
  if (!existsSync(wartungDatei) && existsSync(datenOrdner())) await rm(`${dbOrdner()}.einspielen`, weg).catch((e) => protokoll(`Rest vom Einspielen: ${e.message}`));
  geheim = geheimnisse();
  status('Datenbank startet …');
  const db = await datenbankStarten(geheim);
  weiter();
  status('Tabellen werden geprüft …');
  await knoten('db/migrate.mjs', { DATABASE_URL_OWNER: db.owner });
  weiter();
  dbEigentuemer = db.owner;
  await firmaEinrichten(db.owner);
  weiter();
  status('Programm startet …');
  adresse = await serverStarten(geheim, db.app);
  weiter();
  await alterOrdnerWeg();
  await vorletzteWeg();
  if (!netzOffen) return; // ohne Freigabe wie ein Einzelplatz: kein Symbol, keine Antwort auf die Netzsuche
  antwortenImNetz();
  trayZeigen();
}


// ---------- Server: anhalten und wieder starten (für Sicherung, Einspielen und Umzug der Daten) ----------

let inWartung = false; // Datenbank und Programm-Server sind absichtlich angehalten
let wartungLauf = null; // die laufende Arbeit: Das Beenden wartet, bis sie fertig ist (nie eine halbe Kopie)
let beiBleiben = null; // «Bleiben» bei ungespeicherten Änderungen im Hauptfenster

// Die Antwort auf die Netzsuche ist nur ein Wegweiser (Kennung, Name, Port). Geglaubt wird erst dem verschlüsselten Aufbau.
const antwortenImNetz = () => { suchStopp = antworter(() => ({ id: einstellung.id, name: hostname(), port: PORT }), protokoll); };
const diensteLaufen = () => !!api && api.exitCode === null && !api.signalCode && pgLaeuft;

/** Programm-Server und Datenbank anhalten. Mit Prüfung: Danach ist die Datenbank nachweislich sauber gestoppt.
 *  Ohne Prüfung (Aufräumen nach einem Fehler): alles anhalten, was noch läuft, Fehler nur ins Protokoll. */
async function diensteStoppen(pruefen = true) {
  suchStopp?.();
  suchStopp = null;
  if (pcCode) { pcCode = null; pcMeldung = { text: 'Der Code gilt nicht mehr: Der Server hat kurz angehalten. Bitte einen neuen Code erzeugen.', gut: false }; }
  const kind = api;
  api = null; // das Ende ist gewollt: keine Fehlermeldung
  if (kind && kind.exitCode === null && !kind.signalCode) {
    await new Promise((ok) => {
      const hart = setTimeout(() => kind.kill('SIGKILL'), 10000);
      kind.once('exit', () => { clearTimeout(hart); ok(); });
      kind.kill();
    });
  }
  if (pgLaeuft || !pruefen) {
    await pgCtl(['stop', '-m', 'fast', '-w']).catch((e) => { if (pruefen) throw e; });
    pgLaeuft = false;
  }
  if (!pruefen) return;
  // Die Rückmeldung von pg_ctl beweist nichts: Es zählt das Zustandsfeld der Datenbank. Windows gibt Dateien manchmal spät frei.
  let grund = '';
  for (let i = 0; i < 20; i++) {
    grund = kaltBereit(dbOrdner());
    if (!grund) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Die Datenbank liess sich nicht sauber anhalten: ${grund}`);
}

async function diensteStarten(migrieren = false) {
  weiter();
  const db = await datenbankStarten(geheim);
  dbEigentuemer = db.owner;
  if (migrieren) await knoten('db/migrate.mjs', { DATABASE_URL_OWNER: db.owner });
  adresse = await serverStarten(geheim, db.app);
  if (netzOffen) antwortenImNetz();
}

/** Es läuft kein Server mehr und das Programm kann es nicht selbst beheben: klar melden und beenden */
function serverAusgefallen(e, mehr = '') {
  if (schluss || amBeenden) return;
  protokoll(e.stack ?? e.message);
  dialog.showErrorBox('Rapport CRM: Der Server läuft nicht mehr', `${e.message}${mehr ? `\n\n${mehr}` : ''}\n\nRapport CRM wird beendet. Bitte neu starten.\n\nProtokoll: ${protokollDatei}`);
  app.quit();
}

/** Nach einer Arbeit wieder starten. Geht das nicht, läuft kein Server mehr: melden und beenden. */
async function wiederStarten(migrieren = false) {
  try {
    await diensteStarten(migrieren);
  } catch (e) {
    if (!(e instanceof Abbruch)) serverAusgefallen(e, 'Nach der Arbeit liess sich der Server nicht wieder starten.');
    throw e;
  }
}

/** Das Hauptfenster zeigt während der Arbeit eine Warteseite. Antwort false: Jemand will dort ungespeicherte Änderungen behalten. */
async function fensterPause(text) {
  if (!fenster) return true;
  const bleibt = new Promise((ok) => { beiBleiben = () => ok(true); });
  const geblieben = await Promise.race([fenster.loadURL(startUrl).then(() => false, () => false), bleibt]);
  beiBleiben = null;
  if (!fenster) return true;
  if (geblieben || !fenster.webContents.getURL().startsWith('data:')) return false;
  status(text);
  return true;
}

/** Der Server läuft wieder: Das Hauptfenster zeigt wieder das CRM */
function serverWiederDa() {
  if (!inWartung) return;
  inWartung = false;
  if (!schluss && !amBeenden) fenster?.loadURL(adresse).catch(() => {});
}

/** Eine Arbeit, für die der Server anhält. Nie zwei gleichzeitig. Die Arbeit hält selbst an und startet selbst wieder.
 *  Netz darunter: Endet die Arbeit mit einem Fehler und der Server steht noch, wird er hier wieder gestartet. */
function wartung(text, arbeit, name = '') {
  if (wartungLauf || !bereit || schluss || amBeenden) return Promise.reject(new Hinweis('Das geht im Moment nicht: Das Programm startet, beendet sich oder arbeitet schon.'));
  const lauf = (async () => {
    if (!await fensterPause(text)) throw new Hinweis('Abgebrochen: Im Hauptfenster gibt es ungespeicherte Änderungen. Bitte zuerst speichern.');
    // Direkt vor dem Anhalten nochmals: Die Rückfrage im Hauptfenster kann lange offen gewesen sein
    const grund = await adminFehlt(name);
    if (grund) {
      if (!schluss && !amBeenden) fenster?.loadURL(adresse).catch(() => {});
      throw new Gesperrt(grund);
    }
    inWartung = true;
    try {
      return await arbeit();
    } finally {
      if (!diensteLaufen() && !schluss && !amBeenden) {
        await diensteStoppen(false).catch((e) => protokoll(e.message));
        await wiederStarten(true).catch(() => {}); // meldet und beendet, wenn es nicht geht
      }
      serverWiederDa();
    }
  })();
  wartungLauf = lauf.then(() => {}, () => {}).finally(() => { wartungLauf = null; });
  return lauf;
}

// ---------- Daten und Sicherung (nur am Server-PC) ----------

const DATEN_NAME = 'Rapport CRM Daten'; // eigener Unterordner am gewählten Speicherort
const wartungDatei = join(daten, 'wartung.json');
const KOPIE = /\.vor-einspielen-[\d-]+$/;
let datenFenster = null; // { fenster, url }
let pcsUebernommen = null; // beim letzten Einspielen aus der Sicherung übernommene verbundene PCs (Zahl) oder null
let datenLauf = null; // der laufende Aufruf aus dem Fenster (immer nur einer)
let gewaehlt = null; // die zum Einspielen gewählte Sicherungsdatei

/** Meldung für den Benutzer (kein Programmfehler): erscheint im Fenster, ohne Eintrag im Protokoll */
class Hinweis extends Error {}
/** Die Anmeldung als Administration fehlt (oder ist inzwischen weg) */
class Gesperrt extends Hinweis {}

/** «Daten und Sicherung» ist nur für die Administration. Geprüft wird hier im Hauptprogramm: Es liest die Anmeldung
 *  des Hauptfensters (Cookie) und fragt den eigenen Programm-Server, wer das ist und was die Person darf.
 *  Antwort: '' = erlaubt, sonst der Grund in einfachen Worten. Im Zweifel nein.
 *  Einzige Ausnahme: Im noch offenen Fenster, in dem die Administration eben eine Sicherung eingespielt hat, bleiben
 *  «Sicherung wählen» und «Einspielen» 2 Stunden möglich. Nach dem Einspielen gelten die Konten der Sicherung: Mit einer
 *  falschen Sicherung käme sonst niemand mehr an die richtige. */
const NACH_EINSPIELEN_MS = 2 * 3600_000;
let anmeldungWeg = false; // die letzte Prüfung scheiterte, weil niemand (mehr) angemeldet ist
let adminVisum = ''; // Kürzel der Administration aus der letzten geglückten Prüfung (für «verbunden durch»)
// Gründe, die nichts über die Anmeldung sagen: Die Prüfung ging gerade nicht. Ein offener Code bleibt dann gültig.
const GEHT_NICHT = 'Das geht im Moment nicht.';
const SERVER_ARBEITET = 'Der Server arbeitet gerade. Bitte in einem Moment nochmals versuchen.';
const NICHT_PRUEFBAR = 'Die Anmeldung liess sich nicht prüfen. Bitte nochmals versuchen.';
async function adminFehlt(name = '') {
  anmeldungWeg = false;
  if (!istServer() || !bereit || schluss) return GEHT_NICHT;
  if (inWartung || !diensteLaufen() || !adresse) return SERVER_ARBEITET;
  const ausnahme = () => ['stand', 'waehlen', 'einspielen'].includes(name) && !!datenFenster?.nachEinspielen && Date.now() - datenFenster.nachEinspielen < NACH_EINSPIELEN_MS;
  try {
    const [c] = await session.defaultSession.cookies.get({ url: adresse, name: 'sid' });
    const r = c ? await fetch(`${adresse}/api/me`, { headers: { cookie: `sid=${c.value}` }, redirect: 'error', signal: AbortSignal.timeout(5000) }) : null;
    if (r?.status === 200) {
      const me = await r.json();
      if (datenFenster) delete datenFenster.nachEinspielen; // es gibt wieder eine Anmeldung: Ab jetzt gilt die normale Regel
      if (Array.isArray(me?.rechte) && me.rechte.includes('einstellungen.verwalten')) { adminVisum = String(me?.user?.visum ?? '').slice(0, 10); return ''; }
      return `Angemeldet ist «${String(me?.user?.name ?? '?').slice(0, 80)}». Dieses Konto hat die Rolle «Administration» nicht. Bitte abmelden und mit einem Konto der Administration anmelden.`;
    }
    if (!r || r.status === 401) {
      if (ausnahme()) return '';
      anmeldungWeg = true;
      return 'Bitte zuerst im Hauptfenster von Rapport CRM mit einem Konto der Rolle «Administration» anmelden. Danach nochmals versuchen.';
    }
    protokoll(`Prüfung der Anmeldung: Status ${r.status}`);
  } catch (e) {
    protokoll(`Prüfung der Anmeldung: ${e.message}`);
  }
  return NICHT_PRUEFBAR;
}
/** Nach einer Ablehnung: Ist das Hauptfenster zu, wird es gezeigt (dort meldet man sich an). Ist niemand mehr angemeldet
 *  (zum Beispiel nach 2 Stunden ohne Aktivität) und das Hauptfenster zeigt noch das CRM: neu laden, dann steht dort die
 *  Anmeldung. Nie in eine laufende Navigation hinein und nie eine andere Seite als das CRM neu laden (Warteseite). */
function zurAnmeldung() {
  if (schluss || amBeenden || inWartung) return;
  if (!fenster) { fensterZeigen().catch(() => {}); return; }
  if (!anmeldungWeg) return;
  const inhalt = fenster.webContents;
  if (inhalt.isLoading()) return;
  if (adresse && inhalt.getURL().startsWith(adresse)) inhalt.reload(); else fenster.loadURL(adresse).catch(() => {});
}
/** Nach einer Rückfrage oder Auswahl: Die Anmeldung kann inzwischen weg sein */
async function nochAdmin(name = '') {
  const grund = await adminFehlt(name);
  if (grund) throw new Gesperrt(grund);
}

const zwei = (n) => String(n).padStart(2, '0');
const stempel = (d = new Date()) => `${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}-${zwei(d.getHours())}${zwei(d.getMinutes())}`;
const tagZeit = (iso) => { const d = new Date(String(iso)); return Number.isNaN(d.getTime()) ? '?' : d.toLocaleString('de-CH', { dateStyle: 'medium', timeStyle: 'short' }); };
const prozent = (teil, ganz) => `${ganz > 0 ? Math.min(100, Math.round((teil / ganz) * 100)) : 100} %`;
const gross = (bytes) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`);
const echt = (pfad) => { try { return realpathSync.native(pfad); } catch { return resolve(pfad); } };
const versionZahl = (v) => String(v).split('.').slice(0, 3).reduce((s, n) => s * 1000 + (Number.parseInt(n, 10) || 0), 0);
const KENNUNG = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
let letzterStand = '';
function fortschritt(text) {
  if (text === letzterStand) return;
  letzterStand = text;
  datenFenster?.fenster.webContents.send('daten:fortschritt', text);
  status(text);
}
/** Grösse des Datenbank-Ordners. Bei laufender Datenbank nur ungefähr (für die Platzprüfung). */
/** Gibt es den Ordner? Ohne das Programm anzuhalten: Ein ausgeschaltetes NAS antwortet erst nach vielen Sekunden. */
const ordnerDa = (pfad) => access(pfad).then(() => true, () => false);
const datenGroesse = () => { try { return summe(baum(dbOrdner())); } catch { return 0; } };

function fehlerText(e) {
  const code = e?.cause?.code ?? e?.code;
  if (code === 'ENOSPC') return 'Der Datenträger ist voll.';
  if (code === 'EROFS') return 'Der Datenträger ist schreibgeschützt.';
  if (e?.name === 'SicherungFehler') return e.message;
  if (code === 'EPERM' || code === 'EACCES' || code === 'EBUSY') return 'Das Programm darf dort nicht lesen oder schreiben, oder ein anderes Programm hat den Ordner oder eine Datei darin gerade geöffnet (Virenscanner, Explorer). Bitte nochmals versuchen.';
  if (e?.syscall) return `Der Datenträger ist nicht erreichbar oder hat einen Fehler gemeldet (${code ?? 'unbekannt'}).`;
  return `Das hat nicht geklappt: ${e?.message ?? e}`;
}

/** Wurde das Einspielen mittendrin unterbrochen (Absturz, Strom weg)? Dann jetzt fertig machen oder zurückstellen,
 *  damit Datenbank-Ordner und Schlüssel-Datei immer zusammenpassen. Antwort: 'zurueck', 'fertig' oder ''. */
function wartungNachholen() {
  let text;
  try { text = geduldig(() => readFileSync(wartungDatei, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return ''; throw e; }
  let n;
  try { n = JSON.parse(text); } catch { protokoll('wartung.json ist nicht lesbar: nichts verändert.'); return ''; }
  if (!existsSync(dirname(n.ordner))) return ''; // der Datenträger fehlt gerade: später
  const neuerSchluessel = `${schluesselDatei}.neu`;
  const notizWeg = () => geduldig(() => rmSync(wartungDatei, { force: true })); // erst am Schluss: Bis dahin wiederholt der nächste Start genau diesen Schritt
  if (n.art === 'zurueck') {
    // Die Datenbank aus der Sicherung startete nicht: bisherigen Ordner und bisherige Schlüssel wieder einsetzen
    if (existsSync(n.alt)) {
      if (existsSync(n.ordner)) geduldig(() => renameSync(n.ordner, n.misslungen), 60);
      geduldig(() => renameSync(n.alt, n.ordner), 60);
    }
    if (existsSync(n.schlAlt)) festSchreiben(schluesselDatei, readFileSync(n.schlAlt));
    if (n.id) einstellung.id = n.id;
    if (n.kopie) einstellung.vorEinspielen = n.kopie; else delete einstellung.vorEinspielen;
    speichern();
    notizWeg();
    protokoll('Einspielen: zurück zum bisherigen Stand.');
    try { rmSync(n.schlAlt, { force: true }); rmSync(n.misslungen, weg); } catch (e) { protokoll(e.message); }
    return 'zurueck';
  }
  const ordnerDa = existsSync(join(n.ordner, 'PG_VERSION'));
  const altDa = existsSync(n.alt);
  let ergebnis;
  if (ordnerDa && altDa && !existsSync(n.neu)) {
    // Die Ordner sind getauscht: Schlüssel und Kennung dazu einsetzen
    if (existsSync(neuerSchluessel)) geduldig(() => renameSync(neuerSchluessel, schluesselDatei));
    if (n.id) einstellung.id = n.id;
    const bisher = einstellung.vorEinspielen;
    const aeltere = bisher?.ordner === n.alt ? (bisher.aeltere ?? []) : kopienListe(bisher);
    einstellung.vorEinspielen = { ordner: n.alt, schluessel: n.schlAlt, am: n.am, ...(aeltere.length ? { aeltere } : {}) };
    speichern();
    ergebnis = 'fertig';
  } else if (!ordnerDa && altDa && existsSync(n.ordner)) {
    protokoll('Unterbrochenes Einspielen: unklarer Zustand, nichts verändert.');
    return ''; // am Platz der Datenbank liegt etwas Unbekanntes: nichts anfassen
  } else {
    // Der Ordner aus der Sicherung wurde nicht eingesetzt: zurück zum bisherigen Stand
    if (!ordnerDa && altDa) geduldig(() => renameSync(n.alt, n.ordner), 60);
    geduldig(() => rmSync(neuerSchluessel, { force: true }));
    ergebnis = 'zurueck';
  }
  notizWeg();
  protokoll(`Unterbrochenes Einspielen: ${ergebnis === 'fertig' ? 'fertig gemacht' : 'zurück zum bisherigen Stand'}.`);
  try { if (ergebnis === 'zurueck') rmSync(n.schlAlt, { force: true }); rmSync(n.neu, weg); } catch (e) { protokoll(e.message); } // Reste davon stören nicht
  return ergebnis;
}

/** Nach einem Umzug: den Ordner am alten Ort entfernen, sobald der Server am neuen Ort läuft.
 *  Antwort: der Pfad, wenn sich der Ordner nicht ganz löschen liess (der nächste Start versucht es wieder). */
async function alterOrdnerWeg() {
  const alt = einstellung.alterOrdner;
  if (!alt) return '';
  if (basename(alt) === 'datenbank' && echt(alt) !== echt(dbOrdner())) {
    await rm(alt, weg).catch((e) => protokoll(`Alter Datenordner ${alt}: ${e.message}`));
    if (existsSync(alt)) return alt;
    try { if (basename(dirname(alt)) === DATEN_NAME) rmdirSync(dirname(alt)); } catch { /* nicht leer: bleibt */ }
  }
  delete einstellung.alterOrdner;
  speichern();
  return '';
}

/** Kopien von früheren Einspielen als Liste: zuerst die vom letzten Mal, dann ältere, die sich noch nicht löschen liessen */
const kopienListe = (k) => (k ? [{ ordner: k.ordner, schluessel: k.schluessel }, ...(k.aeltere ?? [])] : []);
/** In einer solchen Kopie dürfen weder die Daten noch die Sicherungen liegen: «Kopie löschen» würde sie mitlöschen */
const kopienVerboten = () => kopienListe(einstellung.vorEinspielen).filter((k) => k.ordner)
  .map((k) => ({ pfad: echt(k.ordner), text: 'In der Kopie der Daten von vor dem Einspielen geht das nicht. Bitte einen anderen Ordner wählen.' }));

/** Eine Kopie von vor einem Einspielen entfernen: den Ordner und die Schlüssel dazu. Wirft, wenn etwas liegen bleibt. */
async function kopieEntfernen(k) {
  if (KOPIE.test(k?.ordner ?? '')) {
    // Nie löschen, was die laufende Datenbank oder die Sicherungen enthält
    if ([dbOrdner(), einstellung.sicherungOrdner].filter(Boolean).some((o) => istInnerhalb(echt(o), echt(k.ordner)))) {
      throw new Hinweis(`In diesem Ordner liegen die laufende Datenbank oder die Sicherungen. Er wird nicht gelöscht: ${k.ordner}`);
    }
    await rm(k.ordner, weg);
    if (existsSync(k.ordner)) throw new Error(`Der Ordner liess sich nicht löschen: ${k.ordner}`);
  }
  if (KOPIE.test(k?.schluessel ?? '')) rmSync(k.schluessel, { force: true });
}

/** Es bleibt immer nur die Kopie vom letzten Einspielen: ältere entfernen (auch nachträglich, nach einem Abbruch).
 *  Was sich nicht löschen lässt, bleibt vermerkt: Der nächste Start versucht es wieder. */
async function vorletzteWeg() {
  const k = einstellung.vorEinspielen;
  if (!k?.aeltere?.length) return;
  const bleibt = [];
  for (const a of k.aeltere) {
    try { await kopieEntfernen(a); } catch (e) { protokoll(`Ältere Kopie: ${e.message}`); bleibt.push(a); }
  }
  if (bleibt.length) k.aeltere = bleibt; else delete k.aeltere;
  speichern();
}

/** Sicherung erstellen: anhalten, alles in eine verschlüsselte Datei packen, wieder starten, Datei zur Kontrolle lesen */
async function sicherungErstellen() {
  const ordner = einstellung.sicherungOrdner;
  const passwort = geheim.sicherungPasswort;
  if (!ordner || !passwort) throw new Hinweis('Zuerst den Ordner für die Sicherungen und das Passwort festlegen.');
  if (wartungLauf) throw new Hinweis('Es läuft schon eine Arbeit. Bitte warten.');
  fortschritt('Der Ordner für die Sicherungen wird geprüft …');
  if (!await ordnerDa(ordner) || !schreibbar(ordner)) throw new Hinweis(`Der Ordner für die Sicherungen ist nicht erreichbar oder schreibgeschützt: ${ordner}. Ist der Datenträger angeschlossen?`);
  const p = pfadPruefen(echt(ordner), { art: 'sicherung', quelle: echt(dbOrdner()), verboten: kopienVerboten() });
  if (!p.ok) throw new Hinweis(p.grund);
  const frei = freierPlatz(ordner);
  const bytes = datenGroesse();
  if (frei !== null && frei < bytes * 1.05 + 16e6) throw new Hinweis(`Im Ordner für die Sicherungen ist zu wenig Platz (frei: ${gross(frei)}, nötig: bis ${gross(bytes * 1.05 + 16e6)}).`);

  const fertig = await wartung('Die Sicherung wird erstellt …', async () => {
    // Reste einer abgebrochenen Sicherung
    for (const d of readdirSync(ordner)) if (/^Rapport-CRM-Sicherung-[\d-]+\.rcs\.teil$/.test(d)) rmSync(join(ordner, d), { force: true });
    let datei = join(ordner, `Rapport-CRM-Sicherung-${stempel()}.rcs`);
    for (let i = 2; existsSync(datei); i++) datei = join(ordner, `Rapport-CRM-Sicherung-${stempel()}-${i}.rcs`);
    let gestartet = false;
    const starten = async () => {
      // Wird das Programm gerade beendet, bleibt der Server aus: Die Sicherung läuft trotzdem fertig
      if (gestartet || amBeenden || schluss) return;
      gestartet = true;
      fortschritt('Der Server startet wieder …');
      await wiederStarten();
      serverWiederDa(); // die Kontrolle der Datei braucht den Server nicht: Alle können schon weiterarbeiten
    };
    try {
      fortschritt('Der Server hält kurz an …');
      await diensteStoppen();
      const k = kontrolle(dbOrdner());
      return await sichern({
        ordner: dbOrdner(), datei, passwort,
        geheim: { pgSuper: geheim.pgSuper, pgOwner: geheim.pgOwner, pgApp: geheim.pgApp, dataKey: geheim.dataKey, pcGeheim: geheim.pcGeheim, pcs: geheim.pcs },
        // Diese Angaben sind ohne Passwort lesbar: nichts Vertrauliches
        meta: { erstellt: new Date().toISOString(), version: app.getVersion(), server: hostname().slice(0, 60), kennung: einstellung.id, plattform: `${process.platform}-${process.arch}`, pg: pgVersion(dbOrdner()), katalog: k.katalogVersion, system: k.systemId },
        fortschritt: ({ phase, bytes: b, gesamt }) => fortschritt(`${phase === 'packen' ? 'Die Daten werden gepackt und verschlüsselt' : 'Die Sicherung wird zur Kontrolle gelesen'} … ${prozent(b, gesamt)}`),
        // Sobald alles gelesen ist, läuft der Server wieder. Die Kontrolle der Datei braucht ihn nicht.
        gepackt: () => starten().catch(() => {}), // ein Fehler beim Wiederstart ist dort schon gemeldet: Die fertige Sicherung bleibt
      });
    } finally {
      await starten();
    }
  });
  einstellung.letzteSicherung = { am: new Date().toISOString(), datei: fertig.datei, groesse: fertig.groesse };
  speichern();
  return { ok: true, meldung: `Die Sicherung ist fertig und geprüft: ${basename(fertig.datei)} (${gross(fertig.groesse)}). Einen USB-Datenträger vor dem Abziehen in Windows «sicher entfernen».` };
}

/** Passt die Sicherung zu diesem Programm? Liefert '' oder den Grund. */
function passtNicht(meta) {
  const system = `${process.platform}-${process.arch}`;
  if (meta.plattform !== system) return `Diese Sicherung stammt von einem anderen System (${String(meta.plattform)}) und lässt sich hier nicht einspielen.`;
  if (String(meta.pg) !== pgVersion(dbOrdner())) return `Diese Sicherung stammt von einer anderen Version der Datenbank (${String(meta.pg)}) und lässt sich hier nicht einspielen.`;
  if (versionZahl(meta.version) > versionZahl(app.getVersion())) return `Diese Sicherung stammt von einer neueren Version von Rapport CRM (${String(meta.version)}). Bitte zuerst das Programm aktualisieren.`;
  return '';
}

// Im Datenbank-Ordner aus einer Sicherung: Diese Dateien steuern, was PostgreSQL beim Start tut (Programme ausführen,
// ins Netz hören). Sie kommen darum nie aus der Sicherung, sondern von der Datenbank dieses PCs.
const EINSTELLUNGEN_PG = ['postgresql.conf', 'postgresql.auto.conf', 'pg_hba.conf', 'pg_ident.conf'];
const NICHT_ERLAUBT_PG = ['recovery.signal', 'standby.signal', 'backup_label', 'tablespace_map'];

/** Den ausgepackten Ordner für den Start vorbereiten. Liefert '' oder den Grund, warum er nicht eingesetzt wird. */
function ordnerHaerten(neu) {
  for (const d of readdirSync(neu)) {
    if (NICHT_ERLAUBT_PG.includes(d.toLowerCase())) return `Datei «${d}» gehört nicht in eine Sicherung von Rapport CRM`;
    // Was nicht zu einer Datenbank gehört (zum Beispiel eine Kopie, die jemand im Ordner abgelegt hat), wird nicht übernommen
    if (!/^(PG_VERSION|base|global|pg_[a-z_]+|postgresql\.(auto\.)?conf|pg_(hba|ident)\.conf|postmaster\.opts)$/.test(d)) {
      rmSync(join(neu, d), weg);
      protokoll(`Einspielen: «${d.slice(0, 60)}» gehört nicht zur Datenbank und wurde nicht übernommen.`);
    }
  }
  for (const d of EINSTELLUNGEN_PG) {
    rmSync(join(neu, d), { force: true });
    if (existsSync(join(dbOrdner(), d))) copyFileSync(join(dbOrdner(), d), join(neu, d));
  }
  rmSync(join(neu, 'postmaster.opts'), { force: true });
  return '';
}

/** Ordner und Schlüssel gegen die aus der Sicherung tauschen. Der bisherige Stand bleibt als Kopie liegen.
 *  Startet die Datenbank aus der Sicherung nicht, kommt der bisherige Stand zurück. */
async function tauschen(neu, g, kennung, eigeneKennung = false) {
  const ordner = dbOrdner();
  let zeit = stempel();
  for (let i = 2; existsSync(`${ordner}.vor-einspielen-${zeit}`) || existsSync(`${ordner}.misslungen-${zeit}`); i++) zeit = `${stempel()}-${i}`;
  const alt = `${ordner}.vor-einspielen-${zeit}`;
  const schlAlt = `${schluesselDatei}.vor-einspielen-${zeit}`;
  const neuerSchluessel = `${schluesselDatei}.neu`;
  const vorher = { geheim, id: einstellung.id, kopie: einstellung.vorEinspielen };
  const am = new Date().toISOString();
  let neuGeheim = null;
  fortschritt('Der Server hält an …');
  try {
    await diensteStoppen();
    // Erst jetzt, nach dem Anhalten: Bis eben konnte sich noch ein PC verbinden. Die verbundenen PCs bleiben die von
    // heute, ausser dieser PC ersetzt den Server der Sicherung (Regel in pcliste.js).
    const pcs = pcsNachEinspielen({ aktuell: geheim, sicherung: g, ersetzt: !!kennung, eigeneKennung });
    pcsUebernommen = pcs.ausSicherung ? pcs.pcs.length : null;
    neuGeheim = {
      pgSuper: g.pgSuper, pgOwner: g.pgOwner, pgApp: g.pgApp, dataKey: g.dataKey,
      ...(geheimGut(pcs.pcGeheim) ? { pcGeheim: pcs.pcGeheim, pcs: pcs.pcs } : {}),
      ...(geheim.sicherungPasswort ? { sicherungPasswort: geheim.sicherungPasswort } : {}),
    };
    geheimSchreiben(neuGeheim, neuerSchluessel);
    // Notiz für den Fall, dass genau jetzt der Strom ausfällt: Der nächste Start macht fertig oder stellt zurück
    festSchreiben(wartungDatei, JSON.stringify({ art: 'einspielen', ordner, neu, alt, schlAlt, id: kennung ?? null, am }));
    festSchreiben(schlAlt, readFileSync(schluesselDatei));
    await mitGeduld(() => renameSync(ordner, alt));
    await mitGeduld(() => renameSync(neu, ordner));
    await mitGeduld(() => renameSync(neuerSchluessel, schluesselDatei));
    geheim = neuGeheim;
    if (kennung) einstellung.id = kennung;
    einstellung.vorEinspielen = { ordner: alt, schluessel: schlAlt, am, ...(vorher.kopie ? { aeltere: kopienListe(vorher.kopie) } : {}) };
    speichern();
    geduldig(() => rmSync(wartungDatei, { force: true }));
  } catch (e) {
    // Mit derselben Regel wie beim nächsten Start: fertig machen, was schon getauscht ist, sonst zurückstellen
    let stand = '';
    try { stand = wartungNachholen(); } catch (x) { protokoll(x.stack ?? x.message); }
    if (existsSync(wartungDatei)) {
      // Weder fertig noch zurück: nicht mit Schlüsseln starten, die nicht zum Ordner passen
      serverAusgefallen(e, 'Das Einspielen wurde unterbrochen. Beim nächsten Start macht das Programm es fertig oder stellt den bisherigen Stand wieder her.');
      throw e;
    }
    geheim = geheimnisse();
    if (stand !== 'fertig') {
      await wiederStarten(true);
      throw e;
    }
    // Der Tausch war schon vollständig: weiter wie sonst, mit Probestart und Rückweg
  }
  try {
    fortschritt('Der Server startet mit den Daten aus der Sicherung …');
    await diensteStarten(true);
  } catch (e) {
    if (e instanceof Abbruch) { await vorletzteWeg(); throw e; } // das Programm wird beendet: Der nächste Start arbeitet mit den Daten aus der Sicherung
    protokoll(`Einspielen: Start mit den Daten aus der Sicherung gescheitert. ${e.stack ?? e.message}`);
    fortschritt('Die bisherigen Daten werden wieder eingesetzt …');
    const misslungen = `${ordner}.misslungen-${zeit}`;
    try {
      await diensteStoppen(false);
      // Auch dieser Schritt mit Notiz: Fällt jetzt der Strom aus, stellt der nächste Start den bisherigen Stand wieder her
      festSchreiben(wartungDatei, JSON.stringify({ art: 'zurueck', ordner, alt, schlAlt, misslungen, id: vorher.id, kopie: vorher.kopie ?? null }));
      if (wartungNachholen() !== 'zurueck' || existsSync(wartungDatei)) throw new Error('Der bisherige Stand liess sich nicht wieder einsetzen.');
      geheim = geheimnisse();
    } catch (x) {
      serverAusgefallen(x, `Die Datenbank aus der Sicherung liess sich nicht starten, und der bisherige Stand liess sich nicht gleich wieder einsetzen. Beim nächsten Start versucht das Programm es nochmals.\nDie bisherigen Daten liegen in: ${existsSync(alt) ? alt : ordner}`);
      throw x;
    }
    await wiederStarten();
    throw new Hinweis(`Die Datenbank aus der Sicherung liess sich nicht starten. Die bisherigen Daten laufen wieder. Einzelheiten stehen im Protokoll: ${protokollDatei}`);
  }
  await vorletzteWeg();
}

/** Sicherung einspielen: Passwort prüfen, in einen neuen Ordner auspacken und prüfen, erst dann tauschen */
async function sicherungEinspielen(passwort) {
  const datei = gewaehlt;
  if (!datei) throw new Hinweis('Zuerst eine Sicherung auswählen.');
  if (typeof passwort !== 'string' || !passwort) throw new Hinweis('Bitte das Passwort der Sicherung eingeben.');
  if (wartungLauf) throw new Hinweis('Es läuft schon eine Arbeit. Bitte warten.');
  const k = await sicherungKopf(datei);
  fortschritt('Das Passwort wird geprüft …');
  if (!await passwortStimmt({ datei, passwort })) throw new Hinweis('Das Passwort stimmt nicht (oder der Anfang der Datei ist beschädigt).');
  // Das Passwort stimmt: Damit sind auch die Angaben im Kopf der Datei echt
  const grund = passtNicht(k.meta);
  if (grund) throw new Hinweis(grund);
  const frei = freierPlatz(datenOrdner());
  if (frei !== null && frei < k.bytes * 1.1 + 64e6) throw new Hinweis(`Am Speicherort der Daten ist zu wenig Platz für das Einspielen (frei: ${gross(frei)}, nötig: ${gross(k.bytes * 1.1 + 64e6)}).`);
  const fremd = KENNUNG.test(k.meta.kennung ?? '') && k.meta.kennung !== einstellung.id;
  const kopie = einstellung.vorEinspielen;
  const { response, checkboxChecked } = await dialog.showMessageBox(datenFenster.fenster, {
    type: 'warning', title: 'Sicherung einspielen', message: 'Die heutigen Daten durch diese Sicherung ersetzen?',
    detail: [
      `Sicherung: ${basename(datei)}\nErstellt am ${tagZeit(k.meta.erstellt)} auf dem Server «${String(k.meta.server ?? '?')}».`,
      'Alles, was nach dieser Sicherung erfasst wurde, ist danach nicht mehr im Programm. Die heutigen Daten bleiben zur Sicherheit als Kopie auf diesem PC liegen. Das Programm kann diese Kopie nicht selbst wieder einsetzen: Wer zurück können will, erstellt vorher eine Sicherung.',
      ...(kopie ? [`Achtung: Die Kopie vom letzten Einspielen (${tagZeit(kopie.am)}) wird dabei gelöscht. Es bleibt immer nur eine Kopie.`] : []),
      'Der Server hält dafür an: Die anderen PCs können in dieser Zeit nicht arbeiten und müssen sich danach neu anmelden. Nach dem Einspielen gelten die Konten und Passwörter aus der Sicherung.',
      'Nur eine Sicherung einspielen, die auf dem eigenen Server erstellt wurde. Eine fremde Sicherung kann diesem PC schaden.',
    ].join('\n\n'),
    ...(fremd ? { checkboxLabel: `Dieser PC ersetzt den Server «${String(k.meta.server ?? '?')}»: Die anderen PCs sollen ihn von selbst wiederfinden, und die verbundenen PCs aus der Sicherung gelten wieder. Nicht ankreuzen, wenn der bisherige Server weiterläuft. Danach bitte «Datei › Verbundene PCs» prüfen.`, checkboxChecked: false } : {}),
    buttons: ['Einspielen', 'Abbrechen'], defaultId: 1, cancelId: 1,
  });
  if (response !== 0) return { ok: true, meldung: '' };
  await nochAdmin('einspielen');
  const neu = `${dbOrdner()}.einspielen`;
  await rm(neu, weg);
  try {
    // Auspacken und prüfen, solange der Server noch läuft: Erst wenn alles stimmt, hält er an
    const r = await sicherungAuspacken({ datei, passwort, ziel: neu, fortschritt: ({ bytes, gesamt }) => fortschritt(`Die Sicherung wird ausgepackt und geprüft … ${prozent(bytes, gesamt)}`) });
    const g = r.geheim ?? {};
    const schluesselGut = ['pgSuper', 'pgOwner', 'pgApp'].every((n) => typeof g[n] === 'string' && /^[0-9a-f]{16,64}$/.test(g[n]))
      && typeof g.dataKey === 'string' && /^[A-Za-z0-9+/]{43}=$/.test(g.dataKey);
    if (!schluesselGut) throw new Hinweis('In dieser Sicherung fehlen die Schlüssel zur Datenbank.');
    const passt = passtNicht(r.meta) || kaltBereit(neu) || ordnerHaerten(neu);
    if (passt) throw new Hinweis(`Diese Sicherung lässt sich nicht einspielen: ${passt}`);
    // Windows: Die Datenbank läuft mit eingeschränkten Rechten und braucht ausdrücklich Zugriff auf den neuen Ordner
    if (process.platform === 'win32') await zugriffGeben(neu, await benutzerSid()).catch((e) => protokoll(`Zugriff auf ${neu}: ${e.message}`));
    const kennung = fremd && checkboxChecked === true && KENNUNG.test(r.meta.kennung ?? '') ? r.meta.kennung : null;
    await wartung('Die Sicherung wird eingespielt …', () => tauschen(neu, g, kennung, r.meta.kennung === einstellung.id), 'einspielen');
    // Ab jetzt gelten die Konten der Sicherung. Im noch offenen Fenster bleibt «Einspielen» eine Weile möglich (siehe adminFehlt).
    if (datenFenster) datenFenster.nachEinspielen = Date.now();
    await adminFehlt('einspielen'); // gilt die Anmeldung auch in der eingespielten Datenbank noch, endet die Ausnahme gleich wieder
  } finally {
    await rm(neu, weg).catch(() => {}); // nach dem Tausch gibt es den Ordner nicht mehr
  }
  gewaehlt = null;
  // Sicherung aus der Demo (bis Version 0.3): Deren Testbenutzer gibt es nicht mehr. Das klar sagen.
  const demo = await einrichtenLauf(dbEigentuemer, { auftrag: 'stand' }).then((st) => st === 'test', () => false);
  const uebernommen = pcsUebernommen === null ? '' : ` Aus der Sicherung übernommen: ${pcsUebernommen} verbundene PCs. Bitte unter «Datei › Verbundene PCs» prüfen, ob alle noch dazugehören.`;
  const woKopie = `Die Daten von vorher liegen als Kopie in: ${einstellung.vorEinspielen?.ordner ?? ''}.${uebernommen}`;
  return {
    ok: true,
    meldung: demo
      ? `Die Sicherung ist eingespielt. Sie enthält die Testdaten der Demo (bis Version 0.3): Damit ist keine Anmeldung mehr möglich. Beim nächsten Start fragt das Programm, ob es die Testdaten löschen und leer beginnen soll. ${woKopie}`
      : `Die Sicherung ist eingespielt. ${woKopie} Bitte neu anmelden.`,
  };
}

/** Die Datenbank an einen anderen Ort auf diesem PC verschieben */
async function speicherortAendern() {
  if (wartungLauf) throw new Hinweis('Es läuft schon eine Arbeit. Bitte warten.');
  // Liegt vom letzten Umzug noch ein alter Ordner da, zuerst diesen entfernen: Sonst ginge der Vermerk dazu verloren
  if (einstellung.alterOrdner) {
    fortschritt('Der alte Ordner vom letzten Umzug wird entfernt …');
    const rest = await alterOrdnerWeg();
    if (rest) throw new Hinweis(`Der alte Ordner vom letzten Umzug liess sich noch nicht löschen: ${rest}. Bitte Rapport CRM neu starten oder den Ordner von Hand löschen. Danach nochmals versuchen.`);
  }
  const { canceled, filePaths } = await dialog.showOpenDialog(datenFenster.fenster, { title: 'Ordner für die Daten wählen', buttonLabel: 'Diesen Ordner wählen', properties: ['openDirectory', 'dontAddToRecent'] });
  if (canceled || !filePaths?.[0]) return { ok: true, meldung: '' };
  await nochAdmin();
  // Immer mit dem echten Pfad prüfen: Ein Laufwerksbuchstabe kann ein Netzlaufwerk sein, ein Ordner eine Verknüpfung in die Cloud
  const wahl = echt(filePaths[0]);
  const windows = process.platform === 'win32';
  const nichtFuerDaten = 'Dieser Ordner gehört Windows oder ist nur für Zwischendateien. Bitte einen anderen Ordner wählen.';
  const gewuenscht = basename(wahl) === DATEN_NAME ? wahl : join(wahl, DATEN_NAME);
  if (echt(gewuenscht) === echt(datenOrdner())) throw new Hinweis('Die Daten liegen schon in diesem Ordner.');
  const regeln = {
    art: 'daten', quelle: echt(dbOrdner()), cloud: windows ? cloudWurzeln().map(echt) : [],
    verboten: [
      { pfad: echt(dirname(process.execPath)), text: 'Im Ordner des Programms dürfen die Daten nicht liegen: Ein Update würde sie löschen.' },
      ...(windows ? ['SystemRoot', 'ProgramFiles', 'ProgramFiles(x86)', 'TEMP'].filter((n) => process.env[n]).map((n) => ({ pfad: echt(process.env[n]), text: nichtFuerDaten })) : []),
      ...kopienVerboten(),
    ],
  };
  const p = pfadPruefen(gewuenscht, regeln);
  if (!p.ok) throw new Hinweis(p.grund);
  // Den Unterordner legt immer dieses Programm selbst an: So gehört er sicher dem eigenen Benutzer, und kein fremdes
  // Recht bleibt daran hängen. Einen vorhandenen Ordner nimmt es nur, wenn er leer ist.
  if (existsSync(p.pfad)) {
    rmSync(join(p.pfad, 'datenbank.teil'), weg); // Rest eines abgebrochenen Umzugs
    if (existsSync(join(p.pfad, 'datenbank'))) throw new Hinweis(`In diesem Ordner liegt schon eine Datenbank: ${join(p.pfad, 'datenbank')}. Bitte einen anderen Ordner wählen.`);
    try { rmdirSync(p.pfad); } catch { throw new Hinweis(`Den Ordner «${p.pfad}» gibt es schon, und er ist nicht leer. Bitte einen anderen Ort wählen oder den Ordner zuerst leeren.`); }
  }
  let umgezogen = false;
  try {
    mkdirSync(dirname(p.pfad), { recursive: true });
    mkdirSync(p.pfad); // wirft, wenn inzwischen jemand anders den Ordner angelegt hat
    const nach = echt(p.pfad);
    if (nach !== p.pfad) { // zeigt woanders hin als gedacht
      const nochmals = pfadPruefen(nach, regeln);
      if (!nochmals.ok) throw new Hinweis(nochmals.grund);
    }
    let ungeprueft = '';
    let sid = null;
    if (windows) {
      // Ein verbundenes Netzlaufwerk (Z:) zeigt erst der echte Pfad
      if (nach.startsWith('\\\\')) throw new Hinweis('Die Datenbank darf nicht auf einem Netzlaufwerk liegen. Bitte eine Festplatte in diesem PC wählen.');
      fortschritt('Das Laufwerk wird geprüft …');
      const laufwerk = await laufwerkFragen(nach);
      protokoll(`Laufwerk für ${nach}: ${JSON.stringify({ ...laufwerk, sid: undefined })}`);
      const urteil = laufwerkUrteil(laufwerk);
      if (urteil) throw new Hinweis(urteil);
      if (!laufwerk.BusType) ungeprueft = '\n\nOb diese Festplatte fest eingebaut ist, liess sich nicht prüfen. Externe Festplatten (USB) eignen sich nicht für die laufende Datenbank.';
      sid = laufwerk.sid ?? await benutzerSid();
    }
    if (!schreibbar(nach)) throw new Hinweis('In diesem Ordner darf das Programm nicht schreiben. Bitte einen anderen Ordner wählen.');
    const bytes = datenGroesse();
    const frei = freierPlatz(nach);
    if (frei !== null && frei < bytes * 1.1 + 200e6) throw new Hinweis(`Am neuen Ort ist zu wenig Platz (frei: ${gross(frei)}, nötig: ${gross(bytes * 1.1 + 200e6)}).`);
    const { response } = await dialog.showMessageBox(datenFenster.fenster, {
      type: 'question', title: 'Speicherort ändern', message: 'Die Daten an diesen Ort verschieben?',
      detail: `Neuer Ort: ${nach}\nGrösse der Daten: ${gross(bytes)}\n\nDer Server hält dafür an: Die anderen PCs können in dieser Zeit nicht arbeiten. Die Daten werden kopiert und geprüft. Erst wenn der Server am neuen Ort läuft, wird der alte Ordner gelöscht.${ungeprueft}`,
      buttons: ['Verschieben', 'Abbrechen'], defaultId: 1, cancelId: 1,
    });
    if (response !== 0) return { ok: true, meldung: '' };
    await nochAdmin();
    // Ausserhalb des Benutzerordners könnten sonst alle Windows-Konten dieses PCs die Dateien lesen
    if (windows) await nurFuerMich(nach, sid).catch((e) => { protokoll(e.message); throw new Hinweis('Der Ordner liess sich nicht vor anderen Windows-Konten schützen. Bitte einen anderen Ordner wählen.'); });
    const rest = await wartung('Die Daten werden verschoben …', () => umziehen(nach));
    umgezogen = true;
    return { ok: true, meldung: `Die Daten liegen jetzt in: ${nach}${rest ? `. Der alte Ordner liess sich nicht ganz löschen: ${rest}. Das Programm versucht es beim nächsten Start nochmals.` : ''}` };
  } finally {
    if (!umgezogen && echt(p.pfad) !== echt(datenOrdner())) { try { rmdirSync(p.pfad); } catch { /* nicht leer oder schon weg */ } }
  }
}

async function umziehen(nach) {
  const von = dbOrdner();
  const vorher = einstellung.datenOrdner;
  const teil = join(nach, 'datenbank.teil');
  const ziel = join(nach, 'datenbank');
  const zurueck = () => {
    if (vorher) einstellung.datenOrdner = vorher; else delete einstellung.datenOrdner;
    delete einstellung.alterOrdner;
  };
  try {
    fortschritt('Der Server hält an …');
    await diensteStoppen();
    await kopieren(von, teil, (anteil) => fortschritt(`Die Daten werden kopiert und geprüft … ${prozent(anteil, 1)}`));
    weiter(); // wird das Programm gerade beendet: nicht mehr umstellen, die Daten bleiben am bisherigen Ort
    await mitGeduld(() => renameSync(teil, ziel));
    // Ab jetzt gilt der neue Ort. Der alte Ordner bleibt, bis der Server am neuen Ort wirklich läuft.
    einstellung.datenOrdner = nach;
    einstellung.alterOrdner = von;
    speichern();
  } catch (e) {
    zurueck();
    await rm(teil, weg).catch(() => {});
    await rm(ziel, weg).catch(() => {});
    await wiederStarten();
    throw e;
  }
  try {
    fortschritt('Der Server startet am neuen Ort …');
    await diensteStarten();
  } catch (e) {
    if (e instanceof Abbruch) throw e; // das Programm wird beendet: Der nächste Start arbeitet am neuen Ort und räumt den alten auf
    protokoll(`Umzug: Start am neuen Ort gescheitert. ${e.stack ?? e.message}`);
    await diensteStoppen(false);
    zurueck();
    speichern();
    await rm(ziel, weg).catch((x) => protokoll(x.message));
    await wiederStarten();
    throw new Hinweis(`Am neuen Ort liess sich die Datenbank nicht starten. Die Daten liegen weiter am bisherigen Ort. Einzelheiten stehen im Protokoll: ${protokollDatei}`);
  }
  return alterOrdnerWeg();
}

let datenOeffnet = false; // die Prüfung vor dem Öffnen läuft: Ein zweiter Klick tut nichts
async function datenZeigen() {
  if (!istServer() || !bereit || schluss) return undefined;
  if (datenFenster) return datenFenster.fenster.focus();
  if (datenOeffnet) return undefined;
  datenOeffnet = true;
  try {
    const grund = await adminFehlt();
    if (grund) {
      zurAnmeldung();
      await frage({ type: 'info', title: 'Daten und Sicherung', message: 'Nur für die Administration', detail: `${grund}\n\nDie Daten liegen in: ${dbOrdner()}`, buttons: ['Schliessen'] });
      return undefined;
    }
    if (datenFenster) return datenFenster.fenster.focus();
    if (schluss || amBeenden) return undefined;
    const f = new BrowserWindow({
      width: 660, height: 800, minWidth: 560, minHeight: 560, title: 'Daten und Sicherung', icon: symbol, backgroundColor: '#ffffff',
      webPreferences: { preload: join(hier, 'daten-preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    f.removeMenu();
    datenFenster = { fenster: f, url: '' };
    // Solange eine Arbeit aus diesem Fenster läuft, bleibt es offen (ausser das Programm wird beendet)
    f.on('close', (e) => { if ((inWartung || datenLauf) && !amBeenden && !schluss) e.preventDefault(); });
    f.on('closed', () => { datenFenster = null; gewaehlt = null; });
    f.webContents.on('will-navigate', (e) => e.preventDefault());
    f.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    return await f.loadFile(join(hier, 'daten.html')).then(() => { if (datenFenster) datenFenster.url = f.webContents.getURL(); }, () => f.destroy());
  } finally {
    datenOeffnet = false;
  }
}

/** Aufrufe aus dem Fenster «Daten und Sicherung». Antwort immer { ok, meldung, … }. Immer nur ein Aufruf gleichzeitig. */
function datenRuf(name, tun) {
  ipcMain.handle(`daten:${name}`, async (e, ...werte) => {
    const inhalt = datenFenster?.fenster.webContents;
    // Das Fenster fragt den Stand schon beim Laden ab: Die Adresse steht dann eben erst fest
    if (inhalt && !datenFenster.url && /^file:.*\/daten\.html$/.test(inhalt.getURL())) datenFenster.url = inhalt.getURL();
    if (!inhalt || !datenFenster.url || e.sender !== inhalt || e.senderFrame !== inhalt.mainFrame || e.senderFrame.url !== datenFenster.url) throw new Error('Nicht erlaubt');
    if (!istServer() || !bereit || schluss) return { ok: false, meldung: 'Das geht im Moment nicht.' };
    // Jeder Aufruf prüft die Anmeldung als Administration hier im Hauptprogramm (nicht nur das Öffnen des Fensters)
    const abgelehnt = (grund) => {
      zurAnmeldung(); // dort meldet man sich an
      return { ok: false, gesperrt: true, meldung: grund };
    };
    if (name === 'stand') {
      const grund = await adminFehlt(name);
      return grund ? abgelehnt(grund) : tun();
    }
    if (datenLauf) return { ok: false, meldung: 'Es läuft schon eine Arbeit. Bitte warten.' };
    letzterStand = '';
    const lauf = (async () => {
      try {
        const grund = await adminFehlt(name);
        if (grund) return abgelehnt(grund);
        // Der Stand kommt mit der Antwort: Das Fenster muss danach nicht nochmals fragen
        return { ...await tun(...werte), stand: standJetzt() };
      } catch (x) {
        if (x instanceof Gesperrt) return abgelehnt(x.message);
        if (x instanceof Abbruch) return { ok: false, meldung: 'Abgebrochen: Das Programm wird beendet.' };
        if (!(x instanceof Hinweis)) protokoll(x.stack ?? x.message);
        return { ok: false, meldung: x instanceof Hinweis ? x.message : fehlerText(x), stand: standJetzt() };
      }
    })();
    datenLauf = lauf.finally(() => { datenLauf = null; });
    return lauf;
  });
}
const standJetzt = () => ({
  ok: true, datenOrdner: datenOrdner(), sicherungOrdner: einstellung.sicherungOrdner ?? '', passwortGesetzt: !!geheim?.sicherungPasswort, passwortSeit: einstellung.passwortSeit ?? null,
  passwortMin: PASSWORT_MIN, letzte: einstellung.letzteSicherung ?? null, kopie: einstellung.vorEinspielen ? { ordner: einstellung.vorEinspielen.ordner, am: einstellung.vorEinspielen.am } : null,
});
datenRuf('stand', standJetzt);
datenRuf('speicherort', speicherortAendern);
datenRuf('ziel', async () => {
  const vorgabe = einstellung.sicherungOrdner && await ordnerDa(einstellung.sicherungOrdner) ? { defaultPath: einstellung.sicherungOrdner } : {};
  const { canceled, filePaths } = await dialog.showOpenDialog(datenFenster.fenster, { title: 'Ordner für die Sicherungen wählen', buttonLabel: 'Diesen Ordner wählen', ...vorgabe, properties: ['openDirectory', 'dontAddToRecent'] });
  if (canceled || !filePaths?.[0]) return { ok: true, meldung: '' };
  await nochAdmin();
  const p = pfadPruefen(echt(filePaths[0]), { art: 'sicherung', quelle: echt(dbOrdner()), verboten: kopienVerboten() });
  if (!p.ok) throw new Hinweis(p.grund);
  if (!schreibbar(p.pfad)) throw new Hinweis('In diesem Ordner darf das Programm nicht schreiben. Bitte einen anderen Ordner wählen.');
  einstellung.sicherungOrdner = p.pfad;
  speichern();
  const gleichesLaufwerk = process.platform === 'win32' && p.pfad.slice(0, 2).toLowerCase() === echt(dbOrdner()).slice(0, 2).toLowerCase();
  return { ok: true, meldung: gleichesLaufwerk ? 'Gespeichert. Achtung: Dieser Ordner liegt auf demselben Laufwerk wie die Daten. Geht das Laufwerk kaputt, ist auch die Sicherung weg. Besser ist ein anderer Datenträger (USB, externe Festplatte, NAS).' : 'Der Ordner für die Sicherungen ist gespeichert.' };
});
datenRuf('passwort', (passwort) => {
  if (typeof passwort !== 'string' || [...passwort.normalize('NFC')].length < PASSWORT_MIN) throw new Hinweis(`Das Passwort braucht mindestens ${PASSWORT_MIN} Zeichen.`);
  if (/[\u0000-\u001f\u007f]/.test(passwort)) throw new Hinweis('Das Passwort enthält ein unsichtbares Zeichen (zum Beispiel einen Zeilenumbruch). Bitte neu eintippen.');
  geheim = { ...geheim, sicherungPasswort: passwort };
  geheimSchreiben(geheim);
  einstellung.passwortSeit = new Date().toISOString(); // so fällt auf, wenn jemand das Passwort geändert hat
  speichern();
  return { ok: true, meldung: 'Das Sicherungs-Passwort ist festgelegt. Bitte auf Papier notieren und getrennt von den Sicherungen aufbewahren.' };
});
datenRuf('sichern', sicherungErstellen);
datenRuf('waehlen', async () => {
  const vorgabe = einstellung.sicherungOrdner && await ordnerDa(einstellung.sicherungOrdner) ? { defaultPath: einstellung.sicherungOrdner } : {};
  const { canceled, filePaths } = await dialog.showOpenDialog(datenFenster.fenster, {
    title: 'Sicherung auswählen', buttonLabel: 'Auswählen', ...vorgabe, filters: [{ name: 'Sicherung von Rapport CRM', extensions: ['rcs'] }], properties: ['openFile', 'dontAddToRecent'],
  });
  if (canceled || !filePaths?.[0]) return { ok: true, meldung: '' };
  await nochAdmin('waehlen');
  const k = await sicherungKopf(filePaths[0]); // ohne Passwort lesbar, noch ungeprüft: nur als Text zeigen
  gewaehlt = filePaths[0];
  return {
    ok: true, meldung: '', gewaehlt: true,
    beschreibung: `${basename(gewaehlt)} · erstellt am ${tagZeit(k.meta.erstellt)} · Server «${String(k.meta.server ?? '?')}» · Version ${String(k.meta.version ?? '?')} · ${gross(k.bytes)} Daten`,
  };
});
datenRuf('einspielen', sicherungEinspielen);
datenRuf('kopieLoeschen', async () => {
  const k = einstellung.vorEinspielen;
  if (!k) return { ok: true, meldung: '' };
  const { response } = await dialog.showMessageBox(datenFenster.fenster, {
    type: 'warning', title: 'Kopie löschen', message: 'Die Kopie der Daten von vor dem letzten Einspielen löschen?',
    detail: `${k.ordner}\n\nDas lässt sich nicht rückgängig machen.`, buttons: ['Kopie löschen', 'Abbrechen'], defaultId: 1, cancelId: 1,
  });
  if (response !== 0) return { ok: true, meldung: '' };
  await nochAdmin();
  await vorletzteWeg();
  await kopieEntfernen(k);
  const [naechste, ...rest] = einstellung.vorEinspielen?.aeltere ?? []; // was sich eben nicht löschen liess, bleibt sichtbar
  if (naechste) einstellung.vorEinspielen = { ...naechste, am: null, ...(rest.length ? { aeltere: rest } : {}) }; else delete einstellung.vorEinspielen;
  speichern();
  return { ok: true, meldung: 'Die Kopie ist gelöscht.' };
});

// ---------- Verbundene PCs (nur am Server-PC): Code für einen neuen PC, Liste, entfernen ----------

let pcsFenster = null; // { fenster, url }
let pcsOeffnet = false;
let pcCode = null; // offener Code für einen neuen PC: { text, bis, visum }
let pcMeldung = null; // { text, gut }: einmal im Fenster zeigen (z. B. «Der PC … ist verbunden»)

/** Meldung des Programm-Servers: Ein neuer PC hat sich mit dem Code verbunden und seinen Schlüssel bewiesen.
 *  Erst jetzt kommt er in die Liste (Datei «schluessel»). Nur Meldungen des aktuellen Programm-Servers zählen. */
function torMeldung(kind, m) {
  if (kind !== api || m?.art !== 'pc-neu' || typeof m.id !== 'string' || !KENNUNG.test(m.id)) return;
  const [neu] = pcsAus([{ id: m.id, name: m.name, am: new Date().toISOString(), visum: pcCode?.visum ?? '' }]);
  // Der Code ist verbraucht. Verwerfen statt nur vergessen: Wurde im selben Augenblick ein neuer Code erzeugt, bliebe
  // der sonst am Netz-Zugang offen, ohne dass ihn hier jemand sieht.
  codeVerwerfen();
  try {
    geheim = { ...geheim, pcs: pcsAus([...pcsAus(geheim.pcs).filter((p) => p.id !== neu.id), neu]) };
    geheimSchreiben(geheim);
    protokoll(`Verbundene PCs: «${neu.name}» neu verbunden${neu.visum ? ` (Code von ${neu.visum})` : ''}`);
    pcMeldung = { text: `Der PC «${neu.name}» ist verbunden. Meldet der neue PC trotzdem einen Fehler, diesen Eintrag gleich wieder entfernen.`, gut: true };
  } catch (e) {
    // Lässt sich die Liste nicht speichern, wäre der PC nach dem nächsten Start unbekannt: lieber gleich wieder trennen
    protokoll(`Verbundene PCs: Liste liess sich nicht speichern. ${e.message}`);
    geheim = { ...geheim, pcs: pcsAus(geheim.pcs).filter((p) => p.id !== neu.id) };
    try { kind.send({ art: 'pc-weg', id: neu.id }); } catch { /* Programm-Server schon weg */ }
    pcMeldung = { text: 'Der neue PC liess sich nicht speichern. Bitte nochmals mit einem neuen Code verbinden.', gut: false };
  }
}
/** Dem Programm-Server etwas melden (neuer Code, PC entfernt). false: Er läuft gerade nicht. */
function anTor(meldung) {
  if (!diensteLaufen() || !api?.connected) return false;
  try { api.send(meldung); return true; } catch { return false; }
}
function codeVerwerfen() {
  if (!pcCode) return;
  pcCode = null;
  anTor({ art: 'code', psk: null, bis: 0 });
}
function pcsStand() {
  if (pcCode && Date.now() > pcCode.bis) { pcCode = null; pcMeldung ??= { text: 'Der Code ist abgelaufen.', gut: false }; }
  const meldung = pcMeldung;
  pcMeldung = null;
  return {
    ok: true, pcs: pcsAus(geheim?.pcs), max: MAX_PCS,
    code: pcCode ? { text: codeZeigen(pcCode.text), bis: pcCode.bis } : null,
    meldung: meldung?.text ?? '', meldungGut: !!meldung?.gut,
  };
}

async function pcsZeigen() {
  if (!istServer() || !bereit || schluss) return undefined;
  if (pcsFenster) return pcsFenster.fenster.focus();
  if (pcsOeffnet) return undefined;
  pcsOeffnet = true;
  try {
    if (!netzOffen) {
      await frage({ type: 'info', title: 'Verbundene PCs', message: 'Die anderen PCs können sich noch nicht verbinden', detail: 'Die Freigabe in der Windows-Firewall fehlt. Rapport CRM beenden und neu starten, dann «Freigeben» wählen.', buttons: ['Schliessen'] });
      return undefined;
    }
    const grund = await adminFehlt();
    if (grund) {
      zurAnmeldung();
      await frage({ type: 'info', title: 'Verbundene PCs', message: 'Nur für die Administration', detail: grund, buttons: ['Schliessen'] });
      return undefined;
    }
    if (pcsFenster) return pcsFenster.fenster.focus();
    if (schluss || amBeenden) return undefined;
    const f = new BrowserWindow({
      width: 700, height: 760, minWidth: 560, minHeight: 520, title: 'Verbundene PCs', icon: symbol, backgroundColor: '#ffffff',
      webPreferences: { preload: join(hier, 'pcs-preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    f.removeMenu();
    pcsFenster = { fenster: f, url: '' };
    f.on('closed', () => { pcsFenster = null; codeVerwerfen(); pcMeldung = null; }); // Fenster zu: Ein offener Code gilt nicht mehr
    f.webContents.on('will-navigate', (e) => e.preventDefault());
    f.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    return await f.loadFile(join(hier, 'pcs.html')).then(() => { if (pcsFenster) pcsFenster.url = f.webContents.getURL(); }, () => f.destroy());
  } finally {
    pcsOeffnet = false;
  }
}

/** Aufrufe aus dem Fenster «Verbundene PCs». Jeder Aufruf prüft Absender und die Anmeldung als Administration. */
let pcsLauf = false;
function pcsRuf(name, tun) {
  ipcMain.handle(`pcs:${name}`, async (e, ...werte) => {
    const inhalt = pcsFenster?.fenster.webContents;
    if (inhalt && !pcsFenster.url && /^file:.*\/pcs\.html$/.test(inhalt.getURL())) pcsFenster.url = inhalt.getURL();
    if (!inhalt || !pcsFenster.url || e.sender !== inhalt || e.senderFrame !== inhalt.mainFrame || e.senderFrame.url !== pcsFenster.url) throw new Error('Nicht erlaubt');
    // Ohne Administration gilt auch ein offener Code nicht mehr. Zur Anmeldung nur nach einem Klick: Die stille Abfrage
    // des Fensters darf die Anmeldeseite nicht immer wieder neu laden.
    // Liess sich die Anmeldung nur gerade nicht prüfen (Server hält kurz an, keine Antwort), bleibt alles, wie es ist.
    const abgelehnt = (grund) => {
      if ([GEHT_NICHT, SERVER_ARBEITET, NICHT_PRUEFBAR].includes(grund)) return { ok: false, meldung: grund };
      codeVerwerfen();
      if (name !== 'stand') zurAnmeldung();
      return { ok: false, gesperrt: true, meldung: grund };
    };
    if (name !== 'stand' && pcsLauf) return { ok: false, meldung: 'Bitte einen Moment warten …' };
    if (name !== 'stand') pcsLauf = true;
    try {
      const grund = await adminFehlt();
      if (grund) return abgelehnt(grund);
      if (name === 'stand') return pcsStand();
      return { ...await tun(...werte), stand: pcsStand() };
    } catch (x) {
      if (x instanceof Gesperrt) return abgelehnt(x.message);
      if (!(x instanceof Hinweis)) protokoll(x.stack ?? x.message);
      return { ok: false, meldung: x instanceof Hinweis ? x.message : fehlerText(x), stand: pcsStand() };
    } finally {
      if (name !== 'stand') pcsLauf = false;
    }
  });
}
pcsRuf('stand', pcsStand);
pcsRuf('code', async () => {
  if (pcsAus(geheim.pcs).length >= MAX_PCS) throw new Hinweis(`Es sind schon ${MAX_PCS} PCs verbunden. Bitte zuerst einen entfernen.`);
  const text = codeNeu();
  const f = pcsFenster;
  const psk = await codeSchluessel(text); // der Programm-Server bekommt nur den abgeleiteten Schlüssel, nie den Code
  // Ging das Fenster inzwischen zu, gibt es keinen Code: Sonst bliebe er offen, ohne dass ihn jemand sieht
  if (pcsFenster !== f) throw new Hinweis('Das Fenster wurde geschlossen. Es ist kein Code offen.');
  const bis = Date.now() + CODE_MINUTEN * 60_000;
  const ersetzt = !!pcCode;
  if (!anTor({ art: 'code', psk: psk.toString('base64'), bis })) throw new Hinweis('Der Server arbeitet gerade. Bitte in einem Moment nochmals versuchen.');
  pcCode = { text, bis, visum: adminVisum };
  pcMeldung = null;
  protokoll(`Verbundene PCs: Code für einen neuen PC erzeugt${adminVisum ? ` (${adminVisum})` : ''}`); // nie der Code selbst
  return { ok: true, meldung: ersetzt ? 'Neuer Code. Der vorige Code gilt nicht mehr.' : '' };
});
pcsRuf('verwerfen', () => { codeVerwerfen(); return { ok: true, meldung: '' }; });
pcsRuf('entfernen', async (id) => {
  const pc = pcsAus(geheim.pcs).find((p) => p.id === id);
  if (!pc) return { ok: true, meldung: '' };
  const { response } = await dialog.showMessageBox(pcsFenster.fenster, {
    type: 'warning', title: 'PC entfernen', message: `Den PC «${pc.name}» entfernen?`,
    detail: 'Dieser PC kann danach nicht mehr mit dem Server arbeiten, bis er mit einem neuen Code wieder verbunden wird. Offene Verbindungen dieses PCs werden sofort getrennt.',
    buttons: ['Entfernen', 'Abbrechen'], defaultId: 1, cancelId: 1,
  });
  if (response !== 0) return { ok: true, meldung: '' };
  await nochAdmin();
  // Erst speichern, dann gilt es: Scheitert das Speichern, bleibt der PC in Liste, Datei und Netz-Zugang gleich
  const ohne = { ...geheim, pcs: pcsAus(geheim.pcs).filter((p) => p.id !== id) };
  geheimSchreiben(ohne);
  geheim = ohne;
  anTor({ art: 'pc-weg', id }); // läuft der Programm-Server gerade nicht, liest er die Liste beim nächsten Start neu
  protokoll(`Verbundene PCs: «${pc.name}» entfernt${adminVisum ? ` durch ${adminVisum}` : ''}`);
  return { ok: true, meldung: `Der PC «${pc.name}» ist entfernt.` };
});

// ---------- Client: Verbindung zum Server-PC ----------

/** Hat der Server eine neue Adresse bekommen (DHCP)? Im Netz nach seiner Kennung suchen.
 *  Die Kennung ist kein Echtheitsnachweis (den bringt erst die verschlüsselte Verbindung). Darum vorsichtig:
 *  nur suchen, wenn die bisherige Adresse wirklich nicht antwortet, nie von selbst umstellen (Rückfrage),
 *  und nichts übernehmen, wenn sich mehrere Geräte mit derselben Kennung melden. */
// Die Verbindung zum Server ist verschlüsselt (TLS mit einem eigenen Schlüssel dieses PCs, siehe api/src/netz/kopplung.ts).
// Der Schlüssel entsteht einmal bei der Kopplung mit dem Code vom Server-PC und liegt in der Datei «verbindung»
// (geschützt wie die Schlüssel des Servers). Er wird nie von selbst gelöscht, nur von einer geglückten neuen Kopplung ersetzt.
const verbindungDatei = join(daten, 'verbindung');
let verbindung = null; // { pc, schluessel: Buffer, serverId, name }
function verbindungLesen(datei = verbindungDatei) {
  try {
    const roh = readFileSync(datei);
    const v = JSON.parse(roh[0] === 0x7b ? roh.toString('utf8') : safeStorage.decryptString(roh));
    const schluessel = Buffer.from(String(v.schluessel), 'base64');
    if (v.v !== 1 || typeof v.pc !== 'string' || !KENNUNG.test(v.pc) || schluessel.length !== 32) throw new Error('unbekannte Form');
    return { pc: v.pc, schluessel, serverId: typeof v.serverId === 'string' ? v.serverId : null, name: String(v.name ?? '').slice(0, 60) };
  } catch (e) {
    // Nicht lesbar (z. B. Windows-Passwort zurückgesetzt) gilt wie «noch nicht verbunden»: Das Programm fragt nach einem Code
    if (e.code !== 'ENOENT') protokoll(`Verbindung zum Server: Die Datei «verbindung» ist nicht lesbar (${e.message})`);
    return null;
  }
}
const zielVon = (adr) => { const u = new URL(adr); return { host: u.hostname, port: Number(u.port) || PORT }; };
/** Kennt der Server unter dieser Adresse diesen PC? 'ok' | 'weg' | 'unbekannt' | 'fremd'. Es geht dabei nie etwas anderes als der Aufbau hinaus. */
const pruefen = async (adr, v = verbindung) => (v ? (await handschlag({ ...zielVon(adr), pc: v.pc, schluessel: v.schluessel })).stand : 'unbekannt');
/** Was läuft unter dieser Adresse? Klartext-Probe ohne Daten: 'neu' (Server mit Kopplung) | 'alt' (Server bis 0.5) | 'weg' */
const probe = (adr) => fetch(`${adr}/api/health`, { signal: AbortSignal.timeout(3000), redirect: 'error' })
  .then(async (r) => (r.ok ? ((await r.json().catch(() => null))?.kopplung === 1 ? 'neu' : 'alt') : 'weg'), () => 'weg');

let sucheLaeuft = false;
let abgelehnt = false; // «Nicht verbinden» gewählt: in dieser Sitzung nicht mehr von selbst fragen
let mehrdeutig = false; // zwei Adressen weisen sich als der Server aus
let unbekanntBei = null; // Adresse, unter der sich der Server meldet, diesen PC aber nicht (mehr) kennt
/** Der Server antwortet unter der bisherigen Adresse nicht: im Büronetz nach seiner Kennung suchen. Geglaubt wird nur
 *  einer Adresse, die sich mit dem Schlüssel dieses PCs ausweisen kann. Gewechselt wird trotzdem erst nach Rückfrage. */
async function serverWiederfinden() {
  if (sucheLaeuft || abgelehnt || schluss || !einstellung.serverId || !verbindung) return false;
  sucheLaeuft = true;
  try {
    if (await pruefen(einstellung.adresse) === 'ok') return false;
    const treffer = (await suchen()).find((x) => x.id === einstellung.serverId);
    const kandidaten = (treffer?.adressen ?? []).filter((a) => a !== einstellung.adresse).slice(0, 8);
    const staende = await Promise.all(kandidaten.map(async (a) => ({ a, stand: await pruefen(a) })));
    const echt = staende.filter((x) => x.stand === 'ok');
    mehrdeutig = echt.length > 1;
    unbekanntBei = echt.length ? null : staende.find((x) => x.stand === 'unbekannt')?.a ?? null;
    if (mehrdeutig) protokoll('Netzsuche: Zwei Adressen weisen sich als der Server aus. Nichts übernommen.');
    if (echt.length !== 1) return false;
    const neu = echt[0].a;
    const { response } = await frage({
      type: 'question', title: 'Server unter neuer Adresse', message: `Der Server «${einstellung.name}» antwortet nicht mehr unter der bisherigen Adresse.`,
      detail: `Im Büronetz meldet sich ein Server mit derselben Kennung unter ${new URL(neu).host} (bisher ${new URL(einstellung.adresse).host}). Das Gerät hat sich mit dem Schlüssel dieses PCs als Ihr Server ausgewiesen.\n\nDas kommt vor, wenn der Server-PC vom Router eine neue Adresse bekommen hat oder ersetzt wurde.`,
      buttons: ['Mit neuer Adresse verbinden', 'Nicht verbinden'], defaultId: 1, cancelId: 1,
    });
    if (response !== 0) { abgelehnt = true; return false; }
    einstellung.adresse = neu;
    ziel = new URL(neu);
    speichern();
    return true;
  } finally {
    setTimeout(() => { sucheLaeuft = false; }, 5000);
  }
}

/** «Neu verbinden»: Beim nächsten Start fragt das Programm nach einem Code für diese Adresse. Der bisherige Schlüssel
 *  bleibt, bis die neue Kopplung geklappt hat. */
let neuKoppeln = null; // gemerkt wird es erst beim wirklichen Beenden (wie «neuWahl»): «Bleiben» bricht es ab
function neuVerbinden(adr) {
  neuKoppeln = adr;
  app.quit();
}
const UNBEKANNT_TEXT = 'Mögliche Gründe: Die Administration hat diesen PC entfernt. Oder der Server-PC wurde neu eingerichtet oder ersetzt.\n\nEs wurden keine Daten und keine Passwörter gesendet. Bitte am Server-PC nachsehen: «Datei › Verbundene PCs». Fehlt dieser PC dort, «Neu verbinden» wählen und den Code vom Server-PC eintippen.';
let unbekanntGezeigt = false; // im laufenden Fenster nur einmal fragen

/** Leitet alle Verbindungen des Fensters an den Server-PC weiter, verschlüsselt und mit dem Schlüssel dieses PCs.
 *  Das Fenster bleibt so auf einer Adresse dieses PCs: nötig für die Zwischenablage, und Anmeldung und Einstellungen
 *  im Fenster bleiben, wenn der Server eine neue Adresse bekommt. Vor dem fertigen Aufbau geht kein Byte des Fensters
 *  hinaus: Ein falscher Server bekommt nichts. Ist der Server nicht erreichbar, antwortet die Weiterleitung selbst (502).
 *  Bekannte Grenze: Lehnt der Server eine zu grosse Anfrage ab, bevor sie ganz gesendet ist, sieht das Fenster
 *  manchmal nur einen Verbindungsfehler. Die Web-App prüft Grössen darum schon vor dem Senden. */
function weiterleiten() {
  const TEXTE = {
    weg: ['Der Server ist nicht erreichbar', 'Läuft Rapport CRM auf dem Server-PC? Ist dieser PC im Büronetz?'],
    unbekannt: ['Der Server erkennt diesen PC nicht', 'Bitte Rapport CRM beenden und neu starten. Das Programm sagt dann, was zu tun ist.'],
    fremd: ['Unter der Adresse des Servers antwortet ein anderes Gerät', 'Es wurden keine Daten gesendet. Bitte am Server-PC nachsehen, ob Rapport CRM dort läuft.'],
  };
  return createServer((vomFenster) => {
    let verbunden = false;
    let gemeldet = false;
    const zumServer = tunnel({ host: ziel.hostname, port: Number(ziel.port) || PORT, pc: verbindung.pc, schluessel: verbindung.schluessel });
    const trennen = () => { vomFenster.destroy(); zumServer.destroy(); };
    const nichtDa = (stand = 'weg') => {
      if (gemeldet) return;
      gemeldet = true;
      zumServer.destroy();
      if (stand === 'unbekannt' && !unbekanntGezeigt && !schluss && !amBeenden) {
        unbekanntGezeigt = true;
        frage({
          type: 'warning', title: 'Rapport CRM', message: `Der Server «${einstellung.name}» erkennt diesen PC nicht.`, detail: UNBEKANNT_TEXT,
          buttons: ['Neu verbinden (Programm startet neu)', 'Später'], defaultId: 1, cancelId: 1,
        }).then(({ response }) => { if (response === 0) neuVerbinden(einstellung.adresse); }, () => {});
      } else if (stand === 'weg') serverWiederfinden().catch(() => {});
      // Die Anfrage des Fensters abwarten und sagen, was los ist (Seite oder Fehlermeldung für die Web-App)
      const [titel, text] = TEXTE[stand] ?? TEXTE.weg;
      const fertig = setTimeout(trennen, 5000);
      vomFenster.once('data', (kopf) => {
        clearTimeout(fertig);
        const seite = /\r\naccept:[^\r\n]*text\/html/i.test(kopf.toString('latin1'));
        const inhalt = seite
          ? `<!doctype html><meta charset="utf-8"><title>Rapport CRM</title><body style="font-family:Segoe UI,system-ui,sans-serif;padding:40px;color:#1f2937"><h2 style="color:#176b6b">${titel}</h2><p>${text}</p><p><a href="/">Erneut versuchen</a></p></body>`
          : JSON.stringify({ status: 502, title: titel });
        vomFenster.end(`HTTP/1.1 502 Bad Gateway\r\ncontent-type: ${seite ? 'text/html; charset=utf-8' : 'application/problem+json'}\r\ncontent-length: ${Buffer.byteLength(inhalt)}\r\ncache-control: no-store\r\nconnection: close\r\n\r\n${inhalt}`);
      });
    };
    const zuLang = setTimeout(() => { if (!verbunden) nichtDa('weg'); }, 5000);
    // Erst nach dem fertigen Aufbau (beide Seiten haben den Schlüssel bewiesen) fliessen die Daten des Fensters
    zumServer.once('secureConnect', () => {
      verbunden = true;
      clearTimeout(zuLang);
      zumServer.setKeepAlive(true, 10000); // merkt, wenn der Server-PC ohne Abschied verschwindet (Standby, Kabel weg)
      vomFenster.pipe(zumServer);
      zumServer.pipe(vomFenster);
    });
    // Nach einem Fehler an diesem Socket nichts mehr abfragen (siehe kopplung.ts): nur der Code des Fehlers zählt
    zumServer.on('error', (e) => { clearTimeout(zuLang); if (verbunden) trennen(); else nichtDa(standVon(e)); });
    vomFenster.on('error', trennen);
    // Geht eine Seite zu, die andere auch: so bleibt keine Anfrage im Fenster hängen
    zumServer.on('close', () => { clearTimeout(zuLang); if (verbunden) vomFenster.destroy(); else nichtDa('weg'); });
    vomFenster.on('close', () => { clearTimeout(zuLang); zumServer.destroy(); });
  });
}

async function alsClient() {
  await fensterOeffnen();
  status(`Verbindung zum Server «${einstellung.name}» …`);
  for (;;) {
    let stand = await pruefen(einstellung.adresse);
    if (stand === 'ok') break;
    weiter();
    if (await serverWiederfinden()) continue;
    weiter();
    stand = await pruefen(einstellung.adresse);
    if (stand === 'ok') break;
    // Der Server meldet sich unter einer anderen Adresse, kennt diesen PC dort aber nicht: wie «erkennt diesen PC nicht»
    const woUnbekannt = stand === 'unbekannt' ? einstellung.adresse : stand === 'weg' ? unbekanntBei : null;
    if (woUnbekannt) {
      const { response } = await frage({
        type: 'warning', title: 'Rapport CRM', message: `Der Server «${einstellung.name}» erkennt diesen PC nicht.`, detail: UNBEKANNT_TEXT,
        buttons: ['Erneut versuchen', 'Neu verbinden …', 'Beenden'], defaultId: 0, cancelId: 2,
      });
      if (response === 1) return neuVerbinden(woUnbekannt);
      if (response === 2) return app.quit();
    } else if (stand === 'fremd') {
      const { response } = await frage({
        type: 'warning', title: 'Rapport CRM', message: `Unter der Adresse des Servers «${einstellung.name}» antwortet ein anderes Gerät.`,
        detail: `Das Gerät unter ${new URL(einstellung.adresse).hostname} konnte sich nicht als Ihr Server ausweisen. Es wurden keine Daten und keine Passwörter gesendet.\n\nBitte am Server-PC nachsehen: Läuft Rapport CRM dort? Stimmt die Adresse («Hilfe › Adresse für andere PCs»)? Der Schlüssel dieses PCs bleibt erhalten.`,
        buttons: ['Erneut versuchen', 'Verbindung ändern', 'Beenden'], defaultId: 0, cancelId: 2,
      });
      if (response === 1) return neuEinrichten();
      if (response === 2) return app.quit();
    } else {
      const { response } = await frage({
        type: 'warning', title: 'Rapport CRM', message: `Der Server «${einstellung.name}» ist nicht erreichbar.`,
        detail: mehrdeutig
          ? 'Im Büronetz weisen sich zwei Adressen als der Server aus. Bitte «Verbindung ändern» wählen und die Adresse vom Server-PC eintippen (dort: «Hilfe › Adresse für andere PCs»).'
          : 'Läuft Rapport CRM auf dem Server-PC? Ist dieser PC im Büronetz?',
        buttons: ['Erneut versuchen', 'Verbindung ändern', 'Beenden'], defaultId: 0, cancelId: 2,
      });
      if (response === 1) return neuEinrichten();
      if (response === 2) return app.quit();
    }
    abgelehnt = false; // «Erneut versuchen»: sofort wieder suchen und eine vorher abgelehnte neue Adresse wieder anbieten
    sucheLaeuft = false;
  }
  weiter();
  ziel = new URL(einstellung.adresse);
  const port = await freierPort(PORT);
  weiterleiter = weiterleiten();
  await new Promise((ok, fehler) => { weiterleiter.once('error', fehler); weiterleiter.listen(port, '127.0.0.1', ok); });
  adresse = `http://127.0.0.1:${port}`;
}

// ---------- Einrichtung (erster Start) ----------

/** Eingabe wie «192.168.1.20», «pc-buero» oder «http://192.168.1.20:47311» → Adresse */
function adresseAus(eingabe) {
  try {
    const text = String(eingabe).trim();
    const u = new URL(/^https?:\/\//i.test(text) ? text : `http://${text}`);
    if (u.protocol !== 'http:' || !u.hostname) return null;
    return `http://${u.hostname}:${u.port || PORT}`;
  } catch {
    return null;
  }
}

function einrichten(meldung = '', vorgabe = null) {
  return new Promise((ok) => {
    const f = new BrowserWindow({
      width: 580, height: 660, resizable: false, title: 'Rapport CRM einrichten', icon: symbol, backgroundColor: '#ffffff',
      webPreferences: { preload: join(hier, 'einrichtung-preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    f.removeMenu();
    let wahl = null;
    einrichtung = { fenster: f, url: '', fertig: (w) => { wahl = w; f.close(); } };
    f.on('closed', () => { einrichtung = null; ok(wahl); });
    f.webContents.on('will-navigate', (e) => e.preventDefault());
    f.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    f.loadFile(join(hier, 'einrichtung.html'), { query: { ...(meldung ? { meldung } : {}), ...(vorgabe?.adresse ? { adresse: vorgabe.adresse, name: vorgabe.name ?? '' } : {}) } })
      .then(() => { if (einrichtung) einrichtung.url = f.webContents.getURL(); }, () => f.destroy());
  });
}

/** Nur das Einrichtungsfenster darf diese Aufrufe machen */
const vonEinrichtung = (e) => {
  const inhalt = einrichtung?.fenster.webContents;
  // Die Seite ruft schon beim Laden (bekannter Server): Dann steht die Adresse des Fensters noch nicht in «url»
  if (inhalt && !einrichtung.url && /^file:[^?#]*\/einrichtung\.html(\?[^#]*)?$/.test(inhalt.getURL())) einrichtung.url = inhalt.getURL();
  if (!inhalt || !einrichtung.url || e.sender !== inhalt || e.senderFrame !== inhalt.mainFrame || e.senderFrame.url !== einrichtung.url) throw new Error('Nicht erlaubt');
};
ipcMain.handle('einrichtung:server', async (e, trotzdem) => {
  vonEinrichtung(e);
  // Läuft im Büronetz schon ein Server? Dann nachfragen statt einen zweiten einrichten.
  const schonDa = trotzdem === true ? [] : await suchen();
  if (schonDa.length) return schonDa;
  einrichtung?.fertig({ art: 'server' });
  return [];
});
ipcMain.handle('einrichtung:suchen', (e) => { vonEinrichtung(e); return suchen(); });
ipcMain.handle('einrichtung:verbinden', async (e, eingabe) => {
  vonEinrichtung(e);
  const adr = adresseAus(eingabe);
  if (!adr) return 'Diese Adresse ist nicht gültig.';
  const host = new URL(adr).hostname;
  // Ist dieser PC schon verbunden und der Server weist sich unter der Adresse aus: fertig, ohne Code (neue Adresse von Hand)
  const v = verbindungLesen();
  if (v && await pruefen(adr, v) === 'ok') {
    einrichtung?.fertig({ art: 'client', adresse: adr, serverId: v.serverId, name: v.name || host });
    return '';
  }
  const was = await probe(adr);
  if (was === 'weg') return 'Unter dieser Adresse antwortet kein Rapport CRM. Läuft das Programm auf dem Server-PC?';
  if (was === 'alt') return 'Der Server-PC hat noch eine ältere Version von Rapport CRM. Bitte zuerst dort die neue Version installieren.';
  const [server] = /^[\d.]+$/.test(host) ? await suchen(700, host) : [];
  return { schritt: 'code', adresse: adr, name: server?.name ?? host };
});
/** Einmalige Kopplung mit dem Code vom Server-PC. Erst nach dem Kontroll-Aufbau gilt dieser PC am Server, und erst dann
 *  ersetzt der neue Schlüssel einen früheren. Antwort: '' (fertig, das Fenster schliesst sich) oder der Text, was nicht stimmt. */
let koppelt = false;
ipcMain.handle('einrichtung:koppeln', async (e, eingabe, code) => {
  vonEinrichtung(e);
  if (koppelt) return 'Bitte einen Moment warten …';
  koppelt = true;
  const neu = `${verbindungDatei}.neu`;
  try {
    const adr = adresseAus(eingabe);
    if (!adr) return 'Diese Adresse ist nicht gültig.';
    const sauber = codeNormal(code);
    if (!sauber) return 'Der Code hat 10 Zeichen, zum Beispiel K7QM3-XTD9P.';
    let wer = hostname();
    try { wer = `${hostname()} (${userInfo().username})`; } catch { /* ohne Benutzername */ }
    const a = await koppeln({ ...zielVon(adr), code: sauber, name: wer.slice(0, 60) });
    if ('fehler' in a) {
      protokoll(`Kopplung mit dem Server: ${a.fehler}${a.code ? ` (${a.code})` : ''}`); // nie der Code selbst
      return {
        'kein-code': 'Am Server ist kein Code offen (abgelaufen, schon benutzt oder verworfen). Bitte am Server-PC einen neuen Code erzeugen.',
        code: 'Der Code stimmt nicht. Bitte genau so eintippen, wie ihn der Server-PC zeigt. Stimmt er sicher, ist der gewählte Server vielleicht nicht der richtige.',
        weg: 'Der Server antwortet nicht. Läuft Rapport CRM auf dem Server-PC?',
        voll: `Am Server sind schon ${MAX_PCS} PCs verbunden. Bitte dort zuerst einen entfernen.`,
        version: 'Der Server-PC hat eine andere Version von Rapport CRM. Bitte auf beiden PCs die neuste Version installieren.',
      }[a.fehler] ?? 'Die Verbindung wurde unterbrochen. Bitte nochmals versuchen (der Code gilt weiter).';
    }
    geheimSchreiben({ v: 1, pc: a.pc, schluessel: a.schluessel.toString('base64'), serverId: a.server.id, name: a.server.name }, neu);
    // Kontroll-Aufbau mit dem neuen Schlüssel: Erst jetzt gilt dieser PC am Server, und der Code ist verbraucht
    const { stand } = await handschlag({ ...zielVon(adr), pc: a.pc, schluessel: a.schluessel });
    if (stand !== 'ok') {
      rmSync(neu, { force: true });
      return 'Die Verbindung wurde unterbrochen. Bitte nochmals versuchen (der Code gilt weiter).';
    }
    geduldig(() => renameSync(neu, verbindungDatei));
    protokoll(`Dieser PC ist mit dem Server «${a.server.name}» verbunden (verschlüsselt)`);
    einrichtung?.fertig({ art: 'client', adresse: adr, serverId: a.server.id, name: a.server.name || new URL(adr).hostname });
    return '';
  } catch (x) {
    protokoll(`Kopplung mit dem Server: ${x.message}`);
    try { rmSync(neu, { force: true }); } catch { /* nichts zu löschen */ }
    return 'Das hat nicht geklappt. Bitte nochmals versuchen.';
  } finally {
    koppelt = false;
  }
});

/** «Verbindung ändern»: beenden und beim Neustart neu wählen. Die Auswahl wird erst gelöscht, wenn das Beenden
 *  wirklich durchgeht (nicht bei «Bleiben» wegen ungespeicherter Änderungen). Die Datenbank dieses PCs bleibt liegen. */
function neuEinrichten() {
  neuWahl = true;
  app.quit();
}

// ---------- Fenster, Menü, Symbol bei der Uhr ----------

async function aufraeumen() {
  schluss = true;
  await startLauf?.catch(() => {}); // einen laufenden Start abwarten (Datenbank einrichten): nie mittendrin verlassen
  if (wartungLauf) { try { tray?.setToolTip('Rapport CRM beendet sich: Eine Arbeit wird noch fertig gemacht …'); } catch { /* ohne Symbol */ } }
  await wartungLauf; // ebenso eine laufende Sicherung, ein Einspielen oder einen Umzug
  suchStopp?.();
  weiterleiter?.close();
  tray?.destroy();
  api?.kill();
  if (pgLaeuft) await pgCtl(['stop', '-m', 'fast', '-w']).catch((e) => protokoll(e.message));
}

/** «Ohne diese Daten starten»: leere Datenbank im Standard-Ordner. Nichts wird gelöscht: Was dort noch liegt,
 *  bekommt einen anderen Namen. Antwort false: doch nicht (Rückfrage abgebrochen). */
async function ohneDatenStarten(schluesselWeg) {
  const { response } = await frage({
    type: 'warning', title: 'Rapport CRM', message: 'Wirklich ohne die bisherigen Daten starten?',
    detail: 'Das Programm legt eine leere Datenbank an und arbeitet danach nur noch damit, auch wenn die bisherigen Daten später wieder erreichbar sind.\n\nDie bisherigen Daten werden nicht gelöscht. Ins Programm zurück kommen sie aber nur über eine Sicherung (Datei › Daten und Sicherung › Sicherung einspielen).',
    buttons: ['Ohne diese Daten starten', 'Abbrechen'], defaultId: 1, cancelId: 1,
  });
  if (response !== 0) return false;
  let zeit = stempel();
  for (let i = 2; existsSync(`${join(daten, 'datenbank')}.alt-${zeit}`) || existsSync(`${schluesselDatei}.alt-${zeit}`); i++) zeit = `${stempel()}-${i}`;
  protokoll(`Ohne die bisherigen Daten gestartet. Bisheriger Ordner der Datenbank: ${dbOrdner()}`);
  await pgCtl(['stop', '-m', 'fast', '-w']).catch(() => {}); // falls sie nach einem gescheiterten Start doch noch läuft
  for (const feld of ['datenOrdner', 'datenbankDa', 'alterOrdner', 'letzteSicherung']) delete einstellung[feld];
  // Was im Standard-Ordner liegt, bleibt unter anderem Namen erhalten
  if (existsSync(dbOrdner())) {
    geduldig(() => renameSync(dbOrdner(), `${dbOrdner()}.alt-${zeit}`));
    protokoll(`Der bisherige Ordner im Standard-Ordner heisst jetzt: ${dbOrdner()}.alt-${zeit}`);
  }
  if (schluesselWeg && existsSync(schluesselDatei)) geduldig(() => renameSync(schluesselDatei, `${schluesselDatei}.alt-${zeit}`));
  rmSync(wartungDatei, { force: true });
  rmSync(`${schluesselDatei}.neu`, { force: true });
  speichern();
  return true;
}

function fehlerEnde(e) {
  if (schluss || amBeenden || e instanceof Abbruch) return;
  protokoll(e.stack ?? e.message);
  if (e instanceof DatenFehlen) {
    const neuBeginnen = '«Ohne diese Daten starten» legt im Standard-Ordner dieses PCs eine leere Datenbank an. Danach lässt sich eine Sicherung einspielen (Datei › Daten und Sicherung). Die bisherigen Dateien werden dabei nicht gelöscht.';
    (async () => {
      for (;;) {
        const { response } = await frage({
          type: 'error', title: 'Rapport CRM', message: e.schluessel ? 'Die Schlüssel zu den Daten lassen sich nicht lesen' : 'Der Ordner mit den Daten wurde nicht gefunden',
          detail: e.schluessel
            ? `${e.pfad}\n\nDas kommt vor, wenn ein Administrator das Windows-Passwort zurückgesetzt hat oder die Datei fehlt. Ohne die Schlüssel lässt sich die Datenbank nicht öffnen.\n\n${neuBeginnen}`
            : `${e.pfad}\n\nIst das Laufwerk angeschlossen und entsperrt? Dann «Erneut versuchen».\n\n${neuBeginnen}`,
          buttons: ['Erneut versuchen', 'Ohne diese Daten starten', 'Beenden'], defaultId: 0, cancelId: 2,
        });
        if (response === 2) break;
        if (response === 0 || await ohneDatenStarten(e.schluessel)) { neuStart = true; break; }
      }
      app.quit();
    })().catch((x) => {
      protokoll(x.stack ?? x.message);
      dialog.showErrorBox('Rapport CRM', `Das hat nicht geklappt: Die bisherigen Dateien liessen sich nicht umbenennen. Vielleicht hat ein anderes Programm sie geöffnet. Bitte den PC neu starten und Rapport CRM nochmals starten.\n\nProtokoll: ${protokollDatei}`);
      app.quit();
    });
    return;
  }
  // Server lässt sich nicht starten: Weg zurück zur Auswahl anbieten, sonst käme bei jedem Start derselbe Fehler.
  // Scheitert schon der Start der Datenbank (beschädigt), braucht es auch den Weg zum Einspielen einer Sicherung.
  if (istServer() && !bereit) {
    const ohne = e.dbStart && einstellung.datenbankDa;
    (async () => {
      for (;;) {
        const { response } = await frage({
          type: 'error', title: 'Rapport CRM', message: 'Rapport CRM konnte nicht als Server starten',
          detail: ohne
            ? `Die Datenbank lässt sich nicht starten. «Ohne diese Daten starten» legt eine leere Datenbank an. Danach lässt sich eine Sicherung einspielen (Datei › Daten und Sicherung). Die bisherigen Dateien werden dabei nicht gelöscht.\n\nMeldung: ${e.message}\nProtokoll: ${protokollDatei}`
            : `${e.message}\n\nProtokoll: ${protokollDatei}`,
          buttons: ['Verbindung ändern', ...(ohne ? ['Ohne diese Daten starten'] : []), 'Beenden'], defaultId: ohne ? 2 : 1, cancelId: ohne ? 2 : 1,
        });
        if (response === 0) return neuEinrichten();
        if (ohne && response === 1) {
          if (!await ohneDatenStarten(false)) continue;
          neuStart = true;
        }
        break;
      }
      return app.quit();
    })().catch((x) => {
      protokoll(x.stack ?? x.message);
      dialog.showErrorBox('Rapport CRM', `Das hat nicht geklappt: Die bisherigen Dateien liessen sich nicht umbenennen. Vielleicht hat ein anderes Programm sie geöffnet. Bitte den PC neu starten und Rapport CRM nochmals starten.\n\nProtokoll: ${protokollDatei}`);
      app.quit();
    });
    return;
  }
  dialog.showErrorBox('Rapport CRM konnte nicht starten', `${e.message}\n\nProtokoll: ${protokollDatei}`);
  app.quit();
}

const startSeite = `<!doctype html><meta charset="utf-8"><title>Rapport CRM</title>
<body style="margin:0;height:100vh;display:grid;place-items:center;font-family:Segoe UI,system-ui,sans-serif;background:#fff;color:#1f2937">
<div style="text-align:center"><div style="font-size:26px;font-weight:600;color:#176b6b">Rapport CRM</div>
<p id="s" style="margin-top:12px;color:#4b5563">Startet …</p></div></body>`;

const startUrl = `data:text/html;charset=utf-8,${encodeURIComponent(startSeite)}`;

function status(text) {
  fenster?.webContents.executeJavaScript(`document.getElementById('s') && (document.getElementById('s').textContent = ${JSON.stringify(text)})`).catch(() => {});
}

function adresseZeigen() {
  if (!netzOffen) {
    return frage({
      type: 'warning', title: 'Adresse für andere PCs', message: 'Die anderen PCs können sich noch nicht verbinden',
      detail: 'Die Freigabe in der Windows-Firewall fehlt. Rapport CRM beenden und neu starten, dann «Freigeben» wählen.',
      buttons: ['Schliessen'],
    });
  }
  const a = netzAdressen();
  return frage({
    type: 'info', title: 'Adresse für andere PCs', message: `Dieser PC ist der Server «${hostname()}»`,
    detail: `Auf den anderen PCs: Rapport CRM starten und «Mit Server verbinden» wählen. Dieser PC erscheint dort in der Liste.\n\nFalls nicht, dort diese Adresse eingeben:\n${a.length ? a.join('\n') : '(dieser PC ist in keinem Netz)'}\n\nDanach fragt der andere PC einmal nach einem Code. Den Code gibt es hier unter «Datei › Verbundene PCs › Neuen PC verbinden» (nur Administration).\n\nDieser PC muss eingeschaltet sein und Rapport CRM muss laufen, damit die anderen arbeiten können.`,
    buttons: ['Schliessen'],
  });
}

async function beenden() {
  if (istServer() && bereit && netzOffen) {
    const { response } = await frage({
      type: 'question', title: 'Rapport CRM', message: 'Server beenden?',
      detail: 'Die anderen PCs können dann nicht mehr arbeiten, bis Rapport CRM auf diesem PC wieder läuft.',
      buttons: ['Server beenden', 'Abbrechen'], defaultId: 1, cancelId: 1,
    });
    if (response !== 0) return;
  }
  app.quit();
}

function menue() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Datei', submenu: [
      ...(istServer() ? [
        { label: 'Daten und Sicherung …', id: 'daten', enabled: bereit, click: () => { datenZeigen().catch((e) => protokoll(e.stack ?? e.message)); } },
        { label: 'Verbundene PCs …', id: 'pcs', enabled: bereit, click: () => { pcsZeigen().catch((e) => protokoll(e.stack ?? e.message)); } },
        { type: 'separator' },
      ] : []),
      { label: 'Verbindung ändern …', enabled: !!einstellung.art, click: async () => {
        const { response } = await frage({
          type: 'question', title: 'Verbindung ändern', message: 'Neu wählen, ob dieser PC der Server ist oder sich mit einem Server verbindet?',
          detail: istServer()
            ? 'Dieser PC ist dann nicht mehr der Server: Die anderen PCs können nicht mehr arbeiten, bis wieder ein Server läuft.\n\nDie Datenbank dieses PCs bleibt gespeichert. Sichtbar ist sie nur, wenn dieser PC der Server ist. Das Programm startet neu.'
            : 'Das Programm startet dafür neu.',
          buttons: ['Neu wählen', 'Abbrechen'], defaultId: 1, cancelId: 1,
        });
        if (response === 0) neuEinrichten();
      } },
      { type: 'separator' },
      { label: 'Beenden', click: beenden },
    ] },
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
      ...(istServer() ? [{ label: 'Adresse für andere PCs', click: adresseZeigen }] : []),
      { label: `Version ${app.getVersion()} (Demo${istServer() ? ', Server' : einstellung.art === 'client' ? `, verbunden mit ${einstellung.name}` : ''})`, enabled: false },
    ] },
  ]));
}

/** Server: Symbol unten rechts bei der Uhr. Der Server läuft weiter, auch wenn das Fenster zu ist. */
function trayZeigen() {
  try {
    tray = new Tray(nativeImage.createFromPath(symbol).resize({ width: 32, height: 32 }));
    tray.setToolTip('Rapport CRM (Server läuft)');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Rapport CRM öffnen', click: fensterZeigen },
      { label: 'Adresse für andere PCs', click: adresseZeigen },
      { type: 'separator' },
      { label: 'Server beenden', click: beenden },
    ]));
    tray.on('click', fensterZeigen);
  } catch (e) {
    protokoll(`Symbol bei der Uhr: ${e.message}`); // ohne Symbol: Programm erneut starten öffnet das Fenster
  }
}

async function fensterZeigen() {
  if (einrichtung) return einrichtung.fenster.focus();
  if (konto) { if (konto.fenster.isMinimized()) konto.fenster.restore(); return konto.fenster.focus(); }
  if (fenster) { if (fenster.isMinimized()) fenster.restore(); fenster.show(); return fenster.focus(); }
  if (!bereit || schluss) return undefined;
  await fensterOeffnen();
  if (inWartung) return status('Der Server arbeitet gerade (Sicherung oder Umzug der Daten) und ist gleich wieder da …');
  return fenster?.loadURL(adresse).catch(() => {});
}

function fensterOeffnen() {
  fenster = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1024, minHeight: 680, title: 'Rapport CRM', icon: symbol, backgroundColor: '#ffffff',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  const inhalt = fenster.webContents;
  const fremd = (url) => {
    if (url.startsWith('data:') || url.startsWith('blob:')) return false;
    try { return !adresse || new URL(url).origin !== adresse; } catch { return true; }
  };
  const aussen = (url) => { if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url); };
  // Fremde Adressen (E-Mail, Telefon, Webseiten) öffnet das Standardprogramm des Computers
  inhalt.setWindowOpenHandler(({ url }) => { if (!fremd(url)) return { action: 'allow' }; aussen(url); return { action: 'deny' }; });
  inhalt.on('will-navigate', (e, url) => { if (fremd(url)) { e.preventDefault(); aussen(url); } });
  // Rechtsklick wie im Browser
  inhalt.on('context-menu', (_e, p) => {
    const punkte = [];
    if (p.isEditable) punkte.push({ label: 'Ausschneiden', role: 'cut', enabled: p.editFlags.canCut });
    if (p.isEditable || p.selectionText) punkte.push({ label: 'Kopieren', role: 'copy', enabled: p.editFlags.canCopy });
    if (p.isEditable) punkte.push({ label: 'Einfügen', role: 'paste', enabled: p.editFlags.canPaste }, { label: 'Alles markieren', role: 'selectAll' });
    if (punkte.length) Menu.buildFromTemplate(punkte).popup({ window: fenster });
  });
  fenster.on('closed', () => {
    fenster = null;
    if (schluss || amBeenden) return;
    // Server: läuft im Hintergrund weiter. Sonst (oder mitten im Start): Programm beenden.
    if (!(istServer() && bereit && netzOffen)) { app.quit(); return; }
    if (!einstellung.hinweis) {
      einstellung.hinweis = true;
      speichern();
      frage({
        type: 'info', title: 'Rapport CRM', message: 'Der Server läuft weiter',
        detail: 'Die anderen PCs können weiterarbeiten.\n\nFenster wieder öffnen: Rapport CRM einfach nochmals starten. Oder das Symbol von Rapport CRM unten rechts bei der Uhr anklicken (eventuell hinter dem Pfeil «^»). Rechtsklick auf das Symbol › «Server beenden» beendet das Programm.',
        buttons: ['Verstanden'],
      });
    }
  });
  return fenster.loadURL(startUrl);
}

async function start() {
  mkdirSync(daten, { recursive: true });
  if (existsSync(protokollDatei) && statSync(protokollDatei).size > 2_000_000) rmSync(protokollDatei);
  try {
    einstellung = JSON.parse(geduldig(() => readFileSync(einstellungDatei, 'utf8')));
  } catch (e) {
    // Nur «gibt es nicht» ist ein erster Start. Sonst stehen dort der Speicherort der Daten und der Schutz vor einer
    // leeren Datenbank: nicht überschreiben, sondern melden.
    if (e.code !== 'ENOENT') {
      protokoll(`Einstellungen: ${e.message}`);
      dialog.showErrorBox('Rapport CRM', e instanceof SyntaxError || e.code === 'EACCES'
        ? `Die Datei mit den Einstellungen ist beschädigt oder gesperrt. Bitte die Datei nicht löschen: Darin steht, wo die Daten liegen. Bitte den Betreuer des Programms beiziehen.\n\n${einstellungDatei}\nProtokoll: ${protokollDatei}`
        : `Die Einstellungen lassen sich gerade nicht lesen. Bitte Rapport CRM nochmals starten.\n\n${einstellungDatei}`);
      app.quit();
      return;
    }
    // Keine Einstellungen, aber Schlüssel zu einer Datenbank: Dieser PC war schon Server. Dann nie still neu anlegen.
    einstellung = existsSync(schluesselDatei) ? { datenbankDa: true } : {};
  }
  einstellung.id ??= randomUUID(); // Kennung dieses PCs als Server: so finden ihn die anderen wieder
  // Meldet sich im Hauptfenster wieder jemand an, endet die Ausnahme «nach dem Einspielen» sofort (siehe adminFehlt)
  session.defaultSession.cookies.on('changed', (_e, cookie, _grund, entfernt) => { if (!entfernt && cookie.name === 'sid' && datenFenster) delete datenFenster.nachEinspielen; });
  menue();
  if (!einstellung.art) {
    const wahl = await einrichten();
    if (!wahl) { app.quit(); return; }
    Object.assign(einstellung, wahl);
    speichern();
    menue();
  }
  // Client: Ohne Schlüssel (Update von 0.5 oder älter) oder nach «Neu verbinden» fragt das Programm einmal nach dem Code
  // vom Server-PC. Adresse und Einstellungen bleiben. Ein vorhandener Schlüssel bleibt, bis die neue Kopplung geklappt hat.
  if (einstellung.art === 'client') {
    verbindung = verbindungLesen();
    if (!verbindung || einstellung.koppeln) {
      const vor = { adresse: einstellung.koppeln?.adresse ?? einstellung.adresse, name: einstellung.name };
      // Die Datei ist da, lässt sich aber nicht lesen (zum Beispiel nach einem zurückgesetzten Windows-Passwort): kein Update
      const unlesbar = !verbindung && existsSync(verbindungDatei);
      const wahl = await einrichten(verbindung ? '' : unlesbar
        ? `Der Schlüssel dieses PCs für den Server «${einstellung.name}» lässt sich nicht mehr lesen (zum Beispiel nach einem neuen Windows-Passwort). Bitte diesen PC einmal neu mit einem Code verbinden und am Server-PC unter «Datei › Verbundene PCs» den alten Eintrag dieses PCs entfernen. Ihre Einstellungen bleiben.`
        : `Neu in dieser Version: Die Verbindung zum Server «${einstellung.name}» ist verschlüsselt. Dieser PC wird dafür einmal mit einem Code verbunden. Ihre Einstellungen bleiben.`, vor);
      delete einstellung.koppeln;
      if (wahl) Object.assign(einstellung, wahl);
      speichern();
      menue();
      verbindung = verbindungLesen();
      if (einstellung.art === 'client' && !verbindung) { app.quit(); return; }
    }
  }
  // Update von 0.5 oder älter am Server-PC: einmal sagen, dass die anderen PCs jetzt einen Code brauchen. Vorher ist nichts verändert.
  if (istServer() && !einstellung.kopplungGezeigt) {
    if (einstellung.adresseGezeigt) {
      const { response } = await frage({
        type: 'info', title: `Rapport CRM ${app.getVersion()}`, message: 'Neu: Die Verbindung zu den anderen PCs wird verschlüsselt',
        detail: 'Ab jetzt arbeiten nur noch PCs mit dem Server, die einmal mit einem Code verbunden wurden.\n\nSo geht es:\n1. Auf jedem anderen PC die neue Version installieren.\n2. Hier am Server-PC als Administration anmelden und «Datei › Verbundene PCs › Neuen PC verbinden» wählen. Das Programm zeigt einen Code.\n3. Den Code am anderen PC eintippen. Pro PC ein neuer Code.\n\nBis ein PC verbunden ist, kann er nicht arbeiten. Darum erst umstellen, wenn jemand von der Administration hier am Server-PC ist.\n\nNach «Beenden» läuft der Server nicht: Bis zur Umstellung kann niemand mit Rapport CRM arbeiten, auch nicht an diesem PC.\n\nDieser Server-PC braucht keinen Code. Daten, Benutzer und Einstellungen bleiben.',
        buttons: ['Jetzt umstellen', 'Beenden (noch nichts ändern)'], defaultId: 0, cancelId: 1,
      });
      if (response !== 0) { app.quit(); return; }
    }
    einstellung.kopplungGezeigt = true;
    speichern();
  }
  startLauf = istServer() ? alsServer() : alsClient();
  await startLauf;
  if (schluss || !adresse) return;
  bereit = true;
  menue(); // jetzt ist «Daten und Sicherung» wählbar
  if (!fenster) return; // Fenster während des Starts geschlossen: das Programm beendet sich
  await fenster.loadURL(adresse).catch(() => {});
  if (istServer() && netzOffen && !einstellung.adresseGezeigt) {
    einstellung.adresseGezeigt = true;
    speichern();
    await adresseZeigen();
  }
}

// Die Web-App warnt vor ungespeicherten Änderungen: hier als Rückfrage. Für alle Fenster (auch solche, die die
// Web-App selbst öffnet): Ohne Rückfrage würde so ein Fenster das Beenden still abbrechen.
app.on('web-contents-created', (_ereignis, inhalt) => {
  inhalt.on('will-prevent-unload', (e) => {
    const f = BrowserWindow.fromWebContents(inhalt);
    const optionen = {
      type: 'question', buttons: ['Bleiben', 'Verlassen'], defaultId: 0, cancelId: 0,
      message: 'Es gibt ungespeicherte Änderungen.', detail: 'Wirklich verlassen? Die Änderungen gehen verloren.',
    };
    const wahl = f ? dialog.showMessageBoxSync(f, optionen) : dialog.showMessageBoxSync(optionen);
    if (wahl === 1) { e.preventDefault(); return; }
    amBeenden = false;
    neuWahl = false;
    neuKoppeln = null;
    unbekanntGezeigt = false;
    if (f && f === fenster) beiBleiben?.();
    // Das Beenden ist abgebrochen. Stand der Server gerade für eine Arbeit still, läuft er jetzt wieder an.
    if (istServer() && bereit && !schluss && !wartungLauf && !diensteLaufen()) wiederStarten(true).catch(() => {});
  });
});

app.setAppUserModelId('ch.rapport-crm.desktop');
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    // Das Programm beendet sich und macht noch eine Arbeit fertig: sagen, warum kein Fenster kommt
    if (schluss && wartungLauf) {
      dialog.showMessageBox({ type: 'info', title: 'Rapport CRM', message: 'Rapport CRM beendet sich gerade', detail: 'Eine Arbeit (zum Beispiel die Sicherung) wird noch fertig gemacht. Bitte in einem Moment nochmals starten.', buttons: ['Verstanden'] }).catch(() => {});
      return;
    }
    fensterZeigen();
  });
  app.on('window-all-closed', () => { /* das Beenden steuern die Fenster selbst (Server läuft weiter) */ });
  // Aufräumen erst in will-quit: Bricht jemand das Schliessen ab («Bleiben» bei ungespeicherten Änderungen),
  // laufen Datenbank und Server weiter.
  let fertig = false;
  let raeumtAuf = false;
  app.on('before-quit', () => { amBeenden = true; });
  app.on('will-quit', (e) => {
    if (fertig) return;
    e.preventDefault();
    if (raeumtAuf) return;
    raeumtAuf = true;
    // exit statt quit: Ein zweites quit mitten im ersten verpufft (wenn das Aufräumen sofort fertig ist, wie beim Client)
    aufraeumen().finally(() => {
      fertig = true;
      try {
        if (neuWahl) { delete einstellung.art; speichern(); }
        else if (neuKoppeln) { einstellung.koppeln = { adresse: neuKoppeln }; speichern(); }
        if (neuWahl || neuStart || neuKoppeln) app.relaunch();
      } catch (x) {
        protokoll(x.message);
      } finally {
        app.exit(0); // in jedem Fall: sonst bliebe das Programm unsichtbar liegen und sperrte jeden neuen Start
      }
    });
  });
  app.whenReady().then(start).catch(fehlerEnde);
}
