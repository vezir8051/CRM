// Sicherung: EINE verschlüsselte Datei mit einem ganzen Ordner (Datenbank) und den Geheimnissen dazu.
// Nur Node-Bausteine, kein Electron. Der Ordner muss ruhen (Datenbank gestoppt): Es ist eine kalte Kopie.
//
// Aufbau der Datei:
//   «Rapport CRM Sicherung\n»
//   Kopf    eine Zeile JSON, ohne Passwort lesbar: Salz, Mengen, Angaben (meta)
//   Siegel  32 Bytes HMAC-SHA-256 über alles davor. Stimmt es, dann stimmt das Passwort und der Kopf ist echt.
//   Blöcke  je [4 Bytes Länge][Inhalt, mit AES-256-GCM verschlüsselt][16 Bytes Siegel]
//           Nonce = Blocknummer + 1 Byte «letzter Block». Das Kopf-Siegel ist in jedem Block mitgeprüft (AAD).
//           Inhalt eines Blocks: 1 Byte (0 = roh, 1 = mit deflate gepackt) + höchstens 1 MiB Daten.
//   Die Daten aller Blöcke hintereinander sind Sätze: «G» Geheimnisse, «O» Ordner, «D» Datei (Grösse + Bytes), «E» Ende.
//
// Darum Blöcke und nicht ein einziges Siegel am Schluss: AES-GCM gibt entschlüsselte Daten heraus, bevor das Siegel
// geprüft ist. Hier wird jeder Block zuerst geprüft und erst dann entpackt und weitergegeben. Abschneiden, Anhängen,
// Vertauschen, Wiederholen und Weglassen von Blöcken fällt auf, weil Nummer und «letzter Block» im Nonce stecken.
// Jeder Block wird für sich gepackt: Ein Block braucht beim Entpacken nie mehr als 1 MiB Speicher.
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, rename, rm, stat, statfs } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { deflateRaw, inflateRaw } from 'node:zlib';

const MAGIE = Buffer.from('Rapport CRM Sicherung\n');
const KOPF_MAX = 16 * 1024; // Bytes, die JSON-Zeile
const BLOCK = 1024 * 1024;
const SIEGEL = 16;
const SCRYPT_N = 2 ** 17; // 128 MiB Arbeitsspeicher pro Versuch
export const PASSWORT_MIN = 12;
const PFAD_MAX = 1024; // Bytes, ganzer Pfad im Ordner
const NAME_MAX = 255; // Bytes, ein Name
const TIEFE_MAX = 64;
const GEHEIM_MAX = 1024 * 1024;
const EINTRAEGE_MAX = 2_000_000;
const LESE_STUECK = 256 * 1024;
const PROBE = 16 * 1024;
const RESERVE = 64 * 1024 * 1024; // so viel Platz muss beim Einspielen über den Daten frei bleiben
const WEG = { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }; // Windows gibt Dateien manchmal spät frei (Virenscanner)

const gibtEs = (pfad) => lstat(pfad).then(() => true, () => false);
const packen = promisify(deflateRaw);
const entpacken = promisify(inflateRaw);

/** Fehler mit Kennung: PASSWORT, PASSWORT_KURZ, PASSWORT_ZEICHEN, FORMAT, BESCHAEDIGT, QUELLE, ZIEL, PLATZ */
export class SicherungFehler extends Error {
  constructor(code, text, cause) {
    super(text, cause ? { cause } : undefined);
    this.name = 'SicherungFehler';
    this.code = code;
  }
}
const kaputt = (was) => new SicherungFehler('BESCHAEDIGT', `Die Sicherung ist beschädigt oder wurde verändert (${was}).`);

// ---------- Namen und Pfade ----------

