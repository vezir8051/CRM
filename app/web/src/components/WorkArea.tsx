/* Arbeitsbereich: Kopfzeile (Pille), Knöpfe Neu/Speichern, Inhalt, Pfeil nach oben */
import type { ReactNode } from 'react';
import { ArrowUp } from 'lucide-react';
import { Button, IconButton, Pill } from './ui';
import { useT } from '@/lib/i18n';

export function WorkArea({ teile, ansicht, knoepfe = true, lohninfo, children }: { teile: (string | number)[]; ansicht: string; knoepfe?: boolean; lohninfo?: boolean; children: ReactNode }) {
  const t = useT();
  return (
    <div className="mx-auto max-w-6xl px-4 py-3">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="min-w-0 basis-full sm:basis-auto sm:flex-1">
          <Pill teile={teile} ansicht={ansicht} />
        </h1>
        {knoepfe && (
          <div className="no-print flex gap-1.5">
            {lohninfo && <Button disabled title="Folgt in Schritt 2">{t('Lohninfo')}</Button>}
            <Button disabled title="Folgt in Schritt 2">{t('Neu')}</Button>
            <Button variant="primary" disabled title="Folgt in Schritt 2">{t('Speichern')}</Button>
          </div>
        )}
      </div>
      {children}
      <div className="no-print mt-6 flex justify-end">
        <IconButton label={t('Nach oben')} onClick={() => document.getElementById('arbeitsbereich')?.scrollTo({ top: 0, behavior: 'smooth' })}>
          <ArrowUp size={16} />
        </IconButton>
      </div>
    </div>
  );
}

export function Platzhalter({ schritt, children }: { schritt: number; children?: ReactNode }) {
  return (
    <div className="rounded-ui border border-dashed border-line bg-surface px-5 py-8 text-center text-muted">
      <p>Diese Ansicht kommt in Schritt {schritt}.</p>
      {children}
    </div>
  );
}
