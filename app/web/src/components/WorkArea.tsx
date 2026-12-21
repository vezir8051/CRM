/* Arbeitsbereich: Kopfzeile (Pille), Knöpfe Neu/Speichern, Meldung, Inhalt, Pfeil nach oben */
import { useEffect, useRef, type ReactNode } from 'react';
import { ArrowUp } from 'lucide-react';
import { Button, cn, IconButton, Pill } from './ui';
import { useT } from '@/lib/i18n';
import { verlassenOk } from '@/lib/entwurf';

export interface Aktionen {
  neu?: () => void;
  speichern?: () => void;
  /** ungespeicherte Änderungen */
  dirty?: boolean;
  busy?: boolean;
  lohninfo?: () => void;
  /** nur wo es «Kopieren» gibt (Vakanzen) */
  kopieren?: () => void;
  mitKopieren?: boolean;
}

export interface Meldung {
  art: 'ok' | 'fehler';
  text: string;
  aktion?: { label: string; onClick: () => void };
}

export function WorkArea({ teile, ansicht, knoepfe = true, aktionen = {}, lohninfo, meldung, children }: {
  teile: (string | number)[];
  ansicht: string;
  knoepfe?: boolean;
  aktionen?: Aktionen;
  lohninfo?: boolean;
  meldung?: Meldung | null;
  children: ReactNode;
}) {
  const t = useT();
  // Ctrl+S (Mac: Cmd+S) speichert wie der Knopf «Speichern»
  const speichern = knoepfe && aktionen.speichern && aktionen.dirty && !aktionen.busy ? aktionen.speichern : null;
  const aktuell = useRef(speichern);
  aktuell.current = speichern;
  useEffect(() => {
    if (!knoepfe) return;
    const h = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's' || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      aktuell.current?.();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [knoepfe]);
  return (
    <div className="mx-auto max-w-6xl px-4 py-3">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="min-w-0 basis-full sm:basis-auto sm:flex-1">
          <Pill teile={teile} ansicht={ansicht} />
        </h1>
        {knoepfe && (
          <div className="no-print flex items-center gap-1.5">
            {aktionen.dirty && <span className="mr-1 text-[12px] text-warn-fg">Nicht gespeichert</span>}
            {lohninfo && (
              <Button disabled={!aktionen.lohninfo} onClick={aktionen.lohninfo}>
                {t('Lohninfo')}
              </Button>
            )}
            <Button disabled={!aktionen.neu || aktionen.busy} onClick={() => verlassenOk() && aktionen.neu?.()}>
              {t('Neu')}
            </Button>
            {aktionen.mitKopieren && (
              <Button disabled={!aktionen.kopieren || aktionen.busy} onClick={aktionen.kopieren}>
                {t('Kopieren')}
              </Button>
            )}
            <Button variant="primary" disabled={!aktionen.speichern || !aktionen.dirty || aktionen.busy} onClick={aktionen.speichern}>
              {aktionen.busy ? t('Speichern …') : t('Speichern')}
            </Button>
          </div>
        )}
      </div>
      {meldung && (
        <div
          role={meldung.art === 'fehler' ? 'alert' : 'status'}
          className={cn('mb-3 flex flex-wrap items-center gap-2 rounded-ui border px-3 py-2 text-[13px]', meldung.art === 'fehler' ? 'border-danger text-danger' : 'border-line bg-accent-soft')}
        >
          <span className="flex-1">{meldung.text}</span>
          {meldung.aktion && (
            <Button className="h-7" onClick={meldung.aktion.onClick}>
              {meldung.aktion.label}
            </Button>
          )}
        </div>
      )}
      {children}
      <div className="no-print mt-6 flex justify-end">
        <IconButton label={t('Nach oben')} onClick={() => document.getElementById('arbeitsbereich')?.scrollTo({ top: 0, behavior: 'smooth' })}>
          <ArrowUp size={16} />
        </IconButton>
      </div>
    </div>
  );
}

/** Hinweis statt Inhalt: nichts gewählt, keine Berechtigung, noch keine Daten */
export function Hinweis({ children, text }: { children?: ReactNode; text?: string }) {
  return <p className="rounded-ui border border-line bg-surface px-4 py-6 text-center text-muted">{text ?? children}</p>;
}

export function Platzhalter({ schritt, children }: { schritt: number | string; children?: ReactNode }) {
  return (
    <div className="rounded-ui border border-dashed border-line bg-surface px-5 py-8 text-center text-muted">
      <p>Diese Ansicht kommt in Schritt {schritt}.</p>
      {children}
    </div>
  );
}

/** Leerer Zustand in einem Block, wenn die Daten aus einem späteren Schritt kommen */
export function Leer({ children }: { children: ReactNode }) {
  return <p className="py-3 text-center text-[13px] text-muted">{children}</p>;
}
