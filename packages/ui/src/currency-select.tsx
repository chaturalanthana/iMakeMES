import { useEffect, useId, useMemo, useRef, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import {
  currencyClosedLabel,
  searchCurrencyOptions,
  type CurrencyCountryOption,
} from '@imake/shared';
import { cn } from './cn.js';

const triggerClass =
  'inline-flex h-11 w-full min-w-0 cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 text-left text-[15px] outline-none transition-colors hover:border-[var(--color-brand)]/45 focus-visible:border-[var(--color-brand)] focus-visible:ring-2 focus-visible:ring-[var(--color-brand)]/20 disabled:cursor-not-allowed disabled:opacity-50';

function optionKey(item: CurrencyCountryOption) {
  return `${item.code}:${item.country}`;
}

export function CurrencySelect({
  id,
  value,
  disabled,
  onChange,
}: {
  id?: string;
  value: string;
  disabled?: boolean;
  onChange: (code: string) => void;
}) {
  const listId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [pickedCountry, setPickedCountry] = useState<string | null>(null);

  const options = useMemo(() => searchCurrencyOptions(query), [query]);
  const display =
    pickedCountry ? `${pickedCountry} — ${value}` : currencyClosedLabel(value);

  useEffect(() => {
    if (pickedCountry && searchCurrencyOptions('').some((item) => item.code === value && item.country === pickedCountry)) {
      return;
    }
    if (pickedCountry) setPickedCountry(null);
  }, [pickedCountry, value]);

  useEffect(() => {
    if (!open) return;
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open, query]);

  const selectedIndexFor = (code: string, country: string | null) =>
    Math.max(
      0,
      searchCurrencyOptions('').findIndex((item) =>
        country ? item.code === code && item.country === country : item.code === code,
      ),
    );

  const pick = (item: CurrencyCountryOption) => {
    setPickedCountry(item.country);
    onChange(item.code);
    setOpen(false);
  };

  const moveActive = (next: number) => {
    if (options.length === 0) return;
    setActiveIndex((next + options.length) % options.length);
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (disabled) return;
        if (next) {
          setQuery('');
          setActiveIndex(selectedIndexFor(value, pickedCountry));
        } else {
          setQuery('');
        }
        setOpen(next);
      }}
    >
      <Popover.Trigger asChild>
        <button type="button" id={id} disabled={disabled} className={triggerClass}>
          <span className="min-w-0 truncate">{display}</span>
          <svg
            viewBox="0 0 20 20"
            fill="none"
            className={cn('h-4 w-4 shrink-0 text-[var(--color-muted)] transition-transform', open && 'rotate-180')}
            aria-hidden
          >
            <path
              d="M5 7.5 10 12.5 15 7.5"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          side="bottom"
          sideOffset={6}
          collisionPadding={16}
          className="z-[1300] w-[var(--radix-popover-trigger-width)] overflow-hidden rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] shadow-[var(--shadow-card)] outline-none"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            searchRef.current?.focus();
          }}
        >
          <div className="border-b border-[var(--color-line)] p-2">
            <input
              ref={searchRef}
              value={query}
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={options[activeIndex] ? `${listId}-${optionKey(options[activeIndex])}` : undefined}
              placeholder="Search country or currency"
              className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-bg)] px-3 text-sm outline-none focus:border-[var(--color-brand)]"
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  moveActive(activeIndex + 1);
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  moveActive(activeIndex - 1);
                } else if (event.key === 'Home') {
                  event.preventDefault();
                  setActiveIndex(0);
                } else if (event.key === 'End') {
                  event.preventDefault();
                  setActiveIndex(Math.max(0, options.length - 1));
                } else if (event.key === 'Enter') {
                  event.preventDefault();
                  const item = options[activeIndex];
                  if (item) pick(item);
                }
              }}
            />
          </div>
          <ul id={listId} role="listbox" className="max-h-72 overflow-auto py-1">
            {options.length === 0 ? (
              <li className="px-3.5 py-3 text-sm text-[var(--color-muted)]">No matching country or currency</li>
            ) : (
              options.map((item, index) => {
                const selected = item.code === value;
                const active = index === activeIndex;
                return (
                  <li key={optionKey(item)}>
                    <button
                      ref={active ? activeRef : undefined}
                      id={`${listId}-${optionKey(item)}`}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className={cn(
                        'flex w-full items-center gap-3 px-3.5 py-2 text-left',
                        active && 'bg-[var(--color-bg)]',
                        selected && 'text-[var(--color-brand-strong)]',
                      )}
                      onMouseEnter={() => setActiveIndex(index)}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => pick(item)}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{item.country}</span>
                        <span className="block truncate text-xs text-[var(--color-muted)]">{item.name}</span>
                      </span>
                      <span className="shrink-0 text-xs font-medium text-[var(--color-muted)]">{item.code}</span>
                      <span className="grid h-4 w-4 shrink-0 place-items-center" aria-hidden>
                        {selected ? (
                          <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4 text-[var(--color-brand)]">
                            <path
                              d="m5 10.5 3.2 3.2 6.8-7.4"
                              stroke="currentColor"
                              strokeWidth="1.75"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
