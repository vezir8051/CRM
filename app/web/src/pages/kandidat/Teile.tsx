/* Kandidat › Qualifikationen, Werdegang, Diverses (Abschnitt 5, Teil 2b) */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { z } from 'zod';
import { Plus, Search, Trash2 } from 'lucide-react';
import {
  BEWERBUNG_ARTEN, BEWERBUNG_STATUS, GEHALTSARTEN, SPRACHNIVEAUS,
  type Beruf, type DiversesFelder, type VakanzZeile, type Kenntnis, type QualifikationenFelder, type Sprache, type Station, type WerdegangFelder,
} from '@crm/shared';
import { Auswahl, Block, Datum, Mehrzeilig, Raster, Text, Unterzeile, ZeilenFehler, ZeilenTabelle, Zahl, fokusNeueZeile } from '@/components/form';
import { Dialog, IconButton } from '@/components/ui';
import { useAktivieren } from '@/components/NameLink';
import { api } from '@/lib/api';
import { fmtDatum } from '@/lib/format';
import { Leer } from '@/components/WorkArea';

type Props<T> = { d: T; set: <K extends keyof T & string>(k: K, v: T[K]) => void; fehler: Record<string, string> };

/* ---------- Qualifikationen ---------- */

type Q = z.infer<typeof QualifikationenFelder>;

export function QualifikationenForm({ d, set, fehler }: Props<Q>) {
  return (
    <>
      <Block titel="Berufe">
        <BerufeTabelle zeilen={d.berufe} onChange={(z) => set('berufe', z)} />
        <ZeilenFehler fehler={fehler} name="berufe" />
      </Block>
      <Block titel="Kenntnisse">
        <ZeilenTabelle<Omit<Kenntnis, never>>
          titel="Kenntnisse"
          zeilen={d.kenntnisse}
          onChange={(z) => set('kenntnisse', z)}
          max={50}
          spalten={[
            { key: 'bezeichnung', label: 'Bezeichnung' },
            { key: 'von', label: 'Von', typ: 'datum', breite: 'w-36' },
            { key: 'bis', label: 'Bis', typ: 'datum', breite: 'w-36' },
            { key: 'jahre', label: 'Anzahl Jahre', breite: 'w-28' },
            { key: 'bemerkung', label: 'Bemerkungen' },
          ]}
          neu={() => ({ bezeichnung: '', von: '', bis: '', jahre: '', bemerkung: '' })}
        />
        <ZeilenFehler fehler={fehler} name="kenntnisse" />
      </Block>
      <Block titel="Sprachen">
        <ZeilenTabelle<Sprache>
          titel="Sprachen"
          zeilen={d.sprachen}
          onChange={(z) => set('sprachen', z)}
          spalten={[
            { key: 'sprache', label: 'Sprache' },
            { key: 'muendlich', label: 'Qualifikation mündlich', optionen: SPRACHNIVEAUS, breite: 'w-48' },
            { key: 'schriftlich', label: 'Qualifikation schriftlich', optionen: SPRACHNIVEAUS, breite: 'w-48' },
          ]}
          neu={() => ({ sprache: '', muendlich: '', schriftlich: '' })}
        />
        <p className="mt-1 text-[12px] text-muted">Niveaus nach dem Gemeinsamen Europäischen Referenzrahmen (A1 bis C2).</p>
      </Block>
      <Block titel="Statistik">
        <Raster spalten={3}>
          <Text label="Arbeitsvertrag Typ" value={d.vertragTyp} onChange={(v) => set('vertragTyp', v)} maxLength={80} />
          <Zahl label="Anzahl Monatslöhne" value={d.monatsloehne} onChange={(v) => set('monatsloehne', v)} max={14} />
          <Text label="Ausbildung" value={d.ausbildung} onChange={(v) => set('ausbildung', v)} maxLength={120} />
          <Text label="Berufliche Stellung" value={d.stellung} onChange={(v) => set('stellung', v)} maxLength={120} />
          <Text label="Beschäftigungsrhythmus" value={d.rhythmus} onChange={(v) => set('rhythmus', v)} maxLength={80} />
        </Raster>
      </Block>
    </>
  );
}