// Reservierte Namen von Windows (auch mit Endung, zum Beispiel NUL.txt)
const RESERVIERT = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)$/i;
// Steuerzeichen und was Windows in Namen nicht kennt. Der Doppelpunkt wäre dort ein Laufwerk oder ein zweiter Datenstrom.
const VERBOTEN = /[\u0000-\u001f\u007f<>:"/\\|?*]/;
const STEUERZEICHEN = /[\u0000-\u001f\u007f]/;

/** Ein Pfad im Behälter: Namen mit «/» getrennt. Wirft, wenn er auf Windows oder Linux nicht sicher anzulegen ist. */
function pfadPruefen(rel, fehler) {
  const nein = (grund) => fehler(`${grund}: «${String(rel).slice(0, 80).replace(/[^\x20-\x7e\u00a0-\uffff]/g, '?')}»`);
  if (typeof rel !== 'string' || !rel || !rel.isWellFormed()) throw nein('ungültiger Name');
  if (Buffer.byteLength(rel) > PFAD_MAX) throw nein('Pfad zu lang');
  const teile = rel.split('/');
  if (teile.length > TIEFE_MAX) throw nein('zu tief verschachtelt');
  for (const name of teile) {
    if (!name || name === '.' || name === '..') throw nein('ungültiger Pfad');
    if (VERBOTEN.test(name)) throw nein('Zeichen im Namen nicht erlaubt');
    if (/[. ]$/.test(name)) throw nein('Name endet mit Punkt oder Leerzeichen');
    if (RESERVIERT.test(name.split('.')[0].trimEnd())) throw nein('Name ist auf Windows reserviert');
    if (Buffer.byteLength(name) > NAME_MAX) throw nein('Name zu lang');
  }
  return teile;
}

/** Windows unterscheidet Gross und Klein nicht: «A» und «a» wären dort dieselbe Datei. Danach wird auch sortiert. */
const gleich = (name) => name.normalize('NFC').toLowerCase();

/** Angaben im Kopf: flach und klein. Ohne Passwort lesbar, darum nichts Vertrauliches. */
function metaPruefen(meta, fehler) {
  if (meta === null || typeof meta !== 'object' || Array.isArray(meta)) throw fehler('Angaben fehlen');
  const eintraege = Object.entries(meta);
  if (eintraege.length > 20) throw fehler('zu viele Angaben');
  for (const [k, v] of eintraege) {
    const ok = v === null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 200);
    if (k.length > 40 || k === '__proto__' || !ok) throw fehler(`Angabe «${k.slice(0, 40)}» nicht erlaubt`);
  }
  return { ...meta };
}

// ---------- Kopf und Schlüssel ----------

const ganz = (x, min, max) => Number.isSafeInteger(x) && x >= min && x <= max;

/** Liest und prüft den Anfang der Datei. Bis das Siegel geprüft ist, sind das fremde Daten: darum enge Grenzen. */
async function kopfLesen(fh) {
  const anfang = Buffer.alloc(MAGIE.length + KOPF_MAX + 32);
  let da = 0;
  for (let n; da < anfang.length && (n = (await fh.read(anfang, da, anfang.length - da, da)).bytesRead) > 0;) da += n;
  if (da < MAGIE.length || !anfang.subarray(0, MAGIE.length).equals(MAGIE)) {
    throw new SicherungFehler('FORMAT', 'Das ist keine Sicherung von Rapport CRM.');
  }
  const ende = anfang.subarray(0, Math.min(da, MAGIE.length + KOPF_MAX)).indexOf(0x0a, MAGIE.length);
  if (ende < 0 || da < ende + 1 + 32) throw kaputt('Kopf unvollständig');
  let k;
  try { k = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(anfang.subarray(MAGIE.length, ende))); } catch { throw kaputt('Kopf unlesbar'); }
  if (k === null || typeof k !== 'object' || k.format !== 'rapport-crm-sicherung' || !ganz(k.version, 1, 1e6)) throw kaputt('Kopf unlesbar');
  if (k.version > 1) throw new SicherungFehler('FORMAT', 'Diese Sicherung stammt von einer neueren Version von Rapport CRM. Bitte das Programm aktualisieren.');
  const f = k.kdf ?? {};
  const salz = typeof f.salz === 'string' && f.salz.length === 44 ? Buffer.from(f.salz, 'base64') : null;
  // N nach oben begrenzt: Ein veränderter Kopf darf nicht beliebig viel Speicher und Zeit verlangen (2^20 = 1 GiB)
  const ok = f.art === 'scrypt' && ganz(f.N, 2 ** 10, 2 ** 20) && Number.isInteger(Math.log2(f.N)) && f.r === 8 && f.p === 1 && salz?.length === 32
    && k.chiffre === 'aes-256-gcm' && k.block === BLOCK
    && ganz(k.dateien, 0, EINTRAEGE_MAX) && ganz(k.ordner, 0, EINTRAEGE_MAX) && ganz(k.bytes, 0, 2 ** 50);
  if (!ok) throw kaputt('Kopf ungültig');
  return {
    kopf: { N: f.N, salz, dateien: k.dateien, ordner: k.ordner, bytes: k.bytes, meta: metaPruefen(k.meta, kaputt) },
    roh: anfang.subarray(0, ende + 1), // darüber geht das Siegel
    siegel: anfang.subarray(ende + 1, ende + 33),
    ab: ende + 33, // hier beginnen die Blöcke
  };
}

