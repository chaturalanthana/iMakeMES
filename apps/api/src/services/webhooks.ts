import { createHmac, randomUUID } from 'node:crypto';
import { many, one, withTx } from '../db/tx.js';

export function signBody(secret: string, body: string) {
  return createHmac('sha256', secret).update(body).digest('hex');
}

export async function deliverOutbox(limit = 25) {
  const claimed = await withTx((client) =>
    many<{ id: string; type: string; payload: unknown; attempts: number }>(
      client,
      `UPDATE integration.outbox SET status = 'sending'
       WHERE id IN (
         SELECT id FROM integration.outbox
         WHERE status IN ('pending', 'retry') AND next_attempt_at <= now()
         ORDER BY next_attempt_at
         FOR UPDATE SKIP LOCKED
         LIMIT $1
       )
       RETURNING id, type, payload, attempts`,
      [limit],
    ),
  );
  const results = [];
  for (const row of claimed) {
    const subscriptions = await withTx((client) =>
      many<{ id: string; url: string; secret: string; events: string[] }>(
        client,
        `SELECT id, url, secret, events FROM integration.webhook_subscriptions WHERE status = 'active' AND ($1 = ANY(events) OR '*' = ANY(events))`,
        [row.type],
      ),
    );
    let failed = false;
    let lastError = '';
    for (const subscription of subscriptions) {
      const body = JSON.stringify({ id: row.id, type: row.type, payload: row.payload });
      try {
        const response = await fetch(subscription.url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-imake-signature': signBody(subscription.secret, body),
            'x-imake-event': row.type,
          },
          body,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        await withTx((client) =>
          client.query(
            `INSERT INTO integration.webhook_deliveries (id, outbox_id, subscription_id, status, attempts, response_status)
             VALUES ($1,$2,$3,'delivered',1,$4)`,
            [randomUUID(), row.id, subscription.id, response.status],
          ),
        );
      } catch (error) {
        failed = true;
        lastError = error instanceof Error ? error.message : 'delivery failed';
        await withTx((client) =>
          client.query(
            `INSERT INTO integration.webhook_deliveries (id, outbox_id, subscription_id, status, attempts, last_error)
             VALUES ($1,$2,$3,'failed',1,$4)`,
            [randomUUID(), row.id, subscription.id, lastError],
          ),
        );
      }
    }
    await withTx(async (client) => {
      if (!failed) {
        await client.query(`UPDATE integration.outbox SET status = 'delivered' WHERE id = $1`, [row.id]);
      } else if (row.attempts + 1 >= 5) {
        await client.query(`UPDATE integration.outbox SET status = 'dead', attempts = attempts + 1, last_error = $2 WHERE id = $1`, [
          row.id,
          lastError,
        ]);
      } else {
        await client.query(
          `UPDATE integration.outbox SET status = 'retry', attempts = attempts + 1, last_error = $2,
           next_attempt_at = now() + make_interval(secs => power(2, attempts + 1)::int) WHERE id = $1`,
          [row.id, lastError],
        );
      }
    });
    results.push({ id: row.id, failed });
  }
  return results;
}

export async function replayOutbox(id: string) {
  return withTx(async (client) => {
    const row = await one(client, 'SELECT id FROM integration.outbox WHERE id = $1', [id]);
    if (!row) return null;
    await client.query(`UPDATE integration.outbox SET status = 'pending', next_attempt_at = now() WHERE id = $1`, [id]);
    return { id, status: 'pending' };
  });
}
