/* Angemeldeter Benutzer, Einstellungen und aktiver Datensatz (Kandidat + Kunde) */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Me } from '@crm/shared';
import { api, ApiError } from './api';

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: () => api<Me>('/me'),
    retry: (n, e) => !(e instanceof ApiError && e.status === 401) && n < 2,
    staleTime: 60_000,
  });
}

type Prefs = Partial<Me['prefs']>;

/** Einstellungen sofort lokal übernehmen, dann speichern */
export function useSetPrefs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: Prefs) => api('/prefs', { method: 'PATCH', body: p }),
    onMutate: (p) => {
      qc.setQueryData<Me>(['me'], (m) => (m ? { ...m, prefs: { ...m.prefs, ...p } } : m));
    },
  });
}

export const can = (me: Me | undefined, recht: string) => !!me?.rechte.includes(recht);
