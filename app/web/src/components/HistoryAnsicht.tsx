/* History: Aktivitäten (Lupe, Papierkorb), Dokumenten History, To Do */
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Search, Trash2 } from 'lucide-react';
import type { HistoryZeile } from '@crm/shared';
import { api } from '@/lib/api';
import { useHistory } from '@/lib/daten';
import { fmtDatum, fmtDatumZeit } from '@/lib/format';
import { can, useMe } from '@/lib/session';
import { DataTable, type Spalte } from './DataTable';
import { cn, Dialog, IconButton } from './ui';
import { Wert } from './form';
import { Leer } from './WorkArea';

type Reiter = 'aktivitaet' | 'dokumente' | 'todo';

export function HistoryAnsicht({ art, id, mitKontakt, reiter }: { art: 'kandidat' | 'kunde'; id: string; mitKontakt?: boolean; reiter?: boolean }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const h = useHistory(art, id);
  const [tab, setTab] = useState<Reiter>('aktivitaet');
  const [detail, setDetail] = useState<HistoryZeile | null>(null);
  const darf = can(me, 'aktivitaet.schreiben');
  const neuLaden = () => {
    void qc.invalidateQueries({ queryKey: [art, id] });
  };
  const loeschen = useMutation({ mutationFn: (z: HistoryZeile) => api(`/aktivitaet/${z.id}`, { method: 'DELETE' }), onSuccess: neuLaden });
  const erledigen = useMutation({ mutationFn: (z: HistoryZeile) => api(`/aktivitaet/${z.id}`, { method: 'PATCH', body: { erledigt: !z.erledigt } }), onSuccess: neuLaden });

  const alle = h.data ?? [];
  const aktivitaeten = reiter ? alle.filter((z) => !z.faelligAm) : alle;
  const todos = alle.filter((z) => z.faelligAm);

  const spalten: Spalte<HistoryZeile>[] = [
    { key: 'datum', label: 'Datum', wert: (z) => z.datum, anzeige: (z) => <span className="whitespace-nowrap tabular-nums">{fmtDatumZeit(z.datum)}</span> },
    { key: 'berater', label: 'Berater', wert: (z) => z.berater },
    ...(mitKontakt ? [{ key: 'kontakt', label: 'Kontakt', wert: (z: HistoryZeile) => z.kontakt ?? '' }] : []),
    { key: 'art', label: 'Aktivität', wert: (z) => z.art },
    { key: 'kurzinfo', label: 'Kurzinfo', wert: (z) => z.kurzinfo, className: 'w-full' },
  ];
  const todoSpalten: Spalte<HistoryZeile>[] = [
    { key: 'faellig', label: 'Fällig am', wert: (z) => z.faelligAm ?? '', anzeige: (z) => <span className={cn('whitespace-nowrap tabular-nums', !z.erledigt && z.faelligAm! < new Date().toISOString() && 'font-semibold text-danger')}>{fmtDatum(z.faelligAm)}</span> },
    { key: 'berater', label: 'Berater', wert: (z) => z.berater },
    { key: 'kurzinfo', label: 'Kurzinfo', wert: (z) => z.kurzinfo, className: 'w-full' },
    {
      key: 'status', label: 'Status', wert: (z) => (z.erledigt ? 'erledigt' : 'offen'),
      anzeige: (z) => (
        <label className="flex items-center gap-1.5 whitespace-nowrap">
          <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={z.erledigt} disabled={!darf || erledigen.isPending} onChange={() => erledigen.mutate(z)} />
          {z.erledigt ? 'erledigt' : 'offen'}
        </label>
      ),
    },
  ];
  const aktionen = (z: HistoryZeile) => (
    <span className="flex">
      <IconButton label={`Details: ${z.kurzinfo}`} onClick={() => setDetail(z)}>
        <Search size={15} />
      </IconButton>
      {darf && (
        <IconButton label={`Löschen: ${z.kurzinfo}`} disabled={loeschen.isPending} onClick={() => window.confirm(`Eintrag «${z.kurzinfo}» löschen?`) && loeschen.mutate(z)}>
          <Trash2 size={15} />
        </IconButton>
      )}
    </span>
  );

  const TABS: [Reiter, string, number | null][] = [
    ['aktivitaet', 'Aktivität', aktivitaeten.length],
    ['dokumente', 'Dokumenten History', 0],
    ['todo', 'To Do', todos.filter((t) => !t.erledigt).length],
  ];

  return (
    <>
      {reiter && (
        <div role="tablist" className="mb-2 flex gap-0.5 border-b border-line">
          {TABS.map(([k, l, n]) => (
            <button
              key={k}
              role="tab"
              type="button"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={cn('-mb-px rounded-t-ui border px-3 py-1.5 text-[13px] font-medium', tab === k ? 'border-line border-b-bg bg-bg text-fg' : 'border-transparent text-muted hover:text-fg')}
            >
              {l}
              {n ? <span className="ml-1.5 rounded-full bg-surface-2 px-1.5 text-[11px] tabular-nums">{n}</span> : null}
            </button>
          ))}
        </div>
      )}
      {(!reiter || tab === 'aktivitaet') && (
        <DataTable titel="Aktivitäten" zeilen={aktivitaeten} spalten={spalten} aktionen={aktionen} laedt={h.isLoading} startSort={{ key: 'datum', ab: true }} leer="Keine Aktivitäten" />
      )}
      {reiter && tab === 'dokumente' && (
        <div className="rounded-ui border border-line bg-surface">
          <Leer>Noch keine Dokumente. Die Dokumentenhistory kommt mit der Korrespondenz (Schritt 5).</Leer>
        </div>
      )}
      {reiter && tab === 'todo' && <DataTable titel="To Do" zeilen={todos} spalten={todoSpalten} aktionen={aktionen} laedt={h.isLoading} startSort={{ key: 'faellig', ab: false }} leer="Keine To Do" />}
      {loeschen.isError && <p role="alert" className="mt-2 text-danger">{loeschen.error.message}</p>}

      <Dialog open={!!detail} onClose={() => setDetail(null)} title="Aktivität" wide>
        {detail && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Wert label="Datum">{fmtDatumZeit(detail.datum)}</Wert>
            <Wert label="Berater">{detail.berater}</Wert>
            <Wert label="Aktivität">{detail.art}</Wert>
            {detail.kontakt !== null && <Wert label="Kontakt">{detail.kontakt}</Wert>}
            {detail.faelligAm && <Wert label="Fällig am">{`${fmtDatum(detail.faelligAm)} (${detail.erledigt ? 'erledigt' : 'offen'})`}</Wert>}
            <Wert label="Kurzinfo" className="sm:col-span-2">{detail.kurzinfo}</Wert>
            <Wert label="Text" className="sm:col-span-2">
              <span className="whitespace-pre-wrap">{detail.text}</span>
            </Wert>
          </div>
        )}
      </Dialog>
    </>
  );
}
