// Schnelle Tests ohne Programmstart: Prüfung des Datenbank-Ordners, Kopie, Pfad- und Laufwerk-Regeln.
// Aufruf: node --test test/        (läuft auf Linux und Windows)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { baum, crc32c, kaltBereit, kontrolle, kopieren, summe } from '../src/kalt.js';
import { cloudWurzeln, istInnerhalb, laufwerkUrteil, pfadPruefen, schreibbar, vorhandenerOrdner } from '../src/ziel.js';

const w = path.win32;
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rapport-bausteine-'));

/** Ein Ordner, der für die Prüfung wie eine gestoppte Datenbank aussieht (Zustand: 1 = sauber gestoppt) */
function scheinDatenbank(ordner, zustand = 1) {
  fs.mkdirSync(path.join(ordner, 'global'), { recursive: true });
  fs.mkdirSync(path.join(ordner, 'pg_notify')); // leerer Ordner: muss in jeder Kopie mitkommen
  fs.mkdirSync(path.join(ordner, 'base', '1'), { recursive: true });
  fs.writeFileSync(path.join(ordner, 'PG_VERSION'), '16\n');
  fs.writeFileSync(path.join(ordner, 'base', '1', 'leer'), '');
  fs.writeFileSync(path.join(ordner, 'base', '1', 'gross'), Buffer.alloc(3 * 1024 * 1024 + 17, 7));
  fs.writeFileSync(path.join(ordner, 'postmaster.opts'), 'gehört nicht zu den Daten');
  const k = Buffer.alloc(8192);
  k.writeBigUInt64LE(7723375833704789056n, 0);
  k.writeUInt32LE(1300, 8);
  k.writeUInt32LE(202307071, 12);
  k.writeUInt32LE(zustand, 16);
  k.writeUInt32LE(crc32c(k.subarray(0, 288)), 288);
  fs.writeFileSync(path.join(ordner, 'global', 'pg_control'), k);
}

test('CRC-32C wie bei PostgreSQL (bekannter Prüfwert)', () => {
  assert.equal(crc32c(Buffer.from('123456789')), 0xe3069283);
});

test('Zustand der Datenbank: nur «sauber gestoppt» gilt', () => {
  const a = tmp();
  try {
    assert.match(kaltBereit(a), /PG_VERSION fehlt/);
    scheinDatenbank(a);
    assert.equal(kaltBereit(a), '');
    assert.deepEqual(kontrolle(a), { systemId: '7723375833704789056', kontrollVersion: 1300, katalogVersion: 202307071, zustand: 'sauber gestoppt', sauberGestoppt: true });
    fs.writeFileSync(path.join(a, 'postmaster.pid'), '1');
    assert.match(kaltBereit(a), /läuft noch/);
    fs.rmSync(path.join(a, 'postmaster.pid'));
    for (const zustand of [0, 2, 3, 4, 5, 6]) {
      fs.rmSync(a, { recursive: true });
      fs.mkdirSync(a);
      scheinDatenbank(a, zustand);
      assert.match(kaltBereit(a), /nicht sauber gestoppt/, `Zustand ${zustand}`);
    }
    // ein verändertes Byte: Die Prüfsumme merkt es
    const datei = path.join(a, 'global', 'pg_control');
    const k = fs.readFileSync(datei);
    k.writeUInt32LE(1, 16);
    fs.writeFileSync(datei, k);
    assert.match(kaltBereit(a), /Prüfsumme/);
    fs.writeFileSync(datei, k.subarray(0, 100));
    assert.match(kaltBereit(a), /Grösse/);
  } finally { fs.rmSync(a, { recursive: true, force: true }); }
});

test('Kopie: alles da (auch leere Ordner), geprüft, ohne die Dateien des laufenden Programms', async () => {
  const a = tmp();
  try {
    const quelle = path.join(a, 'quelle');
    const ziel = path.join(a, 'ziel');
    fs.mkdirSync(quelle);
    scheinDatenbank(quelle);
    const liste = baum(quelle);
    assert.deepEqual(liste.map((e) => e.pfad), ['PG_VERSION', 'base', 'base/1', 'base/1/gross', 'base/1/leer', 'global', 'global/pg_control', 'pg_notify']);
    const anteile = [];
    const r = await kopieren(quelle, ziel, (x) => anteile.push(x));
    assert.deepEqual(r, { eintraege: 8, bytes: summe(liste) });
    assert.deepEqual(baum(ziel), liste);
    assert.ok(fs.statSync(path.join(ziel, 'pg_notify')).isDirectory());
    assert.ok(!fs.existsSync(path.join(ziel, 'postmaster.opts')));
    assert.ok(fs.readFileSync(path.join(ziel, 'base', '1', 'gross')).equals(fs.readFileSync(path.join(quelle, 'base', '1', 'gross'))));
    assert.equal(anteile.at(-1), 1);
    await assert.rejects(kopieren(quelle, ziel), /EEXIST/); // nie in einen vorhandenen Ordner
    // nicht sauber gestoppt: keine Kopie
    fs.writeFileSync(path.join(quelle, 'postmaster.pid'), '1');
    await assert.rejects(kopieren(quelle, path.join(a, 'ziel2')), /Kopieren nicht möglich/);
    assert.ok(!fs.existsSync(path.join(a, 'ziel2')));
  } finally { fs.rmSync(a, { recursive: true, force: true }); }
});

