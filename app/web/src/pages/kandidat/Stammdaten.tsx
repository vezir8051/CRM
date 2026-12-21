/* Kandidat › Stammdaten (Abschnitt 5) */
import {
  ADRESSARTEN, alter, BEWILLIGUNGEN, DOK_SPRACHEN, FUEHRERAUSWEISE, GESCHLECHTER, KANDIDAT_STATUS, KANTONE, KONTAKTARTEN, SIGNATURMETHODEN, VERSAND, ZIVILSTAENDE,
  type Kandidat,
  type Kontaktangabe,
  type Zusatzadresse,
} from '@crm/shared';
import { Auswahl, Block, Datum, JaNein, Raster, Text, Wert, ZeilenTabelle, Zahl } from '@/components/form';
import { AhvNr, Berater, ErfassungMutation, Land, PlzOrt } from '@/components/felder';
import { fmtDatum, fmtDatumZeit } from '@/lib/format';
import { heute } from '@/lib/schritt5';

type Set = <K extends keyof Kandidat>(k: K, v: Kandidat[K]) => void;

export function KandidatStammdatenForm({ k, set, fehler }: { k: Kandidat; set: Set; fehler: Record<string, string> }) {
  const a = k.geburtsdatum ? alter(k.geburtsdatum) : null;
  const adresse = [[k.strasse, k.hausnr + k.hausnrZusatz].filter(Boolean).join(' '), [k.plz, k.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  // Nur Hinweis, kein Speicher-Stopp: auch eine abgelaufene Bewilligung muss erfasst werden können. Jahr < 1900 = noch am Tippen
  const abgelaufen = k.bewilligungBis >= '1900' && k.bewilligungBis < heute();
  return (
    <>
      <Block titel="Adresse">
        <Raster spalten={4}>
          <Auswahl label="Geschlecht" value={k.geschlecht} onChange={(v) => set('geschlecht', v as Kandidat['geschlecht'])} optionen={GESCHLECHTER} />
          <Text label="Name" value={k.nachname} onChange={(v) => set('nachname', v)} fehler={fehler.nachname} maxLength={100} />
          <Text label="Vorname" value={k.vorname} onChange={(v) => set('vorname', v)} maxLength={100} />
          <Wert label="Adresse">{adresse}</Wert>
          <Text label="Zusatz" value={k.zusatz} onChange={(v) => set('zusatz', v)} />
          <Text label="Strasse" value={k.strasse} onChange={(v) => set('strasse', v)} />
          <div className="grid grid-cols-2 gap-2">
            <Text label="Hausnummer" value={k.hausnr} onChange={(v) => set('hausnr', v)} maxLength={10} />
            <Text label="Hausnr. Zusatz" value={k.hausnrZusatz} onChange={(v) => set('hausnrZusatz', v)} maxLength={10} />
          </div>
          <Land label="Land" value={k.land} onChange={(v) => set('land', v)} />
          <PlzOrt
            plz={k.plz}
            ort={k.ort}
            land={k.land}
            onChange={(v) => {
              if (v.plz !== undefined) set('plz', v.plz);
              if (v.ort !== undefined) set('ort', v.ort);
              if (v.kanton !== undefined) set('kanton', v.kanton as Kandidat['kanton']);
            }}
          />
          <Auswahl label="Kanton" value={k.kanton} onChange={(v) => set('kanton', v as Kandidat['kanton'])} optionen={KANTONE} />
          <Text label="GemeindeNr" value={k.gemeindeNr} onChange={(v) => set('gemeindeNr', v)} fehler={fehler.gemeindeNr} maxLength={4} inputMode="numeric" hinweis="BFS-Nummer" />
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

      <Block titel="Person">
        <Raster spalten={4}>
          <div className="grid grid-cols-[1fr_4.5rem] gap-2">
            <Datum label="Geburtsdatum" value={k.geburtsdatum} onChange={(v) => set('geburtsdatum', v)} />
            <Wert label="Alter">{a !== null && a >= 0 ? String(a) : ''}</Wert>
          </div>
          <AhvNr value={k.ahvNr} onChange={(v) => set('ahvNr', v)} fehler={fehler.ahvNr} />
          <JaNein label="AHV-Karte registriert" value={k.ahvKarte} onChange={(v) => set('ahvKarte', v)} />
          <Land label="Nationalität" value={k.nationalitaet} onChange={(v) => set('nationalitaet', v)} />
          <Auswahl label="Bewilligung" value={k.bewilligung} onChange={(v) => set('bewilligung', v as Kandidat['bewilligung'])} optionen={BEWILLIGUNGEN} />
          <JaNein label="Quellensteuerpflichtig (Q-Steuer)" value={k.quellensteuer} onChange={(v) => set('quellensteuer', v)} />
          <Datum label="Bewilligung gültig bis" value={k.bewilligungBis} onChange={(v) => set('bewilligungBis', v)} fehler={abgelaufen ? `Abgelaufen am ${fmtDatum(k.bewilligungBis)}` : undefined} />
          <Datum label="Einreisedatum" value={k.einreise} onChange={(v) => set('einreise', v)} />
          <JaNein label="Im Zwischenverdienst" value={k.zwischenverdienst} onChange={(v) => set('zwischenverdienst', v)} />
          <div className="grid grid-cols-[auto_1fr] items-end gap-2">
            <JaNein label="Kinder" value={k.kinder} onChange={(v) => set('kinder', v)} />
            <Zahl label="Anzahl" value={k.kinderAnzahl} onChange={(v) => set('kinderAnzahl', v)} max={20} disabled={!k.kinder} />
          </div>
          <JaNein label="Alleinerziehend" value={k.alleinerziehend} onChange={(v) => set('alleinerziehend', v)} />
          <div className="grid grid-cols-2 gap-2">
            <Auswahl label="Zivilstand" value={k.zivilstand} onChange={(v) => set('zivilstand', v as Kandidat['zivilstand'])} optionen={ZIVILSTAENDE} />
            <Datum label="ab Datum" value={k.zivilstandAb} onChange={(v) => set('zivilstandAb', v)} />
          </div>
          <Text label="Heimatort" value={k.heimatort} onChange={(v) => set('heimatort', v)} maxLength={100} />
        </Raster>
      </Block>

      <Block titel="Einstellungen">
        <Raster spalten={4}>
          <Auswahl label="Sprache Dokumente" value={k.spracheDok} onChange={(v) => set('spracheDok', v as Kandidat['spracheDok'])} optionen={DOK_SPRACHEN} />
          <div className="grid grid-cols-[auto_1fr] items-end gap-2">
            <JaNein label="Internet-Export" value={k.internetExport} onChange={(v) => set('internetExport', v)} />
            <Text label="Export-Nummer" value={k.exportNr} onChange={(v) => set('exportNr', v)} maxLength={40} disabled={!k.internetExport} />
          </div>
          <JaNein label="Mailing erwünscht" value={k.mailing} onChange={(v) => set('mailing', v)} />
          <Auswahl label="Signaturmethode" value={k.signaturmethode} onChange={(v) => set('signaturmethode', v as Kandidat['signaturmethode'])} optionen={SIGNATURMETHODEN} />
          <Text label="Personal-Typ" value={k.personalTyp} onChange={(v) => set('personalTyp', v)} maxLength={60} />
          <Text label="Lohn-Selektion" value={k.lohnSelektion} onChange={(v) => set('lohnSelektion', v)} maxLength={60} />
          <Auswahl label="Lohnabrechnungsversand per" value={k.lohnabrechnungPer} onChange={(v) => set('lohnabrechnungPer', v as Kandidat['lohnabrechnungPer'])} optionen={VERSAND} />
        </Raster>
      </Block>

      <Block titel="Kontakte">
        <ZeilenTabelle<Kontaktangabe>
          titel="Kontakte"
          zeilen={k.kontaktangaben}
          onChange={(z) => set('kontaktangaben', z)}
          spalten={[
            { key: 'art', label: 'Kontaktart', optionen: KONTAKTARTEN, breite: 'w-44' },
            { key: 'kontakt', label: 'Kontakt' },
            { key: 'bemerkung', label: 'Bemerkungen' },
          ]}
          neu={() => ({ art: '', kontakt: '', bemerkung: '' })}
        />
      </Block>

      <Block titel="Mobilität">
        <Raster spalten={2}>
          <Text label="Mobilität" value={k.mobilitaet} onChange={(v) => set('mobilitaet', v)} placeholder="z. B. eigenes Auto, ÖV" />
          <fieldset>
            <legend className="mb-1 text-[12px] font-semibold text-muted">Führerausweis(e)</legend>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {FUEHRERAUSWEISE.map((f) => (
                <label key={f} className="flex items-center gap-1 text-[13px]">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--accent)]"
                    checked={k.fuehrerausweise.includes(f)}
                    onChange={(e) => set('fuehrerausweise', e.target.checked ? FUEHRERAUSWEISE.filter((x) => x === f || k.fuehrerausweise.includes(x)) : k.fuehrerausweise.filter((x) => x !== f))}
                  />
                  {f}
                </label>
              ))}
            </div>
          </fieldset>
        </Raster>
      </Block>

      <Block titel="Verwaltung">
        <Raster spalten={4}>
          <ErfassungMutation d={k} />
          <Berater value={k.beraterId} onChange={(v) => set('beraterId', v)} />
          <Auswahl label="Status" value={k.status} onChange={(v) => set('status', v as Kandidat['status'])} optionen={KANDIDAT_STATUS} leer={null} />
          <Text label="Externe Mitarbeiternr." value={k.externeNr} onChange={(v) => set('externeNr', v)} maxLength={40} />
          <JaNein label="DSG Einwilligung" value={k.dsgEinwilligung} onChange={(v) => set('dsgEinwilligung', v)} />
          <Wert label="DSG Datum / Visum">{k.dsgAm ? `${fmtDatumZeit(k.dsgAm)} / ${k.dsgVisum}` : ''}</Wert>
          <Datum label="Löschfrist" value={k.loeschenAb} onChange={(v) => set('loeschenAb', v)} hinweis="Ab diesem Datum zur Löschung fällig" />
        </Raster>
        <p className="mt-2 text-[12px] text-muted">Ohne DSG Einwilligung wird kein Profil an Kunden versandt. Datum und Visum setzt das System beim Speichern. Ohne Löschfrist setzt das System bei der Erfassung die Standardfrist des Mandanten.</p>
      </Block>
    </>
  );
}
