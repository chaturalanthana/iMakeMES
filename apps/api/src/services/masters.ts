import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { listResponse } from '@imake/shared';
import { pool } from '../db/pool.js';
import { many, one, withTx } from '../db/tx.js';
import { AppError } from '../http.js';
import { assertPermission, covers, listFactoriesDrizzle, type Actor } from './auth.js';

const named = z.object({ code: z.string().trim().min(1).max(40), name: z.string().trim().min(1).max(120) });

export async function createFactory(actor: Actor, input: unknown) {
  assertPermission(actor, 'factories.manage');
  const body = named.parse(input);
  return withTx(async (client) => {
    const id = randomUUID();
    await client.query('INSERT INTO core.factories (id, code, name) VALUES ($1, $2, $3)', [id, body.code, body.name]);
    await client.query(
      `INSERT INTO core.audit_log (id, actor_id, action, entity, entity_id, detail) VALUES ($1, $2, 'create', 'factory', $3, $4)`,
      [randomUUID(), actor.id, id, { code: body.code }],
    );
    return { id, ...body, status: 'active' };
  });
}

export async function listFactories(actor: Actor) {
  assertPermission(actor, 'factories.view');
  const rows = await listFactoriesDrizzle();
  const visible = rows.filter((row) => covers(actor, { factoryId: row.id }));
  return listResponse(visible, { limit: 100, offset: 0, total: visible.length, sort: 'code.asc' });
}

export async function createShopfloor(actor: Actor, input: unknown) {
  assertPermission(actor, 'factories.manage');
  const body = named.extend({ factoryId: z.string().uuid() }).parse(input);
  if (!covers(actor, { factoryId: body.factoryId })) throw new AppError(403, 'FORBIDDEN', 'Factory is outside your scope');
  const id = randomUUID();
  await pool.query('INSERT INTO core.shopfloors (id, factory_id, code, name) VALUES ($1, $2, $3, $4)', [
    id,
    body.factoryId,
    body.code,
    body.name,
  ]);
  return { id, ...body };
}

export async function createWorkstation(actor: Actor, input: unknown) {
  assertPermission(actor, 'factories.manage');
  const body = named.extend({ shopfloorId: z.string().uuid() }).parse(input);
  return withTx(async (client) => {
    const parent = await one<{ factory_id: string; id: string }>(
      client,
      'SELECT id, factory_id FROM core.shopfloors WHERE id = $1',
      [body.shopfloorId],
    );
    if (!parent) throw new AppError(404, 'NOT_FOUND', 'Shopfloor was not found');
    if (!covers(actor, { factoryId: parent.factory_id, shopfloorId: parent.id })) {
      throw new AppError(403, 'FORBIDDEN', 'Shopfloor is outside your scope');
    }
    const id = randomUUID();
    await client.query('INSERT INTO core.workstations (id, shopfloor_id, code, name) VALUES ($1, $2, $3, $4)', [
      id,
      body.shopfloorId,
      body.code,
      body.name,
    ]);
    return { id, ...body, factoryId: parent.factory_id };
  });
}

export async function createMachine(actor: Actor, input: unknown) {
  assertPermission(actor, 'factories.manage');
  const body = named
    .extend({
      workstationId: z.string().uuid(),
      capabilities: z.array(z.string()).default([]),
    })
    .parse(input);
  return withTx(async (client) => {
    const ws = await one<{ id: string; factory_id: string; shopfloor_id: string }>(
      client,
      `SELECT w.id, s.factory_id, w.shopfloor_id
       FROM core.workstations w JOIN core.shopfloors s ON s.id = w.shopfloor_id
       WHERE w.id = $1`,
      [body.workstationId],
    );
    if (!ws) throw new AppError(404, 'NOT_FOUND', 'Workstation was not found');
    if (!covers(actor, { factoryId: ws.factory_id, shopfloorId: ws.shopfloor_id, workstationId: ws.id })) {
      throw new AppError(403, 'FORBIDDEN', 'Workstation is outside your scope');
    }
    const id = randomUUID();
    await client.query(
      `INSERT INTO core.machines (id, workstation_id, code, name, capabilities) VALUES ($1, $2, $3, $4, $5)`,
      [id, body.workstationId, body.code, body.name, JSON.stringify(body.capabilities)],
    );
    await client.query(
      `INSERT INTO ops.machine_state (machine_id, status) VALUES ($1, 'idle')`,
      [id],
    );
    return { id, ...body };
  });
}

