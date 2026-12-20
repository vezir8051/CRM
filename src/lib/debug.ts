/* ============================================================
   Debug-Hilfen: Build-Info, Fehlerprotokoll, Speicherbelegung
   und Prüfung verwaister Verknüpfungen im lokalen Datenbestand.
   Liest nur, verändert keine Daten.
   ============================================================ */
import { clearFiles } from './filestore';
import { create } from 'zustand';
import type { CrmData } from '@/types';

export const BUILD = __BUILD__;

export interface CapturedError {
  ts: string;
  message: string;
  source: string;
}

interface DebugState {
  open: boolean;
  setOpen: (open: boolean) => void;
  errors: CapturedError[];
  clearErrors: () => void;
}

export const useDebug = create<DebugState>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
  errors: [],
  clearErrors: () => set({ errors: [] }),
}));

const MAX_ERRORS = 20;

function pushError(message: string, source: string) {
  const entry = { ts: new Date().toISOString(), message: message.slice(0, 500), source };
  useDebug.setState((s) => ({ errors: [entry, ...s.errors].slice(0, MAX_ERRORS) }));
}

/** Fängt unbehandelte Fehler ab, damit sie im Debug-Menü sichtbar sind */
export function installErrorCapture() {
  window.addEventListener('error', (e) => {
    const where = e.filename ? `${e.filename.split('/').pop()}:${e.lineno}` : 'Fenster';
    pushError(e.message || String(e.error), where);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason as unknown;
    pushError(r instanceof Error ? r.message : String(r), 'Promise');
  });
}

/* ---------- Browser-Speicher ---------- */
export interface StorageEntry {
  key: string;
  bytes: number;
}

/** Alle Schlüssel der App im localStorage (Präfix «persocrm») mit Grösse */
export function storageUsage(): StorageEntry[] {
  const out: StorageEntry[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith('persocrm')) continue;
      out.push({ key, bytes: new Blob([localStorage.getItem(key) ?? '']).size });
    }
  } catch {
    /* Speicher gesperrt (privates Fenster o.ä.) */
  }
  return out.sort((a, b) => b.bytes - a.bytes);
}

export async function clearAppStorage() {
  storageUsage().forEach((e) => localStorage.removeItem(e.key));
  await clearFiles();
}

/** Gespeicherte Schema-Version des Datenbestands (zustand persist) */
export function storedSchemaVersion(key: string): number | null {
  try {
    const v = (JSON.parse(localStorage.getItem(key) ?? 'null') as { version?: unknown } | null)?.version;
    return typeof v === 'number' ? v : null;
  } catch {
    return null;
  }
}

/* ---------- Datenprüfung ---------- */
export interface IntegrityIssue {
  bereich: string;
  ref: string;
  problem: string;
}

/** Findet Verweise auf Datensätze, die es nicht mehr gibt. Gibt nur Nummern/IDs aus, keine Namen. */
export function checkIntegrity(d: CrmData): IntegrityIssue[] {
  const ids = (list: { id: string }[]) => new Set(list.map((x) => x.id));
  const users = ids(d.users);
  const candidates = ids(d.candidates);
  const companies = ids(d.companies);
  const jobs = ids(d.jobs);
  const assignments = ids(d.assignments);
  const invoices = ids(d.invoices);
  const byType = { candidate: candidates, company: companies, job: jobs, assignment: assignments };
  const out: IntegrityIssue[] = [];
  const miss = (set: Set<string>, id: string) => !!id && !set.has(id);
  const add = (bereich: string, ref: string, problem: string) => out.push({ bereich, ref, problem });

  for (const c of d.candidates) if (miss(users, c.betreuerId)) add('Kandidat', c.nr, 'Betreuer fehlt');
  for (const c of d.companies) if (miss(users, c.betreuerId)) add('Unternehmen', c.nr, 'Betreuer fehlt');
  for (const j of d.jobs) {
    if (miss(companies, j.companyId)) add('Vakanz', j.nr, 'Unternehmen fehlt');
    if (miss(users, j.betreuerId)) add('Vakanz', j.nr, 'Betreuer fehlt');
    const firma = d.companies.find((c) => c.id === j.companyId);
    if (firma && j.kontaktId && !firma.kontakte.some((k) => k.id === j.kontaktId)) add('Vakanz', j.nr, 'Kontakt fehlt');
  }
  for (const p of d.placements) {
    if (miss(candidates, p.candidateId)) add('Vermittlung', p.id, 'Kandidat fehlt');
    if (miss(jobs, p.jobId)) add('Vermittlung', p.id, 'Vakanz fehlt');
  }
  for (const a of d.assignments) {
    if (miss(candidates, a.candidateId)) add('Einsatz', a.nr, 'Kandidat fehlt');
    if (miss(companies, a.companyId)) add('Einsatz', a.nr, 'Unternehmen fehlt');
    if (miss(jobs, a.jobId)) add('Einsatz', a.nr, 'Vakanz fehlt');
  }
  for (const t of d.timesheets) {
    if (miss(assignments, t.assignmentId)) add('Rapport', `${t.woche} (${t.id})`, 'Einsatz fehlt');
    if (miss(invoices, t.invoiceId)) add('Rapport', `${t.woche} (${t.id})`, 'Rechnung fehlt');
  }
  for (const i of d.invoices) if (miss(companies, i.companyId)) add('Rechnung', i.nr, 'Unternehmen fehlt');
  for (const a of d.activities) {
    if (a.bezug && miss(byType[a.bezug.typ], a.bezug.id)) add('Aktivität', a.id, 'Bezug fehlt');
    if (a.userId !== 'system' && miss(users, a.userId)) add('Aktivität', a.id, 'Benutzer fehlt');
  }
  return out;
}
