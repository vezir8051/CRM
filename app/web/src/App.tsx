/* Einstieg: Anmeldung oder Arbeitsoberfläche */
import { useEffect } from 'react';
import { Route, Routes } from 'react-router';
import { ApiError } from '@/lib/api';
import { useMe } from '@/lib/session';
import { SpracheContext, type Sprache } from '@/lib/i18n';
import { LoginPage } from '@/pages/LoginPage';
import { Shell } from '@/layout/Shell';
import { StartPage } from '@/pages/StartPage';
import { BereichPage } from '@/pages/BereichPage';
import { RegelwerkAnsicht } from '@/pages/Korrespondenz';
import { DatenschutzAnsicht } from '@/pages/Datenschutz';

export function App() {
  const me = useMe();
  const prefs = me.data?.prefs;

  // Design und Darstellung auf <html> anwenden
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.design = prefs?.design ?? 'modern';
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const d = prefs?.darstellung ?? 'auto';
      root.dataset.theme = d === 'dunkel' || (d === 'auto' && mq.matches) ? 'dunkel' : 'hell';
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [prefs?.design, prefs?.darstellung]);

  if (me.isPending) return <div className="p-6 text-muted">Laden …</div>;
  if (me.error instanceof ApiError && me.error.status === 401) return <LoginPage />;
  if (me.isError)
    return (
      <div role="alert" className="p-6 text-danger">
        Server nicht erreichbar. Bitte später erneut versuchen.
      </div>
    );

  return (
    <SpracheContext value={(me.data.prefs.sprache as Sprache) ?? 'de'}>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<StartPage />} />
          <Route path="system/regelwerk" element={<RegelwerkAnsicht />} />
          <Route path="system/datenschutz" element={<DatenschutzAnsicht />} />
          <Route path=":bereich/:unter?" element={<BereichPage />} />
        </Route>
      </Routes>
    </SpracheContext>
  );
}
