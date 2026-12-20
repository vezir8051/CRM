/* Hinweis zu Spesen und Abzügen bei Temporäreinsätzen, abhängig vom Beruf.
   Werte aus src/domain/gav.ts (Recherche 19.12.2026, nicht freigegeben). */
import { useState } from 'react';
import { aktuelleRegeln, GAV_PV, gavForBeruf, type GavRegel } from '@/domain/gav';
import { fmtDate, todayISO } from '@/domain/format';

export function GavHint({ beruf, temporaer }: { beruf: string; temporaer: boolean }) {
  const [pvOpen, setPvOpen] = useState(false);
  const gav = gavForBeruf(beruf);
  if (!beruf.trim() || (!gav && !temporaer)) return null;
  const today = todayISO();
  const laeuftAus = gav && gav.aveBis <= addYear(today);

  return (
    <div className="rounded-lg border border-line bg-surface-2 px-3.5 py-3 text-[13px]">
      {gav ? (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <strong>Bei Temporäreinsatz: {gav.name}</strong>
            <span className={laeuftAus ? 'text-[12px] font-semibold text-amber-700 dark:text-amber-300' : 'text-[12px] text-muted'}>
              allgemeinverbindlich bis {fmtDate(gav.aveBis)}
            </span>
          </div>
          <p className="mt-0.5 text-[12px] text-muted">
            {gav.gebiet}. Branche aus dem Beruf vorgeschlagen; massgebend ist der GAV des Einsatzbetriebs.
          </p>
          <Liste titel="Spesen" regeln={gav.spesen} today={today} />
          {gav.abzuege.length > 0 && <Liste titel="Zusätzliche Abzüge Arbeitnehmende" regeln={gav.abzuege} today={today} />}
          {gav.hinweis && <p className="mt-2 text-[12.5px] text-amber-800 dark:text-amber-200">{gav.hinweis}</p>}
        </>
      ) : (
        <strong>Bei Temporäreinsatz: kein Branchen-GAV für diesen Beruf hinterlegt</strong>
      )}

      {gav && !pvOpen ? (
        <button type="button" className="mt-2 text-[12.5px] font-semibold text-brand hover:underline" onClick={() => setPvOpen(true)}>
          GAV Personalverleih (BVG, Berufsbeitrag) anzeigen
        </button>
      ) : (
        <Liste titel="Immer: GAV Personalverleih" regeln={GAV_PV} today={today} />
      )}

      <p className="mt-2.5 border-t border-line pt-2 text-[11.5px] text-muted">
        Arbeitsmaterial aus der Recherche vom 19.12.2026, noch nicht von einer Lohnfachperson freigegeben. Vor dem Einsatz prüfen.
      </p>
    </div>
  );
}

function Liste({ titel, regeln, today }: { titel: string; regeln: GavRegel[]; today: string }) {
  const rows = aktuelleRegeln(regeln, today);
  if (!rows.length) return null;
  return (
    <div className="mt-2.5">
      <div className="mb-1 text-[12px] font-semibold text-muted">{titel}</div>
      <ul className="space-y-1">
        {rows.map(({ regel, kuenftig }) => (
          <li key={regel.text} className="flex gap-2">
            <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-subtle" />
            <span className="min-w-0">
              {kuenftig && <strong className="font-semibold">Ab {fmtDate(regel.ab!)}: </strong>}
              {regel.text}
              {regel.offen && <span className="text-amber-700 dark:text-amber-300"> (Anwendung offen)</span>}
              <span className="text-[11.5px] text-subtle"> · {regel.quelle}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function addYear(iso: string) {
  return `${Number(iso.slice(0, 4)) + 1}${iso.slice(4)}`;
}
