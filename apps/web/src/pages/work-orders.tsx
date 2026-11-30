import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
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
import { CancelIcon, SaveIcon } from '../ui-icons.js';
import { ListPageHero } from './list-page-hero.js';

type Order = {
  id: string;
  number: string;
  source: string;
  productCode: string;
  qty: string;
  uom: string;
  status: string;
};
type List = {
  items: Order[];
  page: { limit: number; offset: number; total?: number; hasMore: boolean; nextCursor: null };
  sort: string;
  filters: Record<string, string>;
};

export function WorkOrdersPage() {
  const client = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [editor, setEditor] = useState<Order | 'new' | null>(null);
  const query = useQuery({
    queryKey: ['work-orders', search, status],
    queryFn: () =>
      api<List>(`/v1/work-orders?search=${encodeURIComponent(search)}&status=${status}`),
  });
  const columns: Column<Order>[] = [
    { id: 'number', header: 'Number', cell: (row) => row.number },
    { id: 'product', header: 'Product', cell: (row) => row.productCode },
    { id: 'qty', header: 'Qty', align: 'right', cell: (row) => `${row.qty} ${row.uom}` },
    { id: 'source', header: 'Source', cell: (row) => row.source },
    { id: 'status', header: 'Status', cell: (row) => <StatusBadge status={row.status} /> },
  ];

  function closeEditor() {
    setEditor(null);
    void client.invalidateQueries({ queryKey: ['work-orders'] });
  }

  return (
    <div className="ibilz-page">
      <ListPageHero
        title="Work orders"
        search={search}
        onSearchChange={setSearch}
        onSubmit={() => void query.refetch()}
        onReset={() => setSearch('')}
        actions={<Button onClick={() => setEditor('new')}>New</Button>}
        tabs={
          <div className="ibilz-status-tabs mb-3">
            {['', 'draft', 'released', 'in_production', 'closed'].map((value) => (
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
          tableId="plan.work-orders"
          columns={columns}
          data={query.data}
          loading={query.isLoading}
          onRowClick={(row) => setEditor(row)}
          getRowKey={(row) => row.id}
        />
      </ListPageHero>

      <OrderFormModal
        open={editor !== null}
        order={editor === 'new' || editor === null ? null : editor}
        onClose={closeEditor}
      />
    </div>
  );
}

function OrderFormModal({
  open,
  order,
  onClose,
}: {
  open: boolean;
  order: Order | null;
  onClose: () => void;
}) {
  const [productCode, setProductCode] = useState('');
  const [factoryCode, setFactoryCode] = useState('F1');
  const [qty, setQty] = useState('1');
  const [uom, setUom] = useState('KG');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const isNew = !order;
  const canRelease = order?.status === 'draft';

  useEffect(() => {
    if (!open) return;
    setProductCode(order?.productCode ?? '');
    setFactoryCode('F1');
    setQty(order?.qty ?? '1');
    setUom(order?.uom ?? 'KG');
    setError('');
    setBusy(false);
  }, [open, order]);

  async function saveNew() {
    const product = productCode.trim();
    const factory = factoryCode.trim();
    const quantity = qty.trim();
    const unit = uom.trim().toUpperCase();
    if (!product || !factory || !quantity || !unit) {
      setError('Product, factory, quantity, and UOM are required.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api('/v1/work-orders', {
        method: 'POST',
        body: JSON.stringify({
          source: 'manual',
          productCode: product,
          factoryCode: factory,
          qty: quantity,
          uom: unit,
        }),
      });
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  }

  async function releaseOrder() {
    if (!order) return;
    setBusy(true);
    setError('');
    try {
      await api(`/v1/work-orders/${order.id}/release`, { method: 'POST' });
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not release');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      title={order ? order.number : 'New work order'}
      scrollForm
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <form
        className="ibilz-modal-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (isNew) void saveNew();
          else if (canRelease) void releaseOrder();
        }}
      >
        <div className="ibilz-modal-form__scroll">
          <div className="flex flex-col gap-4">
            {order ? (
              <div className="flex items-center gap-2">
                <span className="text-sm text-[var(--color-muted)]">Status</span>
                <StatusBadge status={order.status} />
              </div>
            ) : null}
            <FormField label="Product code" htmlFor="wo-product" required>
              <TextInput
                id="wo-product"
                value={productCode}
                readOnly={!isNew}
                onChange={(event) => {
                  setError('');
                  setProductCode(event.target.value);
                }}
                placeholder="PANEL-01"
                autoFocus={isNew}
              />
            </FormField>
            <FormField label="Factory code" htmlFor="wo-factory" required>
              <TextInput
                id="wo-factory"
                value={factoryCode}
                readOnly={!isNew}
                onChange={(event) => {
                  setError('');
                  setFactoryCode(event.target.value.toUpperCase());
                }}
                placeholder="F1"
              />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Quantity" htmlFor="wo-qty" required>
                <TextInput
                  id="wo-qty"
                  value={qty}
                  readOnly={!isNew}
                  onChange={(event) => {
                    setError('');
                    setQty(event.target.value);
                  }}
                  placeholder="1"
                />
              </FormField>
              <FormField label="UOM" htmlFor="wo-uom" required>
                <TextInput
                  id="wo-uom"
                  value={uom}
                  readOnly={!isNew}
                  onChange={(event) => {
                    setError('');
                    setUom(event.target.value.toUpperCase());
                  }}
                  placeholder="KG"
                />
              </FormField>
            </div>
            {order && !canRelease ? (
              <p className="text-sm text-[var(--color-muted)]">
                This work order is {order.status.replaceAll('_', ' ')} and cannot be edited here.
              </p>
            ) : null}
            {error ? <p className="text-sm text-[var(--color-danger)]">{error}</p> : null}
          </div>
        </div>
        <div className="ibilz-modal-form__foot flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            <CancelIcon />
            Cancel
          </Button>
          {isNew ? (
            <Button type="submit" loading={busy}>
              <SaveIcon />
              Save
            </Button>
          ) : canRelease ? (
            <Button type="submit" loading={busy}>
              <SaveIcon />
              Release batches
            </Button>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}