function BerufeTabelle({ zeilen, onChange }: { zeilen: Beruf[]; onChange: (z: Beruf[]) => void }) {
  const [suche, setSuche] = useState<string | null>(null);
  const setZ = <K extends keyof Beruf>(i: number, k: K, v: Beruf[K]) => onChange(zeilen.map((z, j) => (j === i ? { ...z, [k]: v } : z)));
  const haken = (i: number, k: 'erlernt' | 'faehigkeitsausweis' | 'erwuenscht', label: string) => (
    <td className="px-1.5 py-1 text-center">
      <input type="checkbox" aria-label={`${label} Zeile ${i + 1}`} className="size-4 accent-[var(--accent)]" checked={zeilen[i]![k]} onChange={(e) => setZ(i, k, e.target.checked)} />
    </td>
  );
  return (
    <div className="overflow-x-auto rounded-ui border border-line">
      <table className="w-full min-w-[640px] text-[13px]">
        <caption className="sr-only">Berufe</caption>
        <thead className="bg-surface-2 text-left text-[12px] text-muted">
          <tr>
            <th scope="col" className="px-2 py-1.5 font-semibold">Beruf</th>
            <th scope="col" className="w-20 px-2 py-1.5 text-center font-semibold">Erlernt</th>
            <th scope="col" className="w-32 px-2 py-1.5 text-center font-semibold">Fähigkeitsausweis</th>
            <th scope="col" className="w-36 px-2 py-1.5 text-center font-semibold">Erwünschte Tätigkeit</th>
            <th scope="col" className="px-2 py-1.5 font-semibold">Bemerkungen/Info</th>
            <th className="w-20"><span className="sr-only">Aktion</span></th>
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z, i) => (
            <tr key={z.id ?? `neu-${i}`} className="border-t border-line">
              <td className="px-1.5 py-1">
                <input aria-label={`Beruf Zeile ${i + 1}`} className="input" value={z.beruf} maxLength={120} onChange={(e) => setZ(i, 'beruf', e.target.value)} />
              </td>
              {haken(i, 'erlernt', 'Erlernt')}
              {haken(i, 'faehigkeitsausweis', 'Fähigkeitsausweis')}
              {haken(i, 'erwuenscht', 'Erwünschte Tätigkeit')}
              <td className="px-1.5 py-1">
                <input aria-label={`Bemerkungen Zeile ${i + 1}`} className="input" value={z.bemerkung} maxLength={300} onChange={(e) => setZ(i, 'bemerkung', e.target.value)} />
              </td>
              <td className="px-1 whitespace-nowrap">
                <IconButton label={`Suche entsprechende Vakanzen: ${z.beruf}`} disabled={!z.beruf.trim()} onClick={() => setSuche(z.beruf.trim())}>
                  <Search size={15} />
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
          disabled={zeilen.length >= 30}
          onClick={(e) => { fokusNeueZeile(e.currentTarget); onChange([...zeilen, { beruf: '', erlernt: false, faehigkeitsausweis: false, erwuenscht: false, bemerkung: '' }]); }}
          className="inline-flex items-center gap-1 rounded-ui px-1.5 py-1 text-[13px] font-medium text-accent hover:bg-surface-2 disabled:opacity-50"
        >
          <Plus size={15} aria-hidden="true" />
          Eintrag hinzufügen
        </button>
      </div>
      <VakanzenZumBeruf beruf={suche} onClose={() => setSuche(null)} />
    </div>
  );
}

