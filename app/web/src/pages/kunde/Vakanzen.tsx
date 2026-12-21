/* Kunde › Vakanzen (Abschnitt 6): Liste, Knöpfe Neu | Kopieren | Speichern, Reiter Details … Archivierte Vakanzen */
import { useEffect, useId, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Plus, Trash2, Users } from 'lucide-react';
import {
  VAKANZ_ARTEN, VAKANZ_GESCHLECHT, VAKANZ_HERKUNFT, VAKANZ_PRIO, VAKANZ_STATUS, VakanzFelder,
  type BewerbungZeile, type HistoryZeile, type Kostenstelle, type Vakanz, type VakanzBeruf, type VakanzZeile,
} from '@crm/shared';
import { api } from '@/lib/api';
import { useEntwurf, verlassenOk } from '@/lib/entwurf';
import { istKonflikt, useKontakte } from '@/lib/daten';
import { fmtDatum, fmtDatumZeit, heute } from '@/lib/format';
import { can, useMe } from '@/lib/session';
import { berufSuchen } from '@/lib/suchtreffer';
import { cn, IconButton } from '@/components/ui';
import { WorkArea, type Meldung } from '@/components/WorkArea';
import { Auswahl, Block, Datum, JaNein, Mehrzeilig, Raster, Text, Wert, ZeilenFehler, fokusNeueZeile, useErstesFeld } from '@/components/form';
import { Berater, ErfassungMutation } from '@/components/felder';
import { DataTable, type Spalte } from '@/components/DataTable';
import { NameLink } from '@/components/NameLink';

const SCHEMA = z.object(VakanzFelder.shape);
type Entwurf = VakanzFelder & Partial<Pick<Vakanz, 'id' | 'nr' | 'exportAm' | 'erfasstAm' | 'erfasstVisum' | 'mutiertAm' | 'mutiertVisum'>>;

const REITER = ['details', 'stellenprofil', 'bewerberprofil', 'aktivitaeten', 'kandidaten', 'archiv'] as const;
type Reiter = (typeof REITER)[number];
const REITER_LABEL: Record<Reiter, string> = {
  details: 'Details', stellenprofil: 'Stellenprofil', bewerberprofil: 'Bewerberprofil', aktivitaeten: 'Aktivitäten', kandidaten: 'Kandidaten', archiv: 'Archivierte Vakanzen',
};

export const useBerufe = () => useQuery({ queryKey: ['berufe'], queryFn: () => api<string[]>('/berufe'), staleTime: 300_000 });

