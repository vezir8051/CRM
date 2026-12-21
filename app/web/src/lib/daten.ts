/* Abfragen und Speichern für Kandidat und Kunde */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Benutzer, HistoryZeile, Kandidat, KandidatFelder, KandidatVorschau, KontaktZeile, Kunde, KundeFelder, KundeVorschau, PlzZeile } from '@crm/shared';
import { api, ApiError } from './api';
import { useSetPrefs } from './session';

export const useBenutzer = () => useQuery({ queryKey: ['benutzer'], queryFn: () => api<Benutzer[]>('/benutzer'), staleTime: 300_000 });

export const usePlz = () => useQuery({ queryKey: ['plz'], queryFn: () => api<PlzZeile[]>('/plz'), staleTime: Infinity });

type Art = 'kandidat' | 'kunde';
type Datensatz<A extends Art> = A extends 'kandidat' ? Kandidat : Kunde;
type Felder<A extends Art> = A extends 'kandidat' ? KandidatFelder : KundeFelder;

export function useDatensatz<A extends Art>(art: A, id: string | null | undefined) {
  return useQuery({ queryKey: [art, id], queryFn: () => api<Datensatz<A>>(`/${art}/${id}`), enabled: !!id, retry: false });
}

export function useVorschau<A extends Art>(art: A, id: string) {
  return useQuery({ queryKey: [art, id, 'vorschau'], queryFn: () => api<A extends 'kandidat' ? KandidatVorschau : KundeVorschau>(`/${art}/${id}/vorschau`) });
}

export const useHistory = (art: Art, id: string) => useQuery({ queryKey: [art, id, 'history'], queryFn: () => api<HistoryZeile[]>(`/${art}/${id}/history`) });
export const useKontakte = (kundeId: string | null | undefined) =>
  useQuery({ queryKey: ['kontakte', kundeId], queryFn: () => api<KontaktZeile[]>(`/kunde/${kundeId}/kontakte`), enabled: !!kundeId });

/** Speichern: ändern (mit Stand) oder neu erfassen; danach Listen und Kopf aktualisieren */
export function useSpeichern<A extends Art>(art: A) {
  const qc = useQueryClient();
  const setPrefs = useSetPrefs();
  return useMutation({
    mutationFn: (v: { id?: string; stand?: string; felder: Partial<Felder<A>> }) =>
      v.id ? api<Datensatz<A>>(`/${art}/${v.id}`, { method: 'PATCH', body: { stand: v.stand, felder: v.felder } }) : api<Datensatz<A>>(`/${art}`, { method: 'POST', body: v.felder }),
    onSuccess: (d, v) => {
      qc.setQueryData<Datensatz<A>>([art, d.id], d);
      qc.invalidateQueries({ queryKey: ['liste'] });
      qc.invalidateQueries({ queryKey: ['kopf', art, d.id] });
      qc.invalidateQueries({ queryKey: [art, d.id, 'vorschau'] });
      if (!v.id) setPrefs.mutate(art === 'kandidat' ? { aktiverKandidatId: d.id } : { aktiverKundeId: d.id });
    },
  });
}

export const kandName = (k: Kandidat) => `${k.nachname} ${k.vorname}`.trim();
export const kundeName = (k: Kunde) => (k.ort ? `${k.firma}, ${k.ort}` : k.firma);

export const istKonflikt = (e: unknown) => e instanceof ApiError && e.status === 409;
