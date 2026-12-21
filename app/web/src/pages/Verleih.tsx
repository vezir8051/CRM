/* Verleih (Abschnitt 8): Einsatz neu/bearbeiten mit Lohn-Kalkulation, Verleih History mit Rapporten, Vorschuss, Startseite «Verleih» */
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileSignature, Pencil, Printer, ScanLine, Trash2, Upload } from 'lucide-react';
import {
  alter, EINSATZ_DAUER, EINSATZ_DOKUMENTE, EinsatzFelder, KALK_SAETZE, kalkulieren, KANTONE, nurFelder, SIGNATUR_STATUS, VORSCHUSS_ARTEN,
  type AktuelleSaetze, type Einsatz, type EinsatzDokument, type EinsatzZeile, type KalkSatz, type Kalkulation, type Kandidat, type Kunde, type Rapport,
  type Spesenzeile, type Vorschuss,
} from '@crm/shared';
import { api } from '@/lib/api';
import { kandName, kundeName, useDatensatz, useKontakte } from '@/lib/daten';
import { fmtDatum, fmtDatumZeit, heute } from '@/lib/format';
import { useVerlassenWarnen } from '@/lib/entwurf';
import { useTeilDaten } from '@/lib/teil';
import { can, useMe, useSetPrefs } from '@/lib/session';
import { chf, dokumentOeffnen, useBezugFilter, useDokumente, useFilialen, zahl, zusatzHochladen } from '@/lib/schritt5';
import { Button, cn, Dialog, IconButton } from '@/components/ui';
import { Hinweis, WorkArea, type Meldung } from '@/components/WorkArea';
import { Auswahl, Block, Datum, JaNein, Mehrzeilig, Raster, Text, Wert, Zahl, fokusNeueZeile } from '@/components/form';
import { Berater, ErfassungMutation, PlzOrt } from '@/components/felder';
import { DataTable, type Spalte } from '@/components/DataTable';
import { NameLink } from '@/components/NameLink';
import { Radios } from './StartSchritt4';
import { useBerufe } from './kunde/Vakanzen';

/** Zur Verleih History: der Kandidat des Einsatzes wird aktiv, damit der Einsatz dort in der Liste steht */
function useZurHistory() {
  const setPrefs = useSetPrefs();
  const navigate = useNavigate();
  return (e: { id: string; kandidatId: string }) => {
    setPrefs.mutate({ aktiverKandidatId: e.kandidatId });
    navigate(`/verleih/history?einsatz=${e.id}`);
  };
}
const zahlZelle = (x: number | null | undefined) => <span className="whitespace-nowrap tabular-nums">{chf(x)}</span>;

/* ---------- Lohn-Kalkulation ---------- */

const ladeSaetze = (gav: string, tag: string, alterJahre: number | null) =>
  api<AktuelleSaetze>(`/regelwerte/aktuell?${new URLSearchParams({ gav, ...(tag ? { tag } : {}), ...(alterJahre !== null && alterJahre >= 0 ? { alter: String(alterJahre) } : {}) })}`);

/** Eingaben pro Zeile: welche Sätze die Zeile bilden */
const ZEILEN_SAETZE: Record<string, [KalkSatz, string][]> = {
  ferien: [['ferien', 'Ferien']],
  feiertag: [['feiertag', 'Feiertag']],
  dreizehnter: [['dreizehnter', '13. Monat']],
  suva: [['suva', 'SUVA']],
  ktg: [['ktg', 'KTG']],
  bvg: [['bvg', 'BVG']],
  ahv: [['ahv', 'AHV/IV/EO'], ['alv', 'ALV'], ['fak', 'FAK']],
  gemeinkosten: [['gemeinkosten', 'Gemeinkosten']],
};

function SatzFeld({ s, label, k, setK, disabled }: { s: KalkSatz; label: string; k: Kalkulation; setK: (k: Kalkulation) => void; disabled?: boolean }) {
  const v = k.saetze[s];
  return (
    <label className="flex items-center gap-1" title={k.quellen[s] ? `Quelle: ${k.quellen[s]}` : 'Kein Satz im Regelwerk'}>
      <span className="sr-only">{label} in Prozent</span>
      <input
        type="number"
        step="any"
        min={0}
        max={100}
        aria-label={`${label} in Prozent`}
        className={cn('input h-7 w-20 text-right tabular-nums', (v === null || v === undefined) && 'border-warn-fg')}
        value={v ?? ''}
        disabled={disabled}
        onChange={(e) => {
          const n = zahl(e.target.value);
          setK({ ...k, saetze: { ...k.saetze, [s]: n }, quellen: { ...k.quellen, [s]: 'manuell' } });
        }}
      />
      {['ahv', 'alv', 'fak'].includes(s) && <span className="text-[11px] text-muted">{label}</span>}
    </label>
  );
}

