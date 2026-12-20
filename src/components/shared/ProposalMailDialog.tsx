import { useEffect, useMemo, useState } from 'react';
import { Download, ExternalLink, MailPlus, Sparkles } from 'lucide-react';
import type { Candidate, DocumentRef } from '@/types';
import { emailTemplate } from '@/domain/templates';
import { fullName } from '@/domain/format';
import { generateText } from '@/lib/ai';
import { buildEml, type EmlAttachment } from '@/lib/eml';
import { formatBytes } from '@/lib/files';
import { downloadBlob, getFile } from '@/lib/filestore';
import { createOutlookDraft, outlookToken } from '@/lib/outlook';
import { buildKurzprofilPdf, kurzprofilFileName } from '@/lib/kurzprofil-pdf';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { toast } from '@/store/ui';
import { Button, Callout, Checkbox, Field, Input, Modal, Select, Textarea } from '@/components/ui';

/** Typen, die beim Vorschlag standardmässig angehängt werden */
const STANDARD_ANHANG = ['Arbeitszeugnis', 'Diplom', 'Zertifikat'];
/** Ab dieser Grösse lehnen viele Mailserver ab */
const MAX_MAIL_BYTES = 15 * 1024 * 1024;

/**
 * Kandidat per E-Mail einem Kunden vorschlagen: Kurzprofil (PDF) und Zeugnisse
 * werden als Anhang in einen E-Mail-Entwurf (.eml) gelegt, der im eigenen
 * Mailprogramm geöffnet, geprüft und von dort versendet wird.
 */
