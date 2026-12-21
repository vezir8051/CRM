/* Bearbeitungsstand eines Datensatzes: Entwurf, geänderte Felder, Speichern mit Konfliktprüfung */
import { useEffect, useMemo, useState } from 'react';

export function useEntwurf<T extends object>(original: T | undefined) {
  const [entwurf, setEntwurf] = useState<T | undefined>(original);
  const [basis, setBasis] = useState(original);
  // Neuer Stand vom Server (anderer Datensatz oder nach dem Speichern) ersetzt den Entwurf
  if (original !== basis) {
    setBasis(original);
    setEntwurf(original);
  }
  const geaendert = useMemo(() => {
    if (!entwurf || !original) return {} as Partial<T>;
    const out: Partial<T> = {};
    for (const k of Object.keys(entwurf) as (keyof T)[]) if (JSON.stringify(entwurf[k]) !== JSON.stringify(original[k])) out[k] = entwurf[k];
    return out;
  }, [entwurf, original]);
  const dirty = Object.keys(geaendert).length > 0;

  // Warnung beim Verlassen der Seite mit ungespeicherten Änderungen
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const set = <K extends keyof T>(k: K, v: T[K]) => setEntwurf((e) => (e ? { ...e, [k]: v } : e));
  return { entwurf, set, geaendert, dirty, zuruecksetzen: () => setEntwurf(original) };
}
