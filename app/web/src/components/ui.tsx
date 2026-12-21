/* Grundbausteine: Knopf, Symbolknopf, Dialog, Feld, Kopfzeile (Pille) */
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { X } from 'lucide-react';

export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

export function Button({ variant = 'secondary', className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' }) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-ui px-3 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        variant === 'primary' && 'bg-accent text-accent-fg hover:bg-accent-hover',
        variant === 'secondary' && 'border border-line bg-surface hover:bg-surface-2',
        variant === 'ghost' && 'hover:bg-surface-2',
        className,
      )}
      {...rest}
    />
  );
}

export function IconButton({ label, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn('inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-ui px-1.5 text-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:opacity-40', className)}
      {...rest}
    />
  );
}

/** Reiterleiste. className ergänzt die Leiste, knopf die Knöpfe (z.B. kein Umbruch) */
export function Reiter<K extends string>({ reiter, wert, onChange, label, className, knopf }: {
  reiter: readonly (readonly [K, ReactNode, ...unknown[]])[];
  wert: K;
  onChange: (k: K) => void;
  label?: string;
  className?: string;
  knopf?: string;
}) {
  return (
    <div role="tablist" aria-label={label} className={cn('mb-2 flex gap-0.5 border-b border-line', className)}>
      {reiter.map(([k, l]) => (
        <button
          key={k}
          role="tab"
          type="button"
          aria-selected={wert === k}
          onClick={() => onChange(k)}
          className={cn('-mb-px rounded-t-ui border px-3 py-1.5 text-[13px] font-medium', knopf, wert === k ? 'border-line border-b-bg bg-bg text-fg' : 'border-transparent text-muted hover:text-fg')}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

/** Erstes Feld zum Tippen (für den Fokus in Dialogen und nach «Neu») */
export const ERSTES_FELD = 'input:not([type=checkbox], [type=radio], [type=file], [readonly], [disabled]), select:not([disabled]), textarea:not([disabled])';

/** frei = nicht modal: der Rest der Seite (z. B. die Liste links) bleibt bedienbar */
export function Dialog({ open, onClose, title, children, footer, wide, frei }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean; frei?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      if (frei) d.show();
      else d.showModal();
      // Fokus ins erste Eingabefeld statt auf «Schliessen»
      d.querySelector<HTMLElement>(`[data-inhalt] :is(${ERSTES_FELD})`)?.focus();
    }
    if (!open && d.open) d.close();
  }, [open, frei]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onMouseDown={(e) => e.target === ref.current && onClose()}
      className={cn('m-auto w-[calc(100%-32px)] rounded-ui border border-line bg-surface p-0 text-fg shadow-xl backdrop:bg-black/40', wide ? 'max-w-2xl' : 'max-w-md', frei && 'fixed inset-0 z-40 h-fit')}
    >
      {open && (
        <div className="flex max-h-[85vh] flex-col">
          <div className="flex items-center gap-2 border-b border-line bg-surface-2 px-4 py-2.5">
            <h2 id={titleId} className="flex-1 text-[14px] font-semibold">{title}</h2>
            <IconButton label="Schliessen" onClick={onClose}>
              <X size={16} />
            </IconButton>
          </div>
          <div data-inhalt className="overflow-y-auto px-4 py-4 text-[13px]">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-line px-4 py-3">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

export function Field({ label, children, hint }: { label: string; children: (id: string) => ReactNode; hint?: string }) {
  const id = useId();
  return (
    <div className="mb-3">
      <label htmlFor={id} className="mb-1 block text-[12px] font-semibold text-muted">
        {label}
      </label>
      {children(id)}
      {hint && <p className="mt-1 text-[12px] text-muted">{hint}</p>}
    </div>
  );
}

/** Aufklappmenü an einem Knopf */
export function Menu({ trigger, items }: { trigger: (open: boolean, toggle: () => void) => ReactNode; items: { label: string; onSelect: () => void; checked?: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      {trigger(open, () => setOpen((o) => !o))}
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-1 min-w-52 rounded-ui border border-line bg-surface py-1 shadow-lg">
          {items.map((it) => (
            <button
              key={it.label}
              role={it.checked === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={it.checked}
              type="button"
              onClick={() => {
                setOpen(false);
                it.onSelect();
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-surface-2"
            >
              <span className="w-3 text-accent">{it.checked ? '•' : ''}</span>
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Farbige Kopfzeile «Nummer | Name - Ansicht» */
export function Pill({ teile, ansicht }: { teile: (string | number)[]; ansicht: string }) {
  return (
    <div className="inline-flex max-w-full min-w-0 items-center gap-2 rounded-ui bg-accent px-3 py-1.5 text-[13px] text-accent-fg">
      {teile.map((t, i) => (
        <span key={i} className={cn('truncate', i === 0 ? 'tabular-nums' : 'font-semibold')}>
          {i > 0 && <span className="mr-2 font-normal opacity-60">|</span>}
          {t}
        </span>
      ))}
      <span className="shrink-0 opacity-90">- {ansicht}</span>
    </div>
  );
}
