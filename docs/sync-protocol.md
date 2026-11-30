# Sync protocol

Operators scan a machine and work from the published configuration cached on the device. The device writes each action and its outbox row in one local transaction. Restarting the device does not drop committed rows.

## Push

`POST /v1/sync/push` accepts up to 200 events. The device sends them in dependency order. The server answers each event with one of:

- `accepted` — appended to the ledger and applied
- `duplicate` — this event id was already received
- `deferred` — a dependency is not on the server yet; retry later
- `quarantined` — stored, not applied, waiting in the conflict queue
- `rejected` — not stored; the device marks it failed

Retries are safe. The event id is the idempotency key.

## Pull and attachments

`GET /v1/sync/bootstrap?deviceId=` returns the workstation's jobs, machines, assignments, bundles, materials, and locations, plus a cursor. It does not send the whole factory.

`GET /v1/sync/pull?deviceId=&cursor=` returns change-feed rows after that cursor.

Attachments are created with a sha256 and size, uploaded as numbered chunks, then completed. The server checks the checksum.

## Offline ownership

A disconnected device cannot know that it still owns a machine or that material is still unspent. Offline production therefore requires:

- a machine lease issued while online, default 12 hours, with an epoch
- material reservations that expire with the lease

Handover needs a connection, or a supervisor revokes the lease and bumps the epoch. Events that arrive with a stale epoch, or that exceed the reservation, are quarantined. A supervisor accepts, rejects, or adjusts them. Acceptance appends a new event.

## Authorization

The server signs an offline policy with Ed25519. The default life is 12 hours and the maximum is 72. Shared devices use a PIN session per operator, and each user has their own policy. When the policy expires the device becomes read-only and can still sync.

Revocation of a user or permission is enforced when the device next connects, because the server checks the account again, or when the cached policy expires, whichever comes first. The device cannot learn about a revocation while it is offline.
