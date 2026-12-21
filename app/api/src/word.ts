/* Word-Vorlagen (.docx): Text lesen und Platzhalter {{...}} füllen. Layout, Logo, Kopf- und Fusszeile bleiben unverändert. */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { Problem } from './http';

export const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const MAX_ENTPACKT = 60 * 1024 * 1024;
const TEXTTEIL = /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/;

function entpacken(daten: Buffer): Record<string, Uint8Array> {
  const kaputt = () => new Problem(415, 'Keine gültige Word-Datei', 'Bitte in Word als «Word-Dokument (.docx)» speichern und nochmals hochladen.');
  if (daten.subarray(0, 2).toString('latin1') !== 'PK') throw kaputt();
  let summe = 0;
  let teile: Record<string, Uint8Array>;
  try {
    teile = unzipSync(daten, {
      filter: (f) => {
        summe += f.originalSize;
        if (summe > MAX_ENTPACKT) throw new Problem(413, 'Datei zu gross', 'Die Word-Datei ist entpackt grösser als 60 MB.');
        return true;
      },
    });
  } catch (e) {
    throw e instanceof Problem ? e : kaputt();
  }
  if (!teile['word/document.xml']) throw kaputt();
  if (teile['word/vbaProject.bin']) throw new Problem(415, 'Word-Datei mit Makros', 'Bitte ohne Makros als .docx speichern.');
  return teile;
}

/** Textstücke in Lesereihenfolge; ein Absatzende trennt, damit ein Platzhalter nie über Absätze reicht */
const STUECK = /<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:(?:tab|br)(?: [^>]*)?\/>|<\/w:p>/g;
const PLATZHALTER = /\{\{\s*([\w.]+)\s*\}\}/g;
const xml = (s: string) => s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const roh = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** Reiner Text der Vorlage (Vorschau und Prüfung der Platzhalter) */
export function docxText(daten: Buffer): string {
  const teile = entpacken(daten);
  const namen = Object.keys(teile).filter((n) => TEXTTEIL.test(n)).sort((a, b) => Number(b.includes('header')) - Number(a.includes('header')) || a.localeCompare(b));
  return namen
    .map((n) => [...strFromU8(teile[n]!).matchAll(STUECK)].map((m) => (m[1] !== undefined ? roh(m[1]) : m[0] === '</w:p>' ? '\n' : ' ')).join(''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 50_000);
}

function teilFuellen(quelle: string, werte: Record<string, string>): string {
  const klein = new Map(Object.entries(werte).map(([k, v]) => [k.toLowerCase(), v]));
  // Word teilt einen Platzhalter oft auf mehrere Textstücke auf: im verbundenen Text suchen, dann stückweise ersetzen
  const stuecke = [...quelle.matchAll(STUECK)].map((m) => ({ von: m.index, laenge: m[0].length, text: m[1] ?? null, neu: m[1] ?? '', start: 0 }));
  let ganz = '';
  for (const s of stuecke) {
    s.start = ganz.length;
    ganz += s.text ?? '\n';
  }
  for (const m of [...ganz.matchAll(PLATZHALTER)].reverse()) {
    const wert = klein.get(m[1]!.toLowerCase());
    if (wert === undefined) continue;
    const bis = m.index + m[0].length;
    const betroffen = stuecke.filter((s) => s.text !== null && s.start < bis && s.start + s.text.length > m.index);
    betroffen.forEach((s, i) => {
      const a = Math.max(0, m.index - s.start);
      const b = Math.min(s.text!.length, bis - s.start);
      const ersatz = i === 0 ? xml(wert).split(/\r?\n/).join('</w:t><w:br/><w:t xml:space="preserve">') : '';
      s.neu = s.neu.slice(0, a) + ersatz + s.neu.slice(b);
    });
  }
  let aus = '';
  let pos = 0;
  for (const s of stuecke) {
    if (s.text === null || s.neu === s.text) continue;
    aus += `${quelle.slice(pos, s.von)}<w:t xml:space="preserve">${s.neu}</w:t>`;
    pos = s.von + s.laenge;
  }
  return aus + quelle.slice(pos);
}

/** Vorlage füllen. Unbekannte Platzhalter bleiben sichtbar stehen. */
export function docxFuellen(daten: Buffer, werte: Record<string, string>): Buffer {
  const teile = entpacken(daten);
  for (const n of Object.keys(teile)) if (TEXTTEIL.test(n)) teile[n] = strToU8(teilFuellen(strFromU8(teile[n]!), werte));
  return Buffer.from(zipSync(teile));
}
