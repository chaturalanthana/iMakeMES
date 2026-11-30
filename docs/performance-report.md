# Performance report

Measured by `pnpm load` on embedded Postgres 17 with 180 machines in one workstation. The client used 25 concurrent HTTP requests.

| Check | Result | Target |
| --- | --- | --- |
| Machine board p95 | 17 ms | under 150 ms |
| Event ingest | 371 events/s across 400 accepted events | at least 200 |
| Sync push of 50 events | 103 ms (HTTP 200) | under 300 ms |

These numbers are from one local run. The 50-event push hits the sync endpoint, including the lease check, and returns per-event results. Events from a device without a lease are quarantined rather than applied. The design assumptions are in [assumptions.md](assumptions.md).
