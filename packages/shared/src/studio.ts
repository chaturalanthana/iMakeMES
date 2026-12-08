import { z } from 'zod';

export const fieldTypeSchema = z.enum([
  'text',
  'numeric',
  'decimal',
  'choice',
  'datetime',
  'scan',
  'photo',
  'signature',
  'calculated',
  'caption',
  'image',
  'line',
]);
export type FieldType = z.infer<typeof fieldTypeSchema>;

export const buttonActionSchema = z.enum([
  'start',
  'pause',
  'consume',
  'produce',
  'transfer',
  'accept',
  'hold',
  'release',
  'complete',
]);

const qty = z.string().regex(/^\d+(\.\d+)?$/, 'Quantity must be a decimal string');

export const ruleExprSchema: z.ZodType<RuleExpr> = z.lazy(() =>
  z.object({
    op: z.string().min(1).max(32),
    field: z.string().min(1).max(64).optional(),
    value: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional(),
    args: z.array(ruleExprSchema).max(32).optional(),
  }),
);

export type RuleExpr = {
  op: string;
  field?: string;
  value?: string | number | boolean | null;
  args?: RuleExpr[];
};

const fieldSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/, 'Field id must be a stable slug'),
  key: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/),
  label: z.string().min(1).max(120),
  type: fieldTypeSchema,
  required: z.boolean().optional(),
  uom: z.string().max(16).optional(),
  min: qty.optional(),
  max: qty.optional(),
  options: z
    .array(
      z.object({
        value: z.string().min(1).max(64),
        label: z.string().min(1).max(120),
        when: ruleExprSchema.optional(),
      }),
    )
    .optional(),
  /** Global dataset whose items are this choice field's selections. */
  datasetCode: z.string().trim().min(1).max(40).optional(),
  /** Free position on the form board, as percentages of the screen. */
  layout: z
    .object({
      x: z.number().min(0).max(100).optional(),
      y: z.number().min(0).max(100).optional(),
      w: z.number().min(1).max(100).optional(),
      h: z.number().min(1).max(100).optional(),
      span: z.union([z.literal(6), z.literal(12)]).optional(),
      row: z.number().int().min(0).optional(),
      col: z.union([z.literal(0), z.literal(6)]).optional(),
    })
    .optional(),
  visibleWhen: ruleExprSchema.optional(),
  formula: ruleExprSchema.optional(),
  record: z.boolean().default(true),
  /** Display text, or an image URL, for caption and image elements. */
  content: z.string().max(2000).optional(),
});

const materialLineSchema = z.object({
  materialCode: z.string().min(1).max(40),
  qty: qty,
  uom: z.string().min(1).max(16),
  locationCode: z.string().min(1).max(40),
  enabled: z.boolean().default(true),
});

const buttonSchema = z.object({
  id: z.string().min(1).max(40),
  action: buttonActionSchema,
  label: z.string().min(1).max(40),
  rules: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        message: z.string().min(1).max(200),
        expr: ruleExprSchema,
      }),
    )
    .default([]),
});

const workstationSchema = z.object({
  inputs: z.array(materialLineSchema).default([]),
  outputs: z.array(materialLineSchema).default([]),
  form: z.object({ fields: z.array(fieldSchema).default([]) }).default({ fields: [] }),
  buttons: z.array(buttonSchema).default([]),
  instructions: z.string().max(4000).optional(),
  qc: z
    .object({
      samplingPercent: qty.optional(),
      holdOnFail: z.boolean().default(true),
      grades: z.array(z.string().min(1).max(20)).default(['A', 'B', 'C', 'Reject']),
    })
    .optional(),
});

