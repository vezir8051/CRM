/* Schritt 7: Datenschutz (Abschnitt 9): Liste «zur Löschung fällig» mit Löschen/Anonymisieren, Zugriffsprotokoll, Standard-Löschfrist */
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PROTOKOLL_ZEITRAEUME, type DatenschutzEinstellungen, type LoeschZeile, type ProtokollZeile } from '@crm/shared';
import { api } from '@/lib/api';
import { fmtDatum, fmtDatumZeit } from '@/lib/format';
import { can, useMe } from '@/lib/session';
import { Button, Dialog } from '@/components/ui';
import { WorkArea, type Meldung } from '@/components/WorkArea';
import { Block, Datum, Zahl } from '@/components/form';
import { DataTable, type Spalte } from '@/components/DataTable';
import { NameLink } from '@/components/NameLink';
import { Radios } from './StartSchritt4';

const ANSICHTEN = [['faellig', 'Zur Löschung fällig'], ['protokoll', 'Zugriffsprotokoll'], ['einstellungen', 'Löschfrist']] as const;
type Ansicht = (typeof ANSICHTEN)[number][0];
const AKTION: Record<string, string> = { lesen: 'Geöffnet', erfassen: 'Erfasst', aendern: 'Geändert', loeschen: 'Gelöscht', exportieren: 'Exportiert' };

export function DatenschutzAnsicht() {
  const { data: me } = useMe();
  const [params, setParams] = useSearchParams();
  const ansicht = (ANSICHTEN.find(([k]) => k === params.get('ansicht'))?.[0] ?? 'faellig') as Ansicht;
  const [meldung, setMeldung] = useState<Meldung | null>(null);
  const darf = can(me, 'datenschutz.verwalten');
  return (
    <WorkArea teile={['System']} ansicht="Datenschutz" knoepfe={false} meldung={meldung}>
      {!darf ? (
        <p className="rounded-ui border border-line bg-surface px-4 py-6 text-center text-muted">Der Datenschutz-Bereich ist nur für das Backoffice.</p>
      ) : (
        <>
          <div className="mb-3">
            <Radios name="ds-ansicht" label="Ansicht" wert={ansicht} onChange={(v) => { setMeldung(null); setParams({ ansicht: v }); }} optionen={ANSICHTEN} />
          </div>
          {ansicht === 'faellig' && <Faellig setMeldung={setMeldung} />}
          {ansicht === 'protokoll' && <Protokoll datensatz={params.get('datensatz')} onAlle={() => setParams({ ansicht: 'protokoll' })} />}
          {ansicht === 'einstellungen' && <Einstellungen setMeldung={setMeldung} />}
        </>
      )}
    </WorkArea>
  );
}

function Faellig({ setMeldung }: { setMeldung: (m: Meldung | null) => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['loeschung'], queryFn: () => api<LoeschZeile[]>('/datenschutz/faellig') });
  const [frist, setFrist] = useState<{ z: LoeschZeile; datum: string } | null>(null);
  const fertig = (text: string) => { void qc.invalidateQueries({ queryKey: ['loeschung'] }); void qc.invalidateQueries({ queryKey: ['liste'] }); setMeldung({ art: 'ok', text }); };
  const fehler = (e: Error) => setMeldung({ art: 'fehler', text: e.message });
  const loeschen = useMutation({ mutationFn: (z: LoeschZeile) => api(`/kandidat/${z.id}`, { method: 'DELETE' }), onSuccess: (_r, z) => fertig(`Kandidat ${z.nr} gelöscht.`), onError: fehler });
  const anonym = useMutation({ mutationFn: (z: LoeschZeile) => api(`/kandidat/${z.id}/anonymisieren`, { method: 'POST' }), onSuccess: (_r, z) => fertig(`Kandidat ${z.nr} anonymisiert.`), onError: fehler });
  const fristSetzen = useMutation({
    mutationFn: (f: { z: LoeschZeile; datum: string }) => api(`/kandidat/${f.z.id}/loeschfrist`, { method: 'POST', body: { loeschenAb: f.datum || null } }),
    onSuccess: (_r, f) => { setFrist(null); fertig(`Löschfrist für Kandidat ${f.z.nr} geändert.`); },
    onError: fehler,
  });
  const spalten: Spalte<LoeschZeile>[] = [
    { key: 'nr', label: 'Nr.', wert: (r) => r.nr, anzeige: (r) => <span className="tabular-nums">{r.nr}</span> },
    { key: 'name', label: 'Name', wert: (r) => r.name, anzeige: (r) => <NameLink art="kandidat" b={{ id: r.id, name: r.name }} /> },
    { key: 'filiale', label: 'Filiale', wert: (r) => r.filiale },
    { key: 'frist', label: 'Löschfrist', wert: (r) => r.loeschenAb, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(r.loeschenAb)}</span> },
    { key: 'akt', label: 'Letzte Aktivität', wert: (r) => r.letzteAktivitaet ?? '', anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(r.letzteAktivitaet)}</span> },
    { key: 'auf', label: 'Aufbewahrung', wert: (r) => r.aufbewahrung.join(', '), anzeige: (r) => (r.aufbewahrung.length ? <span className="text-danger">{r.aufbewahrung.join(', ')}</span> : <span className="text-muted">keine</span>) },
  ];
  return (
    <>
      <p className="mb-2 max-w-[70ch] text-[12px] text-muted">
        Kandidaten mit abgelaufener Löschfrist. Gibt es noch Einsätze, Festvermittlungen oder Lohnunterlagen, sind Löschen und Anonymisieren gesperrt: diese Unterlagen müssen aufbewahrt werden. Dann die Frist verlängern.
      </p>
      <DataTable
        titel="Zur Löschung fällig"
        zeilen={q.data ?? []}
        spalten={spalten}
        laedt={q.isLoading}
        startSort={{ key: 'frist', ab: false }}
        leer="Keine Kandidaten zur Löschung fällig"
        aktionen={(r) => (
          <span className="flex gap-1">
            <Button onClick={() => setFrist({ z: r, datum: r.loeschenAb })}>Frist</Button>
            <Button disabled={r.aufbewahrung.length > 0} onClick={() => window.confirm(`Kandidat ${r.nr} anonymisieren? Personendaten, Aktivitäten und Dokumente werden entfernt. Das kann nicht rückgängig gemacht werden.`) && anonym.mutate(r)}>Anonymisieren</Button>
            <Button disabled={r.aufbewahrung.length > 0} onClick={() => window.confirm(`Kandidat ${r.nr} mit allen Daten löschen? Das kann nicht rückgängig gemacht werden.`) && loeschen.mutate(r)}>Löschen</Button>
          </span>
        )}
      />
      <Dialog
        open={!!frist}
        onClose={() => setFrist(null)}
        title={frist ? `Löschfrist Kandidat ${frist.z.nr}` : ''}
        footer={<Button variant="primary" disabled={fristSetzen.isPending} onClick={() => frist && fristSetzen.mutate(frist)}>Speichern</Button>}
      >
        {frist && <Datum label="Löschfrist" value={frist.datum} onChange={(v) => setFrist({ ...frist, datum: v })} />}
      </Dialog>
    </>
  );
}