export function KalkulationTabelle({ k, setK, disabled }: { k: Kalkulation; setK: (k: Kalkulation) => void; disabled?: boolean }) {
  const e = kalkulieren(k);
  return (
    <div>
      <div className="overflow-x-auto rounded-ui border border-line">
        <table className="w-full min-w-[640px] text-[13px]">
          <caption className="sr-only">Lohn-Kalkulation pro Stunde</caption>
          <thead className="bg-surface-2 text-left text-[12px] text-muted">
            <tr>
              <th scope="col" className="px-2 py-1.5">Position</th>
              <th scope="col" className="px-2 py-1.5">Satz %</th>
              <th scope="col" className="px-2 py-1.5 text-right">MA (CHF/Std.)</th>
              <th scope="col" className="px-2 py-1.5 text-right">KU (CHF/Std.)</th>
              <th scope="col" className="px-2 py-1.5 text-right">Fkt</th>
            </tr>
          </thead>
          <tbody>
            {e.zeilen.map((z) => (
              <tr key={z.key} className={cn('border-t border-line', z.summe && 'bg-surface-2 font-semibold')}>
                <th scope="row" className="px-2 py-1 text-left font-[inherit] whitespace-nowrap">
                  {z.label}
                  {z.fehlt && <span className="ml-2 rounded-full bg-warn-bg px-1.5 text-[11px] font-normal text-warn-fg">Satz fehlt</span>}
                </th>
                <td className="px-2 py-1">
                  {ZEILEN_SAETZE[z.key] ? (
                    <div className="flex flex-wrap gap-1.5">
                      {ZEILEN_SAETZE[z.key]!.map(([s, l]) => (
                        <SatzFeld key={s} s={s} label={l} k={k} setK={setK} disabled={disabled} />
                      ))}
                    </div>
                  ) : z.key === 'marge' && z.satz !== null ? (
                    <span className="tabular-nums">{z.satz.toFixed(2)} %</span>
                  ) : null}
                </td>
                <td className="px-2 py-1 text-right">
                  {z.key === 'basislohn' ? (
                    <input
                      type="number"
                      step="0.05"
                      min={0}
                      aria-label="Basislohn CHF pro Stunde"
                      className="input ml-auto h-7 w-24 text-right tabular-nums"
                      value={k.basislohn ?? ''}
                      disabled={disabled}
                      onChange={(ev) => setK({ ...k, basislohn: zahl(ev.target.value) })}
                    />
                  ) : (
                    zahlZelle(z.ma)
                  )}
                </td>
                <td className="px-2 py-1 text-right">
                  {z.key === 'tarif' ? (
                    <input
                      type="number"
                      step="0.05"
                      min={0}
                      aria-label="Tarif CHF pro Stunde"
                      className="input ml-auto h-7 w-24 text-right tabular-nums"
                      value={k.tarif ?? ''}
                      disabled={disabled}
                      onChange={(ev) => setK({ ...k, tarif: zahl(ev.target.value) })}
                    />
                  ) : (
                    <span className={cn('whitespace-nowrap tabular-nums', z.key === 'marge' && z.ku !== null && z.ku < 0 && 'text-danger')}>{chf(z.ku)}</span>
                  )}
                </td>
                <td className="px-2 py-1 text-right">
                  {z.key === 'tarif' ? (
                    <input
                      type="number"
                      step="0.001"
                      min={0}
                      aria-label="Faktor Tarif zu Basislohn"
                      className="input ml-auto h-7 w-20 text-right tabular-nums"
                      value={e.faktor ?? ''}
                      disabled={disabled || !k.basislohn}
                      onChange={(ev) => {
                        const f = zahl(ev.target.value);
                        setK({ ...k, tarif: f === null || !k.basislohn ? null : Math.round(k.basislohn * f * 100) / 100 });
                      }}
                    />
                  ) : (
                    <span className="tabular-nums">{z.fkt === null ? '' : z.fkt.toFixed(3)}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 text-[12px] text-muted">
        {k.kumuliert
          ? 'Rechenweg GAV: Feiertag in % vom Basislohn, Ferien in % von Basislohn + Feiertag, 13. Monat in % von Basislohn + Feiertag + Ferien.'
          : 'Ferien, Feiertag und 13. Monat in % vom Basislohn.'}{' '}
        Sozialabzüge (Arbeitgeberanteil) und Gemeinkosten in % vom Bruttolohn. Marge = Tarif − Selbstkosten.
        Fehlende Sätze zählen als 0, bis sie im Regelwerk oder hier erfasst sind.
      </p>
    </div>
  );
}

/* ---------- Spesen / weitere Lohnarten ---------- */

function SpesenTabelle({ zeilen, onChange, disabled }: { zeilen: Spesenzeile[]; onChange: (z: Spesenzeile[]) => void; disabled?: boolean }) {
  const set = (i: number, p: Partial<Spesenzeile>) => onChange(zeilen.map((z, j) => (j === i ? { ...z, ...p } : z)));
  return (
    <div className="overflow-x-auto rounded-ui border border-line">
      <table className="w-full min-w-[560px] text-[13px]">
        <caption className="sr-only">Spesen und weitere Lohnarten</caption>
        <thead className="bg-surface-2 text-left text-[12px] text-muted">
          <tr>
            {['Lohnart', 'Anzahl', 'Ansatz MA', 'Ansatz KU', 'Einheit'].map((h) => (
              <th key={h} scope="col" className="px-2 py-1.5">{h}</th>
            ))}
            <th className="w-10"><span className="sr-only">Aktion</span></th>
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z, i) => (
            <tr key={i} className="border-t border-line">
              <td className="px-1.5 py-1"><input aria-label={`Lohnart Zeile ${i + 1}`} className="input" maxLength={120} value={z.lohnart} disabled={disabled} onChange={(e) => set(i, { lohnart: e.target.value })} /></td>
              {(['anzahl', 'ansatzMa', 'ansatzKu'] as const).map((f) => (
                <td key={f} className="px-1.5 py-1">
                  <input type="number" step="any" min={0} aria-label={`${f} Zeile ${i + 1}`} className="input w-24 text-right tabular-nums" value={z[f] ?? ''} disabled={disabled} onChange={(e) => set(i, { [f]: zahl(e.target.value) })} />
                </td>
              ))}
              <td className="px-1.5 py-1"><input aria-label={`Einheit Zeile ${i + 1}`} className="input w-24" maxLength={30} value={z.einheit} disabled={disabled} onChange={(e) => set(i, { einheit: e.target.value })} /></td>
              <td className="px-1 text-center">
                <IconButton label={`Zeile ${i + 1} entfernen`} disabled={disabled} onClick={() => onChange(zeilen.filter((_, j) => j !== i))}>
                  <Trash2 size={15} />
                </IconButton>
              </td>
            </tr>
          ))}
          {!zeilen.length && (
            <tr className="border-t border-line"><td colSpan={6} className="px-2 py-3 text-center text-muted">Keine Einträge</td></tr>
          )}
        </tbody>
      </table>
      <div className="border-t border-line p-1.5">
        <Button className="h-7" disabled={disabled || zeilen.length >= 30} onClick={(e) => { fokusNeueZeile(e.currentTarget); onChange([...zeilen, { lohnart: '', anzahl: null, ansatzMa: null, ansatzKu: null, einheit: '' }]); }}>
          Eintrag hinzufügen
        </Button>
      </div>
    </div>
  );
}

/* ---------- Verleih - Neu / Bearbeiten ---------- */

type Entwurf = Omit<EinsatzFelder, 'kandidatId' | 'kundeId'>;
const leererEinsatz = (branchId: string, k: Kunde, beraterId: string): Entwurf => ({
  branchId, ab: heute(), abZeit: '', endeVoraussichtlich: '', kuendigungAm: '', austrittsgrund: '', einsatzAls: '', uvg: '', ktg: '', einsatzdauer: '',
  kontaktId: null, meldenBei: '', kostenstelleId: null, plz: k.plz, arbeitsort: k.ort, kanton: k.kanton, arbeitszeit: '', beschaeftigungsgrad: 100,
  gav: k.gav, lohnklasse: '', kalkulation: { basislohn: null, tarif: null, saetze: {}, quellen: {}, kumuliert: false }, spesen: [], beraterId: k.beraterId ?? beraterId, beraterAnteil: 100, signatur: 'offen',
});

export function VerleihNeu() {
  const [params] = useSearchParams();
  const id = params.get('einsatz');
  const e = useQuery({ queryKey: ['einsatz', id], queryFn: () => api<Einsatz>(`/einsatz/${id}`), enabled: !!id });
  // Meldung hier halten: das Formular wird nach dem Speichern neu aufgebaut
  const [meldung, setMeldung] = useState<{ fuer: string | null; m: Meldung } | null>(null);
  const melden = (m: Meldung, fuer = id) => setMeldung({ fuer, m });
  const zeigen = meldung?.fuer === id ? meldung.m : null;
  if (id) {
    if (e.isError) return <WorkArea teile={['Verleih']} ansicht="Einsatz" knoepfe={false}><p role="alert" className="text-danger">{e.error.message}</p></WorkArea>;
    if (!e.data) return <div className="p-4 text-muted">Laden …</div>;
    return <EinsatzForm key={e.data.id + e.data.mutiertAm} einsatz={e.data} meldung={zeigen} setMeldung={melden} />;
  }
  return <EinsatzForm key="neu" einsatz={null} meldung={zeigen} setMeldung={melden} />;
}

function EinsatzForm({ einsatz, meldung, setMeldung }: { einsatz: Einsatz | null; meldung: Meldung | null; setMeldung: (m: Meldung, fuer?: string | null) => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const darf = can(me, 'kandidat.schreiben') && can(me, 'kunde.schreiben');
  const kandidat = useDatensatz('kandidat', einsatz ? einsatz.kandidatId : me?.prefs.aktiverKandidatId);
  const kunde = useDatensatz('kunde', einsatz ? einsatz.kundeId : me?.prefs.aktiverKundeId);
  const kontakte = useKontakte(kunde.data?.id);
  const kst = useQuery({ queryKey: ['kostenstellen', kunde.data?.id], queryFn: () => api<{ id: string; bezeichnung: string }[]>(`/kunde/${kunde.data!.id}/kostenstellen`), enabled: !!kunde.data });
  const filialen = useFilialen();
  const berufe = useBerufe();
  const gavs = useQuery({ queryKey: ['gavs'], queryFn: () => api<string[]>('/gavs') });
  // Kunde › Konditionen «Verleih sperren»: kein neuer Einsatz
  const gesperrt = useTeilDaten('kunde', kunde.data?.id, 'konditionen', !einsatz)?.verleihGesperrt === true && !einsatz;
  // «Neu» aus einem Einsatz: dessen Angaben als Vorlage (Folgeeinsatz), ohne Kündigung und Signatur
  const ort = useLocation();
  const vorlage = einsatz ? null : ((ort.state as { vorlage?: Einsatz } | null)?.vorlage ?? null);
  const [f, setF] = useState<Entwurf | null>(
    einsatz ? { ...einsatz } : vorlage ? ({ ...nurFelder(EinsatzFelder, vorlage, ['kandidatId', 'kundeId']), kuendigungAm: '', austrittsgrund: '', signatur: 'offen' } as Entwurf) : null,
  );
  const [dirty, setDirty] = useState(false);
  useVerlassenWarnen(dirty);
  const [dokumente, setDokumente] = useState<EinsatzDokument[]>([...EINSATZ_DOKUMENTE]);
  const geladenFuer = useRef('');
  const kundeImFormular = useRef(vorlage?.kundeId ?? '');
  const setPrefs = useSetPrefs();
  const zurHistory = useZurHistory();
  const fehler = (err: Error) => setMeldung({ art: 'fehler', text: err.message });

  /** Sätze aus dem Regelwerk ins Formular; eigene Eingaben bei SUVA, KTG usw. bleiben */
  const saetzeLaden = async (gav: string, tag: string, k: Kandidat | undefined) => {
    const a = await ladeSaetze(gav, tag, k?.geburtsdatum ? alter(k.geburtsdatum, new Date(`${tag}T12:00:00`)) : null);
    setF((x) => {
      if (!x || x.gav !== gav) return x;
      const saetze = { ...a.saetze };
      const quellen = { ...a.quellen };
      for (const s of KALK_SAETZE) {
        if (!['ferien', 'feiertag', 'dreizehnter'].includes(s) && x.kalkulation.quellen[s] === 'manuell') {
          saetze[s] = x.kalkulation.saetze[s] ?? undefined;
          quellen[s] = 'manuell';
        }
      }
      return { ...x, kalkulation: { ...x.kalkulation, saetze, quellen, kumuliert: a.kumuliert } };
    });
  };

  // Neu: aus aktivem Kunden vorbelegen. Klick links auf eine andere Firma übernimmt deren Angaben.
  useEffect(() => {
    const ku = kunde.data;
    if (einsatz || !me || !ku || kundeImFormular.current === ku.id) return;
    kundeImFormular.current = ku.id;
    geladenFuer.current = '';
    const leer = leererEinsatz(me.filiale.id, ku, me.user.id);
    const { plz, arbeitsort, kanton, gav, beraterId } = leer;
    setF((x) => (x ? { ...x, plz, arbeitsort, kanton, gav, beraterId, lohnklasse: '', kontaktId: null, kostenstelleId: null, meldenBei: '' } : leer));
  }, [einsatz, me, kunde.data]);
  // Hat die Firma genau einen Kontakt, ist er die zuständige Person
  useEffect(() => {
    const einer = kontakte.data?.length === 1 ? kontakte.data[0]!.id : null;
    if (!einsatz && einer) setF((x) => (x && !x.kontaktId ? { ...x, kontaktId: einer } : x));
  }, [einsatz, kontakte.data]);
  // Sätze laden: am Anfang und wenn links Firma oder MitarbeiterIn wechselt (Ferien hängen vom Alter ab)
  useEffect(() => {
    const ka = kandidat.data;
    if (einsatz || !f || !ka || geladenFuer.current === ka.id) return;
    geladenFuer.current = ka.id;
    saetzeLaden(f.gav, f.ab, ka).catch(fehler);
  }, [einsatz, f, kandidat.data]);

  const set = <K extends keyof Entwurf>(k: K, v: Entwurf[K]) => {
    setF((x) => (x ? { ...x, [k]: v } : x));
    setDirty(true);
  };

  const speichern = useMutation({
    mutationFn: async () => {
      if (einsatz) return { einsatz: await api<Einsatz>(`/einsatz/${einsatz.id}`, { method: 'PATCH', body: { stand: einsatz.mutiertAm, felder: nurFelder(EinsatzFelder, f!, ['kandidatId', 'kundeId']) } }), dokumente: 0, hinweise: [] as string[] };
      return api<{ einsatz: Einsatz; dokumente: number; hinweise: string[] }>('/einsaetze', { method: 'POST', body: { ...f, kandidatId: kandidat.data!.id, kundeId: kunde.data!.id, dokumente } });
    },
    onSuccess: (r) => {
      setDirty(false);
      void qc.invalidateQueries({ queryKey: ['einsaetze'] });
      void qc.invalidateQueries({ queryKey: ['dokumente'] });
      void qc.invalidateQueries({ queryKey: ['kandidat'] });
      void qc.invalidateQueries({ queryKey: ['kunde'] });
      qc.setQueryData(['einsatz', r.einsatz.id], r.einsatz);
      const text = einsatz ? 'Einsatz gespeichert.' : `Einsatz ${r.einsatz.nr} erfasst, ${r.dokumente} Dokument(e) erstellt, Aktivität geschrieben.`;
      const m: Meldung = { art: r.hinweise.length ? 'fehler' : 'ok', text: [text, ...r.hinweise].join(' '), aktion: { label: 'Zur Verleih History', onClick: () => zurHistory(r.einsatz) } };
      setMeldung(m, r.einsatz.id);
      if (!einsatz) navigate(`/verleih/neu?einsatz=${r.einsatz.id}`, { replace: true });
    },
    onError: fehler,
  });

  const [mindest, setMindest] = useState<string | null>(null);
  const geb = kandidat.data?.geburtsdatum;
  const alterAb = geb && f ? alter(geb, new Date(`${f.ab}T12:00:00`)) : null;
  // Mindestlöhne (Lohnklassen) zum gewählten GAV
  const gavSaetze = useQuery({ queryKey: ['gav-saetze', f?.gav, f?.ab, alterAb], queryFn: () => ladeSaetze(f!.gav, f!.ab, alterAb), enabled: !!f?.gav && !!f.ab });
  const klassen = (f?.gav && gavSaetze.data?.mindestloehne) || [];
  const klasse = klassen.find((x) => x.stufe === f?.lohnklasse);

  /** GAV wählen: Ferien, Feiertag und 13. Monat sofort aus dem Regelwerk; eigene Eingaben bei den übrigen Sätzen bleiben */
  const gavWaehlen = async (gav: string) => {
    if (!f) return;
    set('gav', gav);
    set('lohnklasse', '');
    setMindest(null);
    await saetzeLaden(gav, f.ab, kandidat.data).catch(fehler);
  };
  const klasseWaehlen = (stufe: string) => {
    if (!f) return;
    set('lohnklasse', stufe);
    setMindest(null);
    const l = klassen.find((x) => x.stufe === stufe);
    // Basislohn folgt der Lohnklasse, solange er leer ist oder noch dem Mindestlohn der alten Klasse entspricht
    if (l && (!f.kalkulation.basislohn || f.kalkulation.basislohn === klasse?.wert)) set('kalkulation', { ...f.kalkulation, basislohn: l.wert });
  };
  const gavMindestlohn = () => {
    if (!f) return;
    if (!f.gav) return setMindest('Bitte zuerst den GAV wählen.');
    if (!klassen.length) return setMindest(`Für «${f.gav}» ist kein Mindestlohn im Regelwerk hinterlegt. Bitte unter Systemverwaltung → Regelwerk mit Quelle erfassen.`);
    if (!klasse) return setMindest('Bitte zuerst die Lohnklasse wählen.');
    set('kalkulation', { ...f.kalkulation, basislohn: klasse.wert });
    setMindest(`Basislohn auf den Mindestlohn CHF ${chf(klasse.wert)} gesetzt. Quelle: ${klasse.quelle}`);
  };

  const k = kandidat.data;
  const ku = kunde.data;
  const teile = einsatz ? ['Verleih', `Einsatz ${einsatz.nr}`, einsatz.kandidat] : ['Verleih'];
  const fehltBezug = !einsatz && (!me?.prefs.aktiverKandidatId || !me?.prefs.aktiverKundeId);

  if (fehltBezug)
    return (
      <WorkArea teile={teile} ansicht="Verleih - Neu" knoepfe={false}>
        <Hinweis>Bitte links einen Kandidaten (MitarbeiterIn) und einen Kunden (Einsatzbetrieb) wählen. Das Formular wird damit vorbelegt.</Hinweis>
      </WorkArea>
    );
  const ladefehler = kandidat.error ?? kunde.error;
  if (ladefehler) return <WorkArea teile={teile} ansicht="Verleih" knoepfe={false}><p role="alert" className="text-danger">{ladefehler.message}</p></WorkArea>;
  if (!f || !k || !ku) return <div className="p-4 text-muted">Laden …</div>;

  return (
    <WorkArea
      teile={teile}
      ansicht={einsatz ? 'Einsatz bearbeiten' : 'Verleih - Neu'}
      meldung={meldung}
      aktionen={{
        // MitarbeiterIn und Einsatzbetrieb des Einsatzes werden aktiv, die Angaben gehen ins neue Formular
        neu: einsatz ? () => void setPrefs.mutateAsync({ aktiverKandidatId: einsatz.kandidatId, aktiverKundeId: einsatz.kundeId }).then(() => navigate('/verleih/neu', { state: { vorlage: einsatz } })) : undefined,
        speichern: darf && !gesperrt ? () => speichern.mutate() : undefined,
        dirty: dirty || !einsatz,
        busy: speichern.isPending,
      }}
    >
      <form onSubmit={(ev) => { ev.preventDefault(); speichern.mutate(); }}>
        <fieldset disabled={!darf} className="contents">
          <Block titel="Vertrag">
            <Raster>
              <Auswahl label="Vertrag auf Filiale" value={f.branchId} leer={null} onChange={(v) => set('branchId', v)} optionen={(filialen.data ?? []).map((b) => [b.id, b.name] as const)} />
              <Wert label="Einsatzbetrieb">{kundeName(ku)}</Wert>
              <Wert label="MitarbeiterIn">
                {kandName(k)}
                {k.bewilligung && <span className="ml-2 text-muted">Bewilligung {k.bewilligung}{k.bewilligungBis ? ` bis ${fmtDatum(k.bewilligungBis)}` : ''}</span>}
              </Wert>
            </Raster>
            {!einsatz && <p className="mt-2 text-[12px] text-muted">Andere Firma oder MitarbeiterIn: links in der Liste anklicken, die Angaben werden übernommen.</p>}
            {gesperrt && <p role="alert" className="mt-2 text-[13px] text-danger">Dieser Kunde ist für den Verleih gesperrt (Kunde › Konditionen). Ein neuer Einsatz kann nicht gespeichert werden.</p>}
            {k.bewilligungBis && k.bewilligungBis < (f.endeVoraussichtlich || f.ab) && (
              <p role="alert" className="mt-2 text-[13px] text-danger">Die Bewilligung läuft vor dem Einsatzende ab ({fmtDatum(k.bewilligungBis)}).</p>
            )}
          </Block>

          <Block titel="Einsatz">
            <Raster spalten={4}>
              <Datum label="Einsatz ab" value={f.ab} onChange={(v) => set('ab', v)} />
              <Text label="Zeit" value={f.abZeit} onChange={(v) => set('abZeit', v)} placeholder="07:00" maxLength={5} />
              <Datum label="Voraussichtliches Ende" value={f.endeVoraussichtlich} onChange={(v) => { set('endeVoraussichtlich', v); if (v && !f.einsatzdauer) set('einsatzdauer', 'befristet'); }} />
              <Auswahl label="Einsatzdauer" value={f.einsatzdauer} onChange={(v) => set('einsatzdauer', v as Entwurf['einsatzdauer'])} optionen={EINSATZ_DAUER} />
              <Datum label="Kündigungsdatum" value={f.kuendigungAm} onChange={(v) => set('kuendigungAm', v)} />
              <Text label="Austrittsgrund" value={f.austrittsgrund} onChange={(v) => set('austrittsgrund', v)} className="sm:col-span-2" />
              <div>
                <Text label="Einsatz als" value={f.einsatzAls} onChange={(v) => set('einsatzAls', v)} maxLength={120} liste="einsatz-berufe" />
                <datalist id="einsatz-berufe">{(berufe.data ?? []).map((b) => <option key={b} value={b} />)}</datalist>
              </div>
              <Text label="UVG" value={f.uvg} onChange={(v) => set('uvg', v)} maxLength={60} hinweis="Versicherer / Code" />
              <Text label="KTG" value={f.ktg} onChange={(v) => set('ktg', v)} maxLength={60} hinweis="Versicherer / Code" />
              <Auswahl
                label="Zuständige Person"
                value={f.kontaktId ?? ''}
                onChange={(v) => set('kontaktId', v || null)}
                optionen={(kontakte.data ?? []).map((c) => [c.id, `${c.nachname} ${c.vorname}`.trim()] as const)}
              />
              <Text label="Melden bei" value={f.meldenBei} onChange={(v) => set('meldenBei', v)} />
              <Auswahl label="Kostenstelle" value={f.kostenstelleId ?? ''} onChange={(v) => set('kostenstelleId', v || null)} optionen={(kst.data ?? []).map((c) => [c.id, c.bezeichnung] as const)} />
              <PlzOrt
                ortLabel="Arbeitsort"
                plz={f.plz}
                ort={f.arbeitsort}
                land={kunde.data?.land ?? ''}
                onChange={(v) => {
                  if (v.plz !== undefined) set('plz', v.plz);
                  if (v.ort !== undefined) set('arbeitsort', v.ort);
                  if (v.kanton !== undefined) set('kanton', v.kanton as Entwurf['kanton']);
                }}
              />
              <Auswahl label="Kanton" value={f.kanton} onChange={(v) => set('kanton', v as Entwurf['kanton'])} optionen={KANTONE} />
              <Text label="Arbeitszeit" value={f.arbeitszeit} onChange={(v) => set('arbeitszeit', v)} />
              <Zahl label="Beschäftigungsgrad" einheit="%" min={1} max={100} value={f.beschaeftigungsgrad} onChange={(v) => set('beschaeftigungsgrad', v)} />
            </Raster>
          </Block>

          <Block titel="GAV-Unterstellung">
            <div className="flex flex-wrap items-end gap-3">
              <Auswahl
                label="GAV"
                className="min-w-64 flex-1"
                value={f.gav}
                leer="Kein GAV"
                onChange={(v) => void gavWaehlen(v)}
                optionen={[...(gavs.data ?? []), ...(f.gav && gavs.data && !gavs.data.includes(f.gav) ? [[f.gav, `${f.gav} (nicht im Regelwerk)`] as const] : [])]}
              />
              <Auswahl
                label="Lohnklasse"
                className="min-w-64 flex-1"
                value={f.lohnklasse}
                leer={klassen.length ? 'Bitte wählen' : f.gav ? 'Kein Mindestlohn im Regelwerk' : '–'}
                disabled={!darf || !klassen.length}
                onChange={klasseWaehlen}
                optionen={[...klassen.map((x) => [x.stufe, `${x.stufe}: CHF ${chf(x.wert)}`] as const), ...(f.lohnklasse && gavSaetze.data && !klasse ? [[f.lohnklasse, `${f.lohnklasse} (nicht mehr gültig)`] as const] : [])]}
              />
              <Button onClick={gavMindestlohn}>GAV-Mindestlohn</Button>
              <Button
                onClick={() =>
                  ladeSaetze(f.gav, f.ab, alterAb).then((a) => {
                    set('kalkulation', { ...f.kalkulation, saetze: a.saetze, quellen: a.quellen, kumuliert: a.kumuliert });
                    setMindest(`Sätze aus dem Regelwerk geladen (Stand ${fmtDatum(f.ab)}${f.gav ? `, ${f.gav}` : ''}).`);
                  }, fehler)
                }
              >
                Sätze aus Regelwerk laden
              </Button>
            </div>
            {f.gav && (
              <dl className="mt-2 grid gap-x-4 gap-y-0.5 text-[13px] sm:grid-cols-[auto_auto_1fr]">
                {([['feiertag', 'Feiertag'], ['ferien', 'Ferien'], ['dreizehnter', '13. Monat']] as const).map(([s, l]) => {
                  const v = f.kalkulation.saetze[s];
                  return (
                    <div key={s} className="contents">
                      <dt className="text-muted">{l}</dt>
                      <dd className="tabular-nums">{v === null || v === undefined ? 'fehlt' : `${v} %`}</dd>
                      <dd className="text-[12px] text-muted max-sm:mb-1">{f.kalkulation.quellen[s] ?? 'Im GAV-Text ohne Prozentsatz oder noch nicht erfasst. Bitte prüfen und unten eintragen.'}</dd>
                    </div>
                  );
                })}
              </dl>
            )}
            {klasse && f.kalkulation.basislohn !== null && f.kalkulation.basislohn < klasse.wert && (
              <p role="alert" className="mt-2 text-[13px] text-danger">Basislohn CHF {chf(f.kalkulation.basislohn)} liegt unter dem Mindestlohn CHF {chf(klasse.wert)}.</p>
            )}
            {f.gav && !alterAb && <p className="mt-2 text-[12px] text-muted">Geburtsdatum fehlt: Ferien nach Alter (jung oder ab 50) bitte prüfen.</p>}
            {mindest && <p role="status" className="mt-2 text-[13px]">{mindest}</p>}
          </Block>

          <Block titel="Lohn-Kalkulation">
            <KalkulationTabelle k={f.kalkulation} setK={(x) => set('kalkulation', x)} disabled={!darf} />
          </Block>

          <Block titel="Spesen / weitere Lohnarten">
            <SpesenTabelle zeilen={f.spesen} onChange={(z) => set('spesen', z)} disabled={!darf} />
          </Block>

          <Block titel="BeraterIn">
            <Raster spalten={4}>
              <Berater value={f.beraterId} onChange={(v) => set('beraterId', v)} />
              <Zahl label="Anteil" einheit="%" min={0} max={100} dezimal value={f.beraterAnteil} onChange={(v) => set('beraterAnteil', v)} />
              {einsatz && <Auswahl label="Signatur" value={f.signatur} leer={null} onChange={(v) => set('signatur', v as Entwurf['signatur'])} optionen={SIGNATUR_STATUS} />}
            </Raster>
          </Block>

          {!einsatz ? (
            <Block titel="Dokumente">
              <div className="flex flex-wrap gap-4">
                {EINSATZ_DOKUMENTE.map((d) => (
                  <JaNein key={d} label={d} value={dokumente.includes(d)} onChange={(v) => setDokumente((x) => (v ? [...x, d] : x.filter((y) => y !== d)))} />
                ))}
              </div>
              <p className="mt-1 text-[12px] text-muted">Speichern erstellt den Einsatz und die gewählten Dokumente (Textvorlage: PDF, Word-Vorlage: Word) aus den Vorlagen.</p>
            </Block>
          ) : (
            <div className="grid gap-2.5 px-1 sm:grid-cols-3">
              <ErfassungMutation d={einsatz} />
            </div>
          )}
        </fieldset>
      </form>
    </WorkArea>
  );
}

/* ---------- Verleih History ---------- */

export function VerleihHistory() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { data: me } = useMe();
  const darf = can(me, 'kandidat.schreiben');
  const { bezug, setBezug, filter, aktivFehlt } = useBezugFilter();
  const q = useQuery({ queryKey: ['einsaetze', filter], queryFn: () => api<EinsatzZeile[]>(`/einsaetze?${filter}`), enabled: !aktivFehlt });
  const gewaehlt = params.get('einsatz');
  const [druck, setDruck] = useState<EinsatzZeile | null>(null);
  const [meldung, setMeldung] = useState<Meldung | null>(null);
  const upload = useRef<HTMLInputElement>(null);
  const [uploadFuer, setUploadFuer] = useState<EinsatzZeile | null>(null);

  const waehlen = (id: string) => setParams((p) => { p.set('einsatz', id); return p; }, { replace: true });
  const neuLaden = () => {
    void qc.invalidateQueries({ queryKey: ['einsaetze'] });
    void qc.invalidateQueries({ queryKey: ['dokumente'] });
  };
  const loeschen = useMutation({
    mutationFn: (z: EinsatzZeile) => api(`/einsatz/${z.id}`, { method: 'DELETE' }),
    onSuccess: () => { neuLaden(); setMeldung({ art: 'ok', text: 'Einsatz gelöscht.' }); },
    onError: (e) => setMeldung({ art: 'fehler', text: e.message }),
  });
  const hochladen = useMutation({
    mutationFn: ({ z, datei }: { z: EinsatzZeile; datei: File }) => zusatzHochladen(z.id, datei),
    onSuccess: (d) => { neuLaden(); setMeldung({ art: 'ok', text: `Zusatzdokument «${d.name}» gespeichert.` }); },
    onError: (e) => setMeldung({ art: 'fehler', text: e.message }),
  });

  const keineSchnittstelle = 'Keine Schnittstelle angebunden. Den Signaturstatus bitte unter «Bearbeiten» setzen.';
  const spalten: Spalte<EinsatzZeile>[] = [
    { key: 'von', label: 'Von', wert: (r) => r.von, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(r.von)}</span> },
    { key: 'bis', label: 'Bis', wert: (r) => r.bis, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(r.bis) || 'offen'}</span> },
    {
      key: 'vertrag', label: 'Vertrag', wert: (r) => r.nr,
      anzeige: (r) => (
        <button type="button" className="text-accent underline-offset-2 hover:underline tabular-nums" onClick={() => waehlen(r.id)}>
          {r.nr} · {r.einsatzAls}
        </button>
      ),
    },
    { key: 'name', label: 'Name', wert: (r) => r.name, anzeige: (r) => <NameLink art="kandidat" b={{ id: r.kandidatId, name: r.name }} /> },
    { key: 'firma', label: 'Einsatzbetrieb', wert: (r) => r.firma, anzeige: (r) => <NameLink art="kunde" b={{ id: r.kundeId, name: r.firma }} /> },
    { key: 'signatur', label: 'Signatur', wert: (r) => r.signatur },
    { key: 'std', label: 'Std.', wert: (r) => r.stundenMa, rechts: true, anzeige: (r) => r.stundenMa.toFixed(2) },
  ];
  const aktionen = (r: EinsatzZeile) => (
    <span className="flex">
      <IconButton label="Unterschrift anfordern" title={keineSchnittstelle} disabled>
        <FileSignature size={15} />
      </IconButton>
      <IconButton label={`Zusatzdokument hochladen zu Einsatz ${r.nr}`} disabled={!darf || hochladen.isPending} onClick={() => { setUploadFuer(r); upload.current?.click(); }}>
        <Upload size={15} />
      </IconButton>
      <IconButton label={`Einsatz ${r.nr} bearbeiten`} onClick={() => navigate(`/verleih/neu?einsatz=${r.id}`)}>
        <Pencil size={15} />
      </IconButton>
      <IconButton label={`Einsatz ${r.nr} drucken`} onClick={() => setDruck(r)}>
        <Printer size={15} />
      </IconButton>
      <IconButton label={`Einsatz ${r.nr} löschen`} title={r.stundenMa ? 'Zuerst die Rapporte löschen' : undefined} disabled={!darf || loeschen.isPending || r.stundenMa > 0} onClick={() => window.confirm(`Einsatz ${r.nr} (${r.name}) löschen? Dokumente zum Einsatz werden mitgelöscht.`) && loeschen.mutate(r)}>
        <Trash2 size={15} />
      </IconButton>
      <IconButton label="Rapport Scan" title="Keine Scan-Schnittstelle angebunden. Rapport als Zusatzdokument hochladen und Stunden unten erfassen." disabled>
        <ScanLine size={15} />
      </IconButton>
    </span>
  );

  return (
    <WorkArea teile={['Verleih']} ansicht="Verleih History" knoepfe={false} meldung={meldung}>
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <Radios name="verleih-bezug" label="Einsätze von" wert={bezug} onChange={setBezug} optionen={[['kandidat', 'Aktiver Kandidat'], ['kunde', 'Aktiver Kunde'], ['alle', 'Alle']] as const} />
        <Button className="ml-auto" disabled={!darf} onClick={() => navigate('/verleih/neu')}>Neuer Einsatz</Button>
      </div>
      {aktivFehlt ? (
        <Hinweis>Bitte links einen {bezug === 'kandidat' ? 'Kandidaten' : 'Kunden'} wählen.</Hinweis>
      ) : (
        <DataTable titel="Einsätze" zeilen={q.data ?? []} spalten={spalten} aktionen={aktionen} laedt={q.isLoading} startSort={{ key: 'von', ab: true }} leer="Keine Einsätze" zeileAktiv={(r) => r.id === gewaehlt} />
      )}
      <input
        ref={upload}
        type="file"
        accept="application/pdf,image/jpeg,image/png"
        className="hidden"
        onChange={(e) => {
          const datei = e.target.files?.[0];
          if (datei && uploadFuer) hochladen.mutate({ z: uploadFuer, datei });
          e.target.value = '';
        }}
      />
      {gewaehlt && q.data?.some((r) => r.id === gewaehlt) && <EinsatzDetail key={gewaehlt} id={gewaehlt} darf={darf} />}
      <DruckDialog einsatz={druck} onClose={() => setDruck(null)} />
    </WorkArea>
  );
}

