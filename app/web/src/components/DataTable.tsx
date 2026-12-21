/* Liste nach Abschnitt 2: Sortieren per Spaltenkopf, Filter, Seitengrösse 25/50/100/200/500, Vor/Zurück, «0 - 25 von N» */
import { useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn, IconButton } from './ui';

export interface Spalte<R> {
  key: string;
  label: string;
  /** Wert für Sortierung und Filter */
  wert: (r: R) => string | number;
  anzeige?: (r: R) => ReactNode;
  rechts?: boolean;
  className?: string;
}

const GROESSEN = [25, 50, 100, 200, 500] as const;
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function DataTable<R extends { id: string }>({ titel, zeilen, spalten, aktionen, leer = 'Keine Einträge', laedt, startSort, zeileAktiv }: {
  titel: string;
  zeilen: R[];
  spalten: Spalte<R>[];
  aktionen?: (r: R) => ReactNode;
  leer?: string;
  laedt?: boolean;
  startSort?: { key: string; ab: boolean };
  zeileAktiv?: (r: R) => boolean;
}) {
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState(startSort ?? { key: spalten[0]!.key, ab: false });
  const [groesse, setGroesse] = useState<number>(25);
  const [seite, setSeite] = useState(0);

  const gefiltert = useMemo(() => {
    const f = norm(filter.trim());
    const s = spalten.find((x) => x.key === sort.key) ?? spalten[0]!;
    const rows = f ? zeilen.filter((r) => spalten.some((c) => norm(String(c.wert(r))).includes(f))) : [...zeilen];
    rows.sort((a, b) => {
      const x = s.wert(a);
      const y = s.wert(b);
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'de-CH', { numeric: true });
      return sort.ab ? -c : c;
    });
    return rows;
  }, [zeilen, spalten, filter, sort]);

  const n = gefiltert.length;
  const maxSeite = Math.max(0, Math.ceil(n / groesse) - 1);
  const s = Math.min(seite, maxSeite);
  const von = n === 0 ? 0 : s * groesse + 1;
  const bis = Math.min(n, (s + 1) * groesse);
  const sichtbar = gefiltert.slice(s * groesse, (s + 1) * groesse);

  return (
    <div className="rounded-ui border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-2 py-1.5">
        <input
          type="search"
          aria-label={`${titel} filtern`}
          placeholder="Filter"
          autoComplete="off"
          spellCheck={false}
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setSeite(0);
          }}
          className="input h-7 w-full max-w-56"
        />
        <div className="ml-auto flex items-center gap-1 text-[12px] text-muted">
          <label className="flex items-center gap-1">
            <span className="sr-only whitespace-nowrap sm:not-sr-only">Pro Seite</span>
            <select
              aria-label="Einträge pro Seite"
              className="input h-7 w-auto"
              value={groesse}
              onChange={(e) => {
                setGroesse(Number(e.target.value));
                setSeite(0);
              }}
            >
              {GROESSEN.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <span className="min-w-24 text-center tabular-nums" aria-live="polite">
            {von} - {bis} von {n}
          </span>
          <IconButton label="Vorherige Seite" disabled={s === 0} onClick={() => setSeite(s - 1)}>
            <ChevronLeft size={16} />
          </IconButton>
          <IconButton label="Nächste Seite" disabled={s >= maxSeite} onClick={() => setSeite(s + 1)}>
            <ChevronRight size={16} />
          </IconButton>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <caption className="sr-only">{titel}</caption>
          <thead className="bg-surface-2 text-left text-[12px] text-muted">
            <tr>
              {spalten.map((c) => {
                const aktiv = sort.key === c.key;
                return (
                  <th key={c.key} scope="col" aria-sort={aktiv ? (sort.ab ? 'descending' : 'ascending') : undefined} className={cn('px-0 py-0 font-semibold', c.className)}>
                    <button
                      type="button"
                      onClick={() => setSort({ key: c.key, ab: aktiv ? !sort.ab : false })}
                      className={cn('flex w-full items-center gap-1 px-3 py-2 whitespace-nowrap hover:text-fg', c.rechts && 'justify-end', aktiv && 'text-fg')}
                    >
                      {c.label}
                      {aktiv && (sort.ab ? <ArrowDown size={12} aria-hidden="true" /> : <ArrowUp size={12} aria-hidden="true" />)}
                    </button>
                  </th>
                );
              })}
              {aktionen && (
                <th className="w-px">
                  <span className="sr-only">Aktionen</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {sichtbar.map((r) => (
              <tr key={r.id} className={cn('border-t border-line', zeileAktiv?.(r) && 'bg-accent-soft font-semibold')}>
                {spalten.map((c) => (
                  <td key={c.key} className={cn('px-3 py-1.5 align-top', c.rechts && 'text-right tabular-nums whitespace-nowrap', c.className)}>
                    {c.anzeige ? c.anzeige(r) : c.wert(r)}
                  </td>
                ))}
                {aktionen && <td className="px-1 py-0.5 whitespace-nowrap">{aktionen(r)}</td>}
              </tr>
            ))}
            {!laedt && n === 0 && (
              <tr className="border-t border-line">
                <td colSpan={spalten.length + (aktionen ? 1 : 0)} className="px-3 py-6 text-center text-muted">
                  {filter ? 'Keine Treffer' : leer}
                </td>
              </tr>
            )}
            {laedt && (
              <tr className="border-t border-line">
                <td colSpan={spalten.length + (aktionen ? 1 : 0)} className="px-3 py-6 text-center text-muted">
                  Laden …
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