/** Passwort → zwei Schlüssel (Kopf-Siegel, Daten). scrypt macht jeden Versuch teuer: Rechenzeit und 128 MiB Speicher.
 *  Die zwei Schlüssel sind getrennte HKDF-Ableitungen: Das Siegel im Kopf verrät nichts über den Daten-Schlüssel. */
function ableiten(passwort, salz, N) {
  if (typeof passwort !== 'string') throw new TypeError('passwort fehlt');
  // scrypt beginnt mit HMAC, und HMAC füllt kurze Schlüssel mit Null-Bytes auf: «abc» und «abc\0» wären dasselbe Passwort
  if (STEUERZEICHEN.test(passwort)) throw new SicherungFehler('PASSWORT', 'Das Passwort stimmt nicht.');
  // NFC: dasselbe Passwort ergibt auf jedem Computer dieselben Bytes (ä als ein oder als zwei Zeichen)
  const pw = Buffer.from(passwort.normalize('NFC'), 'utf8');
  return new Promise((ok, fehler) => {
    // maxmem: Node erlaubt sonst nur 32 MiB, das reicht nicht einmal für N = 2^15
    scrypt(pw, salz, 32, { N, r: 8, p: 1, maxmem: 256 * N * 8 }, (e, haupt) => {
      pw.fill(0);
      if (e) return fehler(e);
      const teil = (zweck) => Buffer.from(hkdfSync('sha256', haupt, salz, `rapport-crm-sicherung/1/${zweck}`, 32));
      const s = { kopf: teil('kopf'), daten: teil('daten') };
      haupt.fill(0);
      return ok(s);
    });
  });
}
const vergessen = (s) => { s?.kopf.fill(0); s?.daten.fill(0); };

function nonce(nr, letzter) {
  const n = Buffer.alloc(12); // der Schlüssel gilt nur für diese eine Datei (eigenes Salz): Zählen genügt
  n.writeUInt32BE(nr, 7);
  n[11] = letzter ? 1 : 0;
  return n;
}

/** Windows: Hält ein Virenscanner eine Datei gerade fest, kurz warten und nochmals */
async function zaeh(tun) {
  for (let i = 0; ; i++) {
    try { return await tun(); } catch (e) {
      if (process.platform !== 'win32' || i >= 40 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      await new Promise((r) => { setTimeout(r, 250); });
    }
  }
}

async function ganzSchreiben(fh, b) {
  for (let ab = 0; ab < b.length;) ab += (await fh.write(b, ab, b.length - ab)).bytesWritten;
}

const melder = (fortschritt, phase, gesamt) => {
  let zuletzt = 0;
  return (bytes, fertig = false) => {
    if (!fortschritt || (!fertig && Date.now() - zuletzt < 200)) return;
    zuletzt = Date.now();
    try { fortschritt({ phase, bytes, gesamt }); } catch { /* die Anzeige darf die Sicherung nicht stören */ }
  };
};

// ---------- Schreiben ----------

const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; };