test('Kopie: eine Verknüpfung im Ordner bricht ab', { skip: process.platform === 'win32' }, async () => {
  const a = tmp();
  try {
    const quelle = path.join(a, 'quelle');
    fs.mkdirSync(quelle);
    scheinDatenbank(quelle);
    fs.symlinkSync('/etc', path.join(quelle, 'pg_tblspc'));
    await assert.rejects(kopieren(quelle, path.join(a, 'ziel')), /Unerwarteter Eintrag/);
  } finally { fs.rmSync(a, { recursive: true, force: true }); }
});

// ---------- Regeln für den Speicherort (mit Windows-Pfaden, läuft überall gleich) ----------

const env = { OneDrive: 'C:\\Users\\Anna\\OneDrive', OneDriveCommercial: 'C:\\Users\\Anna\\OneDrive - Muster AG', APPDATA: 'C:\\Users\\Anna\\AppData\\Roaming', LOCALAPPDATA: 'C:\\Users\\Anna\\AppData\\Local', USERPROFILE: 'C:\\Users\\Anna' };
const dropbox = (p) => { if (p === 'C:\\Users\\Anna\\AppData\\Local\\Dropbox\\info.json') return JSON.stringify({ personal: { path: 'D:\\Ablage\\DB privat' } }); throw new Error('ENOENT'); };
const cloud = cloudWurzeln(env, dropbox, w);
const regeln = {
  pm: w, windows: true, cloud, quelle: 'C:\\Users\\Anna\\AppData\\Roaming\\Rapport CRM\\datenbank',
  verboten: [{ pfad: 'C:\\Users\\Anna\\AppData\\Local\\Programs\\rapport-crm-desktop', text: 'PROGRAMM' }, { pfad: 'C:\\Windows', text: 'WINDOWS' }],
};
const urteil = (p, mehr = {}) => { const r = pfadPruefen(p, { ...regeln, ...mehr }); return r.ok ? `OK ${r.pfad}` : r.grund; };

test('innerhalb: gross/klein, gleicher Ordner, Nachbar, anderes Laufwerk, Name mit zwei Punkten', () => {
  assert.equal(istInnerhalb('c:\\DATEN\\x', 'C:\\Daten', w), true);
  assert.equal(istInnerhalb('C:\\Daten', 'C:\\Daten\\', w), true);
  assert.equal(istInnerhalb('C:\\Daten2', 'C:\\Daten', w), false);
  assert.equal(istInnerhalb('D:\\Daten\\x', 'C:\\Daten', w), false);
  assert.equal(istInnerhalb('C:\\Daten\\..versteckt', 'C:\\Daten', w), true);
  assert.equal(istInnerhalb('C:\\Daten\\..\\Anders', 'C:\\Daten', w), false);
});

test('Cloud-Ordner aus der Umgebung und aus der Dropbox-Datei', () => {
  assert.deepEqual(cloud, ['C:\\Users\\Anna\\OneDrive', 'C:\\Users\\Anna\\OneDrive - Muster AG', 'D:\\Ablage\\DB privat', 'C:\\Users\\Anna\\iCloudDrive']);
});

test('Daten: erlaubt und abgelehnt', () => {
  assert.equal(urteil('D:/Rapport CRM Daten'), 'OK D:\\Rapport CRM Daten');
  assert.match(urteil('\\\\nas\\daten\\crm'), /Netzlaufwerk/);
  assert.match(urteil('//nas/daten/crm'), /Netzlaufwerk/);
  assert.match(urteil('\\\\?\\C:\\daten'), /nicht erlaubt/);
  assert.match(urteil('\\\\.\\PhysicalDrive0'), /nicht erlaubt/);
  assert.match(urteil('daten\\crm'), /Laufwerk wählen/);
  assert.match(urteil('D:daten'), /Laufwerk wählen/);
  assert.match(urteil('D:\\'), /nicht das Laufwerk selbst/);
  assert.match(urteil('D:\\x\\..'), /nicht das Laufwerk selbst/);
  assert.match(urteil(''), /Kein Ordner/);
  assert.match(urteil('c:\\users\\anna\\onedrive\\Dokumente\\crm'), /Cloud/);
  assert.match(urteil('C:\\Users\\Anna\\OneDrive - Muster AG\\crm'), /Cloud/);
  assert.match(urteil('D:\\Ablage\\DB privat\\crm'), /Cloud/);
  assert.match(urteil('E:\\Google Drive\\crm'), /«Google Drive»/);
  assert.match(urteil('E:\\Dropbox (Firma)\\crm'), /«Dropbox \(Firma\)»/);
  assert.equal(urteil('D:\\OneDriveBackup\\crm'), 'OK D:\\OneDriveBackup\\crm');
  assert.equal(urteil('C:\\Users\\Anna\\AppData\\Local\\Programs\\rapport-crm-desktop\\daten'), 'PROGRAMM');
  assert.equal(urteil('c:\\windows\\Temp\\x'), 'WINDOWS');
  assert.match(urteil('C:\\Users\\Anna\\AppData\\Roaming\\Rapport CRM\\datenbank\\neu'), /heutigen Ordner/);
  assert.match(urteil('C:\\Users\\Anna\\AppData\\Roaming'), /heutigen Ordner/);
  assert.match(urteil(`D:\\${'x'.repeat(160)}`), /zu lang/);
});

