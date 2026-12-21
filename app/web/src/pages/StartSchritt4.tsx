/* Startseite, Reiter aus Schritt 4: Vakanzen, Bewerbungen, Bewerbungen von der Homepage, Suche (4.1) */
import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, History } from 'lucide-react';
import {
  BEWERBUNG_ART, BEWERBUNG_STATUS_LISTE, SPRACHNIVEAUS, SUCHE_FUER, SUCH_ARTEN, VAKANZ_ANSICHTEN,
  type BewerbungZeile, type ListEntry, type SuchArt, type SucheKriterien, type VakanzZeile,
} from '@crm/shared';
import { api } from '@/lib/api';
import { fmtDatum, fmtDatumZeit } from '@/lib/format';
import { can, useMe } from '@/lib/session';
import { getTreffer, setTreffer } from '@/lib/suchtreffer';
import { Button, cn, IconButton } from '@/components/ui';
import { DataTable, type Spalte } from '@/components/DataTable';
import { NameLink, useAktivieren } from '@/components/NameLink';
import { VerlaufDialog } from './Bewerbung';

export const Radios = <T extends string>({ name, wert, optionen, onChange, label }: { name: string; wert: T; optionen: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string }) => (
  <fieldset className="flex flex-wrap items-center gap-3 text-[13px]">
    <legend className="sr-only">{label}</legend>
    {optionen.map(([v, l]) => (
      <label key={v} className="flex items-center gap-1.5">
        <input type="radio" name={name} className="accent-[var(--accent)]" checked={wert === v} onChange={() => onChange(v)} />
        {l}
      </label>
    ))}
  </fieldset>
);

/* ---------- Vakanzen ---------- */

const ANSICHT_LABEL: Record<(typeof VAKANZ_ANSICHTEN)[number], string> = { offen: 'Offene Vakanzen', meine: 'Meine Vakanzen', alle: 'Alle Vakanzen' };
/** Öffentliche Informationen des SECO zur Stellenmeldepflicht */
const STELLENMELDEPFLICHT = 'https://www.arbeit.swiss/secoalv/de/home/menue/unternehmen/stellenmeldepflicht.html';

export function StartVakanzen() {
  const [ansicht, setAnsicht] = useState<(typeof VAKANZ_ANSICHTEN)[number]>('offen');
  const q = useQuery({ queryKey: ['vakanzen', 'start', ansicht, ''], queryFn: () => api<VakanzZeile[]>(`/vakanzen?ansicht=${ansicht}`) });
  const aktivieren = useAktivieren();
  const spalten: Spalte<VakanzZeile>[] = [
    { key: 'nr', label: 'Nr.', wert: (r) => r.nr, rechts: true },
    { key: 'datum', label: 'Datum', wert: (r) => r.datum, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(r.datum)}</span> },
    { key: 'firma', label: 'Firma', wert: (r) => r.firma, anzeige: (r) => <NameLink art="kunde" b={{ id: r.kundeId, name: r.firma }} /> },
    {
      key: 'bezeichnung', label: 'Bezeichnung', wert: (r) => r.bezeichnung,
      anzeige: (r) => (
        <button type="button" className="text-left text-accent underline-offset-2 hover:underline" onClick={() => aktivieren('kunde', r.kundeId, `vakanzen?vakanz=${r.id}`)}>
          {r.bezeichnung}
        </button>
      ),
    },
    { key: 'bemerkung', label: 'Bemerkung (intern)', wert: (r) => r.bemerkungIntern, className: 'max-w-72 truncate' },
    { key: 'export', label: 'Export am', wert: (r) => r.exportAm ?? '', anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatumZeit(r.exportAm)}</span> },
    { key: 'berater', label: 'Berater', wert: (r) => r.berater },
  ];
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <Radios name="vak-ansicht" label="Ansicht" wert={ansicht} onChange={setAnsicht} optionen={VAKANZ_ANSICHTEN.map((a) => [a, ANSICHT_LABEL[a]] as const)} />
        <a
          href={STELLENMELDEPFLICHT}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-auto inline-flex items-center gap-1 rounded-ui px-2 py-1 text-[13px] text-accent hover:bg-surface-2"
          title="Stellenmeldepflicht: Informationen und Berufsliste auf arbeit.swiss (öffnet neues Fenster)"
        >
          <ExternalLink size={15} aria-hidden="true" />
          Stellenmeldepflicht
        </a>
      </div>
      <DataTable titel={ANSICHT_LABEL[ansicht]} zeilen={q.data ?? []} spalten={spalten} laedt={q.isLoading} startSort={{ key: 'datum', ab: true }} leer="Keine Vakanzen" />
      {q.isError && <p role="alert" className="mt-2 text-danger">{q.error.message}</p>}
    </>
  );
}

