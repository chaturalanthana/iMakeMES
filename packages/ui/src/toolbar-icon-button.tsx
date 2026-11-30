import type { ButtonHTMLAttributes } from 'react';
import { cn } from './cn.js';

type ToolbarIconTone = 'brand' | 'neutral' | 'danger';

function toneClassFor(tone: ToolbarIconTone) {
  if (tone === 'brand') {
    return 'bg-[var(--color-brand)]/14 text-[var(--color-brand-strong)] hover:bg-[var(--color-brand)]/22';
  }
  if (tone === 'danger') {
    return 'bg-[var(--color-danger)]/10 text-[var(--color-danger)] hover:bg-[var(--color-danger)]/16';
  }
  return 'bg-[var(--color-bg)] text-[var(--color-muted)] hover:bg-[var(--color-line)]/70 hover:text-[var(--color-ink)]';
}

function ToolbarIconButton({
  label,
  tone,
  badge,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  tone: ToolbarIconTone;
  badge?: number;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'toolbar-icon-btn relative inline-flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 p-0 transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50',
        toneClassFor(tone),
        className,
      )}
      {...props}
    >
      {children}
      {badge !== undefined && badge > 0 ? (
        <span className="absolute -right-0.5 -top-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-[var(--color-surface)] bg-[var(--color-danger)] px-1 text-[11px] font-bold leading-none text-white">
          {badge}
        </span>
      ) : null}
    </button>
  );
}

function CopyIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
    >
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-5 w-5"
    >
      <path d="M3 6h18" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  );
}

export function CreateIconButton({
  label,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <ToolbarIconButton label={label} tone="brand" className={className} {...props}>
      <span className="text-2xl font-bold leading-none">+</span>
    </ToolbarIconButton>
  );
}

export function DuplicateIconButton({
  label = 'Duplicate line',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label?: string }) {
  return (
    <ToolbarIconButton label={label} tone="neutral" className={className} {...props}>
      <CopyIcon />
    </ToolbarIconButton>
  );
}

export function DeleteIconButton({
  label,
  count,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  label?: string;
  count: number;
}) {
  const actionLabel = label ?? `Delete ${count} line${count === 1 ? '' : 's'}`;

  return (
    <ToolbarIconButton
      label={actionLabel}
      tone="danger"
      badge={count}
      className={className}
      {...props}
    >
      <TrashIcon />
    </ToolbarIconButton>
  );
}
