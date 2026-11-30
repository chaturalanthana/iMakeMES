import { ALL_PERMISSIONS, ROLE_PERMISSIONS, type RoleKey, type StudioDocument } from '@imake/shared';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { hashSecret, type Actor } from './services/auth.js';
import {
  createDevice,
  createFactory,
  createLocation,
  createMachine,
  createMaterial,
  createProduct,
  createProductGroup,
  createShopfloor,
  createWorkstation,
} from './services/masters.js';
import { assignMachine, intakeWorkOrder, releaseWorkOrder } from './services/orders.js';
import { postEventOnline } from './services/execution.js';
import { publishVersion, reviewVersion, saveDraft, submitDraft } from './services/studio.js';

const ROLE_NAMES: Record<RoleKey, string> = {
  administrator: 'Administrator',
  planner: 'Planner',
  supervisor: 'Supervisor',
  operator: 'Operator',
  qc: 'QC',
  maintenance: 'Maintenance',
  integration: 'Integration',
};

export async function seedSecurity(client: PoolClient) {
  const roleIds = new Map<RoleKey, string>();
  for (const key of Object.keys(ROLE_PERMISSIONS) as RoleKey[]) {
    const id = randomUUID();
    roleIds.set(key, id);
    await client.query('INSERT INTO core.roles (id, key, name) VALUES ($1, $2, $3) ON CONFLICT (key) DO NOTHING', [id, key, ROLE_NAMES[key]]);
    const stored = await client.query<{ id: string }>('SELECT id FROM core.roles WHERE key = $1', [key]);
    const roleId = stored.rows[0]?.id ?? id;
    roleIds.set(key, roleId);
    for (const permission of ROLE_PERMISSIONS[key]) {
      await client.query('INSERT INTO core.role_permissions (role_id, permission) VALUES ($1, $2) ON CONFLICT DO NOTHING', [roleId, permission]);
    }
  }
  const adminRole = roleIds.get('administrator')!;
  const operatorRole = roleIds.get('operator')!;
  const supervisorRole = roleIds.get('supervisor')!;
  await client.query(
    `INSERT INTO core.approval_limits (id, role_id, action, max_quantity)
     SELECT $1, $2, 'SCRAP', 5 WHERE NOT EXISTS (SELECT 1 FROM core.approval_limits WHERE role_id = $2 AND action = 'SCRAP')`,
    [randomUUID(), operatorRole],
  );
  await client.query(
    `INSERT INTO core.approval_limits (id, role_id, action, max_quantity)
     SELECT $1, $2, 'SCRAP', 100000 WHERE NOT EXISTS (SELECT 1 FROM core.approval_limits WHERE role_id = $2 AND action = 'SCRAP')`,
    [randomUUID(), supervisorRole],
  );
  await client.query(
    `INSERT INTO core.approval_limits (id, role_id, action, max_quantity)
     SELECT $1, $2, 'SCRAP', 100000 WHERE NOT EXISTS (SELECT 1 FROM core.approval_limits WHERE role_id = $2 AND action = 'SCRAP')`,
    [randomUUID(), adminRole],
  );
  await ensureUser(client, 'admin@imake.local', 'Admin', 'ChangeMe123!', null, adminRole);
  await ensureUser(client, 'planner@imake.local', 'Planner', 'Planner123!', null, roleIds.get('planner')!);
  await ensureUser(client, 'supervisor@imake.local', 'Supervisor', 'Supervisor123!', '2468', supervisorRole);
  await ensureUser(client, 'operator@imake.local', 'Operator', 'Operator123!', '1234', operatorRole);
  await ensureUser(client, 'qc@imake.local', 'QC', 'Quality123!', '1256', roleIds.get('qc')!);
  await ensureUser(client, 'maintenance@imake.local', 'Maintenance', 'Maintain123!', null, roleIds.get('maintenance')!);
}

