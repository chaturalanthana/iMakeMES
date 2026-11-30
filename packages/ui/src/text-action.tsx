import type { ButtonHTMLAttributes } from 'react';
import { cn } from './cn.js';

export function TextAction({
  tone = 'brand',
  className,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'brand' | 'danger' | 'muted';
}) {
  return (
    <button
      type={type}
      className={cn(
        'ibilz-row-action cursor-pointer',
        tone === 'danger' && 'is-danger',
        tone === 'muted' && 'is-muted',
        className,
      )}
      {...props}
    />
  );
}