export async function createMaterial(actor: Actor, input: unknown) {
  assertPermission(actor, 'materials.manage');
  const body = named.extend({ uom: z.string().min(1).max(16) }).parse(input);
  const id = randomUUID();
  await pool.query('INSERT INTO core.materials (id, code, name, uom_code) VALUES ($1, $2, $3, $4)', [
    id,
    body.code,
    body.name,
    body.uom,
  ]);
  return { id, code: body.code, name: body.name, uom: body.uom };
}

export async function createProduct(actor: Actor, input: unknown) {
  assertPermission(actor, 'products.manage');
  const body = named
    .extend({
      description: z.string().trim().max(500).default(''),
      kind: z.enum(['FG', 'SFG']).default('FG'),
      uom: z.string().min(1).max(16),
      trackingMode: z.enum(['batch', 'serialized', 'mixed']).default('batch'),
      productGroupId: z.string().uuid().optional(),
    })
    .parse(input);
  return withTx(async (client) => {
    const id = randomUUID();
    await client.query(
      `INSERT INTO core.products (id, code, name, description, kind, uom_code, tracking_mode)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, body.code, body.name, body.description, body.kind, body.uom, body.trackingMode],
    );
    if (body.productGroupId) {
      const group = await one(client, 'SELECT id FROM core.product_groups WHERE id = $1', [
        body.productGroupId,
      ]);
      if (!group) throw new AppError(404, 'NOT_FOUND', 'Product family was not found');
      await client.query(
        `INSERT INTO core.product_group_products (group_id, product_id)
         VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [body.productGroupId, id],
      );
    }
    return {
      id,
      code: body.code,
      name: body.name,
      description: body.description,
      kind: body.kind,
      uom: body.uom,
      trackingMode: body.trackingMode,
      productGroupId: body.productGroupId ?? null,
    };
  });
}

export async function listProducts(actor: Actor, filters?: { kind?: string; search?: string }) {
  assertPermission(actor, 'products.manage');
  const kind = filters?.kind === 'FG' || filters?.kind === 'SFG' ? filters.kind : null;
  const search = filters?.search?.trim() || null;
  const result = await pool.query<{
    id: string;
    code: string;
    name: string;
    description: string;
    kind: string;
    uom_code: string;
    tracking_mode: string;
    status: string;
  }>(
    `SELECT id, code, name, description, kind, uom_code, tracking_mode, status
     FROM core.products
     WHERE ($1::text IS NULL OR kind = $1)
       AND (
         $2::text IS NULL
         OR code ILIKE '%' || $2 || '%'
         OR name ILIKE '%' || $2 || '%'
         OR description ILIKE '%' || $2 || '%'
       )
     ORDER BY code ASC
     LIMIT 500`,
    [kind, search],
  );
  const items = result.rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    kind: row.kind as 'FG' | 'SFG',
    uom: row.uom_code,
    trackingMode: row.tracking_mode,
    status: row.status,
  }));
  return listResponse(items, { limit: 500, offset: 0, total: items.length, sort: 'code.asc' });
}

export async function createProductGroup(actor: Actor, input: unknown) {
  assertPermission(actor, 'products.manage');
  const body = named
    .extend({
      productIds: z.array(z.string().uuid()).default([]),
      maxBatchQty: z.string().regex(/^\d+(\.\d+)?$/).default('100'),
      uom: z.string().default('KG'),
    })
    .parse(input);
  return withTx(async (client) => {
    const id = randomUUID();
    await client.query('INSERT INTO core.product_groups (id, code, name) VALUES ($1, $2, $3)', [id, body.code, body.name]);
    for (const productId of body.productIds) {
      await client.query('INSERT INTO core.product_group_products (group_id, product_id) VALUES ($1, $2)', [id, productId]);
    }
    await client.query(
      'INSERT INTO core.batch_sizing_rules (id, product_group_id, max_qty, uom_code) VALUES ($1, $2, $3, $4)',
      [randomUUID(), id, body.maxBatchQty, body.uom],
    );
    return { id, code: body.code, name: body.name };
  });
}

