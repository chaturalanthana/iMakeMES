import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ListResponse } from '@imake/shared';
import { cn } from './cn.js';
import { ColumnPicker } from './column-picker.js';
import { EmptyState, ErrorState, LoadingState } from './states.js';
import { Pagination } from './pagination.js';
import { PageActionsPortal } from './page-actions.js';
import { useTableColumnPreferences } from './table-column-preferences.js';

// Shared list surface used by every registry page.

export type Column<T> = {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
  headerClassName?: string;
  align?: 'left' | 'right' | 'center';
  /** Freeze this column to the right while the table scrolls horizontally. */
  sticky?: 'right' | 'none';
  /** Keep this column visible. The Columns menu cannot hide it. */
  pickerLocked?: boolean;
  /** Hide this column until the user turns it on. */
  defaultHidden?: boolean;
  /** Label in the Columns menu. Falls back to the header. */
  pickerLabel?: string;
  /** Group heading in the Columns menu. */
  pickerGroup?: string;
};

const alignClass = {
  left: 'text-left',
  right: 'text-right',
  center: 'text-center',
} as const;

function isDraftRow(row: unknown) {
  return Boolean(
    row &&
      typeof row === 'object' &&
      'status' in row &&
      (row as { status?: unknown }).status === 'draft',
  );
}

function isInteractiveRowClickTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) {
    return false;
  }
  return Boolean(
    target.closest(
      'button, a, input, select, textarea, label, [role="button"], [data-row-action]',
    ),
  );
}

function columnIsLocked<T>(column: Column<T>) {
  return Boolean(column.pickerLocked) || column.id === 'actions';
}

function columnPickerLabel<T>(column: Column<T>) {
  if (column.pickerLabel?.trim()) return column.pickerLabel.trim();
  if (column.header.trim()) return column.header.trim();
  if (column.id === 'actions') return 'Actions';
  return column.id;
}

function resolveColumnIds<T>(stored: string[] | null | undefined, columns: Array<Column<T>>) {
  const known = new Set(columns.map((column) => column.id));
  const locked = columns.filter(columnIsLocked).map((column) => column.id);
  const defaults = columns
    .filter((column) => columnIsLocked(column) || !column.defaultHidden)
    .map((column) => column.id);
  const chosen =
    stored == null ? defaults : stored.filter((id) => known.has(id) && !locked.includes(id));
  const selected = new Set([...locked, ...chosen]);
  return columns.filter((column) => selected.has(column.id)).map((column) => column.id);
}

function readLegacyColumnIds(storageKey: string | undefined) {
  if (!storageKey || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    const ids = parsed.filter((id): id is string => typeof id === 'string' && id.length > 0);
    return ids.length > 0 ? ids : null;
  } catch {
    return null;
  }
}

