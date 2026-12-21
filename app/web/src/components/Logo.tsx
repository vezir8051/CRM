/* Eigenes Zeichen «R» auf Petrol, ohne Verlauf */
export function Logo() {
  return (
    <span className="inline-flex items-center gap-2 text-[15px] font-bold tracking-tight">
      <svg viewBox="0 0 32 32" width="24" height="24" aria-hidden="true">
        <rect width="32" height="32" rx="6" fill="var(--accent)" />
        <path d="M9 8h9a6 6 0 0 1 0 12h-4l6 5h-5l-6-5V8z" fill="var(--accent-fg)" />
      </svg>
      Rapport CRM
    </span>
  );
}
