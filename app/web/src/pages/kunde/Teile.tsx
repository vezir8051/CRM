/* Kunde › Konditionen, Sonstiges, Faktorzuteilung (Abschnitt 6, Teil 2b) */
import type { z } from 'zod';
import { BETRIEBSGROESSEN, RECHNUNG_RHYTHMUS, VERSANDARTEN, type Faktorgruppe, type FaktorzuteilungFelder, type KonditionenFelder, type SonstigesFelder } from '@crm/shared';
import { Auswahl, Block, Datum, JaNein, Raster, Text, Wert, ZeilenFehler, ZeilenTabelle, Zahl } from '@/components/form';

type Props<T> = { d: T; set: <K extends keyof T & string>(k: K, v: T[K]) => void; fehler: Record<string, string> };

type K = z.infer<typeof KonditionenFelder>;

export function KonditionenForm({ d, set, fehler }: Props<K>) {
  return (
    <>
      <Block titel="Bonität">
        <Raster spalten={4}>
          <JaNein label="Verleih sperren" value={d.verleihGesperrt} onChange={(v) => set('verleihGesperrt', v)} />
          <JaNein label="Vermittlung sperren" value={d.vermittlungGesperrt} onChange={(v) => set('vermittlungGesperrt', v)} />
          <Text label="Auskunft" value={d.auskunft} onChange={(v) => set('auskunft', v)} maxLength={300} />
          <Text label="Kredit" value={d.kredit} onChange={(v) => set('kredit', v)} maxLength={300} />
        </Raster>
      </Block>
      <Block titel="Rechnungsstellung">
        <Raster spalten={3}>
          <Auswahl label="Rhythmus" value={d.rechnungRhythmus} onChange={(v) => set('rechnungRhythmus', v as K['rechnungRhythmus'])} optionen={RECHNUNG_RHYTHMUS} />
          <Text label="Rechnungsart" value={d.rechnungArt} onChange={(v) => set('rechnungArt', v)} maxLength={80} />
          <Text label="Rechnungsmodell" value={d.rechnungModell} onChange={(v) => set('rechnungModell', v)} maxLength={80} />
          <Auswahl label="Versandart" value={d.versandart} onChange={(v) => set('versandart', v as K['versandart'])} optionen={VERSANDARTEN} />
          <Text label="Beilagen" value={d.beilagen} onChange={(v) => set('beilagen', v)} />
          <Zahl label="Kopien" value={d.kopien} onChange={(v) => set('kopien', v)} max={10} />
        </Raster>
      </Block>
      <Block titel="Zahlung">
        <Raster spalten={4}>
          <Zahl label="Zahlungsziel Temporär" einheit="Tage" value={d.zahlungszielTemp} onChange={(v) => set('zahlungszielTemp', v)} max={365} />
          <Text label="Zahlungskonditionen Temporär" value={d.zahlungskondTemp} onChange={(v) => set('zahlungskondTemp', v)} />
          <Zahl label="Zahlungsziel Feststellen" einheit="Tage" value={d.zahlungszielFest} onChange={(v) => set('zahlungszielFest', v)} max={365} />
          <Text label="Zahlungskonditionen Feststellen" value={d.zahlungskondFest} onChange={(v) => set('zahlungskondFest', v)} />
          <Zahl label="Kreditlimite" einheit="CHF" value={d.kreditlimite} onChange={(v) => set('kreditlimite', v)} max={100_000_000} dezimal />
          <JaNein label="Keine Mahnung verschicken" value={d.keineMahnung} onChange={(v) => set('keineMahnung', v)} />
          <JaNein label="MwSt.-befreit" value={d.mwstBefreit} onChange={(v) => set('mwstBefreit', v)} />
          <Text label="UID-Nr." value={d.uid} onChange={(v) => set('uid', v)} maxLength={15} placeholder="CHE-123.456.789" fehler={fehler.uid} />
        </Raster>
      </Block>
      <Block titel="Rapport-Angaben">
        <Raster spalten={4}>
          <Zahl label="Sollarbeitszeit pro Woche" einheit="Std." value={d.sollarbeitszeit} onChange={(v) => set('sollarbeitszeit', v)} max={80} dezimal />
          <Zahl label="Höchstarbeitszeit pro Tag" einheit="Std." value={d.hoechstProTag} onChange={(v) => set('hoechstProTag', v)} max={24} dezimal />
        </Raster>
      </Block>
    </>
  );
}

type S = z.infer<typeof SonstigesFelder> & { agbVisum?: string };

export function SonstigesForm({ d, set }: Props<S>) {
  return (
    <Block titel="Sonstiges">
      <Raster spalten={3}>
        <Text label="Arbeitszeiten" value={d.arbeitszeiten} onChange={(v) => set('arbeitszeiten', v)} maxLength={300} />
        <Text label="Erreichbarkeit" value={d.erreichbarkeit} onChange={(v) => set('erreichbarkeit', v)} maxLength={300} />
        <Zahl label="Anzahl Angestellte" value={d.angestellte} onChange={(v) => set('angestellte', v)} max={1_000_000} />
        <Auswahl label="Betriebsgrösse" value={d.betriebsgroesse} onChange={(v) => set('betriebsgroesse', v as S['betriebsgroesse'])} optionen={BETRIEBSGROESSEN} />
        <div className="grid grid-cols-[1fr_5rem] gap-2">
          <Datum label="AGB erhalten am" value={d.agbDatum} onChange={(v) => set('agbDatum', v)} />
          <Wert label="Visum">{d.agbVisum}</Wert>
        </div>
        <div />
        <JaNein label="Personalkantine" value={d.kantine} onChange={(v) => set('kantine', v)} />
        <JaNein label="Personaltransport" value={d.transport} onChange={(v) => set('transport', v)} />
      </Raster>
    </Block>
  );
}

type F = z.infer<typeof FaktorzuteilungFelder>;

export function FaktorzuteilungForm({ d, set, fehler }: Props<F>) {
  return (
    <Block titel="Faktorgruppen">
      <ZeilenTabelle<Faktorgruppe>
        titel="Faktorgruppen"
        zeilen={d.gruppen}
        onChange={(z) => set('gruppen', z)}
        max={50}
        spalten={[
          { key: 'benutzt', label: 'Benutzt', optionen: ['Ja', 'Nein'], breite: 'w-24' },
          { key: 'nameDe', label: 'Name DE' },
          { key: 'nameFr', label: 'Name FR' },
          { key: 'nameIt', label: 'Name IT' },
          { key: 'lohnart', label: 'Lohnart' },
          { key: 'gegenkonto', label: 'Gegenkonto', breite: 'w-28' },
          { key: 'faktor', label: 'Faktor', breite: 'w-24' },
          { key: 'fix', label: 'Fix Betrag', breite: 'w-28' },
          { key: 'total', label: 'Total Betrag', breite: 'w-28' },
        ]}
        neu={() => ({ benutzt: 'Ja', nameDe: '', nameFr: '', nameIt: '', lohnart: '', gegenkonto: '', faktor: '', fix: '', total: '' })}
      />
      <ZeilenFehler fehler={fehler} name="gruppen" />
      <p className="mt-1 text-[12px] text-muted">Faktoren und Beträge werden pro Kunde erfasst. Es sind keine Werte vorbelegt.</p>
    </Block>
  );
}
