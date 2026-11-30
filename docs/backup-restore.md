# Backup and restore

Take a nightly `pg_dump` of the `imake` database and a copy of `.data/attachments`. Keep at least 30 days. Test a restore every quarter.

```bash
pg_dump --format=custom --file=imake.dump "$DATABASE_URL"
pg_restore --clean --if-exists --dbname="$DATABASE_URL" imake.dump
```

After a restore:

1. Start the API and confirm `/readyz`.
2. Run `pnpm --filter @imake/api rebuild`.
3. Compare inventory and machine state with the last shift summary.
4. Replay dead webhook deliveries that the restored outbox still marks pending.

The ledger is the source of truth. Projections can be deleted and rebuilt. Do not restore a projection table without the ledger that produced it.

Detach ledger partitions older than 24 months and store those dump files with the same retention as the financial audit. Dropping a partition is an archive action, not a way to correct a row.