function Protokoll({ datensatz, onAlle }: { datensatz: string | null; onAlle: () => void }) {
  const [tage, setTage] = useState<(typeof PROTOKOLL_ZEITRAEUME)[number]>(datensatz ? '90' : '7');
  const p = new URLSearchParams({ tage, ...(datensatz ? { datensatz } : {}) });
  const q = useQuery({ queryKey: ['protokoll', p.toString()], queryFn: () => api<ProtokollZeile[]>(`/protokoll?${p}`) });
  const spalten: Spalte<ProtokollZeile>[] = [
    { key: 'am', label: 'Zeit', wert: (r) => r.am, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatumZeit(r.am)}</span> },
    { key: 'visum', label: 'Visum', wert: (r) => r.visum },
    { key: 'aktion', label: 'Aktion', wert: (r) => AKTION[r.aktion] ?? r.aktion },
    { key: 'datensatz', label: 'Datensatz', wert: (r) => r.datensatz || r.datensatzId },
    { key: 'bereich', label: 'Bereich', wert: (r) => r.bereich },
    { key: 'felder', label: 'Felder', wert: (r) => r.felder.join(', '), className: 'max-w-[28ch] truncate' },
  ];
  const titel = datensatz && q.data?.[0]?.datensatz ? q.data[0].datensatz : null;
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <Radios name="prot-tage" label="Zeitraum" wert={tage} onChange={setTage} optionen={PROTOKOLL_ZEITRAEUME.map((t) => [t, t === '1' ? 'Heute' : `${t} Tage`] as const)} />
        {datensatz && (
          <span className="flex items-center gap-2 text-[13px]">
            Nur {titel ?? 'dieser Datensatz'} <Button variant="ghost" onClick={onAlle}>Alle anzeigen</Button>
          </span>
        )}
      </div>
      <DataTable titel="Zugriffsprotokoll" zeilen={q.data ?? []} spalten={spalten} laedt={q.isLoading} startSort={{ key: 'am', ab: true }} leer="Keine Einträge im Zeitraum" />
      <p className="mt-2 text-[12px] text-muted">Das Protokoll speichert, wer welchen Datensatz wann geöffnet, geändert, exportiert oder gelöscht hat. Es speichert Feldnamen, keine Werte.</p>
    </>
  );
}

function Einstellungen({ setMeldung }: { setMeldung: (m: Meldung | null) => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['ds-einstellungen'], queryFn: () => api<DatenschutzEinstellungen>('/datenschutz/einstellungen') });
  const [wert, setWert] = useState<number | null | undefined>(undefined);
  const aktuell = wert === undefined ? (q.data?.loeschfristMonate ?? null) : wert;
  const speichern = useMutation({
    mutationFn: () => api<DatenschutzEinstellungen>('/datenschutz/einstellungen', { method: 'PATCH', body: { loeschfristMonate: aktuell } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['ds-einstellungen'] }); setMeldung({ art: 'ok', text: 'Standard-Löschfrist gespeichert.' }); },
    onError: (e) => setMeldung({ art: 'fehler', text: e.message }),
  });
  return (
    <Block titel="Standard-Löschfrist für neue Kandidaten">
      <div className="flex flex-wrap items-end gap-3">
        <Zahl label="Monate ab Erfassung" value={aktuell} onChange={setWert} min={1} max={600} />
        <Button variant="primary" disabled={speichern.isPending || !q.data} onClick={() => speichern.mutate()}>Speichern</Button>
      </div>
      <p className="mt-2 max-w-[70ch] text-[12px] text-muted">
        Leer = keine Standardfrist; dann die Frist pro Kandidat in den Stammdaten setzen. Die Dauer legt Ihre Firma fest (z. B. mit einer Fachperson); das System schlägt keinen Wert vor. Die Testdaten nutzen 24 Monate als Testwert.
      </p>
    </Block>
  );
}