/** Liste aller Ordner und Dateien, immer in derselben Reihenfolge: Ordner vor seinem Inhalt, Namen sortiert */
async function erfassen(wurzel) {
  const quelle = (text) => new SicherungFehler('QUELLE', `Der Ordner lässt sich so nicht sichern (${text}).`);
  if (!(await lstat(wurzel)).isDirectory()) throw quelle('kein Ordner');
  const liste = [];
  const gehe = async (abs, rel) => {
    const namen = (await readdir(abs)).map((name) => [gleich(name), name]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    for (const [i, [key, name]] of namen.entries()) {
      const r = rel ? `${rel}/${name}` : name;
      pfadPruefen(r, quelle);
      if (i && namen[i - 1][0] === key) throw quelle(`zwei Namen, die sich nur in Gross und Klein unterscheiden: «${r}»`);
      if (liste.length >= EINTRAEGE_MAX) throw quelle('zu viele Dateien');
      const pfad = join(abs, name);
      const s = await lstat(pfad); // lstat: einer Verknüpfung wird nie gefolgt
      if (s.isDirectory()) { liste.push({ rel: r, pfad, ordner: true }); await gehe(pfad, r); }
      else if (s.isFile()) liste.push({ rel: r, pfad, ordner: false, groesse: s.size, mtime: s.mtimeMs });
      // Verknüpfung (auch Windows-Junction), Gerät, Pipe: nie mitnehmen und nie stillschweigend auslassen
      else throw quelle(`«${r}» ist eine Verknüpfung oder keine gewöhnliche Datei`);
    }
  };
  await gehe(wurzel, '');
  return liste;
}

/** Der Strom der Sätze. Es ist immer nur eine Datei offen, und nie eine ganze Datei im Speicher. */
async function* saetze(liste, geheim, melden) {
  yield Buffer.concat([Buffer.from('G'), u32(geheim.length), geheim]);
  let bytes = 0;
  for (const e of liste) {
    const name = Buffer.from(e.rel);
    if (e.ordner) { yield Buffer.concat([Buffer.from('O'), u16(name.length), name]); continue; }
    yield Buffer.concat([Buffer.from('D'), u16(name.length), name, u64(e.groesse)]);
    const anders = () => new SicherungFehler('QUELLE', `Die Datei «${e.rel}» hat sich während der Sicherung geändert. Läuft die Datenbank noch?`);
    const fh = await zaeh(() => open(e.pfad, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))).catch((x) => {
      throw ['ENOENT', 'ELOOP'].includes(x.code) ? anders() : x; // verschwunden oder inzwischen eine Verknüpfung
    });
    try {
      const vorher = await fh.stat();
      if (!vorher.isFile() || vorher.size !== e.groesse || vorher.mtimeMs !== e.mtime) throw anders();
      for (let rest = e.groesse; rest > 0;) {
        const stueck = Buffer.allocUnsafe(Math.min(LESE_STUECK, rest));
        const { bytesRead } = await fh.read(stueck, 0, stueck.length, null);
        if (!bytesRead) throw anders(); // kürzer geworden
        rest -= bytesRead;
        melden(bytes += bytesRead);
        yield stueck.subarray(0, bytesRead);
      }
      const nachher = await fh.stat();
      if (nachher.size !== e.groesse || nachher.mtimeMs !== e.mtime) throw anders();
    } finally {
      await fh.close();
    }
  }
  yield Buffer.from('E');
}

/** Sätze → gepackte, versiegelte Blöcke in die Datei. Jeder Block wartet, bis der vorige geschrieben ist. */
async function bloeckeSchreiben(fh, klar, schluessel, aad, signal) {
  const puffer = Buffer.allocUnsafe(BLOCK);
  let voll = 0;
  let nr = 0;
  const block = async (letzter) => {
    signal?.throwIfAborted();
    if (nr >= 2 ** 32) throw new SicherungFehler('QUELLE', 'Die Daten sind zu gross für eine Sicherung.');
    const roh = puffer.subarray(0, voll);
    // Packen mit Stufe 1: schnell, Datenbankdateien werden trotzdem viel kleiner. Zuerst eine Probe vom Anfang:
    // Was sich nicht packen lässt (Verschlüsseltes, PDF, Bilder), bleibt roh. Das spart dort fast die ganze Rechenzeit.
    const probe = roh.subarray(0, PROBE);
    const lohnt = voll <= PROBE || (await packen(probe, { level: 1 })).length < 0.9 * PROBE;
    const klein = lohnt ? await packen(roh, { level: 1 }) : roh;
    const [art, inhalt] = klein.length < voll ? [1, klein] : [0, roh];
    const c = createCipheriv('aes-256-gcm', schluessel, nonce(nr++, letzter), { authTagLength: SIEGEL });
    c.setAAD(aad);
    const teile = [c.update(Buffer.from([art])), c.update(inhalt), c.final(), c.getAuthTag()];
    await ganzSchreiben(fh, Buffer.concat([u32(1 + inhalt.length + SIEGEL), ...teile]));
  };
  for await (const stueck of klar) {
    for (let ab = 0; ab < stueck.length;) {
      // Ein voller Block geht erst hinaus, wenn noch etwas folgt: so ist der letzte sicher als letzter markiert
      if (voll === BLOCK) { await block(false); voll = 0; }
      const n = Math.min(BLOCK - voll, stueck.length - ab);
      stueck.copy(puffer, voll, ab, ab + n);
      voll += n;
      ab += n;
    }
  }
  await block(true);
}

