// Rapport CRM als Desktop-Programm (Demo): eigenes Fenster, eine Datenbank für alle PCs im Büro.
// Beim ersten Start wählt man: «Dieser PC ist der Server» oder «Mit Server verbinden».
//   Server: eingebaute Datenbank + Programm-Server, erreichbar im Büronetz. Läuft weiter, wenn das Fenster zu ist.
//   Client: keine eigene Datenbank. Das Fenster arbeitet mit dem Server-PC.
import { BrowserWindow, Menu, Tray, app, clipboard, dialog, ipcMain, nativeImage, safeStorage, shell } from 'electron';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { hostname, networkInterfaces } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { SUCH_PORT, antworter, suchen } from './netz.js';

const hier = dirname(fileURLToPath(import.meta.url));
const daten = app.getPath('userData'); // Windows: %APPDATA%\Rapport CRM
const dbOrdner = join(daten, 'datenbank');
const protokollDatei = join(daten, 'protokoll.log');
const einstellungDatei = join(daten, 'einstellung.json');
const symbol = join(hier, 'icon.png');
const PORT = 47311; // fester Port: Adresse für die anderen PCs, und Einstellungen im Fenster bleiben erhalten
const FIREWALL_REGEL = 'Rapport CRM Server';

let einstellung = {}; // { id, art: 'server' | 'client', adresse, serverId, name, hinweis }
let fenster = null;
let einrichtung = null; // { fenster, fertig } solange das Einrichtungsfenster offen ist
let tray = null;
let api = null;
let suchStopp = null; // Server: stoppt die Antwort auf die Netzsuche
let weiterleiter = null; // Client: leitet das Fenster an den Server-PC weiter
let startLauf = null; // der laufende Start: beim Beenden wird er abgewartet, nie mittendrin verlassen
let neuWahl = false; // «Verbindung ändern»: nach dem Beenden neu wählen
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
const speichern = () => writeFileSync(einstellungDatei, JSON.stringify(einstellung, null, 2));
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
const pgCtl = (args, env) => lauf(pgProgramm('pg_ctl'), [...args, '-D', dbOrdner], env, true);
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

// ---------- Server: Datenbank, Programm-Server, Freigabe im Netz ----------

