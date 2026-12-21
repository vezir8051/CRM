/* Kunde › Vorschau (nur lesen): Adresse, Kontakte, History, Dokumente, Einsätze */
import { useQuery } from '@tanstack/react-query';
import type { EinsatzZeile, KundeVorschau } from '@crm/shared';
import { api } from '@/lib/api';
import { useDokumente } from '@/lib/schritt5';
import { Block, Raster, Wert } from '@/components/form';
import { fmtDatum, fmtDatumZeit } from '@/lib/format';
import { Tabelle } from '../kandidat/Vorschau';

export function KundeVorschauAnsicht({ v }: { v: KundeVorschau }) {
  const k = v.kunde;
  const docs = useDokumente({ kunde: k.id });
  const einsaetze = useQuery({ queryKey: ['einsaetze', `kunde=${k.id}`], queryFn: () => api<EinsatzZeile[]>(`/einsaetze?kunde=${k.id}`) });
  return (
    <div className="grid gap-x-3 lg:grid-cols-2">
      <Block titel="Adresse" className="lg:col-span-2">
        <Raster spalten={4}>
          <Wert label="Firma">{[k.firma, k.zusatz].filter(Boolean).join(', ')}</Wert>
          <Wert label="Adresse">{[[k.strasse, k.hausnr].filter(Boolean).join(' '), [k.plz, k.ort].filter(Boolean).join(' '), k.land].filter(Boolean).join(', ')}</Wert>
          <Wert label="Telefon">{k.telefon}</Wert>
          <Wert label="E-Mail">{k.email}</Wert>
          <Wert label="Branche(n)">{k.branchen.join(', ')}</Wert>
          <Wert label="Kunden-Status">{k.status}</Wert>
          <Wert label="Filiale">{k.filiale}</Wert>
          <Wert label="Erfasst / Mutiert">{`${fmtDatum(k.erfasstAm)} ${k.erfasstVisum} / ${fmtDatum(k.mutiertAm)} ${k.mutiertVisum}`}</Wert>
        </Raster>
      </Block>
      <Block titel="Kontakte" className="lg:col-span-2">
        <Tabelle
          kopf={['Nachname', 'Vorname', 'Abteilung', 'Funktion', 'Telefon', 'Handy', 'E-Mail']}
          zeilen={v.kontakte.map((c) => [c.nachname, c.vorname, c.abteilung, c.funktion, c.telefon, c.handy, c.email])}
          leer="Keine Kontakte."
        />
      </Block>
      <Block titel="History" className="lg:col-span-2">
        <Tabelle kopf={['Datum', 'Berater', 'Aktivität', 'Kurzinfo']} zeilen={v.history.map((h) => [fmtDatumZeit(h.datum), h.berater, h.art, h.kurzinfo])} leer="Keine Aktivitäten." />
      </Block>
      <Block titel="Dokumente">
        <Tabelle kopf={['Datum', 'Dokumententyp', 'Name']} zeilen={(docs.data ?? []).map((d) => [fmtDatum(d.datum), d.typ, d.name])} leer="Keine Dokumente." />
      </Block>
      <Block titel="Einsätze">
        <Tabelle kopf={['Von', 'Bis', 'Vertrag', 'Mitarbeiter', 'Visum']} zeilen={(einsaetze.data ?? []).map((e) => [fmtDatum(e.von), fmtDatum(e.bis), `${e.nr} ${e.einsatzAls}`, e.name, e.visum])} leer="Keine Einsätze." />
      </Block>
    </div>
  );
}
