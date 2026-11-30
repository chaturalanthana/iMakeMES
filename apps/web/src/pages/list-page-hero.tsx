import type { ReactNode } from 'react';
import { FilterBar, PageActionsProvider, PageActionsSlot, PageHeader } from '@imake/ui';

/**
 * Compact list hero: title → optional tabs → one action row (search/apply/reset + page actions).
 * Put create actions (e.g. `<Button>New</Button>`) in `actions` so they sit with Columns.
 */
export function ListPageHero({
  title,
  tabs,
  search,
  onSearchChange,
  onSubmit,
  onReset,
  actions,
  children,
}: {
  title: ReactNode;
  tabs?: ReactNode;
  search: string;
  onSearchChange: (value: string) => void;
  onSubmit: () => void;
  onReset?: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <PageActionsProvider>
      <PageHeader title={title} />
      {tabs}
      <div className="mb-3 flex min-w-0 flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 [&_.ibilz-filter-bar]:mb-0">
          <FilterBar
            search={search}
            onSearchChange={onSearchChange}
            onSubmit={onSubmit}
            onReset={onReset}
          />
        </div>
        <PageActionsSlot>{actions}</PageActionsSlot>
      </div>
      {children}
    </PageActionsProvider>
  );
}
