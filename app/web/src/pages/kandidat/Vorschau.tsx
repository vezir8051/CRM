/* Kandidat › Vorschau (nur lesen): Status, Mitarbeiterprofil, Stammdaten, Qualifikation, History, Dokumente, Individuelle Felder */
import { alter, BEWILLIGUNGEN, maskAhvNr, type KandidatVorschau } from '@crm/shared';
import { Block, Raster, Wert } from '@/components/form';
import { useVisumName } from '@/components/felder';
import { Leer } from '@/components/WorkArea';
import { fmtDatum, fmtDatumZeit, jaNein } from '@/lib/format';
import { useBenutzer } from '@/lib/daten';
import { useDokumente } from '@/lib/schritt5';
import { can, useMe } from '@/lib/session';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui';

export function KandidatVorschauAnsicht({ v }: { v: KandidatVorschau }) {
  const k = v.kandidat;
  const benutzer = useBenutzer();
  const visumName = useVisumName();
  const docs = useDokumente({ kandidat: k.id });
  const heute = new Date().toISOString().slice(0, 10);
  // aktueller Status: Zeitraum, der heute gilt, sonst der zuletzt begonnene
  const zr = [...k.statusZeitraeume].sort((a, b) => b.von.localeCompare(a.von));
  const aktuell = zr.find((z) => (!z.von || z.von <= heute) && (!z.bis || z.bis >= heute)) ?? zr[0];
  const a = k.geburtsdatum ? alter(k.geburtsdatum) : null;
  const berater = benutzer.data?.find((u) => u.id === k.beraterId);
  const { data: me } = useMe();
  const navigate = useNavigate();
  const ds = can(me, 'datenschutz.verwalten');

  return (
    <div className="grid gap-x-3 lg:grid-cols-2">
      <Block titel="Status / Verfügbarkeit">
        <Raster spalten={3}>
          <Wert label="Status">{aktuell?.status}</Wert>
          <Wert label="Datum von">{fmtDatum(aktuell?.von)}</Wert>
          <Wert label="Datum bis">{fmtDatum(aktuell?.bis)}</Wert>
        </Raster>
      </Block>
      <Block titel="Datenschutz">
        <Raster spalten={2}>
          <Wert label="DSG Einwilligung">{jaNein(k.dsgEinwilligung)}</Wert>
          <Wert label="DSG Datum / Visum">{k.dsgAm ? `${fmtDatumZeit(k.dsgAm)} / ${k.dsgVisum}` : ''}</Wert>
          <Wert label="Löschfrist">{fmtDatum(k.loeschenAb)}</Wert>
          {k.anonymisiertAm && <Wert label="Anonymisiert">{fmtDatumZeit(k.anonymisiertAm)}</Wert>}
        </Raster>
        {ds && (
          <div className="mt-2 flex flex-wrap gap-2">
            <a className="inline-flex h-8 items-center rounded-ui border border-line bg-surface px-3 text-[13px] font-medium hover:bg-surface-2" href={`/api/kandidat/${k.id}/auskunft`} download>
              Auskunft (PDF)
            </a>
            <Button onClick={() => navigate(`/system/datenschutz?ansicht=protokoll&datensatz=${k.id}`)}>Zugriffsprotokoll</Button>
          </div>
        )}
      </Block>

      <Block titel="Mitarbeiterprofil" className="lg:col-span-2">
        <p className="text-[13px] whitespace-pre-wrap">{k.mitarbeiterprofil || <span className="text-muted">Kein Profiltext erfasst.</span>}</p>
      </Block>

      <Block titel="Stammdaten" className="lg:col-span-2">
        <Raster spalten={4}>
          <Wert label="Name">{`${k.nachname} ${k.vorname}`}</Wert>
          <Wert label="Geschlecht">{k.geschlecht}</Wert>
          <Wert label="Adresse">
            {[k.zusatz, [k.strasse, k.hausnr + k.hausnrZusatz].filter(Boolean).join(' '), [k.plz, k.ort].filter(Boolean).join(' '), k.land].filter(Boolean).join(', ')}
          </Wert>
          <Wert label="Kanton">{k.kanton}</Wert>
          <Wert label="Geburtsdatum / Alter">{k.geburtsdatum ? `${fmtDatum(k.geburtsdatum)}${a !== null ? ` (${a})` : ''}` : ''}</Wert>
          <Wert label="AHV-Nr.">
            <span className="font-mono">{maskAhvNr(k.ahvNr)}</span>
          </Wert>
          <Wert label="Nationalität">{k.nationalitaet}</Wert>
          <Wert label="Bewilligung">{BEWILLIGUNGEN.find((b) => b[0] === k.bewilligung)?.[1] ?? ''}</Wert>
          <Wert label="Zivilstand">{k.zivilstand}</Wert>
          <Wert label="Kontakt">
            {k.kontaktangaben.map((x, i) => (
              <span key={i} className="block">
                {x.art}: {x.kontakt}
              </span>
            ))}
          </Wert>
          <Wert label="Führerausweis(e)">{k.fuehrerausweise.join(', ')}</Wert>
          <Wert label="Berater/in">{berater ? `${berater.name} (${berater.visum})` : ''}</Wert>
          <Wert label="Filiale">{k.filiale}</Wert>
          <Wert label="Erfasst">{`${fmtDatum(k.erfasstAm)} ${k.erfasstVisum}`}</Wert>
          <Wert label="Mutiert">{`${fmtDatum(k.mutiertAm)} ${visumName(k.mutiertVisum)}`}</Wert>
        </Raster>
      </Block>

      <Block titel="Qualifikation" className="lg:col-span-2">
        <Tabelle
          kopf={['Beruf', 'Erlernt', 'Fähigkeitsausweis', 'Erwünschte Tätigkeit', 'Bemerkungen']}
          zeilen={v.berufe.map((b) => [b.beruf, jaNein(b.erlernt), jaNein(b.faehigkeitsausweis), jaNein(b.erwuenscht), b.bemerkung])}
          leer="Keine Berufe erfasst."
        />
      </Block>

      <Block titel="Kandidat History" className="lg:col-span-2">
        <Tabelle kopf={['Datum', 'Berater', 'Aktivität', 'Kurzinfo']} zeilen={v.history.map((h) => [fmtDatumZeit(h.datum), h.berater, h.art, h.kurzinfo])} leer="Keine Aktivitäten." />
      </Block>

      <Block titel="Dokumentenhistory">
        <Tabelle kopf={['Datum', 'Berater', 'Dokumententyp', 'Name']} zeilen={(docs.data ?? []).map((d) => [fmtDatumZeit(d.datum), d.berater, d.typ, d.name])} leer="Keine Dokumente." />
      </Block>
      <Block titel="Individuelle Felder">
        <Leer>Keine individuellen Felder definiert.</Leer>
      </Block>
    </div>
  );
}

/** Einfache Lese-Tabelle für die Vorschau */
export function Tabelle({ kopf, zeilen, leer }: { kopf: string[]; zeilen: string[][]; leer: string }) {
  if (!zeilen.length) return <Leer>{leer}</Leer>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[13px]">
        <thead className="text-left text-[12px] text-muted">
          <tr>
            {kopf.map((k) => (
              <th key={k} scope="col" className="px-2 py-1 font-semibold whitespace-nowrap">
                {k}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {zeilen.map((z, i) => (
            <tr key={i} className="border-t border-line">
              {z.map((c, j) => (
                <td key={j} className="px-2 py-1.5 align-top">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
