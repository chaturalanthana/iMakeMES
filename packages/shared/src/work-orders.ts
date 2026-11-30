import { z } from 'zod';

const qty = z.string().regex(/^\d+(\.\d+)?$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const workOrderLineSchema = z.object({
  materialCode: z.string().min(1).max(40),
  qty: qty,
  uom: z.string().min(1).max(16),
  direction: z.enum(['input', 'output']).default('input'),
});

export const workOrderInputSchema = z.object({
  source: z.enum(['erp', 'csv', 'manual']),
  externalRef: z.string().trim().min(1).max(128).optional(),
  productCode: z.string().trim().min(1).max(40),
  factoryCode: z.string().trim().min(1).max(40),
  qty: qty,
  uom: z.string().trim().min(1).max(16),
  dueDate: date.optional(),
  trackingMode: z.enum(['batch', 'serialized', 'mixed']).optional(),
  lines: z.array(workOrderLineSchema).default([]),
});

export type WorkOrderInput = z.infer<typeof workOrderInputSchema>;

export function workOrderFingerprint(input: WorkOrderInput): string {
  return JSON.stringify({
    source: input.source,
    externalRef: input.externalRef ?? null,
    productCode: input.productCode,
    factoryCode: input.factoryCode,
    qty: input.qty,
    uom: input.uom,
    dueDate: input.dueDate ?? null,
    trackingMode: input.trackingMode ?? null,
    lines: input.lines,
  });
}

export const executionEventSchema = z.object({
  eventId: z.string().uuid(),
  eventType: z.enum([
    'JOB_START',
    'JOB_PAUSE',
    'CONSUME',
    'PRODUCE',
    'SCRAP',
    'TRANSFER_DISPATCH',
    'TRANSFER_RECEIVED',
    'TRANSFER_REJECTED',
    'SPLIT',
    'MERGE',
    'BATCH_TO_PIECE',
    'SERIALIZE',
    'QC_RESULT',
    'QC_HOLD',
    'QC_RELEASE',
    'QC_RETEST',
    'REWORK',
    'MACHINE_DOWN',
    'MACHINE_UP',
    'CHANGEOVER_START',
    'CHANGEOVER_END',
    'JOB_COMPLETE',
    'RESOLUTION',
  ]),
  occurredAt: z.string().datetime(),
  deviceId: z.string().uuid().optional(),
  localSequence: z.number().int().nonnegative().optional(),
  dependsOn: z.array(z.string().uuid()).default([]),
  leaseEpoch: z.number().int().nonnegative().optional(),
  policyId: z.string().uuid().optional(),
  jobId: z.string().uuid().optional(),
  machineId: z.string().uuid().optional(),
  assignmentId: z.string().uuid().optional(),
  batchId: z.string().uuid().optional(),
  pieceId: z.string().uuid().optional(),
  materialId: z.string().uuid().optional(),
  quantity: z.string().regex(/^\d+(\.\d+)?$/).optional(),
  uom: z.string().max(16).optional(),
  fromLocationId: z.string().uuid().optional(),
  toLocationId: z.string().uuid().optional(),
  edgeId: z.string().max(40).optional(),
  acceptedQty: z.string().regex(/^\d+(\.\d+)?$/).optional(),
  rejectedQty: z.string().regex(/^\d+(\.\d+)?$/).optional(),
  discrepancyReason: z.string().max(400).optional(),
  scrapReason: z.string().max(400).optional(),
  holdId: z.string().uuid().optional(),
  grade: z.string().max(20).optional(),
  qcResult: z.enum(['pass', 'fail']).optional(),
  sourceBatchIds: z.array(z.string().uuid()).optional(),
  remainingQty: z.string().regex(/^\d+(\.\d+)?$/).optional(),
  approverId: z.string().uuid().optional(),
  overrideReason: z.string().max(400).optional(),
  fields: z.record(z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
  resolutionOf: z.string().uuid().optional(),
  resolutionDecision: z.enum(['accept', 'reject', 'adjust']).optional(),
  reason: z.string().max(400).optional(),
  configVersionId: z.string().uuid().optional(),
});

export type ExecutionEventInput = z.infer<typeof executionEventSchema>;

export const syncPushSchema = z.object({
  deviceId: z.string().uuid(),
  events: z.array(executionEventSchema).min(1).max(200),
});
