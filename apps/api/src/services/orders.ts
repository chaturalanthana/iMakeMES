import { randomUUID } from 'node:crypto';
import {
  formatSequence,
  splitBatchQty,
  workOrderFingerprint,
  workOrderInputSchema,
  type StudioDocument,
  type WorkOrderInput,
} from '@imake/shared';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { many, one, withTx } from '../db/tx.js';
import { AppError } from '../http.js';
import { assertPermission, type Actor } from './auth.js';

export async function intakeWorkOrder(actor: Actor, input: WorkOrderInput, client?: PoolClient) {
  assertPermission(actor, 'work_orders.create');
  const parsed = workOrderInputSchema.parse(input);
  if (parsed.source === 'erp' && !parsed.externalRef) {
    throw new AppError(422, 'VALIDATION_FAILED', 'ERP work orders need an external reference');
  }
  const run = async (tx: PoolClient) => createOrUpdate(tx, actor, parsed);
  return client ? run(client) : withTx(run);
}

async function createOrUpdate(tx: PoolClient, actor: Actor, input: WorkOrderInput) {
  const product = await one<{ id: string; tracking_mode: string; uom_code: string }>(
    tx,
    'SELECT id, tracking_mode, uom_code FROM core.products WHERE code = $1',
    [input.productCode],
  );
  const factory = await one<{ id: string; code: string }>(tx, 'SELECT id, code FROM core.factories WHERE code = $1', [input.factoryCode]);
  if (!product) throw new AppError(422, 'VALIDATION_FAILED', `Unknown product ${input.productCode}`, { productCode: 'Unknown product' });
  if (!factory) throw new AppError(422, 'VALIDATION_FAILED', `Unknown factory ${input.factoryCode}`, { factoryCode: 'Unknown factory' });
  const group = await one<{ group_id: string }>(
    tx,
    'SELECT group_id FROM core.product_group_products WHERE product_id = $1',
    [product.id],
  );
  const fingerprint = workOrderFingerprint(input);
  if (input.externalRef) {
    const existing = await one<{ id: string; status: string; fingerprint: string; number: string }>(
      tx,
      'SELECT id, status, fingerprint, number FROM core.work_orders WHERE source = $1 AND external_ref = $2 FOR UPDATE',
      [input.source, input.externalRef],
    );
    if (existing) {
      if (existing.fingerprint === fingerprint) return { id: existing.id, number: existing.number, status: existing.status, duplicate: true };
      if (existing.status !== 'draft') {
        const changeId = randomUUID();
        await tx.query(
          `INSERT INTO core.work_order_change_requests (id, work_order_id, payload, status, reason, created_by)
           VALUES ($1, $2, $3, 'pending', $4, $5)`,
          [changeId, existing.id, JSON.stringify(input), 'Order is already in production', actor.id],
        );
        return { id: existing.id, number: existing.number, status: existing.status, changeRequestId: changeId };
      }
      if (existing.status === 'cancelled') throw new AppError(409, 'CONFLICT', 'Cancelled orders cannot be reused');
      await tx.query(
        `UPDATE core.work_orders SET qty = $2, uom_code = $3, fingerprint = $4, due_date = $5, tracking_mode = $6 WHERE id = $1`,
        [existing.id, input.qty, input.uom, fingerprint, input.dueDate ?? null, input.trackingMode ?? product.tracking_mode],
      );
      return { id: existing.id, number: existing.number, status: existing.status, updated: true };
    }
  }
  const seq = await one<{ start: string }>(
    tx,
    `UPDATE core.number_sequences SET next_value = next_value + 1 WHERE name = 'work_order' RETURNING (next_value - 1)::text AS start`,
  );
  const number = formatSequence('WO{FAC}{YY}{SEQ:5}', Number(seq?.start ?? 1), { FAC: factory.code });
  const id = randomUUID();
  await tx.query(
    `INSERT INTO core.work_orders (id, number, source, external_ref, fingerprint, product_id, product_group_id, factory_id, qty, uom_code, status, tracking_mode, due_date, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'draft',$11,$12,$13)`,
    [
      id,
      number,
      input.source,
      input.externalRef ?? null,
      fingerprint,
      product.id,
      group?.group_id ?? null,
      factory.id,
      input.qty,
      input.uom,
      input.trackingMode ?? product.tracking_mode,
      input.dueDate ?? null,
      actor.kind === 'user' ? actor.id : null,
    ],
  );
  let lineNo = 1;
  for (const line of input.lines) {
    const material = await one<{ id: string }>(tx, 'SELECT id FROM core.materials WHERE code = $1', [line.materialCode]);
    if (!material) throw new AppError(422, 'VALIDATION_FAILED', `Unknown material ${line.materialCode}`);
    await tx.query(
      `INSERT INTO core.work_order_lines (id, work_order_id, line_no, material_id, qty, uom_code, direction) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [randomUUID(), id, lineNo, material.id, line.qty, line.uom, line.direction],
    );
    lineNo += 1;
  }
  return { id, number, status: 'draft', duplicate: false };
}

export async function releaseWorkOrder(actor: Actor, workOrderId: string) {
  assertPermission(actor, 'work_orders.release');
  return withTx(async (tx) => {
    const order = await one<{
      id: string;
      status: string;
      qty: string;
      factory_id: string;
      product_id: string;
      product_group_id: string | null;
      tracking_mode: string;
      uom_code: string;
    }>(tx, 'SELECT * FROM core.work_orders WHERE id = $1 FOR UPDATE', [workOrderId]);
    if (!order) throw new AppError(404, 'NOT_FOUND', 'Work order was not found');
    if (order.status !== 'draft') throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Only draft orders can be released');
    if (!order.product_group_id) throw new AppError(422, 'VALIDATION_FAILED', 'Product is not in a product family');
    const version = await one<{ id: string; document: StudioDocument }>(
      tx,
      `SELECT id, document FROM studio.config_versions WHERE product_group_id = $1 AND status = 'published'`,
      [order.product_group_id],
    );
    if (!version) throw new AppError(422, 'VALIDATION_FAILED', 'The product family has no published flow');
    const rule = await one<{ max_qty: string }>(
      tx,
      'SELECT max_qty FROM core.batch_sizing_rules WHERE product_group_id = $1 ORDER BY max_qty DESC LIMIT 1',
      [order.product_group_id],
    );
    const factory = await one<{ code: string }>(tx, 'SELECT code FROM core.factories WHERE id = $1', [order.factory_id]);
    const sizes =
      order.tracking_mode === 'serialized'
        ? Array.from({ length: Math.ceil(Number(order.qty)) }, () => '1')
        : splitBatchQty(order.qty, rule?.max_qty ?? order.qty);
    if (sizes.length === 0) throw new AppError(422, 'VALIDATION_FAILED', 'Batch sizing produced no batches');
    const seq = await one<{ start: string }>(
      tx,
      `UPDATE core.number_sequences SET next_value = next_value + $1::bigint WHERE name = 'batch' RETURNING (next_value - $1::bigint)::text AS start`,
      [sizes.length],
    );
    let next = Number(seq?.start ?? 1);
    const batchIds: string[] = [];
    const jobIds: string[] = [];
    const executable = version.document.flow.nodes.filter((node) => node.kind !== 'endpoint');
    for (const size of sizes) {
      const code = formatSequence('{FAC}{YY}{SEQ:5}', next, { FAC: factory?.code ?? 'FAC' });
      next += 1;
      const batchId = randomUUID();
      await tx.query(
        `INSERT INTO core.batches (id, code, work_order_id, product_id, qty, uom_code, status) VALUES ($1,$2,$3,$4,$5,$6,'open')`,
        [batchId, code, order.id, order.product_id, size, order.uom_code],
      );
      batchIds.push(batchId);
      await tx.query(
        `INSERT INTO integration.outbox (id, type, payload, status) VALUES ($1, 'batch.created', $2, 'pending')`,
        [randomUUID(), { batchId, code, workOrderId: order.id, qty: size }],
      );
      for (const node of executable) {
        const workstation = node.workstationCode
          ? await one<{ id: string }>(tx, 'SELECT id FROM core.workstations WHERE code = $1', [node.workstationCode])
          : null;
        const jobId = randomUUID();
        await tx.query(
          `INSERT INTO core.jobs (id, work_order_id, batch_id, flow_node_id, workstation_id, config_version_id, status, qty_target)
           VALUES ($1,$2,$3,$4,$5,$6,'ready',$7)`,
          [jobId, order.id, batchId, node.id, workstation?.id ?? null, version.id, size],
        );
        await tx.query(
          `INSERT INTO ops.job_progress (job_id, target_qty, input_qty, status) VALUES ($1, $2, $2, 'ready')`,
          [jobId, size],
        );
        await tx.query(
          `INSERT INTO sync.change_feed (scope_factory_id, entity, entity_id, payload) VALUES ($1, 'job', $2, $3)`,
          [order.factory_id, jobId, { jobId, batchId, flowNodeId: node.id, configVersionId: version.id, qty: size }],
        );
        jobIds.push(jobId);
      }
    }
    await tx.query(`UPDATE core.work_orders SET status = 'released' WHERE id = $1`, [order.id]);
    return { id: order.id, status: 'released', batchIds, jobIds, configVersionId: version.id };
  });
}

export async function assignMachine(actor: Actor, jobId: string, machineId: string) {
  assertPermission(actor, 'jobs.assign');
  return withTx(async (tx) => {
    const job = await one<{ id: string; workstation_id: string | null; status: string }>(
      tx,
      'SELECT id, workstation_id, status FROM core.jobs WHERE id = $1 FOR UPDATE',
      [jobId],
    );
    if (!job) throw new AppError(404, 'NOT_FOUND', 'Job was not found');
    if (job.status === 'complete' || job.status === 'cancelled') {
      throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Completed jobs cannot be assigned');
    }
    const machine = await one<{ id: string; workstation_id: string }>(
      tx,
      'SELECT id, workstation_id FROM core.machines WHERE id = $1',
      [machineId],
    );
    if (!machine) throw new AppError(404, 'NOT_FOUND', 'Machine was not found');
    if (job.workstation_id && machine.workstation_id !== job.workstation_id) {
      throw new AppError(422, 'VALIDATION_FAILED', 'Machine is not in the job workstation');
    }
    await tx.query('SELECT machine_id FROM ops.machine_state WHERE machine_id = $1 FOR UPDATE', [machineId]);
    const busy = await one(
      tx,
      `SELECT id FROM core.machine_assignments WHERE machine_id = $1 AND status = 'active'`,
      [machineId],
    );
    if (busy) throw new AppError(409, 'MACHINE_BUSY', 'This machine already has an active job');
    const id = randomUUID();
    await tx.query(
      `INSERT INTO core.machine_assignments (id, job_id, machine_id, status, started_at) VALUES ($1, $2, $3, 'active', now())`,
      [id, jobId, machineId],
    );
    return { id, jobId, machineId, status: 'active' };
  });
}

export async function listWorkOrders(actor: Actor, query: { limit: number; offset: number; search?: string; status?: string }) {
  assertPermission(actor, 'work_orders.view');
  return withTx(async (tx) => {
    const params: unknown[] = [];
    const where = ['TRUE'];
    if (query.status) {
      params.push(query.status);
      where.push(`wo.status = $${params.length}`);
    }
    if (query.search) {
      params.push(`%${query.search}%`);
      where.push(`(wo.number ILIKE $${params.length} OR wo.external_ref ILIKE $${params.length})`);
    }
    const total = await one<{ n: number }>(
      tx,
      `SELECT count(*)::int AS n FROM core.work_orders wo WHERE ${where.join(' AND ')}`,
      params,
    );
    params.push(query.limit, query.offset);
    const items = await many(
      tx,
      `SELECT wo.id, wo.number, wo.source, wo.external_ref AS "externalRef", wo.qty, wo.uom_code AS uom, wo.status,
              wo.tracking_mode AS "trackingMode", wo.product_group_id AS "productGroupId",
              p.code AS "productCode", p.name AS "productName", f.code AS "factoryCode"
       FROM core.work_orders wo
       JOIN core.products p ON p.id = wo.product_id
       JOIN core.factories f ON f.id = wo.factory_id
       WHERE ${where.join(' AND ')}
       ORDER BY wo.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return { items, total: total?.n ?? 0 };
  });
}

