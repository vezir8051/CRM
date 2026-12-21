/* Schritt 6: Statistik (Auswertungen mit Export), Datenfreigabe Backoffice und History, Mahnwesen History */
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Search } from 'lucide-react';
import {
  MAHN_ZEITRAEUME, type FreigabeErgebnis, type FreigabeHistoryZeile, type FreigabeZeile, type MahnungZeile, type StatistikBereich, type StatistikDef,
  type StatistikErgebnis,
} from '@crm/shared';
import { api } from '@/lib/api';
import { fmtDatum, fmtDatumZeit, heute } from '@/lib/format';
import { can, useMe } from '@/lib/session';
import { chf } from '@/lib/schritt5';
import { Button, cn, Dialog, IconButton } from '@/components/ui';
import { Hinweis, WorkArea, type Meldung } from '@/components/WorkArea';
import { Auswahl, Datum } from '@/components/form';
import { DataTable, type Spalte } from '@/components/DataTable';
import { NameLink } from '@/components/NameLink';
import { Radios } from './StartSchritt4';

const Betrag = ({ x }: { x: number | null }) => <span className="whitespace-nowrap tabular-nums">{x === null ? '' : chf(x)}</span>;

/* ---------- Statistik ---------- */

const BEREICH_LABEL: Record<StatistikBereich, string> = { mitarbeiter: 'Mitarbeiter', kunden: 'Kunden', allgemein: 'Listen Allgemein' };
type StatZeile = { id: string; zellen: (string | number | null)[] };

export function StatistikAnsicht({ bereich }: { bereich: StatistikBereich }) {
  const { data: me } = useMe();
  const darf = can(me, 'kandidat.lesen') && can(me, 'kunde.lesen');
  const defs = useQuery({ queryKey: ['statistik', bereich], queryFn: () => api<StatistikDef[]>(`/statistik?bereich=${bereich}`), enabled: darf });
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const [von, setVon] = useState(`${heute().slice(0, 4)}-01-01`);
  const [bis, setBis] = useState(heute());
  const def = defs.data?.find((d) => d.id === gewaehlt) ?? null;
  const p = def?.zeitraum ? `?von=${von}&bis=${bis}` : '';
  const ergebnis = useQuery({ queryKey: ['statistik-ergebnis', gewaehlt, p], queryFn: () => api<StatistikErgebnis>(`/statistik/${gewaehlt}${p}`), enabled: !!def && (!def.zeitraum || (!!von && !!bis)) });

  const defSpalten: Spalte<StatistikDef>[] = [
    {
      key: 'name', label: 'Name', wert: (r) => r.name,
      anzeige: (r) => (
        <button type="button" className={cn('text-left hover:underline', r.id === gewaehlt && 'font-semibold text-accent')} onClick={() => setGewaehlt(r.id)} aria-pressed={r.id === gewaehlt}>
          {r.name}
          <span className="block text-[12px] font-normal text-muted">{r.beschreibung}</span>
        </button>
      ),
    },
  ];
  const e = ergebnis.data;
  const zeilen: StatZeile[] = useMemo(() => (e?.zeilen ?? []).map((z, i) => ({ id: String(i), zellen: z })), [e]);
  const spalten: Spalte<StatZeile>[] = (e?.spalten ?? []).map((s, i) => ({
    key: String(i), label: s.label, rechts: !!s.art,
    wert: (r) => r.zellen[i] ?? (s.art ? -Infinity : ''),
    anzeige: (r) => {
      const v = r.zellen[i];
      if (v === null || v === undefined) return '';
      if (typeof v === 'number') return <span className="whitespace-nowrap tabular-nums">{s.art === 'chf' ? chf(v) : String(v)}</span>;
      return v;
    },
  }));
  const exportUrl = (f: string) => `/api/statistik/${gewaehlt}/export?format=${f}${p ? `&${p.slice(1)}` : ''}`;

  return (
    <WorkArea teile={['Statistik']} ansicht={BEREICH_LABEL[bereich]} knoepfe={false}>
      {!darf ? (
        <Hinweis text="Keine Berechtigung für Auswertungen." />
      ) : (
        <div className="grid gap-3 lg:grid-cols-[minmax(240px,1fr)_3fr]">
          <DataTable titel="Auswertungen" zeilen={defs.data ?? []} spalten={defSpalten} laedt={defs.isLoading} zeileAktiv={(r) => r.id === gewaehlt} leer="Keine Auswertungen" />
          <div className="min-w-0">
            {!def ? (
              <Hinweis text="Bitte links eine Auswertung wählen." />
            ) : (
              <>
                <div className="mb-2 flex flex-wrap items-end gap-3">
                  <div>
                    <h2 className="text-[15px] font-semibold">{def.name}</h2>
                    <p className="text-[12px] text-muted">{e?.untertitel ?? def.beschreibung}</p>
                  </div>
                  {def.zeitraum && (
                    <>
                      <Datum label={def.id === 'im-einsatz' ? 'Von (nicht genutzt)' : 'Von'} value={von} onChange={setVon} disabled={def.id === 'im-einsatz'} />
                      <Datum label={def.id === 'im-einsatz' ? 'Stichtag' : 'Bis'} value={bis} onChange={setBis} />
                    </>
                  )}
                  <span className="ml-auto flex gap-2" aria-label="Export">
                    {([['pdf', 'PDF'], ['xlsx', 'Excel'], ['docx', 'Word']] as const).map(([f, l]) => (
                      <a key={f} className={cn('inline-flex h-8 items-center gap-1.5 rounded-ui border border-line bg-surface px-3 text-[13px] font-medium hover:bg-surface-2', !e && 'pointer-events-none opacity-50')} href={exportUrl(f)} download aria-disabled={!e}>
                        <FileText size={14} aria-hidden /> {l}
                      </a>
                    ))}
                  </span>
                </div>
                {ergebnis.error && <p className="mb-2 text-danger">{ergebnis.error.message}</p>}
                {e && spalten.length > 0 ? <DataTable key={`${def.id}${p}`} titel={def.name} zeilen={zeilen} spalten={spalten} leer="Keine Daten im gewählten Zeitraum" /> : !ergebnis.error && <Hinweis text="Laden …" />}
              </>
            )}
          </div>
        </div>
      )}
    </WorkArea>
  );
}

