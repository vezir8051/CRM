import { useEffect, useState } from 'react';
import { FileDown, Trash2 } from 'lucide-react';
import type { KurzprofilVorlage } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { confirmDialog, toast } from '@/store/ui';
import { deleteFiles, downloadBlob, getFile, putFile, TEMPLATE_FILE_ID } from '@/lib/filestore';
import { buildKurzprofilPdf } from '@/lib/kurzprofil-pdf';
import { emptyCandidate } from '@/store/factories';
import { Button, Card, CardBody, CardHeader, Field, FormGrid, NumberInput } from '@/components/ui';
import { FileDropzone } from '@/components/shared/FileDropzone';

const MAX_BYTES = 5 * 1024 * 1024;

/** Bilder ausser PNG/JPG (z. B. WebP, SVG) für pdf-lib in PNG umwandeln */
async function toPng(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || 1200;
    const h = img.naturalHeight || 400;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('PNG'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

const SAMPLE_TEXT = `Profil
Erfahrene Fachkraft mit mehrjähriger Praxis (Beispieltext für die Testseite).

Berufserfahrung
- 2019 bis heute: Beispiel AG, Musterberuf
- 2014 bis 2019: Muster GmbH, Musterberuf

Sprachen
- Deutsch: Muttersprache`;

export function KurzprofilVorlageCard({ readOnly }: { readOnly: boolean }) {
  const settings = useData((s) => s.settings);
  const updateSettings = useData((s) => s.updateSettings);
  const user = useCurrentUser();
  const vorlage = settings.kurzprofilVorlage ?? null;
  const [file, setFile] = useState<File | null>(null);
  const [oben, setOben] = useState(vorlage?.obenMm ?? 45);
  const [unten, setUnten] = useState(vorlage?.untenMm ?? 25);
  const [vorhanden, setVorhanden] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!vorlage) return setVorhanden(null);
    let alive = true;
    void getFile(TEMPLATE_FILE_ID).then((f) => alive && setVorhanden(!!f));
    return () => {
      alive = false;
    };
  }, [vorlage]);

  const save = async () => {
    setBusy(true);
    try {
      let next: KurzprofilVorlage;
      if (file) {
        if (file.size > MAX_BYTES) throw new Error('Datei ist grösser als 5 MB');
        const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
        const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|svg|gif)$/i.test(file.name);
        if (!isPdf && !isImage) throw new Error('Bitte PDF (Briefpapier) oder Bild (Logo) wählen');
        const blob = isPdf || ['image/png', 'image/jpeg'].includes(file.type) ? file : await toPng(file);
        if (!(await putFile(TEMPLATE_FILE_ID, blob, file.name))) throw new Error('Speichern im Browser fehlgeschlagen');
        next = { name: file.name, typ: isPdf ? 'pdf' : 'bild', obenMm: oben, untenMm: unten };
      } else if (vorlage) {
        next = { ...vorlage, obenMm: oben, untenMm: unten };
      } else return;
      updateSettings({ kurzprofilVorlage: next });
      setFile(null);
      toast.success('Kurzprofil-Vorlage gespeichert');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Vorlage konnte nicht gespeichert werden');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!(await confirmDialog({ title: 'Vorlage entfernen', message: 'Kurzprofile werden danach ohne Logo erstellt.', confirmLabel: 'Entfernen' }))) return;
    await deleteFiles([TEMPLATE_FILE_ID]);
    updateSettings({ kurzprofilVorlage: null });
    toast.success('Vorlage entfernt');
  };

  const testPdf = async () => {
    setBusy(true);
    try {
      const c = { ...emptyCandidate(user?.id ?? ""), id: 'test', nr: 'K-TEST', vorname: 'Test', nachname: 'Profil', beruf: 'Musterberuf' } as Parameters<typeof buildKurzprofilPdf>[0]['candidate'];
      downloadBlob('Kurzprofil_Testseite.pdf', await buildKurzprofilPdf({ candidate: c, text: SAMPLE_TEXT, anonym: true, berater: user ?? null, settings }));
    } catch {
      toast.error('Testseite konnte nicht erstellt werden. Ist das PDF verschlüsselt?');
    } finally {
      setBusy(false);
    }
  };

  const dirty = !!file || (vorlage && (vorlage.obenMm !== oben || vorlage.untenMm !== unten));

  return (
    <Card className="mt-5">
      <CardHeader title="Kurzprofil-Vorlage" subtitle="Briefpapier (PDF, erste Seite) oder Logo (Bild). Die KI füllt nur den Text ein." />
      <CardBody className="space-y-4">
        {vorlage ? (
          <p className="text-sm">
            Aktuell: <strong>{vorlage.name}</strong> ({vorlage.typ === 'pdf' ? 'Briefpapier' : 'Logo'})
            {vorhanden === false && <span className="text-amber-700 dark:text-amber-300"> · Datei fehlt in diesem Browser, bitte neu hochladen</span>}
          </p>
        ) : (
          <p className="text-sm text-muted">Noch keine Vorlage. Kurzprofile erhalten den Firmennamen als Kopfzeile.</p>
        )}
        <fieldset disabled={readOnly} className="space-y-4">
          <FileDropzone accept=".pdf,image/png,image/jpeg,image/webp,image/svg+xml" file={file} onFile={setFile} title="Vorlage wählen" hint="PDF mit Logo und Fusszeile (A4) oder Logo als PNG/JPG, max. 5 MB" />
          <FormGrid>
            <Field label="Rand oben (mm)" hint="Platz für Logo/Kopfzeile">
              <NumberInput min={10} max={120} value={oben} onChange={(v) => setOben(v ?? 45)} />
            </Field>
            <Field label="Rand unten (mm)" hint="Platz für Fusszeile">
              <NumberInput min={10} max={80} value={unten} onChange={(v) => setUnten(v ?? 25)} />
            </Field>
          </FormGrid>
        </fieldset>
      </CardBody>
      <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">
        <Button icon={<FileDown size={15} />} loading={busy} onClick={testPdf}>
          Testseite (PDF)
        </Button>
        {!readOnly && vorlage && (
          <Button variant="ghost" icon={<Trash2 size={15} />} onClick={remove}>
            Entfernen
          </Button>
        )}
        {!readOnly && (
          <Button variant="primary" disabled={!dirty} loading={busy} onClick={save}>
            Vorlage speichern
          </Button>
        )}
      </div>
    </Card>
  );
}
