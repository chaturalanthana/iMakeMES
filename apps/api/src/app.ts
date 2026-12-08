import { listQuerySchema, syncPushSchema, workOrderInputSchema } from '@imake/shared';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { collectDefaultMetrics, register } from 'prom-client';
import { z } from 'zod';
import { pool } from './db/pool.js';
import { asyncRoute, correlation, errorHandler, AppError } from './http.js';
import { actorFromToken, issueOfflinePolicy, login, loginPin } from './services/auth.js';
import {
  assignMachine,
  commitCsv,
  decideChangeRequest,
  intakeWorkOrder,
  listWorkOrders,
  previewCsv,
  releaseWorkOrder,
} from './services/orders.js';
import {
  createDevice,
  createFactory,
  createLocation,
  createMachine,
  createMaterial,
  createProduct,
  assignProductGroupToFactory,
  assignProductsToGroup,
  commitProductFamilyImport,
  createProductGroup,
  createShopfloor,
  createWorkstation,
  deleteLocation,
  getProductGroup,
  listFactories,
  listFactoryProductGroups,
  listLocations,
  listProductGroups,
  listProducts,
  machineByCode,
  previewProductFamilyImport,
  removeProductFromGroup,
  unassignProductGroupFromFactory,
  updateLocation,
} from './services/masters.js';
import { grantLease, postEventOnline, pushSync, resolveConflict, revokeLease } from './services/execution.js';
import {
  getDesignBoard,
  getDraft,
  getTemplate,
  getVersion,
  listDrafts,
  listFactoryWorkstations,
  listTemplates,
  listVersions,
  publishVersion,
  putDesignBoard,
  resolveOperatorMachine,
  upsertFactoryWorkstation,
  upsertOperatorMachineBinding,
  reviewVersion,
  saveDraft,
  saveTemplate,
  simulate,
  submitDraft,
  updateDraft,
} from './services/studio.js';
import { createDataset, deleteDataset, listDatasets, updateDataset } from './services/datasets.js';
import { bootstrap, completeAttachment, createAttachment, pull, saveChunk } from './services/sync.js';
import { hashSecret, signIntegrationToken } from './services/auth.js';
import { deliverOutbox, replayOutbox } from './services/webhooks.js';
import { randomUUID, createHash } from 'node:crypto';
import { withTx, one, many } from './db/tx.js';

collectDefaultMetrics();

async function actor(req: express.Request) {
  const header = req.header('authorization') ?? '';
  const token = header.replace(/^Bearer\s+/i, '');
  if (!token) throw new AppError(401, 'UNAUTHENTICATED', 'Sign in required');
  return actorFromToken(token);
}