function autoTableId(signature: string) {
  const path =
    typeof window === 'undefined'
      ? 'table'
      : window.location.pathname.replace(
          /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
          '/:id',
        );
  let hash = 2166136261;
  for (let index = 0; index < signature.length; index += 1) {
    hash ^= signature.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${path}#${(hash >>> 0).toString(36)}`.slice(0, 120);
}

function useVisibleTableColumns<T>(
  columns: Array<Column<T>>,
  options: {
    tableId?: string;
    legacyStorageKey?: string;
    columnPicker?: boolean;
    columnPickerEmptyGroups?: Array<{ label: string; empty: string }>;
  },
) {
  const prefs = useTableColumnPreferences();
  const signature = columns
    .map(
      (column) =>
        `${column.id}:${column.pickerLocked ? 1 : 0}:${column.defaultHidden ? 1 : 0}:${column.pickerGroup ?? ''}`,
    )
    .join('|');
  const resolvedTableId = options.tableId ?? autoTableId(signature);
  const columnsRef = useRef(columns);
  columnsRef.current = columns;
  const saveRef = useRef(prefs?.save);
  saveRef.current = prefs?.save;
  const migrated = useRef<string | null>(null);
  const [selection, setSelection] = useState<{ tableId: string; ids: string[] } | null>(null);
  const override = selection?.tableId === resolvedTableId ? selection.ids : null;
  const legacyIds = useMemo(
    () => readLegacyColumnIds(options.legacyStorageKey),
    [options.legacyStorageKey],
  );

  useEffect(() => {
    if (!prefs?.ready || !override) return;
    saveRef.current?.(resolvedTableId, resolveColumnIds(override, columnsRef.current));
  }, [override, prefs?.ready, resolvedTableId]);

  useEffect(() => {
    if (!prefs?.ready || !options.legacyStorageKey) return;
    const mark = `${resolvedTableId}|${options.legacyStorageKey}`;
    if (migrated.current === mark) return;
    migrated.current = mark;
    if (override) return;
    if (prefs.tables[resolvedTableId]) {
      window.localStorage.removeItem(options.legacyStorageKey);
      return;
    }
    const legacy = readLegacyColumnIds(options.legacyStorageKey);
    if (!legacy) return;
    saveRef.current?.(resolvedTableId, resolveColumnIds(legacy, columnsRef.current));
    window.localStorage.removeItem(options.legacyStorageKey);
  }, [options.legacyStorageKey, override, prefs, resolvedTableId]);

  const stored = prefs?.tables[resolvedTableId];
  const source = override ?? (stored === undefined ? legacyIds : stored);
  const selectedIds = resolveColumnIds(source, columns);
  const selected = new Set(selectedIds);
  const visible = columns.filter((column) => selected.has(column.id));
  const defaults = resolveColumnIds(null, columns);
  const showPicker = options.columnPicker !== false && columns.length > 1;
  const toolbar = showPicker ? (
      <ColumnPicker
        options={columns.map((column) => ({
          id: column.id,
          label: columnPickerLabel(column),
          group: column.pickerGroup ?? 'Columns',
          locked: columnIsLocked(column),
        }))}
        selectedIds={selectedIds}
        canReset={selectedIds.join('\0') !== defaults.join('\0')}
        emptyGroups={options.columnPickerEmptyGroups}
        onChange={(ids) =>
          setSelection({ tableId: resolvedTableId, ids: resolveColumnIds(ids, columnsRef.current) })
        }
        onReset={() =>
          setSelection({
            tableId: resolvedTableId,
            ids: resolveColumnIds(null, columnsRef.current),
          })
        }
      />
  ) : null;

  return { columns: visible, toolbar };
}

function isStickyRightColumn<T>(column: Column<T>) {
  if (column.sticky === 'none') {
    return false;
  }
  return column.sticky === 'right' || column.id === 'actions';
}

function columnCellClassName<T>(column: Column<T>, compact: boolean, cardTitleId?: string) {
  const alignment = alignClass[column.align ?? 'left'];
  return cn(
    compact ? 'px-3 py-2' : 'px-4',
    'align-middle',
    alignment,
    column.className,
    isStickyRightColumn(column) && 'is-sticky-right',
    isStickyRightColumn(column) && 'is-card-actions',
    column.id === cardTitleId && 'is-card-title',
  );
}

export function DataTable<T>({
  data,
  columns,
  loading,
  error,
  emptyTitle = 'Nothing to show yet',
  emptyDetail = 'Adjust your filters, or add a new record to get started.',
  emptyClassName,
  onSort,
  sort,
  onNext,
  onPrev,
  onPageChange,
  onPageIndexChange,
  pageIndex,
  pageCount,
  onLimitChange,
  pageSizeOptions,
  pageItemCount,
  canPrev,
  onRowClick,
  getRowKey,
  getRowClassName,
  compact = false,
  footer,
  tableClassName,
  tableId,
  legacyStorageKey,
  columnPicker = true,
  columnPickerEmptyGroups,
}: {
  data?: ListResponse<T>;
  columns: Column<T>[];
  loading?: boolean;
  error?: string;
  emptyTitle?: string;
  emptyDetail?: string;
  emptyClassName?: string;
  onSort?: (field: string) => void;
  sort?: string;
  onNext?: () => void;
  onPrev?: () => void;
  onPageChange?: (offset: number) => void;
  /** Use when each page must keep a group of rows together, so pages are not a fixed length. */
  onPageIndexChange?: (pageIndex: number) => void;
  pageIndex?: number;
  pageCount?: number;
  onLimitChange?: (limit: number) => void;
  pageSizeOptions?: readonly number[];
  /** Movement count when the rendered rows include extra summary lines. */
  pageItemCount?: number;
  canPrev?: boolean;
  onRowClick?: (row: T) => void;
  getRowKey?: (row: T, index: number) => string | number;
  getRowClassName?: (row: T) => string | undefined;
  compact?: boolean;
  footer?: Partial<Record<string, ReactNode>>;
  tableClassName?: string;
  /** Stable key for this table's saved columns. Defaults to the page plus the column set. */
  tableId?: string;
  /** One-time copy from a browser key into the user profile. */
  legacyStorageKey?: string;
  /** Show the Columns menu. On for every table with more than one column. */
  columnPicker?: boolean;
  columnPickerEmptyGroups?: Array<{ label: string; empty: string }>;
}) {
  const view = useVisibleTableColumns(columns, {
    tableId,
    legacyStorageKey,
    columnPicker,
    columnPickerEmptyGroups,
  });
  const visibleColumns = view.columns;
  const columnControl = (
    <PageActionsPortal fallbackClassName="ibilz-data-table-toolbar">{view.toolbar}</PageActionsPortal>
  );
  if (loading) {
    return (
      <>
        {columnControl}
        <LoadingState />
      </>
    );
  }
  if (error) {
    return (
      <>
        {columnControl}
        <ErrorState title="Could not load this list" detail={error} />
      </>
    );
  }
  if (!data || data.items.length === 0) {
    return (
      <>
        {columnControl}
        <EmptyState className={emptyClassName} title={emptyTitle} detail={emptyDetail} />
      </>
    );
  }

  const showPager = Boolean(onPageChange || onPageIndexChange || onNext || onPrev || onLimitChange);
  const hasStickyRight = visibleColumns.some((column) => isStickyRightColumn(column));
  const cardTitleId = visibleColumns.find(
    (column) => column.header.trim() && !isStickyRightColumn(column),
  )?.id;

  return (
    <div className={cn('ibilz-data-table-wrap', compact && 'is-compact')}>
      {columnControl}
      <div className="ibilz-data-table-scroll bg-[var(--color-surface)]">
      <table
        className={cn(
          'ibilz-data-table w-full',
          hasStickyRight && 'has-sticky-actions',
          tableClassName,
        )}
      >
        <thead className={cn(
          'bg-[var(--color-bg)] uppercase tracking-wide text-[var(--color-muted)]',
          compact && 'text-[11px] tracking-[0.04em]',
          !compact && 'text-sm',
        )}>
          <tr className={compact ? 'h-9' : 'h-11'}>
            {visibleColumns.map((column) => {
              const alignment = alignClass[column.align ?? 'left'];
              return (
                <th
                  key={column.id}
                  className={cn(
                    compact ? 'px-3 py-2' : 'px-4',
                    'font-semibold',
                    alignment,
                    column.headerClassName,
                    isStickyRightColumn(column) && 'is-sticky-right',
                  )}
                >
                  {onSort ? (
                    <button type="button" onClick={() => onSort(column.id)}>
                      {column.header}
                      {sort?.startsWith(`${column.id}.`) ? ` · ${sort.split('.')[1]}` : ''}
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className={cn(
          compact ? 'text-sm leading-5' : 'text-[15px] leading-5',
          'text-[var(--color-ink)]',
        )}>
          {data.items.map((row, index) => {
            const interactive = Boolean(onRowClick);
            return (
              <tr
                key={getRowKey ? getRowKey(row, index) : index}
                className={cn(
                  'ibilz-data-table-row hover:bg-[var(--color-bg)]',
                  compact ? 'h-9' : 'h-12',
                  interactive && 'cursor-pointer',
                  isDraftRow(row) && 'is-draft',
                  getRowClassName?.(row),
                )}
                onClick={
                  onRowClick
                    ? (event) => {
                        if (isInteractiveRowClickTarget(event.target)) {
                          return;
                        }
                        onRowClick(row);
                      }
                    : undefined
                }
              >
              {visibleColumns.map((column) => (
                <td
                  key={column.id}
                  data-label={column.header}
                  className={columnCellClassName(column, compact, cardTitleId)}
                >
                  {column.cell(row)}
                </td>
              ))}
              </tr>
            );
          })}
        </tbody>
        {footer ? (
          <tfoot>
            <tr
              className={cn(
                'ibilz-data-table-row bg-[var(--color-bg)] font-semibold',
                compact ? 'h-9' : 'h-12',
              )}
            >
              {visibleColumns.map((column, index) => {
                const value = footer[column.id] ?? (index === 0 ? 'Totals' : null);
                return (
                  <td
                    key={column.id}
                    data-label={column.header}
                    className={columnCellClassName(column, compact, cardTitleId)}
                  >
                    {value}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        ) : null}
      </table>
      </div>
      {showPager ? (
        <Pagination
          limit={data.page.limit}
          offset={data.page.offset}
          total={data.page.total}
          itemCount={pageItemCount ?? data.items.length}
          hasMore={data.page.hasMore}
          canPrev={canPrev}
          onPrev={onPrev}
          onNext={onNext}
          onPageChange={onPageChange}
          onPageIndexChange={onPageIndexChange}
          pageIndex={pageIndex}
          pageCount={pageCount}
          onLimitChange={onLimitChange}
          pageSizeOptions={pageSizeOptions}
        />
      ) : null}
    </div>
  );
}
