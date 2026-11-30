import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LiveSearchItem } from '@imake/shared';
import { cn } from './cn.js';
import {
  measureFloatingMenuPosition,
  resolveFloatingMenuAnchor,
  type FloatingMenuPosition,
} from './floating-menu-position.js';
import { TextInput } from './form-field.js';

function formatOnHand(value?: string | null) {
  if (value == null || value === '') {
    return '—';
  }
  const num = Number(String(value).replace(/,/g, '').trim());
  if (!Number.isFinite(num)) {
    return value;
  }
  return num.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatPrice(value?: string | null) {
  if (value == null || value === '') {
    return '—';
  }
  return formatOnHand(value);
}

function pickBestMatch(items: LiveSearchItem[], query: string): LiveSearchItem | null {
  const needle = query.trim().toLowerCase();
  if (!needle || items.length === 0) {
    return null;
  }
  const exact = items.find((item) => {
    const code = item.secondary?.trim().toLowerCase();
    const label = item.label.trim().toLowerCase();
    return code === needle || label === needle;
  });
  if (exact) {
    return exact;
  }
  const prefix = items.find((item) => (item.secondary?.trim().toLowerCase() ?? '').startsWith(needle));
  return prefix ?? items[0] ?? null;
}

export function LiveSearchCombobox({
  id,
  value,
  onChange,
  search,
  placeholder = 'Search…',
  className,
  inputClassName,
  disabled,
  prefetchEmpty = false,
  allowClear = true,
  createLabel,
  onCreate,
  lineIndex,
  resultLayout = 'list',
  showPrice = false,
  priceKind = 'sales',
}: {
  id?: string;
  value: LiveSearchItem | null;
  onChange: (item: LiveSearchItem | null) => void;
  search: (query: string) => Promise<LiveSearchItem[]>;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  disabled?: boolean;
  prefetchEmpty?: boolean;
  allowClear?: boolean;
  createLabel?: string;
  onCreate?: (query: string) => void;
  lineIndex?: number;
  resultLayout?: 'list' | 'table';
  showPrice?: boolean;
  priceKind?: 'sales' | 'cost';
}) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const blurTimeoutRef = useRef<number | null>(null);
  const debounceRef = useRef<number | null>(null);
  const searchRequestRef = useRef(0);
  const itemsQueryRef = useRef('');
  const qRef = useRef('');
  const itemsRef = useRef<LiveSearchItem[]>([]);
  const committingRef = useRef(false);
  const activeIndexRef = useRef(-1);
  const [q, setQ] = useState('');
  const [items, setItems] = useState<LiveSearchItem[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [menuPosition, setMenuPosition] = useState<FloatingMenuPosition | null>(null);

  qRef.current = q;
  itemsRef.current = items;
  activeIndexRef.current = activeIndex;

  useEffect(() => {
    if (value) {
      setQ('');
    }
  }, [value]);

  useEffect(() => {
    if (!open || disabled) {
      return;
    }
    const trimmed = q.trim();
    const query = trimmed.length >= 1 ? trimmed : prefetchEmpty ? '%' : '';
    if (!query) {
      setItems([]);
      itemsQueryRef.current = '';
      return;
    }
    debounceRef.current = window.setTimeout(() => {
      const requestId = ++searchRequestRef.current;
      setLoading(true);
      void search(query)
        .then((next) => {
          if (requestId !== searchRequestRef.current) {
            return;
          }
          itemsQueryRef.current = trimmed;
          setItems(next);
        })
        .finally(() => {
          if (requestId === searchRequestRef.current) {
            setLoading(false);
          }
        });
    }, trimmed.length >= 1 ? 180 : 0);
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [disabled, open, prefetchEmpty, q, search, value]);

  useEffect(() => {
    const match = pickBestMatch(items, q);
    if (!match) {
      setActiveIndex(-1);
      return;
    }
    const index = items.findIndex((item) => item.id === match.id);
    setActiveIndex(index);
  }, [items, q]);

  const showList =
    open && !disabled && (loading || items.length > 0 || q || Boolean(onCreate && createLabel));

  useLayoutEffect(() => {
    if (!showList || !anchorRef.current) {
      setMenuPosition(null);
      return;
    }

    const update = () => {
      if (!anchorRef.current) {
        return;
      }
      const anchor = resolveFloatingMenuAnchor(anchorRef.current);
      setMenuPosition(
        measureFloatingMenuPosition(anchor, {
          menu: menuRef.current,
          widthForMenu: true,
          preferredMaxHeight: resultLayout === 'table' ? 320 : undefined,
          preferredMinWidth: resultLayout === 'table' ? (showPrice ? 640 : 520) : undefined,
        }),
      );
    };

    update();
    const frame = window.requestAnimationFrame(update);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [showList, items.length, loading, q, resultLayout, showPrice]);

  const showCreate = Boolean(onCreate && createLabel);
  const showClear = allowClear && !disabled && Boolean(value || q.trim());
  const optionCount = (loading ? 0 : items.length) + (showCreate ? 1 : 0);
  const highlightedIndex =
    !loading && activeIndex >= 0 && activeIndex < optionCount ? activeIndex : -1;
  const activeItem = highlightedIndex >= 0 && highlightedIndex < items.length ? items[highlightedIndex] : null;
  const createActive = showCreate && highlightedIndex === items.length;

  useLayoutEffect(() => {
    if (!showList || highlightedIndex < 0) {
      return;
    }
    menuRef.current
      ?.querySelector<HTMLElement>('[data-live-search-active="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [showList, highlightedIndex, items]);

  const focusInput = () => {
    anchorRef.current?.querySelector<HTMLInputElement>('input')?.focus();
  };

  const cancelBlurClose = () => {
    if (blurTimeoutRef.current !== null) {
      window.clearTimeout(blurTimeoutRef.current);
      blurTimeoutRef.current = null;
    }
  };

  const selectItem = (item: LiveSearchItem) => {
    cancelBlurClose();
    onChange(item);
    setQ('');
    setOpen(false);
  };

  const clearSelection = () => {
    cancelBlurClose();
    onChange(null);
    setQ('');
    setOpen(true);
    focusInput();
  };

  const moveActive = (delta: number) => {
    const count = itemsRef.current.length + (showCreate ? 1 : 0);
    setOpen(true);
    if (count === 0) {
      return;
    }
    setActiveIndex((current) => {
      if (current < 0) {
        return delta > 0 ? 0 : count - 1;
      }
      const next = current + delta;
      if (next < 0) {
        return count - 1;
      }
      if (next >= count) {
        return 0;
      }
      return next;
    });
  };

  const commitQuery = async () => {
    if (disabled || committingRef.current) {
      return;
    }
    const query = qRef.current.trim();
    if (!query) {
      return;
    }
    committingRef.current = true;
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    try {
      let results = itemsRef.current;
      if (itemsQueryRef.current !== query) {
        const requestId = ++searchRequestRef.current;
        setLoading(true);
        setOpen(true);
        try {
          results = await search(query);
          if (requestId !== searchRequestRef.current) {
            return;
          }
          itemsQueryRef.current = query;
          setItems(results);
        } finally {
          if (requestId === searchRequestRef.current) {
            setLoading(false);
          }
        }
      }
      const match = pickBestMatch(results, query);
      if (match) {
        selectItem(match);
      }
    } finally {
      committingRef.current = false;
    }
  };

  const menu =
    showList && menuPosition ? (
      <div
        ref={menuRef}
        className={cn(
          'ibilz-live-search-menu pointer-events-auto fixed z-[1200] flex flex-col overflow-hidden rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] shadow-[var(--shadow-card)]',
          resultLayout === 'table' && 'is-table',
          resultLayout === 'table' && showPrice && 'is-priced',
        )}
        style={{
          top: menuPosition.top,
          left: menuPosition.left,
          minWidth: menuPosition.minWidth,
          width: menuPosition.width,
          maxWidth: menuPosition.maxWidth,
          maxHeight: menuPosition.maxHeight,
        }}
      >
        {resultLayout === 'table' ? (
          <div className="ibilz-live-search-menu__list min-h-0 flex-1">
            <table className={cn('ibilz-live-search-menu__table', showPrice && 'is-priced')}>
              <thead>
                <tr>
                  <th>Product</th>
                  <th className="is-uom">UOM</th>
                  {showPrice ? (
                    <th className="is-num">{priceKind === 'cost' ? 'Cost' : 'Price'}</th>
                  ) : null}
                  <th className="is-num">On hand</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={showPrice ? 4 : 3} className="is-empty">
                      Searching…
                    </td>
                  </tr>
                ) : null}
                {!loading && items.length === 0 ? (
                  <tr>
                    <td colSpan={showPrice ? 4 : 3} className="is-empty">
                      No results
                    </td>
                  </tr>
                ) : null}
                {!loading
                  ? items.map((item) => (
                      <tr
                        key={item.id}
                        data-live-search-active={activeItem?.id === item.id ? 'true' : undefined}
                        className={cn(activeItem?.id === item.id && 'is-active')}
                        onPointerDown={(event) => {
                          if (event.button !== 0) return;
                          event.preventDefault();
                          selectItem(item);
                        }}
                      >
                        <td>
                          <span className="ibilz-live-search-menu__product">
                            <span className="ibilz-live-search-menu__product-name">{item.label}</span>
                            {item.secondary ? (
                              <span className="ibilz-live-search-menu__product-code">
                                {item.secondary}
                              </span>
                            ) : null}
                          </span>
                        </td>
                        <td className="is-uom">{item.unitName?.trim() || '—'}</td>
                        {showPrice ? (
                          <td className="is-num">
                            {formatPrice(
                              priceKind === 'cost' ? item.purchasePrice : item.salesPrice,
                            )}
                          </td>
                        ) : null}
                        <td className="is-num">{formatOnHand(item.onHand)}</td>
                      </tr>
                    ))
                  : null}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="ibilz-live-search-menu__list min-h-0 flex-1">
            {loading ? (
              <li className="px-3 py-2 text-sm text-[var(--color-muted)]">Searching…</li>
            ) : null}
            {!loading && items.length === 0 ? (
              <li className="px-3 py-2 text-sm text-[var(--color-muted)]">No results</li>
            ) : null}
            {items.map((item) => {
              const depth = item.depth ?? 0;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    data-live-search-active={activeItem?.id === item.id ? 'true' : undefined}
                    className={cn(
                      'ibilz-live-search-menu__option flex min-w-full items-start gap-2 px-3 py-2 text-left hover:bg-[var(--color-bg)]',
                      activeItem?.id === item.id && 'is-active',
                    )}
                    style={depth > 0 ? { paddingLeft: `${12 + depth * 18}px` } : undefined}
                    onPointerDown={(event) => {
                      if (event.button !== 0) return;
                      event.preventDefault();
                      selectItem(item);
                    }}
                  >
                    {depth > 0 ? (
                      <svg
                        viewBox="0 0 16 16"
                        className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--color-muted)]"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        aria-hidden
                      >
                        <path d="M4 2v7h8" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    ) : null}
                    <span className="flex min-w-0 flex-col items-start">
                      <span className="whitespace-nowrap">{item.label}</span>
                      {item.secondary ? (
                        <span className="whitespace-nowrap text-xs text-[var(--color-muted)]">
                          {item.secondary}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {showCreate ? (
          <div
            data-live-search-active={createActive ? 'true' : undefined}
            className={cn(
              'ibilz-live-search-menu__create shrink-0 border-t border-[var(--color-brand-strong)]/20 bg-[var(--color-brand)]/10',
              createActive && 'is-active',
            )}
          >
            <button
              type="button"
              className="flex w-full min-w-0 items-center gap-2.5 overflow-hidden px-3.5 py-3.5 text-left text-[15px] font-bold tracking-tight text-[var(--color-brand-strong)] hover:bg-[var(--color-brand)]/16"
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                setOpen(false);
                onCreate!(q.trim());
              }}
            >
              <span
                aria-hidden
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-brand-strong)] text-base font-bold leading-none text-white"
              >
                +
              </span>
              <span className="min-w-0 truncate text-[var(--color-brand-strong)]">{createLabel}</span>
            </button>
          </div>
        ) : null}
      </div>
    ) : null;

  return (
    <div
      ref={anchorRef}
      className={cn('relative w-full min-w-0', showClear && 'ibilz-live-search--clearable', className)}
    >
      <TextInput
        id={id}
        className={cn('w-full min-w-0', showClear && 'pr-11', inputClassName)}
        value={value ? value.label : q}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete="off"
        data-doc-line-field={lineIndex === undefined ? undefined : 'product'}
        data-doc-line-index={lineIndex}
        onChange={(event) => {
          onChange(null);
          setQ(event.target.value);
          setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onFocus={() => {
          cancelBlurClose();
          setOpen(true);
        }}
        onBlur={() => {
          cancelBlurClose();
          blurTimeoutRef.current = window.setTimeout(() => setOpen(false), 150);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            event.stopPropagation();
            moveActive(event.key === 'ArrowDown' ? 1 : -1);
            return;
          }
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          const results = itemsRef.current;
          const typed = qRef.current.trim();
          const resultsMatchQuery = itemsQueryRef.current === typed;
          const index = activeIndexRef.current;
          if (resultsMatchQuery && showCreate && index === results.length && onCreate) {
            setOpen(false);
            onCreate(typed);
            return;
          }
          const highlighted = resultsMatchQuery && index >= 0 ? results[index] : undefined;
          if (highlighted) {
            selectItem(highlighted);
            return;
          }
          if (value && !qRef.current.trim()) {
            return;
          }
          void commitQuery();
        }}
      />
      {showClear ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Clear selection"
          title="Clear selection"
          className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[var(--color-muted)] transition-colors hover:bg-[var(--color-bg)] hover:text-[var(--color-ink)]"
          onMouseDown={(event) => event.preventDefault()}
          onClick={clearSelection}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      ) : null}
      {typeof document !== 'undefined' && menu ? createPortal(menu, document.body) : null}
    </div>
  );
}
