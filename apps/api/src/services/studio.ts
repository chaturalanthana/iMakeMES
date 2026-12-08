import { createHash, randomUUID } from 'node:crypto';
import {
  LEDGER_COLUMN_BLOCK,
  LEDGER_COLUMN_WARN,
  applyProductOverrides,
  fieldTypeMap,
  incompatibleFieldChanges,
  ledgerColumnName,
  listResponse,
  simulateFlow,
  validateStudioDocument,
  type FieldType,
  type StudioDocument,
} from '@imake/shared';
import type { PoolClient } from 'pg';
import { many, one, withTx } from '../db/tx.js';
import { AppError } from '../http.js';
import { assertPermission, type Actor } from './auth.js';
import { pool } from '../db/pool.js';

const SQL_TYPE: Record<string, string> = {
  text: 'text',
  num: 'numeric(18,6)',
  dec: 'numeric(18,6)',
  ts: 'timestamptz',
};

export async function saveDraft(actor: Actor, productGroupId: string, document: unknown) {
  assertPermission(actor, 'studio.edit');
  const checked = validateStudioDocument(document);
  if (!checked.document) {
    throw new AppError(422, 'VALIDATION_FAILED', 'Configuration is not valid', Object.fromEntries(checked.issues.map((issue) => [issue.path, issue.message])));
  }
  return withTx(async (client) => {
    const group = await one(client, 'SELECT id FROM core.product_groups WHERE id = $1', [productGroupId]);
    if (!group) throw new AppError(404, 'NOT_FOUND', 'Product family was not found');
    const id = randomUUID();
    await client.query(
      `INSERT INTO studio.config_drafts (id, product_group_id, document, updated_by) VALUES ($1, $2, $3, $4)`,
      [id, productGroupId, checked.document, actor.id],
    );
    return { id, issues: checked.issues };
  });
}

export async function updateDraft(actor: Actor, draftId: string, document: unknown) {
  assertPermission(actor, 'studio.edit');
  const checked = validateStudioDocument(document);
  if (!checked.document) {
    throw new AppError(422, 'VALIDATION_FAILED', 'Configuration is not valid', Object.fromEntries(checked.issues.map((issue) => [issue.path, issue.message])));
  }
  return withTx(async (client) => {
    const draft = await one(client, 'SELECT id FROM studio.config_drafts WHERE id = $1 FOR UPDATE', [draftId]);
    if (!draft) throw new AppError(404, 'NOT_FOUND', 'Draft was not found');
    await client.query(
      `UPDATE studio.config_drafts SET document = $2, updated_by = $3, updated_at = now() WHERE id = $1`,
      [draftId, checked.document, actor.id],
    );
    return { id: draftId, issues: checked.issues };
  });
}

export async function getDraft(actor: Actor, draftId: string) {
  assertPermission(actor, 'studio.edit');
  const client = await pool.connect();
  try {
    const draft = await one<{ id: string; product_group_id: string; document: StudioDocument; updated_at: string }>(
      client,
      'SELECT id, product_group_id, document, updated_at FROM studio.config_drafts WHERE id = $1',
      [draftId],
    );
    if (!draft) throw new AppError(404, 'NOT_FOUND', 'Draft was not found');
    return {
      id: draft.id,
      productGroupId: draft.product_group_id,
      document: draft.document,
      updatedAt: draft.updated_at,
    };
  } finally {
    client.release();
  }
}

export async function listDrafts(actor: Actor, productGroupId: string) {
  assertPermission(actor, 'studio.edit');
  const client = await pool.connect();
  try {
    const rows = await many<{ id: string; updated_at: string }>(
      client,
      `SELECT id, updated_at FROM studio.config_drafts WHERE product_group_id = $1 ORDER BY updated_at DESC LIMIT 50`,
      [productGroupId],
    );
    return listResponse(
      rows.map((row) => ({ id: row.id, updatedAt: row.updated_at })),
      { limit: 50, offset: 0, total: rows.length, sort: 'updatedAt.desc' },
      { productGroupId },
    );
  } finally {
    client.release();
  }
}