export const studioDocumentSchema = z.object({
  layout: z.object({
    shopfloor: z.object({
      nodes: z.array(
        z.object({
          workstationCode: z.string().min(1),
          x: z.number(),
          y: z.number(),
        }),
      ),
    }),
    workstations: z.record(
      z.object({
        machines: z.array(
          z.object({
            machineCode: z.string().min(1),
            x: z.number(),
            y: z.number(),
            capabilities: z.array(z.string()).default([]),
            setupMinutes: z.number().int().nonnegative().optional(),
          }),
        ),
      }),
    ),
  }),
  flow: z.object({
    nodes: z.array(
      z.object({
        id: z.string().min(1).max(40),
        kind: z.enum(['workstation', 'qc', 'endpoint']),
        name: z.string().min(1).max(80),
        workstationCode: z.string().min(1).max(40).optional(),
        x: z.number().default(0),
        y: z.number().default(0),
      }),
    ),
    edges: z.array(
      z.object({
        id: z.string().min(1).max(40),
        from: z.string().min(1),
        to: z.string().min(1),
        kind: z.enum(['forward', 'branch', 'rework']),
        receiptMode: z.enum(['automatic', 'acceptance']),
        maxLoops: z.number().int().positive().optional(),
        ratio: qty.optional(),
      }),
    ),
  }),
  workstations: z.record(workstationSchema),
  overrides: z
    .record(
      z.object({
        workstations: z
          .record(
            z.object({
              inputs: z.record(z.object({ qty: qty.optional(), enabled: z.boolean().optional() })).optional(),
              outputs: z.record(z.object({ qty: qty.optional(), enabled: z.boolean().optional() })).optional(),
              tolerances: z.record(z.object({ min: qty.optional(), max: qty.optional() })).optional(),
            }),
          )
          .optional(),
      }),
    )
    .default({}),
});

export type StudioDocument = z.infer<typeof studioDocumentSchema>;
export type StudioField = z.infer<typeof fieldSchema>;

const SQL_TYPE: Record<FieldType, 'text' | 'num' | 'dec' | 'ts'> = {
  text: 'text',
  numeric: 'num',
  decimal: 'dec',
  choice: 'text',
  datetime: 'ts',
  scan: 'text',
  photo: 'text',
  signature: 'text',
  calculated: 'dec',
  caption: 'text',
  image: 'text',
  line: 'text',
};

export function ledgerColumnName(field: { key: string; type: FieldType }): string {
  return `f_${SQL_TYPE[field.type]}_${field.key}`;
}

export type StudioIssue = { level: 'error' | 'warning'; path: string; message: string };