export async function listProductGroups(actor: Actor) {
  assertPermission(actor, 'studio.edit');
  const result = await pool.query<{
    id: string;
    code: string;
    name: string;
    published_version_id: string | null;
    max_qty: string | null;
    uom_code: string | null;
    published_version_no: number | null;
    published_at: string | null;
    version_count: number;
    draft_count: number;
    products: {
      id: string;
      code: string;
      name: string;
      kind: string;
      uom: string;
      trackingMode: string;
    }[] | null;
  }>(
    `SELECT pg.id, pg.code, pg.name, pg.published_version_id,
            bsr.max_qty::text AS max_qty,
            bsr.uom_code,
            cv.version_no AS published_version_no,
            cv.published_at,
            (SELECT count(*)::int FROM studio.config_versions v WHERE v.product_group_id = pg.id) AS version_count,
            (SELECT count(*)::int FROM studio.config_drafts d WHERE d.product_group_id = pg.id) AS draft_count,
            COALESCE(
              json_agg(
                json_build_object(
                  'id', p.id,
                  'code', p.code,
                  'name', p.name,
                  'description', p.description,
                  'kind', p.kind,
                  'uom', p.uom_code,
                  'trackingMode', p.tracking_mode
                )
                ORDER BY p.code
              )
              FILTER (WHERE p.id IS NOT NULL),
              '[]'::json
            ) AS products
     FROM core.product_groups pg
     LEFT JOIN LATERAL (
       SELECT max_qty, uom_code
       FROM core.batch_sizing_rules
       WHERE product_group_id = pg.id
       ORDER BY id
       LIMIT 1
     ) bsr ON true
     LEFT JOIN studio.config_versions cv ON cv.id = pg.published_version_id
     LEFT JOIN core.product_group_products pgp ON pgp.group_id = pg.id
     LEFT JOIN core.products p ON p.id = pgp.product_id
     GROUP BY pg.id, bsr.max_qty, bsr.uom_code, cv.version_no, cv.published_at
     ORDER BY pg.code ASC`,
  );
  const items = result.rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    publishedVersionId: row.published_version_id,
    publishedVersionNo: row.published_version_no,
    publishedAt: row.published_at,
    maxBatchQty: row.max_qty,
    uom: row.uom_code,
    versionCount: row.version_count,
    draftCount: row.draft_count,
    productCount: (row.products ?? []).length,
    products: row.products ?? [],
    status: row.published_version_id ? 'published' : row.draft_count > 0 ? 'draft' : 'unpublished',
  }));
  return listResponse(items, { limit: 500, offset: 0, total: items.length, sort: 'code.asc' });
}

export async function getProductGroup(actor: Actor, productGroupIdOrCode: string) {
  assertPermission(actor, 'studio.edit');
  const listed = await listProductGroups(actor);
  const match = listed.items.find(
    (item) => item.id === productGroupIdOrCode || item.code === productGroupIdOrCode,
  );
  if (!match) throw new AppError(404, 'NOT_FOUND', 'Product family was not found');
  return match;
}

