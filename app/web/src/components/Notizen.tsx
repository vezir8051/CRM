/* Test-Notizen: Pins auf der Seite, nur in der Demo (Build mit VITE_NOTIZEN=1).
   Gespeichert im Browser (localStorage), als Text kopierbar. Kein Teil des CRM. */
import { useCallback, useEffect, useState, type MouseEvent, type WheelEvent } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router';
import { MapPin, X } from 'lucide-react';
import { Button, cn, IconButton } from '@/components/ui';
import { useMe } from '@/lib/session';

interface Notiz {
  id: string;
  text: string;
  seite: string; // Pfad ohne Datensatz-IDs
  ansicht: string;
  bereich: string;
  element: string;
  benutzer: string;
  fenster: string;
  selektor: string;
  tag: string;
  inhalt: string;
  fx: number;
  fy: number;
}
type Stelle = Omit<Notiz, 'id' | 'text'>;
type Formular = { stelle: Stelle; id?: string; text: string };

const KEY = 'rapport-notizen';
const laden = (): Notiz[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Notiz[];
  } catch {
    return [];
  }
};
const kurz = (s: string | null | undefined, n = 60) => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};
const UUID = /[0-9a-f]{8}-[0-9a-f-]{27}/gi;

/** Pfad im Seitenbaum. IDs aus React sind nicht stabil, darum nur Position. */
function selektorVon(el: Element): string {
  const teile: string[] = [];
  let e: Element | null = el;
  while (e && e !== document.body) {
    if (e.tagName === 'DIALOG') {
      teile.unshift('dialog[open]');
      break;
    }
    const gleich: Element[] = [...(e.parentElement?.children ?? [])].filter((c) => c.tagName === e!.tagName);
    teile.unshift(`${e.tagName.toLowerCase()}:nth-of-type(${gleich.indexOf(e) + 1})`);
    e = e.parentElement;
  }
  return teile.join(' > ');
}

const finden = (n: Stelle): HTMLElement | null => {
  const el = document.querySelector<HTMLElement>(n.selektor);
  return el && el.tagName === n.tag && kurz(el.textContent) === n.inhalt ? el : null;
};

function beschreiben(el: HTMLElement): string {
  if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
    return `Feld «${kurz(el.labels?.[0]?.textContent || el.getAttribute('aria-label') || el.getAttribute('placeholder')) || 'ohne Namen'}»`;
  }
  const art = el.closest('button') ? 'Knopf' : el.closest('a') ? 'Link' : el.closest('th') ? 'Spalte' : el.closest('td') ? 'Tabellenzelle' : el.closest('label') ? 'Feldname' : 'Stelle';
  const ziel = el.closest<HTMLElement>('button, a, th, td, label') ?? el;
  return `${art} «${kurz(ziel.getAttribute('aria-label') || ziel.textContent) || 'leer'}»`;
}

/** Element unter der Maus, ohne die Notiz-Oberfläche selbst */
function unterMaus(x: number, y: number): HTMLElement | null {
  const e = document.elementsFromPoint(x, y).find((t) => !t.closest('[data-notizen]'));
  return e ? (e instanceof HTMLElement ? e : e.closest<HTMLElement>('button, a, div, span')) : null;
}

/** Offener Dialog oder Seite: ein modaler Dialog sperrt alles ausserhalb, darum zieht die Oberfläche in ihn um */
const ebene = () => [...document.querySelectorAll<HTMLElement>('dialog[open]')].at(-1) ?? document.body;

