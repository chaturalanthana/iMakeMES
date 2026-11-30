import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DataTable, StatusBadge, type Column } from '@imake/ui';
import { api } from '../api.js';
import { ListPageHero } from './list-page-hero.js';

type Machine = {
  id: string;
  code: string;
  name: string;
  status: string | null;
  currentJobId: string | null;
};
type List = {
  items: Machine[];
  page: { limit: number; offset: number; total?: number; hasMore: boolean; nextCursor: null };
  sort: string;
  filters: Record<string, string>;
};

const columns: Column<Machine>[] = [
  { id: 'code', header: 'Machine', cell: (row) => row.code },
  { id: 'name', header: 'Name', cell: (row) => row.name },
  {
    id: 'status',
    header: 'Status',
    cell: (row) => <StatusBadge status={row.status ?? 'unknown'} />,
  },
  { id: 'job', header: 'Job', cell: (row) => row.currentJobId ?? '—' },
];

export function BoardPage() {
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [status, setStatus] = useState('');
  const query = useQuery({ queryKey: ['board'], queryFn: () => api<List>('/v1/board') });

  const filtered = useMemo(() => {
    const items = query.data?.items ?? [];
    const byStatus = status
      ? items.filter((row) => (row.status ?? 'unknown').toLowerCase() === status)
      : items;
    const needle = appliedSearch.trim().toLowerCase();
    const next = needle
      ? byStatus.filter((row) =>
          `${row.code} ${row.name} ${row.status ?? ''} ${row.currentJobId ?? ''}`
            .toLowerCase()
            .includes(needle),
        )
      : byStatus;
    if (!query.data) return query.data;
    return { ...query.data, items: next };
  }, [appliedSearch, query.data, status]);

  const statusTabs = useMemo(() => {
    const values = new Set(
      (query.data?.items ?? []).map((row) => (row.status ?? 'unknown').toLowerCase()),
    );
    return ['', ...Array.from(values).sort()];
  }, [query.data?.items]);

  return (
    <div className="ibilz-page">
      <ListPageHero
        title="Machine board"
        search={search}
        onSearchChange={setSearch}
        onSubmit={() => setAppliedSearch(search)}
        onReset={() => {
          setSearch('');
          setAppliedSearch('');
        }}
        tabs={
          <div className="ibilz-status-tabs mb-3">
            {statusTabs.map((value) => (
              <button
                key={value || 'all'}
                className={`ibilz-status-tab${status === value ? ' is-active' : ''}`}
                type="button"
                onClick={() => setStatus(value)}
              >
                {value || 'All'}
              </button>
            ))}
          </div>
        }
      >
        <DataTable
          tableId="floor.machine-board"
          columns={columns}
          data={filtered}
          loading={query.isLoading}
          error={query.error instanceof Error ? query.error.message : undefined}
          getRowKey={(row) => row.id}
          emptyTitle="No machines yet"
          emptyDetail="Machines will show up here when the board is populated."
        />
      </ListPageHero>
    </div>
  );
}