export async function listVersions(actor: Actor, productGroupId: string) {
  assertPermission(actor, 'studio.edit');
  const client = await pool.connect();
  try {
    const rows = await many<{
      id: string;
      version_no: number;
      status: string;
      content_hash: string;
      created_at: string;
      published_at: string | null;
    }>(
      client,
      `SELECT id, version_no, status, content_hash, created_at, published_at
       FROM studio.config_versions WHERE product_group_id = $1 ORDER BY version_no DESC LIMIT 100`,
      [productGroupId],
    );
    return listResponse(
      rows.map((row) => ({
        id: row.id,
        versionNo: row.version_no,
        status: row.status,
        contentHash: row.content_hash,
        createdAt: row.created_at,
        publishedAt: row.published_at,
      })),
      { limit: 100, offset: 0, total: rows.length, sort: 'versionNo.desc' },
      { productGroupId },
    );
  } finally {
    client.release();
  }
}

export async function getVersion(actor: Actor, versionId: string) {
  assertPermission(actor, 'studio.edit');
  const client = await pool.connect();
  try {
    const version = await one<{
      id: string;
      product_group_id: string;
      version_no: number;
      status: string;
      document: StudioDocument;
      content_hash: string;
      warnings: unknown;
      published_at: string | null;
    }>(
      client,
      `SELECT id, product_group_id, version_no, status, document, content_hash, warnings, published_at
       FROM studio.config_versions WHERE id = $1`,
      [versionId],
    );
    if (!version) throw new AppError(404, 'NOT_FOUND', 'Version was not found');
    return {
      id: version.id,
      productGroupId: version.product_group_id,
      versionNo: version.version_no,
      status: version.status,
      document: version.document,
      contentHash: version.content_hash,
      warnings: version.warnings,
      publishedAt: version.published_at,
    };
  } finally {
    client.release();
  }
}

export async function listTemplates(actor: Actor) {
  assertPermission(actor, 'studio.edit');
  const client = await pool.connect();
  try {
    const rows = await many<{ id: string; name: string; created_at: string }>(
      client,
      `SELECT id, name, created_at FROM studio.templates ORDER BY name ASC LIMIT 200`,
    );
    return listResponse(
      rows.map((row) => ({ id: row.id, name: row.name, createdAt: row.created_at })),
      { limit: 200, offset: 0, total: rows.length, sort: 'name.asc' },
    );
  } finally {
    client.release();
  }
}

export async function getTemplate(actor: Actor, templateId: string) {
  assertPermission(actor, 'studio.edit');
  const client = await pool.connect();
  try {
    const template = await one<{ id: string; name: string; document: StudioDocument; created_at: string }>(
      client,
      'SELECT id, name, document, created_at FROM studio.templates WHERE id = $1',
      [templateId],
    );
    if (!template) throw new AppError(404, 'NOT_FOUND', 'Template was not found');
    return {
      id: template.id,
      name: template.name,
      document: template.document,
      createdAt: template.created_at,
    };
  } finally {
    client.release();
  }
}

export async function submitDraft(actor: Actor, draftId: string) {
  assertPermission(actor, 'studio.review');
  return withTx(async (client) => {
    const draft = await one<{ product_group_id: string; document: StudioDocument }>(
      client,
      'SELECT product_group_id, document FROM studio.config_drafts WHERE id = $1',
      [draftId],
    );
    if (!draft) throw new AppError(404, 'NOT_FOUND', 'Draft was not found');
    const checked = validateStudioDocument(draft.document);
    if (!checked.document) throw new AppError(422, 'VALIDATION_FAILED', 'Draft is no longer valid');
    const versionNo = await one<{ n: number }>(
      client,
      'SELECT COALESCE(MAX(version_no), 0) + 1 AS n FROM studio.config_versions WHERE product_group_id = $1',
      [draft.product_group_id],
    );
    const id = randomUUID();
    const hash = createHash('sha256').update(JSON.stringify(checked.document)).digest('hex');
    await client.query(
      `INSERT INTO studio.config_versions (id, product_group_id, version_no, status, document, content_hash, warnings, created_by)
       VALUES ($1, $2, $3, 'in_review', $4, $5, $6, $7)`,
      [id, draft.product_group_id, versionNo?.n ?? 1, checked.document, hash, JSON.stringify(checked.issues), actor.id],
    );
    return { id, versionNo: versionNo?.n ?? 1, contentHash: hash };
  });
}

