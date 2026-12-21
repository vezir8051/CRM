/* Linke Spalte (Abschnitt 3.1): Logo, Reiter, Suchfeld, gespeicherte Suchen, Liste, Anzahl mit Status-Punkt */
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, X } from 'lucide-react';
import type { Kriterien, Liste, ListEntry, SavedSearch } from '@crm/shared';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { useMe, useSetPrefs } from '@/lib/session';
import { Button, cn, Dialog, Field, IconButton } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { setTreffer, useTreffer } from '@/lib/suchtreffer';
import { verlassenOk } from '@/lib/entwurf';

const TABS: { key: Liste; label: string; alle: string; anzahl: string }[] = [
  { key: 'kandidaten', label: 'Kandidaten', alle: 'Alle Kandidaten', anzahl: 'Anzahl Kandidaten' },
  { key: 'kunden', label: 'Kunden', alle: 'Alle Kunden', anzahl: 'Anzahl Kunden' },
  { key: 'kontakte', label: 'Kontakte', alle: 'Alle Kontakte', anzahl: 'Anzahl Kontakte' },
];

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function LeftColumn({ liste, setListe, onPick }: { liste: Liste; setListe: (l: Liste) => void; onPick?: () => void }) {
  const t = useT();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const { data: me } = useMe();
  const setPrefs = useSetPrefs();
  const [q, setQ] = useState('');
  const query = norm(useDeferredValue(q).trim());
  const [sucheId, setSucheId] = useState<Record<Liste, string>>({ kandidaten: '', kunden: '', kontakte: '' });
  const [neueSuche, setNeueSuche] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const tab = TABS.find((x) => x.key === liste)!;
  const aktiveSuche = sucheId[liste];

  const list = useQuery({
    queryKey: ['liste', liste, aktiveSuche],
    queryFn: () => api<ListEntry[]>(`/liste/${liste}${aktiveSuche ? `?suche=${aktiveSuche}` : ''}`),
  });
  const suchen = useQuery({ queryKey: ['suchen'], queryFn: () => api<SavedSearch[]>('/suchen') });
  const health = useQuery({ queryKey: ['health'], queryFn: () => api<{ ok: boolean }>('/health'), refetchInterval: 30_000, retry: false });
  const loeschen = useMutation({
    mutationFn: (id: string) => api(`/suchen/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setSucheId((s) => ({ ...s, [liste]: '' }));
      qc.invalidateQueries({ queryKey: ['suchen'] });
    },
  });

  // Tastatur: «/» fokussiert die Suche, Alt+1..3 wechselt den Reiter
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
      if (e.key === '/' && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.altKey && ['1', '2', '3'].includes(e.key)) {
        e.preventDefault();
        setListe(TABS[Number(e.key) - 1]!.key);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setListe]);

  const alleTreffer = useTreffer();
  const treffer = alleTreffer?.liste === liste ? alleTreffer : null;
  const sorted = useMemo(() => [...(treffer?.eintraege ?? list.data ?? [])].sort((a, b) => a.label.localeCompare(b.label, 'de-CH')), [list.data, treffer]);
  // Mehrere Wörter: alle müssen vorkommen, die Reihenfolge ist egal («meier hans» findet «Hans Meier»)
  const shown = useMemo(() => {
    const woerter = query.split(/\s+/).filter(Boolean);
    return woerter.length ? sorted.filter((r) => { const text = norm(`${r.label} ${r.nr}`); return woerter.every((w) => text.includes(w)); }) : sorted;
  }, [sorted, query]);

  const aktivId = liste === 'kandidaten' ? me?.prefs.aktiverKandidatId : liste === 'kunden' ? me?.prefs.aktiverKundeId : params.get('kontakt');

  // Neuer Einsatz, neue Festvermittlung, Bewerbung: der Klick übernimmt den Datensatz ins Formular. Kunden History: Firma wechseln, Ansicht bleibt.
  const { pathname } = useLocation();
  const bleiben =
    (pathname === '/verleih/neu' && !params.get('einsatz')) || (pathname === '/vermittlung/neu' && !params.get('fest')) || pathname === '/bewerbung/bewerbung' || (pathname === '/kunde/history' && liste === 'kunden');

  const pick = (r: ListEntry) => {
    if (bleiben) {
      setPrefs.mutate(liste === 'kandidaten' ? { aktiverKandidatId: r.id } : { aktiverKundeId: liste === 'kunden' ? r.id : r.customerId! });
      onPick?.();
      return;
    }
    if (!verlassenOk()) return;
    if (liste === 'kandidaten') {
      setPrefs.mutate({ aktiverKandidatId: r.id });
      navigate('/kandidat/profil');
    } else if (liste === 'kunden') {
      setPrefs.mutate({ aktiverKundeId: r.id });
      navigate('/kunde/profil');
    } else {
      setPrefs.mutate({ aktiverKundeId: r.customerId! });
      navigate(`/kunde/kontakte?kontakt=${r.id}`);
    }
    onPick?.();
  };

  const eigene = (suchen.data ?? []).filter((s) => s.liste === liste);

  return (
    <aside aria-label="Kandidaten, Kunden und Kontakte" className="flex h-full w-60 flex-col border-r border-line bg-surface">
      <div className="flex h-12 shrink-0 items-center px-3">
        <Logo />
      </div>

      <div role="tablist" className="flex shrink-0 gap-0.5 border-b border-line px-1.5">
        {TABS.map((x) => (
          <button
            key={x.key}
            role="tab"
            type="button"
            aria-selected={liste === x.key}
            onClick={() => setListe(x.key)}
            className={cn(
              '-mb-px flex-1 rounded-t-ui border px-1 py-1.5 text-center text-[12.5px] font-medium',
              liste === x.key ? 'border-line border-b-surface bg-surface text-fg' : 'border-transparent text-muted hover:text-fg',
            )}
          >
            {t(x.label)}
          </button>
        ))}
      </div>

      <div className="shrink-0 space-y-1.5 p-2">
        <input
          ref={searchRef}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && shown[0]) pick(shown[0]);
            if (e.key === 'Escape') setQ('');
          }}
          aria-label={`${t(tab.label)} durchsuchen`}
          placeholder={t('Suchen')}
          autoComplete="off"
          spellCheck={false}
          className="input"
        />
        <div className="flex items-center gap-1">
          <select
            aria-label={t('Gespeicherte Suche')}
            value={aktiveSuche}
            onChange={(e) => setSucheId((s) => ({ ...s, [liste]: e.target.value }))}
            className="input min-w-0 flex-1"
          >
            <option value="">{t(tab.alle)}</option>
            {eigene.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <IconButton label={t('Neue benutzerdefinierte Suche hinzufügen')} onClick={() => setNeueSuche(true)}>
            <Plus size={16} />
          </IconButton>
          <IconButton
            label={t('Ausgewähltes Suchkriterium löschen')}
            disabled={!aktiveSuche || loeschen.isPending}
            onClick={() => {
              const s = eigene.find((x) => x.id === aktiveSuche);
              if (s && window.confirm(`Suche «${s.name}» löschen?`)) loeschen.mutate(s.id);
            }}
          >
            <Trash2 size={15} />
          </IconButton>
        </div>
      </div>

      {treffer && (
        <div role="status" className="flex shrink-0 items-center gap-1 border-t border-line bg-accent-soft py-1 pr-1 pl-3 text-[12px]">
          <span className="min-w-0 flex-1 truncate" title={treffer.titel}>
            Suchtreffer: {treffer.titel}
          </span>
          <IconButton label="Suchtreffer schliessen, ganze Liste zeigen" onClick={() => setTreffer(null)}>
            <X size={14} />
          </IconButton>
        </div>
      )}
      <ul className="min-h-0 flex-1 overflow-y-auto border-t border-line" aria-busy={list.isLoading}>
        {shown.map((r) => (
          <li key={r.id} className="[content-visibility:auto] [contain-intrinsic-size:auto_29px]">
            <button
              type="button"
              onClick={() => pick(r)}
              aria-current={aktivId === r.id ? 'true' : undefined}
              title={r.label}
              className={cn(
                'block w-full truncate border-b border-line/60 px-3 py-1.5 text-left text-[13px] hover:bg-surface-2',
                aktivId === r.id && 'bg-accent-soft font-bold',
              )}
            >
              {r.label}
            </button>
          </li>
        ))}
        {list.isError && <li className="px-3 py-4 text-[13px] text-danger">Liste konnte nicht geladen werden.</li>}
        {(list.isSuccess || treffer) && shown.length === 0 && <li className="px-3 py-6 text-center text-[13px] text-muted">{query || aktiveSuche || treffer ? 'Keine Treffer' : 'Keine Einträge'}</li>}
      </ul>

      <div className="flex shrink-0 items-center gap-2 border-t border-line bg-surface-2 px-3 py-1.5 text-[12px] text-muted">
        <span>
          {t(tab.anzahl)} = <span className="font-bold tabular-nums text-fg">{shown.length}</span>
        </span>
        <span
          role="status"
          title={health.isError ? 'Keine Verbindung zum Server' : 'Verbunden'}
          aria-label={health.isError ? 'Keine Verbindung zum Server' : 'Verbunden'}
          className={cn('ml-auto h-2.5 w-2.5 rounded-full', health.isError ? 'bg-danger' : 'bg-ok')}
        />
      </div>

      <NeueSucheDialog
        open={neueSuche}
        liste={liste}
        onClose={() => setNeueSuche(false)}
        onSaved={(id) => {
          setSucheId((s) => ({ ...s, [liste]: id }));
          setNeueSuche(false);
        }}
      />
    </aside>
  );
}

function NeueSucheDialog({ open, liste, onClose, onSaved }: { open: boolean; liste: Liste; onClose: () => void; onSaved: (id: string) => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [k, setK] = useState<Kriterien>({ text: '', ort: '', status: '', nurMeine: false });
  const save = useMutation({
    mutationFn: () => api<{ id: string }>('/suchen', { method: 'POST', body: { liste, name, kriterien: k } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['suchen'] });
      setName('');
      setK({ text: '', ort: '', status: '', nurMeine: false });
      onSaved(r.id);
    },
  });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Neue benutzerdefinierte Suche"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="primary" disabled={!name.trim() || save.isPending} onClick={() => save.mutate()}>
            Speichern
          </Button>
        </>
      }
    >
      <Field label="Name der Suche">{(id) => <input id={id} className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label={liste === 'kunden' ? 'Firma oder Nummer enthält' : 'Name oder Nummer enthält'}>
        {(id) => <input id={id} className="input" value={k.text} onChange={(e) => setK({ ...k, text: e.target.value })} />}
      </Field>
      <Field label="PLZ oder Ort" hint={liste === 'kontakte' ? 'Ort des Kunden' : undefined}>
        {(id) => <input id={id} className="input" value={k.ort} onChange={(e) => setK({ ...k, ort: e.target.value })} />}
      </Field>
      {liste !== 'kontakte' && (
        <Field label="Status">
          {(id) => (
            <select id={id} className="input" value={k.status} onChange={(e) => setK({ ...k, status: e.target.value as Kriterien['status'] })}>
              <option value="">alle</option>
              <option value="aktiv">aktiv</option>
              <option value="inaktiv">inaktiv</option>
            </select>
          )}
        </Field>
      )}
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={k.nurMeine} onChange={(e) => setK({ ...k, nurMeine: e.target.checked })} />
        Nur meine (ich bin Berater/in)
      </label>
      {save.isError && <p className="mt-3 text-danger">{save.error.message}</p>}
    </Dialog>
  );
}
