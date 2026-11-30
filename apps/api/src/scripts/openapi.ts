import { writeFileSync } from 'node:fs';
import { extendZodWithOpenApi, OpenAPIRegistry, OpenApiGeneratorV3 } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import { executionEventSchema, workOrderInputSchema } from '@imake/shared';

extendZodWithOpenApi(z);
const registry = new OpenAPIRegistry();
registry.register('WorkOrderInput', workOrderInputSchema);
registry.register('ExecutionEvent', executionEventSchema);
registry.registerPath({
  method: 'post',
  path: '/v1/work-orders',
  summary: 'Create a work order manually',
  request: { body: { content: { 'application/json': { schema: workOrderInputSchema } } } },
  responses: { 201: { description: 'Created' } },
});
registry.registerPath({
  method: 'post',
  path: '/v1/integrations/work-orders',
  summary: 'Create a work order from ERP. Requires Idempotency-Key.',
  request: { body: { content: { 'application/json': { schema: workOrderInputSchema } } } },
  responses: { 201: { description: 'Created or replayed' } },
});
registry.registerPath({
  method: 'post',
  path: '/v1/events',
  summary: 'Append a shopfloor event',
  request: { body: { content: { 'application/json': { schema: executionEventSchema } } } },
  responses: { 201: { description: 'Accepted, duplicate, or quarantined' } },
});
registry.registerPath({
  method: 'post',
  path: '/v1/sync/push',
  summary: 'Idempotent offline sync push',
  responses: { 200: { description: 'Per-event results' } },
});
const generator = new OpenApiGeneratorV3(registry.definitions);
const document = generator.generateDocument({
  openapi: '3.0.3',
  info: {
    title: 'iMake MES API',
    version: '1.0.0',
    description: 'Versioned HTTP API for the web app, the operator devices, and ERP integrations. All shopfloor writes append to the production ledger.',
  },
  servers: [{ url: 'http://127.0.0.1:3201' }],
});
writeFileSync(new URL('../../../../openapi/v1.yaml', import.meta.url), JSON.stringify(document, null, 2));
console.log('wrote openapi/v1.yaml');