export function parseCsv(text: string) {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  const header = (lines.shift() ?? '').split(',').map((cell) => cell.trim());
  return lines.map((line, index) => {
    const cells = line.split(',').map((cell) => cell.trim());
    const raw = Object.fromEntries(header.map((key, cell) => [key, cells[cell] ?? '']));
    return { row: index + 2, raw };
  });
}

export async function previewCsv(actor: Actor, filename: string, text: string) {
  assertPermission(actor, 'work_orders.create');
  const rows = parseCsv(text);
  return withTx(async (tx) => {
    const id = randomUUID();
    const stored = [];
    for (const row of rows) {
      const candidate = {
        source: 'csv' as const,
        externalRef: row.raw.externalRef || undefined,
        productCode: row.raw.productCode ?? '',
        factoryCode: row.raw.factoryCode ?? '',
        qty: row.raw.qty ?? '',
        uom: row.raw.uom ?? '',
        dueDate: row.raw.dueDate || undefined,
        lines: row.raw.materialCode
          ? [{ materialCode: row.raw.materialCode, qty: row.raw.materialQty || row.raw.qty || '0', uom: row.raw.materialUom || row.raw.uom || 'KG', direction: 'input' as const }]
          : [],
      };
      const parsed = workOrderInputSchema.safeParse(candidate);
      const errors = parsed.success ? [] : parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
      if (parsed.success) {
        const product = await one(tx, 'SELECT 1 FROM core.products WHERE code = $1', [parsed.data.productCode]);
        const factory = await one(tx, 'SELECT 1 FROM core.factories WHERE code = $1', [parsed.data.factoryCode]);
        if (!product) errors.push('productCode: Unknown product');
        if (!factory) errors.push('factoryCode: Unknown factory');
        if (parsed.data.externalRef) {
          const duplicate = await one(tx, 'SELECT 1 FROM core.work_orders WHERE source = $1 AND external_ref = $2', ['csv', parsed.data.externalRef]);
          if (duplicate) errors.push('externalRef: already exists');
        }
      }
      stored.push({ row: row.row, raw: row.raw, errors });
    }
    const ok = stored.filter((row) => row.errors.length === 0).length;
    await tx.query(
      `INSERT INTO integration.import_batches (id, filename, status, created_by, summary) VALUES ($1, $2, 'preview', $3, $4)`,
      [id, filename, actor.id, { rows: rows.length, ok, failed: rows.length - ok }],
    );
    for (const row of stored) {
      await tx.query(
        `INSERT INTO integration.import_rows (id, batch_id, row_no, raw, errors) VALUES ($1, $2, $3, $4, $5)`,
        [randomUUID(), id, row.row, row.raw, JSON.stringify(row.errors)],
      );
    }
    return { id, rows: stored, summary: { rows: rows.length, ok, failed: rows.length - ok } };
  });
}

