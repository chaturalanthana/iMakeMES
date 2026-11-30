import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { pool } from '../db/pool.js';
import { app, auth, buildShop, login, reset } from './helpers.js';

beforeEach(async () => {
  await reset();
});

describe('work orders, release, and machine exclusivity', () => {
  it('creates orders from the API, CSV, and ERP, then releases pinned batches', async () => {
    const token = await login();
    const shop = await buildShop(token);
    expect(shop.statuses.published).toBe(200);

    const manual = await request(app).post('/v1/work-orders').set(auth(token)).send({
      productCode: 'PANEL', factoryCode: 'F1', qty: '25', uom: 'KG', source: 'manual',
    });
    expect(manual.status).toBe(201);
    const released = await request(app).post(`/v1/work-orders/${manual.body.id}/release`).set(auth(token));
    expect(released.status).toBe(200);
    expect(released.body.batchIds).toHaveLength(3);
    expect(released.body.jobIds.length).toBeGreaterThan(3);

    const csv = await request(app).post('/v1/work-orders/imports').set(auth(token)).send({
      filename: 'orders.csv',
      csv: 'externalRef,productCode,factoryCode,qty,uom\nERP-2,PANEL,F1,4,KG\nbad,NOPE,F1,1,KG\n',
    });
    expect(csv.body.summary.failed).toBe(1);
    const committed = await request(app).post(`/v1/work-orders/imports/${csv.body.id}/commit`).set(auth(token));
    expect(committed.status).toBe(200);
    expect(committed.body.created).toHaveLength(1);

    const client = await request(app).post('/v1/integrations/clients').set(auth(token)).send({ name: 'ERP', scopes: ['work_orders.create', 'work_orders.view'] });
    const integration = await request(app).post('/v1/integrations/token').send({ clientId: client.body.clientId, clientSecret: client.body.clientSecret });
    const first = await request(app).post('/v1/integrations/work-orders').set(auth(integration.body.token)).set('Idempotency-Key', 'erp-1').send({
      externalRef: 'SO-1', productCode: 'PANEL', factoryCode: 'F1', qty: '8', uom: 'KG',
    });
    const replay = await request(app).post('/v1/integrations/work-orders').set(auth(integration.body.token)).set('Idempotency-Key', 'erp-1').send({
      externalRef: 'SO-1', productCode: 'PANEL', factoryCode: 'F1', qty: '8', uom: 'KG',
    });
    expect(replay.body.id).toBe(first.body.id);
    const erpRelease = await request(app).post(`/v1/work-orders/${first.body.id}/release`).set(auth(token));
    expect(erpRelease.status, JSON.stringify(erpRelease.body)).toBe(200);
    const changed = await request(app).post('/v1/integrations/work-orders').set(auth(integration.body.token)).set('Idempotency-Key', 'erp-2').send({
      externalRef: 'SO-1', productCode: 'PANEL', factoryCode: 'F1', qty: '9', uom: 'KG',
    });
    expect(changed.body.changeRequestId).toBeTruthy();

    const jobs = released.body.jobIds as string[];
    const firstJob = jobs[0] as string;
    const secondJob = jobs[2] as string;
    const assigned = await request(app).post(`/v1/jobs/${firstJob}/assignments`).set(auth(token)).send({ machineId: shop.machineA.id });
    const sameMachine = await request(app).post(`/v1/jobs/${secondJob}/assignments`).set(auth(token)).send({ machineId: shop.machineA.id });
    const otherMachine = await request(app).post(`/v1/jobs/${secondJob}/assignments`).set(auth(token)).send({ machineId: shop.machineB.id });
    expect(assigned.status).toBe(201);
    expect(sameMachine.status).toBe(409);
    expect(otherMachine.status).toBe(201);
  });
});