/** «Woche ab» bleibt beim Wechsel zum nächsten Einsatz stehen */
let wocheAb = '';

function EinsatzDetail({ id, darf }: { id: string; darf: boolean }) {
  const qc = useQueryClient();
  const r = useQuery({ queryKey: ['rapporte', id], queryFn: () => api<Rapport[]>(`/einsatz/${id}/rapporte`) });
  const docs = useDokumente({ einsatz: id });
  const [neu, setNeu] = useState({ datum: wocheAb || heute(), kommission: '', stundenMa: '', stundenKu: '' });
  const [fehler, setFehler] = useState<string | null>(null);
  const neuLaden = () => {
    void qc.invalidateQueries({ queryKey: ['rapporte', id] });
    void qc.invalidateQueries({ queryKey: ['einsaetze'] });
  };
  const erfassen = useMutation({
    mutationFn: () => api(`/einsatz/${id}/rapporte`, { method: 'POST', body: { datum: neu.datum, kommission: neu.kommission, stundenMa: zahl(neu.stundenMa), stundenKu: zahl(neu.stundenKu) } }),
    onSuccess: () => { setNeu({ ...neu, kommission: '', stundenMa: '', stundenKu: '' }); setFehler(null); neuLaden(); },
    onError: (e) => setFehler(e.message),
  });
  const loeschen = useMutation({ mutationFn: (rid: string) => api(`/rapport/${rid}`, { method: 'DELETE' }), onSuccess: neuLaden, onError: (e) => setFehler(e.message) });
  const spalten: Spalte<Rapport>[] = [
    { key: 'datum', label: 'Datum', wert: (x) => x.datum, anzeige: (x) => <span className="tabular-nums">{fmtDatum(x.datum)}</span> },
    { key: 'kommission', label: 'Kommission', wert: (x) => x.kommission, className: 'w-full' },
    { key: 'ma', label: 'Std. MA', wert: (x) => x.stundenMa, rechts: true, anzeige: (x) => x.stundenMa.toFixed(2) },
    { key: 'ku', label: 'Std. KU', wert: (x) => x.stundenKu, rechts: true, anzeige: (x) => x.stundenKu.toFixed(2) },
    { key: 'visum', label: 'Visum', wert: (x) => x.erfasstVisum },
  ];
  return (
    <div className="mt-3 grid gap-x-3 lg:grid-cols-[3fr_2fr]">
      <Block titel="Rapporte">
        <DataTable
          titel="Rapporte"
          zeilen={r.data ?? []}
          spalten={spalten}
          laedt={r.isLoading}
          startSort={{ key: 'datum', ab: true }}
          leer="Keine Rapporte"
          aktionen={(x) => (
            <IconButton label={`Rapport ${fmtDatum(x.datum)} löschen`} title={x.freigegeben ? 'Freigegeben an Lohn und Faktura' : undefined} disabled={!darf || x.freigegeben} onClick={() => window.confirm('Rapport löschen?') && loeschen.mutate(x.id)}>
              <Trash2 size={15} />
            </IconButton>
          )}
        />
        {darf && (
          <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); erfassen.mutate(); }}>
            <Datum label="Woche ab" value={neu.datum} onChange={(v) => { wocheAb = v; setNeu({ ...neu, datum: v }); }} />
            <Text label="Kommission" value={neu.kommission} onChange={(v) => setNeu({ ...neu, kommission: v })} className="min-w-40 flex-1" />
            <Text label="Std. MA" value={neu.stundenMa} onChange={(v) => setNeu({ ...neu, stundenMa: v })} inputMode="numeric" className="w-24" autoFocus />
            <Text label="Std. KU" value={neu.stundenKu} onChange={(v) => setNeu({ ...neu, stundenKu: v })} inputMode="numeric" className="w-24" hinweis="leer = wie MA" />
            <Button type="submit" variant="primary" disabled={erfassen.isPending || zahl(neu.stundenMa) === null || (!!neu.stundenKu.trim() && zahl(neu.stundenKu) === null)}>Rapport erfassen</Button>
          </form>
        )}
        {fehler && <p role="alert" className="mt-1 text-[13px] text-danger">{fehler}</p>}
      </Block>
      <Block titel="Dokumente zum Einsatz">
        <DokumentKurzliste zeilen={docs.data ?? []} laedt={docs.isLoading} />
      </Block>
    </div>
  );
}

