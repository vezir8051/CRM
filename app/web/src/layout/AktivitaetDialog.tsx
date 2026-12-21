/* Neue Aktivität zum aktiven Kandidaten und/oder Kunden */
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AKTIVITAETS_ARTEN, type Kopf, type VakanzZeile } from '@crm/shared';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';
import { Button, Dialog, Field } from '@/components/ui';

const jetzt = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

/** nurKunde: aus der Kunden History, Firma per Klick in der Liste links wechselbar */
export function AktivitaetDialog({ open, onClose, nurKunde }: { open: boolean; onClose: () => void; nurKunde?: boolean }) {
  const { data: me } = useMe();
  const kid = me?.prefs.aktiverKandidatId ?? null;
  const cid = me?.prefs.aktiverKundeId ?? null;
  const kand = useQuery({ queryKey: ['kopf', 'kandidat', kid], queryFn: () => api<Kopf>(`/kandidat/${kid}/kopf`), enabled: open && !!kid });
  const kunde = useQuery({ queryKey: ['kopf', 'kunde', cid], queryFn: () => api<Kopf>(`/kunde/${cid}/kopf`), enabled: open && !!cid });
  const kontakte = useQuery({
    queryKey: ['kontakte', cid],
    queryFn: () => api<{ id: string; nachname: string; vorname: string; funktion: string | null }[]>(`/kunde/${cid}/kontakte`),
    enabled: open && !!cid,
  });
  const vakanzen = useQuery({ queryKey: ['vakanzen', cid], queryFn: () => api<VakanzZeile[]>(`/kunde/${cid}/vakanzen`), enabled: open && !!cid });
  const [vakanz, setVakanz] = useState('');
  useEffect(() => {
    setVakanz('');
    setKontakt('');
  }, [cid]);
  const [art, setArt] = useState<(typeof AKTIVITAETS_ARTEN)[number]>('Telefon');
  const [mitKand, setMitKand] = useState(!nurKunde);
  const [mitKunde, setMitKunde] = useState(true);
  const [kontakt, setKontakt] = useState('');
  const [datum, setDatum] = useState(jetzt);
  const [kurzinfo, setKurzinfo] = useState('');
  const [text, setText] = useState('');
  const [ok, setOk] = useState(false);

  const candidateId = mitKand && kand.data ? kid : null;
  const customerId = mitKunde && kunde.data ? cid : null;
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: () =>
      api('/aktivitaet', {
        method: 'POST',
        body: { art, datum: new Date(datum).toISOString(), kurzinfo, text, candidateId, customerId, contactId: customerId && kontakt ? kontakt : null, vakanzId: customerId && vakanz ? vakanz : null },
      }),
    onSuccess: () => {
      setOk(true);
      // Startseite und History neu laden
      void qc.invalidateQueries({ queryKey: ['start'] });
      for (const teil of ['history', 'vorschau']) {
        if (candidateId) void qc.invalidateQueries({ queryKey: ['kandidat', candidateId, teil] });
        if (customerId) void qc.invalidateQueries({ queryKey: ['kunde', customerId, teil] });
      }
      if (customerId && vakanz) void qc.invalidateQueries({ queryKey: ['vakanz', vakanz, 'aktivitaeten'] });
    },
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Neue Aktivität"
      wide
      frei={nurKunde}
      footer={
        ok ? (
          <Button variant="primary" onClick={onClose}>
            Schliessen
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Abbrechen
            </Button>
            <Button variant="primary" disabled={!kurzinfo.trim() || !datum || !(candidateId || customerId) || save.isPending} onClick={() => save.mutate()}>
              Speichern
            </Button>
          </>
        )
      }
    >
      {ok ? (
        <p role="status">Aktivität gespeichert.</p>
      ) : (
        <>
          <fieldset className="mb-3">
            <legend className="mb-1 text-[12px] font-semibold text-muted">Bezug</legend>
            {nurKunde && <p className="mb-1 text-[12px] text-muted">Andere Firma: links in der Liste anklicken.</p>}
            {!kid && !cid && <p className="text-muted">Zuerst links einen Kandidaten oder Kunden wählen.</p>}
            {kand.data && (
              <label className="flex items-center gap-2 py-0.5">
                <input type="checkbox" checked={mitKand} onChange={(e) => setMitKand(e.target.checked)} />
                Kandidat {kand.data.nr} {kand.data.name}
              </label>
            )}
            {kunde.data && (
              <label className="flex items-center gap-2 py-0.5">
                <input type="checkbox" checked={mitKunde} onChange={(e) => setMitKunde(e.target.checked)} />
                Kunde {kunde.data.nr} {kunde.data.name}
              </label>
            )}
          </fieldset>
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Field label="Art">
              {(id) => (
                <select id={id} className="input" value={art} onChange={(e) => setArt(e.target.value as typeof art)}>
                  {AKTIVITAETS_ARTEN.map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Datum und Zeit">{(id) => <input id={id} type="datetime-local" className="input" value={datum} onChange={(e) => setDatum(e.target.value)} />}</Field>
          </div>
          {customerId && (
            <Field label="Kontakt beim Kunden">
              {(id) => (
                <select id={id} className="input" value={kontakt} onChange={(e) => setKontakt(e.target.value)}>
                  <option value="">kein Kontakt</option>
                  {(kontakte.data ?? []).map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.nachname} {k.vorname}
                      {k.funktion ? `, ${k.funktion}` : ''}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          {customerId && (vakanzen.data ?? []).some((v) => v.status !== 'Archiviert') && (
            <Field label="Vakanz (optional)">
              {(id) => (
                <select id={id} className="input" value={vakanz} onChange={(e) => setVakanz(e.target.value)}>
                  <option value="">keine Vakanz</option>
                  {(vakanzen.data ?? [])
                    .filter((v) => v.status !== 'Archiviert')
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.nr} {v.bezeichnung} ({v.status})
                      </option>
                    ))}
                </select>
              )}
            </Field>
          )}
          <Field label="Kurzinfo">{(id) => <input id={id} className="input" maxLength={120} value={kurzinfo} onChange={(e) => setKurzinfo(e.target.value)} />}</Field>
          <Field label="Text">{(id) => <textarea id={id} className="input h-24 py-1.5" maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
          {save.isError && <p className="text-danger">{save.error.message}</p>}
        </>
      )}
    </Dialog>
  );
}
