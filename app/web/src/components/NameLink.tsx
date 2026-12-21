/* Klick auf einen Namen: Datensatz wird aktiv und das Profil öffnet sich (Abschnitt 4) */
import { useNavigate } from 'react-router';
import { useSetPrefs } from '@/lib/session';
import { verlassenOk } from '@/lib/entwurf';

export function useAktivieren() {
  const setPrefs = useSetPrefs();
  const navigate = useNavigate();
  return (art: 'kandidat' | 'kunde', id: string, ziel = 'profil') => {
    if (!verlassenOk()) return;
    setPrefs.mutate(art === 'kandidat' ? { aktiverKandidatId: id } : { aktiverKundeId: id });
    navigate(`/${art}/${ziel}`);
  };
}

export function NameLink({ art, b }: { art: 'kandidat' | 'kunde'; b: { id: string; name: string } | null | undefined }) {
  const aktivieren = useAktivieren();
  if (!b) return null;
  return (
    <button type="button" className="text-left whitespace-nowrap text-accent underline-offset-2 hover:underline" onClick={() => aktivieren(art, b.id)}>
      {b.name}
    </button>
  );
}
