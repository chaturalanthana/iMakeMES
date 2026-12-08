import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  DataTable,
  DateTimeText,
  StatusBadge,
  type Column,
} from '@imake/ui';
import { api } from '../api.js';
import { ListPageHero } from './list-page-hero.js';

type LedgerEvent = {
  eventId: string;
  receivedAt: string;
  eventType: string;
  status: string;
  reversesEventId: string | null;
  replacesEventId: string | null;
  relatedEventIds: string[] | null;
  occurredAt: string;
  deviceId: string | null;
  localSequence: number | null;
  leaseEpoch: number | null;
  policyId: string | null;
  factoryId: string | null;
  shopfloorId: string | null;
  workstationId: string | null;
  machineId: string | null;
  workOrderId: string | null;
  jobId: string | null;
  assignmentId: string | null;
  productId: string | null;
  productGroupId: string | null;
  batchId: string | null;
  pieceId: string | null;
  sourceBatchIds: string[] | null;
  sourcePieceIds: string[] | null;
  materialId: string | null;
  supplierLot: string | null;
  erpLot: string | null;
  quantity: string | null;
  uom: string | null;
  baseQuantity: string | null;
  baseUom: string | null;
  fromLocationId: string | null;
  toLocationId: string | null;
  transferId: string | null;
  acceptedQty: string | null;
  rejectedQty: string | null;
  discrepancyReason: string | null;
  qcGrade: string | null;
  qcResult: string | null;
  holdId: string | null;
  scrapQty: string | null;
  scrapReason: string | null;
  reworkLoop: number | null;
  operatorId: string | null;
  approverId: string | null;
  overrideFlag: boolean;
  overrideReason: string | null;
  configVersionId: string | null;
  ruleVersionHash: string | null;
  integrationSource: string | null;
  externalRef: string | null;
  edgeId: string | null;
  flowNodeId: string | null;
  receiptMode: string | null;
  trackingMode: string | null;
  remainingQty: string | null;
  resolutionOf: string | null;
  resolutionDecision: string | null;
  reason: string | null;
  batchCode: string | null;
  machineCode: string | null;
  productCode: string | null;
  materialCode: string | null;
  operatorCode: string | null;
  factoryCode: string | null;
  reservationId: string | null;
  syncBatchId: string | null;
  inputQty: string | null;
  outputQty: string | null;
  sampleSize: string | null;
  measuredValue: string | null;
  toleranceMin: string | null;
  toleranceMax: string | null;
  downtimeCode: string | null;
  signatureRef: string | null;
  photoRef: string | null;
  extra: Record<string, unknown> | null;
};

type List = {
  items: LedgerEvent[];
  page: { limit: number; offset: number; total?: number; hasMore: boolean; nextCursor: null };
  sort: string;
  filters: Record<string, string>;
};

const EMPTY = '—';

function text(value: string | number | null | undefined) {
  if (value == null || value === '') return EMPTY;
  return String(value);
}

function ids(value: string[] | null | undefined) {
  if (!value || value.length === 0) return EMPTY;
  return value.join(', ');
}

function qty(value: string | null | undefined, uom?: string | null) {
  if (value == null || value === '') return EMPTY;
  return uom ? `${value} ${uom}` : value;
}

function extraJson(value: Record<string, unknown> | null | undefined) {
  if (!value || Object.keys(value).length === 0) return EMPTY;
  return JSON.stringify(value);
}

function col(
  id: keyof LedgerEvent | string,
  header: string,
  cell: (row: LedgerEvent) => ReactNode,
  options?: Partial<Column<LedgerEvent>>,
): Column<LedgerEvent> {
  return { id, header, cell, ...options };
}