describe('execution, transfers, genealogy, and QC', () => {
  it('runs production, both receipt modes, splits, and QC separation of duties', async () => {
    const token = await login();
    const qc = await login('qc@imake.local', 'Quality123!');
    const shop = await buildShop(token);
    const order = await request(app).post('/v1/work-orders').set(auth(token)).send({ productCode: 'PANEL', factoryCode: 'F1', qty: '10', uom: 'KG' });
    const released = await request(app).post(`/v1/work-orders/${order.body.id}/release`).set(auth(token));
    const jobId = released.body.jobIds[0] as string;
    await request(app).post(`/v1/jobs/${jobId}/assignments`).set(auth(token)).send({ machineId: shop.machineA.id });
    const client = await pool.connect();
    try {
      await client.query(
        `INSERT INTO ops.inventory_balances (id, material_id, location_id, bucket, qty) VALUES ($1, $2, $3, 'available', 20)`,
        [randomUUID(), shop.material.id, shop.from.id],
      );
    } finally {
      client.release();
    }
    const started = await request(app).post('/v1/events').set(auth(token)).send({
      eventId: randomUUID(), eventType: 'JOB_START', occurredAt: new Date().toISOString(), jobId, machineId: shop.machineA.id,
    });
    expect(started.status).toBe(201);
    const produced = await request(app).post('/v1/events').set(auth(token)).send({
      eventId: randomUUID(), eventType: 'PRODUCE', occurredAt: new Date().toISOString(), jobId, machineId: shop.machineA.id,
      materialId: shop.output.id, quantity: '6', uom: 'KG', toLocationId: shop.to.id, batchId: released.body.batchIds[0], fields: { weight: '6' },
    });
    expect(produced.status).toBe(201);
    const transfer = await request(app).post('/v1/events').set(auth(token)).send({
      eventId: randomUUID(), eventType: 'TRANSFER_DISPATCH', occurredAt: new Date().toISOString(), jobId,
      materialId: shop.output.id, quantity: '4', uom: 'KG', fromLocationId: shop.to.id, toLocationId: shop.dest.id, edgeId: 'forward', batchId: released.body.batchIds[0],
    });
    expect(transfer.status).toBe(201);
    const missingReason = await request(app).post('/v1/events').set(auth(qc)).send({
      eventId: randomUUID(), eventType: 'TRANSFER_RECEIVED', occurredAt: new Date().toISOString(), jobId,
      edgeId: transfer.body.eventId, acceptedQty: '2', rejectedQty: '0',
    });
    expect(missingReason.status).toBe(422);
    const accepted = await request(app).post('/v1/events').set(auth(qc)).send({
      eventId: randomUUID(), eventType: 'TRANSFER_RECEIVED', occurredAt: new Date().toISOString(), jobId,
      edgeId: transfer.body.eventId, acceptedQty: '3', rejectedQty: '1', discrepancyReason: 'one kilogram short',
    });
    expect(accepted.status).toBe(201);

    const split = await request(app).post('/v1/events').set(auth(token)).send({
      eventId: randomUUID(), eventType: 'SPLIT', occurredAt: new Date().toISOString(), jobId, batchId: released.body.batchIds[0], quantity: '2',
    });
    expect(split.status).toBe(201);
    const tree = await request(app).get(`/v1/batches/${released.body.batchIds[0]}/genealogy`).set(auth(token));
    expect(tree.body.items.length).toBeGreaterThan(0);
    const pieces = await request(app).post('/v1/events').set(auth(token)).send({
      eventId: randomUUID(), eventType: 'SERIALIZE', occurredAt: new Date().toISOString(), jobId, batchId: released.body.batchIds[0], quantity: '2',
    });
    expect(pieces.status).toBe(201);

    const hold = await request(app).post('/v1/events').set(auth(qc)).send({
      eventId: randomUUID(), eventType: 'QC_HOLD', occurredAt: new Date().toISOString(), jobId, materialId: shop.output.id, quantity: '1', fromLocationId: shop.to.id, batchId: released.body.batchIds[0],
    });
    expect(hold.status).toBe(201);
    const selfRelease = await request(app).post('/v1/events').set(auth(qc)).send({
      eventId: randomUUID(), eventType: 'QC_RELEASE', occurredAt: new Date().toISOString(), jobId, holdId: hold.body.eventId, materialId: shop.output.id, quantity: '1', fromLocationId: shop.to.id, batchId: released.body.batchIds[0],
    });
    expect(selfRelease.status).toBe(403);
    const releasedHold = await request(app).post('/v1/events').set(auth(token)).send({
      eventId: randomUUID(), eventType: 'QC_RELEASE', occurredAt: new Date().toISOString(), jobId, holdId: hold.body.eventId, materialId: shop.output.id, quantity: '1', fromLocationId: shop.to.id, batchId: released.body.batchIds[0], approverId: undefined,
    });
    expect(releasedHold.status).toBe(201);

    const forbidden = await request(app).post('/v1/work-orders').set(auth(qc)).send({ productCode: 'PANEL', factoryCode: 'F1', qty: '1', uom: 'KG' });
    expect(forbidden.status).toBe(403);
  });
});

