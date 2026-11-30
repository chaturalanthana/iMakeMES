import { evaluateRule, hashRules, type RuleExpr } from '@imake/rules';
import { executionEventSchema, type ExecutionEventInput, type StudioDocument } from '@imake/shared';
import { Decimal } from 'decimal.js';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { many, one, withTx } from '../db/tx.js';
import { AppError } from '../http.js';
import { covers, type Actor } from './auth.js';

export type EventResult = {
  eventId: string;
  status: 'accepted' | 'duplicate' | 'quarantined' | 'deferred' | 'rejected';
  reason?: string;
};

const PERMISSION: Record<string, string> = {
  JOB_START: 'execution.start',
  JOB_PAUSE: 'execution.start',
  CONSUME: 'execution.consume',
  PRODUCE: 'execution.produce',
  SCRAP: 'execution.scrap',
  TRANSFER_DISPATCH: 'execution.transfer',
  TRANSFER_RECEIVED: 'execution.accept',
  TRANSFER_REJECTED: 'execution.accept',
  SPLIT: 'execution.produce',
  MERGE: 'execution.produce',
  BATCH_TO_PIECE: 'execution.produce',
  SERIALIZE: 'execution.produce',
  QC_RESULT: 'qc.result',
  QC_HOLD: 'qc.hold',
  QC_RELEASE: 'qc.release',
  QC_RETEST: 'qc.result',
  REWORK: 'qc.result',
  MACHINE_DOWN: 'maintenance.downtime',
  MACHINE_UP: 'maintenance.downtime',
  CHANGEOVER_START: 'execution.start',
  CHANGEOVER_END: 'execution.start',
  JOB_COMPLETE: 'execution.complete',
};

class Quarantine extends Error {
  constructor(message: string) {
    super(message);
  }
}

function block(channel: 'online' | 'sync', status: number, code: string, message: string): never {
  if (channel === 'sync') throw new Quarantine(`${code}: ${message}`);
  throw new AppError(status, code, message);
}

type JobRow = {
  id: string;
  work_order_id: string;
  batch_id: string;
  flow_node_id: string;
  workstation_id: string | null;
  config_version_id: string;
  status: string;
  qty_target: string;
  factory_id: string;
  product_id: string;
  product_group_id: string | null;
  tracking_mode: string;
  batch_code: string;
  product_code: string;
  factory_code: string;
  workstation_code: string | null;
  shopfloor_id: string | null;
};

export async function postEventOnline(actor: Actor, input: unknown) {
  const event = executionEventSchema.parse(input);
  return withTx((client) => postEvent(client, event, actor, 'online'));
}

export async function postEvent(client: PoolClient, event: ExecutionEventInput, actor: Actor, channel: 'online' | 'sync'): Promise<EventResult> {
  const claimed = await one(
    client,
    `INSERT INTO ledger.event_receipts (event_id, status) VALUES ($1, 'pending') ON CONFLICT DO NOTHING RETURNING event_id`,
    [event.eventId],
  );
  if (!claimed) {
    const prior = await one<{ status: string }>(client, 'SELECT status FROM ledger.event_receipts WHERE event_id = $1', [event.eventId]);
    return { eventId: event.eventId, status: 'duplicate', reason: prior?.status };
  }
  await client.query('SELECT ledger.ensure_partition(now())');
  await client.query('SAVEPOINT effect');
  try {
    await applyEvent(client, event, actor, channel);
    await client.query(`UPDATE ledger.event_receipts SET status = 'accepted' WHERE event_id = $1`, [event.eventId]);
    await client.query('RELEASE SAVEPOINT effect');
    return { eventId: event.eventId, status: 'accepted' };
  } catch (error) {
    if (error instanceof Quarantine) {
      await client.query('ROLLBACK TO SAVEPOINT effect');
      await client.query('SELECT ledger.ensure_partition(now())');
      await writeLedger(client, event, actor, null, 'quarantined', error.message);
      await client.query(`UPDATE ledger.event_receipts SET status = 'quarantined' WHERE event_id = $1`, [event.eventId]);
      await client.query(
        `INSERT INTO sync.conflicts (id, event_id, reason, status, detail) VALUES ($1, $2, $3, 'open', $4)`,
        [randomUUID(), event.eventId, error.message, { event }],
      );
      await client.query('RELEASE SAVEPOINT effect');
      return { eventId: event.eventId, status: 'quarantined', reason: error.message };
    }
    throw error;
  }
}

