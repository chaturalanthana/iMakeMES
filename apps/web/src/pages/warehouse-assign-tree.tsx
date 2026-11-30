import { useEffect, useMemo, useState } from 'react';
import type { WarehouseNode } from './warehouse-hierarchy.js';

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

function nodeTag(item: WarehouseNode, hasChildren: boolean) {
  if (item.depth === 0) return { label: 'ROOT', tone: 'muted' as const };
  if (hasChildren) return { label: 'ZONE', tone: 'muted' as const };
  return { label: 'WAREHOUSE', tone: 'brand' as const };
}

function CubeIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path d="M8 1.5 13.5 4.5v7L8 14.5 2.5 11.5v-7L8 1.5Z" />
      <path d="M8 1.5v13M2.5 4.5 8 7.5l5.5-3" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path d="M8 14s4-3.2 4-6.2A4 4 0 1 0 4 7.8C4 10.8 8 14 8 14Z" />
      <circle cx="8" cy="7.5" r="1.4" />
    </svg>
  );
}

export function WarehouseAssignTree({
  items,
  selectedIds,
  onSelectedChange,
}: {
  items: WarehouseNode[];
  selectedIds: string[];
  onSelectedChange: (ids: string[]) => void;
}) {
  const map = useMemo(() => childrenMap(items), [items]);
  const roots = map.get(null) ?? [];
  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(items.map((item) => item.id)));

  useEffect(() => {
    setExpanded(new Set(items.filter((item) => (map.get(item.id) ?? []).length > 0).map((item) => item.id)));
  }, [items, map]);

  function toggleExpand(id: string) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleOne(item: WarehouseNode, checked: boolean) {
    const related = [item.id, ...descendantIds(map, item.id)];
    if (checked) {
      onSelectedChange(Array.from(new Set([...selectedIds, ...related])));
      return;
    }
    onSelectedChange(selectedIds.filter((id) => !related.includes(id)));
  }

  function nodeState(item: WarehouseNode): boolean | 'mixed' {
    const related = [item.id, ...descendantIds(map, item.id)];
    const count = related.filter((id) => selected.has(id)).length;
    if (count === 0) return false;
    if (count === related.length) return true;
    return 'mixed';
  }

  function renderNode(item: WarehouseNode, trail: boolean[]) {
    const kids = map.get(item.id) ?? [];
    const hasChildren = kids.length > 0;
    const isOpen = expanded.has(item.id);
    const state = nodeState(item);
    const tag = nodeTag(item, hasChildren);
    const depth = trail.length;

    return (
      <div key={item.id} className="relative">
        <div className="relative flex min-h-11 items-center gap-2.5 py-2">
          {/* guide rails */}
          {trail.map((draw, index) => (
            <span
              key={`${item.id}-rail-${index}`}
              className="pointer-events-none absolute top-0 bottom-0 w-px border-l border-dashed border-[var(--color-line)]"
              style={{ left: 14 + index * 28, opacity: draw ? 1 : 0 }}
            />
          ))}
          {depth > 0 ? (
            <span
              className="pointer-events-none absolute top-1/2 h-px w-3.5 border-t border-dashed border-[var(--color-line)]"
              style={{ left: 14 + (depth - 1) * 28 }}
            />
          ) : null}

          <div className="flex items-center gap-2.5" style={{ paddingLeft: depth * 28 }}>
            {hasChildren ? (
              <button
                type="button"
                className="flex h-6 w-6 items-center justify-center rounded text-[var(--color-muted)] hover:bg-[var(--color-canvas)]"
                onClick={() => toggleExpand(item.id)}
                aria-label={isOpen ? 'Collapse' : 'Expand'}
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
              <span className="inline-block h-6 w-6" />
            )}

            <input
              type="checkbox"
              className="h-5 w-5 accent-[var(--color-brand)]"
              checked={state === true}
              ref={(el) => {
                if (el) el.indeterminate = state === 'mixed';
              }}
              onChange={(event) => toggleOne(item, event.target.checked)}
              aria-label={`Select ${item.code}`}
            />

            <span className="text-base font-semibold text-[var(--color-ink)]">
              {item.name}
              <span className="ml-2 text-[15px] font-medium text-[var(--color-muted)]">{item.code}</span>
            </span>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-bold tracking-wide ${
                tag.tone === 'brand'
                  ? 'bg-[rgb(118_184_82_/_0.14)] text-[var(--color-brand-strong)]'
                  : 'bg-[var(--color-canvas)] text-[var(--color-muted)]'
              }`}
            >
              {tag.tone === 'brand' ? <CubeIcon /> : <PinIcon />}
              {tag.label}
            </span>
          </div>
        </div>

        {hasChildren && isOpen ? (
          <div>
            {kids.map((child, index) =>
              renderNode(child, [...trail, index < kids.length - 1]),
            )}
          </div>
        ) : null}
      </div>
    );
  }

  if (items.length === 0) {
    return <p className="text-base text-[var(--color-muted)]">No warehouses yet.</p>;
  }

  const allIds = items.map((item) => item.id);
  const allSelected = allIds.length > 0 && allIds.every((id) => selected.has(id));
  const someSelected = allIds.some((id) => selected.has(id));

  return (
    <div>
      <div className="mb-3 flex items-center gap-2.5 pb-3">
        <input
          type="checkbox"
          className="h-5 w-5 accent-[var(--color-brand)]"
          checked={allSelected}
          ref={(el) => {
            if (el) el.indeterminate = !allSelected && someSelected;
          }}
          onChange={(event) => onSelectedChange(event.target.checked ? allIds : [])}
          aria-label="Select all warehouses"
        />
        <span className="text-base font-semibold">Select all</span>
      </div>
      <div>{roots.map((root) => renderNode(root, []))}</div>
    </div>
  );
}