export function VakanzenAnsicht({ kundeId, teile, ansicht }: { kundeId: string; teile: (string | number)[]; ansicht: string }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const darf = can(me, 'kunde.schreiben');
  const [params, setParams] = useSearchParams();
  const sel = params.get('vakanz');
  const reiter: Reiter = REITER.includes(params.get('reiter') as Reiter) ? (params.get('reiter') as Reiter) : 'details';
  const [neu, setNeu] = useState(false);
  const liste = useQuery({ queryKey: ['vakanzen', kundeId], queryFn: () => api<VakanzZeile[]>(`/kunde/${kundeId}/vakanzen`) });
  const detail = useQuery({ queryKey: ['vakanz', sel], queryFn: () => api<Vakanz>(`/vakanz/${sel}`), enabled: !!sel && !neu && !!liste.data?.some((r) => r.id === sel), retry: false });
  const neuerEntwurf = useMemo<Entwurf | undefined>(
    () => (neu ? (SCHEMA.extend({ bezeichnung: z.string() }).parse({ datum: heute(), bezeichnung: '', beraterId: me?.user.id ?? null }) as Entwurf) : undefined),
    [neu, me?.user.id],
  );
  const original: Entwurf | undefined = neu ? neuerEntwurf : detail.data;
  const e = useEntwurf<Entwurf>(original);
  const [meldung, setMeldung] = useState<Meldung | null>(null);
  const form = useErstesFeld(neu && !!e.entwurf);
  const [versucht, setVersucht] = useState(false);

  const pruefung = e.entwurf ? SCHEMA.safeParse(e.entwurf) : null;
  const fehler: Record<string, string> = {};
  if (pruefung && !pruefung.success) for (const i of pruefung.error.issues) fehler[i.path.join('.')] ??= i.message;
  const sichtbar = Object.fromEntries(Object.entries(fehler).filter(([k]) => versucht || k.split('.')[0]! in e.geaendert));

  const setParam = (werte: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(werte)) if (v) p.set(k, v); else p.delete(k);
    setParams(p, { replace: true });
  };
  const waehle = (id: string | null, r?: Reiter) => {
    setNeu(false);
    setMeldung(null);
    setVersucht(false);
    setParam({ vakanz: id, reiter: r && r !== 'details' ? r : null });
  };
  const fertig = async (v: Vakanz, text: string, r?: Reiter) => {
    e.zuruecksetzen();
    qc.setQueryData(['vakanz', v.id], v);
    // Liste zuerst neu laden, damit die neue Vakanz darin steht, bevor sie gewählt wird
    await qc.refetchQueries({ queryKey: ['vakanzen', kundeId], exact: true });
    void qc.invalidateQueries({ queryKey: ['vakanzen'] });
    qc.invalidateQueries({ queryKey: ['berufe'] });
    waehle(v.id, r);
    setMeldung({ art: 'ok', text });
  };
  const fehlerMeldung = (err: Error) =>
    setMeldung(
      istKonflikt(err)
        ? { art: 'fehler', text: 'Jemand hat die Vakanz inzwischen geändert. Ihre Änderungen sind noch nicht gespeichert.', aktion: { label: 'Neu laden', onClick: () => { setMeldung(null); void detail.refetch(); } } }
        : { art: 'fehler', text: err.message },
    );

  const m = useMutation({
    mutationFn: (felder: Record<string, unknown>) =>
      neu ? api<Vakanz>(`/kunde/${kundeId}/vakanzen`, { method: 'POST', body: felder }) : api<Vakanz>(`/vakanz/${sel}`, { method: 'PATCH', body: { stand: detail.data!.mutiertAm, felder } }),
    onSuccess: (v) => (neu ? fertig(v, `Vakanz erfasst als Nr. ${v.nr}.`) : fertig(v, 'Gespeichert.', reiter)),
    onError: fehlerMeldung,
  });
  const kopie = useMutation({
    mutationFn: () => api<Vakanz>(`/vakanz/${sel}/kopieren`, { method: 'POST', body: {} }),
    onSuccess: (v) => fertig(v, `Kopie erfasst als Nr. ${v.nr} (Status Offen, Datum heute).`),
    onError: fehlerMeldung,
  });

  const speichern = () => {
    setVersucht(true);
    if (!pruefung?.success) return setMeldung({ art: 'fehler', text: `Bitte prüfen: ${Object.values(fehler)[0]}` });
    const daten = pruefung.data as Record<string, unknown>;
    m.mutate(neu ? daten : Object.fromEntries(Object.keys(e.geaendert).filter((k) => k in SCHEMA.shape).map((k) => [k, daten[k]])));
  };

  // Vakanz aus der Adresse gehört nicht zu diesem Kunden (anderer Kunde links gewählt): Auswahl aufheben
  const fremd = !!sel && !!liste.data && !liste.data.some((r) => r.id === sel);
  useEffect(() => {
    if (fremd) waehle(null);
  });

  const v = fremd ? undefined : e.entwurf;
  const offene = (liste.data ?? []).filter((z) => z.status !== 'Archiviert');
  const archiv = (liste.data ?? []).filter((z) => z.status === 'Archiviert');
  const spalten: Spalte<VakanzZeile>[] = [
    { key: 'nr', label: 'Nr.', wert: (r) => r.nr, rechts: true },
    { key: 'datum', label: 'Datum', wert: (r) => r.datum, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(r.datum)}</span> },
    {
      key: 'bezeichnung', label: 'Bezeichnung', wert: (r) => r.bezeichnung, className: 'w-full',
      anzeige: (r) => (
        <button type="button" className="text-left text-accent underline-offset-2 hover:underline" onClick={() => verlassenOk() && waehle(r.id, r.status === 'Archiviert' ? 'archiv' : 'details')}>
          {r.bezeichnung}
        </button>
      ),
    },
    { key: 'art', label: 'Art', wert: (r) => r.art },
    { key: 'status', label: 'Status', wert: (r) => r.status },
    { key: 'berater', label: 'Berater', wert: (r) => r.berater },
  ];

  return (
    <WorkArea
      teile={teile}
      ansicht={neu ? 'Vakanz erfassen' : v?.nr ? `${ansicht} ${v.nr}` : ansicht}
      meldung={meldung}
      aktionen={{
        neu: darf ? () => { setNeu(true); setMeldung(null); setVersucht(false); setParam({ reiter: null }); } : undefined,
        mitKopieren: true,
        kopieren: darf && sel && !neu && detail.data && !e.dirty ? () => kopie.mutate() : undefined,
        speichern: darf && v ? speichern : undefined,
        dirty: neu || e.dirty,
        busy: m.isPending || kopie.isPending,
      }}
    >
      {reiter !== 'archiv' && (
        <div className="mb-3">
          <DataTable titel="Vakanzen" zeilen={offene} spalten={spalten} laedt={liste.isLoading} zeileAktiv={(r) => r.id === sel && !neu} leer="Keine Vakanzen" startSort={{ key: 'datum', ab: true }} />
        </div>
      )}

      <div role="tablist" aria-label="Vakanz" className="mb-2 flex flex-wrap gap-0.5 border-b border-line">
        {REITER.map((k) => (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={reiter === k}
            onClick={() => setParam({ reiter: k === 'details' ? null : k })}
            className={cn('-mb-px rounded-t-ui border px-3 py-1.5 text-[13px] font-medium whitespace-nowrap', reiter === k ? 'border-line border-b-bg bg-bg text-fg' : 'border-transparent text-muted hover:text-fg')}
          >
            {REITER_LABEL[k]}
          </button>
        ))}
      </div>

      <div role="tabpanel" aria-label={REITER_LABEL[reiter]}>
        {reiter === 'archiv' ? (
          <>
            <DataTable titel="Archivierte Vakanzen" zeilen={archiv} spalten={spalten} laedt={liste.isLoading} zeileAktiv={(r) => r.id === sel} leer="Keine archivierten Vakanzen" startSort={{ key: 'datum', ab: true }} />
            {sel && !neu && archiv.some((r) => r.id === sel) && <p className="mt-2 text-[12px] text-muted">Zum Bearbeiten den Reiter «Details» wählen; mit Status «Offen» kommt die Vakanz zurück in die Liste.</p>}
          </>
        ) : !v ? (
          <p className="rounded-ui border border-line bg-surface px-4 py-6 text-center text-muted">
            {detail.isError ? detail.error.message : sel ? 'Laden …' : 'Bitte oben eine Vakanz wählen oder mit «Neu» erfassen.'}
          </p>
        ) : reiter === 'aktivitaeten' ? (
          neu ? <NochNicht /> : <VakanzAktivitaeten id={sel!} />
        ) : reiter === 'kandidaten' ? (
          neu ? <NochNicht /> : <VakanzKandidaten id={sel!} />
        ) : (
          <form
            ref={form}
            onSubmit={(ev) => {
              ev.preventDefault();
              speichern();
            }}
          >
            <fieldset disabled={!darf} className="contents">
              {reiter === 'details' && <Details kundeId={kundeId} v={v} set={e.set} fehler={sichtbar} />}
              {reiter === 'stellenprofil' && (
                <Block titel="Stellenprofil">
                  <Mehrzeilig label="Stellenprofil" value={v.stellenprofil} onChange={(x) => e.set('stellenprofil', x)} zeilen={16} maxLength={10000} />
                </Block>
              )}
              {reiter === 'bewerberprofil' && (
                <Block titel="Bewerberprofil">
                  <Mehrzeilig label="Bewerberprofil" value={v.bewerberprofil} onChange={(x) => e.set('bewerberprofil', x)} zeilen={16} maxLength={10000} />
                </Block>
              )}
            </fieldset>
          </form>
        )}
      </div>
    </WorkArea>
  );
}

