/* Fusszeile (Abschnitt 3.5) */
import { useState } from 'react';
import { Printer } from 'lucide-react';
import { useMe } from '@/lib/session';
import { useT } from '@/lib/i18n';
import { Dialog } from '@/components/ui';

export function Footer() {
  const t = useT();
  const { data: me } = useMe();
  const [platzhalter, setPlatzhalter] = useState<string | null>(null);
  if (!me) return null;
  const Sep = () => <span className="text-line">|</span>;
  const linkCls = 'hover:text-fg hover:underline';
  return (
    <footer className="no-print flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-line bg-bar px-3 py-1.5 text-[12px] text-muted">
      <button type="button" className={linkCls} onClick={() => setPlatzhalter('Rapport Scanner')}>
        {t('Rapport Scanner')}
      </button>
      <Sep />
      <button type="button" className={linkCls} onClick={() => setPlatzhalter('Fernwartung')}>
        {t('Fernwartung')}
      </button>
      <Sep />
      <span>{t('Frontoffice')}</span>
      <Sep />
      <span title={t('Filiale')}>{me.filiale.name}</span>
      <Sep />
      <span title={me.user.name}>{me.user.visum}</span>
      <Sep />
      {me.tenant.hotline && (
        <>
          <a className={linkCls} href={`tel:${me.tenant.hotline.replace(/\s/g, '')}`}>
            {t('Hotline')} {me.tenant.hotline}
          </a>
          <Sep />
        </>
      )}
      {me.tenant.supportMail && (
        <>
          <a className={linkCls} href={`mailto:${me.tenant.supportMail}`}>
            {me.tenant.supportMail}
          </a>
          <Sep />
        </>
      )}
      <button type="button" className={`${linkCls} inline-flex items-center gap-1`} onClick={() => window.print()}>
        <Printer size={13} aria-hidden="true" />
        {t('Seite drucken')}
      </button>
      {me.tenant.isTest && <span className="ml-auto rounded-ui bg-warn-bg px-2 py-0.5 font-semibold text-warn-fg">Testdaten</span>}
      <Dialog open={!!platzhalter} onClose={() => setPlatzhalter(null)} title={platzhalter ?? ''}>
        <p>Diese Funktion ist vorgesehen. Ein Anbieter ist noch nicht gewählt, darum ist sie noch nicht angeschlossen.</p>
      </Dialog>
    </footer>
  );
}
