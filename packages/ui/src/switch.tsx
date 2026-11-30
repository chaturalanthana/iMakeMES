import type { InputHTMLAttributes } from 'react';
import { cn } from './cn.js';

export function Switch({
  id,
  checked,
  disabled,
  className,
  onCheckedChange,
  onLabel = 'Yes',
  offLabel = 'No',
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> & {
  checked: boolean;
  onCheckedChange?: (checked: boolean) => void;
  onLabel?: string;
  offLabel?: string;
}) {
  return (
    <span className={cn('ibilz-switch', checked && 'is-on', disabled && 'is-disabled', className)}>
      <input
        {...props}
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onCheckedChange?.(event.target.checked)}
      />
      <span className="ibilz-switch__track" aria-hidden>
        <span className="ibilz-switch__thumb" />
      </span>
      <span className="ibilz-switch__label">{checked ? onLabel : offLabel}</span>
    </span>
  );
}