function NochNicht() {
  return <p className="rounded-ui border border-line bg-surface px-4 py-6 text-center text-muted">Erst nach dem Speichern der Vakanz verfügbar.</p>;
}

function Details({ kundeId, v, set, fehler }: { kundeId: string; v: Entwurf; set: <K extends keyof Entwurf>(k: K, x: Entwurf[K]) => void; fehler: Record<string, string> }) {
  const ks = useQuery({ queryKey: ['kostenstellen', kundeId], queryFn: () => api<Kostenstelle[]>(`/kunde/${kundeId}/kostenstellen`) });
  const kontakte = useKontakte(kundeId);
  return (
    <>
      <Block titel="Details">
        <Raster spalten={4}>
          <Wert label="Vakanz-Nr.">{v.nr ? String(v.nr) : 'wird vergeben'}</Wert>
          <Datum label="Datum" value={v.datum} onChange={(x) => set('datum', x)} fehler={fehler.datum} />
          <Text label="Bezeichnung" value={v.bezeichnung} onChange={(x) => set('bezeichnung', x)} fehler={fehler.bezeichnung} className="sm:col-span-2" />
          <Auswahl
            label="Kostenstelle"
            value={v.kostenstelleId ?? ''}
            onChange={(x) => set('kostenstelleId', x || null)}
            optionen={(ks.data ?? []).map((k) => [k.id, k.bezeichnung] as const)}
          />
          <Datum label="Stellenantritt per" value={v.stellenantritt} onChange={(x) => set('stellenantritt', x)} fehler={fehler.stellenantritt} />
          <Auswahl label="Herkunft" value={v.herkunft} onChange={(x) => set('herkunft', x as Entwurf['herkunft'])} optionen={VAKANZ_HERKUNFT} />
          <Auswahl label="Art" value={v.art} onChange={(x) => set('art', x as Entwurf['art'])} optionen={VAKANZ_ARTEN} />
          <Auswahl label="Status" value={v.status} onChange={(x) => set('status', x as Entwurf['status'])} optionen={VAKANZ_STATUS} leer={null} />
          <Berater value={v.beraterId} onChange={(x) => set('beraterId', x)} />
          <Auswahl
            label="Zuständige Person"
            value={v.kontaktId ?? ''}
            onChange={(x) => set('kontaktId', x || null)}
            optionen={(kontakte.data ?? []).map((k) => [k.id, `${k.nachname} ${k.vorname}`.trim()] as const)}
          />
          <div>
            <Auswahl label="Geschlecht" value={v.geschlecht} onChange={(x) => set('geschlecht', x as Entwurf['geschlecht'])} optionen={VAKANZ_GESCHLECHT} leer={null} />
            {v.geschlecht !== 'Keine Vorgabe' && <p className="mt-1 text-[12px] text-warn-fg">Nur angeben, wenn sachlich begründet (Gleichstellungsgesetz).</p>}
          </div>
          <JaNein label="Internet Export" value={v.internetExport} onChange={(x) => set('internetExport', x)} />
          <Wert label="Export am">{v.exportAm ? fmtDatumZeit(v.exportAm) : ''}</Wert>
          <Text label="Bemerkung (intern)" value={v.bemerkungIntern} onChange={(x) => set('bemerkungIntern', x)} maxLength={1000} className="sm:col-span-2" />
        </Raster>
        <div className="mt-2.5">
          <Raster spalten={2}>
            <Mehrzeilig label="Stellenbeschrieb" value={v.stellenbeschrieb} onChange={(x) => set('stellenbeschrieb', x)} zeilen={5} />
            <Mehrzeilig label="Anforderungsprofil" value={v.anforderungsprofil} onChange={(x) => set('anforderungsprofil', x)} zeilen={5} />
          </Raster>
        </div>
        <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
          <ErfassungMutation d={v} />
        </div>
      </Block>
      <Block titel="Berufe">
        <BerufeTabelle zeilen={v.berufe} onChange={(z) => set('berufe', z)} />
        <ZeilenFehler fehler={fehler} name="berufe" />
      </Block>
    </>
  );
}

