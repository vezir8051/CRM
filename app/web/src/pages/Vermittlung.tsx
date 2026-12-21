/* Festvermittlung (Abschnitt 9): Neu/Bearbeiten mit Honorar, History, Startseite «Vermittlung» */
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Printer, Trash2 } from 'lucide-react';
import { FEST_ARTEN, FEST_DOKUMENTE, FestFelder, honorarRechnen, nurFelder, type Festvermittlung, type FestZeile, type Honorarzeile, type Kunde } from '@crm/shared';
import { api } from '@/lib/api';
import { useDatensatz, useKontakte } from '@/lib/daten';
import { fmtDatum, heute } from '@/lib/format';
import { useVerlassenWarnen } from '@/lib/entwurf';
import { useTeilDaten } from '@/lib/teil';
import { can, useMe } from '@/lib/session';
import { chf, useBezugFilter, useDokumente, useFilialen, zahl } from '@/lib/schritt5';
import { Button, Dialog, IconButton } from '@/components/ui';
import { Hinweis, WorkArea, type Meldung } from '@/components/WorkArea';
import { Auswahl, Block, Datum, JaNein, Mehrzeilig, Raster, Text, Wert, Zahl, fokusNeueZeile } from '@/components/form';
import { Berater, ErfassungMutation } from '@/components/felder';
import { DataTable, type Spalte } from '@/components/DataTable';
import { NameLink } from '@/components/NameLink';
import { Radios } from './StartSchritt4';
import { DokumentKurzliste } from './Verleih';

type FestDokument = (typeof FEST_DOKUMENTE)[number];
type Entwurf = Omit<FestFelder, 'kandidatId' | 'kundeId'>;

const adresseVon = (k: Kunde) => [k.firma, k.zusatz, [k.strasse, k.hausnr].filter(Boolean).join(' '), [k.plz, k.ort].filter(Boolean).join(' ')].filter(Boolean).join('\n');
const fakturaVon = (k: Kunde) => k.zusatzadressen.find((z) => z.art === 'Rechnungsadresse')?.adresse || adresseVon(k);

const leer = (branchId: string, k: Kunde, beraterId: string): Entwurf => ({
  branchId, datum: heute(), art: 'Festvermittlung', firma: k.firma, adresse: adresseVon(k), fakturaadresse: fakturaVon(k), kontaktId: null, stellenantritt: '',
  stellenantrittAls: '', verrechnungPer: '', honorar: [{ bezeichnung: 'Honorar', anzahl: 12, ansatz: null, prozent: null, betrag: null }], zusatzkosten: null,
  garantie: '', beraterId: k.beraterId ?? beraterId, beraterAnteil: 100, retour: false,
});

/* ---------- Honorar ---------- */

