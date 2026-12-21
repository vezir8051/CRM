import { Link } from 'react-router';
import { ArrowLeft } from 'lucide-react';

/** Kopfzeile eines Datensatzes: «Nr | Name – Reiter», daneben Ort und Weg zurück zur Liste */
export function RecordBadge({ nr, name, section, ort, back }: { nr: string; name: string; section: string; ort?: string; back: { to: string; label: string } }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <Link to={back.to} title={`Zurück zu ${back.label}`} className="rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-brand">
        <ArrowLeft size={16} />
        <span className="sr-only">Zurück zu {back.label}</span>
      </Link>
      <div className="inline-flex min-w-0 items-center gap-2 rounded-lg bg-brand px-3 py-1.5 text-[13px] text-brand-fg">
        <span className="tabular-nums opacity-85">{nr}</span>
        <span className="opacity-50">|</span>
        <span className="truncate font-bold">{name}</span>
        <span className="opacity-85">– {section}</span>
      </div>
      {ort && <span className="rounded-lg bg-surface-2 px-2.5 py-1.5 text-[13px] text-muted">{ort}</span>}
    </div>
  );
}