/* ---------- Bewerbungen und Bewerbungen von der Homepage ---------- */

export function StartBewerbungen({ homepage }: { homepage?: boolean }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const darf = can(me, 'kandidat.schreiben');
  const [status, setStatus] = useState('');
  const [art, setArt] = useState('');
  const [markiert, setMarkiert] = useState<Set<string>>(new Set());
  const [neuerStatus, setNeuerStatus] = useState<string>(BEWERBUNG_STATUS_LISTE[0]);
  const [verlauf, setVerlauf] = useState<BewerbungZeile | null>(null);
  const filter = new URLSearchParams({ ...(homepage ? { quelle: 'Homepage' } : {}), ...(status ? { status } : {}), ...(art && !homepage ? { art } : {}) }).toString();
  const q = useQuery({ queryKey: ['bewerbungen', 'start', filter], queryFn: () => api<BewerbungZeile[]>(`/bewerbungen?${filter}`) });
  const zeilen = q.data ?? [];
  useEffect(() => setMarkiert(new Set()), [filter]);

  const m = useMutation({
    mutationFn: () => api<{ geaendert: number }>('/bewerbungen/status', { method: 'POST', body: { ids: [...markiert], status: neuerStatus, bemerkung: '' } }),
    onSuccess: () => {
      setMarkiert(new Set());
      void qc.invalidateQueries({ queryKey: ['bewerbungen'] });
    },
  });
  const umschalten = (id: string) =>
    setMarkiert((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const alle = zeilen.length > 0 && zeilen.every((z) => markiert.has(z.id));

  const wahl: Spalte<BewerbungZeile> = {
    key: 'wahl', label: 'Wahl', wert: (r) => (markiert.has(r.id) ? 0 : 1),
    anzeige: (r) => <input type="checkbox" aria-label={`Nr. ${r.nr} markieren`} className="size-4 accent-[var(--accent)]" checked={markiert.has(r.id)} onChange={() => umschalten(r.id)} />,
  };
  const datum: Spalte<BewerbungZeile> = { key: 'datum', label: 'Datum', wert: (r) => r.datum, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(r.datum)}</span> };
  const kandidat = (label: string): Spalte<BewerbungZeile> => ({ key: 'kandidat', label, wert: (r) => r.kandidat, anzeige: (r) => <NameLink art="kandidat" b={{ id: r.kandidatId, name: r.kandidat }} /> });
  const spalten: Spalte<BewerbungZeile>[] = homepage
    ? [
        wahl, datum, kandidat('Name / Vorname'),
        { key: 'vakanz', label: 'Bewerbung auf Vakanz', wert: (r) => `${r.bezeichnung} (${r.kunde})` },
        { key: 'berater', label: 'BeraterIn', wert: (r) => r.berater },
        { key: 'bemerkung', label: 'Bemerkung', wert: (r) => r.bemerkung, className: 'max-w-64 truncate' },
        { key: 'quelle', label: 'Quelle', wert: (r) => r.quelle },
        { key: 'status', label: 'Status', wert: (r) => r.status },
      ]
    : [
        wahl,
        { key: 'nr', label: 'Nr.', wert: (r) => r.nr, rechts: true },
        datum,
        { key: 'bezeichnung', label: 'Bezeichnung', wert: (r) => r.bezeichnung },
        { key: 'kunde', label: 'Kunde', wert: (r) => r.kunde, anzeige: (r) => <NameLink art="kunde" b={{ id: r.kundeId, name: r.kunde }} /> },
        kandidat('Kandidat'),
        { key: 'berater', label: 'Berater', wert: (r) => r.berater },
        { key: 'art', label: 'Art', wert: (r) => r.art },
        { key: 'status', label: 'Status', wert: (r) => r.status },
      ];

  return (
    <>
      <div className="mb-2 flex flex-wrap items-end gap-3 text-[13px]">
        <div className="flex flex-col gap-0.5">
          <label htmlFor="bew-status" className="text-[12px] text-muted">Status</label>
          <select id="bew-status" className="input h-7 w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Alle</option>
            {BEWERBUNG_STATUS_LISTE.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        {!homepage && (
          <div className="flex flex-col gap-0.5">
            <label htmlFor="bew-art" className="text-[12px] text-muted">Art</label>
            <select id="bew-art" className="input h-7 w-auto" value={art} onChange={(e) => setArt(e.target.value)}>
              <option value="">Alle</option>
              {BEWERBUNG_ART.map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
        )}
        {homepage && (
          <label className="flex h-7 items-center gap-1.5">
            <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={alle} disabled={!zeilen.length} onChange={() => setMarkiert(alle ? new Set() : new Set(zeilen.map((z) => z.id)))} />
            Alle an-/abwählen
          </label>
        )}
        {darf && (
          <div className="ml-auto flex items-end gap-1.5">
            <div className="flex flex-col gap-0.5">
              <label htmlFor="bew-neu" className="text-[12px] text-muted">Status für markierte</label>
              <select id="bew-neu" className="input h-7 w-auto" value={neuerStatus} onChange={(e) => setNeuerStatus(e.target.value)}>
                {BEWERBUNG_STATUS_LISTE.map((s) => <option key={s}>{s}</option>)}
              </select>
            </div>
            <Button className="h-7" disabled={!markiert.size || m.isPending} onClick={() => m.mutate()}>
              Setzen ({markiert.size})
            </Button>
          </div>
        )}
      </div>
      <DataTable
        titel={homepage ? 'Bewerbungen von der Homepage' : 'Bewerbungen'}
        zeilen={zeilen}
        spalten={spalten}
        laedt={q.isLoading}
        startSort={{ key: 'datum', ab: true }}
        zeileAktiv={(r) => markiert.has(r.id)}
        leer="Keine Bewerbungen"
        aktionen={(r) => (
          <IconButton label={`Verlauf: Nr. ${r.nr}`} onClick={() => setVerlauf(r)}>
            <History size={15} />
          </IconButton>
        )}
      />
      {m.data && <p role="status" className="mt-2 text-[12px] text-muted">{m.data.geaendert} Bewerbung(en) geändert.</p>}
      {(m.error ?? q.error) && <p role="alert" className="mt-2 text-danger">{(m.error ?? q.error)!.message}</p>}
      {homepage && <p className="mt-2 text-[12px] text-muted">Bewerbungen mit der Quelle «Homepage». Eine automatische Übernahme von der Webseite gibt es noch nicht.</p>}
      <VerlaufDialog b={verlauf} onClose={() => setVerlauf(null)} />
    </>
  );
}

/* ---------- Suche (4.1) ---------- */

const SUCH_LABEL: Record<SuchArt, string> = {
  umkreis: 'Umkreissuche', beruf: 'Berufssuche', sprache: 'Suche nach Sprachen', debitor: 'Debitorensuche',
  verfuegbar: 'Verfügbare Kandidaten', eu: 'DSGVO EU-Kandidaten', plz: 'Postleitzahl',
};
const heute = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zurich' }).format(new Date());

export function StartSuche() {
  const [art, setArt] = useState<SuchArt>('umkreis');
  const [methode, setMethode] = useState<'neu' | 'weiter'>('neu');
  const [fuer, setFuer] = useState<'kandidat' | 'kunde'>('kandidat');
  const [f, setF] = useState({ plz: '', ort: '', km: '10', beruf: '', sprache: '', mindestens: '', text: '', am: heute(), von: '', bis: '' });
  const [info, setInfo] = useState<{ fehler: boolean; text: string } | null>(null);
  const moeglich = SUCHE_FUER[art];
  const fuerJetzt = moeglich.includes(fuer) ? fuer : moeglich[0]!;
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  // F9 = Neue Suche, F10 = Weiterführende Suche
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F9' || e.key === 'F10') {
        e.preventDefault();
        setMethode(e.key === 'F9' ? 'neu' : 'weiter');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const kriterien = (): { k: SucheKriterien; titel: string } => {
    switch (art) {
      case 'umkreis': return { k: { art, plz: f.plz.trim(), ort: f.ort.trim(), km: Number(f.km) }, titel: `${[f.plz, f.ort].filter(Boolean).join(' ')}, ${f.km} km` };
      case 'beruf': return { k: { art, beruf: f.beruf }, titel: `Beruf «${f.beruf}»` };
      case 'sprache': return { k: { art, sprache: f.sprache, mindestens: f.mindestens as (typeof SPRACHNIVEAUS)[number] | '' }, titel: `${f.sprache}${f.mindestens ? ` ab ${f.mindestens}` : ''}` };
      case 'debitor': return { k: { art, text: f.text }, titel: `Debitor «${f.text}»` };
      case 'verfuegbar': return { k: { art, am: f.am }, titel: `verfügbar am ${fmtDatum(f.am)}` };
      case 'eu': return { k: { art }, titel: 'Wohnsitz EU/EWR' };
      case 'plz': return { k: { art, von: f.von.trim(), bis: f.bis.trim() }, titel: `PLZ ${f.von}–${f.bis}` };
    }
  };

  const m = useMutation({
    mutationFn: (body: { fuer: string; kriterien: SucheKriterien; innerhalb?: string[] }) => api<ListEntry[]>('/suche', { method: 'POST', body }),
  });

  const suchen = (e: FormEvent) => {
    e.preventDefault();
    const liste = fuerJetzt === 'kandidat' ? 'kandidaten' : 'kunden';
    const vorher = getTreffer();
    if (methode === 'weiter' && vorher?.liste !== liste) {
      setInfo({ fehler: true, text: `Keine vorherige Trefferliste für ${fuerJetzt === 'kandidat' ? 'Kandidaten' : 'Kunden'}. Bitte zuerst eine neue Suche.` });
      return;
    }
    const { k, titel } = kriterien();
    m.mutate(
      { fuer: fuerJetzt, kriterien: k, ...(methode === 'weiter' ? { innerhalb: vorher!.eintraege.map((x) => x.id) } : {}) },
      {
        onSuccess: (eintraege) => {
          const t = methode === 'weiter' ? `${vorher!.titel.replace(/ \(\d+\)$/, '')} + ${titel}` : `${SUCH_LABEL[art]}: ${titel}`;
          setTreffer({ liste, titel: `${t} (${eintraege.length})`, eintraege });
          setInfo({ fehler: false, text: `${eintraege.length} Treffer. Sie stehen jetzt in der linken Spalte.` });
        },
        onError: (err) => setInfo({ fehler: true, text: err.message }),
      },
    );
  };

  const feld = (label: string, key: keyof typeof f, props: { type?: string; maxLength?: number; inputMode?: 'numeric'; placeholder?: string; className?: string } = {}) => (
    <div className={cn('flex flex-col gap-0.5', props.className)}>
      <label htmlFor={`suche-${key}`} className="text-[12px] font-semibold text-muted">{label}</label>
      <input id={`suche-${key}`} className="input" type={props.type ?? 'text'} value={f[key]} maxLength={props.maxLength ?? 100} inputMode={props.inputMode} placeholder={props.placeholder} autoComplete="off" spellCheck={false} onChange={(e) => set({ [key]: e.target.value })} />
    </div>
  );

  return (
    <>
      <div role="tablist" aria-label="Suchart" className="mb-3 flex flex-wrap gap-1">
        {SUCH_ARTEN.map((a) => (
          <button
            key={a}
            role="tab"
            type="button"
            aria-selected={art === a}
            onClick={() => { setArt(a); setInfo(null); }}
            className={cn('rounded-ui border px-2.5 py-1 text-[13px] whitespace-nowrap', art === a ? 'border-accent bg-accent-soft font-semibold' : 'border-line bg-surface text-muted hover:text-fg')}
          >
            {SUCH_LABEL[a]}
          </button>
        ))}
      </div>
      <form onSubmit={suchen} className="rounded-ui border border-line bg-surface p-3" aria-label={SUCH_LABEL[art]}>
        <div className="mb-3 flex flex-wrap items-center gap-4">
          <Radios name="such-methode" label="Suchmethode" wert={methode} onChange={setMethode} optionen={[['neu', 'Neue Suche (F9)'], ['weiter', 'Weiterführende Suche (F10)']]} />
          <div className="flex items-center gap-1.5 text-[13px]">
            <label htmlFor="such-fuer" className="text-muted">Suchen nach</label>
            <select id="such-fuer" className="input h-7 w-auto" value={fuerJetzt} onChange={(e) => setFuer(e.target.value as 'kandidat' | 'kunde')}>
              <option value="kandidat" disabled={!moeglich.includes('kandidat')}>Kandidat</option>
              <option value="kunde" disabled={!moeglich.includes('kunde')}>Kunde</option>
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          {art === 'umkreis' && (
            <>
              {feld('PLZ', 'plz', { inputMode: 'numeric', maxLength: 4, className: 'w-24' })}
              {feld('Ort', 'ort', { className: 'w-56' })}
              {feld('Umkreis (Km)', 'km', { type: 'number', className: 'w-28' })}
            </>
          )}
          {art === 'beruf' && feld('Beruf', 'beruf', { className: 'w-72', placeholder: 'z. B. Elektroinstallateur' })}
          {art === 'sprache' && (
            <>
              {feld('Sprache', 'sprache', { className: 'w-56', placeholder: 'z. B. Französisch' })}
              <div className="flex flex-col gap-0.5">
                <label htmlFor="suche-niveau" className="text-[12px] font-semibold text-muted">Mündlich mindestens</label>
                <select id="suche-niveau" className="input w-40" value={f.mindestens} onChange={(e) => set({ mindestens: e.target.value })}>
                  <option value="">beliebig</option>
                  {SPRACHNIVEAUS.map((n) => <option key={n}>{n}</option>)}
                </select>
              </div>
            </>
          )}
          {art === 'debitor' && feld('Debitor (Nr. oder Firma)', 'text', { className: 'w-72' })}
          {art === 'verfuegbar' && feld('Verfügbar am', 'am', { type: 'date', className: 'w-44' })}
          {art === 'eu' && <p className="text-[13px] text-muted">Kandidaten mit Wohnsitz in einem Staat der EU oder des EWR (dort gilt zusätzlich die DSGVO).</p>}
          {art === 'plz' && (
            <>
              {feld('PLZ von', 'von', { inputMode: 'numeric', maxLength: 4, className: 'w-24' })}
              {feld('PLZ bis', 'bis', { inputMode: 'numeric', maxLength: 4, className: 'w-24' })}
            </>
          )}
          <Button type="submit" variant="primary" disabled={m.isPending}>{m.isPending ? 'Suchen …' : 'Suchen'}</Button>
        </div>
        {info && <p role={info.fehler ? 'alert' : 'status'} className={cn('mt-3 text-[13px]', info.fehler ? 'text-danger' : 'text-fg')}>{info.text}</p>}
      </form>
      {art === 'umkreis' && <p className="mt-2 text-[12px] text-muted">Luftlinie ab der PLZ (Koordinaten: amtliches Ortschaftenverzeichnis swisstopo). Nur Adressen in der Schweiz und in Liechtenstein.</p>}
    </>
  );
}
