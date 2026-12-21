/* Kunde › Stammdaten (Abschnitt 6) */
import { useState } from 'react';
import { Link } from 'react-router';
import { ADRESSARTEN, DIENSTLEISTUNGEN, KANTONE, KUNDEN_KATEGORIEN, KUNDEN_STATUS, VERSAND, type Kunde, type Zusatzadresse } from '@crm/shared';
import { Auswahl, Block, Datum, Raster, Text, Wert, ZeilenTabelle } from '@/components/form';
import { Berater, ErfassungMutation, Land, PlzOrt } from '@/components/felder';
import { DataTable } from '@/components/DataTable';
import { useKontakte } from '@/lib/daten';

type Set = <K extends keyof Kunde>(k: K, v: Kunde[K]) => void;

export function KundeStammdatenForm({ k, set, fehler, neu }: { k: Kunde; set: Set; fehler: Record<string, string>; neu: boolean }) {
  const kontakte = useKontakte(neu ? null : k.id);
  const adresse = [[k.strasse, k.hausnr].filter(Boolean).join(' '), [k.plz, k.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return (
    <>
      <Block titel="Adresse">
        <Raster spalten={4}>
          <Text label="Firma" value={k.firma} onChange={(v) => set('firma', v)} fehler={fehler.firma} maxLength={150} className="sm:col-span-2" />
          <Text label="Zusatz" value={k.zusatz} onChange={(v) => set('zusatz', v)} />
          <Wert label="Adresse">{adresse}</Wert>
          <Text label="Strasse" value={k.strasse} onChange={(v) => set('strasse', v)} />
          <Text label="Hausnummer" value={k.hausnr} onChange={(v) => set('hausnr', v)} maxLength={10} />
          <Land label="Land" value={k.land} onChange={(v) => set('land', v)} />
          <PlzOrt
            plz={k.plz}
            ort={k.ort}
            land={k.land}
            onChange={(v) => {
              if (v.plz !== undefined) set('plz', v.plz);
              if (v.ort !== undefined) set('ort', v.ort);
              if (v.kanton !== undefined) set('kanton', v.kanton as Kunde['kanton']);
            }}
          />
          <Auswahl label="Kanton" value={k.kanton} onChange={(v) => set('kanton', v as Kunde['kanton'])} optionen={KANTONE} />
          <Text label="Telefon" type="tel" value={k.telefon} onChange={(v) => set('telefon', v)} maxLength={40} />
          <Text label="E-Mail" type="email" value={k.email} onChange={(v) => set('email', v)} fehler={fehler.email} />
          <Text label="DUNS-Nummer" value={k.duns} onChange={(v) => set('duns', v)} fehler={fehler.duns} maxLength={9} inputMode="numeric" />
        </Raster>
        <h3 className="mt-4 mb-1.5 text-[12px] font-semibold text-muted">Zusatzadressen</h3>
        <ZeilenTabelle<Zusatzadresse>
          titel="Zusatzadressen"
          zeilen={k.zusatzadressen}
          onChange={(z) => set('zusatzadressen', z)}
          spalten={[
            { key: 'art', label: 'Art', optionen: ADRESSARTEN, breite: 'w-44' },
            { key: 'adresse', label: 'Zusatzadresse' },
            { key: 'telefon', label: 'Telefon', breite: 'w-40' },
          ]}
          neu={() => ({ art: '', adresse: '', telefon: '' })}
        />
      </Block>

      <Block titel="Angaben">
        <Raster spalten={4}>
          <Branchen value={k.branchen} onChange={(v) => set('branchen', v)} />
          <fieldset>
            <legend className="mb-1 text-[12px] font-semibold text-muted">Dienstleistungen</legend>
            <div className="flex min-h-8 flex-wrap items-center gap-x-3">
              {DIENSTLEISTUNGEN.map((d) => (
                <label key={d} className="flex items-center gap-1.5 text-[13px]">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--accent)]"
                    checked={k.dienstleistungen.includes(d)}
                    onChange={(e) => set('dienstleistungen', e.target.checked ? DIENSTLEISTUNGEN.filter((x) => x === d || k.dienstleistungen.includes(x)) : k.dienstleistungen.filter((x) => x !== d))}
                  />
                  {d}
                </label>
              ))}
            </div>
          </fieldset>
          <Text label="GAV-Unterstellung" value={k.gav} onChange={(v) => set('gav', v)} maxLength={150} hinweis="Freitext; die GAV-Liste folgt aus geprüfter Quelle" />
          <Text label="NOGA-Code" value={k.noga} onChange={(v) => set('noga', v)} fehler={fehler.noga} maxLength={6} inputMode="numeric" />
          <Auswahl label="Kundenkategorie" value={k.kategorie} onChange={(v) => set('kategorie', v as Kunde['kategorie'])} optionen={KUNDEN_KATEGORIEN} />
          <Auswahl label="Kunden-Status" value={k.status} onChange={(v) => set('status', v as Kunde['status'])} optionen={KUNDEN_STATUS.map((s) => [s, s[0]!.toUpperCase() + s.slice(1)] as const)} leer={null} />
          <Auswahl label="Faktura-Versand per" value={k.fakturaPer} onChange={(v) => set('fakturaPer', v as Kunde['fakturaPer'])} optionen={VERSAND} />
          <Auswahl label="Mahnung-Versand per" value={k.mahnungPer} onChange={(v) => set('mahnungPer', v as Kunde['mahnungPer'])} optionen={VERSAND} />
          <Datum label="Zusammenarbeitsvertrag (Datum)" value={k.zusammenarbeitsvertrag} onChange={(v) => set('zusammenarbeitsvertrag', v)} />
        </Raster>
      </Block>

      {!neu && (
        <Block titel="Kontakte" aktion={<Link to="/kunde/kontakte" className="text-[13px] text-accent hover:underline">Zu den Kontakten</Link>}>
          <DataTable
            titel="Kontakte"
            zeilen={kontakte.data ?? []}
            laedt={kontakte.isLoading}
            spalten={[
              { key: 'name', label: 'Name', wert: (r) => `${r.nachname} ${r.vorname}` },
              { key: 'funktion', label: 'Funktion', wert: (r) => r.funktion },
              { key: 'telefon', label: 'Telefon', wert: (r) => r.telefon },
              { key: 'email', label: 'E-Mail', wert: (r) => r.email },
            ]}
            leer="Keine Kontakte"
          />
        </Block>
      )}

      <Block titel="Verwaltung">
        <Raster spalten={4}>
          <ErfassungMutation d={k} />
          <Berater value={k.beraterId} onChange={(v) => set('beraterId', v)} />
        </Raster>
      </Block>
    </>
  );
}

/** Branchen als Liste mit Eingabe */
function Branchen({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [neu, setNeu] = useState('');
  const add = () => {
    const v = neu.trim();
    if (v && !value.includes(v) && value.length < 10) onChange([...value, v]);
    setNeu('');
  };
  return (
    <div>
      <label htmlFor="branche-neu" className="mb-1 block text-[12px] font-semibold text-muted">
        Branche(n)
      </label>
      <div className="mb-1 flex flex-wrap gap-1">
        {value.map((b) => (
          <span key={b} className="inline-flex items-center gap-1 rounded-ui border border-line bg-surface-2 px-1.5 text-[12px]">
            {b}
            <button type="button" aria-label={`Branche ${b} entfernen`} className="text-muted hover:text-danger" onClick={() => onChange(value.filter((x) => x !== b))}>
              ×
            </button>
          </span>
        ))}
      </div>
      <input
        id="branche-neu"
        className="input"
        value={neu}
        maxLength={60}
        placeholder="Branche eingeben, Enter"
        autoComplete="off"
        onChange={(e) => setNeu(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add();
          }
        }}
        onBlur={add}
      />
    </div>
  );
}