async function applyEvent(client: PoolClient, event: ExecutionEventInput, actor: Actor, channel: 'online' | 'sync') {
  const permission = PERMISSION[event.eventType];
  if (!permission) throw new AppError(422, 'VALIDATION_FAILED', 'Unsupported event');
  if (!actor.permissions.includes(permission)) block(channel, 403, 'FORBIDDEN', `Missing permission ${permission}`);
  const job = event.jobId ? await loadJob(client, event.jobId) : null;
  if (event.jobId && !job) throw new AppError(404, 'NOT_FOUND', 'Job was not found');
  if (job && event.configVersionId && event.configVersionId !== job.config_version_id) {
    throw new AppError(409, 'IMMUTABLE_RECORD', 'Event is not pinned to the job configuration version');
  }
  const machine = event.machineId ? await loadMachine(client, event.machineId) : null;
  const scope = {
    factoryId: job?.factory_id ?? machine?.factory_id,
    shopfloorId: job?.shopfloor_id ?? machine?.shopfloor_id,
    workstationId: job?.workstation_id ?? machine?.workstation_id,
    machineId: event.machineId,
  };
  if ((scope.factoryId || scope.machineId) && !covers(actor, scope)) block(channel, 403, 'FORBIDDEN', 'Outside your scope');
  if (event.deviceId) await assertLeaseAndPolicy(client, event, channel);
  const document = job ? await loadDocument(client, job.config_version_id) : null;
  if (document && job && event.eventType !== 'RESOLUTION') enforceRules(document, job.workstation_code, event, channel);
  const qty = new Decimal(event.quantity ?? '0');

  switch (event.eventType) {
    case 'JOB_START':
      await startJob(client, event, job);
      break;
    case 'JOB_PAUSE':
      if (!job) throw new AppError(422, 'VALIDATION_FAILED', 'Job is required');
      await client.query(`UPDATE core.jobs SET status = 'paused' WHERE id = $1`, [job.id]);
      await client.query(`UPDATE ops.job_progress SET status = 'paused' WHERE job_id = $1`, [job.id]);
      break;
    case 'CONSUME':
      await moveMaterial(client, event, job, qty, channel, 'consume');
      await client.query(`UPDATE ops.job_progress SET consumed = consumed + $2 WHERE job_id = $1`, [job?.id, qty.toString()]);
      break;
    case 'PRODUCE':
      await moveMaterial(client, event, job, qty, channel, 'produce');
      await client.query(`UPDATE ops.job_progress SET produced = produced + $2 WHERE job_id = $1`, [job?.id, qty.toString()]);
      await addSummary(client, job?.factory_id, event.occurredAt, { produced: qty.toString() });
      break;
    case 'SCRAP':
      await assertScrapLimit(client, actor, event, qty);
      await moveMaterial(client, event, job, qty, channel, 'scrap');
      await client.query(`UPDATE ops.job_progress SET scrapped = scrapped + $2 WHERE job_id = $1`, [job?.id, qty.toString()]);
      await addSummary(client, job?.factory_id, event.occurredAt, { scrapped: qty.toString() });
      break;
    case 'TRANSFER_DISPATCH':
      await dispatchTransfer(client, event, job, document, qty, actor);
      break;
    case 'TRANSFER_RECEIVED':
    case 'TRANSFER_REJECTED':
      await receiveTransfer(client, event, actor);
      break;
    case 'SPLIT':
      await splitBatch(client, event, job, qty);
      break;
    case 'MERGE':
      await mergeBatches(client, event, job);
      break;
    case 'BATCH_TO_PIECE':
    case 'SERIALIZE':
      await serialize(client, event, job, qty, event.eventType === 'BATCH_TO_PIECE');
      break;
    case 'QC_HOLD':
      await hold(client, event, job, qty, true);
      break;
    case 'QC_RELEASE':
      await releaseHold(client, event, actor, qty);
      break;
    case 'QC_RESULT':
    case 'QC_RETEST':
      break;
    case 'REWORK':
      await rework(client, event, job, document, qty);
      break;
    case 'MACHINE_DOWN':
    case 'MACHINE_UP':
    case 'CHANGEOVER_START':
    case 'CHANGEOVER_END':
      await machineMode(client, event);
      break;
    case 'JOB_COMPLETE':
      await completeJob(client, event, job);
      break;
    default:
      throw new AppError(422, 'VALIDATION_FAILED', 'Unsupported event');
  }
  await writeLedger(client, event, actor, job, 'accepted', null);
  if (['PRODUCE', 'CONSUME', 'SCRAP', 'QC_RESULT', 'QC_HOLD', 'QC_RELEASE'].includes(event.eventType)) {
    await client.query(`INSERT INTO integration.outbox (id, type, payload, status) VALUES ($1, $2, $3, 'pending')`, [
      randomUUID(),
      `production.${event.eventType.toLowerCase()}`,
      { eventId: event.eventId, jobId: event.jobId, quantity: event.quantity, type: event.eventType },
    ]);
  }
}

async function startJob(client: PoolClient, event: ExecutionEventInput, job: JobRow | null) {
  if (!job || !event.machineId) throw new AppError(422, 'VALIDATION_FAILED', 'Start needs a job and a machine');
  const state = await one<{ status: string; current_job_id: string | null }>(
    client,
    'SELECT status, current_job_id FROM ops.machine_state WHERE machine_id = $1 FOR UPDATE',
    [event.machineId],
  );
  if (!state) throw new AppError(404, 'NOT_FOUND', 'Machine was not found');
  if (state.status === 'down' || state.status === 'changeover') {
    throw new AppError(409, 'MACHINE_DOWN', `Machine is ${state.status}`);
  }
  if (state.current_job_id && state.current_job_id !== job.id) throw new AppError(409, 'MACHINE_BUSY', 'Machine is running another job');
  const assignment = await one(
    client,
    `SELECT id FROM core.machine_assignments WHERE job_id = $1 AND machine_id = $2 AND status = 'active'`,
    [job.id, event.machineId],
  );
  if (!assignment) throw new AppError(409, 'MACHINE_BUSY', 'Machine is not assigned to this job');
  await client.query(`UPDATE core.jobs SET status = 'running' WHERE id = $1`, [job.id]);
  await client.query(`UPDATE ops.job_progress SET status = 'running' WHERE job_id = $1`, [job.id]);
  await client.query(`UPDATE core.work_orders SET status = 'in_production' WHERE id = $1 AND status = 'released'`, [job.work_order_id]);
  await client.query(
    `UPDATE ops.machine_state SET status = 'running', current_job_id = $2, current_assignment_id = $3, updated_at = now() WHERE machine_id = $1`,
    [event.machineId, job.id, assignment && 'id' in assignment ? (assignment as { id: string }).id : null],
  );
}

async function moveMaterial(
  client: PoolClient,
  event: ExecutionEventInput,
  job: JobRow | null,
  qty: Decimal,
  channel: 'online' | 'sync',
  kind: 'consume' | 'produce' | 'scrap',
) {
  if (!job || !event.materialId || qty.lte(0)) throw new AppError(422, 'VALIDATION_FAILED', 'Material and quantity are required');
  const locationId = kind === 'produce' ? event.toLocationId : event.fromLocationId;
  if (!locationId) throw new AppError(422, 'VALIDATION_FAILED', 'Location is required');
  if (kind === 'produce') {
    await addStock(client, event.materialId, event.batchId ?? job.batch_id, locationId, 'available', qty);
    return;
  }
  if (event.deviceId && kind === 'consume') {
    const reservation = await one<{ id: string; remaining: string }>(
      client,
      `SELECT id, remaining FROM core.material_reservations
       WHERE job_id = $1 AND material_id = $2 AND status = 'active' AND expires_at >= $3
       ORDER BY expires_at FOR UPDATE`,
      [job.id, event.materialId, event.occurredAt],
    );
    if (!reservation || new Decimal(reservation.remaining).lt(qty)) {
      block(channel, 409, 'STOCK_INSUFFICIENT', 'Consumption exceeds the offline reservation');
    }
    await client.query(`UPDATE core.material_reservations SET remaining = remaining - $2 WHERE id = $1`, [reservation!.id, qty.toString()]);
    if (!(await addStock(client, event.materialId, event.batchId ?? null, locationId, 'reserved', qty.neg()))) {
      block(channel, 409, 'STOCK_INSUFFICIENT', 'Reserved stock was already used');
    }
    return;
  }
  if (!(await addStock(client, event.materialId, event.batchId ?? null, locationId, 'available', qty.neg()))) {
    block(channel, 409, 'STOCK_INSUFFICIENT', 'Not enough stock');
  }
  if (kind === 'consume') await addSummary(client, job.factory_id, event.occurredAt, { consumed: qty.toString() });
}

