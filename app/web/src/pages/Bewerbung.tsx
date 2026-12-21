/* Bewerbung (Abschnitt 7): Assistent in 4 Schritten und Bewerbungen History/Dokumente mit Verlauf und Drucken */
import { useCallback, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, History, Printer } from 'lucide-react';
import {
  BEWERBUNG_ART, BEWERBUNG_QUELLEN, BEWERBUNG_STATUS_LISTE,
  type BewerbungZeile, type Kandidat, type Kunde, type Vakanz, type VakanzZeile, type VerlaufZeile,
} from '@crm/shared';
import { api } from '@/lib/api';
import { useDatensatz, useKontakte } from '@/lib/daten';
import { fmtDatum, fmtDatumZeit, heute } from '@/lib/format';
import { can, useMe } from '@/lib/session';
import { Button, cn, Dialog, IconButton } from '@/components/ui';
import { WorkArea, type Meldung } from '@/components/WorkArea';
import { Auswahl, Block, Datum, Mehrzeilig, Raster, Wert } from '@/components/form';
import { DataTable, type Spalte } from '@/components/DataTable';
import { NameLink } from '@/components/NameLink';

const kandName = (k: Kandidat) => `${k.nachname} ${k.vorname}`.trim();
const kundeName = (k: Kunde) => (k.ort ? `${k.firma}, ${k.ort}` : k.firma);

/* ---------- Assistent ---------- */

const SCHRITTE = ['Kandidat wählen', 'Kunde-Vakanz wählen', 'Kontakt wählen', 'Zusammenfassung'] as const;

