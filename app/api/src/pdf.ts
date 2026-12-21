/* Einfache PDF-Erzeugung (A4, Helvetica) für Dokumente aus Vorlagen. Kein externer Dienst. */
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const OHNE_AKZENT: Record<string, string> = { ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ı: 'i' };
/** Helvetica kennt nur WinAnsi: Buchstaben mit anderen Akzenten ohne Akzent schreiben (č wird c), Rest ersetzen */
export const winAnsi = (s: string) =>
  s
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\t/g, '    ')
    .replace(/[^\n\x20-\x7E\xA0-\xFF\u20AC\u2022\u0160\u0161\u017D\u017E\u0152\u0153\u0178]/g, (c) => {
      const b = OHNE_AKZENT[c] ?? c.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return /^[\x20-\x7E]+$/.test(b) ? b : '?';
    });

export async function textPdf(opt: { titel: string; text: string; fuss: string; test: boolean }): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(winAnsi(opt.titel));
  pdf.setCreator('Rapport CRM');
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const fett = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [W, H] = [595.28, 841.89];
  const rand = 56;
  const breite = W - 2 * rand;
  const gr = 10.5;
  const zeile = 14.5;

  let seite = pdf.addPage([W, H]);
  let y = H - rand;
  const fusszeile = (p: typeof seite) => {
    p.drawText(winAnsi(opt.fuss), { x: rand, y: 30, size: 8, font, color: rgb(0.4, 0.4, 0.4) });
    if (opt.test) p.drawText('TESTDOKUMENT - erfundene Daten', { x: W - rand - 150, y: 30, size: 8, font: fett, color: rgb(0.7, 0.1, 0.1) });
  };
  fusszeile(seite);
  const neueSeite = () => {
    seite = pdf.addPage([W, H]);
    fusszeile(seite);
    y = H - rand;
  };

  seite.drawText(winAnsi(opt.titel), { x: rand, y, size: 15, font: fett });
  y -= 30;

  for (const absatz of winAnsi(opt.text).split('\n')) {
    const woerter = absatz.split(' ');
    let akt = '';
    const raus = (s: string) => {
      if (y < rand + 20) neueSeite();
      seite.drawText(s, { x: rand, y, size: gr, font });
      y -= zeile;
    };
    if (!absatz.trim()) {
      y -= zeile * 0.6;
      continue;
    }
    for (const w of woerter) {
      const versuch = akt ? `${akt} ${w}` : w;
      if (font.widthOfTextAtSize(versuch, gr) > breite && akt) {
        raus(akt);
        akt = w;
      } else akt = versuch;
    }
    if (akt) raus(akt);
  }
  return Buffer.from(await pdf.save());
}

/** {{schluessel}} ersetzen; unbekannte Platzhalter bleiben sichtbar als [schluessel] */
export const fuellen = (vorlage: string, werte: Record<string, string>) =>
  vorlage.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, k: string) => (k in werte ? werte[k]! : `[${k}]`));

export const chf = (x: number | null | undefined) =>
  x === null || x === undefined ? '' : x.toLocaleString('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const datumCh = (iso: string | null | undefined) => {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
};
