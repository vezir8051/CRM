import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Candidate, Lohnparameter, QuellensteuerAngaben, WerdegangEintrag } from '@/types';
import { ZIVILSTAENDE } from '@/types';
import { uid } from '@/domain/ids';
import { formatAhvNr, formatIban, isAhvNr, isIban, isQstTarif, KANTONE } from '@/domain/validate';
import { useData } from '@/store/data';
import { toast } from '@/store/ui';
import { Button, Callout, Card, CardBody, CardHeader, Field, FormGrid, IconButton, Input, NumberInput, Select, Textarea } from '@/components/ui';

const LEER_LOHN: Lohnparameter = { ahvNr: '', iban: '', lohnart: '', ferienZuschlag: null, feiertagZuschlag: null, dreizehnter: null, notiz: '' };
const LEER_QST: QuellensteuerAngaben = { pflichtig: '', kanton: '', tarif: '', zivilstand: '', kinder: null, gueltigAb: '', notiz: '' };

/** Entwurf mit «Speichern»: lokal bearbeiten, erst beim Speichern in den Store */
function useDraft<T>(initial: T) {
  const [draft, setDraft] = useState<T>(initial);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const set = <K extends keyof T>(k: K, v: T[K]) => setDraft((d) => ({ ...d, [k]: v }));
  return { draft, set, setDraft, dirty, reset: () => setDraft(initial) };
}

function SaveBar({ dirty, onSave, onReset, disabled }: { dirty: boolean; onSave: () => void; onReset: () => void; disabled?: boolean }) {
  return (
    <div className="mt-5 flex justify-end gap-2">
      <Button variant="ghost" disabled={!dirty} onClick={onReset}>
        Verwerfen
      </Button>
      <Button variant="primary" disabled={!dirty || disabled} onClick={onSave}>
        Speichern
      </Button>
    </div>
  );
}

const HINWEIS_LOHN = 'Erst erfassen, wenn eine Anstellung oder ein Einsatz feststeht. Diese Angaben gehen nie ins Kurzprofil und nie an Kunden.';

/* ---------- Werdegang ---------- */

const sortWerdegang = (l: WerdegangEintrag[]) => [...l].sort((a, b) => (b.bis || '9999').localeCompare(a.bis || '9999') || b.von.localeCompare(a.von));

export function WerdegangTab({ candidate: c }: { candidate: Candidate }) {
  const update = useData((s) => s.updateCandidate);
  const { draft, setDraft, dirty, reset } = useDraft<WerdegangEintrag[]>(sortWerdegang(c.werdegang ?? []));
  const patch = (id: string, p: Partial<WerdegangEintrag>) => setDraft((d) => d.map((e) => (e.id === id ? { ...e, ...p } : e)));
  const invalid = draft.some((e) => !e.firma.trim() || !e.von || (e.bis && e.bis < e.von));

  return (
    <Card>
      <CardHeader
        title="Beruflicher Werdegang"
        subtitle="Neueste Stelle zuerst"
        actions={
          <Button size="sm" icon={<Plus size={14} />} onClick={() => setDraft((d) => [{ id: uid(), von: '', bis: '', firma: '', funktion: '', ort: '' }, ...d])}>
            Stelle
          </Button>
        }
      />
      <CardBody>
        {draft.length === 0 && <p className="text-sm text-subtle">Noch keine Stellen erfasst. Angaben aus dem Lebenslauf übernehmen.</p>}
        <div className="space-y-3">
          {draft.map((e) => (
            <div key={e.id} className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-[repeat(2,minmax(0,9rem))_1fr_1fr_minmax(0,8rem)_auto] sm:items-end">
              <Field label="Von">
                <Input type="month" value={e.von} onChange={(x) => patch(e.id, { von: x.target.value })} />
              </Field>
              <Field label="Bis" hint={e.bis ? undefined : 'leer = heute'} error={e.bis && e.von && e.bis < e.von ? 'vor «Von»' : undefined}>
                <Input type="month" value={e.bis} onChange={(x) => patch(e.id, { bis: x.target.value })} />
              </Field>
              <Field label="Firma">
                <Input value={e.firma} onChange={(x) => patch(e.id, { firma: x.target.value })} />
              </Field>
              <Field label="Funktion">
                <Input value={e.funktion} onChange={(x) => patch(e.id, { funktion: x.target.value })} />
              </Field>
              <Field label="Ort">
                <Input value={e.ort} onChange={(x) => patch(e.id, { ort: x.target.value })} />
              </Field>
              <IconButton label="Stelle entfernen" tone="danger" onClick={() => setDraft((d) => d.filter((x) => x.id !== e.id))}>
                <Trash2 size={16} />
              </IconButton>
            </div>
          ))}
        </div>
        {invalid && <p className="mt-3 text-[13px] text-red-600">Jede Stelle braucht Firma und «Von»; «Bis» darf nicht davor liegen.</p>}
        <SaveBar
          dirty={dirty}
          disabled={invalid}
          onReset={reset}
          onSave={() => {
            const data = sortWerdegang(draft.map((e) => ({ ...e, firma: e.firma.trim(), funktion: e.funktion.trim(), ort: e.ort.trim() })));
            update(c.id, { werdegang: data });
            setDraft(data);
            toast.success('Werdegang gespeichert');
          }}
        />
      </CardBody>
    </Card>
  );
}