async function dispatchTransfer(
  client: PoolClient,
  event: ExecutionEventInput,
  job: JobRow | null,
  document: StudioDocument | null,
  qty: Decimal,
  actor: Actor,
) {
  if (!job || !document || !event.edgeId || !event.materialId || !event.fromLocationId || qty.lte(0)) {
    throw new AppError(422, 'VALIDATION_FAILED', 'Transfer needs an edge, material, source location, and quantity');
  }
  const edge = document.flow.edges.find((item) => item.id === event.edgeId);
  if (!edge) throw new AppError(422, 'VALIDATION_FAILED', 'Flow edge is not in the pinned configuration');
  const progress = await one<{ produced: string; transferred: string }>(
    client,
    'SELECT produced, transferred FROM ops.job_progress WHERE job_id = $1 FOR UPDATE',
    [job.id],
  );
  if (!progress || new Decimal(progress.produced).minus(progress.transferred).lt(qty)) {
    throw new AppError(409, 'STOCK_INSUFFICIENT', 'Cannot transfer more than produced quantity still at the job');
  }
  if (!(await addStock(client, event.materialId, event.batchId ?? job.batch_id, event.fromLocationId, 'available', qty.neg()))) {
    throw new AppError(409, 'STOCK_INSUFFICIENT', 'Source location does not have the quantity');
  }
  const transferId = randomUUID();
  const destNode = document.flow.nodes.find((node) => node.id === edge.to);
  const dest = destNode?.workstationCode
    ? await one<{ id: string }>(client, `SELECT j.id FROM core.jobs j JOIN core.workstations w ON w.id = j.workstation_id
        WHERE j.work_order_id = $1 AND j.batch_id = $2 AND w.code = $3`, [job.work_order_id, job.batch_id, destNode.workstationCode])
    : null;
  await client.query(
    `INSERT INTO ops.transfers (id, dispatch_event_id, work_order_id, source_job_id, dest_job_id, edge_id, material_id, batch_id, from_location_id, to_location_id, qty, receipt_mode, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [
      transferId,
      event.eventId,
      job.work_order_id,
      job.id,
      dest?.id ?? null,
      edge.id,
      event.materialId,
      event.batchId ?? job.batch_id,
      event.fromLocationId,
      event.toLocationId,
      qty.toString(),
      edge.receiptMode,
      edge.receiptMode === 'automatic' ? 'received' : 'in_transit',
    ],
  );
  await client.query(`UPDATE ops.job_progress SET transferred = transferred + $2 WHERE job_id = $1`, [job.id, qty.toString()]);
  if (edge.receiptMode === 'automatic') {
    if (!event.toLocationId) throw new AppError(422, 'VALIDATION_FAILED', 'Automatic receipt needs a destination location');
    await addStock(client, event.materialId, event.batchId ?? job.batch_id, event.toLocationId, 'available', qty);
    await client.query(`UPDATE ops.transfers SET received_qty = qty WHERE id = $1`, [transferId]);
    const receiptId = randomUUID();
    await client.query(`INSERT INTO ledger.event_receipts (event_id, status) VALUES ($1, 'accepted')`, [receiptId]);
    await writeLedger(
      client,
      { ...event, eventId: receiptId, eventType: 'TRANSFER_RECEIVED', acceptedQty: qty.toString(), quantity: qty.toString() },
      actor,
      job,
      'accepted',
      null,
    );
  } else {
    await addStock(client, event.materialId, event.batchId ?? job.batch_id, event.fromLocationId, 'in_transit', qty);
  }
  void transferId;
}

async function receiveTransfer(client: PoolClient, event: ExecutionEventInput, _actor: Actor) {
  if (!event.transferId && !event.edgeId) throw new AppError(422, 'VALIDATION_FAILED', 'Acceptance needs a transfer');
  const transfer = await one<{
    id: string;
    qty: string;
    received_qty: string;
    rejected_qty: string;
    status: string;
    material_id: string;
    batch_id: string | null;
    from_location_id: string;
    to_location_id: string | null;
    receipt_mode: string;
  }>(
    client,
    event.transferId
      ? 'SELECT * FROM ops.transfers WHERE id = $1 FOR UPDATE'
      : 'SELECT * FROM ops.transfers WHERE dispatch_event_id = $1 FOR UPDATE',
    [event.transferId ?? event.edgeId],
  );
  if (!transfer || transfer.status === 'received' || transfer.status === 'rejected') {
    throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Transfer is not waiting for acceptance');
  }
  if (transfer.receipt_mode !== 'acceptance') throw new AppError(409, 'INVALID_STATE_TRANSITION', 'This transfer was received automatically');
  const open = new Decimal(transfer.qty).minus(transfer.received_qty).minus(transfer.rejected_qty);
  const accepted = new Decimal(event.eventType === 'TRANSFER_REJECTED' ? '0' : (event.acceptedQty ?? event.quantity ?? '0'));
  const rejected = new Decimal(event.eventType === 'TRANSFER_REJECTED' ? (event.quantity ?? open.toString()) : (event.rejectedQty ?? '0'));
  if (accepted.plus(rejected).gt(open)) throw new AppError(422, 'VALIDATION_FAILED', 'Acceptance exceeds the quantity in transit');
  if (!accepted.plus(rejected).eq(open) && !event.discrepancyReason && !event.reason) {
    throw new AppError(422, 'VALIDATION_FAILED', 'A quantity discrepancy needs a reason');
  }
  const moved = accepted.plus(rejected);
  if (!(await addStock(client, transfer.material_id, transfer.batch_id, transfer.from_location_id, 'in_transit', moved.neg()))) {
    throw new AppError(409, 'STOCK_INSUFFICIENT', 'In-transit balance does not cover the acceptance');
  }
  if (accepted.gt(0)) {
    if (!transfer.to_location_id) throw new AppError(422, 'VALIDATION_FAILED', 'Destination location is missing');
    await addStock(client, transfer.material_id, transfer.batch_id, transfer.to_location_id, 'available', accepted);
  }
  if (rejected.gt(0)) await addStock(client, transfer.material_id, transfer.batch_id, transfer.from_location_id, 'available', rejected);
  const received = new Decimal(transfer.received_qty).plus(accepted);
  const rejectedTotal = new Decimal(transfer.rejected_qty).plus(rejected);
  const done = received.plus(rejectedTotal).gte(transfer.qty);
  await client.query(
    `UPDATE ops.transfers SET received_qty = $2, rejected_qty = $3, status = $4 WHERE id = $1`,
    [transfer.id, received.toString(), rejectedTotal.toString(), done ? (rejectedTotal.eq(transfer.qty) ? 'rejected' : 'received') : 'partial'],
  );
}

async function splitBatch(client: PoolClient, event: ExecutionEventInput, job: JobRow | null, qty: Decimal) {
  if (!job || qty.lte(0)) throw new AppError(422, 'VALIDATION_FAILED', 'Split needs a job and quantity');
  const parent = await one<{ id: string; qty: string; product_id: string; work_order_id: string; uom_code: string; code: string }>(
    client,
    'SELECT * FROM core.batches WHERE id = $1 FOR UPDATE',
    [event.batchId ?? job.batch_id],
  );
  if (!parent || new Decimal(parent.qty).lt(qty)) throw new AppError(409, 'STOCK_INSUFFICIENT', 'Batch is smaller than the split');
  const childId = randomUUID();
  const code = `${parent.code}-S${childId.slice(0, 4)}`;
  await client.query(`UPDATE core.batches SET qty = qty - $2 WHERE id = $1`, [parent.id, qty.toString()]);
  await client.query(
    `INSERT INTO core.batches (id, code, work_order_id, product_id, qty, uom_code, status) VALUES ($1,$2,$3,$4,$5,$6,'open')`,
    [childId, code, parent.work_order_id, parent.product_id, qty.toString(), parent.uom_code],
  );
  await client.query(
    `INSERT INTO ops.genealogy_edges (id, parent_batch_id, child_batch_id, qty, event_id) VALUES ($1,$2,$3,$4,$5)`,
    [randomUUID(), parent.id, childId, qty.toString(), event.eventId],
  );
}

async function mergeBatches(client: PoolClient, event: ExecutionEventInput, job: JobRow | null) {
  const ids = event.sourceBatchIds ?? [];
  if (!job || ids.length < 2) throw new AppError(422, 'VALIDATION_FAILED', 'Merge needs at least two source batches');
  let total = new Decimal(0);
  let productId = '';
  let uom = '';
  for (const id of ids) {
    const batch = await one<{ qty: string; product_id: string; uom_code: string; work_order_id: string }>(
      client,
      'SELECT qty, product_id, uom_code, work_order_id FROM core.batches WHERE id = $1 FOR UPDATE',
      [id],
    );
    if (!batch || batch.work_order_id !== job.work_order_id) throw new AppError(422, 'VALIDATION_FAILED', 'Batches must belong to the work order');
    productId = batch.product_id;
    uom = batch.uom_code;
    total = total.plus(batch.qty);
    await client.query(`UPDATE core.batches SET qty = 0, status = 'merged' WHERE id = $1`, [id]);
  }
  const childId = randomUUID();
  await client.query(
    `INSERT INTO core.batches (id, code, work_order_id, product_id, qty, uom_code, status) VALUES ($1,$2,$3,$4,$5,$6,'open')`,
    [childId, `M-${childId.slice(0, 8)}`, job.work_order_id, productId, total.toString(), uom],
  );
  for (const id of ids) {
    await client.query(
      `INSERT INTO ops.genealogy_edges (id, parent_batch_id, child_batch_id, qty, event_id) VALUES ($1,$2,$3,$4,$5)`,
      [randomUUID(), id, childId, null, event.eventId],
    );
  }
}

async function serialize(client: PoolClient, event: ExecutionEventInput, job: JobRow | null, qty: Decimal, convert: boolean) {
  if (!job || !qty.isInteger() || qty.lte(0)) throw new AppError(422, 'VALIDATION_FAILED', 'Serialization needs a whole number of pieces');
  const batchId = event.batchId ?? job.batch_id;
  const count = qty.toNumber();
  for (let index = 1; index <= count; index += 1) {
    const id = randomUUID();
    const serial = `${event.eventId.slice(0, 8)}-${index}`;
    await client.query(
      `INSERT INTO core.pieces (id, code, batch_id, work_order_id, serial, status) VALUES ($1,$2,$3,$4,$5,'open')`,
      [id, serial, batchId, job.work_order_id, serial],
    );
    await client.query(
      `INSERT INTO ops.genealogy_edges (id, parent_batch_id, child_piece_id, qty, event_id) VALUES ($1,$2,$3,1,$4)`,
      [randomUUID(), batchId, id, event.eventId],
    );
  }
  if (convert) await client.query(`UPDATE core.batches SET status = 'converted' WHERE id = $1`, [batchId]);
}

async function hold(client: PoolClient, event: ExecutionEventInput, job: JobRow | null, qty: Decimal, toHold: boolean) {
  if (!job || !event.materialId || !event.fromLocationId || qty.lte(0)) {
    throw new AppError(422, 'VALIDATION_FAILED', 'Hold needs material, location, and quantity');
  }
  const from = toHold ? 'available' : 'on_hold';
  const to = toHold ? 'on_hold' : 'available';
  const ok = await addStock(client, event.materialId, event.batchId ?? job.batch_id, event.fromLocationId, from, qty.neg());
  if (!ok) throw new AppError(409, 'STOCK_INSUFFICIENT', 'Quantity is not in the expected status');
  await addStock(client, event.materialId, event.batchId ?? job.batch_id, event.fromLocationId, to, qty);
}

async function releaseHold(client: PoolClient, event: ExecutionEventInput, actor: Actor, qty: Decimal) {
  if (!event.holdId) throw new AppError(422, 'VALIDATION_FAILED', 'Release needs the hold event');
  const holdEvent = await one<{ operator_id: string | null }>(
    client,
    `SELECT operator_id FROM ledger.production_events WHERE event_id = $1 AND event_type = 'QC_HOLD'`,
    [event.holdId],
  );
  if (!holdEvent) throw new AppError(404, 'NOT_FOUND', 'Hold was not found');
  if (holdEvent.operator_id === actor.id && !event.approverId) {
    throw new AppError(403, 'FORBIDDEN', 'The person who held the material cannot release it');
  }
  const job = event.jobId ? await loadJob(client, event.jobId) : null;
  await hold(client, { ...event, fromLocationId: event.fromLocationId }, job, qty, false);
}

async function rework(client: PoolClient, event: ExecutionEventInput, job: JobRow | null, document: StudioDocument | null, qty: Decimal) {
  if (!job || !document || !event.edgeId) throw new AppError(422, 'VALIDATION_FAILED', 'Rework needs a rework edge');
  const edge = document.flow.edges.find((item) => item.id === event.edgeId && item.kind === 'rework');
  if (!edge) throw new AppError(422, 'VALIDATION_FAILED', 'Rework edge is not in the pinned configuration');
  const prior = await one<{ n: number }>(
    client,
    `SELECT count(*)::int AS n FROM ledger.production_events WHERE job_id = $1 AND event_type = 'REWORK' AND status = 'accepted'`,
    [job.id],
  );
  if ((prior?.n ?? 0) + 1 > (edge.maxLoops ?? 0)) throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Rework loop limit reached');
  if (qty.gt(0) && event.materialId && event.fromLocationId && event.toLocationId) {
    const ok = await addStock(client, event.materialId, event.batchId ?? job.batch_id, event.fromLocationId, 'available', qty.neg());
    if (!ok) throw new AppError(409, 'STOCK_INSUFFICIENT', 'Not enough stock to rework');
    await addStock(client, event.materialId, event.batchId ?? job.batch_id, event.toLocationId, 'available', qty);
  }
}

async function machineMode(client: PoolClient, event: ExecutionEventInput) {
  if (!event.machineId) throw new AppError(422, 'VALIDATION_FAILED', 'Machine is required');
  const status =
    event.eventType === 'MACHINE_DOWN' ? 'down' : event.eventType === 'CHANGEOVER_START' ? 'changeover' : 'idle';
  await client.query('UPDATE ops.machine_state SET status = $2, updated_at = now() WHERE machine_id = $1', [event.machineId, status]);
  await client.query('UPDATE core.machines SET status = $2 WHERE id = $1', [event.machineId, status]);
}

async function completeJob(client: PoolClient, event: ExecutionEventInput, job: JobRow | null) {
  if (!job) throw new AppError(422, 'VALIDATION_FAILED', 'Job is required');
  const progress = await one<{ consumed: string; produced: string; scrapped: string }>(
    client,
    'SELECT consumed, produced, scrapped FROM ops.job_progress WHERE job_id = $1 FOR UPDATE',
    [job.id],
  );
  const openTransfer = await one(
    client,
    `SELECT 1 FROM ops.transfers WHERE source_job_id = $1 AND status IN ('in_transit', 'partial')`,
    [job.id],
  );
  if (openTransfer) throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Outstanding transfers must be accepted or rejected first');
  const openReservation = await one(
    client,
    `SELECT 1 FROM core.material_reservations WHERE job_id = $1 AND status = 'active' AND remaining > 0`,
    [job.id],
  );
  if (openReservation) throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Open material reservations must be released first');
  const remaining = new Decimal(event.remainingQty ?? '0');
  const variance = new Decimal(progress?.consumed ?? 0).minus(progress?.produced ?? 0).minus(progress?.scrapped ?? 0).minus(remaining).abs();
  if (variance.gt('0.001')) {
    throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Material does not reconcile: inputs must equal outputs + scrap + remaining');
  }
  await client.query(`UPDATE core.jobs SET status = 'complete' WHERE id = $1`, [job.id]);
  await client.query(`UPDATE ops.job_progress SET status = 'complete', remaining = $2 WHERE job_id = $1`, [job.id, remaining.toString()]);
  if (event.machineId) {
    await client.query(
      `UPDATE core.machine_assignments SET status = 'complete', ended_at = now() WHERE machine_id = $1 AND job_id = $2 AND status = 'active'`,
      [event.machineId, job.id],
    );
    await client.query(
      `UPDATE ops.machine_state SET status = 'idle', current_job_id = NULL, current_assignment_id = NULL, updated_at = now() WHERE machine_id = $1`,
      [event.machineId],
    );
  }
}

async function assertLeaseAndPolicy(client: PoolClient, event: ExecutionEventInput, channel: 'online' | 'sync') {
  if (!event.machineId || event.leaseEpoch == null) block(channel, 409, 'CONFLICT', 'Offline events need a machine lease');
  const lease = await one<{ status: string; valid_until: string; revoked_at: string | null; epoch: string; user_id: string }>(
    client,
    `SELECT status, valid_until, revoked_at, epoch, user_id FROM core.machine_leases
     WHERE machine_id = $1 AND device_id = $2 AND epoch = $3`,
    [event.machineId, event.deviceId, event.leaseEpoch],
  );
  const occurred = new Date(event.occurredAt).getTime();
  const valid =
    lease &&
    occurred <= new Date(lease.valid_until).getTime() &&
    (lease.status === 'active' || (lease.status === 'revoked' && lease.revoked_at && occurred < new Date(lease.revoked_at).getTime()));
  if (!valid) block(channel, 409, 'CONFLICT', 'Machine lease is stale or expired');
  if (!event.policyId) block(channel, 409, 'POLICY_EXPIRED', 'Offline policy is missing');
  const policy = await one<{ expires_at: string; user_id: string }>(
    client,
    'SELECT expires_at, user_id FROM core.offline_policies WHERE id = $1',
    [event.policyId],
  );
  if (!policy || occurred > new Date(policy.expires_at).getTime()) {
    block(channel, 409, 'POLICY_EXPIRED', 'Offline authorization expired before this event');
  }
}

async function assertScrapLimit(client: PoolClient, actor: Actor, event: ExecutionEventInput, qty: Decimal) {
  const limit = await one<{ max_quantity: string }>(
    client,
    `SELECT al.max_quantity FROM core.approval_limits al
     JOIN core.role_assignments ra ON ra.role_id = al.role_id
     WHERE ra.user_id = $1 AND al.action = 'SCRAP'
     ORDER BY al.max_quantity DESC LIMIT 1`,
    [actor.id],
  );
  if (limit && qty.lte(limit.max_quantity)) return;
  if (!limit && actor.permissions.includes('conflicts.resolve')) return;
  if (!event.approverId || !event.overrideReason) {
    throw new AppError(403, 'FORBIDDEN', 'Scrap quantity needs a supervisor approval');
  }
  const approver = await one<{ max_quantity: string }>(
    client,
    `SELECT al.max_quantity FROM core.approval_limits al
     JOIN core.role_assignments ra ON ra.role_id = al.role_id
     WHERE ra.user_id = $1 AND al.action = 'SCRAP'
     ORDER BY al.max_quantity DESC LIMIT 1`,
    [event.approverId],
  );
  if (!approver || qty.gt(approver.max_quantity)) throw new AppError(403, 'FORBIDDEN', 'Approver limit is too low');
}

function enforceRules(document: StudioDocument, workstationCode: string | null, event: ExecutionEventInput, channel: 'online' | 'sync') {
  if (!workstationCode) return;
  const ws = document.workstations[workstationCode];
  if (!ws) return;
  const action = event.eventType.toLowerCase().includes('transfer')
    ? 'transfer'
    : event.eventType === 'QC_HOLD'
      ? 'hold'
      : event.eventType === 'QC_RELEASE'
        ? 'release'
        : event.eventType === 'JOB_START'
          ? 'start'
          : event.eventType === 'JOB_COMPLETE'
            ? 'complete'
            : event.eventType === 'CONSUME'
              ? 'consume'
              : event.eventType === 'PRODUCE'
                ? 'produce'
                : event.eventType === 'SCRAP'
                  ? 'scrap'
                  : '';
  const button = ws.buttons.find((item) => item.action === action);
  if (!button) return;
  for (const rule of button.rules) {
    try {
      const value = evaluateRule(rule.expr as RuleExpr, { fields: { ...(event.fields ?? {}), quantity: event.quantity ?? null } });
      if (value === false) block(channel, 422, 'VALIDATION_FAILED', rule.message);
    } catch (error) {
      if (error instanceof AppError || error instanceof Quarantine) throw error;
      block(channel, 422, 'VALIDATION_FAILED', rule.message);
    }
  }
  if (action !== 'produce' && action !== 'consume' && action !== 'scrap') return;
  for (const field of ws.form.fields) {
    if (!field.required || !field.record) continue;
    if (field.visibleWhen) {
      const visible = evaluateRule(field.visibleWhen as RuleExpr, { fields: event.fields ?? {} });
      if (visible !== true) continue;
    }
    if (event.fields?.[field.id] == null) block(channel, 422, 'VALIDATION_FAILED', `${field.label} is required`);
  }
  void hashRules;
}

async function addStock(client: PoolClient, materialId: string, batchId: string | null, locationId: string, bucket: string, delta: Decimal) {
  const row = await one<{ qty: string }>(
    client,
    `INSERT INTO ops.inventory_balances (id, material_id, batch_id, location_id, bucket, qty)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (material_id, batch_key, location_id, bucket)
     DO UPDATE SET qty = ops.inventory_balances.qty + EXCLUDED.qty
     RETURNING qty`,
    [randomUUID(), materialId, batchId, locationId, bucket, delta.toString()],
  );
  if (!row || new Decimal(row.qty).lt(0)) {
    await client.query(
      `UPDATE ops.inventory_balances
       SET qty = qty - $5
       WHERE material_id = $1 AND location_id = $2 AND bucket = $3
         AND batch_key = COALESCE($4::uuid, '00000000-0000-0000-0000-000000000000'::uuid)`,
      [materialId, locationId, bucket, batchId, delta.toString()],
    );
    return false;
  }
  return true;
}

async function addSummary(client: PoolClient, factoryId: string | undefined, occurredAt: string, delta: { produced?: string; consumed?: string; scrapped?: string }) {
  if (!factoryId) return;
  const day = occurredAt.slice(0, 10);
  await client.query(
    `INSERT INTO ops.shift_summaries (id, factory_id, day, produced, consumed, scrapped)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (factory_id, day) DO UPDATE
     SET produced = ops.shift_summaries.produced + EXCLUDED.produced,
         consumed = ops.shift_summaries.consumed + EXCLUDED.consumed,
         scrapped = ops.shift_summaries.scrapped + EXCLUDED.scrapped`,
    [randomUUID(), factoryId, day, delta.produced ?? '0', delta.consumed ?? '0', delta.scrapped ?? '0'],
  );
}

async function writeLedger(
  client: PoolClient,
  event: ExecutionEventInput,
  actor: Actor,
  job: JobRow | null,
  status: string,
  reason: string | null,
) {
  const dynamic = await dynamicColumns(client, event);
  const columns = [
    'event_id', 'event_type', 'status', 'occurred_at', 'device_id', 'local_sequence', 'lease_epoch', 'policy_id',
    'factory_id', 'shopfloor_id', 'workstation_id', 'machine_id', 'work_order_id', 'job_id', 'batch_id', 'piece_id',
    'material_id', 'quantity', 'uom', 'from_location_id', 'to_location_id', 'accepted_qty', 'rejected_qty',
    'discrepancy_reason', 'qc_grade', 'qc_result', 'hold_id', 'scrap_reason', 'operator_id', 'approver_id',
    'override_flag', 'override_reason', 'config_version_id', 'edge_id', 'flow_node_id', 'remaining_qty',
    'resolution_of', 'resolution_decision', 'reason', 'batch_code', 'product_code', 'factory_code', 'source_batch_ids',
    'extra', ...dynamic.columns,
  ];
  const values: unknown[] = [
    event.eventId, event.eventType, status, event.occurredAt, event.deviceId ?? null, event.localSequence ?? null,
    event.leaseEpoch ?? null, event.policyId ?? null, job?.factory_id ?? null, job?.shopfloor_id ?? null,
    job?.workstation_id ?? null, event.machineId ?? null, job?.work_order_id ?? null, job?.id ?? event.jobId ?? null,
    event.batchId ?? job?.batch_id ?? null, event.pieceId ?? null, event.materialId ?? null, event.quantity ?? null,
    event.uom ?? null, event.fromLocationId ?? null, event.toLocationId ?? null, event.acceptedQty ?? null,
    event.rejectedQty ?? null, event.discrepancyReason ?? null, event.grade ?? null, event.qcResult ?? null,
    event.holdId ?? (event.eventType === 'QC_HOLD' ? event.eventId : null), event.scrapReason ?? null, actor.id,
    event.approverId ?? null, Boolean(event.overrideReason), event.overrideReason ?? null,
    job?.config_version_id ?? event.configVersionId ?? null, event.edgeId ?? null, job?.flow_node_id ?? null,
    event.remainingQty ?? null, event.resolutionOf ?? null, event.resolutionDecision ?? null, reason ?? event.reason ?? null,
    job?.batch_code ?? null, job?.product_code ?? null, job?.factory_code ?? null, event.sourceBatchIds ?? null,
    JSON.stringify(event.fields ?? {}), ...dynamic.values,
  ];
  const placeholders = values.map((_, index) => `$${index + 1}`).join(', ');
  await client.query(`INSERT INTO ledger.production_events (${columns.join(', ')}) VALUES (${placeholders})`, values);
}

async function dynamicColumns(client: PoolClient, event: ExecutionEventInput) {
  const columns: string[] = [];
  const values: unknown[] = [];
  if (!event.fields) return { columns, values };
  const maps = await many<{ field_id: string; column_name: string }>(
    client,
    'SELECT field_id, column_name FROM studio.field_column_map WHERE active = true',
  );
  const byId = new Map(maps.map((row) => [row.field_id, row.column_name]));
  for (const [fieldId, value] of Object.entries(event.fields)) {
    const column = byId.get(fieldId);
    if (!column || !/^f_(text|num|dec|ts)_[a-z0-9_]+$/.test(column)) {
      throw new AppError(422, 'VALIDATION_FAILED', `Field ${fieldId} has no ledger column`);
    }
    columns.push(column);
    values.push(value);
  }
  return { columns, values };
}

async function loadJob(client: PoolClient, jobId: string) {
  return one<JobRow>(
    client,
    `SELECT j.id, j.work_order_id, j.batch_id, j.flow_node_id, j.workstation_id, j.config_version_id, j.status, j.qty_target,
            wo.factory_id, wo.product_id, wo.product_group_id, wo.tracking_mode, b.code AS batch_code, p.code AS product_code,
            f.code AS factory_code, w.code AS workstation_code, w.shopfloor_id
     FROM core.jobs j
     JOIN core.work_orders wo ON wo.id = j.work_order_id
     JOIN core.batches b ON b.id = j.batch_id
     JOIN core.products p ON p.id = wo.product_id
     JOIN core.factories f ON f.id = wo.factory_id
     LEFT JOIN core.workstations w ON w.id = j.workstation_id
     WHERE j.id = $1`,
    [jobId],
  );
}

async function loadMachine(client: PoolClient, machineId: string) {
  return one<{ factory_id: string; shopfloor_id: string; workstation_id: string }>(
    client,
    `SELECT s.factory_id, w.shopfloor_id, m.workstation_id
     FROM core.machines m
     JOIN core.workstations w ON w.id = m.workstation_id
     JOIN core.shopfloors s ON s.id = w.shopfloor_id
     WHERE m.id = $1`,
    [machineId],
  );
}

async function loadDocument(client: PoolClient, versionId: string) {
  const row = await one<{ document: StudioDocument }>(client, 'SELECT document FROM studio.config_versions WHERE id = $1', [versionId]);
  return row?.document ?? null;
}

export async function pushSync(actor: Actor, deviceId: string, events: ExecutionEventInput[]) {
  const ordered = [...events].sort((a, b) => (a.localSequence ?? 0) - (b.localSequence ?? 0));
  return withTx(async (client) => {
    const results: EventResult[] = [];
    const done = new Set<string>();
    for (const event of ordered) {
      const missing = (event.dependsOn ?? []).filter((id) => !done.has(id));
      if (missing.length > 0) {
        const present = await one(
          client,
          'SELECT count(*)::int AS n FROM ledger.event_receipts WHERE event_id = ANY($1)',
          [missing],
        );
        if ((present as { n?: number } | null)?.n !== missing.length) {
          results.push({ eventId: event.eventId, status: 'deferred', reason: 'Waiting for an earlier event' });
          continue;
        }
      }
      await client.query('SAVEPOINT batch_event');
      try {
        const result = await postEvent(client, { ...event, deviceId }, actor, 'sync');
        if (result.status === 'accepted' || result.status === 'duplicate' || result.status === 'quarantined') done.add(event.eventId);
        results.push(result);
        await client.query('RELEASE SAVEPOINT batch_event');
      } catch (error) {
        await client.query('ROLLBACK TO SAVEPOINT batch_event');
        results.push({
          eventId: event.eventId,
          status: 'rejected',
          reason: error instanceof Error ? error.message : 'rejected',
        });
      }
    }
    return { deviceId, results };
  });
}

export async function grantLease(actor: Actor, input: { machineId: string; deviceId: string; hours?: number; materialId?: string; locationId?: string; qty?: string }) {
  if (!actor.permissions.includes('execution.start') && !actor.permissions.includes('leases.manage')) {
    throw new AppError(403, 'FORBIDDEN', 'Missing permission to take a machine lease');
  }
  const hours = Math.min(input.hours ?? 12, 12);
  return withTx(async (client) => {
    const machine = await one<{ lease_epoch: string }>(client, 'SELECT lease_epoch FROM core.machines WHERE id = $1 FOR UPDATE', [input.machineId]);
    if (!machine) throw new AppError(404, 'NOT_FOUND', 'Machine was not found');
    const active = await one<{ id: string; user_id: string; valid_until: string }>(
      client,
      `SELECT id, user_id, valid_until FROM core.machine_leases WHERE machine_id = $1 AND status = 'active'`,
      [input.machineId],
    );
    if (active && new Date(active.valid_until).getTime() > Date.now() && active.user_id !== actor.id) {
      throw new AppError(409, 'CONFLICT', 'Another device holds this machine. Handover requires the holder to release it, or a supervisor to revoke it.');
    }
    if (active) {
      await client.query(`UPDATE core.machine_leases SET status = 'released', revoked_at = now() WHERE id = $1`, [active.id]);
    }
    const epoch = Number(machine.lease_epoch) + 1;
    await client.query('UPDATE core.machines SET lease_epoch = $2 WHERE id = $1', [input.machineId, epoch]);
    const id = randomUUID();
    const validUntil = new Date(Date.now() + hours * 3600_000).toISOString();
    await client.query(
      `INSERT INTO core.machine_leases (id, machine_id, device_id, user_id, epoch, valid_until, status) VALUES ($1,$2,$3,$4,$5,$6,'active')`,
      [id, input.machineId, input.deviceId, actor.id, epoch, validUntil],
    );
    let reservationId: string | null = null;
    if (input.materialId && input.locationId && input.qty) {
      const assignment = await one<{ job_id: string }>(
        client,
        `SELECT job_id FROM core.machine_assignments WHERE machine_id = $1 AND status = 'active'`,
        [input.machineId],
      );
      if (assignment) {
        const qty = new Decimal(input.qty);
        if (!(await addStock(client, input.materialId, null, input.locationId, 'available', qty.neg()))) {
        throw new AppError(409, 'STOCK_INSUFFICIENT', 'Cannot reserve that quantity');
      }
        await addStock(client, input.materialId, null, input.locationId, 'reserved', qty);
        reservationId = randomUUID();
        await client.query(
          `INSERT INTO core.material_reservations (id, lease_id, job_id, material_id, location_id, qty, remaining, expires_at, status)
           VALUES ($1,$2,$3,$4,$5,$6,$6,$7,'active')`,
          [reservationId, id, assignment.job_id, input.materialId, input.locationId, qty.toString(), validUntil],
        );
      }
    }
    return { id, epoch, validUntil, reservationId };
  });
}

export async function revokeLease(actor: Actor, leaseId: string) {
  if (!actor.permissions.includes('leases.manage')) throw new AppError(403, 'FORBIDDEN', 'Missing permission leases.manage');
  return withTx(async (client) => {
    const lease = await one<{ machine_id: string; epoch: string }>(
      client,
      `SELECT machine_id, epoch FROM core.machine_leases WHERE id = $1 FOR UPDATE`,
      [leaseId],
    );
    if (!lease) throw new AppError(404, 'NOT_FOUND', 'Lease was not found');
    await client.query(`UPDATE core.machine_leases SET status = 'revoked', revoked_at = now() WHERE id = $1`, [leaseId]);
    await client.query('UPDATE core.machines SET lease_epoch = lease_epoch + 1 WHERE id = $1', [lease.machine_id]);
    await client.query(`UPDATE core.material_reservations SET status = 'released', remaining = 0 WHERE lease_id = $1`, [leaseId]);
    return { id: leaseId, status: 'revoked' };
  });
}

export async function resolveConflict(actor: Actor, conflictId: string, decision: 'accept' | 'reject' | 'adjust', reason: string, quantity?: string) {
  if (!actor.permissions.includes('conflicts.resolve')) throw new AppError(403, 'FORBIDDEN', 'Missing permission conflicts.resolve');
  return withTx(async (client) => {
    const conflict = await one<{ id: string; event_id: string; status: string; detail: { event: ExecutionEventInput } }>(
      client,
      'SELECT * FROM sync.conflicts WHERE id = $1 FOR UPDATE',
      [conflictId],
    );
    if (!conflict || conflict.status !== 'open') throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Conflict is not open');
    if (decision === 'reject') {
      await client.query(`UPDATE sync.conflicts SET status = 'rejected' WHERE id = $1`, [conflictId]);
      await writeLedger(
        client,
        {
          ...conflict.detail.event,
          eventId: randomUUID(),
          eventType: 'RESOLUTION',
          resolutionOf: conflict.event_id,
          resolutionDecision: 'reject',
          reason,
          occurredAt: new Date().toISOString(),
        },
        actor,
        conflict.detail.event.jobId ? await loadJob(client, conflict.detail.event.jobId) : null,
        'accepted',
        reason,
      );
      return { id: conflictId, status: 'rejected' };
    }
    const replay = executionEventSchema.parse({
      ...conflict.detail.event,
      eventId: randomUUID(),
      quantity: decision === 'adjust' ? quantity : conflict.detail.event.quantity,
      deviceId: undefined,
      policyId: undefined,
      leaseEpoch: undefined,
      resolutionOf: conflict.event_id,
      resolutionDecision: decision,
      reason,
      occurredAt: new Date().toISOString(),
    });
    await postEvent(client, replay, actor, 'online');
    await client.query(`UPDATE sync.conflicts SET status = 'accepted' WHERE id = $1`, [conflictId]);
    return { id: conflictId, status: 'accepted', eventId: replay.eventId };
  });
}

export async function rebuildProjections() {
  return withTx(async (client) => {
    const events = await many<{ event_type: string; n: number }>(
      client,
      `SELECT event_type, count(*)::int AS n FROM ledger.production_events WHERE status = 'accepted' GROUP BY event_type ORDER BY event_type`,
    );
    const progress = await one<{ produced: string }>(client, 'SELECT COALESCE(sum(produced), 0)::text AS produced FROM ops.job_progress');
    return {
      acceptedByType: events,
      projectedProduced: progress?.produced ?? '0',
      note: 'Projections stay in place. A destructive replay is intentionally not run from this command.',
    };
  });
}

