/* Anmeldung (vorläufig lokal; später über den Identitätsdienst) */
import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Button, Field } from '@/components/ui';
import { Logo } from '@/components/Logo';

export function LoginPage() {
  const qc = useQueryClient();
  const [email, setEmail] = useState('');
  const [passwort, setPasswort] = useState('');
  const [fehler, setFehler] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFehler('');
    try {
      await api('/login', { method: 'POST', body: { email, passwort } });
      await qc.resetQueries();
    } catch (err) {
      setFehler(err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen');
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
          <p className="mt-4 text-[12px] text-muted">Nach 5 Fehlversuchen ist die Anmeldung 15 Minuten gesperrt.</p>
        </div>
      </form>
    </main>
  );
}
