/* Ansichten der Menüpunkte. In Schritt 1 nur Rahmen mit Kopfzeile; Inhalte folgen je Schritt. */
import { Navigate, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type { Kopf } from '@crm/shared';
import { api, ApiError } from '@/lib/api';
import { findMenu } from '@/lib/menu';
import { useMe } from '@/lib/session';
import { useT } from '@/lib/i18n';
import { cn } from '@/components/ui';
import { Platzhalter, WorkArea } from '@/components/WorkArea';

export function BereichPage() {
  const t = useT();
  const { bereich, unter } = useParams();
  const { haupt, unter: u } = findMenu(bereich, unter);
  const { data: me } = useMe();
  const bezug = haupt?.bezug;
  const aktivId = bezug === 'kandidat' ? me?.prefs.aktiverKandidatId : bezug === 'kunde' ? me?.prefs.aktiverKundeId : null;
  const kopf = useQuery({ queryKey: ['kopf', bezug, aktivId], queryFn: () => api<Kopf>(`/${bezug}/${aktivId}/kopf`), enabled: !!bezug && !!aktivId, retry: false });

  if (!haupt) return <Navigate to="/" replace />;
  if (!u) return <Navigate to={`/${haupt.key}/${haupt.start}`} replace />;

  if (bezug) {
    const wort = bezug === 'kandidat' ? 'Kandidaten' : 'Kunden';
    if (!aktivId || (kopf.error instanceof ApiError && kopf.error.status === 404))
      return (
        <WorkArea teile={[t(haupt.label)]} ansicht={t(u.label)} knoepfe={false}>
          <p className="rounded-ui border border-line bg-surface px-4 py-6 text-center text-muted">Bitte links einen {wort} wählen.</p>
        </WorkArea>
      );
    if (!kopf.data) return <div className="p-4 text-muted">Laden …</div>;
    return (
      <WorkArea teile={[kopf.data.nr, kopf.data.name]} ansicht={t(u.label)} lohninfo={bezug === 'kandidat'}>
        {bezug === 'kunde' && u.key === 'kontakte' ? <Kontakte kundeId={kopf.data.id} /> : <Platzhalter schritt={u.schritt} />}
      </WorkArea>
    );
  }

  return (
    <WorkArea teile={[t(haupt.label)]} ansicht={t(u.label)} knoepfe={false}>
      <Platzhalter schritt={u.schritt} />
    </WorkArea>
  );
}

/* Kontaktliste des aktiven Kunden; Detail folgt in Schritt 2 */
function Kontakte({ kundeId }: { kundeId: string }) {
  const [params] = useSearchParams();
  const sel = params.get('kontakt');
  const q = useQuery({
    queryKey: ['kontakte', kundeId],
    queryFn: () => api<{ id: string; nachname: string; vorname: string; funktion: string | null }[]>(`/kunde/${kundeId}/kontakte`),
  });
  return (
    <div className="rounded-ui border border-line bg-surface">
      <table className="w-full text-[13px]">
        <thead className="bg-surface-2 text-left text-[12px] text-muted">
          <tr>
            <th className="px-3 py-2 font-semibold">Name</th>
            <th className="px-3 py-2 font-semibold">Funktion</th>
          </tr>
        </thead>
        <tbody>
          {(q.data ?? []).map((k) => (
            <tr key={k.id} className={cn('border-t border-line', sel === k.id && 'bg-accent-soft font-semibold')} aria-current={sel === k.id ? 'true' : undefined}>
              <td className="px-3 py-1.5">
                {k.nachname} {k.vorname}
              </td>
              <td className="px-3 py-1.5 text-muted">{k.funktion ?? ''}</td>
            </tr>
          ))}
          {q.isSuccess && q.data.length === 0 && (
            <tr>
              <td colSpan={2} className="px-3 py-6 text-center text-muted">
                Keine Kontakte
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
