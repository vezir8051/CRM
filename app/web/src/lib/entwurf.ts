/* Bearbeitungsstand eines Datensatzes: Entwurf, geänderte Felder, Speichern mit Konfliktprüfung */
import { useEffect, useMemo, useState } from 'react';
import type { z } from 'zod';
import type { Meldung } from '@/components/WorkArea';
import { istKonflikt } from './daten';

/** Entwurf im Browser prüfen. tief: Fehler pro Pfad («berufe.0.beruf»), sonst pro Feld */
export function pruefe(schema: z.ZodObject, entwurf: object | undefined, tief = false) {
  const p = entwurf ? schema.safeParse(entwurf) : null;
  const fehler: Record<string, string> = {};
  if (p && !p.success) for (const i of p.error.issues) fehler[tief ? i.path.join('.') : String(i.path[0])] ??= i.message;
  return { daten: p?.success ? (p.data as Record<string, unknown>) : null, fehler, pruefen: { art: 'fehler', text: `Bitte prüfen: ${Object.values(fehler)[0]}` } as Meldung };
}

/** Nur die geänderten Felder des Schemas (für eine Änderung) */
export const geaenderteFelder = (schema: z.ZodObject, geaendert: object, daten: Record<string, unknown>) =>
  Object.fromEntries(Object.keys(geaendert).filter((k) => k in schema.shape).map((k) => [k, daten[k]]));

/** Meldung nach einem Fehler beim Speichern; bei einem Konflikt mit «Neu laden» */
export const speicherFehler = (err: Error, was: string, neuLaden: () => void): Meldung =>
  istKonflikt(err)
    ? { art: 'fehler', text: `Jemand hat ${was} inzwischen geändert. Ihre Änderungen sind noch nicht gespeichert.`, aktion: { label: 'Neu laden', onClick: neuLaden } }
    : { art: 'fehler', text: err.message };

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