async function ensureUser(client: PoolClient, email: string, name: string, password: string, pin: string | null, roleId: string) {
  const existing = await client.query<{ id: string }>('SELECT id FROM core.users WHERE email = $1', [email]);
  const id = existing.rows[0]?.id ?? randomUUID();
  if (!existing.rows[0]) {
    await client.query(
      'INSERT INTO core.users (id, email, name, password_hash, pin_hash) VALUES ($1, $2, $3, $4, $5)',
      [id, email, name, await hashSecret(password), pin ? await hashSecret(pin) : null],
    );
    await client.query(
      `INSERT INTO core.role_assignments (id, user_id, role_id, scope_type, scope_id) VALUES ($1, $2, $3, 'global', NULL)`,
      [randomUUID(), id, roleId],
    );
  }
}

function demoDocument(): StudioDocument {
  const station = (materialIn: string, materialOut: string, locationIn: string, locationOut: string, actions: StudioDocument['workstations'][string]['buttons']) => ({
    inputs: [{ materialCode: materialIn, qty: '1', uom: 'KG', locationCode: locationIn, enabled: true }],
    outputs: [{ materialCode: materialOut, qty: '1', uom: 'KG', locationCode: locationOut, enabled: true }],
    form: {
      fields: [{ id: 'weight', key: 'weight', label: 'Weight', type: 'decimal' as const, record: true, required: true, uom: 'KG' }],
    },
    buttons: actions,
  });
  return {
    layout: {
      shopfloor: {
        nodes: [
          { workstationCode: 'CUT', x: 48, y: 72 },
          { workstationCode: 'FORM', x: 280, y: 72 },
          { workstationCode: 'QC', x: 512, y: 72 },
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
          rules: [{ id: 'cap', message: 'Quantity is above the limit', expr: { op: 'le', args: [{ op: 'ref', field: 'quantity' }, { op: 'lit', value: '100' }] } }],
        },
      ]),
      FORM: {
        ...station('BLANK', 'PANEL-RM', 'FORM-IN', 'FORM-OUT', [
          { id: 'form_produce', action: 'produce', label: 'Produce', rules: [] },
          { id: 'form_transfer', action: 'transfer', label: 'Transfer', rules: [] },
        ]),
        form: {
          fields: [{ id: 'formed_weight', key: 'formed_weight', label: 'Formed weight', type: 'decimal' as const, record: true, required: true, uom: 'KG' }],
        },
      },
      QC: {
        inputs: [{ materialCode: 'PANEL-RM', qty: '1', uom: 'KG', locationCode: 'QC-IN', enabled: true }],
        outputs: [{ materialCode: 'PANEL-RM', qty: '1', uom: 'KG', locationCode: 'FG-STORE', enabled: true }],
        form: { fields: [{ id: 'grade', key: 'grade', label: 'Grade', type: 'choice', record: true, options: [{ value: 'A', label: 'A' }, { value: 'B', label: 'B' }, { value: 'Reject', label: 'Reject' }] }] },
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

async function actorFor(client: PoolClient, email: string): Promise<Actor> {
  const user = await client.query<{ id: string; name: string }>('SELECT id, name FROM core.users WHERE email = $1', [email]);
  const row = user.rows[0];
  if (!row) throw new Error(`Seed user ${email} is missing`);
  const permissions = await client.query<{ permission: string }>(
    `SELECT DISTINCT rp.permission FROM core.role_assignments ra JOIN core.role_permissions rp ON rp.role_id = ra.role_id WHERE ra.user_id = $1`,
    [row.id],
  );
  return {
    id: row.id,
    kind: 'user',
    name: row.name,
    permissions: permissions.rows.map((item) => item.permission),
    assignments: [{ scopeType: 'global', scopeId: null }],
  };
}

async function clearIncompletePlant(client: PoolClient) {
  await client.query(`DELETE FROM core.machine_assignments WHERE job_id IN (SELECT j.id FROM core.jobs j JOIN core.work_orders wo ON wo.id = j.work_order_id JOIN core.factories f ON f.id = wo.factory_id WHERE f.code = 'F1')`);
  await client.query(`DELETE FROM ops.job_progress WHERE job_id IN (SELECT j.id FROM core.jobs j JOIN core.work_orders wo ON wo.id = j.work_order_id JOIN core.factories f ON f.id = wo.factory_id WHERE f.code = 'F1')`);
  await client.query(`DELETE FROM core.jobs WHERE work_order_id IN (SELECT wo.id FROM core.work_orders wo JOIN core.factories f ON f.id = wo.factory_id WHERE f.code = 'F1')`);
  await client.query(`DELETE FROM core.batches WHERE work_order_id IN (SELECT wo.id FROM core.work_orders wo JOIN core.factories f ON f.id = wo.factory_id WHERE f.code = 'F1')`);
  await client.query(`DELETE FROM core.work_order_lines WHERE work_order_id IN (SELECT wo.id FROM core.work_orders wo JOIN core.factories f ON f.id = wo.factory_id WHERE f.code = 'F1')`);
  await client.query(`DELETE FROM core.work_order_change_requests WHERE work_order_id IN (SELECT wo.id FROM core.work_orders wo JOIN core.factories f ON f.id = wo.factory_id WHERE f.code = 'F1')`);
  await client.query(`DELETE FROM core.work_orders WHERE factory_id IN (SELECT id FROM core.factories WHERE code = 'F1')`);
  await client.query(`DELETE FROM studio.runtime_bundles WHERE version_id IN (SELECT id FROM studio.config_versions WHERE product_group_id IN (SELECT id FROM core.product_groups WHERE code = 'PANELS'))`);
  await client.query(`DELETE FROM studio.config_reviews WHERE version_id IN (SELECT id FROM studio.config_versions WHERE product_group_id IN (SELECT id FROM core.product_groups WHERE code = 'PANELS'))`);
  await client.query(`UPDATE core.product_groups SET published_version_id = NULL WHERE code = 'PANELS'`);
  await client.query(`DELETE FROM studio.config_versions WHERE product_group_id IN (SELECT id FROM core.product_groups WHERE code = 'PANELS')`);
  await client.query(`DELETE FROM ops.inventory_balances WHERE location_id IN (SELECT id FROM core.locations WHERE factory_id IN (SELECT id FROM core.factories WHERE code = 'F1'))`);
  await client.query(`DELETE FROM ops.machine_state WHERE machine_id IN (SELECT m.id FROM core.machines m JOIN core.workstations w ON w.id = m.workstation_id JOIN core.shopfloors s ON s.id = w.shopfloor_id JOIN core.factories f ON f.id = s.factory_id WHERE f.code = 'F1')`);
  await client.query(`DELETE FROM core.devices WHERE factory_id IN (SELECT id FROM core.factories WHERE code = 'F1')`);
  await client.query(`DELETE FROM core.locations WHERE factory_id IN (SELECT id FROM core.factories WHERE code = 'F1')`);
  await client.query(`DELETE FROM core.machines WHERE workstation_id IN (SELECT w.id FROM core.workstations w JOIN core.shopfloors s ON s.id = w.shopfloor_id JOIN core.factories f ON f.id = s.factory_id WHERE f.code = 'F1')`);
  await client.query(`DELETE FROM core.workstations WHERE shopfloor_id IN (SELECT s.id FROM core.shopfloors s JOIN core.factories f ON f.id = s.factory_id WHERE f.code = 'F1')`);
  await client.query(`DELETE FROM core.shopfloors WHERE factory_id IN (SELECT id FROM core.factories WHERE code = 'F1')`);
  await client.query(`DELETE FROM core.factories WHERE code = 'F1'`);
  await client.query(`DELETE FROM core.batch_sizing_rules WHERE product_group_id IN (SELECT id FROM core.product_groups WHERE code = 'PANELS')`);
  await client.query(`DELETE FROM core.product_group_products WHERE group_id IN (SELECT id FROM core.product_groups WHERE code = 'PANELS')`);
  await client.query(`DELETE FROM studio.config_drafts WHERE product_group_id IN (SELECT id FROM core.product_groups WHERE code = 'PANELS')`);
  await client.query(`DELETE FROM core.product_groups WHERE code = 'PANELS'`);
  await client.query(`DELETE FROM core.products WHERE code = 'PANEL'`);
  await client.query(`DELETE FROM core.materials WHERE code IN ('COIL', 'BLANK', 'PANEL-RM')`);
  return true;
}

export async function seedDemo(client: PoolClient) {
  const produced = await client.query(
    `SELECT 1 FROM ledger.production_events e JOIN core.factories f ON f.id = e.factory_id WHERE f.code = 'F1' AND e.event_type = 'PRODUCE' LIMIT 1`,
  );
  if (produced.rowCount) {
    console.log('demo plant F1 is already present');
    return;
  }
  await clearIncompletePlant(client);
  const actor = await actorFor(client, 'admin@imake.local');
  if (!actor.permissions.includes(ALL_PERMISSIONS[0])) {
    throw new Error('Admin role has no permissions');
  }
  const factory = await createFactory(actor, { code: 'F1', name: 'Colombo plant' });
  const hall = await createShopfloor(actor, { factoryId: factory.id, code: 'PRESS', name: 'Press hall' });
  const cut = await createWorkstation(actor, { shopfloorId: hall.id, code: 'CUT', name: 'Cut' });
  const form = await createWorkstation(actor, { shopfloorId: hall.id, code: 'FORM', name: 'Form' });
  const qc = await createWorkstation(actor, { shopfloorId: hall.id, code: 'QC', name: 'Inspect' });
  const shear1 = await createMachine(actor, { workstationId: cut.id, code: 'CUT-01', name: 'Shear 1', capabilities: ['shear'] });
  const shear2 = await createMachine(actor, { workstationId: cut.id, code: 'CUT-02', name: 'Shear 2', capabilities: ['shear'] });
  await createMachine(actor, { workstationId: form.id, code: 'FORM-01', name: 'Press 1', capabilities: ['press'] });
  await createMachine(actor, { workstationId: qc.id, code: 'QC-01', name: 'Gauge 1', capabilities: ['gauge'] });
  const coil = await createMaterial(actor, { code: 'COIL', name: 'Steel coil', uom: 'KG' });
  const blank = await createMaterial(actor, { code: 'BLANK', name: 'Cut blank', uom: 'KG' });
  await createMaterial(actor, { code: 'PANEL-RM', name: 'Formed panel', uom: 'KG' });
  const product = await createProduct(actor, { code: 'PANEL', name: 'Door panel', uom: 'KG', trackingMode: 'batch' });
  const group = await createProductGroup(actor, { code: 'PANELS', name: 'Door panels', productIds: [product.id], maxBatchQty: '10', uom: 'KG' });
  const cutIn = await createLocation(actor, { code: 'CUT-IN', name: 'Cut input', kind: 'input', factoryId: factory.id, workstationId: cut.id });
  await createLocation(actor, { code: 'CUT-OUT', name: 'Cut output', kind: 'output', factoryId: factory.id, workstationId: cut.id });
  await createLocation(actor, { code: 'FORM-IN', name: 'Form input', kind: 'input', factoryId: factory.id, workstationId: form.id });
  await createLocation(actor, { code: 'FORM-OUT', name: 'Form output', kind: 'output', factoryId: factory.id, workstationId: form.id });
  await createLocation(actor, { code: 'QC-IN', name: 'Inspect input', kind: 'input', factoryId: factory.id, workstationId: qc.id });
  await createLocation(actor, { code: 'FG-STORE', name: 'Finished goods', kind: 'warehouse', factoryId: factory.id });
  await createDevice(actor, { code: 'TAB-1', name: 'Cut tablet', factoryId: factory.id, workstationId: cut.id });
  await client.query(
    `INSERT INTO ops.inventory_balances (id, material_id, location_id, bucket, qty) VALUES ($1, $2, $3, 'available', 250)`,
    [randomUUID(), coil.id, cutIn.id],
  );
  const draft = await saveDraft(actor, group.id, demoDocument());
  const version = await submitDraft(actor, draft.id);
  await reviewVersion(actor, version.id, 'approve', 'Seeded published flow');
  await publishVersion(actor, version.id);
  await intakeWorkOrder(actor, {
    source: 'manual',
    productCode: 'PANEL',
    factoryCode: 'F1',
    qty: '8',
    uom: 'KG',
    dueDate: '2026-12-01',
    lines: [{ materialCode: 'COIL', qty: '8', uom: 'KG', direction: 'input' }],
  });
  const released = await intakeWorkOrder(actor, {
    source: 'erp',
    externalRef: 'SO-1001',
    productCode: 'PANEL',
    factoryCode: 'F1',
    qty: '25',
    uom: 'KG',
    dueDate: '2026-11-27',
    lines: [{ materialCode: 'COIL', qty: '25', uom: 'KG', direction: 'input' }],
  });
  const execution = await releaseWorkOrder(actor, released.id);
  const cutJob = execution.jobIds[0];
  const formJob = execution.jobIds[1];
  if (!cutJob || !formJob) throw new Error('Release did not create the cut and form jobs');
  await assignMachine(actor, cutJob, shear1.id);
  await assignMachine(actor, formJob, (await client.query<{ id: string }>('SELECT id FROM core.machines WHERE code = $1', ['FORM-01'])).rows[0]!.id);
  await assignMachine(actor, execution.jobIds[3]!, shear2.id);
  const batchId = execution.batchIds[0];
  await postEventOnline(actor, {
    eventId: randomUUID(),
    eventType: 'JOB_START',
    occurredAt: new Date().toISOString(),
    jobId: cutJob,
    machineId: shear1.id,
  });
  const cutOut = await client.query<{ id: string }>('SELECT id FROM core.locations WHERE code = $1', ['CUT-OUT']);
  await postEventOnline(actor, {
    eventId: randomUUID(),
    eventType: 'PRODUCE',
    occurredAt: new Date().toISOString(),
    jobId: cutJob,
    machineId: shear1.id,
    materialId: blank.id,
    quantity: '6',
    uom: 'KG',
    toLocationId: cutOut.rows[0]!.id,
    batchId,
    fields: { weight: '6' },
  });
  console.log(`demo plant F1 ready, released ${released.number}, shear 1 is running`);
}

export async function resetDatabase(client: PoolClient) {
  await client.query(`TRUNCATE TABLE
    integration.webhook_deliveries, integration.outbox, integration.webhook_subscriptions, integration.import_rows, integration.import_batches, integration.clients,
    sync.attachment_chunks, sync.attachments, sync.conflicts, sync.device_cursors, sync.change_feed,
    ops.genealogy_edges, ops.transfers, ops.inventory_balances, ops.shift_summaries, ops.job_progress, ops.machine_state,
    ledger.event_receipts, ledger.production_events,
    studio.runtime_bundles, studio.templates, studio.config_reviews, studio.field_column_map, studio.field_catalog, studio.config_drafts,
    core.offline_policies, core.idempotency_keys, core.audit_log, core.material_reservations, core.machine_leases, core.machine_assignments,
    core.jobs, core.pieces, core.batches, core.work_order_change_requests, core.work_order_lines, core.work_orders,
    core.batch_sizing_rules, core.product_group_products, core.product_groups, core.devices, core.locations, core.products, core.materials,
    core.machines, core.workstations, core.shopfloors, core.factories, core.role_assignments, core.approval_limits, core.role_permissions, core.roles, core.users
    RESTART IDENTITY CASCADE`);
  await client.query(`UPDATE core.number_sequences SET next_value = 1`);
  await client.query(`DELETE FROM studio.config_versions`);
  await seedSecurity(client);
}