/* ---------- Datenfreigabe Backoffice ---------- */

export function DatenfreigabeBackoffice() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const darfLesen = can(me, 'lohn.lesen');
  const darfFreigeben = can(me, 'lohn.schreiben');
  const [filiale, setFiliale] = useState('');
  const [kandidat, setKandidat] = useState('');
  const [kunde, setKunde] = useState('');
  const [auswahl, setAuswahl] = useState<Set<string>>(new Set());
  const [meldung, setMeldung] = useState<Meldung | null>(null);
  const q = useQuery({ queryKey: ['datenfreigabe'], queryFn: () => api<FreigabeZeile[]>('/datenfreigabe'), enabled: darfLesen });
  const alle = q.data ?? [];

  const optionen = (wert: (z: FreigabeZeile) => [string, string]) =>
    [...new Map(alle.map((z) => wert(z))).entries()].sort((a, b) => a[1].localeCompare(b[1], 'de-CH')) as [string, string][];
  const zeilen = alle
    .filter((z) => (!filiale || z.branchId === filiale) && (!kandidat || z.kandidatId === kandidat) && (!kunde || z.kundeId === kunde))
    .map((z) => ({ ...z, id: z.rapportId }));
  // Rapporte mit Lohnsperre (Kandidat › Lohnparameter) lassen sich nicht wählen
  const waehlbar = zeilen.filter((z) => !z.lohnsperre);
  const gewaehlt = waehlbar.filter((z) => auswahl.has(z.id));
  const alleGewaehlt = waehlbar.length > 0 && gewaehlt.length === waehlbar.length;

  const freigeben = useMutation({
    mutationFn: () => api<FreigabeErgebnis>('/datenfreigabe', { method: 'POST', body: { rapportIds: gewaehlt.map((z) => z.id) } }),
    onSuccess: (r) => {
      setAuswahl(new Set());
      void qc.invalidateQueries({ queryKey: ['datenfreigabe'] });
      void qc.invalidateQueries({ queryKey: ['datenfreigaben'] });
      void qc.invalidateQueries({ queryKey: ['rapporte'] });
      setMeldung({ art: 'ok', text: `${r.rapporte} Rapport(e) freigegeben: ${r.lohnpositionen} Lohnposition(en), ${r.fakturapositionen} Fakturaposition(en). ${r.freigaben.map((f) => f.name).join(', ')}.` });
    },
    onError: (e) => { setMeldung({ art: 'fehler', text: e.message }); void qc.invalidateQueries({ queryKey: ['datenfreigabe'] }); },
  });

  const umschalten = (id: string) => setAuswahl((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const spalten: Spalte<(typeof zeilen)[number]>[] = [
    {
      key: 'wahl', label: '', wert: (r) => (auswahl.has(r.id) ? 1 : 0), className: 'w-8',
      anzeige: (r) => <input type="checkbox" className="accent-[var(--accent)]" aria-label={`Rapport ${r.nr} vom ${fmtDatum(r.datum)} wählen`} checked={auswahl.has(r.id) && !r.lohnsperre} disabled={r.lohnsperre} title={r.lohnsperre ? 'Lohnsperre: keine Freigabe' : undefined} onChange={() => umschalten(r.id)} />,
    },
    { key: 'nr', label: 'Nummer', wert: (r) => r.nr, anzeige: (r) => <span className="tabular-nums">{r.nr}</span> },
    { key: 'datum', label: 'Datum', wert: (r) => r.datum, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(r.datum)}</span> },
    { key: 'ma', label: 'Mitarbeiter', wert: (r) => r.mitarbeiter, anzeige: (r) => <><NameLink art="kandidat" b={{ id: r.kandidatId, name: r.mitarbeiter }} />{r.lohnsperre && <span className="ml-2 rounded-full bg-warn-bg px-1.5 text-[11px] text-warn-fg">Lohnsperre</span>}</> },
    { key: 'stdMa', label: 'Stunden', wert: (r) => r.stundenMa, rechts: true, anzeige: (r) => <Betrag x={r.stundenMa} /> },
    { key: 'kunde', label: 'Kunde', wert: (r) => r.kunde, anzeige: (r) => <NameLink art="kunde" b={{ id: r.kundeId, name: r.kunde }} /> },
    { key: 'stdKu', label: 'Stunden', wert: (r) => r.stundenKu, rechts: true, anzeige: (r) => <Betrag x={r.stundenKu} /> },
    { key: 'diff', label: 'Diff.', wert: (r) => r.diff, rechts: true, anzeige: (r) => <span className={cn('whitespace-nowrap tabular-nums', r.diff !== 0 && 'font-semibold')}>{chf(r.diff)}</span> },
    { key: 'netto', label: 'Netto', wert: (r) => r.netto ?? -1, rechts: true, anzeige: (r) => (r.netto === null ? <span className="text-muted">kein Tarif</span> : <Betrag x={r.netto} />) },
  ];
  const summe = gewaehlt.reduce((s, z) => s + (z.netto ?? 0), 0);

  return (
    <WorkArea teile={['Sonstiges']} ansicht="Datenfreigabe Backoffice" knoepfe={false} meldung={meldung}>
      {!darfLesen ? (
        <Hinweis text="Die Datenfreigabe ist nur für das Backoffice." />
      ) : (
        <>
          <div className="mb-2 grid gap-3 sm:grid-cols-3">
            <Auswahl label="Filiale" value={filiale} onChange={setFiliale} leer="Alle" optionen={optionen((z) => [z.branchId, z.filiale])} />
            <Auswahl label="Kandidat" value={kandidat} onChange={setKandidat} leer="Alle" optionen={optionen((z) => [z.kandidatId, z.mitarbeiter])} />
            <Auswahl label="Kunde" value={kunde} onChange={setKunde} leer="Alle" optionen={optionen((z) => [z.kundeId, z.kunde])} />
          </div>
          <div className="mb-2 flex flex-wrap items-center gap-3 text-[13px]">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" className="accent-[var(--accent)]" checked={alleGewaehlt} disabled={waehlbar.length === 0} onChange={() => setAuswahl(alleGewaehlt ? new Set() : new Set(waehlbar.map((z) => z.id)))} />
              Alle {waehlbar.length} Rapporte wählen
            </label>
            <span className="text-muted">
              {gewaehlt.length} gewählt{gewaehlt.length > 0 && <>, Netto <span className="tabular-nums">CHF {chf(summe)}</span></>}
            </span>
            <Button
              variant="primary"
              className="ml-auto"
              disabled={!darfFreigeben || gewaehlt.length === 0 || freigeben.isPending}
              onClick={() => window.confirm(`${gewaehlt.length} Rapport(e) an Lohn und Faktura freigeben? Freigegebene Rapporte können nicht mehr gelöscht werden.`) && freigeben.mutate()}
            >
              Freigabe an Lohn und Faktura
            </Button>
          </div>
          <DataTable titel="Rapporte" zeilen={zeilen} spalten={spalten} laedt={q.isLoading} startSort={{ key: 'datum', ab: false }} leer="Keine offenen Rapporte" zeileAktiv={(r) => auswahl.has(r.id)} />
        </>
      )}
    </WorkArea>
  );
}