function BerufeTabelle({ zeilen, onChange }: { zeilen: VakanzBeruf[]; onChange: (z: VakanzBeruf[]) => void }) {
  const listId = useId();
  const berufe = useBerufe();
  const [info, setInfo] = useState<{ fehler: boolean; text: string } | null>(null);
  const setZ = <K extends keyof VakanzBeruf>(i: number, k: K, x: VakanzBeruf[K]) => onChange(zeilen.map((z, j) => (j === i ? { ...z, [k]: x } : z)));
  const haken = (i: number, k: 'temp' | 'th' | 'fest', label: string) => (
    <td className="px-1.5 py-1 text-center">
      <input type="checkbox" aria-label={`${label} Zeile ${i + 1}`} className="size-4 accent-[var(--accent)]" checked={zeilen[i]![k]} onChange={(e) => setZ(i, k, e.target.checked)} />
    </td>
  );
  const suchen = async (beruf: string) => {
    try {
      const n = await berufSuchen(beruf);
      setInfo({ fehler: false, text: `${n} Kandidaten mit Beruf «${beruf}» stehen jetzt in der linken Spalte.` });
    } catch (e) {
      setInfo({ fehler: true, text: (e as Error).message });
    }
  };
  return (
    <>
      <div className="overflow-x-auto rounded-ui border border-line">
        <table className="w-full min-w-[560px] text-[13px]">
          <caption className="sr-only">Berufe der Vakanz</caption>
          <thead className="bg-surface-2 text-left text-[12px] text-muted">
            <tr>
              <th scope="col" className="px-2 py-1.5 font-semibold">Beruf</th>
              <th scope="col" className="w-24 px-2 py-1.5 font-semibold">Prio</th>
              <th scope="col" className="w-16 px-2 py-1.5 text-center font-semibold">Temp</th>
              <th scope="col" className="w-16 px-2 py-1.5 text-center font-semibold">T+H</th>
              <th scope="col" className="w-16 px-2 py-1.5 text-center font-semibold">Fest</th>
              <th className="w-20"><span className="sr-only">Aktion</span></th>
            </tr>
          </thead>
          <tbody>
            {zeilen.map((z, i) => (
              <tr key={z.id ?? `neu-${i}`} className="border-t border-line">
                <td className="px-1.5 py-1">
                  <input aria-label={`Beruf Zeile ${i + 1}`} list={listId} className="input" value={z.beruf} maxLength={120} autoComplete="off" onChange={(e) => setZ(i, 'beruf', e.target.value)} />
                </td>
                <td className="px-1.5 py-1">
                  <select aria-label={`Prio Zeile ${i + 1}`} className="input" value={z.prio} onChange={(e) => setZ(i, 'prio', e.target.value as VakanzBeruf['prio'])}>
                    <option value="">–</option>
                    {VAKANZ_PRIO.map((p) => <option key={p}>{p}</option>)}
                  </select>
                </td>
                {haken(i, 'temp', 'Temp')}
                {haken(i, 'th', 'T+H')}
                {haken(i, 'fest', 'Fest')}
                <td className="px-1 whitespace-nowrap">
                  <IconButton label={`Suche entsprechende Mitarbeiter: ${z.beruf}`} disabled={z.beruf.trim().length < 2} onClick={() => void suchen(z.beruf.trim())}>
                    <Users size={15} />
                  </IconButton>
                  <IconButton label={`Zeile ${i + 1} entfernen`} onClick={() => onChange(zeilen.filter((_, j) => j !== i))}>
                    <Trash2 size={15} />
                  </IconButton>
                </td>
              </tr>
            ))}
            {zeilen.length === 0 && (
              <tr className="border-t border-line">
                <td colSpan={6} className="px-2 py-3 text-center text-muted">Keine Berufe</td>
              </tr>
            )}
          </tbody>
        </table>
        <div className="border-t border-line px-2 py-1.5">
          <button
            type="button"
            disabled={zeilen.length >= 20}
            onClick={(e) => { fokusNeueZeile(e.currentTarget); onChange([...zeilen, { beruf: '', prio: '', temp: false, th: false, fest: false }]); }}
            className="inline-flex items-center gap-1 rounded-ui px-1.5 py-1 text-[13px] font-medium text-accent hover:bg-surface-2 disabled:opacity-50"
          >
            <Plus size={15} aria-hidden="true" />
            Eintrag hinzufügen
          </button>
        </div>
        <datalist id={listId}>
          {(berufe.data ?? []).map((b) => <option key={b} value={b} />)}
        </datalist>
      </div>
      {info && <p role={info.fehler ? 'alert' : 'status'} className={cn('mt-1.5 text-[12px]', info.fehler ? 'text-danger' : 'text-muted')}>{info.text}</p>}
    </>
  );
}

