// Tests für sicherung.js. Start: ELECTRON_RUN_AS_NODE=1 <electron> --test sicherung.test.mjs   (oder mit node)
// Die Tests bauen und lesen das Dateiformat ein zweites Mal selbst (unabhängig vom Modul): So lassen sich
// präparierte Sicherungen mit gültiger Verschlüsselung herstellen, und das Format ist doppelt geprüft.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, scryptSync } from 'node:crypto';
import {
  appendFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, truncateSync,
  unlinkSync, utimesSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { SicherungFehler, einspielen, kopf, passwortStimmt, pruefen, sichern } from '../src/sicherung.js';

const PW = 'Zürich-Löwe-2026!';
const GEHEIM = { pgSuper: 'aa11', pgOwner: 'bb22', pgApp: 'cc33', dataKey: 'RGFzIGlzdCBlaW4gVGVzdC1TY2hsw7xzc2VsIQ==', serverId: 'test-0000' };
const META = { datum: '2026-12-25T10:00:00.000Z', programm: '0.3.0', postgres: '16.16', server: 'TEST-PC', test: true };
const linux = process.platform !== 'win32';
const ZEIT = { timeout: 300_000 };

let sand; // Sandkasten: alles geschieht hier drin
let nr = 0;
const neu = (name) => join(sand, `${String(++nr).padStart(4, '0')}-${name}`);
const offeneDateien = () => (existsSync('/proc/self/fd') ? readdirSync('/proc/self/fd').length : 0);
let offenAmAnfang;

before(() => { sand = mkdtempSync(join(process.env.TEST_TMP ?? tmpdir(), 'sicherung-test-')); offenAmAnfang = offeneDateien(); });
after(() => { rmSync(sand, { recursive: true, force: true }); });

/** Alles unter einem Ordner: Pfad → «o» oder Grösse:Hash (und Rechte) */
function baum(wurzel, mitRechten = false) {
  const m = {};
  const gehe = (abs, rel) => {
    for (const name of readdirSync(abs).sort()) {
      const p = join(abs, name);
      const r = rel ? `${rel}/${name}` : name;
      const st = lstatSync(p);
      const rechte = mitRechten ? ` ${(st.mode & 0o777).toString(8)}` : '';
      if (st.isSymbolicLink()) m[r] = 'verknuepfung';
      else if (st.isDirectory()) { m[r] = `o${rechte}`; gehe(p, r); }
      else m[r] = `${st.size}:${createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 16)}${rechte}`;
    }
  };
  gehe(wurzel, '');
  return m;
}
const fehler = (...codes) => (e) => {
  assert.ok(e instanceof SicherungFehler, `SicherungFehler erwartet, bekommen: ${e?.stack ?? e}`);
  assert.ok(codes.includes(e.code), `Kennung ${codes} erwartet, bekommen ${e.code}: ${e.message}`);
  return true;
};

/** Kleiner Ordner mit allem, was heikel ist */
function kleinerOrdner() {
  const q = neu('quelle');
  mkdirSync(join(q, 'base/1'), { recursive: true });
  mkdirSync(join(q, 'leer'));
  mkdirSync(join(q, 'Löhne März/tief/tiefer'), { recursive: true });
  writeFileSync(join(q, 'PG_VERSION'), '16\n');
  writeFileSync(join(q, 'base/1/1234'), randomBytes(20000));
  writeFileSync(join(q, 'base/1/1234_fsm'), Buffer.alloc(8192));
  writeFileSync(join(q, 'base/1/null'), '');
  writeFileSync(join(q, 'Löhne März/Übersicht für Zürich.txt'), 'Grüezi\n');
  return q;
}

// ---------- Das Format, hier ein zweites Mal von Hand ----------

const MAGIE = Buffer.from('Rapport CRM Sicherung\n');
const BLOCK = 1024 * 1024;
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; };
const bytes = (x) => (Buffer.isBuffer(x) ? x : Buffer.from(x));
const G = (wert = GEHEIM) => { const j = bytes(typeof wert === 'string' || Buffer.isBuffer(wert) ? wert : JSON.stringify(wert)); return Buffer.concat([Buffer.from('G'), u32(j.length), j]); };
const O = (pfad) => Buffer.concat([Buffer.from('O'), u16(bytes(pfad).length), bytes(pfad)]);
const D = (pfad, inhalt = '', angeblich = bytes(inhalt).length) => Buffer.concat([Buffer.from('D'), u16(bytes(pfad).length), bytes(pfad), u64(angeblich), bytes(inhalt)]);
const E = Buffer.from('E');

function schluesselSelbst(passwort, salz, N) {
  const haupt = scryptSync(Buffer.from(passwort.normalize('NFC')), salz, 32, { N, r: 8, p: 1, maxmem: 256 * N * 8 });
  const teil = (zweck) => Buffer.from(hkdfSync('sha256', haupt, salz, `rapport-crm-sicherung/1/${zweck}`, 32));
  return { kopf: teil('kopf'), daten: teil('daten') };
}
const nonceSelbst = (n, letzter) => { const b = Buffer.alloc(12); b.writeUInt32BE(n, 7); b[11] = letzter ? 1 : 0; return b; };
const blockKlar = (daten, packen = true) => {
  const z = deflateRawSync(daten, { level: 1 });
  return packen && z.length < daten.length ? Buffer.concat([Buffer.from([1]), z]) : Buffer.concat([Buffer.from([0]), daten]);
};

/** Baut eine Sicherung von Hand. saetze: Buffers (ohne G und E, ausser «roh»). Mengen im Kopf frei wählbar. */
function selbstgebaut({ saetze = [], roh = false, mengen = {}, meta = {}, passwort = PW, N = 1024, salz = randomBytes(32), kopfAendern, bloecke, packen = true } = {}) {
  const k = {
    format: 'rapport-crm-sicherung', version: 1, kdf: { art: 'scrypt', N, r: 8, p: 1, salz: salz.toString('base64') },
    chiffre: 'aes-256-gcm', block: BLOCK, dateien: 0, ordner: 0, bytes: 0, ...mengen, meta,
  };
  kopfAendern?.(k);
  const kopfRoh = Buffer.concat([MAGIE, Buffer.from(`${JSON.stringify(k)}\n`)]);
  const s = schluesselSelbst(passwort, salz, N);
  const siegel = createHmac('sha256', s.kopf).update(kopfRoh).digest();
  if (!bloecke) {
    const strom = Buffer.concat(roh ? saetze : [G(), ...saetze, E]);
    bloecke = [];
    for (let ab = 0; ab < strom.length || !bloecke.length; ab += BLOCK) bloecke.push({ klar: blockKlar(strom.subarray(ab, ab + BLOCK), packen) });
  }
  const teile = bloecke.map((b, i) => {
    const c = createCipheriv('aes-256-gcm', b.schluessel ?? s.daten, nonceSelbst(b.nr ?? i, b.letzter ?? i === bloecke.length - 1), { authTagLength: 16 });
    c.setAAD(b.aad ?? siegel);
    const ct = Buffer.concat([c.update(b.klar), c.final(), c.getAuthTag()]);
    return Buffer.concat([u32(b.laenge ?? ct.length), ct]);
  });
  return Buffer.concat([kopfRoh, siegel, ...teile]);
}

/** Liest eine Sicherung von Hand: Kopf, Blöcke (mit ihren Stellen in der Datei), Namen in der Reihenfolge der Datei */
function zerlegen(roh, passwort = PW) {
  assert.ok(roh.subarray(0, MAGIE.length).equals(MAGIE));
  const ende = roh.indexOf(10, MAGIE.length);
  const k = JSON.parse(roh.subarray(MAGIE.length, ende).toString());
  const siegel = roh.subarray(ende + 1, ende + 33);
  const s = schluesselSelbst(passwort, Buffer.from(k.kdf.salz, 'base64'), k.kdf.N);
  assert.ok(createHmac('sha256', s.kopf).update(roh.subarray(0, ende + 1)).digest().equals(siegel), 'Kopf-Siegel stimmt');
  const bloecke = [];
  for (let pos = ende + 33; pos < roh.length;) {
    const ab = pos;
    pos += 4 + roh.readUInt32BE(pos);
    const d = createDecipheriv('aes-256-gcm', s.daten, nonceSelbst(bloecke.length, pos === roh.length), { authTagLength: 16 });
    d.setAAD(siegel);
    d.setAuthTag(roh.subarray(pos - 16, pos));
    const klar = Buffer.concat([d.update(roh.subarray(ab + 4, pos - 16)), d.final()]);
    bloecke.push({ ab, ende: pos, art: klar[0], daten: klar[0] === 1 ? inflateRawSync(klar.subarray(1)) : klar.subarray(1) });
  }
  const strom = Buffer.concat(bloecke.map((b) => b.daten));
  const namen = [];
  let p = 5 + strom.readUInt32BE(1);
  const geheim = JSON.parse(strom.subarray(5, p).toString());
  while (strom[p] !== 0x45) {
    const art = String.fromCharCode(strom[p]);
    const n = strom.readUInt16BE(p + 1);
    namen.push(`${art} ${strom.subarray(p + 3, p + 3 + n).toString()}`);
    p += 3 + n;
    if (art === 'D') p += 8 + Number(strom.readBigUInt64BE(p));
  }
  assert.equal(p, strom.length - 1, 'nach «E» kommt nichts mehr');
  return { k, kopfEnde: ende + 33, bloecke, strom, namen, geheim };
}