export async function assignProductsToGroup(actor: Actor, productGroupId: string, input: unknown) {
  assertPermission(actor, 'products.manage');
  const body = z.object({ productIds: z.array(z.string().uuid()).min(1) }).parse(input);
  return withTx(async (client) => {
    const group = await one(client, 'SELECT id FROM core.product_groups WHERE id = $1', [productGroupId]);
    if (!group) throw new AppError(404, 'NOT_FOUND', 'Product family was not found');
    for (const productId of body.productIds) {
      const product = await one(client, 'SELECT id FROM core.products WHERE id = $1', [productId]);
      if (!product) throw new AppError(404, 'NOT_FOUND', `Product ${productId} was not found`);
      await client.query(
        `INSERT INTO core.product_group_products (group_id, product_id)
         VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [productGroupId, productId],
      );
    }
    return { ok: true, productGroupId, productIds: body.productIds };
  });
}

export async function removeProductFromGroup(actor: Actor, productGroupId: string, productId: string) {
  assertPermission(actor, 'products.manage');
  return withTx(async (client) => {
    const result = await client.query(
      'DELETE FROM core.product_group_products WHERE group_id = $1 AND product_id = $2',
      [productGroupId, productId],
    );
    if (!result.rowCount) {
      throw new AppError(404, 'NOT_FOUND', 'Product is not linked to this family');
    }
    return { ok: true };
  });
}

function parseSimpleCsv(text: string) {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  const header = (lines.shift() ?? '').split(',').map((cell) => cell.trim());
  return lines.map((line, index) => {
    const cells = line.split(',').map((cell) => cell.trim());
    const raw = Object.fromEntries(header.map((key, cell) => [key, cells[cell] ?? '']));
    return { row: index + 2, raw };
  });
}

function normalizeProductImportRow(raw: Record<string, string>) {
  const pick = (...keys: string[]) => {
    for (const key of keys) {
      const hit = Object.entries(raw).find(([k]) => k.trim().toLowerCase() === key.toLowerCase());
      if (hit?.[1]?.trim()) return hit[1].trim();
    }
    return '';
  };
  const kindRaw = pick('kind', 'type', 'productKind').toUpperCase();
  const kind = kindRaw === 'SFG' || kindRaw === 'SEMI' || kindRaw === 'SEMI-FINISHED' ? 'SFG' : 'FG';
  const trackingRaw = pick('trackingMode', 'tracking', 'tracking_mode').toLowerCase();
  const trackingMode =
    trackingRaw === 'serialized' || trackingRaw === 'serial'
      ? 'serialized'
      : trackingRaw === 'mixed'
        ? 'mixed'
        : 'batch';
  return {
    code: pick('code', 'productCode', 'product_code').toUpperCase(),
    name: pick('name', 'productName', 'product_name'),
    description: pick('description', 'desc', 'productDescription'),
    kind: kind as 'FG' | 'SFG',
    uom: pick('uom', 'uomCode', 'uom_code').toUpperCase() || 'KG',
    trackingMode: trackingMode as 'batch' | 'serialized' | 'mixed',
  };
}

export async function previewProductFamilyImport(
  actor: Actor,
  productGroupId: string,
  filename: string,
  csv: string,
) {
  assertPermission(actor, 'products.manage');
  const rows = parseSimpleCsv(csv);
  return withTx(async (tx) => {
    const group = await one(tx, 'SELECT id FROM core.product_groups WHERE id = $1', [productGroupId]);
    if (!group) throw new AppError(404, 'NOT_FOUND', 'Product family was not found');
    const id = randomUUID();
    const stored: Array<{
      row: number;
      raw: Record<string, string>;
      errors: string[];
      action?: 'create' | 'link' | 'create_and_link';
    }> = [];

    for (const row of rows) {
      const normalized = normalizeProductImportRow(row.raw);
      const errors: string[] = [];
      if (!normalized.code) errors.push('code is required');
      if (!normalized.name) errors.push('name is required');
      if (!normalized.uom) errors.push('uom is required');

      let action: 'create' | 'link' | 'create_and_link' | undefined;
      if (errors.length === 0) {
        const existing = await one<{ id: string; kind: string }>(
          tx,
          'SELECT id, kind FROM core.products WHERE code = $1',
          [normalized.code],
        );
        if (existing) {
          const linked = await one(
            tx,
            'SELECT 1 FROM core.product_group_products WHERE group_id = $1 AND product_id = $2',
            [productGroupId, existing.id],
          );
          if (linked) errors.push('Product is already in this family');
          else action = 'link';
        } else {
          action = 'create_and_link';
        }
      }

      stored.push({
        row: row.row,
        raw: {
          ...row.raw,
          code: normalized.code,
          name: normalized.name,
          description: normalized.description,
          kind: normalized.kind,
          uom: normalized.uom,
          trackingMode: normalized.trackingMode,
          _action: action ?? '',
        },
        errors,
        action,
      });
    }

    const ok = stored.filter((row) => row.errors.length === 0).length;
    await tx.query(
      `INSERT INTO integration.import_batches (id, filename, status, created_by, summary)
       VALUES ($1, $2, 'preview', $3, $4)`,
      [
        id,
        filename,
        actor.id,
        {
          type: 'product_family_products',
          productGroupId,
          rows: rows.length,
          ok,
          failed: rows.length - ok,
        },
      ],
    );
    for (const row of stored) {
      await tx.query(
        `INSERT INTO integration.import_rows (id, batch_id, row_no, raw, errors)
         VALUES ($1, $2, $3, $4, $5)`,
        [randomUUID(), id, row.row, row.raw, JSON.stringify(row.errors)],
      );
    }
    return {
      id,
      rows: stored.map(({ row, raw, errors, action }) => ({ row, raw, errors, action })),
      summary: { rows: rows.length, ok, failed: rows.length - ok },
    };
  });
}

export async function commitProductFamilyImport(actor: Actor, productGroupId: string, importId: string) {
  assertPermission(actor, 'products.manage');
  return withTx(async (tx) => {
    const batch = await one<{ status: string; summary: { type?: string; productGroupId?: string } }>(
      tx,
      'SELECT status, summary FROM integration.import_batches WHERE id = $1 FOR UPDATE',
      [importId],
    );
    if (!batch) throw new AppError(404, 'NOT_FOUND', 'Import was not found');
    if (batch.status !== 'preview') throw new AppError(409, 'INVALID_STATE_TRANSITION', 'Import is not a preview');
    if (batch.summary?.type !== 'product_family_products' || batch.summary.productGroupId !== productGroupId) {
      throw new AppError(422, 'VALIDATION_FAILED', 'Import does not belong to this product family');
    }

    const group = await one(tx, 'SELECT id FROM core.product_groups WHERE id = $1', [productGroupId]);
    if (!group) throw new AppError(404, 'NOT_FOUND', 'Product family was not found');

    const rows = await many<{ row_no: number; raw: Record<string, string>; errors: unknown }>(
      tx,
      'SELECT row_no, raw, errors FROM integration.import_rows WHERE batch_id = $1 ORDER BY row_no',
      [importId],
    );

    const linked: Array<{ id: string; code: string; created: boolean }> = [];
    for (const row of rows) {
      const errors = Array.isArray(row.errors)
        ? row.errors
        : typeof row.errors === 'string'
          ? (JSON.parse(row.errors) as string[])
          : [];
      if (errors.length > 0) continue;

      const normalized = normalizeProductImportRow(row.raw);
      let product = await one<{ id: string; code: string }>(
        tx,
        'SELECT id, code FROM core.products WHERE code = $1',
        [normalized.code],
      );
      let created = false;
      if (!product) {
        const id = randomUUID();
        await tx.query(
          `INSERT INTO core.products (id, code, name, description, kind, uom_code, tracking_mode)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            id,
            normalized.code,
            normalized.name,
            normalized.description,
            normalized.kind,
            normalized.uom,
            normalized.trackingMode,
          ],
        );
        product = { id, code: normalized.code };
        created = true;
      }
      await tx.query(
        `INSERT INTO core.product_group_products (group_id, product_id)
         VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [productGroupId, product.id],
      );
      linked.push({ id: product.id, code: product.code, created });
    }

    await tx.query(`UPDATE integration.import_batches SET status = 'committed' WHERE id = $1`, [importId]);
    return { id: importId, linked };
  });
}

export async function listFactoryProductGroups(actor: Actor, factoryId: string) {
  assertPermission(actor, 'factories.view');
  if (!covers(actor, { factoryId })) throw new AppError(403, 'FORBIDDEN', 'Factory is outside your scope');
  const exists = await pool.query('SELECT id FROM core.factories WHERE id = $1', [factoryId]);
  if (!exists.rowCount) throw new AppError(404, 'NOT_FOUND', 'Factory was not found');

  const result = await pool.query<{
    id: string;
    code: string;
    name: string;
    published_version_id: string | null;
    max_qty: string | null;
    uom_code: string | null;
    published_version_no: number | null;
    published_at: string | null;
    version_count: number;
    draft_count: number;
    has_design_board: boolean;
    products: { id: string; code: string; name: string }[] | null;
  }>(
    `SELECT pg.id, pg.code, pg.name, pg.published_version_id,
            bsr.max_qty::text AS max_qty,
            bsr.uom_code,
            cv.version_no AS published_version_no,
            cv.published_at,
            (SELECT count(*)::int FROM studio.config_versions v WHERE v.product_group_id = pg.id) AS version_count,
            (SELECT count(*)::int FROM studio.config_drafts d WHERE d.product_group_id = pg.id) AS draft_count,
            EXISTS (
              SELECT 1 FROM studio.design_boards db
              WHERE db.factory_id = fpg.factory_id AND db.product_group_id = pg.id
                AND jsonb_array_length(COALESCE(db.document->'nodes', '[]'::jsonb)) > 0
            ) AS has_design_board,
            COALESCE(
              json_agg(json_build_object('id', p.id, 'code', p.code, 'name', p.name) ORDER BY p.code)
              FILTER (WHERE p.id IS NOT NULL),
              '[]'::json
            ) AS products
     FROM core.factory_product_groups fpg
     JOIN core.product_groups pg ON pg.id = fpg.product_group_id
     LEFT JOIN LATERAL (
       SELECT max_qty, uom_code
       FROM core.batch_sizing_rules
       WHERE product_group_id = pg.id
       ORDER BY id
       LIMIT 1
     ) bsr ON true
     LEFT JOIN studio.config_versions cv ON cv.id = pg.published_version_id
     LEFT JOIN core.product_group_products pgp ON pgp.group_id = pg.id
     LEFT JOIN core.products p ON p.id = pgp.product_id
     WHERE fpg.factory_id = $1
     GROUP BY pg.id, fpg.factory_id, bsr.max_qty, bsr.uom_code, cv.version_no, cv.published_at
     ORDER BY pg.code ASC`,
    [factoryId],
  );
  const items = result.rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    publishedVersionId: row.published_version_id,
    publishedVersionNo: row.published_version_no,
    publishedAt: row.published_at,
    maxBatchQty: row.max_qty,
    uom: row.uom_code,
    versionCount: row.version_count,
    draftCount: row.draft_count,
    hasDesignBoard: row.has_design_board,
    productCount: (row.products ?? []).length,
    products: row.products ?? [],
    status: row.published_version_id ? 'published' : row.draft_count > 0 ? 'draft' : 'unpublished',
  }));
  return listResponse(items, { limit: 500, offset: 0, total: items.length, sort: 'code.asc' });
}

export async function assignProductGroupToFactory(actor: Actor, factoryId: string, input: unknown) {
  assertPermission(actor, 'factories.manage');
  if (!covers(actor, { factoryId })) throw new AppError(403, 'FORBIDDEN', 'Factory is outside your scope');
  const body = z.object({ productGroupId: z.string().uuid() }).parse(input);
  return withTx(async (client) => {
    const factory = await one(client, 'SELECT id FROM core.factories WHERE id = $1', [factoryId]);
    if (!factory) throw new AppError(404, 'NOT_FOUND', 'Factory was not found');
    const group = await one<{ id: string; code: string; name: string }>(
      client,
      'SELECT id, code, name FROM core.product_groups WHERE id = $1',
      [body.productGroupId],
    );
    if (!group) throw new AppError(404, 'NOT_FOUND', 'Product family was not found');
    await client.query(
      `INSERT INTO core.factory_product_groups (factory_id, product_group_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [factoryId, body.productGroupId],
    );
    return { factoryId, productGroupId: group.id, code: group.code, name: group.name };
  });
}

