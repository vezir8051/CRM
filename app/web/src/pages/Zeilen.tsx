/* Kunde › Kostenstellen und Kandidat › Lohndaten: Liste mit Bearbeiten im Dialog, je Zeile Erfassung/Mutation */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Trash2 } from 'lucide-react';
import { z } from 'zod';
import { EINHEITEN, KostenstelleFelder, LohndatenFelder, type Kostenstelle, type Lohndaten } from '@crm/shared';
import { api } from '@/lib/api';
import { istKonflikt } from '@/lib/daten';
import { fmtDatumZeit } from '@/lib/format';
import { can, useMe } from '@/lib/session';
import { Button, cn, Dialog, IconButton } from '@/components/ui';
import { DataTable, type Spalte } from '@/components/DataTable';
import { WorkArea, type Meldung } from '@/components/WorkArea';
import { Auswahl, JaNein, Raster, Text, Zahl } from '@/components/form';

const chf = new Intl.NumberFormat('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const zahl = new Intl.NumberFormat('de-CH', { maximumFractionDigits: 4 });

/** Gemeinsame Logik: Liste laden, Zeile im Dialog erfassen/ändern (mit Stand), löschen */
function useZeilen<T extends { id: string; mutiertAm: string }>(key: unknown[], liste: string, neuUrl: string, einzelUrl: (id: string) => string) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: key, queryFn: () => api<T[]>(liste), retry: false });
  const [meldung, setMeldung] = useState<Meldung | null>(null);
  const speichern = useMutation({
    mutationFn: ({ alt, felder }: { alt: T | null; felder: Record<string, unknown> }) =>
      alt ? api<T>(einzelUrl(alt.id), { method: 'PATCH', body: { stand: alt.mutiertAm, felder } }) : api<T>(neuUrl, { method: 'POST', body: felder }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: key });
      setMeldung({ art: 'ok', text: 'Gespeichert.' });
    },
  });
  const loeschen = useMutation({
    mutationFn: (id: string) => api(einzelUrl(id), { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: key });
      setMeldung({ art: 'ok', text: 'Gelöscht.' });
    },
    onError: (e) => setMeldung({ art: 'fehler', text: e.message }),
  });
  return { q, meldung, setMeldung, speichern, loeschen };
}

const audit = <R extends { erfasstAm: string; erfasstVisum: string; mutiertAm: string; mutiertVisum: string }>(): Spalte<R>[] => [
  { key: 'erfasst', label: 'Erfassung', wert: (r) => r.erfasstAm, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatumZeit(r.erfasstAm)} {r.erfasstVisum}</span> },
  { key: 'mutiert', label: 'Mutation', wert: (r) => r.mutiertAm, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatumZeit(r.mutiertAm)} {r.mutiertVisum}</span> },
];

function Bearbeiten<F extends Record<string, unknown>>({ titel, schema, start, offen, onClose, onSpeichern, busy, fehlerText, children }: {
  titel: string;
  schema: z.ZodObject;
  start: F;
  offen: boolean;
  onClose: () => void;
  onSpeichern: (f: F) => void;
  busy: boolean;
  fehlerText: string | null;
  children: (f: F, set: <K extends keyof F>(k: K, v: F[K]) => void, fehler: Record<string, string>) => React.ReactNode;
}) {
  const [f, setF] = useState<F>(start);
  const [versucht, setVersucht] = useState(false);
  const p = z.object(schema.shape).safeParse(f);
  const fehler: Record<string, string> = {};
  if (versucht && !p.success) for (const i of p.error.issues) fehler[String(i.path[0])] ??= i.message;
  return (
    <Dialog
      open={offen}
      onClose={onClose}
      title={titel}
      wide
      footer={
        <>
          <Button onClick={onClose}>Abbrechen</Button>
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => {
              setVersucht(true);
              if (p.success) onSpeichern(p.data as F);
            }}
          >
            Speichern
          </Button>
        </>
      }
    >
      {children(f, (k, v) => setF((x) => ({ ...x, [k]: v })), fehler)}
      {fehlerText && <p role="alert" className="mt-2 text-[13px] text-danger">{fehlerText}</p>}
    </Dialog>
  );
}