/** Käfig: Der Zielordner liegt neben einem Nachbarn. Nach jedem Versuch muss alles ausser dem Nachbarn weg sein. */
function kaefig() {
  const k = neu('kaefig');
  mkdirSync(k);
  writeFileSync(join(k, 'nachbar.txt'), 'bleibt');
  return { ziel: join(k, 'ziel'), sauber: () => { assert.deepEqual(readdirSync(k), ['nachbar.txt'], 'im Käfig liegt nichts Neues'); assert.equal(readFileSync(join(k, 'nachbar.txt'), 'utf8'), 'bleibt'); } };
}

let geprueft = 0;
/** Die Datei muss bei pruefen UND einspielen scheitern, und nichts darf liegen bleiben */
async function abgelehnt(inhalt, codes = ['BESCHAEDIGT'], auchEinspielen = true) {
  const d = join(sand, 'pruefling.rcs');
  writeFileSync(d, inhalt);
  await assert.rejects(pruefen({ datei: d, passwort: PW }), fehler(...codes));
  if (auchEinspielen) {
    const k = kaefig();
    const vorher = readdirSync(sand);
    await assert.rejects(einspielen({ datei: d, passwort: PW, ziel: k.ziel }), fehler(...codes));
    k.sauber();
    assert.deepEqual(readdirSync(sand), vorher, 'auch ausserhalb des Käfigs ist nichts entstanden');
  }
  geprueft++;
}

// ---------- Rundreise ----------

describe('Rundreise', ZEIT, () => {
  it('grosser Ordner: leere Ordner, leere Dateien, 50 MB, Umlaute und Leerzeichen', async () => {
    const q = neu('quelle');
    mkdirSync(join(q, 'base/16384'), { recursive: true });
    mkdirSync(join(q, 'pg_wal/archive_status'), { recursive: true }); // bleibt leer
    mkdirSync(join(q, 'leer'));
    mkdirSync(join(q, 'Ordner mit Leerzeichen/Ä Ö Ü é/ganz leer'), { recursive: true });
    writeFileSync(join(q, 'PG_VERSION'), '16\n');
    writeFileSync(join(q, 'leere Datei'), '');
    writeFileSync(join(q, 'base/16384/0'), '');
    writeFileSync(join(q, 'Ordner mit Leerzeichen/Ä Ö Ü é/Lohnabrechnung März (Kopie).txt'), 'Grüezi mitenand\n');
    writeFileSync(join(q, 'pg_wal/000000010000000000000001'), Buffer.alloc(16 * 1024 * 1024)); // WAL: viele Nullen
    // 50 MB: halb Zufall (lässt sich nicht packen), halb Muster
    writeFileSync(join(q, 'base/16384/gross'), Buffer.concat([randomBytes(25 * 1024 * 1024), Buffer.alloc(25 * 1024 * 1024, 'Rapport CRM ')]));
    writeFileSync(join(q, 'base/16384/genau-ein-block'), randomBytes(1024 * 1024));
    const vorher = baum(q);
    const offen = offeneDateien();

    const datei = neu('sicherung.rcs');
    const phasen = new Set();
    const letzter = {};
    let gepackt = 0;
    const fortschritt = (f) => { phasen.add(f.phase); assert.ok(f.bytes <= f.gesamt && f.bytes >= (letzter[f.phase]?.bytes ?? 0)); letzter[f.phase] = f; };
    const r = await sichern({ ordner: q, datei, passwort: PW, geheim: GEHEIM, meta: META, fortschritt, gepackt: () => { gepackt++; assert.ok(existsSync(`${datei}.teil`)); assert.ok(!existsSync(datei)); } });
    assert.equal(gepackt, 1);
    assert.deepEqual([...phasen], ['packen', 'pruefen']);
    assert.ok(existsSync(datei) && !existsSync(`${datei}.teil`), 'fertige Datei da, .teil weg');
    assert.deepEqual([letzter.packen.bytes, letzter.pruefen.bytes], [r.bytes, r.bytes], 'Fortschritt endet bei 100 %');
    assert.deepEqual({ dateien: r.dateien, ordner: r.ordner, bytes: r.bytes, groesse: r.groesse, datei: r.datei },
      { dateien: 7, ordner: 8, bytes: 16 * 2 ** 20 + 50 * 2 ** 20 + 2 ** 20 + 3 + 17, groesse: statSync(datei).size, datei });
    assert.deepEqual(baum(q), vorher, 'die Quelle bleibt unberührt');

    // Ohne Passwort ist nur der Kopf lesbar
    const roh = readFileSync(datei);
    for (const wort of [GEHEIM.dataKey, GEHEIM.pgSuper, 'Grüezi', 'Lohnabrechnung', 'PG_VERSION', 'Rapport CRM Rapport CRM']) {
      assert.equal(roh.indexOf(Buffer.from(wort), 500), -1, `«${wort}» steht nicht lesbar in der Datei`);
    }
    assert.deepEqual(await kopf(datei), { meta: META, dateien: 7, ordner: 8, bytes: r.bytes });
    assert.equal(await passwortStimmt({ datei, passwort: PW }), true);
    assert.equal(await passwortStimmt({ datei, passwort: `${PW} ` }), false);
    assert.deepEqual(await pruefen({ datei, passwort: PW }), { meta: META, dateien: 7, ordner: 8, bytes: r.bytes });

    // Das Format, unabhängig gelesen: Standard-Kosten, Blöcke gepackt und roh, feste Reihenfolge
    const z = zerlegen(roh);
    assert.equal(z.k.kdf.N, 2 ** 17);
    assert.deepEqual(z.geheim, GEHEIM);
    assert.ok(z.bloecke.some((b) => b.art === 0) && z.bloecke.some((b) => b.art === 1), 'Zufall bleibt roh, Nullen werden gepackt');
    assert.ok(z.bloecke.slice(0, -1).every((b) => b.daten.length === BLOCK));
    assert.deepEqual(z.namen, ['O base', 'O base/16384', 'D base/16384/0', 'D base/16384/genau-ein-block', 'D base/16384/gross', 'O leer', 'D leere Datei',
      'O Ordner mit Leerzeichen', 'O Ordner mit Leerzeichen/Ä Ö Ü é', 'O Ordner mit Leerzeichen/Ä Ö Ü é/ganz leer', 'D Ordner mit Leerzeichen/Ä Ö Ü é/Lohnabrechnung März (Kopie).txt',
      'D PG_VERSION', 'O pg_wal', 'D pg_wal/000000010000000000000001', 'O pg_wal/archive_status']);

    const ziel = neu('ziel');
    const e = await einspielen({ datei, passwort: PW, ziel, fortschritt });
    assert.deepEqual(e, { meta: META, geheim: GEHEIM, dateien: 7, ordner: 8, bytes: r.bytes });
    assert.equal(letzter.einspielen.bytes, r.bytes);
    assert.deepEqual(baum(ziel), vorher, 'jede Datei und jeder Ordner ist gleich');
    if (linux) {
      assert.equal(statSync(ziel).mode & 0o777, 0o700);
      for (const v of Object.values(baum(ziel, true))) assert.match(v, v.startsWith('o') ? / 700$/ : / 600$/);
      assert.equal(statSync(datei).mode & 0o777, 0o600);
    }
    assert.equal(offeneDateien(), offen, 'keine Datei bleibt offen');
    console.log(`      Quelle ${(r.bytes / 2 ** 20).toFixed(1)} MiB → Sicherung ${(r.groesse / 2 ** 20).toFixed(1)} MiB in ${z.bloecke.length} Blöcken`);
  });

  it('leerer Ordner, und Passwort mit Umlaut in beiden Schreibweisen (NFC/NFD)', async () => {
    const q = neu('leer');
    mkdirSync(q);
    const datei = neu('leer.rcs');
    await sichern({ ordner: q, datei, passwort: PW.normalize('NFC') });
    assert.notEqual(PW.normalize('NFC'), PW.normalize('NFD'));
    const ziel = neu('ziel');
    assert.deepEqual(await einspielen({ datei, passwort: PW.normalize('NFD'), ziel }), { meta: {}, geheim: {}, dateien: 0, ordner: 0, bytes: 0 });
    assert.deepEqual(readdirSync(ziel), []);
  });

  it('zweimal dieselbe Quelle: gleiche Reihenfolge, aber eigenes Salz und ganz anderer Inhalt der Datei', async () => {
    const q = kleinerOrdner();
    const a = neu('a.rcs');
    const b = neu('b.rcs');
    await sichern({ ordner: q, datei: a, passwort: PW, geheim: GEHEIM });
    await sichern({ ordner: q, datei: b, passwort: PW, geheim: GEHEIM });
    const [za, zb] = [zerlegen(readFileSync(a)), zerlegen(readFileSync(b))];
    assert.deepEqual(za.namen, ['O base', 'O base/1', 'D base/1/1234', 'D base/1/1234_fsm', 'D base/1/null', 'O leer', 'O Löhne März', 'O Löhne März/tief', 'O Löhne März/tief/tiefer', 'D Löhne März/Übersicht für Zürich.txt', 'D PG_VERSION']);
    assert.deepEqual(zb.namen, za.namen);
    assert.ok(za.strom.equals(zb.strom), 'derselbe Inhalt');
    assert.notEqual(za.k.kdf.salz, zb.k.kdf.salz);
    const [ra, rb] = [readFileSync(a), readFileSync(b)];
    assert.ok(!ra.subarray(za.kopfEnde - 32, za.kopfEnde + 64).equals(rb.subarray(zb.kopfEnde - 32, zb.kopfEnde + 64)), 'Siegel und erster Block sind verschieden');
  });

  it('Blockgrenzen: Inhalt genau 1 oder 2 Blöcke lang, und je 1 Byte mehr oder weniger', async () => {
    const drumherum = G({}).length + D('d').length + 1;
    for (const [laenge, bloecke] of [[BLOCK - 1, 1], [BLOCK, 1], [BLOCK + 1, 2], [2 * BLOCK - 1, 2], [2 * BLOCK, 2], [2 * BLOCK + 1, 3]]) {
      const q = neu('grenze');
      mkdirSync(q);
      writeFileSync(join(q, 'd'), randomBytes(laenge - drumherum));
      const datei = neu(`grenze-${laenge}.rcs`);
      await sichern({ ordner: q, datei, passwort: PW });
      const roh = readFileSync(datei);
      const z = zerlegen(roh);
      assert.equal(z.strom.length, laenge);
      assert.equal(z.bloecke.length, bloecke, 'kein leerer Block am Schluss');
      const ziel = neu('ziel');
      await einspielen({ datei, passwort: PW, ziel });
      assert.deepEqual(baum(ziel), baum(q));
      // um genau den letzten Block gekürzt: fällt auf, obwohl jeder verbleibende Block für sich echt ist
      await abgelehnt(roh.subarray(0, z.bloecke.at(-1).ab), ['BESCHAEDIGT'], bloecke > 1);
    }
  });

  it('Namen, die erlaubt sind, auch wenn sie heikel aussehen', async () => {
    const q = neu('namen');
    const namen = ['.versteckt', '..zwei', 'a..b', ' vorne', 'COM10', 'nul1', 'con1.txt', 'CONSOLE', 'ä', 'a\u0308b', '日本語', '😀', 'x'.repeat(255), 'a b  c', "it's", 'a&b;c', '$(rm -rf)', '%APPDATA%', '-rf', '~'];
    mkdirSync(q);
    for (const n of namen) { mkdirSync(join(q, `o ${n}`.slice(0, 255))); writeFileSync(join(q, n), n); }
    const datei = neu('namen.rcs');
    await sichern({ ordner: q, datei, passwort: PW });
    const ziel = neu('ziel');
    await einspielen({ datei, passwort: PW, ziel });
    assert.deepEqual(baum(ziel), baum(q));
    assert.equal(Object.keys(baum(ziel)).length, 2 * namen.length);
  });
});