/**
 * Packt den Ordner mit allem darin (auch leere Ordner) und die Geheimnisse in EINE verschlüsselte Datei.
 * Schreibt zuerst «datei.teil», liest sie zur Kontrolle ganz zurück und gibt ihr erst dann den richtigen Namen.
 * Geht etwas schief, bleibt nichts liegen. Eine vorhandene Datei wird nie überschrieben.
 *   meta:        flache Angaben für den Kopf (Datum, Version, Server). OHNE Passwort lesbar: nichts Vertrauliches.
 *   gepackt:     wird gerufen, sobald der Ordner fertig gelesen und die Datei geschrieben ist. Ab dann darf die
 *                Datenbank wieder starten, die Kontrolle läuft danach. Ein Fehler darin bricht die Sicherung ab.
 *   fortschritt: ({ phase: 'packen' | 'pruefen', bytes, gesamt })
 *   signal:      AbortSignal zum Abbrechen
 */
export async function sichern({ ordner, datei, passwort, geheim = {}, meta = {}, fortschritt, gepackt, signal }) {
  if (typeof passwort !== 'string' || [...passwort.normalize('NFC')].length < PASSWORT_MIN) {
    throw new SicherungFehler('PASSWORT_KURZ', `Das Passwort braucht mindestens ${PASSWORT_MIN} Zeichen.`);
  }
  if (STEUERZEICHEN.test(passwort)) throw new SicherungFehler('PASSWORT_ZEICHEN', 'Das Passwort enthält ein unsichtbares Zeichen (zum Beispiel einen Zeilenumbruch).');
  const quelle = resolve(ordner);
  const ziel = resolve(datei);
  const teil = `${ziel}.teil`;
  if (ziel === quelle || ziel.startsWith(quelle + sep)) throw new SicherungFehler('ZIEL', 'Die Sicherung darf nicht im Ordner liegen, der gesichert wird.');
  const schonDa = () => new SicherungFehler('ZIEL', 'Am Ziel gibt es schon eine Datei mit diesem Namen.');
  if (await gibtEs(ziel)) throw schonDa();
  const angaben = metaPruefen(meta, (t) => new TypeError(`meta: ${t}`));
  const geheimBytes = Buffer.from(JSON.stringify(geheim));
  if (geheimBytes.length > GEHEIM_MAX) throw new TypeError('geheim ist zu gross');

  const liste = await erfassen(quelle);
  const mengen = {
    dateien: liste.filter((e) => !e.ordner).length,
    ordner: liste.filter((e) => e.ordner).length,
    bytes: liste.reduce((s, e) => s + (e.groesse ?? 0), 0),
  };
  const salz = randomBytes(32);
  const kopfRoh = Buffer.concat([MAGIE, Buffer.from(`${JSON.stringify({
    format: 'rapport-crm-sicherung', version: 1,
    kdf: { art: 'scrypt', N: SCRYPT_N, r: 8, p: 1, salz: salz.toString('base64') },
    chiffre: 'aes-256-gcm', block: BLOCK, ...mengen, meta: angaben,
  })}\n`)]);
  if (kopfRoh.length > MAGIE.length + KOPF_MAX) throw new TypeError('meta ist zu gross');

  await rm(teil, WEG); // Rest eines früheren Abbruchs
  let s;
  try {
    s = await ableiten(passwort, salz, SCRYPT_N);
    const siegel = createHmac('sha256', s.kopf).update(kopfRoh).digest();
    const melden = melder(fortschritt, 'packen', mengen.bytes);
    const fh = await open(teil, 'wx', 0o600);
    try {
      await ganzSchreiben(fh, Buffer.concat([kopfRoh, siegel]));
      await bloeckeSchreiben(fh, saetze(liste, geheimBytes, melden), s.daten, siegel, signal);
      await fh.sync(); // wirklich auf dem Datenträger, bevor die Datei ihren richtigen Namen bekommt
    } finally {
      await fh.close();
    }
    melden(mengen.bytes, true);
    await gepackt?.();
    // Kontrolle: die fertige Datei lesen, mit dem Passwort neu aufschliessen, jeden Block prüfen und alles zählen
    const p = await pruefen({ datei: teil, passwort, fortschritt, signal });
    if (p.dateien !== mengen.dateien || p.ordner !== mengen.ordner || p.bytes !== mengen.bytes) throw kaputt('Kontrolle nach dem Schreiben');
    if (await gibtEs(ziel)) throw schonDa();
    await zaeh(() => rename(teil, ziel));
    return { datei: ziel, groesse: (await stat(ziel)).size, ...mengen };
  } catch (e) {
    await rm(teil, WEG).catch(() => {});
    if (e?.code === 'ENOSPC') throw new SicherungFehler('PLATZ', 'Am Ziel ist zu wenig Platz für die Sicherung.', e);
    throw e;
  } finally {
    vergessen(s);
  }
}

