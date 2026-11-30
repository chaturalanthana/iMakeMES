import { Children, isValidElement, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { AdvancedFiltersPopup } from './advanced-filters.js';
import { Button } from './button.js';
import { TextInput } from './form-field.js';
import { PageActionsPortal } from './page-actions.js';

function hasContent(node: ReactNode): boolean {
  return Children.toArray(node).some((child) => {
    if (typeof child === 'string') return child.trim().length > 0;
    return isValidElement(child);
  });
}

function FilterIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 5h16l-6 7v6l-4 2v-8Z" />
    </svg>
  );
}

function ApplyIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="m5 12 5 5L20 7" />
    </svg>
  );
}

function ResetIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 12a9 9 0 1 0 3-6.7" />
      <path d="M3 4v5h5" />
    </svg>
  );
}

const SEARCH_DEBOUNCE_MS = 280;
const SEARCH_SPINNER_TAIL_MS = 80;

export function FilterBar({
  search,
  onSearchChange,
  parametersSearch,
  onParametersSearchChange,
  onSubmit,
  onReset,
  loading = false,
  placeholder = 'Search',
  parametersPlaceholder = 'Search parameters',
  showSearch = true,
  showParametersSearch = false,
  showReset = true,
  children,
  actions,
  quick,
  advanced,
  activeFilterCount = 0,
  onClearAdvanced,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  parametersSearch?: string;
  onParametersSearchChange?: (value: string) => void;
  onSubmit: () => void;
  onReset?: () => void;
  loading?: boolean;
  placeholder?: string;
  parametersPlaceholder?: string;
  showSearch?: boolean;
  showParametersSearch?: boolean;
  showReset?: boolean;
  children?: ReactNode;
  actions?: ReactNode;
  /** Inline control beside the search box, usually a date or date range. */
  quick?: ReactNode;
  /** Extra filters shown in the Advanced filters popup. `children` is the same slot. */
  advanced?: ReactNode;
  activeFilterCount?: number;
  onClearAdvanced?: () => void;
}) {
  const onSubmitRef = useRef(onSubmit);
  const skipSearchApply = useRef(true);
  const tailTimer = useRef(0);
  const [typedPending, setTypedPending] = useState(false);
  const [userSearching, setUserSearching] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  onSubmitRef.current = onSubmit;

  const parametersEnabled =
    showParametersSearch &&
    parametersSearch !== undefined &&
    typeof onParametersSearchChange === 'function';
  const parametersValue = parametersSearch ?? '';
  const popup = advanced ?? children;
  const popupBody = (
    <>
      {popup}
      {parametersEnabled ? (
        <div className="ibilz-filter-field ibilz-filter-field--wide">
          <TextInput
            value={parametersValue}
            onChange={(event) => onParametersSearchChange?.(event.target.value)}
            placeholder={parametersPlaceholder}
            aria-label="Search parameters"
          />
        </div>
      ) : null}
    </>
  );
  const hasAdvanced = hasContent(popup) || parametersEnabled;

  const markSearching = () => {
    window.clearTimeout(tailTimer.current);
    setUserSearching(true);
    setTypedPending(true);
  };

  const releaseTypedPending = () => {
    window.clearTimeout(tailTimer.current);
    tailTimer.current = window.setTimeout(() => setTypedPending(false), SEARCH_SPINNER_TAIL_MS);
  };

  useEffect(() => {
    if (skipSearchApply.current) {
      skipSearchApply.current = false;
      return;
    }
    markSearching();
    const timer = window.setTimeout(() => {
      onSubmitRef.current();
      releaseTypedPending();
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search, parametersValue]);

  useEffect(() => {
    if (!loading && !typedPending) setUserSearching(false);
  }, [loading, typedPending]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    markSearching();
    onSubmit();
    releaseTypedPending();
  };

  const applyFromPopup = () => {
    markSearching();
    onSubmit();
    releaseTypedPending();
  };

  const handleReset = () => {
    markSearching();
    const clearMain = Boolean(showSearch && search);
    const clearParameters = Boolean(parametersEnabled && parametersValue);
    if (clearMain || clearParameters) {
      skipSearchApply.current = true;
      if (clearMain) onSearchChange('');
      if (clearParameters) onParametersSearchChange?.('');
    }
    if (onReset) {
      onReset();
      releaseTypedPending();
      return;
    }
    window.setTimeout(() => {
      onSubmitRef.current();
      releaseTypedPending();
    }, 0);
  };

  const searching =
    (showSearch || parametersEnabled) && (typedPending || (userSearching && loading));

  const filtersButton = (
    <Button
      type="button"
      variant="secondary"
      className="ibilz-filter-bar__filters"
      aria-expanded={filtersOpen}
    >
      <FilterIcon />
      Filters
      {activeFilterCount > 0 ? (
        <span className="ibilz-filter-bar__badge">{activeFilterCount}</span>
      ) : null}
    </Button>
  );

  return (
    <form
      onSubmit={handleSubmit}
      className="ibilz-filter-bar mb-3 flex w-full flex-wrap items-center gap-2 overflow-visible"
    >
      {showSearch ? (
        <div className="ibilz-filter-search" aria-busy={searching || undefined}>
          <TextInput
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder={placeholder}
            aria-label="Search"
            className={searching ? 'ibilz-filter-search__input is-searching' : 'ibilz-filter-search__input'}
          />
          {searching ? (
            <span className="ibilz-filter-search__spinner" role="status" aria-label="Searching" />
          ) : null}
        </div>
      ) : null}
      <div className="ibilz-filter-bar__controls">
      {quick ? <div className="ibilz-filter-bar__quick">{quick}</div> : null}
      <div className="ibilz-filter-bar__submit">
        {hasAdvanced ? (
          <AdvancedFiltersPopup
            open={filtersOpen}
            onOpenChange={setFiltersOpen}
            trigger={filtersButton}
            onApply={applyFromPopup}
            onClear={onClearAdvanced}
          >
            {popupBody}
          </AdvancedFiltersPopup>
        ) : null}
        <Button type="submit">
          <ApplyIcon />
          Apply
        </Button>
        {showReset ? (
          <Button type="button" variant="secondary" onClick={handleReset}>
            <ResetIcon />
            Reset
          </Button>
        ) : null}
      </div>
      </div>
      {actions ? (
        <PageActionsPortal fallbackClassName="ibilz-filter-bar__actions ml-auto flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </PageActionsPortal>
      ) : null}
    </form>
  );
}
