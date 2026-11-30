import { startEmbeddedPostgres, type EmbeddedHandle } from '@imake/database-infra';
import { runMigrations } from '../db/migrate.js';

let handle: EmbeddedHandle | undefined;

export default async function setup({ provide }: { provide: (key: string, value: string) => void }) {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test-access-secret-min-32-characters!!';
  process.env.LOG_LEVEL = 'silent';
  handle = await startEmbeddedPostgres({ persistent: false, database: 'imake_test' });
  process.env.DATABASE_URL = handle.connectionString;
  provide('DATABASE_URL', handle.connectionString);
  await runMigrations(handle.connectionString);
  return async () => {
    await handle?.stop();
  };
}
