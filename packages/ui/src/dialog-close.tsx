import * as Dialog from '@radix-ui/react-dialog';
import { cn } from './cn.js';

export function DialogCloseButton({ className }: { className?: string }) {
  return (
    <Dialog.Close
      type="button"
      aria-label="Close"
      className={cn(
        'inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] border border-transparent text-[var(--color-muted)] transition-colors hover:border-[var(--color-line)] hover:bg-[var(--color-bg)] hover:text-[var(--color-ink)]',
        className,
      )}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden
        className="h-5 w-5"
      >
        <path d="M18 6 6 18M6 6l12 12" />
      </svg>
    </Dialog.Close>
  );
}
