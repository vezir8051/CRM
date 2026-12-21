import { Suspense, useEffect } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useCurrentUser } from '@/store/session';
import { Spinner } from '@/components/ui';
import { Sidebar } from './Sidebar';
import { QuickList } from './QuickList';
import { useUi } from '@/store/ui';
import { cn } from '@/lib/cn';
import { Topbar } from './Topbar';
import { CommandPalette } from './CommandPalette';
import { titleForPath } from './nav';

export function PageLoader() {
  return (
    <div className="flex h-64 items-center justify-center text-brand">
      <Spinner size={24} />
    </div>
  );
}

/** Rahmen für alle angemeldeten Seiten */
export function AppLayout() {
  const user = useCurrentUser();
  const { pathname } = useLocation();
  const quickList = useUi((s) => s.quickListOpen);

  useEffect(() => {
    document.title = `${titleForPath(pathname)} – PersoCRM`;
    window.scrollTo(0, 0);
  }, [pathname]);

  if (!user) return <Navigate to="/login" replace state={{ from: pathname }} />;

  return (
    <div className="min-h-screen">
      <Sidebar />
      <QuickList />
      <div className={cn('flex min-h-screen flex-col lg:pl-60', quickList && 'xl:pl-124')}>
        <Topbar />
        <main className="mx-auto w-full max-w-[1500px] flex-1 p-4 md:p-6">
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <CommandPalette />
    </div>
  );
}
