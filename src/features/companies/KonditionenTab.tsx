import { useState, type ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Company, Faktor, Kostenstelle } from '@/types';
import { uid } from '@/domain/ids';
import { useData } from '@/store/data';
import { toast } from '@/store/ui';
import { Button, Card, CardBody, CardHeader, IconButton, Input, NumberInput } from '@/components/ui';

/** Kleine Tabelle mit Zeilen hinzufügen/entfernen und «Speichern» */
function RowsCard<T extends { id: string }>({
  title,
  subtitle,
  rows,
  empty,
  columns,
  blank,
  isValid,
  onSave,
}: {
  title: string;
  subtitle: string;
  rows: T[];
  empty: string;
  columns: {
    label: string;
    width: string;
    render: (r: T, set: (p: Partial<T>) => void) => ReactNode;
  }[];
  blank: () => T;
  isValid: (r: T) => boolean;
  onSave: (rows: T[]) => T[];
}) {
  const [draft, setDraft] = useState(rows);
  const dirty = JSON.stringify(draft) !== JSON.stringify(rows);
  const invalid = draft.some((r) => !isValid(r));
  const grid = {
    gridTemplateColumns: `${columns.map((c) => c.width).join(' ')} 2.25rem`,
  };

  return (
    <Card>
      <CardHeader
        title={title}
        subtitle={subtitle}
        actions={
          <Button size="sm" icon={<Plus size={14} />} onClick={() => setDraft((d) => [...d, blank()])}>
            Zeile
          </Button>
        }
      />
      <CardBody>
        {draft.length === 0 ? (
          <p className="text-sm text-subtle">{empty}</p>
        ) : (
          <div className="space-y-2">
            <div className="grid gap-2 text-[12px] font-semibold text-muted" style={grid}>
              {columns.map((c) => (
                <span key={c.label}>{c.label}</span>
              ))}
            </div>
            {draft.map((r) => (
              <div key={r.id} className="grid items-center gap-2" style={grid}>
                {columns.map((c) => (
                  <div key={c.label}>{c.render(r, (p) => setDraft((d) => d.map((x) => (x.id === r.id ? { ...x, ...p } : x))))}</div>
                ))}
                <IconButton label="Zeile entfernen" tone="danger" onClick={() => setDraft((d) => d.filter((x) => x.id !== r.id))}>
                  <Trash2 size={15} />
                </IconButton>
              </div>
            ))}
          </div>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" disabled={!dirty} onClick={() => setDraft(rows)}>
            Verwerfen
          </Button>
          <Button
            variant="primary"
            disabled={!dirty || invalid}
            onClick={() => {
              setDraft(onSave(draft));
            }}
          >
            Speichern
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

export function KonditionenTab({ company: f }: { company: Company }) {
  const update = useData((s) => s.updateCompany);
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <RowsCard<Faktor>
        title="Faktoren (Verleih)"
        subtitle="Tarif = Bruttolohn × Faktor, je Beruf mit dem Kunden vereinbart"
        rows={f.faktoren ?? []}
        empty="Noch keine Faktoren vereinbart."
        blank={() => ({ id: uid(), beruf: '', faktor: null })}
        isValid={(r) => !!r.beruf.trim() && r.faktor !== null && r.faktor > 0}
        columns={[
          {
            label: 'Beruf / Funktion',
            width: 'minmax(0,1fr)',
            render: (r, set) => <Input value={r.beruf} aria-label="Beruf" onChange={(e) => set({ beruf: e.target.value } as Partial<Faktor>)} />,
          },
          {
            label: 'Faktor',
            width: '7rem',
            render: (r, set) => <NumberInput aria-label="Faktor" min={0} step={0.01} value={r.faktor} onChange={(v) => set({ faktor: v } as Partial<Faktor>)} />,
          },
        ]}
        onSave={(rows) => {
          const data = rows.map((r) => ({ ...r, beruf: r.beruf.trim() }));
          update(f.id, { faktoren: data });
          toast.success('Faktoren gespeichert');
          return data;
        }}
      />
      <RowsCard<Kostenstelle>
        title="Kostenstellen"
        subtitle="Für Rapporte und Rechnungen des Kunden"
        rows={f.kostenstellen ?? []}
        empty="Keine Kostenstellen erfasst."
        blank={() => ({ id: uid(), nr: '', bezeichnung: '' })}
        isValid={(r) => !!r.nr.trim()}
        columns={[
          {
            label: 'Nr.',
            width: '7rem',
            render: (r, set) => <Input value={r.nr} aria-label="Kostenstellen-Nr." onChange={(e) => set({ nr: e.target.value } as Partial<Kostenstelle>)} />,
          },
          {
            label: 'Bezeichnung',
            width: 'minmax(0,1fr)',
            render: (r, set) => <Input value={r.bezeichnung} aria-label="Bezeichnung" onChange={(e) => set({ bezeichnung: e.target.value } as Partial<Kostenstelle>)} />,
          },
        ]}
        onSave={(rows) => {
          const data = rows.map((r) => ({
            ...r,
            nr: r.nr.trim(),
            bezeichnung: r.bezeichnung.trim(),
          }));
          update(f.id, { kostenstellen: data });
          toast.success('Kostenstellen gespeichert');
          return data;
        }}
      />
    </div>
  );
}