/** «Suche entsprechende Vakanzen»: offene Vakanzen mit diesem Beruf; Klick öffnet die Vakanz beim Kunden */
function VakanzenZumBeruf({ beruf, onClose }: { beruf: string | null; onClose: () => void }) {
  const q = useQuery({ queryKey: ['vakanzen', 'beruf', beruf], queryFn: () => api<VakanzZeile[]>(`/vakanzen?ansicht=offen&beruf=${encodeURIComponent(beruf!)}`), enabled: !!beruf });
  const aktivieren = useAktivieren();
  return (
    <Dialog open={!!beruf} onClose={onClose} title={`Offene Vakanzen: ${beruf ?? ''}`} wide>
      {q.isLoading ? (
        <p className="text-muted">Laden …</p>
      ) : q.isError ? (
        <p role="alert" className="text-danger">{q.error.message}</p>
      ) : !q.data?.length ? (
        <p className="text-muted">Keine offenen Vakanzen mit diesem Beruf.</p>
      ) : (
        <ul className="divide-y divide-line">
          {q.data.map((v) => (
            <li key={v.id}>
              <button type="button" className="flex w-full items-baseline gap-2 px-1 py-1.5 text-left hover:bg-surface-2" onClick={() => { onClose(); aktivieren('kunde', v.kundeId, `vakanzen?vakanz=${v.id}`); }}>
                <span className="w-12 text-right text-muted tabular-nums">{v.nr}</span>
                <span className="flex-1 text-accent">{v.bezeichnung}</span>
                <span>{v.firma}</span>
                <span className="text-muted tabular-nums">{fmtDatum(v.datum)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

/* ---------- Werdegang ---------- */

type W = z.infer<typeof WerdegangFelder>;

export function WerdegangForm({ d, set, fehler }: Props<W>) {
  const txt = (k: 'referenzen' | 'grundBewerbung' | 'wuensche' | 'beurteilung' | 'bemerkungen' | 'perspektiven' | 'interneVermerke', label: string) => (
    <Mehrzeilig label={label} value={d[k]} onChange={(v) => set(k, v)} zeilen={3} />
  );
  return (
    <>
      <Block titel="Stationen">
        <ZeilenTabelle<Station>
          titel="Stationen"
          zeilen={d.stationen}
          onChange={(z) => set('stationen', z)}
          max={50}
          spalten={[
            { key: 'von', label: 'Beschäftigung von', typ: 'datum', breite: 'w-36' },
            { key: 'bis', label: 'Beschäftigung bis', typ: 'datum', breite: 'w-36' },
            { key: 'firma', label: 'Firma' },
            { key: 'taetigkeit', label: 'Tätigkeit' },
            { key: 'referenz', label: 'Referenzauskunft' },
            { key: 'beschrieb', label: 'Stellenbeschrieb' },
          ]}
          neu={() => ({ von: '', bis: '', firma: '', taetigkeit: '', referenz: '', beschrieb: '' })}
        />
        <ZeilenFehler fehler={fehler} name="stationen" />
      </Block>
      <Block titel="Gehalt">
        <Raster spalten={4}>
          <Zahl label="Gewünschtes Gehalt" einheit="CHF" value={d.gehaltWunsch} onChange={(v) => set('gehaltWunsch', v)} max={10_000_000} dezimal />
          <Auswahl label="Art" value={d.gehaltArt} onChange={(v) => set('gehaltArt', v as W['gehaltArt'])} optionen={GEHALTSARTEN} />
          <Zahl label="Letztes Gehalt" einheit="CHF" value={d.gehaltLetztes} onChange={(v) => set('gehaltLetztes', v)} max={10_000_000} dezimal />
          <Text label="Angaben zum Gehalt" value={d.gehaltAngaben} onChange={(v) => set('gehaltAngaben', v)} maxLength={1000} />
        </Raster>
      </Block>
      <Block titel="Verfügbarkeit">
        <Raster spalten={4}>
          <div className="grid grid-cols-2 gap-2">
            <Zahl label="Pensum von" einheit="%" value={d.pensumVon} onChange={(v) => set('pensumVon', v)} max={100} fehler={fehler.pensumVon} />
            <Zahl label="bis" einheit="%" value={d.pensumBis} onChange={(v) => set('pensumBis', v)} max={100} fehler={fehler.pensumBis} />
          </div>
          <Text label="Kündigungsfrist" value={d.kuendigungsfrist} onChange={(v) => set('kuendigungsfrist', v)} maxLength={80} />
          <Text label="Bevorzugte Vorstellungszeiten" value={d.vorstellungszeiten} onChange={(v) => set('vorstellungszeiten', v)} />
          <Text label="Wie haben Sie uns kennengelernt?" value={d.kennengelernt} onChange={(v) => set('kennengelernt', v)} />
        </Raster>
      </Block>
      <Block titel="Texte">
        <Raster spalten={2}>
          {txt('referenzen', 'Referenzen allgemein')}
          {txt('grundBewerbung', 'Grund der Bewerbung')}
          {txt('wuensche', 'Wünsche')}
          {txt('beurteilung', 'Beurteilung PersonalberaterIn')}
          {txt('bemerkungen', 'Bemerkungen')}
          {txt('perspektiven', 'Berufliche Perspektiven')}
          {txt('interneVermerke', 'Interne Vermerke')}
        </Raster>
      </Block>
    </>
  );
}

/* ---------- Diverses ---------- */

type D = z.infer<typeof DiversesFelder>;

export function DiversesForm({ d, set }: Props<D>) {
  return (
    <>
      <Block titel="Bewerbung">
        <Raster spalten={4}>
          <Auswahl label="Status der Bewerbung" value={d.bewerbungStatus} onChange={(v) => set('bewerbungStatus', v as D['bewerbungStatus'])} optionen={BEWERBUNG_STATUS} />
          <Auswahl label="Art der Bewerbung" value={d.bewerbungArt} onChange={(v) => set('bewerbungArt', v as D['bewerbungArt'])} optionen={BEWERBUNG_ARTEN} />
          <Text label="Bewerbungspool" value={d.bewerbungspool} onChange={(v) => set('bewerbungspool', v)} maxLength={80} />
          <Datum label="Bewerbung Datum" value={d.bewerbungDatum} onChange={(v) => set('bewerbungDatum', v)} />
          <Auswahl label="Bewertung" value={d.bewertung === null ? '' : String(d.bewertung)} onChange={(v) => set('bewertung', v ? Number(v) : null)} optionen={[['1', '1 (tief)'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5 (hoch)']]} />
          <Zahl label="Anzahl Jahre Berufserfahrung" value={d.erfahrungJahre} onChange={(v) => set('erfahrungJahre', v)} max={70} />
        </Raster>
        <Raster spalten={2}>
          <Mehrzeilig className="mt-2.5" label="Bewertung Kommentar" value={d.bewertungKommentar} onChange={(v) => set('bewertungKommentar', v)} zeilen={3} maxLength={1000} />
          <Mehrzeilig className="mt-2.5" label="Bemerkungen" value={d.bemerkungen} onChange={(v) => set('bemerkungen', v)} zeilen={3} />
        </Raster>
        <p className="mt-2 text-[12px] text-muted">Die Bewertung setzt die Beraterin oder der Berater. Das System bewertet nicht automatisch.</p>
      </Block>
      <Block titel="Schnittstellen-Status">
        <Unterzeile>Datum | Bewerbung auf | Status | Status-Datum</Unterzeile>
        <Leer>Keine Einträge. Die Liste füllt sich, sobald eine Schnittstelle (z. B. Stellenportal) angebunden ist.</Leer>
      </Block>
    </>
  );
}
