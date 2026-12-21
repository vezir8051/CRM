/* Kunde › Profil: Reiter Umsatz | Kontoauszug | Offene Posten | Gesuchte Berufe | Bonität.
   Die Zahlen kommen aus Faktura und Vakanzen (spätere Schritte); hier nur die Struktur ohne erfundene Werte. */
import { useState } from 'react';
import { cn, Reiter } from '@/components/ui';
import { Leer } from '@/components/WorkArea';

const REITER = [
  ['umsatz', 'Umsatz', ['Jahr', 'Verleih', 'Vermittlung', 'Divers', 'Total'], 'Noch keine Fakturen. Umsatz pro Jahr (alle Beträge exkl. MwSt.) erscheint mit Faktura.'],
  ['konto', 'Kontoauszug', ['Datum', 'Beleg', 'Text', 'Soll', 'Haben', 'Saldo'], 'Noch keine Buchungen. Der Kontoauszug erscheint mit Faktura.'],
  ['op', 'Offene Posten', ['Faktura-Nr.', 'Datum', 'Fällig', 'Betrag', 'Offen', 'Mahnstufe'], 'Keine offenen Posten.'],
  ['berufe', 'Gesuchte Berufe', ['Beruf', 'Vakanz', 'Seit'], 'Gesuchte Berufe kommen aus den Vakanzen (Schritt 4).'],
  ['bonitaet', 'Bonität', ['Datum', 'Auskunft', 'Kredit', 'Visum'], 'Keine Bonitätsangaben. Sie werden unter Konditionen erfasst.'],
] as const;

export function KundeProfilAnsicht() {
  const [tab, setTab] = useState<(typeof REITER)[number][0]>('umsatz');
  const r = REITER.find((x) => x[0] === tab)!;
  return (
    <>
      <Reiter reiter={REITER} wert={tab} onChange={setTab} className="overflow-x-auto" knopf="shrink-0 whitespace-nowrap" />
      <div role="tabpanel" className="overflow-x-auto rounded-ui border border-line bg-surface">
        <table className="w-full text-[13px]">
          <caption className="sr-only">{r[1]}</caption>
          <thead className="bg-surface-2 text-left text-[12px] text-muted">
            <tr>
              {r[2].map((h, i) => (
                <th key={h} scope="col" className={cn('px-3 py-2 font-semibold', i > 0 && tab === 'umsatz' && 'text-right')}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-line">
              <td colSpan={r[2].length}>
                <Leer>{r[3]}</Leer>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}
