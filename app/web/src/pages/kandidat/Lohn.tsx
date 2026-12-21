/* Kandidat › Lohnparameter und Quellensteuer (nur Backoffice, Abschnitt 9).
   Keine erfundenen Sätze, Tarife oder BVG-Regeln: alle Werte erfasst das Backoffice. */
import { heute } from '@/lib/format';
import type { z } from 'zod';
import { ERWERBSORT, KANTONE, LOHNZAHLUNG, QST_MODUS, type Bankverbindung, type Kind, type Korrektur, type LohnparameterFelder, type QuellensteuerFelder } from '@crm/shared';
import { Auswahl, Block, Datum, JaNein, Mehrzeilig, Raster, Text, ZeilenFehler, ZeilenTabelle, Zahl } from '@/components/form';
import { Land } from '@/components/felder';

type Props<T> = { d: T; set: <K extends keyof T & string>(k: K, v: T[K]) => void; fehler: Record<string, string> };
type L = z.infer<typeof LohnparameterFelder>;

export function LohnparameterForm({ d, set, fehler }: Props<L>) {
  return (
    <>
      <Block titel="Bankverbindung">
        <ZeilenTabelle<Bankverbindung>
          titel="Bankverbindung"
          zeilen={d.bank}
          onChange={(z) => set('bank', z)}
          max={5}
          spalten={[
            { key: 'lohnart', label: 'Lohnart', breite: 'w-40' },
            { key: 'bank', label: 'Bank' },
            { key: 'iban', label: 'IBAN' },
            { key: 'lohnsaldo', label: 'Lohnsaldo', optionen: ['Ja', 'Nein'], breite: 'w-28' },
          ]}
          neu={() => ({ lohnart: '', bank: '', iban: '', lohnsaldo: '' })}
        />
        <ZeilenFehler fehler={fehler} name="bank" />
        <p className="mt-1 text-[12px] text-muted">Lohnsaldo «Ja»: Diese Verbindung erhält den Restbetrag. In Listen wird die IBAN nur maskiert angezeigt.</p>
      </Block>

      <Block titel="Kinder">
        <ZeilenTabelle<Kind>
          titel="Kinder"
          zeilen={d.kinder}
          onChange={(z) => set('kinder', z)}
          spalten={[
            { key: 'vorname', label: 'Vorname' },
            { key: 'nachname', label: 'Name' },
            { key: 'geburtsdatum', label: 'Geburtsdatum', typ: 'datum', breite: 'w-40' },
            { key: 'bemerkung', label: 'Bemerkung' },
          ]}
          neu={() => ({ vorname: '', nachname: '', geburtsdatum: '', bemerkung: '' })}
        />
        <Raster spalten={3}>
          <JaNein className="mt-2.5" label="Kinderzulagen beziehen" value={d.kinderzulagenBezug} onChange={(v) => set('kinderzulagenBezug', v)} />
          <Text className="mt-2.5" label="Familienausgleichskasse" value={d.kinderzulagenKasse} onChange={(v) => set('kinderzulagenKasse', v)} maxLength={150} />
          <Text className="mt-2.5" label="Bemerkung Kinderzulagen" value={d.kinderzulagenBemerkung} onChange={(v) => set('kinderzulagenBemerkung', v)} maxLength={500} />
        </Raster>
      </Block>

      <Block titel="Lohn">
        <Raster spalten={4}>
          <JaNein label="Rückbehalt Ferien" value={d.rueckbehaltFerien} onChange={(v) => set('rueckbehaltFerien', v)} />
          <JaNein label="Rückbehalt 13. Gehalt" value={d.rueckbehalt13} onChange={(v) => set('rueckbehalt13', v)} />
          <JaNein label="Lohnsperre" value={d.lohnsperre} onChange={(v) => set('lohnsperre', v)} />
          <JaNein label="Vorschusssperre" value={d.vorschusssperre} onChange={(v) => set('vorschusssperre', v)} />
          <Auswahl label="Lohnzahlungen per" value={d.lohnzahlungPer} onChange={(v) => set('lohnzahlungPer', v as L['lohnzahlungPer'])} optionen={LOHNZAHLUNG} />
          <Text label="BVG Modus" value={d.bvgModus} onChange={(v) => set('bvgModus', v)} maxLength={80} hinweis="Freitext, bis die BVG-Regeln geprüft hinterlegt sind" />
          <Text label="Konfession" value={d.konfession} onChange={(v) => set('konfession', v)} maxLength={60} hinweis="Nur falls für die Quellensteuer nötig" />
        </Raster>
      </Block>

      <Block titel="Betreibungen / Lohnpfändung">
        <Raster spalten={4}>
          <JaNein label="Lohnpfändung" value={d.lohnpfaendung} onChange={(v) => set('lohnpfaendung', v)} />
          <Text label="Betreibungsamt" value={d.betreibungsamt} onChange={(v) => set('betreibungsamt', v)} maxLength={150} />
          <Datum label="Verfügung vom" value={d.pfaendungVom} onChange={(v) => set('pfaendungVom', v)} />
          <Zahl label="Betrag" einheit="CHF" value={d.pfaendungBetrag} onChange={(v) => set('pfaendungBetrag', v)} max={10_000_000} dezimal />
        </Raster>
        <Mehrzeilig className="mt-2.5" label="Bemerkung" value={d.pfaendungBemerkung} onChange={(v) => set('pfaendungBemerkung', v)} zeilen={2} maxLength={1000} />
        <p className="mt-1 text-[12px] text-muted">Nur nach Verfügung des Betreibungsamts erfassen. Sichtbar nur für das Backoffice.</p>
      </Block>
    </>
  );
}