/* ---------- Datenfreigabe History ---------- */

export function DatenfreigabeHistory() {
  const { data: me } = useMe();
  const darf = can(me, 'lohn.lesen');
  const q = useQuery({ queryKey: ['datenfreigaben'], queryFn: () => api<FreigabeHistoryZeile[]>('/datenfreigaben'), enabled: darf });
  const oeffnen = (id: string) => window.open(`/api/datenfreigabe/${id}/datei`, '_blank', 'noopener');
  const spalten: Spalte<FreigabeHistoryZeile>[] = [
    { key: 'name', label: 'Name', wert: (r) => r.name, anzeige: (r) => <button type="button" className="text-left hover:underline" onClick={() => oeffnen(r.id)}>{r.name}</button> },
    { key: 'typ', label: 'Dokumententyp', wert: (r) => r.typ, anzeige: (r) => <>{r.typ} <span className="text-muted">({r.anzahl} Rapporte)</span></> },
    { key: 'am', label: 'Datum erstellt', wert: (r) => r.erstelltAm, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatumZeit(r.erstelltAm)}</span> },
    { key: 'visum', label: 'Visum erstellt', wert: (r) => r.erstelltVisum },
  ];
  return (
    <WorkArea teile={['Sonstiges']} ansicht="Datenfreigabe History" knoepfe={false}>
      {!darf ? (
        <Hinweis text="Die Datenfreigabe ist nur für das Backoffice." />
      ) : (
        <DataTable
          titel="Datenfreigaben"
          zeilen={q.data ?? []}
          spalten={spalten}
          laedt={q.isLoading}
          startSort={{ key: 'am', ab: true }}
          leer="Noch keine Datenfreigaben"
          aktionen={(r) => <IconButton label={`${r.name} öffnen`} onClick={() => oeffnen(r.id)}><FileText size={15} /></IconButton>}
        />
      )}
    </WorkArea>
  );
}

