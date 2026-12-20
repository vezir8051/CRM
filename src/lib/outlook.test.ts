import { describe, expect, it } from 'vitest';
import { createOutlookDraft, DIRECT_LIMIT, splitRecipients } from './outlook';

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };

function fakeGraph(failOn?: (c: Call) => boolean) {
  const calls: Call[] = [];
  const f = (async (url: string, init: RequestInit) => {
    const c: Call = { url, method: init.method ?? 'GET', headers: init.headers as Record<string, string>, body: init.body };
    calls.push(c);
    if (failOn?.(c)) return new Response(JSON.stringify({ error: { message: 'kaputt' } }), { status: 500 });
    if (url.endsWith('/me/messages')) return new Response(JSON.stringify({ id: 'ID=1', webLink: 'https://outlook.example/draft' }), { status: 201 });
    if (url.endsWith('/createUploadSession')) return new Response(JSON.stringify({ uploadUrl: 'https://upload.example/session' }), { status: 201 });
    return new Response('{}', { status: init.method === 'DELETE' ? 204 : 201 });
  }) as unknown as typeof fetch;
  return { calls, f };
}

const klein = { name: 'Kurzprofil.pdf', type: 'application/pdf', data: new Uint8Array([1, 2, 3]) };
const gross = { name: 'Zeugnis.pdf', type: 'application/pdf', data: new Uint8Array(DIRECT_LIMIT * 2 + 10) };

describe('createOutlookDraft', () => {
  it('legt Entwurf an und hängt kleine Datei direkt an', async () => {
    const { calls, f } = fakeGraph();
    const r = await createOutlookDraft({ to: 'a@x.ch; b@y.ch', subject: 'S', text: 'T', attachments: [klein] }, 'TOKEN', f);
    expect(r.webLink).toBe('https://outlook.example/draft');
    expect(calls.map((c) => c.method)).toEqual(['POST', 'POST']);
    const draft = JSON.parse(calls[0].body as string);
    expect(draft.toRecipients).toHaveLength(2);
    expect(draft.body.contentType).toBe('Text');
    expect(calls[1].url).toContain('/me/messages/ID%3D1/attachments');
    expect(JSON.parse(calls[1].body as string).contentBytes).toBe('AQID');
    // Es wird nie gesendet
    expect(calls.some((c) => /\/send$|sendMail/.test(c.url))).toBe(false);
  });

  it('lädt grosse Datei in Teilen ohne Authorization hoch', async () => {
    const { calls, f } = fakeGraph();
    await createOutlookDraft({ to: 'a@x.ch', subject: 'S', text: 'T', attachments: [gross] }, 'TOKEN', f);
    const puts = calls.filter((c) => c.method === 'PUT');
    expect(puts).toHaveLength(3);
    expect(puts.every((c) => !('Authorization' in c.headers))).toBe(true);
    const total = gross.data.byteLength;
    expect(puts[0].headers['Content-Range']).toBe(`bytes 0-${DIRECT_LIMIT - 1}/${total}`);
    expect(puts[2].headers['Content-Range']).toBe(`bytes ${DIRECT_LIMIT * 2}-${total - 1}/${total}`);
  });

  it('löscht den Entwurf, wenn ein Anhang scheitert', async () => {
    const { calls, f } = fakeGraph((c) => c.url.endsWith('/attachments'));
    await expect(createOutlookDraft({ to: 'a@x.ch', subject: 'S', text: 'T', attachments: [klein] }, 'TOKEN', f)).rejects.toThrow(/Anhang «Kurzprofil.pdf» fehlgeschlagen \(500\): kaputt/);
    expect(calls.at(-1)?.method).toBe('DELETE');
  });

  it('trennt Empfänger', () => {
    expect(splitRecipients(' a@x.ch ,b@y.ch;; ')).toEqual(['a@x.ch', 'b@y.ch']);
  });
});