// ---------- Passwort ----------

describe('Passwort', ZEIT, () => {
  let datei;
  before(() => { datei = neu('pw.rcs'); writeFileSync(datei, selbstgebaut({ saetze: [D('a', 'inhalt')], mengen: { dateien: 1, bytes: 6 }, meta: META })); });

  it('falsches Passwort: klare Meldung, nichts wird angelegt', async () => {
    assert.equal(await passwortStimmt({ datei, passwort: PW }), true);
    assert.deepEqual(await pruefen({ datei, passwort: PW }), { meta: META, dateien: 1, ordner: 0, bytes: 6 }, 'die selbst gebaute Datei ist gültig');
    const k = kaefig();
    // «\0» am Schluss: scrypt allein würde das als dasselbe Passwort ansehen (HMAC füllt mit Null-Bytes auf)
    for (const falsch of ['', 'x', PW.toLowerCase(), `${PW}x`, PW.slice(0, -1), `${PW} `, `${PW}\0`, `${PW}\0\0`, `${PW}\n`]) {
      assert.equal(await passwortStimmt({ datei, passwort: falsch }), false);
      await assert.rejects(pruefen({ datei, passwort: falsch }), fehler('PASSWORT'));
      await assert.rejects(einspielen({ datei, passwort: falsch, ziel: k.ziel }), fehler('PASSWORT'));
      k.sauber();
    }
    await assert.rejects(pruefen({ datei, passwort: undefined }), TypeError);
    await assert.rejects(einspielen({ datei, passwort: null, ziel: k.ziel }), TypeError);
    k.sauber();
  });

  it('zu kurzes Passwort beim Sichern: abgelehnt, nichts bleibt liegen', async () => {
    const d = neu('kurz.rcs');
    const q = kleinerOrdner();
    for (const pw of ['nur11Zeiche', '', undefined, 12345678901234, 'ä'.normalize('NFD').repeat(11)]) await assert.rejects(sichern({ ordner: q, datei: d, passwort: pw }), fehler('PASSWORT_KURZ'));
    for (const pw of [`${PW}\0`, `${PW}\n`, `Zeile 1\r\nZeile 2 und mehr`, `Tab\tulator-Passwort`]) await assert.rejects(sichern({ ordner: q, datei: d, passwort: pw }), fehler('PASSWORT_ZEICHEN'));
    assert.ok(!existsSync(d) && !existsSync(`${d}.teil`));
  });

  it('keine Sicherung: andere Dateien werden als fremd erkannt', async () => {
    for (const inhalt of [Buffer.alloc(0), Buffer.from('PK\u0003\u0004'), randomBytes(5000), Buffer.from('Rapport CRM Sicherung'), Buffer.from('rapport crm sicherung\n{}\n')]) {
      const d = neu('fremd');
      writeFileSync(d, inhalt);
      await assert.rejects(kopf(d), fehler('FORMAT'));
      await assert.rejects(passwortStimmt({ datei: d, passwort: PW }), fehler('FORMAT'));
      await abgelehnt(inhalt, ['FORMAT']);
    }
    await assert.rejects(kopf(join(sand, 'gibt-es-nicht')), { code: 'ENOENT' });
    await assert.rejects(pruefen({ datei: join(sand, 'gibt-es-nicht'), passwort: PW }), { code: 'ENOENT' });
  });
});

// ---------- Verändern der fertigen Datei (ohne Passwort) ----------