export async function commitCsv(actor: Actor, importId: string) {
  assertPermission(actor, 'work_orders.create');
  return withTx(async (tx) => {
    const batch = await one<{ status: string }>(tx, 'SELECT status FROM integration.import_batches WHERE id = $1 FOR UPDATE', [importId]);
    if (!batch) throw new AppError(404, 'NOT_FOUND', 'Import was not found');
    if (batch.status !== 'preview') throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Import is not a preview');
    const rows = await many<{ row_no: number; raw: Record<string, string>; errors: string[] }>(
      tx,
      'SELECT row_no, raw, errors FROM integration.import_rows WHERE batch_id = $1 ORDER BY row_no',
      [importId],
    );
    const created = [];
    for (const row of rows) {
      const errors = Array.isArray(row.errors) ? row.errors : typeof row.errors === 'string' ? (JSON.parse(row.errors) as string[]) : [];
      if (errors.length > 0) continue;
      const result = await createOrUpdate(tx, actor, {
        source: 'csv',
        externalRef: row.raw.externalRef,
        productCode: row.raw.productCode ?? '',
        factoryCode: row.raw.factoryCode ?? '',
        qty: row.raw.qty ?? '0',
        uom: row.raw.uom ?? '',
        dueDate: row.raw.dueDate,
        lines: row.raw.materialCode
          ? [{ materialCode: row.raw.materialCode, qty: row.raw.materialQty || row.raw.qty || '0', uom: row.raw.materialUom || row.raw.uom || 'KG', direction: 'input' }]
          : [],
      });
      created.push(result);
      await tx.query('UPDATE integration.import_rows SET work_order_id = $1 WHERE batch_id = $2 AND row_no = $3', [
        result.id,
        importId,
        row.row_no,
      ]);
    }
    await tx.query(`UPDATE integration.import_batches SET status = 'committed' WHERE id = $1`, [importId]);
    return { id: importId, created };
  });
}

export async function decideChangeRequest(actor: Actor, changeId: string, decision: 'approve' | 'reject') {
  assertPermission(actor, 'work_orders.change');
  return withTx(async (tx) => {
    const change = await one<{ id: string; work_order_id: string; payload: WorkOrderInput; status: string }>(
      tx,
      'SELECT * FROM core.work_order_change_requests WHERE id = $1 FOR UPDATE',
      [changeId],
    );
    if (!change || change.status !== 'pending') throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Change request is not pending');
    if (decision === 'approve') {
      const payload = change.payload;
      await tx.query('UPDATE core.work_orders SET qty = $2, fingerprint = $3 WHERE id = $1 AND status <> $4', [
        change.work_order_id,
        payload.qty,
        workOrderFingerprint(payload),
        'closed',
      ]);
    }
    await tx.query('UPDATE core.work_order_change_requests SET status = $2 WHERE id = $1', [changeId, decision === 'approve' ? 'approved' : 'rejected']);
    return { id: changeId, status: decision === 'approve' ? 'approved' : 'rejected' };
  });
}

void z;
