import { startEmbeddedPostgres } from '@imake/database-infra';
import pg from 'pg';
import path from 'node:path';
import { runMigrations } from '../db/migrate.js';
import { seedSecurity } from '../seed.js';

const handle = await startEmbeddedPostgres({
  persistent: true,
  port: 54339,
  database: 'imake',
  dataDir: path.resolve(process.cwd(), '../../.postgres-data'),
});
process.env.DATABASE_URL = handle.connectionString;
await runMigrations(handle.connectionString);
const pool = new pg.Pool({ connectionString: handle.connectionString });
const client = await pool.connect();
try {
  await seedSecurity(client);
} finally {
  client.release();
}
console.log(handle.connectionString);
console.log('Embedded Postgres is running. Leave this process open.');
await new Promise(() => undefined);
