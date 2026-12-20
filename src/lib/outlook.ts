/* ============================================================
   Outlook-Anbindung über Microsoft Graph (delegiert, nur das
   eigene Postfach). Es wird ein ENTWURF angelegt – gesendet wird
   von der Person selbst in Outlook. Kein Geheimnis im Code:
   die Client-ID der App-Registrierung ist öffentlich.
   Quellen (geprüft 20.12.2026): learn.microsoft.com/graph
   user-post-messages, message-post-attachments,
   outlook-large-attachments.
   ============================================================ */
import type { IPublicClientApplication } from '@azure/msal-browser';
import type { OutlookConfig } from '@/types';
import { bytesToBase64, type EmlAttachment } from './eml';

const GRAPH = 'https://graph.microsoft.com/v1.0';
/** Nur Entwürfe lesen/schreiben – kein Mail.Send */
export const OUTLOOK_SCOPES = ['Mail.ReadWrite'];
/** Unter 3 MB direkt, darüber Upload in Teilen (bis 150 MB) */
export const DIRECT_LIMIT = 3 * 1024 * 1024;
export const MAX_ATTACHMENT = 150 * 1024 * 1024;
const CHUNK = 3 * 1024 * 1024;

export const outlookRedirectUri = () => `${window.location.origin}/auth.html`;

let cached: { key: string; app: Promise<IPublicClientApplication> } | null = null;

function getApp(cfg: OutlookConfig): Promise<IPublicClientApplication> {
  const key = `${cfg.clientId}|${cfg.tenant}`;
  if (cached?.key !== key) {
    cached = {
      key,
      app: import('@azure/msal-browser').then((m) =>
        m.createStandardPublicClientApplication({
          auth: { clientId: cfg.clientId.trim(), authority: `https://login.microsoftonline.com/${cfg.tenant.trim() || 'common'}`, redirectUri: outlookRedirectUri() },
          cache: { cacheLocation: 'sessionStorage' },
        }),
      ),
    };
  }
  return cached.app;
}

/** Angemeldetes Konto (E-Mail) oder null */
export async function outlookAccount(cfg: OutlookConfig): Promise<string | null> {
  const app = await getApp(cfg);
  return app.getAllAccounts()[0]?.username ?? null;
}

/**
 * Token holen: still, sonst Anmeldefenster. Muss direkt aus einem Klick
 * aufgerufen werden, sonst blockiert der Browser das Fenster.
 */
export async function outlookToken(cfg: OutlookConfig): Promise<{ token: string; account: string }> {
  const app = await getApp(cfg);
  const account = app.getAllAccounts()[0];
  if (account) {
    try {
      const r = await app.acquireTokenSilent({ scopes: OUTLOOK_SCOPES, account });
      return { token: r.accessToken, account: r.account.username };
    } catch {
      /* abgelaufen → Anmeldefenster */
    }
  }
  const r = await app.acquireTokenPopup({ scopes: OUTLOOK_SCOPES, prompt: account ? undefined : 'select_account', redirectUri: outlookRedirectUri() });
  return { token: r.accessToken, account: r.account.username };
}

export async function outlookSignOut(cfg: OutlookConfig): Promise<void> {
  const app = await getApp(cfg);
  await app.clearCache();
  cached = null;
}

export interface OutlookDraftInput {
  to: string;
  subject: string;
  text: string;
  attachments: EmlAttachment[];
}

export class GraphError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function fail(res: Response, schritt: string): Promise<never> {
  let detail = '';
  try {
    detail = ((await res.json()) as { error?: { message?: string } }).error?.message ?? '';
  } catch {
    /* keine JSON-Antwort */
  }
  throw new GraphError(res.status, `${schritt} fehlgeschlagen (${res.status})${detail ? `: ${detail}` : ''}`);
}

/** Empfängerliste aus «a@x.ch; b@y.ch» */
export const splitRecipients = (to: string) => to.split(/[;,]/).map((s) => s.trim()).filter(Boolean);

/** Legt den Entwurf mit Anhängen an und gibt den Link zu Outlook im Web zurück */
export async function createOutlookDraft(input: OutlookDraftInput, token: string, f: typeof fetch = fetch): Promise<{ id: string; webLink: string }> {
  const zuGross = input.attachments.find((a) => a.data.byteLength > MAX_ATTACHMENT);
  if (zuGross) throw new Error(`«${zuGross.name}» ist grösser als 150 MB`);
  const json = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const res = await f(`${GRAPH}/me/messages`, {
    method: 'POST',
    headers: json,
    body: JSON.stringify({
      subject: input.subject,
      body: { contentType: 'Text', content: input.text },
      toRecipients: splitRecipients(input.to).map((address) => ({ emailAddress: { address } })),
    }),
  });
  if (!res.ok) await fail(res, 'Entwurf anlegen');
  const draft = (await res.json()) as { id: string; webLink?: string };
  const base = `${GRAPH}/me/messages/${encodeURIComponent(draft.id)}`;

  try {
    for (const a of input.attachments) {
      if (a.data.byteLength < DIRECT_LIMIT) {
        const r = await f(`${base}/attachments`, {
          method: 'POST',
          headers: json,
          body: JSON.stringify({ '@odata.type': '#microsoft.graph.fileAttachment', name: a.name, contentType: a.type || 'application/octet-stream', contentBytes: bytesToBase64(a.data) }),
        });
        if (!r.ok) await fail(r, `Anhang «${a.name}»`);
      } else {
        const s = await f(`${base}/attachments/createUploadSession`, {
          method: 'POST',
          headers: json,
          body: JSON.stringify({ AttachmentItem: { attachmentType: 'file', name: a.name, size: a.data.byteLength } }),
        });
        if (!s.ok) await fail(s, `Upload «${a.name}» starten`);
        const { uploadUrl } = (await s.json()) as { uploadUrl: string };
        const total = a.data.byteLength;
        for (let start = 0; start < total; start += CHUNK) {
          const end = Math.min(start + CHUNK, total);
          // Die Upload-Adresse ist vorab berechtigt: bewusst OHNE Authorization-Kopfzeile
          const r = await f(uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/octet-stream', 'Content-Range': `bytes ${start}-${end - 1}/${total}` },
            body: a.data.subarray(start, end) as BodyInit,
          });
          if (!r.ok) await fail(r, `Upload «${a.name}»`);
        }
      }
    }
  } catch (e) {
    // Keinen halben Entwurf ohne Anhänge im Postfach zurücklassen
    await f(base, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }).catch(() => undefined);
    throw e;
  }
  return { id: draft.id, webLink: draft.webLink ?? 'https://outlook.office.com/mail/drafts' };
}
