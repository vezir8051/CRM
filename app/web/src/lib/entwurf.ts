/* Bearbeitungsstand eines Datensatzes: Entwurf, geänderte Felder, Speichern mit Konfliktprüfung */
import { useEffect, useMemo, useState } from 'react';

/** Anzahl Formulare mit ungespeicherten Änderungen */
let offen = 0;
/** Vor dem Wechsel der Ansicht oder des Datensatzes: bei ungespeicherten Änderungen nachfragen */
export const verlassenOk = () => offen === 0 || window.confirm('Ungespeicherte Änderungen verwerfen?');

/** Formular meldet ungespeicherte Änderungen: Warnung beim Schliessen der Seite und beim Wechsel der Ansicht */
export function useVerlassenWarnen(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    offen++;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => {
      offen--;
      window.removeEventListener('beforeunload', h);
    };
  }, [dirty]);
}

const gleich = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** kennung: welcher Datensatz es ist (Standard: Feld «id»). Nur beim gleichen Datensatz bleiben Eingaben über ein Nachladen erhalten. */
export function useEntwurf<T extends object>(original: T | undefined, kennung?: string) {
  const kenn = kennung ?? (original as { id?: string } | undefined)?.id;
  const [entwurf, setEntwurf] = useState<T | undefined>(original);
  const [basis, setBasis] = useState({ original, kenn });
  // Neuer Stand vom Server ersetzt den Entwurf. Gleicher Datensatz neu geladen (z.B. nach Foto-Upload):
  // eigene Eingaben bleiben in den Feldern, die der Server nicht geändert hat.
  if (original !== basis.original) {
    setBasis({ original, kenn });
    const alt = basis.original;
    const behalten = original && alt && entwurf && kenn && kenn === basis.kenn
      ? (Object.keys(entwurf) as (keyof T)[]).filter((k) => !gleich(entwurf[k], alt[k]) && gleich(original[k], alt[k]))
      : [];
    setEntwurf(behalten.length ? { ...original!, ...Object.fromEntries(behalten.map((k) => [k, entwurf![k]])) } : original);
  }
  const geaendert = useMemo(() => {
    if (!entwurf || !original) return {} as Partial<T>;
    const out: Partial<T> = {};
    for (const k of Object.keys(entwurf) as (keyof T)[]) if (!gleich(entwurf[k], original[k])) out[k] = entwurf[k];
    return out;
  }, [entwurf, original]);
  const dirty = Object.keys(geaendert).length > 0;

  useVerlassenWarnen(dirty);

  const set = <K extends keyof T>(k: K, v: T[K]) => setEntwurf((e) => (e ? { ...e, [k]: v } : e));
  // Nach dem Speichern: Eingaben verwerfen, der gespeicherte Stand vom Server gilt
  return { entwurf, set, geaendert, dirty, zuruecksetzen: () => setEntwurf(original) };
}
