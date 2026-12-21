/* Startseite (Abschnitt 4): 9 Reiter. Klick auf einen Namen macht den Datensatz aktiv. */
import { useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileSpreadsheet, Filter, Search, Trash2 } from 'lucide-react';
import { AKTIVITAETS_ARTEN, START_MAX, START_REITER, type AktivitaetenFilter, type Bezug, type StartReiter, type StartZeile } from '@crm/shared';
import { api } from '@/lib/api';
import { useBenutzer } from '@/lib/daten';
import { fmtDatum, fmtDatumZeit } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { can, useMe, useSetPrefs } from '@/lib/session';
import { DataTable, type Spalte } from '@/components/DataTable';
import { Wert } from '@/components/form';
import { cn, Dialog, IconButton } from '@/components/ui';
import { WorkArea } from '@/components/WorkArea';

const fmt = new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const REITER_LABEL: Record<StartReiter, string> = {
  news: 'Daily News',
  aktivitaeten: 'Aktivitäten',
  homepage: 'Bewerbungen von der Homepage',
  suche: 'Suche',
  vakanzen: 'Vakanzen',
  bewerbungen: 'Bewerbungen',
  verleih: 'Verleih',
  vermittlung: 'Vermittlung',
  todo: 'To Do',
};

export function StartPage() {
  const t = useT();
  const { data: me } = useMe();
  const [params, setParams] = useSearchParams();
  const p = params.get('reiter');
  const reiter: StartReiter = START_REITER.includes(p as StartReiter) ? (p as StartReiter) : 'aktivitaeten';
  if (!me) return null;
  const letztes = me.login.letztesLogin ? fmt.format(new Date(me.login.letztesLogin)).replace(',', '') : 'erstes Login';
  return (
    <WorkArea
      teile={[t('Aktivitäten'), t('Startseite')]}
      ansicht={`${t('Fehlgeschlagene Login-Versuche')} ${me.login.fehlversuche} - ${t('Letztes Login am')} ${letztes}`}
      knoepfe={false}
    >
      <div role="tablist" aria-label="Startseite" className="mb-2 flex flex-wrap gap-0.5 border-b border-line">
        {START_REITER.map((k) => (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={reiter === k}
            onClick={() => setParams({ reiter: k }, { replace: true })}
            className={cn('-mb-px rounded-t-ui border px-3 py-1.5 text-[13px] font-medium whitespace-nowrap', reiter === k ? 'border-line border-b-bg bg-bg text-fg' : 'border-transparent text-muted hover:text-fg')}
          >
            {t(REITER_LABEL[k])}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={REITER_LABEL[reiter]}>
        {reiter === 'news' && <News />}
        {reiter === 'aktivitaeten' && <Aktivitaeten />}
        {reiter === 'todo' && <ToDo />}
        {reiter === 'homepage' && <Folgt titel="Bewerbungen von der Homepage" schritt={4} spalten={['Datum', 'Name / Vorname', 'Bewerbung auf Vakanz', 'BeraterIn', 'Bemerkung', 'Quelle', 'Status']} />}
        {reiter === 'suche' && <Folgt titel="Suche" schritt={4} />}
        {reiter === 'vakanzen' && <Folgt titel="Vakanzen" schritt={4} spalten={['Nr.', 'Datum', 'Firma', 'Bezeichnung', 'Bemerkung (intern)', 'Export am', 'Berater']} />}
        {reiter === 'bewerbungen' && <Folgt titel="Bewerbungen" schritt={4} spalten={['Nr.', 'Datum', 'Bezeichnung', 'Kunde', 'Kandidat', 'Berater', 'Art', 'Status']} />}
        {reiter === 'verleih' && <Folgt titel="Verleih" schritt={5} spalten={['Nummer', 'Firma', 'Name', 'GAV', 'Von', 'Bis', 'Lohn', 'Tarif', 'Marge', 'Fkt', 'Std.Ma', 'Std.Ku', 'Bw', 'Vis', 'Ech']} />}
        {reiter === 'vermittlung' && <Folgt titel="Vermittlung" schritt={5} spalten={['Nr.', 'Datum', 'Bezeichnung', 'Kunde', 'Kandidat', 'Berater', 'Retour']} />}
      </div>
    </WorkArea>
  );
}

/* ---------- Gemeinsames ---------- */

/** Klick auf einen Namen: Datensatz wird aktiv und das Profil öffnet sich */
function useAktivieren() {
  const setPrefs = useSetPrefs();
  const navigate = useNavigate();
  return (art: 'kandidat' | 'kunde', b: Bezug) => {
    setPrefs.mutate(art === 'kandidat' ? { aktiverKandidatId: b.id } : { aktiverKundeId: b.id });
    navigate(`/${art}/profil`);
  };
}

function NameLink({ art, b }: { art: 'kandidat' | 'kunde'; b: Bezug | null }) {
  const aktivieren = useAktivieren();
  if (!b) return null;
  return (
    <button type="button" className="text-left whitespace-nowrap text-accent underline-offset-2 hover:underline" onClick={() => aktivieren(art, b)}>
      {b.name}
    </button>
  );
}

const name = (b: Bezug | null) => b?.name ?? '';
const datumSpalte = (label = 'Datum'): Spalte<StartZeile> => ({
  key: 'datum', label, wert: (z) => z.datum, anzeige: (z) => <span className="whitespace-nowrap tabular-nums">{fmtDatumZeit(z.datum)}</span>,
});
const ueberfaellig = (z: StartZeile) => !z.erledigt && !!z.faelligAm && z.faelligAm.slice(0, 10) < new Date().toISOString().slice(0, 10);

/** Lupe (Details) und Papierkorb (Löschen) pro Zeile */
function useZeilenAktionen() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [detail, setDetail] = useState<StartZeile | null>(null);
  const darf = can(me, 'aktivitaet.schreiben');
  const neuLaden = () => void qc.invalidateQueries({ queryKey: ['start'] });
  const loeschen = useMutation({ mutationFn: (z: StartZeile) => api(`/aktivitaet/${z.id}`, { method: 'DELETE' }), onSuccess: neuLaden });
  const erledigen = useMutation({ mutationFn: (z: StartZeile) => api(`/aktivitaet/${z.id}`, { method: 'PATCH', body: { erledigt: !z.erledigt } }), onSuccess: neuLaden });

  const aktionen = (z: StartZeile, mitLoeschen = true) => (
    <span className="flex">
      <IconButton label={`Details: ${z.kurzinfo}`} onClick={() => setDetail(z)}>
        <Search size={15} />
      </IconButton>
      {mitLoeschen && darf && (
        <IconButton label={`Löschen: ${z.kurzinfo}`} disabled={loeschen.isPending} onClick={() => window.confirm(`Eintrag «${z.kurzinfo}» löschen?`) && loeschen.mutate(z)}>
          <Trash2 size={15} />
        </IconButton>
      )}
    </span>
  );
  const fehler = loeschen.error ?? erledigen.error;
  const dialog = (
    <>
      {fehler && <p role="alert" className="mt-2 text-danger">{fehler.message}</p>}
      <Dialog open={!!detail} onClose={() => setDetail(null)} title={detail?.faelligAm ? 'To Do' : 'Aktivität'} wide>
        {detail && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Wert label="Nr.">{detail.nr}</Wert>
            <Wert label="Datum">{fmtDatumZeit(detail.datum)}</Wert>
            <Wert label="Aktivität">{detail.art}</Wert>
            <Wert label="Visum">{detail.visum}</Wert>
            {detail.kandidat && <Wert label="Kandidat"><NameLink art="kandidat" b={detail.kandidat} /></Wert>}
            {detail.kunde && <Wert label="Kunde"><NameLink art="kunde" b={detail.kunde} /></Wert>}
            {detail.kontakt && <Wert label="Kontakt">{detail.kontakt}</Wert>}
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
  return { aktionen, dialog, darf, erledigen };
}

function Limit({ n }: { n: number }) {
  return n >= START_MAX ? <p className="mt-2 text-[12px] text-warn-fg">Es werden höchstens {START_MAX} Einträge geladen. Bitte den Filter verwenden.</p> : null;
}

/* ---------- Daily News ---------- */

function News() {
  const q = useQuery({ queryKey: ['start', 'news'], queryFn: () => api<StartZeile[]>('/start/news') });
  const { aktionen, dialog } = useZeilenAktionen();
  const z = q.data ?? [];
  const spalten: Spalte<StartZeile>[] = [
    { key: 'name', label: 'Name', wert: (r) => name(r.kandidat), anzeige: (r) => <NameLink art="kandidat" b={r.kandidat} /> },
    { key: 'kunde', label: 'Kunde', wert: (r) => name(r.kunde), anzeige: (r) => <NameLink art="kunde" b={r.kunde} /> },
    { key: 'art', label: 'Art', wert: (r) => (r.faelligAm ? `To Do fällig (${r.art})` : r.art) },
    { key: 'info', label: `Info (${z.length} Einträge)`, wert: (r) => r.kurzinfo, className: 'w-full' },
    { key: 'visum', label: 'Visum', wert: (r) => r.visum },
  ];
  return (
    <>
      <p className="mb-2 text-[12px] text-muted">Tages-Meldungen: Aktivitäten von heute und offene To Do, die heute fällig sind.</p>
      <DataTable titel="Daily News" zeilen={z} spalten={spalten} aktionen={(r) => aktionen(r, false)} laedt={q.isLoading} startSort={{ key: 'art', ab: false }} leer="Heute keine Meldungen" />
      {dialog}
    </>
  );
}

/* ---------- Aktivitäten ---------- */

const LEER_FILTER: AktivitaetenFilter = { typ: 'kandidaten', von: '', bis: '', art: '', visum: '' };
const query = (f: AktivitaetenFilter) => new URLSearchParams(Object.entries(f).filter(([, v]) => v !== '')).toString();

function Aktivitaeten() {
  const [f, setF] = useState<AktivitaetenFilter>(LEER_FILTER);
  const [filterOffen, setFilterOffen] = useState(false);
  const benutzer = useBenutzer();
  const q = useQuery({ queryKey: ['start', 'aktivitaeten', f], queryFn: () => api<StartZeile[]>(`/start/aktivitaeten?${query(f)}`) });
  const { aktionen, dialog } = useZeilenAktionen();
  const kand = f.typ === 'kandidaten';
  const aktiv = !!(f.von || f.bis || f.art || f.visum);
  const set = (p: Partial<AktivitaetenFilter>) => setF((x) => ({ ...x, ...p }));

  const spalten: Spalte<StartZeile>[] = [
    datumSpalte(),
    {
      key: 'name', label: 'Name', wert: (r) => name(kand ? r.kandidat : r.kunde),
      anzeige: (r) => <NameLink art={kand ? 'kandidat' : 'kunde'} b={kand ? r.kandidat : r.kunde} />,
    },
    { key: 'kontakt', label: 'Kontakt', wert: (r) => r.kontakt ?? '' },
    { key: 'art', label: 'Aktivität', wert: (r) => r.art },
    { key: 'kurzinfo', label: 'Kurzinfo', wert: (r) => r.kurzinfo, className: 'w-full' },
    { key: 'visum', label: 'Visum', wert: (r) => r.visum },
  ];

  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <fieldset className="flex items-center gap-3 text-[13px]">
          <legend className="sr-only">Aktivitäten von</legend>
          {(['kandidaten', 'kunden'] as const).map((typ) => (
            <label key={typ} className="flex items-center gap-1.5">
              <input type="radio" name="akt-typ" className="accent-[var(--accent)]" checked={f.typ === typ} onChange={() => set({ typ })} />
              {typ === 'kandidaten' ? 'Kandidaten' : 'Kunden'}
            </label>
          ))}
        </fieldset>
        <span className="ml-auto flex items-center">
          <IconButton label={filterOffen ? 'Filter ausblenden' : 'Filter einblenden'} aria-expanded={filterOffen} onClick={() => setFilterOffen((x) => !x)} className={cn(aktiv && 'text-accent')}>
            <Filter size={16} />
          </IconButton>
          <a
            href={`/api/start/aktivitaeten.csv?${query(f)}`}
            download
            aria-label="Excel-Export"
            title="Excel-Export"
            className="inline-flex size-8 items-center justify-center rounded-ui text-muted hover:bg-surface-2 hover:text-fg"
          >
            <FileSpreadsheet size={16} />
          </a>
        </span>
      </div>
      {filterOffen && (
        <div className="mb-2 flex flex-wrap items-end gap-3 rounded-ui border border-line bg-surface px-3 py-2 text-[13px]">
          <FilterFeld label="Von">
            {(id) => <input id={id} type="date" className="input h-7" value={f.von} onChange={(e) => set({ von: e.target.value })} />}
          </FilterFeld>
          <FilterFeld label="Bis">
            {(id) => <input id={id} type="date" className="input h-7" value={f.bis} onChange={(e) => set({ bis: e.target.value })} />}
          </FilterFeld>
          <FilterFeld label="Aktivität">
            {(id) => (
              <select id={id} className="input h-7 w-auto" value={f.art} onChange={(e) => set({ art: e.target.value as AktivitaetenFilter['art'] })}>
                <option value="">Alle</option>
                {AKTIVITAETS_ARTEN.map((a) => <option key={a}>{a}</option>)}
              </select>
            )}
          </FilterFeld>
          <FilterFeld label="Visum">
            {(id) => (
              <select id={id} className="input h-7 w-auto" value={f.visum} onChange={(e) => set({ visum: e.target.value })}>
                <option value="">Alle</option>
                {(benutzer.data ?? []).map((b) => <option key={b.id} value={b.visum}>{`${b.visum} (${b.name})`}</option>)}
              </select>
            )}
          </FilterFeld>
          <button type="button" className="h-7 text-accent underline-offset-2 hover:underline disabled:text-muted disabled:no-underline" disabled={!aktiv} onClick={() => setF({ ...LEER_FILTER, typ: f.typ })}>
            Filter zurücksetzen
          </button>
        </div>
      )}
      <DataTable titel={`Aktivitäten ${kand ? 'Kandidaten' : 'Kunden'}`} zeilen={q.data ?? []} spalten={spalten} aktionen={(r) => aktionen(r)} laedt={q.isLoading} startSort={{ key: 'datum', ab: true }} leer="Keine Aktivitäten" />
      <Limit n={q.data?.length ?? 0} />
      {q.isError && <p role="alert" className="mt-2 text-danger">{q.error.message}</p>}
      {dialog}
    </>
  );
}

function FilterFeld({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = `filter-${label.toLowerCase()}`;
  return (
    <div className="flex flex-col gap-0.5">
      <label htmlFor={id} className="text-[12px] text-muted">{label}</label>
      {children(id)}
    </div>
  );
}

/* ---------- To Do ---------- */

function ToDo() {
  const [ansicht, setAnsicht] = useState<'meine' | 'filiale'>('meine');
  const q = useQuery({ queryKey: ['start', 'todo', ansicht], queryFn: () => api<StartZeile[]>(`/start/todo?ansicht=${ansicht}`) });
  const { aktionen, dialog, darf, erledigen } = useZeilenAktionen();
  const tabelle = (r: StartZeile) => [r.kandidat && 'Kandidat', r.kunde && 'Kunde'].filter(Boolean).join(' / ');

  const spalten: Spalte<StartZeile>[] = [
    { key: 'nr', label: 'Nr.', wert: (r) => r.nr, rechts: true },
    {
      key: 'faellig', label: 'Datum', wert: (r) => r.faelligAm ?? '',
      anzeige: (r) => <span className={cn('whitespace-nowrap tabular-nums', ueberfaellig(r) && 'font-semibold text-danger')}>{fmtDatum(r.faelligAm)}</span>,
    },
    { key: 'titel', label: 'Titel', wert: (r) => r.kurzinfo },
    { key: 'art', label: 'Aktivität', wert: (r) => r.art },
    { key: 'bezeichnung', label: 'Bezeichnung', wert: (r) => r.text.split('\n')[0] ?? '', className: 'max-w-64 truncate' },
    { key: 'kunde', label: 'Kunde', wert: (r) => name(r.kunde), anzeige: (r) => <NameLink art="kunde" b={r.kunde} /> },
    { key: 'kandidat', label: 'Kandidat', wert: (r) => name(r.kandidat), anzeige: (r) => <NameLink art="kandidat" b={r.kandidat} /> },
    { key: 'visum', label: 'Visum', wert: (r) => r.visum },
    {
      key: 'status', label: 'Status', wert: (r) => (r.erledigt ? 'erledigt' : 'offen'),
      anzeige: (r) => (
        <label className="flex items-center gap-1.5 whitespace-nowrap">
          <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={r.erledigt} disabled={!darf || erledigen.isPending} onChange={() => erledigen.mutate(r)} />
          {r.erledigt ? 'erledigt' : 'offen'}
        </label>
      ),
    },
    { key: 'tabelle', label: 'Tabelle', wert: tabelle },
  ];

  return (
    <>
      <fieldset className="mb-2 flex items-center gap-3 text-[13px]">
        <legend className="sr-only">Ansicht</legend>
        {(['meine', 'filiale'] as const).map((a) => (
          <label key={a} className="flex items-center gap-1.5">
            <input type="radio" name="todo-ansicht" className="accent-[var(--accent)]" checked={ansicht === a} onChange={() => setAnsicht(a)} />
            {a === 'meine' ? 'Meine To Do' : 'Alle To Do der Filiale'}
          </label>
        ))}
      </fieldset>
      <DataTable titel="To Do" zeilen={q.data ?? []} spalten={spalten} aktionen={(r) => aktionen(r)} laedt={q.isLoading} startSort={{ key: 'faellig', ab: false }} leer="Keine To Do" />
      <Limit n={q.data?.length ?? 0} />
      {dialog}
    </>
  );
}

/* ---------- Reiter, deren Daten in einem späteren Schritt kommen ---------- */

function Folgt({ titel, schritt, spalten }: { titel: string; schritt: number; spalten?: string[] }) {
  const text = `Die Daten für «${titel}» kommen mit Schritt ${schritt}.`;
  if (!spalten) {
    return <div className="rounded-ui border border-dashed border-line bg-surface px-5 py-8 text-center text-muted">{text}</div>;
  }
  const sp: Spalte<{ id: string }>[] = spalten.map((label, i) => ({ key: String(i), label, wert: () => '' }));
  return <DataTable titel={titel} zeilen={[]} spalten={sp} leer={text} />;
}
