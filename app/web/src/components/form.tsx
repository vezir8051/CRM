/* Formular-Bausteine: Block, Felder im Raster, Auswahl, Ja/Nein, Tabellen mit «Eintrag hinzufügen» */
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { cn, ERSTES_FELD, IconButton } from './ui';

export function Block({ titel, children, className, aktion }: { titel: string; children: ReactNode; className?: string; aktion?: ReactNode }) {
  return (
    <section className={cn('mb-3 rounded-ui border border-line bg-surface', className)}>
      <div className="flex min-h-9 items-center gap-2 border-b border-line bg-surface-2 px-3 py-1.5">
        <h2 className="flex-1 text-[13px] font-semibold">{titel}</h2>
        {aktion}
      </div>
      <div className="p-3">{children}</div>
    </section>
  );
}

/** Raster für Felder: 1 Spalte mobil, 2 bis 4 Spalten breiter */
export function Raster({ children, spalten = 3 }: { children: ReactNode; spalten?: 2 | 3 | 4 }) {
  return (
    <div className={cn('grid gap-x-3 gap-y-2.5', spalten === 2 && 'sm:grid-cols-2', spalten === 3 && 'sm:grid-cols-2 lg:grid-cols-3', spalten === 4 && 'sm:grid-cols-2 lg:grid-cols-4')}>
      {children}
    </div>
  );
}

/** Für <form ref=…>: Fokus ins erste Feld, sobald `wenn` wahr wird (z.B. nach «Neu») */
export function useErstesFeld(wenn: boolean) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (wenn) ref.current?.querySelector<HTMLElement>(ERSTES_FELD)?.focus();
  }, [wenn]);
  return ref;
}

/** Nach «Eintrag hinzufügen»: Fokus ins erste Feld der neuen Zeile */
export function fokusNeueZeile(knopf: HTMLElement) {
  const rahmen = knopf.parentElement?.parentElement;
  setTimeout(() => rahmen?.querySelector<HTMLElement>('tbody tr:last-child :is(input, select, textarea)')?.focus());
}

function Label({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-[12px] font-semibold text-muted">
      {children}
    </label>
  );
}

interface Basis {
  label: string;
  fehler?: string;
  hinweis?: string;
  className?: string;
  disabled?: boolean;
}

export function Text({ label, value, onChange, fehler, hinweis, className, disabled, type = 'text', maxLength = 200, placeholder, inputMode, autoComplete = 'off', liste, autoFocus }: Basis & {
  autoFocus?: boolean;
  value: string;
  /** id einer <datalist> mit Vorschlägen */
  liste?: string;
  onChange: (v: string) => void;
  type?: 'text' | 'email' | 'tel' | 'url' | 'password';
  maxLength?: number;
  placeholder?: string;
  inputMode?: 'numeric' | 'text';
  autoComplete?: string;
}) {
  const id = useId();
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <input
        id={id}
        type={type}
        className={cn('input', fehler && 'border-danger')}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        inputMode={inputMode}
        autoComplete={autoComplete}
        list={liste}
        autoFocus={autoFocus}
        disabled={disabled}
        aria-invalid={!!fehler || undefined}
        aria-describedby={fehler || hinweis ? `${id}-h` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {(fehler || hinweis) && (
        <p id={`${id}-h`} className={cn('mt-1 text-[12px]', fehler ? 'text-danger' : 'text-muted')}>
          {fehler ?? hinweis}
        </p>
      )}
    </div>
  );
}

export function Mehrzeilig({ label, value, onChange, className, zeilen = 4, maxLength = 5000, disabled }: Basis & { value: string; onChange: (v: string) => void; zeilen?: number; maxLength?: number }) {
  const id = useId();
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <textarea id={id} rows={zeilen} className="input h-auto py-1.5 leading-snug" value={value} maxLength={maxLength} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function Datum({ label, value, onChange, className, fehler, hinweis, disabled }: Basis & { value: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <input id={id} type="date" className={cn('input', fehler && 'border-danger')} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
      {(fehler || hinweis) && <p className={cn('mt-1 text-[12px]', fehler ? 'text-danger' : 'text-muted')}>{fehler ?? hinweis}</p>}
    </div>
  );
}

type Option = string | readonly [string, string];
export function Auswahl({ label, value, onChange, optionen, leer = '–', className, disabled, fehler }: Basis & {
  value: string;
  onChange: (v: string) => void;
  optionen: readonly Option[];
  /** Text für «nichts gewählt»; null = keine leere Option */
  leer?: string | null;
}) {
  const id = useId();
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <select id={id} className={cn('input', fehler && 'border-danger')} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {leer !== null && <option value="">{leer}</option>}
        {optionen.map((o) => {
          const [v, l] = typeof o === 'string' ? [o, o] : o;
          return (
            <option key={v} value={v}>
              {l}
            </option>
          );
        })}
      </select>
      {fehler && <p className="mt-1 text-[12px] text-danger">{fehler}</p>}
    </div>
  );
}

