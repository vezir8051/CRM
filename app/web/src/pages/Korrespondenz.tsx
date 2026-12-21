/* Korrespondenz (Abschnitt 10): Dokument erstellen, Vorlagen, Dokumentliste. Dazu das Regelwerk (Systemverwaltung). */
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Pencil, Replace, Trash2 } from 'lucide-react';
import {
  nurFelder, PLATZHALTER, platzhalterIn, REGEL_SCHLUESSEL, regelLabel, RegelwertFelder, vorlageErraten, VORLAGE_FUER, VORLAGE_SPRACHEN, VORLAGE_TYPEN,
  type DokumentZeile, type ListEntry, type Regelwert, type Vorlage, type VorlageFelder, type VorlageFuer,
} from '@crm/shared';
import { api } from '@/lib/api';
import { fmtDatum, fmtDatumZeit, heute } from '@/lib/format';
import { can, useMe } from '@/lib/session';
import { dokumentOeffnen, useDokumente, vorlageHochladen, zahl } from '@/lib/schritt5';
import { Button, cn, Dialog, IconButton } from '@/components/ui';
import { WorkArea, type Meldung } from '@/components/WorkArea';
import { Auswahl, Datum, Mehrzeilig, Raster, Text, Zahl } from '@/components/form';
import { DataTable, type Spalte } from '@/components/DataTable';
import { NameLink } from '@/components/NameLink';
import { Radios } from './StartSchritt4';

const FUER_LABEL: Record<VorlageFuer, string> = {
  kandidat: 'Kandidat/en', kunde: 'Kunde/n', kontakt: 'Zuständige Person/en', einsatz: 'Einsatz', festvermittlung: 'Festvermittlung',
};
const useVorlagen = () => useQuery({ queryKey: ['vorlagen'], queryFn: () => api<Vorlage[]>('/vorlagen') });

/* ---------- Dokumentliste (History, Vorschau, Kopfzeile) ---------- */

export function DokumentListe({ filter, titel = 'Dokumente', mitBezug }: { filter: { kandidat?: string | null; kunde?: string | null }; titel?: string; mitBezug?: boolean }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const q = useDokumente(filter);
  const loeschen = useMutation({ mutationFn: (id: string) => api(`/dokument/${id}`, { method: 'DELETE' }), onSuccess: () => void qc.invalidateQueries({ queryKey: ['dokumente'] }) });
  const spalten: Spalte<DokumentZeile>[] = [
    { key: 'datum', label: 'Datum', wert: (d) => d.datum, anzeige: (d) => <span className="whitespace-nowrap tabular-nums">{fmtDatumZeit(d.datum)}</span> },
    { key: 'berater', label: 'Berater', wert: (d) => d.berater },
    { key: 'typ', label: 'Dokumenttyp', wert: (d) => d.typ },
    {
      key: 'name', label: 'Name', wert: (d) => d.name, className: 'w-full',
      anzeige: (d) => <button type="button" className="text-left text-accent underline-offset-2 hover:underline" onClick={() => dokumentOeffnen(d.id)}>{d.name}</button>,
    },
    ...(mitBezug
      ? ([
          { key: 'kandidat', label: 'Kandidat', wert: (d) => d.kandidat ?? '', anzeige: (d) => (d.kandidatId ? <NameLink art="kandidat" b={{ id: d.kandidatId, name: d.kandidat ?? '' }} /> : '') },
          { key: 'kunde', label: 'Kunde', wert: (d) => d.kunde ?? '', anzeige: (d) => (d.kundeId ? <NameLink art="kunde" b={{ id: d.kundeId, name: d.kunde ?? '' }} /> : '') },
        ] satisfies Spalte<DokumentZeile>[])
      : []),
  ];
  return (
    <DataTable
      titel={titel}
      zeilen={q.data ?? []}
      spalten={spalten}
      laedt={q.isLoading}
      startSort={{ key: 'datum', ab: true }}
      leer="Keine Dokumente"
      aktionen={(d) => (
        <IconButton label={`${d.name} löschen`} disabled={!can(me, 'kandidat.schreiben') || loeschen.isPending} onClick={() => window.confirm(`Dokument «${d.name}» löschen?`) && loeschen.mutate(d.id)}>
          <Trash2 size={15} />
        </IconButton>
      )}
    />
  );
}

