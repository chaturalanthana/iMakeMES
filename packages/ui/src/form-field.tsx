import type { ChangeEvent, ComponentPropsWithRef, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';
import { cn } from './cn.js';
import { DatePicker as CalendarDatePicker } from './date-picker.js';

const fieldControlClass =
  'h-11 rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 text-[15px] outline-none transition-colors focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand)]/20';

type FilterIconKind =
  | 'user'
  | 'truck'
  | 'pin'
  | 'box'
  | 'book'
  | 'store'
  | 'bed'
  | 'bolt'
  | 'layers'
  | 'hash'
  | 'palette'
  | 'ruler'
  | 'calendar'
  | 'toggle'
  | 'tag';

function iconForLabel(label: string, hint?: string): FilterIconKind {
  const key = `${label} ${hint ?? ''}`.toLowerCase();
  if (/\b(customer|user|guest|buyer)\b/.test(key)) return 'user';
  if (/\b(supplier|vendor)\b/.test(key)) return 'truck';
  if (/\b(location|warehouse|branch|site)\b/.test(key)) return 'pin';
  if (/\b(product|item|material|fabric|sku)\b/.test(key)) return 'box';
  if (/\b(account|ledger)\b/.test(key)) return 'book';
  if (/\b(channel|sales)\b/.test(key)) return 'store';
  if (/\b(stay|booking|room)\b/.test(key)) return 'bed';
  if (/\b(action|status)\b/.test(key)) return 'bolt';
  if (/\b(entity|type|category)\b/.test(key)) return 'layers';
  if (/\b(correlation|reference|ref)\b/.test(key)) return 'hash';
  if (/\b(colour|color)\b/.test(key)) return 'palette';
  if (/\b(width|size|length|height|dimension)\b/.test(key)) return 'ruler';
  if (/\b(date|day)\b/.test(key) || hint === 'date') return 'calendar';
  if (/\b(amount|price|qty|quantity|number)\b/.test(key) || hint === 'number') return 'hash';
  if (/\b(yes|no)\b/.test(key) || hint === 'yes_no') return 'toggle';
  return 'tag';
}

function FilterLabelIcon({ kind }: { kind: FilterIconKind }) {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  if (kind === 'user') {
    return (
      <svg {...common}>
        <path d="M20 21a8 8 0 0 0-16 0" />
        <circle cx="12" cy="8" r="4" />
      </svg>
    );
  }
  if (kind === 'truck') {
    return (
      <svg {...common}>
        <path d="M3 7h11v10H3Z" />
        <path d="M14 10h4l3 3v4h-7" />
        <circle cx="7" cy="18" r="2" />
        <circle cx="18" cy="18" r="2" />
      </svg>
    );
  }
  if (kind === 'pin') {
    return (
      <svg {...common}>
        <path d="M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11Z" />
        <circle cx="12" cy="10" r="2.5" />
      </svg>
    );
  }
  if (kind === 'box') {
    return (
      <svg {...common}>
        <path d="M3 8 12 3l9 5-9 5-9-5Z" />
        <path d="M3 8v8l9 5 9-5V8" />
        <path d="M12 13v8" />
      </svg>
    );
  }
  if (kind === 'book') {
    return (
      <svg {...common}>
        <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2Z" />
        <path d="M6 3v16" />
      </svg>
    );
  }
  if (kind === 'store') {
    return (
      <svg {...common}>
        <path d="M4 10 6 4h12l2 6" />
        <path d="M4 10h16v9H4Z" />
        <path d="M9 19v-5h6v5" />
      </svg>
    );
  }
  if (kind === 'bed') {
    return (
      <svg {...common}>
        <path d="M3 18V8" />
        <path d="M3 14h18v4" />
        <path d="M7 14v-3h5v3" />
        <path d="M21 18V11" />
      </svg>
    );
  }
  if (kind === 'bolt') {
    return (
      <svg {...common}>
        <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />
      </svg>
    );
  }
  if (kind === 'layers') {
    return (
      <svg {...common}>
        <path d="m12 3 9 5-9 5-9-5 9-5Z" />
        <path d="m3 12 9 5 9-5" />
      </svg>
    );
  }
  if (kind === 'hash') {
    return (
      <svg {...common}>
        <path d="M5 9h14" />
        <path d="M5 15h14" />
        <path d="M9 4 7 20" />
        <path d="m17 4-2 16" />
      </svg>
    );
  }
  if (kind === 'palette') {
    return (
      <svg {...common}>
        <path d="M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 0-4h-1a2 2 0 0 1-2-2 5 5 0 0 1 5-5h1a4 4 0 0 0 0-7h-5Z" />
        <circle cx="8" cy="10" r="1" fill="currentColor" />
        <circle cx="10" cy="7" r="1" fill="currentColor" />
      </svg>
    );
  }
  if (kind === 'ruler') {
    return (
      <svg {...common}>
        <path d="M4 14 14 4l6 6-10 10-6-6Z" />
        <path d="m8 10 2 2" />
        <path d="m11 7 2 2" />
      </svg>
    );
  }
  if (kind === 'calendar') {
    return (
      <svg {...common}>
        <rect x="4" y="5" width="16" height="15" rx="2" />
        <path d="M8 3v4" />
        <path d="M16 3v4" />
        <path d="M4 10h16" />
      </svg>
    );
  }
  if (kind === 'toggle') {
    return (
      <svg {...common}>
        <rect x="3" y="7" width="18" height="10" rx="5" />
        <circle cx="15" cy="12" r="3" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M20.5 13.5 13 21a2 2 0 0 1-2.8 0L3 13.8V4h9.8l7.7 7.7a2 2 0 0 1 0 2.8Z" />
      <circle cx="7.5" cy="7.5" r="1.2" fill="currentColor" />
    </svg>
  );
}

export function FilterField({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  /** Extra word used to pick the icon, such as a parameter type. */
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="ibilz-filter-row">
      <label className="ibilz-filter-row__label" htmlFor={htmlFor}>
        <FilterLabelIcon kind={iconForLabel(label, hint)} />
        <span>{label}</span>
      </label>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function FormField({
  label,
  htmlFor,
  error,
  help,
  required,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  help?: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex w-full min-w-0 flex-col gap-2">
      <label htmlFor={htmlFor} className="text-sm font-medium leading-none text-[var(--color-ink)]">
        {label}
        {required ? <span className="text-[var(--color-danger)]"> *</span> : null}
      </label>
      {children}
      {help && !error ? <span className="text-xs text-[var(--color-muted)]">{help}</span> : null}
      {error ? <span className="text-xs text-[var(--color-danger)]">{error}</span> : null}
    </div>
  );
}

export function TextInput({
  className,
  autoComplete = 'off',
  ref,
  ...props
}: ComponentPropsWithRef<'input'>) {
  return (
    <input
      ref={ref}
      {...props}
      className={cn(fieldControlClass, className)}
      autoComplete={autoComplete}
    />
  );
}

export function SelectInput({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(fieldControlClass, 'w-full', className)} {...props} />;
}

export function DateInput({
  className,
  value,
  onChange,
  id,
  disabled,
  placeholder,
  variant = 'field',
  'aria-label': ariaLabel,
}: InputHTMLAttributes<HTMLInputElement> & { variant?: 'field' | 'sheet' }) {
  return (
    <CalendarDatePicker
      id={id}
      className={className}
      disabled={disabled}
      placeholder={placeholder ?? 'Select date'}
      aria-label={ariaLabel}
      variant={variant}
      value={typeof value === 'string' ? value : ''}
      onChange={(next) => {
        onChange?.({
          target: { value: next },
          currentTarget: { value: next },
        } as ChangeEvent<HTMLInputElement>);
      }}
    />
  );
}
