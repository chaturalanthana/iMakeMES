import { cn } from './cn.js';

const tones: Record<string, string> = {
  draft: 'bg-[var(--color-bg)] text-[var(--color-muted)]',
  published: 'bg-[#76b852]/12 text-[var(--color-success)]',
  unpublished: 'bg-[var(--color-bg)] text-[var(--color-muted)]',
  approved: 'bg-amber-50 text-[var(--color-warning)]',
  posted: 'bg-[#76b852]/12 text-[var(--color-success)]',
  converted: 'bg-sky-50 text-sky-800',
  completed: 'bg-[#76b852]/12 text-[var(--color-success)]',
  cancelled: 'bg-[var(--color-bg)] text-[var(--color-muted)]',
  voided: 'bg-red-50 text-[var(--color-danger)]',
  reversed: 'bg-red-50 text-[var(--color-danger)]',
  returned: 'bg-amber-50 text-[var(--color-warning)]',
  partially_settled: 'bg-sky-50 text-sky-800',
  settled: 'bg-[#76b852]/12 text-[var(--color-success)]',
  active: 'bg-[#76b852]/12 text-[var(--color-success)]',
  inactive: 'bg-[var(--color-bg)] text-[var(--color-muted)]',
  open: 'bg-sky-50 text-sky-800',
  held: 'bg-amber-50 text-[var(--color-warning)]',
  planned: 'bg-sky-50 text-sky-800',
  in_progress: 'bg-amber-50 text-[var(--color-warning)]',
  partially_completed: 'bg-sky-50 text-sky-800',
  archived: 'bg-[var(--color-bg)] text-[var(--color-muted)]',
  on_hold: 'bg-[var(--color-bg)] text-[var(--color-muted)]',
  under_warranty: 'bg-[#76b852]/12 text-[var(--color-success)]',
  expired: 'bg-red-50 text-[var(--color-danger)]',
  no_warranty: 'bg-[var(--color-bg)] text-[var(--color-muted)]',
  not_applicable: 'bg-[var(--color-bg)] text-[var(--color-muted)]',
  not_invoiced: 'bg-[var(--color-bg)] text-[var(--color-muted)]',
  partially_invoiced: 'bg-sky-50 text-sky-800',
  fully_invoiced: 'bg-[#76b852]/12 text-[var(--color-success)]',
  default: 'bg-[var(--color-bg)] text-[var(--color-ink)]',
};

const documentTones: Record<string, string> = {
  draft: 'border border-amber-300 bg-amber-50 text-amber-950',
  approved: 'border border-amber-300 bg-amber-50 text-amber-950',
  posted: 'border border-[#5a9a38] bg-[#e7f6dc] text-[#1f4d12]',
  converted: 'border border-sky-300 bg-sky-50 text-sky-950',
  completed: 'border border-[#5a9a38] bg-[#e7f6dc] text-[#1f4d12]',
  cancelled: 'border border-[var(--color-danger)] bg-red-50 text-[var(--color-danger)]',
  voided: 'border border-[var(--color-danger)] bg-red-50 text-[var(--color-danger)]',
  reversed: 'border border-[var(--color-danger)] bg-red-50 text-[var(--color-danger)]',
  returned: 'border border-amber-300 bg-amber-50 text-amber-950',
  partially_settled: 'border border-sky-300 bg-sky-50 text-sky-950',
  settled: 'border border-[#5a9a38] bg-[#e7f6dc] text-[#1f4d12]',
  active: 'border border-[#5a9a38] bg-[#e7f6dc] text-[#1f4d12]',
  open: 'border border-sky-300 bg-sky-50 text-sky-950',
  held: 'border border-amber-300 bg-amber-50 text-amber-950',
  in_progress: 'border border-amber-300 bg-amber-50 text-amber-950',
  default: 'border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]',
};

export function StatusBadge({
  status,
  size = 'default',
}: {
  status: string;
  size?: 'default' | 'document';
}) {
  const prominent = size === 'document';
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full capitalize',
        prominent
          ? 'h-8 px-4 text-[16px] font-bold leading-none tracking-wide'
          : 'px-2 py-0.5 text-xs font-medium',
        prominent ? (documentTones[status] ?? documentTones.default) : (tones[status] ?? tones.default),
      )}
    >
      {status.replaceAll('_', ' ')}
    </span>
  );
}
