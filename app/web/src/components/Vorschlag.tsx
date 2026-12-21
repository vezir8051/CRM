/* Textfeld mit Vorschlagsliste. Anders als <datalist> zeigt der Pfeil immer die ganze Liste, auch wenn schon ein Wert im Feld steht. */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from './ui';

export interface VorschlagOption {
  key: string;
  text: string;
}

export function Vorschlag({ label, value, onText, onWahl, optionen, pfeil, oeffnen = 0, onVerlassen, fehler, className, maxLength = 100, inputMode }: {
  label: string;
  value: string;
  onText: (v: string) => void;
  onWahl: (key: string) => void;
  /** Vorschläge zum getippten Text; '' = ganze Liste */
  optionen: (suche: string) => VorschlagOption[];
  /** Knopf und Klick ins Feld öffnen die ganze Liste */
  pfeil?: boolean;
  /** Wird der Zähler erhöht, öffnet sich die Liste und das Feld erhält den Fokus */
  oeffnen?: number;
  onVerlassen?: () => void;
  fehler?: string;
  className?: string;
  maxLength?: number;
  inputMode?: 'numeric' | 'text';
}) {
  const id = useId();
  const feld = useRef<HTMLInputElement>(null);
  const liste = useRef<HTMLUListElement>(null);
  const [suche, setSuche] = useState<string | null>(null); // null = zu
  const [aktiv, setAktiv] = useState(-1);
  const zeilen = suche === null ? [] : optionen(suche);
  const offen = zeilen.length > 0;

  const alleZeigen = () => {
    feld.current?.focus();
    setSuche('');
    setAktiv(optionen('').findIndex((o) => o.text === value));
  };
  useEffect(() => {
    if (oeffnen) {
      feld.current?.focus();
      setSuche('');
      setAktiv(0);
    }
  }, [oeffnen]);
  useEffect(() => {
    liste.current?.children[aktiv]?.scrollIntoView({ block: 'nearest' });
  }, [aktiv, offen]);

  const waehlen = (o: VorschlagOption) => {
    onWahl(o.key);
    setSuche(null);
  };
  const taste = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!offen) alleZeigen();
      else setAktiv(e.key === 'ArrowDown' ? (aktiv + 1) % zeilen.length : aktiv <= 0 ? zeilen.length - 1 : aktiv - 1);
    } else if (offen && e.key === 'Enter') {
      e.preventDefault();
      if (zeilen[aktiv]) waehlen(zeilen[aktiv]);
      else setSuche(null);
    } else if (offen && e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setSuche(null);
    }
  };

  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-[12px] font-semibold text-muted">
        {label}
      </label>
      <div className="relative">
        <input
          ref={feld}
          id={id}
          role="combobox"
          aria-expanded={offen}
          aria-controls={`${id}-l`}
          aria-autocomplete="list"
          aria-activedescendant={offen && aktiv >= 0 ? `${id}-${aktiv}` : undefined}
          aria-invalid={!!fehler || undefined}
          className={cn('input', pfeil && 'pr-8', fehler && 'border-danger')}
          value={value}
          maxLength={maxLength}
          inputMode={inputMode}
          autoComplete="off"
          onChange={(e) => {
            setSuche(e.target.value);
            setAktiv(-1);
            onText(e.target.value);
          }}
          onClick={() => pfeil && !offen && alleZeigen()}
          onKeyDown={taste}
          onBlur={() => {
            setSuche(null);
            onVerlassen?.();
          }}
        />
        {pfeil && (
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Liste ${label}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => (offen ? setSuche(null) : alleZeigen())}
            className="absolute inset-y-0 right-0 flex w-8 items-center justify-center text-muted hover:text-fg"
          >
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        )}
        {offen && (
          <ul ref={liste} id={`${id}-l`} role="listbox" aria-label={label} onMouseDown={(e) => e.preventDefault()} className="absolute left-0 top-full z-30 mt-1 max-h-64 w-max min-w-full max-w-80 overflow-y-auto rounded-ui border border-line bg-surface py-1 shadow-lg">
            {zeilen.map((o, i) => (
              <li
                key={o.key}
                id={`${id}-${i}`}
                role="option"
                aria-selected={o.text === value}
                onClick={() => waehlen(o)}
                onMouseMove={() => aktiv !== i && setAktiv(i)}
                className={cn('cursor-pointer px-2.5 py-1 text-[13px]', i === aktiv && 'bg-accent-soft', o.text === value && 'font-semibold')}
              >
                {o.text}
              </li>
            ))}
          </ul>
        )}
      </div>
      {fehler && <p className="mt-1 text-[12px] text-danger">{fehler}</p>}
    </div>
  );
}
