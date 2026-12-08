import type { RuleExpr, StudioDocument, StudioField } from '@imake/shared';

export type StudioView = 'shopfloor' | 'flow' | 'workstation' | 'overrides' | 'templates' | 'simulate';

export type Selection =
  | { kind: 'none' }
  | { kind: 'flow-node'; id: string }
  | { kind: 'flow-edge'; id: string }
  | { kind: 'shop-node'; workstationCode: string }
  | { kind: 'machine'; workstationCode: string; machineCode: string }
  | { kind: 'field'; workstationCode: string; fieldId: string }
  | { kind: 'button'; workstationCode: string; buttonId: string };

export type ProductGroupOption = {
  id: string;
  code: string;
  name: string;
  publishedVersionId: string | null;
  products: { id: string; code: string; name: string }[];
};

export function emptyWorkstation(): StudioDocument['workstations'][string] {
  return {
    inputs: [],
    outputs: [],
    form: { fields: [] },
    buttons: [{ id: 'produce', action: 'produce', label: 'Produce', rules: [] }],
  };
}

export function emptyDocument(): StudioDocument {
  return {
    layout: { shopfloor: { nodes: [] }, workstations: {} },
    flow: { nodes: [], edges: [] },
    workstations: {},
    overrides: {},
  };
}

export function panelsTemplate(): StudioDocument {
  const station = (
    inCode: string,
    outCode: string,
    inLoc: string,
    outLoc: string,
    buttons: StudioDocument['workstations'][string]['buttons'],
  ): StudioDocument['workstations'][string] => ({
    inputs: [{ materialCode: inCode, qty: '1', uom: 'KG', locationCode: inLoc, enabled: true }],
    outputs: [{ materialCode: outCode, qty: '1', uom: 'KG', locationCode: outLoc, enabled: true }],
    form: {
      fields: [
        {
          id: 'quantity',
          key: 'quantity',
          label: 'Quantity',
          type: 'decimal',
          record: true,
          required: true,
          uom: 'KG',
        },
      ],
    },
    buttons,
  });

  return {
    layout: {
      shopfloor: {
        nodes: [
          { workstationCode: 'CUT', x: 40, y: 80 },
          { workstationCode: 'FORM', x: 280, y: 80 },
          { workstationCode: 'QC', x: 520, y: 80 },
        ],
      },
      workstations: {
        CUT: {
          machines: [
            { machineCode: 'CUT-01', x: 24, y: 24, capabilities: ['shear'] },
            { machineCode: 'CUT-02', x: 140, y: 24, capabilities: ['shear'] },
          ],
        },
        FORM: { machines: [{ machineCode: 'FORM-01', x: 24, y: 24, capabilities: ['press'] }] },
        QC: { machines: [{ machineCode: 'QC-01', x: 24, y: 24, capabilities: ['gauge'] }] },
      },
    },
    flow: {
      nodes: [
        { id: 'cut', kind: 'workstation', name: 'Cut', workstationCode: 'CUT', x: 40, y: 80 },
        { id: 'form', kind: 'workstation', name: 'Form', workstationCode: 'FORM', x: 280, y: 80 },
        { id: 'qc', kind: 'qc', name: 'Inspect', workstationCode: 'QC', x: 520, y: 80 },
        { id: 'done', kind: 'endpoint', name: 'Finished goods', x: 760, y: 80 },
      ],
      edges: [
        { id: 'cut_form', from: 'cut', to: 'form', kind: 'forward', receiptMode: 'automatic' },
        { id: 'form_qc', from: 'form', to: 'qc', kind: 'forward', receiptMode: 'acceptance' },
        { id: 'qc_done', from: 'qc', to: 'done', kind: 'forward', receiptMode: 'automatic' },
        { id: 'qc_rework', from: 'qc', to: 'form', kind: 'rework', receiptMode: 'acceptance', maxLoops: 2 },
      ],
    },
    workstations: {
      CUT: station('COIL', 'BLANK', 'CUT-IN', 'CUT-OUT', [
        { id: 'start', action: 'start', label: 'Start', rules: [] },
        { id: 'consume', action: 'consume', label: 'Consume', rules: [] },
        {
          id: 'produce',
          action: 'produce',
          label: 'Produce',
          rules: [
            {
              id: 'cap',
              message: 'Quantity is above the limit',
              expr: { op: 'le', args: [{ op: 'ref', field: 'quantity' }, { op: 'lit', value: '100' }] },
            },
          ],
        },
      ]),
      FORM: {
        ...station('BLANK', 'PANEL-RM', 'FORM-IN', 'FORM-OUT', [
          { id: 'form_produce', action: 'produce', label: 'Produce', rules: [] },
          { id: 'form_transfer', action: 'transfer', label: 'Transfer', rules: [] },
        ]),
        form: {
          fields: [
            {
              id: 'formed_weight',
              key: 'formed_weight',
              label: 'Formed weight',
              type: 'decimal',
              record: true,
              required: true,
              uom: 'KG',
            },
          ],
        },
      },
      QC: {
        inputs: [{ materialCode: 'PANEL-RM', qty: '1', uom: 'KG', locationCode: 'QC-IN', enabled: true }],
        outputs: [{ materialCode: 'PANEL-RM', qty: '1', uom: 'KG', locationCode: 'FG-STORE', enabled: true }],
        form: {
          fields: [
            {
              id: 'grade',
              key: 'grade',
              label: 'Grade',
              type: 'choice',
              record: true,
              options: [
                { value: 'A', label: 'A' },
                { value: 'B', label: 'B' },
                { value: 'Reject', label: 'Reject' },
              ],
            },
          ],
        },
        buttons: [
          { id: 'hold', action: 'hold', label: 'Hold', rules: [] },
          { id: 'release', action: 'release', label: 'Release', rules: [] },
          { id: 'accept', action: 'accept', label: 'Accept', rules: [] },
        ],
        qc: { holdOnFail: true, grades: ['A', 'B', 'Reject'] },
      },
    },
    overrides: {},
  };
}

