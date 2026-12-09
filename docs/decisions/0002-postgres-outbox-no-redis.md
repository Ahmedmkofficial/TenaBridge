# ADR-0002: PostgreSQL Transactional Outbox and LISTEN/NOTIFY Instead of Redis

- **Status:** Proposed (Architecture v2, [`docs/PROJECT_STATE.md`](../PROJECT_STATE.md) D-04)
- **Date:** 2026-12-09

## Context

TenaBridge needs reliable asynchronous delivery for reservation notifications, expiry jobs, dose reminders, Telegram messages, and real-time browser updates via Socket.IO. Introducing a separate broker such as Redis adds operational overhead, split-brain risk between database writes and queue pushes, and conflicts with the repository's PostgreSQL-only constraint.

## Decision

Use **PostgreSQL 16 as the sole persistence, queue, and pub/sub coordinator**:

1. **Transactional outbox (`outbox_events`):** Domain transactions (such as reservation creation) insert an `OutboxEvent` row in the exact same database transaction as the state change.
2. **Worker polling (`apps/worker`):** The decoupled worker polls `outbox_events` using `SELECT ... FOR UPDATE SKIP LOCKED`, processes handlers idempotently with exponential backoff, and runs scheduled maintenance jobs (reservation expiry, dose reminders, low-supply checks, stale token cleanup).
3. **Real-time browser push:** When the worker inserts an in-app `Notification`, it fires `pg_notify`; `apps/api` subscribes via `LISTEN` and emits Socket.IO events to the user's room.
4. **No Redis:** Redis must not be introduced unless a future ADR explicitly approves it.

## Consequences

- **Positive:** Zero dual-write bugs (events only exist if their transaction committed); only one stateful service to run in Docker, test, and back up; `SKIP LOCKED` allows horizontal worker scaling without external locks.
- **Negative / Trade-offs:** Polling adds a small delivery latency (sub-second to a few seconds depending on poll interval) compared to an in-memory broker, which is completely acceptable for notifications and 1-minute expiry sweeps.

## Alternatives Considered

- **Redis + BullMQ:** Rejected due to extra infrastructure complexity, non-transactional dual-writes between Postgres and Redis, and team agreement (D-04).
- **In-process cron/timers inside `apps/api`:** Rejected because background jobs must remain decoupled from HTTP request processes (`apps/worker` boundary).