export function DokumentKurzliste({ zeilen, laedt }: { zeilen: { id: string; datum: string; typ: string; name: string }[]; laedt?: boolean }) {
  if (laedt) return <p className="text-muted">Laden …</p>;
  if (!zeilen.length) return <p className="py-3 text-center text-[13px] text-muted">Keine Dokumente</p>;
  return (
    <ul className="divide-y divide-line text-[13px]">
      {zeilen.map((d) => (
        <li key={d.id} className="flex items-center gap-2 py-1.5">
          <span className="whitespace-nowrap text-muted tabular-nums">{fmtDatum(d.datum)}</span>
          <span className="text-muted">{d.typ}</span>
          <button type="button" className="min-w-0 flex-1 truncate text-left text-accent underline-offset-2 hover:underline" onClick={() => dokumentOeffnen(d.id)}>
            {d.name}
          </button>
        </li>
      ))}
    </ul>
  );
}

function DruckDialog({ einsatz, onClose }: { einsatz: EinsatzZeile | null; onClose: () => void }) {
  const qc = useQueryClient();
  const docs = useDokumente({ einsatz: einsatz?.id }, !!einsatz);
  const [wahl, setWahl] = useState<EinsatzDokument[]>([]);
  const [info, setInfo] = useState<string | null>(null);
  const erstellen = useMutation({
    mutationFn: () => api<{ dokumente: number; hinweise: string[] }>(`/einsatz/${einsatz!.id}/vertraege`, { method: 'POST', body: { dokumente: wahl } }),
    onSuccess: (r) => {
      setInfo([`${r.dokumente} Dokument(e) erstellt.`, ...r.hinweise].join(' '));
      setWahl([]);
      void qc.invalidateQueries({ queryKey: ['dokumente'] });
      void qc.invalidateQueries({ queryKey: ['einsaetze'] });
    },
    onError: (e) => setInfo(e.message),
  });
  return (
    <Dialog open={!!einsatz} onClose={() => { setInfo(null); setWahl([]); onClose(); }} title={einsatz ? `Einsatz ${einsatz.nr} drucken` : ''} wide>
      <p className="mb-2 text-[13px] text-muted">Dokument anklicken öffnet das PDF zum Drucken.</p>
      <DokumentKurzliste zeilen={docs.data ?? []} laedt={docs.isLoading} />
      <div className="mt-3 border-t border-line pt-3">
        <p className="mb-1 text-[12px] font-semibold text-muted">Neu erstellen</p>
        <div className="flex flex-wrap gap-4">
          {EINSATZ_DOKUMENTE.map((d) => (
            <JaNein key={d} label={d} value={wahl.includes(d)} onChange={(v) => setWahl((x) => (v ? [...x, d] : x.filter((y) => y !== d)))} />
          ))}
        </div>
        <Button className="mt-2" variant="primary" disabled={!wahl.length || erstellen.isPending} onClick={() => erstellen.mutate()}>Erstellen</Button>
        {info && <p role="status" className="mt-2 text-[13px]">{info}</p>}
      </div>
    </Dialog>
  );
}

