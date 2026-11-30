import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from './cn.js';
import { pageActionKind, PageActionIcon, usePageActionsCompact } from './page-actions.js';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'ghost'
  | 'danger'
  | 'accent'
  | 'print'
  | 'draft';

export function Button({
  variant = 'primary',
  loading = false,
  className,
  type = 'button',
  disabled,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  loading?: boolean;
  children?: ReactNode;
}) {
  const compact = usePageActionsCompact();
  const action = compact ? pageActionKind(children) : null;
  if (action) {
    return (
      <button
        type={type}
        {...props}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        aria-label={action.label}
        className={cn('ibilz-page-action', action.kind === 'plus' && 'is-brand', className)}
      >
        {loading ? <span className="ibilz-btn__spinner" aria-hidden /> : <PageActionIcon kind={action.kind} />}
      </button>
    );
  }
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn('ibilz-btn', `ibilz-btn--${variant}`, loading && 'is-loading', className)}
      {...props}
    >
      {loading ? <span className="ibilz-btn__spinner" aria-hidden /> : null}
      {children}
    </button>
  );
}
