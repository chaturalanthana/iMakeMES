import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  DataTable,
  FormField,
  Modal,
  StatusBadge,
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

type ProductFamily = {
  id: string;
  code: string;
  name: string;
  publishedVersionId: string | null;
  publishedVersionNo: number | null;
  publishedAt: string | null;
  maxBatchQty: string | null;
  uom: string | null;
  versionCount: number;
  draftCount: number;
  productCount: number;
  products: { id: string; code: string; name: string }[];
  status: 'published' | 'draft' | 'unpublished';
};

type ProductFamilyForm = {
  code: string;
  name: string;
  maxBatchQty: string;
  uom: string;
};

const emptyForm = (): ProductFamilyForm => ({
  code: '',
  name: '',
  maxBatchQty: '100',
  uom: 'KG',
});

export function ProductFamiliesPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const families = useQuery({
    queryKey: ['product-groups'],
    queryFn: () => api<List<ProductFamily>>('/v1/product-groups'),
  });

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ProductFamilyForm>(emptyForm);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const rows = useMemo(() => {
    const items = families.data?.items ?? [];
    const needle = appliedSearch.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((row) =>
      [
        row.code,
        row.name,
        row.status,
        row.uom,
        ...row.products.map((product) => `${product.code} ${product.name}`),
      ]
        .join(' ')
        .toLowerCase()
        .includes(needle),
    );
  }, [appliedSearch, families.data?.items]);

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

  const columns: Column<ProductFamily>[] = useMemo(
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
        id: 'status',
        header: 'Status',
        cell: (row) => <StatusBadge status={row.status} />,
      },
      {
        id: 'products',
        header: 'Products',
        align: 'right',
        className: 'tabular-nums',
        cell: (row) => row.productCount,
      },
      {
        id: 'productList',
        header: 'Linked products',
        className: 'max-w-[18rem] truncate',
        cell: (row) =>
          row.products.length === 0
            ? '—'
            : row.products.map((product) => product.code).join(', '),
      },
      {
        id: 'maxBatch',
        header: 'Max batch',
        align: 'right',
        className: 'tabular-nums whitespace-nowrap',
        cell: (row) =>
          row.maxBatchQty == null ? '—' : `${row.maxBatchQty}${row.uom ? ` ${row.uom}` : ''}`,
      },
      {
        id: 'uom',
        header: 'UOM',
        defaultHidden: true,
        cell: (row) => row.uom ?? '—',
      },
      {
        id: 'version',
        header: 'Published ver.',
        align: 'right',
        className: 'tabular-nums',
        cell: (row) => (row.publishedVersionNo == null ? '—' : `v${row.publishedVersionNo}`),
      },
      {
        id: 'versions',
        header: 'Versions',
        align: 'right',
        className: 'tabular-nums',
        defaultHidden: true,
        cell: (row) => row.versionCount,
      },
      {
        id: 'drafts',
        header: 'Drafts',
        align: 'right',
        className: 'tabular-nums',
        defaultHidden: true,
        cell: (row) => row.draftCount,
      },
      {
        id: 'publishedAt',
        header: 'Published at',
        defaultHidden: true,
        className: 'whitespace-nowrap',
        cell: (row) =>
          row.publishedAt ? new Date(row.publishedAt).toLocaleString() : '—',
      },
      {
        id: 'actions',
        header: '',
        sticky: 'right',
        pickerLocked: true,
        cell: (row) => (
          <button
            type="button"
            data-row-action
            className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-muted)] transition-colors hover:bg-[rgb(118_184_82_/_0.12)] hover:text-[var(--color-brand-strong)]"
            aria-label={`Open ${row.name}`}
            title="Open"
            onClick={() =>
              navigate(`/masters/product-families/${encodeURIComponent(row.code)}/products`)
            }
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
              <path d="M3 8h10M9 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        ),
      },
    ],
    [navigate],
  );

  function openCreate() {
    setForm(emptyForm());
    setError('');
    setOpen(true);
  }

  async function save() {
    const code = form.code.trim().toUpperCase();
    const name = form.name.trim();
    const maxBatchQty = form.maxBatchQty.trim() || '100';
    const uom = form.uom.trim().toUpperCase() || 'KG';
    if (!code || !name) {
      setError('Code and name are required.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api('/v1/product-groups', {
        method: 'POST',
        body: JSON.stringify({ code, name, productIds: [], maxBatchQty, uom }),
      });
      setOpen(false);
      setForm(emptyForm());
      await client.invalidateQueries({ queryKey: ['product-groups'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ibilz-page">
      <ListPageHero
        title="Product families"
        search={search}
        onSearchChange={setSearch}
        onSubmit={() => setAppliedSearch(search)}
        onReset={() => {
          setSearch('');
          setAppliedSearch('');
        }}
        actions={
          <Button onClick={openCreate}>
            <PlusIcon />
            New
          </Button>
        }
      >
        <DataTable
          tableId="masters.product-families"
          columns={columns}
          data={tableData}
          loading={families.isLoading}
          error={families.error instanceof Error ? families.error.message : undefined}
          emptyTitle="No product families yet"
          emptyDetail="Create product families here, link FG/SFG products, then add the family to a factory to plan workstation flows."
          getRowKey={(row) => row.id}
          onRowClick={(row) =>
            navigate(`/masters/product-families/${encodeURIComponent(row.code)}/products`)
          }
        />
      </ListPageHero>

      <Modal
        open={open}
        title="New product family"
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
              <FormField label="Code" htmlFor="pf-code" required>
                <TextInput
                  id="pf-code"
                  value={form.code}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      code: event.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="PANELS"
                  autoFocus
                />
              </FormField>
              <FormField label="Name" htmlFor="pf-name" required>
                <TextInput
                  id="pf-name"
                  value={form.name}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, name: event.target.value }))
                  }
                  placeholder="Panels"
                />
              </FormField>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Max batch qty" htmlFor="pf-max">
                  <TextInput
                    id="pf-max"
                    value={form.maxBatchQty}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, maxBatchQty: event.target.value }))
                    }
                    placeholder="100"
                  />
                </FormField>
                <FormField label="UOM" htmlFor="pf-uom">
                  <TextInput
                    id="pf-uom"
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