const columns: Column<LedgerEvent>[] = [
  col('occurredAt', 'Occurred', (row) => <DateTimeText value={row.occurredAt} />, {
    pickerLocked: true,
    className: 'whitespace-nowrap',
  }),
  col('eventType', 'Event', (row) => (
    <span className="font-semibold text-[var(--color-ink)]">{row.eventType}</span>
  ), { pickerLocked: true }),
  col('status', 'Status', (row) => <StatusBadge status={row.status} />, { pickerLocked: true }),
  col('quantity', 'Qty', (row) => qty(row.quantity, row.uom), {
    align: 'right',
    className: 'tabular-nums whitespace-nowrap',
  }),
  col('uom', 'UOM', (row) => text(row.uom), { defaultHidden: true }),
  col('factoryCode', 'Factory', (row) => text(row.factoryCode)),
  col('machineCode', 'Machine', (row) => text(row.machineCode ?? row.machineId)),
  col('productCode', 'Product', (row) => text(row.productCode)),
  col('batchCode', 'Batch', (row) => text(row.batchCode)),
  col('materialCode', 'Material', (row) => text(row.materialCode), { defaultHidden: true }),
  col('operatorCode', 'Operator', (row) => text(row.operatorCode), { defaultHidden: true }),
  col('qcGrade', 'QC grade', (row) => text(row.qcGrade)),
  col('qcResult', 'QC result', (row) => text(row.qcResult)),
  col('acceptedQty', 'Accepted', (row) => text(row.acceptedQty), {
    align: 'right',
    className: 'tabular-nums',
    defaultHidden: true,
  }),
  col('rejectedQty', 'Rejected', (row) => text(row.rejectedQty), {
    align: 'right',
    className: 'tabular-nums',
    defaultHidden: true,
  }),
  col('scrapQty', 'Scrap', (row) => text(row.scrapQty), {
    align: 'right',
    className: 'tabular-nums',
    defaultHidden: true,
  }),
  col('scrapReason', 'Scrap reason', (row) => text(row.scrapReason), { defaultHidden: true }),
  col('inputQty', 'Input qty', (row) => text(row.inputQty), {
    align: 'right',
    className: 'tabular-nums',
    defaultHidden: true,
  }),
  col('outputQty', 'Output qty', (row) => text(row.outputQty), {
    align: 'right',
    className: 'tabular-nums',
    defaultHidden: true,
  }),
  col('remainingQty', 'Remaining', (row) => text(row.remainingQty), {
    align: 'right',
    className: 'tabular-nums',
    defaultHidden: true,
  }),
  col('baseQuantity', 'Base qty', (row) => qty(row.baseQuantity, row.baseUom), {
    align: 'right',
    className: 'tabular-nums',
    defaultHidden: true,
  }),
  col('sampleSize', 'Sample', (row) => text(row.sampleSize), {
    align: 'right',
    className: 'tabular-nums',
    defaultHidden: true,
  }),
  col('measuredValue', 'Measured', (row) => text(row.measuredValue), {
    align: 'right',
    className: 'tabular-nums',
    defaultHidden: true,
  }),
  col('toleranceMin', 'Tol. min', (row) => text(row.toleranceMin), {
    align: 'right',
    className: 'tabular-nums',
    defaultHidden: true,
  }),
  col('toleranceMax', 'Tol. max', (row) => text(row.toleranceMax), {
    align: 'right',
    className: 'tabular-nums',
    defaultHidden: true,
  }),
  col('supplierLot', 'Supplier lot', (row) => text(row.supplierLot), { defaultHidden: true }),
  col('erpLot', 'ERP lot', (row) => text(row.erpLot), { defaultHidden: true }),
  col('downtimeCode', 'Downtime', (row) => text(row.downtimeCode), { defaultHidden: true }),
  col('reason', 'Reason', (row) => text(row.reason), { className: 'max-w-[16rem] truncate' }),
  col('discrepancyReason', 'Discrepancy', (row) => text(row.discrepancyReason), {
    defaultHidden: true,
  }),
  col('overrideFlag', 'Override', (row) => (row.overrideFlag ? 'Yes' : EMPTY), {
    defaultHidden: true,
  }),
  col('overrideReason', 'Override reason', (row) => text(row.overrideReason), {
    defaultHidden: true,
  }),
  col('resolutionDecision', 'Resolution', (row) => text(row.resolutionDecision), {
    defaultHidden: true,
  }),
  col('receiptMode', 'Receipt mode', (row) => text(row.receiptMode), { defaultHidden: true }),
  col('trackingMode', 'Tracking', (row) => text(row.trackingMode), { defaultHidden: true }),
  col('integrationSource', 'Source', (row) => text(row.integrationSource), { defaultHidden: true }),
  col('externalRef', 'External ref', (row) => text(row.externalRef), { defaultHidden: true }),
  col('edgeId', 'Edge', (row) => text(row.edgeId), { defaultHidden: true }),
  col('flowNodeId', 'Flow node', (row) => text(row.flowNodeId), { defaultHidden: true }),
  col('reworkLoop', 'Rework loop', (row) => text(row.reworkLoop), { defaultHidden: true }),
  col('localSequence', 'Local seq', (row) => text(row.localSequence), {
    align: 'right',
    className: 'tabular-nums',
    defaultHidden: true,
  }),
  col('leaseEpoch', 'Lease epoch', (row) => text(row.leaseEpoch), {
    align: 'right',
    className: 'tabular-nums',
    defaultHidden: true,
  }),
  col('receivedAt', 'Received', (row) => <DateTimeText value={row.receivedAt} />, {
    className: 'whitespace-nowrap',
  }),
  col('eventId', 'Event ID', (row) => text(row.eventId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('deviceId', 'Device ID', (row) => text(row.deviceId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('factoryId', 'Factory ID', (row) => text(row.factoryId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('shopfloorId', 'Shopfloor ID', (row) => text(row.shopfloorId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('workstationId', 'Workstation ID', (row) => text(row.workstationId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('machineId', 'Machine ID', (row) => text(row.machineId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('workOrderId', 'Work order ID', (row) => text(row.workOrderId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('jobId', 'Job ID', (row) => text(row.jobId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('assignmentId', 'Assignment ID', (row) => text(row.assignmentId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('productId', 'Product ID', (row) => text(row.productId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('productGroupId', 'Product family ID', (row) => text(row.productGroupId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('batchId', 'Batch ID', (row) => text(row.batchId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('pieceId', 'Piece ID', (row) => text(row.pieceId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('materialId', 'Material ID', (row) => text(row.materialId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('fromLocationId', 'From location', (row) => text(row.fromLocationId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('toLocationId', 'To location', (row) => text(row.toLocationId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('transferId', 'Transfer ID', (row) => text(row.transferId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('holdId', 'Hold ID', (row) => text(row.holdId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('operatorId', 'Operator ID', (row) => text(row.operatorId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('approverId', 'Approver ID', (row) => text(row.approverId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('policyId', 'Policy ID', (row) => text(row.policyId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('configVersionId', 'Config version', (row) => text(row.configVersionId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('ruleVersionHash', 'Rule hash', (row) => text(row.ruleVersionHash), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('reservationId', 'Reservation ID', (row) => text(row.reservationId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('syncBatchId', 'Sync batch ID', (row) => text(row.syncBatchId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('reversesEventId', 'Reverses', (row) => text(row.reversesEventId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('replacesEventId', 'Replaces', (row) => text(row.replacesEventId), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('resolutionOf', 'Resolution of', (row) => text(row.resolutionOf), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('relatedEventIds', 'Related events', (row) => ids(row.relatedEventIds), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('sourceBatchIds', 'Source batches', (row) => ids(row.sourceBatchIds), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('sourcePieceIds', 'Source pieces', (row) => ids(row.sourcePieceIds), {
    className: 'font-mono text-xs',
    defaultHidden: true,
  }),
  col('signatureRef', 'Signature', (row) => text(row.signatureRef), { defaultHidden: true }),
  col('photoRef', 'Photo', (row) => text(row.photoRef), { defaultHidden: true }),
  col('extra', 'Extra', (row) => extraJson(row.extra), {
    className: 'max-w-[16rem] truncate font-mono text-xs',
    defaultHidden: true,
  }),
];

const DEFAULT_LIMIT = 50;

export function LedgerPage() {
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [status, setStatus] = useState('');
  const [offset, setOffset] = useState(0);
  const [limit, setLimit] = useState(DEFAULT_LIMIT);

  const query = useQuery({
    queryKey: ['ledger', offset, limit],
    queryFn: () => api<List>(`/v1/ledger?limit=${limit}&offset=${offset}`),
  });

  const filtered = useMemo(() => {
    const items = query.data?.items ?? [];
    const byStatus = status
      ? items.filter((row) => row.status.toLowerCase() === status)
      : items;
    const needle = appliedSearch.trim().toLowerCase();
    const next = needle
      ? byStatus.filter((row) =>
          [
            row.eventType,
            row.status,
            row.factoryCode,
            row.machineCode,
            row.productCode,
            row.batchCode,
            row.materialCode,
            row.operatorCode,
            row.qcGrade,
            row.qcResult,
            row.reason,
            row.eventId,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
            .includes(needle),
        )
      : byStatus;
    if (!query.data) return query.data;
    return { ...query.data, items: next };
  }, [appliedSearch, query.data, status]);

  const statusTabs = useMemo(() => {
    const values = new Set((query.data?.items ?? []).map((row) => row.status.toLowerCase()));
    return ['', ...Array.from(values).sort()];
  }, [query.data?.items]);

  return (
    <div className="ibilz-page">
      <ListPageHero
        title="Production ledger"
        search={search}
        onSearchChange={setSearch}
        onSubmit={() => {
          setAppliedSearch(search);
          setOffset(0);
          void query.refetch();
        }}
        onReset={() => {
          setSearch('');
          setAppliedSearch('');
          setOffset(0);
        }}
        tabs={
          <div className="ibilz-status-tabs mb-3">
            {statusTabs.map((value) => (
              <button
                key={value || 'all'}
                className={`ibilz-status-tab${status === value ? ' is-active' : ''}`}
                type="button"
                onClick={() => {
                  setStatus(value);
                  setOffset(0);
                }}
              >
                {value || 'All'}
              </button>
            ))}
          </div>
        }
      >
        <DataTable
          tableId="ledger.production-events"
          columns={columns}
          data={filtered}
          loading={query.isLoading}
          error={query.error instanceof Error ? query.error.message : undefined}
          getRowKey={(row) => `${row.eventId}:${row.receivedAt}`}
          emptyTitle="No ledger events yet"
          emptyDetail="Accepted production events will show up here."
          onPageChange={setOffset}
          onLimitChange={(next) => {
            setLimit(next);
            setOffset(0);
          }}
          canPrev={offset > 0}
        />
      </ListPageHero>
    </div>
  );
}