describe('Veränderte Datei wird erkannt', ZEIT, () => {
  let roh; // gültige Sicherung: 5 gepackte Blöcke und ein roher am Schluss, zusammen nur rund 50 KB
  let z;
  const mit = (aendern) => { const b = Buffer.from(roh); return aendern(b) ?? b; };
  let start;

  before(async () => {
    start = geprueft;
    const muster = Buffer.alloc(5 * BLOCK - 200, 'Lohnabrechnung ');
    const saetze = [O('base'), D('base/muster', muster), O('leer'), D('zufall', randomBytes(20000))];
    roh = selbstgebaut({ saetze, mengen: { dateien: 2, ordner: 2, bytes: muster.length + 20000 }, meta: META });
    z = zerlegen(roh);
    assert.equal(z.bloecke.length, 6);
    assert.deepEqual(z.bloecke.map((b) => b.art), [1, 1, 1, 1, 1, 0]);
    const d = neu('basis.rcs');
    writeFileSync(d, roh);
    assert.deepEqual(await pruefen({ datei: d, passwort: PW }), { meta: META, dateien: 2, ordner: 2, bytes: muster.length + 20000 });
    const ziel = neu('ziel');
    assert.deepEqual((await einspielen({ datei: d, passwort: PW, ziel })).geheim, GEHEIM);
    assert.deepEqual(Object.keys(baum(ziel)), ['base', 'base/muster', 'leer', 'zufall']);
  });
  after(() => console.log(`      ${geprueft - start} veränderte Dateien geprüft, alle abgelehnt (Datei: ${roh.length} Bytes, Kopf: ${z.kopfEnde} Bytes)`));

  it('jedes einzelne Byte im Kopf und im Kopf-Siegel umgedreht', async () => {
    for (let i = 0; i < z.kopfEnde; i++) {
      // Je nach Stelle: keine Sicherung (FORMAT), Kopf unlesbar (BESCHAEDIGT) oder Siegel passt nicht (PASSWORT)
      await abgelehnt(mit((b) => { b[i] ^= 1 << (i % 8); }), ['FORMAT', 'PASSWORT', 'BESCHAEDIGT'], i % 16 === 0);
    }
  });

  it('gezielt im Kopf: Angaben, Mengen, Blockgrösse, scrypt-Kosten', async () => {
    const ende = z.kopfEnde - 33;
    const neuerKopf = (aendern) => { const x = structuredClone(z.k); aendern(x); return Buffer.concat([MAGIE, Buffer.from(`${JSON.stringify(x)}\n`), roh.subarray(ende + 1)]); };
    // gültig geformte Änderungen: Das Siegel passt nicht mehr
    for (const aendern of [(x) => { x.meta.server = 'ANDERER-PC'; }, (x) => { x.meta.datum = '2020-01-01T00:00:00.000Z'; }, (x) => { x.bytes += 1; }, (x) => { x.bytes = 2 ** 49; },
      (x) => { x.dateien += 1; }, (x) => { x.ordner = 0; }, (x) => { x.neu = 1; }, (x) => { x.kdf.N = 2048; }, (x) => { x.kdf.salz = randomBytes(32).toString('base64'); }]) {
      await abgelehnt(neuerKopf(aendern), ['PASSWORT']);
    }
    await abgelehnt(neuerKopf((x) => { x.version = 2; }), ['FORMAT']);
    // Werte, die Speicher oder Rechenzeit fressen sollen: schon vor jeder Rechnung abgelehnt
    const t = Date.now();
    for (const aendern of [(x) => { x.kdf.N = 2 ** 30; }, (x) => { x.kdf.N = 2 ** 21; }, (x) => { x.kdf.N = 100000; }, (x) => { x.kdf.N = 2; }, (x) => { x.kdf.N = '1024'; },
      (x) => { x.kdf.r = 1024; }, (x) => { x.kdf.p = 100000; }, (x) => { x.kdf.art = 'pbkdf2'; }, (x) => { delete x.kdf; }, (x) => { x.block = 2 ** 40; }, (x) => { x.block = 0; }, (x) => { x.block = 4096; },
      (x) => { x.dateien = 1e12; }, (x) => { x.bytes = -1; }, (x) => { x.bytes = 1.5; }, (x) => { x.bytes = 2 ** 60; }, (x) => { x.ordner = null; },
      (x) => { x.meta = { a: { b: 1 } }; }, (x) => { x.meta = { a: 'x'.repeat(201) }; }, (x) => { x.meta = []; }, (x) => { x.meta = null; }, (x) => { x.meta = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, 1])); },
      (x) => { x.chiffre = 'aes-256-ctr'; }, (x) => { x.kdf.salz = ''; }, (x) => { x.kdf.salz = 'A'.repeat(44); x.kdf.salz = x.kdf.salz.slice(0, 20); }, (x) => { x.format = 'zip'; }, (x) => { x.version = 0; }]) {
      await abgelehnt(neuerKopf(aendern), ['BESCHAEDIGT'], false);
    }
    assert.ok(Date.now() - t < 3000, 'unsinnige Werte kosten keine Zeit');
    await abgelehnt(Buffer.concat([MAGIE, Buffer.alloc(70000, 0x20)]));
    await abgelehnt(Buffer.concat([MAGIE, Buffer.from(`${JSON.stringify({ ...z.k, meta: { a: 'x'.repeat(200), b: 'y'.repeat(200) }, fuell: 'z'.repeat(17000) })}\n`), roh.subarray(ende + 1)]));
    for (const zeile of ['null', '[]', '"x"', '{', '{"__proto__":{"format":"rapport-crm-sicherung"}}', `{"format":"rapport-crm-sicherung","version":1,"kdf":{"__proto__":${JSON.stringify(z.k.kdf)}}}`]) {
      await abgelehnt(Buffer.concat([MAGIE, Buffer.from(`${zeile}\n`), roh.subarray(ende + 1)]));
    }
    await abgelehnt(Buffer.concat([MAGIE, Buffer.from([0xff, 0xfe, 0x0a]), roh.subarray(ende + 1)]));
  });

  it('in jedem Block: Längenfeld, erstes und mittleres Byte, Siegel', async () => {
    for (const b of z.bloecke) {
      for (const i of [b.ab, b.ab + 1, b.ab + 2, b.ab + 3, b.ab + 4, b.ab + 5, (b.ab + b.ende) >> 1, b.ende - 17, b.ende - 16, b.ende - 8, b.ende - 1]) {
        for (const bit of [1, 0x80]) await abgelehnt(mit((x) => { x[i] ^= bit; }), ['BESCHAEDIGT'], bit === 1 && i === b.ab + 5);
      }
    }
  });

  it('jedes 41. Byte des ganzen Körpers umgedreht, die ersten und die letzten 300 Bytes alle', async () => {
    for (let i = z.kopfEnde; i < roh.length; i += (i < z.kopfEnde + 300 || i > roh.length - 300 ? 1 : 41)) await abgelehnt(mit((b) => { b[i] ^= 1 << (i % 8); }), ['BESCHAEDIGT'], false);
  });

  it('abgeschnitten: an jeder Stelle im Kopf, rund um jede Blockgrenze, und in Schritten dazwischen', async () => {
    const stellen = new Set();
    for (let i = 0; i <= z.kopfEnde + 40; i++) stellen.add(i);
    for (const b of z.bloecke) for (let d = -22; d <= 22; d++) stellen.add(b.ab + d);
    for (let i = z.kopfEnde; i < roh.length; i += 211) stellen.add(i);
    for (let d = 1; d <= 40; d++) stellen.add(roh.length - d);
    for (const n of [...stellen].filter((x) => x >= 0 && x < roh.length)) await abgelehnt(roh.subarray(0, n), ['FORMAT', 'BESCHAEDIGT'], n % 7 === 0);
  });

  it('angehängt: 1 Byte, 4 Bytes, 16 Bytes, der letzte Block nochmals, alle Blöcke nochmals, die ganze Datei nochmals', async () => {
    for (const dazu of [Buffer.from([0]), Buffer.alloc(4), u32(17), Buffer.alloc(16), Buffer.alloc(21), Buffer.concat([u32(17), Buffer.alloc(17)]), randomBytes(5000),
      roh.subarray(z.bloecke.at(-1).ab), roh.subarray(z.kopfEnde), roh, randomBytes(2 * BLOCK)]) {
      await abgelehnt(Buffer.concat([roh, dazu]));
    }
  });

  it('Blöcke vertauscht, verdoppelt, entfernt, ersetzt', async () => {
    const bl = (n) => roh.subarray(z.bloecke[n].ab, z.bloecke[n].ende);
    const bauen = (folge) => Buffer.concat([roh.subarray(0, z.kopfEnde), ...folge.map(bl)]);
    const alle = [...z.bloecke.keys()];
    assert.ok(bauen(alle).equals(roh));
    await abgelehnt(bauen([1, 0, ...alle.slice(2)])); // die ersten zwei vertauscht
    await abgelehnt(bauen([0, 1, 3, 2, 4, 5])); // zwei mittlere vertauscht
    await abgelehnt(bauen([0, 1, 2, 2, 3, 4, 5])); // einer doppelt
    await abgelehnt(bauen([0, 1, 3, 4, 5])); // einer fehlt
    await abgelehnt(bauen(alle.slice(0, -1))); // der letzte fehlt (sauber an der Blockgrenze gekürzt)
    await abgelehnt(bauen(alle.slice(1))); // der erste fehlt
    await abgelehnt(bauen([0, 1, 2, 3, 4, 2])); // letzter durch einen echten anderen ersetzt
    await abgelehnt(bauen([...alle, 5])); // letzter doppelt
    await abgelehnt(bauen([5])); // nur der letzte
    await abgelehnt(bauen([0])); // nur der erste
    await abgelehnt(bauen([])); // nur der Kopf
  });

  it('Teile aus einer zweiten Sicherung mit demselben Passwort eingesetzt', async () => {
    const roh2 = selbstgebaut({ saetze: [D('zufall', randomBytes(20000))], mengen: { dateien: 1, bytes: 20000 }, meta: { ...META, server: 'ZWEITER-PC' } });
    const z2 = zerlegen(roh2);
    await abgelehnt(Buffer.concat([roh2.subarray(0, z2.kopfEnde), roh.subarray(z.kopfEnde)])); // fremder Kopf (mit seinem echten Siegel)
    await abgelehnt(Buffer.concat([roh.subarray(0, z.kopfEnde), roh2.subarray(z2.kopfEnde)])); // fremder Körper
    await abgelehnt(Buffer.concat([roh.subarray(0, z.bloecke[5].ab), roh2.subarray(z2.bloecke[0].ab)])); // fremder letzter Block
    // derselbe Schlüssel (gleiches Salz), aber anderer Kopf: Die Blöcke hängen am Kopf-Siegel
    const salz = Buffer.from(z.k.kdf.salz, 'base64');
    const roh3 = selbstgebaut({ saetze: [D('zufall', randomBytes(20000))], mengen: { dateien: 1, bytes: 20000 }, meta: { ...META, server: 'DRITTER-PC' }, salz });
    const z3 = zerlegen(roh3);
    await abgelehnt(Buffer.concat([roh3.subarray(0, z3.kopfEnde), roh.subarray(z.kopfEnde)]));
    await abgelehnt(Buffer.concat([roh.subarray(0, z.kopfEnde), roh3.subarray(z3.kopfEnde)]));
  });

  it('eine echte Datei von sichern(): Stichproben über die ganze Datei', async () => {
    const q = kleinerOrdner();
    writeFileSync(join(q, 'base/1/mehr'), Buffer.concat([randomBytes(1_200_000), Buffer.alloc(1_500_000, 7)]));
    const datei = neu('echt.rcs');
    await sichern({ ordner: q, datei, passwort: PW, geheim: GEHEIM, meta: META });
    const echt = readFileSync(datei);
    const ze = zerlegen(echt);
    assert.ok(ze.bloecke.length >= 3);
    const stellen = [0, 5, MAGIE.length + 2, ze.kopfEnde - 40, ze.kopfEnde - 33, ze.kopfEnde - 32, ze.kopfEnde - 1, ...ze.bloecke.flatMap((b) => [b.ab, b.ab + 3, b.ab + 4, (b.ab + b.ende) >> 1, b.ende - 16, b.ende - 1])];
    for (const i of stellen) { const b = Buffer.from(echt); b[i] ^= 4; await abgelehnt(b, ['FORMAT', 'PASSWORT', 'BESCHAEDIGT'], false); }
    for (const n of [ze.kopfEnde, ze.bloecke[1].ab, ze.bloecke.at(-1).ab, echt.length - 1]) await abgelehnt(echt.subarray(0, n), ['BESCHAEDIGT'], false);
    await abgelehnt(Buffer.concat([echt, Buffer.from([0])]));
    await abgelehnt(Buffer.concat([echt.subarray(0, ze.bloecke[1].ab), echt.subarray(ze.bloecke[2].ab)]));
  });
});