function VakanzAktivitaeten({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['vakanz', id, 'aktivitaeten'], queryFn: () => api<HistoryZeile[]>(`/vakanz/${id}/aktivitaeten`) });
  const spalten: Spalte<HistoryZeile>[] = [
    { key: 'datum', label: 'Datum', wert: (z) => z.datum, anzeige: (z) => <span className="whitespace-nowrap tabular-nums">{fmtDatumZeit(z.datum)}</span> },
    { key: 'berater', label: 'Berater', wert: (z) => z.berater },
    { key: 'kontakt', label: 'Kontakt', wert: (z) => z.kontakt ?? '' },
    { key: 'art', label: 'Aktivität', wert: (z) => z.art },
    { key: 'kurzinfo', label: 'Kurzinfo', wert: (z) => z.kurzinfo, className: 'w-full' },
  ];
  return (
    <>
      <DataTable titel="Aktivitäten zur Vakanz" zeilen={q.data ?? []} spalten={spalten} laedt={q.isLoading} startSort={{ key: 'datum', ab: true }} leer="Keine Aktivitäten zu dieser Vakanz" />
      <p className="mt-2 text-[12px] text-muted">Aktivitäten werden über «Aktivität erfassen» beim Kunden mit der Vakanz verknüpft.</p>
    </>
  );
}