async function datenbankStarten(g) {
  // Einrichten in einem Zwischenordner, erst nach Erfolg umbenennen: Ein Abbruch mittendrin (Absturz, Strom weg)
  // hinterlässt so nie eine halbe Datenbank, die als fertig gilt.
  const neu = `${dbOrdner}.neu`;
  const pw = join(daten, 'pw.tmp');
  const weg = { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }; // Windows gibt Dateien manchmal spät frei (Virenscanner)
  rmSync(neu, weg);
  rmSync(pw, { force: true });
  if (!existsSync(join(dbOrdner, 'PG_VERSION'))) {
    status('Datenbank wird eingerichtet (nur beim ersten Start) …');
    rmSync(dbOrdner, weg);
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
      try { renameSync(neu, dbOrdner); break; } catch (e) {
        if (i >= 40 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
        await new Promise((r) => setTimeout(r, 250));
      }
    }
  }
  // Läuft sie noch von einem Absturz her? Dann sauber stoppen.
  if (await pgCtl(['status']).then(() => true, () => false)) await pgCtl(['stop', '-m', 'fast', '-w']);
  const port = await freierPort();
  // Die Datenbank selbst hört nur auf diesen PC. Ins Büronetz geht nur der Programm-Server.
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
  api = spawn(process.execPath, [join(hier, 'api-start.mjs')], {
    env: {
      ...process.env, ELECTRON_RUN_AS_NODE: '1', NODE_ENV: 'development', // development: Cookie ohne «Secure», solange die Verbindung nicht verschlüsselt ist
      // 0.0.0.0 = auch für die anderen PCs im Büronetz erreichbar. Ohne Firewall-Freigabe nur dieser PC.
      DATABASE_URL: dbUrl, DATA_KEY: g.dataKey, HOST: netzOffen ? '0.0.0.0' : '127.0.0.1', PORT: String(PORT), WEB_DIST: join(hier, 'web'),
    },
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], // ipc: der Server merkt, wenn dieses Programm weg ist
  });
  let ausgabe = '';
  for (const kanal of [api.stdout, api.stderr]) kanal.on('data', (d) => { ausgabe = (ausgabe + d).slice(-600); protokoll(d); });
  const beendet = () => new Error(`Der Server des Programms wurde beendet.\n${ausgabe.trim()}`);
  // Im Betrieb: melden und beenden. Beim Start meldet es die Schleife unten (eine Meldung, kein Warten).
  api.on('exit', () => { if (!schluss && bereit) fehlerEnde(beendet()); });
  const url = `http://127.0.0.1:${PORT}`;
  for (let i = 0; i < 150; i++) {
    weiter();
    if (api.exitCode !== null || api.signalCode) throw beendet();
    if (await erreichbar(url)) return url;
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

async function alsServer() {
  await fensterOeffnen();
  // Der Port ist fest: Die anderen PCs und die Firewall-Freigabe kennen genau diesen. Darum zuerst prüfen.
  if (await belegt(PORT)) throw new Error(`Der Port ${PORT} ist auf diesem PC schon belegt. Läuft Rapport CRM schon, zum Beispiel unter einem anderen Windows-Benutzer?`);
  netzOffen = await firewallFreigeben();
  weiter();
  geheim = geheimnisse();
  status('Datenbank startet …');
  const db = await datenbankStarten(geheim);
  weiter();
  status('Tabellen werden geprüft …');
  await knoten('db/migrate.mjs', { DATABASE_URL_OWNER: db.owner });
  weiter();
  await knoten('db/seed.mjs', { DATABASE_URL_OWNER: db.owner, SEED_PASSWORD: geheim.seedPasswort, SEED_NUR_LEER: 'ja', DEMO_KLEIN: 'ja' });
  weiter();
  status('Programm startet …');
  adresse = await serverStarten(geheim, db.app);
  weiter();
  if (!netzOffen) return; // ohne Freigabe wie ein Einzelplatz: kein Symbol, keine Antwort auf die Netzsuche
  suchStopp = antworter(() => ({ id: einstellung.id, name: hostname(), port: PORT, version: app.getVersion() }), protokoll);
  trayZeigen();
}

// ---------- Client: Verbindung zum Server-PC ----------

/** Hat der Server eine neue Adresse bekommen (DHCP)? Im Netz nach seiner Kennung suchen.
 *  Die Kennung ist kein Echtheitsnachweis (den bringt erst die verschlüsselte Verbindung). Darum vorsichtig:
 *  nur suchen, wenn die bisherige Adresse wirklich nicht antwortet, nie von selbst umstellen (Rückfrage),
 *  und nichts übernehmen, wenn sich mehrere Geräte mit derselben Kennung melden. */
let sucheLaeuft = false;
let abgelehnt = false; // «Nicht verbinden» gewählt: in dieser Sitzung nicht mehr von selbst fragen
let mehrdeutig = false; // zwei Adressen melden sich mit der Kennung des Servers
async function serverWiederfinden() {
  if (sucheLaeuft || abgelehnt || schluss || !einstellung.serverId) return false;
  sucheLaeuft = true;
  try {
    if (await erreichbar(einstellung.adresse)) return false;
    const neu = (await suchen()).find((s) => s.id === einstellung.serverId);
    mehrdeutig = !!neu?.mehrdeutig;
    if (mehrdeutig) protokoll(`Netzsuche: Zwei Adressen melden sich mit der Kennung des Servers (eine davon ${neu.adresse}). Nichts übernommen.`);
    if (!neu || mehrdeutig || neu.adresse === einstellung.adresse || !await erreichbar(neu.adresse)) return false;
    const { response } = await frage({
      type: 'question', title: 'Server unter neuer Adresse', message: `Der Server «${einstellung.name}» antwortet nicht mehr unter der bisherigen Adresse.`,
      detail: `Im Büronetz meldet sich ein Server mit derselben Kennung unter ${new URL(neu.adresse).host} (bisher ${new URL(einstellung.adresse).host}).\n\nDas kommt vor, wenn der Server-PC vom Router eine neue Adresse bekommen hat. Bitte am Server-PC nachsehen, ob die Adresse stimmt: «Hilfe › Adresse für andere PCs». Ist der Server-PC nur ausgeschaltet, «Nicht verbinden» wählen.\n\nNach «Nicht verbinden» fragt das Programm erst nach einem Neustart wieder.`,
      buttons: ['Mit neuer Adresse verbinden', 'Nicht verbinden'], defaultId: 1, cancelId: 1,
    });
    if (response !== 0) { abgelehnt = true; return false; }
    einstellung.adresse = neu.adresse;
    ziel = new URL(neu.adresse);
    speichern();
    return true;
  } finally {
    setTimeout(() => { sucheLaeuft = false; }, 5000);
  }
}

/** Leitet alle Verbindungen des Fensters unverändert an den Server-PC weiter. Das Fenster bleibt so auf einer Adresse
 *  dieses PCs: nötig für die Zwischenablage, und Anmeldung und Einstellungen im Fenster bleiben, wenn der Server eine
 *  neue Adresse bekommt. Nur wenn der Server gar nicht erreichbar ist, antwortet die Weiterleitung selbst (502).
 *  Bekannte Grenze: Lehnt der Server eine zu grosse Anfrage ab, bevor sie ganz gesendet ist, sieht das Fenster
 *  manchmal nur einen Verbindungsfehler. Die Web-App prüft Grössen darum schon vor dem Senden. */
function weiterleiten() {
  return createServer((vomFenster) => {
    let verbunden = false;
    const zumServer = createConnection({ host: ziel.hostname, port: Number(ziel.port) || 80 });
    const trennen = () => { vomFenster.destroy(); zumServer.destroy(); };
    const nichtDa = () => {
      zumServer.destroy();
      serverWiederfinden().catch(() => {});
      // Die Anfrage des Fensters abwarten und sagen, was los ist (Seite oder Fehlermeldung für die Web-App)
      const fertig = setTimeout(trennen, 5000);
      vomFenster.once('data', (kopf) => {
        clearTimeout(fertig);
        const seite = /\r\naccept:[^\r\n]*text\/html/i.test(kopf.toString('latin1'));
        const inhalt = seite
          ? '<!doctype html><meta charset="utf-8"><title>Rapport CRM</title><body style="font-family:Segoe UI,system-ui,sans-serif;padding:40px;color:#1f2937"><h2 style="color:#176b6b">Der Server ist nicht erreichbar</h2><p>Läuft Rapport CRM auf dem Server-PC? Ist dieser PC im Büronetz?</p><p><a href="/">Erneut versuchen</a></p></body>'
          : JSON.stringify({ status: 502, title: 'Der Server ist nicht erreichbar' });
        vomFenster.end(`HTTP/1.1 502 Bad Gateway\r\ncontent-type: ${seite ? 'text/html; charset=utf-8' : 'application/problem+json'}\r\ncontent-length: ${Buffer.byteLength(inhalt)}\r\ncache-control: no-store\r\nconnection: close\r\n\r\n${inhalt}`);
      });
    };
    const zuLang = setTimeout(() => { if (!verbunden) nichtDa(); }, 5000);
    zumServer.once('connect', () => {
      verbunden = true;
      clearTimeout(zuLang);
      zumServer.setKeepAlive(true, 10000); // merkt, wenn der Server-PC ohne Abschied verschwindet (Standby, Kabel weg)
      vomFenster.pipe(zumServer);
      zumServer.pipe(vomFenster);
    });
    zumServer.on('error', () => { clearTimeout(zuLang); if (verbunden) trennen(); else nichtDa(); });
    vomFenster.on('error', trennen);
    // Geht eine Seite zu, die andere auch: so bleibt keine Anfrage im Fenster hängen
    zumServer.on('close', () => { if (verbunden) vomFenster.destroy(); });
    vomFenster.on('close', () => { clearTimeout(zuLang); zumServer.destroy(); });
  });
}

async function alsClient() {
  await fensterOeffnen();
  status(`Verbindung zum Server «${einstellung.name}» …`);
  for (;;) {
    if (await erreichbar(einstellung.adresse)) break;
    weiter();
    if (await serverWiederfinden()) continue;
    weiter();
    const { response } = await frage({
      type: 'warning', title: 'Rapport CRM', message: `Der Server «${einstellung.name}» ist nicht erreichbar.`,
      detail: mehrdeutig
        ? 'Im Büronetz melden sich zwei Adressen mit der Kennung des Servers. Bitte «Verbindung ändern» wählen und die Adresse vom Server-PC eintippen (dort: «Hilfe › Adresse für andere PCs»).'
        : 'Läuft Rapport CRM auf dem Server-PC? Ist dieser PC im Büronetz?',
      buttons: ['Erneut versuchen', 'Verbindung ändern', 'Beenden'], defaultId: 0, cancelId: 2,
    });
    if (response === 1) return neuEinrichten();
    if (response === 2) return app.quit();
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

function einrichten(meldung = '') {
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
    f.loadFile(join(hier, 'einrichtung.html'), { query: meldung ? { meldung } : {} })
      .then(() => { if (einrichtung) einrichtung.url = f.webContents.getURL(); }, () => f.destroy());
  });
}

/** Nur das Einrichtungsfenster darf diese Aufrufe machen */
const vonEinrichtung = (e) => {
  const inhalt = einrichtung?.fenster.webContents;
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
  const ziel = adresseAus(eingabe);
  if (!ziel) return 'Diese Adresse ist nicht gültig.';
  if (!await erreichbar(ziel)) return 'Unter dieser Adresse antwortet kein Rapport CRM. Läuft das Programm auf dem Server-PC?';
  const host = new URL(ziel).hostname;
  const [server] = /^[\d.]+$/.test(host) ? await suchen(700, host) : [];
  einrichtung?.fertig({ art: 'client', adresse: ziel, serverId: server?.id ?? null, name: server?.name ?? host });
  return '';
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
  await startLauf?.catch(() => {}); // einen laufenden Start abwarten (Datenbank einrichten, Testdaten): nie mittendrin verlassen
  suchStopp?.();
  weiterleiter?.close();
  tray?.destroy();
  api?.kill();
  if (pgLaeuft) await pgCtl(['stop', '-m', 'fast', '-w']).catch((e) => protokoll(e.message));
}

function fehlerEnde(e) {
  if (schluss || amBeenden || e instanceof Abbruch) return;
  protokoll(e.stack ?? e.message);
  // Server lässt sich nicht starten: Weg zurück zur Auswahl anbieten, sonst käme bei jedem Start derselbe Fehler
  if (istServer() && !bereit) {
    frage({
      type: 'error', title: 'Rapport CRM', message: 'Rapport CRM konnte nicht als Server starten',
      detail: `${e.message}\n\nProtokoll: ${protokollDatei}`, buttons: ['Verbindung ändern', 'Beenden'], defaultId: 1, cancelId: 1,
    }).then(({ response }) => (response === 0 ? neuEinrichten() : app.quit()), () => app.quit());
    return;
  }
  dialog.showErrorBox('Rapport CRM konnte nicht starten', `${e.message}\n\nProtokoll: ${protokollDatei}`);
  app.quit();
}

const startSeite = `<!doctype html><meta charset="utf-8"><title>Rapport CRM</title>
<body style="margin:0;height:100vh;display:grid;place-items:center;font-family:Segoe UI,system-ui,sans-serif;background:#fff;color:#1f2937">
<div style="text-align:center"><div style="font-size:26px;font-weight:600;color:#176b6b">Rapport CRM</div>
<p id="s" style="margin-top:12px;color:#4b5563">Startet …</p></div></body>`;

function status(text) {
  fenster?.webContents.executeJavaScript(`document.getElementById('s') && (document.getElementById('s').textContent = ${JSON.stringify(text)})`).catch(() => {});
}

async function anmeldungZeigen() {
  if (!fenster) return;
  if (!geheim) {
    await frage({
      type: 'info', title: 'Demo-Anmeldung', message: 'Demo mit erfundenen Testdaten',
      detail: `E-Mail: adm@example.com (Administration)\nAndere Rollen: sme@example.com (Backoffice), vha@example.com (Berater Zürich), lbr@example.com (Berater Bern)\n\nDas Passwort zeigt der Server-PC «${einstellung.name}» im Menü «Hilfe › Demo-Anmeldung zeigen».`,
      buttons: ['Schliessen'],
    });
    return;
  }
  const { response } = await frage({
    type: 'info', title: 'Demo-Anmeldung', message: 'Demo mit erfundenen Testdaten',
    detail: `E-Mail: adm@example.com (Administration)\nAndere Rollen: sme@example.com (Backoffice), vha@example.com (Berater Zürich), lbr@example.com (Berater Bern)\n\nPasswort: ${geheim.seedPasswort}\nDas Passwort gilt auch auf den anderen PCs.`,
    buttons: ['Passwort kopieren', 'Schliessen'], defaultId: 0, cancelId: 1,
  });
  if (response === 0) clipboard.writeText(geheim.seedPasswort);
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
    detail: `Auf den anderen PCs: Rapport CRM starten und «Mit Server verbinden» wählen. Dieser PC erscheint dort in der Liste.\n\nFalls nicht, dort diese Adresse eingeben:\n${a.length ? a.join('\n') : '(dieser PC ist in keinem Netz)'}\n\nDieser PC muss eingeschaltet sein und Rapport CRM muss laufen, damit die anderen arbeiten können.`,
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
      { label: 'Demo-Anmeldung zeigen', click: anmeldungZeigen },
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
  if (fenster) { if (fenster.isMinimized()) fenster.restore(); fenster.show(); return fenster.focus(); }
  if (!bereit || schluss) return undefined;
  await fensterOeffnen();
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
  // Die Web-App warnt vor ungespeicherten Änderungen: hier als Rückfrage
  inhalt.on('will-prevent-unload', (e) => {
    const wahl = dialog.showMessageBoxSync(fenster, {
      type: 'question', buttons: ['Bleiben', 'Verlassen'], defaultId: 0, cancelId: 0,
      message: 'Es gibt ungespeicherte Änderungen.', detail: 'Wirklich verlassen? Die Änderungen gehen verloren.',
    });
    if (wahl === 1) e.preventDefault(); else { amBeenden = false; neuWahl = false; }
  });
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
  return fenster.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(startSeite)}`);
}

async function start() {
  mkdirSync(daten, { recursive: true });
  if (existsSync(protokollDatei) && statSync(protokollDatei).size > 2_000_000) rmSync(protokollDatei);
  try { einstellung = JSON.parse(readFileSync(einstellungDatei, 'utf8')); } catch { einstellung = {}; }
  einstellung.id ??= randomUUID(); // Kennung dieses PCs als Server: so finden ihn die anderen wieder
  menue();
  if (!einstellung.art) {
    const wahl = await einrichten();
    if (!wahl) { app.quit(); return; }
    Object.assign(einstellung, wahl);
    speichern();
    menue();
  }
  startLauf = istServer() ? alsServer() : alsClient();
  await startLauf;
  if (schluss || !adresse) return;
  bereit = true;
  if (!fenster) return; // Fenster während des Starts geschlossen: das Programm beendet sich
  await fenster.loadURL(adresse).catch(() => {});
  if (istServer() && netzOffen && !einstellung.adresseGezeigt) {
    einstellung.adresseGezeigt = true;
    speichern();
    await adresseZeigen();
  }
  // Nicht angemeldet: Demo-Zugang zeigen
  const angemeldet = await fenster?.webContents.executeJavaScript("fetch('/api/me').then((r) => r.ok, () => false)").catch(() => true);
  if (angemeldet === false) await anmeldungZeigen();
}

app.setAppUserModelId('ch.rapport-crm.desktop');
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { fensterZeigen(); });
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
        if (neuWahl) { delete einstellung.art; speichern(); app.relaunch(); }
      } catch (x) {
        protokoll(x.message);
      } finally {
        app.exit(0); // in jedem Fall: sonst bliebe das Programm unsichtbar liegen und sperrte jeden neuen Start
      }
    });
  });
  app.whenReady().then(start).catch(fehlerEnde);
}