function HonorarTabelle({ zeilen, zusatzkosten, onChange, onZusatz, disabled }: {
  zeilen: Honorarzeile[]; zusatzkosten: number | null; onChange: (z: Honorarzeile[]) => void; onZusatz: (v: number | null) => void; disabled?: boolean;
}) {
  const r = honorarRechnen(zeilen, zusatzkosten);
  const set = (i: number, p: Partial<Honorarzeile>) => onChange(zeilen.map((z, j) => (j === i ? { ...z, ...p } : z)));
  const zahlFeld = (i: number, f: 'anzahl' | 'ansatz' | 'prozent' | 'betrag', label: string) => (
    <input type="number" step="any" min={0} aria-label={`${label} Zeile ${i + 1}`} className="input w-28 text-right tabular-nums" value={zeilen[i]![f] ?? ''} disabled={disabled} onChange={(e) => set(i, { [f]: zahl(e.target.value) })} />
  );
  return (
    <div className="overflow-x-auto rounded-ui border border-line">
      <table className="w-full min-w-[720px] text-[13px]">
        <caption className="sr-only">Honorarberechnung</caption>
        <thead className="bg-surface-2 text-left text-[12px] text-muted">
          <tr>
            <th scope="col" className="px-2 py-1.5">Bezeichnung</th>
            <th scope="col" className="px-2 py-1.5">Anzahl Monatslöhne</th>
            <th scope="col" className="px-2 py-1.5">Monatsgehalt CHF</th>
            <th scope="col" className="px-2 py-1.5 text-right">Jahresgehalt</th>
            <th scope="col" className="px-2 py-1.5">Honorar %</th>
            <th scope="col" className="px-2 py-1.5">oder Betrag CHF</th>
            <th scope="col" className="px-2 py-1.5 text-right">Honorar</th>
            <th className="w-10"><span className="sr-only">Aktion</span></th>
          </tr>
        </thead>
        <tbody>
          {r.zeilen.map((z, i) => (
            <tr key={i} className="border-t border-line">
              <td className="px-1.5 py-1"><input aria-label={`Bezeichnung Zeile ${i + 1}`} className="input" maxLength={120} value={z.bezeichnung} disabled={disabled} onChange={(e) => set(i, { bezeichnung: e.target.value })} /></td>
              <td className="px-1.5 py-1">{zahlFeld(i, 'anzahl', 'Anzahl Monatslöhne')}</td>
              <td className="px-1.5 py-1">{zahlFeld(i, 'ansatz', 'Monatsgehalt')}</td>
              <td className="px-2 py-1 text-right whitespace-nowrap tabular-nums">{chf(z.jahresgehalt)}</td>
              <td className="px-1.5 py-1">{zahlFeld(i, 'prozent', 'Honorar Prozent')}</td>
              <td className="px-1.5 py-1">{zahlFeld(i, 'betrag', 'Fester Betrag')}</td>
              <td className="px-2 py-1 text-right whitespace-nowrap tabular-nums">{chf(z.betragBerechnet)}</td>
              <td className="px-1 text-center">
                <IconButton label={`Zeile ${i + 1} entfernen`} disabled={disabled} onClick={() => onChange(zeilen.filter((_, j) => j !== i))}><Trash2 size={15} /></IconButton>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-line bg-surface-2 text-[13px]">
          <tr>
            <th scope="row" colSpan={3} className="px-2 py-1 text-left font-semibold">Jahresgehalt total</th>
            <td className="px-2 py-1 text-right whitespace-nowrap tabular-nums">{chf(r.jahresgehalt)}</td>
            <th scope="row" colSpan={2} className="px-2 py-1 text-left font-semibold">Honorar total</th>
            <td className="px-2 py-1 text-right whitespace-nowrap tabular-nums">{chf(r.honorar)}</td>
            <td />
          </tr>
          <tr>
            <th scope="row" colSpan={6} className="px-2 py-1 text-left font-semibold">
              <label className="flex items-center gap-2">
                Zusatzkosten CHF
                <input type="number" step="any" min={0} className="input h-7 w-28 text-right tabular-nums" value={zusatzkosten ?? ''} disabled={disabled} onChange={(e) => onZusatz(zahl(e.target.value))} />
              </label>
            </th>
            <td className="px-2 py-1 text-right whitespace-nowrap tabular-nums">{chf(r.zusatzkosten)}</td>
            <td />
          </tr>
          <tr>
            <th scope="row" colSpan={6} className="px-2 py-1.5 text-left font-semibold">Total (exkl. MwSt.)</th>
            <td className="px-2 py-1.5 text-right font-semibold whitespace-nowrap tabular-nums">{chf(r.total)}</td>
            <td />
          </tr>
        </tfoot>
      </table>
      <div className="border-t border-line p-1.5">
        <Button className="h-7" disabled={disabled || zeilen.length >= 10} onClick={(e) => { fokusNeueZeile(e.currentTarget); onChange([...zeilen, { bezeichnung: '', anzahl: null, ansatz: null, prozent: null, betrag: null }]); }}>Zeile hinzufügen</Button>
      </div>
    </div>
  );
}

/* ---------- Festvermittlung - Neu / Bearbeiten ---------- */

export function FestNeu() {
  const [params] = useSearchParams();
  const id = params.get('fest');
  const q = useQuery({ queryKey: ['festvermittlung', id], queryFn: () => api<Festvermittlung>(`/festvermittlung/${id}`), enabled: !!id });
  // Meldung hier halten: das Formular wird nach dem Speichern neu aufgebaut
  const [meldung, setMeldung] = useState<{ fuer: string | null; m: Meldung } | null>(null);
  const melden = (m: Meldung, fuer = id) => setMeldung({ fuer, m });
  const zeigen = meldung?.fuer === id ? meldung.m : null;
  if (id) {
    if (q.isError) return <WorkArea teile={['Vermittlung']} ansicht="Festvermittlung" knoepfe={false}><p role="alert" className="text-danger">{q.error.message}</p></WorkArea>;
    if (!q.data) return <div className="p-4 text-muted">Laden …</div>;
    return <FestForm key={q.data.id + q.data.mutiertAm} fest={q.data} meldung={zeigen} setMeldung={melden} />;
  }
  return <FestForm key="neu" fest={null} meldung={zeigen} setMeldung={melden} />;
}

function FestForm({ fest, meldung, setMeldung }: { fest: Festvermittlung | null; meldung: Meldung | null; setMeldung: (m: Meldung, fuer?: string | null) => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const darf = can(me, 'kandidat.schreiben') && can(me, 'kunde.schreiben');
  const kandidat = useDatensatz('kandidat', fest ? fest.kandidatId : me?.prefs.aktiverKandidatId);
  const kunde = useDatensatz('kunde', fest ? fest.kundeId : me?.prefs.aktiverKundeId);
  const kontakte = useKontakte(kunde.data?.id);
  const filialen = useFilialen();
  // Kunde › Konditionen «Vermittlung sperren»: keine neue Festvermittlung
  const gesperrt = useTeilDaten('kunde', kunde.data?.id, 'konditionen', !fest)?.vermittlungGesperrt === true && !fest;
  const [f, setF] = useState<Entwurf | null>(fest ? { ...fest } : null);
  const [dirty, setDirty] = useState(false);
  useVerlassenWarnen(dirty);
  const [dokumente, setDokumente] = useState<FestDokument[]>([...FEST_DOKUMENTE]);

  // Neu: aus aktivem Kunden vorbelegen. Klick links auf eine andere Firma übernimmt deren Adressen.
  const kundeImFormular = useRef('');
  useEffect(() => {
    const ku = kunde.data;
    if (fest || !me || !ku || kundeImFormular.current === ku.id) return;
    kundeImFormular.current = ku.id;
    const neu = leer(me.filiale.id, ku, me.user.id);
    setF((x) => (x ? { ...x, firma: neu.firma, adresse: neu.adresse, fakturaadresse: neu.fakturaadresse, beraterId: neu.beraterId, kontaktId: null } : neu));
  }, [fest, me, kunde.data]);
  // Hat die Firma genau einen Kontakt, ist er vorgewählt
  useEffect(() => {
    const einer = kontakte.data?.length === 1 ? kontakte.data[0]!.id : null;
    if (!fest && einer) setF((x) => (x && !x.kontaktId ? { ...x, kontaktId: einer } : x));
  }, [fest, kontakte.data]);
  const set = <K extends keyof Entwurf>(k: K, v: Entwurf[K]) => {
    setF((x) => (x ? { ...x, [k]: v } : x));
    setDirty(true);
  };

  const speichern = useMutation({
    mutationFn: async () => {
      if (fest) return { festvermittlung: await api<Festvermittlung>(`/festvermittlung/${fest.id}`, { method: 'PATCH', body: { stand: fest.mutiertAm, felder: nurFelder(FestFelder, f!, ['kandidatId', 'kundeId']) } }), dokumente: 0, hinweise: [] as string[] };
      return api<{ festvermittlung: Festvermittlung; dokumente: number; hinweise: string[] }>('/festvermittlungen', { method: 'POST', body: { ...f, kandidatId: kandidat.data!.id, kundeId: kunde.data!.id, dokumente } });
    },
    onSuccess: (r) => {
      setDirty(false);
      void qc.invalidateQueries({ queryKey: ['festvermittlungen'] });
      void qc.invalidateQueries({ queryKey: ['dokumente'] });
      qc.setQueryData(['festvermittlung', r.festvermittlung.id], r.festvermittlung);
      const text = fest ? 'Festvermittlung gespeichert.' : `Festvermittlung ${r.festvermittlung.nr} erfasst, ${r.dokumente} Dokument(e) erstellt, Aktivität geschrieben.`;
      const m: Meldung = { art: r.hinweise.length ? 'fehler' : 'ok', text: [text, ...r.hinweise].join(' ') };
      setMeldung(m, r.festvermittlung.id);
      if (!fest) navigate(`/vermittlung/neu?fest=${r.festvermittlung.id}`, { replace: true });
    },
    onError: (e) => setMeldung({ art: 'fehler', text: e.message }),
  });

  const teile = fest ? ['Vermittlung', `Festvermittlung ${fest.nr}`, fest.kandidat] : ['Vermittlung'];
  if (!fest && (!me?.prefs.aktiverKandidatId || !me?.prefs.aktiverKundeId))
    return (
      <WorkArea teile={teile} ansicht="Festvermittlung - Neu" knoepfe={false}>
        <Hinweis>Bitte links einen Kandidaten und einen Kunden wählen. Das Formular wird damit vorbelegt.</Hinweis>
      </WorkArea>
    );
  const k = kandidat.data;
  const ku = kunde.data;
  const ladefehler = kandidat.error ?? kunde.error;
  if (ladefehler) return <WorkArea teile={teile} ansicht="Festvermittlung" knoepfe={false}><p role="alert" className="text-danger">{ladefehler.message}</p></WorkArea>;
  if (!f || !k || !ku) return <div className="p-4 text-muted">Laden …</div>;

  return (
    <WorkArea
      teile={teile}
      ansicht={fest ? 'Festvermittlung bearbeiten' : 'Festvermittlung - Neu'}
      meldung={meldung}
      aktionen={{ neu: fest ? () => navigate('/vermittlung/neu') : undefined, speichern: darf && !gesperrt ? () => speichern.mutate() : undefined, dirty: dirty || !fest, busy: speichern.isPending }}
    >
      <form onSubmit={(e) => { e.preventDefault(); speichern.mutate(); }}>
        <fieldset disabled={!darf} className="contents">
          <Block titel="Vermittlung">
            <Raster spalten={4}>
              <Auswahl label="Filiale" value={f.branchId} leer={null} onChange={(v) => set('branchId', v)} optionen={(filialen.data ?? []).map((b) => [b.id, b.name] as const)} />
              <Datum label="Datum" value={f.datum} onChange={(v) => set('datum', v)} />
              <Auswahl label="Art" value={f.art} leer={null} onChange={(v) => set('art', v as Entwurf['art'])} optionen={FEST_ARTEN} />
              <Wert label="Kandidat">{`${k.nachname} ${k.vorname}`}</Wert>
            </Raster>
            {!fest && <p className="mt-2 text-[12px] text-muted">Andere Firma oder anderer Kandidat: links in der Liste anklicken, die Angaben werden übernommen.</p>}
            {gesperrt && <p role="alert" className="mt-2 text-[13px] text-danger">Dieser Kunde ist für die Vermittlung gesperrt (Kunde › Konditionen). Eine neue Festvermittlung kann nicht gespeichert werden.</p>}
          </Block>
          <Block titel="Adressierung">
            <Raster spalten={3}>
              <Text label="Firma" value={f.firma} onChange={(v) => set('firma', v)} />
              <Mehrzeilig label="Adresse" value={f.adresse} onChange={(v) => set('adresse', v)} zeilen={4} maxLength={500} />
              <Mehrzeilig label="Fakturaadresse" value={f.fakturaadresse} onChange={(v) => set('fakturaadresse', v)} zeilen={4} maxLength={500} />
              <Auswahl label="Zuständige Person" value={f.kontaktId ?? ''} onChange={(v) => set('kontaktId', v || null)} optionen={(kontakte.data ?? []).map((c) => [c.id, `${c.nachname} ${c.vorname}`.trim()] as const)} />
            </Raster>
          </Block>
          <Block titel="Stelle">
            <Raster spalten={3}>
              <Datum label="Stellenantritt" value={f.stellenantritt} onChange={(v) => set('stellenantritt', v)} />
              <Text label="Stellenantritt als" value={f.stellenantrittAls} onChange={(v) => set('stellenantrittAls', v)} maxLength={120} />
              <Datum label="Verrechnung per" value={f.verrechnungPer} onChange={(v) => set('verrechnungPer', v)} />
            </Raster>
          </Block>
          <Block titel="Honorar">
            <HonorarTabelle zeilen={f.honorar} zusatzkosten={f.zusatzkosten} onChange={(z) => set('honorar', z)} onZusatz={(v) => set('zusatzkosten', v)} disabled={!darf} />
            <p className="mt-1.5 text-[12px] text-muted">Honorar = Jahresgehalt × Prozent, oder fester Betrag. Ansätze gemäss Vertrag mit dem Kunden; das System gibt keine vor.</p>
          </Block>
          <Block titel="Garantie und BeraterIn">
            <Raster spalten={4}>
              <Mehrzeilig label="Garantie" value={f.garantie} onChange={(v) => set('garantie', v)} zeilen={2} maxLength={500} className="sm:col-span-2" />
              <Berater value={f.beraterId} onChange={(v) => set('beraterId', v)} />
              <Zahl label="Anteil" einheit="%" min={0} max={100} dezimal value={f.beraterAnteil} onChange={(v) => set('beraterAnteil', v)} />
              <JaNein label="Retour (Garantiefall)" value={f.retour} onChange={(v) => set('retour', v)} />
            </Raster>
          </Block>
          {!fest ? (
            <Block titel="Dokumentauswahl">
              <div className="flex flex-wrap gap-4">
                {FEST_DOKUMENTE.map((d) => (
                  <JaNein key={d} label={d} value={dokumente.includes(d)} onChange={(v) => setDokumente((x) => (v ? [...x, d] : x.filter((y) => y !== d)))} />
                ))}
              </div>
            </Block>
          ) : (
            <div className="grid gap-2.5 px-1 sm:grid-cols-3"><ErfassungMutation d={fest} /></div>
          )}
        </fieldset>
      </form>
    </WorkArea>
  );
}

/* ---------- Vermittlung History ---------- */

export function VermittlungHistory() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const darf = can(me, 'kandidat.schreiben');
  const { bezug, setBezug, filter, aktivFehlt } = useBezugFilter();
  const q = useQuery({ queryKey: ['festvermittlungen', filter], queryFn: () => api<FestZeile[]>(`/festvermittlungen?${filter}`), enabled: !aktivFehlt });
  const [druck, setDruck] = useState<FestZeile | null>(null);
  const docs = useDokumente({ festvermittlung: druck?.id }, !!druck);
  const [meldung, setMeldung] = useState<Meldung | null>(null);
  const loeschen = useMutation({
    mutationFn: (z: FestZeile) => api(`/festvermittlung/${z.id}`, { method: 'DELETE' }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['festvermittlungen'] }); setMeldung({ art: 'ok', text: 'Festvermittlung gelöscht.' }); },
    onError: (e) => setMeldung({ art: 'fehler', text: e.message }),
  });
  const spalten: Spalte<FestZeile>[] = [
    { key: 'datum', label: 'Datum', wert: (r) => r.datum, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(r.datum)}</span> },
    { key: 'kunde', label: 'Kunde', wert: (r) => r.kunde, anzeige: (r) => <NameLink art="kunde" b={{ id: r.kundeId, name: r.kunde }} /> },
    { key: 'kandidat', label: 'Kandidat', wert: (r) => r.kandidat, anzeige: (r) => <NameLink art="kandidat" b={{ id: r.kandidatId, name: r.kandidat }} /> },
    { key: 'bezeichnung', label: 'Bezeichnung', wert: (r) => r.nr, anzeige: (r) => <span className="tabular-nums">Festvermittlung {r.nr}</span> },
    { key: 'als', label: 'Stellenantritt als', wert: (r) => r.bezeichnung },
    { key: 'total', label: 'Total', wert: (r) => r.total, rechts: true, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{chf(r.total)}</span> },
  ];
  return (
    <WorkArea teile={['Vermittlung']} ansicht="Vermittlung History" knoepfe={false} meldung={meldung}>
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <Radios name="fest-bezug" label="Vermittlungen von" wert={bezug} onChange={setBezug} optionen={[['kandidat', 'Aktiver Kandidat'], ['kunde', 'Aktiver Kunde'], ['alle', 'Alle']] as const} />
        <Button className="ml-auto" disabled={!darf} onClick={() => navigate('/vermittlung/neu')}>Neue Festvermittlung</Button>
      </div>
      {aktivFehlt ? (
        <Hinweis>Bitte links einen {bezug === 'kandidat' ? 'Kandidaten' : 'Kunden'} wählen.</Hinweis>
      ) : (
        <DataTable
          titel="Festvermittlungen"
          zeilen={q.data ?? []}
          spalten={spalten}
          laedt={q.isLoading}
          startSort={{ key: 'datum', ab: true }}
          leer="Keine Festvermittlungen"
          aktionen={(r) => (
            <span className="flex">
              <IconButton label={`Festvermittlung ${r.nr} bearbeiten`} onClick={() => navigate(`/vermittlung/neu?fest=${r.id}`)}><Pencil size={15} /></IconButton>
              <IconButton label={`Festvermittlung ${r.nr} drucken`} onClick={() => setDruck(r)}><Printer size={15} /></IconButton>
              <IconButton label={`Festvermittlung ${r.nr} löschen`} disabled={!darf} onClick={() => window.confirm(`Festvermittlung ${r.nr} löschen?`) && loeschen.mutate(r)}><Trash2 size={15} /></IconButton>
            </span>
          )}
        />
      )}
      <Dialog open={!!druck} onClose={() => setDruck(null)} title={druck ? `Festvermittlung ${druck.nr}: Dokumente` : ''}>
        <DokumentKurzliste zeilen={docs.data ?? []} laedt={docs.isLoading} />
      </Dialog>
    </WorkArea>
  );
}