/* ---------- Faktura: Mahnwesen History ---------- */

const ZEITRAUM_LABEL: Record<(typeof MAHN_ZEITRAEUME)[number], string> = { '30': '30 Tage', '90': '90 Tage', '180': '180 Tage', alle: 'Unlimitiert' };
type MahnZeitraum = (typeof MAHN_ZEITRAEUME)[number];

export function MahnwesenHistory() {
  const { data: me } = useMe();
  const darf = can(me, 'faktura.lesen');
  const [eingabe, setEingabe] = useState('');
  const [suche, setSuche] = useState('');
  const [tage, setTage] = useState<MahnZeitraum>('90');
  const [details, setDetails] = useState<MahnungZeile | null>(null);
  const p = new URLSearchParams({ tage, ...(suche ? { suche } : {}) });
  const q = useQuery({ queryKey: ['mahnungen', p.toString()], queryFn: () => api<MahnungZeile[]>(`/mahnungen?${p}`), enabled: darf });
  const offen = (m: MahnungZeile) => m.fakturen.reduce((s, f) => s + f.offen, 0);
  const spalten: Spalte<MahnungZeile>[] = [
    { key: 'kundenNr', label: 'Kundennr.', wert: (r) => r.kundenNr, anzeige: (r) => <span className="tabular-nums">{r.kundenNr}</span> },
    { key: 'kunde', label: 'Kunde', wert: (r) => r.kunde, anzeige: (r) => <NameLink art="kunde" b={{ id: r.kundeId, name: r.kunde }} /> },
    { key: 'fakturen', label: 'Fakturas', wert: (r) => r.fakturen.map((f) => f.nr).join(', '), anzeige: (r) => <span className="tabular-nums">{r.fakturen.map((f) => f.nr).join(', ')}</span> },
    { key: 'datum', label: 'Datum der Aktion', wert: (r) => r.datum, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(r.datum)}</span> },
    { key: 'stufe', label: 'Mahnstufen', wert: (r) => r.stufe, anzeige: (r) => <span className="tabular-nums">{r.stufe}. Mahnung</span> },
    { key: 'versand', label: 'Versandart', wert: (r) => r.versandart },
    { key: 'empf', label: 'Empfänger', wert: (r) => r.empfaenger },
    {
      key: 'details', label: 'Details', wert: (r) => r.details ?? '',
      anzeige: (r) => <button type="button" className="text-accent hover:underline" onClick={() => setDetails(r)} aria-label={`Details Mahnung ${r.kunde} vom ${fmtDatum(r.datum)}`}>Details</button>,
    },
  ];
  return (
    <WorkArea teile={['Faktura']} ansicht="Mahnwesen History" knoepfe={false}>
      {!darf ? (
        <Hinweis text="Das Mahnwesen ist nur für das Backoffice." />
      ) : (
        <>
          <form className="mb-2 flex flex-wrap items-center gap-3" onSubmit={(e) => { e.preventDefault(); setSuche(eingabe.trim()); }} role="search">
            <input
              type="search" className="input max-w-xs" placeholder="Fakturanummer oder Kundenname" aria-label="Suche nach Fakturanummer oder Kundenname"
              value={eingabe} onChange={(e) => { setEingabe(e.target.value); if (!e.target.value) setSuche(''); }} autoComplete="off" spellCheck={false} maxLength={100}
            />
            <Button type="submit"><Search size={14} aria-hidden /> Suchen</Button>
            <Radios name="mahn-tage" label="Zeitraum" wert={tage} onChange={setTage} optionen={MAHN_ZEITRAEUME.map((z) => [z, ZEITRAUM_LABEL[z]] as const)} />
          </form>
          <DataTable titel="Mahnungen" zeilen={q.data ?? []} spalten={spalten} laedt={q.isLoading} startSort={{ key: 'datum', ab: true }} leer="Keine Mahnungen im gewählten Zeitraum" />
        </>
      )}
      <Dialog open={!!details} onClose={() => setDetails(null)} title={details ? `${details.stufe}. Mahnung: ${details.kunde}` : ''}>
        {details && (
          <div className="space-y-3 text-[13px]">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="text-muted">Datum</dt><dd className="tabular-nums">{fmtDatum(details.datum)}</dd>
              <dt className="text-muted">Versandart</dt><dd>{details.versandart}</dd>
              <dt className="text-muted">Empfänger</dt><dd>{details.empfaenger}</dd>
              <dt className="text-muted">Visum</dt><dd>{details.visum}</dd>
            </dl>
            <table className="w-full text-left">
              <thead><tr className="border-b border-line text-muted"><th className="py-1">Faktura</th><th>Datum</th><th>Fällig am</th><th className="text-right">Offen CHF</th></tr></thead>
              <tbody>
                {details.fakturen.map((f) => (
                  <tr key={f.id} className="border-b border-line"><td className="py-1 tabular-nums">{f.nr}</td><td className="tabular-nums">{fmtDatum(f.datum)}</td><td className="tabular-nums">{fmtDatum(f.faelligAm)}</td><td className="text-right"><Betrag x={f.offen} /></td></tr>
                ))}
                <tr><td className="py-1 font-semibold" colSpan={3}>Total</td><td className="text-right font-semibold"><Betrag x={offen(details)} /></td></tr>
              </tbody>
            </table>
            {details.details && <p className="whitespace-pre-line">{details.details}</p>}
          </div>
        )}
      </Dialog>
    </WorkArea>
  );
}