// ---------- Lesen ----------

/** Blöcke aus der Datei → Daten. Ein Block wird erst entpackt und weitergegeben, wenn sein Siegel stimmt. */
async function* bloeckeLesen(fh, ab, groesse, schluessel, aad, signal) {
  let pos = ab;
  const lies = async (n) => {
    const b = Buffer.allocUnsafe(n);
    for (let da = 0; da < n;) {
      const { bytesRead } = await fh.read(b, da, n - da, pos + da);
      if (!bytesRead) throw kaputt('Datei unvollständig');
      da += bytesRead;
    }
    pos += n;
    return b;
  };
  for (let nr = 0; ; nr++) {
    signal?.throwIfAborted();
    if (nr >= 2 ** 32 || groesse - pos < 4 + 1 + SIEGEL) throw kaputt('Datei unvollständig');
    const n = (await lies(4)).readUInt32BE();
    // Die Länge ist hier noch ungeprüft: nie mehr lesen als ein Block gross sein kann und als die Datei hergibt
    if (n < 1 + SIEGEL || n > 1 + BLOCK + SIEGEL || n > groesse - pos) throw kaputt('Blocklänge');
    const roh = await lies(n);
    const letzter = pos === groesse; // danach ist die Datei zu Ende
    const d = createDecipheriv('aes-256-gcm', schluessel, nonce(nr, letzter), { authTagLength: SIEGEL });
    d.setAAD(aad);
    d.setAuthTag(roh.subarray(n - SIEGEL));
    const klar = d.update(roh.subarray(0, n - SIEGEL));
    try { d.final(); } catch { klar.fill(0); throw kaputt(`Block ${nr + 1}`); }
    // Ab hier stammt der Block von jemandem, der das Passwort kennt. Trotzdem eng prüfen (doppelter Boden).
    let daten = klar.subarray(1);
    if (klar[0] === 1) {
      try { daten = await entpacken(daten, { maxOutputLength: BLOCK, rejectGarbageAfterEnd: true }); } catch { throw kaputt(`Block ${nr + 1} lässt sich nicht entpacken`); }
    } else if (klar[0] !== 0) throw kaputt('Blockart');
    // Jeder Block ausser dem letzten ist genau voll, und ein leerer Block kommt nur in einer leeren Datei vor
    if (daten.length > BLOCK || (!letzter && daten.length !== BLOCK) || (nr > 0 && !daten.length)) throw kaputt('Blockgrösse');
    yield daten;
    if (letzter) return;
  }
}

