import type { PoolClient, QueryResultRow } from 'pg';
import { pool } from './pool.js';

export async function withTx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const value = await fn(client);
    await client.query('COMMIT');
    return value;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function one<T extends QueryResultRow>(client: PoolClient, text: string, params: unknown[] = []) {
  const result = await client.query<T>(text, params);
  return result.rows[0] ?? null;
}

export async function many<T extends QueryResultRow>(client: PoolClient, text: string, params: unknown[] = []) {
  const result = await client.query<T>(text, params);
  return result.rows;
}
