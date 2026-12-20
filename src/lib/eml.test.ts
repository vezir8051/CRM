import { describe, expect, it } from 'vitest';
import { buildEml, encodeHeader } from './eml';

const decode = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s+/g, '')), (c) => c.charCodeAt(0)));

describe('buildEml', () => {
  const eml = buildEml(
    { to: 'kunde@example.ch\r\nBcc: boese@example.com', subject: 'Vorschlag: Maurer EFZ – Zürich', text: 'Grüezi\nZeile 2', attachments: [{ name: 'Kurzprofil_Müller.pdf', type: 'application/pdf', data: new Uint8Array([37, 80, 68, 70]) }] },
    'B',
  );

  it('ist ein unversendeter Entwurf mit CRLF', () => {
    expect(eml).toContain('X-Unsent: 1\r\n');
    expect(eml.endsWith('--B--\r\n')).toBe(true);
  });

  it('verhindert Header-Injection', () => {
    expect(eml).not.toMatch(/\r\nBcc:/);
  });

  it('kodiert Betreff, Text und Dateiname', () => {
    expect(eml).toContain(`Subject: ${encodeHeader('Vorschlag: Maurer EFZ – Zürich')}`);
    const textB64 = eml.split('Content-Transfer-Encoding: base64\r\n\r\n')[1].split('\r\n--B')[0];
    expect(decode(textB64)).toBe('Grüezi\r\nZeile 2');
    expect(eml).toContain("filename*=UTF-8''Kurzprofil_M%C3%BCller.pdf");
    expect(eml).toContain('filename="Kurzprofil_Muller.pdf"');
    expect(eml).toContain('JVBERg==');
  });
});
