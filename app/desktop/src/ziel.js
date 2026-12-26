// Prüfungen für den Speicherort der Daten und für den Ordner der Sicherungen.
// Die laufende Datenbank braucht eine fest eingebaute Festplatte (NTFS): kein Netzlaufwerk, kein USB, keine Cloud.
// Die Sicherungsdatei darf überall liegen (USB, NAS): Sie ist eine einzige verschlüsselte Datei.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const win = process.platform === 'win32';

/** Liegt kind in eltern (oder ist es derselbe Ordner)? Unter Windows ist Gross/klein egal. */
export function istInnerhalb(kind, eltern, pm = path) {
  const rel = pm.relative(eltern, kind);
  // Ein Unterordner darf «..name» heissen: darum nicht einfach startsWith('..')
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${pm.sep}`) && !pm.isAbsolute(rel));
}

const CLOUD_NAME = /^(onedrive( - .+)?|dropbox( \(.+\))?|google ?drive|my drive|meine ablage|icloud ?drive|nextcloud|owncloud|pcloud ?drive|synology ?drive|tresorit|megasync)$/i;

/** Ordner, die ein Cloud-Programm abgleicht (aus der Umgebung und aus der Dropbox-Datei) */
export function cloudWurzeln(env = process.env, lese = (p) => fs.readFileSync(p, 'utf8'), pm = path) {
  const liste = [];
  for (const name of ['OneDrive', 'OneDriveConsumer', 'OneDriveCommercial']) if (env[name]) liste.push(env[name]);
  for (const basis of [env.APPDATA, env.LOCALAPPDATA]) {
    if (!basis) continue;
    try {
      for (const konto of Object.values(JSON.parse(lese(pm.join(basis, 'Dropbox', 'info.json'))))) if (typeof konto?.path === 'string') liste.push(konto.path);
    } catch { /* kein Dropbox */ }
  }
  if (env.USERPROFILE) liste.push(pm.join(env.USERPROFILE, 'iCloudDrive'));
  return liste;
}

/**
 * Erste Prüfung nur am Pfad. art: 'daten' (laufende Datenbank) oder 'sicherung' (Ordner für die Sicherungsdatei).
 * verboten: [{ pfad, text }] Ordner, in denen das Ziel nicht liegen darf. quelle: heutiger Datenbank-Ordner.
 * Ergebnis: { ok: true, pfad } oder { ok: false, grund }
 */
export function pfadPruefen(eingabe, { art = 'daten', verboten = [], quelle = null, cloud = [], maxLaenge = 150, pm = path, windows = win } = {}) {
  const nein = (grund) => ({ ok: false, grund });
  const text = String(eingabe ?? '').trim();
  if (!text) return nein('Kein Ordner gewählt.');
  let unc = false;
  if (windows) {
    if (/^[\\/]{2}[?.][\\/]/.test(text)) return nein('Dieser Pfad ist nicht erlaubt.');
    unc = /^[\\/]{2}[^\\/]/.test(text);
    if (unc && art === 'daten') return nein('Die Datenbank darf nicht auf einem Netzlaufwerk liegen. Bitte eine Festplatte in diesem PC wählen.');
    if (!unc && !/^[A-Za-z]:[\\/]/.test(text)) return nein('Bitte einen Ordner auf einem Laufwerk wählen (zum Beispiel D:\\Daten).');
  } else if (!pm.isAbsolute(text)) {
    return nein('Bitte einen Ordner mit vollem Pfad wählen.');
  }
  const pfad = pm.resolve(text);
  if (art === 'daten') {
    if (pm.parse(pfad).root === pfad) return nein('Bitte einen Ordner wählen, nicht das Laufwerk selbst.');
    if (pfad.length > maxLaenge) return nein(`Der Pfad ist zu lang (höchstens ${maxLaenge} Zeichen).`);
    for (const c of cloud) if (istInnerhalb(pfad, c, pm)) return nein('Dieser Ordner wird mit einer Cloud abgeglichen (OneDrive, Dropbox …). Dort geht die Datenbank kaputt. Bitte einen anderen Ordner wählen.');
    const teil = pfad.split(pm.sep).find((s) => CLOUD_NAME.test(s));
    if (teil) return nein(`Der Ordner «${teil}» sieht nach einem Cloud-Ordner aus. Dort geht die Datenbank kaputt. Bitte einen anderen Ordner wählen.`);
  }
  for (const v of verboten) if (v.pfad && istInnerhalb(pfad, v.pfad, pm)) return nein(v.text);
  if (quelle && (istInnerhalb(pfad, quelle, pm) || (art === 'daten' && istInnerhalb(quelle, pfad, pm)))) {
    return nein(art === 'daten'
      ? 'Der neue Ordner darf nicht im heutigen Ordner der Daten liegen (und umgekehrt).'
      : 'Die Sicherung darf nicht im Ordner der Datenbank liegen. Bitte einen anderen Ordner wählen, am besten auf einem anderen Datenträger (USB, externe Festplatte, NAS).');
  }
  return { ok: true, pfad, unc };
}

/** Nächster Ordner nach oben, den es schon gibt (für den freien Platz und den echten Pfad) */
export function vorhandenerOrdner(pfad, pm = path) {
  for (let p = pfad; ;) {
    try { if (fs.statSync(p).isDirectory()) return p; } catch { /* weiter oben suchen */ }
    const oben = pm.dirname(p);
    if (oben === p) return null;
    p = oben;
  }
}

/** Freier Platz in Bytes für den Benutzer. null = nicht feststellbar (dann wird nicht geprüft) */
export function freierPlatz(ordner) {
  try { const s = fs.statfsSync(ordner, { bigint: true }); return Number(s.bavail * s.bsize); } catch { return null; }
}

/** Kann das Programm hier schreiben? Legt eine kleine Datei an und löscht sie wieder. */
export function schreibbar(ordner) {
  const probe = path.join(ordner, `rapport-probe-${process.pid}-${Date.now()}.tmp`);
  try {
    const fd = fs.openSync(probe, 'wx');
    try { fs.writeSync(fd, 'x'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.rmSync(probe, { force: true, maxRetries: 5, retryDelay: 100 });
    return true;
  } catch {
    try { fs.rmSync(probe, { force: true }); } catch { /* egal */ }
    return false;
  }
}

// Windows PowerShell 5.1 (auf jedem Windows 10/11 vorhanden). Der Pfad kommt über die Umgebung, nie im Skripttext.
// Ausgabe: JSON als Base64 (so stören weder Umlaute noch die Codepage der Konsole).
const LAUFWERK_SKRIPT = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$r = [ordered]@{ ok = $false; root = $null; unc = $false; DriveType = $null; DriveFormat = $null; IsReady = $false; BusType = $null; sid = $null; fehler = $null }
try {
  $p = $env:RAPPORT_PFAD
  if ([string]::IsNullOrEmpty($p)) { throw 'kein Pfad' }
  $root = [System.IO.Path]::GetPathRoot($p)
  $r.root = $root
  try { $r.sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value } catch { }
  if ($root.StartsWith('\\\\')) {
    $r.unc = $true
    $r.DriveType = 'Network'
  } else {
    $d = New-Object -TypeName System.IO.DriveInfo -ArgumentList $root
    $r.DriveType = $d.DriveType.ToString()
    $r.IsReady = $d.IsReady
    if ($d.IsReady) { $r.DriveFormat = $d.DriveFormat }
    try {
      $disk = Get-Partition -DriveLetter $root.Substring(0, 1) -ErrorAction Stop | Get-Disk -ErrorAction Stop
      $r.BusType = [string]$disk.BusType
    } catch { }
  }
  $r.ok = $true
} catch {
  $r.fehler = $_.Exception.Message
}
$json = $r | ConvertTo-Json -Compress
[Console]::Out.Write([Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($json)))
`;

const system32 = () => path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');

/** Windows: Laufwerk eines Pfades abfragen (Art, Dateisystem, Anschluss) und die Kennung des Benutzers */
export function laufwerkFragen(pfad, timeoutMs = 30000) {
  return new Promise((ok) => {
    const p = spawn(path.join(system32(), 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(LAUFWERK_SKRIPT, 'utf16le').toString('base64')],
      { env: { ...process.env, RAPPORT_PFAD: pfad }, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let aus = '';
    const zuLang = setTimeout(() => p.kill(), timeoutMs);
    p.stdout.on('data', (d) => { aus += d; });
    p.on('error', (e) => { clearTimeout(zuLang); ok({ ok: false, fehler: e.message }); });
    p.on('exit', (code) => {
      clearTimeout(zuLang);
      try { ok(JSON.parse(Buffer.from(aus.trim(), 'base64').toString('utf8'))); } catch { ok({ ok: false, fehler: `PowerShell Code ${code}` }); }
    });
  });
}

/** Urteil für die laufende Datenbank aus der Antwort von laufwerkFragen: '' = in Ordnung, sonst der Grund */
export function laufwerkUrteil(l) {
  if (!l?.ok) return 'Das Laufwerk konnte nicht geprüft werden.';
  if (l.unc || l.DriveType === 'Network') return 'Die Datenbank darf nicht auf einem Netzlaufwerk liegen. Bitte eine Festplatte in diesem PC wählen.';
  if (l.DriveType !== 'Fixed') return 'Die Datenbank braucht eine fest eingebaute Festplatte (kein USB-Stick, keine CD, kein RAM-Laufwerk).';
  if (!l.IsReady) return 'Das Laufwerk ist nicht bereit (gesperrt oder nicht angeschlossen).';
  if (String(l.DriveFormat).toUpperCase() !== 'NTFS') return `Das Laufwerk ist mit ${l.DriveFormat} formatiert. Die Datenbank braucht NTFS.`;
  if (['USB', 'SD', 'MMC', '1394'].includes(String(l.BusType ?? '').toUpperCase())) return 'Das ist eine externe Festplatte (USB). Die Datenbank braucht eine fest eingebaute Festplatte.';
  return '';
}

const icacls = (args) => new Promise((ok, fehler) => {
  const p = spawn(path.join(system32(), 'icacls.exe'), args, { windowsHide: true, stdio: 'ignore' });
  p.on('error', fehler);
  p.on('exit', (code) => (code === 0 ? ok() : fehler(new Error(`icacls ${args[1]}: Code ${code}`))));
});
const istSid = (sid) => /^S-1-[\d-]+$/.test(sid ?? '');

/** Windows: Kennung (SID) des angemeldeten Benutzers, oder null */
export function benutzerSid() {
  return new Promise((ok) => {
    const p = spawn(path.join(system32(), 'whoami.exe'), ['/user', '/fo', 'csv', '/nh'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let aus = '';
    p.stdout.on('data', (d) => { aus += d; });
    p.on('error', () => ok(null));
    p.on('exit', () => ok(aus.match(/S-1-[\d-]+/)?.[0] ?? null));
  });
}

/** Windows: dem eigenen Benutzer ausdrücklich vollen Zugriff auf den Ordner und alles darin geben.
 *  Nötig für Ordner, die dieses Programm selbst angelegt hat (Einspielen): PostgreSQL läuft immer mit eingeschränkten
 *  Rechten. Lief das Programm als Administrator, gehören die Dateien sonst der Gruppe der Administratoren, und
 *  PostgreSQL darf sie nicht öffnen. */
export async function zugriffGeben(ordner, sid) {
  if (!istSid(sid)) throw new Error('Benutzer-Kennung fehlt');
  await icacls([ordner, '/grant:r', `*${sid}:(OI)(CI)F`, '/Q']);
}

/** Windows: Ordner nur für den eigenen Benutzer, das System und Administratoren. Ausserhalb des Benutzerordners
 *  (zum Beispiel D:\) könnten sonst alle Windows-Konten dieses PCs die Datenbank-Dateien lesen.
 *  Zuerst Rechte geben, dann die geerbten entfernen: so steht der Ordner nie ohne Zugriff da. */
export async function nurFuerMich(ordner, sid) {
  if (!istSid(sid)) throw new Error('Benutzer-Kennung fehlt');
  await icacls([ordner, '/grant:r', `*${sid}:(OI)(CI)F`, '*S-1-5-18:(OI)(CI)F', '*S-1-5-32-544:(OI)(CI)F', '/Q']);
  await icacls([ordner, '/inheritance:r', '/Q']);
}
