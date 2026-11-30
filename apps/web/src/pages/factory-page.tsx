import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  ChoiceSelect,
  DataTable,
  DocumentEditorLayout,
  FormField,
  Modal,
  StatusBadge,
  TextInput,
  type Column,
} from '@imake/ui';
import { api } from '../api.js';
import { ListPageHero } from './list-page-hero.js';
import { looksLikeUuid, matchByIdOrCode, studioPath } from './studio/design-board.js';
import { WarehouseHierarchyTable, type WarehouseNode } from './warehouse-hierarchy.js';

type Factory = { id: string; code: string; name: string; status?: string };
type List<T> = {
  items: T[];
  page?: { limit: number; offset: number; total?: number; hasMore: boolean; nextCursor: null };
  sort?: string;
  filters?: Record<string, string>;
};
type ProductGroup = {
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

type Section = 'warehouses' | 'product-groups';

const NAV: { id: Section; label: string }[] = [
  { id: 'warehouses', label: 'Warehouses' },
  { id: 'product-groups', label: 'Product groups' },
];

function sectionFromSlug(slug: string | undefined): Section | null {
  if (!slug) return 'warehouses';
  if (slug === 'warehouses' || slug === 'product-groups') return slug;
  return null;
}

function factoryPath(factoryCode: string, section: Section = 'warehouses') {
  return `/masters/factories/${encodeURIComponent(factoryCode)}/${section}`;
}

type WarehouseForm = {
  id?: string;
  code: string;
  name: string;
  parentId: string | null;
};

const emptyWarehouseForm = (): WarehouseForm => ({ code: '', name: '', parentId: null });

type ProductGroupForm = {
  code: string;
  name: string;
  maxBatchQty: string;
  uom: string;
};

const emptyProductGroupForm = (): ProductGroupForm => ({
  code: '',
  name: '',
  maxBatchQty: '100',
  uom: 'KG',
});

export function FactoryPage() {
  const { factoryId: rawId = '', section: sectionSlug } = useParams<{
    factoryId: string;
    section?: string;
  }>();
  const factoryKey = decodeURIComponent(rawId);
  const section = sectionFromSlug(sectionSlug);
  const navigate = useNavigate();
  const client = useQueryClient();

  const factories = useQuery({
    queryKey: ['factories'],
    queryFn: () => api<List<Factory>>('/v1/factories'),
  });
  const factory = matchByIdOrCode(factories.data?.items, factoryKey);
  const factoryId = factory?.id ?? '';
  const factoryCode = factory?.code ?? factoryKey;

  const warehouses = useQuery({
    queryKey: ['warehouses'],
    enabled: Boolean(factoryId),
    queryFn: () => api<List<WarehouseNode>>('/v1/locations?kind=warehouse'),
  });
  const productGroups = useQuery({
    queryKey: ['product-groups'],
    enabled: Boolean(factoryId),
    queryFn: () => api<List<ProductGroup>>('/v1/product-groups'),
  });

  const factoryWarehouses = useMemo(
    () => (warehouses.data?.items ?? []).filter((row) => row.factoryId === factoryId),
    [factoryId, warehouses.data?.items],
  );

  const [warehouseOpen, setWarehouseOpen] = useState(false);
  const [warehouseForm, setWarehouseForm] = useState<WarehouseForm>(emptyWarehouseForm);
  const [warehouseError, setWarehouseError] = useState('');
  const [warehouseBusy, setWarehouseBusy] = useState(false);
  const [selectedWarehouseIds, setSelectedWarehouseIds] = useState<string[]>([]);

  const [groupOpen, setGroupOpen] = useState(false);
  const [groupForm, setGroupForm] = useState<ProductGroupForm>(emptyProductGroupForm);
  const [groupError, setGroupError] = useState('');
  const [groupBusy, setGroupBusy] = useState(false);
  const [groupSearch, setGroupSearch] = useState('');
  const [groupAppliedSearch, setGroupAppliedSearch] = useState('');
  const [warehouseSearch, setWarehouseSearch] = useState('');
  const [warehouseAppliedSearch, setWarehouseAppliedSearch] = useState('');

  const productGroupRows = useMemo(() => {
    const items = productGroups.data?.items ?? [];
    const needle = groupAppliedSearch.trim().toLowerCase();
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
  }, [groupAppliedSearch, productGroups.data?.items]);

  const filteredWarehouses = useMemo(() => {
    const needle = warehouseAppliedSearch.trim().toLowerCase();
    if (!needle) return factoryWarehouses;
    return factoryWarehouses.filter((row) =>
      `${row.code} ${row.name}`.toLowerCase().includes(needle),
    );
  }, [factoryWarehouses, warehouseAppliedSearch]);

  const productGroupTableData = useMemo(
    () => ({
      items: productGroupRows,
      page: {
        limit: productGroupRows.length || 1,
        offset: 0,
        total: productGroupRows.length,
        hasMore: false,
        nextCursor: null as null,
      },
      sort: 'code.asc',
      filters: {} as Record<string, string>,
    }),
    [productGroupRows],
  );

  const productGroupColumns: Column<ProductGroup>[] = useMemo(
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
            aria-label={`Open studio for ${row.name}`}
            title="Open studio"
            onClick={() =>
              navigate(
                studioPath(factoryCode, row.code),
              )
            }
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
              <path d="M3 8h10M9 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        ),
      },
    ],
    [factoryCode, navigate],
  );

  const parentOptions = useMemo(
    () => [
      { value: '', label: 'No parent (root)' },
      ...factoryWarehouses
        .filter((row) => row.id !== warehouseForm.id)
        .map((row) => ({
          value: row.id,
          label: `${'— '.repeat(row.depth)}${row.code} — ${row.name}`,
        })),
    ],
    [factoryWarehouses, warehouseForm.id],
  );

  if (!factoryKey) return <Navigate to="/masters" replace />;
  if (factories.isLoading) {
    return (
      <div className="ibilz-page">
        <p className="text-sm text-[var(--color-muted)]">Loading factory…</p>
      </div>
    );
  }
  if (!factory) return <Navigate to="/masters" replace />;
  if (looksLikeUuid(factoryKey) && factoryKey !== factory.code) {
    return (
      <Navigate
        to={factoryPath(factory.code, section ?? 'warehouses')}
        replace
      />
    );
  }
  if (section === null) return <Navigate to={factoryPath(factoryCode)} replace />;
  if (!sectionSlug) return <Navigate to={factoryPath(factoryCode)} replace />;

  function openCreateWarehouse(parent?: WarehouseNode) {
    setWarehouseForm({
      ...emptyWarehouseForm(),
      parentId: parent?.id ?? null,
    });
    setWarehouseError('');
    setWarehouseOpen(true);
  }

  function openEditWarehouse(row: WarehouseNode) {
    setWarehouseForm({
      id: row.id,
      code: row.code,
      name: row.name,
      parentId: row.parentId,
    });
    setWarehouseError('');
    setWarehouseOpen(true);
  }

  async function saveWarehouse() {
    const code = warehouseForm.code.trim().toUpperCase();
    const name = warehouseForm.name.trim();
    if (!code || !name) {
      setWarehouseError('Code and name are required.');
      return;
    }
    setWarehouseBusy(true);
    setWarehouseError('');
    try {
      const body = {
        code,
        name,
        kind: 'warehouse',
        factoryId,
        parentId: warehouseForm.parentId,
      };
      if (warehouseForm.id) {
        await api(`/v1/locations/${warehouseForm.id}`, { method: 'PUT', body: JSON.stringify(body) });
      } else {
        await api('/v1/locations', { method: 'POST', body: JSON.stringify(body) });
      }
      setWarehouseOpen(false);
      setWarehouseForm(emptyWarehouseForm());
      await client.invalidateQueries({ queryKey: ['warehouses'] });
    } catch (err) {
      setWarehouseError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setWarehouseBusy(false);
    }
  }

  async function removeWarehouse(row: WarehouseNode) {
    if (!window.confirm(`Delete warehouse ${row.code}?`)) return;
    try {
      await api(`/v1/locations/${row.id}`, { method: 'DELETE' });
      setSelectedWarehouseIds((current) => current.filter((id) => id !== row.id));
      await client.invalidateQueries({ queryKey: ['warehouses'] });
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Delete failed');
    }
  }

  function openCreateGroup() {
    setGroupForm(emptyProductGroupForm());
    setGroupError('');
    setGroupOpen(true);
  }

  async function saveProductGroup() {
    const code = groupForm.code.trim().toUpperCase();
    const name = groupForm.name.trim();
    const maxBatchQty = groupForm.maxBatchQty.trim() || '100';
    const uom = groupForm.uom.trim().toUpperCase() || 'KG';
    if (!code || !name) {
      setGroupError('Code and name are required.');
      return;
    }
    setGroupBusy(true);
    setGroupError('');
    try {
      await api('/v1/product-groups', {
        method: 'POST',
        body: JSON.stringify({ code, name, productIds: [], maxBatchQty, uom }),
      });
      setGroupOpen(false);
      setGroupForm(emptyProductGroupForm());
      await client.invalidateQueries({ queryKey: ['product-groups'] });
    } catch (err) {
      setGroupError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setGroupBusy(false);
    }
  }

  return (
    <>
      <DocumentEditorLayout
        open
        title={factory.name}
        onClose={() => navigate('/masters')}
      >
        <div className="ibilz-master-workspace">
          <nav className="ibilz-master-workspace__nav" aria-label="Factory settings">
            <p className="ibilz-master-workspace__nav-label">Factory</p>
            <div className="ibilz-master-workspace__nav-list">
              {NAV.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`ibilz-master-workspace__nav-item${section === item.id ? ' is-active' : ''}`}
                  onClick={() => navigate(factoryPath(factoryCode, item.id))}
                >
                  <span className="ibilz-master-workspace__nav-title">{item.label}</span>
                </button>
              ))}
            </div>
          </nav>

          <div className="ibilz-master-workspace__main">
            {section === 'warehouses' ? (
              <div className="min-w-0">
                <ListPageHero
                  title="Warehouses"
                  search={warehouseSearch}
                  onSearchChange={setWarehouseSearch}
                  onSubmit={() => setWarehouseAppliedSearch(warehouseSearch)}
                  onReset={() => {
                    setWarehouseSearch('');
                    setWarehouseAppliedSearch('');
                  }}
                  actions={<Button onClick={() => openCreateWarehouse()}>New</Button>}
                >
                  <WarehouseHierarchyTable
                    items={filteredWarehouses}
                    selectedIds={selectedWarehouseIds}
                    onSelectedChange={setSelectedWarehouseIds}
                    mode="manage"
                    showFactory={false}
                    onEdit={openEditWarehouse}
                    onDelete={(row) => void removeWarehouse(row)}
                    onAddChild={(row) => openCreateWarehouse(row)}
                  />
                </ListPageHero>
              </div>
            ) : (
              <div className="min-w-0">
                <ListPageHero
                  title="Product groups"
                  search={groupSearch}
                  onSearchChange={setGroupSearch}
                  onSubmit={() => setGroupAppliedSearch(groupSearch)}
                  onReset={() => {
                    setGroupSearch('');
                    setGroupAppliedSearch('');
                  }}
                  actions={<Button onClick={openCreateGroup}>New</Button>}
                >
                  <DataTable
                    tableId="factory.product-groups"
                    columns={productGroupColumns}
                    data={productGroupTableData}
                    loading={productGroups.isLoading}
                    error={
                      productGroups.error instanceof Error
                        ? productGroups.error.message
                        : undefined
                    }
                    emptyTitle="No product groups yet"
                    emptyDetail="Create a product group to design its shopfloor studio."
                    getRowKey={(row) => row.id}
                    onRowClick={(row) => navigate(studioPath(factoryCode, row.code))}
                  />
                </ListPageHero>
              </div>
            )}
          </div>
        </div>
      </DocumentEditorLayout>

      <Modal
        open={warehouseOpen}
        title={warehouseForm.id ? 'Edit warehouse' : 'New warehouse'}
        scrollForm
        onOpenChange={(next) => {
          setWarehouseOpen(next);
          if (!next) {
            setWarehouseForm(emptyWarehouseForm());
            setWarehouseError('');
          }
        }}
      >
        <form
          className="ibilz-modal-form"
          onSubmit={(event) => {
            event.preventDefault();
            void saveWarehouse();
          }}
        >
          <div className="ibilz-modal-form__scroll">
            <div className="flex flex-col gap-4">
              <FormField label="Code" htmlFor="factory-wh-code" required>
                <TextInput
                  id="factory-wh-code"
                  value={warehouseForm.code}
                  onChange={(event) =>
                    setWarehouseForm((current) => ({
                      ...current,
                      code: event.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="FG-STORE"
                  autoFocus
                />
              </FormField>
              <FormField label="Name" htmlFor="factory-wh-name" required>
                <TextInput
                  id="factory-wh-name"
                  value={warehouseForm.name}
                  onChange={(event) =>
                    setWarehouseForm((current) => ({ ...current, name: event.target.value }))
                  }
                  placeholder="Finished goods"
                />
              </FormField>
              <FormField label="Parent warehouse" htmlFor="factory-wh-parent">
                <ChoiceSelect
                  id="factory-wh-parent"
                  value={warehouseForm.parentId ?? ''}
                  options={parentOptions}
                  onChange={(parentId) =>
                    setWarehouseForm((current) => ({ ...current, parentId: parentId || null }))
                  }
                  placeholder="No parent (root)"
                />
              </FormField>
              {warehouseError ? <p className="text-sm text-[var(--color-danger)]">{warehouseError}</p> : null}
            </div>
          </div>
          <div className="ibilz-modal-form__foot flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setWarehouseOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={warehouseBusy}>
              Save
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={groupOpen}
        title="New product group"
        scrollForm
        onOpenChange={(next) => {
          setGroupOpen(next);
          if (!next) {
            setGroupForm(emptyProductGroupForm());
            setGroupError('');
          }
        }}
      >
        <form
          className="ibilz-modal-form"
          onSubmit={(event) => {
            event.preventDefault();
            void saveProductGroup();
          }}
        >
          <div className="ibilz-modal-form__scroll">
            <div className="flex flex-col gap-4">
              <FormField label="Code" htmlFor="pg-code" required>
                <TextInput
                  id="pg-code"
                  value={groupForm.code}
                  onChange={(event) =>
                    setGroupForm((current) => ({
                      ...current,
                      code: event.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="PANELS"
                  autoFocus
                />
              </FormField>
              <FormField label="Name" htmlFor="pg-name" required>
                <TextInput
                  id="pg-name"
                  value={groupForm.name}
                  onChange={(event) =>
                    setGroupForm((current) => ({ ...current, name: event.target.value }))
                  }
                  placeholder="Panels"
                />
              </FormField>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Max batch qty" htmlFor="pg-max">
                  <TextInput
                    id="pg-max"
                    value={groupForm.maxBatchQty}
                    onChange={(event) =>
                      setGroupForm((current) => ({ ...current, maxBatchQty: event.target.value }))
                    }
                    placeholder="100"
                  />
                </FormField>
                <FormField label="UOM" htmlFor="pg-uom">
                  <TextInput
                    id="pg-uom"
                    value={groupForm.uom}
                    onChange={(event) =>
                      setGroupForm((current) => ({
                        ...current,
                        uom: event.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="KG"
                  />
                </FormField>
              </div>
              {groupError ? <p className="text-sm text-[var(--color-danger)]">{groupError}</p> : null}
            </div>
          </div>
          <div className="ibilz-modal-form__foot flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setGroupOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={groupBusy}>
              Save
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