/* ---------- Vorschuss (nur Backoffice) ---------- */

export function VorschussAnsicht() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const kid = me?.prefs.aktiverKandidatId;
  const kandidat = useDatensatz('kandidat', kid);
  const darf = can(me, 'lohn.schreiben');
  const q = useQuery({ queryKey: ['vorschuesse', kid], queryFn: () => api<Vorschuss[]>(`/vorschuesse?kandidat=${kid}`), enabled: !!kid && can(me, 'lohn.lesen') });
  const einsaetze = useQuery({ queryKey: ['einsaetze', `kandidat=${kid}`], queryFn: () => api<EinsatzZeile[]>(`/einsaetze?kandidat=${kid}`), enabled: !!kid });
  const leer = { datum: heute(), einsatzId: '', guthaben: '', auszahlung: '', art: VORSCHUSS_ARTEN[0] as (typeof VORSCHUSS_ARTEN)[number], spesen: '', bank: true, bemerkung: '' };
  const [f, setF] = useState(leer);
  // Der Einsatz gehört zum Kandidaten: beim Wechsel neu setzen. Ein einziger Einsatz ist vorgewählt.
  const einziger = einsaetze.data?.length === 1 ? einsaetze.data[0]!.id : '';
  useEffect(() => setF((x) => ({ ...x, einsatzId: einziger })), [kid, einziger]);
  const [meldung, setMeldung] = useState<Meldung | null>(null);
  // Kandidat › Lohnparameter «Vorschusssperre»: kein neuer Vorschuss
  const sperre = useTeilDaten('kandidat', kid, 'lohnparameter', can(me, 'lohn.lesen'))?.vorschusssperre === true;
  const erfassen = useMutation({
    mutationFn: () =>
      api<Vorschuss>('/vorschuesse', {
        method: 'POST',
        body: { kandidatId: kid, einsatzId: f.einsatzId || null, datum: f.datum, guthaben: zahl(f.guthaben), auszahlung: zahl(f.auszahlung) ?? 0, art: f.art, spesen: zahl(f.spesen), bank: f.bank, bemerkung: f.bemerkung },
      }),
    onSuccess: (v) => { setF({ ...leer, einsatzId: einziger }); setMeldung({ art: 'ok', text: `Vorschuss ${v.nr} erfasst.` }); void qc.invalidateQueries({ queryKey: ['vorschuesse'] }); },
    onError: (e) => setMeldung({ art: 'fehler', text: e.message }),
  });
  const loeschen = useMutation({ mutationFn: (id: string) => api(`/vorschuss/${id}`, { method: 'DELETE' }), onSuccess: () => void qc.invalidateQueries({ queryKey: ['vorschuesse'] }), onError: (e) => setMeldung({ art: 'fehler', text: e.message }) });

  const teile = kandidat.data ? [kandidat.data.nr, kandName(kandidat.data)] : ['Verleih'];
  if (!can(me, 'lohn.lesen'))
    return (
      <WorkArea teile={teile} ansicht="Vorschuss" knoepfe={false}>
        <Hinweis>Vorschüsse sind Lohndaten und nur für das Backoffice sichtbar.</Hinweis>
      </WorkArea>
    );
  if (!kid)
    return (
      <WorkArea teile={teile} ansicht="Vorschuss" knoepfe={false}>
        <Hinweis>Bitte links einen Kandidaten wählen.</Hinweis>
      </WorkArea>
    );
  const spalten: Spalte<Vorschuss>[] = [
    { key: 'datum', label: 'Datum', wert: (v) => v.datum, anzeige: (v) => <span className="tabular-nums">{fmtDatum(v.datum)}</span> },
    { key: 'guthaben', label: 'Guthaben', wert: (v) => v.guthaben ?? 0, rechts: true, anzeige: (v) => chf(v.guthaben) },
    { key: 'auszahlung', label: 'Auszahlung CHF', wert: (v) => v.auszahlung, rechts: true, anzeige: (v) => chf(v.auszahlung) },
    { key: 'art', label: 'Art', wert: (v) => v.art },
    { key: 'visum', label: 'Visum', wert: (v) => v.erfasstVisum },
    { key: 'erfasst', label: 'Erfassungsdatum', wert: (v) => v.erfasstAm, anzeige: (v) => <span className="whitespace-nowrap tabular-nums">{fmtDatumZeit(v.erfasstAm)}</span> },
    { key: 'spesen', label: 'Spesen', wert: (v) => v.spesen ?? 0, rechts: true, anzeige: (v) => chf(v.spesen) },
    { key: 'bank', label: 'Bank', wert: (v) => (v.bank ? 'Ja' : 'Nein') },
  ];
  return (
    <WorkArea teile={teile} ansicht="Vorschuss" knoepfe={false} meldung={meldung}>
      <DataTable
        titel="Vorschüsse"
        zeilen={q.data ?? []}
        spalten={spalten}
        laedt={q.isLoading}
        startSort={{ key: 'datum', ab: true }}
        leer="Keine Vorschüsse"
        aktionen={(v) => (
          <IconButton label={`Vorschuss ${v.nr} löschen`} disabled={!darf} onClick={() => window.confirm('Vorschuss löschen?') && loeschen.mutate(v.id)}>
            <Trash2 size={15} />
          </IconButton>
        )}
      />
      {darf && (
        <Block titel="Vorschuss erfassen" className="mt-3">
          <form onSubmit={(e) => { e.preventDefault(); erfassen.mutate(); }}>
            <Raster spalten={4}>
              <Datum label="Datum" value={f.datum} onChange={(v) => setF({ ...f, datum: v })} />
              <Auswahl label="Einsatz" value={f.einsatzId} onChange={(v) => setF({ ...f, einsatzId: v })} optionen={(einsaetze.data ?? []).map((e) => [e.id, `${e.nr} · ${e.firma}`] as const)} />
              <Text label="Guthaben (CHF)" value={f.guthaben} onChange={(v) => setF({ ...f, guthaben: v })} inputMode="numeric" hinweis="laut Lohnbuchhaltung" />
              <Text label="Auszahlung (CHF)" value={f.auszahlung} onChange={(v) => setF({ ...f, auszahlung: v })} inputMode="numeric" />
              <Auswahl label="Art" value={f.art} leer={null} onChange={(v) => setF({ ...f, art: v as typeof f.art })} optionen={VORSCHUSS_ARTEN} />
              <Text label="Spesen (CHF)" value={f.spesen} onChange={(v) => setF({ ...f, spesen: v })} inputMode="numeric" />
              <JaNein label="Auszahlung per Bank" value={f.bank} onChange={(v) => setF({ ...f, bank: v })} />
              <Mehrzeilig label="Bemerkung" value={f.bemerkung} onChange={(v) => setF({ ...f, bemerkung: v })} zeilen={2} maxLength={500} className="sm:col-span-2 lg:col-span-4" />
            </Raster>
            {zahl(f.guthaben) !== null && zahl(f.auszahlung) !== null && zahl(f.auszahlung)! > zahl(f.guthaben)! && (
              <p role="alert" className="mt-2 text-[13px] text-danger">Die Auszahlung ist höher als das Guthaben.</p>
            )}
            {sperre && <p role="alert" className="mt-2 text-[13px] text-danger">Vorschusssperre gesetzt (Kandidat › Lohnparameter). Ein neuer Vorschuss kann nicht erfasst werden.</p>}
            <Button type="submit" variant="primary" className="mt-3" disabled={erfassen.isPending || sperre || !zahl(f.auszahlung)}>Vorschuss erfassen</Button>
          </form>
        </Block>
      )}
    </WorkArea>
  );
}

