import type { StudioDocument } from '@imake/shared';
import request from 'supertest';
import { createApp } from '../app.js';
import { pool } from '../db/pool.js';
import { resetDatabase } from '../seed.js';

export const app = createApp();

export async function reset() {
  const client = await pool.connect();
  try {
    await resetDatabase(client);
  } finally {
    client.release();
  }
}

export async function login(email = 'admin@imake.local', password = 'ChangeMe123!') {
  const response = await request(app).post('/v1/session').send({ email, password });
  if (response.status !== 200) throw new Error(JSON.stringify(response.body));
  return response.body.token as string;
}

export function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

export function lineDocument(): StudioDocument {
  return {
    layout: {
      shopfloor: { nodes: [{ workstationCode: 'CUT', x: 40, y: 80 }, { workstationCode: 'QC', x: 240, y: 80 }] },
      workstations: {
        CUT: { machines: [{ machineCode: 'CUT-01', x: 10, y: 10, capabilities: ['shear'] }] },
        QC: { machines: [{ machineCode: 'QC-01', x: 12, y: 12, capabilities: ['gauge'] }] },
      },
    },
    flow: {
      nodes: [
        { id: 'cut', kind: 'workstation', name: 'Cut', workstationCode: 'CUT', x: 0, y: 0 },
        { id: 'qc', kind: 'qc', name: 'Inspect', workstationCode: 'QC', x: 200, y: 0 },
        { id: 'done', kind: 'endpoint', name: 'Finished', x: 400, y: 0 },
      ],
      edges: [
        { id: 'forward', from: 'cut', to: 'qc', kind: 'forward', receiptMode: 'acceptance' },
        { id: 'auto', from: 'qc', to: 'done', kind: 'forward', receiptMode: 'automatic' },
        { id: 'rework', from: 'qc', to: 'cut', kind: 'rework', receiptMode: 'acceptance', maxLoops: 2 },
      ],
    },
    workstations: {
      CUT: {
        inputs: [{ materialCode: 'COIL', qty: '1', uom: 'KG', locationCode: 'CUT-IN', enabled: true }],
        outputs: [{ materialCode: 'BLANK', qty: '1', uom: 'KG', locationCode: 'CUT-OUT', enabled: true }],
        form: {
          fields: [{ id: 'weight', key: 'weight', label: 'Weight', type: 'decimal', record: true, required: true, uom: 'KG' }],
        },
        buttons: [
          {
            id: 'produce',
            action: 'produce',
            label: 'Produce',
            rules: [{ id: 'cap', message: 'Quantity is above the limit', expr: { op: 'le', args: [{ op: 'ref', field: 'quantity' }, { op: 'lit', value: '100' }] } }],
          },
        ],
      },
      QC: {
        inputs: [],
        outputs: [],
        form: { fields: [] },
        buttons: [
          { id: 'hold', action: 'hold', label: 'Hold', rules: [] },
          { id: 'release', action: 'release', label: 'Release', rules: [] },
        ],
        qc: { holdOnFail: true, grades: ['A', 'B', 'Reject'] },
      },
    },
    overrides: {},
  };
}

export async function buildShop(token: string) {
  const factory = await request(app).post('/v1/factories').set(auth(token)).send({ code: 'F1', name: 'Plant 1' });
  const shopfloor = await request(app).post('/v1/shopfloors').set(auth(token)).send({ factoryId: factory.body.id, code: 'SF1', name: 'Hall' });
  const cut = await request(app).post('/v1/workstations').set(auth(token)).send({ shopfloorId: shopfloor.body.id, code: 'CUT', name: 'Cut' });
  const qc = await request(app).post('/v1/workstations').set(auth(token)).send({ shopfloorId: shopfloor.body.id, code: 'QC', name: 'QC' });
  const machineA = await request(app).post('/v1/machines').set(auth(token)).send({ workstationId: cut.body.id, code: 'CUT-01', name: 'Shear 1' });
  const machineB = await request(app).post('/v1/machines').set(auth(token)).send({ workstationId: cut.body.id, code: 'CUT-02', name: 'Shear 2' });
  const machineQ = await request(app).post('/v1/machines').set(auth(token)).send({ workstationId: qc.body.id, code: 'QC-01', name: 'Gauge' });
  const material = await request(app).post('/v1/materials').set(auth(token)).send({ code: 'COIL', name: 'Coil', uom: 'KG' });
  const output = await request(app).post('/v1/materials').set(auth(token)).send({ code: 'BLANK', name: 'Blank', uom: 'KG' });
  const product = await request(app).post('/v1/products').set(auth(token)).send({ code: 'PANEL', name: 'Panel', uom: 'KG', trackingMode: 'batch' });
  const group = await request(app).post('/v1/product-groups').set(auth(token)).send({ code: 'PANELS', name: 'Panels', productIds: [product.body.id], maxBatchQty: '10', uom: 'KG' });
  const from = await request(app).post('/v1/locations').set(auth(token)).send({ code: 'CUT-IN', name: 'Cut in', kind: 'input', factoryId: factory.body.id, workstationId: cut.body.id });
  const to = await request(app).post('/v1/locations').set(auth(token)).send({ code: 'CUT-OUT', name: 'Cut out', kind: 'output', factoryId: factory.body.id, workstationId: cut.body.id });
  const dest = await request(app).post('/v1/locations').set(auth(token)).send({ code: 'QC-IN', name: 'QC in', kind: 'input', factoryId: factory.body.id, workstationId: qc.body.id });
  const device = await request(app).post('/v1/devices').set(auth(token)).send({ code: 'TAB-1', name: 'Tablet', factoryId: factory.body.id, workstationId: cut.body.id });
  const draft = await request(app).post('/v1/studio/drafts').set(auth(token)).send({ productGroupId: group.body.id, document: lineDocument() });
  const version = await request(app).post(`/v1/studio/drafts/${draft.body.id}/submit`).set(auth(token));
  await request(app).post(`/v1/studio/versions/${version.body.id}/review`).set(auth(token)).send({ decision: 'approve' });
  const published = await request(app).post(`/v1/studio/versions/${version.body.id}/publish`).set(auth(token));
  return {
    factory: factory.body,
    cut: cut.body,
    qc: qc.body,
    machineA: machineA.body,
    machineB: machineB.body,
    machineQ: machineQ.body,
    material: material.body,
    output: output.body,
    product: product.body,
    group: group.body,
    from: from.body,
    to: to.body,
    dest: dest.body,
    device: device.body,
    version: version.body,
    published: published.body,
    statuses: { factory: factory.status, draft: draft.status, version: version.status, published: published.status },
  };
}
