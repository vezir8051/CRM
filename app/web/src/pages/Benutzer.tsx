/* Systemverwaltung: Benutzer anlegen, Rolle und Filiale wählen, sperren, Passwort zurücksetzen. Dazu «Passwort ändern» für alle. */
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Lock, LockOpen, Pencil } from 'lucide-react';
import { PASSWORT_MIN, ROLLEN, type BenutzerZeile, type Rolle } from '@crm/shared';
import { api } from '@/lib/api';
import { fmtDatum } from '@/lib/format';
import { useMe } from '@/lib/session';
import { Button, Dialog, IconButton } from '@/components/ui';
import { WorkArea, type Meldung } from '@/components/WorkArea';
import { Auswahl, JaNein, Raster, Text } from '@/components/form';
import { DataTable, type Spalte } from '@/components/DataTable';

const ROLLEN_NAMEN = Object.keys(ROLLEN) as Rolle[];
const rollenText = (r: string[]) => r.map((x) => ROLLEN[x as Rolle]?.label ?? x).join(', ');
const PW_HINWEIS = `mindestens ${PASSWORT_MIN} Zeichen`;

/** Zwei Felder für ein neues Passwort; meldet, was noch nicht stimmt */
const passwortFehler = (neu: string, nochmal: string) => (neu.length < PASSWORT_MIN ? PW_HINWEIS : neu !== nochmal ? 'Die beiden Passwörter sind nicht gleich' : '');
function NeuesPasswort({ neu, nochmal, onChange }: { neu: string; nochmal: string; onChange: (p: { neu?: string; nochmal?: string }) => void }) {
  return (
    <>
      <Text label="Neues Passwort" type="password" autoComplete="new-password" value={neu} onChange={(v) => onChange({ neu: v })} hinweis={PW_HINWEIS} />
      <Text label="Neues Passwort wiederholen" type="password" autoComplete="new-password" value={nochmal} onChange={(v) => onChange({ nochmal: v })} fehler={nochmal && neu !== nochmal ? 'nicht gleich' : undefined} />
    </>
  );
}

/** Eigenes Passwort ändern (für alle, im Menü Systemverwaltung) */
export function PasswortDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ alt: '', neu: '', nochmal: '' });
  const [fertig, setFertig] = useState(false);
  const zu = () => { setF({ alt: '', neu: '', nochmal: '' }); setFertig(false); aendern.reset(); onClose(); };
  const aendern = useMutation({
    mutationFn: () => api('/me/passwort', { method: 'POST', body: { alt: f.alt, neu: f.neu } }),
    onSuccess: () => { setFertig(true); void qc.invalidateQueries({ queryKey: ['system-benutzer'] }); },
  });
  const fehlt = !f.alt || !!passwortFehler(f.neu, f.nochmal);
  return (
    <Dialog
      open={open}
      onClose={zu}
      title="Passwort ändern"
      footer={fertig ? <Button variant="primary" onClick={zu}>Schliessen</Button> : (
        <>
          <Button onClick={zu}>Abbrechen</Button>
          <Button variant="primary" disabled={fehlt || aendern.isPending} onClick={() => aendern.mutate()}>Passwort ändern</Button>
        </>
      )}
    >
      {fertig ? <p role="status">Das Passwort ist geändert. Auf anderen Geräten ist dieses Konto jetzt abgemeldet.</p> : (
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (!fehlt && !aendern.isPending) aendern.mutate(); }}>
          <Text label="Bisheriges Passwort" type="password" autoComplete="current-password" value={f.alt} onChange={(v) => setF({ ...f, alt: v })} />
          <NeuesPasswort neu={f.neu} nochmal={f.nochmal} onChange={(p) => setF({ ...f, ...p })} />
          {aendern.isError && <p role="alert" className="text-danger">{aendern.error.message}</p>}
          <button type="submit" hidden />
        </form>
      )}
    </Dialog>
  );
}

