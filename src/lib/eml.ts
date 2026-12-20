/* ============================================================
   E-Mail-Entwurf als .eml-Datei (RFC 5322 / MIME) mit Anhängen.
   «X-Unsent: 1» lässt Outlook und Apple Mail die Datei als
   unversendeten Entwurf öffnen. mailto: kann keine Anhänge.
   ============================================================ */

export interface EmlAttachment {
  name: string;
  type: string;
  data: Uint8Array;
}

export interface EmlInput {
  to: string;
  subject: string;
  text: string;
  attachments: EmlAttachment[];
}

const CRLF = '\r\n';

/** Zeilenumbrüche aus Kopfzeilen entfernen (keine Header-Injection) */
const oneLine = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const wrap76 = (b64: string) => b64.replace(/.{1,76}/g, (m) => m + CRLF).trimEnd();
const utf8 = (s: string) => new TextEncoder().encode(s);
const isAscii = (s: string) => /^[\x20-\x7e]*$/.test(s);

/** RFC 2047: Betreff mit Umlauten */
export function encodeHeader(s: string): string {
  const v = oneLine(s);
  return isAscii(v) ? v : `=?UTF-8?B?${bytesToBase64(utf8(v))}?=`;
}

/** RFC 2231: Dateiname mit Umlauten, plus ASCII-Ersatz für alte Programme */
function filenameParams(name: string): string {
  const clean = oneLine(name).replace(/["\\]/g, '_');
  const ascii = clean.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '_');
  if (isAscii(clean)) return `filename="${clean}"`;
  return `filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(clean).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
}

export function buildEml({ to, subject, text, attachments }: EmlInput, boundary = `----=_PersoCRM_${Math.random().toString(36).slice(2)}`): string {
  const head = [
    `To: ${oneLine(to)}`,
    `Subject: ${encodeHeader(subject)}`,
    'X-Unsent: 1',
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
  ];
  const parts = [
    [`Content-Type: text/plain; charset=UTF-8`, 'Content-Transfer-Encoding: base64', '', wrap76(bytesToBase64(utf8(text.replace(/\r?\n/g, CRLF))))].join(CRLF),
    ...attachments.map((a) =>
      [
        `Content-Type: ${oneLine(a.type || 'application/octet-stream')}; ${filenameParams(a.name).replace('filename', 'name')}`,
        `Content-Disposition: attachment; ${filenameParams(a.name)}`,
        'Content-Transfer-Encoding: base64',
        '',
        wrap76(bytesToBase64(a.data)),
      ].join(CRLF),
    ),
  ];
  return head.join(CRLF) + CRLF + CRLF + parts.map((p) => `--${boundary}${CRLF}${p}`).join(CRLF) + `${CRLF}--${boundary}--${CRLF}`;
}