type Q = z.infer<typeof QuellensteuerFelder>;

export function QuellensteuerForm({ d, set, fehler }: Props<Q>) {
  return (
    <>
      <Block titel="Quellensteuer">
        <Raster spalten={4}>
          <JaNein label="Quellensteuerpflichtig" value={d.pflichtig} onChange={(v) => set('pflichtig', v)} />
          <Text label="Tarif" value={d.tarif} onChange={(v) => set('tarif', v.toUpperCase())} maxLength={4} fehler={fehler.tarif} hinweis="Code gemäss kantonaler Steuerverwaltung" />
          <Zahl label="Anzahl Kinder" value={d.kinder} onChange={(v) => set('kinder', v)} max={20} />
          <Auswahl label="Quellensteuermodus" value={d.modus} onChange={(v) => set('modus', v as Q['modus'])} optionen={QST_MODUS} />
          <Zahl label="Satz" einheit="%" value={d.satz} onChange={(v) => set('satz', v)} max={100} dezimal fehler={fehler.satz} />
          <Text label="QST-Adresse" value={d.adresse} onChange={(v) => set('adresse', v)} maxLength={300} />
          <div className="grid grid-cols-2 gap-2">
            <Auswahl label="QST-Kanton" value={d.kanton} onChange={(v) => set('kanton', v as Q['kanton'])} optionen={KANTONE} />
            <Text label="Gemeinde-Nr" value={d.gemeindeNr} onChange={(v) => set('gemeindeNr', v)} maxLength={4} inputMode="numeric" fehler={fehler.gemeindeNr} />
          </div>
          <JaNein label="Weitere Beschäftigung" value={d.weitereBeschaeftigung} onChange={(v) => set('weitereBeschaeftigung', v)} />
        </Raster>
        <p className="mt-2 text-[12px] text-muted">Tarif und Satz werden erfasst, nicht berechnet. Quelle: Tarife der zuständigen kantonalen Steuerverwaltung.</p>
      </Block>

      <Block titel="Ehepartner">
        <Raster spalten={3}>
          <Text label="Name" value={d.epNachname} onChange={(v) => set('epNachname', v)} maxLength={100} />
          <Text label="Vorname" value={d.epVorname} onChange={(v) => set('epVorname', v)} maxLength={100} />
          <Datum label="Geburtsdatum" value={d.epGeburtsdatum} onChange={(v) => set('epGeburtsdatum', v)} />
          <JaNein label="Erwerbstätig" value={d.epErwerbstaetig} onChange={(v) => set('epErwerbstaetig', v)} />
          <Auswahl label="Erwerbstätig in" value={d.epErwerbsort} onChange={(v) => set('epErwerbsort', v as Q['epErwerbsort'])} optionen={ERWERBSORT} disabled={!d.epErwerbstaetig} />
          <Datum label="Beginn Erwerbstätigkeit" value={d.epBeginn} onChange={(v) => set('epBeginn', v)} disabled={!d.epErwerbstaetig} />
        </Raster>
      </Block>

      <Block titel="Grenzgänger">
        <Raster spalten={4}>
          <JaNein label="Grenzgänger" value={d.grenzgaenger} onChange={(v) => set('grenzgaenger', v)} />
          <Land label="Wohnsitzland" value={d.ggWohnland} onChange={(v) => set('ggWohnland', v)} />
          <JaNein label="Wochenaufenthalter" value={d.ggWochenaufenthalter} onChange={(v) => set('ggWochenaufenthalter', v)} />
          <Text label="Wochenaufenthaltsadresse" value={d.ggWochenadresse} onChange={(v) => set('ggWochenadresse', v)} maxLength={300} />
        </Raster>
      </Block>

      <Block titel="Korrekturen / History">
        <ZeilenTabelle<Korrektur>
          titel="Korrekturen"
          zeilen={d.korrekturen}
          onChange={(z) => set('korrekturen', z)}
          max={100}
          spalten={[
            { key: 'datum', label: 'Datum', typ: 'datum', breite: 'w-40' },
            { key: 'periode', label: 'Periode', breite: 'w-32' },
            { key: 'grund', label: 'Grund' },
            { key: 'bemerkung', label: 'Bemerkung' },
          ]}
          neu={() => ({ datum: heute(), periode: '', grund: '', bemerkung: '' })}
        />
      </Block>
    </>
  );
}