export function BewerbungAssistent() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const darf = can(me, 'kandidat.schreiben');
  const kandidat = useDatensatz('kandidat', me?.prefs.aktiverKandidatId);
  const kunde = useDatensatz('kunde', me?.prefs.aktiverKundeId);
  const [schritt, setSchritt] = useState(0);
  const [quelleVakanz, setQuelleVakanz] = useState<'kunde' | 'alle'>('kunde');
  const [vakanzId, setVakanzId] = useState<string | null>(null);
  const [kontaktId, setKontaktId] = useState<string | null>(null);
  const [angaben, setAngaben] = useState({ datum: heute(), art: 'Bewerbung' as (typeof BEWERBUNG_ART)[number], quelle: '' as (typeof BEWERBUNG_QUELLEN)[number] | '', status: BEWERBUNG_STATUS_LISTE[0] as (typeof BEWERBUNG_STATUS_LISTE)[number], bemerkung: '' });
  const [meldung, setMeldung] = useState<Meldung | null>(null);

  const kundeId = me?.prefs.aktiverKundeId;
  const vakanzen = useQuery({
    queryKey: quelleVakanz === 'kunde' ? ['vakanzen', kundeId] : ['vakanzen', 'start', 'offen', ''],
    queryFn: () => api<VakanzZeile[]>(quelleVakanz === 'kunde' ? `/kunde/${kundeId}/vakanzen` : '/vakanzen?ansicht=offen'),
    enabled: quelleVakanz === 'alle' || !!kundeId,
  });
  const offene = (vakanzen.data ?? []).filter((v) => v.status === 'Offen');
  const vakanz = useQuery({ queryKey: ['vakanz', vakanzId], queryFn: () => api<Vakanz>(`/vakanz/${vakanzId}`), enabled: !!vakanzId });
  const kontakte = useKontakte(vakanz.data?.kundeId);

  // Zuständige Person der Vakanz als Kontakt vorschlagen
  useEffect(() => {
    if (vakanz.data) setKontaktId(vakanz.data.kontaktId);
  }, [vakanz.data]);
  // Neuer aktiver Kunde: Auswahl der Vakanz zurücksetzen
  useEffect(() => {
    if (quelleVakanz === 'kunde') setVakanzId(null);
  }, [kundeId, quelleVakanz]);

  const k = kandidat.data;
  const dsgOk = !!k?.dsgEinwilligung && !!k.dsgAm;
  const kontakt = kontakte.data?.find((x) => x.id === kontaktId);
  // Alle Schritte bis hierher müssen stimmen: links kann jederzeit ein anderer Kandidat oder Kunde gewählt werden
  const weiterMoeglich = [!!k && dsgOk, !!vakanzId && vakanz.data?.status === 'Offen', true, !!angaben.datum].slice(0, schritt + 1).every(Boolean);

  const erfassen = useMutation({
    mutationFn: () => api<BewerbungZeile>('/bewerbungen', { method: 'POST', body: { kandidatId: k!.id, vakanzId, kontaktId, ...angaben } }),
    onSuccess: (b) => {
      qc.invalidateQueries({ queryKey: ['bewerbungen'] });
      qc.invalidateQueries({ queryKey: ['start'] });
      setMeldung({ art: 'ok', text: `${b.art} Nr. ${b.nr} erfasst: ${b.kandidat} auf «${b.bezeichnung}» (${b.kunde}).` });
      setSchritt(0);
      setVakanzId(null);
      setAngaben((a) => ({ ...a, bemerkung: '' }));
    },
    onError: (e) => setMeldung({ art: 'fehler', text: e.message }),
  });

  return (
    <WorkArea teile={['Bewerbung']} ansicht="Bewerbung" knoepfe={false} meldung={meldung}>
      <ol className="mb-3 flex flex-wrap gap-1.5" aria-label="Schritte">
        {SCHRITTE.map((s, i) => (
          <li key={s} aria-current={i === schritt ? 'step' : undefined} className={cn('flex items-center gap-1.5 rounded-ui border px-2.5 py-1 text-[13px]', i === schritt ? 'border-accent bg-accent-soft font-semibold' : 'border-line bg-surface text-muted')}>
            <span className={cn('inline-flex size-5 items-center justify-center rounded-full text-[11px] tabular-nums', i < schritt ? 'bg-accent text-accent-fg' : 'border border-line')}>
              {i < schritt ? <Check size={12} aria-hidden="true" /> : i + 1}
            </span>
            {s}
          </li>
        ))}
      </ol>

      {schritt === 0 && (
        <Block titel="1 Kandidat wählen">
          {!me?.prefs.aktiverKandidatId ? (
            <p className="text-muted">Bitte links in der Liste «Kandidaten» einen Kandidaten anklicken.</p>
          ) : !k ? (
            <p className="text-muted">{kandidat.isError ? kandidat.error.message : 'Laden …'}</p>
          ) : (
            <>
              <Raster spalten={3}>
                <Wert label="Kandidat">{`${k.nr} | ${kandName(k)}`}</Wert>
                <Wert label="Ort">{[k.plz, k.ort].filter(Boolean).join(' ')}</Wert>
                <Wert label="DSG-Einwilligung">{dsgOk ? `Ja, am ${fmtDatum(k.dsgAm)} (${k.dsgVisum ?? ''})` : 'Fehlt'}</Wert>
              </Raster>
              {!dsgOk && (
                <p role="alert" className="mt-3 rounded-ui border border-danger px-3 py-2 text-danger">
                  Ohne DSG-Einwilligung darf das Profil nicht an Kunden gehen. Bitte zuerst in den Stammdaten des Kandidaten erfassen.
                </p>
              )}
              <p className="mt-3 text-[12px] text-muted">Anderen Kandidaten wählen: links in der Liste anklicken.</p>
            </>
          )}
        </Block>
      )}

      {schritt === 1 && (
        <Block titel="2 Kunde-Vakanz wählen">
          <fieldset className="mb-2 flex flex-wrap items-center gap-3 text-[13px]">
            <legend className="sr-only">Vakanzen von</legend>
            <label className="flex items-center gap-1.5">
              <input type="radio" name="vak-quelle" className="accent-[var(--accent)]" checked={quelleVakanz === 'kunde'} onChange={() => setQuelleVakanz('kunde')} />
              Offene Vakanzen des aktiven Kunden{kunde.data ? ` (${kundeName(kunde.data)})` : ''}
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" name="vak-quelle" className="accent-[var(--accent)]" checked={quelleVakanz === 'alle'} onChange={() => setQuelleVakanz('alle')} />
              Alle offenen Vakanzen
            </label>
          </fieldset>
          {quelleVakanz === 'kunde' && !kundeId ? (
            <p className="text-muted">Kein aktiver Kunde. Links unter «Kunden» einen Kunden anklicken oder «Alle offenen Vakanzen» wählen.</p>
          ) : (
            <DataTable
              titel="Offene Vakanzen"
              zeilen={offene}
              laedt={vakanzen.isLoading}
              leer="Keine offenen Vakanzen"
              zeileAktiv={(r) => r.id === vakanzId}
              startSort={{ key: 'datum', ab: true }}
              spalten={[
                {
                  key: 'wahl', label: 'Wahl', wert: (r) => (r.id === vakanzId ? 0 : 1),
                  anzeige: (r) => <input type="radio" name="vakanz" aria-label={`Vakanz ${r.nr} wählen`} className="accent-[var(--accent)]" checked={r.id === vakanzId} onChange={() => setVakanzId(r.id)} />,
                },
                { key: 'nr', label: 'Nr.', wert: (r) => r.nr, rechts: true },
                { key: 'datum', label: 'Datum', wert: (r) => r.datum, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(r.datum)}</span> },
                { key: 'firma', label: 'Firma', wert: (r) => r.firma, className: 'whitespace-nowrap' },
                { key: 'bezeichnung', label: 'Bezeichnung', wert: (r) => r.bezeichnung, className: 'w-full' },
                { key: 'art', label: 'Art', wert: (r) => r.art },
                { key: 'berater', label: 'Berater', wert: (r) => r.berater },
              ]}
            />
          )}
        </Block>
      )}

      {schritt === 2 && (
        <Block titel="3 Kontakt wählen">
          <p className="mb-2 text-[13px]">Kunde: <strong>{vakanz.data?.kunde}</strong></p>
          <fieldset className="flex flex-col gap-1.5 text-[13px]">
            <legend className="sr-only">Kontakt</legend>
            <label className="flex items-center gap-1.5">
              <input type="radio" name="kontakt" className="accent-[var(--accent)]" checked={!kontaktId} onChange={() => setKontaktId(null)} />
              Ohne Kontakt
            </label>
            {(kontakte.data ?? []).map((c) => (
              <label key={c.id} className="flex items-center gap-1.5">
                <input type="radio" name="kontakt" className="accent-[var(--accent)]" checked={kontaktId === c.id} onChange={() => setKontaktId(c.id)} />
                {`${c.nachname} ${c.vorname}`.trim()}
                <span className="text-muted">{[c.funktion, c.telefon].filter(Boolean).join(' · ')}</span>
                {c.id === vakanz.data?.kontaktId && <span className="text-[12px] text-muted">(zuständig für die Vakanz)</span>}
              </label>
            ))}
          </fieldset>
        </Block>
      )}

      {schritt === 3 && k && vakanz.data && (
        <Block titel="4 Zusammenfassung">
          <Raster spalten={3}>
            <Wert label="Kandidat">{`${k.nr} | ${kandName(k)}`}</Wert>
            <Wert label="Vakanz">{`${vakanz.data.nr} | ${vakanz.data.bezeichnung}`}</Wert>
            <Wert label="Kunde">{vakanz.data.kunde}</Wert>
            <Wert label="Kontakt">{kontakt ? `${kontakt.nachname} ${kontakt.vorname}`.trim() : 'ohne'}</Wert>
            <Wert label="DSG-Einwilligung">{`Ja, am ${fmtDatum(k.dsgAm)}`}</Wert>
            <div />
            <Datum label="Datum" value={angaben.datum} onChange={(v) => setAngaben({ ...angaben, datum: v })} />
            <Auswahl label="Art" value={angaben.art} onChange={(v) => setAngaben({ ...angaben, art: v as typeof angaben.art })} optionen={BEWERBUNG_ART} leer={null} />
            <Auswahl label="Quelle" value={angaben.quelle} onChange={(v) => setAngaben({ ...angaben, quelle: v as typeof angaben.quelle })} optionen={BEWERBUNG_QUELLEN} />
            <Auswahl label="Status" value={angaben.status} onChange={(v) => setAngaben({ ...angaben, status: v as typeof angaben.status })} optionen={BEWERBUNG_STATUS_LISTE} leer={null} />
            <Mehrzeilig label="Bemerkung" value={angaben.bemerkung} onChange={(v) => setAngaben({ ...angaben, bemerkung: v })} zeilen={2} maxLength={1000} className="sm:col-span-2" />
          </Raster>
        </Block>
      )}

      <div className="flex gap-2">
        <Button disabled={schritt === 0} onClick={() => setSchritt(schritt - 1)}>Zurück</Button>
        {schritt < 3 ? (
          <Button variant="primary" disabled={!weiterMoeglich} onClick={() => { setMeldung(null); setSchritt(schritt + 1); }}>Weiter</Button>
        ) : (
          <Button variant="primary" disabled={!darf || !weiterMoeglich || erfassen.isPending} onClick={() => erfassen.mutate()}>
            {erfassen.isPending ? 'Erfassen …' : `${angaben.art} erfassen`}
          </Button>
        )}
      </div>
    </WorkArea>
  );
}