export async function unassignProductGroupFromFactory(actor: Actor, factoryId: string, productGroupId: string) {
  assertPermission(actor, 'factories.manage');
  if (!covers(actor, { factoryId })) throw new AppError(403, 'FORBIDDEN', 'Factory is outside your scope');
  return withTx(async (client) => {
    const result = await client.query(
      'DELETE FROM core.factory_product_groups WHERE factory_id = $1 AND product_group_id = $2',
      [factoryId, productGroupId],
    );
    if (!result.rowCount) throw new AppError(404, 'NOT_FOUND', 'Product family is not assigned to this factory');
    return { ok: true };
  });
}

async function assertValidParent(
  client: import('pg').PoolClient,
  parentId: string | null | undefined,
  factoryId: string,
  kind: string,
  selfId?: string,
) {
  if (!parentId) return null;
  const parent = await one<{ id: string; factory_id: string; kind: string }>(
    client,
    'SELECT id, factory_id, kind FROM core.locations WHERE id = $1',
    [parentId],
  );
  if (!parent) throw new AppError(404, 'NOT_FOUND', 'Parent location was not found');
  if (parent.factory_id !== factoryId) throw new AppError(422, 'VALIDATION_FAILED', 'Parent must be in the same factory');
  if (parent.kind !== kind) throw new AppError(422, 'VALIDATION_FAILED', 'Parent must be the same location kind');
  if (selfId && parent.id === selfId) throw new AppError(422, 'VALIDATION_FAILED', 'Location cannot be its own parent');
  if (selfId) {
    // Prevent cycles: walk up from parent and ensure self is not an ancestor.
    let cursor: string | null = parentId;
    const guard = new Set<string>();
    while (cursor) {
      if (cursor === selfId) throw new AppError(422, 'VALIDATION_FAILED', 'Parent would create a cycle');
      if (guard.has(cursor)) break;
      guard.add(cursor);
      const next = await one<{ parent_id: string | null }>(client, 'SELECT parent_id FROM core.locations WHERE id = $1', [cursor]);
      cursor = next?.parent_id ?? null;
    }
  }
  return parentId;
}

