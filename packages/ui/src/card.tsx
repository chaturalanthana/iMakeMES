import type { HTMLAttributes } from 'react';
import { cn } from './cn.js';

export function Card({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return (
    <article
      className={cn(
        'bg-[var(--color-surface)] p-4',
        className,
      )}
      {...props}
    />
  );
}
