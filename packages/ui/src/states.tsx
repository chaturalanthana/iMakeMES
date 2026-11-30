import type { ReactNode } from 'react';
import { cn } from './cn.js';

function EmptyIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="ibilz-empty-state__icon-svg"
      aria-hidden
    >
      <path d="M4 7.5h16v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19.5v-12Z" />
      <path d="M8 7.5V6a4 4 0 0 1 8 0v1.5" />
      <path d="M9.5 12.5h5" />
    </svg>
  );
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="ibilz-empty-state ibilz-empty-state--loading">
      <p className="ibilz-empty-state__title">{label}</p>
    </div>
  );
}

export function EmptyState({
  title,
  detail,
  icon,
  className,
}: {
  title: string;
  detail?: string;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('ibilz-empty-state', className)} role="status">
      <div className="ibilz-empty-state__icon">{icon ?? <EmptyIcon />}</div>
      <p className="ibilz-empty-state__title">{title}</p>
      {detail ? <p className="ibilz-empty-state__detail">{detail}</p> : null}
    </div>
  );
}

export function ErrorState({ title, detail }: { title: string; detail?: string }) {
  return (
    <div className="ibilz-empty-state ibilz-empty-state--error" role="alert">
      <div className="ibilz-empty-state__icon" aria-hidden>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="ibilz-empty-state__icon-svg"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v5" />
          <path d="M12 16h.01" />
        </svg>
      </div>
      <p className="ibilz-empty-state__title">{title}</p>
      {detail ? <p className="ibilz-empty-state__detail">{detail}</p> : null}
    </div>
  );
}