export function cloneDocument(document: StudioDocument): StudioDocument {
  return structuredClone(document);
}

export function ensureWorkstation(document: StudioDocument, code: string): StudioDocument {
  if (document.workstations[code]) return document;
  const next = cloneDocument(document);
  next.workstations[code] = emptyWorkstation();
  if (!next.layout.workstations[code]) next.layout.workstations[code] = { machines: [] };
  if (!next.layout.shopfloor.nodes.some((node) => node.workstationCode === code)) {
    next.layout.shopfloor.nodes.push({
      workstationCode: code,
      x: 40 + next.layout.shopfloor.nodes.length * 200,
      y: 80,
    });
  }
  return next;
}

export function newField(index: number): StudioField {
  const key = `field_${index}`;
  return { id: key, key, label: `Field ${index}`, type: 'text', record: true, required: false };
}

export function slugify(value: string, fallback: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  if (/^[a-z][a-z0-9_]{1,40}$/.test(slug)) return slug;
  return fallback;
}

export const FIELD_TYPES = [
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
] as const;

export const BUTTON_ACTIONS = [
  'start',
  'pause',
  'consume',
  'produce',
  'transfer',
  'accept',
  'hold',
  'release',
  'complete',
] as const;

export const RULE_OPS = [
  'lit',
  'ref',
  'add',
  'sub',
  'mul',
  'div',
  'neg',
  'round',
  'min',
  'max',
  'eq',
  'ne',
  'lt',
  'le',
  'gt',
  'ge',
  'and',
  'or',
  'not',
  'if',
  'in',
  'dateDiffDays',
  'choice',
] as const;

export function defaultRule(op = 'lit'): RuleExpr {
  if (op === 'ref') return { op: 'ref', field: 'quantity' };
  if (op === 'lit') return { op: 'lit', value: '0' };
  if (op === 'not' || op === 'neg') return { op, args: [defaultRule('lit')] };
  if (op === 'and' || op === 'or' || op === 'add' || op === 'mul' || op === 'min' || op === 'max') {
    return { op, args: [defaultRule('lit'), defaultRule('lit')] };
  }
  if (op === 'if') return { op, args: [defaultRule('eq'), defaultRule('lit'), defaultRule('lit')] };
  return { op, args: [defaultRule('lit'), defaultRule('lit')] };
}
