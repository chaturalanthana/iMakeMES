export const ALL_PERMISSIONS = [
  'factories.view',
  'factories.manage',
  'materials.manage',
  'products.manage',
  'studio.edit',
  'studio.review',
  'studio.publish',
  'work_orders.view',
  'work_orders.create',
  'work_orders.release',
  'work_orders.change',
  'jobs.assign',
  'execution.start',
  'execution.consume',
  'execution.produce',
  'execution.scrap',
  'execution.transfer',
  'execution.accept',
  'execution.complete',
  'qc.hold',
  'qc.release',
  'qc.result',
  'leases.manage',
  'conflicts.resolve',
  'maintenance.downtime',
  'users.manage',
  'integrations.manage',
  'ledger.view',
  'reports.view',
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

export type ScopeType = 'global' | 'factory' | 'shopfloor' | 'workstation' | 'machine';

export type RoleKey =
  | 'administrator'
  | 'planner'
  | 'supervisor'
  | 'operator'
  | 'qc'
  | 'maintenance'
  | 'integration';

const ALL: Permission[] = [...ALL_PERMISSIONS];

export const ROLE_PERMISSIONS: Record<RoleKey, readonly Permission[]> = {
  administrator: ALL,
  planner: [
    'factories.view',
    'products.manage',
    'work_orders.view',
    'work_orders.create',
    'work_orders.release',
    'work_orders.change',
    'studio.edit',
    'studio.review',
    'reports.view',
    'ledger.view',
  ],
  supervisor: [
    'factories.view',
    'work_orders.view',
    'jobs.assign',
    'execution.start',
    'execution.consume',
    'execution.produce',
    'execution.scrap',
    'execution.transfer',
    'execution.accept',
    'execution.complete',
    'qc.result',
    'leases.manage',
    'conflicts.resolve',
    'ledger.view',
    'reports.view',
  ],
  operator: [
    'factories.view',
    'work_orders.view',
    'execution.start',
    'execution.consume',
    'execution.produce',
    'execution.scrap',
    'execution.transfer',
    'execution.complete',
  ],
  qc: [
    'factories.view',
    'work_orders.view',
    'qc.hold',
    'qc.release',
    'qc.result',
    'execution.accept',
    'ledger.view',
  ],
  maintenance: ['factories.view', 'maintenance.downtime', 'ledger.view'],
  integration: ['work_orders.view', 'work_orders.create', 'reports.view'],
};

export const BUTTON_PERMISSION: Record<string, Permission> = {
  start: 'execution.start',
  pause: 'execution.start',
  consume: 'execution.consume',
  produce: 'execution.produce',
  transfer: 'execution.transfer',
  accept: 'execution.accept',
  hold: 'qc.hold',
  release: 'qc.release',
  complete: 'execution.complete',
};

export function hasPermission(granted: readonly string[], required: string): boolean {
  return granted.includes(required);
}