/* ---------- Startseite «Vermittlung» ---------- */

export function StartVermittlung() {
  const q = useQuery({ queryKey: ['festvermittlungen', ''], queryFn: () => api<FestZeile[]>('/festvermittlungen') });
  const navigate = useNavigate();
  const spalten: Spalte<FestZeile>[] = [
    { key: 'nr', label: 'Nr.', wert: (r) => r.nr, rechts: true, anzeige: (r) => <button type="button" className="text-accent underline-offset-2 hover:underline" onClick={() => navigate(`/vermittlung/neu?fest=${r.id}`)}>{r.nr}</button> },
    { key: 'datum', label: 'Datum', wert: (r) => r.datum, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(r.datum)}</span> },
    { key: 'bezeichnung', label: 'Bezeichnung', wert: (r) => r.bezeichnung, anzeige: (r) => r.bezeichnung },
    { key: 'kunde', label: 'Kunde', wert: (r) => r.kunde, anzeige: (r) => <NameLink art="kunde" b={{ id: r.kundeId, name: r.kunde }} /> },
    { key: 'kandidat', label: 'Kandidat', wert: (r) => r.kandidat, anzeige: (r) => <NameLink art="kandidat" b={{ id: r.kandidatId, name: r.kandidat }} /> },
    { key: 'berater', label: 'Berater', wert: (r) => r.berater },
    { key: 'retour', label: 'Retour', wert: (r) => (r.retour ? 'Ja' : ''), anzeige: (r) => (r.retour ? <span className="font-semibold text-danger">Ja</span> : '') },
  ];
  return <DataTable titel="Festvermittlungen" zeilen={q.data ?? []} spalten={spalten} laedt={q.isLoading} startSort={{ key: 'datum', ab: true }} leer="Keine Festvermittlungen" />;
}
