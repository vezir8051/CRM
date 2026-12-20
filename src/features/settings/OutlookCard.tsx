import { useEffect, useState } from 'react';
import { Copy, LogIn, LogOut } from 'lucide-react';
import { useData } from '@/store/data';
import { toast } from '@/store/ui';
import { copyToClipboard } from '@/lib/download';
import { outlookAccount, outlookRedirectUri, outlookSignOut, outlookToken } from '@/lib/outlook';
import { Button, Card, CardBody, CardHeader, Field, FormGrid, Input } from '@/components/ui';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Einrichtung der Outlook-Anbindung: Vorschläge landen als Entwurf im eigenen Postfach */
export function OutlookCard({ readOnly }: { readOnly: boolean }) {
  const cfg = useData((s) => s.settings.outlook ?? null);
  const updateSettings = useData((s) => s.updateSettings);
  const [clientId, setClientId] = useState(cfg?.clientId ?? '');
  const [tenant, setTenant] = useState(cfg?.tenant ?? 'organizations');
  const [account, setAccount] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!cfg) return setAccount(null);
    let alive = true;
    outlookAccount(cfg).then((a) => alive && setAccount(a)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [cfg]);

  const idError = clientId && !GUID.test(clientId.trim()) ? 'Format: 00000000-0000-0000-0000-000000000000' : undefined;
  const dirty = clientId.trim() !== (cfg?.clientId ?? '') || tenant.trim() !== (cfg?.tenant ?? 'organizations');

  const save = () => {
    updateSettings({ outlook: clientId.trim() ? { clientId: clientId.trim(), tenant: tenant.trim() || 'organizations' } : null });
    toast.success(clientId.trim() ? 'Outlook-Anbindung gespeichert' : 'Outlook-Anbindung entfernt');
  };

  const connect = async () => {
    if (!cfg) return;
    setBusy(true);
    try {
      const r = await outlookToken(cfg);
      setAccount(r.account);
      toast.success(`Verbunden als ${r.account}`);
    } catch (e) {
      toast.error(`Anmeldung fehlgeschlagen: ${e instanceof Error ? e.message.slice(0, 160) : 'unbekannt'}`);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (!cfg) return;
    await outlookSignOut(cfg).catch(() => undefined);
    setAccount(null);
    toast.success('Von Outlook getrennt');
  };

  return (
    <Card className="mt-5">
      <CardHeader title="Outlook-Anbindung" subtitle="Vorschläge landen mit Anhängen als Entwurf im eigenen Outlook-Postfach. Gesendet wird in Outlook." />
      <CardBody className="space-y-4">
        <fieldset disabled={readOnly}>
          <FormGrid>
            <Field label="Anwendungs-ID (Client)" error={idError} hint="Aus der App-Registrierung in Microsoft Entra. Kein Geheimnis.">
              <Input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="00000000-0000-0000-0000-000000000000" spellCheck={false} autoComplete="off" />
            </Field>
            <Field label="Verzeichnis-ID (Mandant)" hint="Mandanten-ID der Firma, oder «organizations» / «common»">
              <Input value={tenant} onChange={(e) => setTenant(e.target.value)} spellCheck={false} autoComplete="off" />
            </Field>
          </FormGrid>
        </fieldset>
        <div className="rounded-xl border border-line bg-surface-2 p-3 text-[12.5px] leading-relaxed">
          <p className="font-semibold">Einmalige Einrichtung in Microsoft Entra (entra.microsoft.com)</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-muted">
            <li>App-Registrierungen › Neue Registrierung, Name z. B. «PersoCRM».</li>
            <li>Plattform «Single-Page-Anwendung» mit dieser Umleitungs-URI hinzufügen:</li>
          </ol>
          <div className="mt-1.5 flex items-center gap-2 pl-5">
            <code className="min-w-0 break-all rounded-md bg-surface px-2 py-1 text-[12px]">{outlookRedirectUri()}</code>
            <Button size="sm" icon={<Copy size={13} />} onClick={async () => toast[(await copyToClipboard(outlookRedirectUri())) ? 'success' : 'error']('Umleitungs-URI kopiert')}>
              Kopieren
            </Button>
          </div>
          <ol start={3} className="mt-1.5 list-decimal space-y-0.5 pl-5 text-muted">
            <li>API-Berechtigungen › Microsoft Graph › Delegiert › «Mail.ReadWrite». Kein «Mail.Send» nötig.</li>
            <li>Anwendungs-ID und Verzeichnis-ID von der Übersichtsseite hier eintragen. Kein Client-Geheimnis anlegen.</li>
          </ol>
        </div>
        {cfg && <p className="text-sm">{account ? <>Verbunden als <strong>{account}</strong> (gilt für diese Browser-Sitzung)</> : <span className="text-muted">Noch nicht angemeldet.</span>}</p>}
      </CardBody>
      <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">
        {cfg && account && (
          <Button variant="ghost" icon={<LogOut size={15} />} onClick={disconnect}>
            Trennen
          </Button>
        )}
        {cfg && (
          <Button icon={<LogIn size={15} />} loading={busy} disabled={dirty} onClick={connect}>
            {account ? 'Verbindung testen' : 'Mit Microsoft verbinden'}
          </Button>
        )}
        {!readOnly && (
          <Button variant="primary" disabled={!dirty || !!idError} onClick={save}>
            Speichern
          </Button>
        )}
      </div>
    </Card>
  );
}
