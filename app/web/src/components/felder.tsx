/* Fachfelder: Land mit Vorschlägen, AHV-Nr. maskiert, Berater/in, Erfassung/Mutation */
import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { COMMON_COUNTRIES, COUNTRIES, formatAhvNr, maskAhvNr, type Audit } from '@crm/shared';
import { useBenutzer } from '@/lib/daten';
import { fmtDatumZeit } from '@/lib/format';
import { cn, IconButton } from './ui';
import { Auswahl, Wert } from './form';

const LAENDER = [...COMMON_COUNTRIES, ...COUNTRIES.filter((c) => !(COMMON_COUNTRIES as readonly string[]).includes(c))];

export function Land({ label, value, onChange, className }: { label: string; value: string; onChange: (v: string) => void; className?: string }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-[12px] font-semibold text-muted">
        {label}
      </label>
      <input id={id} list={`${id}-l`} className="input" value={value} maxLength={60} autoComplete="off" onChange={(e) => onChange(e.target.value)} />
      <datalist id={`${id}-l`}>
        {LAENDER.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
    </div>
  );
}

/** AHV-Nr.: maskiert angezeigt; Klick auf das Auge zeigt sie zum Bearbeiten */
export function AhvNr({ value, onChange, fehler, className }: { value: string; onChange: (v: string) => void; fehler?: string; className?: string }) {
  const id = useId();
  const [offen, setOffen] = useState(!value);
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-[12px] font-semibold text-muted">
        AHV-Nr.
      </label>
      <div className="flex gap-1">
        <input
          id={id}
          className={cn('input font-mono', fehler && 'border-danger')}
          value={offen ? value : maskAhvNr(value)}
          readOnly={!offen}
          placeholder="756.XXXX.XXXX.XX"
          inputMode="numeric"
          autoComplete="off"
          maxLength={16}
          aria-invalid={!!fehler || undefined}
          onChange={(e) => onChange(e.target.value)}
          onBlur={(e) => onChange(formatAhvNr(e.target.value))}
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
