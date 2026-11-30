import { useEffect, useMemo, useState, type ReactNode } from 'react';

export type WarehouseNode = {
  id: string;
  code: string;
  name: string;
  factoryId: string;
  factoryCode: string;
  factoryName: string;
  parentId: string | null;
  depth: number;
  path: string;
};

function childrenMap(items: WarehouseNode[]) {
  const map = new Map<string | null, WarehouseNode[]>();
  for (const item of items) {
    const bucket = map.get(item.parentId) ?? [];
    bucket.push(item);
    map.set(item.parentId, bucket);
  }
  return map;
}

function descendantIds(map: Map<string | null, WarehouseNode[]>, rootId: string): string[] {
  const out: string[] = [];
  const walk = (id: string) => {
    for (const child of map.get(id) ?? []) {
      out.push(child.id);
      walk(child.id);
    }
  };
  walk(rootId);
  return out;
}

function IconButton({
  label,
  onClick,
  tone = 'muted',
  children,
}: {
  label: string;
  onClick: () => void;
  tone?: 'muted' | 'brand' | 'danger';
  children: ReactNode;
}) {
  const toneClass =
    tone === 'brand'
      ? 'text-[var(--color-brand-strong)] hover:bg-[rgb(118_184_82_/_0.12)] hover:text-[var(--color-brand-strong)]'
      : tone === 'danger'
        ? 'text-[var(--color-muted)] hover:bg-[rgb(220_38_38_/_0.08)] hover:text-[var(--color-danger)]'
        : 'text-[var(--color-muted)] hover:bg-[var(--color-canvas)] hover:text-[var(--color-ink)]';
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] transition-colors ${toneClass}`}
    >
      {children}
    </button>
  );
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M8 3v10M3 8h10" strokeLinecap="round" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M11.5 2.5 13.5 4.5 6 12H4v-2L11.5 2.5Z" strokeLinejoin="round" />
      <path d="m10 4 2 2" strokeLinecap="round" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M3.5 4.5h9M6.5 4.5V3.5h3v1M5.5 4.5l.5 8h4l.5-8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function FolderIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path d="M2.5 4.5h4l1.5 1.5H13.5v7H2.5v-8.5Z" strokeLinejoin="round" />
    </svg>
  );
}

function BoxIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path d="M8 1.5 13.5 4.5v7L8 14.5 2.5 11.5v-7L8 1.5Z" />
      <path d="M8 1.5v13M2.5 4.5 8 7.5l5.5-3" />
    </svg>
  );
}

export function WarehouseHierarchyTable({
  items,
  selectedIds,
  onSelectedChange,
  mode = 'assign',
  onEdit,
  onDelete,
  onAddChild,
  showFactory = true,
}: {
  items: WarehouseNode[];
  selectedIds: string[];
  onSelectedChange: (ids: string[]) => void;
  mode?: 'assign' | 'manage';
  onEdit?: (row: WarehouseNode) => void;
  onDelete?: (row: WarehouseNode) => void;
  onAddChild?: (row: WarehouseNode) => void;
  showFactory?: boolean;
}) {
  const map = useMemo(() => childrenMap(items), [items]);
  const roots = map.get(null) ?? [];
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setExpanded(
      new Set(items.filter((item) => (map.get(item.id) ?? []).length > 0).map((item) => item.id)),
    );
  }, [items, map]);

  function toggleExpand(id: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleOne(row: WarehouseNode, checked: boolean) {
    const related = [row.id, ...descendantIds(map, row.id)];
    if (checked) {
      onSelectedChange(Array.from(new Set([...selectedIds, ...related])));
      return;
    }
    onSelectedChange(selectedIds.filter((id) => !related.includes(id)));
  }

  function nodeState(row: WarehouseNode): boolean | 'mixed' {
    const related = [row.id, ...descendantIds(map, row.id)];
    const count = related.filter((id) => selected.has(id)).length;
    if (count === 0) return false;
    if (count === related.length) return true;
    return 'mixed';
  }

  function renderNode(row: WarehouseNode, trail: boolean[]) {
    const kids = map.get(row.id) ?? [];
    const hasChildren = kids.length > 0;
    const isOpen = expanded.has(row.id);
    const state = nodeState(row);
    const depth = trail.length;

    return (
      <li key={row.id} className="relative list-none">
        <div
          className={`group relative flex min-h-12 items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 transition-colors hover:bg-[rgb(118_184_82_/_0.04)] ${
            selected.has(row.id) ? 'bg-[rgb(118_184_82_/_0.06)]' : ''
          }`}
        >
          {trail.map((draw, index) => (
            <span
              key={`${row.id}-rail-${index}`}
              className="pointer-events-none absolute top-0 bottom-0 w-px bg-[var(--color-line)]"
              style={{ left: 22 + index * 28, opacity: draw ? 1 : 0 }}
            />
          ))}
          {depth > 0 ? (
            <span
              className="pointer-events-none absolute top-1/2 h-px w-3.5 bg-[var(--color-line)]"
              style={{ left: 22 + (depth - 1) * 28 }}
            />
          ) : null}

          <div className="flex min-w-0 flex-1 items-center gap-2" style={{ paddingLeft: depth * 28 }}>
            {hasChildren ? (
              <button
                type="button"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-[var(--color-muted)] hover:bg-[var(--color-canvas)] hover:text-[var(--color-ink)]"
                onClick={() => toggleExpand(row.id)}
                aria-label={isOpen ? `Collapse ${row.name}` : `Expand ${row.name}`}
              >
                <svg
                  viewBox="0 0 16 16"
                  className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-90' : ''}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden
                >
                  <path d="m6 3 5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            ) : (
              <span className="inline-block h-7 w-7 shrink-0" />
            )}

            <input
              type="checkbox"
              className="h-4 w-4 shrink-0 accent-[var(--color-brand)]"
              checked={state === true}
              ref={(el) => {
                if (el) el.indeterminate = state === 'mixed';
              }}
              onChange={(event) => toggleOne(row, event.target.checked)}
              aria-label={`Select ${row.code}`}
            />

            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] ${
                hasChildren || row.depth === 0
                  ? 'bg-[var(--color-canvas)] text-[var(--color-muted)]'
                  : 'bg-[rgb(118_184_82_/_0.14)] text-[var(--color-brand-strong)]'
              }`}
            >
              {hasChildren || row.depth === 0 ? <FolderIcon /> : <BoxIcon />}
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="truncate text-base font-semibold text-[var(--color-ink)]">{row.name}</span>
                <span className="truncate text-sm font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                  {row.code}
                </span>
              </div>
              {showFactory ? (
                <p className="truncate text-sm text-[var(--color-muted)]">
                  {row.factoryCode} — {row.factoryName}
                </p>
              ) : null}
            </div>
          </div>

          {mode === 'manage' ? (
            <div className="flex shrink-0 items-center gap-0.5 opacity-70 transition-opacity group-hover:opacity-100">
              <IconButton label={`Add child under ${row.name}`} tone="brand" onClick={() => onAddChild?.(row)}>
                <PlusIcon />
              </IconButton>
              <IconButton label={`Edit ${row.name}`} onClick={() => onEdit?.(row)}>
                <PencilIcon />
              </IconButton>
              <IconButton label={`Delete ${row.name}`} tone="danger" onClick={() => onDelete?.(row)}>
                <TrashIcon />
              </IconButton>
            </div>
          ) : null}
        </div>

        {hasChildren && isOpen ? (
          <ul className="m-0 list-none p-0">
            {kids.map((child, index) => renderNode(child, [...trail, index < kids.length - 1]))}
          </ul>
        ) : null}
      </li>
    );
  }

  if (items.length === 0) {
    return (
      <div className="py-6">
        <p className="text-sm font-medium text-[var(--color-ink)]">No warehouses yet</p>
        <p className="mt-1 text-sm text-[var(--color-muted)]">Create a root warehouse to start the hierarchy.</p>
      </div>
    );
  }

  const allIds = items.map((item) => item.id);
  const allSelected = allIds.length > 0 && allIds.every((id) => selected.has(id));
  const someSelected = allIds.some((id) => selected.has(id));

  return (
    <div>
      <div className="mb-2 flex items-center gap-2.5 px-2 py-1.5">
        <input
          type="checkbox"
          className="h-4 w-4 accent-[var(--color-brand)]"
          checked={allSelected}
          ref={(el) => {
            if (el) el.indeterminate = !allSelected && someSelected;
          }}
          onChange={(event) => onSelectedChange(event.target.checked ? allIds : [])}
          aria-label="Select all warehouses"
        />
        <span className="text-base font-semibold text-[var(--color-ink)]">Select all</span>
        <span className="text-sm text-[var(--color-muted)]">
          {selectedIds.length} selected
        </span>
      </div>
      <ul className="m-0 list-none space-y-0.5 p-0">{roots.map((root) => renderNode(root, []))}</ul>
    </div>
  );
}