export function validateStudioDocument(input: unknown): { document?: StudioDocument; issues: StudioIssue[] } {
  const parsed = studioDocumentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      issues: parsed.error.issues.map((issue) => ({
        level: 'error' as const,
        path: issue.path.join('.'),
        message: issue.message,
      })),
    };
  }
  const doc = parsed.data;
  const issues: StudioIssue[] = [];
  const nodeIds = new Set<string>();
  for (const node of doc.flow.nodes) {
    if (nodeIds.has(node.id)) issues.push({ level: 'error', path: `flow.nodes.${node.id}`, message: 'Duplicate node id' });
    nodeIds.add(node.id);
    if (node.kind !== 'endpoint' && !node.workstationCode) {
      issues.push({ level: 'error', path: `flow.nodes.${node.id}`, message: 'Workstation code is required' });
    }
  }
  const incoming = new Map<string, number>();
  for (const node of doc.flow.nodes) incoming.set(node.id, 0);
  const edgeIds = new Set<string>();
  for (const edge of doc.flow.edges) {
    if (edgeIds.has(edge.id)) issues.push({ level: 'error', path: `flow.edges.${edge.id}`, message: 'Duplicate edge id' });
    edgeIds.add(edge.id);
    if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) {
      issues.push({ level: 'error', path: `flow.edges.${edge.id}`, message: 'Edge references a missing node' });
      continue;
    }
    if (edge.kind !== 'rework') incoming.set(edge.to, (incoming.get(edge.to) ?? 0) + 1);
    if (edge.kind === 'rework' && (edge.maxLoops ?? 0) < 1) {
      issues.push({ level: 'error', path: `flow.edges.${edge.id}`, message: 'Rework loops need maxLoops of at least 1' });
    }
  }
  const starts = doc.flow.nodes.filter((node) => (incoming.get(node.id) ?? 0) === 0 && node.kind !== 'endpoint');
  if (starts.length !== 1) {
    issues.push({ level: 'error', path: 'flow', message: 'The flow needs exactly one start node' });
  }
  if (!doc.flow.nodes.some((node) => node.kind === 'endpoint')) {
    issues.push({ level: 'error', path: 'flow', message: 'The flow needs an endpoint' });
  }
  const fieldIds = new Set<string>();
  for (const [code, ws] of Object.entries(doc.workstations)) {
    for (const field of ws.form.fields) {
      if (fieldIds.has(field.id)) {
        issues.push({ level: 'error', path: `workstations.${code}.form.${field.id}`, message: 'Duplicate field id' });
      }
      fieldIds.add(field.id);
      if (field.type === 'calculated' && !field.formula) {
        issues.push({ level: 'error', path: `workstations.${code}.form.${field.id}`, message: 'Calculated fields need a formula' });
      }
      if (field.type === 'choice' && (field.options?.length ?? 0) === 0) {
        issues.push({ level: 'error', path: `workstations.${code}.form.${field.id}`, message: 'Choice fields need options' });
      }
      if (field.record && !/^[a-z][a-z0-9_]{1,40}$/.test(field.key)) {
        issues.push({ level: 'error', path: `workstations.${code}.form.${field.id}`, message: 'Recorded fields need a ledger key' });
      }
    }
  }
  for (const [productId, override] of Object.entries(doc.overrides)) {
    const raw = override as Record<string, unknown>;
    for (const key of Object.keys(raw)) {
      if (key !== 'workstations') {
        issues.push({
          level: 'error',
          path: `overrides.${productId}.${key}`,
          message: 'Overrides may only change quantities, enabled flags, and tolerances',
        });
      }
    }
  }
  return { document: issues.some((issue) => issue.level === 'error') ? undefined : doc, issues };
}

export type SimulationStep = { nodeId: string; qty: string; kind: string };

export function simulateFlow(doc: StudioDocument, startQty: string): { steps: SimulationStep[]; issues: StudioIssue[] } {
  const issues: StudioIssue[] = [];
  const incoming = new Map<string, number>();
  for (const node of doc.flow.nodes) incoming.set(node.id, 0);
  for (const edge of doc.flow.edges) {
    if (edge.kind !== 'rework') incoming.set(edge.to, (incoming.get(edge.to) ?? 0) + 1);
  }
  const pending = new Map(incoming);
  const qtyAt = new Map<string, number>();
  const start = doc.flow.nodes.find((node) => (incoming.get(node.id) ?? 0) === 0 && node.kind !== 'endpoint');
  if (!start) return { steps: [], issues: [{ level: 'error', path: 'flow', message: 'No start node' }] };
  qtyAt.set(start.id, Number(startQty));
  const ready = [start.id];
  const steps: SimulationStep[] = [];
  const seen = new Set<string>();
  let guard = 0;
  while (ready.length > 0 && guard < 500) {
    guard += 1;
    const id = ready.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const node = doc.flow.nodes.find((item) => item.id === id)!;
    const qty = qtyAt.get(id) ?? 0;
    steps.push({ nodeId: id, qty: qty.toFixed(3), kind: node.kind });
    const outs = doc.flow.edges.filter((edge) => edge.from === id && edge.kind !== 'rework');
    if (outs.length === 0 && node.kind !== 'endpoint') {
      issues.push({ level: 'warning', path: `flow.nodes.${id}`, message: 'Node has no outgoing path' });
    }
    const ratioSum = outs.reduce((sum, edge) => sum + Number(edge.ratio ?? '1'), 0) || 1;
    for (const edge of outs) {
      const share = qty * (Number(edge.ratio ?? '1') / ratioSum);
      qtyAt.set(edge.to, (qtyAt.get(edge.to) ?? 0) + share);
      pending.set(edge.to, (pending.get(edge.to) ?? 1) - 1);
      if ((pending.get(edge.to) ?? 0) <= 0) ready.push(edge.to);
    }
    for (const edge of doc.flow.edges.filter((edge) => edge.from === id && edge.kind === 'rework')) {
      if ((edge.maxLoops ?? 0) < 1) {
        issues.push({ level: 'error', path: `flow.edges.${edge.id}`, message: 'Unbounded rework loop' });
      }
    }
  }
  return { steps, issues };
}