/** Holt genau so viele Bytes aus den Blöcken, wie verlangt sind */
class Leser {
  #it; #rest = Buffer.alloc(0); #aus = false;
  constructor(bloecke) { this.#it = bloecke; }
  async #mehr() {
    while (!this.#aus) {
      const { value, done } = await this.#it.next();
      if (done) this.#aus = true;
      else if (value.length) { this.#rest = value; return true; }
    }
    return false;
  }
  /** Die nächsten n Bytes in Stücken */
  async* strecke(n) {
    for (let fehlt = n; fehlt > 0;) {
      if (!this.#rest.length && !await this.#mehr()) throw kaputt('Inhalt endet zu früh');
      const b = this.#rest.subarray(0, fehlt);
      this.#rest = this.#rest.subarray(b.length);
      fehlt -= b.length;
      yield b;
    }
  }
  /** Die nächsten n Bytes am Stück (nur für kleine Felder) */
  async genau(n) {
    const teile = [];
    for await (const b of this.strecke(n)) teile.push(b);
    return teile.length === 1 ? teile[0] : Buffer.concat(teile, n);
  }
  async amEnde() { return !this.#rest.length && !await this.#mehr(); }
}

/** Liest die Sätze und reicht sie an die Senke. Prüft alles, auch wenn die Blöcke schon echt sind (doppelter Boden). */
async function auspacken(leser, k, senke, melden) {
  if ((await leser.genau(1))[0] !== 0x47) throw kaputt('Anfang fehlt'); // G
  const laenge = (await leser.genau(4)).readUInt32BE();
  if (laenge > GEHEIM_MAX) throw kaputt('Anfang zu gross');
  let geheim;
  try { geheim = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await leser.genau(laenge))); } catch { throw kaputt('Anfang unlesbar'); }
  await senke.beginn?.(); // Passwort, Kopf und erster Block sind geprüft

  // Die Sätze müssen in derselben Reihenfolge kommen, wie sichern() sie schreibt: Ordner vor seinem Inhalt, Namen in
  // jedem Ordner aufsteigend. Damit kann kein Name doppelt kommen und kein Ordner fehlen, ohne dass es auffällt.
  const offen = [{ pfad: '', zuletzt: null }]; // der Weg von der Wurzel zum Ordner, in dem wir gerade sind
  let dateien = 0;
  let ordner = 0;
  let bytes = 0;
  for (;;) {
    const art = (await leser.genau(1))[0];
    if (art === 0x45) break; // E
    if (art !== 0x4f && art !== 0x44) throw kaputt('unbekannter Satz'); // O, D
    const n = (await leser.genau(2)).readUInt16BE();
    if (n < 1 || n > PFAD_MAX) throw kaputt('Pfad zu lang');
    let rel;
    try { rel = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await leser.genau(n)); } catch { throw kaputt('Name unlesbar'); }
    const teile = pfadPruefen(rel, kaputt);
    const schnitt = rel.lastIndexOf('/');
    const eltern = rel.slice(0, Math.max(0, schnitt));
    while (offen.at(-1).pfad !== eltern) {
      offen.pop();
      if (!offen.length) throw kaputt('Ordner fehlt oder falsche Reihenfolge');
    }
    const key = gleich(rel.slice(schnitt + 1));
    if (offen.at(-1).zuletzt !== null && key <= offen.at(-1).zuletzt) throw kaputt('Name doppelt oder falsche Reihenfolge');
    offen.at(-1).zuletzt = key;
    if (art === 0x4f) {
      if (++ordner > k.ordner) throw kaputt('mehr Ordner als angegeben');
      offen.push({ pfad: rel, zuletzt: null });
      await senke.ordner?.(teile);
      continue;
    }
    const gross = (await leser.genau(8)).readBigUInt64BE();
    // Nie mehr schreiben, als der Kopf angibt: so füllt auch eine präparierte Datei den Datenträger nicht
    if (++dateien > k.dateien || gross > BigInt(k.bytes - bytes)) throw kaputt('mehr Daten als angegeben');
    const anfang = bytes;
    const inhalt = leser.strecke(Number(gross));
    if (senke.datei) await senke.datei(teile, inhalt, (m) => melden(anfang + m));
    else for await (const b of inhalt) melden(bytes += b.length);
    bytes = anfang + Number(gross);
  }
  if (dateien !== k.dateien || ordner !== k.ordner || bytes !== k.bytes) throw kaputt('Mengen stimmen nicht');
  if (!await leser.amEnde()) throw kaputt('Daten nach dem Ende');
  melden(bytes, true);
  return { meta: k.meta, geheim, dateien, ordner, bytes };
}

async function lesen({ datei, passwort, senke, fortschritt, phase, signal }) {
  const fh = await zaeh(() => open(datei, 'r'));
  let s;
  let bloecke;
  try {
    const { kopf: k, roh, siegel, ab } = await kopfLesen(fh);
    s = await ableiten(passwort, k.salz, k.N);
    if (!timingSafeEqual(createHmac('sha256', s.kopf).update(roh).digest(), siegel)) {
      throw new SicherungFehler('PASSWORT', 'Das Passwort stimmt nicht. (Oder der Anfang der Datei ist beschädigt.)');
    }
    await senke.platz?.(k.bytes);
    bloecke = bloeckeLesen(fh, ab, (await fh.stat()).size, s.daten, siegel, signal);
    return await auspacken(new Leser(bloecke), k, senke, melder(fortschritt, phase, k.bytes));
  } finally {
    await bloecke?.return().catch(() => {});
    vergessen(s);
    await fh.close();
  }
}