export async function reviewVersion(actor: Actor, versionId: string, decision: 'approve' | 'reject', comment?: string) {
  assertPermission(actor, 'studio.review');
  return withTx(async (client) => {
    const version = await one<{ status: string }>(client, 'SELECT status FROM studio.config_versions WHERE id = $1 FOR UPDATE', [versionId]);
    if (!version) throw new AppError(404, 'NOT_FOUND', 'Version was not found');
    if (version.status !== 'in_review') throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Only a version in review can be reviewed');
    await client.query(
      `INSERT INTO studio.config_reviews (id, version_id, reviewer_id, decision, comment) VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), versionId, actor.id, decision, comment ?? null],
    );
    if (decision === 'reject') {
      await client.query(`UPDATE studio.config_versions SET status = 'rejected' WHERE id = $1`, [versionId]);
    }
    return { id: versionId, decision };
  });
}

export async function publishVersion(actor: Actor, versionId: string) {
  assertPermission(actor, 'studio.publish');
  return withTx(async (client) => {
    const version = await one<{ id: string; product_group_id: string; status: string; document: StudioDocument }>(
      client,
      'SELECT id, product_group_id, status, document FROM studio.config_versions WHERE id = $1 FOR UPDATE',
      [versionId],
    );
    if (!version) throw new AppError(404, 'NOT_FOUND', 'Version was not found');
    if (version.status !== 'in_review') throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Publish requires an approved review state');
    const review = await one(client, `SELECT 1 FROM studio.config_reviews WHERE version_id = $1 AND decision = 'approve'`, [versionId]);
    if (!review) throw new AppError(409, 'INVALID_STATE_TRANSITION', 'A reviewer must approve the version before publish');
    const checked = validateStudioDocument(version.document);
    if (!checked.document) throw new AppError(422, 'VALIDATION_FAILED', 'Version failed validation');
    const previous = await one<{ id: string; document: StudioDocument }>(
      client,
      `SELECT id, document FROM studio.config_versions WHERE product_group_id = $1 AND status = 'published'`,
      [version.product_group_id],
    );
    const breaks = incompatibleFieldChanges(previous?.document ?? null, checked.document);
    if (breaks.length > 0) {
      throw new AppError(409, 'IMMUTABLE_RECORD', breaks.map((issue) => issue.message).join('; '));
    }
    if (previous) {
      const removedNodes = previous.document.flow.nodes
        .map((node) => node.id)
        .filter((id) => !checked.document!.flow.nodes.some((node) => node.id === id));
      if (removedNodes.length > 0) {
        const open = await one(
          client,
          `SELECT 1 FROM core.jobs WHERE config_version_id = $1 AND flow_node_id = ANY($2) AND status NOT IN ('complete', 'cancelled')`,
          [previous.id, removedNodes],
        );
        if (open) throw new AppError(409, 'IMMUTABLE_RECORD', 'Open jobs are pinned to a removed flow node');
      }
    }
    const columnCount = await one<{ n: number }>(
      client,
      `SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema = 'ledger' AND table_name = 'production_events'`,
    );
    const fields = [...fieldTypeMap(checked.document).values()];
    const missing = fields.filter((field) => !field.column);
    if (missing.length > 0) throw new AppError(422, 'VALIDATION_FAILED', 'A recorded field has no ledger column');
    const existing = await client.query<{ column_name: string }>('SELECT column_name FROM studio.field_column_map');
    const known = new Set(existing.rows.map((row) => row.column_name));
    const additions = fields.filter((field) => !known.has(field.column));
    const projected = (columnCount?.n ?? 0) + additions.length;
    if (projected > LEDGER_COLUMN_BLOCK) {
      throw new AppError(409, 'COLUMN_BUDGET', `Publish would use ${projected} ledger columns. The block threshold is ${LEDGER_COLUMN_BLOCK}.`);
    }
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['ledger_ddl']);
    for (const field of additions) {
      const column = ledgerColumnName(field);
      if (!/^f_(text|num|dec|ts)_[a-z0-9_]+$/.test(column)) {
        throw new AppError(422, 'VALIDATION_FAILED', `Unsafe column ${column}`);
      }
      const sqlType = SQL_TYPE[column.split('_')[1] ?? ''];
      if (!sqlType) throw new AppError(422, 'VALIDATION_FAILED', `No SQL type for ${column}`);
      await client.query(`ALTER TABLE ledger.production_events ADD COLUMN IF NOT EXISTS ${column} ${sqlType}`);
      await client.query(
        `INSERT INTO studio.field_catalog (field_id, field_key, label, data_type)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (field_id) DO UPDATE SET field_key = EXCLUDED.field_key, data_type = EXCLUDED.data_type, status = 'active'`,
        [field.id, field.key, field.key, field.type],
      );
      await client.query(
        `INSERT INTO studio.field_column_map (field_id, column_name, data_type) VALUES ($1, $2, $3)
         ON CONFLICT (field_id) DO NOTHING`,
        [field.id, column, field.type],
      );
    }
    if (previous) {
      await client.query(`UPDATE studio.config_versions SET status = 'superseded' WHERE id = $1`, [previous.id]);
    }
    await client.query(`UPDATE studio.config_versions SET status = 'published', published_at = now() WHERE id = $1`, [versionId]);
    await client.query('UPDATE core.product_groups SET published_version_id = $1 WHERE id = $2', [versionId, version.product_group_id]);
    await compileBundles(client, versionId, checked.document);
    const warnings = projected >= LEDGER_COLUMN_WARN ? [`Ledger column count ${projected} is near the wide-table budget`] : [];
    return { id: versionId, warnings, columns: projected };
  });
}

async function compileBundles(client: import('pg').PoolClient, versionId: string, document: StudioDocument) {
  for (const node of document.flow.nodes) {
    if (!node.workstationCode) continue;
    const workstation = await one<{ id: string }>(client, 'SELECT id FROM core.workstations WHERE code = $1', [node.workstationCode]);
    if (!workstation) continue;
    const bundle = {
      configVersionId: versionId,
      flowNodeId: node.id,
      workstationCode: node.workstationCode,
      workstation: document.workstations[node.workstationCode] ?? null,
      edges: document.flow.edges.filter((edge) => edge.from === node.id || edge.to === node.id),
      layout: document.layout.workstations[node.workstationCode] ?? null,
    };
    await client.query(
      `INSERT INTO studio.runtime_bundles (id, version_id, workstation_id, document) VALUES ($1, $2, $3, $4)
       ON CONFLICT (version_id, workstation_id) DO UPDATE SET document = EXCLUDED.document`,
      [randomUUID(), versionId, workstation.id, bundle],
    );
  }
}

export function simulate(document: unknown, qty: string) {
  const checked = validateStudioDocument(document);
  if (!checked.document) return { issues: checked.issues, steps: [] };
  const run = simulateFlow(checked.document, qty);
  return { issues: [...checked.issues, ...run.issues], steps: run.steps };
}

export async function saveTemplate(actor: Actor, name: string, document: unknown) {
  assertPermission(actor, 'studio.edit');
  const checked = validateStudioDocument(document);
  if (!checked.document) throw new AppError(422, 'VALIDATION_FAILED', 'Template is not valid');
  const id = randomUUID();
  await withTx(async (client) => {
    await client.query('INSERT INTO studio.templates (id, name, document) VALUES ($1, $2, $3)', [id, name, checked.document]);
  });
  return { id, name };
}

export function resolveForProduct(document: StudioDocument, productId: string) {
  return applyProductOverrides(document, productId);
}

type DesignBoardMachine = { id?: string; code?: string; name?: string; description?: string };
type DesignBoardNodeData = {
  code?: string;
  name?: string;
  description?: string;
  uom?: string;
  uomConversions?: unknown[];
  warehouseIds?: string[];
  stickerDesign?: unknown;
  qcGates?: unknown[];
  machines?: DesignBoardMachine[];
  inForm?: unknown[];
  outForm?: unknown[];
  inFormActive?: boolean;
  outFormActive?: boolean;
};
type DesignBoardDocument = {
  nodes?: Array<{ id?: string; type?: string; data?: DesignBoardNodeData }>;
  edges?: unknown[];
};

const ARTBOARD_START_ID = 'artboard_start';
const ARTBOARD_END_ID_PREFIX = 'artboard_end_';

function isArtboardStartNode(node: { id?: string; type?: string }) {
  return node.type === 'start' || node.id === ARTBOARD_START_ID;
}

function isArtboardEndNode(node: { id?: string; type?: string }) {
  return (
    node.type === 'end' ||
    Boolean(node.id && node.id.startsWith(ARTBOARD_END_ID_PREFIX))
  );
}

function isArtboardFlowNode(node: { id?: string; type?: string }) {
  return isArtboardStartNode(node) || isArtboardEndNode(node);
}

export type OperatorMachinePayload = {
  machine: {
    id: string;
    code: string;
    name: string;
    description: string;
  };
  workstation: {
    code: string;
    name: string;
    description: string;
    uom: string;
    uomConversions: unknown[];
    warehouseIds: string[];
    qcGates: unknown[];
  };
  productGroupId: string;
  factoryId: string;
  inFormActive: boolean;
  outFormActive: boolean;
  inForm: unknown[];
  outForm: unknown[];
};

async function assertFactoryProductGroup(
  client: PoolClient,
  factoryId: string,
  productGroupId: string,
) {
  const factory = await one(client, 'SELECT id FROM core.factories WHERE id = $1', [factoryId]);
  if (!factory) throw new AppError(404, 'NOT_FOUND', 'Factory was not found');
  const group = await one(client, 'SELECT id FROM core.product_groups WHERE id = $1', [productGroupId]);
  if (!group) throw new AppError(404, 'NOT_FOUND', 'Product family was not found');
  const assigned = await one(
    client,
    'SELECT 1 FROM core.factory_product_groups WHERE factory_id = $1 AND product_group_id = $2',
    [factoryId, productGroupId],
  );
  if (!assigned) {
    throw new AppError(422, 'VALIDATION_FAILED', 'Product family is not assigned to this factory');
  }
}

function machineCodeKey(code: string) {
  return code.trim().toLowerCase();
}

function operatorPayloadFromNode(
  factoryId: string,
  productGroupId: string,
  node: { id?: string; data?: DesignBoardNodeData },
  machine: DesignBoardMachine,
): OperatorMachinePayload | null {
  const data = node.data ?? {};
  const code = String(machine.code ?? '').trim();
  if (!code) return null;
  return {
    machine: {
      id: String(machine.id ?? code),
      code,
      name: String(machine.name ?? code),
      description: String(machine.description ?? ''),
    },
    workstation: {
      code: String(data.code ?? node.id ?? ''),
      name: String(data.name ?? data.code ?? node.id ?? ''),
      description: String(data.description ?? ''),
      uom: String(data.uom ?? ''),
      uomConversions: Array.isArray(data.uomConversions) ? data.uomConversions : [],
      warehouseIds: Array.isArray(data.warehouseIds) ? data.warehouseIds.map(String) : [],
      qcGates: Array.isArray(data.qcGates) ? data.qcGates : [],
    },
    productGroupId,
    factoryId,
    inFormActive: data.inFormActive !== false,
    outFormActive: data.outFormActive !== false,
    inForm: Array.isArray(data.inForm) ? data.inForm : [],
    outForm: Array.isArray(data.outForm) ? data.outForm : [],
  };
}

function workstationConfigFromNode(node: {
  id?: string;
  data?: DesignBoardNodeData;
}): Record<string, unknown> | null {
  const data = node.data ?? {};
  const code = String(data.code ?? node.id ?? '').trim();
  if (!code) return null;
  return {
    code,
    name: String(data.name ?? code),
    description: String(data.description ?? ''),
    uom: String(data.uom ?? ''),
    uomConversions: Array.isArray(data.uomConversions) ? data.uomConversions : [],
    warehouseIds: Array.isArray(data.warehouseIds) ? data.warehouseIds.map(String) : [],
    stickerDesign: data.stickerDesign ?? null,
    qcGates: Array.isArray(data.qcGates) ? data.qcGates : [],
    machines: Array.isArray(data.machines) ? data.machines : [],
    inForm: Array.isArray(data.inForm) ? data.inForm : [],
    outForm: Array.isArray(data.outForm) ? data.outForm : [],
    inFormActive: data.inFormActive !== false,
    outFormActive: data.outFormActive !== false,
  };
}

async function upsertFactoryWorkstationRow(
  client: PoolClient,
  factoryId: string,
  config: Record<string, unknown>,
  actorId: string,
) {
  const code = String(config.code ?? '').trim();
  if (!code) return;
  const name = String(config.name ?? code);
  await client.query(
    `INSERT INTO studio.factory_workstations (factory_id, code, name, config, updated_by, updated_at)
     VALUES ($1, $2, $3, $4::jsonb, $5, now())
     ON CONFLICT (factory_id, code) DO UPDATE
       SET name = EXCLUDED.name,
           config = EXCLUDED.config,
           updated_by = EXCLUDED.updated_by,
           updated_at = now()`,
    [factoryId, code, name, JSON.stringify({ ...config, code, name }), actorId],
  );
}

async function syncFactoryWorkstationsFromBoard(
  client: PoolClient,
  factoryId: string,
  document: DesignBoardDocument,
  actorId: string,
) {
  for (const node of document.nodes ?? []) {
    if (isArtboardFlowNode(node)) continue;
    const config = workstationConfigFromNode(node);
    if (!config) continue;
    await upsertFactoryWorkstationRow(client, factoryId, config, actorId);
  }
}

async function patchFactoryBoardsWithWorkstation(
  client: PoolClient,
  factoryId: string,
  config: Record<string, unknown>,
  actorId: string,
) {
  const code = String(config.code ?? '').trim();
  if (!code) return;
  const boards = await many<{ product_group_id: string; document: DesignBoardDocument }>(
    client,
    `SELECT product_group_id, document
     FROM studio.design_boards
     WHERE factory_id = $1`,
    [factoryId],
  );
  for (const board of boards) {
    let changed = false;
    const nodes = (board.document?.nodes ?? []).map((node) => {
      if (isArtboardFlowNode(node)) return node;
      const nodeCode = String(node.data?.code ?? node.id ?? '').trim();
      if (nodeCode !== code) return node;
      changed = true;
      return {
        ...node,
        data: {
          ...(node.data ?? {}),
          ...config,
          code,
          name: String(config.name ?? code),
        },
      };
    });
    if (!changed) continue;
    const nextDocument = { ...board.document, nodes };
    await client.query(
      `UPDATE studio.design_boards
       SET document = $3::jsonb, updated_by = $4, updated_at = now()
       WHERE factory_id = $1 AND product_group_id = $2`,
      [factoryId, board.product_group_id, JSON.stringify(nextDocument), actorId],
    );
    await replaceMachineBindings(client, factoryId, board.product_group_id, nextDocument);
  }
}

async function mergeFactoryWorkstationsIntoDocument(
  client: PoolClient,
  factoryId: string,
  document: DesignBoardDocument,
): Promise<DesignBoardDocument> {
  const rows = await many<{ code: string; config: Record<string, unknown> }>(
    client,
    `SELECT code, config FROM studio.factory_workstations WHERE factory_id = $1`,
    [factoryId],
  );
  if (!rows.length) return document;
  const byCode = new Map(rows.map((row) => [row.code, row.config]));
  return {
    ...document,
    nodes: (document.nodes ?? []).map((node) => {
      if (isArtboardFlowNode(node)) return node;
      const code = String(node.data?.code ?? node.id ?? '').trim();
      const config = byCode.get(code);
      if (!config) return node;
      return {
        ...node,
        data: {
          ...(node.data ?? {}),
          ...config,
          code,
          name: String(config.name ?? node.data?.name ?? code),
        },
      };
    }),
  };
}

export async function listFactoryWorkstations(actor: Actor, factoryId: string) {
  assertPermission(actor, 'factories.view');
  const exists = await pool.query('SELECT id FROM core.factories WHERE id = $1', [factoryId]);
  if (!exists.rowCount) throw new AppError(404, 'NOT_FOUND', 'Factory was not found');
  const rows = await pool.query<{
    code: string;
    name: string;
    config: Record<string, unknown>;
    updated_at: string;
  }>(
    `SELECT code, name, config, updated_at
     FROM studio.factory_workstations
     WHERE factory_id = $1
     ORDER BY code ASC`,
    [factoryId],
  );
  const items = rows.rows.map((row) => ({
    code: row.code,
    name: row.name,
    config: { ...row.config, code: row.code, name: row.name },
    updatedAt: row.updated_at,
  }));
  return listResponse(items, { limit: 500, offset: 0, total: items.length, sort: 'code.asc' });
}

export async function upsertFactoryWorkstation(
  actor: Actor,
  factoryId: string,
  codeParam: string,
  input: unknown,
) {
  assertPermission(actor, 'studio.edit');
  if (!input || typeof input !== 'object') {
    throw new AppError(422, 'VALIDATION_FAILED', 'Workstation config is required');
  }
  const code = String(codeParam || '').trim();
  if (!code) throw new AppError(422, 'VALIDATION_FAILED', 'Workstation code is required');
  const body = input as Record<string, unknown>;
  const config = {
    ...body,
    code,
    name: String(body.name ?? code).trim() || code,
    description: String(body.description ?? ''),
    uom: String(body.uom ?? ''),
    uomConversions: Array.isArray(body.uomConversions) ? body.uomConversions : [],
    warehouseIds: Array.isArray(body.warehouseIds) ? body.warehouseIds.map(String) : [],
    stickerDesign: body.stickerDesign ?? null,
    qcGates: Array.isArray(body.qcGates) ? body.qcGates : [],
    machines: Array.isArray(body.machines) ? body.machines : [],
    inForm: Array.isArray(body.inForm) ? body.inForm : [],
    outForm: Array.isArray(body.outForm) ? body.outForm : [],
    inFormActive: body.inFormActive !== false,
    outFormActive: body.outFormActive !== false,
  };
  return withTx(async (client) => {
    const factory = await one(client, 'SELECT id FROM core.factories WHERE id = $1', [factoryId]);
    if (!factory) throw new AppError(404, 'NOT_FOUND', 'Factory was not found');
    await upsertFactoryWorkstationRow(client, factoryId, config, actor.id);
    await patchFactoryBoardsWithWorkstation(client, factoryId, config, actor.id);
    return { factoryId, code, config };
  });
}

async function replaceMachineBindings(
  client: PoolClient,
  factoryId: string,
  productGroupId: string,
  document: DesignBoardDocument,
) {
  await client.query(
    'DELETE FROM studio.machine_bindings WHERE factory_id = $1 AND product_group_id = $2',
    [factoryId, productGroupId],
  );
  for (const node of document.nodes ?? []) {
    if (isArtboardFlowNode(node)) continue;
    for (const machine of node.data?.machines ?? []) {
      const payload = operatorPayloadFromNode(factoryId, productGroupId, node, machine);
      if (!payload) continue;
      await client.query(
        `INSERT INTO studio.machine_bindings (machine_code_key, machine_code, factory_id, product_group_id, payload, updated_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, now())
         ON CONFLICT (machine_code_key) DO UPDATE
           SET machine_code = EXCLUDED.machine_code,
               factory_id = EXCLUDED.factory_id,
               product_group_id = EXCLUDED.product_group_id,
               payload = EXCLUDED.payload,
               updated_at = now()`,
        [
          machineCodeKey(payload.machine.code),
          payload.machine.code,
          factoryId,
          productGroupId,
          JSON.stringify(payload),
        ],
      );
    }
  }
}

export async function getDesignBoard(actor: Actor, factoryId: string, productGroupId: string) {
  assertPermission(actor, 'factories.view');
  return withTx(async (client) => {
    await assertFactoryProductGroup(client, factoryId, productGroupId);
    const row = await one<{ document: DesignBoardDocument; updated_at: string }>(
      client,
      'SELECT document, updated_at FROM studio.design_boards WHERE factory_id = $1 AND product_group_id = $2',
      [factoryId, productGroupId],
    );
    const document = await mergeFactoryWorkstationsIntoDocument(
      client,
      factoryId,
      row?.document ?? { nodes: [], edges: [] },
    );
    return {
      factoryId,
      productGroupId,
      document,
      updatedAt: row?.updated_at ?? null,
    };
  });
}

export async function putDesignBoard(
  actor: Actor,
  factoryId: string,
  productGroupId: string,
  document: unknown,
) {
  assertPermission(actor, 'studio.edit');
  if (!document || typeof document !== 'object') {
    throw new AppError(422, 'VALIDATION_FAILED', 'Design board document is required');
  }
  const board = document as DesignBoardDocument;
  return withTx(async (client) => {
    await assertFactoryProductGroup(client, factoryId, productGroupId);
    await syncFactoryWorkstationsFromBoard(client, factoryId, board, actor.id);
    // Keep sibling family boards in sync with factory workstation attributes.
    for (const node of board.nodes ?? []) {
      if (isArtboardFlowNode(node)) continue;
      const config = workstationConfigFromNode(node);
      if (!config) continue;
      await patchFactoryBoardsWithWorkstation(client, factoryId, config, actor.id);
    }
    await client.query(
      `INSERT INTO studio.design_boards (factory_id, product_group_id, document, updated_by, updated_at)
       VALUES ($1, $2, $3::jsonb, $4, now())
       ON CONFLICT (factory_id, product_group_id) DO UPDATE
         SET document = EXCLUDED.document,
             updated_by = EXCLUDED.updated_by,
             updated_at = now()`,
      [factoryId, productGroupId, JSON.stringify(board), actor.id],
    );
    await replaceMachineBindings(client, factoryId, productGroupId, board);
    return { factoryId, productGroupId, ok: true };
  });
}

export async function upsertOperatorMachineBinding(
  actor: Actor,
  input: {
    factoryId: string;
    productGroupId: string;
    machine: DesignBoardMachine;
    workstation: DesignBoardNodeData & { code: string; name: string };
  },
) {
  assertPermission(actor, 'studio.edit');
  const factoryId = input.factoryId.trim();
  const productGroupId = input.productGroupId.trim();
  const payload = operatorPayloadFromNode(
    factoryId,
    productGroupId,
    { id: input.workstation.code, data: { ...input.workstation, machines: [input.machine] } },
    input.machine,
  );
  if (!payload) throw new AppError(422, 'VALIDATION_FAILED', 'Machine code is required');

  return withTx(async (client) => {
    await assertFactoryProductGroup(client, factoryId, productGroupId);
    await client.query(
      `INSERT INTO studio.machine_bindings (machine_code_key, machine_code, factory_id, product_group_id, payload, updated_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, now())
       ON CONFLICT (machine_code_key) DO UPDATE
         SET machine_code = EXCLUDED.machine_code,
             factory_id = EXCLUDED.factory_id,
             product_group_id = EXCLUDED.product_group_id,
             payload = EXCLUDED.payload,
             updated_at = now()`,
      [
        machineCodeKey(payload.machine.code),
        payload.machine.code,
        factoryId,
        productGroupId,
        JSON.stringify(payload),
      ],
    );
    return payload;
  });
}

export async function resolveOperatorMachine(actor: Actor, machineCode: string) {
  assertPermission(actor, 'factories.view');
  const code = machineCode.trim();
  if (!code) throw new AppError(400, 'VALIDATION_FAILED', 'Machine code is required');
  const key = machineCodeKey(code);

  const bound = await withTx(async (client) =>
    one<{ payload: OperatorMachinePayload }>(
      client,
      'SELECT payload FROM studio.machine_bindings WHERE machine_code_key = $1',
      [key],
    ),
  );
  if (bound?.payload) return bound.payload;

  const boards = await withTx(async (client) =>
    many<{ factory_id: string; product_group_id: string; document: DesignBoardDocument }>(
      client,
      `SELECT factory_id, product_group_id, document FROM studio.design_boards ORDER BY updated_at DESC`,
    ),
  );

  for (const board of boards) {
    for (const node of board.document?.nodes ?? []) {
      const machine = (node.data?.machines ?? []).find(
        (item) => machineCodeKey(String(item.code ?? '')) === key,
      );
      if (!machine) continue;
      const payload = operatorPayloadFromNode(
        board.factory_id,
        board.product_group_id,
        node,
        machine,
      );
      if (payload) return payload;
    }
  }

  throw new AppError(404, 'NOT_FOUND', 'Machine was not found on any design board');
}

void (0 as unknown as FieldType);
