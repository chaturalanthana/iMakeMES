# Production ledger

`ledger.production_events` is the only record of shopfloor activity. One row is one event. Configured measurements are stored in dedicated typed columns named `f_<type>_<key>`. The `extra` jsonb column keeps the submitted field map for troubleshooting. It does not replace the typed columns.

The table is partitioned by month on `received_at`. A trigger on each partition rejects UPDATE and DELETE. Corrections are new rows that reference the original through `reverses_event_id`, `replaces_event_id`, or `resolution_of`. `ledger.event_receipts` deduplicates client event ids across partitions, because a partitioned table cannot enforce uniqueness on `event_id` alone.

## Column budget

Postgres allows 1600 columns, and dropped columns still count toward that limit. iMake warns at 1100 and refuses to publish at 1300. Columns are never dropped. A retired field is marked inactive in `studio.field_column_map`.

Publishing takes an advisory lock and runs `ALTER TABLE ... ADD COLUMN` for each new recorded field. That change is metadata-only when the column is nullable.

## What the wide table does not do well

- The 1600 column ceiling is permanent for the life of the table.
- Every row carries a null bitmap that grows with the column count, including columns that are empty for that event.
- A row's fixed-width values must fit in an 8 KB page. Very wide numeric rows can hit that before the column count does.
- Indexes are limited to the hot columns: event id, machine, job, work order, and batch.
- The scaling risk is the number of distinct recorded fields, not the number of events. Reuse a field id across forms when the measurement is the same quantity.

## Projections

`ops.machine_state`, `ops.job_progress`, `ops.inventory_balances`, `ops.transfers`, `ops.genealogy_edges`, and `ops.shift_summaries` are derived. Correctness-critical balances update in the same transaction as the ledger insert. `pnpm --filter @imake/api rebuild` reports accepted events beside the projected totals. It does not delete balances.