/** Liest die ganze Sicherung, entschlüsselt und prüft alles. Schreibt nichts. */
export async function pruefen({ datei, passwort, fortschritt, signal }) {
  const { meta, dateien, ordner, bytes } = await lesen({ datei, passwort, senke: {}, fortschritt, phase: 'pruefen', signal });
  return { meta, dateien, ordner, bytes };
}

/** Nur der Kopf, ohne Passwort: Angaben (Datum, Version, Server …) und Mengen.
 *  UNGEPRÜFT: Jeder kann diese Zeile ändern. Nur zum Anzeigen (als Text), nie für Entscheide. */
export async function kopf(datei) {
  const fh = await open(datei, 'r');
  try {
    const { meta, dateien, ordner, bytes } = (await kopfLesen(fh)).kopf;
    return { meta, dateien, ordner, bytes };
  } finally {
    await fh.close();
  }
}

/** Schnelle Antwort, ob das Passwort passt. Liest nur den Kopf: «true» heisst auch, dass der Kopf echt ist.
 *  Sagt nichts darüber, ob der Rest der Datei heil ist (dafür pruefen). */
export async function passwortStimmt({ datei, passwort }) {
  const fh = await open(datei, 'r');
  let s;
  try {
    const { kopf: k, roh, siegel } = await kopfLesen(fh);
    s = await ableiten(passwort, k.salz, k.N);
    return timingSafeEqual(createHmac('sha256', s.kopf).update(roh).digest(), siegel);
  } catch (e) {
    if (e?.code === 'PASSWORT') return false;
    throw e;
  } finally {
    vergessen(s);
    await fh.close();
  }
}

/**
 * Packt die Sicherung in den NEUEN Ordner «ziel» aus (es darf ihn noch nicht geben, der Ordner darüber muss da sein).
 * Bei JEDEM Fehler wird «ziel» wieder entfernt. Geschrieben wird nur in «ziel».
 * Ordner bekommen die Rechte 0700, Dateien 0600 (das verlangt PostgreSQL unter Linux; Windows kennt das nicht).
 * Zurück: { meta, geheim, dateien, ordner, bytes }. Erst dann ist der Ordner vollständig und echt.
 */
export async function einspielen({ datei, passwort, ziel, fortschritt, signal }) {
  const wurzel = resolve(ziel);
  let angelegt = false;
  const innen = (teile) => {
    const p = join(wurzel, ...teile);
    if (!p.startsWith(wurzel + sep)) throw kaputt('Pfad verlässt den Ordner'); // kann nach pfadPruefen nicht vorkommen
    return p;
  };
  const senke = {
    async platz(bytes) {
      const frei = await statfs(dirname(wurzel)).then((f) => f.bavail * f.bsize, () => Infinity);
      if (frei < bytes + RESERVE) throw new SicherungFehler('PLATZ', 'Auf dem Datenträger ist zu wenig Platz, um die Sicherung einzuspielen.');
    },
    async beginn() {
      // Erst jetzt entsteht der Ordner. Ohne «recursive»: Gibt es ihn schon, ist das ein Fehler, und er bleibt unberührt.
      try { await mkdir(wurzel, { mode: 0o700 }); } catch (e) {
        if (e.code === 'EEXIST') throw new SicherungFehler('ZIEL', 'Den Ordner für das Einspielen gibt es schon.', e);
        throw e;
      }
      angelegt = true;
    },
    ordner: (teile) => mkdir(innen(teile), { mode: 0o700 }),
    async datei(teile, inhalt, melden) {
      const fh = await zaeh(() => open(innen(teile), 'wx', 0o600)); // «wx»: nie eine vorhandene Datei, nie über eine Verknüpfung
      try {
        let n = 0;
        for await (const b of inhalt) {
          await ganzSchreiben(fh, b);
          melden(n += b.length);
        }
        await fh.sync();
      } finally {
        await fh.close();
      }
    },
  };
  try {
    return await lesen({ datei, passwort, senke, fortschritt, phase: 'einspielen', signal });
  } catch (e) {
    if (angelegt) {
      await rm(wurzel, WEG).catch((x) => { e.message += ` Der unvollständige Ordner «${wurzel}» liess sich nicht entfernen (${x.code ?? x.message}).`; });
    }
    if (e?.code === 'ENOSPC') throw new SicherungFehler('PLATZ', 'Auf dem Datenträger ist zu wenig Platz, um die Sicherung einzuspielen.', e);
    throw e;
  }
}
