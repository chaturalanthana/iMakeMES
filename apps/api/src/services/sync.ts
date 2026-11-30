import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { many, one, withTx } from '../db/tx.js';
import { AppError } from '../http.js';
import type { Actor } from './auth.js';

export async function bootstrap(actor: Actor, deviceId: string) {
  return withTx(async (client) => {
    const device = await one<{ factory_id: string; workstation_id: string | null; status: string }>(
      client,
      'SELECT factory_id, workstation_id, status FROM core.devices WHERE id = $1',
      [deviceId],
    );
    if (!device || device.status !== 'active') throw new AppError(404, 'NOT_FOUND', 'Device was not found');
    if (!device.workstation_id) throw new AppError(422, 'VALIDATION_FAILED', 'Bind the device to a workstation before bootstrap');
    const jobs = await many(
      client,
      `SELECT j.id, j.work_order_id, j.batch_id, j.flow_node_id, j.config_version_id, j.status, j.qty_target, b.code AS batch_code
       FROM core.jobs j JOIN core.batches b ON b.id = j.batch_id
       WHERE j.workstation_id = $1 AND j.status NOT IN ('complete', 'cancelled')`,
      [device.workstation_id],
    );
    const machines = await many(client, 'SELECT id, code, name, status FROM core.machines WHERE workstation_id = $1', [device.workstation_id]);
    const assignments = await many(
      client,
      `SELECT a.id, a.job_id, a.machine_id, a.status FROM core.machine_assignments a
       JOIN core.machines m ON m.id = a.machine_id WHERE m.workstation_id = $1 AND a.status = 'active'`,
      [device.workstation_id],
    );
    const bundles = await many(
      client,
      `SELECT b.document FROM studio.runtime_bundles b
       JOIN studio.config_versions v ON v.id = b.version_id AND v.status = 'published'
       WHERE b.workstation_id = $1`,
      [device.workstation_id],
    );
    const materials = await many(client, 'SELECT id, code, name, uom_code FROM core.materials WHERE status = $1', ['active']);
    const locations = await many(client, 'SELECT id, code, name, kind FROM core.locations WHERE factory_id = $1', [device.factory_id]);
    const cursor = await one<{ n: string }>(client, 'SELECT COALESCE(MAX(seq), 0)::text AS n FROM sync.change_feed');
    await client.query(
      `INSERT INTO sync.device_cursors (device_id, cursor) VALUES ($1, $2)
       ON CONFLICT (device_id) DO UPDATE SET cursor = EXCLUDED.cursor`,
      [deviceId, cursor?.n ?? '0'],
    );
    return {
      deviceId,
      cursor: cursor?.n ?? '0',
      jobs,
      machines,
      assignments,
      bundles: bundles.map((row) => row.document),
      materials,
      locations,
      user: { id: actor.id, name: actor.name, permissions: actor.permissions },
    };
  });
}

export async function pull(deviceId: string, cursor: string) {
  return withTx(async (client) => {
    const device = await one<{ factory_id: string }>(client, 'SELECT factory_id FROM core.devices WHERE id = $1', [deviceId]);
    if (!device) throw new AppError(404, 'NOT_FOUND', 'Device was not found');
    const changes = await many(
      client,
      `SELECT seq::text, entity, entity_id, payload, at
       FROM sync.change_feed
       WHERE seq > $1 AND (scope_factory_id = $2 OR scope_factory_id IS NULL)
       ORDER BY seq LIMIT 200`,
      [cursor, device.factory_id],
    );
    const next = changes.length > 0 ? changes[changes.length - 1]!.seq : cursor;
    return { cursor: next, changes };
  });
}

export async function createAttachment(eventId: string, sha256: string, size: number, mime: string) {
  const id = randomUUID();
  await withTx(async (client) => {
    await client.query(
      `INSERT INTO sync.attachments (id, event_id, sha256, size_bytes, mime, status) VALUES ($1,$2,$3,$4,$5,'uploading')`,
      [id, eventId, sha256, size, mime],
    );
  });
  await mkdir(path.join(config.attachmentDir, id), { recursive: true });
  return { id };
}

export async function saveChunk(attachmentId: string, chunkNo: number, bytes: Buffer) {
  await mkdir(path.join(config.attachmentDir, attachmentId), { recursive: true });
  await writeFile(path.join(config.attachmentDir, attachmentId, `${chunkNo}.part`), bytes);
  await withTx(async (client) => {
    await client.query(
      `INSERT INTO sync.attachment_chunks (attachment_id, chunk_no) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [attachmentId, chunkNo],
    );
    await client.query(
      `UPDATE sync.attachments SET received_bytes = received_bytes + $2 WHERE id = $1`,
      [attachmentId, bytes.length],
    );
  });
  return { attachmentId, chunkNo, bytes: bytes.length };
}

export async function completeAttachment(attachmentId: string) {
  const dir = path.join(config.attachmentDir, attachmentId);
  const parts = (await readdir(dir)).filter((name) => name.endsWith('.part')).sort((a, b) => Number(a.split('.')[0]) - Number(b.split('.')[0]));
  const buffers = [];
  for (const part of parts) buffers.push(await readFile(path.join(dir, part)));
  const blob = Buffer.concat(buffers);
  const digest = createHash('sha256').update(blob).digest('hex');
  const target = path.join(dir, 'blob');
  await writeFile(target, blob);
  return withTx(async (client) => {
    const row = await one<{ sha256: string }>(client, 'SELECT sha256 FROM sync.attachments WHERE id = $1', [attachmentId]);
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Attachment was not found');
    if (row.sha256 !== digest) {
      await rm(target, { force: true });
      throw new AppError(422, 'VALIDATION_FAILED', 'Attachment checksum does not match');
    }
    await client.query(`UPDATE sync.attachments SET status = 'complete' WHERE id = $1`, [attachmentId]);
    return { id: attachmentId, sha256: digest };
  });
}