/* ---------- Kostenstellen ---------- */

type KF = z.infer<typeof KostenstelleFelder>;

export function KostenstellenAnsicht({ kundeId, teile, ansicht }: { kundeId: string; teile: (string | number)[]; ansicht: string }) {
  const { data: me } = useMe();
  const darf = can(me, 'kunde.schreiben');
  const z = useZeilen<Kostenstelle>(['kostenstellen', kundeId], `/kunde/${kundeId}/kostenstellen`, `/kunde/${kundeId}/kostenstellen`, (id) => `/kostenstelle/${id}`);
  const [edit, setEdit] = useState<{ alt: Kostenstelle | null } | null>(null);
  const fehlerText = z.speichern.error ? (istKonflikt(z.speichern.error) ? 'Inzwischen geändert. Bitte schliessen und neu öffnen.' : z.speichern.error.message) : null;

  return (
    <WorkArea teile={teile} ansicht={ansicht} meldung={z.meldung} aktionen={{ neu: darf ? () => { z.speichern.reset(); setEdit({ alt: null }); } : undefined }}>
      <DataTable
        titel="Kostenstellen"
        zeilen={z.q.data ?? []}
        laedt={z.q.isLoading}
        leer="Keine Kostenstellen"
        spalten={[
          { key: 'bezeichnung', label: 'Kostenstelle', wert: (r) => r.bezeichnung },
          { key: 'adresse', label: 'Adresse', wert: (r) => r.adresse, className: 'w-full' },
          ...audit<Kostenstelle>(),
        ]}
        aktionen={(r) =>
          darf && (
            <span className="flex">
              <IconButton label={`Bearbeiten: ${r.bezeichnung}`} onClick={() => { z.speichern.reset(); setEdit({ alt: r }); }}>
                <Pencil size={15} />
              </IconButton>
              <IconButton label={`Löschen: ${r.bezeichnung}`} onClick={() => window.confirm(`Kostenstelle «${r.bezeichnung}» löschen?`) && z.loeschen.mutate(r.id)}>
                <Trash2 size={15} />
              </IconButton>
            </span>
          )
        }
      />
      {edit && (
        <Bearbeiten<KF>
          key={edit.alt?.id ?? 'neu'}
          titel={edit.alt ? 'Kostenstelle bearbeiten' : 'Kostenstelle erfassen'}
          schema={KostenstelleFelder}
          start={{ bezeichnung: edit.alt?.bezeichnung ?? '', adresse: edit.alt?.adresse ?? '' }}
          offen
          onClose={() => setEdit(null)}
          busy={z.speichern.isPending}
          fehlerText={fehlerText}
          onSpeichern={(f) => z.speichern.mutate({ alt: edit.alt, felder: f }, { onSuccess: () => setEdit(null) })}
        >
          {(f, set, fehler) => (
            <Raster spalten={2}>
              <Text label="Kostenstelle" value={f.bezeichnung} onChange={(v) => set('bezeichnung', v)} maxLength={80} fehler={fehler.bezeichnung} />
              <Text label="Adresse" value={f.adresse} onChange={(v) => set('adresse', v)} maxLength={300} />
            </Raster>
          )}
        </Bearbeiten>
      )}
    </WorkArea>
  );
}

/* ---------- Lohndaten (nur Backoffice) ---------- */

type LF = z.infer<typeof LohndatenFelder>;
const LEER_LOHN: LF = { lohnart: '', anzahl: null, ansatz: null, betrag: null, wiederkehrend: false, einheit: '', lohnperiode: '', leistungsjahr: new Date().getFullYear(), vertrag: '' };