function VakanzKandidaten({ id }: { id: string }) {
  const q = useQuery({ queryKey: ['bewerbungen', { vakanz: id }], queryFn: () => api<BewerbungZeile[]>(`/bewerbungen?vakanz=${id}`) });
  const spalten: Spalte<BewerbungZeile>[] = [
    { key: 'nr', label: 'Nr.', wert: (r) => r.nr, rechts: true },
    { key: 'datum', label: 'Datum', wert: (r) => r.datum, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(r.datum)}</span> },
    { key: 'kandidat', label: 'Kandidat', wert: (r) => r.kandidat, anzeige: (r) => <NameLink art="kandidat" b={{ id: r.kandidatId, name: r.kandidat }} /> },
    { key: 'kontakt', label: 'Kontakt', wert: (r) => r.kontakt ?? '' },
    { key: 'art', label: 'Art', wert: (r) => r.art },
    { key: 'status', label: 'Status', wert: (r) => r.status },
    { key: 'berater', label: 'Berater', wert: (r) => r.berater },
  ];
  return <DataTable titel="Kandidaten der Vakanz" zeilen={q.data ?? []} spalten={spalten} laedt={q.isLoading} startSort={{ key: 'datum', ab: true }} leer="Noch keine Bewerbungen auf diese Vakanz" />;
}
