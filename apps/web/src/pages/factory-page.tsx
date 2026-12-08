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
import { CancelIcon, PlusIcon, SaveIcon, TrashIcon } from '../ui-icons.js';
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
  hasDesignBoard?: boolean;
  productCount: number;
  products: { id: string; code: string; name: string }[];
  status: 'published' | 'draft' | 'unpublished';
};

type Section = 'warehouses' | 'product-families';

const NAV: { id: Section; label: string }[] = [
  { id: 'warehouses', label: 'Warehouses' },
  { id: 'product-families', label: 'Product families' },
];

function sectionFromSlug(slug: string | undefined): Section | null {
  if (!slug) return 'warehouses';
  if (slug === 'warehouses' || slug === 'product-families') return slug;
  if (slug === 'product-groups') return 'product-families';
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
  const assignedFamilies = useQuery({
    queryKey: ['factory-product-groups', factoryId],
    enabled: Boolean(factoryId),
    queryFn: () =>
      api<List<ProductFamily>>(`/v1/factories/${encodeURIComponent(factoryId)}/product-groups`),
  });
  const registryFamilies = useQuery({
    queryKey: ['product-groups'],
    enabled: Boolean(factoryId),
    queryFn: () => api<List<ProductFamily>>('/v1/product-groups'),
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
  const [warehouseSearch, setWarehouseSearch] = useState('');
  const [warehouseAppliedSearch, setWarehouseAppliedSearch] = useState('');

  const [assignOpen, setAssignOpen] = useState(false);
  const [assignFamilyId, setAssignFamilyId] = useState('');
  const [assignError, setAssignError] = useState('');
  const [assignBusy, setAssignBusy] = useState(false);
  const [familySearch, setFamilySearch] = useState('');
  const [familyAppliedSearch, setFamilyAppliedSearch] = useState('');

  const filteredWarehouses = useMemo(() => {
    const needle = warehouseAppliedSearch.trim().toLowerCase();
    if (!needle) return factoryWarehouses;
    return factoryWarehouses.filter((row) =>
      `${row.code} ${row.name}`.toLowerCase().includes(needle),
    );
  }, [factoryWarehouses, warehouseAppliedSearch]);

  const familyRows = useMemo(() => {
    const items = assignedFamilies.data?.items ?? [];
    const needle = familyAppliedSearch.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((row) =>
      [row.code, row.name, row.status, row.uom, ...row.products.map((p) => `${p.code} ${p.name}`)]
        .join(' ')
        .toLowerCase()
        .includes(needle),
    );
  }, [assignedFamilies.data?.items, familyAppliedSearch]);

  const assignableOptions = useMemo(() => {
    const assigned = new Set((assignedFamilies.data?.items ?? []).map((row) => row.id));
    return (registryFamilies.data?.items ?? [])
      .filter((row) => !assigned.has(row.id))
      .map((row) => ({ value: row.id, label: `${row.code} — ${row.name}` }));
  }, [assignedFamilies.data?.items, registryFamilies.data?.items]);

  async function unassignFamily(row: ProductFamily) {
    if (!window.confirm(`Remove ${row.code} from this factory? Its factory artboard will be deleted.`)) {
      return;
    }
    try {
      await api(
        `/v1/factories/${encodeURIComponent(factoryId)}/product-groups/${encodeURIComponent(row.id)}`,
        { method: 'DELETE' },
      );
      await client.invalidateQueries({ queryKey: ['factory-product-groups', factoryId] });
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Remove failed');
    }
  }

  const familyTableData = useMemo(
    () => ({
      items: familyRows,
      page: {
        limit: familyRows.length || 1,
        offset: 0,
        total: familyRows.length,
        hasMore: false,
        nextCursor: null as null,
      },
      sort: 'code.asc',
      filters: {} as Record<string, string>,
    }),
    [familyRows],
  );

  const familyColumns: Column<ProductFamily>[] = useMemo(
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
        id: 'board',
        header: 'Artboard',
        cell: (row) => (row.hasDesignBoard ? 'Configured' : 'Empty'),
      },
      {
        id: 'actions',
        header: '',
        sticky: 'right',
        pickerLocked: true,
        cell: (row) => (
          <div className="flex items-center justify-end gap-1">
            <button
              type="button"
              data-row-action
              className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-muted)] transition-colors hover:bg-[rgb(118_184_82_/_0.12)] hover:text-[var(--color-brand-strong)]"
              aria-label={`Open studio for ${row.name}`}
              title="Open studio"
              onClick={() => navigate(studioPath(factoryCode, row.code))}
            >
              <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
                <path d="M3 8h10M9 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              data-row-action
              className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-muted)] transition-colors hover:bg-[rgb(220_38_38_/_0.1)] hover:text-[var(--color-danger)]"
              aria-label={`Remove ${row.name} from factory`}
              title="Remove from factory"
              onClick={() => void unassignFamily(row)}
            >
              <TrashIcon />
            </button>
          </div>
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
    return <Navigate to={factoryPath(factory.code, section ?? 'warehouses')} replace />;
  }
  if (section === null) return <Navigate to={factoryPath(factoryCode)} replace />;
  if (!sectionSlug || sectionSlug === 'product-groups') {
    return <Navigate to={factoryPath(factoryCode, section)} replace />;
  }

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

  function openAssign() {
    setAssignFamilyId(assignableOptions[0]?.value ?? '');
    setAssignError('');
    setAssignOpen(true);
  }

  async function saveAssign() {
    if (!assignFamilyId) {
      setAssignError('Select a product family from the registry.');
      return;
    }
    setAssignBusy(true);
    setAssignError('');
    try {
      await api(`/v1/factories/${encodeURIComponent(factoryId)}/product-groups`, {
        method: 'POST',
        body: JSON.stringify({ productGroupId: assignFamilyId }),
      });
      setAssignOpen(false);
      setAssignFamilyId('');
      await client.invalidateQueries({ queryKey: ['factory-product-groups', factoryId] });
    } catch (err) {
      setAssignError(err instanceof Error ? err.message : 'Assign failed');
    } finally {
      setAssignBusy(false);
    }
  }

  return (
    <>
      <DocumentEditorLayout open title={factory.name} onClose={() => navigate('/masters')}>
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
                  actions={
                    <Button onClick={() => openCreateWarehouse()}>
                      <PlusIcon />
                      New
                    </Button>
                  }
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
                  title="Product families"
                  search={familySearch}
                  onSearchChange={setFamilySearch}
                  onSubmit={() => setFamilyAppliedSearch(familySearch)}
                  onReset={() => {
                    setFamilySearch('');
                    setFamilyAppliedSearch('');
                  }}
                  actions={
                    <Button onClick={openAssign} disabled={assignableOptions.length === 0}>
                      <PlusIcon />
                      Add family
                    </Button>
                  }
                >
                  <DataTable
                    tableId="factory.product-families"
                    columns={familyColumns}
                    data={familyTableData}
                    loading={assignedFamilies.isLoading}
                    error={
                      assignedFamilies.error instanceof Error
                        ? assignedFamilies.error.message
                        : undefined
                    }
                    emptyTitle="No product families in this factory"
                    emptyDetail="Add a product family from the registry, then open its studio to plan workstation flows for this factory."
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
                  placeholder="WH-01"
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
                  placeholder="Raw materials"
                />
              </FormField>
              <FormField label="Parent warehouse" htmlFor="factory-wh-parent">
                <ChoiceSelect
                  id="factory-wh-parent"
                  value={warehouseForm.parentId ?? ''}
                  options={parentOptions}
                  onChange={(value) =>
                    setWarehouseForm((current) => ({
                      ...current,
                      parentId: value ? value : null,
                    }))
                  }
                />
              </FormField>
              {warehouseError ? (
                <p className="text-sm text-[var(--color-danger)]">{warehouseError}</p>
              ) : null}
            </div>
          </div>
          <div className="ibilz-modal-form__foot flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setWarehouseOpen(false)}>
              <CancelIcon />
              Cancel
            </Button>
            <Button type="submit" loading={warehouseBusy}>
              <SaveIcon />
              Save
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={assignOpen}
        title="Add product family"
        scrollForm
        onOpenChange={(next) => {
          setAssignOpen(next);
          if (!next) {
            setAssignFamilyId('');
            setAssignError('');
          }
        }}
      >
        <form
          className="ibilz-modal-form"
          onSubmit={(event) => {
            event.preventDefault();
            void saveAssign();
          }}
        >
          <div className="ibilz-modal-form__scroll">
            <div className="flex flex-col gap-4">
              <FormField label="Product family" htmlFor="factory-pf-assign" required>
                <ChoiceSelect
                  id="factory-pf-assign"
                  value={assignFamilyId}
                  options={assignableOptions}
                  onChange={setAssignFamilyId}
                />
              </FormField>
              {assignableOptions.length === 0 ? (
                <p className="text-sm text-[var(--color-muted)]">
                  Create product families in Configuration → Product families first.
                </p>
              ) : null}
              {assignError ? <p className="text-sm text-[var(--color-danger)]">{assignError}</p> : null}
            </div>
          </div>
          <div className="ibilz-modal-form__foot flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAssignOpen(false)}>
              <CancelIcon />
              Cancel
            </Button>
            <Button type="submit" loading={assignBusy} disabled={assignableOptions.length === 0}>
              <SaveIcon />
              Add
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