export async function createLocation(actor: Actor, input: unknown) {
  assertPermission(actor, 'factories.manage');
  const body = named
    .extend({
      kind: z.enum(['warehouse', 'input', 'output', 'hold', 'scrap']),
      factoryId: z.string().uuid(),
      workstationId: z.string().uuid().optional(),
      parentId: z.string().uuid().nullable().optional(),
    })
    .parse(input);
  if (!covers(actor, { factoryId: body.factoryId, workstationId: body.workstationId })) {
    throw new AppError(403, 'FORBIDDEN', 'Location is outside your scope');
  }
  return withTx(async (client) => {
    const parentId = await assertValidParent(client, body.parentId, body.factoryId, body.kind);
    const id = randomUUID();
    await client.query(
      `INSERT INTO core.locations (id, code, name, kind, factory_id, workstation_id, parent_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, body.code, body.name, body.kind, body.factoryId, body.workstationId ?? null, parentId],
    );
    return { id, ...body, parentId };
  });
}

export async function listLocations(
  actor: Actor,
  query: { kind?: string; factoryId?: string; search?: string } = {},
) {
  assertPermission(actor, 'factories.view');
  const result = await pool.query<{
    id: string;
    code: string;
    name: string;
    kind: string;
    factory_id: string;
    factory_code: string;
    factory_name: string;
    workstation_id: string | null;
    parent_id: string | null;
  }>(
    `SELECT l.id, l.code, l.name, l.kind, l.factory_id, f.code AS factory_code, f.name AS factory_name,
            l.workstation_id, l.parent_id
     FROM core.locations l
     JOIN core.factories f ON f.id = l.factory_id
     WHERE ($1::text IS NULL OR l.kind = $1)
       AND ($2::uuid IS NULL OR l.factory_id = $2)
       AND (
         $3::text IS NULL
         OR l.code ILIKE '%' || $3 || '%'
         OR l.name ILIKE '%' || $3 || '%'
       )
     ORDER BY l.code ASC
     LIMIT 500`,
    [query.kind ?? null, query.factoryId ?? null, query.search?.trim() || null],
  );
  const flat = result.rows
    .filter((row) => covers(actor, { factoryId: row.factory_id, workstationId: row.workstation_id ?? undefined }))
    .map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      kind: row.kind,
      factoryId: row.factory_id,
      factoryCode: row.factory_code,
      factoryName: row.factory_name,
      workstationId: row.workstation_id,
      parentId: row.parent_id,
    }));
  const byParent = new Map<string | null, typeof flat>();
  for (const item of flat) {
    const key = item.parentId;
    const bucket = byParent.get(key) ?? [];
    bucket.push(item);
    byParent.set(key, bucket);
  }
  const items: Array<(typeof flat)[number] & { depth: number; path: string }> = [];
  const walk = (parentId: string | null, depth: number, pathPrefix: string) => {
    for (const item of byParent.get(parentId) ?? []) {
      const path = pathPrefix ? `${pathPrefix}/${item.code}` : item.code;
      items.push({ ...item, depth, path });
      walk(item.id, depth + 1, path);
    }
  };
  walk(null, 0, '');
  // Orphans (parent missing from filtered set) append at root.
  const seen = new Set(items.map((item) => item.id));
  for (const item of flat) {
    if (!seen.has(item.id)) items.push({ ...item, depth: 0, path: item.code });
  }
  return listResponse(items, { limit: 500, offset: 0, total: items.length, sort: 'hierarchy.asc' }, {
    ...(query.kind ? { kind: query.kind } : {}),
    ...(query.factoryId ? { factoryId: query.factoryId } : {}),
  });
}

export async function updateLocation(actor: Actor, locationId: string, input: unknown) {
  assertPermission(actor, 'factories.manage');
  const body = z
    .object({
      code: z.string().trim().min(1).max(40).optional(),
      name: z.string().trim().min(1).max(120).optional(),
      kind: z.enum(['warehouse', 'input', 'output', 'hold', 'scrap']).optional(),
      factoryId: z.string().uuid().optional(),
      workstationId: z.string().uuid().nullable().optional(),
      parentId: z.string().uuid().nullable().optional(),
    })
    .parse(input);
  return withTx(async (client) => {
    const existing = await one<{
      id: string;
      code: string;
      name: string;
      kind: string;
      factory_id: string;
      workstation_id: string | null;
      parent_id: string | null;
    }>(
      client,
      'SELECT id, code, name, kind, factory_id, workstation_id, parent_id FROM core.locations WHERE id = $1 FOR UPDATE',
      [locationId],
    );
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Location was not found');
    if (!covers(actor, { factoryId: existing.factory_id, workstationId: existing.workstation_id ?? undefined })) {
      throw new AppError(403, 'FORBIDDEN', 'Location is outside your scope');
    }
    const nextFactoryId = body.factoryId ?? existing.factory_id;
    const nextWorkstationId =
      body.workstationId === undefined ? existing.workstation_id : body.workstationId;
    const nextKind = body.kind ?? existing.kind;
    const nextParentId =
      body.parentId === undefined
        ? existing.parent_id
        : await assertValidParent(client, body.parentId, nextFactoryId, nextKind, locationId);
    if (!covers(actor, { factoryId: nextFactoryId, workstationId: nextWorkstationId ?? undefined })) {
      throw new AppError(403, 'FORBIDDEN', 'Target factory is outside your scope');
    }
    await client.query(
      `UPDATE core.locations
       SET code = $2, name = $3, kind = $4, factory_id = $5, workstation_id = $6, parent_id = $7
       WHERE id = $1`,
      [
        locationId,
        body.code ?? existing.code,
        body.name ?? existing.name,
        nextKind,
        nextFactoryId,
        nextWorkstationId,
        nextParentId,
      ],
    );
    return {
      id: locationId,
      code: body.code ?? existing.code,
      name: body.name ?? existing.name,
      kind: nextKind,
      factoryId: nextFactoryId,
      workstationId: nextWorkstationId,
      parentId: nextParentId,
    };
  });
}

export async function deleteLocation(actor: Actor, locationId: string) {
  assertPermission(actor, 'factories.manage');
  return withTx(async (client) => {
    const existing = await one<{ id: string; factory_id: string; workstation_id: string | null }>(
      client,
      'SELECT id, factory_id, workstation_id FROM core.locations WHERE id = $1 FOR UPDATE',
      [locationId],
    );
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Location was not found');
    if (!covers(actor, { factoryId: existing.factory_id, workstationId: existing.workstation_id ?? undefined })) {
      throw new AppError(403, 'FORBIDDEN', 'Location is outside your scope');
    }
    const child = await one(client, 'SELECT 1 FROM core.locations WHERE parent_id = $1 LIMIT 1', [locationId]);
    if (child) throw new AppError(409, 'CONFLICT', 'Remove child locations first');
    const used = await one(client, 'SELECT 1 FROM ops.inventory_balances WHERE location_id = $1 LIMIT 1', [locationId]);
    if (used) throw new AppError(409, 'CONFLICT', 'Location has inventory balances and cannot be deleted');
    await client.query('DELETE FROM core.locations WHERE id = $1', [locationId]);
    return { id: locationId, deleted: true };
  });
}

export async function createDevice(actor: Actor, input: unknown) {
  assertPermission(actor, 'factories.manage');
  const body = named.extend({ factoryId: z.string().uuid(), workstationId: z.string().uuid().optional() }).parse(input);
  if (!covers(actor, { factoryId: body.factoryId })) throw new AppError(403, 'FORBIDDEN', 'Factory is outside your scope');
  const id = randomUUID();
  await pool.query(
    'INSERT INTO core.devices (id, code, name, factory_id, workstation_id) VALUES ($1, $2, $3, $4, $5)',
    [id, body.code, body.name, body.factoryId, body.workstationId ?? null],
  );
  return { id, ...body, status: 'active' };
}

export async function machineByCode(code: string) {
  const client = await pool.connect();
  try {
    return await one(
      client,
      `SELECT m.id, m.code, m.name, m.status, m.workstation_id, s.factory_id, w.shopfloor_id,
              ms.current_job_id, ms.current_assignment_id, ms.status AS runtime_status
       FROM core.machines m
       JOIN core.workstations w ON w.id = m.workstation_id
       JOIN core.shopfloors s ON s.id = w.shopfloor_id
       LEFT JOIN ops.machine_state ms ON ms.machine_id = m.id
       WHERE m.code = $1`,
      [code],
    );
  } finally {
    client.release();
  }
}