export function JaNein({ label, value, onChange, className, disabled }: Basis & { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={cn('flex min-h-8 items-center gap-2 self-end pb-0.5 text-[13px]', className)}>
      <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={value} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function Zahl({ label, value, onChange, className, min = 0, max = 99, disabled, dezimal, einheit, fehler }: Basis & {
  value: number | null;
  onChange: (v: number | null) => void;
  min?: number;
  max?: number;
  /** Nachkommastellen erlaubt (z. B. Beträge, Sätze) */
  dezimal?: boolean;
  einheit?: string;
}) {
  const id = useId();
  return (
    <div className={className}>
      <Label htmlFor={id}>{einheit ? `${label} (${einheit})` : label}</Label>
      <input
        id={id}
        type="number"
        className={cn('input tabular-nums', fehler && 'border-danger')}
        min={min}
        max={max}
        step={dezimal ? 'any' : 1}
        value={value ?? ''}
        disabled={disabled}
        aria-invalid={!!fehler || undefined}
        onChange={(e) => {
          if (e.target.value === '') return onChange(null);
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(Math.min(max, dezimal ? n : Math.trunc(n)));
        }}
        // Untergrenze erst beim Verlassen: sonst lässt sich z.B. «25» bei Minimum 18 nicht tippen
        onBlur={() => value !== null && value < min && onChange(min)}
      />
      {fehler && <p className="mt-1 text-[12px] text-danger">{fehler}</p>}
    </div>
  );
}

/** Nur lesen: Beschriftung und Wert */
export function Wert({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <div className="mb-0.5 text-[12px] font-semibold text-muted">{label}</div>
      <div className="min-h-5 text-[13px] break-words">{children || <span className="text-muted">–</span>}</div>
    </div>
  );
}

/* ---------- Tabelle mit Zeilen bearbeiten ---------- */

export interface Spalte<R> {
  key: keyof R & string;
  label: string;
  typ?: 'text' | 'datum';
  optionen?: readonly Option[];
  breite?: string;
}

export function ZeilenTabelle<R extends { [K in keyof R]: string }>({ titel, zeilen, onChange, spalten, neu, max = 20, disabled }: {
  titel: string;
  zeilen: R[];
  onChange: (z: R[]) => void;
  spalten: Spalte<R>[];
  neu: () => R;
  max?: number;
  disabled?: boolean;
}) {
  const setZelle = (i: number, k: keyof R, v: string) => onChange(zeilen.map((z, j) => (j === i ? ({ ...z, [k]: v } as R) : z)));
  return (
    <div className="overflow-x-auto rounded-ui border border-line">
      <table className="w-full min-w-[480px] text-[13px]">
        <caption className="sr-only">{titel}</caption>
        <thead className="bg-surface-2 text-left text-[12px] text-muted">
          <tr>
            {spalten.map((s) => (
              <th key={s.key} scope="col" className={cn('px-2 py-1.5 font-semibold', s.breite)}>
                {s.label}
              </th>
            ))}
            <th className="w-10">
              <span className="sr-only">Aktion</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z, i) => (
            <tr key={i} className="border-t border-line">
              {spalten.map((s) => (
                <td key={s.key} className="px-1.5 py-1">
                  {s.optionen ? (
                    <select aria-label={`${s.label} Zeile ${i + 1}`} className="input" value={z[s.key] as string} disabled={disabled} onChange={(e) => setZelle(i, s.key, e.target.value)}>
                      <option value="">–</option>
                      {s.optionen.map((o) => {
                        const [v, l] = typeof o === 'string' ? [o, o] : o;
                        return (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        );
                      })}
                    </select>
                  ) : (
                    <input
                      aria-label={`${s.label} Zeile ${i + 1}`}
                      type={s.typ === 'datum' ? 'date' : 'text'}
                      className="input"
                      value={z[s.key] as string}
                      maxLength={300}
                      disabled={disabled}
                      onChange={(e) => setZelle(i, s.key, e.target.value)}
                    />
                  )}
                </td>
              ))}
              <td className="px-1 text-center">
                <IconButton label={`Zeile ${i + 1} entfernen`} disabled={disabled} onClick={() => onChange(zeilen.filter((_, j) => j !== i))}>
                  <Trash2 size={15} />
                </IconButton>
              </td>
            </tr>
          ))}
          {zeilen.length === 0 && (
            <tr className="border-t border-line">
              <td colSpan={spalten.length + 1} className="px-2 py-3 text-center text-muted">
                Keine Einträge
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="border-t border-line px-2 py-1.5">
        <button
          type="button"
          disabled={disabled || zeilen.length >= max}
          onClick={(e) => { fokusNeueZeile(e.currentTarget); onChange([...zeilen, neu()]); }}
          className="inline-flex items-center gap-1 rounded-ui px-1.5 py-1 text-[13px] font-medium text-accent hover:bg-surface-2 disabled:opacity-50"
        >
          <Plus size={15} aria-hidden="true" />
          Eintrag hinzufügen
        </button>
      </div>
    </div>
  );
}

/** Fehler in Tabellenzeilen (Pfad «name.zeile.feld») als Liste unter der Tabelle */
export function ZeilenFehler({ fehler, name }: { fehler: Record<string, string>; name: string }) {
  const liste = Object.entries(fehler).filter(([k]) => k.startsWith(`${name}.`));
  if (!liste.length) return null;
  return (
    <ul role="alert" className="mt-1 text-[12px] text-danger">
      {liste.map(([k, v]) => (
        <li key={k}>
          Zeile {Number(k.split('.')[1]) + 1}: {v}
        </li>
      ))}
    </ul>
  );
}

export function Unterzeile({ children }: { children: ReactNode }) {
  return <h3 className="mt-4 mb-1.5 text-[12px] font-semibold text-muted first:mt-0">{children}</h3>;
}
