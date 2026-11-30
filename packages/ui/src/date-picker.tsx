import { useMemo, useRef, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { DayPicker } from 'react-day-picker';
import { cn } from './cn.js';
import { formatDateInput, formatDateLabel, parseDateInput, startOfToday } from './date-utils.js';

const triggerClassField =
  'inline-flex h-11 w-full min-w-0 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 text-left text-[15px] outline-none transition-colors hover:border-[var(--color-brand)]/45 focus-visible:border-[var(--color-brand)] focus-visible:ring-2 focus-visible:ring-[var(--color-brand)]/20 disabled:cursor-not-allowed disabled:opacity-50';

const triggerClassSheet =
  'flex h-full w-full min-w-0 cursor-pointer items-center gap-2 border-0 rounded-none bg-transparent px-3 text-left text-[13px] outline-none transition-colors hover:bg-transparent focus-visible:bg-[rgb(118_184_82/0.1)] focus-visible:shadow-[inset_0_0_0_1px_var(--color-brand)] disabled:cursor-not-allowed disabled:opacity-50';

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="h-4 w-4 shrink-0 text-[var(--color-muted)]" aria-hidden>
      <rect x="3" y="4.5" width="18" height="16" rx="2" />
      <path d="M8 3v3M16 3v3M3 9.5h18" />
    </svg>
  );
}

function dayPickerClassNames(range = false) {
  return {
    root: range ? 'ibilz-day-picker is-range' : 'ibilz-day-picker',
    months: 'ibilz-day-picker__months',
    month: 'ibilz-day-picker__month',
    month_caption: 'ibilz-day-picker__caption',
    caption_label: 'ibilz-day-picker__caption-label',
    nav: 'ibilz-day-picker__nav',
    button_previous: 'ibilz-day-picker__nav-btn is-previous',
    button_next: 'ibilz-day-picker__nav-btn is-next',
    month_grid: 'ibilz-day-picker__grid',
    weekdays: 'ibilz-day-picker__weekdays',
    weekday: 'ibilz-day-picker__weekday',
    week: 'ibilz-day-picker__week',
    day: 'ibilz-day-picker__day',
    day_button: 'ibilz-day-picker__day-btn',
    selected: 'is-selected',
    today: 'is-today',
    outside: 'is-outside',
    disabled: 'is-disabled',
    range_start: 'is-range-start',
    range_end: 'is-range-end',
    range_middle: 'is-range-middle',
  };
}

export type DateRangeValue = {
  from: string;
  to: string;
};

