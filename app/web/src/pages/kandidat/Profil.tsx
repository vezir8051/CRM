/* Kandidat › Profil: Mitarbeiterinfo, Mitarbeiterprofil, Foto, Status | Von | Bis */
import { heute } from '@/lib/format';
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Trash2, Upload } from 'lucide-react';
import { VERFUEGBARKEIT, type Kandidat, type StatusZeitraum } from '@crm/shared';
import { Block, Mehrzeilig, ZeilenTabelle } from '@/components/form';
import { Button } from '@/components/ui';

type Set = <K extends keyof Kandidat>(k: K, v: Kandidat[K]) => void;

export function KandidatProfilForm({ k, set, neu }: { k: Kandidat; set: Set; neu: boolean }) {
  return (
    <div className="grid gap-x-3 lg:grid-cols-[1fr_15rem]">
      <div>
        <Block titel="Mitarbeiterinfo">
          <Mehrzeilig label="Mitarbeiterinfo (intern)" value={k.mitarbeiterinfo} onChange={(v) => set('mitarbeiterinfo', v)} zeilen={4} />
        </Block>
        <Block titel="Mitarbeiterprofil">
          <Mehrzeilig label="Mitarbeiterprofil (für Kunden)" value={k.mitarbeiterprofil} onChange={(v) => set('mitarbeiterprofil', v)} zeilen={8} />
        </Block>
        <Block titel="Status">
          <ZeilenTabelle<StatusZeitraum>
            titel="Status"
            zeilen={k.statusZeitraeume}
            onChange={(z) => set('statusZeitraeume', z)}
            spalten={[
              { key: 'status', label: 'Status', optionen: VERFUEGBARKEIT },
              { key: 'von', label: 'Von', typ: 'datum', breite: 'w-40' },
              { key: 'bis', label: 'Bis', typ: 'datum', breite: 'w-40' },
            ]}
            neu={(): StatusZeitraum => ({ status: 'Verfügbar', von: heute(), bis: '' })}
            max={50}
          />
        </Block>
      </div>
      <Block titel="Foto">{neu ? <p className="text-[13px] text-muted">Foto nach dem ersten Speichern hochladen.</p> : <Foto k={k} />}</Block>
    </div>
  );
}

function Foto({ k }: { k: Kandidat }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [fehler, setFehler] = useState('');
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  const senden = async (methode: 'PUT' | 'DELETE', datei?: File) => {
    setFehler('');
    if (datei && datei.size > 2 * 1024 * 1024) return setFehler('Das Foto ist grösser als 2 MB.');
    setBusy(true);
    try {
      const r = await fetch(`/api/kandidat/${k.id}/foto`, {
        method: methode,
        headers: { 'x-requested-with': 'crm', ...(datei ? { 'content-type': datei.type } : {}) },
        body: datei,
      });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { title?: string }).title ?? 'Fehler');
      setVersion((v) => v + 1);
      await qc.invalidateQueries({ queryKey: ['kandidat', k.id] });
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Fehler');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="mb-2 flex aspect-[3/4] w-full items-center justify-center overflow-hidden rounded-ui border border-line bg-surface-2">
        {k.hatFoto ? (
          <img src={`/api/kandidat/${k.id}/foto?v=${version}-${k.mutiertAm}`} alt={`Foto ${k.vorname} ${k.nachname}`} className="h-full w-full object-cover" />
        ) : (
          <span className="text-[13px] text-muted">Kein Foto</span>
        )}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Foto wählen" onChange={(e) => e.target.files?.[0] && void senden('PUT', e.target.files[0])} />
      <div className="flex gap-1.5">
        <Button disabled={busy} onClick={() => input.current?.click()}>
          <Upload size={14} aria-hidden="true" />
          Hochladen
        </Button>
        {k.hatFoto && (
          <Button variant="ghost" disabled={busy} onClick={() => window.confirm('Foto löschen?') && void senden('DELETE')}>
            <Trash2 size={14} aria-hidden="true" />
            Löschen
          </Button>
        )}
      </div>
      <p className="mt-1.5 text-[12px] text-muted">JPEG, PNG oder WebP, max. 2 MB.</p>
      {fehler && <p className="mt-1 text-[12px] text-danger">{fehler}</p>}
    </div>
  );
}
