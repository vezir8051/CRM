/* Angemeldeter Benutzer, Einstellungen und aktiver Datensatz (Kandidat + Kunde) */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Me } from '@crm/shared';
import { api, ApiError } from './api';

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    // Nicht angemeldet ist kein Fehler: so bleibt die Anmeldeseite bei einer erneuten Abfrage stehen
    queryFn: () => api<Me>('/me').catch((e: unknown) => (e instanceof ApiError && e.status === 401 ? null : Promise.reject(e))),
    retry: 2,
    staleTime: 60_000,
  });
}

type Prefs = Partial<Me['prefs']>;

/** Einstellungen sofort lokal übernehmen, dann speichern */
export function useSetPrefs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: Prefs) => api('/prefs', { method: 'PATCH', body: p }),
    onMutate: async (p) => {
      // Eine laufende Abfrage würde die Auswahl sonst mit dem alten Stand überschreiben
      await qc.cancelQueries({ queryKey: ['me'] });
      qc.setQueryData<Me>(['me'], (m) => (m ? { ...m, prefs: { ...m.prefs, ...p } } : m));
    },
  });
}

export const can = (me: Me | null | undefined, recht: string) => !!me?.rechte.includes(recht);