/* ---------- Verlauf (Dialog) und Drucken ---------- */

export function VerlaufDialog({ b, onClose }: { b: BewerbungZeile | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const darf = can(me, 'kandidat.schreiben');
  const q = useQuery({ queryKey: ['bewerbung', b?.id, 'verlauf'], queryFn: () => api<VerlaufZeile[]>(`/bewerbung/${b!.id}/verlauf`), enabled: !!b });
  const [status, setStatus] = useState('');
  const [bemerkung, setBemerkung] = useState('');
  const m = useMutation({
    mutationFn: () => api('/bewerbungen/status', { method: 'POST', body: { ids: [b!.id], status, bemerkung } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bewerbungen'] });
      qc.invalidateQueries({ queryKey: ['bewerbung', b!.id] });
      setBemerkung('');
      setAktuell(status);
    },
  });
  // b kommt aus der Liste und bleibt nach «Status setzen» stehen: den gesetzten Status hier merken
  const [aktuell, setAktuell] = useState('');
  useEffect(() => { setStatus(b?.status ?? ''); setAktuell(b?.status ?? ''); }, [b]);
  return (
    <Dialog open={!!b} onClose={onClose} title={b ? `Verlauf ${b.art} Nr. ${b.nr}` : 'Verlauf'} wide>
      {b && (
        <>
          <p className="mb-3">{`${b.kandidat} – ${b.bezeichnung} (${b.kunde})`}</p>
          <table className="mb-4 w-full text-[13px]">
            <caption className="sr-only">Verlauf</caption>
            <thead className="bg-surface-2 text-left text-[12px] text-muted">
              <tr>
                <th scope="col" className="px-2 py-1">Datum</th>
                <th scope="col" className="px-2 py-1">Status</th>
                <th scope="col" className="px-2 py-1">Bemerkung</th>
                <th scope="col" className="px-2 py-1">Visum</th>
              </tr>
            </thead>
            <tbody>
              {(q.data ?? []).map((v) => (
                <tr key={v.id} className="border-t border-line">
                  <td className="px-2 py-1 whitespace-nowrap tabular-nums">{fmtDatumZeit(v.am)}</td>
                  <td className="px-2 py-1">{v.status}</td>
                  <td className="px-2 py-1">{v.bemerkung}</td>
                  <td className="px-2 py-1">{v.visum}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {darf && (
            <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
              <Auswahl label="Neuer Status" value={status} onChange={setStatus} optionen={BEWERBUNG_STATUS_LISTE} leer={null} />
              <div className="min-w-48 flex-1">
                <label htmlFor="verlauf-bem" className="mb-1 block text-[12px] font-semibold text-muted">Bemerkung</label>
                <input id="verlauf-bem" className="input" value={bemerkung} maxLength={500} onChange={(e) => setBemerkung(e.target.value)} />
              </div>
              <Button variant="primary" disabled={status === aktuell || m.isPending} onClick={() => m.mutate()}>Status setzen</Button>
            </div>
          )}
          {m.isError && <p role="alert" className="mt-2 text-danger">{m.error.message}</p>}
        </>
      )}
    </Dialog>
  );
}

/** Druckblatt einer Bewerbung (nur beim Drucken sichtbar) */
function DruckBlatt({ b, onFertig }: { b: BewerbungZeile; onFertig: () => void }) {
  const q = useQuery({ queryKey: ['bewerbung', b.id, 'verlauf'], queryFn: () => api<VerlaufZeile[]>(`/bewerbung/${b.id}/verlauf`) });
  useEffect(() => {
    if (!q.data) return;
    document.body.classList.add('druck-einzeln');
    const weg = () => document.body.classList.remove('druck-einzeln');
    const fertig = () => {
      weg();
      onFertig();
    };
    window.addEventListener('afterprint', fertig, { once: true });
    window.print();
    return () => {
      window.removeEventListener('afterprint', fertig);
      weg();
    };
  }, [q.data, onFertig]);
  return (
    <div className="druck-blatt hidden bg-white p-8 text-[12pt] text-black print:block">
      <h1 className="mb-4 text-[16pt] font-semibold">{`${b.art} Nr. ${b.nr}`}</h1>
      <dl className="mb-4 grid grid-cols-[10rem_1fr] gap-y-1">
        <dt>Datum</dt><dd>{fmtDatum(b.datum)}</dd>
        <dt>Kandidat</dt><dd>{b.kandidat}</dd>
        <dt>Vakanz</dt><dd>{b.bezeichnung}</dd>
        <dt>Kunde</dt><dd>{b.kunde}</dd>
        <dt>Kontakt</dt><dd>{b.kontakt ?? '–'}</dd>
        <dt>Quelle</dt><dd>{b.quelle || '–'}</dd>
        <dt>Status</dt><dd>{b.status}</dd>
        <dt>Berater</dt><dd>{b.berater}</dd>
        <dt>Bemerkung</dt><dd>{b.bemerkung || '–'}</dd>
      </dl>
      <h2 className="mb-1 font-semibold">Verlauf</h2>
      <ul>
        {(q.data ?? []).map((v) => <li key={v.id}>{`${fmtDatumZeit(v.am)} · ${v.status} · ${v.visum}${v.bemerkung ? ` · ${v.bemerkung}` : ''}`}</li>)}
      </ul>
    </div>
  );
}

/* ---------- Bewerbungen History/Dokumente ---------- */

export function BewerbungenHistory() {
  const { data: me } = useMe();
  const [bezug, setBezug] = useState<'kandidat' | 'kunde'>('kandidat');
  const [verlauf, setVerlauf] = useState<BewerbungZeile | null>(null);
  const [druck, setDruck] = useState<BewerbungZeile | null>(null);
  const schliesseDruck = useCallback(() => setDruck(null), []);
  const id = bezug === 'kandidat' ? me?.prefs.aktiverKandidatId : me?.prefs.aktiverKundeId;
  const q = useQuery({ queryKey: ['bewerbungen', { [bezug]: id }], queryFn: () => api<BewerbungZeile[]>(`/bewerbungen?${bezug}=${id}`), enabled: !!id });

  const spalten: Spalte<BewerbungZeile>[] = [
    { key: 'nr', label: 'Nr.', wert: (r) => r.nr, rechts: true },
    { key: 'datum', label: 'Datum', wert: (r) => r.datum, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(r.datum)}</span> },
    { key: 'bezeichnung', label: 'Bezeichnung', wert: (r) => r.bezeichnung },
    { key: 'kunde', label: 'Kunde', wert: (r) => r.kunde, anzeige: (r) => <NameLink art="kunde" b={{ id: r.kundeId, name: r.kunde }} /> },
    { key: 'kontakt', label: 'Kontakt', wert: (r) => r.kontakt ?? '' },
    { key: 'kandidat', label: 'Kandidat', wert: (r) => r.kandidat, anzeige: (r) => <NameLink art="kandidat" b={{ id: r.kandidatId, name: r.kandidat }} /> },
    { key: 'berater', label: 'Berater', wert: (r) => r.berater },
    { key: 'status', label: 'Status', wert: (r) => r.status },
  ];

  return (
    <WorkArea teile={['Bewerbung']} ansicht="Bewerbungen History/Dokumente" knoepfe={false}>
      <fieldset className="mb-2 flex items-center gap-3 text-[13px]">
        <legend className="sr-only">Bewerbungen von</legend>
        {(['kandidat', 'kunde'] as const).map((b) => (
          <label key={b} className="flex items-center gap-1.5">
            <input type="radio" name="bew-bezug" className="accent-[var(--accent)]" checked={bezug === b} onChange={() => setBezug(b)} />
            {b === 'kandidat' ? 'Aktiver Kandidat' : 'Aktiver Kunde'}
          </label>
        ))}
      </fieldset>
      {!id ? (
        <p className="rounded-ui border border-line bg-surface px-4 py-6 text-center text-muted">Bitte links einen {bezug === 'kandidat' ? 'Kandidaten' : 'Kunden'} wählen.</p>
      ) : (
        <DataTable
          titel="Bewerbungen"
          zeilen={q.data ?? []}
          spalten={spalten}
          laedt={q.isLoading}
          startSort={{ key: 'datum', ab: true }}
          leer="Keine Bewerbungen"
          aktionen={(r) => (
            <span className="flex">
              <IconButton label={`Verlauf: Nr. ${r.nr}`} onClick={() => setVerlauf(r)}>
                <History size={15} />
              </IconButton>
              <IconButton label={`Drucken: Nr. ${r.nr}`} onClick={() => setDruck(r)}>
                <Printer size={15} />
              </IconButton>
            </span>
          )}
        />
      )}
      <p className="mt-2 text-[12px] text-muted">Dokumente zur Bewerbung folgen mit Schritt 5 (Korrespondenz).</p>
      <VerlaufDialog b={verlauf} onClose={() => setVerlauf(null)} />
      {druck && <DruckBlatt key={druck.id} b={druck} onFertig={schliesseDruck} />}
    </WorkArea>
  );
}
