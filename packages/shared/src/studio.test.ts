import { describe, expect, it } from 'vitest';
import {
  formatSequence,
  incompatibleFieldChanges,
  simulateFlow,
  splitBatchQty,
  validateStudioDocument,
  type StudioDocument,
} from './studio.js';

const doc = (): StudioDocument => ({
  layout: {
    shopfloor: { nodes: [{ workstationCode: 'CUT', x: 10, y: 20 }] },
    workstations: { CUT: { machines: [{ machineCode: 'CUT-01', x: 1, y: 2, capabilities: ['shear'] }] } },
  },
  flow: {
    nodes: [
      { id: 'cut', kind: 'workstation', name: 'Cut', workstationCode: 'CUT', x: 0, y: 0 },
      { id: 'qc', kind: 'qc', name: 'QC', workstationCode: 'QC1', x: 100, y: 0 },
      { id: 'done', kind: 'endpoint', name: 'Done', x: 200, y: 0 },
    ],
    edges: [
      { id: 'e1', from: 'cut', to: 'qc', kind: 'forward', receiptMode: 'automatic' },
      { id: 'e2', from: 'qc', to: 'done', kind: 'forward', receiptMode: 'acceptance' },
      { id: 'e3', from: 'qc', to: 'cut', kind: 'rework', receiptMode: 'acceptance', maxLoops: 2 },
    ],
  },
  workstations: {
    CUT: {
      inputs: [{ materialCode: 'COIL', qty: '1', uom: 'KG', locationCode: 'CUT-IN', enabled: true }],
      outputs: [{ materialCode: 'BLANK', qty: '1', uom: 'KG', locationCode: 'CUT-OUT', enabled: true }],
      form: {
        fields: [
          { id: 'weight', key: 'weight', label: 'Weight', type: 'decimal', record: true, required: true, uom: 'KG' },
        ],
      },
      buttons: [{ id: 'produce', action: 'produce', label: 'Produce', rules: [] }],
    },
  },
  overrides: {},
});

describe('studio document', () => {
  it('accepts a connected flow and rejects a removed recorded field', () => {
    const first = validateStudioDocument(doc());
    expect(first.issues.filter((issue) => issue.level === 'error')).toEqual([]);
    const next = doc();
    next.workstations.CUT!.form.fields[0]!.type = 'text';
    const issues = incompatibleFieldChanges(first.document!, next);
    expect(issues.some((issue) => issue.path === 'fields.weight')).toBe(true);
  });

  it('simulates quantities through joins and flags unbounded rework', () => {
    const valid = doc();
    const run = simulateFlow(valid, '10');
    expect(run.steps.map((step) => step.nodeId)).toEqual(['cut', 'qc', 'done']);
    valid.flow.edges.find((edge) => edge.id === 'e3')!.maxLoops = undefined;
    const broken = simulateFlow(valid, '10');
    expect(broken.issues.some((issue) => issue.message.includes('Unbounded'))).toBe(true);
  });

  it('formats batch numbers and splits quantities', () => {
    expect(formatSequence('{FAC}{YY}{SEQ:5}', 12, { FAC: 'F1', YY: '26' })).toBe('F12600012');
    expect(splitBatchQty('25', '10')).toEqual(['10', '10', '5']);
  });
});
