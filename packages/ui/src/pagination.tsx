function pageWindow(current: number, total: number): Array<number | 'gap'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }
  const pages = new Set([1, total, current - 1, current, current + 1]);
  if (current <= 3) {
    pages.add(2);
    pages.add(3);
    pages.add(4);
  }
  if (current >= total - 2) {
    pages.add(total - 3);
    pages.add(total - 2);
    pages.add(total - 1);
  }
  const ordered = [...pages].filter((page) => page >= 1 && page <= total).sort((a, b) => a - b);
  const items: Array<number | 'gap'> = [];
  for (const page of ordered) {
    const previous = items[items.length - 1];
    if (typeof previous === 'number' && page - previous > 1) {
      items.push('gap');
    }
    items.push(page);
  }
  return items;
}

function Chevron({ direction }: { direction: 'prev' | 'next' }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden className="h-4 w-4">
      <path
        d={direction === 'prev' ? 'M12.5 5 7.5 10l5 5' : 'M7.5 5 12.5 10l-5 5'}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export const DEFAULT_PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;

export function Pagination({
  limit,
  offset,
  total,
  itemCount,
  hasMore,
  canPrev,
  onPrev,
  onNext,
  onPageChange,
  onPageIndexChange,
  pageIndex,
  pageCount,
  onLimitChange,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
}: {
  limit: number;
  offset?: number;
  total?: number;
  itemCount: number;
  hasMore: boolean;
  canPrev?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  onPageChange?: (offset: number) => void;
  /** Page index for tables whose pages are not a fixed number of rows. */
  onPageIndexChange?: (pageIndex: number) => void;
  pageIndex?: number;
  pageCount?: number;
  onLimitChange?: (limit: number) => void;
  pageSizeOptions?: readonly number[];
}) {
  const indexed = Boolean(onPageIndexChange && pageCount !== undefined && pageIndex !== undefined);
  const numbered = indexed || Boolean(onPageChange && total !== undefined && offset !== undefined && limit > 0);
  const currentPage = indexed ? pageIndex! + 1 : numbered ? Math.floor((offset ?? 0) / limit) + 1 : 1;
  const totalPages = indexed ? Math.max(1, pageCount!) : numbered ? Math.max(1, Math.ceil((total ?? 0) / limit)) : 1;
  const from = itemCount === 0 ? 0 : (offset ?? 0) + 1;
  const to = (offset ?? 0) + itemCount;
  const prevDisabled = numbered ? currentPage <= 1 : !canPrev;
  const nextDisabled = numbered ? currentPage >= totalPages : !hasMore;
  const showPageSize = Boolean(onLimitChange && pageSizeOptions.length > 0);
  const sizeOptions = pageSizeOptions.includes(limit)
    ? pageSizeOptions
    : [...pageSizeOptions, limit].sort((a, b) => a - b);

  const goPrev = () => {
    if (indexed && onPageIndexChange && pageIndex !== undefined) {
      onPageIndexChange(Math.max(0, pageIndex - 1));
      return;
    }
    if (numbered && onPageChange) {
      onPageChange(Math.max(0, (offset ?? 0) - limit));
      return;
    }
    onPrev?.();
  };

  const goNext = () => {
    if (indexed && onPageIndexChange && pageIndex !== undefined && pageCount !== undefined) {
      onPageIndexChange(Math.min(pageCount - 1, pageIndex + 1));
      return;
    }
    if (numbered && onPageChange) {
      onPageChange((offset ?? 0) + limit);
      return;
    }
    onNext?.();
  };

  return (
    <nav className="ibilz-pagination" aria-label="Pagination">
      <div className="ibilz-pagination__meta">
        <p className="ibilz-pagination__summary">
          {total !== undefined ? (
            <>
              Showing <strong>{from}</strong>–<strong>{to}</strong> of <strong>{total}</strong>
            </>
          ) : (
            <>
              <strong>{itemCount}</strong> shown
            </>
          )}
        </p>
        {showPageSize ? (
          <label className="ibilz-pagination__size">
            <span className="ibilz-pagination__size-label">Rows</span>
            <select
              className="ibilz-pagination__size-select"
              aria-label="Rows per page"
              value={limit}
              onChange={(event) => onLimitChange?.(Number(event.target.value))}
            >
              {sizeOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      <div className="ibilz-pagination__controls">
        <button
          type="button"
          className="ibilz-pagination__btn"
          aria-label="Previous page"
          disabled={prevDisabled}
          onClick={goPrev}
        >
          <Chevron direction="prev" />
        </button>
        {numbered
          ? pageWindow(currentPage, totalPages).map((item, index) =>
              item === 'gap' ? (
                <span key={`gap-${index}`} className="ibilz-pagination__gap">
                  …
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  className={item === currentPage ? 'ibilz-pagination__btn is-current' : 'ibilz-pagination__btn'}
                  aria-label={`Page ${item}`}
                  aria-current={item === currentPage ? 'page' : undefined}
                  onClick={() => {
                    if (indexed && onPageIndexChange) onPageIndexChange(item - 1);
                    else onPageChange?.((item - 1) * limit);
                  }}
                >
                  {item}
                </button>
              ),
            )
          : null}
        <button
          type="button"
          className="ibilz-pagination__btn"
          aria-label="Next page"
          disabled={nextDisabled}
          onClick={goNext}
        >
          <Chevron direction="next" />
        </button>
      </div>
    </nav>
  );
}
