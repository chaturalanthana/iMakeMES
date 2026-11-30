/** Shared action icons for labeled buttons (icon + text). */

const iconClass = 'h-4 w-4 shrink-0';

export function PlusIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M8 3v10M3 8h10" strokeLinecap="round" />
    </svg>
  );
}

export function TrashIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path
        d="M3.5 4.5h9M6.5 4.5V3.5h3v1M5.5 4.5l.5 8h4l.5-8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SearchIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <circle cx="7" cy="7" r="4.5" />
      <path d="m10.5 10.5 3 3" strokeLinecap="round" />
    </svg>
  );
}

export function ResetIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M3 8a5 5 0 1 0 1.5-3.5" strokeLinecap="round" />
      <path d="M3 3.5v3h3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SaveIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M3.5 3.5h7L12.5 5.5v7h-9v-9Z" strokeLinejoin="round" />
      <path d="M5.5 3.5v3h5v-3M5.5 12.5v-3h5v3" strokeLinecap="round" />
    </svg>
  );
}

export function CancelIcon({ className = iconClass }: { className?: string } = {}) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="m4.5 4.5 7 7M11.5 4.5l-7 7" strokeLinecap="round" />
    </svg>
  );
}

export function PencilIcon() {
  return (
    <svg viewBox="0 0 16 16" className={iconClass} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M11.5 2.5 13.5 4.5 6 12H4v-2L11.5 2.5Z" strokeLinejoin="round" />
      <path d="m10 4 2 2" strokeLinecap="round" />
    </svg>
  );
}

export function QrIcon({ className = iconClass }: { className?: string } = {}) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M2.5 2.5h4v4h-4v-4ZM9.5 2.5h4v4h-4v-4ZM2.5 9.5h4v4h-4v-4Z" strokeLinejoin="round" />
      <path d="M9.5 9.5h2v2h-2v-2ZM12.5 9.5v2M9.5 12.5h2M12.5 12.5h1v1h-1v-1Z" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