export function LohndatenAnsicht({ kandidatId, teile, ansicht }: { kandidatId: string; teile: (string | number)[]; ansicht: string }) {
  const { data: me } = useMe();
  const darf = can(me, 'lohn.schreiben');
  const z = useZeilen<Lohndaten>(['lohndaten', kandidatId], `/kandidat/${kandidatId}/lohndaten`, `/kandidat/${kandidatId}/lohndaten`, (id) => `/lohndaten/${id}`);
  const [edit, setEdit] = useState<{ alt: Lohndaten | null } | null>(null);
  const [reiter, setReiter] = useState<'individuell' | 'abrechnungen'>('individuell');
  const [filiale, setFiliale] = useState('');
  const [jahr, setJahr] = useState('');
  const alle = z.q.data ?? [];
  const filialen = [...new Set(alle.map((r) => r.filiale))].sort();
  const jahre = [...new Set(alle.map((r) => r.leistungsjahr).filter((j): j is number => j !== null))].sort((a, b) => b - a);
  const zeilen = alle.filter((r) => (!filiale || r.filiale === filiale) && (!jahr || String(r.leistungsjahr) === jahr));
  const fehlerText = z.speichern.error ? (istKonflikt(z.speichern.error) ? 'Inzwischen geändert. Bitte schliessen und neu öffnen.' : z.speichern.error.message) : null;
  const n = (v: number | null, f = zahl) => (v === null ? '' : f.format(v));

  return (
    <WorkArea teile={teile} ansicht={ansicht} lohninfo meldung={z.meldung} aktionen={{ neu: darf && reiter === 'individuell' ? () => { z.speichern.reset(); setEdit({ alt: null }); } : undefined }}>
      <div role="tablist" className="mb-2 flex gap-0.5 border-b border-line">
        {(
          [
            ['individuell', 'Individuelle Lohndaten'],
            ['abrechnungen', 'Lohnabrechnungen'],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={reiter === k}
            onClick={() => setReiter(k)}
            className={cn('-mb-px rounded-t-ui border px-3 py-1.5 text-[13px] font-medium', reiter === k ? 'border-line border-b-bg bg-bg text-fg' : 'border-transparent text-muted hover:text-fg')}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="mb-2 grid max-w-md grid-cols-2 gap-2">
        <Auswahl label="Filiale" value={filiale} onChange={setFiliale} optionen={filialen} leer="Alle" />
        <Auswahl label="Jahr" value={jahr} onChange={setJahr} optionen={jahre.map(String)} leer="Alle" />
      </div>
      {reiter === 'abrechnungen' ? (
        <p className="rounded-ui border border-line bg-surface px-4 py-6 text-center text-muted">Noch keine Lohnabrechnungen. Sie entstehen mit der Datenfreigabe (Schritt 6).</p>
      ) : (
        <DataTable
          titel="Individuelle Lohndaten"
          zeilen={zeilen}
          laedt={z.q.isLoading}
          leer="Keine individuellen Lohndaten"
          startSort={{ key: 'nr', ab: false }}
          spalten={[
            { key: 'nr', label: 'Nummer', wert: (r) => r.nr, rechts: true },
            { key: 'lohnart', label: 'Lohnart', wert: (r) => r.lohnart },
            { key: 'anzahl', label: 'Anzahl', wert: (r) => r.anzahl ?? 0, anzeige: (r) => n(r.anzahl), rechts: true },
            { key: 'ansatz', label: 'Ansatz', wert: (r) => r.ansatz ?? 0, anzeige: (r) => n(r.ansatz), rechts: true },
            { key: 'betrag', label: 'Betrag', wert: (r) => r.betrag ?? 0, anzeige: (r) => <span className="whitespace-nowrap">{n(r.betrag, chf)}</span>, rechts: true },
            { key: 'wiederkehrend', label: 'Wiederkehrend', wert: (r) => (r.wiederkehrend ? 'Ja' : 'Nein') },
            { key: 'einheit', label: 'Einheit', wert: (r) => r.einheit },
            { key: 'lohnperiode', label: 'Lohnperiode', wert: (r) => r.lohnperiode },
            { key: 'leistungsjahr', label: 'Leistungsjahr', wert: (r) => r.leistungsjahr ?? '', rechts: true },
            { key: 'vertrag', label: 'Vertrag', wert: (r) => r.vertrag },
            { key: 'erfassvisum', label: 'Erfassvisum', wert: (r) => r.erfasstVisum },
            { key: 'mutationvisum', label: 'Mutationvisum', wert: (r) => r.mutiertVisum },
          ]}
          aktionen={(r) =>
            darf && (
              <span className="flex">
                <IconButton label={`Bearbeiten: Nr. ${r.nr}`} onClick={() => { z.speichern.reset(); setEdit({ alt: r }); }}>
                  <Pencil size={15} />
                </IconButton>
                <IconButton label={`Löschen: Nr. ${r.nr}`} onClick={() => window.confirm(`Lohndaten Nr. ${r.nr} löschen?`) && z.loeschen.mutate(r.id)}>
                  <Trash2 size={15} />
                </IconButton>
              </span>
            )
          }
        />
      )}
      {edit && (
        <Bearbeiten<LF>
          key={edit.alt?.id ?? 'neu'}
          titel={edit.alt ? `Lohndaten Nr. ${edit.alt.nr} bearbeiten` : 'Lohndaten erfassen'}
          schema={LohndatenFelder}
          start={edit.alt ? { lohnart: edit.alt.lohnart, anzahl: edit.alt.anzahl, ansatz: edit.alt.ansatz, betrag: edit.alt.betrag, wiederkehrend: edit.alt.wiederkehrend, einheit: edit.alt.einheit, lohnperiode: edit.alt.lohnperiode, leistungsjahr: edit.alt.leistungsjahr, vertrag: edit.alt.vertrag } : LEER_LOHN}
          offen
          onClose={() => setEdit(null)}
          busy={z.speichern.isPending}
          fehlerText={fehlerText}
          onSpeichern={(f) => z.speichern.mutate({ alt: edit.alt, felder: f }, { onSuccess: () => setEdit(null) })}
        >
          {(f, set, fehler) => (
            <>
              <Raster spalten={3}>
                <Text label="Lohnart" value={f.lohnart} onChange={(v) => set('lohnart', v)} maxLength={80} fehler={fehler.lohnart} />
                <Zahl label="Anzahl" value={f.anzahl} onChange={(v) => set('anzahl', v)} min={-100_000} max={100_000} dezimal />
                <Zahl label="Ansatz" einheit="CHF" value={f.ansatz} onChange={(v) => set('ansatz', v)} min={-10_000_000} max={10_000_000} dezimal />
                <Zahl label="Betrag" einheit="CHF" value={f.betrag} onChange={(v) => set('betrag', v)} min={-10_000_000} max={10_000_000} dezimal />
                <Auswahl label="Einheit" value={f.einheit} onChange={(v) => set('einheit', v as LF['einheit'])} optionen={EINHEITEN} />
                <JaNein label="Wiederkehrend" value={f.wiederkehrend} onChange={(v) => set('wiederkehrend', v)} />
                <Text label="Lohnperiode" value={f.lohnperiode} onChange={(v) => set('lohnperiode', v)} maxLength={7} placeholder="JJJJ-MM" fehler={fehler.lohnperiode} />
                <Zahl label="Leistungsjahr" value={f.leistungsjahr} onChange={(v) => set('leistungsjahr', v)} min={2000} max={2100} />
                <Text label="Vertrag" value={f.vertrag} onChange={(v) => set('vertrag', v)} maxLength={40} />
              </Raster>
              <p className="mt-2 text-[12px] text-muted">Betrag leer lassen: Er wird als Anzahl × Ansatz gerechnet. Lohnarten sind Freitext, bis der Lohnartenkatalog hinterlegt ist.</p>
            </>
          )}
        </Bearbeiten>
      )}
    </WorkArea>
  );
}