// ---------- Präparierte Sicherungen: richtig verschlüsselt (der Angreifer kennt das Passwort), aber böser Inhalt ----------

describe('Präparierte Sicherungen', ZEIT, () => {
  let start;
  before(() => { start = geprueft; });
  const aussen = join(tmpdir(), `sicherung-boese-${process.pid}`);
  /** Sätze ohne G und E; die Mengen im Kopf passen, wenn nichts anderes verlangt ist */
  const mitSaetzen = (saetze, mengen, opt = {}) => {
    const strom = Buffer.concat(saetze);
    let [dateien, ordner, summe] = [0, 0, 0];
    try { // zählen, soweit es geht (bei absichtlich kaputten Sätzen egal)
      for (let p = 0; p < strom.length;) {
        const n = strom.readUInt16BE(p + 1);
        if (strom[p] === 0x4f) { ordner++; p += 3 + n; } else { dateien++; const g = Number(strom.readBigUInt64BE(p + 3 + n)); summe += g; p += 11 + n + g; }
      }
    } catch { /* egal */ }
    return selbstgebaut({ saetze, mengen: { dateien, ordner, bytes: Math.min(summe, 2 ** 40), ...mengen }, ...opt });
  };
  after(() => { console.log(`      ${geprueft - start} präparierte Sicherungen geprüft, alle abgelehnt`); assert.ok(!existsSync(aussen)); });

  it('die Hilfe selbst: ein harmloser Inhalt wird angenommen', async () => {
    const d = neu('harmlos.rcs');
    writeFileSync(d, mitSaetzen([O('a'), D('a/b', 'x'), D('c', 'yz')]));
    assert.deepEqual(await pruefen({ datei: d, passwort: PW }), { meta: {}, dateien: 2, ordner: 1, bytes: 3 });
  });

  it('Pfade, die aus dem Zielordner hinaus oder auf Windows an heikle Orte führen', async () => {
    const pfade = ['../raus', '..', '.', './a', '../../raus', aussen, '/etc/boese', 'C:\\boese', 'C:/boese', 'C:boese', 'c:', '\\\\server\\freigabe\\x', '\\\\?\\C:\\x', 'a\\b', '..\\raus',
      'a\0b', 'a\nb', 'a\tb', 'a\u007fb', 'CON', 'con', 'NUL', 'nul.txt', 'Nul.tar.gz', 'COM1', 'com¹', 'LPT9.log', 'PRN', 'AUX', 'aux .txt', 'CONIN$', 'conout$',
      'a.', 'a ', 'a..', '. ', ' ', 'a:b', 'a::$DATA', 'a:$I30:$INDEX_ALLOCATION', 'a*b', 'a?b', 'a<b', 'a>b', 'a|b', 'a"b', 'x'.repeat(256), 'ä'.repeat(128),
      Buffer.from([0xff, 0xfe]), Buffer.from([0x61, 0xc0, 0xaf, 0x62]), Buffer.from([0xed, 0xa0, 0x80]), Buffer.from([0xc0, 0xae, 0xc0, 0xae])];
    for (const p of pfade) {
      await abgelehnt(mitSaetzen([D(p, 'boese')]));
      await abgelehnt(mitSaetzen([O(p)]), ['BESCHAEDIGT'], false);
    }
    // dasselbe tiefer im Baum, hinter einem echten Ordner
    for (const p of ['a/../../raus', 'a/..', 'a/.', 'a//b', 'a/', '/a', 'a/b/', 'a/CON', 'a/nul.txt', 'a/b:c', 'a/b.', 'a/\\', `a/${'x'.repeat(256)}`]) await abgelehnt(mitSaetzen([O('a'), D(p, 'boese')]));
    await abgelehnt(mitSaetzen([Buffer.concat([Buffer.from('D'), u16(0), u64(0)])])); // leerer Name
    // zu lang, zu tief
    const lang = Array.from({ length: 5 }, () => 'x'.repeat(250));
    await abgelehnt(mitSaetzen([...lang.map((_, i) => O(lang.slice(0, i + 1).join('/')))]));
    const tief = Array.from({ length: 65 }, () => 'o');
    await abgelehnt(mitSaetzen(tief.map((_, i) => O(tief.slice(0, i + 1).join('/')))));
    assert.ok(!existsSync(aussen) && !existsSync('/etc/boese'));
  });

  it('doppelte Namen, fehlende Ordner, falsche Reihenfolge', async () => {
    const faelle = [
      [D('a', '1'), D('a', '2')], [O('a'), O('a')], [O('a'), D('a', 'x')], [D('a', 'x'), O('a')],
      [D('A', '1'), D('a', '2')], [D('a', '1'), D('A', '2')], [O('Ordner'), O('ordner')], [D('ä', '1'), D('a\u0308', '2')], [D('STRASSE', '1'), D('strasse', '2')],
      [D('a/b', 'x')], [D('a', 'x'), D('a/b', 'y')], [D('a/b', 'x'), O('a')], [O('a'), D('a/b/c', 'x')],
      [D('b', '1'), D('a', '2')], [O('b'), O('a')], [O('a'), D('a/y', '1'), D('a/x', '2')],
      [O('a'), D('a/x', '1'), D('b', '2'), D('a/y', '3')], // zurück in einen Ordner, der schon abgeschlossen ist
      [O('a'), O('a/b'), D('c', '1'), D('a/b/x', '2')],
      [O('a'), D('a/x', '1'), O('a'), D('a/y', '2')],
    ];
    for (const saetze of faelle) await abgelehnt(mitSaetzen(saetze));
  });

  it('unmögliche Grössen und Mengen: Der Datenträger wird nicht gefüllt', async () => {
    await abgelehnt(mitSaetzen([D('a', '0123456789', 100)], { bytes: 100 })); // Datei länger angegeben, als Daten da sind
    await abgelehnt(mitSaetzen([D('a', 'x', 2 ** 53 - 1)], { bytes: 1 }));
    await abgelehnt(mitSaetzen([Buffer.concat([Buffer.from('D'), u16(1), Buffer.from('a'), Buffer.alloc(8, 0xff)])], { dateien: 1, bytes: 2 ** 50 }), ['BESCHAEDIGT', 'PLATZ']);
    await abgelehnt(mitSaetzen([Buffer.concat([Buffer.from('D'), u16(1), Buffer.from('a'), u64(2n ** 63n)])], { dateien: 1, bytes: 10 }));
    await abgelehnt(mitSaetzen([D('a', 'x'.repeat(20))], { bytes: 10 })); // mehr Bytes als im Kopf
    await abgelehnt(mitSaetzen([D('a', 'x'.repeat(20))], { bytes: 30 })); // weniger Bytes als im Kopf
    await abgelehnt(mitSaetzen([D('a', 'x'), D('b', 'y')], { dateien: 1 })); // mehr Dateien als im Kopf
    await abgelehnt(mitSaetzen([D('a', 'x')], { dateien: 2 })); // weniger Dateien als im Kopf
    await abgelehnt(mitSaetzen([O('a'), O('b')], { ordner: 1 }));
    await abgelehnt(mitSaetzen([O('a')], { ordner: 2 }));
    // Der Kopf verspricht mehr, als auf den Datenträger passt: abgelehnt, bevor der Ordner entsteht
    const d = join(sand, 'pruefling.rcs');
    writeFileSync(d, mitSaetzen([D('a', 'x')], { bytes: 2 ** 49 }));
    const k = kaefig();
    await assert.rejects(einspielen({ datei: d, passwort: PW, ziel: k.ziel }), fehler('PLATZ'));
    k.sauber();
    // Nie mehr schreiben, als der Kopf angibt: Die zu grosse Datei wird gar nicht erst angelegt
    writeFileSync(d, mitSaetzen([D('a', randomBytes(3 * BLOCK))], { bytes: 10 }));
    let meist = 0;
    await assert.rejects(einspielen({ datei: d, passwort: PW, ziel: k.ziel, fortschritt: (f) => { meist = Math.max(meist, f.bytes); } }), fehler('BESCHAEDIGT'));
    assert.equal(meist, 0, 'kein Byte der zu grossen Datei wurde geschrieben');
    k.sauber();
    // 100 MiB Nullen hinter einer Datei von 10 Bytes (auf der Platte nur rund 500 KB): nach dem ersten Block ist Schluss
    const viel = mitSaetzen([D('a', Buffer.alloc(100 * BLOCK), 10)], { bytes: 10 });
    const t = Date.now();
    await abgelehnt(viel);
    assert.ok(Date.now() - t < 3000, 'bricht früh ab');
    console.log(`      100 MiB Nullen hinter 10 Bytes (Datei: ${viel.length} Bytes): abgelehnt nach ${Date.now() - t} ms`);
  });

  it('Sätze: Anfang fehlt oder ist kaputt, Ende fehlt, Daten nach dem Ende, unbekannte Art', async () => {
    const roh = (saetze, opt) => selbstgebaut({ saetze, roh: true, ...opt });
    await abgelehnt(roh([E])); // kein G
    await abgelehnt(roh([O('a'), G(), E], { mengen: { ordner: 1 } }));
    await abgelehnt(roh([G(), G(), E]));
    await abgelehnt(roh([G('{kein json'), E]));
    await abgelehnt(roh([G(Buffer.from([0xff, 0xfe])), E]));
    await abgelehnt(roh([Buffer.concat([Buffer.from('G'), u32(2 ** 31), Buffer.from('{}')]), E]));
    await abgelehnt(roh([Buffer.concat([Buffer.from('G'), u32(2 ** 20 + 1), Buffer.alloc(2 ** 20 + 1, 0x20)]), E]));
    await abgelehnt(roh([G()])); // kein E
    await abgelehnt(roh([G(), D('a', 'x')], { mengen: { dateien: 1, bytes: 1 } })); // kein E
    await abgelehnt(roh([G(), E, E]));
    await abgelehnt(roh([G(), E, Buffer.from([0])]));
    await abgelehnt(roh([G(), E, D('../raus', 'x')]));
    await abgelehnt(roh([G(), Buffer.from('X'), E]));
    await abgelehnt(roh([G(), Buffer.from('S'), u16(1), Buffer.from('a'), u16(8), Buffer.from('/etc/pwd'), E])); // «Verknüpfung»: gibt es im Format nicht
    await abgelehnt(roh([G(), Buffer.from('O'), u16(5), Buffer.from('ab')])); // Name abgeschnitten
    await abgelehnt(roh([G(), Buffer.from('D'), u16(1), Buffer.from('a'), Buffer.alloc(3)])); // Grösse abgeschnitten
    await abgelehnt(roh([])); // gar nichts
    // gültiger Inhalt, aber E steht in einem zweiten Block allein hinter einem unvollständigen ersten
    const klar = Buffer.concat([G(), E]);
    await abgelehnt(selbstgebaut({ bloecke: [{ klar: blockKlar(klar.subarray(0, 10)) }, { klar: blockKlar(klar.subarray(10)) }] }));
  });

  it('Blöcke: falsche Art, kaputtes oder aufgeblähtes deflate, falsche Nummer, falsches Schlusszeichen, falsche Länge', async () => {
    const klar = Buffer.concat([G(), D('a', Buffer.alloc(BLOCK, 'abc ')), E]); // gut 1 Block
    const mengen = { dateien: 1, bytes: BLOCK };
    const [b0, b1] = [blockKlar(klar.subarray(0, BLOCK)), blockKlar(klar.subarray(BLOCK))];
    const gut = selbstgebaut({ bloecke: [{ klar: b0 }, { klar: b1 }], mengen });
    const d = neu('zwei-bloecke.rcs');
    writeFileSync(d, gut);
    assert.equal((await pruefen({ datei: d, passwort: PW })).bytes, BLOCK);
    const mitBloecken = (bloecke) => selbstgebaut({ bloecke, mengen });
    const z1 = (daten) => Buffer.concat([Buffer.from([1]), daten]);
    // Art
    await abgelehnt(mitBloecken([{ klar: b0 }, { klar: Buffer.concat([Buffer.from([2]), klar.subarray(BLOCK)]) }]));
    await abgelehnt(mitBloecken([{ klar: Buffer.concat([Buffer.from([0xff]), b0.subarray(1)]) }, { klar: b1 }]));
    // deflate: Müll, abgeschnitten, Müll dahinter, grösser als ein Block (Bombe: 1 GiB Nullen sind gepackt nur 1 MB)
    await abgelehnt(mitBloecken([{ klar: z1(randomBytes(500)) }, { klar: b1 }]));
    await abgelehnt(mitBloecken([{ klar: b0.subarray(0, b0.length - 5) }, { klar: b1 }]));
    await abgelehnt(mitBloecken([{ klar: Buffer.concat([b0, Buffer.from('muell')]) }, { klar: b1 }]));
    await abgelehnt(mitBloecken([{ klar: z1(deflateRawSync(Buffer.alloc(BLOCK + 1, 'abc '))) }, { klar: b1 }]));
    const bombe = z1(deflateRawSync(Buffer.alloc(2 ** 30), { level: 9 }));
    assert.ok(bombe.length < 1.1 * BLOCK);
    const spitze = process.resourceUsage().maxRSS;
    await abgelehnt(mitBloecken([{ klar: bombe }]));
    await abgelehnt(mitBloecken([{ klar: b0 }, { klar: bombe }]));
    assert.ok(process.resourceUsage().maxRSS - spitze < 300 * 1024, `die Bombe wird nicht ausgepackt (Speicherspitze +${Math.round((process.resourceUsage().maxRSS - spitze) / 1024)} MiB)`);
    console.log(`      deflate-Bombe (1 GiB Nullen in ${bombe.length} Bytes): abgelehnt`);
    // Blockgrössen: voller Block zu kurz oder zu lang, leerer Block
    await abgelehnt(mitBloecken([{ klar: blockKlar(klar.subarray(0, BLOCK - 1)) }, { klar: blockKlar(klar.subarray(BLOCK - 1)) }]));
    await abgelehnt(mitBloecken([{ klar: Buffer.concat([Buffer.from([0]), klar.subarray(0, BLOCK + 1)]) }, { klar: blockKlar(klar.subarray(BLOCK + 1)) }]));
    await abgelehnt(mitBloecken([{ klar: b0 }, { klar: b1 }, { klar: Buffer.from([0]) }]));
    const voll = Buffer.concat([G(), D('a', Buffer.alloc(BLOCK - G().length - D('a').length - 1, 'x')), E]); // genau 1 Block
    assert.equal(voll.length, BLOCK);
    await abgelehnt(selbstgebaut({ bloecke: [{ klar: blockKlar(voll) }, { klar: Buffer.from([0]) }], mengen: { dateien: 1, bytes: BLOCK - G().length - D('a').length - 1 } })); // leerer Block am Schluss
    await abgelehnt(mitBloecken([{ klar: b0 }, { klar: Buffer.from([0]) }, { klar: b1 }]));
    await abgelehnt(mitBloecken([{ klar: Buffer.from([0]) }]));
    await abgelehnt(mitBloecken([{ klar: Buffer.alloc(0) }]));
    // Nummer, Schlusszeichen, Schlüssel, Kopf-Bindung
    await abgelehnt(mitBloecken([{ klar: b0, nr: 1 }, { klar: b1, nr: 0 }]));
    await abgelehnt(mitBloecken([{ klar: b0 }, { klar: b1, nr: 2 }]));
    await abgelehnt(mitBloecken([{ klar: b0, letzter: true }, { klar: b1 }]));
    await abgelehnt(mitBloecken([{ klar: b0 }, { klar: b1, letzter: false }]));
    await abgelehnt(mitBloecken([{ klar: b0 }, { klar: b1, aad: Buffer.alloc(32) }]));
    await abgelehnt(mitBloecken([{ klar: b0, schluessel: randomBytes(32) }, { klar: b1 }]));
    // Längenfeld
    for (const laenge of [0, 1, 16, 17, b0.length + 15, b0.length + 17, BLOCK + 18, 2 ** 31, 2 ** 32 - 1]) await abgelehnt(mitBloecken([{ klar: b0, laenge }, { klar: b1 }]), ['BESCHAEDIGT'], false);
  });
});

