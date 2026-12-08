import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  ChoiceSelect,
  DataTable,
  FormField,
  Modal,
  TextInput,
  type Column,
} from '@imake/ui';
import { api } from '../api.js';
import { CancelIcon, PlusIcon, SaveIcon } from '../ui-icons.js';
import { ListPageHero } from './list-page-hero.js';

type List<T> = {
  items: T[];
  page?: { limit: number; offset: number; total?: number; hasMore: boolean; nextCursor: null };
  sort?: string;
  filters?: Record<string, string>;
};

type Product = {
  id: string;
  code: string;
  name: string;
  description?: string;
  kind: 'FG' | 'SFG';
  uom: string;
  trackingMode: string;
  status: string;
};

type ProductForm = {
  code: string;
  name: string;
  description: string;
  kind: 'FG' | 'SFG';
  uom: string;
  trackingMode: 'batch' | 'serialized' | 'mixed';
};

const emptyForm = (): ProductForm => ({
  code: '',
  name: '',
  description: '',
  kind: 'FG',
  uom: 'KG',
  trackingMode: 'batch',
});

export function ProductsPage() {
  const client = useQueryClient();
  const products = useQuery({
    queryKey: ['products'],
    queryFn: () => api<List<Product>>('/v1/products'),
  });

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ProductForm>(emptyForm);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'FG' | 'SFG'>('all');

  const rows = useMemo(() => {
    const items = products.data?.items ?? [];
    const needle = appliedSearch.trim().toLowerCase();
    return items.filter((row) => {
      if (kindFilter !== 'all' && row.kind !== kindFilter) return false;
      if (!needle) return true;
      return `${row.code} ${row.name} ${row.kind} ${row.uom}`.toLowerCase().includes(needle);
    });
  }, [appliedSearch, kindFilter, products.data?.items]);

  const tableData = useMemo(
    () => ({
      items: rows,
      page: {
        limit: rows.length || 1,
        offset: 0,
        total: rows.length,
        hasMore: false,
        nextCursor: null as null,
      },
      sort: 'code.asc',
      filters: {} as Record<string, string>,
    }),
    [rows],
  );

  const columns: Column<Product>[] = useMemo(
    () => [
      {
        id: 'code',
        header: 'Code',
        pickerLocked: true,
        cell: (row) => <span className="font-semibold text-[var(--color-ink)]">{row.code}</span>,
      },
      {
        id: 'name',
        header: 'Name',
        pickerLocked: true,
        cell: (row) => row.name,
      },
      {
        id: 'description',
        header: 'Description',
        className: 'max-w-[16rem] truncate',
        cell: (row) => row.description?.trim() || '—',
      },
      {
        id: 'kind',
        header: 'Kind',
        cell: (row) => row.kind,
      },
      {
        id: 'uom',
        header: 'UOM',
        cell: (row) => row.uom,
      },
      {
        id: 'tracking',
        header: 'Tracking',
        cell: (row) => row.trackingMode,
      },
      {
        id: 'status',
        header: 'Status',
        cell: (row) => row.status,
      },
    ],
    [],
  );

  async function save() {
    const code = form.code.trim().toUpperCase();
    const name = form.name.trim();
    const uom = form.uom.trim().toUpperCase() || 'KG';
    if (!code || !name) {
      setError('Code and name are required.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api('/v1/products', {
        method: 'POST',
        body: JSON.stringify({
          code,
          name,
          description: form.description.trim(),
          kind: form.kind,
          uom,
          trackingMode: form.trackingMode,
        }),
      });
      setOpen(false);
      setForm(emptyForm());
      await client.invalidateQueries({ queryKey: ['products'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ibilz-page">
      <ListPageHero
        title="Products"
        search={search}
        onSearchChange={setSearch}
        onSubmit={() => setAppliedSearch(search)}
        onReset={() => {
          setSearch('');
          setAppliedSearch('');
          setKindFilter('all');
        }}
        actions={
          <Button
            onClick={() => {
              setForm(emptyForm());
              setError('');
              setOpen(true);
            }}
          >
            <PlusIcon />
            New
          </Button>
        }
      >
        <div className="mb-3 flex flex-wrap gap-2">
          {(['all', 'FG', 'SFG'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                kindFilter === kind
                  ? 'border-[var(--color-brand)] bg-[rgb(118_184_82_/_0.12)] text-[var(--color-brand-strong)]'
                  : 'border-[var(--color-line)] text-[var(--color-muted)]'
              }`}
              onClick={() => setKindFilter(kind)}
            >
              {kind === 'all' ? 'All' : kind}
            </button>
          ))}
        </div>
        <DataTable
          tableId="masters.products"
          columns={columns}
          data={tableData}
          loading={products.isLoading}
          error={products.error instanceof Error ? products.error.message : undefined}
          emptyTitle="No products yet"
          emptyDetail="Create finished goods (FG) and semi-finished goods (SFG) here, then link them into product families."
          getRowKey={(row) => row.id}
        />
      </ListPageHero>

      <Modal
        open={open}
        title="New product"
        scrollForm
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setForm(emptyForm());
            setError('');
          }
        }}
      >
        <form
          className="ibilz-modal-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="ibilz-modal-form__scroll">
            <div className="flex flex-col gap-4">
              <FormField label="Code" htmlFor="product-code" required>
                <TextInput
                  id="product-code"
                  value={form.code}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, code: event.target.value.toUpperCase() }))
                  }
                  placeholder="PANEL-01"
                  autoFocus
                />
              </FormField>
              <FormField label="Name" htmlFor="product-name" required>
                <TextInput
                  id="product-name"
                  value={form.name}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, name: event.target.value }))
                  }
                  placeholder="Door panel"
                />
              </FormField>
              <FormField label="Description" htmlFor="product-description">
                <textarea
                  id="product-description"
                  className="min-h-[88px] w-full resize-y rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink)] outline-none transition-shadow focus:border-[var(--color-brand)] focus:shadow-[0_0_0_3px_rgb(118_184_82_/_0.2)]"
                  value={form.description}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, description: event.target.value }))
                  }
                  placeholder="Optional product notes"
                />
              </FormField>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Kind" htmlFor="product-kind" required>
                  <ChoiceSelect
                    id="product-kind"
                    value={form.kind}
                    options={[
                      { value: 'FG', label: 'FG — Finished goods' },
                      { value: 'SFG', label: 'SFG — Semi-finished' },
                    ]}
                    onChange={(value) =>
                      setForm((current) => ({
                        ...current,
                        kind: value === 'SFG' ? 'SFG' : 'FG',
                      }))
                    }
                  />
                </FormField>
                <FormField label="UOM" htmlFor="product-uom" required>
                  <TextInput
                    id="product-uom"
                    value={form.uom}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        uom: event.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="KG"
                  />
                </FormField>
              </div>
              <FormField label="Tracking" htmlFor="product-tracking">
                <ChoiceSelect
                  id="product-tracking"
                  value={form.trackingMode}
                  options={[
                    { value: 'batch', label: 'Batch' },
                    { value: 'serialized', label: 'Serialized' },
                    { value: 'mixed', label: 'Mixed' },
                  ]}
                  onChange={(value) =>
                    setForm((current) => ({
                      ...current,
                      trackingMode:
                        value === 'serialized' || value === 'mixed' ? value : 'batch',
                    }))
                  }
                />
              </FormField>
              {error ? <p className="text-sm text-[var(--color-danger)]">{error}</p> : null}
            </div>
          </div>
          <div className="ibilz-modal-form__foot flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              <CancelIcon />
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              <SaveIcon />
              Save
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
