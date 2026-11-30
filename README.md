# iMake MES

Manufacturing execution for shopfloors of 150 or more machines. A visual studio publishes the flows and forms. The web app manages orders, machines, and conflicts. Android operators work offline and sync later.

The web UI follows the iBilz workspace: Inter, brand green `#76b852`, the left shell, page headers, filter bars, 48px table rows, and the inner document editor for work orders. Tokens live in `packages/design-tokens/tokens.json`.

## Layout

- `apps/api` — Express `/v1`, Drizzle, Postgres, the ledger, and sync
- `apps/web` — React studio and management app
- `apps/worker` — pg-boss webhook delivery
- `packages/shared` — Zod contracts
- `packages/rules` — deterministic JSON rules
- `packages/ui` — iBilz components
- `mobile` — Kotlin operator app. `:core` is the shared rule engine and outbox. `:app` is Compose.

## Setup

```bash
pnpm install
pnpm --filter @imake/shared --filter @imake/rules --filter @imake/database-infra build
pnpm db:up
pnpm db:migrate
pnpm db:seed
pnpm --filter @imake/api dev
pnpm --filter @imake/web dev
```

API `http://127.0.0.1:3201`, web `http://127.0.0.1:5373`. Admin `admin@imake.local` / `ChangeMe123!`.

## Tests

```bash
pnpm --filter @imake/shared test
pnpm --filter @imake/rules test
pnpm --filter @imake/api test
cd mobile && ./gradlew :core:test
pnpm load
```

Read `docs/architecture-decisions.md` before changing storage or sync. The ledger limits are in `docs/ledger.md`. What this pass did not finish is listed in `docs/incomplete-features.md`.
