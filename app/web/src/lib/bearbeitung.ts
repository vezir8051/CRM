/* Bearbeiten oder neu erfassen eines Kandidaten/Kunden: Entwurf, Prüfung im Browser, Speichern, Meldungen */
import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { z } from 'zod';
import { KandidatFelder, KundeFelder, type Kandidat, type Kunde } from '@crm/shared';
import type { Meldung } from '@/components/WorkArea';
import { useEntwurf } from './entwurf';
import { istKonflikt, useDatensatz, useSpeichern } from './daten';
import { useMe } from './session';

type Art = 'kandidat' | 'kunde';
const SCHEMA = { kandidat: z.object(KandidatFelder.shape), kunde: z.object(KundeFelder.shape) };

/** Leerer Datensatz mit allen Standardwerten */
export function leer(art: Art) {
  return art === 'kandidat'
    ? (SCHEMA.kandidat.extend({ nachname: z.string() }).parse({ nachname: '' }) as unknown as Kandidat)
    : (SCHEMA.kunde.extend({ firma: z.string() }).parse({ firma: '' }) as unknown as Kunde);
}

export function useBearbeitung<A extends Art>(art: A, id: string | null | undefined, neu: boolean, ansicht: string) {
  type D = A extends 'kandidat' ? Kandidat : Kunde;
  const navigate = useNavigate();
  const q = useDatensatz(art, neu ? null : id);
  // Neu: die angemeldete Person ist als Berater/in vorbelegt
  const beraterId = useMe().data?.user.id ?? null;
  const leerer = useMemo(() => (neu ? ({ ...leer(art), beraterId } as D) : undefined), [art, neu, beraterId]);
  const original = (neu ? leerer : q.data) as D | undefined;
  const e = useEntwurf<D>(original);
  const speichern = useSpeichern(art);
  // Meldung nach «Neu» über die Navigation mitgeben, weil die Ansicht neu aufgebaut wird
  const loc = useLocation();
  const [meldung, setMeldung] = useState<Meldung | null>((loc.state as { meldung?: Meldung } | null)?.meldung ?? null);

  const pruefung = e.entwurf ? SCHEMA[art].safeParse(e.entwurf) : null;
  const fehler: Record<string, string> = {};
  if (pruefung && !pruefung.success) for (const i of pruefung.error.issues) fehler[String(i.path[0])] ??= i.message;
  // Fehler erst zeigen, wenn das Feld geändert wurde oder nach einem Speicherversuch
  const [versucht, setVersucht] = useState(false);
  const sichtbareFehler = Object.fromEntries(Object.entries(fehler).filter(([k]) => versucht || k in e.geaendert));

  const speichere = () => {
    setVersucht(true);
    if (!pruefung?.success) {
      setMeldung({ art: 'fehler', text: `Bitte prüfen: ${Object.values(fehler)[0]}` });
      return;
    }
    const felder = neu ? pruefung.data : Object.fromEntries(Object.keys(e.geaendert).filter((k) => k in SCHEMA[art].shape).map((k) => [k, (pruefung.data as Record<string, unknown>)[k]]));
    speichern.mutate(
      { id: neu ? undefined : id!, stand: neu ? undefined : (original as D).mutiertAm, felder: felder as never },
      {
        onSuccess: (d) => {
          e.zuruecksetzen();
          setVersucht(false);
          const m: Meldung = { art: 'ok', text: neu ? `Erfasst als Nr. ${d.nr}.` : 'Gespeichert.' };
          if (neu) navigate(`/${art}/${ansicht}`, { replace: true, state: { meldung: m } });
          else setMeldung(m);
        },
        onError: (err) =>
          setMeldung(
            istKonflikt(err)
              ? { art: 'fehler', text: 'Jemand hat den Datensatz inzwischen geändert. Ihre Änderungen sind noch nicht gespeichert.', aktion: { label: 'Neu laden', onClick: () => { setMeldung(null); void q.refetch(); } } }
              : { art: 'fehler', text: err.message },
          ),
      },
    );
  };

  return {
    q,
    original,
    entwurf: e.entwurf,
    set: e.set,
    dirty: neu || e.dirty,
    fehler: sichtbareFehler,
    meldung,
    busy: speichern.isPending,
    speichern: speichere,
  };
}
