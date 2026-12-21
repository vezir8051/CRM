/* Fachfelder: Land mit Vorschlägen, PLZ/Ort, AHV-Nr. maskiert, Berater/in, Erfassung/Mutation */
import { useId, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { ahvEingabe, COMMON_COUNTRIES, COUNTRIES, formatAhvNr, maskAhvNr, type Audit } from '@crm/shared';
import { useBenutzer, usePlz } from '@/lib/daten';
import { fmtDatumZeit } from '@/lib/format';
import { cn, IconButton } from './ui';
import { Auswahl, Wert } from './form';
import { Vorschlag } from './Vorschlag';

const LAENDER = [...COMMON_COUNTRIES, ...COUNTRIES.filter((c) => !(COMMON_COUNTRIES as readonly string[]).includes(c))];

export function Land({ label, value, onChange, className }: { label: string; value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <Vorschlag
      label={label}
      className={className}
      value={value}
      maxLength={60}
      pfeil
      onText={onChange}
      onWahl={onChange}
      optionen={(suche) => LAENDER.filter((l) => l.toLowerCase().includes(suche.trim().toLowerCase())).map((l) => ({ key: l, text: l }))}
    />
  );
}

/** PLZ und Ort (Schweiz) ergänzen sich gegenseitig und setzen den Kanton. Ausland: freie Eingabe. */
export function PlzOrt({ plz, ort, land, ortLabel = 'Ort', onChange }: { plz: string; ort: string; land: string; ortLabel?: string; onChange: (v: { plz?: string; ort?: string; kanton?: string }) => void }) {
  const schweiz = land === '' || land === 'Schweiz';
  const daten = usePlz();
  const liste = schweiz ? (daten.data ?? []) : [];
  const [ortWaehlen, setOrtWaehlen] = useState(0);
  const zeile = liste.find((z) => z.plz === plz);
  const gleich = (a: string, b: string) => a.toLowerCase() === b.trim().toLowerCase();

  // Nur melden, wenn der Ort im Verzeichnis steht: Quartiernamen und halb getippte Orte bleiben ohne Meldung
  const ortFalsch = !!zeile && !!ort && !zeile.orte.some((o) => gleich(o, ort)) && liste.some((z) => z.orte.some((o) => gleich(o, ort)));

  const plzSetzen = (v: string) => {
    const z = liste.find((x) => x.plz === v);
    if (!z) return onChange({ plz: v });
    if (z.orte.includes(ort)) return onChange({ plz: v, kanton: z.kanton });
    // Mehrere Orte: nicht raten, Liste zum Auswählen öffnen
    onChange({ plz: v, kanton: z.kanton, ort: z.orte.length === 1 ? z.orte[0]! : '' });
    if (z.orte.length > 1) setOrtWaehlen((n) => n + 1);
  };
  const beide = (key: string) => {
    const [p, o] = key.split('|') as [string, string];
    onChange({ plz: p, ort: o, kanton: liste.find((z) => z.plz === p)?.kanton });
  };
  const ortVerlassen = () => {
    if (!ort.trim() || zeile?.orte.some((o) => gleich(o, ort))) return;
    const treffer = liste.filter((z) => z.orte.some((o) => gleich(o, ort)));
    if (treffer.length === 1) beide(`${treffer[0]!.plz}|${treffer[0]!.orte.find((o) => gleich(o, ort))}`);
  };
  const ortVorschlaege = (suche: string) => {
    const s = suche.trim().toLowerCase();
    if (!s) return (zeile?.orte ?? []).map((o) => ({ key: `${plz}|${o}`, text: o }));
    const alle = liste.flatMap((z) => z.orte.map((o) => ({ key: `${z.plz}|${o}`, text: `${o} (${z.plz})`, klein: o.toLowerCase() })));
    const rang = (k: string) => (k === s ? 0 : k.startsWith(s) ? 1 : 2);
    return alle.filter((x) => x.klein.includes(s)).sort((a, b) => rang(a.klein) - rang(b.klein) || a.klein.localeCompare(b.klein, 'de')).slice(0, 50);
  };

  return (
    <div className="grid grid-cols-[5.5rem_1fr] gap-2">
      <Vorschlag
        label="PLZ"
        value={plz}
        maxLength={10}
        inputMode={schweiz ? 'numeric' : 'text'}
        fehler={daten.data && schweiz && /^\d{4}$/.test(plz) && !zeile ? 'Unbekannt' : undefined}
        onText={plzSetzen}
        onWahl={beide}
        optionen={(s) => (/^\d{2,3}$/.test(s) ? liste.filter((z) => z.plz.startsWith(s)).flatMap((z) => z.orte.map((o) => ({ key: `${z.plz}|${o}`, text: `${z.plz} ${o}` }))).slice(0, 50) : [])}
      />
      <Vorschlag label={ortLabel} value={ort} fehler={ortFalsch ? `Passt nicht zur PLZ ${plz}` : undefined} onText={(v) => onChange({ ort: v })} onWahl={beide} optionen={ortVorschlaege} oeffnen={ortWaehlen} onVerlassen={ortVerlassen} />
    </div>
  );
}

/** AHV-Nr.: maskiert angezeigt; Klick auf das Auge zeigt sie zum Bearbeiten */
export function AhvNr({ value, onChange, fehler, className }: { value: string; onChange: (v: string) => void; fehler?: string; className?: string }) {
  const id = useId();
  const [offen, setOffen] = useState(!value);
  const feld = useRef<HTMLInputElement>(null);
  const eingabe = (el: HTMLInputElement) => {
    const neu = ahvEingabe(el.value, value);
    // Cursor hinter derselben Ziffer halten, auch wenn Punkte dazukommen
    const ziffern = el.value.slice(0, el.selectionStart ?? 0).replace(/\D/g, '').length;
    const amEnde = el.selectionStart === el.value.length;
    onChange(neu);
    requestAnimationFrame(() => {
      let pos = 0;
      for (let n = 0; n < ziffern && pos < neu.length; pos++) if (/\d/.test(neu[pos]!)) n++;
      if (amEnde) pos = neu.length;
      feld.current?.setSelectionRange(pos, pos);
    });
  };
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-[12px] font-semibold text-muted">
        AHV-Nr.
      </label>
      <div className="flex gap-1">
        <input
          ref={feld}
          id={id}
          className={cn('input font-mono', fehler && 'border-danger')}
          value={offen ? value : maskAhvNr(value)}
          readOnly={!offen}
          placeholder="756.XXXX.XXXX.XX"
          inputMode="numeric"
          autoComplete="off"
          maxLength={20}
          aria-invalid={!!fehler || undefined}
          onChange={(e) => eingabe(e.target)}
          onBlur={(e) => offen && onChange(formatAhvNr(e.target.value))}
        />
        <IconButton label={offen ? 'AHV-Nr. verbergen' : 'AHV-Nr. anzeigen und bearbeiten'} onClick={() => setOffen(!offen)}>
          {offen ? <EyeOff size={16} /> : <Eye size={16} />}
        </IconButton>
      </div>
      {fehler && <p className="mt-1 text-[12px] text-danger">{fehler}</p>}
    </div>
  );
}