/* ---------- Dokument erstellen (Assistent) ---------- */

type Empf = 'kandidat' | 'kunde' | 'kontakt';
const LISTE: Record<Empf, string> = { kandidat: 'kandidaten', kunde: 'kunden', kontakt: 'kontakte' };

export function DokumentErstellen() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [art, setArt] = useState<Empf>('kandidat');
  const [schritt, setSchritt] = useState<1 | 2>(1);
  const [gewaehlt, setGewaehlt] = useState<string[]>(() => (me?.prefs.aktiverKandidatId ? [me.prefs.aktiverKandidatId] : []));
  const [filter, setFilter] = useState('');
  const [vorlageId, setVorlageId] = useState('');
  const [meldung, setMeldung] = useState<Meldung | null>(null);
  const liste = useQuery({ queryKey: ['liste', LISTE[art], 'alle'], queryFn: () => api<ListEntry[]>(`/liste/${LISTE[art]}`) });
  const vorlagen = useVorlagen();
  const passend = (vorlagen.data ?? []).filter((v) => v.fuer === art);
  const sichtbar = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return (liste.data ?? []).filter((e) => !f || e.label.toLowerCase().includes(f) || String(e.nr).includes(f));
  }, [liste.data, filter]);

  const vorbelegen = (a: Empf) => {
    setArt(a);
    setVorlageId('');
    const aktiv = a === 'kandidat' ? me?.prefs.aktiverKandidatId : a === 'kunde' ? me?.prefs.aktiverKundeId : null;
    setGewaehlt(aktiv ? [aktiv] : []);
  };
  const erstellen = useMutation({
    mutationFn: () => api<{ ids: string[] }>('/dokumente/erstellen', { method: 'POST', body: { vorlageId, ids: gewaehlt } }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['dokumente'] });
      void qc.invalidateQueries({ queryKey: ['aktivitaeten'] });
      setMeldung({ art: 'ok', text: `${r.ids.length} Dokument(e) erstellt und als Aktivität «Dokument» eingetragen.`, aktion: r.ids.length === 1 ? { label: 'Dokument öffnen', onClick: () => dokumentOeffnen(r.ids[0]!) } : undefined });
      setSchritt(1);
    },
    onError: (e) => setMeldung({ art: 'fehler', text: e.message }),
  });
  const umschalten = (id: string) => setGewaehlt((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));

  return (
    <WorkArea teile={['Korrespondenz']} ansicht="Dokument erstellen" knoepfe={false} meldung={meldung}>
      <ol className="mb-3 flex gap-4 text-[13px]" aria-label="Schritte">
        <li className={cn(schritt === 1 ? 'font-semibold' : 'text-muted')} aria-current={schritt === 1 ? 'step' : undefined}>1. Empfänger</li>
        <li className={cn(schritt === 2 ? 'font-semibold' : 'text-muted')} aria-current={schritt === 2 ? 'step' : undefined}>2. Vorlage</li>
      </ol>
      {schritt === 1 ? (
        <section className="rounded-ui border border-line bg-surface p-3">
          <Radios name="empf-art" label="Dokument für" wert={art} onChange={vorbelegen} optionen={[['kandidat', FUER_LABEL.kandidat], ['kunde', FUER_LABEL.kunde], ['kontakt', FUER_LABEL.kontakt]] as const} />
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <Text label="Filtern" value={filter} onChange={setFilter} className="w-64" />
            <span className="pb-1.5 text-[13px] text-muted">{gewaehlt.length} gewählt</span>
            <Button className="ml-auto" disabled={!sichtbar.length} onClick={() => setGewaehlt((x) => [...new Set([...x, ...sichtbar.slice(0, 200).map((e) => e.id)])])}>Alle sichtbaren wählen</Button>
            <Button disabled={!gewaehlt.length} onClick={() => setGewaehlt([])}>Auswahl leeren</Button>
          </div>
          <ul className="mt-2 max-h-80 divide-y divide-line overflow-y-auto rounded-ui border border-line text-[13px]" aria-label="Empfänger">
            {liste.isLoading && <li className="p-3 text-muted">Laden …</li>}
            {!liste.isLoading && !sichtbar.length && <li className="p-3 text-center text-muted">Keine Treffer</li>}
            {sichtbar.map((e) => (
              <li key={e.id}>
                <label className="flex cursor-pointer items-center gap-2 px-2.5 py-1.5 hover:bg-surface-2">
                  <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={gewaehlt.includes(e.id)} onChange={() => umschalten(e.id)} />
                  <span className="w-16 text-muted tabular-nums">{e.nr}</span>
                  <span>{e.label}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex justify-end">
            <Button variant="primary" disabled={!gewaehlt.length} onClick={() => { setSchritt(2); if (passend.length === 1) setVorlageId(passend[0]!.id); }}>Weiter</Button>
          </div>
        </section>
      ) : (
        <section className="rounded-ui border border-line bg-surface p-3">
          <p className="mb-2 text-[13px]">{gewaehlt.length} Empfänger ({FUER_LABEL[art]}). Pro Empfänger wird ein Dokument erstellt (Word-Vorlage: Word, Textvorlage: PDF) und in der Dokumentenhistory abgelegt.</p>
          <Auswahl label="Vorlage" value={vorlageId} onChange={setVorlageId} optionen={passend.map((v) => [v.id, `${v.name} (${v.sprache})`] as const)} className="max-w-md" />
          {!passend.length && !vorlagen.isLoading && <p className="mt-2 text-[13px] text-muted">Für diese Empfänger gibt es noch keine Vorlage. Bitte unter «Vorlagen erstellen / anpassen» anlegen.</p>}
          <div className="mt-3 flex justify-between">
            <Button onClick={() => setSchritt(1)}>Zurück</Button>
            <Button variant="primary" disabled={!vorlageId || erstellen.isPending || !can(me, 'aktivitaet.schreiben')} onClick={() => erstellen.mutate()}>Dokument(e) erstellen</Button>
          </div>
        </section>
      )}
      <div className="mt-4">
        <DokumentListe filter={{}} titel="Zuletzt erstellte Dokumente" mitBezug />
      </div>
    </WorkArea>
  );
}

/* ---------- Vorlagen ---------- */

const leereVorlage = (): VorlageFelder => ({ name: '', typ: 'Brief', fuer: 'kandidat', sprache: 'Deutsch', inhalt: '' });

export function VorlagenAnsicht() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const darf = can(me, 'kunde.schreiben');
  const q = useVorlagen();
  const [edit, setEdit] = useState<{ v: Vorlage | null; f: VorlageFelder } | null>(null);
  const [ersetzen, setErsetzen] = useState<Vorlage | null>(null);
  const [meldung, setMeldung] = useState<Meldung | null>(null);
  const datei = useRef<HTMLInputElement>(null);
  const neuLaden = () => void qc.invalidateQueries({ queryKey: ['vorlagen'] });
  const fehler = (e: Error) => setMeldung({ art: 'fehler', text: e.message });

  const speichern = useMutation({
    mutationFn: ({ v, f }: { v: Vorlage | null; f: Partial<VorlageFelder> }) =>
      v ? api<Vorlage>(`/vorlage/${v.id}`, { method: 'PATCH', body: { stand: v.mutiertAm, felder: f } }) : api<Vorlage>('/vorlagen', { method: 'POST', body: f }),
    onSuccess: (v) => { neuLaden(); setEdit(null); setMeldung({ art: 'ok', text: `Vorlage «${v.name}» gespeichert.` }); },
    onError: fehler,
  });
  const zu = () => { setEdit(null); speichern.reset(); };
  const kopieren = useMutation({ mutationFn: (v: Vorlage) => api<Vorlage>(`/vorlage/${v.id}/kopieren`, { method: 'POST' }), onSuccess: (v) => { neuLaden(); setMeldung({ art: 'ok', text: `Kopie «${v.name}» erstellt.` }); }, onError: fehler });
  const loeschen = useMutation({ mutationFn: (v: Vorlage) => api(`/vorlage/${v.id}`, { method: 'DELETE' }), onSuccess: neuLaden, onError: fehler });

  const bearbeiten = (v: Vorlage) => setEdit({ v, f: { name: v.name, typ: v.typ, fuer: v.fuer, sprache: v.sprache, inhalt: v.inhalt } });

  /** Word (.docx) oder Text (.txt): neue Vorlagen, oder Datei einer bestehenden ersetzen */
  const einlesen = async (dateien: File[]) => {
    const ziel = ersetzen;
    setErsetzen(null);
    const text = dateien.find((d) => /\.txt$/i.test(d.name));
    if (text) {
      if (text.size > 200_000) return setMeldung({ art: 'fehler', text: 'Datei zu gross: höchstens 200 KB Text.' });
      const inhalt = (await text.text()).slice(0, 50_000);
      if (ziel) speichern.mutate({ v: ziel, f: { inhalt } });
      else setEdit({ v: null, f: { ...leereVorlage(), ...vorlageErraten(text.name, inhalt), inhalt } });
      return;
    }
    const fertig: Vorlage[] = [];
    const probleme: string[] = [];
    for (const d of ziel ? dateien.slice(0, 1) : dateien) {
      if (/\.doc$/i.test(d.name)) probleme.push(`${d.name}: altes Word-Format. Bitte in Word als .docx speichern.`);
      else if (!/\.docx$/i.test(d.name)) probleme.push(`${d.name}: bitte .docx oder .txt wählen.`);
      else
        try {
          fertig.push(await vorlageHochladen(d, ziel?.id));
        } catch (e) {
          probleme.push(`${d.name}: ${(e as Error).message}`);
        }
    }
    neuLaden();
    setMeldung(
      probleme.length
        ? { art: 'fehler', text: [fertig.length ? `${fertig.length} hochgeladen.` : '', ...probleme].filter(Boolean).join(' ') }
        : { art: 'ok', text: fertig.length === 1 ? `Vorlage «${fertig[0]!.name}» hochgeladen. Bitte Typ und «Für» prüfen.` : `${fertig.length} Vorlagen hochgeladen. Bitte bei jeder Typ und «Für» prüfen.` },
    );
    if (fertig.length === 1) bearbeiten(fertig[0]!);
  };

  const spalten: Spalte<Vorlage>[] = [
    { key: 'name', label: 'Name', wert: (v) => v.name, className: 'w-full', anzeige: (v) => <>{v.name}{v.isTest && <span className="ml-2 rounded-full bg-warn-bg px-1.5 text-[11px] text-warn-fg">Test</span>}</> },
    { key: 'format', label: 'Format', wert: (v) => (v.dateiname ? 'Word' : 'Text') },
    { key: 'typ', label: 'Dokumenttyp', wert: (v) => v.typ },
    { key: 'fuer', label: 'Für', wert: (v) => FUER_LABEL[v.fuer] },
    { key: 'sprache', label: 'Sprache', wert: (v) => v.sprache },
    { key: 'mutiert', label: 'Mutiert', wert: (v) => v.mutiertAm, anzeige: (v) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(v.mutiertAm)} {v.mutiertVisum}</span> },
  ];
  return (
    <WorkArea teile={['Korrespondenz']} ansicht="Vorlagen erstellen / anpassen" knoepfe={false} meldung={meldung}>
      <div className="mb-2 flex flex-wrap gap-2">
        <Button variant="primary" disabled={!darf} onClick={() => setEdit({ v: null, f: leereVorlage() })}>Neue Vorlage</Button>
        <Button disabled={!darf} onClick={() => { setErsetzen(null); datei.current?.click(); }}>Neue Vorlagen hochladen</Button>
      </div>
      <DataTable
        titel="Vorlagen"
        zeilen={q.data ?? []}
        spalten={spalten}
        laedt={q.isLoading}
        startSort={{ key: 'name', ab: false }}
        leer="Keine Vorlagen"
        aktionen={(v) => (
          <span className="flex">
            <IconButton label={`${v.name} editieren`} disabled={!darf} onClick={() => bearbeiten(v)}><Pencil size={15} /></IconButton>
            <IconButton label={`${v.name} kopieren`} disabled={!darf} onClick={() => kopieren.mutate(v)}><Copy size={15} /></IconButton>
            <IconButton label={`${v.name} ersetzen (Word oder Text)`} disabled={!darf} onClick={() => { setErsetzen(v); datei.current?.click(); }}><Replace size={15} /></IconButton>
            <IconButton label={`${v.name} löschen`} disabled={!darf} onClick={() => window.confirm(`Vorlage «${v.name}» löschen?`) && loeschen.mutate(v)}><Trash2 size={15} /></IconButton>
          </span>
        )}
      />
      <p className="mt-2 text-[12px] text-muted">Word-Vorlagen (.docx) behalten Layout und Logo und ergeben ein Word-Dokument, Textvorlagen ein PDF. Mehrere Dateien auf einmal sind möglich. Die Testvorlagen sind Mustertexte ohne Rechtsgültigkeit. Verträge nach AVG müssen von einer Fachperson erstellt werden.</p>
      <input ref={datei} type="file" accept=".docx,.txt" multiple aria-label="Vorlagen wählen" className="hidden" onChange={(e) => { const f = [...(e.target.files ?? [])]; if (f.length) void einlesen(f); e.target.value = ''; }} />
      <Dialog
        open={!!edit}
        onClose={zu}
        title={edit?.v ? `Vorlage «${edit.v.name}» editieren` : 'Neue Vorlage'}
        wide
        footer={
          <>
            <Button onClick={zu}>Abbrechen</Button>
            <Button variant="primary" disabled={!edit?.f.name.trim() || speichern.isPending} onClick={() => edit && speichern.mutate(edit)}>Speichern</Button>
          </>
        }
      >
        {edit && (
          <div className="grid gap-3">
            <Raster spalten={4}>
              <Text label="Name" value={edit.f.name} onChange={(v) => setEdit({ ...edit, f: { ...edit.f, name: v } })} maxLength={120} />
              <Auswahl label="Dokumenttyp" value={edit.f.typ} leer={null} onChange={(v) => setEdit({ ...edit, f: { ...edit.f, typ: v as VorlageFelder['typ'] } })} optionen={VORLAGE_TYPEN} />
              <Auswahl label="Für" value={edit.f.fuer} leer={null} onChange={(v) => setEdit({ ...edit, f: { ...edit.f, fuer: v as VorlageFuer } })} optionen={VORLAGE_FUER.map((x) => [x, FUER_LABEL[x]] as const)} />
              <Auswahl label="Sprache" value={edit.f.sprache} leer={null} onChange={(v) => setEdit({ ...edit, f: { ...edit.f, sprache: v as VorlageFelder['sprache'] } })} optionen={VORLAGE_SPRACHEN} />
            </Raster>
            {edit.v?.dateiname ? <WordInfo v={edit.v} fuer={edit.f.fuer} onErsetzen={() => { setErsetzen(edit.v); datei.current?.click(); }} /> : <>
            <Mehrzeilig label="Text" value={edit.f.inhalt} onChange={(v) => setEdit({ ...edit, f: { ...edit.f, inhalt: v } })} zeilen={14} maxLength={50_000} />
            <div className="text-[12px] text-muted">
              Platzhalter (anklicken fügt am Ende ein):{' '}
              {PLATZHALTER[edit.f.fuer].map((p) => (
                <button key={p} type="button" className="mr-1.5 mb-1 rounded-ui border border-line px-1.5 font-mono hover:bg-surface-2" onClick={() => setEdit({ ...edit, f: { ...edit.f, inhalt: `${edit.f.inhalt}{{${p}}}` } })}>
                  {`{{${p}}}`}
                </button>
              ))}
            </div>
            </>}
            {speichern.isError && <p role="alert" className="text-danger">{speichern.error.message}</p>}
          </div>
        )}
      </Dialog>
    </WorkArea>
  );
}

