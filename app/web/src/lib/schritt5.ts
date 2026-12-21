/* Hilfen für Verleih, Vermittlung und Korrespondenz (Schritt 5) */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { DokumentZeile, Vorlage } from '@crm/shared';
import { api, ApiError } from './api';
import { useMe } from './session';

const CHF = new Intl.NumberFormat('de-CH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const chf = (x: number | null | undefined) => (x === null || x === undefined ? '' : CHF.format(x));

export const useFilialen = () => useQuery({ queryKey: ['filialen'], queryFn: () => api<{ id: string; name: string }[]>('/filialen'), staleTime: 300_000 });

/** History-Listen: Einträge des aktiven Kandidaten, des aktiven Kunden oder alle */
export function useBezugFilter() {
  const { data: me } = useMe();
  const [bezug, setBezug] = useState<'kandidat' | 'kunde' | 'alle'>(me?.prefs.aktiverKandidatId ? 'kandidat' : 'alle');
  const id = bezug === 'kandidat' ? me?.prefs.aktiverKandidatId : bezug === 'kunde' ? me?.prefs.aktiverKundeId : null;
  return { bezug, setBezug, filter: bezug === 'alle' ? '' : `${bezug}=${id ?? ''}`, aktivFehlt: bezug !== 'alle' && !id };
}

/** Dokumente nach Bezug (leer = alle sichtbaren) */
export function useDokumente(filter: { kandidat?: string | null; kunde?: string | null; einsatz?: string | null; festvermittlung?: string | null }, enabled = true) {
  const p = new URLSearchParams(Object.entries(filter).filter((e): e is [string, string] => !!e[1]));
  return useQuery({ queryKey: ['dokumente', p.toString()], queryFn: () => api<DokumentZeile[]>(`/dokumente?${p}`), enabled });
}

/** Dokument im neuen Fenster öffnen (Zugriff wird protokolliert) */
export const dokumentOeffnen = (id: string) => window.open(`/api/dokument/${id}/datei`, '_blank', 'noopener');

/** Zusatzdokument (PDF, JPEG, PNG bis 5 MB) zum Einsatz hochladen */
export const zusatzHochladen = (einsatzId: string, datei: File) => hochladen<DokumentZeile>(`/einsatz/${einsatzId}/dokumente`, 'POST', datei, datei.type || 'application/octet-stream');

/** Word-Vorlage neu hochladen oder die Datei einer bestehenden Vorlage ersetzen */
export const vorlageHochladen = (datei: File, id?: string) =>
  hochladen<Vorlage>(id ? `/vorlage/${id}/datei` : '/vorlagen/datei', id ? 'PUT' : 'POST', datei, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');

async function hochladen<T>(pfad: string, method: 'POST' | 'PUT', datei: File, typ: string): Promise<T> {
  if (datei.size > 5 * 1024 * 1024) throw new ApiError(413, 'Datei zu gross: höchstens 5 MB.');
  const res = await fetch(`/api${pfad}`, {
    method,
    credentials: 'same-origin',
    headers: { 'x-requested-with': 'crm', 'content-type': typ, 'x-dateiname': encodeURIComponent(datei.name) },
    body: datei,
  });
  if (!res.ok) {
    const p = (await res.json().catch(() => ({}))) as { title?: string; detail?: string };
    throw new ApiError(res.status, [p.title, p.detail].filter(Boolean).join(': ') || `Fehler ${res.status}`);
  }
  return res.json() as Promise<T>;
}

/** Zahl aus Eingabefeld (leer oder keine Zahl = null); Komma und Tausender-Apostroph sind erlaubt */
export const zahl = (s: string): number | null => {
  const t = s.replace(/['’\s]/g, '').replace(',', '.');
  return t === '' || !Number.isFinite(Number(t)) ? null : Number(t);
};
