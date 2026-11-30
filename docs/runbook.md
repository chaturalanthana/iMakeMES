# Runbook

## Start

1. `pnpm install`
2. `pnpm db:up` and leave it running. It listens on port 54339.
3. Copy `.env.example` to `.env`.
4. `pnpm db:migrate` and `pnpm db:seed`
5. `pnpm --filter @imake/api dev` on port 3201
6. `pnpm --filter @imake/web dev` on port 5373
7. `pnpm --filter @imake/worker dev` for webhook delivery

Sign in as `admin@imake.local` / `ChangeMe123!`. Operator PIN is `1234` for `operator@imake.local`.

## Health

- `GET /healthz` answers when the process is up.
- `GET /readyz` checks Postgres.
- `GET /metrics` exposes Prometheus metrics.
- Logs are JSON from pino and include `x-correlation-id`.

## Shopfloor incidents

- A machine stuck in `down` or `changeover` rejects production until `MACHINE_UP` or `CHANGEOVER_END`.
- Job closure is refused while a transfer is in transit, a reservation is open, or consumed quantity does not equal produced + scrap + remaining.
- Conflicts are reviewed in the web app. Do not edit ledger rows.

## Recovery

Restore the Postgres backup, run migrations, then `pnpm --filter @imake/api rebuild` and compare the projection diff. Webhook deliveries that were in `dead` can be replayed with `POST /v1/integrations/outbox/:id/replay`.
