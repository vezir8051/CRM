/* Hauptmenü mit Unterzeile und Symbole rechts (Abschnitt 3.2 und 3.3) */
import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate, useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { BookOpen, CircleHelp, FileText, ListChecks, LogOut, Mail, Menu as MenuIcon, MessageSquare, Newspaper, Settings } from 'lucide-react';
import { MENU, findMenu } from '@/lib/menu';
import { api } from '@/lib/api';
import { SPRACH_LABEL, uebersetzt, useT, type Sprache } from '@/lib/i18n';
import { can, useMe, useSetPrefs } from '@/lib/session';
import { cn, Dialog, IconButton, Menu } from '@/components/ui';
import { AktivitaetDialog } from './AktivitaetDialog';
import { DokumentListe } from '@/pages/Korrespondenz';
import { PasswortDialog } from '@/pages/Benutzer';

type Info = 'infoboard' | 'direkthilfe' | 'handbuch' | 'kurzbefehle' | 'sms' | 'mail' | null;

export function TopBar({ onOpenList }: { onOpenList: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const loc = useLocation();
  const navigate = useNavigate();
  const { bereich } = useParams();
  const { data: me } = useMe();
  const setPrefs = useSetPrefs();
  const [info, setInfo] = useState<Info>(null);
  const [aktivitaet, setAktivitaet] = useState(false);
  const [dokumente, setDokumente] = useState(false);
  const [passwort, setPasswort] = useState(false);
  const { haupt } = findMenu(bereich);

  // Alt+A: neue Aktivität
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setAktivitaet(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const abmelden = async () => {
    await api('/logout', { method: 'POST', body: {} }).catch(() => undefined);
    qc.clear();
    window.location.assign('/');
  };

  const p = me?.prefs;
  // Dokumente: im Bereich Kunde die des aktiven Kunden, sonst die des aktiven Kandidaten
  const dokKandidat = bereich === 'kunde' && p?.aktiverKundeId ? null : p?.aktiverKandidatId;
  const setSprache = (s: Sprache) => setPrefs.mutate({ sprache: s });

  return (
    <header className="no-print shrink-0 border-b border-line bg-surface">
      <div className="flex h-11 items-center gap-1 px-2">
        <IconButton label="Liste öffnen" className="lg:hidden" onClick={onOpenList}>
          <MenuIcon size={18} />
        </IconButton>
        <nav aria-label="Hauptmenü" className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto">
          {MENU.map((m) => (
            <NavLink
              key={m.key}
              to={`/${m.key}/${m.start}`}
              className={cn(
                'shrink-0 rounded-ui px-2.5 py-1.5 text-[13px] font-medium whitespace-nowrap',
                haupt?.key === m.key ? 'bg-accent-soft text-fg' : 'text-muted hover:bg-surface-2 hover:text-fg',
              )}
            >
              {t(m.label)}
            </NavLink>
          ))}
        </nav>
        <div className="flex shrink-0 items-center">
          <IconButton label={t('Infoboard')} onClick={() => setInfo('infoboard')}>
            <Newspaper size={17} />
          </IconButton>
          <Menu
            trigger={(open, toggle) => (
              <IconButton label={t('Hilfe')} aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
                <CircleHelp size={17} />
              </IconButton>
            )}
            items={[
              { label: t('Direkthilfe'), onSelect: () => setInfo('direkthilfe') },
              { label: t('Handbuch'), onSelect: () => setInfo('handbuch') },
              { label: t('Kurzbefehltasten'), onSelect: () => setInfo('kurzbefehle') },
              ...(Object.keys(SPRACH_LABEL) as Sprache[]).map((s) => ({
                label: `${t('Sprache')}: ${SPRACH_LABEL[s]}${s !== 'de' && uebersetzt(s) === 0 ? ' (Übersetzung folgt)' : ''}`,
                checked: (p?.sprache ?? 'de') === s,
                onSelect: () => setSprache(s),
              })),
            ]}
          />
          <IconButton label={t('Dokumente')} onClick={() => setDokumente(true)}>
            <FileText size={17} />
          </IconButton>
          <IconButton label={t('Neue Aktivität (Alt+A)')} onClick={() => setAktivitaet(true)}>
            <ListChecks size={17} />
          </IconButton>
          <IconButton label="SMS" onClick={() => setInfo('sms')}>
            <MessageSquare size={17} />
          </IconButton>
          <IconButton label={t('E-Mail')} onClick={() => setInfo('mail')}>
            <Mail size={17} />
          </IconButton>
          <Menu
            trigger={(open, toggle) => (
              <IconButton label={t('Systemverwaltung')} aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
                <Settings size={17} />
              </IconButton>
            )}
            items={[
              { label: t('Regelwerk (Lohn-Kalkulation)'), onSelect: () => navigate('/system/regelwerk') },
              ...(can(me, 'datenschutz.verwalten') ? [{ label: t('Datenschutz'), onSelect: () => navigate('/system/datenschutz') }] : []),
              ...(can(me, 'einstellungen.verwalten') ? [{ label: t('Benutzer'), onSelect: () => navigate('/system/benutzer') }] : []),
              { label: t('Passwort ändern'), onSelect: () => setPasswort(true) },
              { label: `${t('Design')}: ${t('Modern')}`, checked: p?.design !== 'klassisch', onSelect: () => setPrefs.mutate({ design: 'modern' }) },
              { label: `${t('Design')}: ${t('Klassisch')}`, checked: p?.design === 'klassisch', onSelect: () => setPrefs.mutate({ design: 'klassisch' }) },
              { label: `${t('Darstellung')}: ${t('Hell')}`, checked: p?.darstellung === 'hell', onSelect: () => setPrefs.mutate({ darstellung: 'hell' }) },
              { label: `${t('Darstellung')}: ${t('Dunkel')}`, checked: p?.darstellung === 'dunkel', onSelect: () => setPrefs.mutate({ darstellung: 'dunkel' }) },
              { label: `${t('Darstellung')}: ${t('Automatisch')}`, checked: (p?.darstellung ?? 'auto') === 'auto', onSelect: () => setPrefs.mutate({ darstellung: 'auto' }) },
            ]}
          />
          <IconButton label={t('Abmelden')} onClick={abmelden}>
            <LogOut size={17} />
          </IconButton>
        </div>
      </div>

      {haupt && (
        <nav aria-label={`${t(haupt.label)} Ansichten`} className="flex items-center gap-x-2 overflow-x-auto border-t border-line bg-surface-2 px-3 py-1.5 text-[13px]">
          {haupt.unter.filter((u) => !u.recht || can(me, u.recht)).map((u, i) => (
            <span key={u.key} className="flex shrink-0 items-center gap-2 whitespace-nowrap">
              {i > 0 && <span className="text-line" aria-hidden="true">|</span>}
              <NavLink
                to={`/${haupt.key}/${u.key}`}
                className={({ isActive }) => cn(isActive ? 'font-semibold text-fg underline decoration-2 underline-offset-4 decoration-accent' : 'text-muted hover:text-fg')}
              >
                {t(u.label)}
              </NavLink>
            </span>
          ))}
        </nav>
      )}

      <InfoDialog info={info} onClose={() => setInfo(null)} />
      <Dialog open={dokumente} onClose={() => setDokumente(false)} title={t('Dokumente')} wide>
        {dokumente && <DokumentListe filter={{ kandidat: dokKandidat, kunde: dokKandidat ? null : p?.aktiverKundeId }} titel={dokKandidat ? 'Dokumente des aktiven Kandidaten' : p?.aktiverKundeId ? 'Dokumente des aktiven Kunden' : 'Alle Dokumente'} mitBezug />}
      </Dialog>
      <PasswortDialog open={passwort} onClose={() => setPasswort(false)} />
      <AktivitaetDialog open={aktivitaet} onClose={() => setAktivitaet(false)} key={aktivitaet ? loc.key : 'zu'} />
    </header>
  );
}

const TEXTE: Record<Exclude<Info, null>, { titel: string; text: React.ReactNode }> = {
  infoboard: {
    titel: 'Infoboard',
    text: (
      <ul className="list-disc space-y-1.5 pl-5">
        <li>Kandidaten, Kunden, Bewerbungen, Verleih, Festvermittlung, Korrespondenz und Auswertungen sind in Betrieb.</li>
        <li>Alle Daten in dieser Umgebung sind erfundene Testdaten.</li>
      </ul>
    ),
  },
  direkthilfe: { titel: 'Direkthilfe', text: 'Die Hilfe zur aktuellen Ansicht folgt mit den Ansichten selbst.' },
  handbuch: { titel: 'Handbuch', text: <><BookOpen size={16} className="mb-2 inline" aria-hidden="true" /> Das Handbuch wird mit den fertigen Ansichten geschrieben.</> },
  kurzbefehle: {
    titel: 'Kurzbefehltasten',
    text: (
      <table className="w-full">
        <tbody>
          {[
            ['/', 'Suche in der linken Liste'],
            ['Enter', 'Ersten Treffer öffnen'],
            ['Esc', 'Suche leeren / Dialog schliessen'],
            ['Alt+1 / 2 / 3', 'Kandidaten / Kunden / Kontakte'],
            ['Alt+A', 'Neue Aktivität'],
            ['Ctrl+S', 'Speichern'],
          ].map(([k, v]) => (
            <tr key={k} className="border-b border-line last:border-0">
              <td className="py-1.5 pr-4 font-mono whitespace-nowrap">{k}</td>
              <td className="py-1.5">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ),
  },
  sms: { titel: 'SMS', text: 'Für SMS ist noch kein Anbieter gewählt. Darum ist der Versand nicht angeschlossen.' },
  mail: { titel: 'E-Mail', text: 'Der Mailversand wird angeschlossen, sobald der Anbieter feststeht.' },
};

function InfoDialog({ info, onClose }: { info: Info; onClose: () => void }) {
  const x = info ? TEXTE[info] : null;
  return (
    <Dialog open={!!info} onClose={onClose} title={x?.titel ?? ''}>
      <div className="leading-relaxed">{x?.text}</div>
    </Dialog>
  );
}
