/* Kunde › Kontakte: Liste links (Zuständigkeit, Name, Telefon), Detail rechts (Abschnitt 6) */
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { ADRESSAT_FUER, ANREDEN, KontaktFelder, type Kontakt } from '@crm/shared';
import { api } from '@/lib/api';
import { useEntwurf, verlassenOk } from '@/lib/entwurf';
import { istKonflikt, useKontakte } from '@/lib/daten';
import { can, useMe } from '@/lib/session';
import { cn } from '@/components/ui';
import { WorkArea, type Meldung } from '@/components/WorkArea';
import { Auswahl, Block, Datum, JaNein, Mehrzeilig, Raster, Text, useErstesFeld } from '@/components/form';
import { ErfassungMutation } from '@/components/felder';

const SCHEMA = z.object(KontaktFelder.shape);
type Entwurf = z.infer<typeof KontaktFelder> & Partial<Pick<Kontakt, 'id' | 'nr' | 'erfasstAm' | 'erfasstVisum' | 'mutiertAm' | 'mutiertVisum'>>;
const leer = (): Entwurf => SCHEMA.extend({ nachname: z.string() }).parse({ nachname: '' }) as Entwurf;

export function KontakteAnsicht({ kundeId, teile, ansicht }: { kundeId: string; teile: (string | number)[]; ansicht: string }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const darf = can(me, 'kunde.schreiben');
  const [params, setParams] = useSearchParams();
  const sel = params.get('kontakt');
  const [neu, setNeu] = useState(false);
  const liste = useKontakte(kundeId);
  const detail = useQuery({ queryKey: ['kontakt', sel], queryFn: () => api<Kontakt>(`/kontakt/${sel}`), enabled: !!sel && !neu, retry: false });
  const neuerEntwurf = useMemo(() => (neu ? leer() : undefined), [neu]);
  const original: Entwurf | undefined = neu ? neuerEntwurf : detail.data;
  const e = useEntwurf<Entwurf>(original);
  const [meldung, setMeldung] = useState<Meldung | null>(null);
  const form = useErstesFeld(neu && !!e.entwurf);
  const [versucht, setVersucht] = useState(false);

  const pruefung = e.entwurf ? SCHEMA.safeParse(e.entwurf) : null;
  const fehler: Record<string, string> = {};
  if (pruefung && !pruefung.success) for (const i of pruefung.error.issues) fehler[String(i.path[0])] ??= i.message;
  const zeig = (k: string) => (versucht || k in e.geaendert ? fehler[k] : undefined);

  const waehle = (id: string | null) => {
    setNeu(false);
    setMeldung(null);
    setVersucht(false);
    const p = new URLSearchParams(params);
    if (id) p.set('kontakt', id);
    else p.delete('kontakt');
    setParams(p, { replace: true });
  };

  const m = useMutation({
    mutationFn: (felder: Record<string, unknown>) =>
      neu ? api<Kontakt>(`/kunde/${kundeId}/kontakte`, { method: 'POST', body: felder }) : api<Kontakt>(`/kontakt/${sel}`, { method: 'PATCH', body: { stand: detail.data!.mutiertAm, felder } }),
    onSuccess: (k) => {
      e.zuruecksetzen();
      qc.setQueryData(['kontakt', k.id], k);
      qc.invalidateQueries({ queryKey: ['kontakte', kundeId] });
      qc.invalidateQueries({ queryKey: ['liste'] });
      qc.invalidateQueries({ queryKey: ['kunde', kundeId, 'vorschau'] });
      const war = neu;
      waehle(k.id);
      setMeldung({ art: 'ok', text: war ? `Kontakt erfasst als Nr. ${k.nr}.` : 'Gespeichert.' });
    },
    onError: (err) =>
      setMeldung(
        istKonflikt(err)
          ? { art: 'fehler', text: 'Jemand hat den Kontakt inzwischen geändert. Ihre Änderungen sind noch nicht gespeichert.', aktion: { label: 'Neu laden', onClick: () => { setMeldung(null); void detail.refetch(); } } }
          : { art: 'fehler', text: err.message },
      ),
  });

  const speichern = () => {
    setVersucht(true);
    if (!pruefung?.success) return setMeldung({ art: 'fehler', text: `Bitte prüfen: ${Object.values(fehler)[0]}` });
    const daten = pruefung.data as Record<string, unknown>;
    m.mutate(neu ? daten : Object.fromEntries(Object.keys(e.geaendert).filter((k) => k in SCHEMA.shape).map((k) => [k, daten[k]])));
  };

  const k = e.entwurf;
  const set = e.set;
  return (
    <WorkArea
      teile={teile}
      ansicht={neu ? 'Kontakt erfassen' : ansicht}
      meldung={meldung}
      aktionen={{
        neu: darf ? () => { setNeu(true); setMeldung(null); setVersucht(false); } : undefined,
        speichern: darf && k ? speichern : undefined,
        dirty: neu || e.dirty,
        busy: m.isPending,
      }}
    >
      <div className="grid gap-3 lg:grid-cols-[16rem_1fr]">
        <nav aria-label="Kontakte des Kunden" className="self-start rounded-ui border border-line bg-surface">
          <div className="grid grid-cols-[1fr_auto] border-b border-line bg-surface-2 px-2 py-1.5 text-[12px] font-semibold text-muted">
            <span>Zuständigkeit / Name</span>
            <span>Telefon</span>
          </div>
          <ul className="max-h-[60vh] overflow-y-auto">
            {(liste.data ?? []).map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  aria-current={r.id === sel && !neu ? 'true' : undefined}
                  onClick={() => verlassenOk() && waehle(r.id)}
                  className={cn('grid w-full grid-cols-[1fr_auto] gap-2 border-b border-line px-2 py-1.5 text-left text-[13px] last:border-b-0 hover:bg-surface-2', r.id === sel && !neu && 'bg-accent-soft font-semibold')}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[11.5px] text-muted">{r.zustaendigkeit || r.funktion || '–'}</span>
                    <span className="block truncate">{`${r.nachname} ${r.vorname}`.trim()}</span>
                  </span>
                  <span className="self-end text-[12px] whitespace-nowrap text-muted tabular-nums">{r.telefon}</span>
                </button>
              </li>
            ))}
            {liste.data?.length === 0 && <li className="px-2 py-3 text-center text-[13px] text-muted">Keine Kontakte</li>}
          </ul>
        </nav>

        <form
          ref={form}
          onSubmit={(ev) => {
            ev.preventDefault();
            speichern();
          }}
        >
          <fieldset disabled={!darf} className="contents">
            {!k ? (
              <p className="rounded-ui border border-line bg-surface px-4 py-6 text-center text-muted">
                {detail.isError ? detail.error.message : sel ? 'Laden …' : 'Bitte links einen Kontakt wählen oder mit «Neu» erfassen.'}
              </p>
            ) : (
              <>
                <Block titel="Person">
                  <Raster spalten={4}>
                    <Text label="Personen-Nr." value={k.nr ? String(k.nr) : 'wird vergeben'} onChange={() => {}} disabled />
                    <Auswahl label="Anrede" value={k.anrede} onChange={(v) => set('anrede', v as Entwurf['anrede'])} optionen={ANREDEN} />
                    <Text label="Titel" value={k.titel} onChange={(v) => set('titel', v)} maxLength={40} />
                    <Text label="Zuständigkeit" value={k.zustaendigkeit} onChange={(v) => set('zustaendigkeit', v)} maxLength={80} />
                    <Text label="Name" value={k.nachname} onChange={(v) => set('nachname', v)} maxLength={100} fehler={zeig('nachname')} />
                    <Text label="Vorname" value={k.vorname} onChange={(v) => set('vorname', v)} maxLength={100} />
                    <Datum label="Geburtstag" value={k.geburtstag} onChange={(v) => set('geburtstag', v)} />
                    <div />
                    <Text label="Funktion" value={k.funktion} onChange={(v) => set('funktion', v)} maxLength={100} />
                    <Text label="Abteilung" value={k.abteilung} onChange={(v) => set('abteilung', v)} maxLength={100} />
                  </Raster>
                  <fieldset className="mt-3">
                    <legend className="mb-1 text-[12px] font-semibold text-muted">Adressat für</legend>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      {ADRESSAT_FUER.map((a) => (
                        <JaNein key={a} label={a} value={k.adressatFuer.includes(a)} onChange={(v) => set('adressatFuer', v ? [...k.adressatFuer, a] : k.adressatFuer.filter((x) => x !== a))} />
                      ))}
                    </div>
                  </fieldset>
                </Block>
                <Block titel="Erreichbarkeit">
                  <Raster spalten={3}>
                    <Text label="Telefon" type="tel" value={k.telefon} onChange={(v) => set('telefon', v)} maxLength={40} />
                    <Text label="Fax" type="tel" value={k.fax} onChange={(v) => set('fax', v)} maxLength={40} />
                    <Text label="Handy" type="tel" value={k.handy} onChange={(v) => set('handy', v)} maxLength={40} />
                    <Text label="E-Mail" type="email" value={k.email} onChange={(v) => set('email', v)} fehler={zeig('email')} />
                    <Text label="LinkedIn-URL" type="url" value={k.linkedin} onChange={(v) => set('linkedin', v)} maxLength={300} fehler={zeig('linkedin')} placeholder="https://www.linkedin.com/in/…" />
                  </Raster>
                  <div className="mt-2.5 flex flex-wrap gap-x-4">
                    <JaNein label="Mailing erwünscht" value={k.mailing} onChange={(v) => set('mailing', v)} />
                    <JaNein label="Bulletin erwünscht" value={k.bulletin} onChange={(v) => set('bulletin', v)} />
                    <JaNein label="Newsletter erwünscht" value={k.newsletter} onChange={(v) => set('newsletter', v)} />
                  </div>
                </Block>
                <Block titel="Weiteres">
                  <Raster spalten={2}>
                    <Mehrzeilig label="Gesuchte Berufe" value={k.gesuchteBerufe} onChange={(v) => set('gesuchteBerufe', v)} zeilen={3} maxLength={500} />
                    <Mehrzeilig label="Bemerkungen" value={k.bemerkungen} onChange={(v) => set('bemerkungen', v)} zeilen={3} maxLength={2000} />
                  </Raster>
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                    <ErfassungMutation d={k} />
                  </div>
                </Block>
              </>
            )}
          </fieldset>
        </form>
      </div>
    </WorkArea>
  );
}
