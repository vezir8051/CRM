/* ============================================================
   Ablage von Originaldateien (Lebenslauf, Zeugnisse, Vorlage)
   in IndexedDB dieses Browsers. localStorage ist mit ca. 5 MB
   zu klein für PDF-Dateien.
   Gelöscht wird mit dem Dokument bzw. dem Kandidaten.
   ============================================================ */

const DB_NAME = 'persocrm-files';
const STORE = 'files';

export interface StoredFile {
  name: string;
  type: string;
  blob: Blob;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).finally(() => db.close());
}

export async function putFile(id: string, file: File | Blob, name?: string): Promise<boolean> {
  try {
    const entry: StoredFile = { name: name ?? (file as File).name ?? 'datei', type: file.type || 'application/octet-stream', blob: file };
    await tx('readwrite', (s) => s.put(entry, id));
    return true;
  } catch {
    return false;
  }
}

export async function getFile(id: string): Promise<StoredFile | null> {
  try {
    return ((await tx('readonly', (s) => s.get(id))) as StoredFile | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function deleteFiles(ids: string[]): Promise<void> {
  try {
    for (const id of ids) await tx('readwrite', (s) => s.delete(id));
  } catch {
    /* nicht vorhanden */
  }
}

/** Entfernt alle Dateien ausser den gültigen IDs und der Vorlage */
export async function pruneFiles(valid: Set<string>): Promise<number> {
  try {
    const keys = (await tx('readonly', (s) => s.getAllKeys())) as string[];
    const weg = keys.filter((k) => k !== TEMPLATE_FILE_ID && !valid.has(k));
    if (weg.length) await deleteFiles(weg);
    return weg.length;
  } catch {
    return 0;
  }
}

export async function clearFiles(): Promise<void> {
  try {
    await tx('readwrite', (s) => s.clear());
  } catch {
    /* IndexedDB nicht verfügbar */
  }
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const TEMPLATE_FILE_ID = 'vorlage-kurzprofil';