// ---------- Die Quelle ----------

describe('Quelle: was nicht gesichert wird, und was auffällt', ZEIT, () => {
  /** sichern muss scheitern, und am Ziel bleibt nichts liegen */
  async function gescheitert(q, erwartet, opt = {}) {
    const datei = neu('nie.rcs');
    await assert.rejects(sichern({ ordner: q, datei, passwort: PW, ...opt }), erwartet);
    assert.ok(!existsSync(datei) && !existsSync(`${datei}.teil`), 'keine Datei und kein Rest am Ziel');
  }

  it('Verknüpfungen und Sonderdateien: abgelehnt, nie verfolgt', { skip: !linux }, async () => {
    const fremd = neu('fremd');
    mkdirSync(fremd);
    writeFileSync(join(fremd, 'geheim.txt'), 'nicht für die Sicherung');
    for (const anlegen of [
      (q) => symlinkSync(join(fremd, 'geheim.txt'), join(q, 'base/verknuepfung')),
      (q) => symlinkSync(fremd, join(q, 'pg_tblspc')),
      (q) => symlinkSync('/etc/passwd', join(q, 'base/1/passwd')),
      (q) => symlinkSync('gibt-es-nicht', join(q, 'haengt')),
      (q) => symlinkSync('..', join(q, 'base/hoch')),
      (q) => execFileSync('mkfifo', [join(q, 'base/pipe')]),
    ]) {
      const q = kleinerOrdner();
      anlegen(q);
      await gescheitert(q, fehler('QUELLE'));
    }
    // die Wurzel selbst ist eine Verknüpfung
    const q = kleinerOrdner();
    const verkn = neu('verkn');
    symlinkSync(q, verkn);
    await gescheitert(verkn, fehler('QUELLE'));
    await gescheitert(join(q, 'PG_VERSION'), fehler('QUELLE'));
    await gescheitert(join(q, 'gibt-es-nicht'), { code: 'ENOENT' });
  });

  it('Namen, die sich auf Windows nicht einspielen liessen: schon beim Sichern abgelehnt', { skip: !linux }, async () => {
    for (const name of ['a:b', 'CON', 'nul.txt', 'ende.', 'ende ', 'a\\b', 'a\nb', 'a*b', 'x?']) {
      const q = kleinerOrdner();
      writeFileSync(join(q, 'base', name), 'x');
      await gescheitert(q, fehler('QUELLE'));
    }
    for (const [a, b] of [['Gross', 'gross'], ['ä', 'a\u0308']]) {
      const q = kleinerOrdner();
      writeFileSync(join(q, 'base', a), '1');
      writeFileSync(join(q, 'base', b), '2');
      await gescheitert(q, fehler('QUELLE'));
    }
  });

  it('die Quelle ändert sich während der Sicherung (Datenbank läuft noch): abgelehnt', async () => {
    const offen = offeneDateien();
    for (const aendern of [
      (q) => appendFileSync(join(q, 'z-spaeter'), 'mehr'), // länger
      (q) => truncateSync(join(q, 'z-spaeter'), 10), // kürzer
      (q) => writeFileSync(join(q, 'z-spaeter'), randomBytes(5000)), // gleich lang, anderer Inhalt, neue Zeit
      (q) => unlinkSync(join(q, 'z-spaeter')), // weg
      ...(linux ? [(q) => { unlinkSync(join(q, 'z-spaeter')); symlinkSync('/etc/passwd', join(q, 'z-spaeter')); }] : []), // durch eine Verknüpfung ersetzt
      (q) => { unlinkSync(join(q, 'z-spaeter')); mkdirSync(join(q, 'z-spaeter')); },
      (q) => appendFileSync(join(q, 'a-gross'), 'mehr'), // die Datei, die gerade gelesen wird
    ]) {
      const q = neu('lebt');
      mkdirSync(q);
      writeFileSync(join(q, 'a-gross'), randomBytes(3 * BLOCK));
      writeFileSync(join(q, 'z-spaeter'), randomBytes(5000));
      utimesSync(join(q, 'z-spaeter'), new Date(2020, 0, 1), new Date(2020, 0, 1));
      let einmal = false;
      // Der erste Fortschritt kommt beim ersten gelesenen Stück von «a-gross»
      await gescheitert(q, fehler('QUELLE'), { fortschritt: () => { if (!einmal) { einmal = true; aendern(q); } } });
      assert.ok(einmal);
    }
    assert.equal(offeneDateien(), offen, 'keine Datei bleibt offen');
  });

  it('Ziel: liegt im Ordner, gibt es schon, Ordner fehlt, alter Rest «.teil»', async () => {
    const q = kleinerOrdner();
    await assert.rejects(sichern({ ordner: q, datei: join(q, 'sicherung.rcs'), passwort: PW }), fehler('ZIEL'));
    await assert.rejects(sichern({ ordner: q, datei: join(q, 'base/1/sicherung.rcs'), passwort: PW }), fehler('ZIEL'));
    await assert.rejects(sichern({ ordner: q, datei: q, passwort: PW }), fehler('ZIEL'));
    assert.deepEqual(Object.keys(baum(q)).filter((n) => n.includes('sicherung')), []);
    // vorhandene Datei: bleibt Byte für Byte
    const da = neu('schon-da.rcs');
    writeFileSync(da, 'die alte Sicherung');
    await assert.rejects(sichern({ ordner: q, datei: da, passwort: PW }), fehler('ZIEL'));
    assert.equal(readFileSync(da, 'utf8'), 'die alte Sicherung');
    assert.ok(!existsSync(`${da}.teil`));
    // taucht die Datei erst während der Sicherung auf: auch dann nicht überschrieben
    const rennen = neu('rennen.rcs');
    await assert.rejects(sichern({ ordner: q, datei: rennen, passwort: PW, gepackt: () => writeFileSync(rennen, 'schneller') }), fehler('ZIEL'));
    assert.equal(readFileSync(rennen, 'utf8'), 'schneller');
    assert.ok(!existsSync(`${rennen}.teil`));
    // Zielordner fehlt
    await assert.rejects(sichern({ ordner: q, datei: join(sand, 'gibt-es-nicht', 's.rcs'), passwort: PW }), { code: 'ENOENT' });
    assert.ok(!existsSync(join(sand, 'gibt-es-nicht')));
    // Rest eines früheren Abbruchs stört nicht
    const d = neu('nach-abbruch.rcs');
    writeFileSync(`${d}.teil`, 'halbe Datei von früher');
    await sichern({ ordner: q, datei: d, passwort: PW });
    assert.ok(!existsSync(`${d}.teil`));
    assert.equal((await pruefen({ datei: d, passwort: PW })).dateien, 5);
  });

  it('Abbruch und Fehler unterwegs: nichts bleibt liegen', async () => {
    const q = neu('gross');
    mkdirSync(q);
    writeFileSync(join(q, 'a'), randomBytes(6 * BLOCK));
    const offen = offeneDateien();
    // abbrechen beim Packen
    const ab1 = new AbortController();
    await (async () => { const datei = neu('ab.rcs'); await assert.rejects(sichern({ ordner: q, datei, passwort: PW, signal: ab1.signal, fortschritt: () => ab1.abort() }), { name: 'AbortError' }); assert.ok(!existsSync(datei) && !existsSync(`${datei}.teil`)); })();
    // abbrechen bei der Kontrolle
    const ab2 = new AbortController();
    await (async () => { const datei = neu('ab.rcs'); await assert.rejects(sichern({ ordner: q, datei, passwort: PW, signal: ab2.signal, gepackt: () => ab2.abort() }), { name: 'AbortError' }); assert.ok(!existsSync(datei) && !existsSync(`${datei}.teil`)); })();
    // Fehler in «gepackt» (zum Beispiel: Datenbank startet nicht mehr)
    await (async () => { const datei = neu('ab.rcs'); await assert.rejects(sichern({ ordner: q, datei, passwort: PW, gepackt: async () => { throw new Error('Start misslungen'); } }), /Start misslungen/); assert.ok(!existsSync(datei) && !existsSync(`${datei}.teil`)); })();
    // die frisch geschriebene Datei wird vor der Kontrolle beschädigt (schlechter Datenträger): fällt auf, kein Umbenennen
    await (async () => {
      const datei = neu('ab.rcs');
      await assert.rejects(sichern({ ordner: q, datei, passwort: PW, gepackt: () => { const b = readFileSync(`${datei}.teil`); b[b.length >> 1] ^= 1; writeFileSync(`${datei}.teil`, b); } }), fehler('BESCHAEDIGT'));
      assert.ok(!existsSync(datei) && !existsSync(`${datei}.teil`));
    })();
    // Fehler in der Anzeige stören nicht
    const datei = neu('anzeige.rcs');
    await sichern({ ordner: q, datei, passwort: PW, fortschritt: () => { throw new Error('Fenster ist zu'); } });
    // ungültige Angaben
    await assert.rejects(sichern({ ordner: q, datei: neu('x.rcs'), passwort: PW, meta: { a: { b: 1 } } }), TypeError);
    await assert.rejects(sichern({ ordner: q, datei: neu('x.rcs'), passwort: PW, meta: { a: 'x'.repeat(201) } }), TypeError);
    await assert.rejects(sichern({ ordner: q, datei: neu('x.rcs'), passwort: PW, geheim: { a: 'x'.repeat(2 ** 20) } }), TypeError);

    // einspielen: abbrechen mittendrin, Ziel ist wieder weg
    const k = kaefig();
    const ab3 = new AbortController();
    let gesehen = false;
    await assert.rejects(einspielen({ datei, passwort: PW, ziel: k.ziel, signal: ab3.signal, fortschritt: () => { gesehen = existsSync(k.ziel); ab3.abort(); } }), { name: 'AbortError' });
    assert.ok(gesehen, 'der Ordner war schon angelegt');
    k.sauber();
    assert.equal(offeneDateien(), offen, 'keine Datei bleibt offen');
  });
});

