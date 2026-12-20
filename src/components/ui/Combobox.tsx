/* ============================================================
   Eingabefeld mit Auswahlliste zum Scrollen und Filtern.
   Freie Eingabe bleibt möglich. Die Liste wird per Portal über
   Dialogen angezeigt, damit sie nicht abgeschnitten wird.
   ============================================================ */
import { useEffect, useId, useMemo, useRef, useState, type InputHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';
import { normalize } from '@/domain/format';

export interface ComboboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  value: string;
  onChange: (v: string) => void;
  options: readonly string[];
  /** Werden ohne Suchbegriff oben unter «Häufig» angezeigt */
  common?: readonly string[];
  /** Zusatztext rechts in der Liste (z. B. Branche) */
  describe?: (option: string) => string | null;
}

export function Combobox({ value, onChange, options, common, describe, className, onBlur, ...rest }: ComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  const items = useMemo(() => {
    const q = normalize(query ?? '');
    if (!q) {
      const top = (common ?? []).map((o) => ({ o, group: 'Häufig' }));
      return [...top, ...options.map((o) => ({ o, group: common?.length ? 'Alle' : '' }))];
    }
    const starts: string[] = [];
    const contains: string[] = [];
    for (const o of options) {
      const n = normalize(o);
      if (n.startsWith(q)) starts.push(o);
      else if (n.includes(q)) contains.push(o);
    }
    return [...starts, ...contains].map((o) => ({ o, group: '' }));
  }, [query, options, common]);

  const place = () => inputRef.current && setRect(inputRef.current.getBoundingClientRect());

  useEffect(() => {
    if (!open) return;
    place();
    const onMove = () => place();
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (o: string) => {
    onChange(o);
    setQuery(null);
    setOpen(false);
  };

  const show = (q: string | null) => {
    setQuery(q);
    setActive(0);
    setOpen(true);
  };

  // Liste nach unten, ausser es hat unten zu wenig Platz
  const below = rect ? window.innerHeight - rect.bottom : 0;
  const up = rect ? below < 240 && rect.top > below : false;
  const maxH = rect ? Math.min(280, (up ? rect.top : below) - 12) : 280;

  let lastGroup = '';
  return (
    <div className="relative">
      <input
        ref={inputRef}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        spellCheck={false}
        className={cn('input-base pr-8', className)}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          show(e.target.value);
        }}
        onFocus={() => show(null)}
        onClick={() => !open && show(null)}
        onBlur={(e) => {
          window.setTimeout(() => setOpen(false), 120);
          onBlur?.(e);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (!open) show(null);
            else setActive((a) => Math.min(items.length - 1, a + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === 'Enter' && open && items[active]) {
            e.preventDefault();
            choose(items[active].o);
          } else if (e.key === 'Escape' && open) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
        {...rest}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Liste öffnen"
        className="absolute inset-y-0 right-0 flex w-8 items-center justify-center text-subtle hover:text-fg"
        onMouseDown={(e) => {
          e.preventDefault();
          if (open) setOpen(false);
          else {
            inputRef.current?.focus();
            show(null);
          }
        }}
      >
        <ChevronDown size={15} />
      </button>
      {open &&
        rect &&
        createPortal(
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            className="fixed z-120 overflow-y-auto rounded-lg border border-line bg-surface p-1 shadow-pop"
            style={{ left: rect.left, width: rect.width, maxHeight: maxH, ...(up ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }) }}
          >
            {items.length === 0 && <li className="px-2.5 py-2 text-[13px] text-muted">Kein Eintrag – Eingabe wird übernommen</li>}
            {items.map(({ o, group }, i) => {
              const header = group && group !== lastGroup ? group : null;
              lastGroup = group;
              const sub = describe?.(o);
              return (
                <li key={`${group}-${o}`} role="presentation">
                  {header && <div className="px-2.5 pb-1 pt-2 text-[11px] font-semibold text-subtle">{header}</div>}
                  <div
                    role="option"
                    aria-selected={o === value}
                    data-idx={i}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      choose(o);
                    }}
                    onMouseEnter={() => setActive(i)}
                    className={cn(
                      'flex cursor-pointer items-baseline justify-between gap-3 rounded-md px-2.5 py-1.5 text-[13.5px]',
                      i === active ? 'bg-brand-soft text-brand' : 'text-fg',
                      o === value && 'font-semibold',
                    )}
                  >
                    <span className="min-w-0 truncate">{o}</span>
                    {sub && <span className="shrink-0 text-[11.5px] text-muted">{sub}</span>}
                  </div>
                </li>
              );
            })}
          </ul>,
          document.body,
        )}
    </div>
  );
}