interface Entwurf { name: string; visum: string; email: string; rollen: string[]; filialeId: string; nurEigeneFiliale: boolean; aktiv: boolean; neu: string; nochmal: string; visumVonHand: boolean }
/** Vorschlag fürs Kürzel: «Vera Hartmann» wird VHA */
function kuerzelAus(name: string) {
  const w = name.replace(/\(.*?\)/g, '').trim().split(/\s+/).filter(Boolean);
  const roh = w.length > 1 ? w[0]!.slice(0, 1) + w[w.length - 1]!.slice(0, 2) : (w[0] ?? '').slice(0, 3);
  return roh.toUpperCase().replace(/[^A-ZÄÖÜ0-9]/g, '');
}

export function BenutzerAnsicht() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const filialen = useQuery({ queryKey: ['system-filialen'], queryFn: () => api<{ id: string; name: string }[]>('/system/filialen') });
  const q = useQuery({ queryKey: ['system-benutzer'], queryFn: () => api<BenutzerZeile[]>('/system/benutzer') });
  const [edit, setEdit] = useState<{ b: BenutzerZeile | null; f: Entwurf } | null>(null);
  const [pw, setPw] = useState<{ b: BenutzerZeile; neu: string; nochmal: string } | null>(null);
  const [meldung, setMeldung] = useState<Meldung | null>(null);
  const neuLaden = () => { void qc.invalidateQueries({ queryKey: ['system-benutzer'] }); void qc.invalidateQueries({ queryKey: ['benutzer'] }); void qc.invalidateQueries({ queryKey: ['me'] }); };
  const koerper = (f: Pick<Entwurf, 'name' | 'visum' | 'email' | 'rollen' | 'filialeId' | 'nurEigeneFiliale'>) => ({ name: f.name, visum: f.visum, email: f.email, rollen: f.rollen, filialeId: f.filialeId, nurEigeneFiliale: f.nurEigeneFiliale });
  const speichern = useMutation({
    mutationFn: ({ b, f }: { b: BenutzerZeile | null; f: Entwurf }) =>
      b ? api<BenutzerZeile>(`/system/benutzer/${b.id}`, { method: 'PUT', body: { ...koerper(f), aktiv: f.aktiv, stand: b.mutiertAm } }) : api<BenutzerZeile>('/system/benutzer', { method: 'POST', body: { ...koerper(f), passwort: f.neu } }),
    onSuccess: (neu, { b }) => { neuLaden(); setEdit(null); setMeldung({ art: 'ok', text: b ? `${neu.name}: gespeichert.` : `${neu.name} kann sich jetzt mit ${neu.email} und dem Passwort anmelden.` }); },
    onError: neuLaden, // z. B. inzwischen geändert: Die Liste zeigt danach den neuen Stand
  });
  const sperren = useMutation({
    mutationFn: (b: BenutzerZeile) => api<BenutzerZeile>(`/system/benutzer/${b.id}`, { method: 'PUT', body: { ...koerper(b), aktiv: !b.aktiv, stand: b.mutiertAm } }),
    onSuccess: (neu) => { neuLaden(); setMeldung({ art: 'ok', text: neu.aktiv ? `${neu.name} kann sich wieder anmelden.` : `${neu.name} ist gesperrt und überall abgemeldet.` }); },
    onError: (e) => { neuLaden(); setMeldung({ art: 'fehler', text: e.message }); },
  });
  const passwortSetzen = useMutation({
    mutationFn: (p: { b: BenutzerZeile; neu: string }) => api(`/system/benutzer/${p.b.id}/passwort`, { method: 'POST', body: { passwort: p.neu } }),
    onSuccess: (_r, p) => { neuLaden(); setPw(null); setMeldung({ art: 'ok', text: `Neues Passwort für ${p.b.name} gesetzt. Die Person ist überall abgemeldet.` }); },
  });
  const zu = () => { setEdit(null); speichern.reset(); };
  const pwZu = () => { setPw(null); passwortSetzen.reset(); };
  const ich = (b: BenutzerZeile) => b.id === me?.user.id;

  const spalten: Spalte<BenutzerZeile>[] = [
    { key: 'name', label: 'Name', wert: (b) => b.name },
    { key: 'visum', label: 'Kürzel', wert: (b) => b.visum },
    { key: 'email', label: 'E-Mail', wert: (b) => b.email },
    { key: 'rollen', label: 'Rolle', wert: (b) => rollenText(b.rollen) },
    { key: 'filiale', label: 'Filiale', wert: (b) => b.filiale },
    { key: 'zugriff', label: 'Sieht', wert: (b) => (b.nurEigeneFiliale ? 'nur eigene Filiale' : 'alle Filialen') },
    {
      key: 'aktiv', label: 'Status', wert: (b) => (b.aktiv ? 'aktiv' : 'gesperrt'),
      anzeige: (b) => (b.aktiv ? 'aktiv' : <span className="rounded-full bg-warn-bg px-1.5 text-[11px] text-warn-fg">gesperrt</span>),
    },
    { key: 'erfasst', label: 'Erfasst', wert: (b) => b.erfasstAm, anzeige: (b) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(b.erfasstAm)} {b.erfasstVisum}</span> },
    { key: 'mutiert', label: 'Mutiert', wert: (b) => b.mutiertAm, anzeige: (b) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(b.mutiertAm)} {b.mutiertVisum}</span> },
  ];
  const leer = (): Entwurf => ({ name: '', visum: '', email: '', rollen: ['berater'], filialeId: me?.filiale.id ?? '', nurEigeneFiliale: false, aktiv: true, neu: '', nochmal: '', visumVonHand: false });
  const ef = edit?.f;
  const setE = (p: Partial<Entwurf>) => edit && setEdit({ ...edit, f: { ...edit.f, ...p } });
  const eigenes = !!edit?.b && ich(edit.b);
  const fehlt = !ef || ef.name.trim().length < 2 || !/^[A-Za-zÄÖÜäöü0-9]{2,5}$/.test(ef.visum.trim()) || !ef.email.includes('@') || !ef.rollen.length || !ef.filialeId || (!edit?.b && !!passwortFehler(ef.neu, ef.nochmal));
  const pwFehlt = !pw || !!passwortFehler(pw.neu, pw.nochmal);

  return (
    <WorkArea teile={['Systemverwaltung']} ansicht="Benutzer" knoepfe={false} meldung={meldung}>
      <p className="mb-2 max-w-3xl text-[13px] text-muted">
        Wer sich anmelden darf und was die Person sieht. Gesperrte Benutzer können sich nicht anmelden; ihre Einträge bleiben erhalten.
      </p>
      {q.isError && <p role="alert" className="mb-2 text-danger">Die Benutzer lassen sich nicht laden: {q.error.message}</p>}
      <div className="mb-2 flex gap-2">
        <Button variant="primary" disabled={!q.data} onClick={() => setEdit({ b: null, f: leer() })}>Neuer Benutzer</Button>
        <Button onClick={() => navigate(-1)}>Zurück</Button>
      </div>
      <DataTable
        titel="Benutzer"
        zeilen={q.data ?? []}
        spalten={spalten}
        laedt={q.isLoading}
        leer="Keine Benutzer"
        aktionen={(b) => (
          <span className="flex">
            <IconButton label={`${b.name} bearbeiten`} onClick={() => setEdit({ b, f: { ...leer(), ...b, visumVonHand: true } })}><Pencil size={15} /></IconButton>
            <IconButton label={`Passwort von ${b.name} zurücksetzen`} disabled={ich(b)} onClick={() => setPw({ b, neu: '', nochmal: '' })}><KeyRound size={15} /></IconButton>
            <IconButton
              label={b.aktiv ? `${b.name} sperren` : `${b.name} entsperren`}
              disabled={ich(b) || sperren.isPending}
              onClick={() => (b.aktiv ? window.confirm(`${b.name} sperren? Die Person wird sofort abgemeldet.`) : true) && sperren.mutate(b)}
            >
              {b.aktiv ? <Lock size={15} /> : <LockOpen size={15} />}
            </IconButton>
          </span>
        )}
      />
      <Dialog
        open={!!edit}
        onClose={zu}
        title={edit?.b ? 'Benutzer bearbeiten' : 'Neuer Benutzer'}
        wide
        footer={
          <>
            <Button onClick={zu}>Abbrechen</Button>
            <Button variant="primary" disabled={fehlt || speichern.isPending} onClick={() => edit && speichern.mutate(edit)}>Speichern</Button>
          </>
        }
      >
        {ef && (
          <div className="grid gap-3">
            <Raster spalten={2}>
              <Text label="Vorname und Name" value={ef.name} maxLength={100} onChange={(v) => setE({ name: v, ...(ef.visumVonHand ? {} : { visum: kuerzelAus(v) }) })} />
              <Text label="Kürzel" value={ef.visum} maxLength={5} onChange={(v) => setE({ visum: v.toUpperCase(), visumVonHand: true })} hinweis="2 bis 5 Zeichen, steht bei Erfassung und Mutation" />
              <Text label="E-Mail (für die Anmeldung)" type="email" value={ef.email} onChange={(v) => setE({ email: v })} />
              <Auswahl label="Filiale" value={ef.filialeId} leer={null} onChange={(v) => setE({ filialeId: v })} optionen={(filialen.data ?? []).map((b) => [b.id, b.name] as const)} />
              <Auswahl label="Sieht Daten von" value={ef.nurEigeneFiliale ? 'eigene' : 'alle'} leer={null} onChange={(v) => setE({ nurEigeneFiliale: v === 'eigene' })} optionen={[['alle', 'allen Filialen'], ['eigene', 'nur der eigenen Filiale']]} />
            </Raster>
            <fieldset>
              <legend className="mb-1 text-[12px] text-muted">Rolle (mehrere möglich)</legend>
              <div className="flex flex-wrap gap-x-5">
                {ROLLEN_NAMEN.map((r) => (
                  <JaNein
                    key={r}
                    label={ROLLEN[r].label}
                    value={ef.rollen.includes(r)}
                    disabled={eigenes && r === 'admin'}
                    onChange={(an) => setE({ rollen: an ? [...ef.rollen, r] : ef.rollen.filter((x) => x !== r) })}
                  />
                ))}
              </div>
              <p className="mt-1 text-[12px] text-muted">
                Personalberater/in: Kandidaten und Kunden. Backoffice: dazu Lohn, Fakturen und Datenschutz. Administration: Benutzer und Einstellungen.
              </p>
            </fieldset>
            {!edit?.b && (
              <Raster spalten={2}>
                <NeuesPasswort neu={ef.neu} nochmal={ef.nochmal} onChange={(p) => setE(p)} />
              </Raster>
            )}
            {speichern.isError && <p role="alert" className="text-danger">{speichern.error.message}</p>}
          </div>
        )}
      </Dialog>
      <Dialog
        open={!!pw}
        onClose={pwZu}
        title={pw ? `Neues Passwort für ${pw.b.name}` : 'Neues Passwort'}
        footer={
          <>
            <Button onClick={pwZu}>Abbrechen</Button>
            <Button variant="primary" disabled={pwFehlt || passwortSetzen.isPending} onClick={() => pw && passwortSetzen.mutate(pw)}>Passwort setzen</Button>
          </>
        }
      >
        {pw && (
          <div className="grid gap-3">
            <p className="text-muted">Das neue Passwort der Person persönlich mitteilen. Sie kann es danach unter «Passwort ändern» selbst ändern.</p>
            <NeuesPasswort neu={pw.neu} nochmal={pw.nochmal} onChange={(p) => setPw({ ...pw, ...p })} />
            {passwortSetzen.isError && <p role="alert" className="text-danger">{passwortSetzen.error.message}</p>}
          </div>
        )}
      </Dialog>
    </WorkArea>
  );
}