export function Berater({ value, onChange, className }: { value: string | null; onChange: (v: string | null) => void; className?: string }) {
  const b = useBenutzer();
  return (
    <Auswahl
      label="Berater/in"
      className={className}
      value={value ?? ''}
      onChange={(v) => onChange(v || null)}
      optionen={(b.data ?? []).map((u) => [u.id, `${u.name} (${u.visum})`] as const)}
    />
  );
}

export function useVisumName() {
  const b = useBenutzer();
  return (visum: string | null | undefined) => {
    if (!visum) return '';
    const u = b.data?.find((x) => x.visum === visum);
    return u ? `${visum} (${u.name})` : visum;
  };
}

/** Erfassungsdatum/Visum und Mutationsdatum/Visum */
export function ErfassungMutation({ d }: { d: Partial<Audit> }) {
  const name = useVisumName();
  if (!d.erfasstAm) return <Wert label="Erfassung">wird beim Speichern gesetzt</Wert>;
  return (
    <>
      <Wert label="Erfassungsdatum / Visum">
        {fmtDatumZeit(d.erfasstAm)} / {d.erfasstVisum}
      </Wert>
      <Wert label="Mutationsdatum / Visum">
        {fmtDatumZeit(d.mutiertAm)} / {d.mutiertVisum}
      </Wert>
      <Wert label="Mutation durch">{name(d.mutiertVisum)}</Wert>
    </>
  );
}
