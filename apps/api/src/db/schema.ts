import { sql } from 'drizzle-orm';
import { bigint, boolean, date, jsonb, numeric, pgSchema, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const core = pgSchema('core');

export const users = core.table('users', {
  id: uuid('id').primaryKey(),
  email: text('email').notNull(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  pinHash: text('pin_hash'),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const roles = core.table('roles', {
  id: uuid('id').primaryKey(),
  key: text('key').notNull(),
  name: text('name').notNull(),
});

export const rolePermissions = core.table('role_permissions', {
  roleId: uuid('role_id').notNull(),
  permission: text('permission').notNull(),
});

export const roleAssignments = core.table('role_assignments', {
  id: uuid('id').primaryKey(),
  userId: uuid('user_id').notNull(),
  roleId: uuid('role_id').notNull(),
  scopeType: text('scope_type').notNull(),
  scopeId: uuid('scope_id'),
});

export const factories = core.table('factories', {
  id: uuid('id').primaryKey(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  status: text('status').notNull().default('active'),
});

export const shopfloors = core.table('shopfloors', {
  id: uuid('id').primaryKey(),
  factoryId: uuid('factory_id').notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
});

export const workstations = core.table('workstations', {
  id: uuid('id').primaryKey(),
  shopfloorId: uuid('shopfloor_id').notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
});

export const machines = core.table('machines', {
  id: uuid('id').primaryKey(),
  workstationId: uuid('workstation_id').notNull(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  capabilities: jsonb('capabilities').notNull().default(sql`'[]'::jsonb`),
  status: text('status').notNull().default('idle'),
  leaseEpoch: bigint('lease_epoch', { mode: 'number' }).notNull().default(0),
});

export const products = core.table('products', {
  id: uuid('id').primaryKey(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  kind: text('kind').notNull().default('FG'),
  uomCode: text('uom_code').notNull(),
  trackingMode: text('tracking_mode').notNull().default('batch'),
  status: text('status').notNull().default('active'),
});

export const materials = core.table('materials', {
  id: uuid('id').primaryKey(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  uomCode: text('uom_code').notNull(),
  status: text('status').notNull().default('active'),
});

export const workOrders = core.table('work_orders', {
  id: uuid('id').primaryKey(),
  number: text('number').notNull(),
  source: text('source').notNull(),
  externalRef: text('external_ref'),
  fingerprint: text('fingerprint').notNull(),
  productId: uuid('product_id').notNull(),
  productGroupId: uuid('product_group_id'),
  factoryId: uuid('factory_id').notNull(),
  qty: numeric('qty').notNull(),
  uomCode: text('uom_code').notNull(),
  status: text('status').notNull(),
  trackingMode: text('tracking_mode').notNull(),
  dueDate: date('due_date'),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const jobs = core.table('jobs', {
  id: uuid('id').primaryKey(),
  workOrderId: uuid('work_order_id').notNull(),
  batchId: uuid('batch_id').notNull(),
  flowNodeId: text('flow_node_id').notNull(),
  workstationId: uuid('workstation_id'),
  configVersionId: uuid('config_version_id').notNull(),
  status: text('status').notNull(),
  qtyTarget: numeric('qty_target').notNull(),
});

export const machineAssignments = core.table(
  'machine_assignments',
  {
    id: uuid('id').primaryKey(),
    jobId: uuid('job_id').notNull(),
    machineId: uuid('machine_id').notNull(),
    status: text('status').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (table) => [uniqueIndex('machine_one_active_job').on(table.machineId).where(sql`status = 'active'`)],
);

export const devices = core.table('devices', {
  id: uuid('id').primaryKey(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  factoryId: uuid('factory_id').notNull(),
  workstationId: uuid('workstation_id'),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const locations = core.table('locations', {
  id: uuid('id').primaryKey(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  kind: text('kind').notNull(),
  factoryId: uuid('factory_id').notNull(),
  workstationId: uuid('workstation_id'),
  parentId: uuid('parent_id'),
});

export const batches = core.table('batches', {
  id: uuid('id').primaryKey(),
  code: text('code').notNull(),
  workOrderId: uuid('work_order_id').notNull(),
  productId: uuid('product_id').notNull(),
  qty: numeric('qty').notNull(),
  uomCode: text('uom_code').notNull(),
  status: text('status').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditLog = core.table('audit_log', {
  id: uuid('id').primaryKey(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  actorId: uuid('actor_id'),
  action: text('action').notNull(),
  entity: text('entity').notNull(),
  entityId: uuid('entity_id'),
  reason: text('reason'),
  detail: jsonb('detail').notNull().default(sql`'{}'::jsonb`),
});

export const columnBudget = {
  warn: 1100,
  block: 1300,
  hard: 1600,
};

void boolean;
