/* Tabellen-Export für die Statistik: PDF (pdf-lib), Excel (.xlsx) und Word (.docx) als schlichtes Office Open XML. Kein externer Dienst. */
import { strToU8, zipSync } from 'fflate';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { StatistikErgebnis } from '@crm/shared';
import { chf } from './pdf';

const winAnsi = (s: string) =>
  s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D\u201E]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF\u20AC]/g, '?');
const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');

/** Zelle als Text, wie in der Ansicht */
export function zelleText(e: StatistikErgebnis, i: number, v: string | number | null) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return e.spalten[i]?.art === 'chf' ? chf(v) : String(v);
  return v;
}

export async function tabellePdf(e: StatistikErgebnis, fuss: string, test: boolean): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(winAnsi(e.name));
  pdf.setCreator('Rapport CRM');
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const fett = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [W, H] = [841.89, 595.28]; // A4 quer
  const rand = 36;
  const gr = 8.5;
  const zh = 13;
  const texte = e.zeilen.map((z) => z.map((v, i) => winAnsi(zelleText(e, i, v))));
  const kopf = e.spalten.map((s) => winAnsi(s.label));
  // Spaltenbreiten nach Inhalt, auf Seitenbreite skaliert
  const roh = kopf.map((k, i) => Math.max(fett.widthOfTextAtSize(k, gr), ...texte.slice(0, 300).map((z) => font.widthOfTextAtSize(z[i] ?? '', gr))) + 10);
  const faktor = Math.min(1, (W - 2 * rand) / roh.reduce((a, b) => a + b, 0));
  const breiten = roh.map((b) => b * faktor);
  const kuerzen = (s: string, b: number, f = font) => {
    if (f.widthOfTextAtSize(s, gr) <= b - 6) return s;
    let t = s;
    while (t.length > 1 && f.widthOfTextAtSize(`${t}...`, gr) > b - 6) t = t.slice(0, -1);
    return `${t}...`;
  };

  let seite = pdf.addPage([W, H]);
  let y = H - rand;
  let nrSeite = 0;
  const zeichneZeile = (werte: string[], f = font, grau = false) => {
    if (grau) seite.drawRectangle({ x: rand, y: y - 3, width: W - 2 * rand, height: zh, color: rgb(0.93, 0.93, 0.91) });
    let x = rand;
    werte.forEach((w, i) => {
      const t = kuerzen(w, breiten[i]!, f);
      const rechts = !!e.spalten[i]?.art;
      seite.drawText(t, { x: rechts ? x + breiten[i]! - 4 - f.widthOfTextAtSize(t, gr) : x + 2, y, size: gr, font: f });
      x += breiten[i]!;
    });
    y -= zh;
  };
  const seitenkopf = () => {
    nrSeite++;
    seite.drawText(winAnsi(fuss), { x: rand, y: 20, size: 7.5, font, color: rgb(0.4, 0.4, 0.4) });
    seite.drawText(`Seite ${nrSeite}`, { x: W - rand - 40, y: 20, size: 7.5, font, color: rgb(0.4, 0.4, 0.4) });
    if (test) seite.drawText('TESTDATEN - erfundene Daten', { x: W / 2 - 60, y: 20, size: 7.5, font: fett, color: rgb(0.7, 0.1, 0.1) });
    if (nrSeite === 1) {
      seite.drawText(winAnsi(e.name), { x: rand, y, size: 14, font: fett });
      y -= 18;
      seite.drawText(winAnsi(e.untertitel), { x: rand, y, size: 9, font, color: rgb(0.35, 0.35, 0.35) });
      y -= 22;
    }
    zeichneZeile(kopf, fett, true);
  };
  seitenkopf();
  for (const z of texte) {
    if (y < rand + 10) {
      seite = pdf.addPage([W, H]);
      y = H - rand;
      seitenkopf();
    }
    zeichneZeile(z);
  }
  if (!texte.length) seite.drawText('Keine Daten', { x: rand + 2, y, size: gr, font });
  return Buffer.from(await pdf.save());
}

export function tabelleXlsx(e: StatistikErgebnis): Buffer {
  const spalte = (i: number) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
  const zelle = (r: number, i: number, v: string | number | null, stil = 0) => {
    const ref = `${spalte(i)}${r}`;
    if (v === null || v === undefined || v === '') return '';
    if (typeof v === 'number') return `<c r="${ref}"${e.spalten[i]?.art === 'chf' ? ' s="2"' : ''}><v>${v}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${stil ? ` s="${stil}"` : ''}><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  };
  const zeilen = [
    `<row r="1">${zelle(1, 0, e.name, 1)}</row>`,
    `<row r="2">${zelle(2, 0, e.untertitel)}</row>`,
    `<row r="4">${e.spalten.map((s, i) => zelle(4, i, s.label, 1)).join('')}</row>`,
    ...e.zeilen.map((z, j) => `<row r="${j + 5}">${z.map((v, i) => zelle(j + 5, i, v)).join('')}</row>`),
  ].join('');
  const cols = e.spalten.map((s, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(50, Math.max(10, s.label.length + 4, ...e.zeilen.slice(0, 200).map((z) => String(z[i] ?? '').length + 2)))}" customWidth="1"/>`).join('');
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Auswertung" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    'xl/worksheets/sheet1.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${cols}</cols><sheetData>${zeilen}</sheetData></worksheet>`,
  };
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))));
}

export function tabelleDocx(e: StatistikErgebnis, fuss: string): Buffer {
  const lauf = (t: string, fett = false, gr = 18) => `<w:r><w:rPr>${fett ? '<w:b/>' : ''}<w:sz w:val="${gr}"/></w:rPr><w:t xml:space="preserve">${xml(t)}</w:t></w:r>`;
  const absatz = (inhalt: string, rechts = false) => `<w:p><w:pPr><w:spacing w:after="0"/>${rechts ? '<w:jc w:val="right"/>' : ''}</w:pPr>${inhalt}</w:p>`;
  const zelle = (t: string, i: number, fett = false) => `<w:tc>${fett ? '<w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="EDEDE8"/></w:tcPr>' : ''}${absatz(lauf(t, fett), !!e.spalten[i]?.art)}</w:tc>`;
  const kopf = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${e.spalten.map((s, i) => zelle(s.label, i, true)).join('')}</w:tr>`;
  const zeilen = e.zeilen.map((z) => `<w:tr>${z.map((v, i) => zelle(zelleText(e, i, v), i)).join('')}</w:tr>`).join('');
  const rand = '<w:top w:val="single" w:sz="4" w:color="BBBBBB"/><w:bottom w:val="single" w:sz="4" w:color="BBBBBB"/><w:insideH w:val="single" w:sz="4" w:color="DDDDDD"/>';
  const body = [
    absatz(lauf(e.name, true, 28)),
    absatz(lauf(e.untertitel, false, 18)),
    absatz(''),
    `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${rand}</w:tblBorders></w:tblPr>${kopf}${zeilen}</w:tbl>`,
    absatz(''),
    absatz(lauf(fuss, false, 14)),
    '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>',
  ].join('');
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
  };
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))));
}
