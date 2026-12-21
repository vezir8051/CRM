/* Teil 2b: eine Unteransicht (Teil) laden, bearbeiten, mit Konfliktprüfung speichern */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { teilSchema, type Teil } from '@crm/shared';
import type { Meldung } from '@/components/WorkArea';
import { api } from './api';
import { geaenderteFelder, pruefe, speicherFehler, useEntwurf } from './entwurf';

export type Daten = Record<string, unknown>;

/** Angaben einer Unteransicht nur lesen, z.B. für eine Sperre (gleicher Zwischenspeicher wie die Ansicht selbst) */
export function useTeilDaten(art: 'kandidat' | 'kunde', id: string | null | undefined, teil: string, aktiv = true) {
  return useQuery({ queryKey: ['teil', art, id, teil], queryFn: () => api<Teil>(`/${art}/${id}/teil/${teil}`), enabled: aktiv && !!id, retry: false }).data?.daten;
}

export function useTeil(art: 'kandidat' | 'kunde', id: string, teil: string) {
  const qc = useQueryClient();
  const key = ['teil', art, id, teil];
  const q = useQuery({ queryKey: key, queryFn: () => api<Teil>(`/${art}/${id}/teil/${teil}`), retry: false });
  const e = useEntwurf<Daten>(q.data?.daten, key.join('/'));
  const [meldung, setMeldung] = useState<Meldung | null>(null);
  const [versucht, setVersucht] = useState(false);
  const schema = z.object(teilSchema(art, teil)!.shape);

  const { daten, fehler, pruefen } = pruefe(schema, e.entwurf, true);
  const sichtbar = Object.fromEntries(Object.entries(fehler).filter(([k]) => versucht || k.split('.')[0]! in e.geaendert));

  const m = useMutation({
    mutationFn: (felder: Daten) => api<Teil>(`/${art}/${id}/teil/${teil}`, { method: 'PATCH', body: { stand: q.data?.audit?.mutiertAm ?? null, felder } }),
    onSuccess: (d) => {
      e.zuruecksetzen();
      qc.setQueryData(key, d);
      qc.invalidateQueries({ queryKey: [art, id, 'vorschau'] });
      setVersucht(false);
      setMeldung({ art: 'ok', text: 'Gespeichert.' });
    },
    onError: (err) => setMeldung(speicherFehler(err, 'diese Angaben', () => { setMeldung(null); void q.refetch(); })),
  });

  const speichern = () => {
    setVersucht(true);
    if (!daten) return setMeldung(pruefen);
    m.mutate(geaenderteFelder(schema, e.geaendert, daten));
  };

  return { q, entwurf: e.entwurf, set: e.set as (k: string, v: unknown) => void, dirty: e.dirty, fehler: sichtbar, meldung, busy: m.isPending, speichern, audit: q.data?.audit ?? null };
}