/* ---------- Lohnparameter ---------- */

export function LohnTab({ candidate: c }: { candidate: Candidate }) {
  const update = useData((s) => s.updateCandidate);
  const { draft, set, setDraft, dirty, reset } = useDraft<Lohnparameter>({ ...LEER_LOHN, ...c.lohn });
  const ahvErr = draft.ahvNr && !isAhvNr(draft.ahvNr) ? 'Format 756.XXXX.XXXX.XX, Prüfziffer stimmt nicht' : undefined;
  const ibanErr = draft.iban && !isIban(draft.iban) ? 'IBAN ungültig (Prüfsumme)' : undefined;

  return (
    <Card>
      <CardHeader title="Lohnparameter" />
      <CardBody>
        <Callout tone="info" className="mb-4">{HINWEIS_LOHN}</Callout>
        <FormGrid>
          <Field label="AHV-Nummer" error={ahvErr}>
            <Input value={draft.ahvNr} placeholder="756.____.____.__" inputMode="numeric" autoComplete="off" onChange={(e) => set('ahvNr', e.target.value)} onBlur={() => set('ahvNr', formatAhvNr(draft.ahvNr))} />
          </Field>
          <Field label="IBAN" error={ibanErr}>
            <Input value={draft.iban} placeholder="CH.. .... .... .... .... ." autoComplete="off" onChange={(e) => set('iban', e.target.value)} onBlur={() => set('iban', draft.iban && formatIban(draft.iban))} />
          </Field>
          <Field label="Lohnart">
            <Select value={draft.lohnart} onChange={(e) => set('lohnart', e.target.value as Lohnparameter['lohnart'])}>
              <option value="">–</option>
              <option>Stundenlohn</option>
              <option>Monatslohn</option>
            </Select>
          </Field>
          <Field label={draft.lohnart === 'Monatslohn' ? 'Lohnvorstellung (Jahr)' : 'Stundenlohn'} hint="aus Stammdaten, dort ändern">
            <Input disabled value={draft.lohnart === 'Monatslohn' ? (c.lohnvorstellung ? `CHF ${c.lohnvorstellung}` : '–') : c.stundenlohn ? `CHF ${c.stundenlohn}` : '–'} />
          </Field>
          <Field label="Ferienzuschlag %" hint="gemäss Vertrag bzw. GAV">
            <NumberInput min={0} max={100} step={0.01} value={draft.ferienZuschlag} onChange={(v) => set('ferienZuschlag', v)} />
          </Field>
          <Field label="Feiertagszuschlag %" hint="gemäss Vertrag bzw. GAV">
            <NumberInput min={0} max={100} step={0.01} value={draft.feiertagZuschlag} onChange={(v) => set('feiertagZuschlag', v)} />
          </Field>
          <Field label="13. Monatslohn %" hint="gemäss Vertrag bzw. GAV">
            <NumberInput min={0} max={100} step={0.01} value={draft.dreizehnter} onChange={(v) => set('dreizehnter', v)} />
          </Field>
          <Field label="Bemerkung" wide>
            <Textarea value={draft.notiz} onChange={(e) => set('notiz', e.target.value)} />
          </Field>
        </FormGrid>
        <p className="mt-3 text-[12.5px] text-muted">Es sind bewusst keine Sätze vorbelegt. Die Werte hängen vom Vertrag und vom GAV des Einsatzbetriebs ab.</p>
        <SaveBar
          dirty={dirty}
          disabled={!!ahvErr || !!ibanErr}
          onReset={reset}
          onSave={() => {
            const data = { ...draft, notiz: draft.notiz.trim(), iban: draft.iban && formatIban(draft.iban), ahvNr: formatAhvNr(draft.ahvNr) };
            update(c.id, { lohn: data });
            setDraft(data);
            toast.success('Lohnparameter gespeichert');
          }}
        />
      </CardBody>
    </Card>
  );
}

