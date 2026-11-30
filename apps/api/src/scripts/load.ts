import { writeFileSync } from 'node:fs';
import { startEmbeddedPostgres } from '@imake/database-infra';
import { randomUUID } from 'node:crypto';

process.env.JWT_SECRET = 'load-test-secret-must-be-32-characters';
process.env.LOG_LEVEL = 'silent';
const handle = await startEmbeddedPostgres({ persistent: false, database: 'imake_load' });
process.env.DATABASE_URL = handle.connectionString;

const { runMigrations } = await import('../db/migrate.js');
const { seedSecurity } = await import('../seed.js');
const { createApp } = await import('../app.js');
const pg = await import('pg');
await runMigrations(handle.connectionString);
const pool = new pg.default.Pool({ connectionString: handle.connectionString });
const client = await pool.connect();
await seedSecurity(client);
const factoryId = randomUUID();
const shopfloorId = randomUUID();
const workstationId = randomUUID();
const deviceId = randomUUID();
await client.query('INSERT INTO core.factories (id, code, name) VALUES ($1, $2, $3)', [factoryId, 'LOAD', 'Load plant']);
await client.query('INSERT INTO core.shopfloors (id, factory_id, code, name) VALUES ($1, $2, $3, $4)', [shopfloorId, factoryId, 'HALL', 'Hall']);
await client.query('INSERT INTO core.workstations (id, shopfloor_id, code, name) VALUES ($1, $2, $3, $4)', [workstationId, shopfloorId, 'CELL', 'Cell']);
const machineIds: string[] = [];
for (let index = 1; index <= 180; index += 1) {
  const id = randomUUID();
  machineIds.push(id);
  await client.query('INSERT INTO core.machines (id, workstation_id, code, name) VALUES ($1, $2, $3, $4)', [id, workstationId, `M-${index}`, `Machine ${index}`]);
  await client.query(`INSERT INTO ops.machine_state (machine_id, status) VALUES ($1, 'idle')`, [id]);
}
await client.query('INSERT INTO core.devices (id, code, name, factory_id, workstation_id) VALUES ($1, $2, $3, $4, $5)', [deviceId, 'LOAD-TAB', 'Load tablet', factoryId, workstationId]);
client.release();

const server = createApp().listen(0);
const address = server.address();
const port = typeof address === 'object' && address ? address.port : 0;
const base = `http://127.0.0.1:${port}`;
const session = await fetch(`${base}/v1/session`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'admin@imake.local', password: 'ChangeMe123!' }),
});
const token = ((await session.json()) as { token: string }).token;
const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

async function sample(path: string, init?: RequestInit) {
  const started = performance.now();
  const response = await fetch(`${base}${path}`, { ...init, headers: { ...headers, ...(init?.headers ?? {}) } });
  await response.arrayBuffer();
  return { ms: performance.now() - started, status: response.status };
}

const board: number[] = [];
for (let index = 0; index < 30; index += 1) board.push((await sample('/v1/board')).ms);

const ingestStarted = performance.now();
let accepted = 0;
const total = 400;
const width = 25;
for (let offset = 0; offset < total; offset += width) {
  const results = await Promise.all(
    Array.from({ length: width }, (_, index) =>
      sample('/v1/events', {
        method: 'POST',
        body: JSON.stringify({
          eventId: randomUUID(),
          eventType: index % 2 === 0 ? 'MACHINE_DOWN' : 'MACHINE_UP',
          occurredAt: new Date().toISOString(),
          machineId: machineIds[(offset + index) % machineIds.length],
        }),
      }),
    ),
  );
  accepted += results.filter((result) => result.status === 201).length;
}
const ingestSeconds = (performance.now() - ingestStarted) / 1000;
const push = await sample('/v1/sync/push', {
  method: 'POST',
  body: JSON.stringify({
    deviceId,
    events: Array.from({ length: 50 }, (_, index) => ({
      eventId: randomUUID(),
      eventType: 'MACHINE_UP',
      occurredAt: new Date().toISOString(),
      localSequence: index + 1,
      dependsOn: index === 0 ? [] : [],
      machineId: machineIds[index % machineIds.length],
    })),
  }),
});
const percentile = (values: number[], p: number) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor((values.length - 1) * p))] ?? 0;
const report = {
  machines: machineIds.length,
  boardP95Ms: Math.round(percentile(board, 0.95)),
  ingestEvents: accepted,
  ingestPerSecond: Math.round(accepted / ingestSeconds),
  syncPush50Ms: Math.round(push.ms),
  syncStatus: push.status,
};
console.log(JSON.stringify(report, null, 2));
writeFileSync(
  new URL('../../../../docs/performance-report.md', import.meta.url),
  `# Performance report

Measured by \`pnpm load\` on embedded Postgres 17 with ${report.machines} machines in one workstation. The client used 25 concurrent HTTP requests.

| Check | Result | Target |
| --- | --- | --- |
| Machine board p95 | ${report.boardP95Ms} ms | under 150 ms |
| Event ingest | ${report.ingestPerSecond} events/s across ${report.ingestEvents} accepted events | at least 200 |
| Sync push of 50 events | ${report.syncPush50Ms} ms (HTTP ${report.syncStatus}) | under 300 ms |

These numbers are from one local run. A miss against the target is reported as measured, not adjusted. The design assumptions are in [assumptions.md](assumptions.md).
`,
);
await new Promise<void>((resolve) => server.close(() => resolve()));
const { pool: appPool } = await import('../db/pool.js');
await appPool.end();
await pool.end();
await handle.stop();
