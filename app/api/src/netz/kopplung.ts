/* Verschlüsselte Verbindung im Büronetz (Desktop-Programm): gemeinsamer Teil und Client-Seite.
   TLS 1.2 mit einem eigenen Schlüssel pro PC (ECDHE-PSK-CHACHA20-POLY1305): ohne Zertifikate. Beide Seiten weisen sich
   mit dem Schlüssel aus, der Server weiss dadurch auch, welcher PC es ist. Ein neuer PC wird einmal mit einem Code
   verbunden: Der Code (nach scrypt) ist dann der Schlüssel für genau diesen einen Aufbau.
   Diese Datei braucht nur node:crypto und node:tls: Hauptprogramm, Programm-Server und die schnellen Tests laden sie direkt. */
import { hkdfSync, randomInt, scrypt } from 'node:crypto';
import { connect, type TLSSocket } from 'node:tls';

/** TLS 1.3 kann in diesem Electron keine vorab geteilten Schlüssel: darum fest 1.2 mit diesem einen Verfahren */
export const TLS_WAHL = { ciphers: 'ECDHE-PSK-CHACHA20-POLY1305', minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2' } as const;
/** Nummer eines verbundenen PCs (UUID) */
export const KENNUNG = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const CODE_LAENGE = 10;
export const CODE_MINUTEN = 10;
export const MAX_PCS = 50;
const ZEICHEN = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // 32 Zeichen, ohne I, L, O, U (leicht zu verwechseln)

/** Neuer Code: 10 Zeichen = 50 Bit Zufall */
export const codeNeu = (): string => Array.from({ length: CODE_LAENGE }, () => ZEICHEN[randomInt(32)]).join('');
/** Anzeige «K7QM3-XTD9P» */
export const codeZeigen = (code: string): string => `${code.slice(0, 5)}-${code.slice(5)}`;
/** Eingabe aufräumen: gross schreiben, O wird 0, I und L werden 1, Leerzeichen und Strich weg. null = Form stimmt nicht. */
export function codeNormal(text: unknown): string | null {
  const c = String(text ?? '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[\s-]/g, '');
  return c.length === CODE_LAENGE && [...c].every((z) => ZEICHEN.includes(z)) ? c : null;
}
/** Schlüssel aus dem Code. scrypt macht jedes Raten teuer (ein falscher Server könnte sonst Codes durchprobieren). */
export const codeSchluessel = (code: string): Promise<Buffer> => new Promise((ok, fehler) => {
  scrypt(code, 'rapport-crm/kopplung/1', 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? fehler(e) : ok(k)));
});
/** Schlüssel eines PCs: aus dem Geheimnis des Servers und der Nummer des PCs. Der Server muss so keine Schlüssel speichern. */
export const pcSchluessel = (geheim: Buffer, id: string): Buffer => Buffer.from(hkdfSync('sha256', geheim, Buffer.from(id, 'utf8'), 'rapport-crm/pc/1', 32));

export type Stand = 'ok' | 'weg' | 'unbekannt' | 'fremd';
/** Was ein Fehler beim Aufbau bedeutet: «unbekannt» = der Server kennt diesen PC nicht (TLS-Warnung «unknown psk identity»),
 *  «fremd» = dort antwortet etwas, das sich nicht als unser Server ausweisen kann, «weg» = niemand da. */
export function standVon(fehler: unknown): Exclude<Stand, 'ok'> {
  const c = String((fehler as { code?: unknown } | null)?.code ?? '');
  if (/UNKNOWN_PSK_IDENTITY/.test(c)) return 'unbekannt';
  if (/^ERR_SSL_/.test(c)) return 'fremd';
  return 'weg';
}

export interface Ziel { host: string; port: number; pc: string; schluessel: Buffer }
/** TLS-Verbindung als PC. Daten erst nach 'secureConnect' senden: Vorher darf kein Byte hinaus.
 *  Nach einem Fehler an diesem Socket nie getProtocol(), getSession() oder isSessionReused() aufrufen (Absturz in Electrons Node). */
export const tunnel = ({ host, port, pc, schluessel }: Ziel): TLSSocket => connect({
  host, port, ...TLS_WAHL,
  checkServerIdentity: () => undefined, // es gibt kein Zertifikat: Der Server weist sich mit dem Schlüssel aus
  pskCallback: () => ({ psk: schluessel, identity: pc }),
});

/** Kennt der Server unter dieser Adresse diesen PC? Der Aufbau gelingt nur, wenn beide denselben Schlüssel haben. */
export function handschlag({ host, port, pc, schluessel, ms = 4000 }: Ziel & { ms?: number }): Promise<{ stand: Stand; code: string }> {
  return new Promise((ok) => {
    const s = tunnel({ host, port, pc, schluessel });
    let fertig = false;
    const ende = (stand: Stand, code = '') => { if (fertig) return; fertig = true; clearTimeout(zeit); s.destroy(); ok({ stand, code }); };
    const zeit = setTimeout(() => ende('weg', 'Zeit'), ms);
    s.once('secureConnect', () => ende('ok'));
    s.once('error', (e: NodeJS.ErrnoException) => ende(standVon(e), String(e.code ?? '')));
    s.once('close', () => ende('weg', 'zu'));
  });
}

export type KopplungFehler = 'kein-code' | 'code' | 'weg' | 'voll' | 'version' | 'abbruch';
export type KopplungAntwort = { pc: string; schluessel: Buffer; server: { id: string; name: string } } | { fehler: KopplungFehler; code?: string };
/** Einmalige Kopplung mit dem Code. Gelingt der Aufbau, kennen beide Seiten den Code: Der Server ist echt, der PC berechtigt.
 *  Auf dieser Verbindung kommt nur die Nummer und der Schlüssel des PCs zurück. */
export async function koppeln({ host, port, code, name, ms = 8000 }: { host: string; port: number; code: string; name: string; ms?: number }): Promise<KopplungAntwort> {
  const psk = await codeSchluessel(code);
  return new Promise((ok) => {
    const s = tunnel({ host, port, pc: 'neu', schluessel: psk });
    let fertig = false;
    let text = '';
    const ende = (wert: KopplungAntwort) => { if (fertig) return; fertig = true; clearTimeout(zeit); s.destroy(); ok(wert); };
    const zeit = setTimeout(() => ende({ fehler: 'weg', code: 'Zeit' }), ms);
    s.once('secureConnect', () => { s.write(`${JSON.stringify({ v: 1, name })}\n`); });
    s.on('data', (d: Buffer) => {
      text += d.toString('utf8');
      if (text.length > 2048) return ende({ fehler: 'abbruch' });
      if (!text.includes('\n')) return undefined;
      try {
        const a = JSON.parse(text.slice(0, text.indexOf('\n'))) as { ok?: unknown; grund?: unknown; pc?: unknown; schluessel?: unknown; server?: { id?: unknown; name?: unknown } };
        if (a.ok !== true) return ende({ fehler: (['kein-code', 'voll', 'version'] as const).find((g) => g === a.grund) ?? 'abbruch' });
        const k = Buffer.from(String(a.schluessel), 'base64');
        if (typeof a.pc !== 'string' || !KENNUNG.test(a.pc) || k.length !== 32 || typeof a.server?.id !== 'string' || !KENNUNG.test(a.server.id)) return ende({ fehler: 'abbruch' });
        return ende({ pc: a.pc, schluessel: k, server: { id: a.server.id, name: String(a.server.name ?? '').slice(0, 60) } });
      } catch {
        return ende({ fehler: 'abbruch' });
      }
    });
    // «unknown identity» = am Server ist kein Code offen. Anderer TLS-Fehler = der Code stimmt nicht (oder es ist das falsche Gerät).
    s.once('error', (e: NodeJS.ErrnoException) => { const st = standVon(e); ende({ fehler: st === 'unbekannt' ? 'kein-code' : st === 'fremd' ? 'code' : 'weg', code: String(e.code ?? '') }); });
    s.once('close', () => ende({ fehler: 'abbruch', code: 'zu' }));
  });
}
