/* ============================================================
   Kurzprofil als PDF: Text des Kurzprofils auf dem hochgeladenen
   Briefpapier (PDF) oder mit dem Logo (Bild), unten der Kontakt
   der gewählten Personalberaterin bzw. des Personalberaters.
   pdf-lib wird erst bei Bedarf geladen.
   ============================================================ */
import type { Candidate, KurzprofilVorlage, Settings, User } from '@/types';
import { fullName } from '@/domain/format';
import { getFile, TEMPLATE_FILE_ID } from './filestore';

const MM = 72 / 25.4;
const A4 = { w: 595.28, h: 841.89 };

export interface KurzprofilPdfInput {
  candidate: Candidate;
  text: string;
  anonym: boolean;
  berater: User | null;
  settings: Settings;
}

export function kurzprofilFileName(c: Candidate, anonym: boolean): string {
  const base = anonym ? c.nr : `${c.vorname}_${c.nachname}`;
  return `Kurzprofil_${base.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '_')}.pdf`;
}

/** Zeichen, die die Standardschrift (WinAnsi) nicht kennt, ersetzen */
const WIN_ANSI_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
function safe(s: string): string {
  let out = '';
  for (const ch of s) {
    const code = ch.codePointAt(0)!;
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_ANSI_EXTRA.includes(ch)) out += ch;
    else if (ch === '\t') out += '    ';
    else {
      const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      out += base && base.codePointAt(0)! < 0x7f ? base : '?';
    }
  }
  return out;
}

export async function buildKurzprofilPdf({ candidate: c, text, anonym, berater, settings }: KurzprofilPdfInput): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.setTitle(`Kurzprofil ${anonym ? c.nr : fullName(c)}`);
  doc.setAuthor(settings.firmenname);
  doc.setCreator('PersoCRM');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.06, 0.09, 0.16);
  const grey = rgb(0.39, 0.45, 0.55);

  const vorlage: KurzprofilVorlage | null = settings.kurzprofilVorlage ?? null;
  const datei = vorlage ? await getFile(TEMPLATE_FILE_ID) : null;
  const bytes = datei ? new Uint8Array(await datei.blob.arrayBuffer()) : null;

  // Briefpapier oder Logo vorbereiten
  let background: Awaited<ReturnType<typeof doc.embedPdf>>[number] | null = null;
  let logo: Awaited<ReturnType<typeof doc.embedPng>> | null = null;
  if (vorlage && bytes) {
    if (vorlage.typ === 'pdf') [background] = await doc.embedPdf(bytes, [0]);
    else logo = datei!.type === 'image/jpeg' ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
  }

  const left = 20 * MM;
  const right = A4.w - 20 * MM;
  const width = right - left;
  const mitVorlage = !!(background || logo);
  const top = A4.h - (mitVorlage && vorlage ? vorlage.obenMm : 30) * MM;
  const bottom = (mitVorlage && vorlage ? vorlage.untenMm : 20) * MM;

  const pages: ReturnType<typeof doc.addPage>[] = [];
  let page!: ReturnType<typeof doc.addPage>;
  let y = 0;

  const newPage = () => {
    page = doc.addPage([A4.w, A4.h]);
    pages.push(page);
    if (background) page.drawPage(background, { x: 0, y: 0, width: A4.w, height: A4.h });
    if (logo) {
      const scale = Math.min((60 * MM) / logo.width, (18 * MM) / logo.height);
      page.drawImage(logo, { x: left, y: A4.h - 15 * MM - logo.height * scale, width: logo.width * scale, height: logo.height * scale });
    }
    if (!mitVorlage) {
      page.drawText(safe(settings.firmenname), { x: left, y: A4.h - 18 * MM, size: 13, font: bold, color: ink });
      page.drawLine({ start: { x: left, y: A4.h - 21 * MM }, end: { x: right, y: A4.h - 21 * MM }, thickness: 0.6, color: grey });
    }
    y = top;
  };

  const wrap = (s: string, f: typeof font, size: number, max: number): string[] => {
    const words = safe(s).split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (f.widthOfTextAtSize(next, size) <= max) line = next;
      else {
        if (line) lines.push(line);
        line = w;
      }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  };

  const write = (s: string, opts: { size?: number; f?: typeof font; color?: typeof ink; indent?: number; gap?: number; bullet?: boolean } = {}) => {
    const size = opts.size ?? 10;
    const f = opts.f ?? font;
    const lh = size * 1.42;
    const indent = opts.indent ?? 0;
    const lines = wrap(s, f, size, width - indent);
    lines.forEach((ln, i) => {
      if (y - lh < bottom) newPage();
      y -= lh;
      if (opts.bullet && i === 0) page.drawText('•', { x: left + indent - 9, y, size, font: f, color: opts.color ?? ink });
      page.drawText(ln, { x: left + indent, y, size, font: f, color: opts.color ?? ink });
    });
    y -= opts.gap ?? 0;
  };

  newPage();
  write('Kurzprofil', { size: 18, f: bold, gap: 2 });
  write(anonym ? `${c.nr}${c.beruf ? ` · ${c.beruf}` : ''}` : `${fullName(c)}${c.beruf ? ` · ${c.beruf}` : ''}`, { size: 11, color: grey, gap: 10 });

  const lines = text.replace(/\r/g, '').split('\n');
  lines.forEach((raw, i) => {
    const line = raw.trimEnd();
    if (!line.trim()) {
      y -= 6;
      return;
    }
    const bulletMatch = line.match(/^\s*[•\-*–]\s+(.*)$/);
    if (bulletMatch) return write(bulletMatch[1], { indent: 12, bullet: true });
    const next = lines[i + 1]?.trim() ?? '';
    const prevEmpty = i === 0 || !lines[i - 1].trim();
    const heading = prevEmpty && !!next && line.length <= 40 && !/[.:,;]$/.test(line);
    if (heading) {
      if (y - 30 < bottom) newPage();
      write(line, { size: 11.5, f: bold, gap: 1 });
    } else write(line);
  });

  // Kontakt der Personalberaterin / des Personalberaters
  const kontakt = [berater?.name, berater?.email, settings.telefon, settings.firmenname].filter(Boolean) as string[];
  if (kontakt.length) {
    if (y - 80 < bottom) newPage();
    y -= 16;
    page.drawLine({ start: { x: left, y }, end: { x: right, y }, thickness: 0.5, color: grey });
    y -= 4;
    write('Ihr Kontakt', { size: 10.5, f: bold });
    write(kontakt.join('  ·  '), { size: 10 });
    write('Vertraulich – nur für den Empfänger bestimmt.', { size: 8.5, color: grey });
  }

  pages.forEach((p, i) => {
    if (pages.length > 1) p.drawText(`${i + 1}/${pages.length}`, { x: right - 20, y: bottom - 14, size: 8, font, color: grey });
  });

  const out = await doc.save();
  return new Blob([out as BlobPart], { type: 'application/pdf' });
}
