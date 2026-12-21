import type { ReactElement } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { LogOut, PanelLeft, Briefcase, Building2, CalendarCheck, CalendarClock, Menu, Monitor, Moon, Plus, Search, Sparkles, Sun, UserPlus, Globe } from 'lucide-react';
import { useUi, type Theme } from '@/store/ui';
import { Avatar, Button, DropdownMenu, IconButton, Kbd } from '@/components/ui';
import { cn } from '@/lib/cn';
import { ROLE_LABELS } from '@/domain/constants';
import { useNavCounts } from '@/store/selectors';
import { logout, useCurrentUser } from '@/store/session';
import { AiStatusPill } from '@/components/shared/AiStatus';
import { TOP_NAV, titleForPath } from './nav';

const THEME_NEXT: Record<Theme, Theme> = { light: 'dark', dark: 'system', system: 'light' };
const THEME_ICON: Record<Theme, ReactElement> = { light: <Sun size={17} />, dark: <Moon size={17} />, system: <Monitor size={17} /> };
const THEME_LABEL: Record<Theme, string> = { light: 'Hell', dark: 'Dunkel', system: 'System' };

export function Topbar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const setPaletteOpen = useUi((s) => s.setPaletteOpen);
  const setSidebarOpen = useUi((s) => s.setSidebarOpen);
  const quickList = useUi((s) => s.quickListOpen);
  const toggleQuickList = useUi((s) => s.toggleQuickList);
  const counts = useNavCounts();
  const user = useCurrentUser();

  return (
    <header className="no-print sticky top-0 z-20 border-b border-line bg-surface">
      <div className="flex h-12 items-stretch gap-2 border-b border-line px-2 md:px-4">
        <nav aria-label="Hauptmenü" className="flex min-w-0 flex-1 items-stretch overflow-x-auto">
          {TOP_NAV.map((item) => {
            const count = item.badge ? counts[item.badge] : 0;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  cn(
                    '-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 text-[13.5px] font-medium whitespace-nowrap transition-colors',
                    isActive ? 'border-brand text-brand' : 'border-transparent text-muted hover:text-fg',
                  )
                }
              >
                {item.label}
                {count > 0 && (
                  <span className={cn('min-w-[18px] rounded-full px-1.5 text-center text-[10.5px] leading-[18px] font-bold text-white tabular-nums', item.badge === 'rechnungen' ? 'bg-red-600' : 'bg-brand')}>
                    {count}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>
        {user && (
          <div className="flex shrink-0 items-center gap-2 pl-2">
            <Avatar name={user.name} size={28} />
            <div className="hidden leading-tight 2xl:block">
              <div className="text-[12.5px] font-semibold">{user.name}</div>
              <div className="text-[11px] text-muted">{ROLE_LABELS[user.rolle]}</div>
            </div>
            <IconButton
              label="Abmelden"
              onClick={() => {
                logout();
                navigate('/login');
              }}
            >
              <LogOut size={16} />
            </IconButton>
          </div>
        )}
      </div>
      <div className="flex h-14 items-center gap-3 px-4 md:px-6">
      <IconButton label="Kandidaten und Kunden" className="lg:hidden" onClick={() => setSidebarOpen(true)}>
        <Menu size={20} />
      </IconButton>
      <IconButton label={quickList ? 'Liste links ausblenden' : 'Liste links einblenden'} className="hidden lg:inline-flex" onClick={toggleQuickList}>
        <PanelLeft size={18} />
      </IconButton>
      <div className="hidden truncate text-[16.5px] font-bold md:block">{titleForPath(pathname)}</div>

      <button
        type="button"
        onClick={() => setPaletteOpen(true)}
        className="ml-auto flex h-9 w-full min-w-0 max-w-[420px] items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 text-left text-[13.5px] text-subtle transition-colors hover:border-brand/50"
      >
        <Search size={15} />
        <span className="flex-1 truncate">
          Suchen<span className="hidden sm:inline"> oder fragen: «Elektriker in Winterthur ab sofort»</span>
        </span>
        <span className="hidden gap-1 sm:flex">
          <Kbd>Ctrl</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>

      <AiStatusPill />

      <IconButton label={`Darstellung: ${THEME_LABEL[theme]}`} onClick={() => setTheme(THEME_NEXT[theme])}>
        {THEME_ICON[theme]}
      </IconButton>

      <DropdownMenu
        trigger={(_, toggle) => (
          <Button variant="primary" icon={<Plus size={16} />} onClick={toggle}>
            <span className="hidden sm:inline">Neu</span>
          </Button>
        )}
        items={[
          { label: 'Kandidat', icon: <UserPlus size={16} />, onSelect: () => navigate('/kandidaten?neu=1') },
          { label: 'Lebenslauf importieren', icon: <Sparkles size={16} />, onSelect: () => navigate('/kandidaten?import=1') },
          'divider',
          { label: 'Unternehmen', icon: <Building2 size={16} />, onSelect: () => navigate('/unternehmen?neu=1') },
          { label: 'Firma von Webseite', icon: <Globe size={16} />, onSelect: () => navigate('/unternehmen?import=1') },
          { label: 'Vakanz', icon: <Briefcase size={16} />, onSelect: () => navigate('/vakanzen?neu=1') },
          'divider',
          { label: 'Einsatz', icon: <CalendarClock size={16} />, onSelect: () => navigate('/einsaetze?neu=1') },
          { label: 'Aktivität', icon: <CalendarCheck size={16} />, onSelect: () => navigate('/aktivitaeten?neu=1') },
        ]}
      />
      </div>
    </header>
  );
}
