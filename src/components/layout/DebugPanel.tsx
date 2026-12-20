/* ============================================================
   Debug-Menü (Ctrl/Cmd + Alt + D, «?debug» in der Adresse oder
   über die Command Palette). Seitenleiste ohne Abdunkelung, damit
   die App daneben bedienbar bleibt und die Zahlen live mitlaufen.
   Zeigt nur technische Angaben dieses Browsers.
   ============================================================ */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router';
import { Bug, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { BUILD, checkIntegrity, clearAppStorage, storageUsage, storedSchemaVersion, useDebug } from '@/lib/debug';
import { getAiConfig, testAiConnection, useAiAvailability } from '@/lib/ai';
import { downloadFile } from '@/lib/download';
import { fmtDateTime, todayISO } from '@/domain/format';
import { ROLE_LABELS } from '@/domain/constants';
import { STORAGE_KEY, useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { confirmDialog, toast, useUi } from '@/store/ui';
import { Button, IconButton, Kbd } from '@/components/ui';

const STORAGE_LIMIT = 5 * 1024 * 1024;
const ENV_LABEL: Record<string, string> = { production: 'Produktion', preview: 'Vorschau', development: 'Entwicklung', lokal: 'Lokal' };

export function DebugPanel() {
  const open = useDebug((s) => s.open);
  const setOpen = useDebug((s) => s.setOpen);
  const { search } = useLocation();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && (e.ctrlKey || e.metaKey) && e.code === 'KeyD') {
        e.preventDefault();
        setOpen(!useDebug.getState().open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setOpen]);

  useEffect(() => {
    if (new URLSearchParams(search).has('debug')) setOpen(true);
  }, [search, setOpen]);

  if (!open) return null;
  return createPortal(<DebugDrawer onClose={() => setOpen(false)} />, document.body);
}

function DebugDrawer({ onClose }: { onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const data = useData();
  const user = useCurrentUser();
  const theme = useUi((s) => s.theme);
  const errors = useDebug((s) => s.errors);
  const clearErrors = useDebug((s) => s.clearErrors);
  const ai = useAiAvailability();
  const [aiTest, setAiTest] = useState<{ busy: boolean; text: string; ok?: boolean }>({ busy: false, text: '' });
  const [viewport, setViewport] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const isAdmin = user?.rolle === 'admin';

  useEffect(() => {
    panelRef.current?.focus();
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    // Esc schliesst nur, wenn der Fokus in der Leiste liegt (andere Dialoge behalten ihr Esc)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && panelRef.current?.contains(document.activeElement)) onClose();
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const counts = useMemo(
    () => [
      ['Benutzer', data.users.length],
      ['Kandidaten', data.candidates.length],
      ['Dokumente', data.candidates.reduce((n, c) => n + c.dokumente.length, 0)],
      ['Unternehmen', data.companies.length],
      ['Kontakte', data.companies.reduce((n, c) => n + c.kontakte.length, 0)],
      ['Vakanzen', data.jobs.length],
      ['Vermittlungen', data.placements.length],
      ['Einsätze', data.assignments.length],
      ['Rapporte', data.timesheets.length],
      ['Rechnungen', data.invoices.length],
      ['Aktivitäten', data.activities.length],
      ['Protokoll', data.audit.length],
    ] as const,
    [data],
  );
  const issues = useMemo(() => checkIntegrity(data), [data]);
  // Neu messen, sobald sich der Datenbestand ändert (persist schreibt synchron)
  const storage = useMemo(() => storageUsage(), [data]);
  const storageTotal = storage.reduce((n, e) => n + e.bytes, 0);
  const storagePct = Math.min(100, (storageTotal / STORAGE_LIMIT) * 100);
  const schema = storedSchemaVersion(STORAGE_KEY);
  const aiCfg = getAiConfig();
  const dpr = window.devicePixelRatio || 1;

  const report = () => ({
    erstellt: new Date().toISOString(),
    build: BUILD,
    route: location.pathname + location.search,
    viewport: `${viewport.w}x${viewport.h} @${dpr}x`,
    darstellung: theme,
    online: navigator.onLine,
    browser: navigator.userAgent,
    rolle: user?.rolle ?? null,
    speicherschema: schema,
    datenbestand: Object.fromEntries(counts),
    speicher: storage.map((e) => ({ key: e.key, kb: Math.round(e.bytes / 102.4) / 10 })),
    datenpruefung: issues,
    ki: {
      erreichbar: ai.status.reachable,
      serverSchluessel: ai.status.serverKey,
      tokenNoetig: ai.status.tokenRequired,
      weg: ai.via,
      modell: aiCfg.model,
      eigenerSchluessel: !!aiCfg.apiKey,
    },
    fehler: errors,
  });

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(report(), null, 2));
      toast.success('Debug-Bericht kopiert');
    } catch {
      toast.error('Kopieren nicht möglich. Bitte «Bericht herunterladen» verwenden.');
    }
  };

  const downloadReport = () => downloadFile(`persocrm-debug-${todayISO()}.json`, JSON.stringify(report(), null, 2), 'application/json');

  const runAiTest = async () => {
    setAiTest({ busy: true, text: '' });
    const r = await testAiConnection();
    setAiTest(r.ok ? { busy: false, ok: true, text: `Antwort von ${r.model}` } : { busy: false, ok: false, text: r.error });
  };

  const doReset = async () => {
    if (!(await confirmDialog({ title: 'Demodaten laden', message: 'Alle Daten in diesem Browser werden durch die Demodaten ersetzt.', confirmLabel: 'Demodaten laden', tone: 'danger' }))) return;
    const restore = data.snapshot();
    data.resetDemo();
    toast.undo('Demodaten geladen', restore);
  };

  const doClear = async () => {
    if (!(await confirmDialog({ title: 'Browser-Speicher leeren', message: 'Alle PersoCRM-Daten in diesem Browser werden gelöscht, auch Anmeldung und KI-Einstellungen. Auch gespeicherte Dateien und die Kurzprofil-Vorlage werden gelöscht. Die Seite lädt danach mit den Demodaten neu.', confirmLabel: 'Speicher leeren', tone: 'danger' }))) return;
    await clearAppStorage();
    window.location.reload();
  };

  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      role="complementary"
      aria-label="Debug-Menü"
      className="no-print fixed inset-y-0 right-0 z-90 flex w-full max-w-[420px] flex-col border-l border-line bg-surface shadow-pop outline-hidden animate-fade-in"
    >
      <div className="flex items-center gap-2.5 border-b border-line px-5 py-3.5">
        <Bug size={17} className="text-brand" />
        <div className="min-w-0">
          <h2 className="text-[15px] font-bold">Debug-Menü</h2>
          <p className="flex items-center gap-1 text-[12px] text-muted">
            Nur dieser Browser · <Kbd>Ctrl</Kbd>
            <Kbd>Alt</Kbd>
            <Kbd>D</Kbd>
          </p>
        </div>
        <IconButton label="Debug-Menü schliessen" className="ml-auto -mr-1" onClick={onClose}>
          <X size={18} />
        </IconButton>
      </div>

      <div className="flex-1 overflow-y-auto">
        <Section title="Build und Umgebung">
          <Rows>
            <Row k="Version" v={BUILD.version || '–'} />
            <Row k="Commit" v={<span className="font-mono">{BUILD.commit || 'unbekannt'}</span>} />
            {BUILD.branch && <Row k="Branch" v={<span className="font-mono text-[12px]">{BUILD.branch}</span>} />}
            <Row k="Gebaut" v={fmtDateTime(BUILD.time)} />
            <Row k="Umgebung" v={ENV_LABEL[BUILD.env] ?? BUILD.env} />
            <Row k="Seite" v={<span className="font-mono text-[12px]">{location.pathname + location.search}</span>} />
            <Row k="Fenster" v={`${viewport.w} × ${viewport.h} px · ${dpr}x`} />
            <Row k="Darstellung" v={theme === 'system' ? `System (${document.documentElement.classList.contains('dark') ? 'dunkel' : 'hell'})` : theme === 'dark' ? 'Dunkel' : 'Hell'} />
            <Row k="Angemeldet" v={user ? `${user.username} · ${ROLE_LABELS[user.rolle] ?? user.rolle}` : 'niemand'} />
            <Row k="Netz" v={navigator.onLine ? 'online' : 'offline'} />
          </Rows>
        </Section>

        <Section title="Datenbestand" aside={`Schema v${schema ?? '–'}`}>
          <dl className="grid grid-cols-2 gap-x-6">
            {counts.map(([label, n]) => (
              <Row key={label} k={label} v={n.toLocaleString('de-CH')} />
            ))}
          </dl>
        </Section>

        <Section title="Browser-Speicher" aside={`${kb(storageTotal)} von ca. 5 MB`}>
          <div className="mb-2.5 h-1.5 overflow-hidden rounded-full bg-surface-2" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(storagePct)} aria-label="Speicherbelegung">
            <div className={cn('h-full rounded-full', storagePct > 80 ? 'bg-amber-500' : 'bg-brand')} style={{ width: `${Math.max(storagePct, 1)}%` }} />
          </div>
          {storage.length ? (
            <Rows>
              {storage.map((e) => (
                <Row key={e.key} k={<span className="font-mono text-[12px]">{e.key}</span>} v={kb(e.bytes)} />
              ))}
            </Rows>
          ) : (
            <p className="text-[13px] text-muted">Kein Eintrag gespeichert.</p>
          )}
        </Section>

        <Section title="Datenprüfung" aside={issues.length ? `${issues.length} Befund${issues.length === 1 ? '' : 'e'}` : undefined}>
          {issues.length === 0 ? (
            <p className="text-[13px] text-muted">Keine verwaisten Verknüpfungen gefunden.</p>
          ) : (
            <ul className="max-h-44 divide-y divide-line overflow-y-auto rounded-lg border border-line text-[12.5px]">
              {issues.map((i, idx) => (
                <li key={idx} className="flex gap-2 px-3 py-1.5">
                  <span className="w-24 shrink-0 text-muted">{i.bereich}</span>
                  <span className="min-w-0 flex-1 truncate font-mono">{i.ref}</span>
                  <span className="shrink-0 text-red-700 dark:text-red-300">{i.problem}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="KI-Anbindung">
          <Rows>
            <Row k="Endpunkt /api/ai" v={ai.loading ? 'prüfe…' : ai.status.reachable ? 'erreichbar' : 'nicht erreichbar'} />
            <Row k="Schlüssel auf Server" v={ai.status.serverKey ? 'ja' : 'nein'} />
            <Row k="Zugangstoken nötig" v={ai.status.tokenRequired ? 'ja' : 'nein'} />
            <Row k="Eigener Schlüssel" v={aiCfg.apiKey ? 'hinterlegt' : 'nein'} />
            <Row k="Modell" v={<span className="font-mono text-[12px]">{aiCfg.model}</span>} />
            <Row k="Aktiv über" v={ai.via === 'server' ? 'Server' : ai.via === 'eigener-schluessel' ? 'eigenen Schlüssel' : 'lokale Logik (ohne KI)'} />
          </Rows>
          <div className="mt-2.5 flex items-center gap-2.5">
            <Button size="sm" onClick={runAiTest} loading={aiTest.busy} disabled={!ai.available}>
              Verbindung testen
            </Button>
            {aiTest.text && <span className={cn('min-w-0 text-[12.5px]', aiTest.ok ? 'text-green-700 dark:text-green-300' : 'text-red-700 dark:text-red-300')}>{aiTest.text}</span>}
          </div>
        </Section>

        <Section title="Fehlerprotokoll" aside={errors.length ? `${errors.length}` : undefined}>
          {errors.length === 0 ? (
            <p className="text-[13px] text-muted">Seit dem Laden der Seite keine unbehandelten Fehler.</p>
          ) : (
            <ul className="max-h-48 divide-y divide-line overflow-y-auto rounded-lg border border-line text-[12.5px]">
              {errors.map((e, idx) => (
                <li key={idx} className="px-3 py-1.5">
                  <div className="flex gap-2 text-[11.5px] text-muted">
                    <span className="tabular-nums">{e.ts.slice(11, 19)}</span>
                    <span className="truncate font-mono">{e.source}</span>
                  </div>
                  <div className="break-words">{e.message}</div>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2.5 flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => window.setTimeout(() => { throw new Error('Testfehler aus dem Debug-Menü'); })}>
              Testfehler auslösen
            </Button>
            {errors.length > 0 && (
              <Button size="sm" variant="ghost" onClick={clearErrors}>
                Leeren
              </Button>
            )}
          </div>
        </Section>

        <Section title="Aktionen">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" onClick={copyReport}>
              Bericht kopieren
            </Button>
            <Button size="sm" onClick={downloadReport}>
              Bericht herunterladen
            </Button>
            <Button size="sm" onClick={() => downloadFile(`persocrm-backup-${todayISO()}.json`, JSON.stringify(data.exportData(), null, 2), 'application/json')}>
              Datensicherung
            </Button>
          </div>
          <p className="mt-2 text-[12px] text-muted">Der Bericht enthält Version, Anzahlen, Speicher, Befunde mit Nummern und Fehlermeldungen, aber keine Datensätze.</p>
          {isAdmin ? (
            <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
              <Button size="sm" variant="danger" onClick={doReset}>
                Demodaten laden
              </Button>
              <Button size="sm" variant="danger" onClick={doClear}>
                Browser-Speicher leeren
              </Button>
            </div>
          ) : (
            <p className="mt-2 text-[12px] text-muted">Zurücksetzen und Leeren nur für Administratoren.</p>
          )}
        </Section>
      </div>
    </div>
  );
}

function kb(bytes: number) {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toLocaleString('de-CH', { maximumFractionDigits: 1 })} KB`;
}

function Section({ title, aside, children }: { title: string; aside?: string; children: ReactNode }) {
  return (
    <section className="border-b border-line px-5 py-4 last:border-b-0">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="text-[13.5px] font-bold">{title}</h3>
        {aside && <span className="text-[12px] tabular-nums text-muted">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

function Rows({ children }: { children: ReactNode }) {
  return <dl>{children}</dl>;
}

function Row({ k, v }: { k: ReactNode; v: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-[3px] text-[13px]">
      <dt className="shrink-0 text-muted">{k}</dt>
      <dd className="min-w-0 truncate text-right font-medium tabular-nums">{v}</dd>
    </div>
  );
}