export default function Notizen() {
  const loc = useLocation();
  const me = useMe();
  const seite = (loc.pathname + loc.search).replace(UUID, '…');
  const [liste, setListe] = useState<Notiz[]>(laden);
  const [setzen, setSetzen] = useState(false);
  const [offen, setOffen] = useState(false);
  const [form, setForm] = useState<Formular | null>(null);
  const [rahmen, setRahmen] = useState<DOMRect | null>(null);
  const [orte, setOrte] = useState<Record<string, [number, number]>>({});
  const [ziel, setZiel] = useState<HTMLElement>(() => ebene());
  const [meldung, setMeldung] = useState('');
  const [handtext, setHandtext] = useState('');

  const speichern = (neu: Notiz[]) => {
    setListe(neu);
    setHandtext('');
    try {
      localStorage.setItem(KEY, JSON.stringify(neu));
      setMeldung('');
    } catch {
      setMeldung('Der Browser speichert die Notizen nicht. Bitte vor dem Schliessen kopieren.');
    }
  };

  // Pins ihrem Element nachführen (Scrollen, Laden, Ansichtswechsel, Dialoge)
  const messen = useCallback(() => {
    setZiel(ebene());
    const neu: Record<string, [number, number]> = {};
    for (const n of liste) {
      const el = n.seite === seite ? finden(n) : null;
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const x = r.left + r.width * n.fx;
      const y = r.top + r.height * n.fy;
      // weggescrollt oder von einem Dialog verdeckt: nicht zeigen
      if (document.elementsFromPoint(x, y).some((e) => e === el || e === el.parentElement || el.contains(e))) neu[n.id] = [Math.round(x), Math.round(y)];
    }
    setOrte((alt) => (JSON.stringify(alt) === JSON.stringify(neu) ? alt : neu));
  }, [liste, seite]);
  useEffect(() => {
    messen();
    const t = setInterval(messen, 300);
    document.addEventListener('scroll', messen, true);
    window.addEventListener('resize', messen);
    return () => {
      clearInterval(t);
      document.removeEventListener('scroll', messen, true);
      window.removeEventListener('resize', messen);
    };
  }, [messen]);

  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setForm(null);
        setSetzen((s) => !s);
      } else if (e.key === 'Escape' && (setzen || form)) {
        e.preventDefault();
        e.stopPropagation();
        setSetzen(false);
        setForm(null);
      }
    };
    document.addEventListener('keydown', taste, true);
    return () => document.removeEventListener('keydown', taste, true);
  }, [setzen, form]);

  const klick = (e: MouseEvent) => {
    const el = unterMaus(e.clientX, e.clientY);
    setSetzen(false);
    setRahmen(null);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const dialog = el.closest('dialog');
    const block = el.closest('section, fieldset');
    setForm({
      text: '',
      stelle: {
        seite,
        ansicht: kurz(dialog ? `Dialog ${dialog.querySelector('h2')?.textContent ?? ''}` : document.querySelector('#arbeitsbereich .bg-accent')?.textContent, 90),
        bereich: el.closest('aside') ? 'Liste links' : el.closest('header') ? 'Menü oben' : el.closest('footer') ? 'Fusszeile' : kurz(block?.querySelector('h2, h3, legend')?.textContent),
        element: beschreiben(el),
        benutzer: me.data?.user.visum ?? 'nicht angemeldet',
        fenster: `${window.innerWidth}×${window.innerHeight}`,
        selektor: selektorVon(el),
        tag: el.tagName,
        inhalt: kurz(el.textContent),
        fx: r.width ? (e.clientX - r.left) / r.width : 0.5,
        fy: r.height ? (e.clientY - r.top) / r.height : 0.5,
      },
    });
  };

  // Die Klickfläche liegt über der Seite: Mausrad an den Bereich darunter weitergeben
  const rad = (e: WheelEvent) => {
    let el: HTMLElement | null = unterMaus(e.clientX, e.clientY);
    while (el && !(el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
    el?.scrollBy(0, e.deltaY);
    setRahmen(null);
  };

  const sichern = () => {
    if (!form?.text.trim()) return;
    const text = form.text.trim();
    speichern(form.id ? liste.map((n) => (n.id === form.id ? { ...n, text } : n)) : [...liste, { ...form.stelle, id: `${Date.now()}`, text }]);
    setForm(null);
  };

  const alsText = () =>
    [
      `Test-Notizen Rapport CRM (${liste.length})`,
      ...liste.map((n, i) =>
        [
          `${i + 1}. ${n.text}`,
          `   Ort: ${[n.ansicht, n.bereich, n.element].filter(Boolean).join(' > ')}`,
          `   Seite: ${n.seite} | Benutzer: ${n.benutzer} | Fenster: ${n.fenster}`,
        ].join('\n'),
      ),
    ].join('\n\n');

  const kopieren = async () => {
    try {
      await navigator.clipboard.writeText(alsText());
      setMeldung(`${liste.length} Notizen kopiert. Jetzt im Chat einfügen.`);
    } catch {
      setHandtext(alsText());
      setMeldung('Kopieren gesperrt. Text unten markieren und mit Ctrl+C kopieren.');
    }
  };

  return createPortal(
    <div data-notizen className="no-print text-[13px] text-fg">
      {!setzen &&
        liste.map((n, i) => {
          const o = orte[n.id];
          return (
            o && (
              <button
                key={n.id}
                type="button"
                title={n.text}
                aria-label={`Notiz ${i + 1}: ${n.text}`}
                style={{ left: o[0], top: o[1] }}
                onClick={() => setForm({ stelle: n, id: n.id, text: n.text })}
                className="fixed z-[60] flex h-6 min-w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-surface bg-danger px-1 text-[12px] font-semibold text-accent-fg shadow-md"
              >
                {i + 1}
              </button>
            )
          );
        })}

      {setzen && (
        <div
          data-testid="notiz-flaeche"
          className="fixed inset-0 z-[70] cursor-crosshair"
          onClick={klick}
          onWheel={rad}
          onMouseMove={(e) => setRahmen(unterMaus(e.clientX, e.clientY)?.getBoundingClientRect() ?? null)}
        >
          {rahmen && <div className="pointer-events-none fixed border-2 border-danger" style={{ left: rahmen.left, top: rahmen.top, width: rahmen.width, height: rahmen.height }} />}
          <p className="pointer-events-none fixed left-1/2 top-3 -translate-x-1/2 rounded-ui bg-fg px-3 py-1.5 text-bg">Stelle anklicken. Abbrechen mit Esc.</p>
        </div>
      )}

      {form && (
        <form
          aria-label="Notiz"
          className="fixed bottom-24 right-4 z-[80] w-80 rounded-ui border border-line bg-surface p-3 shadow-xl"
          onSubmit={(e) => {
            e.preventDefault();
            sichern();
          }}
        >
          <p className="mb-2 text-[12px] text-muted">{[form.stelle.ansicht, form.stelle.bereich, form.stelle.element].filter(Boolean).join(' > ')}</p>
          <textarea
            autoFocus
            aria-label="Was soll anders sein?"
            placeholder="Was soll anders sein?"
            rows={4}
            value={form.text}
            onChange={(e) => setForm({ ...form, text: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && sichern()}
            className="mb-2 w-full rounded-ui border border-line bg-surface px-2 py-1.5"
          />
          <div className="flex justify-end gap-2">
            {form.id && (
              <Button
                variant="ghost"
                className="mr-auto text-danger"
                onClick={() => {
                  speichern(liste.filter((n) => n.id !== form.id));
                  setForm(null);
                }}
              >
                Löschen
              </Button>
            )}
            <Button onClick={() => setForm(null)}>Abbrechen</Button>
            <Button type="submit" variant="primary" disabled={!form.text.trim()}>
              Speichern
            </Button>
          </div>
        </form>
      )}

      {offen && !form && !setzen && (
        <section aria-label="Notizen" className="fixed bottom-24 right-4 z-[80] flex max-h-[60vh] w-96 flex-col rounded-ui border border-line bg-surface shadow-xl">
          <div className="flex items-center border-b border-line bg-surface-2 px-3 py-1.5">
            <h2 className="flex-1 font-semibold">Notizen ({liste.length})</h2>
            <IconButton label="Notizen schliessen" onClick={() => setOffen(false)}>
              <X size={16} />
            </IconButton>
          </div>
          <ol className="min-h-0 flex-1 overflow-y-auto">
            {liste.length === 0 && <li className="px-3 py-3 text-muted">Noch keine Notizen. «Pin setzen» klicken, dann die Stelle anklicken.</li>}
            {liste.map((n, i) => (
              <li key={n.id} className="border-b border-line last:border-0">
                <button type="button" className="w-full px-3 py-2 text-left hover:bg-surface-2" onClick={() => setForm({ stelle: n, id: n.id, text: n.text })}>
                  <span className="block whitespace-pre-wrap break-words">
                    {i + 1}. {n.text}
                  </span>
                  <span className="block text-[12px] text-muted">{[n.ansicht, n.element].filter(Boolean).join(' > ')}</span>
                </button>
              </li>
            ))}
          </ol>
          {handtext && <textarea aria-label="Notizen als Text" readOnly rows={6} value={handtext} onFocus={(e) => e.target.select()} className="m-3 rounded-ui border border-line bg-surface p-2 text-[12px]" />}
          {meldung && <p role="status" className="px-3 pt-2">{meldung}</p>}
          <div className="flex gap-2 p-3">
            <Button variant="primary" disabled={!liste.length} onClick={kopieren}>
              Alle kopieren
            </Button>
            <Button variant="ghost" className="ml-auto text-danger" disabled={!liste.length} onClick={() => window.confirm(`Alle ${liste.length} Notizen löschen?`) && speichern([])}>
              Alle löschen
            </Button>
          </div>
        </section>
      )}

      {!setzen && (
        <div className="fixed bottom-12 right-4 z-[80] flex gap-1 rounded-ui border border-line bg-surface p-1 shadow-lg">
          <Button
            variant="primary"
            title="Alt+N"
            onClick={() => {
              setForm(null);
              setSetzen(true);
            }}
          >
            <MapPin size={14} /> Pin setzen
          </Button>
          <Button variant="ghost" aria-expanded={offen} className={cn(offen && 'bg-surface-2')} onClick={() => setOffen((o) => !o)}>
            Notizen ({liste.length})
          </Button>
        </div>
      )}
    </div>,
    ziel,
  );
}