export function DatePicker({
  value,
  onChange,
  className,
  placeholder = 'Select date',
  id,
  disabled,
  variant = 'field',
  'aria-label': ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  id?: string;
  disabled?: boolean;
  variant?: 'field' | 'sheet';
  'aria-label'?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = useMemo(() => parseDateInput(value), [value]);
  const label = formatDateLabel(value);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          id={id}
          type="button"
          disabled={disabled}
          aria-label={ariaLabel ?? placeholder}
          className={cn(
            variant === 'sheet' ? triggerClassSheet : triggerClassField,
            !label && 'text-[var(--color-muted)]',
            className,
          )}
        >
          <CalendarIcon />
          <span className="min-w-0 flex-1 truncate">{label || placeholder}</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align={variant === 'sheet' ? 'end' : 'start'}
          side="bottom"
          sideOffset={variant === 'sheet' ? 0 : 6}
          collisionPadding={16}
          className={cn(
            'z-[1300] rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface)] p-3 shadow-[var(--shadow-card)]',
            variant === 'sheet' && 'min-w-[17.5rem]',
          )}
        >
          <DayPicker
            mode="single"
            navLayout="around"
            selected={selected}
            onSelect={(date) => {
              onChange(date ? formatDateInput(date) : '');
              setOpen(false);
            }}
            classNames={dayPickerClassNames()}
          />
          <div className="mt-3 flex justify-end gap-1.5 border-t border-[var(--color-line)] pt-3">
            <button
              type="button"
              className="rounded-[var(--radius-sm)] px-2.5 py-1.5 text-sm font-medium text-[var(--color-muted)] hover:bg-[var(--color-bg)] hover:text-[var(--color-ink)]"
              onClick={() => {
                onChange('');
                setOpen(false);
              }}
            >
              Clear
            </button>
            <button
              type="button"
              className="rounded-[var(--radius-sm)] px-2.5 py-1.5 text-sm font-medium text-[var(--color-brand-strong)] hover:bg-[var(--color-brand)]/10"
              onClick={() => {
                onChange(formatDateInput(startOfToday()));
                setOpen(false);
              }}
            >
              Today
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function orderedRange(start: Date, end: Date) {
  return start.getTime() <= end.getTime() ? { from: start, to: end } : { from: end, to: start };
}

export function DateRangePicker({
  from,
  to,
  onChange,
  className,
  placeholder = 'Date range',
  id,
  disabled,
  'aria-label': ariaLabel,
}: {
  from: string;
  to: string;
  onChange: (next: DateRangeValue) => void;
  className?: string;
  placeholder?: string;
  id?: string;
  disabled?: boolean;
  'aria-label'?: string;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRangeValue>({ from, to });
  const [hovered, setHovered] = useState<Date | undefined>();
  const pickingEnd = useRef(false);
  const display = open ? draft : { from, to };
  const startDate = useMemo(() => parseDateInput(display.from), [display.from]);
  const endDate = useMemo(() => parseDateInput(display.to), [display.to]);
  const awaitingEnd = Boolean(open && startDate && !endDate);
  const selected = useMemo(() => {
    if (!startDate) return undefined;
    if (endDate) return { from: startDate, to: endDate };
    return orderedRange(startDate, hovered ?? startDate);
  }, [startDate, endDate, hovered]);
  const label =
    display.from && display.to
      ? `${formatDateLabel(display.from)} – ${formatDateLabel(display.to)}`
      : display.from
        ? `${formatDateLabel(display.from)} – …`
        : '';

  const commit = (next: DateRangeValue) => {
    setDraft(next);
    setHovered(undefined);
    onChange(next);
    pickingEnd.current = false;
    setOpen(false);
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          setDraft({ from, to });
          pickingEnd.current = false;
        }
        setHovered(undefined);
        setOpen(nextOpen);
      }}
    >
      <Popover.Trigger asChild>
        <button
          id={id}
          type="button"
          disabled={disabled}
          aria-label={ariaLabel ?? placeholder}
          className={cn(triggerClassField, !label && 'text-[var(--color-muted)]', className)}
        >
          <CalendarIcon />
          <span className="min-w-0 flex-1 truncate">{label || placeholder}</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          side="bottom"
          sideOffset={6}
          collisionPadding={16}
          className="z-[1300] max-w-[calc(100vw-24px)] rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface)] p-3 shadow-[var(--shadow-card)]"
        >
          <div
            onMouseLeave={() => {
              if (awaitingEnd) setHovered(undefined);
            }}
          >
          <DayPicker
            mode="range"
            numberOfMonths={3}
            navLayout="around"
            selected={selected}
            onDayMouseEnter={(date) => {
              if (awaitingEnd) setHovered(date);
            }}
            onSelect={(range) => {
              const nextFrom = range?.from ? formatDateInput(range.from) : '';
              const nextTo = range?.to ? formatDateInput(range.to) : '';
              if (!pickingEnd.current) {
                const start = nextFrom || nextTo;
                setDraft({ from: start, to: '' });
                setHovered(undefined);
                pickingEnd.current = Boolean(start);
                return;
              }
              const start = draft.from || nextFrom;
              const end = nextTo && nextTo !== start ? nextTo : nextFrom || nextTo;
              if (!start || !end) {
                setDraft({ from: start, to: '' });
                pickingEnd.current = Boolean(start);
                return;
              }
              commit(start <= end ? { from: start, to: end } : { from: end, to: start });
            }}
            classNames={dayPickerClassNames(true)}
          />
          </div>
          <div className="mt-3 flex justify-end gap-1.5 border-t border-[var(--color-line)] pt-3">
            <button
              type="button"
              className="rounded-[var(--radius-sm)] px-2.5 py-1.5 text-sm font-medium text-[var(--color-muted)] hover:bg-[var(--color-bg)] hover:text-[var(--color-ink)]"
              onClick={() => commit({ from: '', to: '' })}
            >
              Clear
            </button>
            <button
              type="button"
              className="rounded-[var(--radius-sm)] px-2.5 py-1.5 text-sm font-medium text-[var(--color-brand-strong)] hover:bg-[var(--color-brand)]/10"
              onClick={() => {
                const today = formatDateInput(startOfToday());
                commit({ from: today, to: today });
              }}
            >
              Today
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
