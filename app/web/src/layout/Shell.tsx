/* Rahmen (Abschnitt 3): linke Spalte, Menü oben, Arbeitsbereich, Fusszeile */
import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import type { Liste } from '@crm/shared';
import { LeftColumn } from './LeftColumn';
import { TopBar } from './TopBar';
import { Footer } from './Footer';
import { useTreffer } from '@/lib/suchtreffer';
import { verlassenOk } from '@/lib/entwurf';

export function Shell() {
  const loc = useLocation();
  const [liste, setListe] = useState<Liste>(loc.pathname.startsWith('/kunde') ? 'kunden' : 'kandidaten');
  const [drawer, setDrawer] = useState(false);
  // Neue Suchtreffer: passenden Reiter links zeigen
  const treffer = useTreffer();
  useEffect(() => {
    if (treffer) setListe(treffer.liste);
  }, [treffer]);

  return (
    <div
      className="flex h-dvh overflow-hidden"
      // Menü-Link bei ungespeicherten Änderungen: zuerst nachfragen
      onClickCapture={(e) => {
        const link = (e.target as HTMLElement).closest('a[href^="/"]');
        if (link && !verlassenOk()) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <a href="#arbeitsbereich" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-ui focus:bg-surface focus:px-3 focus:py-2">
        Zum Arbeitsbereich
      </a>
      <div className="no-print hidden lg:block">
        <LeftColumn liste={liste} setListe={setListe} />
      </div>
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Liste schliessen" className="absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} />
          <div className="relative h-full w-60">
            <LeftColumn liste={liste} setListe={setListe} onPick={() => setDrawer(false)} />
          </div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onOpenList={() => setDrawer(true)} />
        <main id="arbeitsbereich" className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
        <Footer />
      </div>
    </div>
  );
}