/* ---------- Quellensteuer ---------- */

function qstHinweis(c: Candidate): { tone: 'info' | 'warn'; text: string } {
  switch (c.bewilligung) {
    case 'CH':
    case 'C':
      return { tone: 'info', text: 'Schweizer/in oder Niederlassung C: keine Quellensteuer, ordentliche Veranlagung.' };
    case 'B':
    case 'L':
      return {
        tone: 'warn',
        text: 'Ohne Niederlassungsbewilligung mit Wohnsitz oder Aufenthalt in der Schweiz: grundsätzlich quellensteuerpflichtig (Art. 83 Abs. 1 DBG). Ausnahme: Ehe mit einer Person mit Schweizer Bürgerrecht oder C-Bewilligung (Art. 83 Abs. 2 DBG).',
      };
    case 'G':
      return { tone: 'warn', text: 'Grenzgänger/in: Sonderregeln je nach Wohnsitzstaat und Kanton. Mit der kantonalen Steuerverwaltung klären.' };
    default:
      return { tone: 'warn', text: 'Bewilligung unbekannt. Erst Bewilligung in den Stammdaten erfassen, dann Quellensteuerpflicht klären.' };
  }
}

export function QuellensteuerTab({ candidate: c }: { candidate: Candidate }) {
  const update = useData((s) => s.updateCandidate);
  const { draft, set, setDraft, dirty, reset } = useDraft<QuellensteuerAngaben>({ ...LEER_QST, ...c.quellensteuer });
  const h = qstHinweis(c);
  const tarifErr = draft.tarif && !isQstTarif(draft.tarif) ? 'Format: Buchstabe, Kinderzahl, Y/N (z.B. A0N)' : undefined;
  const aktiv = draft.pflichtig === 'ja';

  return (
    <Card>
      <CardHeader title="Quellensteuer" />
      <CardBody>
        <Callout tone={h.tone} className="mb-3">{h.text}</Callout>
        <Callout tone="info" className="mb-4">{HINWEIS_LOHN} Tarifcode und Kanton gemäss Angaben der kantonalen Steuerverwaltung; die App rechnet keine Abzüge.</Callout>
        <FormGrid>
          <Field label="Quellensteuerpflichtig">
            <Select value={draft.pflichtig} onChange={(e) => set('pflichtig', e.target.value as QuellensteuerAngaben['pflichtig'])}>
              <option value="">noch nicht geklärt</option>
              <option value="ja">ja</option>
              <option value="nein">nein</option>
            </Select>
          </Field>
          <Field label="Kanton">
            <Select value={draft.kanton} disabled={!aktiv} onChange={(e) => set('kanton', e.target.value)}>
              <option value="">–</option>
              {KANTONE.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </Select>
          </Field>
          <Field label="Tarifcode" error={tarifErr}>
            <Input value={draft.tarif} disabled={!aktiv} placeholder="z.B. A0N" maxLength={4} autoComplete="off" onChange={(e) => set('tarif', e.target.value.toUpperCase())} />
          </Field>
          <Field label="Gültig ab">
            <Input type="date" value={draft.gueltigAb} disabled={!aktiv} onChange={(e) => set('gueltigAb', e.target.value)} />
          </Field>
          <Field label="Zivilstand">
            <Select value={draft.zivilstand} disabled={!aktiv} onChange={(e) => set('zivilstand', e.target.value as QuellensteuerAngaben['zivilstand'])}>
              <option value="">–</option>
              {ZIVILSTAENDE.map((z) => (
                <option key={z}>{z}</option>
              ))}
            </Select>
          </Field>
          <Field label="Anzahl Kinder">
            <NumberInput min={0} max={20} step={1} disabled={!aktiv} value={draft.kinder} onChange={(v) => set('kinder', v)} />
          </Field>
          <Field label="Bemerkung" wide>
            <Textarea value={draft.notiz} onChange={(e) => set('notiz', e.target.value)} />
          </Field>
        </FormGrid>
        <SaveBar
          dirty={dirty}
          disabled={!!tarifErr}
          onReset={reset}
          onSave={() => {
            // Bei «nein» keine Steuerangaben behalten (nur Nötiges speichern)
            const data = aktiv ? { ...draft, notiz: draft.notiz.trim() } : { ...LEER_QST, pflichtig: draft.pflichtig, notiz: draft.notiz.trim() };
            update(c.id, { quellensteuer: data });
            setDraft(data);
            toast.success('Quellensteuer gespeichert');
          }}
        />
      </CardBody>
    </Card>
  );
}