/** Word-Vorlage im Dialog: gefundene und mögliche Platzhalter, Datei holen oder ersetzen */
function WordInfo({ v, fuer, onErsetzen }: { v: Vorlage; fuer: VorlageFuer; onErsetzen: () => void }) {
  const [kopiert, setKopiert] = useState('');
  const moeglich = PLATZHALTER[fuer];
  const gefunden = platzhalterIn(v.inhalt);
  const kennt = (p: string) => moeglich.some((m) => m.toLowerCase() === p.toLowerCase());
  const unbekannt = gefunden.filter((p) => !kennt(p));
  return (
    <div className="grid gap-2 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{v.dateiname}</span>
        <a className="inline-flex h-8 items-center rounded-ui border border-line bg-surface px-3 font-medium hover:bg-surface-2" href={`/api/vorlage/${v.id}/datei`} download>
          Word-Datei holen
        </a>
        <Button onClick={onErsetzen}>Datei ersetzen</Button>
      </div>
      <p>
        {gefunden.length - unbekannt.length} Platzhalter gefunden.
        {!gefunden.length && ' Ohne Platzhalter werden keine Stammdaten eingesetzt.'}
      </p>
      {unbekannt.length > 0 && (
        <p role="alert" className="text-danger">
          Nicht verfügbar für «{FUER_LABEL[fuer]}»: {unbekannt.map((p) => `{{${p}}}`).join(', ')}. Bitte «Für» prüfen oder in Word korrigieren.
        </p>
      )}
      <div className="text-[12px] text-muted">
        <p className="mb-1">Diese Platzhalter in Word an die gewünschte Stelle schreiben (anklicken kopiert):</p>
        {moeglich.map((p) => (
          <button
            key={p}
            type="button"
            className={cn('mr-1.5 mb-1 rounded-ui border border-line px-1.5 font-mono hover:bg-surface-2', gefunden.some((g) => g.toLowerCase() === p.toLowerCase()) && 'bg-accent-soft text-fg')}
            onClick={() => void navigator.clipboard.writeText(`{{${p}}}`).then(() => setKopiert(p), () => setKopiert(''))}
          >
            {`{{${p}}}`}
          </button>
        ))}
        {kopiert && <p role="status">{`{{${kopiert}}}`} kopiert.</p>}
      </div>
      <details>
        <summary className="cursor-pointer text-muted">Text der Vorlage ansehen</summary>
        <pre className="mt-1 max-h-60 overflow-auto rounded-ui border border-line p-2 font-sans whitespace-pre-wrap">{v.inhalt}</pre>
      </details>
    </div>
  );
}

