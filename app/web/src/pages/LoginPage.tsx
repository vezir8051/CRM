/* Anmeldung (vorläufig lokal; später über den Identitätsdienst) */
import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { Button, Field } from '@/components/ui';
import { Logo } from '@/components/Logo';

export function LoginPage() {
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [passwort, setPasswort] = useState('');
  const [fehler, setFehler] = useState('');
  const [busy, setBusy] = useState(false);
  // Der Server antwortet bei einer Sperre gleich wie bei einem falschen Passwort (verrät so kein Konto).
  // Darum zählt die Seite selbst mit und sagt ab dem fünften Fehlversuch, was los sein kann.
  // Gemerkt werden die Zeitpunkte: Es zählen nur die letzten 15 Minuten, wie auf dem Server.
  const [fehlversuche, setFehlversuche] = useState<Record<string, number[]>>({});

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFehler('');
    try {
      await api('/login', { method: 'POST', body: { email, passwort } });
      await qc.resetQueries();
    } catch (err) {
      const wer = email.trim().toLowerCase();
      const jetzt = Date.now();
      const zeiten = err instanceof ApiError && err.status === 401 ? [...(fehlversuche[wer] ?? []).filter((z) => jetzt - z < 15 * 60_000), jetzt] : [];
      if (zeiten.length) setFehlversuche({ ...fehlversuche, [wer]: zeiten });
      setFehler(zeiten.length >= 5
        ? 'E-Mail oder Passwort stimmt nicht. Nach 5 Fehlversuchen ist die Anmeldung 15 Minuten gesperrt: Dann gilt auch das richtige Passwort nicht. Eilt es? Die Administration kann unter Zahnrad › Benutzer ein neues Passwort setzen.'
        : err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-ui border border-line bg-surface">
        <div className="border-b border-line bg-surface-2 px-5 py-3">
          <Logo />
        </div>
        <div className="px-5 py-5">
          <h1 className="mb-4 text-[16px] font-semibold">Anmelden</h1>
          <Field label="E-Mail">{(id) => <input id={id} className="input" type="email" autoComplete="username" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
          <Field label="Passwort">
            {(id) => <input id={id} className="input" type="password" autoComplete="current-password" required value={passwort} onChange={(e) => setPasswort(e.target.value)} />}
          </Field>
          {fehler && (
            <p role="alert" className="mb-3 text-danger">
              {fehler}
            </p>
          )}
          <Button type="submit" variant="primary" disabled={busy} className="w-full justify-center">
            {busy ? 'Anmelden …' : 'Anmelden'}
          </Button>
          <p className="mt-4 text-[12px] text-muted">Nach 5 Fehlversuchen ist die Anmeldung für dieses Konto an diesem PC 15 Minuten gesperrt. In dieser Zeit gilt auch das richtige Passwort nicht.</p>
        </div>
      </form>
    </main>
  );
}