export function ProposalMailDialog({ open, onClose, candidate: c, jobId: initialJobId }: { open: boolean; onClose: () => void; candidate: Candidate; jobId?: string }) {
  const jobs = useData((s) => s.jobs);
  const companies = useData((s) => s.companies);
  const users = useData((s) => s.users);
  const settings = useData((s) => s.settings);
  const addActivity = useData((s) => s.addActivity);
  const user = useCurrentUser();

  const [jobId, setJobId] = useState('');
  const [to, setTo] = useState('');
  const [betreff, setBetreff] = useState('');
  const [text, setText] = useState('');
  const [mitProfil, setMitProfil] = useState(true);
  const [docIds, setDocIds] = useState<string[]>([]);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [draftLink, setDraftLink] = useState<{ url: string; account: string } | null>(null);

  const job = jobs.find((j) => j.id === jobId);
  const company = companies.find((f) => f.id === job?.companyId);
  const contact = company?.kontakte.find((k) => k.id === job?.kontaktId) ?? company?.kontakte[0];
  const anonym = c.kurzprofilAnonym ?? true;
  const berater = users.find((u) => u.id === (c.kurzprofilBeraterId ?? c.betreuerId)) ?? user ?? null;
  const offeneJobs = useMemo(() => jobs.filter((j) => j.id === initialJobId || j.status === 'Offen' || j.status === 'In Bearbeitung'), [jobs, initialJobId]);
  const hatProfil = !!c.kurzprofil.trim();

  // Beim Öffnen zurücksetzen
  useEffect(() => {
    if (!open) return;
    setJobId(initialJobId ?? '');
    setMitProfil(true);
    setDocIds(c.dokumente.filter((d) => d.datei && STANDARD_ANHANG.includes(d.typ)).map((d) => d.id));
    setConsent(false);
    setDraftLink(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialJobId, c.id]);

  // Empfänger und Text folgen der gewählten Vakanz
  useEffect(() => {
    if (!open) return;
    setTo(contact?.email || company?.email || '');
    const t = emailTemplate('vorstellung', { candidate: c, job, company, contact, settings, absender: berater?.name ?? '' });
    setBetreff(t.betreff);
    setText(t.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, jobId]);

  const gewaehlt = c.dokumente.filter((d) => docIds.includes(d.id));
  const groesse = gewaehlt.reduce((sum, d) => sum + (d.groesse ?? 0), 0);
  const nameSichtbar = anonym && mitProfil && gewaehlt.length > 0;
  const anhangNamen = [...(mitProfil && hatProfil ? [kurzprofilFileName(c, anonym)] : []), ...gewaehlt.map((d) => d.name)];
  const toggleDoc = (d: DocumentRef, on: boolean) => setDocIds((ids) => (on ? [...ids, d.id] : ids.filter((x) => x !== d.id)));

  const withAi = async () => {
    setAiBusy(true);
    const res = await generateText(
      {
        kind: 'email',
        emailKind: 'Kandidatenvorstellung an Kunde',
        context: {
          // Bei anonymem Kurzprofil geht kein Name an die KI
          kandidat: { name: anonym ? null : fullName(c), beruf: c.beruf, erfahrungJahre: c.erfahrungJahre, skills: c.skills.slice(0, 6), verfuegbarAb: c.verfuegbarAb },
          vakanz: job ? { titel: job.titel, ort: job.ort, pensum: job.pensum } : null,
          kunde: company?.name ?? null,
          kontaktperson: contact ? { anrede: contact.anrede, vorname: contact.vorname, nachname: contact.nachname, funktion: contact.funktion } : null,
          absender: { name: berater?.name, firma: settings.firmenname, telefon: settings.telefon },
          anhang: anhangNamen.length ? 'Kurzprofil und Zeugnisse im Anhang' : null,
        },
      },
      () => emailTemplate('vorstellung', { candidate: c, job, company, contact, settings, absender: berater?.name ?? '' }),
    );
    setBetreff(res.betreff);
    setText(res.text);
    if (res.warning) toast.info(res.warning);
    setAiBusy(false);
  };

  const collect = async (): Promise<EmlAttachment[]> => {
    const out: EmlAttachment[] = [];
    if (mitProfil && hatProfil) {
      const pdf = await buildKurzprofilPdf({ candidate: c, text: c.kurzprofil, anonym, berater, settings });
      out.push({ name: kurzprofilFileName(c, anonym), type: 'application/pdf', data: new Uint8Array(await pdf.arrayBuffer()) });
    }
    for (const d of gewaehlt) {
      const f = await getFile(d.id);
      if (!f) throw new Error(`Originaldatei «${d.name}» fehlt in diesem Browser`);
      out.push({ name: d.name, type: f.type, data: new Uint8Array(await f.blob.arrayBuffer()) });
    }
    return out;
  };

  const log = (weg = 'Entwurf') =>
    addActivity({
      typ: 'E-Mail',
      betreff: `Vorschlag per E-Mail: ${betreff}`,
      beschreibung: `${weg} erstellt für ${to}${company ? ` (${company.name})` : ''}. Anhänge: ${anhangNamen.join(', ') || 'keine'}. Einverständnis zur Weitergabe bestätigt.`,
      faelligAm: '', erledigt: true, bezug: { typ: 'candidate', id: c.id }, userId: user?.id ?? '', auto: false,
    });

  const run = async (mode: 'eml' | 'dateien') => {
    setBusy(true);
    try {
      const anhaenge = await collect();
      if (mode === 'eml') {
        downloadBlob(`Vorschlag_${c.nr}.eml`, new Blob([buildEml({ to, subject: betreff, text, attachments: anhaenge })], { type: 'message/rfc822' }));
        toast.success('E-Mail-Entwurf erstellt – Datei öffnen, prüfen und im Mailprogramm senden');
      } else {
        anhaenge.forEach((a, i) => window.setTimeout(() => downloadBlob(a.name, new Blob([a.data as BlobPart], { type: a.type })), i * 250));
        toast.success(`${anhaenge.length} Anhänge heruntergeladen`);
      }
      log();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Entwurf konnte nicht erstellt werden');
    } finally {
      setBusy(false);
    }
  };

  const outlook = settings.outlook ?? null;
  const toOutlook = async () => {
    if (!outlook) return;
    setBusy(true);
    try {
      // Zuerst anmelden: das Anmeldefenster muss direkt auf den Klick folgen
      const { token, account } = await outlookToken(outlook);
      const draft = await createOutlookDraft({ to, subject: betreff, text, attachments: await collect() }, token);
      log(`Outlook-Entwurf (${account})`);
      setDraftLink({ url: draft.webLink, account });
    } catch (e) {
      toast.error(e instanceof Error ? e.message.slice(0, 220) : 'Outlook-Entwurf konnte nicht erstellt werden');
    } finally {
      setBusy(false);
    }
  };

  const bereit = consent && !!jobId && /^\S+@\S+\.\S+$/.test(to.trim()) && !!betreff.trim() && !!text.trim();

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Per E-Mail vorschlagen"
      subtitle={`${anonym ? c.nr : fullName(c)} · ${c.beruf}`}
      footer={draftLink ? undefined : (
        <>
          <Button icon={<Download size={15} />} disabled={!bereit || anhangNamen.length === 0} loading={busy} onClick={() => run('dateien')}>
            Nur Anhänge
          </Button>
          <Button variant={outlook ? 'secondary' : 'primary'} icon={<MailPlus size={15} />} disabled={!bereit} loading={busy} onClick={() => run('eml')}>
            {outlook ? 'Als Datei (.eml)' : 'E-Mail-Entwurf öffnen'}
          </Button>
          {outlook && (
            <Button variant="primary" icon={<MailPlus size={15} />} disabled={!bereit} loading={busy} onClick={toOutlook}>
              Entwurf in Outlook
            </Button>
          )}
        </>
      )}
    >
      {draftLink ? (
        <div className="space-y-4 py-2">
          <Callout tone="success">
            Der Entwurf liegt im Outlook-Postfach von <strong>{draftLink.account}</strong> im Ordner «Entwürfe». Es wurde nichts gesendet.
          </Callout>
          <p className="text-sm">Bitte in Outlook Empfänger, Text und Anhänge prüfen und dort senden.</p>
          <div className="flex flex-wrap gap-2">
            <a href={draftLink.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-2 rounded-lg bg-brand px-3.5 text-sm font-semibold text-brand-fg hover:bg-brand-hover">
              <ExternalLink size={15} /> Entwurf in Outlook öffnen
            </a>
            <Button onClick={onClose}>Schliessen</Button>
          </div>
        </div>
      ) : (
      <div className="space-y-4">
        <Field label="Vakanz" required>
          <Select value={jobId} onChange={(e) => setJobId(e.target.value)}>
            <option value="">Bitte wählen</option>
            {offeneJobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.titel} · {companies.find((f) => f.id === j.companyId)?.name ?? '–'}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="An" required hint={contact ? `${contact.vorname} ${contact.nachname}${contact.funktion ? `, ${contact.funktion}` : ''}` : undefined}>
          <Input type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="kontakt@kunde.ch" />
        </Field>
        <Field label="Betreff" required>
          <Input value={betreff} onChange={(e) => setBetreff(e.target.value)} />
        </Field>
        <Field label="Text" required>
          <Textarea rows={9} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <div className="flex justify-end">
          <Button size="sm" variant="soft" icon={<Sparkles size={14} />} loading={aiBusy} onClick={withAi}>
            Mit KI formulieren
          </Button>
        </div>

        <div>
          <p className="mb-2 text-[12.5px] font-semibold text-muted">Anhänge{groesse ? ` · Dokumente ${formatBytes(groesse)}` : ''}</p>
          <div className="space-y-2 rounded-xl border border-line p-3">
            <Checkbox
              checked={mitProfil && hatProfil}
              disabled={!hatProfil}
              onChange={setMitProfil}
              label={
                <span>
                  Kurzprofil (PDF){' '}
                  <span className="text-muted">
                    {hatProfil ? `${anonym ? 'anonymisiert' : 'mit Name'}, Kontakt ${berater?.name ?? '–'}` : 'noch nicht erstellt – zuerst im Reiter «Kurzprofil» erstellen'}
                  </span>
                </span>
              }
            />
            {c.dokumente.map((d) => (
              <Checkbox
                key={d.id}
                className="flex"
                checked={docIds.includes(d.id)}
                disabled={!d.datei}
                onChange={(on) => toggleDoc(d, on)}
                label={
                  <span className="min-w-0 break-words">
                    {d.name} <span className="text-muted">{d.typ}{d.datei ? (d.groesse ? `, ${formatBytes(d.groesse)}` : '') : ', Original nicht gespeichert'}</span>
                  </span>
                }
              />
            ))}
            {c.dokumente.length === 0 && <p className="text-[12.5px] text-muted">Keine Dokumente erfasst. Zeugnisse im Reiter «Dokumente» hochladen.</p>}
          </div>
        </div>

        {nameSichtbar && <Callout tone="warn">Das Kurzprofil ist anonymisiert, die gewählten Dokumente enthalten aber in der Regel Name und Adresse.</Callout>}
        {groesse > MAX_MAIL_BYTES && <Callout tone="warn">Die Anhänge sind zusammen grösser als 15 MB. Viele Mailserver lehnen das ab.</Callout>}

        <div className="rounded-xl border border-line bg-surface-2 p-3">
          <Checkbox
            checked={consent}
            onChange={setConsent}
            label={
              <span>
                Die Weitergabe erfolgt für diese Vakanz{company ? ` an ${company.name}` : ''}. Kandidat/in ist informiert und einverstanden.
              </span>
            }
          />
          <p className="mt-1.5 pl-6 text-[12px] text-muted">Es wird nichts automatisch versendet. {outlook ? 'Der Entwurf wird in Ihrem Outlook-Postfach abgelegt; dort prüfen und senden.' : 'Der Entwurf öffnet sich in Outlook oder Apple Mail; dort prüfen und senden.'}</p>
        </div>
      </div>
      )}
    </Modal>
  );
}