test('Sicherung: Netzlaufwerk, Laufwerk selbst und Cloud sind erlaubt, der Ordner der Datenbank nicht', () => {
  assert.equal(urteil('\\\\nas\\sicherung\\crm', { art: 'sicherung' }), 'OK \\\\nas\\sicherung\\crm');
  assert.equal(urteil('E:\\', { art: 'sicherung' }), 'OK E:\\');
  assert.equal(urteil('C:\\Users\\Anna\\OneDrive\\Sicherung', { art: 'sicherung' }), 'OK C:\\Users\\Anna\\OneDrive\\Sicherung');
  assert.match(urteil('C:\\Users\\Anna\\AppData\\Roaming\\Rapport CRM\\datenbank\\pg_wal', { art: 'sicherung' }), /nicht im Ordner der Datenbank/);
  // der Ordner über der Datenbank ist als Ziel erlaubt (zum Beispiel ein eigener Unterordner daneben)
  assert.equal(urteil('C:\\Users\\Anna\\AppData\\Roaming\\Rapport CRM', { art: 'sicherung' }), 'OK C:\\Users\\Anna\\AppData\\Roaming\\Rapport CRM');
});

test('Ohne Windows: voller Pfad nötig, Regeln für «innerhalb» gelten gleich', () => {
  const p = path.posix;
  const r = (x, mehr = {}) => { const e = pfadPruefen(x, { pm: p, windows: false, quelle: '/daten/crm/datenbank', ...mehr }); return e.ok ? `OK ${e.pfad}` : e.grund; };
  assert.equal(r('/mnt/platte/Rapport CRM Daten'), 'OK /mnt/platte/Rapport CRM Daten');
  assert.match(r('platte/x'), /vollem Pfad/);
  assert.match(r('/'), /nicht das Laufwerk selbst/);
  assert.match(r('/daten/crm/datenbank/x'), /heutigen Ordner/);
  assert.match(r('/daten/crm/datenbank/base', { art: 'sicherung' }), /nicht im Ordner der Datenbank/);
});

test('Urteil über das Laufwerk', () => {
  const gut = { ok: true, unc: false, DriveType: 'Fixed', DriveFormat: 'NTFS', IsReady: true, BusType: 'NVMe' };
  assert.equal(laufwerkUrteil(gut), '');
  assert.equal(laufwerkUrteil({ ...gut, BusType: null }), ''); // nicht feststellbar: Das Fenster weist darauf hin
  assert.match(laufwerkUrteil({ ...gut, BusType: 'usb' }), /externe Festplatte/);
  assert.match(laufwerkUrteil({ ...gut, BusType: 'SD' }), /externe Festplatte/);
  assert.match(laufwerkUrteil({ ...gut, DriveType: 'Removable' }), /fest eingebaute/);
  assert.match(laufwerkUrteil({ ...gut, DriveType: 'Network' }), /Netzlaufwerk/);
  assert.match(laufwerkUrteil({ ...gut, unc: true }), /Netzlaufwerk/);
  assert.match(laufwerkUrteil({ ...gut, DriveFormat: 'exFAT' }), /exFAT/);
  assert.match(laufwerkUrteil({ ...gut, IsReady: false }), /nicht bereit/);
  assert.match(laufwerkUrteil({ ok: false, fehler: 'x' }), /nicht geprüft/);
  assert.match(laufwerkUrteil(null), /nicht geprüft/);
});

test('schreibbar und nächster vorhandener Ordner', () => {
  const a = tmp();
  try {
    assert.equal(schreibbar(a), true);
    assert.deepEqual(fs.readdirSync(a), []); // die Probe-Datei ist wieder weg
    assert.equal(schreibbar(path.join(a, 'gibt-es-nicht')), false);
    assert.equal(vorhandenerOrdner(path.join(a, 'x', 'y', 'z')), a);
  } finally { fs.rmSync(a, { recursive: true, force: true }); }
});