/* ---------- Startseite «Verleih»: laufende Einsätze ---------- */

export function StartVerleih() {
  const q = useQuery({ queryKey: ['einsaetze', 'laufend=1'], queryFn: () => api<EinsatzZeile[]>('/einsaetze?laufend=1') });
  const zurHistory = useZurHistory();
  const spalten: Spalte<EinsatzZeile>[] = [
    {
      key: 'nr', label: 'Nummer', wert: (r) => r.nr, rechts: true,
      anzeige: (r) => <button type="button" className="text-accent underline-offset-2 hover:underline" onClick={() => zurHistory(r)}>{r.nr}</button>,
    },
    { key: 'firma', label: 'Firma', wert: (r) => r.firma, anzeige: (r) => <NameLink art="kunde" b={{ id: r.kundeId, name: r.firma }} /> },
    { key: 'name', label: 'Name', wert: (r) => r.name, anzeige: (r) => <NameLink art="kandidat" b={{ id: r.kandidatId, name: r.name }} /> },
    { key: 'gav', label: 'GAV', wert: (r) => r.gav, className: 'max-w-40 truncate' },
    { key: 'von', label: 'Von', wert: (r) => r.von, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(r.von)}</span> },
    { key: 'bis', label: 'Bis', wert: (r) => r.bis, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(r.bis)}</span> },
    { key: 'lohn', label: 'Lohn', wert: (r) => r.lohn ?? 0, rechts: true, anzeige: (r) => chf(r.lohn) },
    { key: 'tarif', label: 'Tarif', wert: (r) => r.tarif ?? 0, rechts: true, anzeige: (r) => chf(r.tarif) },
    { key: 'marge', label: 'Marge', wert: (r) => r.marge ?? 0, rechts: true, anzeige: (r) => <span className={cn(r.marge !== null && r.marge < 0 && 'text-danger')}>{chf(r.marge)}</span> },
    { key: 'fkt', label: 'Fkt', wert: (r) => r.faktor ?? 0, rechts: true, anzeige: (r) => (r.faktor === null ? '' : r.faktor.toFixed(3)) },
    { key: 'sma', label: 'Std.Ma', wert: (r) => r.stundenMa, rechts: true, anzeige: (r) => r.stundenMa.toFixed(2) },
    { key: 'sku', label: 'Std.Ku', wert: (r) => r.stundenKu, rechts: true, anzeige: (r) => r.stundenKu.toFixed(2) },
    { key: 'bw', label: 'Bw', wert: (r) => r.bewilligung },
    { key: 'vis', label: 'Vis', wert: (r) => r.visum },
    {
      key: 'ech', label: 'Ech', wert: (r) => r.bewilligungBis,
      anzeige: (r) => <span className={cn('whitespace-nowrap tabular-nums', r.bewilligungBis && r.bewilligungBis < (r.bis || '9999') && 'font-semibold text-danger')} title="Ablauf der Bewilligung">{fmtDatum(r.bewilligungBis)}</span>,
    },
  ];
  return (
    <>
      <DataTable titel="Laufende Einsätze" zeilen={q.data ?? []} spalten={spalten} laedt={q.isLoading} startSort={{ key: 'von', ab: true }} leer="Keine laufenden Einsätze" />
      {q.isError && <p role="alert" className="mt-2 text-danger">{q.error.message}</p>}
    </>
  );
}
