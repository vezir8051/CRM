/* Startseite (Abschnitt 4). Die Reiter kommen in Schritt 3. */
import { useMe } from '@/lib/session';
import { useT } from '@/lib/i18n';
import { Platzhalter, WorkArea } from '@/components/WorkArea';

const fmt = new Intl.DateTimeFormat('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function StartPage() {
  const t = useT();
  const { data: me } = useMe();
  if (!me) return null;
  const letztes = me.login.letztesLogin ? fmt.format(new Date(me.login.letztesLogin)).replace(',', '') : 'erstes Login';
  return (
    <WorkArea
      teile={[t('Aktivitäten'), t('Startseite')]}
      ansicht={`${t('Fehlgeschlagene Login-Versuche')} ${me.login.fehlversuche} - ${t('Letztes Login am')} ${letztes}`}
      knoepfe={false}
    >
      <section className="mb-3 rounded-ui border border-line bg-surface px-4 py-3">
        <h2 className="mb-1 text-[14px] font-semibold">Guten Tag, {me.user.name}</h2>
        <p className="text-muted">
          Filiale {me.filiale.name} · Rollen: {me.rollen.join(', ')}
        </p>
      </section>
      <Platzhalter schritt={3}>
        <p className="mt-1 text-[12px]">Aktivitäten, Pendenzen und weitere Reiter der Startseite.</p>
      </Platzhalter>
    </WorkArea>
  );
}
