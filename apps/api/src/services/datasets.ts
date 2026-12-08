import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { listResponse } from '@imake/shared';
import { pool } from '../db/pool.js';
import { AppError } from '../http.js';
import { assertPermission, type Actor } from './auth.js';

const itemSchema = z.object({
  id: z.string().trim().min(1).max(40),
  value: z.string().trim().min(1).max(64),
  label: z.string().trim().min(1).max(120),
  active: z.boolean().default(true),
});

const datasetBodySchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .transform((value) => value.toUpperCase())
    .refine((value) => /^[A-Z0-9][A-Z0-9_-]{0,39}$/.test(value), 'Use a code like SHIFTS or OPERATORS'),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(400).default(''),
  items: z.array(itemSchema).max(500).default([]),
});

export type DatasetItem = z.infer<typeof itemSchema>;

export type Dataset = {
  id: string;
  code: string;
  name: string;
  description: string;
  items: DatasetItem[];
  updatedAt: string;
};

type DatasetRow = {
  id: string;
  code: string;
  name: string;
  description: string;
  items: unknown;
  updated_at: Date | string;
};

function parseItems(value: unknown): DatasetItem[] {
  const parsed = z.array(itemSchema).safeParse(value);
  return parsed.success ? parsed.data : [];
}

function toDataset(row: DatasetRow): Dataset {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description ?? '',
    items: parseItems(row.items),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

function assertUniqueItemValues(items: DatasetItem[]) {
  const seen = new Set<string>();
  for (const item of items) {
    const key = item.value.trim().toLowerCase();
    if (seen.has(key)) {
      throw new AppError(400, 'VALIDATION_FAILED', `Duplicate selection value “${item.value}”`);
    }
    seen.add(key);
  }
}

export async function listDatasets(actor: Actor) {
  assertPermission(actor, 'factories.view');
  const result = await pool.query<DatasetRow>(
    `SELECT id, code, name, description, items, updated_at
       FROM studio.datasets
      ORDER BY name ASC, code ASC`,
  );
  const items = result.rows.map(toDataset);
  return listResponse(items, { limit: items.length || 1, offset: 0, total: items.length, sort: 'name.asc' });
}

export async function createDataset(actor: Actor, input: unknown) {
  assertPermission(actor, 'factories.manage');
  const body = datasetBodySchema.parse(input);
  assertUniqueItemValues(body.items);
  const existing = await pool.query<{ id: string }>(`SELECT id FROM studio.datasets WHERE code = $1`, [body.code]);
  if (existing.rows[0]) throw new AppError(409, 'CONFLICT', `Dataset ${body.code} already exists`);
  const id = randomUUID();
  const inserted = await pool.query<DatasetRow>(
    `INSERT INTO studio.datasets (id, code, name, description, items, updated_by)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)
     RETURNING id, code, name, description, items, updated_at`,
    [id, body.code, body.name, body.description, JSON.stringify(body.items), actor.id],
  );
  return toDataset(inserted.rows[0]!);
}

export async function updateDataset(actor: Actor, id: string, input: unknown) {
  assertPermission(actor, 'factories.manage');
  const body = datasetBodySchema.parse(input);
  assertUniqueItemValues(body.items);
  const clash = await pool.query<{ id: string }>(
    `SELECT id FROM studio.datasets WHERE code = $1 AND id <> $2`,
    [body.code, id],
  );
  if (clash.rows[0]) throw new AppError(409, 'CONFLICT', `Dataset ${body.code} already exists`);
  const updated = await pool.query<DatasetRow>(
    `UPDATE studio.datasets
        SET code = $2,
            name = $3,
            description = $4,
            items = $5::jsonb,
            updated_by = $6,
            updated_at = now()
      WHERE id = $1
      RETURNING id, code, name, description, items, updated_at`,
    [id, body.code, body.name, body.description, JSON.stringify(body.items), actor.id],
  );
  const row = updated.rows[0];
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Dataset not found');
  return toDataset(row);
}

export async function deleteDataset(actor: Actor, id: string) {
  assertPermission(actor, 'factories.manage');
  const result = await pool.query(`DELETE FROM studio.datasets WHERE id = $1`, [id]);
  if (!result.rowCount) throw new AppError(404, 'NOT_FOUND', 'Dataset not found');
  return { ok: true };
}