export function fieldTypeMap(doc: StudioDocument): Map<string, { id: string; key: string; type: FieldType; column: string }> {
  const map = new Map<string, { id: string; key: string; type: FieldType; column: string }>();
  for (const ws of Object.values(doc.workstations)) {
    for (const field of ws.form.fields) {
      if (!field.record) continue;
      map.set(field.id, { id: field.id, key: field.key, type: field.type, column: ledgerColumnName(field) });
    }
  }
  return map;
}

export function incompatibleFieldChanges(
  previous: StudioDocument | null,
  next: StudioDocument,
): StudioIssue[] {
  if (!previous) return [];
  const before = fieldTypeMap(previous);
  const after = fieldTypeMap(next);
  const issues: StudioIssue[] = [];
  for (const [id, prior] of before) {
    const current = after.get(id);
    if (!current) {
      issues.push({ level: 'error', path: `fields.${id}`, message: `Recorded field ${id} was removed` });
      continue;
    }
    if (current.type !== prior.type || current.column !== prior.column) {
      issues.push({
        level: 'error',
        path: `fields.${id}`,
        message: `Field ${id} changed type or ledger column (${prior.column} -> ${current.column})`,
      });
    }
  }
  for (const [id, field] of after) {
    if (!field.column) {
      issues.push({ level: 'error', path: `fields.${id}`, message: 'Recorded field has no ledger column' });
    }
  }
  return issues;
}

export function applyProductOverrides(doc: StudioDocument, productId: string): StudioDocument {
  const override = doc.overrides[productId];
  if (!override?.workstations) return doc;
  const workstations = { ...doc.workstations };
  for (const [code, patch] of Object.entries(override.workstations)) {
    const current = workstations[code];
    if (!current) continue;
    workstations[code] = {
      ...current,
      inputs: current.inputs.map((line) => {
        const linePatch = patch.inputs?.[line.materialCode];
        return linePatch ? { ...line, ...stripUndefined(linePatch) } : line;
      }),
      outputs: current.outputs.map((line) => {
        const linePatch = patch.outputs?.[line.materialCode];
        return linePatch ? { ...line, ...stripUndefined(linePatch) } : line;
      }),
    };
  }
  return { ...doc, workstations };
}

function stripUndefined<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as Partial<T>;
}

export function formatSequence(pattern: string, seq: number, tokens: { FAC: string; YY?: string }): string {
  const yy = tokens.YY ?? String(new Date().getFullYear()).slice(-2);
  return pattern
    .replaceAll('{FAC}', tokens.FAC)
    .replaceAll('{YY}', yy)
    .replace(/\{SEQ:(\d+)\}/g, (_, width: string) => String(seq).padStart(Number(width), '0'));
}

export function splitBatchQty(total: string, maxQty: string): string[] {
  const all = Number(total);
  const max = Number(maxQty);
  if (!(max > 0) || !(all > 0)) return [];
  const batches: string[] = [];
  let left = all;
  while (left > 0.0000001) {
    const take = Math.min(max, left);
    batches.push(take.toFixed(3).replace(/\.?0+$/, '') || '0');
    left = Number((left - take).toFixed(6));
  }
  return batches;
}