/* ---------- Regelwerk (Systemverwaltung) ---------- */

type RegelEntwurf = Omit<RegelwertFelder, 'wert'> & { wert: string };
const leereRegel = (): RegelEntwurf => ({ schluessel: 'suva', gav: '', stufe: '', alterVon: null, alterBis: null, wert: '', quelle: '', gueltigAb: heute(), gueltigBis: '', bemerkung: '' });

export function RegelwerkAnsicht() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const darf = can(me, 'einstellungen.verwalten') || can(me, 'lohn.schreiben');
  const q = useQuery({ queryKey: ['regelwerte'], queryFn: () => api<Regelwert[]>('/regelwerte') });
  const [edit, setEdit] = useState<{ r: Regelwert | null; f: RegelEntwurf } | null>(null);
  const [meldung, setMeldung] = useState<Meldung | null>(null);
  const neuLaden = () => { void qc.invalidateQueries({ queryKey: ['regelwerte'] }); void qc.invalidateQueries({ queryKey: ['gavs'] }); };
  const speichern = useMutation({
    mutationFn: ({ r, f }: { r: Regelwert | null; f: RegelEntwurf }) => {
      const felder = nurFelder(RegelwertFelder, { ...f, wert: zahl(f.wert) });
      return r ? api<Regelwert>(`/regelwert/${r.id}`, { method: 'PATCH', body: { stand: r.mutiertAm, felder } }) : api<Regelwert>('/regelwerte', { method: 'POST', body: felder });
    },
    onSuccess: () => { neuLaden(); setEdit(null); setMeldung({ art: 'ok', text: 'Regelwert gespeichert. Bestehende Einsätze behalten ihre Sätze; neue Einsätze laden den neuen Wert.' }); },
    onError: (e) => setMeldung({ art: 'fehler', text: e.message }),
  });
  const zu = () => { setEdit(null); speichern.reset(); };
  const loeschen = useMutation({ mutationFn: (r: Regelwert) => api(`/regelwert/${r.id}`, { method: 'DELETE' }), onSuccess: neuLaden, onError: (e) => setMeldung({ art: 'fehler', text: e.message }) });
  const spalten: Spalte<Regelwert>[] = [
    { key: 'schluessel', label: 'Position', wert: (r) => regelLabel(r.schluessel) },
    { key: 'gav', label: 'GAV', wert: (r) => r.gav || 'allgemein' },
    {
      key: 'stufe', label: 'Lohnklasse / Alter', className: 'max-w-72',
      wert: (r) => [r.stufe, r.alterVon !== null && r.alterBis !== null ? `${r.alterVon} bis ${r.alterBis} Jahre` : r.alterVon !== null ? `ab ${r.alterVon} Jahren` : r.alterBis !== null ? `bis ${r.alterBis} Jahre` : ''].filter(Boolean).join(', '),
    },
    {
      key: 'wert', label: 'Wert', wert: (r) => r.wert ?? -1, rechts: true,
      anzeige: (r) => (r.wert === null ? <span className="rounded-full bg-warn-bg px-1.5 text-[11px] text-warn-fg">nicht erfasst</span> : <span className="tabular-nums">{r.wert} {r.schluessel === 'mindestlohn' ? 'CHF' : '%'}</span>),
    },
    { key: 'ab', label: 'Gültig ab', wert: (r) => r.gueltigAb, anzeige: (r) => <span className="tabular-nums">{fmtDatum(r.gueltigAb)}</span> },
    { key: 'bis', label: 'Gültig bis', wert: (r) => r.gueltigBis, anzeige: (r) => <span className="tabular-nums">{fmtDatum(r.gueltigBis)}</span> },
    { key: 'quelle', label: 'Quelle', wert: (r) => r.quelle, className: 'max-w-80', anzeige: (r) => <span title={r.bemerkung}>{r.quelle}</span> },
    { key: 'mutiert', label: 'Mutiert', wert: (r) => r.mutiertAm, anzeige: (r) => <span className="whitespace-nowrap tabular-nums">{fmtDatum(r.mutiertAm)} {r.mutiertVisum}</span> },
  ];
  const ef = edit?.f;
  const setE = (p: Partial<RegelEntwurf>) => edit && setEdit({ ...edit, f: { ...edit.f, ...p } });
  return (
    <WorkArea teile={['Systemverwaltung']} ansicht="Regelwerk" knoepfe={false} meldung={meldung}>
      <p className="mb-2 max-w-3xl text-[13px] text-muted">
        Sätze für die Lohn-Kalkulation im Verleih. Nur amtliche Werte mit Quelle sind vorbelegt. SUVA, KTG, BVG, FAK, Gemeinkosten und GAV-Werte bitte aus Ihren Verträgen bzw. dem GAV erfassen.
        Ein Wert mit GAV geht dem allgemeinen Wert vor.
      </p>
      <div className="mb-2 flex gap-2">
        <Button variant="primary" disabled={!darf} onClick={() => setEdit({ r: null, f: leereRegel() })}>Neuer Regelwert</Button>
        <Button onClick={() => navigate(-1)}>Zurück</Button>
      </div>
      <DataTable
        titel="Regelwerk"
        zeilen={q.data ?? []}
        spalten={spalten}
        laedt={q.isLoading}
        startSort={{ key: 'schluessel', ab: false }}
        leer="Keine Regelwerte"
        aktionen={(r) => (
          <span className="flex">
            <IconButton label={`${regelLabel(r.schluessel)} bearbeiten`} disabled={!darf} onClick={() => setEdit({ r, f: { ...r, wert: r.wert === null ? '' : String(r.wert) } })}><Pencil size={15} /></IconButton>
            <IconButton label={`${regelLabel(r.schluessel)} löschen`} disabled={!darf} onClick={() => window.confirm('Regelwert löschen?') && loeschen.mutate(r)}><Trash2 size={15} /></IconButton>
          </span>
        )}
      />
      {!darf && <p className="mt-2 text-[13px] text-muted">Ändern dürfen Backoffice und Administration.</p>}
      <Dialog
        open={!!edit}
        onClose={zu}
        title={edit?.r ? 'Regelwert bearbeiten' : 'Neuer Regelwert'}
        wide
        footer={
          <>
            <Button onClick={zu}>Abbrechen</Button>
            <Button variant="primary" disabled={speichern.isPending || (!!ef?.wert && !ef.quelle.trim())} onClick={() => edit && speichern.mutate(edit)}>Speichern</Button>
          </>
        }
      >
        {ef && (
          <div className="grid gap-3">
            <Raster spalten={3}>
              <Auswahl label="Position" value={ef.schluessel} leer={null} onChange={(v) => setE({ schluessel: v as RegelEntwurf['schluessel'] })} optionen={REGEL_SCHLUESSEL.map(([k, l, h]) => [k, `${l} (${h})`] as const)} />
              <div>
                <Text label="GAV" value={ef.gav} onChange={(v) => setE({ gav: v })} maxLength={120} liste="regel-gavs" hinweis={ef.schluessel === 'mindestlohn' ? 'Pflicht beim Mindestlohn' : 'leer = allgemein'} />
                <datalist id="regel-gavs">{[...new Set((q.data ?? []).map((r) => r.gav).filter(Boolean))].sort().map((g) => <option key={g} value={g} />)}</datalist>
              </div>
              <Text label={ef.schluessel === 'mindestlohn' ? 'Wert (CHF pro Std.)' : 'Wert (%)'} value={ef.wert} onChange={(v) => setE({ wert: v })} inputMode="numeric" hinweis="leer = noch nicht erfasst" />
              {ef.schluessel === 'mindestlohn' && <Text label="Lohnklasse" value={ef.stufe} onChange={(v) => setE({ stufe: v })} maxLength={150} />}
              {ef.schluessel === 'ferien' && <Zahl label="Alter von" max={120} value={ef.alterVon} onChange={(v) => setE({ alterVon: v })} />}
              {ef.schluessel === 'ferien' && <Zahl label="Alter bis" max={120} value={ef.alterBis} onChange={(v) => setE({ alterBis: v })} />}
              <Datum label="Gültig ab" value={ef.gueltigAb} onChange={(v) => setE({ gueltigAb: v })} />
              <Datum label="Gültig bis" value={ef.gueltigBis} onChange={(v) => setE({ gueltigBis: v })} />
              <Text label="Quelle" value={ef.quelle} onChange={(v) => setE({ quelle: v })} maxLength={300} fehler={ef.wert && !ef.quelle.trim() ? 'Bitte Quelle angeben (Gesetz, GAV, Vertrag)' : undefined} />
            </Raster>
            <Mehrzeilig label="Bemerkung" value={ef.bemerkung} onChange={(v) => setE({ bemerkung: v })} zeilen={2} maxLength={500} />
            {speichern.isError && <p role="alert" className="text-danger">{speichern.error.message}</p>}
          </div>
        )}
      </Dialog>
    </WorkArea>
  );
}