// ---------- Einspielen: das Ziel ----------

describe('Einspielen: das Ziel', ZEIT, () => {
  let datei;
  before(() => { datei = neu('klein.rcs'); writeFileSync(datei, selbstgebaut({ saetze: [O('a'), D('a/b', 'x'), D('c', 'yz')], mengen: { dateien: 2, ordner: 1, bytes: 3 } })); });

  it('Ziel gibt es schon (Ordner, Datei, Verknüpfung): abgelehnt und unberührt', async () => {
    const ziel = neu('schon-da');
    mkdirSync(join(ziel, 'a'), { recursive: true });
    writeFileSync(join(ziel, 'wichtig.txt'), 'bleibt');
    const vorher = baum(ziel);
    await assert.rejects(einspielen({ datei, passwort: PW, ziel }), fehler('ZIEL'));
    assert.deepEqual(baum(ziel), vorher);
    const leer = neu('leer-da');
    mkdirSync(leer);
    await assert.rejects(einspielen({ datei, passwort: PW, ziel: leer }), fehler('ZIEL'));
    assert.ok(existsSync(leer), 'auch ein leerer vorhandener Ordner wird nicht entfernt');
    const dateiZiel = neu('ist-datei');
    writeFileSync(dateiZiel, 'bleibt');
    await assert.rejects(einspielen({ datei, passwort: PW, ziel: dateiZiel }), fehler('ZIEL'));
    assert.equal(readFileSync(dateiZiel, 'utf8'), 'bleibt');
    if (linux) {
      // Verknüpfung am Ziel, die auf einen fremden Ordner zeigt: nichts landet dort
      const fremd = neu('fremd');
      mkdirSync(fremd);
      const verkn = neu('verkn');
      symlinkSync(fremd, verkn);
      await assert.rejects(einspielen({ datei, passwort: PW, ziel: verkn }), fehler('ZIEL'));
      assert.deepEqual(readdirSync(fremd), []);
      const haengt = neu('haengt');
      symlinkSync(join(fremd, 'neu'), haengt);
      await assert.rejects(einspielen({ datei, passwort: PW, ziel: haengt }), fehler('ZIEL'));
      assert.deepEqual(readdirSync(fremd), []);
    }
  });

  it('Ordner über dem Ziel fehlt: Fehler, nichts angelegt', async () => {
    await assert.rejects(einspielen({ datei, passwort: PW, ziel: join(sand, 'fehlt', 'ziel') }), { code: 'ENOENT' });
    assert.ok(!existsSync(join(sand, 'fehlt')));
  });

  // Nur Linux: Windows lässt einen Ordner nicht umbenennen, solange darin eine Datei offen ist
  it('Schreiben misslingt mittendrin: Das Ziel wird wieder entfernt', { skip: !linux }, async () => {
    // Während des Einspielens wird ein Unterordner weggenommen: Die nächste Datei lässt sich nicht anlegen
    const gross = neu('gross.rcs');
    writeFileSync(gross, selbstgebaut({ saetze: [O('a'), D('a/1', Buffer.alloc(3 * BLOCK, 'x')), D('a/2', 'y')], mengen: { dateien: 2, ordner: 1, bytes: 3 * BLOCK + 1 } }));
    const k = kaefig();
    let einmal = false;
    await assert.rejects(einspielen({ datei: gross, passwort: PW, ziel: k.ziel, fortschritt: () => { if (!einmal) { einmal = true; renameSync(join(k.ziel, 'a'), join(k.ziel, 'weg')); } } }), { code: 'ENOENT' });
    assert.ok(einmal);
    k.sauber();
  });

  it('am Schluss: keine Datei ist offen geblieben', () => {
    assert.equal(offeneDateien(), offenAmAnfang);
    assert.deepEqual(readdirSync(sand).filter((n) => n.endsWith('.teil')), []);
  });
});
