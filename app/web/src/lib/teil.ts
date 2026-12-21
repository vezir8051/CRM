/* Teil 2b: eine Unteransicht (Teil) laden, bearbeiten, mit Konfliktprüfung speichern */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { teilSchema, type Teil } from '@crm/shared';
import type { Meldung } from '@/components/WorkArea';
import { api } from './api';
import { useEntwurf } from './entwurf';
import { istKonflikt } from './daten';

export type Daten = Record<string, unknown>;

export function useTeil(art: 'kandidat' | 'kunde', id: string, teil: string) {
  const qc = useQueryClient();
  const key = ['teil', art, id, teil];
  const q = useQuery({ queryKey: key, queryFn: () => api<Teil>(`/${art}/${id}/teil/${teil}`), retry: false });
  const e = useEntwurf<Daten>(q.data?.daten, key.join('/'));
  const [meldung, setMeldung] = useState<Meldung | null>(null);
  const [versucht, setVersucht] = useState(false);
  const schema = z.object(teilSchema(art, teil)!.shape);

  const pruefung = e.entwurf ? schema.safeParse(e.entwurf) : null;
  const fehler: Record<string, string> = {};
  if (pruefung && !pruefung.success) for (const i of pruefung.error.issues) fehler[i.path.join('.')] ??= i.message;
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
    onError: (err) =>
      setMeldung(
        istKonflikt(err)
          ? { art: 'fehler', text: 'Jemand hat diese Angaben inzwischen geändert. Ihre Änderungen sind noch nicht gespeichert.', aktion: { label: 'Neu laden', onClick: () => { setMeldung(null); void q.refetch(); } } }
          : { art: 'fehler', text: err.message },
      ),
  });

  const speichern = () => {
    setVersucht(true);
    if (!pruefung?.success) {
      setMeldung({ art: 'fehler', text: `Bitte prüfen: ${Object.values(fehler)[0]}` });
      return;
    }
    const daten = pruefung.data as Daten;
    m.mutate(Object.fromEntries(Object.keys(e.geaendert).filter((k) => k in schema.shape).map((k) => [k, daten[k]])));
  };

  return { q, entwurf: e.entwurf, set: e.set as (k: string, v: unknown) => void, dirty: e.dirty, fehler: sichtbar, meldung, busy: m.isPending, speichern, audit: q.data?.audit ?? null };
}