export function createApp() {
  const app = express();
  app.use(helmet());
  app.use(cors());
  app.use(express.json({ limit: '4mb' }));
  app.use(correlation);
  app.get('/healthz', (_req, res) => res.json({ ok: true }));
  app.get('/readyz', async (_req, res, next) => {
    try {
      await pool.query('SELECT 1');
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });
  app.get('/metrics', async (_req, res) => {
    res.setHeader('Content-Type', register.contentType);
    res.send(await register.metrics());
  });

  app.post('/v1/session', asyncRoute(async (req, res) => {
    const body = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
    res.json(await login(body.email, body.password));
  }));
  app.post('/v1/session/pin', asyncRoute(async (req, res) => {
    const body = z.object({ email: z.string().email(), pin: z.string().min(4).max(8) }).parse(req.body);
    res.json(await loginPin(body.email, body.pin));
  }));
  app.post('/v1/session/policy', asyncRoute(async (req, res) => {
    const current = await actor(req);
    const body = z.object({ deviceId: z.string().uuid(), hours: z.number().int().min(1).max(72).optional() }).parse(req.body);
    res.json(await issueOfflinePolicy(current, body.deviceId, body.hours));
  }));

  app.get('/v1/factories', asyncRoute(async (req, res) => res.json(await listFactories(await actor(req)))));
  app.post('/v1/factories', asyncRoute(async (req, res) => res.status(201).json(await createFactory(await actor(req), req.body))));
  app.post('/v1/shopfloors', asyncRoute(async (req, res) => res.status(201).json(await createShopfloor(await actor(req), req.body))));
  app.post('/v1/workstations', asyncRoute(async (req, res) => res.status(201).json(await createWorkstation(await actor(req), req.body))));
  app.post('/v1/machines', asyncRoute(async (req, res) => res.status(201).json(await createMachine(await actor(req), req.body))));
  app.get('/v1/machines/by-code/:code', asyncRoute(async (req, res) => {
    await actor(req);
    const row = await machineByCode(String(req.params.code));
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Machine was not found');
    res.json(row);
  }));
  app.get('/v1/operator/machines/:code', asyncRoute(async (req, res) => {
    res.json(await resolveOperatorMachine(await actor(req), decodeURIComponent(String(req.params.code))));
  }));
  app.put('/v1/operator/machines/:code', asyncRoute(async (req, res) => {
    const body = z
      .object({
        factoryId: z.string().uuid(),
        productGroupId: z.string().uuid(),
        machine: z.object({
          id: z.string().optional(),
          code: z.string().min(1),
          name: z.string().optional(),
          description: z.string().optional(),
        }),
        workstation: z
          .object({
            code: z.string().min(1),
            name: z.string().min(1),
            description: z.string().optional(),
            uom: z.string().optional(),
            uomConversions: z.array(z.unknown()).optional(),
            warehouseIds: z.array(z.string()).optional(),
            qcGates: z.array(z.unknown()).optional(),
            inForm: z.array(z.unknown()).optional(),
            outForm: z.array(z.unknown()).optional(),
            inFormActive: z.boolean().optional(),
            outFormActive: z.boolean().optional(),
          })
          .passthrough(),
      })
      .parse(req.body);
    const code = decodeURIComponent(String(req.params.code));
    res.json(
      await upsertOperatorMachineBinding(await actor(req), {
        factoryId: body.factoryId,
        productGroupId: body.productGroupId,
        machine: { ...body.machine, code: body.machine.code || code },
        workstation: {
          ...body.workstation,
          code: body.workstation.code,
          name: body.workstation.name,
        },
      }),
    );
  }));
  app.get('/v1/factories/:factoryId/workstations', asyncRoute(async (req, res) => {
    res.json(await listFactoryWorkstations(await actor(req), String(req.params.factoryId)));
  }));
  app.put('/v1/factories/:factoryId/workstations/:code', asyncRoute(async (req, res) => {
    res.json(
      await upsertFactoryWorkstation(
        await actor(req),
        String(req.params.factoryId),
        decodeURIComponent(String(req.params.code)),
        req.body?.config ?? req.body,
      ),
    );
  }));
  app.get('/v1/factories/:factoryId/product-groups/:groupId/design-board', asyncRoute(async (req, res) => {
    res.json(
      await getDesignBoard(await actor(req), String(req.params.factoryId), String(req.params.groupId)),
    );
  }));
  app.put('/v1/factories/:factoryId/product-groups/:groupId/design-board', asyncRoute(async (req, res) => {
    res.json(
      await putDesignBoard(
        await actor(req),
        String(req.params.factoryId),
        String(req.params.groupId),
        req.body?.document ?? req.body,
      ),
    );
  }));
  app.post('/v1/materials', asyncRoute(async (req, res) => res.status(201).json(await createMaterial(await actor(req), req.body))));
  app.get('/v1/products', asyncRoute(async (req, res) => {
    const kind = typeof req.query.kind === 'string' ? req.query.kind : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    res.json(await listProducts(await actor(req), { kind, search }));
  }));
  app.post('/v1/products', asyncRoute(async (req, res) => res.status(201).json(await createProduct(await actor(req), req.body))));
  app.get('/v1/product-groups', asyncRoute(async (req, res) => res.json(await listProductGroups(await actor(req)))));
  app.post('/v1/product-groups', asyncRoute(async (req, res) => res.status(201).json(await createProductGroup(await actor(req), req.body))));
  app.get('/v1/product-groups/:id', asyncRoute(async (req, res) => {
    res.json(await getProductGroup(await actor(req), String(req.params.id)));
  }));
  app.post('/v1/product-groups/:id/products', asyncRoute(async (req, res) => {
    res.status(201).json(await assignProductsToGroup(await actor(req), String(req.params.id), req.body));
  }));
  app.delete('/v1/product-groups/:id/products/:productId', asyncRoute(async (req, res) => {
    res.json(
      await removeProductFromGroup(await actor(req), String(req.params.id), String(req.params.productId)),
    );
  }));
  app.post('/v1/product-groups/:id/products/import', asyncRoute(async (req, res) => {
    const body = z.object({ filename: z.string().min(1), csv: z.string().min(1) }).parse(req.body);
    res.json(
      await previewProductFamilyImport(await actor(req), String(req.params.id), body.filename, body.csv),
    );
  }));
  app.post('/v1/product-groups/:id/products/import/:importId/commit', asyncRoute(async (req, res) => {
    res.json(
      await commitProductFamilyImport(await actor(req), String(req.params.id), String(req.params.importId)),
    );
  }));
  app.get('/v1/factories/:factoryId/product-groups', asyncRoute(async (req, res) => {
    res.json(await listFactoryProductGroups(await actor(req), String(req.params.factoryId)));
  }));
  app.post('/v1/factories/:factoryId/product-groups', asyncRoute(async (req, res) => {
    res
      .status(201)
      .json(await assignProductGroupToFactory(await actor(req), String(req.params.factoryId), req.body));
  }));
  app.delete('/v1/factories/:factoryId/product-groups/:groupId', asyncRoute(async (req, res) => {
    res.json(
      await unassignProductGroupFromFactory(
        await actor(req),
        String(req.params.factoryId),
        String(req.params.groupId),
      ),
    );
  }));
  app.get('/v1/locations', asyncRoute(async (req, res) => {
    const kind = typeof req.query.kind === 'string' ? req.query.kind : undefined;
    const factoryId = typeof req.query.factoryId === 'string' ? req.query.factoryId : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    res.json(await listLocations(await actor(req), { kind, factoryId, search }));
  }));
  app.post('/v1/locations', asyncRoute(async (req, res) => res.status(201).json(await createLocation(await actor(req), req.body))));
  app.put('/v1/locations/:id', asyncRoute(async (req, res) => {
    res.json(await updateLocation(await actor(req), String(req.params.id), req.body));
  }));
  app.delete('/v1/locations/:id', asyncRoute(async (req, res) => {
    res.json(await deleteLocation(await actor(req), String(req.params.id)));
  }));
  app.post('/v1/devices', asyncRoute(async (req, res) => res.status(201).json(await createDevice(await actor(req), req.body))));

  app.get('/v1/datasets', asyncRoute(async (req, res) => res.json(await listDatasets(await actor(req)))));
  app.post('/v1/datasets', asyncRoute(async (req, res) => res.status(201).json(await createDataset(await actor(req), req.body))));
  app.put('/v1/datasets/:id', asyncRoute(async (req, res) => {
    res.json(await updateDataset(await actor(req), String(req.params.id), req.body));
  }));
  app.delete('/v1/datasets/:id', asyncRoute(async (req, res) => {
    res.json(await deleteDataset(await actor(req), String(req.params.id)));
  }));

  app.post('/v1/studio/drafts', asyncRoute(async (req, res) => {
    const body = z.object({ productGroupId: z.string().uuid(), document: z.unknown() }).parse(req.body);
    res.status(201).json(await saveDraft(await actor(req), body.productGroupId, body.document));
  }));
  app.put('/v1/studio/drafts/:id', asyncRoute(async (req, res) => {
    const body = z.object({ document: z.unknown() }).parse(req.body);
    res.json(await updateDraft(await actor(req), String(req.params.id), body.document));
  }));
  app.get('/v1/studio/drafts/:id', asyncRoute(async (req, res) => res.json(await getDraft(await actor(req), String(req.params.id)))));
  app.get('/v1/studio/product-groups/:id/drafts', asyncRoute(async (req, res) => res.json(await listDrafts(await actor(req), String(req.params.id)))));
  app.get('/v1/studio/product-groups/:id/versions', asyncRoute(async (req, res) => res.json(await listVersions(await actor(req), String(req.params.id)))));
  app.get('/v1/studio/versions/:id', asyncRoute(async (req, res) => res.json(await getVersion(await actor(req), String(req.params.id)))));
  app.post('/v1/studio/drafts/:id/submit', asyncRoute(async (req, res) => res.json(await submitDraft(await actor(req), String(req.params.id)))));
  app.post('/v1/studio/versions/:id/review', asyncRoute(async (req, res) => {
    const body = z.object({ decision: z.enum(['approve', 'reject']), comment: z.string().optional() }).parse(req.body);
    res.json(await reviewVersion(await actor(req), String(req.params.id), body.decision, body.comment));
  }));
  app.post('/v1/studio/versions/:id/publish', asyncRoute(async (req, res) => res.json(await publishVersion(await actor(req), String(req.params.id)))));
  app.post('/v1/studio/simulate', asyncRoute(async (req, res) => {
    const body = z.object({ document: z.unknown(), qty: z.string() }).parse(req.body);
    res.json(simulate(body.document, body.qty));
  }));
  app.get('/v1/studio/templates', asyncRoute(async (req, res) => res.json(await listTemplates(await actor(req)))));
  app.get('/v1/studio/templates/:id', asyncRoute(async (req, res) => res.json(await getTemplate(await actor(req), String(req.params.id)))));
  app.post('/v1/studio/templates', asyncRoute(async (req, res) => {
    const body = z.object({ name: z.string().min(1), document: z.unknown() }).parse(req.body);
    res.status(201).json(await saveTemplate(await actor(req), body.name, body.document));
  }));

  app.get('/v1/work-orders', asyncRoute(async (req, res) => {
    const query = listQuerySchema.parse(req.query);
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const page = await listWorkOrders(await actor(req), { limit: query.limit, offset: query.offset, search: query.search, status });
    res.json({
      items: page.items,
      page: { limit: query.limit, offset: query.offset, total: page.total, hasMore: query.offset + page.items.length < page.total, nextCursor: null },
      sort: query.sort ?? 'createdAt.desc',
      filters: status ? { status } : {},
    });
  }));
  app.post('/v1/work-orders', asyncRoute(async (req, res) => {
    const current = await actor(req);
    const body = workOrderInputSchema.parse({ ...req.body, source: req.body?.source ?? 'manual' });
    res.status(201).json(await intakeWorkOrder(current, body));
  }));
  app.post('/v1/work-orders/:id/release', asyncRoute(async (req, res) => res.json(await releaseWorkOrder(await actor(req), String(req.params.id)))));
  app.post('/v1/work-orders/imports', asyncRoute(async (req, res) => {
    const body = z.object({ filename: z.string().default('upload.csv'), csv: z.string().min(1) }).parse(req.body);
    res.json(await previewCsv(await actor(req), body.filename, body.csv));
  }));
  app.post('/v1/work-orders/imports/:id/commit', asyncRoute(async (req, res) => res.json(await commitCsv(await actor(req), String(req.params.id)))));
  app.post('/v1/work-order-changes/:id', asyncRoute(async (req, res) => {
    const body = z.object({ decision: z.enum(['approve', 'reject']) }).parse(req.body);
    res.json(await decideChangeRequest(await actor(req), String(req.params.id), body.decision));
  }));
  app.post('/v1/jobs/:id/assignments', asyncRoute(async (req, res) => {
    const body = z.object({ machineId: z.string().uuid() }).parse(req.body);
    res.status(201).json(await assignMachine(await actor(req), String(req.params.id), body.machineId));
  }));

  app.post('/v1/events', asyncRoute(async (req, res) => res.status(201).json(await postEventOnline(await actor(req), req.body))));
  app.post('/v1/leases', asyncRoute(async (req, res) => {
    const body = z.object({
      machineId: z.string().uuid(),
      deviceId: z.string().uuid(),
      hours: z.number().optional(),
      materialId: z.string().uuid().optional(),
      locationId: z.string().uuid().optional(),
      qty: z.string().optional(),
    }).parse(req.body);
    res.status(201).json(await grantLease(await actor(req), body));
  }));
  app.post('/v1/leases/:id/revoke', asyncRoute(async (req, res) => res.json(await revokeLease(await actor(req), String(req.params.id)))));
  app.get('/v1/board', asyncRoute(async (req, res) => {
    await actor(req);
    const rows = await withTx((client) => many(client, `SELECT m.id, m.code, m.name, ms.status, ms.current_job_id AS "currentJobId" FROM core.machines m LEFT JOIN ops.machine_state ms ON ms.machine_id = m.id ORDER BY m.code`));
    res.json({ items: rows, page: { limit: rows.length, offset: 0, total: rows.length, hasMore: false, nextCursor: null }, sort: 'code.asc', filters: {} });
  }));
  app.get('/v1/ledger', asyncRoute(async (req, res) => {
    await actor(req);
    const query = listQuerySchema.parse(req.query);
    const rows = await withTx((client) => many(client, `
      SELECT
        event_id AS "eventId",
        received_at AS "receivedAt",
        event_type AS "eventType",
        status,
        reverses_event_id AS "reversesEventId",
        replaces_event_id AS "replacesEventId",
        related_event_ids AS "relatedEventIds",
        occurred_at AS "occurredAt",
        device_id AS "deviceId",
        local_sequence AS "localSequence",
        lease_epoch AS "leaseEpoch",
        policy_id AS "policyId",
        factory_id AS "factoryId",
        shopfloor_id AS "shopfloorId",
        workstation_id AS "workstationId",
        machine_id AS "machineId",
        work_order_id AS "workOrderId",
        job_id AS "jobId",
        assignment_id AS "assignmentId",
        product_id AS "productId",
        product_group_id AS "productGroupId",
        batch_id AS "batchId",
        piece_id AS "pieceId",
        source_batch_ids AS "sourceBatchIds",
        source_piece_ids AS "sourcePieceIds",
        material_id AS "materialId",
        supplier_lot AS "supplierLot",
        erp_lot AS "erpLot",
        quantity,
        uom,
        base_quantity AS "baseQuantity",
        base_uom AS "baseUom",
        from_location_id AS "fromLocationId",
        to_location_id AS "toLocationId",
        transfer_id AS "transferId",
        accepted_qty AS "acceptedQty",
        rejected_qty AS "rejectedQty",
        discrepancy_reason AS "discrepancyReason",
        qc_grade AS "qcGrade",
        qc_result AS "qcResult",
        hold_id AS "holdId",
        scrap_qty AS "scrapQty",
        scrap_reason AS "scrapReason",
        rework_loop AS "reworkLoop",
        operator_id AS "operatorId",
        approver_id AS "approverId",
        override_flag AS "overrideFlag",
        override_reason AS "overrideReason",
        config_version_id AS "configVersionId",
        rule_version_hash AS "ruleVersionHash",
        integration_source AS "integrationSource",
        external_ref AS "externalRef",
        edge_id AS "edgeId",
        flow_node_id AS "flowNodeId",
        receipt_mode AS "receiptMode",
        tracking_mode AS "trackingMode",
        remaining_qty AS "remainingQty",
        resolution_of AS "resolutionOf",
        resolution_decision AS "resolutionDecision",
        reason,
        batch_code AS "batchCode",
        machine_code AS "machineCode",
        product_code AS "productCode",
        material_code AS "materialCode",
        operator_code AS "operatorCode",
        factory_code AS "factoryCode",
        reservation_id AS "reservationId",
        sync_batch_id AS "syncBatchId",
        input_qty AS "inputQty",
        output_qty AS "outputQty",
        sample_size AS "sampleSize",
        measured_value AS "measuredValue",
        tolerance_min AS "toleranceMin",
        tolerance_max AS "toleranceMax",
        downtime_code AS "downtimeCode",
        signature_ref AS "signatureRef",
        photo_ref AS "photoRef",
        extra
      FROM ledger.production_events
      ORDER BY received_at DESC
      LIMIT $1 OFFSET $2`, [query.limit, query.offset]));
    res.json({
      items: rows,
      page: {
        limit: query.limit,
        offset: query.offset,
        hasMore: rows.length === query.limit,
        nextCursor: null,
      },
      sort: 'receivedAt.desc',
      filters: {},
    });
  }));
  app.get('/v1/conflicts', asyncRoute(async (req, res) => {
    await actor(req);
    const rows = await withTx((client) => many(client, `SELECT id, event_id, reason, status, created_at FROM sync.conflicts WHERE status = 'open' ORDER BY created_at`));
    res.json({ items: rows });
  }));
  app.post('/v1/conflicts/:id/resolve', asyncRoute(async (req, res) => {
    const body = z.object({ decision: z.enum(['accept', 'reject', 'adjust']), reason: z.string().min(1), quantity: z.string().optional() }).parse(req.body);
    res.json(await resolveConflict(await actor(req), String(req.params.id), body.decision, body.reason, body.quantity));
  }));
  app.get('/v1/batches/:id/genealogy', asyncRoute(async (req, res) => {
    await actor(req);
    const rows = await withTx((client) => many(client, `SELECT * FROM ops.genealogy_edges WHERE parent_batch_id = $1 OR child_batch_id = $1`, [req.params.id]));
    res.json({ items: rows });
  }));

  app.post('/v1/sync/push', asyncRoute(async (req, res) => {
    const current = await actor(req);
    const body = syncPushSchema.parse(req.body);
    res.json(await pushSync(current, body.deviceId, body.events));
  }));
  app.get('/v1/sync/bootstrap', asyncRoute(async (req, res) => {
    const deviceId = z.string().uuid().parse(req.query.deviceId);
    res.json(await bootstrap(await actor(req), deviceId));
  }));
  app.get('/v1/sync/pull', asyncRoute(async (req, res) => {
    await actor(req);
    const deviceId = z.string().uuid().parse(req.query.deviceId);
    const cursor = z.string().default('0').parse(req.query.cursor ?? '0');
    res.json(await pull(deviceId, cursor));
  }));
  app.post('/v1/sync/attachments', asyncRoute(async (req, res) => {
    await actor(req);
    const body = z.object({ eventId: z.string().uuid(), sha256: z.string().length(64), size: z.number().int().positive(), mime: z.string() }).parse(req.body);
    res.status(201).json(await createAttachment(body.eventId, body.sha256, body.size, body.mime));
  }));
  app.put('/v1/sync/attachments/:id/chunks/:n', asyncRoute(async (req, res) => {
    await actor(req);
    const body = z.object({ data: z.string().min(1) }).parse(req.body);
    res.json(await saveChunk(String(req.params.id), Number(req.params.n), Buffer.from(body.data, 'base64')));
  }));
  app.post('/v1/sync/attachments/:id/complete', asyncRoute(async (req, res) => {
    await actor(req);
    res.json(await completeAttachment(String(req.params.id)));
  }));

  app.post('/v1/integrations/token', asyncRoute(async (req, res) => {
    const body = z.object({ clientId: z.string(), clientSecret: z.string() }).parse(req.body);
    const row = await withTx((client) => one<{ id: string; secret_hash: string; scopes: string[]; name: string; status: string }>(client, 'SELECT * FROM integration.clients WHERE client_id = $1', [body.clientId]));
    if (!row || row.status !== 'active') throw new AppError(401, 'UNAUTHENTICATED', 'Unknown integration client');
    const argon2 = await import('argon2');
    if (!(await argon2.verify(row.secret_hash, body.clientSecret))) throw new AppError(401, 'UNAUTHENTICATED', 'Unknown integration client');
    res.json({ token: await signIntegrationToken(body.clientId, row.scopes, row.name, row.id) });
  }));
  app.post('/v1/integrations/work-orders', asyncRoute(async (req, res) => {
    const current = await actor(req);
    const key = req.header('idempotency-key');
    if (!key) throw new AppError(422, 'VALIDATION_FAILED', 'Idempotency-Key is required');
    const body = workOrderInputSchema.parse({ ...req.body, source: 'erp' });
    const requestHash = createHash('sha256').update(JSON.stringify(body)).digest('hex');
    const stored = await withTx((client) => one<{ request_hash: string; status_code: number; response: unknown }>(client, 'SELECT request_hash, status_code, response FROM core.idempotency_keys WHERE actor_id = $1 AND key = $2', [current.id, key]));
    if (stored) {
      if (stored.request_hash !== requestHash) throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'This key was used for a different request');
      res.status(stored.status_code).json(stored.response);
      return;
    }
    const result = await intakeWorkOrder(current, body);
    await withTx((client) => client.query('INSERT INTO core.idempotency_keys (key, actor_id, request_hash, status_code, response) VALUES ($1,$2,$3,201,$4)', [key, current.id, requestHash, result]));
    res.status(201).json(result);
  }));
  app.post('/v1/integrations/clients', asyncRoute(async (req, res) => {
    const current = await actor(req);
    if (!current.permissions.includes('integrations.manage')) throw new AppError(403, 'FORBIDDEN', 'Missing permission integrations.manage');
    const body = z.object({ name: z.string(), scopes: z.array(z.string()) }).parse(req.body);
    const clientId = `erp_${randomUUID().slice(0, 8)}`;
    const secret = randomUUID();
    const secretHash = await hashSecret(secret);
    await withTx((client) => client.query('INSERT INTO integration.clients (id, client_id, name, secret_hash, scopes) VALUES ($1,$2,$3,$4,$5)', [randomUUID(), clientId, body.name, secretHash, body.scopes]));
    res.status(201).json({ clientId, clientSecret: secret });
  }));
  app.post('/v1/integrations/webhooks', asyncRoute(async (req, res) => {
    const current = await actor(req);
    if (!current.permissions.includes('integrations.manage')) throw new AppError(403, 'FORBIDDEN', 'Missing permission integrations.manage');
    const body = z.object({ url: z.string().url(), secret: z.string().min(8), events: z.array(z.string()) }).parse(req.body);
    const id = randomUUID();
    await withTx((client) => client.query('INSERT INTO integration.webhook_subscriptions (id, url, secret, events) VALUES ($1,$2,$3,$4)', [id, body.url, body.secret, body.events]));
    res.status(201).json({ id });
  }));
  app.post('/v1/integrations/deliver', asyncRoute(async (req, res) => {
    await actor(req);
    res.json({ results: await deliverOutbox() });
  }));
  app.post('/v1/integrations/outbox/:id/replay', asyncRoute(async (req, res) => {
    await actor(req);
    res.json(await replayOutbox(String(req.params.id)));
  }));
  app.get('/v1/imports', asyncRoute(async (req, res) => {
    await actor(req);
    const rows = await withTx((client) => many(client, 'SELECT id, filename, status, summary, created_at FROM integration.import_batches ORDER BY created_at DESC LIMIT 100'));
    res.json({ items: rows });
  }));

  app.use(errorHandler);
  return app;
}

void one;