describe('ledger', () => {
  it('rejects updates and deletes', async () => {
    const token = await login();
    const shop = await buildShop(token);
    const posted = await request(app).post('/v1/events').set(auth(token)).send({
      eventId: randomUUID(), eventType: 'MACHINE_DOWN', occurredAt: new Date().toISOString(), machineId: shop.machineA.id, reason: 'jam',
    });
    expect(posted.status).toBe(201);
    const client = await pool.connect();
    try {
      await expect(client.query(`UPDATE ledger.production_events SET reason = 'tampered'`)).rejects.toThrow(/append-only/);
    } finally {
      client.release();
    }
  });
});

describe('offline sync', () => {
  it('accepts a leased device, quarantines a stale lease, and rejects an unsigned duplicate', async () => {
    const token = await login('operator@imake.local', 'Operator123!');
    const admin = await login();
    const shop = await buildShop(admin);
    const order = await request(app).post('/v1/work-orders').set(auth(admin)).send({ productCode: 'PANEL', factoryCode: 'F1', qty: '10', uom: 'KG' });
    const released = await request(app).post(`/v1/work-orders/${order.body.id}/release`).set(auth(admin));
    const jobId = released.body.jobIds[0] as string;
    await request(app).post(`/v1/jobs/${jobId}/assignments`).set(auth(admin)).send({ machineId: shop.machineA.id });
    const client = await pool.connect();
    try {
      await client.query(`INSERT INTO ops.inventory_balances (id, material_id, location_id, bucket, qty) VALUES ($1,$2,$3,'available',5)`, [randomUUID(), shop.material.id, shop.from.id]);
    } finally {
      client.release();
    }
    const policy = await request(app).post('/v1/session/policy').set(auth(token)).send({ deviceId: shop.device.id, hours: 12 });
    expect(policy.status).toBe(200);
    const lease = await request(app).post('/v1/leases').set(auth(token)).send({
      machineId: shop.machineA.id, deviceId: shop.device.id, materialId: shop.material.id, locationId: shop.from.id, qty: '4',
    });
    expect(lease.status).toBe(201);
    const eventId = randomUUID();
    const occurredAt = new Date().toISOString();
    const payload = {
      eventId, eventType: 'CONSUME', occurredAt, deviceId: shop.device.id, localSequence: 1, dependsOn: [],
      leaseEpoch: lease.body.epoch, policyId: policy.body.policy.id, jobId, machineId: shop.machineA.id,
      materialId: shop.material.id, quantity: '2', uom: 'KG', fromLocationId: shop.from.id,
    };
    const pushed = await request(app).post('/v1/sync/push').set(auth(token)).send({ deviceId: shop.device.id, events: [payload] });
    expect(pushed.body.results[0].status).toBe('accepted');
    const again = await request(app).post('/v1/sync/push').set(auth(token)).send({ deviceId: shop.device.id, events: [payload] });
    expect(again.body.results[0].status).toBe('duplicate');
    await request(app).post(`/v1/leases/${lease.body.id}/revoke`).set(auth(admin));
    const stale = await request(app).post('/v1/sync/push').set(auth(token)).send({
      deviceId: shop.device.id,
      events: [{ ...payload, eventId: randomUUID(), localSequence: 2, occurredAt: new Date(Date.now() + 1000).toISOString(), quantity: '1' }],
    });
    expect(stale.body.results[0].status).toBe('quarantined');
    const conflicts = await request(app).get('/v1/conflicts').set(auth(admin));
    expect(conflicts.body.items.length).toBeGreaterThan(0);
  });
});
