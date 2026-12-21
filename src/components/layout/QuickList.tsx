import { useDeferredValue, useMemo, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router';
import { cn } from '@/lib/cn';
import { useData } from '@/store/data';
import { useUi } from '@/store/ui';

type Tab = 'kandidaten' | 'kunden';
interface Row { key: string; label: string; sub: string; to: string }

const TABS: { id: Tab; label: string; anzahl: string; liste: string }[] = [
  { id: 'kandidaten', label: 'Kandidaten', anzahl: 'Anzahl Kandidaten', liste: '/kandidaten' },
  { id: 'kunden', label: 'Kunden', anzahl: 'Anzahl Kunden', liste: '/unternehmen' },
];

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const byLabel = (a: Row, b: Row) => a.label.localeCompare(b.label, 'de-CH');

/** Schnellliste links: alle Kandidaten und Kunden alphabetisch, mit Suche */
export function QuickList() {
  const open = useUi((s) => s.quickListOpen);
  const tab = useUi((s) => s.quickListTab);
  const setTab = useUi((s) => s.setQuickListTab);
  const candidates = useData((s) => s.candidates);
  const companies = useData((s) => s.companies);
  const navigate = useNavigate();
  const drawer = useUi((s) => s.sidebarOpen);
  const setDrawer = useUi((s) => s.setSidebarOpen);
  const [q, setQ] = useState('');
  const query = norm(useDeferredValue(q).trim());

  const rows = useMemo<Row[]>(() => {
    if (tab === 'kandidaten')
      return candidates
        .map((c) => ({ key: c.id, label: `${c.nachname} ${c.vorname}`.trim(), sub: [c.nr, c.ort].filter(Boolean).join(' · '), to: `/kandidaten/${c.id}` }))
        .sort(byLabel);
    return companies.map((c) => ({ key: c.id, label: c.name, sub: [c.nr, c.ort].filter(Boolean).join(' · '), to: `/unternehmen/${c.id}` })).sort(byLabel);
  }, [tab, candidates, companies]);

  const shown = useMemo(
    () => (query ? rows.filter((r) => norm(`${r.label} ${r.sub}`).includes(query)) : rows),
    [rows, query],
  );

  const meta = TABS.find((t) => t.id === tab)!;

  return (
    <>
    {drawer && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setDrawer(false)} />}
    <aside
      aria-label="Schnellliste"
      className={cn(
        'no-print fixed inset-y-0 left-0 z-40 w-64 flex-col border-r border-line bg-surface',
        drawer ? 'flex shadow-pop' : 'hidden',
        open ? 'lg:z-10 lg:flex lg:shadow-none' : 'lg:hidden',
      )}
    >
      <Link to="/" onClick={() => setDrawer(false)} className="flex h-12 shrink-0 items-center gap-2 px-3">
        <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand text-[14px] font-bold text-brand-fg">P</span>
        <span className="text-[15px] font-bold">PersoCRM</span>
      </Link>
      <div role="tablist" className="flex shrink-0 items-end gap-1 border-b border-line px-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              '-mb-px rounded-t-md border px-2.5 py-1.5 text-[13px] font-medium transition-colors',
              tab === t.id ? 'border-line border-b-surface bg-surface text-fg' : 'border-transparent text-muted hover:text-fg',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="shrink-0 p-2">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && shown[0]) {
              navigate(shown[0].to);
              setDrawer(false);
            }
            if (e.key === 'Escape') setQ('');
          }}
          placeholder="Name, Nr. oder Ort"
          aria-label={`${meta.label} durchsuchen`}
          autoComplete="off"
          spellCheck={false}
          className="h-9 w-full rounded-lg border border-line bg-surface-2 px-3 text-[13.5px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/25"
        />
      </div>

      <ul className="min-h-0 flex-1 overflow-y-auto border-t border-line">
        {shown.map((r) => (
          <li key={r.key} className="[content-visibility:auto] [contain-intrinsic-size:auto_34px]">
            <NavLink
              to={r.to}
              onClick={() => setDrawer(false)}
              title={r.sub ? `${r.label} – ${r.sub}` : r.label}
              className={({ isActive }) =>
                cn(
                  'block truncate border-b border-line/70 px-3 py-1.5 text-[13px] transition-colors',
                  isActive ? 'bg-brand-soft font-semibold text-brand' : 'hover:bg-surface-2',
                )
              }
            >
              {r.label || '(ohne Namen)'}
            </NavLink>
          </li>
        ))}
        {shown.length === 0 && <li className="px-3 py-6 text-center text-[13px] text-muted">{query ? 'Keine Treffer' : 'Noch keine Einträge'}</li>}
      </ul>

      <div className="flex shrink-0 items-center gap-2 border-t border-line px-3 py-2 text-[12px] text-muted">
        <span>
          {meta.anzahl} = <span className="font-bold tabular-nums text-fg">{shown.length}</span>
          {query && <span className="tabular-nums"> von {rows.length}</span>}
        </span>
        <Link to={meta.liste} onClick={() => setDrawer(false)} className="ml-auto font-medium text-brand hover:underline">
          Tabelle
        </Link>
      </div>
    </aside>
    </>
  );
}
