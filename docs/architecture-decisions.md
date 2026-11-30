# Architecture decisions

## ADR-01 Stack

iMake MES follows the iBilz web stack: pnpm, Turbo, Node 22, Express 5 under `/v1`, Drizzle, Postgres 17, embedded Postgres for development, a pg-boss worker, React 19, Vite 6, and Tailwind 4. Ports are API 3201, web 5373, and Postgres 54339 so this app can run beside iBilz and iTrace.

## ADR-02 UI

The web app uses the ported iBilz shell, page header, filter bar, data table, document editor, and modal. Class names stay `.ibilz-*` and the brand color stays `#76b852`. Work orders use the transactional list plus inner editor. Masters use a registry and a modal. The studio starts as a simple three-view canvas (shopfloor / flow / workstation). Richer editors and builders live under `apps/web/src/pages/studio/` for step-by-step enhancement. Ledger and board lists virtualize rows.

## ADR-03 Mobile

The operator app is native Kotlin and Jetpack Compose, with Room, WorkManager, CameraX, and ML Kit. Design tokens are generated from `packages/design-tokens/tokens.json` into CSS and `IMakeTokens.kt`. The rule engine is implemented again in Kotlin and must match `packages/rules/vectors/conformance.json`.

## ADR-04 Rules

Rules are a JSON AST. There is no eval and no loop. Decimal arithmetic uses half-up rounding. The device evaluates supported rules offline. The server evaluates the same rules again before accepting a submission.

## ADR-05 Storage

`studio` holds drafts and published versions. `core` holds identity, masters, and work orders. `ledger` holds the append-only production history. `ops` holds projections that can be rebuilt. `sync` and `integration` hold device cursors, conflicts, the outbox, and imports.

## ADR-06 Ledger

The ledger is the source of truth. Machine occupancy, inventory balances, and transfer state update in the same transaction as the ledger insert. Reporting summaries are derived. A rebuild replays accepted events and can be diffed against the live projections.

## ADR-07 Offline concurrency

A disconnected device cannot prove it still owns a machine or that nobody else consumed the same material. Offline work requires a server-issued machine lease and material reservations, both with an expiry. A supervisor can revoke a lease, which bumps the epoch. Events that arrive with a stale epoch, or that exceed a reservation, are stored as quarantined ledger rows and wait in the conflict queue. Resolution appends a new event. History is not overwritten.

Cached authorization is an Ed25519-signed policy. The default life is 12 hours and the maximum is 72. Shared devices use a per-operator PIN session. When the policy expires the device becomes read-only and can still sync. Revocation takes effect when the device reconnects, because the server checks the user again, or when the offline policy expires, whichever comes first.

## ADR-08 Contract

Zod schemas in `@imake/shared` are the request contracts. OpenAPI 3.1 is generated to `openapi/v1.yaml`. Kotlin checks the same JSON fixtures.
