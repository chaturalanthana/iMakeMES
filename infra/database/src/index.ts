import { createServer } from 'node:net';
import { mkdtemp, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

export type EmbeddedHandle = {
  connectionString: string;
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  stop: () => Promise<void>;
};

const DEFAULT_USER = 'imake';
const DEFAULT_PASSWORD = 'imake';
const DEFAULT_DATABASE = 'imake';

async function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close();
        reject(new Error('Could not allocate a free port'));
        return;
      }
      const { port } = address;
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
    server.on('error', reject);
  });
}

export async function startEmbeddedPostgres(options?: {
  persistent?: boolean;
  dataDir?: string;
  port?: number;
  database?: string;
}): Promise<EmbeddedHandle> {
  const port = options?.port ?? (await findFreePort());
  const dataDir =
    options?.dataDir ??
    (options?.persistent ? path.resolve(process.cwd(), '.postgres-data') : await mkdtemp(path.join(tmpdir(), 'imake-pg-')));
  await mkdir(dataDir, { recursive: true });
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: DEFAULT_USER,
    password: DEFAULT_PASSWORD,
    port,
    persistent: options?.persistent ?? false,
  });
  try {
    await pg.initialise();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/already exist/i.test(message)) throw error;
  }
  await pg.start();
  const database = options?.database ?? DEFAULT_DATABASE;
  if (database !== 'postgres') {
    try {
      await pg.createDatabase(database);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/already exists/i.test(message)) throw error;
    }
  }
  return {
    connectionString: `postgres://${DEFAULT_USER}:${DEFAULT_PASSWORD}@127.0.0.1:${port}/${database}`,
    host: '127.0.0.1',
    port,
    user: DEFAULT_USER,
    password: DEFAULT_PASSWORD,
    database,
    stop: async () => {
      await pg.stop();
    },
  };
}
